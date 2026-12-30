import {rewardWaits,rewardMusic,refills} from './reward-clock.mjs';
import {play as execute,B,A,W,D} from './loop.mjs';
import discSectors,{streams} from './disc-sectors.mjs';
export {B,A,W,D};
// Native menu device. The guest runs its own menu, controller repeat timers,
// draw-list reset, load state machine and scene waits. Never set combat RAM.
const hardware=[0x17cf8c,0x25c6b4,0x25c6dc,0x17cebc,0x17cec4,0x17ce7c,0x17ce94,0x17d164,0x17ce9c,0x17ce84,0x17cea4,0x17ceac,0x17ceb4,0x17cecc,0x17d3dc,0x17d3f4,0x17cf9c,0x20044];
const restore=[0x26960,0x11c0,0x68fd4,0x69060,0x69150,0x2e704,0x20014,0x71d74,0x71e00];
// The streamed music thread fills 2,048 stereo frames at a time (0xcf6c).
// It fades from 13,107 by 1,024 per half buffer (0xce70, 0xd054), submits
// silence and releases the channel (0xd240..0xd290). Times in microseconds.
// Only the field checkpoint and device have calibrated constants. No fight,
// controller schedule, party or recorded ready flag enters this calculation.
const vblank=1001000/60, mix=64e6/44100, buffer=32*mix;
const fadeBuffers=Math.ceil(13107/(2*1024));
const defaultMusic='bgm81.at3',seekTime=100000;
const preload=512000; // first stream read in the music loader at 0xca38
// The thread checks for a stop after decoding each half (0xd108).
// If the first check is missed the second can still start the fade.
const halfDecode=1060;
// A release that overlaps the foreground task's last fraction of a
// millisecond cannot be observed until that task yields. This applies
// to subsequent stop requests as well as the first field handoff.
const handoff=250;
const mixerOrigin=(clock,fast,phase)=>phase==null
 ?22630+(fast?vblank:0)-Math.ceil((clock-3338)*1.5)*vblank
 :-phase*buffer;
const boundary=(origin,after,period)=>origin+Math.ceil((after-origin)/period)*period;
// fieldPhase is the fraction of a 2,048-sample mixer period elapsed at
// encounter entry, measured from the audio thread's wake, before decoding.
// A numbered save lacks mixer state. Fall back to the original checkpoint.
export function musicWait(clock,request,previous,timing='standard',music=defaultMusic,fieldPhase,hostPhase=0,afterCue=false){
 const fast=timing.endsWith('333'),seek=timing==='disc'||timing==='disc333';
 const slow=timing==='slow'||timing==='slow333';
 // PPSSPP truncates each 64-sample DMA period to whole CPU cycles.
 // A 10 us drift can miss the second fade check on a long introduction.
 const mhz=fast?333:222;
 const mix=Math.floor(mhz*64e6/44100)/mhz,buffer=32*mix;
 const decode=fast?halfDecode*222/333:halfDecode;
 // The field alternates one and two vblanks per clock tick. At the reference
 // checkpoint the next buffer boundary is 22.63 ms after entry.
 if(fieldPhase!=null&&!(Number.isFinite(fieldPhase)&&fieldPhase>=0&&fieldPhase<1))throw Error('Invalid field phase');
 const origin=mixerOrigin(clock,fast,fieldPhase);
 const poll=fast?730:723;
 if(previous==null){
   const fade=boundary(origin,510-decode,buffer);
   // The first two polls are just 0.72 ms apart. A channel completing
   // inside the foreground task's last ~0.25 ms can only signal after it
   // yields. Keep that scheduling margin separate from the fade itself.
   return 1+Math.ceil((fade+fadeBuffers*buffer+105+handoff-poll)/vblank);
 }
 // The new track primes its playback queue after the previous stop.
 // Align that start to the same mixer, then count whole audio buffers.
 const launch=(previous-1)*vblank+poll;
 // A seek before streaming blocks the foreground for five vblanks.
 const [block,trim,size]=streams[music]||[];
 if(block!==192&&block!==376)throw Error('Unsupported music stream');
 // A decoder frame is 1024 samples in ATRAC3 or 2048 in ATRAC3plus.
 // Trim encoder padding and codec delay from the first output. The game
 // submits the first short buffer in whole 64-sample mixer blocks.
 const plus=block===376,frame=plus?2048:1024;
 const skip=(trim+(plus?368:69))%frame;
 const head=Math.floor((frame-1-skip)/64);
 // The first read asks for 512000 bytes even when the file is short.
 // At 0xca7c the loader skips the 32 KiB second buffer when the whole
 // stream fits. PPSSPP charges the requested size of each read.
 const second=size>preload;
 const extra=bytes=>Math.floor(bytes/4.2)-Math.floor(bytes/100);
 const delay=seek?seekTime:slow?extra(preload)+(second?extra(32768):0):0;
 // Estimate when the decoder submits its first buffer. ATRAC3plus
 // decodes twice as many samples as ATRAC3. Without a second read
 // there's also no call to install the second buffer.
 const firstOnly=plus?(fast?14765:17740):(fast?12470:14150);
 // At 222 MHz with Fast I/O the two-read ATRAC3 intro takes
 // 10,755 us to reach the second read and 4,019 us to submit.
 // Rounding to 14.7 ms can move the first wake one mixer tick early.
 const prime=slow&&!second?firstOnly:
   fast?13670:plus?17620:skip<69?15400:slow?14485:seek?14700:14774;
 // After the one-shot victory cue the channel sits idle for 2.5 seconds.
 // The next queue is primed from empty, independent of the old mixer phase.
 let start=afterCue?launch+vblank+prime+delay+(31+head)*mix:
   boundary(origin,launch+prime+delay,mix)+(31+head)*mix;
 // Host I/O releases the stream on a wall-clock event. Its phase
 // relative to the mixer is an external input for the lab only.
 if(timing==='host'||timing==='host333'){
   if(!Number.isInteger(hostPhase)||hostPhase<0||hostPhase>=32)throw Error('Host phase');
   start+=hostPhase*mix;
 }
 // A foreground wait during an active blank can return immediately.
 // A single Slow UMD preload finishes inside that window on refresh 7.
 const skipped=Math.floor(Math.max(0,delay-(slow?818:0))/vblank);
 // A new stop request at 0xc9a4 runs after the earlier poll. Leaving
 // the foreground and reaching the stop flag also costs CPU time.
 const now=(request-1+skipped)*vblank+(fast?730:740);
 if(music==='bgm136.at3'){
   // Restoration battle track. The loop in the smpl chunk runs from
   // 0x4155a through 0x2d73ba inclusive. The partial buffer on re-entry
   // moves the mixer boundary. Include the 69-sample ATRAC3 delay
   // and round the accumulated tail up to whole mixer blocks.
   start-=mix;
   const played=(now-start)*44100/1e6;
   const wraps=Math.max(0,1+Math.floor((played-2977346)/(0x2d73ba-0x4155a+1)));
   const tail=1024-(0x4155a+69)%1024;
   start+=Math.ceil(wraps*tail/64)*mix;
 }
 if(seek&&size>preload){
   // The game refills the vacated half of its stream buffer at 0xd028.
   // A seek longer than the two queued buffers drains the output FIFO.
   const refill=Math.floor((preload/2-148)/(block*(2048/frame)))-3;
   if(now>=start+refill*buffer)start+=Math.ceil((seekTime+decode-2*buffer)/mix)*mix;
 }
 const fade=boundary(start,now-(plus?0:decode),buffer);
 // If the channel release coincides with the foreground's poll the
 // scheduler services the foreground first. Scale its remaining slice.
 const release=fast?(105+handoff)*222/333:plus?handoff:105+handoff;
 const count=plus?Math.ceil(13107/1024):fadeBuffers;
 return Math.ceil((fade+count*buffer+release-now)/vblank);
}
// PPSSPP shares one last-read sector between the audio and effects
// threads. A music refill puts the head far outside the battle archives.
// Use the smpl loop points of the two verified restoration battle tracks.
export function* seekRefills(music,fast,previous,origin){
 if(music!=='bgm135.at3'&&music!=='bgm136.at3')return;
 const [lo,hi]=music==='bgm135.at3'?[76330,3015610]:[267610,2978746];
 const length=hi-lo+1,partial=1024-(lo+69)%1024;
 const [,trim,size]=streams[music];
 const head=Math.floor((1023-(trim+69)%1024)/64);
 const launch=(previous-1)*vblank+(fast?730:723);
 const start=boundary(origin,launch+seekTime+(fast?12805:14485),mix)+(31+head)*mix;
 const decode=halfDecode*(fast?2/3:1);
 let stall=0;
 for(const [index,bytes,kind] of refills(length,partial,size)){
   const loops=Math.max(0,1+Math.floor((index*2048-hi)/length));
   const due=start+index*buffer+stall+Math.ceil(loops*partial/64)*mix+decode;
   // Return the clock of the first foreground read after this submission.
   const tick=1+Math.ceil((due-(fast?730:723))/vblank)-Math.floor(seekTime/vblank);
   const intervening=yield {tick,bytes};
   // A short split can play uninterrupted if no effect moved the head.
   const split=kind==='split'||kind==='initial';
   if(!intervening&&(kind==='loop'||kind==='split')&&bytes<=100*2048)continue;
   const halves=kind==='loop'?3:2;
   const cost=seekTime+Math.floor(bytes/100)+halves*decode;
   stall+=(split?38:Math.max(0,Math.floor(cost/mix)-32))*mix;
 }
}
function makeDevice(opts,{steps,scalarClock,m,r,rb,rw,ww,rng,idx,hooks,seek,files,writes,mark,view}){
 // The render pass at 0x8fd8 advances the screen fade by one step
 // per update. Battle results wait on the same flag as the renderer.
 function fade(){
   const mode=rw(D+0x251770);
   if(mode<1||mode>4)return;
   const a=D+0x204764,goal=rw(D+0x2518a8),step=rw(D+0x2518a4);
   const v=mode&1?Math.max(goal,rw(a)-step):Math.min(goal,rw(a)+step);
   ww(a,v);
   if(v===goal)ww(D+0x251770,0);
 }
 // PPSSPP starts an asynchronous read when the foreground gives up
 // the CPU. During a contact opening the engine draws every actor
 // before that yield. Count the current SGB0 sprite pieces, including
 // repeated enemies, rather than identifying a particular encounter.
 function contactDelay(mhz){
   const valid=p=>p>=0x8800000&&p<=0x9fffffc&&!(p&3);
   let ticks=168000;
   for(let i=0;i<14;i++){
     const actor=A+i*280;
     if(!rb(actor+0x3e))continue;
     const sprite=rw(actor+0x80);
     if(!valid(sprite+0x60))continue;
     const pose=rw(sprite+0x60);
     if(!valid(pose))continue;
     const pieces=rw(pose)&0xffff;
     ticks+=(i<5?7000:10416)+3200*pieces;
   }
   // The async worker needs one final dispatch to publish completion.
   return (ticks+3200)/mhz;
 }
 let source,offset,finish,tally,initialLevels,overrun=0,afterCue=false,readBytes=0;
 // The counter table holds five character and five Persona levels.
 // Read its own live values before the update, including prior level-ups.
 function shownLevels(){
   const table=rw(r[22]+0x6690);
   const levels=[];
   if(table<0x8000000||table>0x8000000+m.length-0x1bc)return {levels,capped:0,levelUps:0,personaUps:0};
   let capped=0,levelUps=0,personaUps=0;
   for(const base of [0x130,0x180])for(let i=0;i<5;i++){
     const addr=table+base+4*i,level=rw(addr);
     if(level===99)capped++;
     const prior=initialLevels?.levels[levels.length];
     if(prior>0&&level>prior&&level<=99){
       levelUps++;
       if(base===0x180)personaUps++;
     }
     levels.push(level);
   }
   return {levels,capped,levelUps,personaUps};
 }
 if(opts.nextStage)hooks[0xb3814/4]=hooks[0xb3844/4]=1;
 // The restoration plays a one-shot victory cue between Devil’s Peak waves.
 // Unlike a field loop the cue ends by itself. 127634 decoded samples
 // (the fact chunk of bgm166.at3) plus the completion poll.
 const victoryFrames=1+Math.ceil(127634*1e6/(44100*vblank));
 let io,since,delay,entry,previous,music,track=-1,lastSector=0;
 let stream,nextRead;
 for(const site of hardware)hooks[site/4]=1;
 const ret=value=>{r[2]=value;seek(r[31]);return true;};
 function step(rel,frame){
  opts.observe?.({frame,rel,r,rb,rw,rng,m,view});
  const clock=()=>rw(D+0x25b2cc);
  switch(rel){
   case 0xb3814:{
    const levels=r[21]>1||!initialLevels?shownLevels():initialLevels;
    initialLevels??=levels;
    tally={clock:scalarClock(),steps:steps(),points:r[21],capped:levels.capped,
      levelUps:levels.levelUps,personaUps:levels.personaUps};
    return false;
   }
   case 0xb3844:
    // Holding confirm can count the entire XP award without yielding.
    // Time on the audio thread still advances across missed vblanks.
    if(tally!=null){
      const mhz=opts.timing?.endsWith('333')?333:222;
      const cycles=(scalarClock()-tally.clock)>>>0;
      const missed=tally.points>1?rewardWaits(cycles,mhz,{
        frame:clock()-entry,overrun,timing:opts.timing,levelUps:tally.levelUps,personaUps:tally.personaUps,capped:tally.capped,
        origin:mixerOrigin(entry,mhz===333,opts.fieldPhase)
      }):0;
      overrun+=missed;
      opts.onTally?.({frame,levelUps:tally.levelUps,personaUps:tally.personaUps,capped:tally.capped,steps:steps()-tally.steps,cycles,missed,overrun});
      tally=null;
    }
    return false;
   case 0x540:case 0x5f8:
    if(opts.nextStage)fade();
    return false;
   case 0x17d164:{
    const buttons=opts.pad({clock:clock(),frame});
    if(!Number.isInteger(buttons)||buttons<0||buttons>65535)throw Error('Invalid digital buttons');
    ww(r[4]+4,buttons);ww(r[4]+8,0x8080); // Neutral analog stick
    return ret(1);
   }
   case 0xc9c4:{
    const first=idx(r[4]),end=m.indexOf(0,first);
    if(first<0||end<=first||end-first>256)throw Error('Bad music path');
    music=String.fromCharCode(...m.subarray(first,end)).split('/').pop();
    if(music==='bgm166.at3')finish=frame+victoryFrames;
    if(opts.timing==='disc'||opts.timing==='disc333'){
      const fast=opts.timing==='disc333';
      stream=seekRefills(music,fast,clock()-entry,mixerOrigin(entry,fast,opts.fieldPhase));
      nextRead=stream.next().value;
    }
    return false;
   }
   case 0x17cf8c:return ret(0);
   case 0x17cf9c:
    if(r[31]===B+0xc9ac){
     since=frame;
     entry??=clock();
     track++;
     const timing=opts.timing||'standard',fast=timing.endsWith('333');
     const wave=opts.nextStage&&previous!=null&&(music==='bgm136.at3'||afterCue&&music===defaultMusic)&&!timing.startsWith('host');
     const origin=mixerOrigin(entry,fast,opts.fieldPhase);
     delay=opts.audioTicks?.[track]??(wave?rewardMusic({timing,request:clock()-entry,previous,missed:overrun,origin,afterCue,
       checkpoint:opts.fieldPhase==null,earlyWake:fast&&opts.firstWaveKinds===1,readBytes,preloadWorker:opts.preloadWorker}):
       musicWait(entry,clock()-entry+overrun,previous,timing,music,opts.fieldPhase,opts.hostPhase,afterCue));
     opts.onWait?.({music,at:clock()-entry,previous,overrun,delay});
     if(!wave||afterCue){overrun=0;initialLevels=undefined;readBytes=0;}
     afterCue=false;
    }
    return ret(0);
   case 0x25c6b4:
    if(since!=null&&frame-since>=delay){
     ww(D+0x25b108,0);previous=clock()-entry;
    }
    return false;
   case 0x25c6dc:
    if(finish!=null&&frame>=finish){
     ww(D+0x25b108,0);finish=null;previous=clock()-entry;afterCue=true;
    }
    return false;
   case 0x20044:{
    if(since==null)throw Error('No audio stop request');
    if(frame-since>=delay){
     ww(D+0x25b108,0);
     previous=clock()-entry;
    }
    opts.sound?.(clock(),rw(D+0x25b108));
    return false;
   }
   case 0x17d3dc:return ret(1);
   case 0x17d3f4:return ret(32);
   case 0x2fc4:{
    const phase=rw(D+0x8ef74);
    opts.io?.(clock(),phase);
    if(!phase){
     const n=idx(r[4]),end=m.indexOf(0,n);
     if(n<0||end<n||end-n>256)throw Error('Bad resource path');
     mark(n,end-n+1);
     io={name:String.fromCharCode(...m.subarray(n,end))};
    }
    return false;
   }
   // The victory screen uses synchronous reads. It asks for 64 KiB
   // even for the final short block. Return only the bytes read.
   case 0x17cebc:{
    const first=idx(r[4]),end=m.indexOf(0,first);
    if(source||first<0||end<=first||end-first>256||r[5]!==1)throw Error('Invalid synchronous open');
    mark(first,end-first+1);
    const path=String.fromCharCode(...m.subarray(first,end)).replace(/^disc0:\/PSP_GAME\/USRDIR\//,'');
    source=files[path];offset=0;
    if(!source)throw Error('Missing resource '+path);
    return ret(5);
   }
   case 0x17cec4:{
    if(!source||r[7]||r[8]>2)throw Error('Invalid synchronous seek');
    offset=(r[8]===2?source.length:r[8]?offset:0)+(r[6]|0);
    if(offset<0)throw Error('Invalid synchronous offset');
    r[3]=0;return ret(offset);
   }
   case 0x17ce7c:{
    if(!source)throw Error('No open file');
    const part=source.subarray(offset,offset+r[6]);
    if(opts.nextStage)readBytes+=part.length;
    m.set(part,mark(idx(r[5]),part.length,true));
    offset+=part.length;
    return ret(part.length);
   }
   case 0x17ce94:source=null;return ret(0);
   case 0x17ceac:{
    // The contact loader asks the disc for the length of a dialogue file.
    // sceIoGetstat supplies its 64-bit size at offset 8.
    const n=idx(r[4]),end=m.indexOf(0,n);
    if(n<0||end<n||end-n>256)throw Error('Bad resource path');
    mark(n,end-n+1);
    const path=String.fromCharCode(...m.subarray(n,end)).replace(/^disc0:\/PSP_GAME\/USRDIR\//,'');
    if(!files[path])throw Error('Missing resource '+path);
    ww(r[5]+8,files[path].length);ww(r[5]+12,0);return ret(0);
   }
   case 0x17ce9c:io.result=4;return ret(4);
   case 0x17ce84:io.ready=null;io.result=io.cursor=r[6];return ret(0);
   case 0x17cea4:{
    const key=io.name+':'+io.cursor+':'+r[6];
    const file=files[io.name],part=file?file.subarray(io.cursor,io.cursor+r[6]):files[key];
    if(!part||!Number.isInteger(io.cursor)||part.length!==r[6])throw Error('Missing resource '+key);
    opts.read?.(key);
    m.set(part,mark(idx(r[5]),r[6],true));
    io.cursor+=r[6];io.result=r[6];
    if(opts.timing==='host'||opts.timing==='host333'){
      // In the local host-I/O test, reads completed between polls 1 and 2.
      // Hardware-dependent. Kept out of the save-based profile selector.
      io.pending=opts.hostDelay?.(io.result)??1;
    }else if(opts.timing==='slow'||opts.timing==='slow333'){
      // Async effects share the foreground with battle drawing. At the
      // 33-sector boundary the first poll still finds the transfer busy.
      // The sound bank loaded during setup has a full frame available.
      const effect=/^pack\/btl\/(grd|mgc)\//i.test(io.name);
      const transfer=Math.floor(io.result/4.2);
      const contact=/^pack\/talk\//i.test(io.name);
      const cpu=opts.timing==='slow333'?333:222;
      const delay=contact?contactDelay(cpu):effect?1000:0;
      io.pending=Math.floor((transfer+delay)/vblank);
    }else if(opts.timing==='disc'||opts.timing==='disc333'){
      while(nextRead&&nextRead.tick<=clock()-entry){
        nextRead=stream.next(lastSector!==0).value;
        lastSector=0;
      }
      const end=discSectors[io.name]+Math.floor(io.cursor/2048);
      if(!Number.isFinite(end))throw Error('Missing disc address '+io.name);
      io.pending=Math.abs(lastSector-end)>100?6:0;
      // Battle effects can check twice during one game tick. Only
     // elapsed ticks count toward the emulated seek, not poll calls.
     io.ready=io.pending?clock()+io.pending+1:null;
     io.pending=0;
     lastSector=end;
    }
    return ret(0);
   }
   case 0x17ceb4:io.ready=null;io.result=0;return ret(0);
   case 0x17cecc:
    if(io.ready!=null){
      if(clock()<io.ready)return ret(1);
    }else if(io.pending>0){io.pending--;return ret(1);}
    ww(r[5],io.result);ww(r[5]+4,0);return ret(0);
   default:return false;
  }
 }
 return {step,finish(){if(writes)opts.stores(writes());}};
}
export function play(input,orders,opts){
 opts.device=context=>makeDevice(opts,context);
 opts.skip=[...opts.skip.filter(n=>!restore.includes(n)&&n!==0x4000),...(opts.nextStage?[]:[0x4000]),0xc9c4,0x17d00c,0x17cfbc];
 return execute(input,orders,opts);
}
