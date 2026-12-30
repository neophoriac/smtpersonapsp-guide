import {battleBytes,checkParty} from './takeda-slot.mjs';

// Tabs describe enemies. The PSP starts a whole encounter, including later phases.
// Preserve enemy slot order, including repeated enemies and the seventh
// slot for Thanatos. Reserve later forms until the game activates them.
const lineups=new Map([
  [8,[177]],[9,[163]],[10,[182]],[11,[183]],[12,[178]],
  [13,[168]],[14,[153]],[15,[193]],[16,[169]],[17,[180]],[18,[180]],
  [19,[164]],[20,[166]],[21,[165]],[22,[167]],
  [23,[157]],[24,[159]],[25,[161]],[26,[158]],[27,[160]],[28,[162]],
  [29,[189,190,189,190,189,190,154]],[30,[191,192,191,192,191,192,155]],
  [31,[179]],[32,[172]],[33,[175]],[34,[170]],[353,[152]],
  [360,[197,198,199]],[361,[200,201,202]],[362,[203,204,205]],
  [363,[206,207,208]],[364,[209,210,211]],[365,[212,213,214]],[366,[215,216]],
  [367,[217,218,218,218]],[368,[219,220,220,220]],
  [369,[221,221,221,221,221]],[370,[222,222,222,222,222]],
  [371,[223,224,224,224]],[372,[225,223,223,223]],
  [373,[226,226,226,226,226]],[374,[227,228,228,229,229,229]],
  [375,[230,231]],[376,[232,233]],[377,[234,234,234,234,234,234]],
  [378,[235,236,237]],[379,[238,239,240]],
  [380,[241,242]],[381,[243,244]],[382,[245,246]],[383,[247,248]],
  [384,[249,250]],[385,[251,252]],[386,[253,253,253]],[387,[254,254]]
]);
const encounters=new Map([[185,15],[187,29],[188,30],[173,32],[174,32],[171,34]]);
for(const [number,ids] of lineups)for(const id of ids)if(!encounters.has(id))encounters.set(id,number);
export const encounterFor=id=>encounters.get(id);
export const enemySlots=number=>lineups.get(number)?.slice();
const pairs=[367,369,371,373,375,378,380,382,384,386];
export function nextStage(n){
  return n===16?34:pairs.includes(n)?n+1:null;
}
// God Kandori opens a new menu in the same encounter. Pandora and
// Devil’s Peak start a new encounter with a different enemy lineup.
export const secondBattle=n=>n===15?15:nextStage(n);
export const phaseKind=n=>n===15||n===34?'form':'wave';
export function firstStage(n){
  return n===34?16:pairs.includes(n-1)?n-1:n;
}
export function wavesFor(id){
  const n=encounterFor(id),first=pairs.find(x=>n===x||n===x+1);
  return first?[first,first+1]:[];
}
export function otherRoute(n,route){
  if(n===353)return false;
  const sebec=n<=16||n===34||(n>=360&&n<=366);
  return route===(sebec?'snow':'sebec');
}
// Guided battles reopen the native menus each turn. Healers can keep a
// battle going for minutes after only one party member remains. The loop
// accumulates unsigned instruction deltas in a JS number across wraps.
const extendedBudget=9600000000;
export const battleBudget=(encounter,guided=false)=>guided?extendedBudget:nextStage(encounter)?4000000000:2400000000;
export function battleOptions(encounter,base,guided=false,focus=false,byRound=false){
  const chain=encounter===15;
  // Guided and manual orders reopen the menu every round. Both stages
  // share one clock and instruction budget, including the transition.
  const extended=guided||byRound&&!!nextStage(encounter);
  const limit=extended?(focus?420000:320000):120000;
  const budget=extended?(focus?14000000000:extendedBudget):battleBudget(encounter,guided);
  return {...base,encounter,nextStage:nextStage(encounter),firstWaveKinds:new Set(lineups.get(encounter)).size,firstTurn:0,limit,budget,
    thanatosBody:encounter===29||encounter===30,kandoriChain:chain,
    // These two waits only play the fade between Kandori's forms.
    skip:chain?[...base.skip,0x71d74,0x71e00]:base.skip,
    openerLimit:encounter===17||encounter===18?1:0};
}

const stale='Refresh your numbered save in the Save tracker to update the party and difficulty.';
export function prepareAuto(id,save,requested=encounterFor(id)){
  if(!requested||(requested!==encounterFor(id)&&!wavesFor(id).includes(requested)))return {error:'This encounter has no Auto test yet.'};
  if(!save?.members?.length)return {error:'Import a numbered save in the Save tracker.'};
  const {members,formations,difficulty}=save;
  const has=n=>members.some(m=>m.id===n);
  if(id===180&&(!has(7)||!has(8)))return {error:'Kenta’s scene needs Ayase and Yukino. Choose a Snow Queen save with both of them.'};
  if(id===180&&!has(4)&&!has(6))return {error:'Choose a save from after Nanjo or Elly joins at the Ice Castle.'};
  const encounter=id===180&&!has(3)?18:requested;
  const indices=id===182?[1,2].map(n=>members.findIndex(m=>m.id===n)):
    members.flatMap((m,i)=>id===153&&m.id===2?[]:[i]);
  if(!indices.length)return {error:'Maki sits out this fight. Choose a save with other party members.'};
  if(indices.includes(-1))return {error:'This fight requires the protagonist and Maki. Load a save with both of them.'};
  const party=indices.map(i=>members[i]);
  const cells=indices.map(i=>formations?.grids?.[formations.active]?.[i]);
  const bytes=battleBytes(save.battleInput);
  const why=checkParty(party,cells,bytes);
  if(why)return {error:why};
  const lineup=[0,1,2,3,4].filter(i=>bytes[0xf00+i]!==255);
  if(difficulty>2||difficulty!==new DataView(bytes.buffer).getUint32(0x4498,true)||
    lineup.length!==members.length||lineup.some((i,j)=>{
      const slot=bytes[0xf00+i];
      return slot>=5||bytes[slot*128+62]!==members[j].id;
    }))return {error:stale};
  if(id===182||indices.length!==members.length){
    // Keep each fighter’s own formation squares and orders. The snapshot stays intact.
    const keep=indices.map(i=>lineup[i]);
    const records=keep.map(i=>bytes[0xf00+i]),orders=keep.map(i=>bytes[0x1640+i]);
    bytes.fill(255,0xf00,0xf05);
    bytes.set(records,0xf00);
    bytes.set(orders,0x1640);
    for(let i=0xf18;i<0xf18+100;i++)bytes[i]=keep.indexOf(bytes[i]);
  }
  return {encounter,start:lineups.get(encounter)[0],bytes,party,cells};
}
// The US game reverses columns and rows through the deepest occupied row.
// On a legal formation (someone in front), applying it twice restores the grid.
export function battleGrid(cells,firstTurn){
  if(firstTurn!==2)return cells;
  const end=5*Math.floor(Math.max(0,...cells)/5)+4;
  return cells.map(c=>c>=0?end-c:c);
}
