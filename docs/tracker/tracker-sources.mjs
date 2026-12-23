import data from './tracker-data.mjs';
import {hasBit} from '../saves/save-decode.mjs';
import {folderType} from '../saves/save-source.mjs';
import {bindConnections} from './tracker-connections.mjs';
import {providers} from '../saves/cloud/cloud-source.mjs';
import {issueLabel,watchMethod,syncStatus} from './tracker-sync-status.mjs';
const {w}=data;
const picker=()=>typeof window.showDirectoryPicker==='function';
const droppable=()=>!!(globalThis.DataTransferItem?.prototype.webkitGetAsEntry||globalThis.DataTransferItem?.prototype.getAsEntry);

function updateButtons(guide,state,system){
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
}

function drawNotices(guide,page,state){
  const toolbar=guide.querySelector('#story-panel .save-status');
  const method=watchMethod(state);
  const notices=[];
  if(state.busy)notices.push(w.saving);
  else if(state.problem&&method)notices.push((providers[method]||'Folder')+' · '+issueLabel(state.problem));
  else if(state.inputIssue)notices.push(issueLabel(state.inputIssue.code));
  else if(state.follow&&state.source?.name==='SAVEDATA')notices.push(w.latest);
  if(state.readAt)notices.push(w.last+' · '+new Date(state.readAt).toLocaleString());
  const text=notices.join(' · ');
  if(toolbar.textContent!==text)toolbar.textContent=text;
  toolbar.hidden=!text;

  // Manual imports have no method tab. Keep their feedback with the two
  // file actions, even if a different reader is still running.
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
const withDate=new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'medium'});
function showTime(el,stamp,today){
  const date=new Date(stamp);
  const format=date.toDateString()===today?timeOnly:withDate;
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
  const watches=[state,state.system].filter(w=>w.follow&&watchMethod(w)==='local'&&!w.source?.remote);
  const live=watches.filter(w=>w.live);
  const dropped=live.filter(w=>!w.source.persistent);
  const partial=dropped.some(w=>w.source.selected||w.source.name!=='SAVEDATA');
  connect.hidden=!picker();
  connect.disabled=state.busy||state.system.busy;
  connect.querySelector('span').textContent=live.length?'Change sync folder':'Auto-sync save folder';
  target.hidden=!droppable();
  tip.hidden=!target.hidden&&picker();
  tip.textContent=connect.hidden&&!target.hidden?'Folder sync needs a drag in this browser. Use Open save file or Open system save below for a one-time import.':connect.hidden?w.unsupported:both?w.pairHint:w.syncHint;
  if(!target.hidden){
    const label=page.querySelector('[data-drive-state]');
    const detail=page.querySelector('[data-drive-help]');
    const status=!live.length?w.dropTitle:
      live.length===2?'Live · Numbered and system saves':live[0]===state?'Live · Numbered saves':'Live · System save';
    const needsFolder=!live.length||watches.some(w=>w.problem);
    const hint=needsFolder?(both?w.pairDrop:w.dropHint):!dropped.length?'':partial?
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
  for(const [name,source] of [['slot',state],['system',system]]){
    const read=page.querySelector('[data-'+name+'-read]');
    read.hidden=!source.readAt;
    read.textContent=source.readAt?w.last+' · '+new Date(source.readAt).toLocaleString():'';
  }
  page.querySelector('.save-source').textContent=[numbered,profile].filter(Boolean).join(' + ')||w.noSave;
  const drop=page.querySelector('.save-drop');
  drop.textContent=droppable()?w.folderDrop:'';
  drop.hidden=!droppable()||(live&&system.live);
  updateButtons(guide,state,false);
  updateButtons(guide,system,true);
  drawNotices(guide,page,state);
  for(const group of page.querySelectorAll('.source-settings > div'))group.hidden=!group.querySelector('button:not([hidden])');
}

export function bindSources(guide,page,session,signal){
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
