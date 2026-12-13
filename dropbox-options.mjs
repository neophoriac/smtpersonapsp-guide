import {dropboxCallback} from './dropbox-browser.mjs';
import {getDropboxSettings,storeDropboxSettings,forgetDropboxSettings,onDropboxSettingsChange} from './dropbox-settings.mjs';

// The form owns the pending choice. Persist only the settings returned by
// the reader after the session has accepted the new connection.
export function bindDropboxOptions(page,signal,{resume,redraw,reset}){
  const one=selector=>page.querySelector(selector);
  const options=one('.dropbox-options'),remember=one('[data-remember-dropbox]');
  const quick=one('[data-quick-dropbox]'),setup=one('#dropbox-setup'),copy=one('[data-dropbox-copy]');
  const row=one('.dropbox-saved'),status=one('[data-dropbox-status]'),warning=row.querySelector('[role=alert]');
  const again=one('[data-dropbox-resume]'),forget=one('[data-dropbox-forget]');
  const submit=one('[data-cloud-submit]');
  const supported=globalThis.isSecureContext&&typeof BroadcastChannel==='function';
  let saved=getDropboxSettings();
  one('[data-dropbox-uri]').textContent=dropboxCallback;
  function signInMethod(){
    setup.hidden=!quick.checked||quick.parentElement.hidden||!!(saved?.quick&&one('[data-field=appKey]')?.value.trim()===saved.appKey);
    submit.textContent=quick.checked?'Sign in to Dropbox':'Start Dropbox sign-in';
  }
  quick.addEventListener('change',signInMethod,{signal});
  copy.addEventListener('click',async()=>{
    try{
      await navigator.clipboard.writeText(dropboxCallback);
      copy.textContent='Copied';
    }catch{
      window.getSelection()?.selectAllChildren(one('[data-dropbox-uri]'));
      copy.textContent='Copy the selected URL';
    }
  },{signal});
  function edit(){
    const appKey=one('[data-field=appKey]');
    appKey.value=saved?.appKey||'';
    one('[data-field=path]').value=saved?.path??'/SAVEDATA';
    remember.checked=!!saved;
    quick.checked=supported&&!!saved?.quick;
    quick.parentElement.hidden=!supported;
    options.hidden=false;
    copy.textContent='Copy URL';
    appKey.addEventListener('input',signInMethod);
    signInMethod();
  }
  function step(){
    quick.parentElement.hidden=true;
    setup.hidden=true;
  }
  function draw(mode,busy,connected){
    const attached=connected?.remote==='dropbox';
    row.hidden=(!saved&&warning.hidden)||!(mode==='dropbox'||(!connected&&mode==='local'));
    status.textContent=!saved?'':attached?'Dropbox settings saved in this browser':'Dropbox · App key and folder saved';
    again.hidden=!saved||attached||mode==='dropbox';
    again.textContent=saved?.quick&&supported?'Sign in to Dropbox':'Continue with Dropbox';
    forget.hidden=!saved;
    again.disabled=forget.disabled=remember.disabled=quick.disabled=busy;
  }
  function save(reader,keep){
    try{
      if(keep)storeDropboxSettings(reader.dropboxSettings());
      else if(saved)forgetDropboxSettings();
      saved=getDropboxSettings();
      warning.hidden=true;
    }catch{
      warning.hidden=false;
      warning.textContent=keep?'Sync is active. Allow site storage to remember the key and folder.':'Couldn’t remove Dropbox settings. Check your browser’s site storage permissions.';
    }
    redraw();
  }
  again.addEventListener('click',()=>resume(saved?.quick&&supported),{signal});
  forget.addEventListener('click',()=>{
    save(null,false);
    if(!saved)reset();
  },{signal});
  onDropboxSettingsChange(()=>{
    saved=getDropboxSettings();
    if(!saved)remember.checked=false;
    redraw();
  },signal);
  return {edit,step,draw,save,hide:()=>{options.hidden=true;},
    quick:()=>!options.hidden&&quick.checked&&!quick.parentElement.hidden,
    remember:()=>!options.hidden&&remember.checked};
}
