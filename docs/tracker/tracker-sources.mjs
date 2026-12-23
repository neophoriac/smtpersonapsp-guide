import data from './tracker-data.mjs';
import {hasBit} from '../saves/save-decode.mjs';
import {folderType} from '../saves/save-source.mjs';
import {bindConnections} from './tracker-connections.mjs';
import {providers} from '../saves/cloud/cloud-source.mjs';
import {issueLabel,watchMethod,syncStatus,suggestFolderDrop} from './tracker-sync-status.mjs';
const {w}=data;
const picker=()=>typeof window.showDirectoryPicker==='function';

function updateButtons(guide,state,system){
  const {source,data:save,follow,manual,problem,busy}=state;
  const visible={follow:!source?.remote&&picker()&&(!source||!!problem||!follow),
    sync:follow&&!!source&&problem!=='denied',stop:follow,reconnect:!!source&&(!follow||problem==='denied'),
    forget:!!(save||source||follow||(!system&&(manual!==null||Object.keys(state.marks).length||Object.keys(state.answers||{}).length))),
    saved:!!save&&manual!==null};
  for(const button of guide.querySelectorAll(system?'[data-system-action]':'[data-save-action]')){
    const k=system?button.dataset.systemAction:button.dataset.saveAction;
    if(k in visible)button.hidden=!visible[k];
    button.disabled=busy&&['import','sync','follow','reconnect'].includes(k);
  }
  return visible;
}

function drawNotices(guide,page,state){
  // Only the numbered save drives Story. A paused reader can retain its
  // source, and a restored snapshot can be waiting for a new connection.
  const panel=guide.querySelector('#story-panel');
  const following=state.follow&&!!state.source;
  const source=panel.querySelector('.story-source');
  source.hidden=!following;
  source.dataset.live=state.live;
  source.querySelector('[data-story-method]').textContent=following?(providers[state.source.remote]||'Folder'):'';
  const last=source.querySelector('time');
  last.parentElement.hidden=!state.readAt;
  if(following&&state.readAt)showTime(last,state.readAt,new Date().toDateString(),shortTime);
  panel.querySelector('[data-story-sync]').hidden=!following;
  panel.querySelector('.save-view').hidden=following;
  panel.querySelector('[data-story-help]').hidden=following;

  const toolbar=panel.querySelector('.save-status');
  const method=watchMethod(state);
  const notices=[];
  if(state.busy)notices.push(w.saving);
  else if(state.problem&&method){
    if(!following)notices.push(providers[method]||'Folder');
    notices.push(issueLabel(state.problem));
  }
  else if(state.inputIssue)notices.push(issueLabel(state.inputIssue.code));
  else if(following)notices.push(state.source.name==='SAVEDATA'?w.latest:w.panelFollow);
  if(!following&&state.readAt)notices.push(w.last+' · '+new Date(state.readAt).toLocaleString());
  const text=notices.join(' · ');
  if(toolbar.textContent!==text)toolbar.textContent=text;
  toolbar.hidden=!text;

  const hint=page.querySelector('[data-import-hint]');
  page.querySelector('[data-import-drop]').hidden=!suggestFolderDrop();
  const tip=state.follow||state.system.follow
    ?'Importing a file stops auto-sync for that save only.'
    :'Reopen the file after saving to update your progress.';
  if(hint.textContent!==tip)hint.textContent=tip;
  const output=page.querySelector('[data-import-status]');
  const errors=[];
  for(const item of [state,state.system]){
    if(item.inputIssue?.kind==='file')errors.push((item===state?'Numbered save':'System save')+' · '+issueLabel(item.inputIssue.code));
  }
  if(!state.storage||!state.system.storage)errors.push('Browser storage unavailable');
  const message=errors.join(' · ');
  if(output.textContent!==message)output.textContent=message;
  output.hidden=!message;
}
function routeStatus(state,{current,both},parent){
  const names={sebec:'SEBEC',snow:'Snow Queen'};
  if(!both){
    if(current)return 'Detected · '+names[current];
    const reason=!state.data?'No numbered save':hasBit(state.data.flags,0x21)?'Route unclear':'Before route choice';
    return reason+' · Showing both';
  }
  if(parent&&state.live){
    if(!state.routeSlots)return 'Checking both routes…';
    return Object.entries(names).map(([key,name])=>{
      const slot=state.routeSlots[key];
      if(typeof slot==='string'&&folderType(slot)==='slot')return name+' slot '+slot.slice(-4);
      return name+(state.retained[key]?' (last snapshot, no slot found)':' (no slot found)');
    }).join(' · ');
  }
  const loaded=[current,...Object.keys(state.retained)].filter(Boolean);
  return loaded.length?'Loaded · '+loaded.map(k=>names[k]).join(' + '):'No route saves yet';
}

const timeOnly=new Intl.DateTimeFormat(undefined,{timeStyle:'medium'});
const shortTime=new Intl.DateTimeFormat(undefined,{timeStyle:'short'});
const withDate=new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'medium'});
function showTime(el,stamp,today,clock=timeOnly){
  const date=new Date(stamp);
  const format=date.toDateString()===today?clock:withDate;
  const text=format.format(date);
  if(el.textContent===text&&el.dateTime===date.toISOString())return;
  el.dateTime=date.toISOString();
  el.dataset.tip=withDate.format(date);
  el.textContent=text;
}

export function drawSyncTimes(page,state){
  const today=new Date().toDateString();
  for(const [role,watch] of [['slot',state],['system',state.system]]){
    const row=page.querySelector('[data-'+role+'-sync]');
    row.hidden=!watch.syncedAt;
    if(watch.syncedAt)showTime(row.querySelector('time'),watch.syncedAt,today);
    const read=page.querySelector('[data-'+role+'-read]');
    read.hidden=!watch.readAt;
    if(watch.readAt)showTime(read.querySelector('time'),watch.readAt,today);
  }
  // Keep the numbered clock steady if only SYSI succeeds during a failed
  // slot update. A system-only connection identifies itself explicitly.
  const method=page.querySelector('[data-connection][aria-pressed=true]').dataset.connection;
  const matches=watch=>watch.syncedAt&&watchMethod(watch)===method;
  const systemOnly=!matches(state)||(!state.follow&&state.system.follow&&matches(state.system));
  const watch=systemOnly?state.system:state;
  const group=page.querySelector('.sync-times');
  group.hidden=!matches(watch);
  if(group.hidden)return;
  group.querySelector('[data-sync-label]').textContent=watch.problem?
    (systemOnly?'Last successful system sync':'Last successful sync'):(systemOnly?'Last system sync':'Last sync');
  showTime(group.querySelector('[data-last-sync]'),watch.syncedAt,today);
  const modified=group.querySelector('[data-save-modified]');
  modified.parentElement.hidden=!(watch.modifiedAt>0&&Number.isFinite(new Date(watch.modifiedAt).getTime()));
  if(!modified.parentElement.hidden){
    group.querySelector('[data-modified-label]').textContent=systemOnly?'System save modified':'Slot '+watch.slot.slice(-4)+' modified';
    showTime(modified,watch.modifiedAt,today);
  }
}

// A manual import or separate folder can leave one save on another method.
// The Folder actions only operate on the local saves still being followed.
function followingFolders(state){
  return [state,state.system].filter(w=>w.follow&&w.source&&!w.source.remote);
}
function drawFolder(page,state,both){
  const connect=page.querySelector('[data-folder-connect]');
  const target=page.querySelector('[data-browser-drive]');
  const tip=page.querySelector('[data-sync-tip]');
  const watches=followingFolders(state);
  const actions=page.querySelector('[data-folder-actions]');
  const mapped=[state,state.system].some(item=>item.source?.remote==='mapped');
  actions.hidden=!watches.length;
  const refresh=actions.querySelector('[data-folder-refresh]');
  refresh.disabled=watches.some(w=>w.busy);
  refresh.querySelector('span').textContent=watches.some(item=>item.problem==='denied')?w.reconnect:w.sync;
  const live=watches.filter(w=>w.live);
  const dropped=live.filter(w=>!w.source.persistent);
  const partial=dropped.some(w=>w.source.selected||w.source.name!=='SAVEDATA');
  connect.hidden=!picker();
  connect.disabled=state.busy||state.system.busy;
  connect.querySelector('span').textContent=live.length?'Change sync folder':'Auto-sync save folder';
  const showDrop=suggestFolderDrop();
  const helpMode=showDrop?'drop':picker()?'pick':'file';
  for(const el of page.querySelectorAll('[data-folder-help]')){
    el.hidden=el.dataset.folderHelp!==helpMode;
  }
  target.hidden=!showDrop&&!live.length;
  tip.hidden=!target.hidden;
  if(!tip.hidden&&!connect.hidden)tip.querySelector('[data-picker-hint]').textContent=both?w.pairHint:w.syncHint;
  if(!target.hidden){
    const label=page.querySelector('[data-drive-state]');
    const detail=page.querySelector('[data-drive-help]');
    const status=!live.length?w.dropTitle:
      live.length===2?'Live · Numbered and system saves':live[0]===state?'Live · Numbered saves':'Live · System save';
    const needsFolder=!live.length||watches.some(w=>w.problem);
    const hint=!showDrop?'':mapped&&!watches.length?'Drop a folder or drive here to switch sources.':needsFolder?(both?w.pairDrop:w.dropHint):!dropped.length?'':partial?
      'Only dropped folders are followed. Drop them together again after reloading or creating a new slot.':
      'Following the save folder, including new slots. Drop it again after reloading.';
    target.dataset.following=String(live.length>0);
    if(label.textContent!==status)label.textContent=status;
    detail.hidden=!hint;
    if(detail.textContent!==hint)detail.textContent=hint;
  }
}

export function drawSources(guide,page,state,scope){
  const {data:save,follow,manual,slot,live,system}=state;
  drawSyncTimes(page,state);
  const mode=guide.querySelector('.save-mode');
  const current=syncStatus([state],system);
  const savedMode=save?w.snapshot:'No save';
  mode.textContent=follow?(current.issue?savedMode:current.label):manual!==null?w.manual:save?w.snapshot:'';
  mode.hidden=!mode.textContent;
  mode.dataset.live=live;
  const profile=system.data?'System save':'';
  const numbered=save?(slot?w.slot+' '+slot.slice(-4):'Numbered save'):'';
  const parent=folderType(state.source?.name)==='both';
  const paired=scope.both&&parent&&live;
  const output=page.querySelector('[data-route-status]');
  const message=routeStatus(state,scope,parent);
  if(output.textContent!==message)output.textContent=message;
  const help=page.querySelector('[data-both-help]');
  help.hidden=!scope.both;
  help.textContent=paired?w.pairLive:state.source&&!parent?w.pairSingle:w.bothHelp;
  drawFolder(page,state,scope.both);
  const chapter=page.querySelector('[data-slot-chapter]');
  chapter.hidden=!state.saved;
  chapter.textContent=state.saved?.label||'';
  const reset=page.querySelector('.save-reset');
  let canReset=false;
  for(const [name,watch] of [['slot',state],['system',system]]){
    const method=watch.source?.remote||watchMethod(watch);
    const imported=watch.data&&watch.slot===''&&!watch.cloudRef&&!watch.follow;
    const status=method?[providers[method]||'Folder',syncStatus([watch],system).label].join(' · '):
      imported?'Manual import':watch.data?w.snapshot:'';
    const label=page.querySelector('[data-'+name+'-method]');
    if(label.textContent!==status)label.textContent=status;
    label.toggleAttribute('data-live',watch.live);
    label.hidden=!status;
    // The Folder badge is behind the dialog when a per-save picker fails.
    const error=page.querySelector('[data-'+name+'-folder-error]');
    const issue=watch.inputIssue;
    const message=issue?.kind==='folder'?'Folder · '+issueLabel(issue.code,watch===system):'';
    if(error.textContent!==message)error.textContent=message;
    error.hidden=!message;
    // A manually imported save can have data but no available sync controls.
    const actions=updateButtons(guide,watch,watch===system);
    label.closest('[role=group]').hidden=!actions.forget&&!actions.follow;
    canReset||=actions.forget;
  }
  reset.hidden=!canReset;
  if(reset.hidden)reset.open=false;
  page.querySelector('.save-source').textContent=[numbered,profile].filter(Boolean).join(' + ')||w.noSave;
  drawNotices(guide,page,state);
}

function bindClearProgress(page,session,signal){
  const settings=page.querySelector('.save-manager');
  const close=settings.querySelector('[data-close-manager]');
  const reset=settings.querySelector('.save-reset');
  const trigger=reset.querySelector('[data-save-action=forget]');
  const check=reset.querySelector('#clear-numbered');
  const cancel=check.querySelector('[data-cancel-clear]');
  function show(open,focus=true){
    check.hidden=!open;
    trigger.parentElement.hidden=open;
    trigger.setAttribute('aria-expanded',String(open));
    if(focus)(open?cancel:trigger.hidden?close:trigger).focus();
  }
  trigger.addEventListener('click',()=>show(true),{signal});
  cancel.addEventListener('click',()=>show(false),{signal});
  // Browsers can combine rapid close and reopen events into one toggle.
  reset.querySelector('summary').addEventListener('click',()=>show(false,false),{signal});
  settings.addEventListener('cancel',event=>{
    if(!check.hidden){event.preventDefault();show(false);}
  },{signal});
  check.querySelector('[data-confirm-clear]').addEventListener('click',()=>{
    if(check.hidden||!settings.open||!reset.open||trigger.hidden)return;
    trigger.hidden=true;
    session.clear();
    show(false,false);
    close.focus();
  },{signal});
  settings.addEventListener('close',()=>{
    reset.open=false;
    show(false,false);
  },{signal});
}

export function bindSources(guide,page,session,signal){
  bindClearProgress(page,session,signal);
  const input=page.querySelector('#persona-save');
  const profile=page.querySelector('#persona-system');
  for(const el of [input,profile]){
    el.addEventListener('change',async()=>{
      // Keep the file selected until WebKit finishes reading it. A newer
      // selection must survive even if the previous import finishes late.
      const files=el.files,first=files[0];
      try{await session.importFiles(files,el===profile?'system':'auto');}
      finally{if(el.files[0]===first)el.value='';}
    },{signal});
  }
  guide.addEventListener('click',event=>{
    const button=event.target.closest('button');
    if(!button)return;
    if(button.hasAttribute('data-folder-connect')){session.read('pick');return;}
    if(button.closest('[data-folder-actions]')){
      const state=session.snapshot();
      const stop=button.hasAttribute('data-folder-stop');
      for(const watch of followingFolders(state)){
        if(stop){
          if(watch===state)session.select(null);
          else session.stopSystem();
        }else session.read(watch.problem==='denied'?'reconnect':'refresh',null,watch===state?'slot':'system');
      }
      if(stop)page.querySelector('[data-connection=local]').focus({preventScroll:true});
      return;
    }
    const system=!!button.dataset.systemAction;
    // The main Folder picker can load both saves. Manage saves targets one.
    const role=system?'system':'slot';
    switch(button.dataset.systemAction||button.dataset.saveAction){
      case 'import':(system?profile:input).click();break;
      case 'forget':if(system)session.clearSystem();break;
      case 'follow':session.read('pick',null,role);break;
      case 'sync':session.read('refresh',null,role);break;
      case 'reconnect':session.read('reconnect',null,role);break;
      case 'stop':system?session.stopSystem():session.select(null);break;
    }
  },{signal});
  const manual=page.querySelector('.manual-import');
  const sync=page.querySelector('.save-connect');
  const dropNotice=page.querySelector('[data-drop-notice]');
  const acceptsFolder=()=>!!page.querySelector('[data-connection=local][aria-pressed=true]');
  function endDrag(){
    manual.classList.remove('receiving');
    sync.classList.remove('receiving');
    dropNotice.hidden=true;
  }
  page.addEventListener('dragover',e=>{
    if(!e.dataTransfer.types.includes('Files'))return;
    e.preventDefault();
    if(e.target.closest('dialog')){e.dataTransfer.dropEffect='none';return;}
    const file=manual.contains(e.target);
    const folder=!file&&acceptsFolder();
    e.dataTransfer.dropEffect=file||folder?'copy':'none';
    manual.classList.toggle('receiving',file);
    sync.classList.toggle('receiving',folder);
    if(!file&&!folder&&dropNotice.hidden)dropNotice.textContent='Drop files on Manual import. To sync a folder, select Folder first.';
    dropNotice.hidden=file||folder;
  },{signal});
  page.addEventListener('dragleave',e=>{if(!page.contains(e.relatedTarget))endDrag();},{signal});
  guide.addEventListener('reader-leave',endDrag,{signal});
  page.addEventListener('drop',e=>{
    e.preventDefault();endDrag();
    if(e.target.closest('dialog'))return;
    // A file drop is independent of the selected sync method. Never attach a
    // directory dropped on Manual import as a new reader.
    if(manual.contains(e.target)){
      session.importFiles(e.dataTransfer.files);
      return;
    }
    if(!acceptsFolder())return;
    const items=Array.from(e.dataTransfer.items).filter(item=>item.kind==='file');
    const folders=[];
    for(const item of items){
      let entry;
      try{entry=(item.getAsEntry||item.webkitGetAsEntry)?.call(item);}
      catch{session.read('drop',items);return;}
      if(entry?.isDirectory)folders.push(item);
    }
    if(folders.length)session.read('drop',folders);
    else if(e.dataTransfer.files.length){
      dropNotice.textContent='Drop PERSONA.SAV on Manual import below.';
      dropNotice.hidden=false;
    }else if(items.length)session.read('drop',items);
  },{signal});
  return bindConnections(page,session,signal,()=>{
    endDrag();
    drawSyncTimes(page,session.snapshot());
  });
}
