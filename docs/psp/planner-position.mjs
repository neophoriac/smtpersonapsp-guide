// Score layouts and carried Personas before battle. Every candidate still
// goes through the full battle loop, including changes between waves.
import {bestFormation} from '../party/formation-planner.mjs';
import {enemyStats} from '../compendium/bosses/boss-plan.mjs';
import {battleStats,canInvoke,spellBase} from '../compendium/bosses/takeda-plan.mjs';
import {chance,equipment,incomingDamage,reachesCell} from '../compendium/bosses/takeda-attacks.mjs';
import db from '../compendium/bosses/takeda-data.mjs';
import match from '../compendium/bosses/boss-matchups.mjs';
import data from './position-data.mjs';
import catalog from './planner-data.mjs';
import {commandMenu} from './planner-commands.mjs';
import {bestAttack} from './planner-controller.mjs';
import {chosen,formationError,placeMembers} from './planner-party.mjs';

function opening(fight,moon){
 const phase=moon===8?0:moon===0?2:1;
 return fight.units.filter(([id])=>id!==184&&id!==194).map(([id,cell,i])=>{
   const enemy=match.enemies[id]??{...catalog.foes[id],...data.info[id]};
   const key=data.positions[id]?.[cell]?.[phase];
   return {...enemyStats(enemy),id,cell,slot:5+i,moves:data.shapes[key]};
 });
}

// Compare the strongest eligible hit from each enemy. A spell and a
// weapon are alternatives on one turn. Neither predicts who gets targeted.
function exposure(card,stats,foes,living,difficulty,includeMagic){
 const resistance=match.defense[card.id];
 const risk=Array(25).fill(0);
 for(const enemy of foes){
   const worst=Array(25).fill(0);
   const base=Math.floor(enemy.atk**2/(4*Math.max(1,stats.defense)));
   const odds=chance(enemy.hit,stats.evasion,foes.length,living)/256;
   for(const [id,mask] of enemy.moves){
     const spell=db.spells[id],skill=db.strikes[id];
     if(spell&&!includeMagic)continue;
     const type=spell?match.types.indexOf(spell.element):id?skill.type:match.types.indexOf(enemy.attack);
     const code=resistance?.[type];
     if(code==null||!code||code>=10)continue;
     const raw=spell?spellBase(enemy.ma,spell.power,stats.md):
       Math.max(1,Math.floor(base*((skill?.power??0)+100)/100));
     const hit=incomingDamage(raw+1,code,difficulty)*odds;
     for(let c=0;c<25;c++)if(mask&(1<<c))worst[c]=Math.max(worst[c],hit);
   }
   for(let c=0;c<25;c++)risk[c]+=worst[c];
 }
 return risk;
}

export function positionScores(plan,fight,moon,includeMagic=false,later=null){
 const members=chosen(plan,fight),foes=opening(fight,moon);
 const waves=later?[foes,opening(later,moon)]:[foes];
 if(waves.some(w=>!w.length||w.some(f=>!f.hp||!f.moves))||members.some(m=>!m.hp[0]||m.ailment?.[0]))return null;
 // Even a group with no spells can punish a weakness to physical attacks.
 if(includeMagic&&!waves.some(w=>w.some(f=>f.moves.length)))return null;
 const slots=foes.map(f=>[f.id,f.cell,f.slot-5]);
 const party=[];
 for(const f of foes)party[f.slot]=f;
 function evaluate(m,index){
   const card=m.personas[index],stats=battleStats(m,card,db);
   if(!stats)return null;
   if(includeMagic&&(!match.defense[card.id]||!Number.isFinite(stats.md)||
     card.resist!==catalog.stock[card.id-1]?.base[8]))return null;
   const actor={hp:m.hp[0],sp:m.sp[0],ail:0};
   party[0]=actor;
   const skills=canInvoke(m,card)?card.skills:[];
   const p={...stats,skills,cost:card.spCost,sp:actor.sp,weapons:equipment(m,stats,db)};
   const risk=exposure(card,stats,foes,members.length,plan.difficulty,includeMagic);
   // The next group attacks on a different turn. Rate the more dangerous
   // wave at each square, keeping each side's numbers and hit odds separate.
   // Opening attacks still have to reach someone in the first group.
   if(later){
     const next=exposure(card,stats,waves[1],members.length,plan.difficulty,includeMagic);
     for(let c=0;c<risk.length;c++)risk[c]=Math.max(risk[c],next[c]);
   }
   return risk.map((danger,cell)=>{
     // Use actual menu aim restrictions, including automatic targeting.
     const menu=commandMenu({party,pos:[[2*(cell%5),Math.floor(cell/5)]],ranks:[card]},0,card.spCost,slots);
     const option={...p,menu,cell};
     const attack=bestAttack(option,foes,members.length,0).value;
     // A caster without a gun can be stranded when SP runs out. Keep
     // a useful melee target in range even if a spell opens the fight.
     const unarmed=!p.weapons.some(w=>w.id===m.equipment[1]);
     const fallback=unarmed?bestAttack({...option,skills:[]},foes,members.length,0).value:0;
     // Penalize pressure on low HP members. Prefer keeping a saved
     // position on a tie, then the shortest move to a legal square.
     const damage=Math.min(3,danger/actor.hp)*100;
     const distance=Math.abs(m.cell%5-cell%5)+Math.abs(Math.floor(m.cell/5)-Math.floor(cell/5));
     // Offset up to the full exposure penalty for retaining a fallback.
     // Other candidates still test the safer saved and skill-based grids.
     const reserve=fallback>0?300+Math.min(100,fallback):0;
     const score=Math.round((attack+reserve-damage)*100)*256+Number(cell===m.cell)*41-distance;
     return {score,attack,danger,fallback,index};
   });
 }
 const rows=[];
 for(const m of members){
   const cells=evaluate(m,m.equipped);
   if(!cells)return null;
   if(includeMagic){
     // Only swap a carried card before battle if it reduces the danger
     // here. Preserve an attack and any fallback when the caster runs dry.
     const current=cells.slice();
     for(const [i,p] of m.personas.entries()){
       if(i===m.equipped||!canInvoke(m,p))continue;
       const other=evaluate(m,i);
       if(!other)continue;
       for(const [j,c] of other.entries()){
         if(c.score>cells[j].score&&c.danger<current[j].danger&&c.attack>0&&
           (!current[j].fallback||c.fallback))cells[j]=c;
       }
     }
   }
   rows.push(cells);
 }
 return rows;
}

// One strong opening spell can hide a blind spot. Keep a gun line to
// Power and the tentacles. When a regular enemy can reflect or absorb
// Lilim's group spell, the protagonist may have to shoot the entire group.
export function coverFlanks(grid,party,units){
 const i=party.findIndex(m=>m.id===1);
 if(i<0||grid[i]%5===2)return grid;
 const lilim=party[i].personas[party[i].equipped]?.id===79;
 const unsafe=lilim&&units.some(([id])=>!match.enemies[id]&&catalog.foes[id]?.resist?.[19]>=10);
 const targets=unsafe?units:units.filter(([id])=>id===31||id>=189&&id<=192);
 if(!targets.length)return grid;
 const [,gun,ammo]=party[i].equipment,w=db.weapons[gun];
 if(!w||!db.shells[ammo])return grid;
 const weapon={...w,grid:db.ranges[w.range]};
 const coverage=c=>targets.filter(([,cell])=>reachesCell(c,cell,weapon)).length;
 let best=grid,hits=coverage(grid[i]);
 const center=[2,7,12,17,22].sort((a,b)=>Math.abs(a-grid[i])-Math.abs(b-grid[i]));
 for(const cell of center){
   const next=grid.slice(),other=grid.indexOf(cell);
   if(other>=0)next[other]=grid[i];
   next[i]=cell;
   const count=coverage(cell);
   if(count<=hits||formationError(next))continue;
   best=next;hits=count;
 }
 return best;
}

export function positionForEncounter(plan,fight,moon,includeMagic=false){
 const rows=positionScores(plan,fight,moon,includeMagic);
 if(!rows)return;
 let grid=bestFormation(rows,(row,cell)=>row[cell].score);
 if(!grid)return;
 if(includeMagic){
   const party=chosen(plan,fight);
   grid=coverFlanks(grid,party,fight.units);
   grid.forEach((cell,j)=>plan.members[party[j].i].equipped=rows[j][cell].index);
 }
 placeMembers(plan,fight,grid);
 return rows;
}

// Keep an existing formation while comparing carried Personas. A different
// square can change both weapon reach and exposure to an enemy attack.
export function defensiveCards(plan,fight,rows){
 if(!rows)return false;
 let changed=false;
 for(const [j,m] of chosen(plan,fight).entries()){
   const next=rows[j][m.cell].index;
   if(next===m.equipped)continue;
   plan.members[m.i].equipped=next;
   changed=true;
 }
 return changed;
}
