import {ownedPersonas,knownPersonas} from '../saves/save-history.mjs';

// The list, its filters and the individual entries share the same definitions.
// Only live party slots and Velvet Room slots establish ownership.
export function collectionFor(save,demons){
  if(!save)return null;
  if(demons){
    if(!save.encounters||!save.spellCards)return null;
    return [
      {key:'seen',label:'Encountered',missing:'No encounter recorded',values:save.encounters},
      {key:'card',label:'Spell card obtained',missing:'Missing spell card',values:save.spellCards},
    ];
  }
  if(!save.members||!save.storedPersonas)return null;
  const owned=ownedPersonas(save),known=knownPersonas(save);
  const flags=check=>Array.from({length:100},(_,i)=>check(i+1));
  return [
    {key:'owned',label:'Owned',missing:'Not currently owned',values:flags(id=>owned.has(id))},
    {key:'previous',label:'Previously owned',values:flags(id=>known.has(id)&&!owned.has(id))},
  ];
}

const icons={
  seen:'<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  card:'<rect x="5" y="2" width="14" height="20" rx="2"/><path d="m12 6 3.5 6-3.5 6-3.5-6Z"/>',
  owned:'<path d="m4 12 5 5L20 6"/>',
  previous:'<path d="M3 11a9 9 0 1 1 2.6 7.4M3 5v6h6M12 7v5l3 2"/>',
};
const icon=key=>'<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+icons[key]+'</svg>';
function marks(groups,id,detail=false){
  if(!groups)return '';
  const badges=groups.map(({key,label,missing,values})=>{
    const yes=values[id-1];
    if(!yes&&(!detail||key==='owned'||key==='previous'))return '';
    const text=yes?label:yes===undefined?'No spell card':missing;
    const attr=detail?'':' role="img" aria-label="'+text+'" data-tip="'+text+'"';
    return '<span class="catalog-'+(yes?key:'missing')+'"'+attr+'>'+(yes?icon(key):'')+
      (detail||key==='owned'?text:key==='previous'?'Previous':'')+'</span>';
  }).join('');
  if(detail&&!badges)return '<span class="catalog-missing">No ownership recorded</span>';
  return '<span class="catalog-marks">'+badges+'</span>';
}

// Keep only the open profile subscribed, even when the guide has hundreds of pages.
export function setupEntryStatus(observeSlot,signal){
  let entry,slot;
  function update(){
    if(!entry)return;
    const {demonStatus,personaStatus}=entry.dataset;
    const groups=collectionFor(slot,!!demonStatus);
    entry.hidden=!groups;
    entry.innerHTML=marks(groups,Number(demonStatus||personaStatus),true);
  }
  observeSlot(({data})=>{slot=data;update();},signal);
  return page=>{
    entry=page.querySelector('[data-demon-status],[data-persona-status]');
    update();
  };
}

export function catalogProgress(page,demons){
  const bar=document.createElement('div');
  bar.className='catalog-progress';
  bar.hidden=true;
  const more=demons?'<a href="#party/cards">Cards in hand</a>':'<a href="#party/personas">Party and storage</a>';
  bar.innerHTML='<div class="catalog-totals"></div><select name="progress" autocomplete="off" aria-label="Filter by save progress"></select>'+more+
    (demons?'<p>The game records an encounter when you defeat a demon or get its spell card through contact. Cards still count after fusion, and some story events give you credit without an encounter.</p>':
      '<p>Owned includes your party and the Velvet Room. Earlier saves, leftover records and exclusive Rank 8 rewards can reveal past ownership, but some traces disappear.</p>');
  const stale=document.createElement('p');
  stale.className='party-note';
  stale.innerHTML='Refresh your slot save in the <a href="#tracker">Save Tracker</a> to see your collection.';
  const select=bar.querySelector('select');
  page.querySelector('.demon-tools').before(bar,stale);
  let groups;
  function update(save){
    groups=collectionFor(save,demons);
    bar.hidden=!groups;
    stale.hidden=!save||!!groups;
    const value=select.value;
    select.replaceChildren(new Option(demons?'All demons':'All Personas',''));
    const totals=bar.querySelector('.catalog-totals');
    totals.replaceChildren();
    if(!groups)return;
    for(const {key,label,missing,values} of groups){
      const stat=document.createElement('span');
      stat.className='catalog-'+key;
      const count=values.filter(Boolean).length;
      stat.innerHTML=icon(key)+(key==='card'?'Spell cards obtained':label)+' <strong>'+count+
        (key==='previous'?'':' / '+values.length)+'</strong>';
      totals.append(stat);
      select.add(new Option(label,key));
      if(missing)select.add(new Option(missing,'-'+key));
    }
    select.add(new Option(demons?'No spell card':'No ownership recorded','none'));
    select.value=value;
  }
  return {
    matches(id){
      const k=select.value;
      if(!groups||!k)return true;
      if(k==='none')return demons?id>groups[1].values.length:groups.every(g=>!g.values[id-1]);
      const group=groups.find(g=>g.key===k.replace(/^-/,''));
      return group.values[id-1]===!k.startsWith('-');
    },
    marks:id=>marks(groups,id),
    start(draw,observeSlot,signal,filter){
      select.addEventListener('change',filter,{signal});
      observeSlot(({data})=>{update(data);draw();},signal);
    },
  };
}
