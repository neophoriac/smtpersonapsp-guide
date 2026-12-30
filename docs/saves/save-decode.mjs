import {battleSnapshot} from '../psp/takeda-slot.mjs';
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

// A hash of the protagonist's last and first name fields. A match between
// imports is a continuity hint, never a unique playthrough ID.
async function profileTag(data){
  if(!globalThis.crypto?.subtle)return null;
  const identity=new Uint8Array(48);
  identity.set(data.subarray(0x1420,0x1440));
  identity.set(data.subarray(0x1448,0x1458),32);
  const hash=await crypto.subtle.digest('SHA-256',identity);
  return Array.from(new Uint8Array(hash,0,16),n=>n.toString(16).padStart(2,'0')).join('');
}

function bagCounts(u16){
  const counts=new Map();
  for(let i=0;i<387;i++){
    const word=u16(0x1010+i*2),id=word&511;
    if(id)counts.set(id,word>>>9);
  }
  return counts;
}

// Current hand, not the lifetime card credits. Keep only the IDs and
// quantities used by the calculator, before adding any equipped gear.
function fusionInventory(data,bag){
  const cards=Array.from(data.subarray(0x1410,0x141c)).filter(Boolean);
  const stock=Array.from({length:32},(_,i)=>data[0x298+i*100]);
  const slots=Array.from(data.subarray(0xf08,0xf18)).filter(i=>i!==0xff);
  if(cards.some(id=>id>142)||stock.some(id=>id>100)||slots.some(i=>i>=32))return;
  const items=Object.fromEntries([...bag].filter(([id,count])=>count&&
    (id<=104||(id>=123&&id<=382)||id===385||id===386)));
  return {cards,stock:stock.filter(Boolean),room:slots.map(i=>stock[i]).filter(Boolean),items};
}

// Only retain three reward counts and positive evidence for the reward tracker.
// Both jackpots can grow from EXP when event 12C is active. The game also
// writes the EXP snapshot at +145C on that path. Reject either signal, pool
// caps and large/debug increments. An unchanged or reset pool says nothing.
function casinoProof(u32,flag){
  const poker=u32(0x1460),blackjack=u32(0x1464);
  const clean=!flag(0x12c)&&u32(0x145c)===0&&
    poker>=1000000&&poker<=99999999&&blackjack>=300000&&blackjack<=999999;
  return {
    poker:clean&&poker>1000000&&poker<2000000,
    blackjack:clean&&blackjack>300000&&blackjack<999999,
  };
}

function inventoryProof(bag,members,stored,flag,chest){
  const counts=new Map(bag);
  const stock={108:counts.get(108)||0,383:counts.get(383)||0,384:counts.get(384)||0};
  for(const member of members)for(const id of member.equipment)counts.set(id,(counts.get(id)||0)+1);
  const held=ids=>ids.some(id=>counts.get(id)>0);
  const sebec=flag(0x22),snow=flag(0x21);
  // Opening items can survive either route. The Black Market is SEBEC-only.
  const code=held([30,32,322,338,354,370])||sebec&&held([33]);
  // Seven totems come only from the prize counter. Their fused Personas
  // still establish the exchange after the totem is spent. Succubus and
  // Seioubo also leave unique Rank 8 items after release.
  const fromPrize=p=>p&&[22,32,36,42,68,78,80].includes(p.id);
  const prize=held([188,200,202,238,248])||
    sebec&&held([183,194,203,207,208,218,239,241,254,255,321,337,353])||
    (sebec||snow)&&(held([125,139,142,150,153,154,161,221,333])||
      stored.some(fromPrize)||members.some(m=>m.personas.some(fromPrize)));
  // The Snow Queen route has only one other Phurba Dagger, in chest 313.
  // The gift still needs Nanjo's own offer flags in rewardState.
  const dagger=snow&&(counts.get(170)||0)>Number(chest(313));
  return {stock,code,prize,dagger};
}

export const hasBit=(bits,n)=>!!(bits?.[n>>>3]&(1<<(n&7)));

// ULUS10432 automaps use 24 × 24 cells, MSB first. Entering a room fills
// its entire rectangle. Adjacent hallway cells alone cannot prove a scene.
function progressProof(data,flag,chest,event){
  const explored=(base,floor=0,count=1)=>data.subarray(base+72*floor,base+72*(floor+count)).some(Boolean);
  const tile=(base,floor,x,y)=>!!(data[base+72*floor+y*3+(x>>>3)]&(0x80>>>(x&7)));
  function room(base,floor,x,y,w,h){
    for(let i=x;i<x+w;i++)for(let j=y;j<y+h;j++)if(!tile(base,floor,i,j))return false;
    return true;
  }
  const school=0x16a4,hospital=0x180c,ruins=0x2154,peak=0x327c,nemesis=0x3864;
  // Two rooms share their map cells with different scenes on the return visit.
  const first=!flag(0x1a)&&!flag(0x21)&&!flag(0x22);
  // FC can also come from rooms 39 and 684 after returning to school.
  // In the opening only the four warnings in passageway 512 set it.
  const hanya=first&&!flag(0x20)&&!flag(0x33)&&flag(0xfc)&&
    (room(school,0,22,15,2,2)||room(school,3,22,0,2,2));
  const up=flag(0x142)&&explored(0x3dbc);
  // The 9F transporter can also bring the party back down from the castle.
  const down=up&&flag(0x95)&&!flag(0xac)&&!explored(0x3edc)&&[260,779].includes(event);
  // A timed door jumps straight to Nemesis. Require its footprint, the win
  // and a consistent ascent. Late responses alone never count as shortcuts.
  const warp=flag(0x92)&&!flag(0x153)&&room(nemesis,4,13,11,2,3)&&
    !explored(nemesis,6)&&![297,298,299,300].some(chest);
  const five=warp&&!flag(0x152)&&!explored(nemesis,5);
  const six=warp&&flag(0x152)&&room(nemesis,5,7,6,2,3);
  const proof={
    hanya,homeEc:room(school,1,0,10,2,4),lunch:room(school,2,3,1,4,2),
    exam:room(hospital,0,7,4,3,2),nurses:room(hospital,1,1,1,3,2),
    play:first&&room(school,3,12,17,2,2),cram:first&&room(school,2,11,14,4,2),
    tartarus:tile(0x3c9c,0,21,20),up,down,five,six,
    // Species 152 is the last ordinary battle credit, separate from spell cards.
    alice:!!(data[0x15e7]&1),
    // Probe the specific cell beyond each seal, never the unlock alone.
    peak:explored(peak,0,12),hypnos:tile(peak,1,5,9),nemesis:tile(peak,3,11,9),
    thanatos:tile(peak,5,11,10),summit:tile(peak,7,11,10),
    // B8 has two exits from the seal tile. Either is beyond the lock.
    door:flag(0x4b)&&explored(ruins,4),
    depth:flag(0x4b)&&(tile(ruins,4,11,20)||tile(ruins,4,10,21)),
    ruinsCenter:tile(ruins,0,11,11)
  };
  const gates=[[7,3,12],[8,13,4],[9,15,9],[10,8,14],[11,12,13],
    [11,11,8],[11,9,7],[11,9,5],[11,9,3]];
  gates.forEach(([floor,x,y],i)=>{proof['gate'+(1225+i)]=tile(peak,floor,x,y);});
  return proof;
}

// Names are big-endian glyph codes, ended by 0 or 0xFFFF. Glyphs 207-249 are
// digits, punctuation and capitals; 257-282 are lower case.
const PUNCTUATION={3:',',4:'.',8:'?',9:'!',38:"'",60:'-',85:'&'};
function glyphText(data,at,count){
  let text='';
  for(let i=0;i<count;i++){
    const code=data[at+2*i]<<8|data[at+2*i+1];
    if(code===0||code===0xffff)break;
    text+=code>=207&&code<=249?String.fromCharCode(code-159):code>=257&&code<=282?String.fromCharCode(code-160):PUNCTUATION[code]??'�';
  }
  return text;
}

// One 100-byte Persona record from the stock of 32 at +280. Its owner byte
// (+60) must name the member. Names come from the EBOOT tables at build time.
function persona(data,view,index,owner){
  if(index>=32)return null;
  // The game tests just the ID byte. A cleared row can still have rank data.
  const at=0x280+index*0x64,id=data[at+0x18];
  const level=data[at+0x45],arcana=data[at+0x46],rank=data[at+0x4d];
  if(data[at+0x60]!==owner||id<1||id>100||level<1||level>99||arcana<1||arcana>22||rank<1||rank>8)return null;
  const skills=list=>Array.from(list).filter(n=>n>0&&n<245);
  const learned=skills(data.subarray(at+0x4e,at+0x55));
  const fits=view.getUint32(at+0xc,true);
  return {
    id,level,arcana,rank,stats:Array.from(data.subarray(at+0x47,at+0x4c)),
    skills:learned,
    ...(data[at+0x5b]&&{inherited:data[at+0x5b]}),
    ...(data[at+0x5c]&&{potential:data[at+0x5c]}),
    // The full skill list copied from the Persona table; any still missing is unlearned.
    pending:skills(data.subarray(at+0x55,at+0x5c)).filter(n=>!learned.includes(n)),
    // Rank points: total, earned since the current rank, still needed for the next
    // (negative past rank 8).
    points:[view.getInt32(at,true),view.getInt32(at+4,true),view.getInt32(at+8,true)],
    // The Persona's own magic attack and defense. Equipping copies them to the member (EBOOT +C9A0C).
    magic:[view.getUint16(at+0x10,true),view.getUint16(at+0x12,true)],
    spCost:data[at+0x44], // Taken from SP for every skill (EBOOT +37ADC).
    resist:data[at+0x4c], // Resistance set; the equipping member's +7C.
    // Affinity with characters 1-9: 0 cannot use it, 1 low, 2 medium, 3 high.
    affinity:Array.from({length:9},(_,i)=>fits>>>2*i&3),
  };
}

// Release clears the species byte. A departed member can also leave a
// populated row. Match fixed fields only, never rank growth or inheritance.
// The session keeps identified species and discards these transient keys.
function stockTraces(data,party){
  const traces=[];
  for(let at=0x280;at<0xf00;at+=100){
    const id=data[at+0x18],rank=data[at+0x4d],owner=data[at+0x60];
    if(rank<1||rank>8||id>100)continue;
    if(id&&(owner<1||owner>9||party.includes(owner)))continue;
    const fixed=[...data.subarray(at+0x1c,at+0x30),data[at+0x45],data[at+0x46],data[at+0x4c],
      ...data.subarray(at+0x55,at+0x5b)];
    traces.push([id,fixed.map(b=>b.toString(16).padStart(2,'0')).join('')]);
  }
  return traces;
}

// The 128-byte member record of a party slot.
function member(data,view,at,id){
  const u16=i=>view.getUint16(at+i,true),u32=i=>view.getUint32(at+i,true);
  const personas=Array.from(data.subarray(at+0x78,at+0x7b),i=>i===0xff?null:persona(data,view,i,id));
  const equipped=data[at+0x76];
  return {
    id,name:glyphText(data,at+0x40,16),level:data[at+0x6a],hp:[u32(0),u32(4)],sp:[u32(8),u32(12)],
    exp:u32(0x10),next:u32(0x18),levelExp:u32(0x14),
    // A second level that grows with its own EXP on the same curve. It caps
    // which Personas the member can take on (EBOOT status screen +32AE0).
    personaLevel:data[at+0x75],personaExp:u32(0x1c),
    resist:data[at+0x7c], // The equipped Persona's resistance set (its +4C).
    ...(data[at+0x68]&&{ailment:[data[at+0x68],data[at+0x69]]}),
    ...(data[at+0x7e]&&{personaDisabled:true}),
    // Melee, gun, shells, head, body, arms and legs item IDs; 0 is empty.
    equipment:Array.from({length:7},(_,i)=>u16(0x20+i*2)),
    // Weapon attack and hit, gun attack and hit, defense, evasion, magic attack and magic defense.
    combat:Array.from({length:8},(_,i)=>u16(0x2e+i*2)),
    // St, Vi, Dx, Ag, Lu as used in battle, then the member's own values.
    stats:Array.from(data.subarray(at+0x6b,at+0x70)),base:Array.from(data.subarray(at+0x70,at+0x75)),
    personas,equipped:equipped<3&&personas[equipped]?equipped:null,
  };
}

// The game builds battle actors in lineup order (+67A50), then uses the
// grid cell as an actor index (+72050). Keep gaps until both the grid and
// Auto have been matched to the same members as the Party page.
function battleFormations(data){
  const lineup=[];
  for(let i=0;i<5;i++)if(data[0xf00+i]!==0xff)lineup.push(i);
  const auto=lineup.map(i=>data[0x1640+i]<4?data[0x1640+i]:null);
  const active=data[0xf07];
  // Only the first four grids are player presets. Positions count from the
  // front left, row by row. An early save can have no placements at all.
  const grids=Array.from({length:4},(_,i)=>{
    const start=0xf18+25*i,cells=data.subarray(start,start+25);
    if(cells.some(n=>n!==0xff&&(n>=5||cells.indexOf(n)!==cells.lastIndexOf(n))))return null;
    return lineup.map(n=>cells.indexOf(n));
  });
  return {active:active<4?active:null,grids,auto};
}

// Each bank is independent. Never interpret a room object as a story flag.
export async function decodePersonaSave(bytes){
  const {data,view}=await payload(bytes,SLOT_LENGTH);
  const u16=i=>view.getUint16(i,true);
  const u32=i=>view.getUint32(i,true);
  const clock=i=>u16(i)*3600+u16(i+2)*60+u16(i+4);
  // Check native record links before using any data.
  const party=[],members=[];
  for(const slot of data.subarray(0xf00,0xf05)){
    if(slot===0xff)continue;
    if(slot>=5)fail('format');
    const id=data[slot*0x80+0x3e];
    if(id<1||id>9||party.includes(id))fail('format');
    party.push(id);
    members.push(member(data,view,slot*0x80,id));
  }
  const level=data[0x6a];
  if(!party.includes(1)||level<1||level>99||u16(0x14c2)>=60||u16(0x14c4)>=60)fail('format');
  // EBOOT +BA9B0 checks demon IDs 1..142, including scripted credits
  // (+DD1F0). Bit 143 records the Avatar award, independent of inventory.
  const credits=data.subarray(0x15f4,0x1606);
  const flags=data.slice(0x14d4,0x1554),pickups=data.slice(0x1554,0x15d4);
  const flag=n=>hasBit(flags,n),chest=n=>hasBit(pickups,n);
  const event=u32(0x1470)===3?u32(0x1474):null;
  const bag=bagCounts(u16);
  const fusion=fusionInventory(data,bag);
  // Defeat and contact both contribute to battle knowledge. The card-credit
  // bank is independent, and only includes the first 142 species.
  const knowledge=data.subarray(0x15d4,0x15f4);
  // Only live references count. A departed member can leave a stock row
  // behind, and owner FF alone does not establish Velvet Room storage.
  const storedPersonas=[...new Set(data.subarray(0xf08,0xf18))]
    .map(i=>persona(data,view,i,0xff)).filter(Boolean);
  const {stock,...items}=inventoryProof(bag,members,storedPersonas,flag,chest);
  return {
    battleInput:battleSnapshot(data),fusion,formations:battleFormations(data),
    ...(u32(0x4498)<=2&&{difficulty:u32(0x4498)}),
    // Keep only the numbered slot's automap range. One 24-bit row per
    // three bytes, with the leftmost square in the most significant bit.
    exploration:btoa(String.fromCharCode(...data.subarray(0x16a4,0x4044))),
    storedPersonas,stockTraces:stockTraces(data,party),
    inventory:Object.fromEntries([...bag].filter(([id,count])=>id<=386&&count)),
    encounters:Array.from({length:152},(_,i)=>hasBit(knowledge,i+1)),
    profile:await profileTag(data),stock,evidence:{...items,...casinoProof(u32,flag),...progressProof(data,flag,chest,event)},
    // Last name, first name and nickname. Dialogue codes FF0F, FF07 and FF08 print them
    // (EBOOT +DFC10, +E0148, +E01A8).
    names:{first:glyphText(data,0x1430,8),last:glyphText(data,0x1420,8),nickname:glyphText(data,0x1448,8)},
    spellCards:Array.from({length:142},(_,i)=>hasBit(credits,i+1)),
    avatarAwarded:hasBit(credits,143),
    flags,pickups,
    // +1474 identifies a room only in mode 3. +14B4/+14B6 are the
    // previous dungeon and floor and can remain stale after town entry.
    event,
    dungeon:u16(0x14b4),floor:u16(0x14b6),party,members,level,money:u32(0x1008),coins:u32(0x100c),moon:data[0x16a0],
    seconds:clock(0x14c0),elapsedRtcSeconds:u32(0x451c),
    towerSeconds:clock(0x14c8),towerRunning:!!data[0x14d0],
  };
}
