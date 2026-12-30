// Private PPSSPP 2.0 device model. Units are CPU ticks unless noted.
// One missed display wait advances the mixer but not the game's clock.
const hz=44100;
const period=mhz=>mhz*1001000/60;
// The non-counter portion consists of UI work, the effects thread
// (one service every 256 samples) and the display interrupt. The draw
// budget is the median with unchanged levels away from a wait boundary.
// With Fast I/O the read still leads the counter until a refresh is missed.
export function rewardWaits(cycles,mhz,{frame=0,overrun=0,timing='standard',origin=0,levelUps=0,personaUps=levelUps/2,capped=0}={}){
 if(cycles<2000000)return 0;
 const refresh=period(mhz),block=Math.floor(mhz*64e6/hz);
 const seek=timing.startsWith('disc'),slow=timing.startsWith('slow');
 const ioFrames=seek?16:slow?15:0;
 const before=(frame-1+ioFrames+overrun)*refresh-88003;
 const lane=origin*mhz+2*block,interval=4*block;
 const sync=!overrun&&!seek&&!slow?(mhz===333?239971:160683):0;
 // Estimate the cost per changed gauge, not per level. Multi-level
 // character-only tests add about 5,000 ticks for five gauges. The
 // paired character and Persona tests add about 7,600 ticks per pair.
 // Older lab rows only contain the combined count.
 // Maxed gauges no longer draw an XP countdown. The all-capped
 // control took about 72,000 ticks less than an uncapped pass.
 const draw=537733+1000*(levelUps-personaUps)+6600*personaUps-7200*capped;
 const work=cycles+draw+sync;
 // PPSSPP wakes the drawing thread 66 + 7 us after the blank starts.
 // Charge only the interrupts and mixer wakes reached before the wait.
 const start=73*mhz;
 let elapsed=work;
 for(let pass=0;pass<8;pass++){
   const audio=Math.floor((before+elapsed-lane)/interval)-Math.floor((before-lane)/interval);
   const interrupts=Math.floor((start+elapsed)/refresh);
   const next=work+audio*9670+interrupts*66*mhz;
   if(next===elapsed)break;
   elapsed=next;
 }
 const at=start+elapsed,phase=at%refresh;
 // sceDisplayWaitVblankCB can return inside the current blank or
 // wait an extra refresh if the syscall falls within its 115 us guard.
 return Math.max(0,Math.floor(at/refresh)-(phase<818*mhz?1:0)+(phase>=refresh-115*mhz?1:0));
}

// The US restoration's battle stream (ATRAC3, 192-byte frames). The
// ring buffer alternates a final partial read with reads from the loop.
// Locations are in decoded stereo output buffers from the first wake.
// The final partial buffer advances the mixer in whole 64-sample blocks.
const loopStart=0x4155a,loopEnd=0x2d73ba;
const loopLength=loopEnd-loopStart+1;
const tail=1024-(loopStart+69)%1024;
const chunk=2048;
export function* refills(length=loopLength,partial=tail,bytes=558868){
 const initial=bytes-512000-192;
 yield [663,initial,'initial'];
 const firstFull=663+Math.ceil(initial/384);
 let last=firstFull,lap=0;
 yield [last,256084,'full'];
 const capacity=256128;
 // Loop packets include three decoder frames. The first upload also
 // contains a partial packet and the 44-byte header.
 const packet=192, advance=2*capacity-(Math.ceil(length/1024)+3)*packet;
 const split=(Math.floor(length/1024)+2)*packet-capacity;
 let remainder=capacity-initial-512;
 // When the split moves through the ring boundary, a short leading
 // fragment replaces the trailing fragment. Reserve its partial packet.
 let leading=0;
 for(;;){
   if(remainder>0)yield [last+Math.floor(capacity/384)-1,remainder,'loop'];
   // The partial packet is already counted by shift(), so the full
   // buffers advance by alternating 1324 and 1323 on successive laps.
   const next=firstFull+Math.ceil(++lap*(length-partial)/chunk);
   if(leading){
     yield [next,leading,'split'];
     last=next+Math.floor(leading/384);
     yield [last,capacity-packet,'full'];
     remainder=split+packet-leading;
     leading=(leading+advance)%(split+packet)||split+packet;
     continue;
   }
   const whole=Math.floor(remainder/packet)*packet;
   const part=split-whole;
   if(part>0)yield [next-Math.round(part/384),part,'split'];
   yield [next,capacity,'full'];
   last=next;
   remainder=whole+advance;
   if(advance<0){
     // The longer alternate battle stream moves backwards in the ring.
     remainder=(remainder%split+split)%split;
   }else if(remainder>split){
     leading=remainder-split;
     remainder=split;
   }
 }
}
const align=(ticks,origin,step)=>origin+Math.ceil((ticks-origin)/step)*step;
// Realistic I/O checks after the normal transfer budget. The worker starts
// the seek clock when it finishes its host read, possibly before that check.
// Optional device inputs describe upstream work, never a mixer slot, game
// frame or measured release. A slot save has neither of these clocks.
export function seekBudget(bytes,workerUs){
 if(!Number.isSafeInteger(bytes)||bytes<=0)throw new RangeError('Invalid read length');
 const poll=Math.max(100,Math.floor(bytes/100));
 if(workerUs==null)return poll+100000;
 if(!Number.isFinite(workerUs)||workerUs<0)throw new RangeError('Invalid host read time');
 return Math.max(poll,100000+Math.min(workerUs,poll));
}
// Tick of the second stop check relative to the reference mixer's block.
// Includes dispatch into the decoder, and effects service on a shared wake.
// Derived from independent PPSSPP runs by growth-calibration.mjs. Keep
// sub-microsecond precision: missing this deadline costs a whole buffer.
const checkpointStop={
 222:{normal:235894,shared:327279},
 333:{normal:231697,shared:323025}
};
export function rewardMusic({timing,request,previous,missed,origin,afterCue,earlyWake,readBytes,traceRelease,discWork,preloadWorker,checkpoint=true}){
 const fast=timing.endsWith('333'),mhz=fast?333:222;
 const seek=timing==='disc'||timing==='disc333',slow=timing==='slow'||timing==='slow333';
 const frame=period(mhz),block=Math.floor(mhz*64e6/hz),buffer=32*block;
 // Two 1,024-sample halves per buffer. The ATRAC3 stereo cost
 // follows PPSSPP's EstimateDecodeUs, scaled by the emulated PLL.
 const decodeUs=970+Math.floor(192*44/100);
 const decode=Math.floor(decodeUs*222/mhz)*mhz+6*222;
 const stopCheck=base=>{
   // Channel 1 wakes every four mixer blocks, two blocks after the
   // field music's reference wake. When the two channels wake together,
   // the effects task delays the second check at 0xd108. The relative
   // position can change after a short buffer, stream refill or new song.
   const cell=Math.round((base-origin*mhz)/block);
   const shared=(cell&3)===2;
   // A supplied audio phase is relative to the live thread wake, so it
   // must not include the reference checkpoint's offset a second time.
   if(checkpoint)return shared?checkpointStop[mhz].shared:checkpointStop[mhz].normal;
   return shared?1453*222:decode+4*222;
 };
 const nextStop=(now,base)=>align(now-stopCheck(base),base,buffer);
 const transfer=bytes=>Math.max(100,Math.floor(bytes/(slow?4.2:100)));
 const streamDelay=seek?100000:transfer(512000)+transfer(32768)-Math.floor(512000/100)-Math.floor(32768/100);
 const preload=Math.floor(streamDelay*mhz/frame);
 // A synchronous reward-screen read runs after combat. Unlike the
 // asynchronous battle effects it does not advance the foreground clock.
 const resultRead=readBytes?(seek?6:slow?Math.ceil(transfer(readBytes)*mhz/frame):0):0;
 const relative=request-previous;
 if(afterCue){
   // The foreground sleeps for 2.5 seconds after the one-shot cue.
   // The audio channel is empty but the hardware mixer never reset.
   // Keep the first wave's skipped refreshes when priming the next song.
   const cueLoad=seek?Math.ceil(100000*mhz/frame):slow?Math.floor(transfer(512000)*mhz/frame):0;
   const paused=Math.floor(2500000*mhz/frame);
   // A single enemy type fits inside vblank at 333 MHz. Rendering
   // additional enemy types pushes the wait past the blank.
   const at=(previous-1+2*preload+missed+resultRead+paused+cueLoad-(earlyWake?1:0))*frame+(earlyWake?730*mhz:0);
   const now=at+(relative+preload-(seek||slow||earlyWake?0:1))*frame+(earlyWake?0:740*mhz);
   // In the early vblank path the loader runs 2 us after the
   // foreground wake. Keep the next stop request on the original clock.
   const load=at+(earlyWake?2*mhz:0);
   let prime=load+((fast?12805:14485)+streamDelay)*mhz;
   if(fast&&seek){
     // PPSSPP starts its seek timer when the host read finishes. The
     // normal guest deadline is 5120 us. A suspended guest can give
     // the host worker time to finish earlier, before that deadline.
     // The optional device callback receives ticks at the read call
     // and returns worker time in microseconds. Save runs omit it.
     const work=preloadWorker?.({frame:previous,read:load+4058*mhz,origin:origin*mhz,block,mhz});
     const wait=seekBudget(512000,work);
     // Keep the remaining loader and decode work relative to the read
     // completion. Recompute channel contention on the hardware clock.
     const display=load+(wait+5613)*mhz;
     const effects=align(display,origin*mhz+2*block,4*block);
     prime=display+2070*mhz+(effects<display+1362*mhz?388*222:0);
   }
   const start=align(prime,origin*mhz,block)+40*block;
   const wake=nextStop(now,start);
   return Math.ceil((wake+7*buffer+105*mhz-now)/frame);
 }
 // Align the first short buffer to PPSSPP's 64-sample mixer. Launch
 // follows the first field stream, whose synchronous preload also costs time.
 const at=(previous-1+preload)*frame+(fast?731:725)*mhz;
 // At 222 MHz with a disc seek the second read starts after 110,488 us
 // and the first channel submission follows 4,386 us later. A shorter
 // prime can put the first buffer on the wrong side of a mixer wake.
 let prime=at+((fast?12805:seek?14874:14485)+streamDelay)*mhz;
 if(fast&&!seek&&!slow){
   // Fast I/O at 333 MHz. The trimmed opening needs three decoder
   // jobs before channel 0 can submit. If channel 1 wakes during
   // either of the first two, its effects job queues ahead of the
   // next music job. A wake during the last job is already too late.
   const job=decode+4*222;
   const effects=align(prime-3*job,origin*mhz+2*block,4*block);
   if(effects<prime-job)prime+=388*222;
 }
 const start=align(prime,origin*mhz,block)+39*block;
 const now=(request-1+2*preload+missed+resultRead)*frame+(fast?9:13)*mhz;
 const wraps=at=>Math.max(0,1+Math.floor(((at-start)*hz/(1e6*mhz)-2977346)/loopLength));
 // A blocked decoder can miss a mixer tick. This changes which
 // effects wake the next read will meet, even with identical inputs.
 const forecast=(mixUs,coarse=false,work)=>{
   const reads=traceRelease?[]:null;
   const shift=n=>(coarse?n*Math.ceil(tail/64):Math.ceil(n*tail/64))*block;
   let extra=0;
   const fade=()=>nextStop(now,start+extra+shift(wraps(now-extra)));
   let finish=fade()+7*buffer;
   if(seek||slow){
     for(const [index,bytes,kind] of refills()){
       const due=start+index*buffer+extra+shift(wraps(start+index*buffer));
       // The last packet is silence (0xd240). It does not refill the stream.
       if(due>=finish-buffer)break;
       // A blocking read that outlasts the queued audio restarts on a mixer
       // boundary. A refill can also interrupt an already running fade.
       // A loop point straddles the read. The first restart needs one half
       // before the read, then the split alternates as the stream advances
       // by an odd number of half buffers each lap. The effects channel
       // wakes every four blocks and competes for the same decoder.
       const wrapsStream=kind==='loop';
       const halves=wrapsStream?3:2;
       const lap=wraps(start+index*buffer);
       const pre=wrapsStream?1+(lap>0&&lap%2===0?1:0):1;
       const lane=Math.round((due-origin*mhz)/block)&3;
       const serviceJob=seek?work?.get(index):undefined;
       const transferTicks=(seek?seekBudget(bytes,serviceJob?.workerUs):transfer(bytes))*mhz;
       let blocks;
       if(coarse){
         // Independent estimate for a seek that fully drains the audio queue.
         // Count whole restarts and one shared decoder wake per loop point.
         const job=decode+4*222;
         const cost=transferTicks+halves*job+(wrapsStream&&lane>=2?1453*222-job:0);
         blocks=Math.max(0,Math.floor((cost+6*mhz)/block)-32);
       }else{
         // Effects output was 388–412 us of work at 222 MHz, with
         // additional mixing in increments of about 118 us. Use the
         // longer service budget when two decoder halves precede slow I/O.
         const additional=slow&&!fast&&pre===2?2:kind==='initial'?1:0;
         const voices=serviceJob?.extraVoices??additional;
         if(!Number.isInteger(voices)||voices<0||voices>32)throw new RangeError('Invalid effects workload');
         const service=(mixUs+voices*118)*222;
         const job=decode+7*222;
         let ready=pre*job+(lane===2?service:0)+transferTicks;
         const interval=4*block;
         let effects=((2-lane+4)%4)*block;
         effects+=Math.floor((ready-effects)/interval)*interval;
         ready=Math.max(ready,effects+service);
         for(let q=pre;q<halves;q++){
           ready+=job;
           if(ready>=effects+interval&&q+1<halves){
             effects+=interval;
             ready+=service;
           }
         }
         blocks=Math.max(0,Math.floor((ready+mhz*10)/block)-32);
       }
       reads?.push({index,bytes,blocks,kind,due:Math.round((due-origin*mhz)/block),halves});
       const stall=blocks*block;
       if(due>now)finish+=stall;
       else{extra+=stall;finish=fade()+7*buffer;}
     }
   }
   return {finish,reads,wraps:wraps(now-extra)};
 };
 const normal=forecast(412);
 let chosen=normal;
 const candidates=[normal];
 if(seek&&fast){
   // During a long seek the exact effects workload isn't in a save.
   // Check both service budgets. If their difference grows beyond
   // rounding a single mixer tick, use the whole-restart estimate to
   // choose between the two schedules. Never take a recorded timestamp.
   const light=forecast(388);
   candidates.push(light);
   if(Math.abs(normal.finish-light.finish)>block){
     const anchor=forecast(0,true).finish;
     if(Math.abs(light.finish-anchor)<Math.abs(normal.finish-anchor))chosen=light;
   }
 }
 // Probe a busier effects channel for diagnostics. A trace callback is
 // read-only and cannot select a schedule for the running fight.
 if(traceRelease&&seek&&!fast)candidates.push(forecast(412+118));
 // Optional Map keyed by decoded buffer index. An empty set of host
 // observations must leave the ordinary save prediction untouched.
 if(discWork?.size&&seek){
   chosen=forecast(412,false,discWork);
   candidates.push(chosen);
 }
 const {finish}=chosen;
 // The foreground gets the first poll if both threads wake in the
 // same display slice. The release runs when the foreground yields.
 // Dispatch and foreground work are CPU cycles. Use the same
 // clock scaling as the menu's other ATRAC3 transitions.
 const delay=t=>Math.ceil((t+(105+250)*222-now)/frame);
 if(traceRelease){
   const slot=t=>Math.round((t-origin*mhz)/block);
   traceRelease({start:slot(start),last:slot(finish),refills:chosen.reads,wraps:chosen.wraps,
     candidates:[...new Set(candidates.map(x=>slot(x.finish)))],
     candidateDelays:[...new Set(candidates.map(x=>delay(x.finish)))]});
 }
 return delay(finish);
}
