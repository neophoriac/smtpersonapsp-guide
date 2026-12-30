// A round is a visit to the command menu. An ambush doesn't spend an
// order, and a second stage continues the same count. Never edit the save.
import db from '../compendium/bosses/takeda-data.mjs';
import {commandMenu,menuFoes} from './planner-commands.mjs';
import {manualRequests,spellId} from './planner-moves.mjs';
import {itemId,itemKind} from './planner-items.mjs';
import {kind} from './planner-targets.mjs';

export const conditions=[
 ['always','Always'],['hurt','My HP at 50% or less'],['ally','Anyone at 50% HP or less'],
 ['fallen','Someone has fallen'],['ailment','Someone has an ailment']
];
export function weaponFor(m,order){
 const id=m.equipment[order],w=db.weapons[id];
 if(!w||order===1&&!db.shells[m.equipment[2]])return;
 return {...w,grid:db.ranges[w.range]};
}
export function canAim(w){return !!w&&[1,8].includes(w.target&15);}
export function orderMode(code){
 const item=itemId(code);
 return item?itemKind(item):kind(spellId(code));
}
export function removeOrders(plan,id,index){
 for(const [n,row] of Object.entries(plan.roundOrders||{})){
   delete row[id];
   if(!Object.keys(row).length)delete plan.roundOrders[n];
   if(index<0)continue;
   for(const rule of Object.values(row)){
     if(!['revive','ally'].includes(orderMode(rule.order)))continue;
     if(rule.target===index)delete rule.target;
     else if(rule.target>index)rule.target--;
   }
 }
}
export function roundItems(actors,schedule){
 const codes=actors.map(m=>m.order);
 for(const row of Object.values(schedule||{}))for(const rule of Object.values(row))codes.push(rule.order);
 return [...new Set(codes.map(itemId).filter(Boolean))];
}
function unmet(when,team,a){
 const hurt=m=>m.hp>0&&2*m.hp<=m.max;
 switch(when){
   case 'hurt':return !hurt(a)&&'Above half HP';
   case 'ally':return !team.some(hurt)&&'No one at half HP or below';
   case 'fallen':return !team.some(m=>m.id&&!m.hp&&m.ail===17)&&'Nobody has fallen';
   case 'ailment':return !team.some(m=>m.hp>0&&m.ail&&m.ail!==17)&&'No ailment';
   default:return '';
 }
}
// A confirmed order need not get a turn. Automatic actions use a separate
// pending-action flag and do not advance the normal queue index.
export function markRoundActions(casts,events){
 for(const row of casts)for(const m of row)if(m&&!m.guard)m.unreached=true;
 for(const v of events){
   const row=casts[v.round-1];
   if(!row)continue;
   if(v.type==='turn'){
     const i=v.queue[v.index];
     if(row[i])delete row[i].unreached;
   }
   if(v.type==='aim')row.forEach((move,i)=>{
     const a=v.party[i];
     if(move&&a.flags&0x10000000&&a.cmd===6&&[97,108,110].includes(a.skill))move.potential=a.skill;
   });
 }
}
// Decide only from the current menu. The PSP confirms each command and can
// still interrupt it during the turn. Explicit targets are never reassigned.
export function roundRequests(v,actors,schedule){
 const row=schedule?.[v.round]||{};
 const selected=actors.map(m=>row[m.id]?{...m,order:row[m.id].order,target:row[m.id].target}:m);
 const requests=manualRequests(v,selected),foes=menuFoes(v),team=v.party.slice(0,5),bag={...v.bag};
 const notes=[];
 const orders=selected.map((m,i)=>{
   const rule=row[m.id],actor=team[i],cost=m.personas[m.equipped]?.spCost;
   const menu=commandMenu(v,i,cost,foes);
   if(menu.skip)return null;
   const {order,target}=m,item=itemId(order),id=spellId(order);
   function attack(code,slot){
     const w=weaponFor(m,code);
     if(!w)return;
     const aim=canAim(w)?slot:null;
     const pick=menu.choices(0,w,aim??null)[0];
     if(!pick||aim!=null&&pick.aim!==5+aim)return;
     // Keep the game's own cursor when the player didn't choose a target.
     return aim==null?[code===1?3:0]:pick.order;
   }
   function fallback(reason){
     const code=rule?.fallback??2;
     const alt=code<2&&attack(code);
     notes[i]=reason+(code<2&&!alt?' · Backup unavailable':'');
     return alt||[5];
   }
   const reason=unmet(rule?.when,team,actor);
   if(reason)return fallback(reason);
   if(order===2||order===3)return [5];
   if(order<2)return attack(order,target)||fallback(weaponFor(m,order)?'No reachable target':'Missing equipment');
   if(item&&!bag[item])return fallback('No spare copies');
   if(id&&!menu.knows(id))return fallback('Skill unavailable');
   if(id&&actor.sp<cost)return fallback('Not enough SP');
   const request=requests[i],mode=orderMode(order);
   if(!request||request[0]===5)return fallback(mode==='revive'?'No ally to revive':'Move unavailable');
   if(rule&&target!=null&&request[3]!==target+(['ally','revive'].includes(mode)?0:5))return fallback('Target unavailable');
   if(item)bag[item]--;
   return request;
 });
 return {orders,notes};
}
