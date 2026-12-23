import {address} from '../guide/reader-address.js';
import {node} from './tracker-dom.mjs';
import {listNames,summarize} from './tracker-lists.mjs';
import {renderLayout} from './tracker-layouts.mjs';
import {setupRecords,filterRecords} from './tracker-records.mjs';

const key='persona:ulus10432:tracker-layout:v1';
const ids=Object.keys(listNames);
function preferences(){
  let stored;
  try{stored=JSON.parse(localStorage.getItem(key));}catch{}
  const excluded=Array.isArray(stored?.excluded)?stored.excluded:[];
  return {both:stored?.both===true,selected:new Set(ids.filter(id=>!excluded.includes(id)))};
}
const focusKeys=['data-include','data-open-list','data-include-all','data-pending'];
function restoreControl(board,el){
  if(el.isConnected&&el.closest('[data-list-panel]'))return el;
  const attr=focusKeys.find(k=>el.hasAttribute(k));
  if(!attr)return;
  const value=el.getAttribute(attr);
  const target=board.querySelector('['+attr+'="'+value+'"]');
  if(target&&!target.hidden)return target;
  if(attr==='data-include-all')return board.querySelector('[data-include-all]');
  return board.querySelector('[data-include="'+value+'"]');
}

// Each checklist keeps its filters and map controls while collapsed.
export function setupBoard(page,data,signal,onMode,onProgress){
  const store=page.querySelector('[data-panel-store]');
  const panels=new Map([...store.children].map(panel=>[panel.dataset.track,panel]));
  const updateRecords=setupRecords(panels,data);
  const board=page.querySelector('[data-tracker-board]');
  const live=node('span',null,'sr-only');
  live.setAttribute('role','status');
  board.before(live);
  const header=node('div',null,'tracker-heading');
  page.querySelector('h1').before(header);
  header.append(page.querySelector('h1'),page.querySelector('.profile-actions'));
  let {selected,both}=preferences();
  const modes=page.querySelectorAll('[data-route-mode]');
  for(const button of modes)button.addEventListener('click',()=>{
    const next=button.dataset.routeMode==='both';
    if(both===next)return;
    both=next;
    persist();
    onMode();
  },{signal});
  let active=null,records,route,pending=false,reference=null;

  function persist(){
    try{localStorage.setItem(key,JSON.stringify({both,excluded:ids.filter(id=>!selected.has(id))}));}catch{}
  }
  function filter(){
    if(active)filterRecords(panels.get(active),pending,reference);
  }
  function render(){
    const focused=board.contains(document.activeElement)?document.activeElement:null;
    const state=summarize(records,selected);
    const view=renderLayout({...state,active});
    if(active){
      const mount=view.querySelector('[data-list-panel="'+active+'"]');
      mount.append(panels.get(active));
      filter();
    }
    const previous=board.querySelector('[data-list-panel] > [data-track]');
    if(previous)store.append(previous);
    board.replaceChildren(view);
    board.dataset.done=state.done;
    board.dataset.total=state.total;
    onProgress?.({route,done:state.done,total:state.total,included:state.included.length});
    const waiting=state.included.filter(l=>!l.available);
    const text=state.done+' / '+state.total+' · '+state.included.length+' lists tracked';
    if(live.textContent!==text)live.textContent=text;
    const note=page.querySelector('[data-waiting]');
    note.hidden=!waiting.length;
    note.textContent=waiting.length?'Waiting for save · '+waiting.map(l=>l.name).join(', '):'';
    if(focused)restoreControl(board,focused)?.focus({preventScroll:true});
  }
  const note=node('div',null,'board-waiting');
  note.dataset.waiting='';
  board.after(note);
  function open(id,deep=false){
    if(!panels.has(id))return;
    if(!deep)reference=null;
    if(deep){
      panels.get(id).querySelector('input[type=search]').value='';
      pending=false;
    }
    active=deep||id!==active?id:null;
    render();
    if(!deep)address(page,active?'list-'+active:'');
    if(!active||deep)return;
    const current=board.querySelector('[data-open-list="'+active+'"]');
    const bounds=current.getBoundingClientRect();
    if(bounds.top<65||bounds.bottom>innerHeight-100)current.scrollIntoView({block:'start'});
  }
  board.addEventListener('change',e=>{
    if(e.target.matches('[data-include]')){
      const id=e.target.dataset.include;
      if(e.target.checked)selected.add(id);else selected.delete(id);
      persist();render();
    }else if(e.target.matches('.box-filters select'))filter();
  },{signal});
  board.addEventListener('input',e=>{if(e.target.type==='search'){reference=null;filter();}},{signal});
  page.closest('#guide').addEventListener('reader-leave',()=>{
    if(reference&&location.hash!=='#tracker/'+reference.dataset.sideList){
      reference=null;
      filter();
    }
  },{signal});
  board.addEventListener('click',e=>{
    const action=e.target.closest('button')?.dataset;
    if(!action)return;
    if(action.openList)return open(action.openList);
    if(action.pending!==undefined)pending=!pending;
    else if(action.includeAll!==undefined){
      for(const {id} of records)if(action.includeAll==='true')selected.add(id);else selected.delete(id);
    }
    else return;
    persist();render();
  },{signal});
  return {
    get both(){return both;},
    showList(id){
      if(!records.some(record=>record.id===id))return;
      reference=null;
      open(id,true);
      return board.querySelector('[data-open-list="'+id+'"]');
    },
    showBoss(id){
      reference=null;
      open('bosses',true);
      const row=[...panels.get('bosses').querySelectorAll('[data-boss]')].find(el=>
        el.dataset.boss===id||el.dataset.bossProfile===id);
      if(!row)return board.querySelector('[data-open-list=bosses]');
      row.closest('details').open=true;
      return row.querySelector('a');
    },
    showOptional(group){
      reference=group;
      open('optional',true);
    },
    draw(view){
      for(const button of modes)button.setAttribute('aria-pressed',String((button.dataset.routeMode==='both')===both));
      records=view.lists;
      route=both?'both':view.scope.route||(view.scope.runs[0].data?'opening':null);
      if(active&&!records.some(r=>r.id===active))active=null;
      updateRecords(view);
      render();
    }
  };
}
