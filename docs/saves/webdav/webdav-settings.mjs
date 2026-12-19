// Browser preferences only. The reader, its credentials and any private
// folder path stay in memory. Never serialize form fields.
const key='persona:ulus10432:webdav:'+new URL('../../',import.meta.url).pathname;
// Remove the short-lived development build's encrypted credential store.
// The final implementation never creates or reads a credentials database.
try{
  if(location.protocol==='http:'&&['127.0.0.1','localhost','[::1]'].includes(location.hostname))
    globalThis.indexedDB?.deleteDatabase?.('persona-ulus10432-webdav');
}catch{}
const failure=()=>Object.assign(new Error('WebDAV preferences unavailable'),{code:'settings'});
const valid=ref=>typeof ref==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(ref);

// Keep conventional save-folder addresses only. An arbitrary path could
// include a username, a share token, or another private directory name.
function publicAddress(value){
  try{
    const url=new URL(value);
    if(!/^https?:$/.test(url.protocol)||url.username||url.password||url.hash||url.search)return '';
    if(!/^\/(?:(?:webdav|dav)\/)?(?:(?:PSP\/)?SAVEDATA\/?)?$/i.test(url.pathname))return '';
    return url.href;
  }catch{return '';}
}
export function getWebDAVSettings(){
  try{
    const entry=JSON.parse(localStorage.getItem(key));
    if(!entry||!valid(entry.ref))return null;
    return {ref:entry.ref,enabled:entry.enabled===true,url:publicAddress(entry.url),anonymous:entry.anonymous===true};
  }catch{throw failure();}
}
function write(entry){
  try{localStorage.setItem(key,JSON.stringify(entry));}
  catch{throw failure();}
}
export function storeWebDAVSettings(ref,{url,username,password}){
  if(!valid(ref))throw failure();
  write({ref,enabled:true,url:publicAddress(url),anonymous:!username&&!password});
}
export function setWebDAVEnabled(ref,enabled){
  if(!valid(ref)||typeof enabled!=='boolean')throw failure();
  const current=getWebDAVSettings();
  if(current?.ref===ref)write({...current,enabled});
}
export function forgetWebDAVSettings(ref){
  if(!valid(ref))throw failure();
  if(getWebDAVSettings()?.ref!==ref)return;
  try{localStorage.removeItem(key);}catch{throw failure();}
}
export function onWebDAVSettingsChange(fn,signal){
  window.addEventListener('storage',event=>{
    if(event.key===key||event.key===null)fn();
  },{signal});
}
