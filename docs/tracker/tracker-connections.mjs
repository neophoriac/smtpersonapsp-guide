import {direct,canMapDrive,connectionReady,openCloud,providers,forgetWebDAV,resumeWebDAV,isDropboxWatch} from '../saves/cloud/cloud-source.mjs';
import {getWebDAVSettings,onWebDAVSettingsChange} from '../saves/webdav/webdav-settings.mjs';
import {bindDropboxOptions,folderHint,folderValue} from '../saves/dropbox/dropbox-options.mjs';
import {openDropboxPopup} from '../saves/dropbox/dropbox-signin.mjs';
import {method,watchMethod,issueLabel,syncStatus} from './tracker-sync-status.mjs';

const messages={
  server:'Start the updated guide with Open Persona Guide.cmd and reconnect.',
  auth:'Check your sign-in details.',
  expired:'Connection expired. Connect again to resume syncing.',
  signin:'Sign in to WebDAV again.',
  upgrade:'Restart the local guide server to use automatic WebDAV reconnect.',
  settings:'Allow site storage or turn off Remember.',
  config:'Check the folder address and connection settings.',
  insecure:'Open the guide over HTTPS to connect directly.',
  cors:'Check the WebDAV address.',
  missing:'No US Persona saves found. Select the parent SAVEDATA folder.',
  mapped:'Open the drive in File Explorer and retry.',
  retry:'Can’t reach the source. Check the connection and try again.',
  format:'Check the folder listing and the US PSP save format.',
  crypto:'This browser could not decrypt the save.',
  stale:'The save changed during the read. Try again.',
  limit:'Too many open connections. Disconnect unused sources.',
  cancelled:'Source changed. Try connecting again.',
  popup:'Allow popups for this guide or choose One-time code.',
  popupBlocked:'Your browser blocked automatic sign-in. Allow popups or sign in manually.',
  popupDenied:'Dropbox didn’t approve the connection. Try signing in again or choose One-time code.',
  popupTimeout:'Sign-in timed out. Retry or use a one-time code.'
};
function connectionError(code,provider){
  if(provider==='webdav'){
    if(code==='cors')return 'Can’t reach WebDAV. Check the folder URL, server and CORS settings.';
    if(code==='server')return 'Can’t reach the local guide server. Restart it with Open Persona Guide.cmd and reconnect.';
    if(code==='retry')return 'WebDAV didn’t respond as expected. Check that the server is running.';
    if(code==='auth')return 'WebDAV denied access. Check your username and folder permissions.';
    if(code==='config')return 'Check the WebDAV folder URL and enter your login in the separate fields.';
  }
  if(provider==='dropbox'&&code==='missing')return 'Select the folder containing your ULUS10432 folders.';
  if(provider==='mapped'){
    if(code==='config')return 'Enter the mapped drive letter shown in File Explorer, such as Z:.';
    if(code==='missing')return 'Check the drive for ULUS10432 save folders.';
    if(code==='retry')return messages.mapped;
  }
  if(direct&&code==='expired')return 'Sign in again to resume syncing.';
  if(code==='invalid')return messages.format;
  return messages[code]||messages.retry;
}

function field(label,key,hint='',type='text',required=true){
  return '<label>'+label+'<input name="'+key+'" autocomplete="'+(key==='code'?'one-time-code':'off')+'" spellcheck="false" autocapitalize="off" type="'+type+
    '" data-field="'+key+'" '+(hint?'placeholder="'+hint+'…" ':'')+(required?'required':'')+'></label>';
}
const folderInput=field('Folder inside the app','path','e.g. /Persona','text',false);
const forms={
  mapped:field('Drive letter','drive','Z:'),
  webdav:field('SAVEDATA folder URL','url','https://server.example/PSP/SAVEDATA/','url')+
    field('Username (optional)','username','','text',false)+field('App password (optional)','password','','password',false),
  dropbox:`<div class="dropbox-key">
    <label for="dropbox-app-key">Dropbox app key</label>
    <button type="button" data-app-help aria-controls="sync-help-dropbox" aria-haspopup="dialog">Set up a Dropbox app</button>
    <input id="dropbox-app-key" name="appKey" data-field="appKey" autocomplete="off" spellcheck="false" autocapitalize="off" required>
  </div>`+folderInput,
};
const hints={
  mapped:'Uses the drive you connected in File Explorer. The guide remembers the letter and reads only Persona saves.',
  dropbox:'Use the app key and keep the app secret private. Leave the folder blank for the app root.',
  webdav:'Use HTTPS for passwords.'
};
const buttons={mapped:'Connect drive',webdav:'Connect WebDAV',dropbox:'Start Dropbox sign-in'};

function bindSaveDialogs(page,signal){
  connectionReady.then(()=>{
    if(signal.aborted)return;
    const host=direct?'browser':'launcher';
    for(const element of page.querySelectorAll('[data-sync-host]')){
      if(element.dataset.syncHost===host)element.hidden=false;
      else element.remove();
    }
  });
  page.addEventListener('click',event=>{
    const button=event.target.closest('.sync-info,[data-app-help],[data-manage-saves]');
    if(!button)return;
    const dialog=page.querySelector('#'+button.getAttribute('aria-controls'));
    dialog.showModal();
    dialog.scrollTop=0;
  },{signal});
  const dialogs=page.querySelectorAll('dialog.sync-help,dialog.save-manager');
  for(const dialog of dialogs){
    dialog.querySelector('header button').addEventListener('click',()=>dialog.close(),{signal});
    dialog.addEventListener('click',event=>{
      if(event.target!==dialog)return;
      const {left,right,top,bottom}=dialog.getBoundingClientRect();
      if(event.clientX<left||event.clientX>right||event.clientY<top||event.clientY>bottom)dialog.close();
    },{signal});
  }
  // Cross-reference the same example without navigating away from the form.
  const link=page.querySelector('[data-folder-example]');
  link.addEventListener('click',()=>{
    link.closest('dialog').close();
    const dialog=page.querySelector('#sync-help-local');
    const example=dialog.querySelector('#folder-webdav-example');
    example.open=true;
    dialog.showModal();
    const heading=example.querySelector('summary');
    heading.focus({preventScroll:true});
    heading.scrollIntoView({block:'start'});
  },{signal});
  const dismiss=()=>{for(const dialog of dialogs)if(dialog.open)dialog.close();};
  page.closest('#guide').addEventListener('reader-leave',dismiss,{signal});
  signal.addEventListener('abort',dismiss,{once:true});
}

export function bindConnections(page,session,signal,onMethodChange){
  const one=selector=>page.querySelector(selector);
  bindSaveDialogs(page,signal);
  const options=Array.from(page.querySelectorAll('[data-connection]'));
  const statuses=page.querySelectorAll('[data-method-status]');
  const notice=one('[data-sync-notice]');
  // An unsuccessful first connection has no attached watch. Keep only the
  // error code for that method, never the address or credentials.
  const setupIssues=new Map();
  // Keep only unfinished public fields while browsing other methods. Never
  // retain a form, credentials, authorization codes or a pending reader.
  const drafts=new Map();
  let edited=false;
  const selectedButton=()=>options.find(el=>el.dataset.connection===method(mode));
  const form=one('.connection-form'),fields=one('.connection-fields');
  const output=form.querySelector('output'),submit=one('[data-cloud-submit]'),cancel=one('[data-cloud-cancel]');
  const active=one('.connection-active'),refresh=one('[data-cloud-refresh]'),disconnect=one('[data-cloud-disconnect]');
  const actions=one('[data-cloud-actions]'),check=one('[data-disconnect-check]'),keep=one('[data-keep-connected]');
  const changeFolder=one('[data-dropbox-folder]');
  const local=one('.sync-primary'),enterDrive=one('[data-enter-drive]');
  const folderControls=[local,one('.folder-options')];
  const workspace=one('.source-workspace');
  const changes=one('.cloud-changes');
  const memory=one('.webdav-saved'),remember=one('[data-remember-webdav]');
  const resume=one('[data-webdav-resume]'),forget=one('[data-webdav-forget]');
  const warning=memory.querySelector('[role=alert]');
  let mode='local',connected,editing=false,attempt,pending,busy=false,authorized=false,initial=true;
  let codeSetup;
  let savedRef,savedAddress='',needsLogin=false;
  const dropbox=bindDropboxOptions(page,signal,{
    message,
    redraw:drawMemory,
    reset(){
      drafts.delete('dropbox');
      if(mode==='dropbox'&&editing)choose(mode);
      (one('[data-field=appKey]')||selectedButton())?.focus();
    }
  });
  function drawMemory(){
    // Browsing another provider leaves the current reader running in the
    // background. Only its own tab should offer actions on that reader.
    active.hidden=!connected||method(connected.remote)!==method(mode);
    changes.hidden=active.hidden||editing||!check.hidden;
    enterDrive.hidden=!canMapDrive||mode==='mapped'||connected?.remote==='mapped';
    if(direct)dropbox.draw(mode,busy,connected);
    const attached=savedRef&&connected?.ref===savedRef;
    // Reserve room on every tab when a saved setup or mapped drive has
    // additional controls. Switching methods doesn't change that space.
    workspace.toggleAttribute('data-saved-setup',direct&&dropbox.hasSettings()&&connected?.remote!=='dropbox');
    workspace.toggleAttribute('data-server-setup',!!savedRef&&!attached);
    workspace.toggleAttribute('data-mapped-drive',connected?.remote==='mapped');
    memory.hidden=!savedRef||mode!=='webdav';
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
    loadMemory();
  });
  onWebDAVSettingsChange(loadMemory,signal);
  function message(text,problem=false){
    output.textContent=text;
    output.classList.toggle('save-error',problem);
    if(problem&&workspace.scrollHeight>workspace.clientHeight&&output.getBoundingClientRect().bottom>workspace.getBoundingClientRect().bottom){
      output.scrollIntoView({block:'nearest'});
    }
  }
  function setupHint(name){
    message(hints[name]);
    if(name!=='webdav')return;
    // The full instructions also live in the WebDAV help dialog.
    const detail=document.createElement('span');
    detail.className='setup-detail';
    detail.textContent=direct?' Enable CORS on the server and allow local network access. Your login lasts until you reload or close this page.':
      ' Your login stays in memory until the guide server restarts.';
    output.append(detail);
  }
  function drawRail(state){
    const watches=[state,state.system];
    const folderFailure=watches.find(w=>w.inputIssue?.kind==='folder')?.inputIssue;
    const announcements=[];
    for(const node of statuses){
      const key=node.dataset.methodStatus;
      const readers=watches.filter(w=>watchMethod(w)===key);
      const attemptError=setupIssues.get(key)||(key==='local'&&folderFailure?.code);
      const {label,issue}=attemptError?{label:issueLabel(attemptError),issue:true}:syncStatus(readers,state.system);
      const text=node.querySelector('span');
      if(text.textContent!==label)text.textContent=label;
      node.toggleAttribute('data-issue',issue);
      node.toggleAttribute('data-live',!issue&&label==='Live');
      node.hidden=!label;
      if(label)announcements.push((key==='local'?'Folder':providers[key])+' · '+label);
    }
    const message=announcements.join('. ');
    if(notice.textContent!==message)notice.textContent=message;
  }
  function clearSetupIssue(){
    if(setupIssues.delete(method(mode)))drawRail(session.snapshot());
  }
  function clearAddressError(){
    const field=one('[data-field=url]');
    if(!field?.hasAttribute('aria-invalid'))return;
    field.removeAttribute('aria-invalid');
    field.removeAttribute('aria-describedby');
    message('');
  }
  function addressError(){
    const field=one('[data-field=url]');
    output.id='save-address-error';
    field.setAttribute('aria-invalid','true');
    field.setAttribute('aria-describedby',output.id);
    message('Enter the full WebDAV folder URL starting with https:// or http://.',true);
    field.focus();
  }
  form.addEventListener('input',event=>{
    edited=true;
    if(event.target.matches('[data-field=url]'))clearAddressError();
    clearSetupIssue();
  },{signal});
  function stop(){
    attempt?.abort();attempt=null;
    pending?.close();pending=null;
    codeSetup=null;
    busy=false;authorized=false;edited=false;
    dropbox.hide();
    fields.replaceChildren();
    submit.disabled=false;cancel.hidden=true;
    message('');
  }
  function saveDraft(){
    if(!editing||!edited)return;
    const value=key=>one('[data-field='+key+']')?.value;
    if(mode==='webdav'){
      const url=value('url');
      if(!/[@?#]/.test(url)&&(!url.includes(':')||/^https?:/i.test(url)))drafts.set(mode,{url,remember:remember.checked});
    }else if(mode==='mapped'){
      drafts.set(mode,{drive:value('drive')});
    }else if(fields.dataset.provider==='folder'&&connected?.withFolder&&!pending){
      drafts.set(mode,{folder:value('path')});
    }else if(value('appKey')!==undefined){
      drafts.set(mode,{appKey:value('appKey'),path:value('path'),...(direct?dropbox.draft():{})});
    }else if(codeSetup&&fields.dataset.provider==='code'){
      drafts.set(mode,{...codeSetup,remember:dropbox.remember()});
    }
  }
  function switchMethod(name,replace=false){
    if(mode===name&&!replace)return;
    if(mode!==name)saveDraft();
    const draft=drafts.get(name);
    drafts.delete(name);
    choose(name,replace||!!draft,draft);
    edited=!!draft;
  }
  function choose(name,replace=false,retrySetup){
    workspace.scrollTop=0;
    stop();
    check.hidden=true;
    actions.hidden=false;
    mode=name;
    editing=name!=='local'&&(replace||name!==connected?.remote);
    for(const button of options)button.setAttribute('aria-pressed',String(button.dataset.connection===method(mode)));
    const showFolder=method(name)==='local';
    if(!showFolder&&folderControls.some(el=>el.contains(document.activeElement)))selectedButton().focus({preventScroll:true});
    for(const element of folderControls)element.hidden=!showFolder;
    onMethodChange();
    form.hidden=!editing;
    remember.parentElement.hidden=name!=='webdav';
    drawMemory();
    if(editing){
      cancel.hidden=!replace&&name!=='mapped';
      fields.innerHTML=forms[name];
      fields.dataset.provider=name;
      if(name==='mapped'){
        const drive=one('[data-field=drive]');
        drive.value=retrySetup?.drive??connected?.drive??'Z:';
        drive.maxLength=3;
        drive.addEventListener('focus',()=>drive.select(),{once:true});
      }
      if(name==='webdav'){
        one('[data-remember-label]').textContent=direct?'Remember the server address on this device':'Remember this server and reconnect automatically';
        loadMemory();
        remember.checked=retrySetup?.remember??true;
        one('[data-field=url]').value=retrySetup?.url??savedAddress;
      }
      submit.textContent=buttons[name];
      if(name==='dropbox'&&retrySetup?.folder!==undefined)editFolder(retrySetup.folder,false);
      else if(name==='dropbox'&&direct)dropbox.edit(retrySetup);
      else{
        if(name==='dropbox'&&retrySetup){
          one('[data-field=appKey]').value=retrySetup.appKey;
          one('[data-field=path]').value=retrySetup.path;
        }
        const issue=setupIssues.get(method(name));
        if(name==='webdav'&&issue)message(connectionError(issue,name)+' Enter your login again if required.',true);
        else setupHint(name);
      }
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
  function showFolder(path,focus=true){
    dropbox.step();
    fields.dataset.provider='folder';
    fields.innerHTML=folderInput;
    const input=one('[data-field=path]');
    input.value=path;
    if(focus)input.focus();
  }
  function editFolder(path,focus){
    showFolder(path,focus);
    submit.textContent='Use folder';
    message(folderHint);
  }
  changeFolder.addEventListener('click',()=>{
    if(!connected?.withFolder)return;
    choose('dropbox',true);
    editFolder(connected.folderPath(),true);
  },{signal});
  for(const [index,button] of options.entries()){
    button.addEventListener('click',()=>switchMethod(button.dataset.connection),{signal});
    button.addEventListener('keydown',event=>{
      if(event.altKey||event.ctrlKey||event.metaKey||event.shiftKey)return;
      const step={ArrowUp:-1,ArrowLeft:-1,ArrowDown:1,ArrowRight:1}[event.key];
      if(!step)return;
      event.preventDefault();
      const next=options[(index+step+options.length)%options.length];
      next.focus({preventScroll:true});
      next.click();
    },{signal});
  }
  // Only hosts with a Windows reader can also take a letter. Browser
  // installations always use the picker or drop target inside Folder.
  enterDrive.addEventListener('click',()=>{
    if(!canMapDrive)return;
    switchMethod('mapped');
    one('[data-field=drive]').focus();
  },{signal});
  cancel.addEventListener('click',()=>{
    clearSetupIssue();
    if(mode==='mapped'){
      choose('local');
      (enterDrive.hidden?change:enterDrive).focus();
      return;
    }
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
    clearSetupIssue();
    if(mode==='webdav'){
      clearAddressError();
      const url=one('[data-field=url]').value.trim();
      if(!/^https?:\/\//i.test(url)||!URL.canParse(url))return addressError();
    }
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
          if(!popup){
            // The one-time code replaces the form. Keep only the two public
            // fields in memory so a rejected code can be retried in place.
            codeSetup={appKey:values.appKey,path:values.path};
            codeStep(source);
            return;
          }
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
      if(!autoRef&&connected===selected&&mode===method(selected.remote))refresh.focus({preventScroll:true});
    }catch(error){
      if(job.signal.aborted)return;
      const code=error?.code;
      // Changing credentials or folders can fail while an existing reader
      // is still live. In that case only the form needs to show the error.
      const attached=method(connected?.remote)===method(mode);
      if(!attached&&code!=='cancelled'){
        setupIssues.set(method(mode),code||'retry');
        drawRail(session.snapshot());
      }
      if(mode==='dropbox'&&code==='config'){
        message((fields.dataset.provider==='folder'?'Check the folder path. ':'Check your Dropbox app key and folder path. ')+folderHint,true);
        return;
      }
      if(authorized&&['missing','format','stale','retry'].includes(code)){
        if(pending?.withFolder&&fields.dataset.provider!=='folder')showFolder(pending.folderPath());
        submit.textContent='Check Dropbox again';
        message(code==='missing'?'No Persona saves here. Check the folder path.':connectionError(code,mode),true);
        return;
      }
      if(quick&&!authorized){
        pending?.close();pending=null;
      }else if(mode==='dropbox'){
        const setup=pending?.dropboxSettings?.()||codeSetup;
        choose('dropbox',true,setup&&{...setup,remember:rememberDropbox});
      }
      else{pending?.close();pending=null;}
      const passwordHint=mode==='webdav'&&values.password?' Enter the app password again before retrying.':'';
      message(connectionError(autoRef&&code==='popup'?'popupBlocked':code,mode)+passwordHint,true);
    }finally{
      popup?.close();
      if(attempt===job){
        if(quick)for(const input of fields.querySelectorAll('input'))input.readOnly=false;
        busy=false;submit.disabled=false;cancel.hidden=mode!=='mapped'&&!pending&&mode!==connected?.remote;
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
    if(!ref||busy||!confirm('Forget the saved WebDAV address and disconnect this folder? Your save files will stay on the server.'))return;
    forget.disabled=true;
    warning.hidden=true;
    try{
      await forgetWebDAV(ref,signal);
      if(signal.aborted)return;
      drafts.delete('webdav');
      if(connected?.ref===ref)session.disconnectCloud();
      loadMemory();
      if(mode==='webdav')choose('webdav');
      selectedButton()?.focus({preventScroll:true});
    }catch{
      warning.hidden=false;
      warning.textContent=direct?'Couldn’t remove the address. Check your site storage permissions.':'Couldn’t forget WebDAV. Check the guide server and try again.';
    }finally{forget.disabled=false;}
  },{signal});
  const change=one('[data-cloud-change]');
  change.addEventListener('click',()=>{
    switchMethod(connected.remote,true);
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
    one('[data-disconnect-label]').textContent='Disconnect '+providers[connected.remote]+'?';
    actions.hidden=true;
    changes.hidden=true;
    check.hidden=false;
    keep.focus();
  },{signal});
  keep.addEventListener('click',()=>{
    check.hidden=true;
    actions.hidden=false;
    changes.hidden=editing;
    disconnect.focus();
  },{signal});
  check.addEventListener('keydown',event=>{
    if(event.key==='Escape'){event.preventDefault();keep.click();}
  },{signal});
  one('[data-confirm-disconnect]').addEventListener('click',()=>{
    session.disconnectCloud();
    selectedButton()?.focus();
  },{signal});
  signal.addEventListener('abort',stop,{once:true});
  page.closest('#guide').addEventListener('reader-leave',()=>{
    drafts.clear();
    if(editing&&!busy)choose(mode==='mapped'?'local':mode);
  },{signal});
  function draw(state){
    const watches=[state,state.system];
    const source=[state.source,state.system.source].find(s=>s?.remote);
    if(initial){
      initial=false;
      if(direct&&!state.source&&!state.system.source&&[state,state.system].some(w=>w.follow&&isDropboxWatch(w)))choose('dropbox');
    }
    if(connected!==source){
      drafts.clear();
      const previous=connected;
      connected=source;
      if(source){
        setupIssues.clear();
        if(pending===source)pending=null;
        choose(method(source.remote));
      }else if(previous)choose('local');
    }
    if(watches.some(w=>w.source&&!w.source.remote&&w.live))setupIssues.delete('local');
    drawRail(state);
    if(!source)return;
    const roles=watches.filter(s=>s.source===source);
    const {status,description}=connectionSummary(roles,state,source);
    const label=source.drive?'Mapped drive '+source.drive:providers[source.remote];
    one('[data-cloud-summary]').toggleAttribute('data-live',!source.drive&&status==='Live');
    one('[data-cloud-summary] strong').textContent=label+' · '+status;
    one('[data-cloud-summary] small').textContent=description;
    refresh.disabled=roles.some(s=>s.busy);
    const signIn=roles.some(s=>s.problem==='signin');
    const reconnect=roles.some(s=>['expired','auth','settings'].includes(s.problem));
    changeFolder.hidden=!source.withFolder||reconnect;
    change.querySelector('span').textContent=signIn?'Sign in':reconnect?'Reconnect':source.withFolder?'Change account':
      source.remote==='webdav'?'Change server':source.drive?'Change drive':'Change';
    change.querySelector('svg').toggleAttribute('hidden',source.remote!=='dropbox');
    refresh.querySelector('span').textContent=roles.some(s=>!s.follow)?'Resume':'Refresh';
  }
  return {draw,reconnectOnOpen};
}

// Keep the failure on the method button. In the workspace, explain which
// progress is current and how to get a fresh read.
function connectionSummary(roles,state,source){
  const {label,issue}=syncStatus(roles,state.system);
  const partial=issue&&roles.length===2&&state.live!==state.system.live;
  const current=state.live?'Numbered save live':'System save live';
  const scope=roles.length===2?'Numbered and system saves':state.source===source?'Numbered saves':'System save';
  const failed=roles.filter(s=>['cors','server','retry'].includes(s.problem));
  if(source.remote!=='webdav'||!failed.length)return {status:label,description:partial?current:scope};
  const retained=failed.some(s=>s.data);
  const retry=failed.some(s=>s.problem==='server')?'Check the local guide server, then select Refresh.':'Check the WebDAV server, then select Refresh.';
  if(!partial)return {status:retained?'Last snapshot':label,description:retry};
  const detail=state.live?'Showing the last system snapshot. ':'Showing the last numbered snapshot. ';
  return {status:current,description:(retained?detail:'')+retry};
}
