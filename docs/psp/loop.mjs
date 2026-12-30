export const B=0x8804000,D=B+0x2634c0,W=D+0x29f23c,A=D+0x29c908;
const hx=n=>(n>>>0).toString(16);
// The menu asks for a square on item revivals too. The chosen square must
// be empty and clear of orthogonal neighbours (0x94d00–0x94ec4). Keep the
// fallen ally's square when possible. Ranks can advance after a knockout.
export function revivalSquares(orders,positions,occupied){
 const reserved=new Map(),cells=[];
 for(const [i,ord] of orders.entries()){
   if(!ord)continue;
   const [cmd,skill,item,target]=ord;
   const revives=cmd===1?[66,107,108].includes(skill):cmd===2&&(item===4||item===5);
   if(!revives)continue; // Guard can retain the previous skill and item.
   if(!reserved.has(target)){
     const pos=positions[target];
     if(target<0||target>=5||!pos)throw Error('Missing revival target');
     if(occupied(target))continue; // A skipped menu can retain a previous revival.
     const distance=(a,b)=>Math.abs(a%5-b%5)+Math.abs(Math.floor(a/5)-Math.floor(b/5));
     const preferred=pos[0]/2+5*pos[1];
     const taken=positions.slice(0,5).flatMap((p,j)=>p&&occupied(j)?[p[0]/2+5*p[1]]:[]);
     taken.push(...reserved.values());
     let best,score=Infinity;
     for(let c=0;c<25;c++){
       if(taken.some(other=>distance(c,other)<2))continue;
       const cost=distance(c,preferred);
       if(cost<score){score=cost;best=c;}
     }
     if(best==null)throw Error('No revival square');
     reserved.set(target,best);
   }
   cells[i]=reserved.get(target);
 }
 return cells;
}

export async function play(input,orders,opts={}){
 const loaded=await WebAssembly.instantiate(input.wasm);
 const e=(loaded.instance||loaded).exports;
 const buf=e.memory.buffer,m=new Uint8Array(buf,e.ram,0x2000000),r=new Uint32Array(buf,e.reg,32);
 const hooks=new Uint8Array(buf,e.trap,0x2634c0/4);
 const u=new Uint32Array(buf),get=k=>u[e[k]>>>2];
 const usedPages=new Uint8Array(buf,e.pages,8192);
 const observed=e.observed?new Uint8Array(buf,e.observed,m.length):null;
 const mark=(at,len,write=false)=>{
   if(!observed)return at;
   if(write){
     if(!input.probe)observed.fill(2,at,at+len);
     else for(let j=at;j<at+len;j++)observed[j]|=2;
   }
   else for(let j=at;j<at+len;j++)if(!observed[j]){
     if(!input.probe)throw Error('Missing input '+hx(0x8000000+j));
     observed[j]=1;
   }
   return at;
 };
 const idx=a=>{const off=a-0x8000000;usedPages[off>>>12]=1;return off;},rb=a=>m[mark(idx(a),1)],wb=(a,v)=>m[mark(idx(a),1,true)]=v;
 const rh=a=>rb(a)|rb(a+1)<<8,wh=(a,v)=>{wb(a,v);wb(a+1,v>>8)};
 const rw=a=>u[(mark(idx(a),4)+Number(e.ram))>>>2],ww=(a,v)=>{u[(mark(idx(a),4,true)+Number(e.ram))>>>2]=v};
 for(const [a,page] of input.parts){
   const start=+a-0x8000000;
   m.set(page,start);
   if(observed&&!input.probe)observed.fill(1,start,start+page.length);
 }
 r.set(input.state.r);e.seek(input.state.pc);
 if(opts.speed!=null)wb(D+0x25f397,opts.speed);
 const ptr=rw(r[26]+4)+0xa8;
 const rng=()=>Array.from(m.subarray(mark(idx(ptr),8),idx(ptr)+8),x=>hx(x).padStart(2,'0')).join('');
 // Hardware replay starts one caller earlier, before the game initializes
 // combat. Only a private device adapter may supply this full entry state.
 // The guest counter is unsigned 32-bit. Accumulate after each bounded slice
 // so very long offline checks can span a wrap without touching guest RAM.
 const budget=opts.budget||200000000;
 let steps=0,lastSteps=get('stepcount');
 const device=opts.device?.({steps:()=>steps,scalarClock:()=>{
   if(!e.annulled)throw Error('Refresh the local battle package for XP timing.');
   return (get('stepcount')+get('annulled'))>>>0;
 },m,r,rb,rw,ww,rng,idx,hooks,seek:e.seek,files:input.files,mark,view:()=>state("input"),
   writes:e.writes?()=>new Uint32Array(buf,Number(e.writes),6*get('write_count')):null});
 if(device&&(input.state.pc!==B+0x6e938||opts.manual||opts.adaptive||opts.guided||
     opts.orders||(opts.recalculate&&!input.save)||opts.effectStarts||opts.waits||opts.commandPhase!=null||
     opts.commandPhases||opts.speed!=null||orders?.length))throw Error('Mixed battle input modes');
 const preparing=!!device||input.state.pc===B+0x6e508;
 if(preparing&&!device){
   if(!input.save||input.save.length!==0x4b88)throw Error('Missing US party payload');
   for(const [a,b] of [[0,0xfe0],[0x1010,0x1318],[0x1640,0x1648],[0x16a0,0x16a4],[0x4498,0x449c]]){
     m.set(input.save.subarray(a,b),mark(idx(D+0x25dd38+a),b-a,true));
   }
   // Optional battles inherit the field background. The privacy scrub clears
   // the field ID, so select the same neutral test scene used in PPSSPP.
   if(opts.encounter>=353||opts.encounter>=35&&opts.encounter<=352)wb(D+0x25dd38+0x43ac,17);
   // Field encounters also read the event selector before the first menu.
   if(opts.encounter>=35&&opts.encounter<=359)wb(D+0x25dd38+0x152a,7);
   // Stage field fights at the same battle speed as the reference run.
   // Slow effects can consume a different roll after the last knockout.
   if(opts.adaptive||opts.encounter>=35&&opts.encounter<=359&&opts.encounter!==353)wb(D+0x25dd38+0x165f,2);
   wh(D+0x2620e0,opts.encounter??5);
   // Forest captures can start with one free turn. The local guide stages
   // standard initiative for Auto unless a comparison requests that capture.
   if(opts.encounter!=null&&opts.firstTurn!=null)wb(D+0x2620e5,opts.firstTurn);
 }
 // Run the two original status-menu recalculations on the temporary slot.
 // Never write derived stats back to the tracker's snapshot.
 if(opts.recalculate){
   hooks[0x540/4]=1;
   const before=r.slice();
   for(const slot of input.save.subarray(0xf00,0xf05)){
     if(slot===255)continue;
     if(slot>=5)throw Error('Invalid slot');
     for(const fn of [0xc9a60,0xc9834]){
       r.set(before);r[4]=slot;r[31]=B+0x540;e.seek(B+fn-0xc0);
       if(e.run(4000000)!==1||get('pc')!==B+0x540)throw Error('Recalculation '+hx(get('pc')-B));
     }
   }
   r.set(before);e.seek(input.state.pc);
 }
 // The game's group command chooses one branch for everyone. Mixed
 // orders use the same weapon, gun and guard branches for each actor.
 const custom=opts.manual||opts.adaptive||opts.guided;
 if(opts.orders||custom)hooks[0x93300/4]=1;
 let escaped=false;
 hooks[0x9f5c8/4]=1;
 // Emulator comparison only. Replay the start time of each effect, without
 // replacing any random draws, commands, targets or combat results.
 let effect=0,priorTick=-1;
 // An effect checks the global frame counter once per update. Record only
 // its timing window, without touching the actual roll or its consumers.
 const windows=[],activeEffects=new Map();
 if(opts.effectStarts||opts.compareTiming)hooks[0xa5fc8/4]=1;
 const commands=([seed,seq],v)=>{
   if(seed)m.set(Uint8Array.from(seed.match(/../g),t=>parseInt(t,16)),mark(idx(ptr),8,true));
   const cells=opts.omitSquare?[]:revivalSquares(seq,v.pos,i=>v.party[i].hp||v.party[i].ail===19);
   seq.forEach((ord,i)=>{
     if(!ord)return;
     const [cmd,skill,item,target,mask]=ord,a=A+i*280,obj=rw(a+128);
     if(cells[i]!=null){
       // The effect reads the user's F9/FA, even for an item (0x9ff34).
       const x=cells[i]%5,y=Math.floor(cells[i]/5);
       wb(a+0xf9,x);wb(a+0xfa,y);
       const ally=A+target*280,sprite=rw(ally+128);
       wb(ally+0xf9,x);wb(ally+0xfa,y);
       if(sprite){wb(sprite+0xa4,x*2);wb(sprite+0xa5,y);}
     }
     if(cmd===4)wb(a+0xe1,ord[5]);
     if(custom&&round===1)wb(a+0xd8,1);
     if(rb(obj+0xc5)===4)wb(obj+0xc5,0);
     // The manual menu queues Guard. Only the guard action sets the
     // defending bit. Setting it now makes the action get skipped.
     ww(a+0x84,rw(a+0x84)&~8192);
     wb(a+0xe7,cmd);wb(a+0xdb,skill);wb(a+0xdc,item);wb(a+0xe2,target);wh(a+0xa0,mask);
   });
 };
 let io=null,menu=0;
 const reads=[];
 let setup=null,awaitingAmbush=!!device&&opts.firstTurn===2;
 // The round controller reports the first fall of Kandori as a victory.
 // The next command menu resumes the same encounter against God Kandori.
 // Results animation calls 0x560 with a0=1 to update the display
 // without dispatching the scene again. Return to the caller of this
 // nested frame instead of replacing its stack with the main loop.
 let nested=false;
 if(opts.nextStage)hooks[0x560/4]=1;
 let pendingStage=device&&opts.nextStage,waitingForStage=false;
 let kandoriFirst=opts.encounter===15&&opts.kandoriChain,changingForm=false;
 const opener=[],events=[],counts={},updates=[],draws=[],calls=[];
 let frame=0,round=0,reason,code,rel,cursor=0;
 // The round-end party check has its own game-over call, separate from a
 // knockout on an actor's turn. Both pass the same defeat event to 0x68ee8.
 hooks[0x8db30/4]=1;
 // 0x8d2fc also enters the battle-clear state when the last enemy
 // disappears during the end-of-round update, after the action checks.
 const watch=new Map([[0x8d2fc,'won'],[0x8d978,'pre'],[0x8c58c,'sorted'],[0x8e350,'turn'],[0x8c6e4,'aim'],[0x8e108,'end'],[0x8d594,'lost'],[0x8db30,'lost'],[0x8c670,'won']]);
 for(const x of [...(opts.encounter!=null?[0x8ea70]:[]),0x8d010,0x2fc4,0x6d348,0x6d3d4,0x1609e0,0x5f8,0x540,0x161100,...watch.keys(),...opts.skip||[],...opts.stop||[],...opts.trace||[]])hooks[x/4]=1;
 const rankState=()=>{
   const avg=rw(D+0x29e7c4),ranks=[];
   for(let i=0;i<5;i++){
     const a=A+i*280;
     if(!rb(a+0x3e))continue;
     const index=rb(a+0x78+rb(a+0x76)),p=D+0x29d858+index*108;
     const values=(n,fn)=>Array.from({length:n},(_,j)=>fn(j));
     ranks.push({index,id:rb(p+0x1e),rank:rb(p+0x53),points:values(3,j=>rw(p+4*j)|0),
       power:rb(p+0x62),lock:rb(p+0x64),stats:values(5,j=>rb(p+0x4d+j)),
       magic:[rh(p+16),rh(p+18)],skills:values(7,j=>rb(p+0x54+j)),
       combat:values(8,j=>rh(a+0x2e+2*j)),ail:rb(a+0x68)});
   }
   return {avg,ranks};
 };
 const state=type=>{
   const length=rb(W-0xb6b);
   const queue=length===255&&rb(W-0xb6c)===255?[]:Array.from(m.subarray(idx(W-0xb68),idx(W-0xb68)+length));
   const party=Array.from({length:opts.enemyCount?5+opts.enemyCount:opts.thanatosBody?12:11},(_,n)=>{
     const a=A+n*280;return {flags:rw(a+0x84),max:rw(a+4),...(n<5&&rb(a+62)?{makakaja:rb(a+0x106),order:rb(a+0xe7),item:rb(a+0xdc),degree:rb(a+0x69),timer:rb(a+0x69)*2+rb(a+0x10a),status:Array.from(m.subarray(idx(a+0x68),idx(a+0x70)),x=>hx(x).padStart(2,'0')).join('')}:{}),id:rb(a+62),hp:rw(a),sp:rw(a+8),ail:rb(a+0x68),key:rb(a+0xd9),cmd:rb(a+0xe9),skill:rb(a+0xdb),target:rb(a+0xe2),mask:rh(a+0xa0)};
   });
   // The seven counters follow skill order (83–85, 87–90). Sample
   // only command boundaries. Avoid allocating on every aim and hit.
   if(type==='input'||type==='confirmed')party.forEach((unit,i)=>{
     if(!unit.id)return;
     const a=A+i*280;
     unit.modifiers={tarunda:rb(a+0x100),rakunda:rb(a+0x101),sukunda:rb(a+0x102),
       tarukaja:rb(a+0x103),rakukaja:rb(a+0x104),sukukaja:rb(a+0x105),makakaja:rb(a+0x106)};
   });
   const pos=party.map((_,i)=>{const obj=rw(A+i*280+128);return obj?[rb(obj+164),rb(obj+165)]:null});
   const bag=Object.fromEntries([1,2,3,4,5,10,11,16,27,34].map(i=>[i,0]));
   if(opts.itemIds)for(const id of opts.itemIds)bag[id]=0;
   // At each starting menu keep all supplies, including rewards. The
   // controller's smaller consumable list serves a different purpose.
   const supplies=(opts.nextStage||opts.kandoriChain)&&(type==='menu'||type==='stage')?{}:null;
   for(let j=0;j<0x308;j+=2){
    const value=rh(D+0x25dd38+0x1010+j),id=value&511;
    if(id in bag)bag[id]=value>>9;
    if(supplies&&id&&id<=386)supplies[id]=value>>9;
   }
   const levels={};
   if(supplies)for(let i=0;i<5;i++){
     const actor=D+0x25dd38+128*i,id=rb(actor+62);
     if(id)levels[id]=rb(actor+0x6a);
   }
   return {type,frame,round,...(supplies?{supplies,levels}:{}),...(escaped?{escaped:true}:{}),...(opts.traceClock?{clock:rw(D+0x25b2cc)}:{}),...(preparing?rankState():{}),rng:rng(),queue,index:rb(W-0xb6c),party,pos,bag};
 };
 const end=why=>{reason=why};
 const opening=preparing||input.state.pc===B+0x8d010;
 const issue=async ()=>{
   const v=state('input');
   if(typeof orders==='function')commands(await orders(v),v);
   else if(orders[round-1])commands(orders[round-1],v);
   else end('missing command');
 };
 if(!opening){round++;await issue();}
 const nextFrame=()=>{
   if(opts.frames)updates.push(frameState());
   if(++frame>=(opts.limit||3000)){end('limit');return false;}
   if(!device&&opening&&(round===0||preparing)){
     const buttons=D+0x8e33c;
     ww(buttons-4,rw(buttons));ww(buttons,frame%17===0?0x4000:0);
   }
   return true;
 };
 const frameState=()=>[frame,rh(W-0xb6c),rb(W-0xb6c),rb(W-0xb6b),...Array.from({length:10},(_,i)=>{let o=rw(A+i*280+128);return !o?'-':[rb(o+0xc5),rh(o+0xa8),rb(o+0xc8)].join('.')})];
 const stop=(n)=>opts.stop?.includes(n);
 while(!reason){
   // Fast-forwarding the PSP results tally can count 65,536 increments
   // inside one frame. A spent slice (0) isn’t an interpreter fault.
   do{
     code=e.run(4000000);
     const counter=get('stepcount');
     steps+=(counter-lastSteps)>>>0;
     lastSteps=counter;
   }while(!code&&waitingForStage&&steps<budget);
   rel=get('pc')-B;
   counts[hx(rel)]=(counts[hx(rel)]||0)+1;
   if(code!==1||stop(rel)||steps>budget){end('trap');break;}
   if(opts.trace?.includes(rel)&&frame>=(opts.from||0)&&calls.length<150)calls.push([frame,hx(rel),hx(r[31]-B),hx(r[4]),hx(r[5]),hx(r[25]-B),hx(r[3])]);
   if(device?.step(rel,frame))continue;
   if(rel===0x93300&&(opts.orders||custom)){
     const n=(r[17]-A)/280,cmd=opts.orders?.[n];
     // Advance to the next fighter without installing an Auto command or
     // Guard pose. A skipped menu must leave the previous cursor untouched.
     if(custom&&(!opts.orders||cmd===2||
         opts.canOrderWeapon&&!opts.canOrderWeapon({hp:rw(r[17]),ail:rb(r[17]+0x68)}))){
       e.seek(B+0x932ac);continue;
     }
     if(![0,1,2].includes(cmd))throw Error('No Auto order');
     if(cmd===2){wb(A+n*280+0xd8,1);e.seek(B+0x93314);}
     else r[22]=cmd;
   }
   else if(rel===0x8d010){setup??=state('opening');}
   else if(rel===0x8ea70&&opts.encounter!=null){awaitingAmbush=false;if(!setup)setup=state('menu');
     if(waitingForStage){
       // God Kandori reuses the encounter and occupies its reserved slot.
       const encounter=rh(W-0xb08);
       if(encounter!==(changingForm?15:opts.nextStage))throw Error('Unexpected follow-up battle '+encounter);
       events.push({...state('stage'),encounter});
       waitingForStage=false;
     }}
   else if(!device&&rel===0x2fc4){
     const n=idx(r[4]),name=String.fromCharCode(...m.subarray(n,m.indexOf(0,n)));
     mark(n,name.length+1);
     const offset=r[7],len=r[8];
     const file=input.files[name]||input.files[name+':'+offset+':'+len]||await input.resource?.(name,offset,len);
     if(!file||!len||(input.files[name]?offset+len>file.length:len!==file.length)||io)throw Error('resource '+name+' '+offset+'/'+len);
     io={ret:r[31],dst:r[5],size:r[6],src:input.files[name]?file.subarray(offset,offset+len):file};
     reads.push([frame,name,offset,len]);
     r[4]=len;r[31]=B+0x540;e.seek(B+0x1e08);
   }else if(rel===0x540&&io){
     if(!r[2]||idx(r[2])<0||idx(r[2])+io.src.length>m.length)throw Error('allocation');
     m.set(io.src,mark(idx(r[2]),io.src.length,true));ww(io.dst,r[2]);ww(io.size,io.src.length);
     r[2]=1;r[31]=io.ret;e.seek(io.ret);io=null;
   }else if(rel===0x6d348){e.seek(B+0x6d350)}
   else if(rel===0x6d3d4){e.seek(B+0x6d404)}
   else if(rel===0x1609e0){
     if(idx(r[4])<0||idx(r[4])+r[6]>m.length)throw Error('memset');
     m.fill(r[5]&255,mark(idx(r[4]),r[6],true),idx(r[4])+r[6]);r[2]=r[4];e.seek(r[31]);
   }else if(rel===0x560&&r[31]===B+0xf28){
     nested=true;e.seek(B+0x51c);
   }else if(rel===0x5f8){
     if(nextFrame())e.seek(B+0x11d38);
   }else if(opts.skip?.includes(rel)){r[2]=0;e.seek(r[31]);}
   else if(rel===0x9f5c8)escaped=true;
   else if(rel===0xa5fc8&&opts.effectStarts){
     const clock=D+0x25b2cc,tick=rw(clock);
     if(tick!==priorTick+1){
       const entry=opts.effectStarts[effect++];
       if(!entry||entry[0]!==round)throw Error('Effect timing mismatch on round '+round);
       ww(clock,(tick&~3)|entry[1]);
     }
     priorTick=rw(clock);
   }
   else if(rel===0xa5fc8&&opts.compareTiming){
     const key=r[16],tick=rw(D+0x25b2cc),last=activeEffects.get(key);
     if(last&&last.round===round&&last.tick+1===tick){
       last.tick=tick;last.window.frames++;
     }else{
       const window={round,start:tick&3,frames:1};
       windows.push(window);activeEffects.set(key,{tick,round,window});
     }
   }
   else if(rel===0x161100){if(opts.draws)draws.push([frame,hx(r[31]-B-8)])}
   else if(watch.has(rel)){
     let type=watch.get(rel);
     if(type==='won'&&pendingStage&&!escaped){
       type='transition';
       pendingStage=null;
       waitingForStage=true;
       cursor=round;
     }else if(type==='won'&&waitingForStage)throw Error('Missing second battle');
     else if(type==='won'&&kandoriFirst){
       if(rb(A+6*280+62)!==0||rw(A+6*280)!==6500)throw Error('Missing second form');
       type='transition';
       kandoriFirst=false;
       changingForm=true;
       waitingForStage=!!device;
       cursor=round;
       menu=0;
     }
     if(type==='pre'&&cursor!==round)continue;
     // An ambush commits the enemy queue before we even see the command menu.
     if(awaitingAmbush&&type==='pre')setup??=state('opening');
     if(!round){
       opener.push(state(type));
       if(type==='won'||type==='lost')end(type);
       if(type==='end'&&opts.openerLimit&&opener.filter(v=>v.type==='end').length>=opts.openerLimit)end('opening limit');
     }
     if(awaitingAmbush&&type==='pre')continue;
     if(type==='pre'){
       if(changingForm&&rb(A+6*280+62)!==185)throw Error('Expected God Kandori');
       changingForm=false;
       // The Dekaja effect at 0xa5fcc samples the frame counter modulo four.
       // A deterministic test can supply the low two clock bits at each
       // confirmation. Never infer them from an effect or its outcome.
       const phase=opts.commandPhases?.[round+1]??(round===0&&opts.commandPhase!=null?opts.commandPhase&3:null);
       if(phase!=null){
         if(!Number.isInteger(phase)||phase<0||phase>3)throw Error('Invalid confirmation phase');
         const clock=D+0x25b2cc;
         ww(clock,(rw(clock)&~3)|phase);
       }
       // The menu is skipped in this headless loop. Model time spent
       // confirming orders at a command boundary. The original effect
       // code still decides when (and whether) to consume a random draw.
       const delay=opts.waits?.[round+1];
       if(delay){
         if(!Number.isInteger(delay)||delay<0||delay>3)throw Error('Invalid menu delay');
         const clock=D+0x25b2cc;
         ww(clock,rw(clock)+delay);
       }
       round++;
     }
     if(!round)continue;
     if(!(opening&&round===1&&type==='pre'))events.push(state(type));
     if(type==='end')cursor=round;
     if(type==='won'||type==='lost')end(type);
     if(type==='pre'&&!device)await issue();
     if(type==='pre'&&device&&opts.committed)opts.committed(state('confirmed'));
   }else if(rel===0x540){
     // Resume the frame dispatcher before its controller read. Reuse its
     // existing stack frame. Reentering at the prologue leaks 16 bytes/tick.
     if(device&&nested){
       nested=false;
       if(nextFrame()){
         r[31]=rw(r[29]+4);r[16]=rw(r[29]);r[29]+=16;e.seek(r[31]);
       }
     }else if(device){if(nextFrame()){r[4]=0;e.seek(B+0x528);}}
     else if(!opening||(round&&!changingForm))end('unexpected return');
     else if(preparing&&!opener.length&&setup?.type!=='menu'){if(nextFrame()){r[31]=B+0x540;r[4]=0;e.seek(B+0x11ccc);}}
     else if(menu===0){
       if(preparing&&opts.archiveDeparture){
         // The old Snow Queen #0002 test explicitly made Kandori leave in both engines.
         const k=A+10*280;
         if(rb(k+62)!==184||state('check').party.slice(0,5).some(p=>p.id===4))throw Error('Unexpected departure override');
         wb(k+62,0);wb(k+0xe9,14);ww(k+0x84,0x4004000);
       }
       menu++;r[31]=B+0x540;r[4]=opts.auto??1;e.seek(B+0x93204);}
     else if(menu===1){menu++;r[31]=B+0x540;e.seek(B+0x8ea78);}
     else if(nextFrame()){r[31]=B+0x540;r[4]=0;e.seek(B+0x11ccc);}
   }
 }
 const touched=(name,n)=>Array.from(new Uint8Array(buf,e[name],n)).flatMap((t,i)=>t?[i]:[]);
 device?.finish();
 const coverage={code:touched('execpages',612),data:touched('pages',8192)};
 input.probe?.(observed,coverage,reads);
 if(opts.brief)return {windows,setup,opener,events,reason,code,pc:hx(rel),bad:hx(get("fail")),steps,coverage,reads};
 const branch=Array.from({length:16},(_,i)=>hx(u[(e.branches>>>2)+((get('bi')+i-16)&63)]-B));
 const summon=rw(W-0xab0);const aux=summon?[hx(summon),hx(rw(summon+0x70)),hx(rw(summon+0x74)),hx(rw(B+0x25a268)),rb(W-0xaec),rb(summon+197),rb(summon+200),rh(summon+0xb2),rh(summon+0xa8)]:[];
 const heat=opts.frames?Array.from(new Uint32Array(buf,e.heat,0x17d7),(n,i)=>[hx(i*256),n]).sort((a,b)=>b[1]-a[1]).slice(0,20):[];
 return {windows,setup,opener,stack:Array.from({length:26},(_,j)=>hx(rw(r[29]+j*4)-B)),debug:[rb(W-0xb7c),rh(W-0xb04),rb(W-0xadd),rb(W-0xae6),...Array.from(m.subarray(idx(W-0xc60),idx(W-0xc60)+12))],coverage,reads,heat,aux,reason,code,pc:hx(rel),word:hx(rw(get('pc'))),bad:hx(get('fail')),branch,regs:Array.from(r,hx),steps:get('stepcount'),frame,events,counts,updates,draws,calls,now:state('stop')};
}
