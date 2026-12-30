// The tracker stores this compact snapshot alongside the matching parsed
// slot, on this device only. Leave names, story flags and map data out.
const ranges=[[0,0xfe0],[0x1010,0x1318],[0x1640,0x1648],[0x16a0,0x16a4],[0x4498,0x449c]];
const size=ranges.reduce((n,[a,b])=>n+b-a,0);
// The original snapshot ended before the animation byte. A later one
// included animation but no menu positions. Keep both formats readable.
export const animationOffset=0x165f;
const rowBase=0x43e8,scrollBase=0x4410;
export const skillCursorRanges=[[rowBase,rowBase+36],[scrollBase,scrollBase+36]];
// US 0x1d37c / 0x7c79c. Main command, Auto, item row and scroll,
// then one action cursor per character ID, independent of formation order.
const commandBase=0x43b0,commandEnd=0x43e4;
const skillSize=size+1+72,fullSize=skillSize+commandEnd-commandBase;
const lengths=[size,size+1,skillSize,fullSize];
const encode=(data,blocks)=>blocks.map(([a,b])=>String.fromCharCode(...data.subarray(a,b))).join('');
export function battleSnapshot(data,commands=true){
  return btoa(encode(data,ranges)+String.fromCharCode(data[animationOffset])+encode(data,skillCursorRanges)+
    (commands?encode(data,[[commandBase,commandEnd]]):''));
}
export function hasCommandCursors(encoded){
  return decodeSnapshot(encoded)?.length===fullSize;
}
function decodeSnapshot(encoded){
  if(typeof encoded!=='string'||!lengths.some(n=>encoded.length===4*Math.ceil(n/3)))return null;
  let bytes;
  try{bytes=atob(encoded);}catch{return null;}
  if(!lengths.includes(bytes.length))return null;
  if(bytes.length>size&&bytes.charCodeAt(size)>3)return null;
  return bytes;
}
export function savedAnimation(encoded){
  const bytes=decodeSnapshot(encoded);
  return bytes?.length>size?bytes.charCodeAt(size):null;
}
// US 0x37fec/0x38004 and 0x382a4/0x382b4. Persona changes clear
// both words for this character ID, independent of formation order.
export function resetSkillCursor(slot,id){
  if(!Number.isInteger(id)||id<1||id>9)return;
  for(const [base] of skillCursorRanges)slot.fill(0,base+4*(id-1),base+4*id);
}
function validateCursors(slot){
  const view=new DataView(slot.buffer);
  for(let i=0;i<5;i++){
    const a=128*i,id=slot[a+0x3e],equipped=slot[a+0x76];
    if(id<1||id>9||equipped>=3)continue;
    const card=slot[a+0x78+equipped];
    if(card>=32)continue;
    const start=0x280+100*card+0x4e;
    // The game includes field-only skills in the list (0x80ee0).
    const length=slot.subarray(start,start+7).filter(Boolean).length;
    const offset=4*(id-1);
    const row=view.getUint32(rowBase+offset,true),scroll=view.getUint32(scrollBase+offset,true);
    if(row>=5||scroll>Math.max(0,length-5)||row+scroll>=length)resetSkillCursor(slot,id);
  }
}
export function battleBytes(encoded){
  const bytes=decodeSnapshot(encoded);
  if(!bytes)return null;
  const slot=new Uint8Array(0x4b88);
  slot[animationOffset]=bytes.length===size?2:bytes.charCodeAt(size);
  let i=0;
  for(const [a,b] of ranges)for(let j=a;j<b;j++)slot[j]=bytes.charCodeAt(i++);
  // Older saves start at the top. Never borrow another party's scroll.
  if(bytes.length>size+1){
    i=size+1;
    for(const [a,b] of skillCursorRanges)for(let j=a;j<b;j++)slot[j]=bytes.charCodeAt(i++);
    validateCursors(slot);
    if(bytes.length===fullSize){
      for(let j=commandBase;j<commandEnd;j++)slot[j]=bytes.charCodeAt(i++);
      const view=new DataView(slot.buffer);
      for(let j=commandBase;j<commandEnd;j+=4){
        const max=[4,3,4,385][(j-commandBase)/4]??5;
        if(view.getUint32(j,true)>max)view.setUint32(j,0,true);
      }
    }
  }
  return slot;
}
export function checkParty(members,cells,bytes){
  if(members.some(m=>!m.personas?.[m.equipped]))return 'Equip a Persona on each party member and save again.';
  if(!cells||cells.length!==members.length||new Set(cells).size!==cells.length||cells.some(i=>!Number.isInteger(i)||i<0||i>24))
    return 'Set a position for each party member in the game and save again.';
  if(!bytes)return 'Refresh or reimport this numbered save in the Save tracker to load the battle data.';
  return '';
}
export function unavailable(save){
  if(!save?.members?.length)return 'Import a numbered save in the Save tracker.';
  if(!save.members.some(m=>m.id===4))return 'Nanjo needs to be in the party for the opening scene. Choose a save with Nanjo.';
  return checkParty(save.members,save.formations?.grids?.[save.formations.active],battleBytes(save.battleInput));
}
