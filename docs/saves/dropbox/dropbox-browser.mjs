import {savePath,slotName} from '../cloud/cloud-paths.mjs';
import {rootPath,dropboxSettings} from './dropbox-settings.mjs';

const api='https://api.dropboxapi.com/2/files/';
const token='https://api.dropboxapi.com/oauth2/token';
const download='https://content.dropboxapi.com/2/files/download';
const notify='https://notify.dropboxapi.com/2/files/list_folder/longpoll?reject_cors_preflight=true';
const fail=code=>Object.assign(new Error('Dropbox '+code),{code});
const base64url=bytes=>btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');

export const dropboxCallback=new URL('../../dropbox-callback.html',import.meta.url).href;

// A recursive cursor may include unrelated files, a deleted slot directory,
// or a file replacing a directory. Only keep immediate Persona saves.
function applyEntry(index,prefix,entry){
  const full=entry?.path_lower||entry?.path_display;
  if(typeof full!=='string')return;
  const lower=full.toLowerCase();
  if(!lower.startsWith(prefix))return;
  const relative=lower.slice(prefix.length),slot=slotName(relative);
  if(slot&&entry['.tag']!=='folder')index.delete(slot+'/PERSONA.SAV');
  const path=savePath(relative);
  if(!path)return;
  if(entry['.tag']!=='file'){index.delete(path);return;}
  const modified=Date.parse(entry.client_modified||entry.server_modified);
  if(!Number.isFinite(modified)||!Number.isSafeInteger(entry.size)||entry.size<0||
    typeof entry.rev!=='string'||!/^[a-z0-9_-]{1,256}$/i.test(entry.rev))throw fail('format');
  index.set(path,{path,modified,size:entry.size,revision:entry.rev});
  if(index.size>128)throw fail('format');
}

function delay(ms,signal){
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{signal?.removeEventListener('abort',cancel);resolve();},ms);
    function cancel(){clearTimeout(timer);reject(signal.reason);}
    signal?.addEventListener('abort',cancel,{once:true});
  });
}

// Bound downloads while streaming, including responses without Content-Length.
async function bytes(response,limit,signal,overflow){
  if(!response.body)throw fail(overflow);
  const reader=response.body.getReader(),chunks=[];
  let length=0;
  try{
    for(;;){
      const {value,done}=await reader.read();
      if(done)break;
      length+=value.byteLength;
      if(length>limit){await reader.cancel();break;}
      chunks.push(value);
    }
  }catch{signal?.throwIfAborted();throw fail('retry');}
  finally{reader.releaseLock();}
  signal?.throwIfAborted();
  if(length>limit)throw fail(overflow);
  const result=new Uint8Array(length);
  let offset=0;
  for(const chunk of chunks){result.set(chunk,offset);offset+=chunk.length;}
  return result;
}

async function json(response,signal){
  if(!response.ok&&response.status!==409){
    await response.body?.cancel().catch(()=>{});
    signal?.throwIfAborted();
    throw fail([400,401,403].includes(response.status)?'auth':'retry');
  }
  const input=await bytes(response,4194304,signal,'format');
  let value;
  try{value=JSON.parse(new TextDecoder().decode(input));}catch{throw fail('format');}
  if(response.status===409){
    const reason=value?.error?.['.tag']||value?.error_summary?.split?.('/')[0];
    throw fail(reason==='reset'?'stale':reason==='path'?'missing':'retry');
  }
  if(!value||typeof value!=='object')throw fail('format');
  return value;
}

// Both flows use a fresh PKCE verifier. The optional callback is fixed to
// this installation and must also match the token request exactly.
export async function createDropboxBrowser({appKey,path='',quick=false},signal){
  signal?.throwIfAborted();
  const {path:root}=dropboxSettings({appKey,path,quick});
  const redirect=quick?{redirect_uri:dropboxCallback}:{};
  let verifier,challenge;
  try{
    verifier=base64url(crypto.getRandomValues(new Uint8Array(48)));
    const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier));
    challenge=base64url(new Uint8Array(digest));
  }catch{throw fail('crypto');}
  signal?.throwIfAborted();
  const url='https://www.dropbox.com/oauth2/authorize?'+new URLSearchParams({
    client_id:appKey,response_type:'code',token_access_type:'offline',
    ...redirect,...(quick?{state:base64url(crypto.getRandomValues(new Uint8Array(24)))}:{}),
    scope:'files.metadata.read files.content.read',code_challenge_method:'S256',code_challenge:challenge
  });
  let credentials,renewing,authorizing=false,retryAt=0;

  async function post(endpoint,headers,body,signal){
    signal?.throwIfAborted();
    if(performance.now()<retryAt)throw fail('retry');
    try{
      // The service adds up to 90 seconds of jitter to a 30-second long poll.
      const timeout=AbortSignal.timeout(endpoint===notify?130000:30000);
      const response=await fetch(endpoint,{
        method:'POST',mode:'cors',credentials:'omit',cache:'no-store',redirect:'error',
        referrerPolicy:'no-referrer',headers,body,signal:signal?AbortSignal.any([signal,timeout]):timeout
      });
      signal?.throwIfAborted();
      if(response.status===429){
        const seconds=Number(response.headers.get('retry-after'));
        retryAt=performance.now()+1000*(seconds>0?seconds:30);
      }
      return response;
    }catch{signal?.throwIfAborted();throw fail('retry');}
  }

  async function exchange(grant,signal){
    const body=new URLSearchParams({client_id:appKey,...grant});
    const response=await post(token,{'Content-Type':'application/x-www-form-urlencoded'},body,signal);
    const data=await json(response,signal);
    const refresh=data.refresh_token||grant.refresh_token;
    if(typeof data.access_token!=='string'||!data.access_token||typeof refresh!=='string'||!refresh)throw fail('auth');
    signal?.throwIfAborted();
    credentials={access:data.access_token,refresh,expires:performance.now()+1000*(data.expires_in??14400)};
  }

  async function authorize(code,signal){
    if(credentials||authorizing||typeof code!=='string'||!code.trim()||code.length>2048)throw fail('auth');
    authorizing=true;
    try{
      await exchange({grant_type:'authorization_code',code:code.trim(),code_verifier:verifier,...redirect},signal);
      verifier='';
    }finally{authorizing=false;}
  }

  function renew(signal){
    renewing??=exchange({grant_type:'refresh_token',refresh_token:credentials.refresh},signal)
      .finally(()=>{renewing=undefined;});
    return renewing;
  }

  async function authorized(endpoint,headers,body,signal){
    signal?.throwIfAborted();
    if(!credentials)throw fail('auth');
    if(performance.now()+30000>=credentials.expires)await renew(signal);
    // Let the browser preflight authenticated calls. A token in a URL would
    // be exposed to resource timing entries and logs (RFC 9700 §4.3.2).
    const send=()=>post(endpoint,{...headers,Authorization:'Bearer '+credentials.access},body,signal);
    const current=credentials,response=await send();
    if(response.status!==401)return response;
    await response.body?.cancel().catch(()=>{});
    if(credentials===current)await renew(signal);
    return send();
  }

  // Only the in-memory authorization and rate limit are shared. A candidate
  // folder never consumes the current folder's cursor or file revisions.
  function withFolder(path){
    if(!credentials)throw fail('auth');
    return folderReader(rootPath(path),{post,authorized,withFolder,appKey,quick});
  }
  return {url,authorize,...folderReader(root,{post,authorized,withFolder,appKey,quick})};
}

function folderReader(root,{post,authorized,withFolder,appKey,quick}){
  const prefix=root.toLowerCase()+'/';
  let cursor='',index=new Map(),nextPoll=0;
  async function list(signal){
    // Commit pages atomically. Partial scans cannot consume the old cursor.
    const previous=index,staged=new Map(cursor?index:[]);
    let after=cursor,restarted=false;
    for(let pageNumber=0;pageNumber<64;pageNumber++){
      const params=after?{cursor:after}:{path:root,recursive:true,include_deleted:true,limit:500};
      const response=await authorized(api+(after?'list_folder/continue':'list_folder'),
        {'Content-Type':'application/json'},JSON.stringify(params),signal);
      let page;
      try{page=await json(response,signal);}
      catch(error){
        if(error.code!=='stale'||!after||restarted)throw error;
        after='';staged.clear();restarted=true;continue;
      }
      if(!Array.isArray(page.entries)||typeof page.cursor!=='string'||!page.cursor||typeof page.has_more!=='boolean')throw fail('format');
      for(const entry of page.entries)applyEntry(staged,prefix,entry);
      if(!page.has_more){
        signal?.throwIfAborted();
        if(index!==previous)throw fail('stale');
        cursor=page.cursor;index=staged;
        return Array.from(index.values(),file=>({...file}));
      }
      if(page.cursor===after)throw fail('retry');
      after=page.cursor;
    }
    throw fail('format');
  }

  async function read(path,revision,signal){
    signal?.throwIfAborted();
    const item=index.get(savePath(path));
    if(!item)throw fail('missing');
    if(item.revision!==revision)throw fail('stale');
    if(item.size>65536)throw fail('format');
    const headers={'Dropbox-API-Arg':JSON.stringify({path:'rev:'+item.revision})};
    const response=await authorized(download,headers,undefined,signal);
    if(!response.ok)await json(response,signal);
    const payload=await bytes(response,item.size,signal,'stale');
    if(payload.length!==item.size||index.get(item.path)?.revision!==revision)throw fail('stale');
    return payload.buffer;
  }

  async function wait(signal){
    signal?.throwIfAborted();
    if(!cursor)return;
    const pause=nextPoll-performance.now();
    if(pause>0)await delay(pause,signal);
    const prior=cursor;
    if(!prior)return;
    // Cursor-only notifications use Dropbox's simple CORS request format.
    const response=await post(notify,{'Content-Type':'text/plain; charset=dropbox-cors-hack'},
      JSON.stringify({cursor:prior,timeout:30}),signal);
    try{
      const data=await json(response,signal);
      if(typeof data.changes!=='boolean')throw fail('format');
      if(data.backoff>0)nextPoll=performance.now()+1000*data.backoff;
    }catch(error){
      if(error.code!=='stale')throw error;
      if(cursor===prior)cursor='';
    }
  }

  return {folderPath:()=>root,settings:()=>({appKey,path:root,quick}),withFolder,list,read,wait};
}
