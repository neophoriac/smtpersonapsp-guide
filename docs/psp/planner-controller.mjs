// Orders only. The PSP resolves initiative, damage, enemy AI and automatic effects.
import {commands} from './takeda-battle.mjs';
import db from '../compendium/bosses/takeda-data.mjs';
import match from '../compendium/bosses/boss-matchups.mjs';
import catalog from './planner-data.mjs';
import {enemyStats} from '../compendium/bosses/boss-plan.mjs';
import {battleStats,canInvoke,spellBase} from '../compendium/bosses/takeda-plan.mjs';
import {adjustedHit,chance,equipment,sequence,strikes,weaponDamage} from '../compendium/bosses/takeda-attacks.mjs';

import {commandMenu,menuFoes} from './planner-commands.mjs';
import {cellOf} from './planner-targets.mjs';

function opponents(v){
 const foes=[];
 for(let slot=5;slot<v.party.length;slot++){
   const {id,hp}=v.party[slot];
   if(!hp||!id||id===184||id===194||!v.pos[slot])continue;
   const record=match.enemies[id]??catalog.foes[id];
   if(!record?.resist||!Number.isFinite(record.vi))throw Error('Unknown opponent');
   foes.push({...enemyStats(record),id,hp,slot,cell:cellOf(v.pos[slot])});
 }
 return foes;
}
function combatant(v,m,slot,slots){
 const a=v.party[slot],live=v.ranks[slot];
 // A queued switch can be interrupted. Trust the Persona that actually
 // entered this menu, including its SP cost and character affinity.
 const base=m.personas.find(card=>card&&card.id===live?.id)??m.personas[m.equipped];
 const card=live?{...base,magic:live.magic,stats:live.stats,skills:live.skills}:base;
 const stats=battleStats(m,card,db);
 if(!stats)throw Error('Unknown equipment');
 const menu=commandMenu(v,slot,card.spCost,slots);
 const skills=canInvoke(m,card)?card.skills.filter(menu.knows):[];
 return {...stats,slot,cell:cellOf(v.pos[slot]),hp:a.hp,max:a.max,sp:a.sp,maxSP:m.sp[1],
   makakaja:a.makakaja,condition:a.ail,blind:a.ail===9?a.timer:0,cost:card.spCost,skills,
   menu,weapons:menu.armed?equipment(m,stats,db):[],unavailable:menu.skip,revivable:a.ail===17};
}
// Estimate useful damage across the actual occupied squares. A healing or
// reflecting target disqualifies a sweep even if the primary target is weak.
export function bestAttack(p,foes,living,boost,focus,estimates){
 let best={value:0,guard:true};
 if(p.cell==null)return best;
 function offer(type,targets,first,move,kind,id){
   if(type<0||!targets.length||targets.some(t=>t.resist[type]>=10))return;
   const physical=kind==='weapon'||kind==='strike';
   const scores=new Map();
   const hits=physical?sequence(targets,first,move.target,strikes(move.hits,()=>127)):targets;
   const ma=p.ma+(boost?Math.floor(p.ma*(1+boost)/8):0);
   for(const t of hits){
     const rating=t.resist[type];
     if(!rating)continue;
     const hit=kind==='strike'?move.hit:adjustedHit(p,physical?move.hit:p.hit);
     const odds=chance(hit,t.evasion,living,foes.length)/256;
     const n=physical?weaponDamage(move,t,false,1,p.condition):
       (spellBase(ma,move.power,t.md)+1)*(rating===9?10:rating)/4;
     scores.set(t,Math.min(t.hp,(scores.get(t)||0)+n*odds));
   }
   let value=0;
   for(const [t,n] of scores){
     // Take down the tentacles before targeting the protected body.
     if((t.id===154||t.id===155)&&foes.some(f=>f.id>=189&&f.id<=192))continue;
     if(estimates)estimates.set(t.slot,Math.max(estimates.get(t.slot)||0,n));
     // In the focus plan, give 99% of the weight to the selected healer
     // and 1% to overall damage. This only ranks legal menu choices.
     value+=(focus===t.slot?100:1)*n+(n>=t.hp?Math.min(60,t.hp*.35):0);
   }
   if(value<=best.value)return;
   best={value,id,weapon:kind==='weapon'?move:null,first};
 }
 const bySlot=new Map(foes.map(f=>[f.slot,f]));
 function consider(move,kind,id){
   const type=kind==='spell'?match.types.indexOf(move.element):move.type;
   for(const option of p.menu.choices(id,kind==='weapon'?move:null)){
     const targets=option.targets.map(slot=>bySlot.get(slot));
     if(targets.every(Boolean))offer(type,targets,bySlot.get(option.aim),move,kind,id);
   }
 }
 for(const weapon of p.weapons)consider(weapon,'weapon',0);
 if(p.sp>=p.cost)for(const id of p.skills){
   const spell=db.spells[id],strike=db.strikes[id],breath=db.breaths[id];
   if(spell||breath)consider(spell||breath,'spell',id);
   else if(strike&&id<220&&strike.type<14&&!strike.sacrifice)
     consider({...strike,atk:p.personaAttack,hit:p.personaHit},'strike',id);
 }
 return best;
}
// Describe the same targets and hit estimates the guide considered. This
// is read-only and never asks the game to choose a target or draw a roll.
export function attackLimits(v,party,slot){
 const p=combatant(v,party[slot],slot,menuFoes(v));
 const foes=opponents(v),targets=new Map(foes.map(f=>[f.slot,f]));
 const options=p.weapons.flatMap(w=>p.menu.choices(0,w).map(o=>({w,hit:o.targets.map(i=>targets.get(i))})));
 const shots=options.filter(o=>o.w.type>=8);
 const reflected=shots.length>0&&shots.every(({w,hit})=>hit.some(f=>{
   const rating=f?.resist[w.type];
   return rating>=10&&rating<=12;
 }));
 const unlikely=shots.length>0&&shots.every(({w,hit})=>hit.every(f=>f&&
   chance(adjustedHit(p,w.hit),f.evasion,1,foes.length)<=4));
 return {noMelee:!options.some(o=>o.w.type<8),reflected,unlikely};
}
export function healsGroup(id){
 return !!catalog.foes[id]?.groupHeal||!!match.enemies[id]?.skills?.some(skill=>skill>=98&&skill<=100);
}
// Pick one opening target. Estimate each member's best hit on each healer
// separately so a long move list doesn't count as several attacks.
function openingFocus(living,foes){
 const healers=foes.filter(f=>healsGroup(f.id));
 if(healers.length<2)return null;
 const hits=living.map(p=>{
   const estimates=new Map();
   bestAttack(p,foes,living.length,p.makakaja,null,estimates);
   return estimates;
 });
 let target=null,best=0;
 for(const f of healers){
   const score=hits.reduce((sum,h)=>sum+(h.get(f.slot)||0),0)/f.hp;
   if(score>best){target=f;best=score;}
 }
 return target;
}
function cure(casters,targets,orders){
 for(const target of targets){
   if(target.condition<13||target.condition>16)continue;
   const id=90+target.condition;
   const healer=casters.find(p=>!orders.has(p)&&p.sp>=p.cost&&p.skills.includes(id));
   if(healer)orders.set(healer,{id,target});
 }
}
// Guilt disables attacks, but the actor can still use an item. Use an
// otherwise idle turn, leaving revival, healing and all reservations alone.
function treatGuilt(team,orders,bag,items){
 const waiting=team.filter(p=>p.condition===12&&orders.get(p)?.guard);
 if(!waiting.length)return;
 const stock={10:bag[10]||0,11:bag[11]||0};
 for(const o of orders.values()){
   if(o?.id===102||o?.item===11)return;
   if(o?.item===10)stock[10]--;
 }
 for(const target of waiting){
   if([...orders.values()].some(o=>o?.target===target&&(o?.id===101||o?.item===10)))continue;
   const helper=team.find(p=>orders.get(p)?.guard&&p.sp>=p.cost&&p.skills.includes(101));
   if(helper){orders.set(helper,{id:101,target});continue;}
   if(!items)continue;
   if(stock[10]>0){stock[10]--;orders.set(target,{item:10,target});}
   else if(stock[11]>0){orders.set(target,{item:11,target});return;}
 }
}
// Evaluate a single paid turn against two more turns of attacks. Keep
// emergency actions and support orders. The candidate uses only the
// character's carried Personas and the current squares and available SP.
function switchOrder(v,party,team,living,slots,foes,orders,tried){
 const left=foes.reduce((s,f)=>s+f.hp,0);
 const damage=living.reduce((s,p)=>s+(orders.get(p)===p.choice?p.choice.value:0),0);
 if(left<=damage)return;
 let best;
 for(const p of living){
   const i=p.slot,m=party[i];
   if(tried.has(i)||orders.get(p)!==p.choice||p.condition||p.hp*2<=p.max||p.menu.skip)continue;
   const turns=damage?Math.min(3,Math.ceil(left/damage)):3;
   const stay=p.choice.value*turns;
   for(const [k,card] of m.personas.entries()){
     if(!canInvoke(m,card)||card.id===v.ranks[i]?.id||card.spCost>p.sp)continue;
     const ranks=v.ranks.slice();
     ranks[i]=card;
     const option=combatant({...v,ranks},m,i,slots);
     const attack=bestAttack(option,foes,living.length,p.makakaja);
     if(!attack.id||attack.guard)continue;
     const casts=Math.min(turns-1,Math.floor(p.sp/Math.max(1,card.spCost)));
     const gain=Math.min(left,attack.value*casts)-stay;
     if(gain>Math.max(0,stay/4)&&(best==null||gain>best.gain))best={slot:i,k,gain};
   }
 }
 return best;
}
export function adaptiveController(party,policy={}){
 const tried=new Set();
 let focus,formation;
 return v=>{
   const foes=opponents(v),slots=menuFoes(v),team=party.map((m,i)=>combatant(v,m,i,slots));
   const living=team.filter(p=>p.hp);
   if(!foes.length)throw Error('Unknown target');
   // Dekaja, a missed turn or a revival can change a fighter's bonus.
   // Spending SP does not prove a boost is still active.
   const boost=Math.min(2,...living.map(p=>p.makakaja));
   if(policy.focus){
     // Keep pressure on the same healer across ordinary HP changes. Recheck
     // after a new wave, a KO, a revival or movement that changes reach.
     const key=living.map(p=>p.slot+'.'+p.cell).join(',')+'|'+
       foes.map(f=>f.slot+'.'+f.id+'.'+f.cell).join(',');
     if(formation!==key){focus=openingFocus(living,foes);formation=key;}
   }
   for(const p of living){
     p.choice=bestAttack(p,foes,living.length,p.makakaja,focus?.slot);
     p.priority=p.choice.value;
     p.finish=p.skills.find(id=>db.spells[id]||db.breaths[id]||db.strikes[id]);
   }
   // Takeda's controller reserves revivals, healing, cures, SP and boosts
   // before the remaining fighters choose their own attacks.
   const orders=commands({team,foes,bag:v.bag,boost},{
     heal:policy.heal??(living.length===1?.4:.8),items:policy.items??true,cure,
     boost:policy.boost!==false&&living.some(p=>db.spells[p.choice.id]),
     attack:p=>p.choice
   });
   treatGuilt(living,orders,v.bag,policy.items??true);
   // Optional retry only. Keep any support orders, including emergency
   // healing, and require a real opening target for each cast of Tarunda.
   if(policy.weaken&&v.round===1){
     let casts=0;
     for(const p of living){
       if(orders.get(p)!==p.choice||p.condition||!p.skills.includes(83)||!p.menu.choices(83).length)continue;
       orders.set(p,{id:83});
       if(++casts===2)break;
     }
   }
   // Only spend a turn if the whole party would otherwise guard. A
   // temporary ailment or a pending recovery order isn't a dead end.
   const stuck=living.length>0&&living.every(p=>!p.condition&&!p.menu.skip&&
     p.choice.guard&&orders.get(p)===p.choice);
   const change=(policy.allowSwitch??stuck)&&switchOrder(v,party,team,living,slots,foes,orders,tried);
   if(change)tried.add(change.slot);
   return team.map(p=>change&&change.slot===p.slot?[4,change.k]:p.menu.submit(orders.get(p)));
 };
}
