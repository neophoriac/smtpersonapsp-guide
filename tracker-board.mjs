import {node} from './tracker-dom.mjs';
import {layouts,listNames,summarize} from './tracker-lists.mjs';
import {renderLayout} from './tracker-layouts.mjs';
import {setupRecords,filterRecords} from './tracker-records.mjs';

const key='persona:ulus10432:tracker-layout:v1';
const ids=Object.keys(listNames);
function preferences(){
  let stored;
  try{stored=JSON.parse(localStorage.getItem(key));}catch{}
  const layout=typeof stored?.layout==='string'&&Object.hasOwn(layouts,stored.layout)?stored.layout:'a';
  const excluded=Array.isArray(stored?.excluded)?stored.excluded:[];
  return {layout,both:stored?.both===true,selected:new Set(ids.filter(id=>!excluded.includes(id)))};
}
const fixed=layout=>['b','c','e'].includes(layout);
const focusKeys=['data-include','data-open-list','data-include-all','data-include-one','data-edit-lists','data-pending'];
function restoreControl(board,el){
  if(el.isConnected&&el.closest('[data-list-panel]'))return el;
  const attr=focusKeys.find(k=>el.hasAttribute(k));
  if(!attr)return;
  const value=el.getAttribute(attr);
  const target=board.querySelector('['+attr+'="'+value+'"]');
  if(target&&!target.hidden)return target;
  if(attr==='data-edit-lists')return board.querySelector('[data-edit-lists]');
  if(attr==='data-include-all')return board.querySelector('[data-include-all]');
  return board.querySelector('[data-include="'+value+'"]');
}

// Each checklist has a single, persistent DOM owner. Only the surrounding
// layout changes. The drawer, filter and map controls stay bound to the same
// session even when they are parked in the hidden store.
export function setupBoard(page,data,signal,onMode){
  const store=page.querySelector('[data-panel-store]');
  const panels=new Map([...store.children].map(panel=>[panel.dataset.track,panel]));
  const updateRecords=setupRecords(panels,data);
  const board=page.querySelector('[data-tracker-board]');
  const selector=page.querySelector('[data-layout-select]');
  const live=node('span',null,'sr-only');
  live.setAttribute('role','status');
  board.before(live);
  const header=node('div',null,'tracker-heading');
  page.querySelector('h1').before(header);
  header.append(page.querySelector('h1'),selector.parentNode);
  let {layout,selected,both}=preferences();
  const modes=page.querySelectorAll('[data-route-mode]');
  for(const button of modes)button.addEventListener('click',()=>{
    const next=button.dataset.routeMode==='both';
    if(both===next)return;
    both=next;
    persist();
    onMode();
  },{signal});
  for(const [id,name] of Object.entries(layouts))selector.add(new Option(id.toUpperCase()+' · '+name,id));
  selector.value=layout;
  let active=fixed(layout)?'boxes':null,records,choosing=false,pending=false,reference=null;

  function persist(){
    try{localStorage.setItem(key,JSON.stringify({layout,both,excluded:ids.filter(id=>!selected.has(id))}));}catch{}
  }
  function filter(){
    if(active)filterRecords(panels.get(active),pending,layout,reference);
  }
  function render(){
    const focused=board.contains(document.activeElement)?document.activeElement:null;
    const state=summarize(records,selected);
    const view=renderLayout({...state,active,layout,choosing,pending});
    if(active){
      const mount=view.querySelector('[data-list-panel="'+active+'"]');
      mount.append(panels.get(active));
      filter();
    }
    const previous=board.querySelector('[data-list-panel] > [data-track]');
    if(previous)store.append(previous);
    board.replaceChildren(view);
    board.dataset.layout=layout;
    board.dataset.done=state.done;
    board.dataset.total=state.total;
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
  function open(id,deep=false,keyboard=false){
    if(!panels.has(id))return;
    if(!deep)reference=null;
    if(deep){
      panels.get(id).querySelector('input[type=search]').value='';
      pending=false;
    }
    active=deep||id!==active||fixed(layout)?id:null;
    choosing=false;
    render();
    if(!active||deep)return;
    const mount=board.querySelector('[data-list-panel]');
    const deck=mount.closest('.deck-detail');
    const stacked=deck&&getComputedStyle(deck).getPropertyValue('--deck-stacked').trim()==='1';
    if(keyboard&&fixed(layout)){
      mount.tabIndex=-1;
      mount.setAttribute('aria-label',listNames[active]);
      mount.focus({preventScroll:true});
    }
    if(layout==='c'||stacked||(layout==='b'&&getComputedStyle(board.firstElementChild).getPropertyValue('--stacked').trim()==='1')){
      (deck||mount).scrollIntoView({block:'start'});
    }else if(layout==='b'||layout==='e'){
      const top=(deck||mount).getBoundingClientRect().top;
      if(top<65)(deck||mount).scrollIntoView({block:'start'});
    }else{
      const current=board.querySelector('[data-open-list="'+active+'"]');
      const bounds=current.getBoundingClientRect();
      if(bounds.top<65||bounds.bottom>innerHeight-100)current.scrollIntoView({block:'start'});
    }
  }
  function setLayout(){
    layout=selector.value;
    choosing=false;
    if(!active&&fixed(layout))active='boxes';
    persist();render();
  }
  selector.addEventListener('change',setLayout,{signal});
  board.addEventListener('change',e=>{
    if(e.target.matches('[data-include]')){
      const id=e.target.dataset.include;
      if(e.target.checked)selected.add(id);else selected.delete(id);
      persist();render();
    }else if(e.target.matches('.box-filters select'))filter();
  },{signal});
  board.addEventListener('input',e=>{if(e.target.type==='search'){reference=null;filter();}},{signal});
  window.addEventListener('hashchange',()=>{
    if(reference&&location.hash!=='#tracker/'+reference.dataset.sideList){
      reference=null;
      filter();
    }
  },{signal});
  function closeMenu(){
    choosing=false;render();
    board.querySelector('[data-edit-lists]')?.focus({preventScroll:true});
  }
  board.addEventListener('click',e=>{
    const action=e.target.closest('button')?.dataset;
    if(!action)return;
    if(action.openList)return open(action.openList,false,e.detail===0);
    if(action.editLists!==undefined){
      if(choosing)return closeMenu();
      choosing=true;render();
      board.querySelector('.board-choices input')?.focus({preventScroll:true});
      return;
    }
    if(action.pending!==undefined)pending=!pending;
    else if(action.includeAll!==undefined){
      for(const {id} of records)if(action.includeAll==='true')selected.add(id);else selected.delete(id);
    }
    else if(action.includeOne)selected.add(action.includeOne);
    else return;
    persist();render();
  },{signal});
  document.addEventListener('pointerdown',e=>{
    if(choosing&&!e.target.closest('.board-choices,[data-edit-lists]')){
      choosing=false;
      board.querySelector('.board-choices')?.remove();
      board.querySelector('[data-edit-lists]')?.setAttribute('aria-expanded','false');
    }
  },{signal,capture:true});
  board.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&choosing){e.preventDefault();e.stopPropagation();closeMenu();}
  },{signal});
  return {
    get both(){return both;},
    showOptional(group){
      reference=group;
      open('optional',true);
    },
    draw(view){
      for(const button of modes)button.setAttribute('aria-pressed',String((button.dataset.routeMode==='both')===both));
      records=view.lists;
      if(active&&!records.some(r=>r.id===active))active=fixed(layout)?'boxes':null;
      updateRecords(view);
      render();
    }
  };
}
