// The Personas list page (#personas) and the recipe list on each Persona page
// (#personas/<slug>). personas.cjs ships the toolbar, an empty list and the
// rows with the fusion tables as JSON. This module owns the list's state
// (view, sort, direction and each view's columns, kept in localStorage; the
// filter and arcana last as long as the page) and draws the chosen view. The
// Persona pages are static HTML; setupPersonaPage fills in their recipes, and
// setupDemonFusion fills the Fusion list on a demon page from the same tables.
// The markup reuses the Demons list's demon-* classes (demons.css).
import {skillLink} from './skill-links.mjs';
import {catalogProgress} from './compendium.mjs';
import {guide} from '../guide/guide-root.js';

const KEY='persona:ulus10432:personas:v1';
const lists=new WeakMap(),pages=new WeakSet();
const fold=s=>s.normalize('NFKD').replace(/\p{M}/gu,'').replace(/[‘’]/g,"'").toLowerCase();
const esc=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const number=n=>n.toLocaleString('en-US');
const fill=(text,values)=>text.replace(/\{(\w+)\}/g,(m,k)=>values[k]??m);
// Damage taken, most protective first: absorb, reflect, null, then the multipliers.
const RESIST_RANK=[0,.25,.5,.75,1,1.25,1.5,1.75,2,2.5,-1,-2,-3,-4,-5,-6];
const resistClass=code=>code===4?'normal':code===0?'null':code<4?'resist':code<10?'weak':code<13?'reflect':'absorb';
const STATS=['st','vi','dx','ag','lu','ma','md'];

let cached;
function readData(){
  if(cached)return cached;
  const source=guide?.querySelector('article[data-page=personas] .persona-data');
  cached=source?JSON.parse(source.textContent):null;
  return cached;
}

// Column definitions: the group they sit in, the value they sort by and the
// cell they draw. Affinity is a0..a8 in character order; resistances are
// r0..r27 in the data's physical+magic order.
function columnSet(data){
  const {copy}=data,C=copy.columns;
  const col=(key,group,kind,sort,cell,label=C[key])=>({key,group,kind,label,sort,cell});
  const text=v=>v?esc(v):'—';
  const subtypeName=p=>p.subtype?copy.subtypes[p.subtype]:copy.normalType;
  const cols=[
    col('arcana','basics','text',p=>p.arcanaId,p=>esc(p.arcana)),
    col('level','basics','num',p=>p.level,p=>p.level),
    col('sp','basics','num',p=>p.sp,p=>p.sp),
    col('type','basics','text',p=>copy.types[p.type],p=>esc(copy.types[p.type])),
    col('subtype','basics','text',subtypeName,p=>esc(subtypeName(p))),
    ...STATS.map(k=>col(k,'stats','num',p=>p[k],p=>number(p[k]))),
    ...STATS.map((k,i)=>col(k+'8','rank8','num',p=>p.r8[i],p=>number(p.r8[i]))),
  ];
  data.characters.forEach((c,i)=>cols.push({key:'a'+i,group:'affinity',kind:'affinity',label:copy.characters[c],
    sort:p=>p.affinity[i],code:p=>p.affinity[i]}));
  [...data.physical,...data.magic].forEach((name,i)=>cols.push({key:'r'+i,group:i<data.physical.length?'physical':'magic',
    kind:'resist',label:name,sort:p=>RESIST_RANK[p.resist[i]],code:p=>p.resist[i]}));
  cols.push(col('how','more','text',p=>p.ways.map(w=>copy.how[w]).join(', '),p=>esc(p.ways.map(w=>copy.how[w]).join(', '))));
  cols.push(col('totem','more','text',p=>p.totem?p.totem.name:'',p=>text(p.totem&&p.totem.name)));
  cols.push(col('returns','more','text',p=>p.returns,p=>esc(p.returns)));
  // A Persona whose one recipe passes no skill can't inherit at all, whatever its categories (P6-1).
  cols.push(col('refuses','more','text',p=>p.pairNoSkill?99:p.refuses.length,p=>p.pairNoSkill?esc(copy.noInherit):
    p.refuses.length?p.refuses.map(r=>esc(copy.refuses[r]).replace(/\b(Outoma|Liftoma|Estoma|Traesto|Eiha|Mudo|Alpha Blaster|Omega Cluster)\b/g,s=>skillLink(s,esc))).join(', '):esc(copy.none)));
  cols.push(col('skills','more','text',p=>p.skills.map(s=>s.name).join(' '),p=>p.skills.map(s=>skillLink(s.name,esc)).join(', ')));
  return new Map(cols.map(c=>[c.key,c]));
}

// Resistances view: fixed widths (rem) for every other column; the resistance
// columns share what is left equally, never under MIN_RESIST, as on the Demons page.
const WIDTHS={arcana:5.5,level:2.5,sp:3.5,type:5,subtype:5.5,st:2.75,vi:2.75,dx:2.75,ag:2.75,lu:2.75,ma:3.25,md:3.25,
  st8:3.25,vi8:3.25,dx8:3.25,ag8:3.25,lu8:3.25,ma8:3.5,md8:3.5,how:9,totem:8,returns:9,refuses:12,skills:16};
const NAME_WIDTH=10,MIN_RESIST=1.34375,MIN_AFFINITY=3,PAD_WIDTH=2.375;

const DEFAULTS={
  table:['arcana','level','sp','st','vi','dx','ag','lu','ma','md','type','how'],
  resist:['level',...Array.from({length:28},(_,i)=>'r'+i)],
};

function loadPrefs(columns){
  let saved={};
  try{saved=JSON.parse(localStorage.getItem(KEY))||{};}catch{}
  const keep=list=>Array.isArray(list)?list.filter(k=>columns.has(k)):undefined;
  return {
    view:['table','resist','lineup'].includes(saved.view)?saved.view:'table',
    sort:saved.sort==='arcana'||saved.sort==='name'||columns.has(saved.sort)?saved.sort:'arcana',
    desc:saved.desc===true,
    columns:{table:keep(saved.columns?.table)||[...DEFAULTS.table],resist:keep(saved.columns?.resist)||[...DEFAULTS.resist]},
  };
}

export function setupPersonas(page,signal,observeSlot){
  if(lists.has(page))return;
  const progress=catalogProgress(page,false);
  const data=readData();
  const {copy}=data,L=copy.labels;
  const columns=columnSet(data);
  const prefs=loadPrefs(columns);
  const save=()=>{try{localStorage.setItem(KEY,JSON.stringify(prefs));}catch{}};
  const el={
    input:page.querySelector('.demon-filter input'),arcana:page.querySelector('[data-persona-arcana]'),
    sort:page.querySelector('[data-persona-sort]'),direction:page.querySelector('[data-persona-direction]'),
    views:page.querySelector('.demon-views'),picker:page.querySelector('[data-persona-columns]'),
    list:page.querySelector('[data-persona-list]'),empty:page.querySelector('.demon-empty'),
    count:page.querySelector('.demon-count'),
  };
  const toggle=el.picker.querySelector('button'),panel=el.picker.querySelector('.demon-column-panel');
  const baseSorts=Array.from(el.sort.options,o=>o.value);
  const search=new Map(data.personas.map(p=>[p,fold([p.name,p.arcana,copy.types[p.type],p.subtype?copy.subtypes[p.subtype]:copy.normalType,p.returns,p.totem?.name,
    ...p.skills.map(s=>s.name),...p.ways.map(w=>copy.how[w]),...p.gems.flatMap(r=>r.names),
    ...p.affinity.flatMap((a,i)=>a?[copy.characters[data.characters[i]]]:[])].filter(Boolean).join(' '))]));
  const order=new Map(data.personas.map((p,i)=>[p,i])); // arcana, then level

  function rows(){
    const words=fold(el.input.value.trim()).split(/\s+/).filter(Boolean);
    const arcana=el.arcana.value;
    const list=data.personas.filter(p=>progress.matches(p.id)&&(!arcana||p.arcana===arcana)&&words.every(w=>search.get(p).includes(w)));
    const dir=prefs.desc?-1:1;
    if(prefs.sort==='arcana')return prefs.desc?list.reverse():list;
    const get=prefs.sort==='name'?p=>fold(p.name):columns.get(prefs.sort).sort;
    return list.sort((a,b)=>{
      const x=get(a),y=get(b);
      const c=typeof x==='number'&&typeof y==='number'?x-y:String(x).localeCompare(String(y));
      return c*dir||order.get(a)-order.get(b);
    });
  }
  // Grouped by arcana only in arcana order; an arcana heading makes the Arcana column redundant.
  const grouped=()=>prefs.sort==='arcana';
  const visible=()=>prefs.columns[prefs.view].map(k=>columns.get(k)).filter(c=>c&&!(grouped()&&c.key==='arcana'));

  function header(c){
    const sorted=prefs.sort===(c?c.key:'name');
    const label=c?c.label:copy.columns.name;
    const cls=c?(c.kind==='text'?'':' class="'+(c.kind==='resist'?'r-head':'num')+'"'):' class="c-name"';
    return '<th scope="col"'+cls+(sorted?' aria-sort="'+(prefs.desc?'descending':'ascending')+'"':'')+'>'+
      '<button type="button" data-sort="'+(c?c.key:'name')+'"><span>'+esc(label)+'</span></button></th>';
  }
  function cell(c,p){
    if(c.kind==='resist'){
      const code=c.code(p),[short,,long]=copy.resist[code];
      return '<td class="r r-'+resistClass(code)+'" data-tip="'+esc(long)+'">'+
        (code===4?'<span aria-hidden="true">—</span><span class="sr-only">'+esc(long)+'</span>':esc(short))+'</td>';
    }
    if(c.kind==='affinity'){
      const a=c.code(p),[short,,long]=copy.affinity[a];
      return '<td class="aff a'+a+'" data-tip="'+esc(long)+'">'+(a?esc(short):'<span aria-hidden="true">—</span><span class="sr-only">'+esc(long)+'</span>')+'</td>';
    }
    // The longer text columns wrap, so the table keeps to the Guide's width.
    return '<td'+(c.kind==='num'?' class="num"':c.group==='more'?' class="c-wrap"':'')+'>'+c.cell(p)+'</td>';
  }
  const thumb=p=>'<img src="assets/personas/'+p.id+'-s.webp" width="64" height="96" alt="" loading="lazy" decoding="async">';
  function table(list){
    const cols=visible();
    // A spacer column after a last resistance column holds its slanted header.
    const pad=cols.at(-1)?.kind==='resist';
    let open='<table class="demon-table persona-table">';
    if(prefs.view==='resist'){
      const width=c=>c.kind==='resist'?MIN_RESIST:c.kind==='affinity'?MIN_AFFINITY:WIDTHS[c.key];
      const min=cols.reduce((sum,c)=>sum+width(c),NAME_WIDTH+(pad?PAD_WIDTH:0));
      open='<table class="demon-table demon-matrix persona-table" style="min-width:'+min+'rem"><colgroup><col style="width:'+NAME_WIDTH+'rem">'+
        cols.map(c=>c.kind==='resist'?'<col>':'<col style="width:'+width(c)+'rem">').join('')+
        (pad?'<col style="width:'+PAD_WIDTH+'rem">':'')+'</colgroup>';
    }
    const spacer=tag=>pad?'<'+tag+' class="r-pad" aria-hidden="true"></'+tag+'>':'';
    return '<div class="demon-scroll">'+open+'<thead><tr>'+header(null)+cols.map(header).join('')+spacer('th')+'</tr></thead><tbody>'+
      list.map(p=>'<tr><th scope="row" class="c-name"><a href="#personas/'+p.slug+'"><span class="persona-thumb">'+thumb(p)+'</span>'+
        '<span>'+esc(p.name)+progress.marks(p.id)+'</span></a></th>'+cols.map(c=>cell(c,p)).join('')+spacer('td')+'</tr>').join('')+'</tbody></table></div>';
  }
  // Cards stand in a row per arcana, as the fusion screen deals them.
  function lineup(list){
    const extra=prefs.sort!=='arcana'&&prefs.sort!=='name'&&prefs.sort!=='level'?columns.get(prefs.sort):null;
    const value=p=>extra.kind==='resist'?esc(copy.resist[extra.code(p)][0]):extra.kind==='affinity'?esc(copy.affinity[extra.code(p)][0]):extra.cell(p);
    return '<ul class="demon-lineup persona-lineup">'+list.map(p=>'<li><a href="#personas/'+p.slug+'">'+
      '<img src="assets/personas/'+p.id+'.webp" width="96" height="144" alt="" loading="lazy" decoding="async">'+
      '<span class="demon-lineup-name">'+esc(p.name)+'</span>'+
      '<span class="demon-lineup-meta">'+esc(L.level.replace('{level}',p.level))+'</span>'+progress.marks(p.id)+
      (extra?'<span class="demon-lineup-meta">'+esc(extra.label)+' '+value(p)+'</span>':'')+
      '</a></li>').join('')+'</ul>';
  }
  const members=n=>(n===1?L.member:L.members).replace('{count}',n);

  function draw(){
    const list=rows();
    const body=prefs.view==='lineup'?lineup:table;
    if(grouped()){
      const arcana=prefs.desc?[...data.arcana].reverse():data.arcana;
      el.list.innerHTML=arcana.map(a=>{
        const group=list.filter(p=>p.arcana===a);
        return group.length?'<section class="demon-group"><h2>'+esc(a)+' <span class="demon-group-count">'+
          esc(members(group.length))+'</span></h2>'+body(group)+'</section>':'';
      }).join('');
    }else el.list.innerHTML=list.length?'<section class="demon-group">'+body(list)+'</section>':'';
    el.list.dataset.view=prefs.view;
    el.empty.hidden=list.length>0;
    el.count.textContent=list.length+' / '+data.personas.length;
  }

  function syncControls(){
    if(!baseSorts.includes(prefs.sort)&&!el.sort.querySelector('[data-extra]')){
      el.sort.insertAdjacentHTML('beforeend','<option data-extra></option>');
    }
    const extra=el.sort.querySelector('[data-extra]');
    if(extra){
      if(baseSorts.includes(prefs.sort))extra.remove();
      else{extra.value=prefs.sort;extra.textContent=columns.get(prefs.sort).label;}
    }
    el.sort.value=prefs.sort;
    const label=prefs.desc?L.descending:L.ascending;
    el.direction.setAttribute('aria-label',label);
    el.direction.dataset.tip=label;
    el.direction.classList.toggle('is-up',!prefs.desc);
    for(const radio of el.views.querySelectorAll('input'))radio.checked=radio.value===prefs.view;
    // Columns apply to the table views only.
    el.picker.hidden=prefs.view==='lineup';
    if(el.picker.hidden)closePanel(false);
    else if(!panel.hidden)fillPanel();
  }

  const same=(a,b)=>a.length===b.length&&a.every((k,i)=>k===b[i]);
  function fillPanel(){
    const chosen=new Set(prefs.columns[prefs.view]);
    const groups=Object.entries(copy.groups).map(([group,title])=>{
      const items=[...columns.values()].filter(c=>c.group===group);
      return '<fieldset><legend>'+esc(title)+'</legend>'+items.map(c=>
        '<label><input type="checkbox" value="'+c.key+'"'+(chosen.has(c.key)?' checked':'')+'><span>'+esc(c.label)+'</span></label>').join('')+
        '</fieldset>';
    }).join('');
    panel.innerHTML='<div class="demon-panel-head"><strong>'+esc(L.columnsTitle)+'</strong>'+
      '<button type="button" data-reset hidden>'+esc(L.reset)+'</button>'+
      '<button type="button" data-close aria-label="'+esc(L.close)+'"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>'+
      '<div class="demon-panel-groups">'+groups+'</div>';
    showReset();
  }
  // Reset shows only when the view's columns differ from its defaults.
  function showReset(){
    panel.querySelector('[data-reset]').hidden=same(prefs.columns[prefs.view],DEFAULTS[prefs.view]);
  }
  function openPanel(){
    fillPanel();
    panel.hidden=false;
    toggle.setAttribute('aria-expanded','true');
    panel.querySelector('input')?.focus();
  }
  function closePanel(focus=true){
    if(panel.hidden)return;
    panel.hidden=true;
    toggle.setAttribute('aria-expanded','false');
    if(focus)toggle.focus();
  }

  function setSort(key,desc){
    prefs.sort=key;
    prefs.desc=desc;
    save();syncControls();draw();
  }
  // Text columns sort A to Z first; numbers, affinity and resistances start from the top.
  const startsDescending=c=>c?c.kind!=='text':false;
  el.input.addEventListener('input',draw,{signal});
  el.arcana.addEventListener('change',draw,{signal});
  el.sort.addEventListener('change',()=>setSort(el.sort.value,startsDescending(columns.get(el.sort.value))),{signal});
  el.direction.addEventListener('click',()=>setSort(prefs.sort,!prefs.desc),{signal});
  el.views.addEventListener('change',event=>{
    prefs.view=event.target.value;
    save();syncControls();draw();
  },{signal});
  el.list.addEventListener('click',event=>{
    const button=event.target.closest('[data-sort]');
    if(!button)return;
    const key=button.dataset.sort,c=columns.get(key);
    const desc=prefs.sort===key?!prefs.desc:startsDescending(c);
    setSort(key,desc);
    el.list.querySelector('[data-sort="'+key+'"]')?.focus();
  },{signal});
  toggle.addEventListener('click',()=>panel.hidden?openPanel():closePanel(),{signal});
  panel.addEventListener('change',event=>{
    const box=event.target.closest('input[type=checkbox]');
    if(!box)return;
    // Keep the order of the definitions, whatever order the boxes were ticked in.
    const chosen=new Set(prefs.columns[prefs.view]);
    if(box.checked)chosen.add(box.value);else chosen.delete(box.value);
    prefs.columns[prefs.view]=[...columns.keys()].filter(k=>chosen.has(k));
    save();draw();showReset();
  },{signal});
  panel.addEventListener('click',event=>{
    if(event.target.closest('[data-close]'))return closePanel();
    if(event.target.closest('[data-reset]')){
      prefs.columns[prefs.view]=[...DEFAULTS[prefs.view]];
      save();draw();
      const chosen=new Set(prefs.columns[prefs.view]);
      for(const box of panel.querySelectorAll('input[type=checkbox]'))box.checked=chosen.has(box.value);
      showReset();
      // Reset hides itself, so focus moves to the first box.
      panel.querySelector('input')?.focus();
    }
  },{signal});
  el.picker.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&!panel.hidden){event.stopPropagation();closePanel();}
  },{signal});

  lists.set(page,{draw});
  signal.addEventListener('abort',()=>lists.delete(page),{once:true});
  syncControls();
  progress.start(draw,observeSlot,signal);
}

// --- Fusion, as the game resolves it without an item (0xE33B8) --------------
// The arcana comes from the cards' races; the result is the lowest-level
// Persona of that arcana above floor((L1+L2)/2)+3 that needs no totem, else
// the highest one that needs none. A totem Persona comes from any pair of its
// arcana with its totem; a paired one only from its two cards and totem.
// Exported for the tests (tools/tests/personas.test.cjs), which check its rows against the game.
export function fusionTools(data){
  const F=data.fusion,byId=new Map(data.personas.map(p=>[p.id,p]));
  const gated=new Set(F.roster);
  const arcanaOf=(a,b)=>F.chart[a.raceId-1][b.raceId-1];
  function result(a,b){
    const A=arcanaOf(a,b);
    if(!A)return 0;
    const [first,count]=F.blocks[A-1],target=Math.floor((a.level+b.level)/2)+3;
    let found=0;
    for(let id=first+count-1;id>=first;id--){
      if(gated.has(id))continue;
      found=id;
      if(byId.get(id).level>target)return id;
    }
    return found;
  }
  // The skill a card passes on (0xE4A78): the card demon's type orders the
  // inheritable groups; the first listed skill the demon knows, the Persona
  // lacks and accepts is the one.
  function inherited(p,card){
    const type=F.raceType[card.raceId-1];
    for(const g of F.inherit.byType[type-1]){
      const [start,count]=F.inherit.groups[g];
      for(let k=start;k<start+count;k++){
        const id=F.inherit.list[k];
        if(!card.skills.includes(id)||p.skills.some(s=>s.id===id)||!p.accepts[F.skills[id].category])continue;
        return id;
      }
    }
    return 0;
  }
  const typePair=(a,b)=>F.typePair[4*(F.raceType[a.raceId-1]-1)+F.raceType[b.raceId-1]-1];
  const orderPair=(a,b)=>F.orderPair[8*F.orderClass[a.raceId-1]+F.orderClass[b.raceId-1]];
  // A Persona's recipes, then its gem routes: pairs that make another Persona of its arcana, which a gem moves
  // onto this one. The card's skill is checked against this Persona, the final result (0xE4A78 after the shift).
  function recipes(p){
    const cards=F.cards,out=[];
    const pair=p.totem?.pair,via=new Map(p.gems.map(r=>[r.from,r.names]));
    for(let i=0;i<cards.length;i++)for(let j=i+1;j<cards.length;j++){
      const a=cards[i],b=cards[j];
      let gems=null;
      if(pair){if(!(pair.includes(a.id)&&pair.includes(b.id)))continue;}
      else if(p.totem){if(arcanaOf(a,b)!==p.arcanaId)continue;}
      else{const id=result(a,b);if(id!==p.id){if(!via.has(id))continue;gems=via.get(id);}}
      out.push({a,b,gems,type:typePair(a,b),order:orderPair(a,b),skills:[inherited(p,a),inherited(p,b)]});
    }
    return out.sort((x,y)=>x.a.level+x.b.level-(y.a.level+y.b.level)||x.a.level-y.a.level||x.a.id-y.a.id||x.b.id-y.b.id);
  }
  // Every plain fusion of one card with each other card, weakest result first.
  function fusions(own){
    const out=[];
    for(const b of F.cards){
      if(b.id===own.id)continue;
      const id=result(own,b);
      if(!id)continue;
      const p=byId.get(id);
      out.push({a:own,b,p,type:typePair(own,b),order:orderPair(own,b),skills:[inherited(p,own),inherited(p,b)]});
    }
    return out.sort((x,y)=>x.p.level-y.p.level||x.b.level-y.b.level||x.b.id-y.b.id);
  }
  return {recipes,fusions,byId};
}

const FIRST=40;
// Sort keys of the fusion lists. rows arrive in the default order (sortBy,
// ascending), and ties keep that order in either direction. Best chips sort
// first: same type, then mixed, then opposed; Like, Fit, Clash, then no skill.
// Rows that pass no skill stay last both ways.
const TYPE_RANK=[1,0,2],ORDER_RANK=[3,0,1,2];
function pairSorts(F){
  const skill=r=>{
    const k=r.order?[0,1].find(k=>r.skills[k]):undefined;
    return k===undefined?null:fold(F.skills[r.skills[k]].name);
  };
  return {
    cards:(x,y)=>x.a.level+x.b.level-(y.a.level+y.b.level)||x.a.level-y.a.level,
    card:(x,y)=>x.b.level-y.b.level,
    persona:(x,y)=>x.p.level-y.p.level,
    type:(x,y)=>TYPE_RANK[x.type]-TYPE_RANK[y.type],
    order:(x,y)=>ORDER_RANK[x.order]-ORDER_RANK[y.order],
    skill:{last:r=>skill(r)===null,compare:(x,y)=>skill(x).localeCompare(skill(y))},
  };
}
// One list of card pairs with its finder, count, sortable headings and Show all
// button (a Persona's recipes, or a demon card's fusions). rows carry
// {a,b,type,order,skills}: a and b are the two cards, skills the skill each card
// could pass on (0 for none). The headings sort only when there is more than one row.
function pairList(box,rows,{text,row,count:counts,sortBy},signal){
  const data=readData(),{copy}=data,T=copy.page;
  const input=box.querySelector('input'),count=box.querySelector('.demon-count'),body=box.querySelector('tbody');
  const empty=box.querySelector('.demon-empty'),more=box.querySelector('.persona-more');
  const heads=[...box.querySelectorAll('th[data-sort-key]')],sorts=pairSorts(data.fusion);
  const sort={key:sortBy,desc:false};
  let open=false;
  function ordered(list){
    if(sort.key===sortBy&&!sort.desc)return list;
    const by=sorts[sort.key],dir=sort.desc?-1:1;
    if(typeof by==='function')return [...list].sort((x,y)=>dir*by(x,y));
    return [...list].sort((x,y)=>by.last(x)-by.last(y)||(by.last(x)?0:dir*by.compare(x,y)));
  }
  function mark(){
    for(const th of heads){
      if(th.dataset.sortKey===sort.key)th.setAttribute('aria-sort',sort.desc?'descending':'ascending');
      else th.removeAttribute('aria-sort');
    }
  }
  function draw(){
    const words=fold(input.value.trim()).split(/\s+/).filter(Boolean);
    const list=ordered(rows.filter(r=>words.every(w=>fold(text(r)).includes(w))));
    const shown=open||words.length?list:list.slice(0,FIRST);
    body.innerHTML=shown.map(row).join('');
    empty.hidden=list.length>0;
    count.textContent=list.length===1&&shown.length===1?counts.one:fill(counts.many,{shown:shown.length,count:list.length});
    more.hidden=shown.length===list.length;
    more.textContent=fill(T.recipesMore,{count:list.length});
  }
  input.addEventListener('input',draw,{signal});
  more.addEventListener('click',()=>{open=true;draw();body.querySelector('tr:nth-child('+(FIRST+1)+') a')?.focus();},{signal});
  if(rows.length>1){
    for(const th of heads){
      const button=document.createElement('button');
      button.type='button';
      button.append(...th.childNodes);
      th.append(button);
    }
    mark();
    box.querySelector('thead').addEventListener('click',event=>{
      const th=event.target.closest('th[data-sort-key]');
      if(!th||!event.target.closest('button'))return;
      const key=th.dataset.sortKey;
      sort.desc=sort.key===key?!sort.desc:false;
      sort.key=key;
      mark();draw();
    },{signal});
  }
  draw();
}
// The cells both lists share: a card, the type and order chips, and the skill
// that can pass on. Card A is the first card picked and card B the second
// (0xE931C). Like and clashing orders pass card B's skill, fitting orders card A's.
function pairCells(data){
  const {copy}=data,T=copy.page,F=data.fusion;
  const none='<span class="persona-none">'+esc(T.noSkill)+'</span>';
  return {
    card:c=>'<a href="#demons/'+c.slug+'">'+esc(c.name)+'</a> <small>'+esc(c.race)+' · '+esc(copy.labels.level.replace('{level}',c.level))+'</small>',
    persona:p=>'<a href="#personas/'+p.slug+'">'+esc(p.name)+'</a> <small>'+esc(p.arcana)+' · '+esc(copy.labels.level.replace('{level}',p.level))+'</small>',
    type:r=>'<span class="persona-type">'+data.marks[r.type][r.order]+'<span>'+esc(T.typeLabels[r.type])+'</span></span>',
    order:r=>esc(T.orderLabels[r.order]),
    skills(r){
      if(!r.order)return none;
      const when=r.order===2?T.pickFirst:T.pickSecond;
      const parts=[0,1].filter(k=>r.skills[k]).map(k=>fill(esc(T.fromCard),{skill:skillLink(F.skills[r.skills[k]].name,esc),card:esc((k?r.b:r.a).name),when:esc(when)}));
      return parts.length?parts.join('<br>'):none;
    },
  };
}
// Fills the recipe list of one Persona page, once per page.
export function setupPersonaPage(page,signal){
  if(pages.has(page))return;
  const box=page.querySelector('[data-persona-recipes]');
  const data=readData();
  if(!box||!data)return;
  pages.add(page);
  const T=data.copy.page,tools=fusionTools(data),cell=pairCells(data);
  const p=tools.byId.get(Number(box.dataset.personaRecipes));
  const withGems=r=>r.gems?'<br><small class="persona-gem">'+esc(fill(T.withGems,{gems:r.gems.length>1?r.gems.slice(0,-1).join(', ')+T.gemOr+r.gems.at(-1):r.gems[0]}))+'</small>':'';
  pairList(box,tools.recipes(p),{
    text:r=>r.a.name+' '+r.b.name+' '+r.a.race+' '+r.b.race+(r.gems?' '+r.gems.join(' '):''),
    row:r=>'<tr><td class="persona-pair">'+cell.card(r.a)+'<br>'+cell.card(r.b)+withGems(r)+'</td>'+
      '<td>'+cell.type(r)+'</td><td>'+cell.order(r)+'</td><td>'+cell.skills(r)+'</td></tr>',
    count:{one:T.recipesOne,many:T.recipesCount},sortBy:'cards',
  },signal);
  signal.addEventListener('abort',()=>pages.delete(page),{once:true});
}
// Fills the Fusion list of one demon page: its spell card with every other card.
export function setupDemonFusion(page,signal){
  if(pages.has(page))return;
  const box=page.querySelector('[data-demon-fusion]');
  const data=readData();
  if(!box||!data)return;
  pages.add(page);
  const T=data.copy.page,tools=fusionTools(data),cell=pairCells(data);
  const own=data.fusion.cards.find(c=>c.id===Number(box.dataset.demonFusion));
  pairList(box,tools.fusions(own),{
    text:r=>r.b.name+' '+r.b.race+' '+r.p.name+' '+r.p.arcana,
    row:r=>'<tr><td class="persona-pair">'+cell.card(r.b)+'</td><td class="persona-pair">'+cell.persona(r.p)+'</td>'+
      '<td>'+cell.type(r)+'</td><td>'+cell.order(r)+'</td><td>'+cell.skills(r)+'</td></tr>',
    count:{one:T.fusionsOne,many:T.fusionsCount},sortBy:'persona',
  },signal);
  signal.addEventListener('abort',()=>pages.delete(page),{once:true});
}
