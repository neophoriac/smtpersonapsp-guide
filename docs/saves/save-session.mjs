import {decodePersonaSave,decodeSystemSave,isSlotSaveSize,isSystemSaveSize,hasBit} from './save-decode.mjs';
import {continuingAnswers,continuesRun,rewardState} from '../tracker/checklists/reward-state.mjs';
import {continuingMarks} from '../tracker/checklists/collection-state.mjs';
import {carryEvidence} from './save-evidence.mjs';
import {withHistory,validHistory} from './save-history.mjs';
import {pickFolder,folderFromDrop,folderType} from './save-source.mjs';
import {createSaveWatch} from './save-watch.mjs';
import {restoreCloud} from './cloud/cloud-source.mjs';

export {hasBit};
// Only the two commitment events can establish the route. An opening save
// or a conflicting pair must never borrow a choice from the system profile.
export function committedRoute(data){
  const sebec=hasBit(data?.flags,0x22),snow=hasBit(data?.flags,0x21);
  return sebec===snow?null:sebec?'sebec':'snow';
}
export const recordedPoint=(save,p)=>hasBit(save?.flags,p.flag)||
  (p.alternateFlag!=null&&hasBit(save?.flags,p.alternateFlag));
export function checkpoint(data,points){
  if(!data)return null;
  const routes=['sebec','snow'].filter(k=>hasBit(data.flags,points.find(p=>p.route===k).flag));
  if(routes.length>1)return null;
  const route=routes[0]||'opening';
  return points.findLast(p=>p.route===route&&recordedPoint(data,p))||null;
}
const slotKey='persona:ulus10432:tracker:v1';
const emptySlot=()=>({data:null,manual:null,follow:false,readAt:0,slot:'',answers:{},marks:{},retained:{}});
const emptySystem=()=>({data:null,follow:false,readAt:0,slot:''});
const booleans=(list,count)=>Array.isArray(list)&&list.length===count&&list.every(v=>typeof v==='boolean');

const numbers=(list,count)=>Array.isArray(list)&&list.length===count&&list.every(Number.isInteger);
const text=v=>typeof v==='string'&&v.length<=16;
// Fields added after a snapshot was stored are optional; the Party page then asks for a new read.
const optional=(value,valid)=>value===undefined||valid(value);
const validPersona=p=>p===null||(!!p&&[p.id,p.level,p.arcana,p.rank].every(Number.isInteger)&&
  numbers(p.stats,5)&&[p.skills,p.pending].every(l=>numbers(l,l?.length))&&
  optional(p.points,v=>numbers(v,3))&&optional(p.magic,v=>numbers(v,2))&&optional(p.affinity,v=>numbers(v,9))&&
  [p.spCost,p.resist,p.inherited,p.potential].every(v=>optional(v,Number.isInteger)));
const validMembers=(members,party)=>members===undefined||(Array.isArray(members)&&members.length===party.length&&
  members.every((m,i)=>m?.id===party[i]&&[m.level,m.exp,m.next].every(Number.isInteger)&&numbers(m.hp,2)&&numbers(m.sp,2)&&
    numbers(m.equipment,7)&&numbers(m.combat,8)&&numbers(m.stats,5)&&numbers(m.base,5)&&
    Array.isArray(m.personas)&&m.personas.length===3&&m.personas.every(validPersona)&&
    (m.equipped===null||(Number.isInteger(m.equipped)&&!!m.personas[m.equipped]))&&
      optional(m.name,text)&&
      optional(m.ailment,v=>numbers(v,2)&&v[0]>=1&&v[0]<=23&&v[1]>=0&&v[1]<=2)&&
      optional(m.personaDisabled,v=>typeof v==='boolean')&&
      [m.levelExp,m.personaLevel,m.personaExp,m.resist].every(v=>optional(v,Number.isInteger))));
const validNames=names=>names===undefined||(!!names&&[names.first,names.last,names.nickname].every(text));
const commandOrPreset=n=>n===null||(Number.isInteger(n)&&n>=0&&n<4);
const validFormations=(f,count)=>f&&commandOrPreset(f.active)&&
  Array.isArray(f.auto)&&f.auto.length===count&&f.auto.every(commandOrPreset)&&
  Array.isArray(f.grids)&&f.grids.length===4&&f.grids.every(grid=>grid===null||
    (numbers(grid,count)&&grid.every((pos,i)=>pos===-1||(pos>=0&&pos<25&&grid.indexOf(pos)===i))));
function validSlot({flags,pickups,party,members,names,spellCards,avatarAwarded,evidence,encounters,inventory,storedPersonas,history,formations,difficulty}){
  return [flags,pickups].every(a=>Array.isArray(a)&&a.length===128&&a.every(Number.isInteger))&&
    Array.isArray(party)&&party.includes(1)&&party.every(i=>Number.isInteger(i)&&i>=1&&i<=9)&&
    validMembers(members,party)&&validNames(names)&&optional(formations,f=>validFormations(f,party.length))&&
    optional(difficulty,v=>[0,1,2].includes(v))&&
    optional(history,validHistory)&&optional(encounters,v=>booleans(v,152))&&
    optional(inventory,v=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&
      Object.entries(v).every(([id,n])=>Number.isInteger(+id)&&+id>=1&&+id<=386&&Number.isInteger(n)&&n>0&&n<=127))&&
    optional(storedPersonas,v=>Array.isArray(v)&&v.length<=16&&v.every(p=>p&&validPersona(p)&&p.id>=1&&p.id<=100))&&
    optional(evidence,v=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&Object.values(v).every(b=>typeof b==='boolean'))&&
    (spellCards===undefined||(booleans(spellCards,142)&&typeof avatarAwarded==='boolean'));
}
// Read the active numbered slot in a separate page without starting a second
// folder/cloud watcher. Never combine inventory across retained routes.
export function observeTrackedSlot(onChange,signal){
  function read(){
    let entry;
    try{entry=JSON.parse(localStorage.getItem(slotKey));}
    catch{onChange(null,'storage');return;}
    onChange(entry?.data&&validSlot(entry.data)?entry:null);
  }
  window.addEventListener('storage',e=>{
    if(e.key===slotKey||e.key===null)read();
  },{signal});
  window.addEventListener('pageshow',read,{signal});
  read();
}
const progressOnly=({data,answers,marks})=>({data,answers:answers||{},marks:marks||{}});
function recoveredSlot(entry,points){
  if(entry.manual&&!points.some(p=>p.id===entry.manual))return emptySlot();
  if(entry.data&&!validSlot(entry.data))return emptySlot();
  const retained={};
  for(const key of ['sebec','snow']){
    const run=entry.retained?.[key];
    if(run?.data&&validSlot(run.data)&&committedRoute(run.data)===key&&key!==committedRoute(entry.data)){
      retained[key]=progressOnly(run);
    }
  }
  return {...emptySlot(),...entry,answers:entry.answers||{},marks:entry.marks||{},retained};
}
function recoveredSystem({data,slot,readAt,follow,cloudRef}){
  if(!data&&cloudRef)return {...emptySystem(),cloudRef,follow:!!follow};
  if(!booleans(data?.movies,42)||!data.movies[0]||!booleans(data.routes,2))return emptySystem();
  return {data:{movies:data.movies,routes:data.routes},slot,readAt,follow:!!follow,cloudRef};
}
// WebKit can briefly lose a newly selected File. Retry that same handle
// only. A stale selection never replaces the latest watch (save-watch.mjs).
async function readBytes(file){
  for(const ms of [35,90]){
    try{return await file.arrayBuffer();}
    catch(error){
      if(error?.name!=='NotFoundError'||typeof File==='undefined'||!(file instanceof File))throw error;
      await new Promise(resolve=>setTimeout(resolve,ms));
    }
  }
  return file.arrayBuffer();
}
async function decodeSlot(file){
  if(!isSlotSaveSize(file.size))throw {code:'format'};
  const decoded=await decodePersonaSave(await readBytes(file));
  return {...decoded,flags:Array.from(decoded.flags),pickups:Array.from(decoded.pickups)};
}
async function decodeSystem(file){
  if(!isSystemSaveSize(file.size))throw {code:'format'};
  return decodeSystemSave(await readBytes(file));
}

// Files are ordered newest first, with lower slot numbers breaking ties.
// The first readable slot owns the story even if it is before the fork.
// Only a positive route flag can fill either of the two progress snapshots.
async function readRouteFiles(files,current){
  const groups={};
  let latest,failure;
  for(const {file,slot,revision} of files){
    if(!current())return;
    let data;
    try{data=await decodeSlot(file);}
    catch(error){
      // The newest cloud slot may still be uploading. Retry that revision
      // without silently rewinding the active story to an older save.
      if(revision&&!latest&&error?.code==='format')throw {code:'stale'};
      if(error?.name==='NotAllowedError'||error?.name==='SecurityError')throw {code:'denied'};
      // Skip a malformed payload, but retry a transient I/O failure rather
      // than recording an older file as the winner for unchanged metadata.
      if(error?.code!=='format')throw error;
      failure??=error;
      continue;
    }
    latest??={slot,data};
    const route=committedRoute(data);
    if(!route||groups[route])continue;
    groups[route]={slot,data};
    if(groups.sebec&&groups.snow)break;
  }
  if(!latest)throw failure||{code:'unavailable'};
  return {...latest,groups};
}

function nextProgress(rewards,prior,data){
  const previous=continuesRun(prior.data,data)?prior.data:null;
  data=withHistory(data,previous);
  if(previous)data.evidence=carryEvidence(previous,data);
  return {data,answers:continuingAnswers(rewards,prior.data,data,prior.answers),
    marks:continuingMarks(rewards,prior,data)};
}

// Numbered saves own checkpoints and collection edits. SYSI is shared across
// playthroughs and must never reset a run, change routes or supply story flags.
export function createSaveSession(points,signal,notify,rewards=[],bothRoutes=()=>false){
  const slot=createSaveWatch({
    role:'slot',key:slotKey,signal,notify:emit,
    empty:emptySlot,recover:entry=>recoveredSlot(entry,points),decode:decodeSlot,
    groupReader:source=>folderType(source.name)==='both'&&bothRoutes()?readRouteFiles:null,
    commit(state,data,groups){
      const before=committedRoute(state.data),after=committedRoute(data);
      // Retain at most one snapshot per *other* route, never its folder
      // handle or any raw bytes. Corrections follow the same run checks
      // as an ordinary import, including when returning from another route.
      const retained={...state.retained};
      if(before&&before!==after)retained[before]=progressOnly(state);
      const returning=after&&retained[after];
      const prior=returning&&(before||continuesRun(returning.data,data))?returning:state;
      if(after)delete retained[after];
      // One atomic commit. Apply each route's edits only to its own
      // continuation. A missing file leaves the last snapshot intact.
      const routeSlots=groups?{}:null;
      for(const [route,match] of Object.entries(groups||{})){
        routeSlots[route]=match.slot;
        if(route!==after)retained[route]=nextProgress(rewards,retained[route]||emptySlot(),match.data);
      }
      return {...nextProgress(rewards,prior,data),manual:null,retained,routeSlots};
    }
  });
  const system=createSaveWatch({
    role:'system',key:'persona:ulus10432:system:v1',signal,notify:emit,
    empty:emptySystem,recover:recoveredSystem,decode:decodeSystem,commit:(_,data)=>({data})
  });
  function snapshot(){
    const state=slot.snapshot();
    const saved=checkpoint(state.data,points);
    const chosen=state.manual===null?saved:points.find(p=>p.id===state.manual);
    return {...state,saved,chosen,system:system.snapshot()};
  }
  let cloud;
  function emit(reason){
    if(signal.aborted)return;
    const view=snapshot();
    if(cloud&&view.source!==cloud&&view.system.source!==cloud&&reason!=='restore'){
      if(reason==='storage')cloud.release();
      else cloud.close();
      cloud=null;
    }
    notify(view,reason);
  }
  async function start(){
    emit();
    const currentSlot=slot.pending(),currentSystem=system.pending();
    const refs=[slot.snapshot().cloudRef,system.snapshot().cloudRef].filter(Boolean);
    const restored=await restoreCloud(refs);
    if(!currentSlot()||!currentSystem())return;
    cloud=restored;
    restored?.remember();
    const reads=[slot.start(restored),system.start(restored)];
    if(restored)emit('restore');
    await Promise.all(reads);
    if(restored&&cloud===restored)emit('storage');
  }
  async function connectCloud(next,rememberWebDAV){
    // Test the new folder before detaching either existing save source.
    const currentSlot=slot.pending(),currentSystem=system.pending();
    let numbered,profile;
    try{numbered=await next.files('slot');}catch(e){if(e.code!=='empty')throw e;}
    try{profile=await next.files('system');}catch(e){if(e.code!=='empty')throw e;}
    if(!numbered&&!profile)throw {code:'missing'};
    if(numbered)await decodeSlot(numbered[0].file);
    else await decodeSystem(profile[0].file);
    next.signal.throwIfAborted();
    if(!currentSlot()||!currentSystem())throw {code:'cancelled'};
    if(rememberWebDAV){
      await next.saveWebDAV(rememberWebDAV);
      next.signal.throwIfAborted();
      if(!currentSlot()||!currentSystem())throw {code:'cancelled'};
    }
    cloud?.close();
    cloud=next;
    cloud.remember();
    slot.attachRemote(next);system.attachRemote(next);
    emit();
    await Promise.all([slot.read('poll'),system.read('poll')]);
  }
  function disconnectCloud(){
    if(!cloud)return;
    for(const watch of [slot,system])if(watch.snapshot().source===cloud)watch.attachRemote(null);
    emit();
  }
  // Two numbered files selected in one operation must commit in order.
  // A later explicit import or clear supersedes the rest of that batch.
  const fileWatch=(file,target)=>target==='system'||(target==='auto'&&isSystemSaveSize(file.size))?system:slot;
  async function importFiles(files,target='auto'){
    const ordered=Array.from(files);
    await Promise.all([slot,system].map(async watch=>{
      for(const file of ordered){
        if(signal.aborted)return;
        if(fileWatch(file,target)!==watch)continue;
        const reading=watch.read('file',file);
        const current=watch.pending();
        await reading;
        if(!current())return;
      }
    }));
  }
  async function read(kind,input,target='auto'){
    if(signal.aborted)return;
    const watch=kind==='file'?fileWatch(input,target):target==='system'?system:slot;
    if(kind!=='pick'&&kind!=='drop')return watch.read(kind,input);
    const slotCurrent=slot.pending(),systemCurrent=system.pending();
    let next;
    try{
      next=kind==='pick'?await pickFolder(target):await folderFromDrop(input,target);
    }catch(error){
      if((watch===system?systemCurrent:slotCurrent)())watch.failedPicker(error);
      return;
    }
    const role=target==='auto'?folderType(next.name):target;
    // A normal SAVEDATA selection can contain both files. A missing SYSI
    // should not turn a valid numbered save into a failed import.
    const previousCloud=cloud;
    const reads=[];
    if(role!=='system'&&slotCurrent())reads.push(slot.read('folder',next));
    if(role!=='slot'&&systemCurrent())reads.push(system.read('folder',next,role==='both'));
    await Promise.all(reads);
    // A replacement SAVEDATA folder can lack one role. Keep its snapshot
    // without continuing to poll a different account in the background.
    if(role==='both'&&previousCloud&&cloud===previousCloud&&
       (slot.snapshot().source===next||system.snapshot().source===next))disconnectCloud();
  }
  function select(manual){slot.pause({manual});}
  function edit(route,change){
    const current=slot.snapshot();
    const run=route?current.retained[route]:current;
    if(!run)return;
    const fields=change(run);
    if(!fields)return;
    slot.update(route?{retained:{...current.retained,[route]:{...run,...fields}}}:fields);
  }
  function answer(id,value,route){
    edit(route,state=>{
      const rule=rewards.find(r=>r.id===id&&r.question);
      if(!rule||rewardState(rule,state.data).group!=='need')return;
      const answers={...state.answers};
      if(value===null)delete answers[id];
      else if(Number.isInteger(value)&&value>=0&&value<=rule.limit)answers[id]=value;
      else return;
      const marks={...state.marks};
      delete marks[id];
      return {answers,marks};
    });
  }
  function mark(id,value,route){
    edit(route,state=>{
      const marks={...state.marks};
      if(value===null)delete marks[id];
      else if(typeof value==='boolean')marks[id]=value;
      else return;
      return {marks};
    });
  }
  function forRun(route){
    return {mark:(id,value)=>mark(id,value,route),answer:(id,value)=>answer(id,value,route)};
  }
  return {start,read,importFiles,select,answer,mark,forRun,connectCloud,disconnectCloud,clear:slot.clear,snapshot,rescanFolder:slot.rescanFolder,
    clearSystem:system.clear,stopSystem:()=>system.pause()};
}
