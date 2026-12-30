import {positionForEncounter,positionScores,defensiveCards} from './planner-position.mjs';
import {fitForEncounter} from './planner-gear.mjs';
import {compareStrategies} from './planner-strategy.mjs';
import {roundLimit,autoRoundLimit,focusRoundLimit} from './planner-trials.mjs';
import {healsGroup} from './planner-controller.mjs';
import {secondBattle} from './boss-encounter.mjs';
import {canInvoke} from '../compendium/bosses/takeda-plan.mjs';
import db from '../compendium/bosses/takeda-data.mjs';
import catalog from './planner-data.mjs';
import {fromSave,chosen,issue,optimize,reach,scripted,formationError} from './planner-party.mjs';
import {againstPandora} from './planner-pandora.mjs';
import {rematchSetup} from './planner-rematch.mjs';
import {recommendSpell,spellCode,spellId} from './planner-moves.mjs';

// The saved inventory holds loose items. Never borrow gear from another
// member or grant copies when several fighters can use the same piece.
function rating(id,slot){
 const weapon=db.weapons[id];
 if(slot<2)return weapon?weapon.attack+weapon.hit/4:0;
 if(slot===2)return db.shells[id]||0;
 const [armor=0,dodge=0,vi=0]=db.armor[id]||[];
 return armor+dodge/2+vi;
}
function fitGear(p,fight){
 for(const {i,id} of chosen(p,fight)){
   const gear=p.members[i].equipment;
   for(const [item,slot,users] of catalog.gear){
     if(!(p.inventory[item]>0)||!users.includes(id))continue;
     const old=gear[slot];
     if(rating(item,slot)<=rating(old,slot))continue;
     if(old)p.inventory[old]=(p.inventory[old]||0)+1;
     p.inventory[item]--;
     gear[slot]=item;
   }
 }
}
function fitCards(p,fight,fitOrders=false){
 for(const m of chosen(p,fight)){
   const spell=recommendSpell(m,fight);
   if(spell){
     p.members[m.i].equipped=spell.index;
     if(fitOrders)p.auto[m.i]=spellCode(spell.id);
   }else if(fitOrders)p.auto[m.i]=m.equipment[1]&&m.equipment[2]?1:0;
 }
}
function physical(p,fight){
 const scores=reach(p,fight);
 for(const [j,m] of chosen(p,fight).entries()){
   const count=k=>scores[j].actions.find(a=>a.kind===k)?.range[m.cell]||0;
   p.auto[m.i]=m.equipment[1]&&m.equipment[2]&&count('gun')>=count('weapon')?1:0;
 }
}
// A resistance upgrade can cost the party its only healer or reviver.
// Compare a second loadout that keeps those roles through both waves.
function retainRecovery(plan,base,fight){
 const slots=chosen(plan,fight).map(m=>m.i);
 const recovery=[[107,108],[95,96,97,98,99,100]];
 function available(m,skills){
   const card=m.personas[m.equipped];
   return canInvoke(m,card)&&m.sp[0]>=card.spCost&&card.skills.some(id=>skills.includes(id));
 }
 // Restoring a healer can also remove the new reviver. Recheck both
 // after each change. Each pass restores one more original Persona.
 const roles=recovery.filter(ids=>slots.some(i=>available(base.members[i],ids)));
 for(let n=0;n<roles.length;n++){
   const missing=roles.find(ids=>!slots.some(i=>available(plan.members[i],ids)));
   if(!missing)break;
   const index=slots.find(i=>available(base.members[i],missing));
   plan.members[index].equipped=base.members[index].equipped;
 }
}
// Start every candidate from the imported slot. Even a partly edited
// preview must never contribute a character, level, item, card or setting.
export function candidates(save,fight){
 const base=fromSave(save),plans=[],seen=new Set();
 function offer(start,pilot,style,adjust){
   const p=structuredClone(start);
   p.pilot=pilot;
   if(style)p.style=style;
   adjust?.(p);
   // A bag can only hold 99 copies of an item. Discard a kit if returning
   // the original equipment would put the stack over that limit.
   if(issue(p,fight)||Object.entries(p.inventory).some(([id,n])=>n>99&&n>(base.inventory[id]||0)))return;
   if(!pilot){
     // Fixed Auto cannot fall back to another attack when a skill fails.
     const actors=chosen(p,fight);
     if(actors.some(m=>![0,1,2].includes(m.order)))return;
     if(!actors.some(({order,equipment:[melee,gun,ammo]})=>
       order===0?db.weapons[melee]:order===1&&db.weapons[gun]&&db.shells[ammo]))return;
   }
   const key=JSON.stringify([pilot?style||'guide':p.auto,p.cells,p.members.map(m=>[m.equipped,...m.equipment])]);
   if(!seen.has(key)){seen.add(key);plans.push(p);}
 }
 // A saved grid can still have empty squares for members who joined later.
 // Fill a working copy before validating gear or scoring attack reach.
 if(formationError(base.cells)&&!scripted(fight.n))optimize(base,fight,true);
 if(againstPandora(fight.n)&&!issue({...base,pilot:true},fight)){
   const firing=structuredClone(base);
   // Protect the protagonist and a healer behind a staggered front line.
   const back=[...firing.members.keys()].sort((a,b)=>{
     function role(m){
       if(m.id===1)return 0;
       return m.personas[m.equipped].skills.some(id=>id===99||id===100)?1:2;
     }
     return role(firing.members[a])-role(firing.members[b]);
   }).slice(0,Math.max(0,firing.members.length-3));
   const front=[0,2,4];
   firing.cells=firing.members.map((_,i)=>back.includes(i)?6+2*back.indexOf(i):front.shift());
   firing.auto.fill(1);
   fitForEncounter(firing,chosen(firing,fight),fight,{gunsOnly:true});
   offer(firing,true,'pandora');
   offer(base,true,'pandora');
 }
 offer(base,true);
 offer(base,true,null,p=>optimize(p,fight,true));
 const equipped=structuredClone(base);
 fitGear(equipped,fight);
 const magic=structuredClone(equipped);
 fitCards(magic,fight);
 optimize(magic,fight,true);
 offer(magic,true);
 offer(magic,true,'rush');
 offer(equipped,true,'reserve',p=>optimize(p,fight,true));
 offer(base,false);
 // Opening spells select the Personas and squares. Both plans reconsider
 // every attack each turn. The second can also spend supplies to recover.
 const opening=structuredClone(base);
 fitCards(opening,fight,true);
 optimize(opening,fight);
 offer(opening,true,'attack');
 offer(opening,true);
 for(const command of [0,1])offer(equipped,false,null,p=>{
   p.auto.fill(command);optimize(p,fight);
 });
 offer(equipped,false,null,p=>{physical(p,fight);optimize(p,fight);});
 // Preserve every earlier setup and its order. Compare spare gear first,
 // using the saved positions to compare reach and enemy resistances.
 const alternative=structuredClone(base);
 alternative.pilot=true;
 const changed=!issue(alternative,fight)&&fitForEncounter(alternative,chosen(alternative,fight),fight);
 if(changed)offer(alternative,true);
 // Compare the same kit at its own best opening squares. Keep both
 // single-change candidates, including the original saved loadout.
 if(!scripted(fight.n)&&!issue({...base,pilot:true},fight)){
   const position=p=>positionForEncounter(p,fight,save.moon);
   offer(base,true,null,position);
   if(changed)offer(alternative,true,null,position);
   // Preserve the saved and refitted candidates for a direct comparison.
   const next=secondBattle(fight.n);
   const later=next&&next!==fight.n?catalog.rows.find(r=>r.n===next):null;
   if([fight,later].some(r=>r?.units?.filter(([id])=>healsGroup(id)).length>=2)){
     offer(base,true,'focus');
     if(changed)offer(alternative,true,'focus');
   }
   // Keep the opening specialist. Also test resistance changes without
   // forcing a move, and on the opening grid if a later wave changes risk.
   const protectedLayout=structuredClone(base);
   const rows=positionForEncounter(protectedLayout,fight,save.moon,true);
   offer(protectedLayout,true);
   const risk=later?positionScores(base,fight,save.moon,true,later):rows;
   if(risk){
     const alternatives=[];
     const defend=cells=>{
       const plan=structuredClone(base);
       plan.cells=cells.slice();
       if(!defensiveCards(plan,fight,risk))return;
       offer(plan,true);
       if(later)alternatives.push(plan);
     };
     if(later)defend(protectedLayout.cells);
     defend(base.cells);
     const rematch=rematchSetup(base,fight,risk);
     if(rematch)offer(rematch,true,'rematch');
     for(const plan of alternatives)offer(plan,true,null,p=>retainRecovery(p,base,fight));
   }
 }
 return plans;
}
export function policyFor(style){
 if(style==='focus')return {focus:true};
 if(style==='attack')return {heal:0,boost:false,items:false};
 if(style==='rush')return {heal:.4,boost:false,items:true};
 if(style==='reserve')return {heal:.55,boost:true,items:false};
}

export function searchSaved({save,fight,timing,animation,statPriority,firstTurn,reserve,trackPositions},run,send,parallel=false){
 if(!save?.battleInput||scripted(fight.n))return {error:'party'};
 const plans=candidates(save,{...fight,firstTurn});
 if(!plans.length)return {error:issue(fromSave(save),fight)||'party'};
 // Try concentrating damage before spending several minutes comparing
 // ordinary attacks. Keep the saved candidate IDs and ranking rules intact.
 const focused=plans.findLastIndex(p=>p.style==='focus');
 if(focused>=0)plans.unshift(...plans.splice(focused,1));
 const rematch=plans.findIndex(p=>p.style==='rematch');
 if(rematch>0)plans.unshift(...plans.splice(rematch,1));
 return compareStrategies(plans,(plan,roll,waits,fieldPhase)=>{
   const manual=plan.pilot||!!secondBattle(fight.n)||chosen(plan,fight).some(m=>spellId(m.order));
   return run({save,fight,plan,roll,fieldPhase,timing,animation,statPriority,firstTurn,reserve,trackPositions,waits:manual?waits:waits?.slice(0,2)});
 },send,focused>=0||rematch>=0?focusRoundLimit:secondBattle(fight.n)?autoRoundLimit:roundLimit,parallel);
}
