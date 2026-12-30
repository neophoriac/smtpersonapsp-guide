// The menu driver only reads the current cursor and returns digital pad
// samples. The game decides whether it accepts the input and writes orders.
import {B,W,play} from './pad-loop.mjs';
import {enter} from './native-slot.mjs';
const X=0x4000,O=0x2000,up=16,right=32,down=64,left=128;
const action=[0,2,4,1,3,5]; // weapon, skill, item, gun, Persona, Guard
function select(cursor,wanted){
 if(cursor===wanted)return X;
 return wanted>cursor?down:up;
}
function listButton({rw,rb},item,wanted){
 const list=rw(item?0x8b9613c:0x8b96140);
 const cursor=rw(list+12)+rw(list+16),length=rw(list+20);
 if(!length||length>386)throw Error('Invalid menu list');
 // A saved cursor can start below the last skill after a Persona change.
 // Walk up through the real menu before confirming anything (0x7e640).
 if(cursor>=length){
   // A stale scroll offset may survive at row zero. Back out once
   // scrolling can no longer reach a valid row.
   if(!item&&cursor<8)return rw(list+12)?up:O;
   throw Error('Invalid menu cursor');
 }
 for(let i=0;i<length;i++){
   const at=list+24+i*(item?4:1);
   if((item?rb(at)+256*rb(at+1):rb(at))===wanted)return select(cursor,i);
 }
 return O;
}
// Discover actual neighbour links as the game's cursor moves. A move can
// skip empty squares, wrap, or be blocked. Never write a target or mask.
function steer(from,to,positions,visits){
 if(from===to||to==null||!positions[from]||!positions[to])return X;
 const [x,y]=positions[from],[tx,ty]=positions[to];
 const dirs=[tx<x?left:right,ty<y?up:down,tx<x?right:left,ty<y?down:up];
 if(tx===x||Math.abs(ty-y)*2>Math.abs(tx-x))dirs.unshift(...dirs.splice(1,1));
 const n=visits.get(from)||0;
 visits.set(from,n+1);
 if(n>=12)throw Error('Target unreachable');
 return dirs[n%4];
}
// The cursor starts on the fallen fighter. If the game rejects that square
// (for example after another actor moved), try the nearest remaining ones.
// Only the game's confirmation can reserve a square.
function revivalButton(rw,attempts){
 const x=rw(W-0x9e4),y=rw(W-0x9e0);
 if(x>4||y>4)throw Error('Invalid revival cursor');
 if(!attempts.size){
   const distance=c=>Math.abs(x-c%5)+Math.abs(y-Math.floor(c/5));
   attempts.set('queue',Array.from({length:25},(_,i)=>i).sort((a,b)=>distance(a)-distance(b)));
 }
 const cells=attempts.get('queue');
 if(!cells.length)throw Error('No revival square');
 const col=cells[0]%5,row=Math.floor(cells[0]/5);
 if(col!==x)return col<x?left:right;
 if(row!==y)return row<y?up:down;
 cells.shift();
 return X;
}
// A confirmed order can retain a previous skill or item in an unused
// field. Report the active fields only, including the game's final aim.
export function confirmed(v,requested){
 return requested.map((choice,i)=>{
   if(!choice)return null;
   const {order,skill,item,target,mask}=v.party[i];
   // The game accepted the change command. The new Persona is only
   // observable at a later menu, and the turn can still be interrupted.
   if(order===4&&choice[0]===4)return [4,choice[1]];
   if(![0,1,2,3,5].includes(order))throw Error('Unexpected order');
   if(order===5)return [5,0,0,0,0];
   return [order,order===1||order===2?skill:0,order===2?item:0,target,mask];
 });
}
// The reward screen owns this cursor and the five base stats. Choose the
// requested stat first, then the next one below it, wrapping at Luck.
// Only count increments that the game displayed on a subsequent menu poll.
export function pointMenu(priority=0,report){
 if(!Number.isInteger(priority)||priority<0||priority>=5)throw Error('Invalid stat priority');
 let before,last,remaining,retries=0;
 return function choose(points,cursor,scores){
   if(!Number.isInteger(points)||points<0||points>3*98||
      !Number.isInteger(cursor)||cursor<0||cursor>=5||scores.length!==5||
      scores.some(n=>!Number.isInteger(n)||n<0||n>99))throw Error('Invalid level-up screen');
   const key=points*5+cursor;
   retries=last===key?retries+1:0;
   if(retries>8)throw Error('Level-up menu stalled');
   last=key;
   before??=scores.slice();
   remaining??=points;
   let target=priority;
   for(let i=0;i<5&&scores[target]===99;i++)target=(target+1)%5;
   // At the cap the PSP accepts Confirm even with leftover points.
   if(!points||scores[target]===99){
     const delta=scores.map((n,i)=>n-before[i]);
     if(delta.some(n=>n<0)||delta.reduce((a,b)=>a+b,0)!==remaining-points)
       throw Error('Unexpected level-up result');
     if(remaining)report?.(delta);
     before=remaining=undefined;
     return X;
   }
   if(cursor===target)return right;
   return (target-cursor+5)%5<=2?down:up;
 };
}
// An isolated ally may be impossible to select with the D-pad. For an
// automatic heal only, try an injured ally the cursor actually visited.
// Manual requests, revivals and attacks must keep their original targets.
export function reachableHeal(cmd,party,visits){
 if(![1,2].includes(cmd?.[0])||![95,96,97].includes(cmd[1]))return;
 const hurt=[...visits.keys()].filter(i=>i<5&&party[i]?.hp>0&&party[i].hp<party[i].max);
 return hurt.sort((a,b)=>party[a].hp/party[a].max-party[b].hp/party[b].max)[0];
}
export function driver({decide,auto,waits,tracePad,onOrder,observe,scripted,statPriority,onPoints,adaptiveAim},encounter,start,nextStage,waitForPrompt){
 const spend=pointMenu(statPriority,onPoints);
 let opening=true,second=false;
 let prompted=false;
 let selected=-1,blocked=-1,retargeted=false;
 let pending=0,next=0,selection,visit,round=0,delay=0,menuAt=-1,previous='',repeat=0,sequence;
 const visits=new Map();
 function sample({clock,frame}){
   // A repeat field battle may already have the Fight menu while a cold
   // entry is still loading. Never tap through an empty loading screen.
   if(opening&&(clock-start)%30===0){
     if(!pending&&(!waitForPrompt||prompted))pending=X;
     prompted=false;
   }
   if(frame<next||!pending)return 0;
   const buttons=pending;
   pending=0;next=frame+4;
   tracePad?.(clock,buttons);
   return buttons;
 }
 function watch(ctx){
   observe?.(ctx);
   const {rel,frame,r,rw,rb,view}=ctx;
   if(rel===0x8ea70)opening=false;
   if((encounter===15||nextStage)&&!second&&(rel===0x8c670||rel===0x8d2fc)){opening=true;second=true;}
   if(rel!==0x10fc||r[4]!==X||frame<next)return;
   const pc=r[31]-B;
   if(opening){
     prompted=true;
     // US 0xb41fc checks Confirm before testing the D-pad at 0xb44dc.
     // Read the reward pointer only while that screen is polling input.
     if(pc===0xb41fc){
       const screen=rw(0x08b96690),base=rw(screen+0x100);
       pending=spend(rw(screen+0xf8),rw(0x08b96678),Array.from({length:5},(_,i)=>rb(base+i)));
       return;
     }
     // A demon can start a conversation before the combat menu. Decline
     // the invitation, so a fight test cannot enter negotiation by accident.
     if(pc===0xc7020&&rw(r[17]+8)===2)pending=select(rw(r[17]+4),1);
     return;
   }
   const index=rb(W-0xc5e),cursor=addr=>rb(addr)+256*rb(addr+1);
   if(pc===0x7f500&&menuAt<0){
     menuAt=frame;
     delay=waits?.[round+1]??0;
     if(!Number.isInteger(delay)||delay<0||delay>3)throw Error('Bad menu delay');
     if(!auto&&!scripted){
       const v=view();
       v.round=round+1;
       sequence=decide(v);
     }
   }
   if(menuAt>=0&&frame<menuAt+delay)return;
   if(visit!==pc+index*0x200000){visits.clear();visit=pc+index*0x200000;}
   let key;
   if(pc===0x7f500)key=select(rw(r[17]),auto?4:0);
   else if(pc===0x7ec34)key=select(rw(r[16]),auto);
   else if(pc===0x838e8){
     // The Reception Desk script queues Mark and Yukino by ID. If an
     // actor is missing, a zombie may survive and the game asks for input.
     // Guard without spending anything. The next scripted queue (0x8d010)
     // still decides who acts. No extra presses when the scene ends first.
     const cmd=scripted&&encounter===1?[5]:sequence?.[index];
     if(!cmd)throw Error('No order for active fighter '+index);
     // If the game rejects the command and leaves the same action menu
     // open, guard instead. This includes weapons with no enemy in reach.
     if(selected===index)blocked=index;
     selection=blocked===index?[5]:cmd;
     retargeted=false;
     key=select(rw(r[16]),action[selection[0]]);
     if(key===X)selected=index;
   }
   else if(pc===0x7db30){
     // The first row is the current Persona. Each other row maps to
     // a carried slot, which need not have the same number as the row.
     const list=rw(0x8b96138);
     const target=selection?.[1];
     const row=[1,2].find(i=>rb(list+0x48+i)===target);
     key=selection?.[0]===4&&row&&rb(r[18]+0x78+target)!==255?select(rw(list+0x28),row):O;
   }
   else if(pc===0x7e62c||pc===0x7dee4){
     const item=pc===0x7dee4;
     key=listButton(ctx,item,selection[item?2:1]);
   }
   else if(pc===0x91294||pc===0x90420||pc===0x90c60||pc===0x94b0c){
     const enemy=pc===0x91294||pc===0x90420;
     const at=pc===0x91294?r[21]:pc===0x90420?r[16]:pc===0x90c60?rw(r[29]+24):W-0xc5c;
     const from=cursor(at)+(enemy?5:0);
     let target=selection?.[3];
     if(adaptiveAim&&!retargeted&&!enemy&&from!==target&&visits.get(from)>=12){
       const alternative=reachableHeal(selection,view().party,visits);
       if(alternative!=null&&alternative!==target){
         target=alternative;retargeted=true;
         selection=[...selection];selection[3]=target;
         visits.clear();
       }
     }
     key=from===target||target==null?X:steer(from,target,view().pos,visits);
   }
   else if(pc===0x94c9c)key=revivalButton(rw,visits);
   // Item-only target prompts (US 0x7e038 and 0x7e468).
   else if([0x7e040,0x7e470,0x905e8,0x90fd8,0x9144c,0x9401c,0x94584,0x9470c,0x94878,0x91fc4].includes(pc))key=X;
   else if(pc===0xdf270||pc===0xdf580)key=X;
   else return;
   const name=pc+'-'+index+'-'+key;
   repeat=name===previous?repeat+1:0;previous=name;
   if(repeat>50&&pc!==0xdf270)throw Error('Menu stalled '+pc.toString(16)+' '+index);
   pending=key;
 }
 function committed(v){
   selected=blocked=-1;
   round=v.round;
   onOrder?.(v,sequence);
   pending=0;selection=null;sequence=null;menuAt=-1;visit=null;visits.clear();
 }
 return {observe:watch,pad:sample,committed};
}
export function runNative(pack,bytes,options,control){
 const input=enter(pack,bytes,{...options,skillCursors:true,cardHand:true,roll:control.roll,clock:control.clock});
 const pad=driver(control,options.encounter,input.state.clock,options.nextStage,options.waitForPrompt);
 return play(input,[],{...options,...pad,fieldPhase:control.fieldPhase,onWait:control.onWait??options.onWait,
   trace:[...options.trace||[],0x10fc],enemyCount:9});
}
