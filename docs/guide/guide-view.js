import {setupSidebar} from '../atlas/atlas.mjs';
import {guideDock} from './sidebar.js';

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
  // The page's own document must own the layout. The Guide moves into it, and
  // modules read the Guide's window through its document.
  const layout=document.importNode(template.content.querySelector('.atlas-shell'),false);
  layout.classList.add('reading');
  layout.removeAttribute('data-world');
  layout.append(dock,guide);
  // Leaving the page resets scroll positions. Keep the sidebar's for the next visit.
  const scrollers=[...dock.querySelectorAll('.atlas-sidebar,.guide-nav')];
  let scrolls=[];
  let lifetime;

  // The sidebar and the article can resize independently. Measure the right
  // edge of the content, including the space inside the article's padding.
  let column;
  const margins=new ResizeObserver(()=>{
    if(!column) return;
    const right=column.getBoundingClientRect().right-parseFloat(getComputedStyle(column).paddingRight);
    const space=Math.floor(guide.getBoundingClientRect().left+guide.clientWidth-right);
    // At 48px the rotated artwork still fits at 64px wide.
    guide.toggleAttribute('data-margin-art',space>=48);
    if(space>=48) guide.style.setProperty('--page-margin',space+'px');
    else guide.style.removeProperty('--page-margin');
  });

  function fitArtwork(page) {
    const next=page.querySelector(':scope > .contents') || page;
    if(column===next) return;
    if(column) margins.unobserve(column);
    column=next;
    margins.observe(column);
  }

  function show() {
    if(lifetime || signal.aborted) return;
    guide.hidden=false;
    container.append(layout);
    lifetime=new AbortController();
    sidebarState.mobileOpen=false;
    setupSidebar(layout,false,undefined,lifetime.signal,sidebarState);
    mountScrollTop(guide,lifetime.signal);
    const flight = new URLSearchParams(location.search).get('flight');
    if (flight === '1' || flight === 'preview') {
      const {signal} = lifetime;
      import('./butterfly-flight.mjs').then(({previewFlight}) => {
        if (!signal.aborted) previewFlight(guide,signal,flight === '1');
      });
    }
    margins.observe(guide);
    scrollers.forEach((node,index)=>{node.scrollTop=scrolls[index]??0;});
  }

  function hide() {
    if(!lifetime) return;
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

  return {layout,show,hide,fitArtwork,get shown(){return !!lifetime;}};
}
