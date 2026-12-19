// Bring a reference entry below the sticky search field, even on a cold link.
export function focusReference(page,target,signal,focus=target) {
  const guide=page.closest('#guide');
  const hash=location.hash;
  const align=()=>{
    const top=guide.querySelector('.guide-topbar').getBoundingClientRect().bottom;
    guide.scrollTop+=target.getBoundingClientRect().top-top-16;
  };
  align();
  focus.focus({preventScroll:true});
  // Watch actual movement while fonts load. A key (including Tab to a nearby
  // link) need not scroll at all. The browser may also clamp our initial
  // position to a new, lower maximum when a font shortens the article.
  const y=guide.scrollTop;
  const moved=()=>Math.abs(guide.scrollTop-Math.min(y,guide.scrollHeight-guide.clientHeight))>1;
  let scrolled=false;
  const check=()=>{if(moved()) scrolled=true;};
  guide.addEventListener('scroll',check,{passive:true,signal});
  document.fonts.ready.then(()=>{
    guide.removeEventListener('scroll',check);
    if(!signal.aborted&&!page.hidden&&!guide.hidden&&location.hash===hash&&page.contains(document.activeElement)&&
      !scrolled&&!moved()) align();
  });
}
