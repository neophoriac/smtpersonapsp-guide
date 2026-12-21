import {mountAtlasProject,atlasLinkParams} from '../atlas/atlas.mjs';
import {decorateSidebar,updateSidebar,listenSidebar,collapseOnPhone,trackerShortcut,setupPartyShortcut} from './sidebar.js';
import {createGuideView} from './guide-view.js';
import {scheduleFlutter} from './guide-flutter.mjs';
import {createReadingPlace} from './reading-place.js';
import {setupStores} from '../reference/stores.js';
import {setupInventory,revealInventory} from '../reference/inventory.js';
import {setupCharacters} from '../reference/characters.js';
import {setupSkills,openSkill} from '../compendium/skills.js';
import {setupTooltips} from './tooltips.js';
import {setupDemons} from '../compendium/demons.js';
import {setupEntryStatus} from '../compendium/compendium.mjs';
import {setupBossIndex} from '../compendium/boss-index.js';
import {setupContactReplies} from '../compendium/contact-replies.js';
import {setupStats} from '../reference/stats-calc.js';
import {setupPersonas,setupPersonaPage,setupDemonFusion} from '../compendium/personas.js';
import {setupConversations} from '../atlas/conversations.js';
import {setupDirections} from '../atlas/directions.mjs';
import {setupExploration} from '../atlas/exploration.mjs';
import {setupTracker} from '../tracker/tracker.mjs';
import {openPartyMember} from '../party/party.mjs';
import {setupReach} from '../party/formations.mjs';
import {focusReference} from './anchor.js';
import {guide} from './guide-root.js';
import {isShelved,takeShelved} from './page-shelf.js';
import {setupPageTabs,showTab,selectedTab} from './page-tabs.js';

const project=document.querySelector('[data-atlas-project]');
const startTitle=document.title;
const host=project.querySelector('[data-atlas-project-view]');
const pages=new Map(Array.from(guide?.querySelectorAll('[data-page]')||[],node=>[node.dataset.page,node]));
// Shelved articles (page-shelf.js) join the Guide, and this map, when first opened.
const hasPage=key=>pages.has(key)||isShelved(key);
function pageFor(key) {
  if(!pages.has(key)&&isShelved(key)) pages.set(key,takeShelved(key));
  return pages.get(key);
}
const lifetime=new AbortController();
setupTooltips(lifetime.signal);

// Keep selections on return visits. Load the calculator only on its first visit.
let fusionLoad,fusion,fusionVisit;
const fusionHash=/^#fusion\/(personas|demons)\/([a-z0-9-]+)$/;
function selectFusionEntry(){
  const entry=fusionHash.exec(location.hash);
  if(entry)fusion.selectEntry(entry[1],entry[2]);
}
function openFusion(page){
  const error=page.querySelector('[data-fusion-error]');
  const bench=page.querySelector('.fz-bench');
  const controls=page.querySelector('.fusion-controls');
  error.hidden=true;
  page.setAttribute('aria-busy','true');
  fusionLoad=import('../fusion/fusion-view.mjs').then(({setupFusion})=>{
    if(lifetime.signal.aborted)return;
    controls.hidden=bench.hidden=false;
    fusion=setupFusion(page,lifetime.signal,tracker.observeSlot);
    if(!page.hidden)selectFusionEntry();
  }).catch(reason=>{
    console.error(reason);
    fusionLoad=null;
    controls.hidden=bench.hidden=true;
    error.hidden=false;
    error.querySelector('button').onclick=()=>openFusion(page);
  }).finally(()=>page.removeAttribute('aria-busy'));
}
const events={signal:lifetime.signal};
const conversations=setupConversations(host,lifetime.signal);
let openStores,characters;
// #casinos/ref and #casino-key/ref open a Judgment 1999 page at a section or a
// Code Breaker machine, from a map pin or the Casino Games checklist.
// #items-key/id opens an item's entry, for example from a casino prize.
// #negotiation/ref and #negotiation-key/ref open a Demon Negotiation page at a section, from a demon page.
// #stats-key/ref opens a Stats and Growth page at a section, such as the points calculator.
// #igor/ref opens Igor's Advice at one of his topics, from the page's own topic list.
const referenceHash=/^#(skills|statuses|stores|characters|tracker|party|casinos|casino-[a-z-]+|negotiation(?:-[a-z]+)?|stats(?:-[a-z]+)?|igor|items-[a-z]+|guide(?=\/optional$))\//;
// Profile URLs can open a specific tab, including a boss form or companion.
// The page's own address shows its main tab.
const tabHash=/^#((?:demons|personas|bosses)\/[^/]+|party(?=\/(?:formations|cards|inventory|personas)$))\/([^/]+)$/;
// Only the full guide owns the bare URL. The standalone map starts at its chooser.
const pageKey=()=>guide&&!location.hash?'guide':fusionHash.test(location.hash)?'fusion':
  tabHash.exec(location.hash)?.[1]||referenceHash.exec(location.hash)?.[1]||location.hash.slice(1);
const starts=JSON.parse(document.getElementById('starts').textContent);
// One sidebar state for every map world and the Guide (guide-view.js).
const sidebar={width:'432px'};
const state={maps:new Map()};
let lastMap='#map=mikage', routing=false;
const activeLinks=new WeakMap();
let stepLink;

function initialCamera(panel) {
  // Start close enough to read the town, with neighbouring groups at its edges.
  // The project takes over camera restoration after the first visit.
  const mobile=matchMedia('(max-width:48rem)').matches;
  const dock=mobile?0:Math.min(432,innerWidth*.45)+24;
  const available=innerWidth-dock;
  const scale=Math.min(available/(panel.w+72),(innerHeight-(mobile?154:70))/(panel.h+50));
  if(scale<=0) return undefined;
  const topSpace=mobile ? Math.max(0,(innerHeight-scale*panel.h)/2-94) : 26;
  return {x:panel.x+panel.w/2-dock/(2*scale),y:panel.y+panel.h/2+topSpace/scale,scale};
}

const templates=project.querySelectorAll('template[data-atlas-map]');
for(const template of templates) {
  const id=template.dataset.atlasMap;
  const {label,panel}=starts[id];
  decorateSidebar(template,label,guide);
  state.maps.set(id,{sidebar,camera:initialCamera(panel)});
}

// The map and the Guide take turns, as in the Kenzan guide. The Atlas project
// is mounted only while a map or the map chooser shows, and the Guide's view
// only while an article does. Each comes back from its saved state: the map
// from the project state, and the Guide at the reader's place.
const guideView=guide && createGuideView(document.getElementById('map-view'),templates[0],guide,sidebar,lifetime.signal);
const tracker=setupTracker(guide,lifetime.signal,()=>{
  const shell=host.querySelector('.atlas-shell');
  return {shell,id:activeLinks.get(shell)?.place};
},guideView && trackerShortcut(guideView.layout));
if(guideView)setupPartyShortcut(guideView.layout,tracker.observeSlot,lifetime.signal);
const showEntry=setupEntryStatus(tracker.observeSlot,lifetime.signal);
const place=guideView && createReadingPlace(guide,lifetime.signal);
const directions=setupDirections(host,lifetime.signal,()=>{
  // An edited route must not be replaced by the original walkthrough on return.
  const params=new URLSearchParams(location.hash.slice(1));
  if(!params.has('from')||!params.has('to'))return;
  lastMap='#map='+mapWorld();
  history.replaceState(history.state,'',lastMap);
  host.querySelector('.town').href=lastMap;
});
let mapLifetime,mapController;
const exploration=setupExploration(host,lifetime.signal,tracker.observeSlot,!guide,(map,area)=>{
  mapController?.open({map,area});
});
const adapters=Object.fromEntries([...state.maps.keys()].map(id=>[id,{
  ...tracker.adapter(id),travelRoutes:directions.adapter(id),areaShading:exploration.adapter(id)
}]));

function mountMap() {
  unmountMap();
  mapLifetime=new AbortController();
  const signal=mapLifetime.signal;
  mapController=mountAtlasProject(project,{signal,state,adapters,urlNavigation:true});
  // Registered after the project's own listeners, so these run once Atlas has
  // routed the new address or handled the click.
  window.addEventListener('hashchange',mapRouted,{signal});
  project.addEventListener('click',projectClicked,{signal});
}
function unmountMap() {
  mapLifetime?.abort();
  mapLifetime=undefined;
  mapController=undefined;
}
lifetime.signal.addEventListener('abort',unmountMap,{once:true});
const mapWorld=()=>new URLSearchParams(lastMap.slice(1)).get('map')||'mikage';

function rewriteLegacy() {
  const p=new URLSearchParams(location.hash.slice(1));
  // Keep old shares working after assigning these events to their actual world.
  const moved={'d24-00-room-64':'d0a-00-room-64','d24-00-room-687':'d0a-00-room-687',
    'mikage-town-room-88':'other-town-room-88','mikage-town-room-85':'other-town-room-85'};
  const previous=p.get('area')||p.get('location')?.replace(/^area:/,'');
  if(p.get('map')==='mikage' && (Object.hasOwn(moved,previous)||p.get('pin')==='reward-88-6-5')){
    p.set('map','other');
    if(Object.hasOwn(moved,previous)){p.delete('location');p.set('area',moved[previous]);}
    history.replaceState(history.state,'','#'+p);
    return;
  }
  const match=/^(hermelin-(?:1f|2f|3f|gym))(-rooms|-game|-compare)?$/.exec(p.get('map'));
  if(!match) {
    // Older links from Atlas shares and the Guide resolve to the surviving art.
    const key=p.get('area')||p.get('location')?.replace(/^area:/,'');
    if(!key) return;
    const schoolRooms={infirmary:3,courtyard:6,passageway:512,'class-1-2':530,'class-1-3':520,'class-1-4':514};
    const formerRoom=key.startsWith('psp-') && schoolRooms[key.slice(4)];
    const floor=key.replace(/-(?:automap|game(?:-south)?|hall)$/,'');
    const target=formerRoom?'hermelin-1f-room-'+formerRoom:key==='psp-legend'?'hermelin-1f':floor;
    if(target===key) return;
    p.delete('location');
    p.set('area',target);
    history.replaceState(history.state,'','#'+p);
    return;
  }
  const [,floor,kind]=match;
  const pin=p.get('pin')||p.get('location')?.replace(/^area:/,'');
  const next=new URLSearchParams({map:'mikage'});
  if(kind==='-rooms') next.set('area',floor+'-'+(pin||starts.mikage.rooms[floor]));
  else if(pin && !kind) next.set('pin',pin==='room-512' && floor==='hermelin-gym'?'hermelin-gym-room-512-45-1':pin);
  else next.set('area',floor);
  history.replaceState(history.state,'','#'+next);
}

// The address names an article. Show it in the Guide's view, unmounting the
// map first. A reader coming back to an entry finds the article as they left
// it, unless `restore` is false: a link to the article on screen returns to its
// top. Returns whether the reader's place was restored.
function showArticle({focus=false,restore=true}={}) {
  // Release modal focus before hiding an article or focusing another entry.
  characters?.dismiss();
  fusion?.dismiss();
  place.leave();
  const arriving=!guideView.shown;
  if(arriving) {
    unmountMap();
    guideView.show();
  }
  const page=pageFor(pageKey());
  for(const node of pages.values()) node.hidden=node!==page;
  guideView.fitArtwork(page);
  showAddressedTab(page);
  const visit=place.enter(page);
  const heading=page.querySelector('h1');
  if(page.dataset.page==='stores') openStores??=setupStores(page,lifetime.signal);
  if(page.dataset.page.startsWith('items-')) setupInventory(page,lifetime.signal);
  if(page.dataset.page==='characters') characters??=setupCharacters(page,lifetime.signal);
  if(page.dataset.page==='skills') setupSkills(page,lifetime.signal);
  if(page.dataset.page==='statuses'){
    // Keep the addressed row visible even if focus leaves the tab or Back
    // restores a reading position instead of calling openReference again.
    for(const row of page.querySelectorAll('[data-section]')){
      row.toggleAttribute('data-addressed',location.hash==='#statuses/'+row.dataset.section);
    }
  }
  showEntry(page);
  if(page.dataset.page==='demons') setupDemons(page,lifetime.signal,tracker.observeSlot);
  if(page.dataset.page==='bosses') setupBossIndex(page,lifetime.signal);
  if(page.dataset.page==='personas') setupPersonas(page,lifetime.signal,tracker.observeSlot);
  if(page.dataset.page==='fusion'){
    // Back from a reference page should keep the pair and item the reader
    // chose. Only apply the link's starting selection on a different visit.
    if(!fusionLoad)openFusion(page);
    else if(fusion&&fusionVisit!==visit)selectFusionEntry();
    fusionVisit=visit;
  }
  if(page.dataset.page==='stats'||page.dataset.page.startsWith('stats-')) setupStats(page,lifetime.signal);
  if(page.dataset.page.startsWith('personas/')){
    setupPersonaPage(page,lifetime.signal);
    const box=page.querySelector('[data-persona-recipes]');
    const input=box?.querySelector('input');
    const recipe=location.hash.startsWith('#'+page.dataset.page+'/fusion?')&&
      new URLSearchParams(location.hash.split('?')[1]).get('recipe');
    if(input&&(recipe||input.dataset.recipeSearch)){
      input.value=recipe||'';
      input.dispatchEvent(new Event('input'));
      if(recipe)input.dataset.recipeSearch=recipe;
    }
  }
  if(page.dataset.page.startsWith('demons/')){
    setupDemonFusion(page,lifetime.signal);
    const showReplies=setupContactReplies(page,lifetime.signal);
    const hash=location.hash;
    const query=hash.startsWith('#'+page.dataset.page+'/negotiation?')&&new URLSearchParams(hash.split('?')[1]).get('find');
    showReplies?.(query).then(target=>{
      if(!target||location.hash!==hash||page.hidden||lifetime.signal.aborted)return;
      if(!target.matches('input'))target.tabIndex=-1;
      focusReference(page,target,lifetime.signal);
    });
  }
  const restored=restore && place.restore(focus);
  if(!restored) openReference(page,focus);
  updateSidebar(guideView.layout,page.dataset.page,lastMap,arriving);
  document.title=location.hash?heading.textContent+' · Shin Megami Tensei Persona':startTitle;
  return restored;
}

// The tab the address names, before the reader's place is restored on it. An
// address naming a tab the page lacks becomes the page's own address.
function showAddressedTab(page) {
  setupPageTabs(page,lifetime.signal);
  const named=tabHash.exec(location.hash)?.[2]?.split('?')[0]??'';
  const shown=showTab(page,named);
  if(shown!==named) history.replaceState(history.state,'','#'+page.dataset.page+(shown?'/'+shown:''));
}

// A tab's address focuses its tab. The page opens at its top unless the tab
// row would sit in the lower part of the room, as below a phone's tall head;
// then the row comes up below the search field.
function openTab(page,tab) {
  const top=guide.querySelector('.guide-topbar').getBoundingClientRect().bottom;
  const room=guide.getBoundingClientRect().bottom-top;
  if(tab.parentElement.getBoundingClientRect().bottom>top+room*.6) focusReference(page,tab.parentElement,lifetime.signal,tab);
  else tab.focus({preventScroll:true});
}

// A new visit to an article: start at its top, or at the entry its address
// names, below the search field.
function openReference(page,focus) {
  guide.scrollTop=0;
  if(location.hash==='#guide/optional'){
    focusReference(page,page.querySelector('[data-optional-index]'),lifetime.signal);
  }
  if(page.dataset.page==='tracker'&&referenceHash.test(location.hash)){
    const key=location.hash.slice('#tracker/'.length);
    const group=Array.from(page.querySelectorAll('[data-side-list]')).find(el=>el.dataset.sideList===key);
    if(key.startsWith('list-')){
      focusReference(page,tracker.showList(key.slice(5))||page.querySelector('h1'),lifetime.signal);
    }else if(/^boss-(alice|lady-snow|lady-masquerade|[0-9]+)$/.test(key)){
      focusReference(page,tracker.showBoss(key.slice(5)),lifetime.signal);
    }else if(group){
      tracker.showOptional(group);
      group.open=true;
      focusReference(page,group.querySelector('summary'),lifetime.signal);
    }else page.querySelector('h1').focus({preventScroll:true});
  }
  // #party/id opens a member's tab in the loaded save.
  if(page.dataset.page==='party'&&/^#party\/\d+$/.test(location.hash)){
    const member=openPartyMember(page,location.hash.split('/')[1]);
    if(member)focusReference(page,member,lifetime.signal);
    else page.querySelector('h1').focus({preventScroll:true});
  }
  if(/^(casino|negotiation|stats|statuses$|igor$)/.test(page.dataset.page)&&referenceHash.test(location.hash)){
    const ref=location.hash.split('/')[1];
    const target=Array.from(page.querySelectorAll('[data-section]')).find(el=>el.dataset.section===ref);
    if(target)focusReference(page,target,lifetime.signal);
    else page.querySelector('h1').focus({preventScroll:true});
  }
  if(page.dataset.page==='skills'&&referenceHash.test(location.hash))openSkill(page,location.hash,lifetime.signal);
  if(page.dataset.page==='stores') openStores(location.hash);
  if(page.dataset.page.startsWith('items-')&&referenceHash.test(location.hash)){
    const id=location.hash.split('/')[1];
    const item=Array.from(page.querySelectorAll('.inv-item')).find(el=>el.dataset.item===id);
    if(item){
      revealInventory(item);
      focusReference(page,item,lifetime.signal,item.querySelector('summary'));
    }else page.querySelector('h1').focus({preventScroll:true});
  }
  if(page.dataset.page==='characters') characters.open(location.hash);
  const recipe=page.querySelector('[data-recipe-search]');
  if(recipe){
    const row=recipe.closest('[data-persona-recipes]').querySelector('tbody tr');
    if(row){
      focusReference(page,row,lifetime.signal,row.querySelector('a'));
      return;
    }
  }
  if(focus&&!referenceHash.test(location.hash)) {
    const tab=tabHash.test(location.hash)&&selectedTab(page);
    if(tab) openTab(page,tab);
    else page.querySelector('h1').focus({preventScroll:true});
  }
}

// The address names a map or the chooser, and the Guide's view is showing.
// Hide it and mount the Atlas project again. Coming back to the map's last
// address reopens the world as the reader left it: the project restores its
// saved camera and selection when the address names only the world.
// Runs while `routing` is set, so Atlas's restored selection adds no history entry.
function leaveGuide() {
  characters?.dismiss();
  fusion?.dismiss();
  const focused=guideView.layout.contains(document.activeElement);
  place.leave();
  guideView.hide();
  const hash=location.hash;
  const resume=hash===lastMap;
  if(resume) history.replaceState(history.state,'','#map='+mapWorld());
  try { mountMap(); }
  finally { if(resume) history.replaceState(history.state,'',hash); }
  mapRouted();
  // Focus left with the Guide's view. Unless Atlas has placed it, give it to the map.
  if(focused && (!document.activeElement || document.activeElement===document.body))
    host.querySelector('#atlas-map')?.focus({preventScroll:true});
}

// The map's own sidebar and title, after Atlas has routed an address.
function showMapShell() {
  const shell=host.querySelector('.atlas-shell');
  if(!shell) {
    document.title='Choose a map · Shin Megami Tensei Persona';
    return;
  }
  const id=shell.dataset.world;
  lastMap=location.hash||'#map='+id;
  updateSidebar(shell,undefined,lastMap);
  const planner=directions.render(shell);
  const params=new URLSearchParams(lastMap.slice(1));
  exploration.render(shell,activeLinks.get(shell)??{area:params.get('area'),place:params.get('pin')});
  if(params.get('map')===id&&params.has('from')&&params.has('to')){
    planner.follow(params.get('from'),params.get('to'),params.get('roads'),lastMap);
  }
  document.title=starts[id].label+' · Shin Megami Tensei Persona';
}

function mapRouted() {
  const params=new URLSearchParams(location.hash.slice(1));
  if(params.get('map') && ([...params.keys()].length===1 || params.has('from')&&params.has('to')) &&
    host.querySelector('#atlas-selection:not([hidden])')) {
    host.querySelector('#atlas-clear-selection')?.click();
  }
  showMapShell();
  routing=false;
}

if(guide) {
  project.querySelector('[data-atlas-show-landing]').href='#maps';
  guide.addEventListener('click',event=>{
    if(!event.button&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&!event.altKey)
      stepLink=event.target.closest('.side-links a,.walk-route');
  },events);
  listenSidebar(guideView.layout,lifetime.signal);
  setupReach(pages.get('formations'),lifetime.signal);
  // A tab the reader picks takes the entry's address in place, so Back still
  // leaves the page and Back or Forward to the entry reopens the tab.
  guide.addEventListener('page-tab',({target:page,detail:{key}})=>{
    const hash='#'+page.dataset.page+(key?'/'+key:'');
    if(page.hidden||location.hash===hash) return;
    history.replaceState(history.state,'',hash);
    place.readdressed();
  },events);
  // A link to the article on screen, such as its chapter link, returns to its top.
  guideView.layout.addEventListener('click',event=>{
    const link=event.target.closest('a[href]');
    if(!link||event.defaultPrevented||event.button||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey) return;
    if(link.href!==location.href || !hasPage(pageKey())) return;
    event.preventDefault();
    showArticle({focus:true,restore:false});
  },events);
  // The map's Guide links return to the last article read, at the reader's
  // position, in a new history entry. Before any article, they open the Guide.
  document.getElementById('map-view').addEventListener('click',event=>{
    const link=event.target.closest('a[href]');
    if(!link||guideView.shown||event.defaultPrevented||event.button||
      event.ctrlKey||event.metaKey||event.shiftKey||event.altKey) return;
    const url=new URL(link.href);
    if(url.hash!=='#guide'||url.origin+url.pathname+url.search!==location.origin+location.pathname+location.search) return;
    if(!place.resume()) return;
    event.preventDefault();
    routing=true;
    stepLink=null;
    showArticle({focus:true});
    routing=false;
  },events);
  // A jump between two entries of one article changes no address, so only
  // popstate reports it. Show that entry's own place.
  window.addEventListener('popstate',()=>{
    if(!guideView.shown || !place.moved()) return;
    routing=true;
    stepLink=null;
    showArticle({focus:true});
    routing=false;
  },events);
}

// While an article is open, Escape closes a phone's open sidebar and ends
// there. Fields, dialogs, the story controls and popovers marked
// data-owns-escape in the Guide keep it.
const ownsEscape='input:not([type=checkbox],[type=radio]),textarea,select,[contenteditable]:not([contenteditable=false]),'+
  'search,[role=search],[role=combobox],[role=listbox],dialog,[role=dialog],[data-story-control],[data-owns-escape]';
window.addEventListener('keydown',event=>{
  if(event.key!=='Escape' || !guideView?.shown || (guide.contains(event.target) && event.target.closest(ownsEscape))) return;
  event.stopPropagation();
  collapseOnPhone(guideView.layout,true);
},{...events,capture:true});
rewriteLegacy();
// The standalone map has no articles. Resolve deep shop links in the full
// guide without changing the map's own local links or the Back destination.
function redirectShop() {
  if(guide||pageKey()!=='stores')return false;
  location.replace('index.html'+location.hash);
  return true;
}
// Registered before the project mounts, so this runs ahead of its listener.
window.addEventListener('hashchange',event=>{
  rewriteLegacy();
  if(redirectShop()){event.stopImmediatePropagation();return;}
  routing=true;
  if(hasPage(pageKey())) {
    event.stopImmediatePropagation();
    const restored=showArticle({focus:true});
    // Back from a map pin should return to the step that opened it.
    const article=pageFor(pageKey());
    if(stepLink&&article.contains(stepLink)&&new URL(event.oldURL).hash.startsWith('#map=')){
      if(restored) stepLink.focus({preventScroll:true});
      else focusReference(article,stepLink.closest('li')||stepLink,lifetime.signal,stepLink);
    }
    stepLink=null;
    routing=false;
    return;
  }
  if(guideView?.shown) {
    event.stopImmediatePropagation();
    leaveGuide();
  }
  // Otherwise the mounted project routes it, and mapRouted follows.
},events);

// Keep area titles and return links away from the centre of the artwork.
host.addEventListener('atlas-selection-change',({target:shell,detail:{link}})=>{
  activeLinks.set(shell,link);
  exploration.select(shell,link);
  const area=link?.area || (link?.location?.startsWith('area:') && link.location.slice(5));
  if(link?.place)queueMicrotask(()=>{
    if(activeLinks.get(shell)===link){
      tracker.decoratePin(shell,link.place);
      directions.decoratePin(shell,link.place);
    }
  });
  shell.toggleAttribute('data-artwork',!!area);
  const entrances=area && starts[shell.dataset.world].returns[area];
  if(area) queueMicrotask(()=>{
    if(activeLinks.get(shell)!==link) return;
    const buttons=shell.querySelectorAll('#atlas-selection .detail-actions button');
    if(buttons.length===entrances?.length) buttons.forEach((b,i)=>b.textContent='Return to '+entrances[i]);
    conversations.attachRoster(shell,area);
  });
},events);

// A single native project click can emit both a reset and the restored
// selection before Atlas records the world. Keep it one browser history entry.
const projectAction=e=>!e.button&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&!e.altKey &&
  e.target.closest('a[data-atlas-open-map],a[data-atlas-show-landing]');
project.addEventListener('click',e=>{
  if(projectAction(e) && !e.defaultPrevented) routing=true;
},{...events,capture:true});

host.addEventListener('atlas-selection-change',({detail})=>{
  if(routing || detail.guided) return;
  const shell=host.querySelector('.atlas-shell');
  if(!shell) return;
  const hash='#'+atlasLinkParams(detail.link||{},new URLSearchParams({map:shell.dataset.world}));
  if(location.hash!==hash) history.pushState(history.state,'',hash);
  lastMap=hash;
  shell.querySelector('.town').href=hash;
},events);

function projectClicked(event) {
  const action=projectAction(event);
  if(!action) return;
  // Atlas clears the hash for All maps. Keep its history entry and focus,
  // but use the chooser's own address so reload and Back can distinguish it.
  if(guide && action.hasAttribute('data-atlas-show-landing'))
    history.replaceState(history.state,'',action.hash);
  const shell=host.querySelector('.atlas-shell');
  const restored=shell && activeLinks.get(shell);
  if(restored) {
    const hash='#'+atlasLinkParams(restored,new URLSearchParams({map:shell.dataset.world}));
    if(hash!==location.hash) history.replaceState(history.state,'',hash);
  }
  routing=false;
  showMapShell();
}
document.getElementById('guide-intro')?.remove();
if(hasPage(pageKey())) showArticle({focus:true});
else if(!redirectShop()) {
  // Atlas clears its selection on startup. Keep the requested route in the URL.
  routing=true;
  mountMap();
  mapRouted();
}
// One flight schedule for this document, independent of article and map navigation.
// Comparison frames and the old interactive flight study supply their own.
const flightStudy = new URLSearchParams(location.search).get('flight');
if (guide && window.top === window && !['1','preview'].includes(flightStudy)) {
  scheduleFlutter(lifetime.signal);
}
window.addEventListener('pagehide',e=>{ if(!e.persisted) lifetime.abort(); },events);
