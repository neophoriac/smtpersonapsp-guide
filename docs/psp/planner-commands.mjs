// The menu chooses the available actions, cursor and target bits. Strategy
// can rank those choices, but cannot move a fixed cursor or widen a pattern.
import {affected,allyTarget,battleSkill,cellOf,kind,menuAim,reachable,valid} from './planner-targets.mjs';
import {reachesCell} from '../compendium/bosses/takeda-attacks.mjs';

import {effects} from './planner-items.mjs';
const bits=targets=>targets.reduce((m,t)=>m|1<<(5+t[2]),0);
const place=t=>5+t[2];
// A revived ally can still have status 17. Puppet can act with zero HP.
export const skipsSkillMenu=a=>(!a.hp&&a.ail!==19)||[4,5,6,7,14,15,22].includes(a.ail);
export const canOrderWeapon=a=>!skipsSkillMenu(a)&&a.ail!==12;
export function menuFoes(v){
 return v.party.slice(5).flatMap(({id,hp},i)=>{
   const pos=v.pos[5+i];
   // The original menu includes Kandori while he sits out the opening.
   return hp&&pos&&(valid(id)||id===184)?[[id,cellOf(pos),i]]:[];
 });
}
export function commandMenu(v,i,cost,foes=menuFoes(v)){
 const a=v.party[i],cell=cellOf(v.pos[i]),skip=skipsSkillMenu(a);
 // US 0x8ec24 and 0x8f1ec. Weaker Blind and Mute still allow a cast.
 const armed=canOrderWeapon(a);
 const sealed=skip||[18,19].includes(a.ail)||a.ail===12&&a.degree>0||
   (a.ail===8||a.ail===9)&&a.degree===2;
 const knows=id=>!sealed&&battleSkill(id)&&v.ranks[i]?.skills.includes(id);
 const guard=skip?null:[5,a.skill??0,a.item??0,a.target??0,a.mask??0];
 function choices(id,weapon,preferred,draw){
   if(cell<0||skip)return [];
   let allowed,free;
   if(weapon){
     if(!armed)return [];
     allowed=foes.filter(([,c])=>reachesCell(cell,c,weapon));
     free=[1,8].includes(weapon.target&15);
   }else{
     if(!knows(id)||a.sp<cost)return [];
     allowed=reachable(id,cell,foes);
     free=['area','enemy','reach-one'].includes(kind(id));
   }
   if(!allowed.length)return [];
   let aims;
   if(id===219){
     // Sweet Trap consumes a menu roll. It cannot be aimed by a strategy.
     if(!draw)return [];
     const pool=allowed.filter(t=>![18,19].includes(v.party[place(t)].ail));
     aims=[pool.length?pool[draw()%pool.length]:menuAim(allowed,cell)];
   }else if(free&&preferred===undefined)aims=allowed;
   else aims=[(free&&allowed.find(t=>t[2]===preferred))||menuAim(allowed,cell)];
   return aims.map(aim=>{
     // A single-target weapon stores every reachable slot in the cursor
     // mask, even though its blows all go to the selected enemy.
     const hit=weapon?(free?[aim]:allowed):affected(id,allowed,aim);
     const cmd=weapon?(weapon.type<8?0:3):1;
     return {aim:place(aim),targets:hit.map(place),order:[cmd,id,0,place(aim),bits(weapon?allowed:hit)]};
   });
 }
 function submit(o,draw){
   if(skip)return null;
   if(!o||o.guard)return guard;
   const item=o.item||0,weapon=o.weapon,id=item?effects[item]:o.id||0;
   if(item&&(!id||!v.bag[item]))return guard;
   if(!item&&!weapon&&(!knows(id)||a.sp<cost))return guard;
   if(item||['ally','allies','revive'].includes(kind(id))){
     const target=allyTarget(id,v.party,i,o.target?.slot);
     return target?[item?2:1,id,item,...target]:guard;
   }
   const slot=o.first?.slot??o.aim?.slot;
   return choices(id,weapon,slot==null?null:slot-5,draw)[0]?.order??guard;
 }
 return {skip,armed,knows,guard,choices,submit};
}
