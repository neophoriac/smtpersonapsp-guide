// Separate guide installations can share one GitHub Pages origin.
const storageKey='persona:ulus10432:dropbox:'+new URL('../../',import.meta.url).pathname;
const invalid=()=>Object.assign(new Error('Invalid Dropbox settings'),{code:'config'});

export function rootPath(path){
  if(typeof path!=='string'||path.length>2000||/[\\:\x00-\x1f\x7f]/.test(path))throw invalid();
  const root=path.trim().replace(/\/$/,'');
  if(!root)return '';
  if(!root.startsWith('/')||
    root.slice(1).split('/').some(s=>!s||s==='.'||s==='..'))throw invalid();
  return root;
}

// Keep an explicit allowlist in both directions. Never serialize a reader,
// form, authorization URL or OAuth response.
export function dropboxSettings({appKey,path,quick=false,reconnect=false}){
  if(typeof appKey!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(appKey)||
    typeof quick!=='boolean'||typeof reconnect!=='boolean')throw invalid();
  return {appKey,path:rootPath(path),quick,...(quick&&reconnect?{reconnect:true}:{})};
}

export function getDropboxSettings(){
  try{
    const saved=localStorage.getItem(storageKey);
    return saved?dropboxSettings(JSON.parse(saved)):null;
  }catch{return null;}
}
export function storeDropboxSettings(settings){
  localStorage.setItem(storageKey,JSON.stringify(dropboxSettings(settings)));
}
export function forgetDropboxSettings(){localStorage.removeItem(storageKey);}
export function onDropboxSettingsChange(fn,signal){
  window.addEventListener('storage',event=>{
    if(event.key===storageKey||event.key===null)fn();
  },{signal});
}
