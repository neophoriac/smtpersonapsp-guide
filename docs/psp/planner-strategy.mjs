import {outcome,trialWaits,samplePhase} from './planner-trials.mjs';

// Compare like with like. All setups face the same starting states and
// confirmation offsets, with no extra pauses during uninterrupted Auto.
export const sampleRoll=()=>Array.from(crypto.getRandomValues(new Uint8Array(8)),v=>v.toString(16).padStart(2,'0')).join('');
export function withPauses(base,extra){
 if(!base)return extra;
 const times=base.slice();
 for(const [round,delay] of Object.entries(extra))times[round]=((times[round]||0)+delay)%4;
 return times;
}
// An audio check changes the mixer phase alone. Button tests keep
// the original phase, including when Suggested picked a later trial.
export function timingInput(base,delays,schedule){
 return {...base,another:false,...(schedule.fieldPhase!=null?
   {fieldPhase:schedule.fieldPhase,waits:delays}:{waits:withPauses(delays,schedule)})};
}
export function spent(before,after){
 const items=Object.entries(before.bag).reduce((n,[id,qty])=>n+Math.max(0,qty-after.bag[id]),0);
 const sp=before.party.slice(0,5).reduce((n,a,i)=>n+(a.id?Math.max(0,a.sp-after.party[i].sp):0),0);
 const survivors=before.party.slice(0,5).flatMap((a,i)=>a.id?[after.party[i].hp/Math.max(1,a.max)]:[]);
 return {items,sp,weakest:Math.min(1,...survivors)};
}
const reliable=(a,b)=>b.wins-a.wins||a.incomplete-b.incomplete||b.hp-a.hp||a.turns-b.turns||a.items-b.items||a.sp-b.sp;
const fast=(a,b)=>a.turns-b.turns||reliable(a,b);
const conserve=(a,b)=>a.items-b.items||a.sp-b.sp||reliable(a,b);
export function rankStrategies(rows){
 const ranked=rows.filter(r=>r.wins).sort(reliable);
 if(!ranked.length)return [];
 // Avoid recommending a lucky one-off to save a single turn or item.
 const choices=ranked.filter(r=>r.wins*5>=ranked[0].wins*4&&r.incomplete<=ranked[0].incomplete);
 return [ranked[0],choices.slice().sort(fast)[0],choices.slice().sort(conserve)[0]];
}
function stats(r){
 const mean=n=>r.wins?n/r.wins:null;
 return {wins:r.wins,trials:r.trials,incomplete:r.incomplete,hp:mean(r.health),turns:mean(r.rounds),items:mean(r.used),sp:mean(r.spent)};
}
const prelim=3,final=12;
export async function compareStrategies(plans,run,progress,limit,parallel=false){
 const rows=plans.map((plan,index)=>({plan,index,trials:0,wins:0,health:0,rounds:0,used:0,spent:0,incomplete:0}));
 if(!rows.length)return {error:'party'};
 let pool=rows,problem,unfinished=0,previewed=null;
 for(let i=0;i<final;i++){
   if(i===prelim){
     const ranked=rows.map(r=>({...stats(r),index:r.index})).sort(reliable);
     const finalists=new Set([...rankStrategies(ranked),...ranked].map(r=>r.index));
     pool=[...finalists].slice(0,4).map(n=>rows[n]);
   }
   const roll=i?sampleRoll():null,waits=i?trialWaits(true,crypto,limit):null;
   // Keep the first pass identical to Run battle. Draw once for the
   // whole pass so worker scheduling cannot favor a particular setup.
   const fieldPhase=i?samplePhase():undefined;
   const trial=row=>run(row.plan,roll,waits,fieldPhase);
   const batch=parallel?pool.map(trial):null;
   for(const [j,row] of pool.entries()){
     progress({search:true,pass:i+1,of:final,setup:j+1,setups:pool.length});
     const data=await (batch?batch[j]:trial(row));
     if(data.cancelled)return data;
     if(data.error==='load')return data;
     row.trials++;
     if(!data.result){
       problem=data.error;
       row.incomplete++;unfinished++;
       continue;
     }
     const won=outcome(data.result)==='won';
     // Keep the first win on screen even if the opening trial lost.
     if(previewed===null||won&&!previewed){
       previewed=won;
       progress({preview:data});
     }
     // Show a real example of a win if one occurred. The separate 200
     // trials never reuse this example or select a different plan.
     if(!row.log||won&&!row.wins)row.log=data;
     if(!won)continue;
     row.wins++;
     row.health+=data.usage.weakest;
     row.rounds+=data.result.rounds.length;
     row.used+=data.usage.items;
     row.spent+=data.usage.sp;
   }
   if((i+1)%prelim===0&&i+1<final){
     const early=results();
     if(early.comparison?.choices.length)progress({early});
   }
 }
 return results();
 function results(){
   const best=rankStrategies(pool.map(r=>({...stats(r),index:r.index})));
   const selected=best.length?[...new Set(best)]:[];
   const first=selected.length?rows[selected[0].index]:pool.find(r=>r.log)||rows.find(r=>r.log);
   if(!first)return {error:problem||'coverage'};
   const comparison={rolls:pool[0].trials,tried:rows.length,finalists:pool.length,unfinished,
     choices:best.map(r=>selected.indexOf(r)),
     examples:selected.map(r=>({stats:stats(rows[r.index]),log:rows[r.index].log}))};
   return {...first.log,comparison,attempt:rows.length};
 }
}
