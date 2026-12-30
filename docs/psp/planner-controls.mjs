import {setLevel,setPersonaLevel,project,assignPoints,pointsLeft,manualValue,rerank} from './planner-growth.mjs';
import {setArtwork} from '../guide/art-size.mjs';
import {spellCode,spellId,spells,targets} from './planner-moves.mjs';
import catalog from './planner-data.mjs';
import {kind,reachable} from './planner-targets.mjs';
import {node,link} from '../tracker/tracker-dom.mjs';
import party from '../party/party-data.mjs';
import tracker from '../tracker/tracker-data.mjs';
import {skillKey} from '../compendium/skill-links.mjs';
import {activeIndices,cardsFor,chosen,example,natural,optimize,reach,scripted,canGuide} from './planner-party.mjs';
import {battleGrid,nextStage} from './boss-encounter.mjs';
import {effects,itemCode,itemId,itemKind,supplies as guided} from './planner-items.mjs';
import {roundLimit} from './planner-trials.mjs';
import {pandoraItems} from './planner-pandora.mjs';
import {rematchItems} from './planner-rematch.mjs';
import {conditions,removeOrders,weaponFor,canAim} from './planner-rounds.mjs';

export const columnText=c=>Number.isInteger(c)?'column '+c:'columns '+Math.floor(c)+'–'+Math.ceil(c);
export const name=m=>m.name||tracker.members[m.id].name;
const persona=p=>party.names.personas[p.id].name;
export function skill(id){
 const text=party.names.skills[id];
 if(!text)return 'Skill '+id;
 const a=link(text,'skills/'+skillKey(text));a.className='skill-link';return a;
}
export function image(src){
 const el=node('img');setArtwork(el,'assets/'+src+'.png');el.alt='';return el;
}
function portrait(m){
 const el=node('img');setArtwork(el,tracker.members[m.id].image);el.alt='';return el;
}
export function button(text,run,style=''){
 const el=node('button',text,style);
 el.type='button';el.onclick=run;
 return el;
}
export function select(label,values,value,change){
 const box=node('label',null,'bp-field'),el=node('select');
 for(const [id,title,disabled] of values){
   const opt=new Option(title,String(id));opt.disabled=!!disabled;el.add(opt);
 }
 el.value=String(value);el.onchange=()=>change(el.value);
 box.append(node('span',label),el);
 return box;
}
function number(label,value,min,max,edit){
 const box=node('label',null,'bp-field'),input=node('input');
 Object.assign(input,{type:'number',inputMode:'numeric',min,max,value});
 input.onchange=()=>{
   if(!input.value||!input.checkValidity()){input.value=value;return;}
   edit(input.valueAsNumber);
 };
 box.append(node('span',label),input);
 return box;
}
const range=n=>Array.from({length:n},(_,i)=>i);
const rankOptions=range(8).map(i=>[i+1,i+1]);
export const commands=['Weapon','Gun','Guard','Manual'];
const orderOptions=commands.map((k,i)=>[i,k,i===3]);
function cardChoices(m){
 const carried=cardsFor(m).map(p=>[p.index,persona(p)+' · R'+p.rank]);
 const others=catalog.stock.filter(s=>((s.fits>>>(2*m.id-2))&3)&&!m.personas.some(p=>p?.id===s.id))
   .sort((a,b)=>a.base[1]-b.base[1]).map(s=>['p'+s.id,persona(s)+' · Lv. '+s.base[1]]);
 return [...carried,...(carried.length?[['-','Other Personas',true]]:[]),...others];
}
function equipCard(m,value){
 if(!value.startsWith('p')){m.equipped=Number(value);return;}
 const p=natural(+value.slice(1));
 let i=m.personas.findIndex(p=>p&&p.original==null);
 if(i<0)i=m.personas.findIndex(p=>!p);
 if(i<0)i=m.personas.length<3?m.personas.length:m.equipped;
 m.personas[i]=p;m.equipped=i;
 setPersonaLevel(m,Math.max(m.personaLevel,p.level));
}
const gearLabels=['Weapon','Gun','Shells','Head','Body','Arms','Feet'];
const abbreviations=['St','Vi','Dx','Ag','Lu'];
const statLabels=['Strength','Vitality','Dexterity','Agility','Luck'];
function allocation(m,change){
 const fields=node('div',null,'bp-allocation');
 const left=pointsLeft(m);
 abbreviations.forEach((stat,i)=>{
   const count=m.growth.picks.filter(x=>x===i).length;
   const box=node('div',null,'bp-stepper'),value=m.base[i];
   const adjust=delta=>change(()=>assignPoints(m,i,delta));
   const control=(delta,label,disabled)=>{
     const el=button(delta>0?'+':'−',()=>adjust(delta));
     el.setAttribute('aria-label',label+' '+statLabels[i]);el.disabled=disabled;
     return el;
   };
   const field=number(stat,value,value-count,Math.min(99,value+left),v=>adjust(v-value));
   const input=field.lastElementChild;
   input.setAttribute('aria-label',statLabels[i]);
   if(count)field.firstElementChild.append(node('b',' +'+count));
   box.append(control(-1,'Remove',!count),field,control(1,'Add',!left||value>=99));
   fields.append(box);
 });
 return fields;
}
function growthFields(m,change){
 const g=m.growth,delta=m.level-g.level;
 const group=node('div',null,'bp-growth'),line=node('div',null,'bp-growth-line');
 const diff=(v,old)=>v>=old?'+'+(v-old):'−'+(old-v);
 const left=pointsLeft(m);
 const summary=delta<0?'Estimated stats':m.id===1
   ?left?left+(left===1?' point left':' points left'):'All points assigned'
   :'Stats assigned automatically';
 const status=node('strong',summary);status.setAttribute('role','status');
 line.append(status,node('small',diff(m.hp[1],g.hp[1])+' max HP · '+diff(m.sp[1],g.sp[1])+' max SP'),
   button('Undo to Lv '+g.level,()=>change(()=>setLevel(m,g.level)),'bp-link'));
 group.append(line);
 if(delta>1)group.append(select('Level gains',[['each','Separate battles'],['one','One battle']],g.together?'one':'each',
   v=>change(()=>{g.together=v==='one';project(m);})),
   node('small','Gaining several levels in one battle can give you more HP and SP.'));
 if(delta<0)group.append(node('small',m.id===1
   ?'The save has no record of earlier gear or stat choices. This estimate takes points from your highest stats first.'
   :'The save has no record of earlier gear or capped stats. Adjust the estimates if you know the original values.'));
 if(delta>0&&m.id===1)group.append(allocation(m,change));
 return group;
}
function rankDetails(card){
 const info=node('div',null,'bp-rank-info');
 const skills=node('p','Rank '+card.rank+' · ');
 card.skills.forEach((s,i)=>skills.append(i?', ':'',skill(s)));
 info.append(skills);
 const details=node('small');
 if(card.inherited)details.append('Inherited ',skill(card.inherited),card.rank===1?' unlocks at Rank 2':'');
 if(party.potentials[card.potential]){
   if(details.childNodes.length)details.append(' · ');
   details.append('Hidden potential ',card.potential===16?skill(110):party.potentials[card.potential]);
 }
 if(details.childNodes.length)info.append(details);
 const source=card.rankSource;
 if(source&&card.original!=null){
   const capped=card.rank<source.rank&&(source.stats.includes(99)||source.magic.includes(999));
   info.append(node('small',capped?'Earlier values for capped stats are estimates. Return to Rank '+source.rank+' to restore the saved values.':'Keeps the fusion bonuses from your save.'));
 }
 return info;
}
function memberEditor(m,change,remove){
 const block=node('div',null,'bp-editor');
 const card=m.personas[m.equipped];
 const stats=node('div',null,'bp-fields');
 const entry=(title,key,i,min,max)=>number(title,m[key][i],min,max,x=>change(()=>manualValue(m,key,i,x)));
 stats.append(number('Level',m.level,1,99,x=>change(()=>setLevel(m,x))),
   number('Persona Lv',m.personaLevel,1,99,x=>change(()=>setPersonaLevel(m,x))),
   entry('HP','hp',0,1,m.hp[1]),entry('Max HP','hp',1,1,999),
   entry('SP','sp',0,0,m.sp[1]),entry('Max SP','sp',1,0,999));
 if(!(m.id===1&&m.growth&&m.level>m.growth.level)){
   abbreviations.forEach((stat,i)=>stats.append(entry(stat,'base',i,1,99)));
 }
 if(card)stats.append(select('Rank',rankOptions,card.rank,x=>change(()=>{
   m.personas[m.equipped]=rerank(card,+x);project(m);
 })));
 block.append(stats);
 if(m.growth)block.append(growthFields(m,change));
 if(card)block.append(rankDetails(card));
 const gear=node('div',null,'bp-gear');
 m.equipment.forEach((id,j)=>{
   const opts=catalog.gear.filter(([k,slot,users])=>j===slot&&(users.includes(m.id)||k===id)).map(([k])=>[k,party.equipment[k][0]]);
   if(!id||j>0)opts.unshift([0,'None']);
   gear.append(select(gearLabels[j],opts,id,x=>change(()=>{m.equipment[j]=+x;project(m);})));
 });
 block.append(gear);
 for(const label of block.querySelectorAll('.bp-field')){
   const el=label.lastElementChild;
   if(!el.hasAttribute('aria-label'))el.setAttribute('aria-label',label.firstElementChild.textContent);
 }
 if(m.id!==1)block.append(button('Remove '+name(m),remove,'bp-link'));
 return block;
}
function enemyOptions(fight,scheduled){
 const current=targets(fight),next=scheduled&&nextStage(fight.n);
 const second=next?targets(catalog.rows.find(r=>r.n===next)):[];
 if(!second.length)return current.map(([id,c,i])=>[i,catalog.foes[id].name+' · Row '+(5-Math.floor(c/5))+', '+columnText(c%5+1)]);
 const label=(group,i)=>{
   const foe=group.find(t=>t[2]===i);
   return foe?catalog.foes[foe[0]].name:'—';
 };
 return [...new Set([...current,...second].map(t=>t[2]))].map(i=>[i,'Slot '+(i+1)+' · '+label(current,i)+' / '+label(second,i)]);
}
function skillOrder(m,actors,id,fight,change,item=0,rule=null){
 const info=node('div',null,'bp-cast'),mode=item?itemKind(item):kind(id),card=m.personas[m.equipped];
 const index=actors.findIndex(actor=>actor.id===m.id);
 const target=(items,label)=>{
   const prefs=rule||m;
   const pick=select('Target',[['',label],...items],prefs.target??'',x=>change(()=>prefs.target=x===''?null:+x));
   pick.querySelector('select').setAttribute('aria-label',name(m)+' target');
   info.append(pick);
 };
 const note=(text,warn=false)=>info.append(node('small',text,warn?'bp-warn':''));
 if(!item||item<26||item>34)info.append(skill(id));
 if(!item)note(card.spCost+' SP',m.sp[0]<card.spCost);
 if(mode==='ally'||mode==='revive'){
   const allies=actors.flatMap((actor,i)=>mode==='revive'&&index===i?[]:[[i,name(actor)]]);
   if(allies.length)target(allies,mode==='revive'?'Any fallen ally':id>=95&&id<=97?'Lowest HP %':id===101||id>=103&&id<=106?'Ailing ally':'Self');
   if(rule&&mode==='revive')note(id===66?'Turns a fallen ally into a Puppet at 0 HP.':'Needs a fallen ally.');
   else if(id===66)note(allies.length?'Turns a fallen ally into a Puppet at 0 HP. Guards until someone falls.':'No other ally to target.',true);
   else if(mode==='revive')note(allies.length?'Guards until an ally falls.':'No other ally to revive.',!allies.length);
 }else if(mode==='party')note(id===114?'Try to flee. Escape ends the fight without a win.':'Prevents enemies from escaping.');
 else if(mode==='allies')note(id===109?'Restores the other allies’ HP at the cost of the caster’s life.':'All allies',id===109);
 else if(id===219)note('One random enemy. The game picks a new target each time.');
 else if(mode==='foes')note('All enemies');
 else if(mode==='lowest')note('Lowest-level enemy at the end of the round');
 else{
   const foes=targets(fight),inRange=reachable(id,actors[index].cell,foes);
   if(mode==='reach-many'){
     note(inRange.length?'All enemies in reach · '+inRange.length+' at the start':'No enemy in reach. Try Fit orders.',!inRange.length);
   }else{
     const options=enemyOptions(fight,rule);
     if(options.length>1)target(options,'Automatic');
     if(!inRange.length)note('No enemy in reach. Try Fit orders.',true);
     else if((rule||m).target!=null&&!inRange.some(t=>t[2]===(rule||m).target))note(rule?'Target out of reach at the start.':'Target out of reach. The test picks another enemy in range.',true);
     else if(mode==='area')note('Affects the area around the target.');
   }
   if(id===223)note('The caster falls even if the attack misses.',true);
 }
 if(!item&&m.sp[0]<card.spCost)note(rule?'Too little SP at the start.':'Too little SP. The test starts with Guard.',true);
 return info;
}
function roundBar(plan,ui,change,refresh,fight){
 const box=node('div',null,'bp-rounds'),bar=node('div',null,'bp-round-nav');
 const n=ui.round??1;
 const go=next=>{ui.round=next;refresh();};
 const defaults=button('Defaults',()=>go(n?0:ui.lastRound||1));
 defaults.setAttribute('aria-pressed',String(!n));
 defaults.setAttribute('aria-label','Edit default orders');
 if(n){
   ui.lastRound=n;
   const arrow=forward=>{
     const el=button('',()=>go(n+(forward?1:-1)));
     const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
     const path=document.createElementNS(svg.namespaceURI,'path');
     svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');
     path.setAttribute('d',forward?'M9 5l7 7-7 7':'M15 5l-7 7 7 7');
     svg.append(path);el.append(svg);return el;
   };
   const prev=arrow(false),next=arrow(true);
   prev.disabled=n===1;next.disabled=n===roundLimit;
   prev.setAttribute('aria-label','Previous round');next.setAttribute('aria-label','Next round');
   bar.append(prev,number('Round',n,1,roundLimit,go),next,defaults);
 }else bar.append(defaults,button('Back to round '+(ui.lastRound||1),()=>go(ui.lastRound||1)));
 box.append(bar);
 const edited=Object.keys(plan.roundOrders||{});
 if(edited.length){
   const tools=node('div',null,'bp-round-nav');
   const jump=select('Edited',[['','Go to…'],...edited.map(k=>[k,'Round '+k])],edited.includes(String(n))?n:'',x=>{if(x)go(+x);});
   jump.querySelector('select').setAttribute('aria-label','Edited rounds');
   tools.append(jump);
   if(plan.roundOrders[n]){
     const clear=button('Clear round',()=>{
       bar.querySelector('input').focus({preventScroll:true});
       change(()=>delete plan.roundOrders[n]);
     },'bp-link');
     clear.setAttribute('aria-label','Clear round '+n);tools.append(clear);
   }
   box.append(tools);
 }
 box.append(node('small',n?'Round 1 starts at your first command. Unedited turns use Defaults. Changing fights clears edited rounds.':
   'These orders repeat unless you choose a different move for a round. Manual starts as Guard. Party changes apply to every round.'));
 if(n&&edited.length)box.append(node('small','If the condition isn’t met or the move is unavailable, the fighter tries the backup order, then Guard.'));
 if(n&&nextStage(fight.n))box.append(node('small','Keep counting rounds through both stages. A target slot lists the first enemy, then its replacement.'));
 return box;
}
function roundOptions(m,rule,fight,change){
 const box=node('div',null,'bp-round-options');
 const field=(title,opts,key)=>{
   const picker=select(title,opts,rule[key]??'',v=>change(()=>rule[key]=key==='when'?v:v===''?null:+v));
   picker.querySelector('select').setAttribute('aria-label',name(m)+' '+title.toLowerCase());
   box.append(picker);
 };
 if(rule.order<2&&canAim(weaponFor(m,rule.order))){
   const options=enemyOptions(fight,true);
   if(options.length>1)field('Target',[['','Automatic'],...options],'target');
 }
 field('When',conditions,'when');
 if(rule.order!==2||rule.when!=='always')field('Otherwise',orderOptions.slice(0,3),'fallback');
 return box;
}
export function roster(plan,fight,ui,change,refresh,reserve={}){
 const block=node('section',null,'bp-roster');
 const active=activeIndices(plan,fight.n),actors=chosen(plan,fight);
 const rows=reach(plan,fight),scene=scripted(fight.n);
 const title=node('div',null,'bp-row');
 title.append(node('h2','Your party'));
 if(!scene){
   const values=[['mixed','Individual'],['rounds','By round'],[0,'Weapons'],[1,'Guns'],[2,'Guard']];
   if(canGuide(fight))values.push(['pilot','Guide orders']);
   const order=actors[0]?.order;
   title.append(select('Auto',values,plan.pilot?'pilot':plan.byRound?'rounds':!ui.individual&&actors.every(m=>m.order===order)&&order<3?order:'mixed',v=>change(()=>{
     ui.individual=v==='mixed';
     plan.pilot=v==='pilot';
     if(!plan.pilot)delete plan.weaken;
     plan.byRound=v==='rounds';
     if(!plan.pilot&&!plan.byRound&&v!=='mixed')for(const i of active){plan.auto[i]=+v;delete plan.members[i].target;}
   })));
 }
 block.append(title);
 const round=plan.byRound&&!scene&&!plan.pilot?(ui.round??1):0;
 if(plan.byRound&&!scene&&!plan.pilot)block.append(roundBar(plan,ui,change,refresh,fight));
 else if(!scene&&!plan.pilot)block.append(node('small','Individual repeats your orders. Fighters guard if they run out of SP or items, or have no target. Guide orders can switch attacks.'));
 if(plan.pilot){
   const style=plan.style==='attack'?'This plan favors attacks and saves your items.':
     plan.style==='focus'?'When several enemies can heal their group, the party focuses on one. It checks the target again when the lineup changes.':
     plan.style==='reserve'?'Guide orders save your items and heal with skills.':
     plan.style==='rush'?'Guide orders favor attacks and wait until 40% HP to heal.':
     'The guide chooses attacks, targets and healing each round.';
   const guide=plan.style==='pandora'?'The party protects against magic, heals and fires at Pandora. The orders change with her hair color and your remaining supplies.':
     plan.style==='rematch'?'The party shoots at Mr. Bear to stop his healing, then switches to melee as Tesso moves closer.':
     style+' When skills can’t hurt a target or SP runs low, the guide looks for a gun or melee attack in range.';
   block.append(node('p',guide+' Choose Individual to set your own orders.','bp-help'));
   if(plan.weaken){
     const note=node('p',null,'bp-help');
     note.append('In round 1, up to two members use ',skill(83),' to lower enemy attack when they can spare the turn.');
     block.append(note);
   }
 }
 for(const [i,m] of plan.members.entries()){
   const row=node('div',null,'bp-member'),main=node('div',null,'bp-main'),who=node('div',null,'bp-who');
   const copy=node('div'),on=active.includes(i),open=ui.edit===i;
   const rule=round?plan.roundOrders?.[round]?.[m.id]:null;
   const base=plan.byRound&&plan.auto[i]===3?2:plan.auto[i];
   const code=rule?.order??base;
   const unavailable=spellId(code)&&!spells(m).includes(spellId(code));
   copy.append(node('strong',name(m)),node('small','Lv. '+m.level+' · '+m.hp[0]+' HP · '+m.sp[0]+' SP'));
   who.append(portrait(m),copy);main.append(who);
   if(on){
     const pick=select('Persona',cardChoices(m),m.equipped,x=>change(()=>{equipCard(m,x);project(m);delete m.target;if(spellId(plan.auto[i]))plan.auto[i]=0;}));
     pick.querySelector('select').setAttribute('aria-label',name(m)+' Persona');
     main.append(pick);
     if(!scene&&!plan.pilot){
       const choices=spells(m).map(id=>[spellCode(id),party.names.skills[id]]);
       const opts=[...orderOptions,...choices];
       if(unavailable)opts.push([code,party.names.skills[spellId(code)]+' · Unavailable',true]);
       if(round)opts.unshift(['','Use default']);
       const value=round&&!rule?'':code;
       const auto=select(round?'Round '+round:plan.byRound?'Default':'Order',opts,value,x=>change(()=>{
         if(!round){plan.auto[i]=+x;delete m.target;return;}
         const schedule=plan.roundOrders??={};
         const row=schedule[round]??={};
         if(x===''){
           delete row[m.id];
           if(!Object.keys(row).length)delete schedule[round];
         }else row[m.id]={order:+x,when:rule?.when??'always',fallback:rule?.fallback??2};
       }));
       const field=auto.querySelector('select');
       field.setAttribute('aria-label',name(m)+' order');
       const items=node('optgroup');items.label='Items in your bag';
       for(const key of Object.keys(effects)){
         const id=+key,quantity=plan.inventory[id]||0;
         if(!quantity&&code!==itemCode(id))continue;
         const free=Math.max(0,quantity-(reserve[id]||0));
         const opt=new Option(party.goods[id][0]+' · '+(free?'×'+free:quantity?'Reserved':'None left'),itemCode(id));
         opt.disabled=!free;items.append(opt);
       }
       if(items.childElementCount)field.append(items);
       field.value=String(value);
       main.append(auto);
       if(!choices.length)row.dataset.noSkills='';
     }
   }else main.append(node('small','Sits out this fight'));
   const edit=button(open?'Done':'Edit',()=>{ui.edit=open?null:i;refresh();},'bp-link');
   edit.setAttribute('aria-expanded',String(open));edit.setAttribute('aria-label',(open?'Done editing ':'Edit ')+name(m));
   main.append(edit);row.append(main);
   if(row.hasAttribute('data-no-skills'))row.append(node('small','No battle skills available. Check the Persona’s affinity, level and learned skills.','bp-warn'));
   const explicit=!round||rule;
   if(on&&!scene&&!plan.pilot&&round&&!rule){
     const label=node('small',null,'bp-range');
     label.append('Default · ',spellId(base)?skill(spellId(base)):itemId(base)?party.goods[itemId(base)][0]:commands[base]);
     row.append(label);
   }
   if(on&&!scene&&!plan.pilot&&explicit&&spellId(code)){
     row.append(unavailable?node('small','This Persona can’t use that skill. Choose another or check Otherwise.','bp-warn'):
       skillOrder(m,actors,spellId(code),fight,change,0,rule));
   }
   const selected=itemId(code);
   if(on&&!scene&&!plan.pilot&&explicit&&selected){
     const free=(plan.inventory[selected]||0)-(reserve[selected]||0);
     const info=skillOrder(m,actors,effects[selected],fight,change,selected,rule);
     if(!rule)info.append(node('small',free>0?'Uses one per turn until the limit, then guards.':'All copies are set aside. This fighter will guard.',free>0?'':'bp-warn'));
     else if(free<=0)info.append(node('small','No spare copies. The backup order applies.','bp-warn'));
     row.append(info);
   }
   if(on&&!scene&&!plan.pilot&&explicit&&code<2){
     const a=rows[active.indexOf(i)].actions.find(a=>a.id===m.equipment[code]&&a.kind!=='skill');
     const hits=a?.range[actors[active.indexOf(i)].cell]??0;
     const detail=node('small',null,'bp-range');
     if(a)detail.append(link(party.equipment[a.id][0],party.equipment[a.id][2]),' · ');
     const unarmed=code===1&&(!m.equipment[1]||!m.equipment[2]);
     detail.append(unarmed?'Needs a gun and shells':hits?'Can reach '+hits+(hits===1?' enemy':' enemies'):'No enemy in reach at the start');
     if(unarmed||!hits)detail.classList.add('bp-warn');
     row.append(detail);
   }
   if(on&&rule)row.append(roundOptions(m,rule,fight,change));
   if(open)row.append(memberEditor(m,fn=>change(()=>{
     fn();if(spellId(plan.auto[i])&&!spells(m).includes(spellId(plan.auto[i])))plan.auto[i]=0;
   }),()=>change(()=>{
     for(const key of ['members','auto','cells'])plan[key].splice(i,1);
     const removed=active.indexOf(i);
     removeOrders(plan,m.id,removed);
     if(removed>=0)for(const [j,actor] of plan.members.entries()){
       const item=itemId(plan.auto[j]);
       if(!['revive','ally'].includes(item?itemKind(item):kind(spellId(plan.auto[j]))))continue;
       if(actor.target===removed)delete actor.target;
       else if(actor.target>removed)actor.target--;
     }
     ui.edit=null;
   })));
   block.append(row);
 }
 const rest=Object.values(catalog.examples).filter(e=>!plan.members.some(m=>m.id===e.id));
 if(plan.members.length<5)block.append(select('Add a member',[['','Choose a character'],...rest.map(m=>[m.id,name(m)])],'',x=>{
   if(x)change(()=>{
     plan.members.push(example(+x));plan.auto.push(0);plan.cells.push(-1);ui.edit=plan.members.length-1;
     optimize(plan,fight);
   });
 }));
 block.append(node('small','Other Personas start at Rank 1. The preview raises Persona Lv if needed. Choose Edit to change Rank, stats or equipment.'));
 return block;
}
export function boards(plan,fight,ui,change,refresh){
 const block=node('section',null,'bp-boards');
 const enemy=node('div',null,'bp-grid bp-enemy'),team=node('div',null,'bp-grid bp-team');
 for(const i of range(25)){
   const square=node('div');
   const unit=fight.units.find(([id,c])=>Math.floor(c)===i);
   if(unit&&unit[0]!==184&&unit[0]!==194){
     const [id,c]=unit,foe=catalog.foes[id],pic=image(foe.art);
     const label=foe.name+' · Row '+(5-Math.floor(c/5))+' · '+columnText(c%5+1);
     pic.alt=label;square.title=label;
     if(c%1)pic.className='bp-wide';
     square.append(pic);
   }
   enemy.append(square);
 }
 block.append(node('h2',scripted(fight.n)?'Enemy formation':'Formation'),enemy);
 if(scripted(fight.n)){
   block.append(node('p','The game places your party and handles the opening scene.','bp-help'));
   return block;
 }
 const ambush=fight.firstTurn===2;
 const preview=ambush&&!ui.before;
 if(ambush){
   const switcher=node('div',null,'bp-switch');
   for(const [text,before] of [['Before battle',true],['Ambush',false]]){
     const btn=button(text,()=>{ui.before=before;ui.move=null;refresh();});
     btn.setAttribute('aria-pressed',String(before===!preview));switcher.append(btn);
   }
   block.append(switcher);
 }
 block.append(node('div','Front','bp-front'));
 const active=activeIndices(plan,fight.n);
 const shown=battleGrid(plan.cells,preview?2:0);
 for(const i of range(25)){
   const index=active.find(j=>shown[j]===i),actor=plan.members[index];
   const cell=button('',()=>{
     const k=ui.move;
     if(k==null||k===index){ui.move=k===index?null:index;refresh();return;}
     change(()=>{
       const next=shown.slice(),occupied=index??next.indexOf(i);
       if(occupied!==-1)next[occupied]=next[k];
       next[k]=i;ui.move=null;
       plan.cells=battleGrid(next,preview?2:0);
     });
   });
   cell.setAttribute('aria-label',(actor?name(actor):'Empty')+' · Row '+(1+Math.floor(i/5))+' · Column '+(1+i%5));
   if(actor){cell.append(portrait(actor));cell.setAttribute('aria-pressed',String(ui.move===index));}
   else cell.disabled=ui.move==null||preview&&i>=5&&!shown.some((v,j)=>v>=0&&v<5&&j!==ui.move);
   team.append(cell);
 }
 block.append(team,node('small',ui.move!=null?'Choose a square for '+name(plan.members[ui.move])+' or select another member to swap.':'Select a member, then a square to move or swap.'));
 if(ambush)block.append(node('small','Set up the “Before battle” grid in the game. Attack reach uses the ambush positions. Keep someone in the front row.'));
 const tools=node('div',null,'bp-row');
 const current=plan.byRound?plan.roundOrders?.[ui.round??1]:null;
 tools.append(button('Fit orders',()=>change(()=>{
   const auto=plan.members.map((m,i)=>current?.[m.id]?.order??plan.auto[i]);
   const preview={...plan,auto,cells:plan.cells.slice()};
   optimize(preview,fight);plan.cells=preview.cells;
 })),button('Fit skills',()=>change(()=>optimize(plan,fight,true))));
 block.append(tools,node('small',(plan.byRound?'Fit orders uses the orders on screen. Positions apply to the entire fight.':'Fit orders favors your chosen attacks.')+' Fit skills favors Persona skills with limited range. Both use the enemies’ starting squares.'));
 return block;
}
export function supplies(plan,ui,change,reserve,save,limit,refresh){
 const box=node('details',null,'bp-supplies');
 box.open=!!ui.supplies;box.ontoggle=()=>{if(box.isConnected)ui.supplies=box.open;};
 const held=Object.keys(reserve).map(Number);
 box.append(node('summary','Items and limits'+(held.length?' · '+held.length+(held.length===1?' limit':' limits'):'')),
   node('small','Choose how many copies to keep. The limit applies to every order and Suggested. Your save stays unchanged.'));
 const available=Object.keys(effects).map(Number).filter(id=>plan.inventory[id]||save?.inventory?.[id]||reserve[id]);
 if(available.length){
   const id=available.includes(ui.stock)?ui.stock:available[0];
   const qty=plan.inventory[id]||0,stock=save?.inventory?.[id]||0;
   const controls=node('div',null,'bp-limits');
   const picker=select('Item',available.map(n=>[n,party.goods[n][0]]),id,x=>{ui.stock=+x;refresh();});
   const keep=number('Keep',reserve[id]||0,0,Math.max(stock,qty,reserve[id]||0),n=>limit(id,n));
   controls.append(picker,keep);
   box.append(controls,node('small',qty+' in bag · '+Math.max(0,qty-(reserve[id]||0))+' available'+
     (save&&stock!==qty?' · Suggested starts with '+stock+' in your save.':'')));
   for(const n of held){
     const row=node('div',null,'bp-reserved'),clear=button('Release',()=>limit(n,0),'bp-link');
     clear.setAttribute('aria-label','Release '+party.goods[n][0]);
     row.append(node('span',party.goods[n][0]+' × '+reserve[n]),clear);box.append(row);
   }
 }else box.append(node('small','No battle items in the bag.'));
 const stock=plan.pilot&&plan.style==='pandora'?pandoraItems:plan.pilot&&plan.style==='rematch'?rematchItems:guided;
 box.append(node('strong',stock===guided?'Healing supplies':'Battle supplies'),node('small','Guide orders use only these items. You can try different quantities here. Suggested always starts with your save.'));
 const list=node('div',null,'bp-gear');
 for(const id of stock){
   if(party.goods[id])list.append(number(party.goods[id][0],plan.inventory[id]||0,0,99,n=>change(()=>plan.inventory[id]=n)));
 }
 box.append(list);return box;
}
