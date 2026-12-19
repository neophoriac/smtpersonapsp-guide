import {authorize,folderFiles,folderSnapshot,restore,remember} from './save-source.mjs';

const signatureOf=({slot,file,revision,fingerprint})=>[slot,file.lastModified,file.size,revision??fingerprint].join('/');

// Each save type has an independent connection, timer, generation and storage
// record. Only a fully decoded file can replace the last usable snapshot.
export function createSaveWatch({role,key,signal,notify,empty,recover,decode,commit,groupReader}){
  let source=null,timer,version=0,intent=0,stamp='',problem='',reading='',storage=true;
  let rescan=false,waiter,failures=0,inputIssue=null;
  // Connection timestamps belong to this watch. An unchanged scan should
  // update the clock without re-decoding saves or writing browser storage.
  let syncedAt=0,modifiedAt=0;
  let queue=Promise.resolve();
  function stored(){
    try{
      const entry=JSON.parse(localStorage.getItem(key));
      return entry?recover(entry):empty();
    }catch{return empty();}
  }
  let state=stored();
  function write(){
    try{localStorage.setItem(key,JSON.stringify(state));}catch{storage=false;}
  }
  function rememberSource(next){
    queue=queue.then(()=>remember(next,role)).catch(()=>{storage=false;emit();});
    return queue;
  }
  function snapshot(){
    // An unchanged automatic poll refreshes just the connection times.
    return {...state,source,syncedAt,modifiedAt,busy:!!reading&&reading!=='poll',problem,inputIssue,storage,
      live:state.follow&&!!source&&!problem&&!!stamp};
  }
  function emit(reason){if(!signal.aborted)notify(reason);}
  function resetConnection(){
    stamp='';
    syncedAt=modifiedAt=0;
  }
  const current=n=>version===n&&!signal.aborted;
  // A directory picker resolves before we know which watch it belongs to.
  // Ignore a late selection after clear or import, but not after a routine poll.
  function pending(){
    const n=intent;
    return ()=>intent===n&&!signal.aborted;
  }
  function cancelWait(){
    clearTimeout(timer);
    waiter?.abort();
    waiter=null;
  }
  function reset(automatic=false){
    cancelWait();
    rescan=false;
    version++;
    if(!automatic){intent++;inputIssue=null;}
    reading='';
    problem='';
    return version;
  }
  function schedule(){
    cancelWait();
    if(!state.follow||!source||document.hidden||signal.aborted||['denied','auth','expired','config','settings','signin','upgrade'].includes(problem))return;
    if(!source.remote){timer=setTimeout(()=>read('poll'),4500);return;}
    failures=problem&&problem!=='empty'?Math.min(failures+1,4):0;
    const delay=Math.min(120000,source.interval*2**failures);
    if(!source.wait||failures){timer=setTimeout(()=>read('poll'),delay);return;}
    const controller=waiter=new AbortController();
    source.wait(controller.signal).then(()=>{
      if(!controller.signal.aborted)read('poll');
    },()=>{
      if(!controller.signal.aborted)timer=setTimeout(()=>read('poll'),delay);
    });
  }
  function report(error){
    if(signal.aborted||error?.name==='AbortError')return;
    if(source?.remote&&['empty','expired','auth','config','missing','mapped','cors','server','retry','stale','settings','signin','upgrade'].includes(error?.code)){
      problem=error.code;return;
    }
    problem=({format:'invalid',folder:'folder',crypto:'crypto',denied:'denied',
      unavailable:'unavailable'})[error?.code]||(state.data?'retry':'fileIssue');
  }
  function failedPicker(error){
    if(error?.name==='AbortError')return;
    const prior=problem;
    reset();
    reportInput('folder',error,prior);
    emit();schedule();
  }
  // Selecting a new folder or file can fail before it replaces the reader.
  // Attribute that failure to the attempted input, not a connected cloud.
  function reportInput(kind,error,prior){
    report(error);
    inputIssue={kind,code:problem};
    if(source||state.follow||kind==='folder')problem=prior;
  }
  async function read(kind,input,optional=false){
    const automatic=kind==='poll';
    if(signal.aborted||(automatic&&reading))return;
    const priorProblem=problem,n=reset(automatic);
    let unchanged=false;
    reading=kind;
    if(!automatic)emit();
    try{
      const next=kind==='file'?null:kind==='folder'?input:source;
      if(kind!=='file'&&!next)throw {code:'unavailable'};
      if(next&&!next.remote&&!await authorize(next,kind==='reconnect'))throw {code:'denied'};
      if(!current(n))return;
      if(next?.remote&&!automatic)next.invalidate();
      const files=next?.remote?await next.files(role):next?await folderFiles(next,role):[{file:input,slot:''}];
      if(!current(n))return;
      const scan=next&&groupReader?.(next);
      if(next&&!next.remote){
        // A second route can change while the newest slot stays untouched.
        // In single-route mode only the newest file needs to be read.
        for(let i=0;i<(scan?files.length:1);i++){
          files[i]=await folderSnapshot(files[i],role);
          if(!current(n))return;
        }
      }
      const signature=scan?'group/'+files.map(signatureOf).join('|'):signatureOf(files[0]);
      if(automatic&&stamp===signature){
        syncedAt=Date.now();
        unchanged=!priorProblem;
        return;
      }
      const result=scan?await scan(files,()=>current(n)):
        {slot:files[0].slot,data:await decode(files[0].file)};
      if(!current(n))return;
      // Apply the result to the latest state. Marks made while reading survive.
      // A file-only session needs no IndexedDB access. A remembered folder
      // may still be restoring while its first replacement file is opened.
      const changed=next!==source||(!next&&!!state.slot);
      const record=commit(state,result.data,result.groups);
      state={...record,slot:result.slot,readAt:Date.now(),follow:!!next,cloudRef:next?.ref};
      syncedAt=next?state.readAt:0;
      modifiedAt=next?files.find(row=>row.slot===result.slot)?.file.lastModified||0:0;
      source=next;
      stamp=signature;
      write();
      if(changed)await rememberSource(next);
    }catch(error){
      if(!current(n))return;
      if(optional&&error?.code==='unavailable')problem=priorProblem;
      else if(kind==='folder'||kind==='file')reportInput(kind,error,priorProblem);
      else{
        if(source?.remote&&['format','stale'].includes(error?.code))source.invalidate();
        report(error);
      }
    }finally{
      if(current(n)){
        reading='';
        emit(unchanged?'sync':undefined);
        if(rescan&&state.follow&&source)await read('poll');
        else schedule();
      }
    }
  }
  function rescanFolder(){
    // Let an in-flight folder selection finish before checking the new
    // grouping. Never resume a paused or manually imported save here.
    if(reading){rescan=true;return;}
    if(state.follow&&source&&problem!=='denied')return read('poll');
  }
  function update(fields){
    state={...state,...fields};
    write();emit();
  }
  function pause(fields={}){
    reset();
    update({...fields,follow:false});
  }
  function attachRemote(next){
    reset();
    source=next;
    resetConnection();
    failures=0;
    state={...state,follow:!!next,cloudRef:next?.ref,routeSlots:null};
    write();
    if(next)rememberSource(null);
  }
  async function clear(){
    const n=reset();
    const hadFolder=!!source||!!state.slot||state.follow;
    source=null;resetConnection();
    state=empty();
    try{localStorage.removeItem(key);}catch{storage=false;}
    // An immediate reload must not revive the previous folder.
    if(hadFolder)await rememberSource(null);
    else await queue;
    if(current(n))emit();
  }
  function visible(){
    if(document.hidden)cancelWait();
    else if(state.follow&&source&&!reading&&!['denied','auth','expired','signin','upgrade','settings'].includes(problem))read('poll');
  }
  async function start(remote){
    const n=version;
    if(!state.follow&&!state.slot&&!state.cloudRef)return;
    const previous=state.cloudRef?(remote?.ref===state.cloudRef?remote:null):await restore(role);
    if(!current(n))return;
    source=previous;
    if(state.follow&&source)await read('poll');
    else{
      if(state.follow&&!source)problem=state.cloudRef?'expired':'noConnection';
      emit('restore');
    }
  }
  document.addEventListener('visibilitychange',visible,{signal});
  // A new save in another tab replaces the snapshot, not the connection.
  // Only an actual source change detaches this tab's copy of the reader.
  window.addEventListener('storage',event=>{
    if(event.key!==key&&event.key!==null)return;
    const latest=stored();
    const same=latest.cloudRef===state.cloudRef&&latest.slot===state.slot&&JSON.stringify(latest.data)===JSON.stringify(state.data);
    const cleared=event.key===null||event.newValue===null;
    const shared=!cleared&&source?.remote&&source.ref===latest.cloudRef;
    const restart=!same||cleared||state.follow!==latest.follow;
    if(restart)reset();
    if(!same||cleared){
      if(shared){
        stamp='';
        modifiedAt=0;
        source.invalidate();
      }else{
        source=null;
        resetConnection();
      }
    }
    if(same)latest.data=state.data;
    state=latest;
    emit('storage');
    if(shared&&restart&&state.follow&&!document.hidden)read('poll');
  },{signal});
  signal.addEventListener('abort',()=>reset(),{once:true});
  return {start,read,rescanFolder,pending,failedPicker,pause,update,clear,snapshot,attachRemote};
}
