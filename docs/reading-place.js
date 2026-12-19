// Where the reader is in the Guide, kept the way the Kenzan guide keeps it.
// Each history entry that shows an article gets an id in history.state, and
// the Guide's scroll position is kept for each entry. Back and Forward then
// return to the same position, and the map's Guide links return to the last
// article read, at the position the reader left it. Each entry keeps its last
// article focus even while search or the sidebar has the keyboard.
//
// Other code copies history.state into the entries it pushes. Only article
// entries carry an id, and nothing pushes an entry while an article shows, so
// an id never reaches a second article entry.
const key='personaGuideEntry';
const entry=()=>history.state?.[key];

export function createReadingPlace(scroller,signal) {
  // The Guide restores its own position; the window never scrolls.
  history.scrollRestoration='manual';
  const session=Date.now().toString(36);
  const positions=new Map();
  const bar=scroller.querySelector('.guide-topbar');
  let count=0;
  let active;
  let last;
  let holding;
  const newEntry=()=>session+'-'+ ++count;

  // Bring a stop the reader left from back below the bar, at most its old
  // distance from it. A stop taller than the room keeps a visible part in view.
  function keepInView(stop,offset) {
    const box=stop.getBoundingClientRect(),top=bar.getBoundingClientRect().bottom;
    const bottom=scroller.getBoundingClientRect().bottom;
    if(box.top>=top-1 && box.bottom<=bottom+1) return;
    const gap=Math.max(0,Math.min(offset,bottom-top-box.height));
    if(box.height<=bottom-top || box.bottom<=top || box.top>=bottom) scroller.scrollTop+=box.top-top-gap;
  }
  // A reflow can land after the restore: a rotation still settling, a font or
  // a disclosure. While the stop keeps focus and the reader leaves the Guide
  // alone, keep it in view. A wheel, touch, click or key, a focus change or the
  // article leaving ends this, so it never undoes the reader's own scrolling.
  function hold(stop,offset) {
    holding?.abort();
    if(typeof ResizeObserver!=='function') return;
    const follow=holding=new AbortController();
    const {page}=active;
    const observer=new ResizeObserver(()=>{
      if(follow.signal.aborted) return;
      if(active?.page!==page || document.activeElement!==stop) return follow.abort();
      keepInView(stop,offset);
    });
    follow.signal.addEventListener('abort',()=>{
      observer.disconnect();
      if(holding===follow) holding=undefined;
    },{once:true});
    for(const type of ['wheel','touchstart','pointerdown','keydown'])
      scroller.addEventListener(type,()=>follow.abort(),{passive:true,signal:follow.signal});
    signal.addEventListener('abort',()=>follow.abort(),{once:true,signal:follow.signal});
    observer.observe(page);
    observer.observe(scroller);
  }

  // A result may only have a tabindex while focused. Capture that fact before
  // blur removes it. Moving among controls outside the article changes nothing.
  function rememberFocus(target) {
    if(active?.page.contains(target)) {
      active.from=target;
      active.indexed=target.hasAttribute('tabindex');
    }
  }
  scroller.addEventListener('focusin',({target})=>rememberFocus(target),{signal});

  return {
    // Keep saved places separate from the live entry until the article is ready.
    enter(page) {
      let id=entry();
      if(id===undefined) {
        id=newEntry();
        history.replaceState({...history.state,[key]:id},'');
      }
      active={id,hash:location.hash,page};
      return id;
    },
    // The article on screen is about to change or leave. By now the address
    // belongs to the next entry, but the Guide still shows this one's article.
    leave() {
      holding?.abort();
      if(!active) return;
      const {id,hash,from,indexed}=active;
      const place={top:scroller.scrollTop,from,indexed};
      // Only a visible departure anchors a reflow. A reader who scrolled away
      // from the focused heading should get their scroll position back.
      if(from && active.page.contains(from)) {
        const box=from.getBoundingClientRect(),top=bar.getBoundingClientRect().bottom;
        if(box.bottom>top && box.top<scroller.getBoundingClientRect().bottom) place.offset=box.top-top;
      }
      positions.set(id,place);
      last={hash,place};
      active=undefined;
    },
    // Restore after the article's filters and disclosures are ready. Keep the
    // saved pixels unless reflow would leave a previously visible stop hidden.
    restore(focus) {
      const saved=positions.get(active.id);
      if(!saved) return false;
      const {from,offset}=saved,{page}=active;
      scroller.scrollTop=saved.top;
      const stop=from && page.contains(from) && from.getClientRects().length ? from : page.querySelector('h1');
      const anchored=stop===from && offset!==undefined;
      if(anchored) keepInView(stop,offset);
      if(focus) {
        if(stop===from && saved.indexed && !stop.hasAttribute('tabindex')) {
          stop.tabIndex=-1;
          stop.addEventListener('blur',()=>stop.removeAttribute('tabindex'),{once:true,signal});
        }
        stop.focus({preventScroll:true});
        if(document.activeElement!==stop) page.querySelector('h1').focus({preventScroll:true});
        // Focusing the already active element emits no focusin.
        rememberFocus(document.activeElement);
        if(anchored && document.activeElement===stop) hold(stop,offset);
      }
      return true;
    },
    // The entry on screen took a new address in place, such as a tab's (app.js).
    readdressed() {
      if(active) active.hash=location.hash;
    },
    // Whether history moved to another entry of the article on screen, which
    // changes no address and fires only popstate.
    moved() {
      return !!active && location.hash===active.hash && entry()!==active.id;
    },
    // Add an entry for the last article read, at its saved position. Returns
    // false when no article has been read yet.
    resume() {
      if(!last) return false;
      const id=newEntry();
      history.pushState({...history.state,[key]:id},'',last.hash||'#guide');
      positions.set(id,last.place);
      return true;
    },
  };
}
