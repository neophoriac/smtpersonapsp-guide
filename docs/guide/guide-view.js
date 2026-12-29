import {setupSidebar} from './guide-sidebar.mjs';
import {guideDock,collapseOnPhone} from './sidebar.js';

// Like Kenzan's arrow, but the article pane scrolls independently of the window.
function mountScrollTop(guide,signal) {
  const button=document.createElement('button');
  button.type='button';
  button.className='guide-scroll-top';
  button.dataset.tip='Scroll to top';
  button.setAttribute('aria-label',button.dataset.tip);
  button.innerHTML='<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 14 7-7 7 7M12 7v13M5 3h14"/></svg>';
  // Disable interaction immediately while CSS finishes fading the arrow.
  button.inert=true;
  guide.append(button);

  let frame;
  function update(){
    frame=undefined;
    const hide=guide.scrollTop<Math.max(480,guide.clientHeight*.8);
    if(button.inert!==hide)button.inert=hide;
  }
  function schedule(){
    if(frame===undefined)frame=requestAnimationFrame(update);
  }
  button.addEventListener('click',()=>{
    const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
    guide.scrollTo({top:0,behavior:reduced?'instant':'smooth'});
    guide.querySelector('article[data-page]:not([hidden]) h1')?.focus({preventScroll:true});
  },{signal});
  guide.addEventListener('scroll',schedule,{passive:true,signal});
  window.addEventListener('resize',schedule,{signal});
  signal.addEventListener('abort',()=>{
    if(frame!==undefined)cancelAnimationFrame(frame);
    button.remove();
  },{once:true});
  schedule();
}

// The Guide's own view. As in the Kenzan guide, the Guide and the map take
// turns: app.js unmounts the Atlas project before showing this view and mounts
// it again after hiding the view, so only one of them is in the page at a time.
// The layout copies a world's sidebar, so both views look alike.
//
// This view owns its layout, which holds the Guide element, and a sidebar
// controller for each visit. It borrows the sidebar state object from app.js,
// which lends the same object to every map world. Atlas's controller and this
// one each read it when they start and write it back when they stop, so the
// sidebar's width, and whether it is open, carry over in both directions. A
// change of view closes a phone's menu, as following a link in it always has:
// this view and the next map both start with it closed.
export function createGuideView(container,template,guide,sidebarState,signal) {
  const dock=guideDock(template,guide);
  const search=guide.querySelector('#guide-search-input');
  const placeholder=search.placeholder;
  // During an import the story label, source and reward count can resize
  // the search field several times in one frame. Measure the settled width
  // once instead of observing those intermediate layouts in WebKit.
  let hintFrame;
  function fitSearch(){
    if(hintFrame!=null)return;
    hintFrame=requestAnimationFrame(()=>{
      hintFrame=undefined;
      const text=search.clientWidth<248?search.dataset.shortPlaceholder:placeholder;
      if(search.placeholder!==text)search.placeholder=text;
    });
  }
  const storyChanges=new MutationObserver(fitSearch);
  storyChanges.observe(guide.querySelector('.story-chip'),{
    childList:true,subtree:true,characterData:true,attributeFilter:['hidden']
  });
  document.fonts.addEventListener('loadingdone',fitSearch,{signal});
  search.addEventListener('blur',fitSearch,{signal});
  signal.addEventListener('abort',()=>{
    storyChanges.disconnect();
    cancelAnimationFrame(hintFrame);
  },{once:true});
  // Enhance in place. Reparenting #guide here would repaint the entire
  // reading pane after the module graph and sidebar have finished loading.
  const layout=guide.parentElement;
  const panel=dock.querySelector('.sidebar-panel');
  panel.setAttribute('data-art-pending','');
  dock.hidden=true;
  const skip=document.createElement('a');
  skip.className='skip-article';
  skip.href='#guide';
  skip.textContent='Skip to main content';
  layout.prepend(skip,dock);
  // Leaving the page resets scroll positions. Keep the sidebar's for the next visit.
  const scrollers=[...dock.querySelectorAll('.atlas-sidebar,.guide-nav')];
  let scrolls=[];
  let lifetime;

  // The article's inline size is contained. Its height can change repeatedly
  // during a slot import, but only the available width affects the margin.
  let column,artFrame;
  function measureMargin(){
    if(!column) return;
    const right=column.getBoundingClientRect().right-parseFloat(getComputedStyle(column).paddingRight);
    const space=Math.floor(guide.getBoundingClientRect().left+guide.clientWidth-right);
    // At 48px the rotated artwork still fits at 64px wide.
    guide.toggleAttribute('data-margin-art',space>=48);
    if(space>=48) guide.style.setProperty('--page-margin',space+'px');
    else guide.style.removeProperty('--page-margin');
  }
  const margins=new ResizeObserver(()=>{
    measureMargin();
    fitSearch();
  });

  function fitArtwork(page) {
    column=page.querySelector(':scope > .contents') || page;
    cancelAnimationFrame(artFrame);
    artFrame=requestAnimationFrame(measureMargin);
  }

  function show() {
    if(lifetime || signal.aborted) return;
    dock.hidden=false;
    delete guide.dataset.static;
    guide.hidden=false;
    if(!layout.isConnected)container.append(layout);
    lifetime=new AbortController();
    sidebarState.mobileOpen=false;
    setupSidebar(layout,false,undefined,lifetime.signal,sidebarState);
    manageDrawer(lifetime.signal);
    mountScrollTop(guide,lifetime.signal);
    const toggleFlight = new URLSearchParams(location.search).get('flight');
    if (toggleFlight === '1' || toggleFlight === 'preview') {
      const {signal} = lifetime;
      import('./butterfly-flight.mjs').then(({previewFlight}) => {
        if (!signal.aborted) previewFlight(guide,signal,toggleFlight === '1');
      });
    }
    margins.observe(guide);
    scrollers.forEach((node,index)=>{node.scrollTop=scrolls[index]??0;});
  }

  function manageDrawer(signal) {
    const toggle=dock.querySelector('.sidebar-toggle');
    const mobile=matchMedia('(max-width:48rem)');
    const syncDrawer=()=>{
      const expanded=toggle.getAttribute('aria-expanded')==='true';
      if(expanded)panel.removeAttribute('data-art-pending');
      guide.inert=mobile.matches && expanded;
      if(guide.inert && guide.contains(document.activeElement))toggle.focus({preventScroll:true});
    };
    const observer=new MutationObserver(syncDrawer);
    observer.observe(toggle,{attributes:true,attributeFilter:['aria-expanded']});
    mobile.addEventListener('change',syncDrawer,{signal});
    signal.addEventListener('abort',()=>{observer.disconnect();guide.inert=false;},{once:true});
    syncDrawer();
    skip.addEventListener('click',event=>{
      event.preventDefault();
      if(guide.inert)toggle.click();
      syncDrawer();
      guide.scrollTop=0;
      guide.querySelector('article:not([hidden]) h1')?.focus({preventScroll:true});
    },{signal});
  }

  function hide() {
    if(!lifetime){guide.hidden=true;layout.remove();return;}
    cancelAnimationFrame(artFrame);
    margins.disconnect();
    column=undefined;
    scrolls=scrollers.map(node=>node.scrollTop);
    // Stopping the controller writes its state back for the map.
    lifetime.abort();
    lifetime=undefined;
    sidebarState.mobileOpen=false;
    layout.remove();
    guide.hidden=true;
  }
  signal.addEventListener('abort',hide,{once:true});

  function closeDrawer(){
    collapseOnPhone(layout);
    guide.inert=false;
  }
  return {layout,show,hide,fitArtwork,closeDrawer,get shown(){return !!lifetime;}};
}
