import {sharedFiles} from './cloud-files.mjs';
import {savePath} from './cloud-paths.mjs';
import {createWebDAVBrowser} from '../webdav/webdav-browser.mjs';
import {createDropboxBrowser} from '../dropbox/dropbox-browser.mjs';
import {getWebDAVSettings,storeWebDAVSettings,forgetWebDAVSettings,setWebDAVEnabled} from '../webdav/webdav-settings.mjs';

const error=code=>Object.assign(new Error('Browser save reader'),{code});
// The watch already retains an opaque connection ID. Identify the source
// after reload without persisting an OAuth grant or the folder itself.
const reference=provider=>(provider==='dropbox'?'dropbox:':'')+crypto.randomUUID();
export const isDropboxWatch=watch=>typeof watch.cloudRef==='string'&&watch.cloudRef.startsWith('dropbox:');

export async function openCloud(provider,fields,signal){
  if(provider!=='webdav'&&provider!=='dropbox')throw error('config');
  if(!globalThis.isSecureContext||!crypto.subtle)throw error('insecure');
  const reader=provider==='webdav'?createWebDAVBrowser(fields):await createDropboxBrowser(fields,signal);
  signal?.throwIfAborted();
  return connection(provider,reference(provider),reader);
}

export function forgetWebDAV(ref){forgetWebDAVSettings(ref);}

export function restoreCloud(refs){
  if(!refs.length)return;
  let saved;
  try{saved=getWebDAVSettings();}catch{return;}
  if(saved?.enabled&&refs.includes(saved.ref))return resumeWebDAV(saved.ref);
}
export function resumeWebDAV(ref){
  const saved=getWebDAVSettings();
  if(!saved||saved.ref!==ref)throw error('settings');
  // Never send an empty authorization header to a protected share. The
  // watches can still expose Sign in and the last usable snapshot.
  const reader=saved.anonymous&&saved.url?createWebDAVBrowser({url:saved.url}):null;
  return connection('webdav',ref,reader,true);
}

function connection(provider,ref,reader,saved=false){
  const controller=new AbortController(),{signal}=controller;
  const url=reader?.url;
  let index=new Map();
  function active(){
    signal.throwIfAborted();
    if(!reader)throw error('signin');
    return reader;
  }
  async function list(){
    const rows=await active().list(signal);
    signal.throwIfAborted();
    const next=new Map();
    for(const {path,modified,size,revision} of rows){
      if(!path||path!==savePath(path)||next.has(path)||next.size>=128||
        !Number.isSafeInteger(size)||size<0||!Number.isFinite(modified)||!revision)throw error('format');
      const tag=JSON.stringify([path,size,modified,revision]);
      next.set(path,{path,size,modified,revision,tag});
    }
    index=next;
    return Array.from(next.values());
  }
  async function read(path,tag){
    const row=index.get(path);
    if(!row||row.tag!==tag)throw error('stale');
    if(!(path.includes('SYSI/')?[524,540]:[19336,19352]).includes(row.size))throw error('format');
    const bytes=await active().read(path,row.revision,signal);
    signal.throwIfAborted();
    if(index.get(path)?.tag!==tag||bytes.byteLength!==row.size)throw error('stale');
    return bytes;
  }
  const io=sharedFiles({list,read,signal,watch:provider==='dropbox'?s=>active().wait(s):null});
  function saveWebDAV(fields){
    if(provider!=='webdav')throw error('config');
    if(saved)setWebDAVEnabled(ref,true);
    else storeWebDAVSettings(ref,fields);
    saved=true;
  }
  function release(){
    controller.abort();
    reader=null;
    index.clear();
  }
  function close(){
    if(signal.aborted)return;
    release();
    if(saved)try{setWebDAVEnabled(ref,false);}catch{}
  }
  const folders=reader?.withFolder?{
    folderPath:()=>active().folderPath(),
    dropboxSettings:()=>active().settings(),
    withFolder:path=>connection(provider,reference(provider),active().withFolder(path))
  }:{};
  return {name:'SAVEDATA',remote:provider,ref,url,signal,saveWebDAV,close,release,...folders,
    files:io.files,wait:io.wait,invalidate:io.invalidate,interval:8000,
    // Authentication, including Dropbox's PKCE verifier and refresh token,
    // is kept only by the reader owned by this page.
    remember(){},authorize:code=>active().authorize(code,signal)};
}
