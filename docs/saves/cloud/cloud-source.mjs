import * as loopback from './cloud-loopback.mjs';
import * as browser from './cloud-direct.mjs';

export const providers={dropbox:'Dropbox',webdav:'WebDAV',mapped:'Mapped drive'};
export {isDropboxWatch} from './cloud-direct.mjs';
export let canMapDrive=false;

// Only the bundled launcher advertises the optional local reader service.
// A static HTTPS site must never probe the PC or forward credentials to
// the website. A plain localhost development server works like Pages too.
async function useBrowser(){
  if(typeof document==='undefined'||!document.baseURI)return false;
  if(location.protocol!=='http:'||!['localhost','127.0.0.1','[::1]'].includes(location.hostname))return true;
  try{
    const response=await fetch(new URL('../../manifest.json',import.meta.url),{
      method:'HEAD',mode:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(2500)
    });
    const launcher=response.ok&&response.headers.get('X-Persona-Sources')==='2';
    canMapDrive=launcher&&response.headers.get('X-Persona-Mapped')==='1';
    return !launcher;
  }catch{return true;}
}
export let direct=true;
const ready=useBrowser().then(enabled=>{
  direct=enabled;
  return enabled?browser:loopback;
});
export const connectionReady=ready.then(()=>direct);
export async function openCloud(provider,fields,signal){
  if(!Object.hasOwn(providers,provider))throw Object.assign(new Error('Unknown source'),{code:'config'});
  const transport=await ready;
  signal?.throwIfAborted();
  if(provider==='mapped'&&!canMapDrive)throw Object.assign(new Error('Use the Windows launcher'),{code:'server'});
  return transport.openCloud(provider,fields,signal);
}
export async function restoreCloud(refs){return (await ready).restoreCloud(refs,canMapDrive);}
export async function resumeWebDAV(ref){return (await ready).resumeWebDAV(ref);}
export async function forgetWebDAV(ref,signal){return (await ready).forgetWebDAV(ref,signal);}
