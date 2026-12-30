// Assemble a fresh native entry for a single battle. Both packages are
// immutable. The interpreter copies regions into private memory in order.
import {B,D} from './loop.mjs';
export async function nativePackage(pack,bytes){
 const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
 const all=new Uint8Array(await new Response(stream).arrayBuffer());
 const end=4+new DataView(all.buffer).getUint32(0,true);
 const {version,state,start,parts,files}=JSON.parse(new TextDecoder().decode(all.subarray(4,end)));
 if(version!==1||end>=all.length||state.pc!==B+0x6e938||start<0x8800000||start+8>0xa000000)throw Error('native package');
 const region=([key,at,n])=>{
   if(at<0||n<=0||end+at+n>all.length)throw Error('native block');
   return [key,all.subarray(end+at,end+at+n)];
 };
 return {options:pack.options,start,input:{state,wasm:pack.input.wasm,
   parts:[...pack.input.parts,...parts.map(region)],files:{...pack.input.files,...Object.fromEntries(files.map(region))}}};
}
const ranges=[[0,0xfe0],[0x1010,0x1318],[0x1640,0x1648],[0x165f,0x1660],[0x16a0,0x16a4],[0x4498,0x449c]];
export function enter(pack,save,{encounter,nextStage,animation,firstTurn=0,roll=null,skillCursors=false,commandCursors=false,cardHand=false,clock=pack.input.state.clock}){
 if(save?.length!==0x4b88||!Number.isInteger(encounter)||encounter<0||encounter>387||
   ![0,1,2].includes(firstTurn)||!Number.isInteger(clock))throw Error('native setup');
 if(animation!=null&&![0,2].includes(animation))throw Error('Unknown battle speed');
 const parts=pack.input.parts.slice();
 for(const [a,b] of ranges)parts.push([D+0x25dd38+a,save.subarray(a,b)]);
 // Saved-party runs supply the two character-indexed skill arrays.
 // Raw pad replays keep the original checkpoint unless explicitly requested.
 if(cardHand)parts.push([D+0x25f148,save.subarray(0x1410,0x141c)]);
 if(commandCursors)parts.push([D+0x25dd38+0x43b0,save.subarray(0x43b0,0x43e4)]);
 if(skillCursors)for(const start of [0x43e8,0x4410])
   parts.push([D+0x25dd38+start,save.subarray(start,start+36)]);
 if(animation!=null)parts.push([D+0x25dd38+0x165f,Uint8Array.of(animation)]);
 parts.push([D+0x2620e0,Uint8Array.of(encounter,encounter>>>8)],[D+0x2620e5,Uint8Array.of(firstTurn)],
   [D+0x25b2cc,Uint8Array.of(clock,clock>>>8,clock>>>16,clock>>>24)]);
 if(roll!=null){
   if(!/^[a-f0-9]{16}$/i.test(roll))throw Error('Invalid battle seed');
   parts.push([pack.start,Uint8Array.from(roll.match(/../g),v=>parseInt(v,16))]);
 }
 const state={...pack.input.state,clock};
 if(nextStage&&encounter>=367){
   // Devil’s Peak room event (0xd6734), before the normal entry at 0x6e938.
   state.r=state.r.slice();
   state.r[4]=3;
   parts.push([D+0x29f66c,Uint8Array.of(3,0,0,0)],[D+0x2620dc,Uint8Array.of(encounter,encounter>>>8,0,0)]);
 }
 return {...pack.input,save,parts,state};
}
