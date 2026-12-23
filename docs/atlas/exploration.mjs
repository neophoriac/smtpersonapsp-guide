import floors from './exploration-data.mjs';
import {coverage,percentage} from './exploration-state.mjs';

const preference='persona:ulus10432:dim-unexplored';
const empty=[];
function createPanel(shell,standalone,setEnabled,refocus){
  const world=shell.dataset.world;
  const box=document.createElement('details');
  box.className='explore-map';
  box.setAttribute('data-atlas-keep-selection','');
  box.innerHTML='<summary><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true"><path d="M3 5l6-3 6 3 6-3v17l-6 3-6-3-6 3zM9 2v17m6-14v17"/></svg>Exploration <span></span></summary>'+
    '<div class="explore-body"><p><a href="'+(standalone?'index.html':'')+'#tracker">Save tracker</a></p>'+
    '<div hidden><label><input type="checkbox">Dim unexplored maze tiles</label>'+
    '<select aria-label="Maze floor"></select>'+
    '<div class="explore-current"><span role="status"></span><a>Show floor</a></div>'+
    '<p>Only maze tiles count. Rooms stay clear because the save can reveal a whole room at once.</p>'+
    '<p class="explore-shared" hidden></p></div></div>';
  const summary=box.querySelector('summary span'),prompt=box.querySelector('p');
  const controls=prompt.nextElementSibling,toggle=box.querySelector('input'),select=box.querySelector('select');
  const show=box.querySelector('.explore-current a'),counts=box.querySelector('[role=status]');
  const shared=box.querySelector('.explore-shared');
  let group,choice;
  toggle.onchange=()=>setEnabled(toggle.checked);
  show.onclick=e=>{
    if(show.hash!==location.hash||e.button||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
    e.preventDefault();
    refocus(world,select.value);
  };
  function choose(area){
    if(area)choice=area;
    if(!group)return;
    const floor=group.floors.find(f=>f.area===choice)||group.floors[0];
    select.value=floor.area;
    counts.textContent=floor.revealed+' of '+floor.total+' tiles revealed';
    show.href='#map='+world+'&area='+floor.area;
    const other=group.floors.find(f=>f.grid===floor.grid&&f!==floor);
    shared.hidden=!other;
    shared.textContent=other?'This floor shares its map with '+other.name+'.':'';
  }
  select.onchange=()=>choose(select.value);
  function update(next,hasSave,enabled){
    const changed=group!==next;
    group=next;
    summary.textContent=group?percentage(group)+' of map':'';
    if((group?prompt:controls).contains(document.activeElement))box.querySelector('summary').focus();
    prompt.hidden=!!group;
    controls.hidden=!group;
    if(!group){
      prompt.replaceChildren(hasSave?'Reload your numbered save in the ':'Import a numbered save in the ',prompt.querySelector('a'),'.');
      select.replaceChildren();
      counts.textContent='';
      shared.textContent='';
      show.removeAttribute('href');
      toggle.checked=false;
      return;
    }
    toggle.checked=enabled;
    if(changed){
      select.replaceChildren(...group.floors.map(f=>new Option(f.name+' · '+percentage(f),f.area)));
      choose();
    }
  }
  shell.querySelector('.dir-launch').after(box);
  return {choose,update};
}

export function setupExploration(host,signal,observeSlot,standalone,refocus){
  const panels=new WeakMap(),listeners=new Set();
  let enabled=true,encoded,hasSave=false,stats;
  try{enabled=localStorage.getItem(preference)!=='off';}catch{}
  // Decode once per active slot, only when a map needs it.
  function group(world){
    if(!encoded)return;
    if(stats===undefined)stats=coverage(floors,encoded);
    return stats?.worlds[world];
  }
  function refresh(){
    const shell=host.querySelector('.atlas-shell');
    panels.get(shell)?.update(group(shell.dataset.world),hasSave,enabled);
    for(const notify of listeners)notify();
  }
  function setEnabled(on){
    enabled=on;
    try{localStorage.setItem(preference,on?'on':'off');}catch{}
    refresh();
  }
  observeSlot(({data})=>{
    if(encoded===data?.exploration&&hasSave===!!data)return;
    hasSave=!!data;
    encoded=data?.exploration;
    stats=undefined;
    refresh();
  },signal);
  function select(shell,link){
    const panel=panels.get(shell);
    if(!panel)return;
    const area=link?.area||link?.location?.replace(/^area:/,'');
    const floor=floors.find(f=>f.world===shell.dataset.world&&
      (f.area===area||link?.place?.startsWith(f.area+'-')));
    if(floor)panel.choose(floor.area);
  }
  return {
    adapter(world){
      return {
        current:()=>enabled?(group(world)?.shading??empty):empty,
        subscribe(notify,view){
          listeners.add(notify);
          view.addEventListener('abort',()=>listeners.delete(notify),{once:true});
        }
      };
    },
    render(shell,link){
      if(!panels.has(shell)){
        const panel=createPanel(shell,standalone,setEnabled,refocus);
        panels.set(shell,panel);
        panel.update(group(shell.dataset.world),hasSave,enabled);
      }
      select(shell,link);
    },
    select
  };
}
