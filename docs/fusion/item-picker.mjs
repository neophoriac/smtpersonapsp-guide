// The calculator owns the selected item. This control only owns the open menu,
// query and highlighted row. Navigation previews a row until Enter or click.
import {skillKey} from '../compendium/skill-links.mjs';

export function createItemPicker(button,onChoose,signal){
  const dialog=document.createElement('dialog');
  dialog.className='items-menu';
  dialog.id='item-picker';
  dialog.setAttribute('aria-label','Fusion item');
  dialog.innerHTML='<div class="item-search"><input type="text" role="combobox" aria-label="Find an item" placeholder="Find an item or skill" aria-controls="item-options" aria-autocomplete="list" aria-expanded="true" autocomplete="off" spellcheck="false"><button type="button" aria-label="Close item picker">×</button></div>'+
    '<div id="item-options" role="listbox" aria-label="Fusion items"></div><p role="status" hidden>No matching items</p>';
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
  function move(i){
    rows[highlight]?.classList.remove('focused');
    highlight=Math.min(rows.length-1,Math.max(0,i));
    const row=rows[highlight];
    const skill=row?.dataset.skill;
    reference.hidden=!skill;
    if(skill){
      reference.textContent='View skill · '+skill;
      reference.href='#skills/'+skillKey(skill);
    }
    if(!row){input.removeAttribute('aria-activedescendant');return;}
    input.setAttribute('aria-activedescendant',row.id);
    row.classList.add('focused');
    row.scrollIntoView({block:'nearest'});
  }
  function filter(){
    const q=input.value.trim().toLowerCase().split(/\s+/);
    const fragment=document.createDocumentFragment();
    rows=[];highlight=-1;
    for(const g of groups){
      const shown=g.entries.filter(o=>q.every(t=>(o.label+' '+g.title).toLowerCase().includes(t)));
      if(!shown.length)continue;
      const group=document.createElement('div');
      group.className=g.bag?'item-group in-bag':'item-group';
      if(g.title){
        group.setAttribute('role','group');group.setAttribute('aria-label',g.title);
        const heading=document.createElement('div');
        heading.className='item-heading';heading.textContent=g.title;
        group.append(heading);
      }
      for(const o of shown){
        const row=document.createElement('div');
        row.id='item-option-'+o.id;
        row.dataset.id=o.id;
        if(o.skill){
          row.dataset.skill=o.skill;
          row.dataset.skillTip=skillKey(o.skill);
        }
        row.setAttribute('role','option');
        row.setAttribute('aria-selected',String(selected===o.id));
        const name=document.createElement('span');name.textContent=o.label;
        row.append(name);
        if(o.count){
          const qty=document.createElement('span');
          qty.textContent='× '+o.count;qty.className='qty';row.append(qty);
        }
        rows.push(row);group.append(row);
      }
      fragment.append(group);
    }
    options.replaceChildren(fragment);
    dialog.querySelector('p').hidden=!!rows.length;
    if(dialog.open)revealSelection();
  }
  function revealSelection(){
    options.scrollTop=0;
    move(input.value?0:rows.findIndex(r=>+r.dataset.id===selected));
  }
  const close=()=>{if(dialog.open)dialog.close();button.setAttribute('aria-expanded','false');};
  function choose(row){
    if(!row)return;
    close();onChoose(+row.dataset.id);button.focus({preventScroll:true});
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
  options.onclick=e=>choose(e.target.closest('[role=option]'));
  input.oninput=filter;
  input.onkeydown=e=>{
    if(e.isComposing)return;
    if(e.key==='Enter'){e.preventDefault();choose(rows[highlight]);return;}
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
