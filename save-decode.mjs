// Read-only US Persona (ULUS10432) slot and system decoders. No network, persistence or
// PPSSPP dependencies. PERSONA.SAV includes the PSP IV when encryption is on.
// Mode 5 parameters from PPSSPP Core/HLE/sceChnnlsv.cpp (sub_0000) and
// ext/libkirk/kirk_engine.c (KIRK 0x12, 0x64). Game input from EBOOT +15694.
const SLOT_LENGTH=0x4b88,SYSTEM_LENGTH=0x20c;
const hex=s=>Uint8Array.from(s.match(/../g),b=>parseInt(b,16));
const seedKey=hex('5DC71139D01938BC027FDDDCB0837D9D');
const streamKey=hex('03B302E85FF381B13B8DAA2A90FF5E61');
const before=hex('ec6d29592635a57f972a0dbca3263300');
const after=hex('7044a3aeef5da5f2857ff2d694f5363b');

function fail(code){
  throw Object.assign(new Error('ULUS10432 '+code),{code});
}

// The PSP operates on unpadded whole AES blocks. Web Crypto removes
// PKCS#7 padding, so append one valid padding block for the final IV.
async function rawCBC(subtle,material,input){
  const key=await subtle.importKey('raw',material,'AES-CBC',false,['encrypt','decrypt']);
  const tail=await subtle.encrypt({name:'AES-CBC',iv:input.subarray(-16)},key,new Uint8Array());
  const padded=new Uint8Array(input.length+16);
  padded.set(input);
  padded.set(new Uint8Array(tail),input.length);
  return new Uint8Array(await subtle.decrypt({name:'AES-CBC',iv:new Uint8Array(16)},key,padded));
}

async function unpack(input){
  const subtle=globalThis.crypto?.subtle;
  if(!subtle)fail('crypto');
  const length=input.length-16;
  // The title builds bytes 00..0F as its per-game input. The first 12
  // decoded bytes are the nonce, followed by little-endian counters.
  const iv=before.map((byte,i)=>byte^i^input[i]);
  const seed=await rawCBC(subtle,seedKey,iv);
  const nonce=after.subarray(0,12).map((byte,i)=>byte^seed[i]);
  const counters=new Uint8Array(Math.ceil(length/16)*16);
  const view=new DataView(counters.buffer);
  for(let n=0;n<counters.length;n+=16){
    counters.set(nonce,n);
    view.setUint32(n+12,1+n/16,true);
  }
  const mask=await rawCBC(subtle,streamKey,counters);
  return mask.subarray(0,length).map((v,i)=>v^input[i+16]);
}

// Size only dispatches the read. Both payloads need a valid footer and
// their own internal checks before the caller can replace a snapshot.
const fits=(size,length)=>size===length||size===length+16;
export const isSlotSaveSize=size=>fits(size,SLOT_LENGTH);
export const isSystemSaveSize=size=>fits(size,SYSTEM_LENGTH);
async function payload(bytes,length){
  if(!(bytes instanceof Uint8Array||bytes instanceof ArrayBuffer)||!fits(bytes.byteLength,length))fail('format');
  const input=new Uint8Array(bytes);
  const data=input.length===length?input:await unpack(input);
  const view=new DataView(data.buffer,data.byteOffset,data.byteLength);
  if(view.getUint32(length-4,true)!==0x12345678)fail('format');
  return {data,view};
}

// SYSI is shared across playthroughs. Movie Mode includes its first title
// unconditionally (+FFD40). +1D4FC and +1D558 write 1 for each unlock.
export async function decodeSystemSave(bytes){
  const {data,view}=await payload(bytes,SYSTEM_LENGTH);
  const movies=data.subarray(0,42);
  const routes=[view.getUint32(0x100,true),view.getUint32(0x104,true)];
  if(movies.some(v=>v>1)||routes.some(v=>v>1))fail('format');
  return {
    movies:Array.from(movies,(value,i)=>i===0||value===1),
    routes:routes.map(Boolean), // SEBEC, Snow Queen
  };
}

// Compare imports locally without retaining the three protagonist name
// fields. A match is a continuity hint, never a unique playthrough ID.
async function profileTag(data){
  if(!globalThis.crypto?.subtle)return null;
  const identity=new Uint8Array(48);
  identity.set(data.subarray(0x1420,0x1440));
  identity.set(data.subarray(0x1448,0x1458),32);
  const hash=await crypto.subtle.digest('SHA-256',identity);
  return Array.from(new Uint8Array(hash,0,16),n=>n.toString(16).padStart(2,'0')).join('');
}

// Only retain the three key item counts used by reward tracking.
function rewardStock(u16){
  const stock={108:0,383:0,384:0};
  for(let i=0;i<387;i++){
    const word=u16(0x1010+i*2),id=word&511;
    if(Object.hasOwn(stock,id))stock[id]=word>>>9;
  }
  return stock;
}

export const hasBit=(bits,n)=>!!(bits?.[n>>>3]&(1<<(n&7)));

// Each bank is independent. Never interpret a room object as a story flag.
export async function decodePersonaSave(bytes){
  const {data,view}=await payload(bytes,SLOT_LENGTH);
  const u16=i=>view.getUint16(i,true);
  const u32=i=>view.getUint32(i,true);
  const clock=i=>u16(i)*3600+u16(i+2)*60+u16(i+4);
  // Check native record links before using any data.
  const party=[];
  for(const slot of data.subarray(0xf00,0xf05)){
    if(slot===0xff)continue;
    if(slot>=5)fail('format');
    const id=data[slot*0x80+0x3e];
    if(id<1||id>9||party.includes(id))fail('format');
    party.push(id);
  }
  const level=data[0x6a];
  if(!party.includes(1)||level<1||level>99||u16(0x14c2)>=60||u16(0x14c4)>=60)fail('format');
  // EBOOT +BA9B0 checks demon IDs 1..142, including scripted credits
  // (+DD1F0). Bit 143 records the Avatar award, independent of inventory.
  const credits=data.subarray(0x15f4,0x1606);
  return {
    profile:await profileTag(data),stock:rewardStock(u16),
    spellCards:Array.from({length:142},(_,i)=>hasBit(credits,i+1)),
    avatarAwarded:hasBit(credits,143),
    flags:data.slice(0x14d4,0x1554),
    pickups:data.slice(0x1554,0x15d4),
    // +1474 identifies a room only in mode 3. +14B4/+14B6 are the
    // previous dungeon and floor and can remain stale after town entry.
    event:u32(0x1470)===3?u32(0x1474):null,
    dungeon:u16(0x14b4),floor:u16(0x14b6),party,level,money:u32(0x1008),coins:u32(0x100c),moon:data[0x16a0],
    seconds:clock(0x14c0),elapsedRtcSeconds:u32(0x451c),
    towerSeconds:clock(0x14c8),towerRunning:!!data[0x14d0],
  };
}
