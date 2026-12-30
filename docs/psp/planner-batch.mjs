import {searchSaved} from './planner-setups.mjs';
import {timingInput,sampleRoll} from './planner-strategy.mjs';
import {sampleSize,trialWaits,autoRoundLimit,focusRoundLimit,samplePhase} from './planner-trials.mjs';

// Phone comparisons favored two workers. Keep desktop limits based on
// available memory and reported cores.
export function concurrency(){
 if(matchMedia('(pointer: coarse), (max-width: 760px)').matches)return 2;
 const cores=navigator.hardwareConcurrency||1;
 if(navigator.deviceMemory<=4||cores<4)return 1;
 return cores>=8?4:2;
}
export function trialInput(){
 return {roll:sampleRoll(),fieldPhase:samplePhase(),
   waits:trialWaits(true,crypto,Math.max(autoRoundLimit,focusRoundLimit))};
}

// One owner per comparison or sample. Only the package is reused within
// a worker. Queue results by input order, never by which battle ends first.
export class BattleBatch {
 constructor(size=concurrency()){
   this.size=size;
   this.slots=[];
   this.waiting=[];
   this.closed=false;
 }
 terminate(){
   if(this.closed)return;
   this.closed=true;
   for(const slot of this.slots){
     slot.worker.terminate();
     slot.task?.resolve({cancelled:true});
   }
   for(const task of this.waiting)task.resolve({cancelled:true});
   this.waiting=[];this.slots=[];
 }
 dispatch(input){
   if(this.closed)return Promise.resolve({cancelled:true});
   return new Promise(resolve=>{
     this.waiting.push({input,resolve});
     this.pump();
   });
 }
 pump(){
   while(!this.closed&&this.waiting.length){
     let slot=this.slots.find(s=>!s.task);
     if(!slot){
       // Start the preview alone so other workers loading the battle
       // package cannot delay the first result.
       if(this.slots.length>=(this.starting?1:this.size))return;
       try{
         const worker=new Worker(new URL('./planner-worker.mjs',import.meta.url),{type:'module'});
         slot={worker};
         this.slots.push(slot);
         worker.onmessage=({data})=>{
           if(this.closed||!slot.task)return;
           if(data.progressRound){this.onprogress?.();return;}
           this.starting=false;
           slot.task.resolve(data);slot.task=null;
           this.pump();
         };
         worker.onerror=worker.onmessageerror=()=>this.fail();
       }catch{
         if(!this.slots.length)this.fail();
         this.size=this.slots.length;
         return;
       }
     }
     slot.task=this.waiting.shift();
     try{slot.worker.postMessage({...slot.task.input,batch:true});}
     catch{this.fail();}
   }
 }
 fail(){
   if(this.closed)return;
   this.terminate();this.onerror?.();
 }
 postMessage(data){
   this.run(data).catch(()=>this.fail());
 }
 async run(data){
   const send=value=>{if(!this.closed)this.onmessage?.({data:value});};
   if(data.suggest){
     this.starting=true;
     const result=await searchSaved(data,input=>this.dispatch(input),send,true);
     return send(result);
   }
   const {trials,schedules,delays,...base}=data;
   const sampling=trials!=null,total=sampling?trials:schedules.length;
   if(!Number.isInteger(total)||total<1||total>sampleSize)return send({error:'party'});
   // Limit in-flight work, so a long battle cannot fill a backlog of logs.
   const pending=[];
   for(let i=0;i<total&&!this.closed;i++){
     while(pending.length<this.size*2&&i+pending.length<total){
       const j=i+pending.length;
       pending.push(this.dispatch(sampling?{...base,sample:trialInput()}:
         timingInput(base,delays,schedules[j])));
     }
     const response=await pending.shift();
     if(this.closed)return;
     const {error,result,casts,positions,windows,openingWait}=response;
     if(error==='load'||sampling&&error)return send({error});
     if(sampling)send(response);
     else send({index:i,sample:{result,casts,positions,windows,error,openingWait,waits:schedules[i]}});
   }
   if(!sampling)send({done:true});
 }
}
