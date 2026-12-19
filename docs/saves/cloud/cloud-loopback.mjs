import {sharedFiles} from './cloud-files.mjs';
import {getWebDAVSettings,storeWebDAVSettings,forgetWebDAVSettings,setWebDAVEnabled} from '../webdav/webdav-settings.mjs';

// The optional loopback service owns credentials. A profile reference
// matches the existing slot and system watches to its current reader.
const key='persona:ulus10432:connection:v1';
const driveKey='persona:ulus10432:mapped:'+new URL('../../',import.meta.url).pathname;
const mappedLink=({drive,ref})=>({provider:'mapped',drive,ref});

const error=code=>Object.assign(new Error('Save connection'),{code});
const unlinked=()=>error('server');

async function request(action,body,signal){
  if(location.protocol!=='http:'||!['localhost','127.0.0.1','[::1]'].includes(location.hostname))throw unlinked();
  let response;
  try{
    response=await fetch(new URL('../../api/saves/'+action,import.meta.url),{
      method:'POST',mode:'same-origin',cache:'no-store',redirect:'error',signal,
      headers:{'Content-Type':'application/json','X-Persona-Saves':'1'},body:JSON.stringify(body)
    });
  }catch{signal?.throwIfAborted();throw unlinked();}
  if(action==='read'&&response.ok&&response.headers.get('content-type')==='application/octet-stream')return response.arrayBuffer();
  if(!response.headers.get('content-type')?.includes('application/json'))throw unlinked();
  const result=await response.json();
  if(!response.ok)throw error(result.code||'retry');
  return result;
}

export async function openCloud(provider,fields,signal){
  const ref=crypto.randomUUID();
  if(provider==='mapped'){
    if(!/^[a-z](?::\\?)?$/i.test(fields.drive))throw error('config');
    const link=mappedLink({drive:fields.drive[0].toUpperCase()+':',ref});
    const {id}=await request('open',link,signal);
    return connection({...link,id});
  }
  const {id,url}=await request('open',{...fields,provider},signal);
  return connection({provider,id,ref},url);
}
export function resumeWebDAV(ref){
  return connection({provider:'webdav',ref,id:'',saved:true,manual:true});
}
export async function forgetWebDAV(ref,signal){
  try{await request('forget',{ref},signal);}
  catch(e){if(e.code!=='expired')throw e;}
  forgetWebDAVSettings(ref);
}
export function restoreCloud(refs,canMapDrive=false){
  if(!refs.length)return;
  if(canMapDrive)try{
    const link=JSON.parse(localStorage.getItem(driveKey));
    if(refs.includes(link?.ref)&&/^[A-Z]:$/.test(link.drive))return connection(mappedLink(link));
  }catch{}
  try{
    const link=JSON.parse(sessionStorage.getItem(key));
    if(link?.provider==='webdav')sessionStorage.removeItem(key);
    else if(refs.includes(link?.ref)&&link.provider==='dropbox'&&/^[a-f0-9]{64}$/.test(link.id))return connection(link);
  }catch{}
  // Only resume watches still assigned to this profile. A manual import,
  // another provider or a deliberate disconnect takes precedence.
  let saved;
  try{saved=getWebDAVSettings();}catch{return;}
  if(saved?.enabled&&refs.includes(saved.ref)){
    return connection({provider:'webdav',id:'',ref:saved.ref,saved:true});
  }
}

function connection(link,url){
  const {provider,ref}=link;
  const mapped=provider==='mapped';
  const controller=new AbortController();
  const call=(op,args={},signal=controller.signal)=>request(op,{id:link.id,...args},signal);
  const io=sharedFiles({list,read:download,signal:controller.signal,
    watch:provider==='dropbox'?signal=>call('wait',{},signal):null});
  async function saveWebDAV(fields){
    if(provider!=='webdav')throw error('config');
    if(link.manual){
      setWebDAVEnabled(ref,true);
      link.manual=false;
      return;
    }
    const previous=getWebDAVSettings()?.ref;
    try{await call('remember',{ref,previous});}
    catch(e){if(e.code==='config')throw error('upgrade');throw e;}
    try{storeWebDAVSettings(ref,fields);}
    catch(e){request('forget',{ref}).catch(()=>{});throw e;}
    link.saved=true;
  }
  async function renew(){
    const {signal}=controller;
    if(mapped){
      link.id=(await request('open',mappedLink(link),signal)).id;
      return;
    }
    const saved=getWebDAVSettings();
    if(saved?.ref!==ref||(!saved.enabled&&!link.manual))throw error('expired');
    try{
      const data=await request('resume',{ref,manual:link.manual?'1':undefined},signal);
      link.id=data.id;
    }catch(e){
      if(e.code==='config')throw error('upgrade');
      if(e.code!=='expired')throw e;
      // Only a public, passwordless folder can be opened from preferences
      // after the local server has lost its in-memory login.
      if(!saved.anonymous||!saved.url)throw error('signin');
      const opened=await request('open',{provider,url:saved.url},signal);
      link.id=opened.id;
      link.bootstrap=true;
    }
  }
  async function download(path,tag){
    try{return await call('read',{path,tag});}
    catch(e){
      if(e.code!=='expired'||(!mapped&&!link.saved))throw e;
      // Reindex first. A changed revision must still fail the original tag.
      await io.scan();
      return call('read',{path,tag});
    }
  }
  async function list(){
    let files;
    if(!link.id&&(mapped||link.saved))await renew();
    try{({files}=await call('list'));}
    catch(e){
      if(e.code!=='expired'||(!mapped&&!link.saved))throw e;
      await renew();
      ({files}=await call('list'));
    }
    if(link.bootstrap&&files.length){
      await call('remember',{ref});
      link.bootstrap=false;
    }
    return files;
  }
  function remember(){
    try{
      if(provider==='dropbox')sessionStorage.setItem(key,JSON.stringify(link));
      else sessionStorage.removeItem(key);
      if(mapped)localStorage.setItem(driveKey,JSON.stringify(mappedLink(link)));
    }catch{}
  }
  // A duplicated tab can own a copy of the same handle. Dropping this
  // tab's copy must not revoke the reader for the tab still using it.
  function release(){
    if(controller.signal.aborted)return;
    controller.abort();
    try{if(JSON.parse(sessionStorage.getItem(key))?.ref===ref)sessionStorage.removeItem(key);}catch{}
  }
  function close(){
    if(controller.signal.aborted)return;
    release();
    if(mapped)try{
      if(JSON.parse(localStorage.getItem(driveKey))?.ref===ref)localStorage.removeItem(driveKey);
    }catch{}
    if(link.saved)try{setWebDAVEnabled(ref,false);}catch{}
    if(link.id)request('close',{id:link.id}).catch(()=>{});
  }
  return {name:'SAVEDATA',remote:provider,drive:link.drive,ref,url,files:io.files,remember,saveWebDAV,release,close,signal:controller.signal,
    authorize:code=>call('authorize',{code}),
    invalidate:io.invalidate,wait:io.wait,interval:mapped?4500:8000};
}
