import {testRolls,outcome,trialWaits,roundLimit,autoRoundLimit,focusRoundLimit,confirmationWaits,samplePhase} from './planner-trials.mjs';
import {manualRequests,spellId,skipsSkillMenu} from './planner-moves.mjs';
import {adaptiveController,attackLimits} from './planner-controller.mjs';
import {againstPandora,pandoraOrders,pandoraItems} from './planner-pandora.mjs';
import {bearRematch,rematchOrders,rematchItems} from './planner-rematch.mjs';
import {itemId,protectedOrders} from './planner-items.mjs';
import {roundItems,roundRequests,markRoundActions} from './planner-rounds.mjs';
import {itemObserver,itemSites,markSpending} from './planner-item-log.mjs';
import {runNative,confirmed} from './native-menu.mjs';
import {hasCommandCursors} from './takeda-slot.mjs';
import {loadNative} from './takeda-package.mjs';
import {battleOptions,secondBattle} from './boss-encounter.mjs';
import {readResult,battlePositions} from './boss-auto-result.mjs';
import {needsRecalculation,materialize,chosen,setupFor,scripted,canGuide,canChooseOpening,issue,optimize,formationError} from './planner-party.mjs';
import {trackOrders,otherPositions,swapToBack,retryRounds} from './planner-progress.mjs';
import {canInvoke} from '../compendium/bosses/takeda-plan.mjs';
import {test as takeda} from './takeda-psp-worker.mjs';

import {policyFor,searchSaved} from './planner-setups.mjs';
import {sampleRoll,timingInput,spent} from './planner-strategy.mjs';
const send=message=>self.postMessage(message);
// Capture names and squares now, before enemies disappear or change form.
function describe(order,v,actor){
 if(!order)return null;
 const [cmd,id,item,target,mask]=order;
 if(cmd===4)return {change:actor.personas[id].id};
 if(cmd===5)return {guard:true};
 if(target<5)return {id,item,ally:target,group:!!(mask&(mask-1))};
 const [x,y]=v.pos[target];
 return {cmd,id,...(item?{item}:{}),enemy:v.party[target].id,slot:target-5,multi:!!(mask&(mask-1)),row:5-y,column:1+x/2};
}
export async function simulate({save,plan:p,fight,another,roll=null,waits,fieldPhase,timing,animation,statPriority=0,firstTurn=0,reserve,varyTiming=false,watchProgress=false,trackPositions=false},loadPack,emit,record,roundCap=Infinity){
 if(![0,1,2].includes(firstTurn)||firstTurn&&!canChooseOpening(fight))return {error:'party'};
 if(!p||issue(p,fight))return {error:p?issue(p,fight):'party'};
 if(another)roll=sampleRoll();
 fieldPhase=varyTiming?samplePhase():fieldPhase??record?.fieldPhase;
 const progress=round=>emit({round,attempt:1});
 progress(0);
 const modified=needsRecalculation(save,p);
 // Story scenes place the actors themselves and have no formation editor.
 // Supply a legal entry grid for an incomplete slot, only in the working copy.
 const entry=scripted(fight.n)&&formationError(p.cells)?{...p,cells:[0,2,4,6,8].slice(0,p.members.length)}:p;
 const input=modified||entry.cells.some((c,i)=>c!==save.formations.grids[save.formations.active]?.[i])?materialize(save,entry,fight):save;
 const policy=p.weaken&&!fight.boss?{...policyFor(p.style),weaken:true}:policyFor(p.style);
 const log={plan:p,attempt:1,roll,fieldPhase};
 // Report the actual initial wait from the native path. Later music
 // changes and a second battle must not overwrite it.
 const notify=record?.onWait;
 record={...record,fieldPhase,onWait(event){
   if(event.previous==null)log.openingWait??=event.delay;
   notify?.(event);
 }};
 if(p.pilot&&fight.n===5){
   let outcome;
   try{
     await takeda({save:input,timing,animation,policy,reserve,seed:roll,record,trackPositions,waits:varyTiming?trialWaits(true):waits,loadPack,recalculate:modified},msg=>{
       if(msg.round)progress(msg.round);
       else outcome=msg;
     });
   }catch(e){record?.failure?.(e);return {error:e.message==='limit'?'limit':'coverage'};}
   if(!outcome?.result)return {error:outcome?.error||'coverage'};
   return {...log,...outcome,delays:waits};
 }
 const setup=setupFor(input,fight);
 if(setup.error)return {error:setup.error};
 let pack;
 try{pack=await loadPack();}catch{return {error:'load'};}
 const {encounter,bytes}=setup;
 const actors=chosen(p,fight),casts=[],points=[0,0,0,0,0];
 const pandora=p.pilot&&p.style==='pandora'&&againstPandora(encounter);
 const rematch=p.pilot&&p.style==='rematch'&&bearRematch(encounter);
 const decide=pandora?v=>pandoraOrders(v,actors):
   rematch?v=>rematchOrders(v,actors):
   p.pilot&&canGuide(fight)?adaptiveController(setup.party,policy):null;
 // A lone swordsman can finish Tesso after round 300. Give this tactic
 // the longer limits already used for fights against groups of healers.
 const extended=rematch||!!decide&&!!policy?.focus;
 const byRound=!decide&&p.byRound&&!scripted(encounter);
 const manual=!decide&&(byRound||actors.some(m=>spellId(m.order)||itemId(m.order)))&&!scripted(encounter);
 const opts=battleOptions(encounter,pack.options,!!decide,extended,manual);
 opts.firstTurn=setup.firstTurn=firstTurn;
 opts.timing=timing;
 opts.animation=animation;
 opts.recalculate=modified;
 opts.commandCursors=hasCommandCursors(input.battleInput);
 opts.waitForPrompt=opts.commandCursors&&!fight.boss&&!scripted(encounter);
 opts.compareTiming=!scripted(encounter);
 if(pandora)opts.itemIds=pandoraItems;
 if(rematch)opts.itemIds=rematchItems;
 if(manual)opts.itemIds=roundItems(actors,byRound?p.roundOrders:null);
 if(opts.itemIds?.length)opts.trace=[...opts.trace||[],...itemSites];
 const eachRound=!!decide||manual;
 const maxRounds=Math.min(roundCap,extended?focusRoundLimit:eachRound?roundLimit:autoRoundLimit);
 const monitor=decide&&!varyTiming?trackOrders():null;
 let warning;
 function failure(error){
   const stall=error==='limit'&&monitor?.diagnosis();
   return stall?{error,stall:{...warning,...stall}}:{error};
 }
 // Starting the next battle opens a fresh Auto menu as well.
 const repeats=eachRound||!!secondBattle(encounter);
 const delays=varyTiming?trialWaits(repeats,crypto,maxRounds):confirmationWaits(repeats,waits);
 const scene=scripted(encounter);
 const auto=eachRound||scene?0:actors.every(m=>m.order===0)?1:actors.every(m=>m.order===1)?2:3;
 // "Individual" on the Auto menu reads these settings during initialization.
 // Restrict changes to this private copy, including parties with empty slots.
 if(auto===3){
   let i=0;
   for(let j=0;j<5;j++)if(bytes[0xf00+j]!==255)bytes[0x1640+j]=actors[i++].order;
 }
 let count=0,notes=[];
 try{
   const battle=await runNative(pack,bytes,opts,{
     ...record,roll,auto,waits:delays,scripted:scene,statPriority,adaptiveAim:!!decide,
     observe:opts.itemIds?.length?itemObserver(casts,record?.observe):record?.observe,
     onPoints(delta){delta.forEach((value,i)=>points[i]+=value);},
     decide:protectedOrders(v=>{
       if(decide){
         // Read back the equipped Persona before giving the next order.
         // A battle can end before we have a chance to check.
         casts.at(-1)?.forEach((move,i)=>{
           if(move?.change&&v.ranks[i]?.id)move.equipped=v.ranks[i].id;
         });
         return decide(v);
       }
       if(byRound){
         const next=roundRequests(v,actors,p.roundOrders);
         notes=next.notes;
         return next.orders;
       }
       // Leave random aiming to the PSP. An unassigned weapon cursor uses
       // the default target offered by the original menu.
       return manualRequests(v,actors).map((o,i)=>o||
         (skipsSkillMenu(v.party[i])?null:[actors[i].order===1?3:0]));
     },reserve),
     onOrder(v,requests){
       if(v.round>maxRounds)throw Error('limit');
       count=v.round;
       if(count===1||count%5===0)progress(count);
       if(eachRound){
         const moves=confirmed(v,requests??actors.map(()=>null));
         casts.push(moves.map((order,i)=>{
           const move=describe(order,v,actors[i]);
           if(move&&byRound){
             if(notes[i])move.reason=notes[i];
             if(move.guard&&requests?.[i]?.[0]!==5)move.reason='Menu rejected the order';
           }
           return move;
         }));
         monitor?.observe(v,casts.at(-1));
         if(watchProgress&&monitor){
           const info=monitor.diagnosis();
           if(!info&&warning){warning=null;emit({warning});}
           if(info&&!warning){
             const options=alternatives(p,fight,firstTurn,info.slot);
             warning={...info,limits:attackLimits(v,setup.party,info.slot),
               count:options.length,tarunda:options.some(candidate=>candidate.weaken)};
             emit({warning});
           }
         }
       }
       record?.committed?.(v);
     }
   });
   const {error,result}=readResult(battle,count,setup,opts.budget);
   if(error)return failure(error);
   if(trackPositions)log.positions=battlePositions(battle);
   if(eachRound)markSpending(casts,battle.events);
   if(byRound||pandora||rematch)markRoundActions(casts,battle.events);
   const end=(count?battle.events:battle.opener).at(-1);
   // A later effect on Auto still belongs to the opening confirmation.
   // Preserve the actual round for diagnostics and the battle log.
   if(points.some(Boolean)){
     if(!result.second)return {error:'coverage'};
     result.second.points=points;
   }
   const restart=result.second?.round;
   const windows=eachRound?battle.windows:battle.windows.map(w=>w.round?
     {...w,confirmation:restart&&w.round>restart?restart+1:1}:w);
   return {...log,result,casts,delays,windows,usage:spent(battle.setup,end)};
 }catch(e){record?.failure?.(e);return failure(e.message==='limit'?'limit':'coverage');}
}
// A separate, explicit retry. Keep the same roll, party, settings and gear.
function alternatives(plan,fight,firstTurn,retrySlot){
 const encounter={...fight,firstTurn};
 const fitted={...plan,cells:plan.cells.slice()};
 optimize(fitted,encounter);
 const actors=chosen(plan,encounter);
 const plans=otherPositions(plan.cells,actors,retrySlot,fitted.cells).map(cells=>({...plan,cells}));
 const back=swapToBack(plan.cells,actors,retrySlot);
 if(back){
   const weaken=!fight.boss&&actors.some(m=>{
     const card=m.personas[m.equipped];
     return card?.skills.includes(83)&&m.hp[0]&&m.sp[0]>=card.spCost&&canInvoke(m,card);
   });
   const duplicate=plans.some(p=>p.cells.every((n,i)=>n===back[i]));
   if(!duplicate||(weaken&&!plan.weaken))
     plans.push({...plan,cells:back,...(weaken?{weaken:true}:{})});
 }
 return plans;
}
// Only a win replaces the preview automatically. Keep one completed
// example to inspect separately if every alternative fails to win.
export async function retryPositions(data,loadPack,emit){
 const plans=alternatives(data.plan,data.fight,data.firstTurn,data.retrySlot);
 let incomplete=0,example;
 for(const [i,candidate] of plans.entries()){
   const trial=await simulate({...data,plan:candidate},loadPack,
     ({round})=>emit({grid:i+1,total:plans.length,round}),undefined,retryRounds);
   if(trial.error&&trial.error!=='limit'&&trial.error!=='coverage')return trial;
   const result=outcome(trial.result);
   if(result==='won')return trial;
   if(result==='incomplete')incomplete++;
   else if(!example||result==='retreat'&&outcome(example.result)==='lost')example=trial;
 }
 return {tried:plans.length,incomplete,example};
}
// A pool slot processes one message at a time. Reuse only the loaded
// package. Controllers, battles and input schedules belong to one run.
let pack;
async function run(data){
 async function loadPack(){
   if(pack)return pack;
   return pack=await loadNative();
 }
 if(data.retrySlot!=null)return send(await retryPositions(data,loadPack,send));
 if(data.trials!=null){
   if(scripted(data.fight.n))return send({error:'party'});
   return testRolls(data,options=>simulate(options,loadPack,()=>{}),send);
 }
 if(data.batch){
   const {sample}=data;
   // A single long fight on a phone can outlast the inactivity timeout.
   // Never pass these messages to the strategy ranking or sample counts.
   const heartbeat=({round})=>{if(round>0&&round%20===0)send({progressRound:round});};
   if(!sample)return send(await simulate(data,loadPack,heartbeat));
   const {result,error}=await simulate({...data,...sample},loadPack,heartbeat);
   if(error&&error!=='limit'&&error!=='coverage')return send({error});
   return send({trial:outcome(result)});
 }
 if(data.suggest&&!data.schedules)
   return send(await searchSaved(data,options=>simulate(options,loadPack,()=>{}),send));
 if(!data.schedules)return send(await simulate({...data,watchProgress:!data.another},loadPack,send));
 // Rebuild the controller, party and battle memory for each trial. Only
 // the immutable game package and the original starting roll are shared.
 for(const [index,waits] of data.schedules.entries()){
   const trial=await simulate(timingInput({...data,suggest:false},data.delays,waits),loadPack,()=>{});
   if(trial.error==='load')return send({error:'load'});
   const {result,casts,positions,windows,error,openingWait}=trial;
   send({index,sample:{result,casts,positions,windows,waits,error,openingWait}});
 }
 send({done:true});
}
self.onmessage=({data})=>run(data).catch(()=>send({error:'coverage'}));
