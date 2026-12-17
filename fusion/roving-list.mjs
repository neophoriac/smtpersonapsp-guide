// A long list of row buttons drawn through the Kenzan scroll window (virtual-list.js). This owner
// keeps one row in the Tab order and moves between rows with the arrow, Page and Home/End keys. The
// window owns the mounted rows; the caller owns the records, which row is selected, and what a row
// does when pressed.
import {createWindowedList} from './virtual-list.js';

const STEP={ArrowDown:1,ArrowUp:-1};

export function createRovingList({list,scroller,renderRow,estimateHeight,signal}){
  let items=[],active=0;
  const template=document.createElement('template');
  const buttonOf=row=>row?.matches('button')?row:row?.querySelector('button');
  function tabStop(button,on){
    if(!button)return;
    button.tabIndex=on?0:-1;
    for(const a of button.parentElement.querySelectorAll('a.skill-link'))a.tabIndex=button.tabIndex;
  }
  function makeRow(item,index){
    template.innerHTML=renderRow(item,index).trim();
    const row=template.content.firstElementChild;
    tabStop(buttonOf(row),index===active);
    return row;
  }
  // A single extra row on either edge keeps the rich card grids cheap to swap.
  const windowed=createWindowedList({list,scroller,signal,estimateHeight,renderRow:makeRow,overscan:1});
  const mountedButton=index=>buttonOf(list.querySelector(`:scope > [data-virtual-index="${index}"]`));
  function setActive(index){
    tabStop(mountedButton(active),false);
    active=Math.max(0,Math.min(items.length-1,index));
    tabStop(mountedButton(active),true);
  }
  // A screen of rows, from the row heights now on screen.
  function page(){
    const row=list.querySelector(`:scope > [data-virtual-index="${active}"]`);
    return Math.max(1,Math.floor(scroller.clientHeight/Math.max(24,row?.offsetHeight||estimateHeight())));
  }
  // Centres a row in the scroller. Rows are placed by estimate until measured, so it centres again
  // once fonts and row heights settle, unless the reader has scrolled or pressed a key since.
  let settle=0;
  const stop=()=>{settle++;};
  for(const type of ['wheel','pointerdown','touchstart','keydown'])scroller.addEventListener(type,stop,{passive:true,signal});
  function centreOnce(index){
    const row=windowed.revealIndex(index);if(!row)return;
    const box=scroller.getBoundingClientRect(),r=row.getBoundingClientRect();
    scroller.scrollTop=Math.max(0,scroller.scrollTop+(r.top-box.top)-(scroller.clientHeight-r.height)/2);
  }
  function settleCentre(index){
    const ticket=++settle;
    const frames=n=>new Promise(go=>{const step=()=>--n?requestAnimationFrame(step):go();requestAnimationFrame(step);});
    document.fonts.ready.then(()=>frames(3)).then(()=>{if(!signal.aborted&&ticket===settle&&index<items.length)centreOnce(index);});
  }
  list.addEventListener('keydown',e=>{
    if(!items.length||e.altKey||e.ctrlKey||e.metaKey)return;
    const rowOf=e.target.closest?.('[data-virtual-index]');if(!rowOf)return;
    const from=Number(rowOf.dataset.virtualIndex);
    const to=e.key in STEP?from+STEP[e.key]:e.key==='PageDown'?from+page():e.key==='PageUp'?from-page()
      :e.key==='Home'?0:e.key==='End'?items.length-1:null;
    if(to===null)return;
    e.preventDefault();
    setActive(to);windowed.focusIndex(active,'button');
  },{signal});
  // Clicking or tabbing into a row makes it the one Tab returns to.
  list.addEventListener('focusin',e=>{
    const row=e.target.closest('[data-virtual-index]');
    if(row?.parentElement===list&&Number(row.dataset.virtualIndex)!==active)setActive(Number(row.dataset.virtualIndex));
  },{signal});
  return {
    // New records. `start` is the row Tab lands on (the selected one, usually); `reveal` scrolls it into view.
    setItems(next,{start=0,reveal=false,resetScroll=false}={}){
      stop();
      items=next;active=Math.max(0,Math.min(items.length-1,start));
      if(!reveal||!items.length||!active){
        windowed.setItems(items,{resetScroll:resetScroll||reveal});
        return;
      }
      // Start the window at the selected row, even when replacing a much
      // shorter list. Otherwise we build and measure two sets of rows.
      const height=estimateHeight();
      list.style.minHeight=items.length*height+'px';
      scroller.scrollTop=Math.max(0,(active+.5)*height-scroller.clientHeight/2);
      windowed.setItems(items);
      list.style.minHeight='';
      settleCentre(active);
    },
    refreshRows(){
      for(const row of this.rows()){
        const index=Number(row.dataset.virtualIndex);
        const next=makeRow(items[index],index);
        row.replaceChildren(...next.childNodes);
      }
    },
    reveal(index){centreOnce(index);settleCentre(index);},
    // Mounted rows only; rows mounted later are drawn from the caller's state.
    rows:()=>list.querySelectorAll(':scope > [data-virtual-index]'),
    get length(){return items.length;},
    destroy:()=>windowed.destroy(),
  };
}
