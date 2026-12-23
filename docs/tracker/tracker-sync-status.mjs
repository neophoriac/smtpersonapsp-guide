import {direct,isDropboxWatch} from '../saves/cloud/cloud-source.mjs';

// Touch browsers can expose the entry API even when the file manager can't
// drag a directory into a tab. This controls hints only, never actual drops.
export const folderPointer=globalThis.matchMedia?.('(any-pointer: fine)');
export function suggestFolderDrop(){
  const item=globalThis.DataTransferItem?.prototype;
  return !!(folderPointer?.matches&&(item?.webkitGetAsEntry||item?.getAsEntry));
}

// Mapped drives share the Folder controls. A dropped folder and a browser
// login may lose their reader on reload while the last snapshot survives.
export const method=name=>name==='mapped'?'local':name;
export function watchMethod(watch){
  if(watch.source)return method(watch.source.remote||'local');
  if(!watch.follow)return;
  if(!watch.cloudRef)return 'local';
  if(isDropboxWatch(watch))return 'dropbox';
  if(direct)return 'webdav';
}

const problems={
  cors:'Unreachable',server:'Unreachable',mapped:'Drive offline',retry:'Sync failed',
  auth:'Access denied',denied:'Access denied',signin:'Sign in',expired:'Sign in',
  folder:'Wrong folder',unavailable:'Can’t read folder',
  config:'Check setup',settings:'Check settings',missing:'No saves',stale:'Retrying',
  format:'Invalid save',invalid:'Invalid save',crypto:'Can’t decrypt',fileIssue:'Read failed',
  insecure:'HTTPS needed',upgrade:'Restart guide',limit:'Too many links',
  popup:'Popup blocked',popupBlocked:'Popup blocked',popupDenied:'Sign-in denied',
  popupTimeout:'Timed out'
};
export function issueLabel(code,system=false){
  if(code==='noConnection')return suggestFolderDrop()?'Drop again':'No folder';
  if(code==='empty')return system?'No system save':'No slot';
  return problems[code]||'Sync failed';
}

// One status per method. Surface a failed read even when the other role is
// live. A missing optional file must not hide a failure in the other one.
export function syncStatus(watches,system){
  if(!watches.length)return {label:'',issue:false};
  const failed=watches.find(w=>w.problem&&w.problem!=='empty')||watches.find(w=>w.problem);
  if(failed){
    const empty=watches.length>1&&watches.every(w=>w.problem==='empty');
    return {label:empty?'No saves':issueLabel(failed.problem,failed===system),issue:true};
  }
  if(watches.some(w=>!w.follow))return {label:'Paused',issue:false};
  if(watches.every(w=>w.live))return {label:'Live',issue:false};
  return {label:'Checking…',issue:false};
}
