import {address} from '../guide/reader-address.js';
// The Fusion calculator page: owns the selection state and draws the three panes.
// Calculations come from fusion-engine.mjs, marks from fusion-marks.mjs; the two long lists scroll
// through roving-list.mjs (the Kenzan guide's windowed list). This module only reads results.
import {createEngine,STAT_KEYS} from './fusion-engine.mjs';
import {fusionPercent as pct} from './odds.mjs';
import {LEGEND,mark,prohibited,fusionKey} from './fusion-marks.mjs';
import {createRovingList} from './roving-list.mjs';

import {fusionData,readyRecipes} from './fusion-inventory.mjs';
import {createItemPicker} from './item-picker.mjs';
import {skillLink} from '../compendium/skill-links.mjs';
import D from './data.mjs';

export function setupFusion(root,signal,observeSlot){
  const E=createEngine(D);
  const F=D.fusion,W=D.words;
  const $=sel=>root.querySelector(sel);
  // Pointer feedback only. Keyboard navigation and initial rendering stay instant.
  root.addEventListener('pointerdown',()=>root.setAttribute('data-pointer',''),{signal,capture:true});
  // The item dialog lives outside the article.
  window.addEventListener('keydown',()=>root.removeAttribute('data-pointer'),{signal,capture:true});

  const T={
    pickMake:'Personas',pickFuse:'First card',findMake:'Find a Persona',findFuse:'Find a card',
    filter:'Filter by card, Persona or skill',
    pairs:link=>`Cards that make ${link}`,with:link=>`${link} with…`,
    count:n=>n===1?'1 card pair':`${n} card pairs`,
    routes:{plain:n=>`Two cards ${n}`,gem:n=>`With a gem ${n}`},
    countFuse:n=>`${n} second cards`,
    first:'First card',second:'Second card',marks:'Marks',skill:'Skill passed on',item:'Item',persona:'Persona',
    order:'Order',name:'Name',level:'Lv',
    orderPick:'Show one order',orderOn:o=>`Order: ${o}. Change`,allOrders:'All Orders',clearOrder:'Show all orders',
    none:'None',pick:(skill,card,when)=>`${skill}: pick ${card} ${when}`,
    totemPair:(t,a,b)=>`Only ${a} and ${b} make it, and only with the ${t} in the fusion.`,
    totemAny:t=>`Any pair below makes it with the ${t} in the fusion.`,
    noRecipe:'No pair of cards makes this Persona directly; the pairs below need a gem.',
    fuseNote:i=>i?`Results include the ${i.name}.`:'',
    noResult:'Pick a pair of cards to see what they make.',
    noMatch:q=>q?`No match for “${q}”.`:'No match.',noPair:q=>`No pair matches “${q}”.`,
  };

  const state={mode:'make',target:6,first:17,pair:null,itemId:0,moon:8,routes:'plain',view:'plain',rows:[],orders:{make:null,fuse:null}};
  const esc=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  const fold=s=>s.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase();
  const words=input=>fold(input.value.trim()).split(/\s+/).filter(Boolean);
  const level=n=>'Lv '+n;
  const typeName=p=>p.type?W.types[p.type]:W.normal;
  const subtypeName=p=>p.subtype?W.subtypes[p.subtype]:W.normal;
  // A demon's Type comes from its order: 1 Element, 2 Force, 3 Dark, 4 Light (data +0x20380).
  const CARD_TYPES=[null,'element','force','dark','light'];
  const cardType=c=>W.types[CARD_TYPES[F.raceType[c.raceId-1]]];
  const skillName=id=>F.skills[id]?.name??'?';

  // Left pane: Personas or cards, each with its order and Type, as the game lists a hand.
  const PERSONAS=[...D.personas].sort((x,y)=>x.arcanaId-y.arcanaId||x.level-y.level);
  const CARDS=[...D.cards].sort((x,y)=>x.raceId-y.raceId||x.level-y.level);
  const groupOf=(x,make)=>make?{id:x.arcanaId,name:x.arcana}:{id:x.raceId,name:x.race};
  let picks=[];
  const pick=createRovingList({signal,list:$('[data-list]'),scroller:$('[data-list-scroll]'),
    estimateHeight:()=>50,
    renderRow:(x,i)=>{
      const make=state.mode==='make',current=make?state.target:state.first;
      const sel=x.id===current?' aria-current="true"':'';
      if(make){
        const hint=personaHint(x);
        const tag=x.totem?`<small class="fz-tag">${esc(x.totem.name)}</small>`:'';
        return `<li><button type="button" class="is-persona"${hint.attrs} data-id="${x.id}"${sel}><span class="fz-ord">${esc(x.arcana)}<small>${esc(typeName(x))}</small></span>`+
          `<span class="fz-name"><span>${esc(x.name)}</span>${hint.description}${tag}</span>${personaLevel(x)}</button></li>`;
      }
      return `<li><button type="button" class="is-card" data-id="${x.id}"${sel}><span class="fz-ord">${esc(x.race)}<small>${esc(cardType(x))}</small></span>`+
        `<img src="assets/demons/${x.id}.png" alt="" width="28" height="28" decoding="async"><span class="fz-name">${esc(x.name)}${listHints()&&hand.has(x.id)?'<small class="fz-held">In hand</small>':''}</span><small>${level(x.level)}</small></button></li>`;
    }});
  // Changing the hidden attribute on these frequently switched controls
  // triggers expensive document-wide work in WebKit. Keep visibility local.
  const omit=(el,off)=>el.classList.toggle('fz-omitted',off);
  function prepareList(){
    const make=state.mode==='make';
    $('#fz-pick-title').textContent=make?T.pickMake:T.pickFuse;
    $('[data-find-label]').textContent=make?T.findMake:T.findFuse;
    const find=$('[data-find]');find.placeholder=make?'Persona, e.g. Houri…':'Card, e.g. Pixie…';
    const w=words(find),order=state.orders[state.mode];
    picks=catalog(make).filter(x=>{const g=groupOf(x,make);
      return (order===null||g.id===order)&&w.every(t=>fold(x.name+' '+g.name).includes(t));});
    if(make&&!eligible(E.personas.get(state.target))){
      const next=picks[0]||PERSONAS.find(eligible);
      state.pair=null;
      if(next){state.target=next.id;state.routes=preferredRoute(next.id);}
    }
    const current=make?state.target:state.first;
    const empty=$('[data-list-empty]');empty.hidden=picks.length>0;empty.textContent=T.noMatch(find.value.trim());
    const head=$('[data-list-head]');head.hidden=!picks.length;head.classList.toggle('is-persona',make);
    omit($('[data-key]'),!make||!listHints());
    head.innerHTML=`<span>${make?'Persona':'Demon'} ${T.order}</span>${make?'':'<span></span>'}<span>${T.name}</span><span>${make?'Lv<br>Affinity':T.level}</span>`;
    drawOrderControl();
    return Math.max(0,picks.findIndex(x=>x.id===current));
  }
  function drawList({reveal=false}={}){
    const start=prepareList();
    pick.setItems(picks,{start,reveal,resetScroll:!reveal});
  }
  function markPick(){
    const current=state.mode==='make'?state.target:state.first;
    for(const row of pick.rows()){const b=row.querySelector('button');if(+b.dataset.id===current)b.setAttribute('aria-current','true');else b.removeAttribute('aria-current');}
  }

  // The order filter beside the search box: one order (arcana, for Personas) or all of them.
  function orderChoices(){
    const make=state.mode==='make',seen=new Map();
    for(const x of catalog(make)){const g=groupOf(x,make);seen.set(g.id,{...g,n:(seen.get(g.id)?.n??0)+1});}
    return [...seen.values()];
  }
  function drawOrderControl(){
    const order=state.orders[state.mode],name=order===null?null:orderChoices().find(g=>g.id===order)?.name;
    const toggle=$('[data-order-toggle]');
    toggle.classList.toggle('is-on',name!=null);
    toggle.setAttribute('aria-label',name?T.orderOn(name):T.orderPick);toggle.dataset.tip=name?T.orderOn(name):T.orderPick;
    const chip=$('[data-order-chip]');chip.hidden=!name;
    chip.innerHTML=name?`<span>${esc(name)}</span><button type="button" data-order-clear aria-label="${T.clearOrder}" data-tip="${T.clearOrder}">×</button>`:'';
  }
  function openOrders(open){
    const box=$('[data-orders]'),toggle=$('[data-order-toggle]');
    if(open){
      const order=state.orders[state.mode];
      box.setAttribute('aria-label',T.orderPick);
      box.innerHTML=`<button type="button" class="is-all" data-order="" aria-pressed="${order===null}">${T.allOrders}</button>`+
        orderChoices().map(g=>`<button type="button" data-order="${g.id}" aria-pressed="${g.id===order}"><span>${esc(g.name)}</span><small>${g.n}</small></button>`).join('');
    }
    box.hidden=!open;toggle.setAttribute('aria-expanded',open);
    if(open)box.querySelector('[aria-pressed=true]').focus();
  }
  function chooseOrder(id){
    state.orders[state.mode]=id;
    drawList();
  }

  // Centre pane: the pairs that make the target, or every second card for the first card.
  function computeRows(){
    if(state.mode==='make'){
      const p=E.personas.get(state.target);
      // Plain pairs and gem routes are two views; a totem's pairs count as plain (the note names the totem).
      const all=eligible(p)?orderedRecipes(p):[],plain=all.filter(r=>r.via!=='gem'),gem=all.filter(r=>r.via==='gem');
      state.view=!plain.length?'gem':!gem.length?'plain':state.routes;
      state.rows=state.view==='gem'?gem:plain;
      state.counts={plain:plain.length,gem:gem.length};
    }else{
      state.view='fuse';
      state.rows=E.fusions(E.cards.get(state.first),state.itemId);
      if(affinityFilter.value)state.rows=state.rows.filter(r=>matchesFit(r.p));
      if(save){
        const ok=r=>r.p&&hand.has(r.b.id)&&canMake(r.p);
        if(only)state.rows=state.rows.filter(ok);
        else state.rows.sort((a,b)=>Number(!!ok(b))-Number(!!ok(a))||Number(hand.has(b.b.id))-Number(hand.has(a.b.id)));
      }
    }
  }
  const isSel=r=>{const s=state.pair;if(!s)return false;
    return state.mode==='make'?(r.a.id===s.a&&r.b.id===s.b)||(r.a.id===s.b&&r.b.id===s.a):r.b.id===s.b;};
  const cardCell=c=>`<span class="fz-card"><img src="assets/demons/${c.id}.png" alt="" width="30" height="30" decoding="async"><span><b>${esc(c.name)}</b><small>${esc(c.race)} · ${level(c.level)}</small>${save?cardStatus(c):''}</span></span>`;
  const personaCell=(p,via)=>`<span class="fz-card"><span><b>${esc(p.name)}</b><small>${esc(p.arcana)} · ${level(p.level)} · ${affinityLabel(p)} affinity${via?' · '+(via==='gem'?'gem':'totem'):''}</small></span></span>`;
  const none=`<span class="fz-dim">${T.none}</span>`;
  function pairRow([r,i]){
    const sel=isSel(r)?' aria-current="true"':'';
    // The row button and the skill links are siblings so following a skill never selects a pair.
    const start=card=>`<li><div class="fz-row fz-rowgrid" id="pair-${i}"><button type="button" class="fz-c fz-choose" data-row="${i}" aria-labelledby="pair-${i}"${sel}>${cardCell(card)}</button>`;
    if(state.view==='fuse'){
      if(!r.p)return `<li><button type="button" class="fz-row fz-rowgrid is-off" data-row="${i}" aria-disabled="true">`+
        `<span class="fz-c">${cardCell(r.b)}</span><span class="fz-c fz-dim">${LEGEND.prohibited}</span><span class="fz-c fz-m">${prohibited}</span><span class="fz-c fz-skill"></span></button></li>`;
      return start(r.b)+`<span class="fz-c">${personaCell(r.p,r.via)}</span>`+
        `<span class="fz-c fz-m">${mark(r.type,r.order)}</span><span class="fz-c fz-skill">${r.skill?skillLink(skillName(r.skill),esc):none}</span></div></li>`;
    }
    const parts=[0,1].filter(k=>r.order&&r.skills[k]).map(k=>
      `<span class="fz-part">${T.pick(skillLink(skillName(r.skills[k]),esc),esc((k?r.b:r.a).name),r.order===2?'first':'second')}</span>`);
    return start(r.a)+`<span class="fz-c">${cardCell(r.b)}</span>`+
      `<span class="fz-c fz-m">${mark(r.type,r.order)}</span><span class="fz-c fz-skill">${parts.length?parts.join(''):none}</span>`+
      (state.view==='gem'?`<span class="fz-c fz-need">${r.need.map(id=>`<span>${esc(E.items.get(id).name)}</span>`).join('')}</span>`:'')+'</div></li>';
  }
  const pairs=createRovingList({signal,list:$('[data-pairs]'),scroller:$('[data-pairs-scroll]'),renderRow:pairRow,
    estimateHeight:()=>$('[data-pairs-scroll]').clientWidth<520?96:state.view==='fuse'?50:58});
  function entryLink(kind,entry){
    return `<a href="#${kind}/${esc(entry.slug)}">${esc(entry.name)}</a>`;
  }
  function drawPairs({reveal=false,resetScroll=false}={}){
    const make=state.mode==='make',view=state.view;
    const filter=$('[data-filter]');filter.placeholder='Card, Persona or skill, e.g. Agi…';$('[data-filter-label]').textContent=T.filter;
    const note=$('[data-pairs-note]'),routes=$('[data-routes]');
    $('.fz-pairs').dataset.view=view;
    if(make){
      const p=E.personas.get(state.target),c=state.counts;
      omit(routes,!(c.plain&&c.gem));
      for(const b of routes.querySelectorAll('[data-route]')){const k=b.dataset.route;b.textContent=T.routes[k](c[k]);b.setAttribute('aria-pressed',k===view);}
      $('[data-pairs-title]').innerHTML=T.pairs(entryLink('personas',p));
      $('[data-count]').textContent=T.count(state.rows.length);
      omit(note,!state.rows.length||(!p.totem&&c.plain>0));
      note.textContent=p.totem?.pair?T.totemPair(p.totem.name,E.cards.get(p.totem.pair[0]).name,E.cards.get(p.totem.pair[1]).name)
        :p.totem?T.totemAny(p.totem.name):T.noRecipe;
    }else{
      omit(routes,true);
      const a=E.cards.get(state.first),item=E.items.get(state.itemId);
      $('[data-pairs-title]').innerHTML=T.with(entryLink('demons',a));
      $('[data-count]').textContent=T.countFuse(state.rows.filter(r=>r.p).length);
      omit(note,!(item&&(item.class==='gem'||item.class==='totem')));note.textContent=T.fuseNote(item);
    }
    if(make&&!eligible(E.personas.get(state.target))){
      $('[data-pairs-title]').textContent='No matching Personas';
      omit(note,true);omit(routes,true);
    }
    const cols=view==='fuse'?[T.second,T.persona,T.marks,T.skill]:[T.first,T.second,T.marks,T.skill,...(view==='gem'?[T.item]:[])];
    $('[data-pairs-head]').innerHTML=cols.map(c=>`<span>${c}</span>`).join('');
    const w=words(filter);
    const text=r=>fold([r.a.name,r.a.race,r.b.name,r.b.race,r.p?.name??'',...(r.skills??[r.skill]).filter(Boolean).map(skillName),...(r.need??[]).map(id=>E.items.get(id).name)].join(' '));
    const shown=state.rows.map((r,i)=>[r,i]).filter(([r])=>w.every(t=>text(r).includes(t)));
    const empty=$('[data-pairs-empty]');empty.hidden=shown.length>0;empty.textContent=affinityFilter.value&&!state.rows.length?'No matches for this affinity.':T.noPair(filter.value.trim());
    $('[data-pairs-head]').hidden=!shown.length;
    pairs.setItems(shown,{start:Math.max(0,shown.findIndex(([r])=>isSel(r))),reveal,resetScroll});
  }
  function markPairs(){
    for(const row of pairs.rows()){const b=row.querySelector('button');if(isSel(state.rows[+b.dataset.row]))b.setAttribute('aria-current','true');else b.removeAttribute('aria-current');}
  }

  // Right pane: item and moon, then the result.
  function itemOptions(){
    const groups=[['Incense',i=>i.id>=19&&i.id<=25],['Gems',i=>i.class==='gem'],['Totems',i=>i.class==='totem'],
      ['Skill items',i=>i.class==='skill'],['Weapons',i=>i.equipment==='melee'],
      ['Armor',i=>['head','body','arms','feet'].includes(i.equipment)],['Shells',i=>i.equipment==='ammo'],
      ['Random effect',i=>i.class==='random'],['No effect',i=>i.class==='none']];
    const label=i=>i.name+(i.class==='stat'?` (+${i.amount} ${i.stat})`:i.class==='magic'?` (+${i.ma} MA and MD)`:i.class==='skill'?` (${i.skillName})`:'');
    const choices=[{title:'',entries:[{id:0,label:'No item'}]}];
    const bag=save?save.bag:{};
    const add=(title,items,inBag=false)=>{
      if(items.length)choices.push({title,bag:inBag,entries:items.sort((a,b)=>a.id-b.id).map(i=>({id:i.id,label:label(i),skill:i.skillName,count:bag[i.id]}))});
    };
    add('In bag',D.items.filter(i=>bag[i.id]),true);
    for(const [title,test] of groups)add(title,D.items.filter(i=>!bag[i.id]&&test(i)));
    picker.update(choices);
  }
  function moons(){
    $('[data-moons]').innerHTML=D.moon.phases.map((name,f)=>
      `<button type="button" role="radio" data-moon="${f}" aria-label="${esc(name)}" data-tip="${esc(name)}"><img src="assets/stats/moon-${f}.webp" alt="" width="30" height="30"></button>`).join('');
    $('[data-moons]').setAttribute('role','radiogroup');
  }
  function syncConds(){
    picker.select(state.itemId);$('[data-item-clear]').hidden=!state.itemId;
    for(const b of root.querySelectorAll('[data-moon]')){const on=+b.dataset.moon===state.moon;b.setAttribute('aria-checked',on);b.tabIndex=on?0:-1;}
    $('[data-moon-name]').textContent=D.moon.phases[state.moon];
  }

  // Both modes often describe exactly the same fusion. Keep its portrait,
  // links and stats mounted instead of restarting their layout and fade.
  let lastResult='';
  function showResult(html){
    if(html===lastResult)return;
    $('[data-out]').innerHTML=html;
    lastResult=html;
  }
  function shareRecipe(){
    const {mode,target,first,pair,itemId,moon,view}=state;
    const params=new URLSearchParams({mode,moon,item:itemId});
    if(mode==='make'){
      params.set('target',target);
      params.set('route',view);
    }else params.set('first',first);
    if(pair){
      params.set('a',pair.a);
      params.set('b',pair.b);
    }
    address(root,'',params);
  }
  function drawResult(updateAddress=true){
    if(updateAddress)shareRecipe();
    syncConds();
    const fx=$('[data-itemfx]');
    const sel=state.pair&&{a:E.cards.get(state.pair.a),b:E.cards.get(state.pair.b)};
    const o=sel&&E.outcome({a:sel.a,b:sel.b,itemId:state.itemId,moon:state.moon});
    renderStatus(o);
    fx.innerHTML=itemEffect(o);
    if(!o)return showResult(`<p class="fz-empty">${affinityFilter.value&&!state.rows.length?'No matches for this affinity.':T.noResult}</p>`);
    const p=o.persona,target=state.mode==='make'?E.personas.get(state.target):null;
    const missed=target&&target.id!==p.id;
    const bar=k=>{
      const base=o.baseStats[k],t=o.parts.type[k],r=o.parts.order[k],i=o.parts.item[k],v=o.stats[k];
      const seg=(n,c)=>n>0?`<i class="${c}" style="width:${n}%"></i>`:'';
      const d=v-base;
      return `<div class="fz-stat"><span>${STAT_KEYS[k]}</span><span class="fz-track">${seg(Math.min(base,v),'is-base')}${seg(t,'is-type')}${seg(Math.max(r,0),'is-order')}${seg(i,'is-item')}</span>`+
        `<b>${v}${d?`<small class="${d<0?'is-down':''}">${d>0?'+':'−'}${Math.abs(d)}</small>`:''}</b></div>`;
    };
    const keys=[['is-base','Base'],o.type===1&&['is-type','Same Type +5'],o.order===1&&['is-order','Same order +1'],o.order===3&&['is-down','Incompatible −1'],
      o.applies&&o.item?.class==='stat'&&['is-item',`${o.item.name} +${o.item.amount}`]].filter(Boolean);
    const tile=(k,v,d)=>`<div class="fz-tile"><span>${k}</span><b>${v}</b>${d?`<small>+${d}</small>`:''}</div>`;
    const skills=[...p.skills.map(s=>({rank:s.rank,name:s.name}))];
    if(o.skill)skills.push({rank:2,name:skillName(o.skill),from:o.skillFrom});
    skills.sort((x,y)=>x.rank-y.rank||(x.from?1:-1));
    const pot=o.potential?W.potential[o.potential]:null;
    const acc=o.accident;
    const share=(n)=>pct(n,256);
    showResult(
      (missed?`<p class="fz-warn">${o.item?'With the '+esc(o.item.name)+' these':'These'} cards make ${esc(p.name)}, not ${esc(target.name)}.</p>`:'')+
      `<div class="fz-who"><img src="assets/personas/${p.id}.webp" alt="" width="112" height="168"><div>`+
      `<h3>${entryLink('personas',p)}</h3>`+
      `<p class="fz-meta">${esc(p.arcana)} · ${level(p.level)}<br>${esc(typeName(p))} · ${esc(subtypeName(p))}</p>`+
      `<p class="fz-recipe">${entryLink('demons',o.a)} then ${entryLink('demons',o.b)}</p>`+
      `<button type="button" class="fz-swap" data-swap>Swap the order</button></div></div>`+
      `${affinityDetail(p)}<ul class="fz-says"><li>${mark(o.type,o.order,{big:true})}<span>${esc(LEGEND.type[o.type])}${o.order?' '+esc(LEGEND.order[o.order]):''}</span></li></ul>`+
      `<div class="fz-stats">${[0,1,2,3,4].map(bar).join('')}</div>`+
      `<p class="fz-key">${keys.map(([c,t])=>`<span><i class="${c}"></i>${esc(t)}</span>`).join('')}</p>`+
      `<div class="fz-tiles">${tile('MA',o.ma,o.maType+o.maItem)}${tile('MD',o.md,o.mdItem)}${tile('SP cost',p.sp)}</div>`+
      `<h4>Skills</h4><ol class="fz-skills">${skills.map(s=>`<li${s.from?' class="is-new"':''}><span>R${s.rank}</span>${skillLink(s.name,esc)}${s.from?`<small>from ${esc(s.from.name)}</small>`:''}</li>`).join('')}</ol>`+
      (o.order&&!o.cardSkill?`<p class="fz-dim fz-small">${esc(o.passer.name)} has no skill ${esc(p.name)} can take.</p>`:'')+
      `<dl class="fz-facts">`+
      `<dt>Hidden potential</dt><dd>${o.potential===16?skillLink(pot,esc):pot?esc(pot):'None'}<small>${p.fixedPotential?'Always this Persona’s own.':`${esc(D.moon.phases[state.moon])} with a ${esc(o.b.race)} second card.`}</small></dd>`+
      `<dt>Accident</dt><dd>${acc?`1 in ${acc.inN}<small>If one happens: skill mix-up ${share(acc.shares.mixup)}, St to Lu +2 ${share(acc.shares.plus)}, St to Lu −5 ${share(acc.shares.minus)}, a Fool ${share(acc.shares.fool)}, a random Persona Order ${share(acc.shares.arcana)}.</small>`:'None<small>Totem fusions never roll for one.</small>'}</dd>`+
      `<dt>Level</dt><dd>Party member Lv ${o.needs} or higher<small>The result can be up to 10 levels above the party member you pick in the game’s preview.</small></dd>`+
      `</dl>`);
  }

  // What the item does in this fusion, and whether it is used up.
  function itemEffect(o){
    const i=E.items.get(state.itemId);
    if(!i)return '';
    if(!o)return '';
    const keep=why=>`<span class="fz-keep">${why} The item stays in your bag.</span>`;
    const p=o.persona;
    switch(i.class){
      case 'stat':return `+${i.amount} ${esc(i.stat)}. Uses up one.`;
      case 'magic':return `+${i.ma} MA and +${i.md} MD. Uses up one.`;
      case 'skill':return o.applies?`Teaches ${skillLink(i.skillName,esc)} at Rank 2, in place of a card's skill. Uses up one.`
        :keep(`${esc(p.name)} ${p.skills.some(s=>s.id===i.skill)?'already knows':"can't take"} ${skillLink(i.skillName,esc)}.`);
      case 'gem':return o.via==='gem'?`Moves the result from ${esc(E.personas.get(o.plainId).name)} to ${esc(p.name)}. Uses up one.`
        :keep(`It doesn't move ${esc(p.name)}.`);
      case 'totem':return o.via==='totem'?`Makes ${esc(p.name)}. Uses up the totem.`:keep(`It needs other cards.`);
      case 'random':{
        const r=E.randomEffect(state.moon,p),d=r.odds.denominator;
        const list=skills=>skills.map(s=>skillLink(s.name,esc)+(s.n>1?'&nbsp;×'+s.n:'')).join(', ');
        return `Random, rolled when you fuse: +3 to one stat ${pct(r.odds.plus3Total,d)}, −3 to one stat ${pct(r.odds.minus3Total,d)}, a skill ${pct(r.odds.skill,d)}, nothing ${pct(r.odds.none,d)}.`+
          (r.skills.length?`<small>At ${esc(D.moon.phases[state.moon])}, ${esc(p.name)} can learn ${list(r.skills)}.</small>`:'')+
          (r.noEffect.length?`<small class="fz-no-effect"><strong>No effect</strong> (you keep the item)<br>${list(r.noEffect)}</small>`:'');
      }
      default:return keep('It has no effect in fusion.');
    }
  }

  // Selection.
  function pickDefaultPair(){
    if(state.mode==='make'){
      const r=state.rows[0];
      state.pair=r?{a:r.a.id,b:r.b.id}:null;
      if(r)applyNeed(r);
    }else{
      const r=state.rows.find(x=>x.p);
      state.pair=r?{a:state.first,b:r.b.id}:null;
    }
  }
  // A row that needs a gem or totem brings it along; a plain row drops one left over from another row.
  function applyNeed(r){
    const kind=E.items.get(state.itemId)?.class;
    if(r.need?.length){if(!r.need.includes(state.itemId))state.itemId=(save&&r.need.find(id=>save.bag[id]))||r.need[0];}
    else if(kind==='gem'||kind==='totem')state.itemId=0;
  }
  const pairListed=()=>state.pair&&state.rows.some(r=>isSel(r)&&(state.mode==='make'||r.p));
  // A new target or first card: its pairs from the top, the first one selected.
  function newPairs(){computeRows();pickDefaultPair();$('[data-filter]').value='';drawPairs({reveal:true,resetScroll:true});drawResult();}

  // The list swap takes most of a 144 Hz frame. On a fast display start
  // it at the frame boundary. At lower refresh rates waiting for the
  // next paint adds more delay than doing the work in the click itself.
  // Sample only during startup, never run a permanent animation loop.
  let fastDisplay=false,previousFrame,shortFrames=0,samples=0;
  function sampleFrame(time){
    if(previousFrame!==undefined&&time>previousFrame&&time-previousFrame<11)shortFrames++;
    previousFrame=time;
    if(shortFrames>=2)fastDisplay=true;
    else if(++samples<7)sampleId=requestAnimationFrame(sampleFrame);
  }
  let sampleId=requestAnimationFrame(sampleFrame);
  let pendingMode;
  function cancelMode(){
    if(pendingMode!==undefined)cancelAnimationFrame(pendingMode);
    pendingMode=undefined;
  }
  signal.addEventListener('abort',()=>{
    cancelAnimationFrame(sampleId);
    cancelMode();
  },{once:true});
  function setMode(mode,{share=true,recipe}={}){
    cancelMode();
    state.mode=mode;
    for(const t of root.querySelectorAll('[role=tab]')){const on=t.dataset.mode===mode;t.setAttribute('aria-selected',on);t.tabIndex=on?0:-1;}
    const bench=$('#fz-bench');bench.setAttribute('aria-labelledby','fz-tab-'+mode);bench.dataset.mode=mode;
    openOrders(false);
    $('[data-find]').value='';$('[data-filter]').value='';
    if(mode==='fuse'&&state.pair)state.first=state.pair.a;
    if(mode==='make'&&state.pair){
      const o=E.outcome({a:E.cards.get(state.pair.a),b:E.cards.get(state.pair.b),itemId:state.itemId,moon:state.moon});
      if(o){state.target=o.persona.id;state.routes=o.via==='gem'?'gem':'plain';}
    }
    // Finish header and result changes before either list measures its viewport.
    const start=prepareList();
    computeRows();
    if(recipe)state.pair=recipe;
    if(!pairListed()){
      pickDefaultPair();
      drawResult(share);
    }else if(recipe||$('[data-out] .fz-warn')){
      // A recipe that missed the old target no longer needs that warning.
      drawResult(share);
    }else{
      // Same cards, item and moon. Only the ready count depends on the mode.
      showReadyCount();
      if(share)shareRecipe();
    }
    drawPairs({reveal:true,resetScroll:true});
    pick.setItems(picks,{start,reveal:true});
  }

  root.querySelector('.fz-tabs').addEventListener('click',e=>{
    const t=e.target.closest('[role=tab]');
    if(!t)return;
    cancelMode();
    const mode=t.dataset.mode;
    if(mode===state.mode)return;
    // Keyboard and programmatic activation update tab and focus together.
    if(!e.detail||!fastDisplay)return setMode(mode);
    pendingMode=requestAnimationFrame(()=>{
      pendingMode=undefined;
      setMode(mode);
    });
  });
  root.querySelector('.fz-tabs').addEventListener('keydown',e=>{
    if(e.key!=='ArrowLeft'&&e.key!=='ArrowRight')return;
    const next=state.mode==='make'?'fuse':'make';setMode(next);root.querySelector(`[data-mode=${next}]`).focus();
  });
  $('[data-find]').addEventListener('input',()=>drawList());
  $('[data-list]').addEventListener('click',e=>{
    const b=e.target.closest('button[data-id]');if(!b)return;
    const id=+b.dataset.id;
    if(state.mode==='make'){
      if(state.target===id)return;
      state.target=id;
      state.routes=preferredRoute(id);
    }
    else{if(state.first===id)return;state.first=id;}
    markPick();newPairs();
  });

  $('[data-order-toggle]').addEventListener('click',()=>openOrders($('[data-orders]').hidden));
  $('[data-orders]').addEventListener('click',e=>{
    const b=e.target.closest('[data-order]');if(!b)return;
    openOrders(false);chooseOrder(b.dataset.order===''?null:+b.dataset.order);$('[data-order-toggle]').focus();
  });
  $('[data-orders]').addEventListener('keydown',e=>{
    if(e.key==='Escape'){e.preventDefault();openOrders(false);$('[data-order-toggle]').focus();return;}
    // Arrow keys walk the choices as well as Tab does.
    const step={ArrowDown:1,ArrowRight:1,ArrowUp:-1,ArrowLeft:-1}[e.key];if(!step)return;
    const all=[...$('[data-orders]').querySelectorAll('button')],at=all.indexOf(document.activeElement);
    e.preventDefault();all[(at+step+all.length)%all.length].focus();
  });
  $('[data-order-chip]').addEventListener('click',e=>{if(e.target.closest('[data-order-clear]')){chooseOrder(null);$('[data-find]').focus();}});
  // Keep the guide's Escape shortcut out of these two popovers.
  $('[data-fusion-key]').outerHTML=fusionKey();
  const legend=$('.fz-legend');
  legend.setAttribute('data-owns-escape','');
  legend.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&legend.open){
      e.preventDefault();
      legend.open=false;
      legend.querySelector('summary').focus();
    }
  },{signal});
  document.addEventListener('pointerdown',e=>{
    if(root.hidden)return;
    if(!$('[data-orders]').hidden&&!e.target.closest('.fz-findrow'))openOrders(false);
    if(legend.open&&!legend.contains(e.target))legend.open=false;
  },{signal});
  $('.fz-findrow').addEventListener('focusout',e=>{if(e.relatedTarget&&!e.currentTarget.contains(e.relatedTarget))openOrders(false);});

  $('[data-routes]').addEventListener('click',e=>{
    const b=e.target.closest('[data-route]');if(!b||state.routes===b.dataset.route)return;
    state.routes=b.dataset.route;computeRows();pickDefaultPair();drawPairs({resetScroll:true});drawResult();
  });
  $('[data-filter]').addEventListener('input',()=>drawPairs({resetScroll:true}));
  $('[data-pairs]').addEventListener('click',e=>{
    // Marks sit above the stretched button for their own hover text.
    const b=e.target.closest('button[data-row]')||e.target.closest('.fz-mark')?.closest('.fz-row')?.querySelector('button[data-row]');
    if(!b||b.getAttribute('aria-disabled')==='true')return;
    const r=state.rows[+b.dataset.row];
    state.pair={a:r.a.id,b:r.b.id};
    if(state.mode==='make')applyNeed(r);
    markPairs();drawResult();
  });
  function setItem(id){
    state.itemId=id;
    if(only&&id&&!save.bag[id]){only=false;$('[data-only]').checked=false;drawList();computeRows();drawPairs();}
    if(state.mode==='fuse'){computeRows();if(!pairListed())pickDefaultPair();drawPairs();}
    drawResult();
  }
  const picker=createItemPicker($('[data-item]'),setItem,signal);
  function closeDialogs(){
    cancelMode();
    root.removeAttribute('data-pointer');
    picker.close();
    if($('dialog').open)$('dialog').close();
  }
  // The × hides once the item is gone, so focus moves to the item box beside it.
  $('[data-item-clear]').addEventListener('click',()=>{setItem(0);$('[data-item]').focus();});
  $('[data-moons]').addEventListener('click',e=>{const b=e.target.closest('[data-moon]');if(!b)return;state.moon=+b.dataset.moon;drawResult();b.focus();});
  $('[data-moons]').addEventListener('keydown',e=>{
    const step={ArrowRight:1,ArrowDown:1,ArrowLeft:-1,ArrowUp:-1}[e.key];if(!step)return;e.preventDefault();
    state.moon=(state.moon+step+9)%9;drawResult();root.querySelector(`[data-moon="${state.moon}"]`).focus();
  });
  $('[data-out]').addEventListener('click',e=>{
    if(!e.target.closest('[data-swap]'))return;
    state.pair={a:state.pair.b,b:state.pair.a};
    if(state.mode==='fuse'){
      state.first=state.pair.a;markPick();
      const at=picks.findIndex(x=>x.id===state.first);if(at>=0)pick.reveal(at);
      computeRows();$('[data-filter]').value='';drawPairs({reveal:true,resetScroll:true});
    }
    drawResult();root.querySelector('[data-swap]')?.focus();
  });

  moons();
  let save=null,only=false,member=null,hand=new Set(),available=new Map();
  const names=D.characterOrder.map(key=>W.characters[key]);
  const roster=names.map((_,i)=>({id:i+1}));
  const title=m=>names[m.id-1];
  const character=id=>save?.members.find(m=>m.id===id)??roster[id-1];
  function syncRoster(){
    member=character(member?.id??1);
    const select=$('[data-member]');
    select.replaceChildren(...roster.map(({id})=>{
      const m=character(id);
      return new Option(title(m)+(m.level?' · Lv '+m.level:''),id);
    }));
    select.value=String(member.id);
  }
  const savedPhase=()=>D.moon.fold[save.moon];
  const savedMoon=$('[data-saved-moon]');
  const phaseIcon=new Image(24,24);
  phaseIcon.alt='';
  savedMoon.prepend(phaseIcon);
  const ready=r=>hand.has(r.a.id)&&hand.has(r.b.id)&&(!r.need.length||r.need.some(id=>save.bag[id]));
  const roomFull=()=>save.room.length===16;
  const enough=p=>p.level<=member.level+10;
  const canMake=p=>!!member.level&&!roomFull()&&enough(p)&&!save.stock.includes(p.id)&&available.has(p.id);
  const affinityFilter=$('[data-affinity]'),hints=$('[data-hints]');
  const listHints=()=>!!save&&hints.checked&&!only;
  const matchesFit=p=>!affinityFilter.value||!!p&&affinityFilter.value.includes(String(rank(p)));
  const eligible=p=>matchesFit(p)&&(!only||canMake(p));
  function catalog(make){
    if(make)return PERSONAS.filter(eligible);
    return only?CARDS.filter(c=>hand.has(c.id)):CARDS;
  }
  const rank=p=>p.affinity[member.id-1];
  const affinityLabel=p=>esc(W.affinity[rank(p)]);
  const affinityHelp=p=>esc(W.affinityHelp[rank(p)]);
  function affinityDetail(p){
    const under=rank(p)>0&&Number.isInteger(member.personaLevel)&&member.personaLevel<p.level;
    const detail=under?'Needs Persona Lv '+p.level+' to equip · Current '+member.personaLevel:affinityHelp(p);
    return '<div class="fz-fit-detail"><b>'+esc(title(member))+' · '+affinityLabel(p)+' affinity</b><span>'+detail+'</span></div>';
  }
  function personaHint(p){
    let status='';
    if(listHints()){
      if(save.stock.includes(p.id))status='Owned';
      else if(member.level&&!enough(p))status='Locked';
      else if(canMake(p))status='Ready';
    }
    if(!status)return {attrs:'',description:''};
    const text=status==='Locked'?'Locked · '+esc(title(member))+' needs Lv '+(p.level-10):status;
    return {attrs:' data-state="'+status+'" data-tip="'+text+'"',
      description:'<span class="fz-hidden"> '+text+' </span>'};
  }
  function personaLevel(p){
    return '<span class="fz-level-fit"><small class="fz-level-value">'+level(p.level)+'</small>'+
      '<small class="fz-fit-value" data-rank="'+rank(p)+'" data-tip="'+affinityHelp(p)+'">'+
      '<span class="fz-hidden">'+esc(title(member))+' affinity </span>'+affinityLabel(p)+'</small></span>';
  }
  function cardStatus(c){
    if(!listHints())return '';
    return hand.has(c.id)?'<small class="fz-held">In hand</small>':'<small class="fz-missing">Missing</small>';
  }
  function preferredRoute(id){
    const recipes=available.get(id);
    return recipes?.every(r=>r.via==='gem')?'gem':'plain';
  }
  // A round trip usually returns to the same Persona. Only the raw
  // recipes are independent of the current inventory and character.
  let lastRecipes;
  function orderedRecipes(p){
    if(only)return available.get(p.id)??[];
    if(lastRecipes?.persona!==p)lastRecipes={persona:p,rows:E.recipes(p)};
    const rows=lastRecipes.rows;
    if(!save)return rows;
    const rank=r=>Number(ready(r))*3+Number(hand.has(r.a.id))+Number(hand.has(r.b.id));
    return rows.slice().sort((a,b)=>rank(b)-rank(a));
  }
  function showReadyCount(){
    $('[data-total]').textContent=save&&!member.level?'—':
      save&&state.mode==='make'?String(PERSONAS.filter(p=>canMake(p)&&matchesFit(p)).length):'';
  }
  function renderStatus(o){
    const box=$('[data-check]');
    showReadyCount();
    $('.fz-only').dataset.tip=save&&!member.level?'No saved level for '+title(member):'';
    $('[data-only]').checked=only;
    box.hidden=!save||!!affinityFilter.value&&!state.rows.length;
    if(!save)return;
    const manual=state.moon!==savedPhase();
    savedMoon.disabled=!manual;
    savedMoon.dataset.tip=manual?'Reset to saved moon phase':'Saved moon phase';
    savedMoon.querySelector('.reset-label').hidden=!manual;
    for(const b of root.querySelectorAll('[data-card]')){
      const id=+b.dataset.card;
      b.setAttribute('aria-pressed',String(id===state.pair?.a||id===state.pair?.b));
      b.dataset.pick=id===state.pair?.a?'1':id===state.pair?.b?'2':'';
    }
    const issues=[];
    if(roomFull())issues.push('Velvet Room full');
    if(hand.size<2)issues.push('Need two different spell cards');
    if(o){
      const p=o.persona;
      const lack=[o.a,o.b].filter(c=>!hand.has(c.id)).map(c=>c.name);
      if(lack.length&&hand.size>=2)issues.push('Missing '+lack.join(' and '));
      if(state.itemId&&!save.bag[state.itemId])issues.push('No '+E.items.get(state.itemId).name+' in bag');
      if(!member.level)issues.push('No saved level for '+title(member));
      else if(!enough(p))issues.push(title(member)+' needs Lv '+o.needs);
      if(save.stock.includes(p.id))issues.push(p.name+' already owned');
    }else if(!issues.length)issues.push('No usable pair selected');
    box.classList.toggle('ready',!issues.length);
    box.textContent=issues.join(' · ')||(manual?'Ready · Moon changed':'Ready to fuse')+' · '+title(member)+' Lv '+member.level;
  }
  function populate(){
    hand=new Set(save.cards);
    available=readyRecipes(E,PERSONAS,CARDS.filter(c=>hand.has(c.id)),save.bag);
    $('[data-size]').textContent='Hand '+save.cards.length+'/12';
    $('[data-room]').textContent='Velvet Room · '+save.room.length+'/16 stored';
    const direction=save.moon>8?' waning':save.moon>0&&save.moon<8?' waxing':'';
    phaseIcon.src='assets/stats/moon-'+savedPhase()+'.webp';
    $('[data-phase-name]').textContent=D.moon.phases[savedPhase()]+direction;
    $('[data-stock]').innerHTML=[['Stored with Igor',save.room],['Outside the Velvet Room',save.stock.filter(id=>!save.room.includes(id))]]
      .map(([label,ids])=>'<h3>'+label+' · '+ids.length+'</h3><div class="fz-stock">'+
        ids.map(id=>'<span><img alt="" loading="lazy" width="256" height="384" src="assets/personas/'+id+'.webp">'+entryLink('personas',E.personas.get(id))+'</span>').join('')+'</div>').join('');
    $('[data-sprites]').innerHTML=save.cards.map(id=>{
      const name=esc(E.cards.get(id).name);
      return '<button type="button" data-card="'+id+'" aria-label="First card, '+name+'" data-tip="'+name+'"><img alt="" width="34" height="34" src="assets/demons/'+id+'.png"></button>';
    }).join('');
  }
  function updateScope(reset=false,{share=true,recipe,route}={}){
    $('.fz-only').hidden=$('[data-room]').hidden=savedMoon.hidden=$('[data-hand]').hidden=!save;
    const list=save?PERSONAS.filter(canMake):[];
    if(!save||!list.length)only=false;
    $('[data-total]').textContent=list.length;
    $('[data-only]').disabled=!list.length;
    $('[data-only]').checked=only;
    if(reset){
      state.moon=savedPhase();state.itemId=0;state.mode='make';
      const best=list.find(p=>p.id===state.target)||list[0];
      if(best)state.target=best.id;
    }
    if(only&&!list.some(p=>p.id===state.target))state.target=list[0].id;
    if(only&&!hand.has(state.first))state.first=save.cards[0];
    if(only&&state.itemId&&!save.bag[state.itemId])state.itemId=0;
    state.orders={make:null,fuse:null};
    state.pair=null;
    state.routes=route||preferredRoute(state.target);
    itemOptions();setMode(state.mode,{share,recipe});
  }
  $('[data-only]').onchange=e=>{only=e.target.checked;updateScope()};
  function refreshFilters(share=true){
    if(save){
      const any=PERSONAS.some(canMake);
      if(!any)only=false;
      $('[data-only]').disabled=!any;
    }
    if(state.mode==='make'&&!orderChoices().some(g=>g.id===state.orders.make))state.orders.make=null;
    drawList({reveal:true});computeRows();
    if(!pairListed())pickDefaultPair();
    drawPairs({reveal:true});drawResult(share);
  }
  $('[data-member]').onchange=e=>{
    member=character(+e.target.value);
    refreshFilters();
  };
  affinityFilter.onchange=()=>refreshFilters();
  const hintsKey='persona:ulus10432:fusion:hints';
  try{hints.checked=localStorage.getItem(hintsKey)!=='off';}catch{}
  hints.onchange=()=>{
    try{localStorage.setItem(hintsKey,hints.checked?'on':'off');}catch{}
    if(!save||only)return;
    omit($('[data-key]'),state.mode!=='make'||!listHints());
    pick.refreshRows();
    pairs.refreshRows();
  };
  $('[data-room]').onclick=()=>$('dialog').showModal();
  savedMoon.onclick=e=>{
    state.moon=savedPhase();
    drawResult();
    if(!e.detail)$('[data-moon][aria-checked=true]').focus();
  };
  $('[data-sprites]').onclick=e=>{
    const button=e.target.closest('[data-card]');if(!button)return;
    state.first=+button.dataset.card;state.pair=null;state.orders.fuse=null;state.itemId=0;
    setMode('fuse');
  };
  let previous;
  observeSlot(({data,slot:slotName})=>{
    const next=fusionData(data,E,D.characterOrder.length);
    const slot=slotName?.match?.(/(\d{4})$/)?.[1];
    $('[data-name]').textContent=next?(slot?'Slot '+slot:'Numbered save'):
      data?'Refresh or reimport your numbered save in the Save tracker to load your cards and items.':
      'Import a numbered save in the Save tracker to see what you can fuse.';
    const signature=JSON.stringify(next);
    if(signature===previous)return;
    previous=signature;
    const wasActive=!!save;
    const resetMoon=!save||state.moon===savedPhase();
    save=next;
    syncRoster();
    if(save){
      if(resetMoon)state.moon=savedPhase();
      populate();
    }else{
      closeDialogs();
      only=false;hand.clear();available.clear();
      $('[data-sprites]').replaceChildren();
      $('[data-stock]').replaceChildren();
      if(wasActive){state.itemId=0;state.moon=8;}
    }
    // In the full catalog, a refreshed hand changes availability and ranking,
    // but leaves the current pair, search terms and manual moon valid.
    if(wasActive&&save&&!only){
      itemOptions();
      refreshFilters(false);
    }else updateScope(!wasActive&&!!save,{share:false});
  },signal);
  // An explicit guide link takes priority over a previous search, pair or item.
  // Keep the reader's character, moon and hints.
  function selectEntry(kind,slug){
    const make=kind==='personas';
    const entry=(make?PERSONAS:CARDS).find(x=>x.slug===slug);
    if(!entry)return;
    state.mode=make?'make':'fuse';
    if(make)state.target=entry.id;
    else state.first=entry.id;
    state.itemId=0;
    only=false;
    affinityFilter.value='';
    updateScope(false,{share:false});
  }
  // Shared links contain only public game IDs. Validate the pair against
  // the engine's current rows, even when both card IDs exist independently.
  function restore(params){
    const mode=params.get('mode');
    if(mode!=='make'&&mode!=='fuse')return;
    const number=key=>/^\d+$/.test(params.get(key))?Number(params.get(key)):NaN;
    const target=number('target'),first=number('first'),a=number('a'),b=number('b');
    if(mode==='make'?!E.personas.has(target):!E.cards.has(first))return;
    state.mode=mode;
    if(mode==='make')state.target=target;
    else state.first=first;
    const item=number('item'),moon=number('moon');
    state.itemId=E.items.has(item)?item:0;
    state.moon=moon<=8?moon:8;
    only=false;
    affinityFilter.value='';
    const recipe=E.cards.has(a)&&E.cards.has(b)&&(mode==='make'||a===first)?{a,b}:null;
    const route=params.get('route')==='gem'?'gem':'plain';
    updateScope(false,{share:false,recipe,route});
  }
  return {dismiss:closeDialogs,selectEntry,restore};
}
