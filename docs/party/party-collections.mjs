import {setArtwork} from '../guide/art-size.mjs';
// Current possessions come from a single numbered save. The tracker owns the save.
import party from './party-data.mjs';
import {node,link} from '../tracker/tracker-dom.mjs';

const item=id=>party.equipment[id]||party.goods[id];
const number=n=>n.toLocaleString('en-US');
const memberLink=(m,cast)=>link(m.name||cast[m.id].name,'party/'+m.id);
function heading(title,count,more){
  const row=node('div',null,'collection-heading'),h=node('h2',title);
  h.append(' ',node('span',count));
  row.append(h);
  if(more)row.append(more);
  return row;
}
function refresh(){
  const p=node('p','Refresh your slot save in the ','party-note');
  p.append(link('Save Tracker','tracker'),' to see these details.');
  return p;
}
function art(src){
  const img=node('img');
  img.alt='';img.loading='lazy';setArtwork(img,'assets/'+src);
  return img;
}
function hand(root,save){
  if(!Array.isArray(save.fusion?.cards))return root.append(refresh());
  const {cards}=save.fusion;
  root.append(heading('Cards in hand',cards.length+' / 12',link('Demon compendium','demons')));
  if(!cards.length)return root.append(node('p','You have no spell cards in hand.','party-note'));
  const grid=node('div',null,'hand-grid');
  for(const id of cards){
    const d=party.cards[id];
    if(!d)continue;
    const card=node('div',null,'hand-card'),target='demons/'+d.slug;
    const a=link(null,target);
    a.append(art('demons/'+id+'.png'),node('strong',d.name),node('small',d.race+' · Lv '+d.level));
    const fuse=link('Use in fusion','fusion/'+target);
    fuse.setAttribute('aria-label','Use '+d.name+' in fusion');
    card.append(a,fuse);
    grid.append(card);
  }
  root.append(grid);
}

function personaTile(p,skill,owner,equipped){
  const tile=node('div',null,'owned-tile'),info=node('div');
  const a=link(null,'personas/'+party.slugs[p.id]);
  a.append(art('personas/'+p.id+'.webp'),node('strong',party.names.personas[p.id].name));
  const stats=node('small',party.names.arcana[p.arcana]+' · Lv '+p.level+' · Rank '+p.rank);
  info.append(a,stats);
  if(owner){
    const by=node('div',null,'owned-carrier');
    by.append(owner);
    if(equipped)by.append(node('span','Equipped','party-badge'));
    info.append(by);
  }
  if(p.inherited&&party.names.skills[p.inherited]){
    const inherited=node('div');
    inherited.append(node('span','Inherited '),skill(p.inherited));
    info.append(inherited);
  }
  if(party.potentials[p.potential]){
    const potential=node('div');
    potential.append(node('span','Hidden potential '),p.potential===16?skill(110):party.potentials[p.potential]);
    info.append(potential);
  }
  tile.append(info);
  return tile;
}
function personas(root,save,cast,skill){
  const carried=node('div',null,'owned-grid');
  for(const m of save.members){
    m.personas.forEach((p,i)=>{
      if(p)carried.append(personaTile(p,skill,memberLink(m,cast),m.equipped===i));
    });
  }
  const top=heading('With the party',carried.childElementCount);
  root.append(top,carried.childElementCount?carried:node('p','No one is carrying a Persona.','party-note'));
  if(!save.storedPersonas)return root.append(refresh());
  const room=node('div',null,'owned-grid');
  for(const p of save.storedPersonas)room.append(personaTile(p,skill));
  const storage=heading('Velvet Room',room.childElementCount+' / 16',link('Persona compendium','personas'));
  if(carried.childElementCount&&room.childElementCount){
    // On a phone, storage can be fifteen portraits below the tabs.
    const jump=node('button','In storage · '+room.childElementCount+' ↓','storage-jump');
    jump.type='button';
    const title=storage.querySelector('h2');
    title.tabIndex=-1;
    jump.addEventListener('click',()=>{
      title.focus({preventScroll:true});
      title.scrollIntoView({block:'start'});
    });
    top.append(jump);
  }
  root.append(storage,room.childElementCount?room:node('p','You have no Personas in storage.','party-note'));
}

function inventoryRow(id,count,wearers,cast){
  const [name,frame,href]=item(id);
  const row=node('div',null,'bag-row'),a=link(name,href);
  a.className='stock-item';
  a.style.setProperty('--frame',frame);
  row.append(a);
  if(count)row.append(node('strong','×'+number(count)));
  if(wearers.length){
    const by=node('small','Equipped by ');
    wearers.forEach((m,i)=>by.append(i?', ':'',memberLink(m,cast)));
    row.append(by);
  }
  return row;
}
function inventory(root,cast){
  const controls=node('div',null,'bag-controls'),search=node('input'),group=node('select');
  search.type='search';search.name='bag';search.autocomplete='off';
  search.placeholder='e.g. Medicine…';search.setAttribute('aria-label','Find an item');
  group.name='category';group.autocomplete='off';
  group.setAttribute('aria-label','Item category');
  group.add(new Option('All categories',''));
  for(const [name] of party.categories)group.add(new Option(name,name));
  const balance=node('div',null,'bag-balance'),results=node('div',null,'bag-results');
  const status=node('span',null,'sr-only');
  status.setAttribute('role','status');
  controls.append(search,group,status);
  let current;
  function showItems(){
    const save=current;
    if(!save?.inventory)return;
    const query=search.value.trim().toLowerCase();
    const sections=document.createDocumentFragment();
    for(const [title,ids] of party.categories){
      if(group.value&&group.value!==title)continue;
      const list=node('div',null,'bag-grid');
      for(const id of ids){
        const count=save.inventory[id];
        const worn=save.members.filter(m=>m.equipment.includes(id));
        if((count||worn.length)&&item(id)[0].toLowerCase().includes(query)){
          list.append(inventoryRow(id,count,worn,cast));
        }
      }
      if(list.childElementCount)sections.append(heading(title,list.childElementCount),list);
    }
    if(!sections.childElementCount)sections.append(node('p',query||group.value?'No items match these filters.':'Your inventory is empty.','party-note'));
    const count=sections.querySelectorAll('.bag-row').length;
    status.textContent=count?count+(count===1?' item':' items'):sections.textContent;
    results.replaceChildren(sections);
  }
  search.addEventListener('input',showItems);
  group.addEventListener('change',showItems);
  return save=>{
    current=save;
    if(!save?.inventory){
      results.replaceChildren();balance.replaceChildren();
      root.replaceChildren(...(save?[refresh()]:[]));
      return;
    }
    balance.replaceChildren(node('strong','¥'+number(save.money)),node('strong',number(save.coins)+' Coins'));
    if(!root.contains(controls))root.replaceChildren(balance,
      node('p','Quantities show how many you have in your bag. Equipped gear lists who’s using it.','party-note'),controls,results);
    showItems();
  };
}

export function setupCollections(page,cast,skill){
  const cards=page.querySelector('[data-hand]'),owned=page.querySelector('[data-owned]');
  const drawBag=inventory(page.querySelector('[data-bag]'),cast);
  return save=>{
    cards.replaceChildren();owned.replaceChildren();
    drawBag(save);
    if(save){
      hand(cards,save);
      personas(owned,save,cast,skill);
    }
  };
}
