import data from './tracker-data.mjs';
import {hasBit} from './save-decode.mjs';
import {folderType} from './save-source.mjs';
import {bindConnections,connectionError} from './tracker-connections.mjs';
import {canMapDrive,isDropboxWatch} from './cloud-source.mjs';
const {w}=data;
const picker=()=>typeof window.showDirectoryPicker==='function';
const droppable=()=>!!(globalThis.DataTransferItem?.prototype.webkitGetAsEntry||globalThis.DataTransferItem?.prototype.getAsEntry);

function status(state,system,timestamp,{paired,dropHint}){
  const {source,data:save,follow,readAt,problem,busy}=state;
  const detail=[];
  if(busy)detail.push(w.saving);
  else if(problem==='noConnection'&&droppable())detail.push(w.folderOnce);
  else if(['folder','unavailable','denied'].includes(problem)){
    const action=canMapDrive?'Under Folder, choose Enter drive letter for a network drive.':
      droppable()?'Drag SAVEDATA here, or drag the drive icon if it opens at the slot folders.':w.unsupported;
    detail.push((problem==='denied'?'Folder access was denied. ':problem==='folder'?'Choose a Persona slot folder or the folder directly containing your ULUS10432 slots. ':
      'Couldn’t read a Persona save from that folder. ')+action);
  }else if(problem)detail.push((source?.remote||state.cloudRef)?connectionError(problem,system,source?.remote):w[problem]||w.retry);
  if(!state.storage)detail.push(w.storage);
  if(!system&&follow&&source?.name==='SAVEDATA'&&(!paired||timestamp))detail.push(w.latest);
  if(source&&!follow)detail.push(source.remote?'Paused':w.waitingHint);
  if(follow&&source&&!source.persistent&&!source.remote&&(!dropHint||timestamp))detail.push(w.folderOnce);
  if(readAt&&timestamp)detail.push(w.last+' · '+new Date(readAt).toLocaleString());
  if(!system&&!picker()&&!droppable()&&!save&&!source?.remote)detail.push(w.unsupported);
  return detail.join(' ');
}
function updateButtons(guide,state,system,options){
  const {source,data:save,follow,manual,problem,busy}=state;
  const visible={follow:!source?.remote&&picker()&&(!source||!!problem||!follow),
    sync:follow&&!!source&&problem!=='denied',stop:follow,reconnect:!!source&&(!follow||problem==='denied'),
    forget:!!(save||source||follow||(!system&&(manual!==null||Object.keys(state.marks).length))),
    saved:!!save&&manual!==null};
  for(const button of guide.querySelectorAll(system?'[data-system-action]':'[data-save-action]')){
    const k=system?button.dataset.systemAction:button.dataset.saveAction;
    if(k in visible)button.hidden=!visible[k];
    button.disabled=busy&&['import','sync','follow','reconnect'].includes(k);
  }
  for(const output of guide.querySelectorAll(system?'.system-status':'.save-status')){
    const toolbar=output.closest('#story-panel');
    const waiting=problem==='expired'&&!source&&isDropboxWatch(state);
    const message=waiting&&!toolbar?(options.sharedLogin?'':'Sign in to Dropbox to resume syncing.'):status(state,system,toolbar,options);
    const prefix=message&&!toolbar&&!waiting?(system?'System save · ':'Numbered save · '):'';
    if(output.textContent!==prefix+message)output.textContent=prefix+message;
    output.hidden=!message;
    output.classList.toggle('save-error',!!problem&&!waiting);
  }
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
const withDate=new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'medium'});
function showTime(el,stamp,today){
  const date=new Date(stamp);
  const format=date.toDateString()===today?timeOnly:withDate;
  const text=format.format(date);
  if(el.textContent===text&&el.dateTime===date.toISOString())return;
  el.dateTime=date.toISOString();
  el.title=withDate.format(date);
  el.textContent=text;
}

export function drawSyncTimes(page,state){
  const today=new Date().toDateString();
  for(const [role,watch] of [['slot',state],['system',state.system]]){
    const row=page.querySelector('[data-'+role+'-sync]');
    row.hidden=!watch.syncedAt;
    if(watch.syncedAt)showTime(row.querySelector('time'),watch.syncedAt,today);
  }
  // Keep the numbered clock steady if only SYSI succeeds during a failed
  // slot update. A system-only connection identifies itself explicitly.
  const systemOnly=!state.syncedAt||(!state.follow&&state.system.follow&&state.system.syncedAt>0);
  const watch=systemOnly?state.system:state;
  const group=page.querySelector('.sync-times');
  group.hidden=!watch.syncedAt;
  if(group.hidden)return;
  group.querySelector('[data-sync-label]').textContent=systemOnly?'Last system sync':'Last sync';
  showTime(group.querySelector('[data-last-sync]'),watch.syncedAt,today);
  const modified=group.querySelector('[data-save-modified]');
  modified.parentElement.hidden=!(watch.modifiedAt>0&&Number.isFinite(new Date(watch.modifiedAt).getTime()));
  if(!modified.parentElement.hidden){
    group.querySelector('[data-modified-label]').textContent=systemOnly?'System save modified':'Slot '+watch.slot.slice(-4)+' modified';
    showTime(modified,watch.modifiedAt,today);
  }
}

function drawFolder(page,state,both){
  const connect=page.querySelector('[data-folder-connect]');
  const target=page.querySelector('[data-browser-drive]');
  const tip=page.querySelector('[data-sync-tip]');
  const watches=[state,state.system].filter(w=>w.follow&&w.source&&!w.source.remote);
  const live=watches.filter(w=>w.live);
  const dropped=live.filter(w=>!w.source.persistent);
  const partial=dropped.some(w=>w.source.selected||w.source.name!=='SAVEDATA');
  connect.hidden=!picker();
  connect.disabled=state.busy||state.system.busy;
  connect.querySelector('span').textContent=live.length?'Change sync folder':'Auto-sync save folder';
  target.hidden=!droppable();
  tip.hidden=connect.hidden||!target.hidden;
  tip.textContent=both?w.pairHint:w.syncHint;
  if(!target.hidden){
    const label=page.querySelector('[data-drive-state]');
    const detail=page.querySelector('[data-drive-help]');
    const status=!watches.length?w.dropTitle:!live.length?'Waiting for saves':
      live.length===2?'Live · Numbered and system saves':live[0]===state?'Live · Numbered saves':'Live · System save';
    const hint=!watches.length?(both?w.pairDrop:w.dropHint):!dropped.length?'':partial?
      'Only dropped folders are followed. Drop them together again after reloading or creating a new slot.':
      'Following the save folder, including new slots. Drop it again after reloading.';
    target.dataset.following=String(live.length>0);
    if(label.textContent!==status)label.textContent=status;
    detail.hidden=!hint;
    if(detail.textContent!==hint)detail.textContent=hint;
  }
  return dropped;
}

export function drawSources(guide,page,state,scope){
  const {data:save,follow,manual,slot,live,system}=state;
  drawSyncTimes(page,state);
  const mode=guide.querySelector('.save-mode');
  mode.textContent=follow?(live?w.live:w.waiting):manual!==null?w.manual:save?w.snapshot:'';
  mode.hidden=!mode.textContent;
  mode.dataset.live=live;
  const profile=system.data?'System save':'';
  const numbered=save?(slot?w.slot+' '+slot.slice(-4):'Numbered save'):'';
  const connected=live&&system.live;
  const parent=folderType(state.source?.name)==='both';
  const paired=scope.both&&parent&&live;
  const output=page.querySelector('[data-route-status]');
  const message=routeStatus(state,scope,parent);
  if(output.textContent!==message)output.textContent=message;
  const help=page.querySelector('[data-both-help]');
  help.hidden=!scope.both;
  help.textContent=paired?w.pairLive:state.source&&!parent?w.pairSingle:w.bothHelp;
  const dropped=drawFolder(page,state,scope.both);
  const chapter=page.querySelector('[data-slot-chapter]');
  chapter.hidden=!state.saved;
  chapter.textContent=state.saved?.label||'';
  for(const [name,source] of [['slot',state],['system',system]]){
    const read=page.querySelector('[data-'+name+'-read]');
    read.hidden=!source.readAt;
    read.textContent=source.readAt?w.last+' · '+new Date(source.readAt).toLocaleString():'';
  }
  const describe=(name,source)=>name+(name&&source.follow&&!connected?' ('+(source.live?w.live:w.waiting)+')':'');
  page.querySelector('.save-source').textContent=[describe(numbered,state),describe(profile,system)].filter(Boolean).join(' + ')||w.noSave;
  const drop=page.querySelector('.save-drop');
  drop.textContent=droppable()?w.folderDrop:'';
  drop.hidden=!droppable()||(live&&system.live);
  updateButtons(guide,state,false,{paired,dropHint:dropped.includes(state)});
  updateButtons(guide,system,true,{dropHint:dropped.includes(system),
    sharedLogin:state.problem==='expired'&&!state.source&&state.cloudRef===system.cloudRef});
  for(const group of page.querySelectorAll('.source-settings > div'))group.hidden=!group.querySelector('button:not([hidden])');
}

export function bindSources(guide,page,session,signal){
  const input=page.querySelector('#persona-save');
  const profile=page.querySelector('#persona-system');
  for(const el of [input,profile]){
    el.addEventListener('change',()=>{
      session.importFiles(el.files,el===profile?'system':'auto');
      el.value='';
    },{signal});
  }
  guide.addEventListener('click',event=>{
    const button=event.target.closest('button');
    if(!button)return;
    if(button.hasAttribute('data-folder-connect')){session.read('pick');return;}
    const system=!!button.dataset.systemAction;
    const role=system?'system':'auto';
    switch(button.dataset.systemAction||button.dataset.saveAction){
      case 'import':(system?profile:input).click();break;
      case 'forget':system?session.clearSystem():session.clear();break;
      case 'follow':session.read('pick',null,role);break;
      case 'sync':session.read('refresh',null,role);break;
      case 'reconnect':session.read('reconnect',null,role);break;
      case 'stop':system?session.stopSystem():session.select(null);break;
    }
  },{signal});
  page.addEventListener('dragover',e=>{
    if(!e.dataTransfer.types.includes('Files'))return;
    e.preventDefault();e.dataTransfer.dropEffect='copy';page.classList.add('receiving');
  },{signal});
  page.addEventListener('dragleave',e=>{if(!page.contains(e.relatedTarget))page.classList.remove('receiving');},{signal});
  page.addEventListener('drop',e=>{
    e.preventDefault();page.classList.remove('receiving');
    const items=Array.from(e.dataTransfer.items).filter(item=>item.kind==='file');
    if(!items.length){session.importFiles(e.dataTransfer.files);return;}
    const files=[],folders=[];
    for(const item of items){
      let entry;
      try{entry=(item.getAsEntry||item.webkitGetAsEntry)?.call(item);}
      catch{session.read('drop',items);return;}
      if(entry?.isDirectory)folders.push(item);
      else{
        const file=item.getAsFile();
        if(file)files.push(file);
      }
    }
    if(folders.length)session.read('drop',folders);
    else if(files.length)session.importFiles(files);
    else session.read('drop',items);
  },{signal});
  return bindConnections(page,session,signal);
}
