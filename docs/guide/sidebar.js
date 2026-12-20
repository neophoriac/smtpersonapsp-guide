// Each world's map sidebar, and the Guide's own sidebar, which copies a world's
// and holds the Guide's chapters in place of the map's controls. app.js owns
// routing and the map selection, and guide-view.js the Guide's view. This
// module owns the sidebar markup, which chapter group is open and which link
// is current. Atlas clones a fresh map sidebar on every mount, so that state
// lives here rather than in the DOM.

import {isShelved} from './page-shelf.js';
import {percent,fraction} from '../tracker/tracker-dom.mjs';
import trackerData from '../tracker/tracker-data.mjs';

const phone=matchMedia('(max-width:48rem)');
const calm=matchMedia('(prefers-reduced-motion:reduce)');

// Line icons on a 24px grid.
const icons={
  bag:'<path d="M5 8h14l2 12H3L5 8ZM9 8V6a3 3 0 0 1 6 0v2M4.5 12h15M10 12v3h4v-3"/>',
  compass:'<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/>',
  flag:'<path d="M6 21V4"/><path d="M6 4h12l-3 4.5 3 4.5H6"/>',
  tower:'<path d="M4 21h16"/><path d="M6 21V4h8v17"/><path d="M14 9h4v12"/><path d="M9 8h2M9 12h2M9 16h2"/>',
  snow:'<path d="M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9"/><path d="M9.8 4.8 12 7l2.2-2.2M17.1 6.5l-.8 3 3 .8M19.3 13.7l-3 .8.8 3M14.2 19.2 12 17l-2.2 2.2M6.9 17.5l.8-3-3-.8M4.7 10.3l3-.8-.8-3"/>',
  star:'<path d="M12 3.5l2.5 5.5 6 .3-4.6 3.9 1.5 6L12 16l-5.4 3.2 1.5-6-4.6-3.9 6-.3z"/>',
  coins:'<ellipse cx="12" cy="6" rx="7" ry="2.5"/><path d="M5 6v6c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5V6"/><path d="M5 12v6c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5v-6"/>',
  book:'<path d="M6 4h10a2 2 0 0 1 2 2v14H8a2 2 0 0 1-2-2z"/><path d="M6 18a2 2 0 0 1 2-2h10"/>',
  talk:'<path d="M5 5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-8l-5 4v-4H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z"/><path d="M8.5 10.5h.01M12 10.5h.01M15.5 10.5h.01"/>',
  chevron:'<path d="M9 6l6 6-6 6"/>',
};
const icon=(name,role)=>'<svg class="guide-nav-icon '+role+'" viewBox="0 0 24 24" aria-hidden="true" focusable="false">'+icons[name]+'</svg>';
const escape=text=>text.replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[c]);

// The overview's contents headings, gathered into sidebar groups. Chapters and
// their titles come from the rendered overview, so a chapter added there shows
// up here too, and a heading not named below becomes a group of its own.
const plan=[
  {id:'start',title:'Start here',icon:'compass',headings:['Getting around']},
  {id:'story',title:'Main story',icon:'flag',headings:['Opening chapter','Choose a route']},
  {id:'sebec',title:'SEBEC route',icon:'tower',headings:['SEBEC route']},
  {id:'snow',title:'Snow Queen route',icon:'snow',headings:['Snow Queen route']},
  {id:'optional',title:'Optional Content',icon:'star',headings:['Optional Content']},
  {id:'casinos',title:'Judgment 1999',icon:'coins',headings:['Judgment 1999']},
  {id:'negotiation',title:'Demon Negotiation',icon:'talk',headings:['Demon Negotiation']},
];

const shortcutIds=['tracker','party','fusion'];

function readContents(guide) {
  const contents=guide?.querySelector('[data-page=guide] .contents');
  if(!contents) return {groups:[],shortcuts:[]};
  const tools=new Map();
  const articles=new Set(Array.from(guide.querySelectorAll('article[data-page]'),node=>node.dataset.page));
  const start={...plan[0],lists:[{pages:[{id:'guide',title:'Overview'}]}]};
  const groups=new Map([[start.id,start]]);
  let list=start.lists[0];
  for(const node of contents.children) {
    if(node.localName==='h2') {
      const heading=node.textContent.trim();
      const known=node.nextElementSibling?.matches('a.chapter[href^="#items-"]')
        ? {id:'inventory',icon:'bag',title:heading,headings:[heading]}
        : plan.find(group=>group.headings.includes(heading));
      const id=known?.id || 'more-'+groups.size;
      let group=groups.get(id);
      if(!group) groups.set(id,group={...(known||{id,title:heading,icon:'book'}),lists:[]});
      // A heading merged into a group after its first labels its own list.
      const label=known && heading!==known.headings[0] ? heading : undefined;
      list=label===undefined ? group.lists.at(-1) : undefined;
      if(!list) group.lists.push(list={label,pages:[]});
    } else if(node.matches('a.chapter[href^="#"]')) {
      const id=node.getAttribute('href').slice(1);
      const title=(node.querySelector('strong')||node).textContent.trim();
      if(!articles.has(id)&&!isShelved(id))continue;
      if(shortcutIds.includes(id)) tools.set(id,{id,title});
      else list.pages.push({id,title});
    }
  }
  const chapters=[...groups.values()]
    .map(group=>({...group,lists:group.lists.filter(entry=>entry.pages.length)}))
    .filter(group=>group.lists.length);
  return {groups:chapters,shortcuts:shortcutIds.map(id=>tools.get(id)).filter(Boolean)};
}

function shortcutMarkup({id,title}) {
  const tracker=id==='tracker';
  const subtitle={tracker:'Guide progress',party:'Stats and inventory',fusion:'Combine spell cards'};
  const pictures=id==='fusion'?['personas/7','personas/1','personas/6']:[];
  return '<a class="guide-shortcut shortcut-'+id+'" data-guide-page="'+id+'" href="#'+id+'">'+
    (tracker?'':'<span class="shortcut-art" aria-hidden="true">'+pictures.map(src=>'<img alt="" src="assets/'+src+'.webp">').join('')+'</span>')+
    '<span class="shortcut-copy"><strong>'+escape(title)+'</strong><small>'+subtitle[id]+'</small></span>'+
    (tracker?'<span class="shortcut-score"><b></b><span aria-hidden="true"><i></i></span><small></small></span>':'')+
    '</a>';
}

// The Party page follows the active numbered slot even in Both routes mode.
export function setupPartyShortcut(layout,observeSlot,signal) {
  const link=layout.querySelector('.shortcut-party');
  if(!link)return;
  const art=link.querySelector('.shortcut-art');
  observeSlot(({data})=>{
    const party=data?.party;
    const cast=(party || [5,2,1,4]).map(id=>trackerData.members[id]);
    if(party)link.setAttribute('aria-description',cast.map(person=>person.name).join(', '));
    else link.removeAttribute('aria-description');
    art.style.setProperty('--count',cast.length);
    art.replaceChildren(...cast.map(person=>{
      const img=document.createElement('img');
      img.alt='';
      img.src=person.thumbnail;
      return img;
    }));
  },signal);
}

// The board supplies its actual selected totals, including changes made
// while the map is open and the guide dock is detached.
export function trackerShortcut(layout) {
  const link=layout.querySelector('.shortcut-tracker');
  if(!link)return;
  const title=link.querySelector('strong'),sub=link.querySelector('small');
  const label=title.textContent;
  const score=link.querySelector('.shortcut-score');
  const names={sebec:'SEBEC route',snow:'Snow Queen route',both:'Both routes',opening:'Opening'};
  return ({route,done,total,included})=>{
    title.textContent=names[route]||label;
    sub.textContent=names[route]?label:'Guide progress';
    score.querySelector('b').textContent=percent({done,total});
    score.querySelector('i').style.width=(total?100*done/total:0)+'%';
    score.querySelector('small').textContent=total?fraction({done,total}):included?'No save':'No lists';
  };
}

function chapterMarkup(groups,shortcuts) {
  return '<nav class="guide-nav" aria-label="Guide chapters" data-atlas-keep-selection>'+
    '<div class="guide-shortcuts">'+shortcuts.map(shortcutMarkup).join('')+'</div>'+groups.map(group=>{
    const panel='guide-group-'+group.id;
    return '<div class="guide-nav-group" data-guide-group="'+group.id+'">'+
      '<button class="guide-group-heading" type="button" aria-expanded="false" aria-controls="'+panel+'">'+
      icon(group.icon,'guide-group-icon')+'<span>'+escape(group.title)+'</span>'+icon('chevron','guide-group-chevron')+
      '</button><div class="guide-nav-topics" id="'+panel+'" hidden>'+group.lists.map((list,i)=>{
        const label=list.label && panel+'-'+i;
        return (label?'<p class="guide-nav-label" id="'+label+'">'+escape(list.label)+'</p>':'')+
          '<ul class="guide-nav-list"'+(label?' aria-labelledby="'+label+'"':'')+'>'+list.pages.map(page=>
            '<li><a class="guide-nav-link" href="#'+escape(page.id)+'" data-guide-page="'+escape(page.id)+'">'+escape(page.title)+'</a></li>').join('')+
          '</ul>';
      }).join('')+'</div></div>';
  }).join('')+'</nav>';
}

const built=new WeakMap();
function chapterNav(guide) {
  if(!guide) return null;
  if(!built.has(guide)) {
    const {groups,shortcuts}=readContents(guide);
    const template=document.createElement('template');
    template.innerHTML=groups.length?chapterMarkup(groups,shortcuts):'';
    built.set(guide,groups.length?template.content:null);
  }
  return built.get(guide);
}

// Group existing Browse options the same way as Map switches. Keep the
// original select and option values so Atlas still owns both filter states.
function arrangeLayers(root) {
  const select=root.querySelector('#atlas-type');
  const options=new Map(Array.from(select.options,o=>[o.value,o]));
  const panels=root.querySelectorAll('#atlas-map-panel .atlas-layer-panel:not([hidden])');
  panels.forEach(panel=>{
    const group=document.createElement('optgroup');
    group.label=panel.querySelector('summary').textContent.trim();
    for(const input of panel.querySelectorAll('[data-layer]')){
      const option=options.get(input.dataset.layer);
      if(option)group.append(option);
    }
    if(group.children.length)select.append(group);
  });
}

// Decorate the project templates before Atlas clones the active one.
export function decorateSidebar(template,label,guide) {
  const root=template.content;
  const mark=root.querySelector('.atlas-brand-mark');
  const shell=root.querySelector('.atlas-shell');
  arrangeLayers(root);
  shell.dataset.world=template.dataset.atlasMap;
  mark.classList.add('wordmark');
  const tools=document.querySelector('#map-tools').content.cloneNode(true);
  tools.querySelector('.town small').textContent=label;
  mark.querySelector('.atlas-guide-link')?.remove();
  // Keep the artwork and its link together if a short map dock scrolls.
  mark.append(tools);
  // Atlas moves its own shared project picker into this slot on each mount.
  const slot=root.querySelector('[data-atlas-sidebar-top]');
  slot.setAttribute('data-atlas-keep-selection','');
  mark.after(slot);
  // Keep the original Atlas actions so mobile Filters can borrow them too.
  const tabs=root.querySelector('.atlas-sidebar-tabs');
  const toolbar=document.createElement('div');
  toolbar.className='map-toolbar';
  tabs.before(toolbar);
  toolbar.append(tabs,root.querySelector('.atlas-layer-actions'));
  const hide=root.querySelector('#atlas-hide-collected');
  hide.setAttribute('role','switch');
  const labelControl=hide.closest('label');
  labelControl.className='map-hide-collected';
  root.querySelector('#atlas-search-field').after(labelControl);
  root.querySelector('#atlas-search').placeholder='Search places';
  root.querySelector('.atlas-browse-filters').hidden=true;
  root.querySelector('.atlas-browse-footer span').textContent=label;
  // Opening the menu is the first step to the Guide on a phone. Keep the
  // selected pin through that tap, so the map reopens with it on the way back.
  if(guide) root.querySelector('.sidebar-toggle').setAttribute('data-atlas-keep-selection','');
}

// Parts of a world's sidebar that only work with its map.
const mapOnly='.atlas-top-title,.atlas-sidebar-project-slot,.atlas-browse-utilities,.atlas-sidebar-pane,'+
  '.atlas-browse-footer,#atlas-search-status,.atlas-sidebar-compat,.atlas-mobile-actions,.atlas-mobile-search-host,'+
  '.atlas-mobile-menu-close,.atlas-mobile-menu-panel,.guide-tool.visit';

// The Guide's sidebar: a decorated world's dock with its banner, toggle and
// resize handle, and the Guide's chapters and header title for the map's controls.
export function guideDock(template,guide) {
  const nav=chapterNav(guide);
  // Import, not clone: a clone would belong to the template's inert document.
  const dock=document.importNode(template.content.querySelector('.sidebar-dock'),true);
  for(const node of dock.querySelectorAll(mapOnly)) node.remove();
  dock.removeAttribute('data-atlas-keep-selection');
  dock.querySelector('.sidebar-toggle').removeAttribute('data-atlas-keep-selection');
  if(nav) dock.querySelector('.atlas-browse-brand').after(nav.cloneNode(true));
  const title=document.createElement('p');
  title.className='guide-top-title';
  title.textContent='Guide';
  dock.prepend(title);
  // Atlas's sidebar controller names the toggle after this label.
  dock.querySelector('.sidebar-toggle-label').textContent='Guide sidebar';
  dock.querySelector('.atlas-sidebar').setAttribute('aria-label','Guide navigation');
  dock.querySelector('.sidebar-resize').setAttribute('aria-label','Resize guide sidebar');
  return dock;
}

// Shared by every mount: the group the reader has open (null once they fold it)
// and the page that last opened a group. A folded group stays folded until a
// different page is shown, including across remounts.
const place={open:undefined,page:undefined};
// Sidebar to the page its chapters showed at the last update.
const shown=new WeakMap();

// `arriving` marks a sidebar that has just come back into the page: its
// chapters show as they are, without motion, with the current link in view.
export function updateSidebar(root,page,mapHash,arriving=false) {
  root.querySelector('.town').href=mapHash;
  const modes={town:page?null:'page',visit:page&&(page==='guide'?'page':'true')};
  for(const [name,current] of Object.entries(modes)) {
    const link=root.querySelector('.guide-tool.'+name);
    if(!link) continue;
    if(current) link.setAttribute('aria-current',current);
    else link.removeAttribute('aria-current');
  }
  const nav=root.querySelector('.guide-nav');
  if(arriving) shown.delete(root);
  if(nav) showChapter(root,nav,page);
  collapseOnPhone(root);
}

function showChapter(root,nav,page) {
  const before=shown.get(root);
  if(!page) {
    shown.delete(root);
    return;
  }
  shown.set(root,page);
  const links=Array.from(nav.querySelectorAll('[data-guide-page]'));
  // A page outside the contents, such as #demons/jack-frost, marks the chapter it belongs to.
  const current=links.find(link=>link.dataset.guidePage===page)||
    links.find(link=>page.startsWith(link.dataset.guidePage+'/'));
  if(page!==place.page) {
    place.page=page;
    const owner=current?.closest('[data-guide-group]');
    if(owner) place.open=owner.dataset.guideGroup;
  }
  for(const link of links) {
    if(link===current) link.setAttribute('aria-current','page');
    else link.removeAttribute('aria-current');
  }
  // Groups fold in place while the chapters stay on screen. Arriving from the
  // map shows them as they are, with the current link in view.
  const moving=fold(nav,before!==undefined);
  if(current && before!==page) settle(moving,()=>reveal(current));
}

// Delegated from the Guide's view, which keeps one sidebar for every visit.
export function listenSidebar(host,signal) {
  host.addEventListener('click',event=>{
    const heading=event.target.closest('.guide-group-heading');
    if(!heading) return;
    const id=heading.closest('[data-guide-group]').dataset.guideGroup;
    place.open=place.open===id?null:id;
    fold(heading.closest('.guide-nav'),true);
  },{signal});
}

// On a phone, close the open sidebar. Returns whether it was open.
export function collapseOnPhone(root,focus=false) {
  const toggle=root.querySelector('.sidebar-toggle');
  if(!phone.matches || toggle.getAttribute('aria-expanded')!=='true') return false;
  toggle.click();
  if(focus) toggle.focus({preventScroll:true});
  return true;
}

// At most one group is open. Returns the running motions.
function fold(nav,animate) {
  const moving=[];
  for(const group of nav.querySelectorAll('[data-guide-group]')) {
    const open=group.dataset.guideGroup===place.open;
    group.querySelector('.guide-group-heading').setAttribute('aria-expanded',String(open));
    const motion=slide(group.querySelector('.guide-nav-topics'),open,animate);
    if(motion) moving.push(motion);
  }
  return moving;
}

// A list grows or shrinks between its real heights, continuing from wherever an
// interrupted change left it. At rest a closed list is hidden, so its links leave
// the tab order. Lists off screen, or with reduced motion, change at once.
function slide(panel,open,animate) {
  if(!panel.hasAttribute('data-moving') && panel.hidden===!open) return;
  const from=panel.hidden?0:panel.getBoundingClientRect().height;
  for(const motion of panel.getAnimations()) motion.cancel();
  panel.removeAttribute('data-moving');
  panel.hidden=!open;
  if(!animate || calm.matches || typeof panel.animate!=='function' || !panel.parentElement.getClientRects().length) return;
  panel.hidden=false;
  const to=open?panel.getBoundingClientRect().height:0;
  panel.setAttribute('data-moving','');
  const motion=panel.animate({height:[from+'px',to+'px']},{duration:240,easing:'ease'});
  motion.onfinish=()=>{
    panel.removeAttribute('data-moving');
    panel.hidden=!open;
  };
  return motion;
}

function settle(moving,then) {
  if(!moving.length) return then();
  Promise.allSettled(moving.map(motion=>motion.finished)).then(()=>{
    if(moving.every(motion=>motion.playState==='finished')) then();
  });
}

const scrolls=box=>/auto|scroll/.test(getComputedStyle(box).overflowY) && box.scrollHeight>box.clientHeight;

// Scroll the sidebar, never the page, to bring a link into view: centred when it
// was out of sight, by the least distance when it was partly hidden.
function reveal(link) {
  if(!link.isConnected || !link.getClientRects().length) return;
  const aside=link.closest('.atlas-sidebar');
  let box=link.parentElement;
  while(box && box!==aside && !scrolls(box)) box=box.parentElement;
  if(!box || !scrolls(box)) return;
  const view=box.getBoundingClientRect();
  const item=link.getBoundingClientRect();
  const margin=8;
  if(item.top>=view.top+margin && item.bottom<=view.bottom-margin) return;
  if(item.bottom<=view.top || item.top>=view.bottom) box.scrollTop+=item.top+item.height/2-(view.top+view.height/2);
  else if(item.top<view.top+margin) box.scrollTop+=item.top-view.top-margin;
  else box.scrollTop+=item.bottom-view.bottom+margin;
}
