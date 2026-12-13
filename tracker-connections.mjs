import {direct,canMapDrive,connectionReady,openCloud,providers,forgetWebDAV,resumeWebDAV,isDropboxWatch} from './cloud-source.mjs';
import {getWebDAVSettings,onWebDAVSettingsChange} from './webdav-settings.mjs';
import {bindDropboxOptions,folderHint,folderValue} from './dropbox-options.mjs';
import {openDropboxPopup} from './dropbox-signin.mjs';

const messages={
  server:'Start the updated guide with Open Persona Guide.cmd and reconnect.',
  auth:'Access denied. Check your credentials and reconnect.',
  expired:'Connection expired. Connect again to resume syncing.',
  signin:'Sign in to WebDAV again. Your login was kept only in the running guide server.',
  upgrade:'Restart the local guide server to use automatic WebDAV reconnect.',
  settings:'Can’t access saved WebDAV settings. Allow site storage or uncheck Remember WebDAV to connect once.',
  config:'Check the folder address and connection settings.',
  insecure:'Open the guide over HTTPS to connect directly.',
  cors:'Can’t reach WebDAV. Check the address, enable CORS on the server and allow local network access in your browser. For HTTPS, use a certificate your browser trusts.',
  missing:'No US Persona saves found. Select the parent SAVEDATA folder.',
  mapped:'Windows can’t read this mapped drive. Open it in File Explorer, check the letter and reconnect.',
  retry:'Can’t reach the source. Check the connection and try again.',
  format:'Check the folder listing and the US PSP save format.',
  crypto:'This browser could not decrypt the save.',
  stale:'The save changed during the read. Try again.',
  limit:'Too many open connections. Disconnect unused sources.',
  cancelled:'Source changed. Try connecting again.',
  popup:'Allow popups for this guide or choose One-time code.',
  popupBlocked:'Your browser blocked automatic sign-in. Select Sign in to Dropbox to connect now. Allow popups for this site to reconnect next time.',
  popupDenied:'Dropbox didn’t approve the connection. Try signing in again or choose One-time code.',
  popupTimeout:'Quick sign-in timed out. Check the redirect URL in your Dropbox app or choose One-time code.'
};
export function connectionError(code,system,provider){
  if(provider==='dropbox'&&code==='missing')return 'No US Persona saves found. Choose the Dropbox folder that contains the ULUS10432 folders.';
  if(provider==='mapped'){
    if(code==='config')return 'Enter the mapped drive letter shown in File Explorer, such as Z:.';
    if(code==='missing')return 'No US Persona saves found. Check the drive for ULUS10432 folders at the top level, in SAVEDATA or in PSP\\SAVEDATA.';
    if(code==='retry')return 'Couldn’t read the mapped drive. Check that the server is running and open the drive in File Explorer.';
  }
  if(direct&&code==='expired')return 'Sign in again to continue syncing. Reloading the guide clears your login.';
  if(direct&&code==='signin')return 'Sign in to WebDAV again. Reloading the guide clears your login.';
  if(code==='empty')return system?'Waiting for ULUS10432SYSI.':'Waiting for a numbered slot.';
  if(code==='invalid')return messages.format;
  return messages[code]||messages.retry;
}

function field(label,key,hint='',type='text',required=true){
  return '<label>'+label+'<input autocomplete="off" spellcheck="false" autocapitalize="off" type="'+type+
    '" data-field="'+key+'" placeholder="'+hint+'" '+(required?'required':'')+'></label>';
}
const folderInput=field('Folder inside the app','path','e.g. /Persona','text',false);
const forms={
  mapped:field('Drive letter','drive','Z:'),
  webdav:field('SAVEDATA folder URL','url','https://server.example/PSP/SAVEDATA/','url')+
    field('Username (optional)','username','','text',false)+field('App password (optional)','password','','password',false),
  dropbox:field('Dropbox app key','appKey')+folderInput,
};
const hints=()=>({
  mapped:'Uses the drive you connected in File Explorer. The guide remembers the letter and reads only Persona saves.',
  dropbox:'Read-only access · Leave the path blank for the app root.',
  webdav:direct?'Enable CORS on the server and allow local network access. Use HTTPS for passwords. Your login lasts until you reload or close this page.':'Your login stays in memory until the guide server restarts. Use HTTPS for private connections.'
});
const buttons={mapped:'Connect drive',webdav:'Connect WebDAV',dropbox:'Start Dropbox sign-in'};

export function bindConnections(page,session,signal){
  const one=selector=>page.querySelector(selector);
  for(const button of page.querySelectorAll('.sync-info')){
    const dialog=one('#'+button.getAttribute('aria-controls'));
    button.addEventListener('click',()=>{
      dialog.showModal();
      dialog.scrollTop=0;
    },{signal});
    dialog.querySelector('button').addEventListener('click',()=>dialog.close(),{signal});
    dialog.addEventListener('click',event=>{
      if(event.target!==dialog)return;
      const {left,right,top,bottom}=dialog.getBoundingClientRect();
      if(event.clientX<left||event.clientX>right||event.clientY<top||event.clientY>bottom)dialog.close();
    },{signal});
  }
  const dismissHelp=()=>one('.sync-help[open]')?.close();
  window.addEventListener('hashchange',dismissHelp,{signal});
  signal.addEventListener('abort',dismissHelp,{once:true});
  const options=Array.from(page.querySelectorAll('[data-connection]'));
  const form=one('.connection-form'),fields=one('.connection-fields');
  const output=form.querySelector('output'),submit=one('[data-cloud-submit]'),cancel=one('[data-cloud-cancel]');
  const active=one('.connection-active'),refresh=one('[data-cloud-refresh]'),disconnect=one('[data-cloud-disconnect]');
  const changeFolder=one('[data-dropbox-folder]');
  const local=one('.sync-primary'),driveDrop=one('[data-browser-drive]');
  const driveState=one('[data-drive-state]'),driveHelp=one('[data-drive-help]');
  const dropInstructions=driveHelp.textContent;
  const memory=one('.webdav-saved'),remember=one('[data-remember-webdav]');
  const resume=one('[data-webdav-resume]'),forget=one('[data-webdav-forget]');
  const warning=memory.querySelector('[role=alert]');
  let mode='local',connected,editing=false,attempt,pending,busy=false,authorized=false,initial=true;
  let savedRef,savedAddress='',needsLogin=false;
  const dropbox=bindDropboxOptions(page,signal,{
    message,
    redraw:drawMemory,
    resume(quick){
      choose('dropbox');
      if(quick)form.requestSubmit();
      else submit.focus();
    },
    reset(){
      if(mode==='dropbox'&&editing)choose(mode);
      (one('[data-field=appKey]')||options.find(el=>el.dataset.connection===mode))?.focus();
    }
  });
  function drawMemory(){
    if(direct)dropbox.draw(mode,busy,connected);
    const attached=savedRef&&connected?.ref===savedRef;
    memory.hidden=!savedRef||!(mode==='webdav'||(!connected&&mode==='local'));
    resume.hidden=!!attached;
    resume.disabled=busy;
    resume.textContent=needsLogin?'Sign in to WebDAV':'Reconnect WebDAV';
    forget.disabled=busy;
    const savedStatus=savedAddress?'WebDAV · Address remembered':'WebDAV · Settings remembered';
    one('[data-webdav-status]').textContent=attached?(needsLogin?savedStatus:'Auto-reconnect on'):'WebDAV · Disconnected';
  }
  function loadMemory(){
    let saved;
    try{saved=getWebDAVSettings();}catch{}
    savedRef=saved?.ref;
    savedAddress=saved?.url||'';
    needsLogin=direct&&(!saved?.anonymous||!savedAddress);
    drawMemory();
  }
  connectionReady.then(()=>{
    if(signal.aborted)return;
    const supportsDrop=!!(globalThis.DataTransferItem?.prototype.webkitGetAsEntry||globalThis.DataTransferItem?.prototype.getAsEntry);
    one('[data-connection=mapped]').hidden=!canMapDrive&&!supportsDrop;
    const tip=one('[data-drive-tip]');
    if(canMapDrive){
      tip.textContent='If the browser blocks a network drive, choose Mapped drive above.';
    }else if(supportsDrop){
      tip.textContent='For a network drive, choose Mapped drive and drag the drive or SAVEDATA folder there.';
    }
    tip.hidden=!tip.textContent;
    loadMemory();
  });
  onWebDAVSettingsChange(loadMemory,signal);
  function message(text,problem=false){
    output.textContent=text;
    output.classList.toggle('save-error',problem);
  }
  function stop(){
    attempt?.abort();attempt=null;
    pending?.close();pending=null;
    busy=false;authorized=false;
    dropbox.hide();
    fields.replaceChildren();
    submit.disabled=false;cancel.hidden=true;
    message('');
  }
  function choose(name,replace=false){
    stop();
    mode=name;
    const useDrop=name==='mapped'&&!canMapDrive;
    editing=name!=='local'&&!useDrop&&(replace||name!==connected?.remote);
    driveDrop.hidden=!useDrop;
    for(const button of options)button.setAttribute('aria-pressed',String(button.dataset.connection===mode));
    local.hidden=name!=='local'||(one('[data-folder-connect]').hidden&&one('[data-folder-drop]').hidden);
    form.hidden=!editing;
    remember.parentElement.hidden=name!=='webdav';
    drawMemory();
    if(editing){
      cancel.hidden=!replace;
      fields.innerHTML=forms[name];
      fields.dataset.provider=name;
      if(name==='mapped'){
        const drive=one('[data-field=drive]');
        drive.value=connected?.drive||'Z:';
        drive.maxLength=3;
        drive.addEventListener('focus',()=>drive.select(),{once:true});
      }
      if(name==='webdav'){
        one('[data-remember-label]').textContent=direct?'Remember the server address on this device':'Remember this server and reconnect automatically';
        loadMemory();
        remember.checked=true;
        one('[data-field=url]').value=savedAddress;
      }
      submit.textContent=buttons[name];
      if(name==='dropbox'&&direct)dropbox.edit();
      else message(hints()[name]);
    }
  }
  function codeStep(source){
    if(direct)dropbox.step();
    const link=document.createElement('a');
    link.href=source.url;link.target='_blank';link.rel='noopener noreferrer';
    link.textContent='Authorize on Dropbox';
    fields.dataset.provider='code';
    fields.innerHTML=field('One-time code','code','','password');
    fields.prepend(link);
    submit.textContent='Connect Dropbox';
    if(direct){
      const input=one('[data-field=code]');
      input.parentElement.hidden=input.disabled=submit.hidden=true;
      function reveal(){
        if(!input.disabled||!link.isConnected)return;
        input.parentElement.hidden=input.disabled=false;
        message('Allow read access on Dropbox, then paste the one-time code here.');
        input.focus();
      }
      link.addEventListener('click',reveal);
      link.addEventListener('auxclick',event=>{if(event.button===1)reveal();});
      input.addEventListener('input',()=>{submit.hidden=!input.value.trim();});
      message('Open Dropbox to get a one-time code.');
    }else{
      message('Open Dropbox, allow read access and paste the code here.');
    }
    link.focus();
  }
  function showFolder(path){
    dropbox.step();
    fields.dataset.provider='folder';
    fields.innerHTML=folderInput;
    const input=one('[data-field=path]');
    input.value=path;
    input.focus();
  }
  changeFolder.addEventListener('click',()=>{
    if(!connected?.withFolder)return;
    choose('dropbox',true);
    showFolder(connected.folderPath());
    submit.textContent='Use folder';
    message(folderHint);
  },{signal});
  for(const button of options)button.addEventListener('click',()=>{
    if(mode!==button.dataset.connection)choose(button.dataset.connection);
  },{signal});
  cancel.addEventListener('click',()=>{
    const changing=fields.dataset.provider==='folder';
    choose(mode);
    (fields.querySelector('input')||(changing?changeFolder:change))?.focus();
  },{signal});
  // Connecting replaces both watches. Never resume over a paused,
  // separately imported, forgotten or newly selected source.
  function stillFollowing(ref){
    const state=session.snapshot();
    return isDropboxWatch(state)&&[state,state.system].every(w=>
      w.cloudRef===ref&&w.follow&&!w.source&&!w.busy);
  }
  // Called once after both saved watches have finished restoring. Never
  // retry from rendering, failed reads, tab focus or hash navigation.
  function reconnectOnOpen(){
    if(signal.aborted||!direct||mode!=='dropbox'||!dropbox.canReconnect())return;
    const ref=session.snapshot().cloudRef;
    if(!stillFollowing(ref))return;
    function start(){
      if(document.hidden)return;
      document.removeEventListener('visibilitychange',start);
      if(!signal.aborted&&!busy&&mode==='dropbox'&&dropbox.canReconnect()&&stillFollowing(ref))connect(false,ref);
    }
    if(document.hidden)document.addEventListener('visibilitychange',start,{signal});
    else start();
  }
  async function connect(reuse=false,autoRef=null){
    if(busy||form.hidden)return;
    if(direct&&mode==='dropbox'&&!dropbox.advance())return;
    const job=attempt=new AbortController();
    const values={};
    const keep=mode==='webdav'&&remember.checked;
    const rememberDropbox=dropbox.remember();
    const quick=direct&&mode==='dropbox'&&dropbox.quick();
    let popup;
    for(const input of fields.querySelectorAll('[data-field]')){
      const k=input.dataset.field;
      values[k]=k==='password'?input.value:k==='path'&&mode==='dropbox'?folderValue(input):input.value.trim();
      if(input.type==='password')input.value='';
    }
    busy=true;submit.disabled=true;cancel.hidden=false;
    drawMemory();
    message('Checking connection…');
    try{
      if(fields.dataset.provider==='folder'){
        // Validate on a separate reader. Cancelling or failing must leave
        // both watches and the current folder's notification cursor intact.
        const next=(pending||connected).withFolder(values.path);
        pending?.close();
        pending=next;
        authorized=true;
      }else if(reuse){
        const source=await resumeWebDAV(savedRef);
        if(job.signal.aborted){source.release();return;}
        pending=source;
      }else if(pending){
        if(!authorized){
          await pending.authorize(values.code);
          if(job.signal.aborted)return;
          authorized=true;
          fields.replaceChildren();
        }else pending.invalidate();
      }else{
        if(quick){
          popup=openDropboxPopup();
          values.quick=true;
          for(const input of fields.querySelectorAll('input'))input.readOnly=true;
          message(autoRef?'Reconnecting to Dropbox… Check the Dropbox window if it asks you to sign in.':
            'Sign in through the Dropbox window. If it’s closed, choose Cancel and try again.');
        }
        const source=await openCloud(mode,values,job.signal);
        if(job.signal.aborted){source.close();return;}
        pending=source;
        if(mode==='dropbox'){
          if(!popup){codeStep(source);return;}
          const code=await popup.code(source.url,job.signal);
          if(job.signal.aborted)return;
          await source.authorize(code);
          if(job.signal.aborted)return;
          if(autoRef&&(!stillFollowing(autoRef)||!dropbox.canReconnect())){
            choose('dropbox');
            return;
          }
          authorized=true;
          dropbox.step();
          fields.replaceChildren();
        }
      }
      if(job.signal.aborted)return;
      message('Reading saves…');
      const selected=pending;
      await session.connectCloud(selected,keep?values:null);
      if(!signal.aborted&&selected.remote==='webdav'&&connected===selected){
        loadMemory();
      }
      if(!signal.aborted&&selected.dropboxSettings&&connected===selected)dropbox.save(selected,rememberDropbox);
      if(!autoRef&&connected===selected&&mode===selected.remote)refresh.focus({preventScroll:true});
    }catch(error){
      if(job.signal.aborted)return;
      const code=error?.code;
      if(mode==='dropbox'&&code==='config'){
        message((fields.dataset.provider==='folder'?'Check the folder path. ':'Check your Dropbox app key and folder path. ')+folderHint,true);
        return;
      }
      if(authorized&&['missing','format','stale','retry'].includes(code)){
        if(pending?.withFolder&&fields.dataset.provider!=='folder')showFolder(pending.folderPath());
        submit.textContent='Check Dropbox again';
        message(code==='missing'?'No Persona saves here yet. Upload the numbered folders or correct the path inside the app, then check again.':connectionError(code),true);
        return;
      }
      if(quick&&!authorized){
        pending?.close();pending=null;
      }else if(mode==='dropbox')choose('dropbox',true);
      else{pending?.close();pending=null;}
      message(connectionError(autoRef&&code==='popup'?'popupBlocked':code,false,mode),true);
    }finally{
      popup?.close();
      if(attempt===job){
        if(quick)for(const input of fields.querySelectorAll('input'))input.readOnly=false;
        busy=false;submit.disabled=false;cancel.hidden=!pending&&mode!==connected?.remote;
        drawMemory();
      }
    }
  }
  form.addEventListener('submit',e=>{e.preventDefault();connect();},{signal});
  resume.addEventListener('click',()=>{
    choose('webdav',true);
    if(needsLogin)one(savedAddress?'[data-field=username]':'[data-field=url]').focus();
    else connect(true);
  },{signal});
  forget.addEventListener('click',async()=>{
    const ref=savedRef;
    if(!ref||busy)return;
    forget.disabled=true;
    warning.hidden=true;
    try{
      await forgetWebDAV(ref,signal);
      if(signal.aborted)return;
      if(connected?.ref===ref)session.disconnectCloud();
      loadMemory();
      if(mode==='webdav')choose('webdav');
      options.find(el=>el.dataset.connection===mode)?.focus({preventScroll:true});
    }catch{
      warning.hidden=false;
      warning.textContent=direct?'Couldn’t remove the address. Check your site storage permissions.':'Couldn’t forget WebDAV. Check the guide server and try again.';
    }finally{forget.disabled=false;}
  },{signal});
  const change=one('[data-cloud-change]');
  change.addEventListener('click',()=>{
    choose(connected.remote,true);
    fields.querySelector('input')?.focus();
  },{signal});
  refresh.addEventListener('click',async()=>{
    const state=session.snapshot();
    await Promise.all([[state,'slot'],[state.system,'system']].map(([value,role])=>{
      if(!value.source?.remote)return;
      return session.read(value.follow?'refresh':'reconnect',null,role);
    }));
  },{signal});
  disconnect.addEventListener('click',()=>{
    session.disconnectCloud();
    options.find(el=>el.dataset.connection===mode)?.focus();
  },{signal});
  signal.addEventListener('abort',stop,{once:true});
  function draw(state){
    const source=[state.source,state.system.source].find(s=>s?.remote);
    if(initial){
      initial=false;
      if(direct&&!state.source&&!state.system.source&&[state,state.system].some(w=>w.follow&&isDropboxWatch(w)))choose('dropbox');
    }
    if(connected!==source){
      const previous=connected;
      connected=source;
      if(source){
        if(pending===source)pending=null;
        choose(source.remote);
      }else if(previous&&driveDrop.hidden)choose('local');
    }
    // Both folder tabs accept real browser entries. On a static site the
    // mapped tab shows the scope of the grant instead of asking for a path.
    const dropped=s=>s.source&&!s.source.persistent&&!s.source.remote&&s.follow;
    const watches=[state,state.system].filter(dropped);
    const liveDrops=watches.filter(w=>w.live);
    driveDrop.dataset.following=String(liveDrops.length>0);
    driveState.textContent=!watches.length?'Drop save folders here':!liveDrops.length?'Waiting for saves':
      liveDrops.length===2?'Live · Numbered and system saves':liveDrops[0]===state?'Live · Numbered saves':'Live · System save';
    driveHelp.textContent=liveDrops.length?
      (watches.some(w=>w.source.selected||w.source.name!=='SAVEDATA')?
        'Only dropped folders are followed. Drop them together again after reloading or creating a new slot.':
        'Following the save folder, including new slots. Drop it again after reloading.'):dropInstructions;
    active.hidden=!source;
    if(!source)return;
    const roles=[state,state.system].filter(s=>s.source===source);
    const paused=roles.some(s=>!s.follow);
    const description=roles.length===2?'Numbered and system saves':state.source===source?'Numbered saves':'System save';
    const status=paused?'Paused':roles.every(s=>s.live)?'Live':roles.some(s=>s.live)?'Partly synced':'Waiting';
    const label=source.drive?'Mapped drive '+source.drive:providers[source.remote];
    one('[data-cloud-summary]').textContent=label+' · '+status+' · '+description;
    refresh.disabled=roles.some(s=>s.busy);
    const signIn=roles.some(s=>s.problem==='signin');
    const reconnect=roles.some(s=>['expired','auth','settings'].includes(s.problem));
    changeFolder.hidden=!source.withFolder||reconnect;
    change.textContent=signIn?'Sign in':reconnect?'Reconnect':source.withFolder?'Change account':'Change';
    refresh.textContent=paused?'Resume':'Refresh';
  }
  return {draw,reconnectOnOpen};
}
