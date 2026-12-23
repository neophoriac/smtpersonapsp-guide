import {dropboxCallback} from './dropbox-browser.mjs';
import {dropboxSettings,getDropboxSettings,storeDropboxSettings,forgetDropboxSettings,onDropboxSettingsChange} from './dropbox-settings.mjs';

export const folderHint='Use any folder name. For Apps / your app / Persona, enter /Persona. Leave this blank if the slot folders are directly inside the app.';
export function folderValue(input){
  const path=input.value.trim();
  return path&&!path.startsWith('/')?'/'+path:path;
}

// The form owns the pending choice. Persist only the settings returned by
// the reader after the session has accepted the new connection.
export function bindDropboxOptions(page,signal,{redraw,reset,message}){
  const one=selector=>page.querySelector(selector);
  const options=one('.dropbox-options'),remember=one('[data-remember-dropbox]');
  const quick=one('[data-quick-dropbox]'),setup=one('#dropbox-setup'),copy=one('[data-dropbox-copy]');
  const method=one('.dropbox-method'),manual=one('[data-code-dropbox]'),registered=one('[data-dropbox-registered]');
  const row=one('.dropbox-saved'),status=one('[data-dropbox-status]'),warning=row.querySelector('[role=alert]');
  const forget=one('[data-dropbox-forget]');
  const auto=one('[data-dropbox-auto]'),autoHint=one('#dropbox-auto-hint');
  const submit=one('[data-cloud-submit]');
  const supported=globalThis.isSecureContext&&typeof BroadcastChannel==='function';
  let saved=getDropboxSettings(),stage;
  const keyHint='Find the app key under Settings in the Dropbox App Console. Keep the app secret private.';
  one('[data-dropbox-uri]').textContent=dropboxCallback;
  function signInMethod(){
    const known=!!saved?.quick&&one('[data-field=appKey]')?.value.trim()===saved.appKey;
    setup.hidden=!quick.checked||known;
    const ready=manual.checked||(quick.checked&&(setup.hidden||registered.checked));
    submit.hidden=!ready;
    remember.parentElement.hidden=!ready;
    submit.textContent=quick.checked?'Sign in to Dropbox':'Start Dropbox sign-in';
    if(!quick.checked&&!manual.checked)message('Choose a sign-in method to continue.');
    else if(!ready)message('');
    else message(manual.checked?'Dropbox will give you a one-time code to paste here.':'Your login ends when you reload or close this tab.');
  }
  for(const input of [manual,quick,registered])input.addEventListener('change',signInMethod,{signal});
  copy.addEventListener('click',async()=>{
    try{
      await navigator.clipboard.writeText(dropboxCallback);
      copy.textContent='Copied';
    }catch{
      window.getSelection()?.selectAllChildren(one('[data-dropbox-uri]'));
      copy.textContent='Copy the selected URL';
    }
  },{signal});
  function show(next){
    stage=next;
    const path=one('[data-field=path]');
    path.parentElement.hidden=next==='key';
    path.disabled=next==='key';
    options.hidden=next!=='method';
    if(next==='method'){
      method.hidden=!supported;
      quick.parentElement.hidden=!supported;
      if(!supported)manual.checked=true;
      signInMethod();
    }else{
      submit.hidden=false;
      submit.textContent='Continue';
      message(next==='key'?keyHint:folderHint);
    }
  }
  function edit(retry){
    const setup=retry||saved;
    const appKey=one('[data-field=appKey]'),path=one('[data-field=path]');
    appKey.value=setup?.appKey||'';
    path.value=setup?.path??'';
    remember.checked=retry?.remember??!!saved;
    registered.checked=retry?.registered??!!retry?.quick;
    quick.checked=supported&&!!setup?.quick;
    manual.checked=retry?.manual??(!!setup&&!quick.checked);
    copy.textContent='Copy URL';
    appKey.addEventListener('input',()=>{
      registered.checked=manual.checked=quick.checked=false;
      if(stage!=='key')show('key');
    });
    path.addEventListener('input',()=>{if(stage!=='folder')show('folder');});
    show(retry?.stage||(setup?'method':'key'));
  }
  // Only a completed method selection may start OAuth, even when Enter
  // submits the form while the corresponding button is hidden.
  function advance(){
    const key=one('[data-field=appKey]'),path=one('[data-field=path]');
    if(!key)return !submit.hidden;
    const appKey=key.value.trim();
    try{dropboxSettings({appKey,path:''});}
    catch{
      show('key');
      message('Check the app key in Dropbox Settings and paste just the key here.',true);
      key.focus();
      return false;
    }
    key.value=appKey;
    if(stage==='key'){
      show('folder');
      path.focus();
      return false;
    }
    try{path.value=dropboxSettings({appKey,path:folderValue(path)}).path;}
    catch{
      show('folder');
      message('Check the folder path. '+folderHint,true);
      path.focus();
      return false;
    }
    if(stage==='folder'){
      show('method');
      (supported?(quick.checked?quick:manual):remember).focus();
      return false;
    }
    return stage==='method'&&!submit.hidden;
  }
  function step(){
    stage=null;
    method.hidden=true;
    setup.hidden=true;
    submit.hidden=false;
    remember.parentElement.hidden=false;
    options.hidden=false;
  }
  function draw(mode,busy,connected){
    const attached=connected?.remote==='dropbox';
    row.hidden=mode!=='dropbox'||(!saved&&warning.hidden);
    status.textContent=!saved?'':attached?'Dropbox settings saved in this browser':'Dropbox · App key and folder saved';
    forget.hidden=!saved;
    auto.parentElement.hidden=!supported||!saved?.quick||mode!=='dropbox';
    auto.checked=!!saved?.reconnect;
    auto.disabled=busy;
    autoHint.hidden=auto.parentElement.hidden||!auto.checked;
    forget.disabled=remember.disabled=quick.disabled=manual.disabled=registered.disabled=busy;
  }
  auto.addEventListener('change',()=>{
    if(!saved?.quick)return;
    try{
      storeDropboxSettings({...saved,reconnect:auto.checked});
      saved=getDropboxSettings();
      warning.hidden=true;
    }catch{
      warning.hidden=false;
      warning.textContent='Couldn’t change auto-connect. Check your browser’s site storage permissions.';
    }
    redraw();
  },{signal});
  function save(reader,keep){
    try{
      if(keep){
        const next=reader.dropboxSettings();
        storeDropboxSettings({...next,reconnect:!!saved?.reconnect&&saved.appKey===next.appKey});
      }
      else if(saved)forgetDropboxSettings();
      saved=getDropboxSettings();
      warning.hidden=true;
    }catch{
      warning.hidden=false;
      warning.textContent=keep?'Sync is active. Allow site storage to remember the key and folder.':'Couldn’t remove Dropbox settings. Check your browser’s site storage permissions.';
    }
    redraw();
  }
  forget.addEventListener('click',()=>{
    if(!confirm('Forget the Dropbox app key and folder in this browser? Your save files will stay in Dropbox.'))return;
    save(null,false);
    if(!saved)reset();
  },{signal});
  onDropboxSettingsChange(()=>{
    saved=getDropboxSettings();
    if(!saved)remember.checked=false;
    redraw();
  },signal);
  function canReconnect(){
    return supported&&saved?.reconnect&&stage==='method'&&quick.checked&&remember.checked&&
      one('[data-field=appKey]')?.value===saved.appKey&&one('[data-field=path]')?.value===saved.path;
  }
  return {edit,step,draw,save,advance,canReconnect,hide:()=>{stage=null;options.hidden=true;submit.hidden=false;},
    draft:()=>({stage,quick:quick.checked,manual:manual.checked,registered:registered.checked,remember:remember.checked}),
    hasSettings:()=>!!saved,
    quick:()=>stage==='method'&&quick.checked,
    remember:()=>!options.hidden&&remember.checked};
}
