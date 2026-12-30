
import {visitPlanner} from '../psp/planner-entry.mjs';
import {createMapLoader,setupMapFeatures} from './map-loader.js';
import {updateSidebar,listenSidebar,collapseOnPhone} from './sidebar.js';
import {createGuideView} from './guide-view.js';
import {scheduleFlutter} from './guide-flutter.mjs';
import {createReadingPlace} from './reading-place.js';
import {restoreFilters} from './reader-address.js';
import {setupStores} from '../reference/stores.js';
import {setupInventory,revealInventory} from '../reference/inventory.js';
import {createProgress} from './progress-loader.js';
import {articleTools} from './article-tools.js';
import {setupTooltips} from './tooltips.js';
import {focusReference} from './anchor.js';
import {guide} from './guide-root.js';
import {createShelf,hasPage,pathKey} from './page-shelf.js';
import {setupPageTabs,showTab,selectedTab} from './page-tabs.js';

const project=document.querySelector('[data-atlas-project]');
const host=project.querySelector('[data-atlas-project-view]');
const overview=document.querySelector('[data-map-entry]');
const entryHash=overview && '#map='+overview.dataset.mapEntry;
const entryTitle=document.title;
// A map directory has a site-root <base> for artwork and Guide links. Its
// selections and history belong to the current document, including its query.
const mapURL=hash=>new URL(hash,location.href);
const replaceMapHash=hash=>history.replaceState(history.state,'',mapURL(hash));
// Atlas reads the hash synchronously on mount and traversal. Supply the
// directory's default only for a bare URL and retire it after routing.
function supplyWorld(){
  if(entryHash&&!location.hash)replaceMapHash(entryHash);
}
const lifetime=new AbortController();
const pages=createShelf(lifetime.signal);
setupTooltips(lifetime.signal);

// Keep selections on return visits. Load the calculator only on its first visit.
let fusionLoad,fusion,fusionVisit;
const fusionHash=/^#fusion\/(personas|demons)\/([a-z0-9-]+)$/;
function selectFusionEntry(){
  const entry=fusionHash.exec(location.hash);
  if(entry)fusion.selectEntry(entry[1],entry[2]);
  else if(location.hash.startsWith('#fusion?'))fusion.restore(new URLSearchParams(location.hash.slice(8)));
}
function openFusion(page){
  const error=page.querySelector('[data-fusion-error]');
  const bench=page.querySelector('.fz-bench');
  const tabs=page.querySelector('.fz-tabs');
  const controls=page.querySelector('.fusion-controls');
  error.hidden=true;
  page.setAttribute('aria-busy','true');
  fusionLoad=import('../fusion/fusion-view.mjs').then(({setupFusion})=>{
    if(lifetime.signal.aborted)return;
    tabs.hidden=controls.hidden=bench.hidden=false;
    fusion=setupFusion(page,lifetime.signal,progress.current.observeSlot);
    if(!page.hidden)selectFusionEntry();
  }).catch(reason=>{
    console.error(reason);
    fusionLoad=null;
    tabs.hidden=controls.hidden=bench.hidden=true;
    error.hidden=false;
    error.querySelector('button').onclick=()=>openFusion(page);
  }).finally(()=>page.removeAttribute('aria-busy'));
}
const events={signal:lifetime.signal};
let conversations,directions,exploration,atlas,puzzles;
let openStores,characters;
// #casinos/ref and #casino-key/ref open a Judgment 1999 page at a section or a
// Code Breaker machine, from a map pin or the Casino Games checklist.
// #items-key/id opens an item's entry, for example from a casino prize.
// #negotiation/ref and #negotiation-key/ref open a Demon Negotiation page at a section, from a demon page.
// #stats-key/ref opens a Stats and Growth page at a section, such as the points calculator.
// #igor/ref opens Igor's Advice at one of his topics, from the page's own topic list.
const referenceHash=/^#(skills|formations|statuses|stores|characters|tracker|party|ultimate-personas|snow-(?:towers|setups|courtyard|hypnos|nemesis|thanatos(?:-later)?)|casinos|casino-[a-z-]+|negotiation(?:-[a-z]+)?|stats(?:-[a-z]+)?|igor|items-[a-z]+|guide(?=\/optional$))\//;
// Profile URLs can open a specific tab, including a boss form or companion.
// The page's own address shows its main tab.
const tabHash=/^#((?:demons|personas|bosses|persona-plans)\/[^/]+|party(?=\/(?:formations|cards|inventory|personas)$))\/([^/]+)$/;
// Only the full guide owns the bare URL. The standalone map starts at its chooser.
// Bookmarks for the old second-climb section now open its own chapter.
const pageKey=()=>location.hash.startsWith('#battle-planner/')?'battle-planner':guide&&!location.hash?pathKey(location)||'guide':fusionHash.test(location.hash)?'fusion':
  location.hash==='#snow-thanatos/later'?'snow-thanatos-later':
  tabHash.exec(location.hash)?.[1]||referenceHash.exec(location.hash)?.[1]||location.hash.slice(1).replace(/^(skills|items-[a-z]+|demons|personas|fusion)\?.*$/,'$1');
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

const dock=document.getElementById('reader-sidebar');
const loadMap=createMapLoader({project,keepSelection:!!(guide||overview),starts,signal:lifetime.signal});
function initializeMap(modules){
  if(atlas)return;
  const features=setupMapFeatures(modules,host,lifetime.signal,progress.current.observeSlot,!guide,routeEdited,
    (map,area)=>mapController?.open({map,area}));
  ({conversations,directions,exploration}=features);
  for(const [id,{panel}] of Object.entries(starts)){
    state.maps.set(id,{sidebar,camera:initialCamera(panel)});
  }
  atlas=modules.atlas;
  puzzles=modules.puzzles;
}

// The map and the Guide take turns, as in the Kenzan guide. The Atlas project
// is mounted only while a map or the map chooser shows, and the Guide's view
// only while an article does. Each comes back from its saved state: the map
// from the project state, and the Guide at the reader's place.
const guideView=guide && createGuideView(document.getElementById('map-view'),dock,guide,sidebar,lifetime.signal);
let showEntry;
const progress=createProgress({guide,layout:guideView?.layout,pages,signal:lifetime.signal,currentPin(){
  const shell=host.querySelector('.atlas-shell');
  return {shell,id:activeLinks.get(shell)?.place};
}});
const place=guideView && createReadingPlace(guide,lifetime.signal);
function routeEdited(){
  // An edited route must not be replaced by the original walkthrough on return.
  const params=new URLSearchParams(location.hash.slice(1));
  if(!params.has('from')||!params.has('to'))return;
  lastMap='#map='+mapWorld();
  replaceMapHash(lastMap);
  host.querySelector('.town').href=lastMap;
}
let mapLifetime,mapController;
const adapters=resumeWorld=>Object.fromEntries([...state.maps.keys()].map(id=>[id,{
  ...progress.current.adapter(id),travelRoutes:directions.adapter(id,id===resumeWorld),areaShading:exploration.adapter(id),
  placeOverlay:puzzles.puzzleOverlay
}]));

function mountMap(incoming=location.hash,resumeWorld) {
  unmountMap();
  mapLifetime=new AbortController();
  const signal=mapLifetime.signal;
  try{
    mapController=atlas.mountAtlasProject(project,{signal,state,adapters:adapters(resumeWorld),urlNavigation:true});
  }catch(error){unmountMap();throw error;}
  queueMicrotask(()=>{if(!signal.aborted)conversations.readHash(incoming);});
  // Registered after the project's own listeners, so these run once Atlas has
  // routed the new address or handled the click.
  window.addEventListener('hashchange',mapRouted,{signal});
  project.addEventListener('click',projectClicked,{signal});
}
function unmountMap() {
  conversations?.dismiss();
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
    replaceMapHash('#'+p);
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
    replaceMapHash('#'+p);
    return;
  }
  const [,floor,kind]=match;
  const pin=p.get('pin')||p.get('location')?.replace(/^area:/,'');
  const next=new URLSearchParams({map:'mikage'});
  if(kind==='-rooms') next.set('area',floor+'-'+(pin||starts.mikage.rooms[floor]));
  else if(pin && !kind) next.set('pin',pin==='room-512' && floor==='hermelin-gym'?'hermelin-gym-room-512-45-1':pin);
  else next.set('area',floor);
  replaceMapHash('#'+next);
}

// The address names an article. Show it in the Guide's view, unmounting the
// map first. A reader coming back to an entry finds the article as they left
// it, unless `restore` is false: a link to the article on screen returns to its
// top. Returns whether the reader's place was restored.
function showArticle(tools,{focus=false,restore=true}={}) {
  const tracker=progress.current;
  const {setupCharacters,setupSkills,setupReach,setupDemons,setupBossIndex,setupBossParty,
    setupTakeda,setupPersonas,setupStats,setupPersonaPage,setupDemonFusion,setupContactReplies}=tools;
  // Release modal focus before hiding an article or focusing another entry.
  characters?.dismiss();
  fusion?.dismiss();
  place.leave();
  const arriving=!guideView.shown;
  if(arriving) {
    unmountMap();
    guideView.show();
  }
  // Release the drawer before moving focus to the new article.
  guideView.closeDrawer();
  const page=pages.show(pageKey());
  tracker?.visit(page);
  if(tools.setupParty)tracker.bindParty(tools.setupParty);
  if(tools.setupEntryStatus)showEntry??=tools.setupEntryStatus(tracker.observeSlot,lifetime.signal);
  if(page.dataset.page==='formations'&&!page.dataset.reachReady){
    setupReach(page,lifetime.signal);
    page.dataset.reachReady='true';
  }
  guideView.fitArtwork(page);
  showAddressedTab(page);
  visitPlanner(page,progress.current?.observeSlot,lifetime.signal);
  const visit=place.enter(page);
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
  showEntry?.(page);
  if(page.dataset.page==='demons') setupDemons(page,lifetime.signal,tracker.observeSlot);
  if(page.dataset.page==='bosses') setupBossIndex(page,lifetime.signal);
  if(page.querySelector('[data-boss-check]')) setupBossParty(page,tracker.observeSlot,lifetime.signal);
  if(page.dataset.page==='bosses/takeda-strategy') setupTakeda(page,tracker.observeSlot,lifetime.signal);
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
  restoreFilters(page,lifetime.signal);
  const restored=restore && place.restore(focus);
  if(!restored) openReference(page,focus,tools);
  updateSidebar(guideView.layout,page.dataset.page,lastMap,arriving);
  guide.dispatchEvent(new CustomEvent('article-shown',{detail:page}));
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
function openReference(page,focus,{openPartyMember,openSkill}) {
  const tracker=progress.current;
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
  if(/^(ultimate-personas$|snow-(?:towers|setups|courtyard|hypnos|nemesis|thanatos(?:-later)?)$|casino|negotiation|stats|statuses$|igor$)/.test(page.dataset.page)&&referenceHash.test(location.hash)){
    const ref=location.hash.split('/')[1];
    const target=Array.from(page.querySelectorAll('[data-section]')).find(el=>el.dataset.section===ref);
    if(target?.classList.contains('recipe-target')){
      // Keep the column labels in view when the selected recipe fits below them.
      const row=target.closest('tr'),table=row.closest('table');
      const last=row.nextElementSibling?.querySelector('.recipe-choice')?row.nextElementSibling:row;
      const space=guide.getBoundingClientRect().bottom-guide.querySelector('.guide-topbar').getBoundingClientRect().bottom-32;
      const fits=last.getBoundingClientRect().bottom-table.getBoundingClientRect().top<=space;
      focusReference(page,fits?table:row,lifetime.signal,target);
    }
    else if(target?.matches('.setup-stage > details')){
      target.open=true;
      focusReference(page,target,lifetime.signal,target.querySelector('summary'));
    }
    else if(target)focusReference(page,target,lifetime.signal);
    else page.querySelector('h1').focus({preventScroll:true});
  }
  const path=location.hash.split('?')[0];
  if(page.dataset.page==='formations'&&referenceHash.test(path)){
    const topic=page.querySelector('#formation-'+CSS.escape(path.split('/')[1]));
    focusReference(page,topic||page.querySelector('h1'),lifetime.signal);
  }
  if(page.dataset.page==='skills'&&referenceHash.test(path))openSkill(page,path,lifetime.signal);
  if(page.dataset.page==='stores') openStores(location.hash);
  if(page.dataset.page.startsWith('items-')&&referenceHash.test(location.hash)){
    const id=path.split('/')[1];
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
  try { mountMap(hash,resume?mapWorld():undefined); }
  finally { if(resume) history.replaceState(history.state,'',hash); }
  mapRouted({resume});
  // Focus left with the Guide's view. Unless Atlas has placed it, give it to the map.
  if(focused && (!document.activeElement || document.activeElement===document.body))
    host.querySelector('#atlas-map')?.focus({preventScroll:true});
}

// The map's own sidebar and title, after Atlas has routed an address.
function showMapShell(resume=false) {
  const shell=host.querySelector('.atlas-shell');
  if(!shell) {
    document.title='Choose a map · Shin Megami Tensei Persona';
    return;
  }
  const id=shell.dataset.world;
  lastMap=location.hash||'#map='+id;
  const params=new URLSearchParams(lastMap.slice(1));
  // The old post-Saurva walkthrough sent readers outside the west door and
  // straight back in. Upgrade only that bookmark, leaving other west stops intact.
  if(params.get('map')==='other'&&params.get('from')==='d12-04-room-133-16-31'&&
     params.get('to')==='haunted-mansion'&&params.getAll('via').length===1&&params.get('via')==='black-market-west'){
    params.set('via','black-market-north');
    params.append('via','d0e-00-exit-28-10');
    lastMap='#'+params;
    replaceMapHash(lastMap);
  }
  updateSidebar(shell,undefined,lastMap);
  const planner=directions.render(shell);
  exploration.render(shell,activeLinks.get(shell)??{area:params.get('area'),place:params.get('pin')});
  if(resume&&planner.canResume())planner.resume();
  else if(params.get('map')===id&&params.has('from')&&params.has('to')){
    planner.follow(params.get('from'),params.get('to'),params.get('roads'),lastMap,params.getAll('via'));
  }
  document.title=id===overview?.dataset.mapEntry?entryTitle:starts[id].label+' · Shin Megami Tensei Persona';
}

function mapRouted({resume=false}={}) {
  const params=new URLSearchParams(location.hash.slice(1));
  if(params.get('map') && ([...params.keys()].length===1 || params.has('from')&&params.has('to')) &&
    host.querySelector('#atlas-selection:not([hidden])')) {
    host.querySelector('#atlas-clear-selection')?.click();
  }
  showMapShell(resume);
  if(location.hash===entryHash)replaceMapHash('');
  routing=false;
}

if(overview){
  project.querySelector('[data-atlas-show-landing]').href=mapURL('#maps');
  project.addEventListener('click',event=>{
    const link=event.target.closest('a[href^="#map="]:not([data-atlas-open-map])');
    if(!link||link.target||link.hasAttribute('download')||event.defaultPrevented||event.button||
       event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
    event.preventDefault();
    location.hash=link.hash;
  },events);
}

if(guide) {
  project.querySelector('[data-atlas-show-landing]').href='#maps';
  guide.addEventListener('click',event=>{
    if(!event.button&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&!event.altKey)
      stepLink=event.target.closest('.side-links a,.walk-route');
  },events);
  listenSidebar(guideView.layout,lifetime.signal);
  // A tab the reader picks takes the entry's address in place, so Back still
  // leaves the page and Back or Forward to the entry reopens the tab.
  function readdress({target:page,detail:{key,query=''}}){
    const hash='#'+page.dataset.page+(key?'/'+key:'')+query;
    if(page.hidden||page.dataset.page!==pageKey()||location.hash===hash)return;
    history.replaceState(history.state,'',hash);
    place.readdressed();
  }
  guide.addEventListener('page-tab',readdress,events);
  guide.addEventListener('reader-address',readdress,events);
  // Keep new tabs native. Intercept only same-guide visits, preserving old
  // hash addresses for shared selections, filters, map pins and search.
  guideView.layout.addEventListener('click',event=>{
    const link=event.target.closest('a[href]');
    if(!link||link.target||link.hasAttribute('download')||event.defaultPrevented||event.button||
       event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
    const url=new URL(link.href);
    if(url.origin!==location.origin||!pathKey(url))return;
    if(url.hash){
      if(url.hash===location.hash){
        event.preventDefault();
        navigate({focus:true,restore:false});
      }else if(url.pathname!==location.pathname||url.search!==location.search){
        event.preventDefault();
        location.hash=url.hash;
      }
      return;
    }
    event.preventDefault();
    const again=url.href===location.href;
    if(!again)history.pushState(null,'',url.href);
    navigate({focus:true,restore:!again});
  },events);
  // The map's Guide links return to the last article read, at the reader's
  // position, in a new history entry. Before any article, they open the Guide.
  document.getElementById('map-view').addEventListener('click',event=>{
    const link=event.target.closest('a[href]');
    if(!link||guideView.shown||event.defaultPrevented||event.button||
      event.ctrlKey||event.metaKey||event.shiftKey||event.altKey) return;
    const url=new URL(link.href);
    if(url.hash!=='#guide'||url.origin!==location.origin)return;
    if(!place.resume()){
      if(url.pathname!==location.pathname){event.preventDefault();location.hash='#guide';}
      return;
    }
    event.preventDefault();
    stepLink=null;
    navigate({focus:true});
  },events);
  // Back and Forward between directories can change the fragment without
  // emitting hashchange. A native same-path hash change routes below.
  window.addEventListener('popstate',()=>{
    if(location.pathname+location.search!==routedPath||place.moved()){
      navigate({focus:true,fromMap:!!mapController});
    }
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
// A slow request may populate the shelf but only the latest visit may
// change the document, focus, history, or map lifetime.
let visit=0,routedPath;
const status=document.getElementById('load-status');
async function navigate(options={}){
  const key=pageKey();
  // Map shares and project-native anchors always use the host root.
  if(guide&&!hasPage(key)&&pathKey(location)!=='guide'){
    const root=new URL(document.baseURI);
    root.search=location.search;
    root.hash=location.hash;
    history.replaceState(history.state,'',root);
  }
  routedPath=location.pathname+location.search;
  const token=++visit,address=location.href;
  const current=()=>token===visit&&!lifetime.signal.aborted&&location.href===address;
  const article=hasPage(key);
  const retryFocused=status.contains(document.activeElement);
  status.hidden=true;
  const timer=setTimeout(()=>{
    if(!current())return;
    status.textContent=article?'Loading page…':'Loading map…';
    status.hidden=false;
  },300);
  try{
    const work=article
      ? [articleTools(key),Promise.resolve(pages.load(key)).then(page=>progress.prepare(page))]
      : [loadMap(),progress.load()];
    if(/^(personas|demons)\//.test(key))work.push(pages.load('personas'));
    const [modules]=await Promise.all(work);
    if(!current())return;
    status.hidden=true;
    routing=true;
    guide?.dispatchEvent(new Event('reader-leave'));
    if(article){
      const restored=showArticle(modules,options);
      const page=pages.get(key);
      if(stepLink&&page.contains(stepLink)&&options.fromMap){
        if(restored)stepLink.focus({preventScroll:true});
        else focusReference(page,stepLink.closest('li')||stepLink,lifetime.signal,stepLink);
      }
      stepLink=null;
    }else{
      initializeMap(modules);
      if(guideView?.shown)leaveGuide();
      else{
        guideView?.hide();
        supplyWorld();
        try{
          mountMap();
          mapRouted();
        }finally{
          // A failed mount must still match this visit for the retry handler.
          if(!new URL(address).hash&&location.hash===entryHash)replaceMapHash('');
        }
        if(overview){
          const transfer=overview.contains(document.activeElement)||(retryFocused&&document.activeElement===document.body);
          overview.hidden=true;
          if(transfer)(host.querySelector('#atlas-map')||project.querySelector('.atlas-project-title'))?.focus({preventScroll:true});
        }
      }
    }
  }catch(error){
    if(!current())return;
    const retry=document.createElement('button');
    retry.type='button';
    // Browsers retain failed dynamic imports in the module map.
    const reload=error.name==='ModuleLoadError';
    retry.textContent=reload?'Reload':'Retry';
    retry.onclick=()=>reload?location.reload():navigate(options);
    status.replaceChildren(article?'Couldn’t open this page. ':'Couldn’t open the map. ',retry);
    status.hidden=false;
    if(options.focus)retry.focus({preventScroll:true});
    console.warn('Guide navigation failed',error);
  }finally{
    clearTimeout(timer);
    if(token===visit)routing=false;
  }
}

// Registered before the project mounts, so this runs ahead of its listener.
window.addEventListener('hashchange',event=>{
  rewriteLegacy();
  if(redirectShop()){event.stopImmediatePropagation();return;}
  if(hasPage(pageKey())||!mapController){
    event.stopImmediatePropagation();
    navigate({focus:true,fromMap:new URL(event.oldURL).hash.startsWith('#map=')});
  }else{
    ++visit;
    status.hidden=true;
    routing=true;
    supplyWorld();
  }
},events);

// Keep area titles and return links away from the centre of the artwork.
host.addEventListener('atlas-selection-change',({target:shell,detail:{link}})=>{
  activeLinks.set(shell,link);
  exploration.select(shell,link);
  const area=link?.area || (link?.location?.startsWith('area:') && link.location.slice(5));
  if(link?.place)queueMicrotask(()=>{
    if(shell.isConnected&&activeLinks.get(shell)===link){
      progress.current.decoratePin(shell,link.place);
      directions.decoratePin(shell,link.place);
    }
  });
  shell.toggleAttribute('data-artwork',!!area);
  const entrances=area && starts[shell.dataset.world].returns[area];
  if(area) queueMicrotask(()=>{
    if(!shell.isConnected||activeLinks.get(shell)!==link) return;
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
  const action=projectAction(e);
  if(action && !e.defaultPrevented){
    routing=true;
    // Atlas pushes a chooser entry only when leaving a non-empty fragment.
    if(action.hasAttribute('data-atlas-show-landing'))supplyWorld();
  }
},{...events,capture:true});

host.addEventListener('atlas-selection-change',({detail})=>{
  if(routing || detail.guided || detail.travelStep!==undefined) return;
  const shell=host.querySelector('.atlas-shell');
  if(!shell) return;
  const hash='#'+atlas.atlasLinkParams(detail.link||{},new URLSearchParams({map:shell.dataset.world}));
  if(location.hash!==hash){
    ++visit;
    status.hidden=true;
    history.pushState(history.state,'',mapURL(hash));
  }
  lastMap=hash;
  shell.querySelector('.town').href=hash;
},events);

function projectClicked(event) {
  const action=projectAction(event);
  if(!action) return;
  ++visit;
  status.hidden=true;
  // Atlas clears the hash for All maps. Keep its history entry and focus,
  // but use the chooser's own address so reload and Back can distinguish it.
  if((guide||overview) && action.hasAttribute('data-atlas-show-landing'))
    replaceMapHash(action.hash);
  const shell=host.querySelector('.atlas-shell');
  const restored=shell && activeLinks.get(shell);
  if(restored) {
    const hash='#'+atlas.atlasLinkParams(restored,new URLSearchParams({map:shell.dataset.world}));
    if(hash!==location.hash) replaceMapHash(hash);
  }
  routing=false;
  showMapShell();
}
if(!redirectShop())navigate({focus:pageKey()!=='guide'||referenceHash.test(location.hash)});
// One flight schedule for this document, independent of article and map navigation.
// Comparison frames and the old interactive flight study supply their own.
const flightStudy = new URLSearchParams(location.search).get('flight');
if (guide && window.top === window && !['1','preview'].includes(flightStudy)) {
  scheduleFlutter(lifetime.signal);
}
window.addEventListener('pagehide',e=>{ if(!e.persisted) lifetime.abort(); },events);
