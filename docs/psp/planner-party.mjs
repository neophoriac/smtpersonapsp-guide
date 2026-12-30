import {spells} from './planner-moves.mjs';
import {itemId} from './planner-items.mjs';
import catalog from './planner-data.mjs';
import {learned,levelStart,pointsLeft,rankPoints} from './planner-growth.mjs';
import {battleBytes,battleSnapshot,checkParty,animationOffset,resetSkillCursor,hasCommandCursors} from './takeda-slot.mjs';
import {prepareAuto,battleGrid} from './boss-encounter.mjs';
import {readPartyReach,suggestFormation,targetMask} from '../party/formation-planner.mjs';
import party from '../party/party-data.mjs';

export const scripted=n=>n<5||n===6||n===7||n===17||n===18;
export const canGuide=fight=>!scripted(fight.n);
// Only 58 and 59 occur on the streets without an ordinary dungeon draw.
// The street background forces the Normal opening in battle initialization.
export const canChooseOpening=fight=>!fight.boss&&!scripted(fight.n)&&fight.n!==58&&fight.n!==59;
export const manual=3;
export const cardsFor=m=>m.personas.map((p,i)=>p&&{...p,index:i}).filter(Boolean);
export function natural(id,rank=1){
 const s=catalog.stock[id-1],g=catalog.growth[s.growth];
 const [spCost,level,arcana]=s.base;
 const values=[...s.base.slice(3,8),...s.magic].map((v,j)=>Math.min(j<5?99:999,
   g.slice(j*7,j*7+rank-1).reduce((a,b)=>a+b,v)));
 return {id,rank,level,arcana,spCost,points:rankPoints(rank),resist:s.base[8],stats:values.slice(0,5),magic:values.slice(5),
   affinity:Array.from({length:9},(_,i)=>(s.fits>>>(2*i))&3),
   skills:learned(s.skills,rank)};
}
export function example(id){
 const m=catalog.examples[id];
 return {id,level:m.level,...levelStart(m.level),personaLevel:m.personaLevel,personaExp:levelStart(m.personaLevel).exp,
   hp:[m.maxHP,m.maxHP],sp:[m.maxSP,m.maxSP],
   equipment:[...m.equipment],base:[...m.base],equipped:0,personas:[natural(m.persona,m.rank)]};
}
export function fromSave(data){
 const members=structuredClone(data.members);
 const {active,grids,auto}=data.formations;
 members.forEach((m,i)=>{
   m.source=i;
   m.personas.forEach((p,k)=>{if(p)p.original=k;});
 });
 return {members,cells:members.map((m,i)=>grids[active]?.[i]??-1),auto:members.map((m,i)=>auto[i]??manual),
   difficulty:data.difficulty,inventory:{...data.inventory},pilot:false,custom:false};
}
export function examplePlan(){
 return {members:[1,2,4,5,9].map(example),cells:[6,22,0,2,4],auto:[1,1,0,0,1],inventory:{1:5},difficulty:0,pilot:false,custom:true};
}
export function activeIndices(plan,n){
 return n===10?[1,2].map(id=>plan.members.findIndex(m=>m.id===id)).filter(i=>i>=0):
   plan.members.flatMap((m,i)=>n===14&&m.id===2?[]:[i]);
}
export function chosen(plan,fight){
 const cells=battleGrid(plan.cells,fight.firstTurn);
 return activeIndices(plan,fight.n).map(i=>({...plan.members[i],i,cell:cells[i],
   order:plan.byRound&&plan.auto[i]===manual?2:plan.auto[i]}));
}
export function formationError(cells){
 if(!cells.every(c=>Number.isInteger(c)&&c>=0&&c<25))return 'Choose a square for each member.';
 if(!cells.some(c=>c<5))return 'Keep at least one member in the front row.';
 if(cells.some((c,i)=>cells.slice(i+1).some(d=>Math.abs(c%5-d%5)+Math.abs(Math.floor(c/5)-Math.floor(d/5))<2)))
   return 'Leave a space between members in the same row or column.';
 return '';
}
export function reach(plan,fight){
 const active=chosen(plan,fight);
 const targets=fight.units.filter(([id])=>id!==184&&id!==194).map(([,cell])=>cell);
 const formations={grids:[active.map(m=>m.cell)],active:0,auto:active.map(m=>m.order>=1000?3:m.order)};
 const rows=readPartyReach({members:active,formations},party.reach);
 for(const [index,member] of rows.entries())for(const a of member.actions){
   if(active[index].order===1000+a.id&&a.kind==='skill')a.auto=true;
   a.range=a.range.map((_,c)=>{
     const mask=targetMask([a],c);
     return targets.filter(t=>mask[Math.floor(t)]).length;
   });
 }
 return rows;
}
export function optimize(plan,fight,skills=false){
 placeMembers(plan,fight,suggestFormation(reach(plan,fight),skills));
}
export function placeMembers(plan,fight,grid){
 if(!grid)return;
 const next=battleGrid(grid,fight.firstTurn).slice();
 const active=activeIndices(plan,fight.n);
 active.forEach((i,j)=>plan.cells[i]=next[j]);
 // Reserve squares must also respect the gap when the full party returns.
 const displaced=[];
 for(const [i,c] of plan.cells.entries()){
   if(active.includes(i))continue;
   if(formationError([...next,c]))displaced.push(i);
   else next.push(c);
 }
 for(const i of displaced){
   const cell=Array.from({length:25},(_,j)=>j).find(j=>!formationError([...next,j]));
   plan.cells[i]=cell;
   next.push(cell);
 }
}
export const unspentPoints='Assign the protagonist’s remaining stat points before starting.';
export function issue(plan,fight){
 const active=chosen(plan,fight),has=id=>active.some(m=>m.id===id);
 if(fight.n===2&&!has(2))return 'Add Maki for the Leprechaun scene.';
 if(fight.n===4&&!has(7))return 'Add Ayase to play the factory scene.';
 if(fight.n===5&&!has(4))return 'Takeda’s opening scene needs Nanjo. Add him or choose another fight.';
 if(fight.n===6&&!has(9))return 'Add Reiji or choose Ogre + Kandori for the other Art Room scene.';
 if(fight.n===10&&active.length!==2)return 'This version needs the protagonist and Maki. Add Maki or choose the full party.';
 if(fight.n===17&&(!has(7)||!has(8)||!has(4)&&!has(6)))return 'Kenta’s scene needs Ayase, Yukino and either Nanjo or Elly.';
 if(!active.length)return 'Add an active party member.';
 for(const m of active){
   if(pointsLeft(m))return unspentPoints;
   const p=m.personas[m.equipped];
   if(!p)return 'Choose a Persona for each member.';
   if(!p.affinity[m.id-1]||p.level>m.personaLevel)return 'Check Persona affinity and Persona levels.';
   if(m.order>=1000&&!plan.pilot&&!scripted(fight.n)){
     const item=itemId(m.order);
     if(item&&!plan.inventory[item])return 'That item is missing. Change the order or add supplies.';
     if(!item&&!spells(m,p).includes(m.order-1000))return 'Choose a battle skill this fighter can use.';
   }
   if(m.order===manual&&!plan.pilot&&!scripted(fight.n))return 'Choose an order for anyone set to Manual.';
 }
 // A story restriction may take everyone in the front row out of a valid lineup.
 if(scripted(fight.n)||active.length<plan.members.length&&!formationError(plan.cells))return '';
 return formationError(active.map(m=>plan.cells[m.i]));
}
function writeCard(bytes,view,index,p,owner){
 const a=0x280+index*100,s=catalog.stock[p.id-1];
 if(p.original==null){
   bytes.fill(0,a,a+100);
   view.setUint32(a+12,s.fits,true);
   bytes[a+24]=p.id;
   bytes.set(s.skills,a+0x55);
   bytes[a+0x5b]=p.inherited??0;
   bytes[a+0x5c]=p.potential??0;
   bytes[a+0x60]=owner;
 }
 p.points.forEach((value,i)=>view.setInt32(a+i*4,value,true));
 p.magic.forEach((n,j)=>view.setUint16(a+16+2*j,n,true));
 bytes.set([p.spCost,p.level,p.arcana,...p.stats,p.resist,p.rank],a+0x44);
 bytes.fill(0,a+0x4e,a+0x55);
 bytes.set(p.skills,a+0x4e);
}
// Rebuild a compact roster on a private copy. Pull original card records
// from the untouched snapshot, including inherited skills and Rank points.
export function needsRecalculation(save,plan){
 return plan.custom||!save||plan.members.some(m=>{
   const original=save.members[m.source];
   return m.equipped!==original?.equipped||m.equipment.some((id,i)=>id!==original.equipment[i]);
 });
}
export function materialize(save,plan,fight){
 const raw=save?battleBytes(save.battleInput):new Uint8Array(0x4b88);
 if(!raw)throw Error('stale');
 const bytes=raw.slice(),view=new DataView(bytes.buffer);
 if(!save)bytes[animationOffset]=2;
 const slots=[0,1,2,3,4].filter(i=>raw[0xf00+i]!==255);
 const current=plan.members,cells=plan.cells;
 bytes.fill(0,0,0xf00);
 bytes.fill(255,0xf00,0xf05);
 bytes[0xf07]=0;
 bytes.fill(255,0xf08,0xf18+100);
 for(let i=0;i<32;i++)bytes[0x280+i*100+0x60]=255;
 current.forEach((m,i)=>{
   const a=128*i,src=128*raw[0xf00+slots[m.source]];
   if(m.source!=null){
     if(raw[src+62]!==m.id)throw Error('stale');
     bytes.set(raw.subarray(src,src+128),a);
   }
   bytes[0xf00+i]=i;
   if(cells[i]>=0&&activeIndices(plan,fight.n).includes(i))bytes[0xf18+cells[i]]=i;
   bytes[0x1640+i]=plan.auto[i]>=1000?3:plan.auto[i];
   [...m.hp,...m.sp].forEach((n,k)=>view.setUint32(a+4*k,n,true));
   if(m.growth||m.source==null)[m.exp,m.levelExp,m.next].forEach((n,k)=>view.setUint32(a+16+4*k,n,true));
   if(m.plOrigin||m.source==null)view.setUint32(a+28,m.personaExp??0,true);
   m.equipment.forEach((n,k)=>view.setUint16(a+32+k*2,n,true));
   bytes[a+62]=m.id;bytes[a+0x6a]=m.level;
   bytes.set(m.base,a+0x70);bytes[a+0x75]=m.personaLevel;
   const equipped=m.personas[m.equipped];
   if(m.source==null||equipped?.rankSource||equipped?.original!==raw[src+0x76])resetSkillCursor(bytes,m.id);
   bytes[a+0x76]=m.equipped;
   bytes.fill(255,a+0x78,a+0x7b);
   m.personas.forEach((p,j)=>{
     if(!p)return;
     const index=3*i+j;
     bytes[a+0x78+j]=index;
     if(p.original!=null){
       const from=0x280+100*raw[src+0x78+p.original];
       if(raw[from+24]!==p.id)throw Error('stale');
       bytes.set(raw.subarray(from,from+100),0x280+100*index);
     }
     if(p.original==null||p.rankSource)writeCard(bytes,view,index,p,m.id);
   });
   bytes[a+0x7c]=m.personas[m.equipped]?.resist??0;
 });
 view.setUint32(0x4498,plan.difficulty,true);
 bytes.fill(0,0x1010,0x1318);
 let index=0;
 for(const [id,n] of Object.entries(plan.inventory))if(n>0&&+id<=386)view.setUint16(0x1010+2*index++,(n<<9)|+id,true);
 const edited={moon:save?.moon??0,members:current,inventory:plan.inventory,formations:{active:0,grids:[cells],auto:plan.auto},
   difficulty:plan.difficulty,battleInput:battleSnapshot(bytes,hasCommandCursors(save?.battleInput)),fusion:{cards:save?.fusion?.cards}};
 return edited;
}
export function setupFor(save,fight){
 if(fight.boss&&fight.n!==5)return prepareAuto(fight.enemy,save,fight.n);
 const party=save.members,cells=save.formations.grids[save.formations.active],bytes=battleBytes(save.battleInput);
 // An enemy can skip its opening invitation when its Spell Card
 // is already in hand. Only the current hand counts, never card history.
 const cards=save.fusion?.cards;
 if(bytes&&Array.isArray(cards)&&cards.length<=12&&cards.every(id=>Number.isInteger(id)&&id>=1&&id<=142))
   bytes.set(cards,0x1410);
 return {encounter:fight.n,bytes,party,cells,foes:fight.units.map(u=>u[0]),error:checkParty(party,cells,bytes)};
}
