// Build one extra candidate from loose inventory. A score only decides
// which kit to try. The battle engine still evaluates the resulting plan.
import catalog from './planner-data.mjs';
import db from '../compendium/bosses/takeda-data.mjs';
import match from '../compendium/bosses/boss-matchups.mjs';
import {enemyStats,hitCounts} from '../compendium/bosses/boss-plan.mjs';
import {battleStats} from '../compendium/bosses/takeda-plan.mjs';
import {chance,equipment,reachesCell,sequence,weaponDamage} from '../compendium/bosses/takeda-attacks.mjs';

// Each bit is a member already assigned a spare in this slot. A layer
// consumes at most one copy and keeps the best result for each subset.
// Equipped gear stays with its owner until the complete assignment wins.
export function distribute(scores,inventory){
 const best=new Map([[0,{gain:0,changes:[]}]]);
 let top=best.get(0);
 for(const [id,gains] of scores){
   const copies=Math.min(inventory[id]||0,gains.length);
   for(let copy=0;copy<copies;copy++){
     for(const [mask,prev] of [...best]){
       for(let i=0;i<gains.length;i++){
         if(!(gains[i]>0)||mask&(1<<i))continue;
         const next=mask|(1<<i),gain=prev.gain+gains[i];
         if(best.has(next)&&best.get(next).gain>=gain)continue;
         const option={gain,changes:[...prev.changes,[i,id]]};
         best.set(next,option);
         if(gain>top.gain)top=option;
       }
     }
   }
 }
 return top.changes;
}

// Chance and hit distribution use the same tables as the attack planner.
// Estimate the opening attack before anyone has moved or been defeated.
function attack(member,stats,slot,foes,count,hits){
 const weapon=equipment(member,stats,db).find(w=>w.id===member.equipment[slot]);
 if(!weapon)return 0;
 const {cell}=member;
 const targets=foes.filter(t=>reachesCell(cell,t.cell,weapon));
 if(!targets.length)return 0;
 const type=weapon.type,mode=weapon.target&15;
 const single=mode===1||mode===8;
 if(!single&&targets.some(t=>t.resist[type]>=10))return 0;
 const damage=new Map(targets.map(t=>{
   const prob=chance(weapon.hit,t.evasion,count,foes.length)/256;
   const hit=weaponDamage(weapon,t,false,1,0);
   return [t,t.resist[type]>=10?0:hit*prob];
 }));
 if(!hits.has(weapon.hits))hits.set(weapon.hits,hitCounts({...weapon,target:1},1));
 let best=0;
 for(const first of single?targets:[targets[0]]){
   let total=0;
   for(const [n,p] of hits.get(weapon.hits)){
     for(const t of sequence(targets,first,mode,n))total+=p*damage.get(t);
   }
   best=Math.max(best,total);
 }
 return best;
}

function protection(stats,foes,count){
 // Expected exposure to one physical attack per enemy. This also values
 // Agility and Vitality when a Persona does not already supply more.
 return -foes.reduce((sum,t)=>sum+chance(t.hit,stats.evasion,foes.length,count)*
   Math.max(1,Math.floor(t.atk*t.atk/(4*Math.max(1,stats.defense)))),0);
}

// Each choice replaces a gun, its shells or both. The five characters
// share the loose copies in the bag. Returning a worn item never makes
// it available to another member during this search.
export function allocatePairs(options,inventory){
 const pool={...inventory};
 const rows=options.map(list=>list.filter(c=>c.gain>0).sort((a,b)=>b.gain-a.gain||a.take.length-b.take.length));
 const bound=Array(rows.length+1).fill(0);
 for(let i=rows.length-1;i>=0;i--)bound[i]=bound[i+1]+(rows[i][0]?.gain||0);
 let best=0,result=[];
 const picks=[];
 function search(i,total){
   if(i===rows.length){
     if(total>best){best=total;result=picks.slice();}
     return;
   }
   if(total+bound[i]<=best)return;
   for(const c of rows[i]){
     if(total+c.gain+bound[i+1]<=best)break;
     if(!c.take.every(id=>pool[id]>0))continue;
     for(const id of c.take)pool[id]--;
     picks.push([i,c]);
     search(i+1,total+c.gain);
     picks.pop();
     for(const id of c.take)pool[id]++;
   }
   search(i+1,total);
 }
 search(0,0);
 return result;
}

function fitGuns(plan,active,foes,hits){
 const spares=catalog.gear.filter(([id,slot])=>(slot===1||slot===2)&&plan.inventory[id]>0);
 if(!spares.length)return false;
 const options=active.map(m=>{
   const [,oldGun,oldAmmo]=m.equipment;
   const eligible=(slot,current)=>[current,...spares.flatMap(([id,k,users])=>
     k===slot&&id!==current&&users.includes(m.id)&&(plan.inventory[current]||0)<99?[id]:[])];
   const guns=eligible(1,oldGun),shells=eligible(2,oldAmmo);
   const stats=battleStats(m,m.personas[m.equipped],db);
   if(!stats)return [];
   const before=attack(m,stats,1,foes,active.length,hits);
   const pairs=[];
   for(const gun of guns)for(const ammo of shells){
     if(!db.weapons[gun]||!db.shells[ammo]||gun===oldGun&&ammo===oldAmmo)continue;
     const member={...m,equipment:m.equipment.slice()};
     member.equipment[1]=gun;member.equipment[2]=ammo;
     const after=battleStats(member,m.personas[m.equipped],db);
     if(!after)continue;
     const gain=attack(member,after,1,foes,active.length,hits)-before;
     const take=[gun===oldGun?0:gun,ammo===oldAmmo?0:ammo].filter(Boolean);
     if(gain>0)pairs.push({gun,ammo,take,gain});
   }
   return pairs;
 });
 const selected=allocatePairs(options,plan.inventory);
 for(const [i,{gun,ammo}] of selected){
   const gear=plan.members[active[i].i].equipment;
   for(const [slot,id] of [[1,gun],[2,ammo]]){
     if(id===gear[slot])continue;
     if(gear[slot])plan.inventory[gear[slot]]=(plan.inventory[gear[slot]]||0)+1;
     plan.inventory[id]--;
     gear[slot]=id;
   }
 }
 return selected.length>0;
}

export function fitForEncounter(plan,active,fight,{gunsOnly=false}={}){
 const foes=[];
 for(const [id,cell] of fight.units){
   if(id===184||id===194)continue;
   const enemy=match.enemies[id]??catalog.foes[id];
   if(!enemy?.resist||!Number.isFinite(cell))return false;
   foes.push({...enemyStats(enemy),cell,hp:1});
 }
 if(!active.length||!foes.length)return false;
 const hits=new Map();
 if(gunsOnly)return fitGuns(plan,active,foes,hits);
 let changed=false;
 for(const slot of [3,4,5,6,0]){
   const items=catalog.gear.filter(([id,type])=>type===slot&&plan.inventory[id]>0);
   if(!items.length)continue;
   function value(m,id){
     const gear=m.equipment.slice();
     gear[slot]=id;
     const member={...m,equipment:gear};
     const stats=battleStats(member,m.personas[m.equipped],db);
     if(!stats)return -Infinity;
     return slot<3?attack(member,stats,slot,foes,active.length,hits):protection(stats,foes,active.length);
   }
   const current=active.map(m=>value(m,m.equipment[slot]));
   const gains=items.map(([id,,users])=>[id,active.map((m,i)=>
     users.includes(m.id)&&id!==m.equipment[slot]?value(m,id)-current[i]:0)]);
   for(const [i,id] of distribute(gains,plan.inventory)){
     const gear=plan.members[active[i].i].equipment,old=gear[slot];
     if(old)plan.inventory[old]=(plan.inventory[old]||0)+1;
     plan.inventory[id]--;
     gear[slot]=id;
     changed=true;
   }
 }
 return fitGuns(plan,active,foes,hits)||changed;
}
