// Demon-specific columns, filters and pixel art for #demons.
import {skillLink} from './skill-links.mjs';
import {setupCatalog,esc,RESIST_RANK} from './catalog-list.mjs';
const number=n=>n.toLocaleString('en-US');
const RATES=[25,13,6.6,1.2,100];

// Column definitions: the group they sit in, the value they sort by and the
// cell they draw. Resistances are r0..r27 in the data's physical+magic order.
function columnSet(data){
  const {copy}=data,C=copy.columns;
  const col=(key,group,kind,sort,cell)=>({key,group,kind,label:C[key],sort,cell});
  const text=v=>v?esc(v):'—';
  const typeName=d=>d.type?copy.types[d.type]:copy.normalType;
  const subtypeName=d=>d.subtype?copy.subtypes[d.subtype]:copy.normalType;
  const cols=[
    col('race','basics','text',d=>d.raceId,d=>esc(d.race)),
    col('level','basics','num',d=>d.level,d=>d.level),
    col('gender','basics','text',d=>d.gender||'',d=>text(d.gender)),
    col('traits','basics','text',d=>d.traits.join(' '),d=>text(d.traits.join(', '))),
    col('type','basics','text',typeName,d=>esc(typeName(d))),
    col('subtype','basics','text',subtypeName,d=>esc(subtypeName(d))),
    col('attack','basics','text',d=>d.attack,d=>esc(d.attack)),
    col('card','basics','text',d=>d.card?0:1,d=>esc(d.card?copy.yes:copy.no)),
    ...['hp','sp','st','vi','dx','ag','lu','ma','md'].map(k=>col(k,'stats','num',d=>d[k],d=>number(d[k]))),
    col('exp','rewards','num',d=>d.exp,d=>number(d.exp)),
    col('pexp','rewards','num',d=>d.pexp,d=>number(d.pexp)),
    col('yen','rewards','num',d=>d.yen,d=>'¥'+number(d.yen)),
    col('drop','rewards','text',d=>d.drop,d=>esc(d.drop)),
    col('chance','rewards','num',d=>RATES[d.tier],d=>'<span data-tip="'+esc(copy.drops[d.tier])+'">'+esc(copy.dropRates[d.tier])+'</span>'),
  ];
  [...data.physical,...data.magic].forEach((name,i)=>cols.push({key:'r'+i,group:i<data.physical.length?'physical':'magic',
    kind:'resist',label:name,sort:d=>RESIST_RANK[d.resist[i]],code:d=>d.resist[i]}));
  cols.push(col('skills','more','text',d=>d.skills.join(' '),d=>d.skills.map(s=>skillLink(s,esc)).join(', ')));
  // A place with a time limit or a rare entry carries its short note: Mikage Ruins (rare). The same street
  // entry on two routes shows once, so the column sorts by the entries it shows.
  const shown=d=>[...new Set(d.places.map(([name,,when])=>when?name+' ('+when+')':name))];
  cols.push(col('places','more','text',d=>shown(d).length,d=>esc(shown(d).join(', '))));
  return new Map(cols.map(c=>[c.key,c]));
}

const DEFAULTS={
  table:['race','level','hp','sp','st','vi','dx','ag','lu','ma','md','type','drop'],
  resist:['race','level',...Array.from({length:28},(_,i)=>'r'+i)],
};

function demonCatalog(page){
  const data=JSON.parse(page.querySelector('.demon-data').textContent);
  const {copy}=data;
  const searchTerms=d=>[d.name,d.race,d.gender,...d.traits,d.type?copy.types[d.type]:copy.normalType,d.subtype?copy.subtypes[d.subtype]:copy.normalType,d.attack,d.drop,
    ...d.skills,...d.places.flatMap(([name,route,when])=>[name,copy.routes[route],when])];
  function image(d,small){
    const sprite='<img src="assets/demons/'+d.id+'.png" width="'+d.sprite[0]+'" height="'+d.sprite[1]+'" alt="" loading="lazy" decoding="async">';
    return small?'<span class="demon-thumb">'+sprite+'</span>':sprite;
  }
  return {
    items:data.demons,orders:data.races,orderKey:'race',copy,columns:columnSet(data),defaults:DEFAULTS,searchTerms,image,
  };
}

export function setupDemons(page,signal,observeSlot){
  setupCatalog(page,signal,observeSlot,demonCatalog);
}
