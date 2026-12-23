// One floating description for the guide. Match at interaction time so new
// virtual rows, shelved articles and the item dialog need no individual setup.
// Match the destination, including search results and links in live save
// views. They do not all use the same class or exist when the guide opens.
const targets='[data-tip],[data-skill-tip],a[href^="#skills/"],[title]';
const trigger=node=>node?.closest?.(targets);
const skillKey=el=>el.dataset.skillTip||el.getAttribute('href')?.split('#skills/')[1];
const id='guide-tooltip';

function place(tip,anchor){
  const view=window.visualViewport;
  const left=view?.offsetLeft||0,top=view?.offsetTop||0;
  const right=left+(view?.width||innerWidth),bottom=top+(view?.height||innerHeight);
  const gap=10;
  tip.style.setProperty('--tip-viewport',Math.max(0,right-left-2*gap)+'px');
  const box=anchor.getBoundingClientRect(),width=tip.offsetWidth,height=tip.offsetHeight;
  const center=box.left+box.width/2;
  const below=box.top-top<height+gap*2&&bottom-box.bottom>box.top-top;
  const x=Math.max(left+gap,Math.min(center-width/2,right-width-gap));
  const y=below?box.bottom+gap:box.top-height-gap;
  tip.dataset.side=below?'below':'above';
  tip.style.left=x+'px';
  tip.style.top=Math.max(top+gap,Math.min(y,bottom-height-gap))+'px';
  tip.style.setProperty('--tip-x',Math.max(14,Math.min(center-x,width-14))+'px');
}

export function setupTooltips(signal){
  const tip=document.createElement('div');
  tip.id=id;
  tip.setAttribute('role','tooltip');
  tip.setAttribute('popover','manual');
  const label=document.createElement('strong');
  label.setAttribute('aria-hidden','true');
  const icon=document.createElement('span');
  icon.className='sk-icon';
  const body=document.createElement('span');
  tip.append(label,body);

  let anchor,described,waiting,delay,leave,held,touch,skills;
  const events={signal,capture:true};
  const removed=new ResizeObserver(()=>{if(anchor&&!anchor.getClientRects().length)hide();});
  // Restoring an imported control's title on pointerleave must not reopen it.
  const changed=new MutationObserver(()=>{if(anchor&&!anchor.hasAttribute('title'))show(anchor);});
  // Load the shared descriptions once, only when a skill is previewed.
  function loadSkills(){
    return skills??=import('../fusion/skill-tips.mjs').then(m=>m.default).catch(()=>{skills=null;return null;});
  }
  function hide(){
    clearTimeout(delay);
    clearTimeout(leave);
    waiting=null;
    if(!anchor)return;
    removed.disconnect();
    changed.disconnect();
    const ids=described.getAttribute('aria-describedby')?.split(/\s+/).filter(k=>k!==id);
    if(ids?.length)described.setAttribute('aria-describedby',ids.join(' '));
    else described.removeAttribute('aria-describedby');
    tip.remove();
    anchor=described=null;
  }
  async function show(el){
    hide();
    const key=skillKey(el);
    let skill;
    if(key){
      waiting=el;
      skill=(await loadSkills())?.[key];
      if(waiting!==el)return;
      waiting=null;
    }
    if(!el.isConnected||!el.getClientRects().length)return;
    const text=skill?.description||el.dataset.tip||el.getAttribute('title');
    if(!text)return;
    anchor=el;
    // A long press consumes the following click only if a preview appeared.
    if(touch?.el===el)touch.preview=true;
    label.hidden=!skill;
    if(skill){
      icon.style.setProperty('--x',-16*(skill.icon%16)+'px');
      icon.style.setProperty('--y',-16*Math.floor(skill.icon/16)+'px');
      label.replaceChildren(icon,skill.name);
    }
    body.textContent=text;
    // Keep the description in the active modal's accessible subtree. The
    // top layer clears its clipping, as well as the calculator's scroll panes.
    (el.closest('dialog[open]')||document.body).append(tip);
    tip.showPopover?.();
    place(tip,el);
    // The skill name anchors the bubble, but the summary receives focus.
    described=el.matches('.sk-entry > summary > [data-skill-tip]')?el.parentElement:el;
    if(described.getAttribute('aria-label')!==text){
      const ids=described.getAttribute('aria-describedby');
      described.setAttribute('aria-describedby',ids?ids+' '+id:id);
    }
    removed.observe(el);
    changed.observe(el,{attributeFilter:['data-tip','data-skill-tip','href','hidden']});
  }
  function wait(el,ms){
    clearTimeout(leave);
    if(el===anchor||el===waiting)return;
    hide();
    waiting=el;
    if(skillKey(el))loadSkills();
    delay=setTimeout(()=>{
      show(el);
    },ms);
  }
  document.addEventListener('pointerover',e=>{
    if(e.pointerType==='touch'||e.buttons)return;
    if(tip.contains(e.target)){clearTimeout(leave);return;}
    const el=trigger(e.target);
    if(!el)return;
    // Imported controls can still supply native titles. Suppress the browser's
    // duplicate bubble while hovered and leave the control in charge of edits.
    if(el.hasAttribute('title')&&!el.hasAttribute('data-tip')){
      const title=el.getAttribute('title');
      el.dataset.tip=title;
      el.removeAttribute('title');
      el.addEventListener('pointerleave',()=>{
        if(!el.hasAttribute('title'))el.setAttribute('title',title);
        delete el.dataset.tip;
      },{once:true});
    }
    wait(el,anchor?65:230);
  },events);
  document.addEventListener('pointerout',e=>{
    if(e.pointerType==='touch'||!(anchor||waiting))return;
    if(trigger(e.relatedTarget)===(anchor||waiting)||tip.contains(e.relatedTarget))return;
    if(waiting){
      if(waiting.contains(e.target))hide();
    }
    else if(tip.contains(e.target)||anchor.contains(e.target)){
      clearTimeout(leave);
      leave=setTimeout(hide,120);
    }
  },events);
  document.addEventListener('focusin',e=>{
    if(!e.target.matches(':focus-visible'))return;
    const el=trigger(e.target)||
      (e.target.matches('.sk-entry > summary')&&e.target.querySelector('strong[data-skill-tip]'))||
      (e.target.matches('.fz-list button')&&e.target.querySelector('.fz-fit-value[data-tip]'));
    if(el)wait(el,90); // Allow the browser to scroll the focused control into view.
  },events);
  document.addEventListener('focusout',e=>{
    // Touch can transfer focus from an unrelated control on release.
    if(e.target.contains(anchor||waiting))hide();
  },events);
  // First Escape dismisses the hint before the sidebar or dialog handles it.
  window.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&anchor){e.preventDefault();e.stopImmediatePropagation();}
    hide();
  },events);

  // A normal tap still follows the link or chooses the row. A stationary
  // press previews it instead, without consuming a drag or the next tap.
  document.addEventListener('pointerdown',e=>{
    hide();
    touch=held=null;
    if(e.pointerType!=='touch'||!e.isPrimary)return;
    const el=trigger(e.target);
    if(!el)return;
    touch={id:e.pointerId,x:e.clientX,y:e.clientY,el};
    wait(el,410);
  },events);
  document.addEventListener('pointermove',e=>{
    if(touch?.id===e.pointerId&&Math.hypot(e.clientX-touch.x,e.clientY-touch.y)>10){
      touch=null;hide();
    }
  },{...events,passive:true});
  document.addEventListener('pointerup',e=>{
    if(touch?.id!==e.pointerId)return;
    if(touch.preview)held=touch.el;
    else hide();
    touch=null;
  },events);
  document.addEventListener('pointercancel',()=>{touch=null;hide();},events);
  document.addEventListener('contextmenu',e=>{
    if(touch?.el.contains(e.target)||held?.contains(e.target))e.preventDefault();
  },events);
  document.addEventListener('click',e=>{
    if(held?.contains(e.target)&&e.detail){e.preventDefault();e.stopPropagation();}
    else hide();
    held=null;
  },events);
  window.addEventListener('scroll',()=>{
    // Scrolling a link into view can finish just after pointerover. The
    // matching pointerout still cancels a preview if the link moves away.
    if(anchor||touch)hide();
  },events);
  document.getElementById('guide')?.addEventListener('reader-leave',hide,{signal});
  for(const name of ['resize','blur','hashchange','pagehide'])window.addEventListener(name,hide,{signal});
  document.addEventListener('close',hide,events);
  window.visualViewport?.addEventListener('resize',hide,{signal});
  signal.addEventListener('abort',hide,{once:true});
}
