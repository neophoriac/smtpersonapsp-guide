import {mountAtlasProject,atlasLinkParams} from './atlas.mjs';
import {decorateSidebar,updateSidebar,listenSidebar,collapseOnPhone} from './sidebar.js';
import {trackWalk} from './progress.js';
import {setupStores} from './stores.js';
import {setupCharacters} from './characters.js';
import {setupConversations} from './conversations.js';
import {setupTracker} from './tracker.mjs';
import {focusReference} from './anchor.js';

const project=document.querySelector('[data-atlas-project]');
const host=project.querySelector('[data-atlas-project-view]');
const guide=document.getElementById('guide');
const pages=new Map(Array.from(guide?.querySelectorAll('[data-page]')||[],node=>[node.dataset.page,node]));
const lifetime=new AbortController();
const events={signal:lifetime.signal};
const conversations=setupConversations(host,lifetime.signal);
let openStores,characters;
const referenceHash=/^#(stores|characters|tracker|guide(?=\/optional$))\//;
const pageKey=()=>referenceHash.exec(location.hash)?.[1]||location.hash.slice(1);
const starts=JSON.parse(document.getElementById('starts').textContent);
const sidebar={width:'432px'};
const state={maps:new Map()};
let lastMap='#map=mikage', routing=false, opening=false;
const activeLinks=new WeakMap();
let stepLink;
const tracker=setupTracker(guide,lifetime.signal,()=>{
  const shell=host.querySelector('.atlas-shell');
  return {shell,id:activeLinks.get(shell)?.place};
});
const readingShell=()=>host.querySelector('.atlas-shell.reading');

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

for(const template of project.querySelectorAll('template[data-atlas-map]')) {
  const id=template.dataset.atlasMap;
  const {label,panel}=starts[id];
  decorateSidebar(template,label,guide);
  state.maps.set(id,{sidebar,camera:initialCamera(panel)});
}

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

function showPage(focus=false) {
  // Release modal focus before hiding an article or focusing another entry.
  characters?.dismiss();
  const shell=host.querySelector('.atlas-shell');
  const page=pages.get(pageKey());
  if(!shell) {
    document.title='Choose a map · Shin Megami Tensei Persona';
    return;
  }
  const id=shell.dataset.world;
  const stage=shell.querySelector('.atlas-stage');
  if(guide && guide.parentElement!==shell) shell.append(guide);
  // A phone's map menu takes over the header the Guide needs. Atlas closes it.
  if(page && shell.hasAttribute('data-mobile-menu')) shell.querySelector('.atlas-mobile-menu-close')?.click();
  const returning=!page && document.activeElement===shell.querySelector('.town');
  shell.classList.toggle('reading',!!page);
  // Atlas dismisses its selection on a pointerdown outside it. Behind an article
  // the whole sidebar is the Guide's, and the selection is the reader's place.
  shell.querySelector('.sidebar-dock').toggleAttribute('data-atlas-keep-selection',!!page);
  stage.inert=!!page;
  stage.style.visibility=page?'hidden':'';
  if(guide) guide.hidden=!page;
  if(page) {
    for(const node of pages.values()) node.hidden=node!==page;
    guide.scrollTop=0;
    if(location.hash==='#guide/optional'){
      focusReference(page,page.querySelector('[data-optional-index]'),lifetime.signal);
    }
    if(page.dataset.page==='tracker'&&referenceHash.test(location.hash)){
      const key=location.hash.slice('#tracker/'.length);
      const group=Array.from(page.querySelectorAll('[data-side-list]')).find(el=>el.dataset.sideList===key);
      if(group){
        tracker.showOptional(group);
        group.open=true;
        focusReference(page,group.querySelector('summary'),lifetime.signal);
      }else page.querySelector('h1').focus({preventScroll:true});
    }
    if(page.dataset.page==='stores'){
      openStores??=setupStores(page,lifetime.signal);
      openStores(location.hash);
    }
    if(page.dataset.page==='characters'){
      characters??=setupCharacters(page,lifetime.signal);
      characters.open(location.hash);
    }
    if(focus&&!referenceHash.test(location.hash)) page.querySelector('h1').focus({preventScroll:true});
  } else {
    lastMap=location.hash||'#map='+id;
  }
  updateSidebar(shell,page?.dataset.page,lastMap);
  // The return link disappears in the compact map banner.
  if(returning) shell.querySelector('#atlas-map').focus({preventScroll:true});
  document.title=(page?page.querySelector('h1').textContent:starts[id].label)+' · Shin Megami Tensei Persona';
}

// Atlas owns world hashes, landing links, selection sharing and the camera for
// each world. Guide articles are local overlays, preserving that active map.
function readArticle() {
  if(!host.querySelector('.atlas-shell')) {
    const hash=location.hash;
    const map=new URLSearchParams(lastMap.slice(1)).get('map')||'mikage';
    history.replaceState(history.state,'','#map='+map);
    opening=true;
    try { atlas.open({map}); } finally { opening=false; }
    history.replaceState(history.state,'',hash);
  }
  showPage(true);
}
if(guide) {
  trackWalk(guide,lifetime.signal);
  guide.addEventListener('click',event=>{
    if(!event.button&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&!event.altKey)
      stepLink=event.target.closest('.side-links a');
  },events);
  guide.setAttribute('data-atlas-keep-selection','');
}
listenSidebar(host,lifetime.signal);

// Atlas clears its selection on Escape anywhere in the document. Behind an
// article that selection is the reader's place on the map, so Escape stays with
// the Guide. Fields and search inside #guide still get it, and it ends at #guide.
// From anywhere else it ends here, after closing a phone's open sidebar.
// Registered before Atlas mounts, so these run ahead of its listeners.
const ownsEscape='input:not([type=checkbox],[type=radio]),textarea,select,[contenteditable]:not([contenteditable=false]),'+
  'search,[role=search],[role=combobox],[role=listbox],dialog,[role=dialog],[data-story-control]';
window.addEventListener('keydown',event=>{
  const shell=event.key==='Escape' && readingShell();
  if(!shell || (guide.contains(event.target) && event.target.closest(ownsEscape))) return;
  event.stopPropagation();
  collapseOnPhone(shell,true);
},{...events,capture:true});
guide?.addEventListener('keydown',event=>{
  if(event.key==='Escape' && readingShell()) event.stopPropagation();
},events);
rewriteLegacy();
// The standalone map has no articles. Resolve deep shop links in the full
// guide without changing the map's own local links or the Back destination.
function redirectShop() {
  if(guide||pageKey()!=='stores')return false;
  location.replace('index.html'+location.hash);
  return true;
}
window.addEventListener('hashchange',event=>{
  rewriteLegacy();
  if(redirectShop()){event.stopImmediatePropagation();return;}
  routing=true;
  if(pages.has(pageKey())) {
    event.stopImmediatePropagation();
    readArticle();
    // Back from a map pin should return to the step that opened it.
    const article=pages.get(pageKey());
    if(stepLink&&article.contains(stepLink)&&new URL(event.oldURL).hash.startsWith('#map=')){
      focusReference(article,stepLink.closest('li'),lifetime.signal,stepLink);
    }
    stepLink=null;
    routing=false;
    return;
  }
  const resume=guide && !guide.hidden && location.hash===lastMap && host.contains(guide);
  if(resume) {
    event.stopImmediatePropagation();
    showPage();
    routing=false;
  }
},events);

// Keep area titles and return links away from the centre of the artwork.
host.addEventListener('atlas-selection-change',({target:shell,detail:{link}})=>{
  activeLinks.set(shell,link);
  const area=link?.area || (link?.location?.startsWith('area:') && link.location.slice(5));
  if(link?.place)queueMicrotask(()=>{
    if(activeLinks.get(shell)===link)tracker.decoratePin(shell,link.place);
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

const adapters=Object.fromEntries([...state.maps.keys()].map(id=>[id,tracker.adapter(id)]));
const atlas=mountAtlasProject(project,{...events,state,adapters,urlNavigation:true});
window.addEventListener('hashchange',()=>{
  const params=new URLSearchParams(location.hash.slice(1));
  if(params.get('map') && [...params.keys()].length===1 && host.querySelector('#atlas-selection:not([hidden])')) {
    host.querySelector('#atlas-clear-selection')?.click();
  }
  showPage();
  routing=false;
},events);

host.addEventListener('atlas-selection-change',({detail})=>{
  if(routing || detail.guided) return;
  const shell=host.querySelector('.atlas-shell');
  if(!shell) return;
  const hash='#'+atlasLinkParams(detail.link||{},new URLSearchParams({map:shell.dataset.world}));
  if(opening || shell.classList.contains('reading')) {
    // Behind an article the map is idle and none of its controls show, so a
    // change here is Atlas's own, like a restored selection. Keep it for the way
    // back without a history entry. An empty one leaves the reader's place.
    if(detail.link) shell.querySelector('.town').href=lastMap=hash;
    return;
  }
  if(location.hash!==hash) history.pushState(history.state,'',hash);
  lastMap=hash;
  shell.querySelector('.town').href=hash;
},events);

project.addEventListener('click',event=>{
  const link=event.target.closest('a');
  if(!link||event.button||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey) return;
  if(projectAction(event)) {
    const shell=host.querySelector('.atlas-shell');
    const restored=shell && activeLinks.get(shell);
    if(restored) {
      const hash='#'+atlasLinkParams(restored,new URLSearchParams({map:shell.dataset.world}));
      if(hash!==location.hash) history.replaceState(history.state,'',hash);
    }
    routing=false;
    showPage();
  } else if(!event.defaultPrevented && link.hash && link.href===location.href) {
    event.preventDefault();
    if(pages.has(pageKey())) readArticle();
    else if(link.classList.contains('town')) host.querySelector('#atlas-fit')?.click();
  }
},events);
if(pages.has(pageKey())) readArticle();
else if(!redirectShop())showPage();
window.addEventListener('pagehide',e=>{ if(!e.persisted) lifetime.abort(); },events);
