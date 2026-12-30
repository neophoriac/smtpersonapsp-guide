// Build each display round once. Scrubbing never mutates the starting setup.
import party from '../party/party-data.mjs';
import tracker from '../tracker/tracker-data.mjs';
import catalog from './planner-data.mjs';
import {columnText,name,skill} from './planner-controls.mjs';
import {kind,targets} from './planner-targets.mjs';
import {itemKind} from './planner-items.mjs';
import {chosen} from './planner-party.mjs';
import {outcome} from './planner-trials.mjs';

export const difficulty=['Normal','Beginner','Expert'];
export const art=id=>'assets/'+catalog.foes[id].art+'.png';
export const format=n=>Number(n).toLocaleString('en-US');
export const decimal=n=>Number.isFinite(n)?Number(n.toFixed(1)):'—';
export const esc=s=>String(s).replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[x]);
export const actions={gun:'Gun',blade:'Weapon',magic:'Skill',heal:'Support',bag:'Item',guard:'Guard',swap:'Switch',inactive:'No order'};

function enemies(fight,initial){
 const units=targets(fight);
 return units.map(([id,cell,slot])=>{
   const same=units.filter(([k])=>k===id);
   const number=same.length>1?same.findIndex(u=>u[2]===slot)+1:null;
   const label=catalog.foes[id].name+(number?' '+number:'');
   return {id,cell,slot,number,label,img:art(id),max:initial.enemies.find(a=>a.slot===slot)?.hp||0};
 });
}
function order(move,m,team,foes){
 if(move?.absent)return {type:'inactive',label:'No order',target:''};
 if(!move){
   if(m.order===0||m.order===1)move={cmd:m.order===0?0:3};
   else if(m.order===2)move={guard:true};
   else return {type:'inactive',label:'No order',target:''};
 }
 if(move.guard)return {type:'guard',label:'Guard',target:''};
 if(move.change)return {type:'swap',label:party.names.personas[move.change].name,
   target:!move.equipped?'Unconfirmed':move.equipped===move.change?'Next round':'Still using '+party.names.personas[move.equipped].name};
 const {cmd,id,ally,enemy,item}=move;
 const mode=item?itemKind(item):cmd===0||cmd===3?'':kind(id);
 const type=item?'bag':cmd===0?'blade':cmd===3?'gun':ally!=null||['allies','ally','party','revive'].includes(mode)?'heal':'magic';
 const label=item?party.goods[item]?.[0]:cmd===0?'Weapon':cmd===3?'Gun':party.names.skills[id];
 let target=foes.find(f=>f.slot===move.slot)?.label||catalog.foes[enemy]?.name||(foes.length===1?foes[0].label:'Auto target');
 if(mode==='foes')target='All foes';
 else if(mode==='reach-many')target='Foes in reach';
 else if(mode==='lowest')target='Lowest-level foe';
 else if(move.multi)target='Multiple foes';
 if(mode==='allies'||mode==='party'||move.group)target=id===109?'Other allies':'Party';
 else if(ally!=null)target=team[ally]?.name;
 const link=['heal','magic'].includes(type)?skill(id)?.outerHTML:null;
 return {type,label:label||actions[type],target:target||'',link};
}
export function square(cell,hostile){
 const row=Math.floor(cell/5);
 return 'Row '+(hostile?5-row:row+1)+' · '+columnText(cell%5+1).replace(/^c/,'C');
}
export function movement(unit){
 const hostile=unit.slot!=null;
 return (hostile?unit.label:unit.m.name)+' · '+square(unit.from,hostile)+' → '+square(unit.cell,hostile);
}
// Keep the last known square of a defeated or departed fighter only until
// someone occupies it. A half-column sprite overlaps two grid squares.
function place(units,frame,previous,hostile){
 const occupied=[];
 const overlaps=cell=>occupied.some(c=>Math.floor(c/5)===Math.floor(cell/5)&&Math.abs(c-cell)<1);
 for(const u of units){
   const slot=hostile?5+u.slot:u.i;
   const last=previous[slot];
   const start=frame.start[slot],end=frame.end[slot];
   u.cell=end??start??null;
   if(last!=null&&u.cell!=null&&last!==u.cell)u.from=last;
   if(u.cell!=null&&u.hp&&!u.left)occupied.push(u.cell);
 }
 // Place new casualties before older markers, never over a living fighter.
 for(const older of [false,true])for(const u of units){
   const slot=hostile?5+u.slot:u.i;
   if((frame.start[slot]==null&&frame.end[slot]==null)!==older)continue;
   if(!u.hp||u.left){
     const cell=u.cell??previous[slot];
     u.cell=cell!=null&&!overlaps(cell)?cell:null;
     if(u.cell!=null)occupied.push(u.cell);
   }
   previous[slot]=u.cell;
 }
}
// The dedicated Takeda controller stores the confirmed command as a tuple.
function takedaMove(move){
 if(!move)return {absent:true};
 const [cmd,id,item,target,mask]=move;
 const aimed=mask&&!(mask&(mask-1));
 return {cmd,id,item:cmd===2?item:0,guard:cmd===5,
   ally:aimed&&target<5?target:null,slot:aimed&&target>=5?target-5:null,multi:!!mask&&!aimed};
}
export function teamFor(plan,fight){
 return chosen(plan,fight).map(m=>({...m,name:name(m),img:tracker.members[m.id].image,
   persona:party.names.personas[m.personas[m.equipped]?.id]?.name||'None'}));
}
export function starting(plan,fight){
 const team=teamFor(plan,fight);
 const foes=enemies(fight,{enemies:[]}).map(u=>({...u,hp:null}));
 const orders=team.map((m,i)=>{
   const injured=fight.n===13&&[4,5,9].includes(m.id);
   const max=m.hp[1],hp=injured?Math.min(m.hp[0],Math.floor(max/4)):m.hp[0];
   return {m,i,hp,max,cell:m.cell<0?null:m.cell};
 });
 return {team,foes,orders};
}
export function replay(log,fight){
 const {result,plan,casts}=log;
 const team=teamFor(plan,fight);
 const key=outcome(result);
 const status=({won:'Victory',lost:'Defeat',retreat:'Retreat'})[key]||'Unfinished';
 const boss=r=>r.enemies.reduce((s,x)=>s+(x.left?0:x.hp),0);
 const max=Math.max(boss(result.initial),result.second?boss(result.second):0);
 const positions=log.positions;
 let previous=positions?.initial?.slice()||[];
 const rounds=result.rounds.map((r,j)=>{
   const prev=j===result.second?.round?result.second:
     result.rounds[j-1]||(Array.isArray(result.opening)?{hp:result.opening}:result.opening)||result.initial;
   const stage=result.second&&j>=result.second.round?result.second:result.initial;
   const group=stage===result.initial?fight:catalog.rows.find(a=>a.n===(stage.encounter??result.following))||fight;
   const foes=enemies(group,stage).map(unit=>{
     const current=r.enemies.find(e=>e.slot===unit.slot);
     return {...unit,hp:current?.hp??0,left:!!current?.left};
   });
   const orders=team.map((m,i)=>({
     ...order(r.moves?takedaMove(r.moves[i]):casts?.[j]?.[i]||(!prev.hp[i]||plan.pilot||plan.byRound?{absent:true}:null),m,team,foes),
     note:casts?.[j]?.[i]?.unreached?'Skipped':casts?.[j]?.[i]?.reason||'',
     hp:r.hp[i],delta:r.hp[i]-prev.hp[i],max:stage.maxHp?.[i]??m.hp[1],m,i,cell:m.cell
   }));
   const frame=positions?.rounds?.[j];
   const tracked=frame?.start?.length===14&&frame?.end?.length===14;
   if(tracked){
     if(j===result.second?.round)previous=positions.second?.slice()||[];
     place(orders,frame,previous,false);
     place(foes,frame,previous,true);
   }else previous=[];
   const moves=[...orders,...foes].filter(u=>u.cell!=null&&u.from!=null);
   return {n:j+1,foes,boss:boss(r),delta:boss(r)-boss(prev.enemies?prev:stage),orders,tracked,moves};
 });
 return {team,status,key,max:Math.max(max,...rounds.map(r=>r.boss),1),rounds,plan,fight,art:art(fight.enemy)};
}
