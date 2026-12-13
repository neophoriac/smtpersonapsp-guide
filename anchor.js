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
  // Font loading can reflow many preceding entries. Don't undo a reader's scroll.
  const y=guide.scrollTop;
  document.fonts.ready.then(()=>{
    if(!signal.aborted&&!page.hidden&&!guide.hidden&&location.hash===hash&&
      document.activeElement===focus&&Math.abs(guide.scrollTop-y)<1)align();
  });
}
