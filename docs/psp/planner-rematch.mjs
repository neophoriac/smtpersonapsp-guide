// Tesso and Mr. Bear in Mikage Ruins. This is a candidate for Suggested,
// not a replacement for the usual controller or a prescribed party.
import {canInvoke} from '../compendium/bosses/takeda-plan.mjs';
import {reachesCell} from '../compendium/bosses/takeda-attacks.mjs';
import {chosen} from './planner-party.mjs';
import {fitForEncounter} from './planner-gear.mjs';
import {defensiveCards} from './planner-position.mjs';
import {roundRequests,weaponFor} from './planner-rounds.mjs';
import {commandMenu} from './planner-commands.mjs';
import {spellCode} from './planner-moves.mjs';
import {itemCode} from './planner-items.mjs';

export const bearRematch=n=>n===366;
export const rematchItems=[3,4,5,13];

// From column 2, the lead can shoot at Mr. Bear and still attack Tesso
// when she advances. Keep the others spaced behind and to the right.
const squares=[1,8,10,4,12];
export function rematchSetup(base,fight,rows){
 if(!rows||!bearRematch(fight.n))return;
 const bear=fight.units.find(([id])=>id===216)?.[1];
 if(bear==null)return;
 const plan=structuredClone(base);
 // Try the carried defenses at the lead square before committing to a
 // shooter. Rank legal gun users by their offense and exposure there.
 const team=chosen(plan,fight);
 let lead,score=-Infinity;
 for(const [j,m] of team.entries()){
   const gun=weaponFor(m,1),rating=rows[j][squares[0]].score;
   if(gun&&reachesCell(squares[0],bear,gun)&&rating>score){
     lead=m.i;score=rating;
   }
 }
 if(lead==null)return;
 const order=[lead,...team.map(m=>m.i).filter(i=>i!==lead)];
 order.forEach((i,j)=>plan.cells[i]=squares[j]);
 defensiveCards(plan,fight,rows);
 fitForEncounter(plan,chosen(plan,fight),fight,{gunsOnly:true});
 return plan;
}

export function rematchOrders(v,members){
 const party=v.party.slice(0,members.length);
 const cards=members.map(m=>m.personas[m.equipped]);
 const menu=cards.map((card,i)=>commandMenu(v,i,card.spCost));
 const all=members.map((_,i)=>i),living=all.filter(i=>party[i].hp);
 const row={},stock={...v.bag};
 const free=i=>party[i].hp&&!menu[i].skip&&!row[members[i].id];
 const ready=(i,id)=>free(i)&&canInvoke(members[i],cards[i])&&menu[i].knows(id)&&party[i].sp>=cards[i].spCost;
 const bear=v.party.findIndex((a,i)=>i>=5&&a.id===216&&a.hp);
 function inRange(i,slot){
   const w=weaponFor(members[i],slot);
   return w&&menu[i].choices(0,w,null).length;
 }
 function order(i,code,target){
   row[members[i].id]={order:code,target,fallback:inRange(i,1)?1:0};
   return true;
 }
 // Ask the left rear member to cover recovery first, the lead last.
 const priority=i=>members[i].cell===squares[2]?0:members[i].cell===squares[0]?2:1;
 const support=all.slice().sort((i,j)=>priority(i)-priority(j));
 function cast(id,target){
   const i=support.find(i=>ready(i,id));
   return i!=null&&order(i,spellCode(id),target);
 }
 function use(id,target,priority=support){
   if(!stock[id])return false;
   const i=priority.find(free);
   if(i==null)return false;
   stock[id]--;
   return order(i,itemCode(id),target);
 }
 if(living.some(i=>party[i].modifiers?.tarukaja<2))cast(87);
 if(living.length>1&&!cast(93))use(13,undefined,all);
 const health=i=>party[i].hp/party[i].max;
 const hurt=living.filter(i=>health(i)<.68).sort((a,b)=>health(a)-health(b));
 if(hurt.length&&!cast(99)&&!cast(98))use(3,hurt[0]);
 for(const i of all)if(!party[i].hp&&party[i].ail===17){
   if(cast(108,i)||use(5,i)||use(4,i))break;
 }
 // Automatic weapons keep the PSP's cursor. Aim single shots at the
 // healer when reachable. Tesso takes only a quarter of normal gun damage.
 for(const i of living)if(free(i)){
   const gun=weaponFor(members[i],1);
   const target=bear>=0&&gun&&menu[i].choices(0,gun).some(o=>o.targets.includes(bear));
   if(target)order(i,1,bear-5);
   else if(inRange(i,0))order(i,0);
   else if(inRange(i,1))order(i,1);
   else order(i,2);
 }
 return roundRequests(v,members,{[v.round]:row}).orders;
}
