import {isSlotSaveSize,isSystemSaveSize} from './save-decode.mjs';
// The tracker owns polling and progress. Only explicitly picked handles can
// survive a reload. Byte snapshots live for a single poll.
// Both files are called PERSONA.SAV. The directory determines which reader
// owns it. A more recent SYSI file must never win the numbered-slot race.
export const folderType=name=>/^ULUS10432[0-9]{4}$/.test(name)?'slot':
  name==='ULUS10432SYSI'?'system':/^SAVEDATA$/i.test(name)?'both':null;
function accepts(name,role){
  const type=folderType(name);
  return !!type&&(type==='both'||role==='auto'||type===role);
}
const filename='PERSONA.SAV';
const access={mode:'read'};
const error=code=>Object.assign(new Error('Persona save '+code),{code});
const denied=e=>e?.name==='NotAllowedError'||e?.name==='SecurityError';

async function nativeSource(handle,role,restoring=false){
  if(handle?.kind!=='directory'||typeof handle.name!=='string')throw error('folder');
  const {name}=handle;
  if(folderType(name)){
    if(!accepts(name,role))throw error('folder');
    return {persistent:true,name,handle};
  }
  // A sync client can give the SAVEDATA parent any name. Keep the actual
  // picked handle and expose the same logical scope as a dropped parent.
  if(!name||/[\\/\0]/.test(name)||['.','..'].includes(name)||
     typeof handle.entries!=='function'||typeof handle.resolve!=='function')throw error('folder');
  const source={persistent:true,name:'SAVEDATA',parentName:name,handle};
  try{
    // Permission may have lapsed since selection. Let Reconnect request it
    // on a user gesture. The scan repeats the same checks after permission.
    if(restoring&&handle.queryPermission&&await handle.queryPermission(access)!=='granted')return source;
    for await(const child of directories(source,role))return source;
  }catch(e){
    if(e?.name==='NotFoundError'||e?.name==='TypeMismatchError')throw error('folder');
    throw error(denied(e)?'denied':'unavailable');
  }
  throw error('folder');
}

export async function pickFolder(role='slot'){
  if(!globalThis.showDirectoryPicker)throw error('unavailable');
  let handle;
  try{
    handle=await globalThis.showDirectoryPicker(access);
  }catch(e){
    if(e?.name==='AbortError')throw e;
    throw error(denied(e)?'denied':'unavailable');
  }
  return nativeSource(handle,role);
}

// Firefox can report a volume root as "/" and its children as "//name".
// Compare virtual entry paths only. Never resolve a supplied filesystem path.
const dropPath=entry=>entry.fullPath?.replace(/^\/\/(?!\/)/,'/');
const saveDirectory=entry=>entry.isDirectory&&['slot','system'].includes(folderType(entry.name));
function dropRoot(item){
  const getEntry=item?.getAsEntry||item?.webkitGetAsEntry;
  let entry;
  try{entry=getEntry?.call(item);}
  catch(e){throw error(denied(e)?'denied':'unavailable');}
  if(!entry?.isDirectory||typeof entry.name!=='string'||/[\\/\0]/.test(entry.name)||
     ['.','..'].includes(entry.name))throw error('folder');
  const path=dropPath(entry);
  if(path!=='/'&&path!=='/'+entry.name)throw error('folder');
  return entry;
}

export async function folderFromDrop(items,role='slot'){
  // Capture the entire selection before the browser closes the drag data store.
  const roots=(Array.isArray(items)?items:[items]).map(dropRoot);
  if(roots.length!==1){
    // A drive picker can refuse a volume root. Keep the granted slot entries
    // together for route selection, without ever asking for their parent.
    const selected=roots.filter(saveDirectory);
    if(!selected.some(entry=>accepts(entry.name,role))||
       new Set(selected.map(entry=>entry.name)).size!==selected.length)throw error('folder');
    if(selected.length===1)return {persistent:false,name:selected[0].name,entry:selected[0]};
    return {persistent:false,name:'SAVEDATA',selected};
  }
  const [entry]=roots;
  if(folderType(entry.name)){
    if(!accepts(entry.name,role))throw error('folder');
    return {persistent:false,name:entry.name,entry};
  }
  // A mapped SAVEDATA share can have a drive letter, an alias or no name.
  // Verify a direct Persona slot before treating an alias as SAVEDATA.
  try{
    for await(const child of droppedEntries(entry)){
      if(saveDirectory(child)&&accepts(child.name,role))
        return {persistent:false,name:'SAVEDATA',entry};
    }
  }catch(e){throw error(denied(e)?'denied':'unavailable');}
  throw error('folder');
}

export async function authorize(source,ask=false){
  if(!source?.persistent)return !!(source?.entry?.isDirectory||source?.selected?.length);
  try{
    const method=ask?'requestPermission':'queryPermission';
    return await source.handle[method](access)==='granted';
  }catch{return false;}
}

// Each reader is a one-shot traversal. Reopen at every scan so that replacing
// the file or a slot directory while playing does not leave a stale File.
async function* droppedEntries(folder){
  const reader=folder.createReader();
  const parent=dropPath(folder);
  const prefix=parent==='/'?'/':parent+'/';
  while(true){
    const batch=await new Promise((ok,fail)=>reader.readEntries(ok,fail));
    if(!batch.length)return;
    for(const entry of batch){
      if(dropPath(entry)===prefix+entry.name)yield entry;
    }
  }
}

async function nativeChild(source,name,child,role){
  const type=folderType(name);
  if(!type||type==='both'||(role!=='auto'&&role!==type)||child?.kind!=='directory'||child.name!==name)return false;
  if(!source.parentName)return true;
  const path=await source.handle.resolve(child);
  return path?.length===1&&path[0]===name;
}

async function* directories(source,role){
  if(source.selected){
    for(const entry of source.selected)if(folderType(entry.name)===role)yield entry;
    return;
  }
  const root=source.persistent?source.handle:source.entry;
  if((source.persistent&&root.name!==(source.parentName??source.name))||!accepts(source.name,role))throw error('folder');
  if(folderType(root.name)===role){
    yield root;
  }else if(source.persistent&&role==='system'&&root.getDirectoryHandle){
    // The numbered scan enumerates SAVEDATA. SYSI has a fixed name and
    // doesn't need a second full enumeration of every game on each poll.
    const child=await root.getDirectoryHandle('ULUS10432SYSI',{create:false});
    if(await nativeChild(source,'ULUS10432SYSI',child,role))yield child;
  }else if(source.persistent){
    for await(const [name,child] of root.entries()){
      if(await nativeChild(source,name,child,role))yield child;
    }
  }else{
    for await(const child of droppedEntries(root)){
      if(child.isDirectory&&folderType(child.name)===role)yield child;
    }
  }
}

async function getSave(source,folder){
  if(!source.persistent){
    // Resolve the fixed child again each poll. This avoids directory listing
    // quirks on mapped drives and keeps Firefox from reusing a stale FileEntry.
    if(typeof folder.getFile==='function'){
      const entry=await new Promise((ok,fail)=>folder.getFile(filename,{create:false},ok,fail));
      if(!entry?.isFile||entry.name!==filename)return null;
      return new Promise((ok,fail)=>entry.file(ok,fail));
    }
    for await(const entry of droppedEntries(folder)){
      if(entry.isFile&&entry.name===filename)return new Promise((ok,fail)=>entry.file(ok,fail));
    }
    return null;
  }
  const handle=await folder.getFileHandle(filename,{create:false});
  if(handle?.kind!=='file'||handle.name!==filename)return null;
  const path=await source.handle.resolve(handle);
  const expected=folderType(source.name)==='both'?[folder.name,filename]:[filename];
  if(path?.length!==expected.length||!expected.every((part,i)=>path[i]===part))return null;
  return handle.getFile();
}

export async function folderFiles(source,role='slot'){
  const files=[];
  try{
    for await(const folder of directories(source,role)){
      let file;
      try{file=await getSave(source,folder);}
      catch(e){
        // A slot can briefly disappear while the game writes its replacement.
        if(['NotFoundError','NotReadableError','TypeMismatchError','InvalidStateError'].includes(e?.name))continue;
        throw e;
      }
      if(file?.name!==filename)continue;
      files.push({file,slot:folder.name});
    }
  }catch(e){throw error(denied(e)?'denied':'unavailable');}
  if(!files.length)throw error('unavailable');
  return files.sort((a,b)=>b.file.lastModified-a.file.lastModified||a.slot.localeCompare(b.slot));
}

export async function readFolder(source,role='slot'){
  return (await folderFiles(source,role))[0];
}

// A network share can preserve both file size and modification time after
// overwrites. Decode the same bytes we fingerprint and never persist them.
export async function folderSnapshot(row,role){
  const {file}=row;
  const valid=role==='system'?isSystemSaveSize:isSlotSaveSize;
  if(!valid(file.size)||!globalThis.crypto?.subtle)return row;
  const bytes=await file.arrayBuffer();
  if(bytes.byteLength!==file.size)throw error('retry');
  const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
  return {...row,fingerprint:hash.join('.'),file:{
    name:file.name,size:file.size,lastModified:file.lastModified,arrayBuffer:async()=>bytes
  }};
}

// One handle per role. Keep the existing 'source' key for numbered saves.
// Wait for transaction completion, including when forgetting a connection.
function storedHandle(role,change){
  const key=role==='system'?'system':'source';
  return new Promise((ok,fail)=>{
    const open=globalThis.indexedDB.open('persona-ulus10432',1);
    let blocked=false;
    open.onblocked=()=>{blocked=true;fail(error('unavailable'));};
    open.onerror=()=>fail(open.error);
    open.onupgradeneeded=()=>open.result.createObjectStore('folders');
    open.onsuccess=()=>{
      const db=open.result;
      try{
        if(blocked)return;
        const tx=db.transaction('folders',change===undefined?'readonly':'readwrite');
        const store=tx.objectStore('folders');
        const request=change===undefined?store.get(key):
          change===null?store.delete(key):store.put(change,key);
        tx.oncomplete=()=>ok(request.result);
        tx.onabort=()=>fail(tx.error);
      }catch(e){fail(e);}
      finally{db.close();}
    };
  });
}

export async function remember(source,role='slot'){
  try{await storedHandle(role,source?.persistent?source.handle:null);}
  catch{throw error('unavailable');}
}

export async function restore(role='slot'){
  try{
    const handle=await storedHandle(role);
    return handle?await nativeSource(handle,role,true):null;
  }catch{return null;}
}
