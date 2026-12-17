import {hasBit} from './save-decode.mjs';
import {marked} from './collection-state.mjs';
import {button} from './tracker-dom.mjs';

// Only the departure and reception have event flags. The two road turns
// remain manual even if a later location is known.
const events={'st-hermelin':0x0f,'mikage-hospital':0x05};
export function trackWalk(guide, signal, session) {
  const keys = 'persona:ulus10432:visiting-maki:v1:';
  const checks = [...guide.querySelectorAll('[data-progress]')];
  let stored = true;
  function refresh() {
    const count = checks.filter(check => check.checked).length;
    guide.querySelector('#progress-note').textContent = count + ' of ' + checks.length +
      ' steps complete. ' + (stored ? 'Checks are saved in this browser.' : 'Browser storage is unavailable. Checks last until reload.');
  }
  const updates=checks.map(check=>{
    const id=check.dataset.progress,key='walk:'+id;
    const reset=button('walkReset',id,'Use save');
    reset.setAttribute('aria-label','Use save · '+check.closest('li').querySelector('h2').textContent);
    check.closest('label').after(reset);
    let legacy=false;
    try { legacy=localStorage.getItem(keys+id)==='1'; } catch { stored=false; }
    function clearLegacy(){
      if(!legacy)return;
      legacy=false;
      try { localStorage.removeItem(keys+id); } catch { stored=false; }
    }
    check.addEventListener('change', () => {
      clearLegacy();
      session.mark(key,check.checked);
    }, {signal});
    reset.addEventListener('click',()=>{
      clearLegacy();
      check.focus({preventScroll:true});
      session.mark(key,null);
    },{signal});
    return state=>{
      const manual=marked(state,key);
      check.checked=manual?state.marks[key]:legacy||events[id]!=null&&hasBit(state.data?.flags,events[id]);
      reset.hidden=!(manual||legacy)||!state.data||events[id]==null;
    };
  });
  return state=>{
    stored=stored&&state.storage;
    for(const update of updates)update(state);
    refresh();
  };
}
