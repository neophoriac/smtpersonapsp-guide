// The calculator owns the selected item. This control only owns the open menu,
// query and highlighted row. Navigation previews a row until Enter or click.
import {createWindowedList} from './virtual-list.js';
import {skillKey} from '../compendium/skill-links.mjs';

export function createItemPicker(button,onChoose,signal){
  const dialog=document.createElement('dialog');
  dialog.className='items-menu';
  dialog.id='item-picker';
  dialog.setAttribute('aria-label','Fusion item');
  dialog.innerHTML='<div class="item-search"><input type="text" name="fusion-item" role="combobox" aria-label="Find an item" placeholder="Item or skill, e.g. Agi…" aria-controls="item-options" aria-autocomplete="list" aria-expanded="true" autocomplete="off" spellcheck="false"><button type="button" aria-label="Close item picker">×</button></div>'+
    '<div id="item-options" role="listbox" aria-label="Fusion items"><ul role="presentation"></ul></div><p role="status" hidden>No matching items</p>';
  document.body.append(dialog);
  const input=dialog.querySelector('input'),options=dialog.querySelector('[role=listbox]');
  // Listbox options cannot contain other interactive elements. Keep a single
  // link next to the list for the highlighted item, including keyboard choices.
  const reference=document.createElement('a');
  reference.className='item-skill-link';
  reference.hidden=true;
  dialog.append(reference);
  const trigger=button.querySelector('span');
  let groups=[],rows=[],highlight=-1,selected=0;
  const text=o=>o.label+(o.count?' × '+o.count:'');
  function select(id){
    if(id!==selected){
      options.querySelector('[aria-selected=true]')?.setAttribute('aria-selected','false');
      options.querySelector('#item-option-'+id)?.setAttribute('aria-selected','true');
    }
    selected=id;
    const match=groups.flatMap(g=>g.entries).find(o=>o.id===id);
    trigger.textContent=match?text(match):'No item';
    if(match?.skill)button.dataset.skillTip=skillKey(match.skill);
    else delete button.dataset.skillTip;
    button.setAttribute('aria-label','Item, '+trigger.textContent);
  }
  function place(){
    const b=button.getBoundingClientRect();
    const h=window.visualViewport?.height||innerHeight;
    const y=window.visualViewport?.offsetTop||0;
    const width=Math.min(innerWidth-24,Math.max(b.width,370));
    const mobile=innerWidth<580;
    const above=b.top-y,below=h+y-b.bottom;
    const up=!mobile&&below<300&&above>below;
    dialog.style.transformOrigin=mobile?'center':up?'bottom left':'top left';
    const limit=mobile?h-24:Math.max(180,(up?above:below)-22);
    dialog.style.width=(mobile?innerWidth-24:width)+'px';
    dialog.style.maxHeight=Math.min(490,limit)+'px';
    dialog.style.left=(mobile?12:Math.max(12,Math.min(innerWidth-width-12,b.left)))+'px';
    // Anchor the near edge directly without measuring hundreds of options.
    dialog.style.top=up?'auto':(mobile?y+12:b.bottom+6)+'px';
    dialog.style.bottom=up?(innerHeight-b.top+6)+'px':'auto';
  }
  const list=options.querySelector('ul');
  function option(o,index){
    const row=document.createElement('div');
    row.id='item-option-'+o.id;
    row.dataset.id=o.id;
    if(o.skill)row.dataset.skillTip=skillKey(o.skill);
    row.setAttribute('role','option');
    row.setAttribute('aria-selected',String(selected===o.id));
    row.setAttribute('aria-posinset',index+1);
    row.setAttribute('aria-setsize',rows.length);
    row.setAttribute('aria-label',(o.title?o.title+', ':'')+text(o));
    const name=document.createElement('span');
    name.textContent=o.label;
    row.append(name);
    if(o.count){
      const qty=document.createElement('span');
      qty.textContent='× '+o.count;qty.className='qty';row.append(qty);
    }
    row.classList.toggle('focused',index===highlight);
    return row;
  }
  function renderRow(o,index){
    const group=document.createElement('li');
    group.setAttribute('role','presentation');
    group.className=o.bag?'item-group in-bag':'item-group';
    if(o.heading){
      const heading=document.createElement('div');
      heading.className='item-heading';heading.textContent=o.title;
      heading.setAttribute('aria-hidden','true');
      group.append(heading);
    }
    group.append(option(o,index));
    return group;
  }
  const windowed=createWindowedList({list,scroller:options,signal,estimateHeight:()=>44,renderRow});
  // Wheel scrolling can unmount the keyboard cursor. Keep one accessible
  // option beside the window until the real row returns.
  let offscreen;
  function syncActive(){
    offscreen?.remove();
    offscreen=null;
    const o=rows[highlight];
    if(!o){input.removeAttribute('aria-activedescendant');return;}
    const id='item-option-'+o.id;
    if(!list.querySelector('#'+id)){
      offscreen=option(o,highlight);
      offscreen.className='sr-only';
      options.append(offscreen);
    }
    input.setAttribute('aria-activedescendant',id);
  }
  const observer=new MutationObserver(syncActive);
  observer.observe(list,{childList:true});
  signal.addEventListener('abort',()=>observer.disconnect(),{once:true});
  function move(i){
    list.querySelector('.focused')?.classList.remove('focused');
    highlight=Math.min(rows.length-1,Math.max(0,i));
    const skill=rows[highlight]?.skill;
    reference.hidden=!skill;
    if(skill){
      reference.textContent='View skill · '+skill;
      reference.href='#skills/'+skillKey(skill);
    }
    if(highlight>=0){
      const row=windowed.revealIndex(highlight).querySelector('[role=option]');
      row.classList.add('focused');
      row.scrollIntoView({block:'nearest'});
    }
    syncActive();
  }
  function filter(){
    const q=input.value.trim().toLowerCase().split(/\s+/);
    rows=[];highlight=-1;
    for(const g of groups){
      const shown=g.entries.filter(o=>q.every(t=>(o.label+' '+g.title).toLowerCase().includes(t)));
      shown.forEach((o,i)=>rows.push({...o,title:g.title,bag:g.bag,heading:!i&&g.title}));
    }
    windowed.setItems(rows,{resetScroll:true});
    dialog.querySelector('p').hidden=!!rows.length;
    if(dialog.open)revealSelection();
  }
  function revealSelection(){
    options.scrollTop=0;
    move(input.value?0:rows.findIndex(r=>r.id===selected));
  }
  const close=()=>{if(dialog.open)dialog.close();button.setAttribute('aria-expanded','false');};
  function choose(id){
    if(id===undefined)return;
    close();onChoose(Number(id));button.focus({preventScroll:true});
  }
  function open(event){
    dialog.toggleAttribute('data-pointer',!!event?.detail);
    if(input.value){input.value='';filter();}
    place();
    button.setAttribute('aria-expanded','true');
    dialog.showModal();revealSelection();input.focus({preventScroll:true});
  }
  button.addEventListener('click',open,{signal});
  dialog.addEventListener('keydown',()=>dialog.removeAttribute('data-pointer'),{capture:true,signal});
  button.addEventListener('keydown',e=>{
    if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();open();}
  },{signal});
  dialog.addEventListener('close',()=>{if(!dialog.open)button.setAttribute('aria-expanded','false');});
  dialog.querySelector('button').onclick=close;
  reference.onclick=close;

  dialog.onclick=e=>{
    if(e.target!==dialog)return;
    const r=dialog.getBoundingClientRect();
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)close();
  };
  options.onclick=e=>choose(e.target.closest('[role=option]')?.dataset.id);
  input.oninput=filter;
  input.onkeydown=e=>{
    if(e.isComposing)return;
    if(e.key==='Enter'){e.preventDefault();choose(rows[highlight]?.id);return;}
    const jump={ArrowDown:1,ArrowUp:-1,PageUp:-6,PageDown:6}[e.key];
    if(jump){e.preventDefault();move(highlight+jump);}
  };
  const reposition=()=>{if(dialog.open)place();};
  window.addEventListener('resize',reposition,{signal});
  window.visualViewport?.addEventListener('resize',reposition,{signal});
  signal.addEventListener('abort',()=>dialog.remove(),{once:true});
  // Prepare the list when the inventory changes, outside the opening transition.
  return {select,close,update(next){groups=next;select(selected);filter();}};
}
