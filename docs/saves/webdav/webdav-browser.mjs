import {savePath,slotName} from '../cloud/cloud-paths.mjs';

const fail=code=>{throw Object.assign(new Error('WebDAV '+code),{code});};
const encoder=new TextEncoder();
function local(host){
  if(host==='localhost'||host==='[::1]'||/^\[f[cd][0-9a-f]{2}:/.test(host))return true;
  if(!/^\d+\.\d+\.\d+\.\d+$/.test(host))return false;
  const [a,b]=host.split('.').map(Number);
  return a===127||a===10||(a===172&&b>=16&&b<=31)||(a===192&&b===168);
}
function directory(url){
  if(typeof url!=='string'||!/^https?:\/\//i.test(url)||/[\x00-\x1f\\?#]/.test(url))fail('config');
  let root;
  try{root=new URL(url);}catch{fail('config');}
  if(root.username||root.password||(root.protocol==='http:'&&!local(root.hostname)))fail('config');
  if(!root.pathname.endsWith('/'))root.pathname+='/';
  return root;
}
// Chrome uses this hint when an HTTPS guide connects to an HTTP LAN
// address. The browser still asks for local network access and checks CORS.
function networkOptions(root){
  if(root.protocol!=='http:')return {};
  const loopback=root.hostname==='localhost'||root.hostname==='[::1]'||root.hostname.startsWith('127.');
  const options={targetAddressSpace:loopback?'loopback':'local'};
  // Earlier releases recognized this option with different enum values.
  try{new Request(root.href,options);return options;}catch{return {};}
}
function authorization(username,password){
  if(typeof username!=='string'||typeof password!=='string'||(!username&&password)||username.includes(':'))fail('config');
  if(!username)return {};
  const data=encoder.encode(username+':'+password);
  if(data.length>8192)fail('config');
  return {Authorization:'Basic '+btoa(String.fromCharCode(...data))};
}

// Use the DAV namespace, regardless of the server's prefix. Only direct
// children count and neither supplied URLs nor XML base attributes are used
// as request targets.
const dav=(el,name)=>el.namespaceURI==='DAV:'&&el.localName===name;
const child=(el,name)=>el&&Array.from(el.children).find(n=>dav(n,name));
const text=el=>el?.textContent.trim();
function listing(bytes){
  let root;
  try{
    const xml=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
    if(/<!DOCTYPE|<!ENTITY/i.test(xml))fail('format');
    root=new DOMParser().parseFromString(xml,'application/xml').documentElement;
  }catch{fail('format');}
  // Chromium can embed a parsererror inside a partially parsed root.
  if(!root||!dav(root,'multistatus')||root.getElementsByTagNameNS('*','parsererror').length||
    root.getElementsByTagName('*').length>65536)fail('format');
  return Array.from(root.children).filter(row=>dav(row,'response'));
}
function properties(row){
  const props=new Map();
  const forbidden=/^HTTP\/[\d.]+\s+40[13]\b/i;
  let denied=forbidden.test(text(child(row,'status')));
  for(const block of row.children){
    if(!dav(block,'propstat'))continue;
    const status=text(child(block,'status'));
    if(forbidden.test(status))denied=true;
    if(!/^HTTP\/[\d.]+\s+2\d\d\b/i.test(status))continue;
    for(const field of child(block,'prop')?.children||[]){
      if(field.namespaceURI==='DAV:')props.set(field.localName,field);
    }
  }
  if(denied&&!props.size)fail('auth');
  return props;
}
function directChild(folder,row){
  const href=text(child(row,'href'));
  if(!href||/[\x00-\x1f\\?#]|%2f|%5c/i.test(href))return;
  try{
    const target=new URL(href,folder);
    if(target.origin!==folder.origin||target.username||target.password)return;
    const root=decodeURIComponent(folder.pathname),path=decodeURIComponent(target.pathname);
    if(!path.startsWith(root))return;
    const name=path.slice(root.length).replace(/\/$/,'');
    if(/^[A-Za-z0-9.]+$/.test(name))return name;
  }catch{return;}
}
async function bounded(body,limit){
  if(!body)fail('format');
  const reader=body.getReader(),chunks=[];
  let total=0;
  try{
    while(true){
      const {done,value}=await reader.read();
      if(done)break;
      total+=value.byteLength;
      if(total>limit)fail('format');
      chunks.push(value);
    }
  }finally{reader.releaseLock();}
  const result=new Uint8Array(total);
  let offset=0;
  for(const part of chunks){result.set(part,offset);offset+=part.byteLength;}
  return result.buffer;
}
async function fingerprint(values){
  const digest=await crypto.subtle.digest('SHA-256',encoder.encode(JSON.stringify(values)));
  return Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
}

export function createWebDAVBrowser({url,username='',password=''}={},lifetime){
  const root=directory(url),auth=authorization(username,password);
  const network=networkOptions(root);
  let files=new Map();
  const active=signal=>AbortSignal.any([lifetime,signal].filter(Boolean));
  async function request(method,target,signal,entry){
    signal.throwIfAborted();
    // RFC 4918 defines a bodyless PROPFIND as allprop. Avoid requiring
    // Content-Type or If-Match in the server's CORS allowlist.
    const headers=method==='PROPFIND'?{...auth,Depth:'1'}:auth;
    const timeout=AbortSignal.timeout(20000);
    let response;
    try{
      response=await fetch(target.href,{...network,method,headers,mode:'cors',credentials:'omit',
        redirect:'manual',cache:'no-store',referrerPolicy:'no-referrer',signal:AbortSignal.any([signal,timeout])});
      const {status}=response;
      if(response.type==='opaqueredirect'||(status>=300&&status<400)||status===405)fail('config');
      if(status===401||status===403)fail('auth');
      if(status===404||status===410)fail(method==='PROPFIND'?'missing':'stale');
      if(status===412)fail('stale');
      if(status!==(method==='PROPFIND'?207:200))fail(status===200?'format':'retry');
      if(method==='HEAD')return response.headers;
      if(method==='PROPFIND')return listing(await bounded(response.body,2*1024*1024));
      const etag=response.headers.get('etag');
      const when=Date.parse(response.headers.get('last-modified'));
      if(entry.etag&&etag&&etag!==entry.etag)fail('stale');
      if(Number.isFinite(when)&&Math.floor(entry.meta.modified/1000)!==Math.floor(when/1000))fail('stale');
      const bytes=await bounded(response.body,entry.meta.size);
      if(bytes.byteLength!==entry.meta.size)fail('stale');
      return {bytes,verify:entry.etag?!etag:!Number.isFinite(when)};
    }catch(error){
      if(response?.body&&!response.body.locked)await response.body.cancel().catch(()=>{});
      signal.throwIfAborted();
      if(['auth','config','missing','retry','stale','format'].includes(error?.code))fail(error.code);
      // Fetch intentionally masks CORS, network permission and TLS failures.
      fail(response||timeout.aborted?'retry':'cors');
    }
  }
  async function inspect(name,signal){
    const folder=new URL(name+'/',root);
    let rows;
    try{rows=await request('PROPFIND',folder,signal);}
    catch(error){if(error.code==='missing')return;throw error;}
    let found;
    for(const row of rows){
      const file=directChild(folder,row),path=file&&savePath(name+'/'+file);
      if(!path)continue;
      const props=properties(row);
      if(!props.size||child(props.get('resourcetype'),'collection'))continue;
      if(found)fail('format');
      const target=new URL(file,folder);
      let length=text(props.get('getcontentlength')),date=text(props.get('getlastmodified'));
      let etag=text(props.get('getetag'))||'';
      if(!length||!date){
        const headers=await request('HEAD',target,signal);
        length=headers.get('content-length')||length;
        date=headers.get('last-modified')||date;
        etag=headers.get('etag')||etag;
      }
      const modified=Date.parse(date),size=Number(length);
      if(!/^\d+$/.test(length)||!Number.isSafeInteger(size)||!Number.isFinite(modified))fail('format');
      const revision=await fingerprint([name,file,etag,modified,size]);
      found={name,target,etag,meta:{path,size,modified,revision}};
    }
    return found;
  }
  async function list(signal){
    const job=active(signal),slots=new Map();
    for(const row of await request('PROPFIND',root,job)){
      const name=directChild(root,row),slot=name&&slotName(name);
      if(!slot||!child(properties(row).get('resourcetype'),'collection'))continue;
      if(slots.size>=128||(slots.has(slot)&&slots.get(slot)!==name))fail('format');
      slots.set(slot,name);
    }
    const next=new Map(),pending=slots.values(),stop=new AbortController();
    const scan=AbortSignal.any([job,stop.signal]);
    async function worker(){
      for(const name of pending){
        const entry=await inspect(name,scan);
        if(entry)next.set(entry.meta.path,entry);
      }
    }
    try{await Promise.all(Array.from({length:Math.min(4,slots.size)},worker));}
    finally{stop.abort();}
    job.throwIfAborted();
    files=next;
    return Array.from(next.values(),entry=>({...entry.meta}));
  }
  async function read(path,revision,signal){
    const job=active(signal),entry=files.get(path);
    if(!entry||entry.meta.revision!==revision)fail('stale');
    if(!(path.includes('SYSI/')?[524,540]:[19336,19352]).includes(entry.meta.size))fail('format');
    const {bytes,verify}=await request('GET',entry.target,job,entry);
    // A cross-origin GET normally hides ETag. Recheck that one slot
    // through DAV so an overwrite during download cannot reuse the old tag.
    if(verify&&(await inspect(entry.name,job))?.meta.revision!==revision)fail('stale');
    job.throwIfAborted();
    if(files.get(path)?.meta.revision!==revision)fail('stale');
    return bytes;
  }
  return {list,read};
}
