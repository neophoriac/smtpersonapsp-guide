// Pandora's two battles share one bag. Choose orders at each real command
// menu, using the active enemy, the live stat counters and the spendable bag.
import {battleStats,canInvoke} from '../compendium/bosses/takeda-plan.mjs';
import db from '../compendium/bosses/takeda-data.mjs';
import {commandMenu} from './planner-commands.mjs';
import {itemCode} from './planner-items.mjs';
import {spellCode} from './planner-moves.mjs';
import {roundRequests,weaponFor} from './planner-rounds.mjs';

export const pandoraItems=[3,4,5,6,7,9,10,11,13,34];
export const againstPandora=n=>n===16||n===34;
export function pandoraOrders(v,actors){
 const foe=v.party.find((a,i)=>i>=5&&a.hp&&[169,170,171].includes(a.id));
 if(!foe)throw Error('Missing Pandora target');
 const members=actors.map((m,i)=>{
   const card=m.personas[m.equipped],rank=v.ranks[i];
   if(!rank||rank.id!==card.id)return m;
   const personas=m.personas.slice();
   personas[m.equipped]={...card,skills:rank.skills,stats:rank.stats};
   return {...m,personas};
 });
 const cards=members.map(m=>m.personas[m.equipped]);
 const menu=cards.map((p,i)=>commandMenu(v,i,p.spCost));
 const party=v.party.slice(0,members.length);
 const all=members.map((_,i)=>i),living=all.filter(i=>party[i].hp);
 const row={},stock={...v.bag};
 const free=i=>party[i].hp&&!menu[i].skip&&!row[members[i].id];
 const has=(i,id)=>canInvoke(members[i],cards[i])&&cards[i].skills.includes(id);
 const ready=(i,id)=>free(i)&&has(i,id)&&menu[i].knows(id)&&party[i].sp>=cards[i].spCost;
 const attack=members.map((m,i)=>[1,0].find(code=>{
   const w=weaponFor(m,code);
   return w&&menu[i].choices(0,w,null).length;
 })??2);
 function order(i,code,target){
   row[members[i].id]={order:code,target,fallback:attack[i]};
   return true;
 }
 // Leave the protagonist free for attack boosts or Hieroglyphein.
 const helpers=[...all.filter(i=>members[i].id!==1),...all.filter(i=>members[i].id===1)];
 function cast(id,target){
   const i=helpers.find(i=>ready(i,id));
   return i!=null&&order(i,spellCode(id),target);
 }
 function use(id,target,priority=helpers){
   if(!stock[id])return false;
   const i=priority.find(i=>free(i)&&party[i].ail===12)??priority.find(free);
   if(i==null)return false;
   stock[id]--;
   return order(i,itemCode(id),target);
 }
 const sun=living.find(i=>has(i,160));
 if(sun!=null){
   cast(160);
   if(party[sun].modifiers?.makakaja<2)cast(90);
   if(party[sun].sp<cards[sun].spCost*2)use(34,sun);
 }
 const first=foe.id===169,purple=foe.id===170;
 if((first||purple)&&!cast(93)){
   // Prefer a fast helper. Save the only source of Tarukaja or Dekaja
   // for its own job when another fighter can put up the barrier.
   const speed=members.map((m,i)=>battleStats(m,cards[i],db)?.ag??cards[i].stats[3]);
   const rank=i=>has(i,87)||has(i,160)?2:has(i,91)?1:0;
   const priority=helpers.slice().sort((i,j)=>rank(i)-rank(j)||speed[j]-speed[i]);
   use(13,undefined,priority);
 }
 const health=i=>party[i].hp/party[i].max;
 const hurt=living.filter(i=>health(i)<.85).sort((a,b)=>health(a)-health(b));
 if((hurt.length||purple)&&!cast(100)&&!cast(99)){
   for(const i of hurt.slice(0,2))if(health(i)<.57)use(3,i);
 }
 const revive=all.filter(i=>!party[i].hp&&party[i].ail===17);
 const importance=i=>members[i].id===1?0:has(i,99)||has(i,100)?1:2;
 for(const i of revive.sort((a,b)=>importance(a)-importance(b))){
   if(cast(108,i)||use(5,i)||use(4,i))break;
 }
 if(foe.modifiers?.rakukaja>0||foe.modifiers?.tarukaja>0)cast(91);
 for(const [status,item,spell] of [[15,6,105],[14,7,104],[16,9,106]]){
   const i=living.find(i=>party[i].ail===status);
   if(i!=null&&!use(item,i))cast(spell,i);
 }
 const sick=living.filter(i=>[12,3,4,7,8,11].includes(party[i].ail));
 if(sick.length&&!(sick.length>1&&use(11)))use(10,sick[0]);
 const healer=living.find(i=>(has(i,99)||has(i,100))&&party[i].sp<cards[i].spCost);
 if(healer!=null&&healer!==sun)use(34,healer);
 const needs=id=>living.filter(i=>party[i].modifiers?.[id]<2).length;
 if(living.length&&needs('tarukaja')>=Math.min(2,living.length))cast(87);
 if(needs('rakukaja')>=2)cast(88);
 for(const i of living)if(free(i))order(i,attack[i]);
 // Reuse the same reach, availability and target checks as By round.
 return roundRequests(v,members,{[v.round]:row}).orders;
}
