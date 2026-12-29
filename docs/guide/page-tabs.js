// Runs the tabs of the demon and Persona pages (page-tabs.cjs draws them): which
// panel shows, the tab row's keys, and the previous and next links, which open
// the neighbouring page on the tab on screen when it has that tab.
//
// The address belongs to app.js. It shows the tab an address names with
// showTab, which announces nothing. A tab the reader picks, by the tab row or
// by following a search result into a hidden panel (revealTab), bubbles a
// 'page-tab' event from its article with {key}, so app.js can name it in the
// address. The main tab's key is ''.
import {pathKey,routes} from './page-shelf.js';
const bound=new WeakSet();
const neighbours=new WeakMap();

const rowOf=page=>page.querySelector(':scope > .page-tabs[role=tablist], :scope > [data-profile-view] > .page-tabs[role=tablist]');
const toggleOf=page=>page.querySelector('[data-panel-toggle]');
const current=row=>row?.querySelector('[role=tab][aria-selected=true]');
const tabsOf=row=>[...row.querySelectorAll('[role=tab]')];
const panelOf=(page,tab)=>page.querySelector('#'+CSS.escape(tab.getAttribute('aria-controls')));

function showProfile(page,row,key) {
  const tabs=tabsOf(row);
  const chosen=tabs.find(tab=>tab.dataset.tab===key)??tabs[0];
  for(const tab of tabs) {
    const on=tab===chosen;
    tab.setAttribute('aria-selected',String(on));
    tab.tabIndex=on?0:-1;
    panelOf(page,tab).hidden=!on;
  }
  return chosen.dataset.tab;
}

// Party setup belongs to the whole encounter. Leave the selected enemy in
// place while its group is hidden so closing the setup restores that enemy.
export function showTab(page,key) {
  const row=rowOf(page),toggle=toggleOf(page);
  if(!row&&!toggle)return '';
  const expanded=toggle&&toggle.dataset.panelToggle===key;
  if(toggle){
    toggle.setAttribute('aria-expanded',String(expanded));
    panelOf(page,toggle).hidden=!expanded;
    page.querySelector(':scope > [data-profile-view]').hidden=expanded;
  }
  const shown=expanded?key:row?showProfile(page,row,key):'';
  for(const link of page.querySelectorAll(':scope > .demon-steps a[data-tabs]')) {
    if(!neighbours.has(link))neighbours.set(link,pathKey(new URL(link.href)));
    const id=neighbours.get(link);
    if(id)link.setAttribute('href',shown&&link.dataset.tabs.split(' ').includes(shown)?'#'+id+'/'+shown:routes[id]);
  }
  return shown;
}

// A reader's pick: show it and tell app.js.
function choose(page,key) {
  const shown=showTab(page,key);
  page.dispatchEvent(new CustomEvent('page-tab',{bubbles:true,detail:{key:shown}}));
  return shown;
}

// Clicks and the keys of the WAI-ARIA tabs pattern, with automatic activation:
// Left and Right move to the next tab round the row and show it, Home and End
// to the first and last. Once per article, for the lifetime of `signal`.
export function setupPageTabs(page,signal) {
  const row=rowOf(page),toggle=toggleOf(page);
  if((!row&&!toggle)||bound.has(page))return;
  bound.add(page);
  signal.addEventListener('abort',()=>bound.delete(page),{once:true});
  toggle?.addEventListener('click',()=>{
    const open=toggle.getAttribute('aria-expanded')==='true';
    choose(page,open?(current(row)?.dataset.tab??''):toggle.dataset.panelToggle);
  },{signal});
  if(!row)return;
  row.addEventListener('click',event=>{
    const tab=event.target.closest('[role=tab]');
    if(tab) choose(page,tab.dataset.tab);
  },{signal});
  row.addEventListener('keydown',event=>{
    if(event.altKey||event.ctrlKey||event.metaKey||event.shiftKey) return;
    const tabs=tabsOf(row),at=tabs.indexOf(event.target.closest('[role=tab]'));
    const to={Home:0,End:tabs.length-1,ArrowRight:(at+1)%tabs.length,ArrowLeft:(at-1+tabs.length)%tabs.length}[event.key];
    if(at<0 || to===undefined) return;
    event.preventDefault();
    choose(page,tabs[to].dataset.tab);
    tabs[to].focus();
  },{signal});
}

// Focus the visible control when arriving through a direct link.
export const selectedTab=page=>page.querySelector('[data-panel-toggle][aria-expanded=true]')||current(rowOf(page));

// Shows the tab that holds `target` when its panel is hidden, as a reader's
// pick. Returns whether it changed the tab.
export function revealTab(target) {
  const panel=target.closest('.page-tab-panel[data-tab-panel], [data-profile-view]');
  const page=panel?.closest('article');
  if(!page||(!panel.hidden&&!panel.closest('[data-profile-view][hidden]')))return false;
  choose(page,panel.dataset.tabPanel??'');
  return true;
}
