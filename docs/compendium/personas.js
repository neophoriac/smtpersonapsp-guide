// Persona-specific list columns and cards. Profile recipes and demon fusion
// lists below use the same game data.
import {skillLink} from './skill-links.mjs';
import {setupCatalog,esc,fold,RESIST_RANK} from './catalog-list.mjs';
import {guide} from '../guide/guide-root.js';
import {fusionTools,recipeText} from './recipe-data.mjs';
export {fusionTools};

const pages=new WeakSet();
const number=n=>n.toLocaleString('en-US');
const fill=(text,values)=>text.replace(/\{(\w+)\}/g,(m,k)=>values[k]??m);
const STATS=['st','vi','dx','ag','lu','ma','md'];

let cached;
function readData(){
  if(cached)return cached;
  const source=guide?.querySelector('article[data-page=personas] .persona-data');
  cached=source?JSON.parse(source.textContent):null;
  return cached;
}

// Column definitions: the group they sit in, the value they sort by and the
// cell they draw. Affinity is a0..a8 in character order; resistances are
// r0..r27 in the data's physical+magic order.
function columnSet(data){
  const {copy}=data,C=copy.columns;
  const col=(key,group,kind,sort,cell,label=C[key])=>({key,group,kind,label,sort,cell});
  const text=v=>v?esc(v):'—';
  const subtypeName=p=>p.subtype?copy.subtypes[p.subtype]:copy.normalType;
  const cols=[
    col('arcana','basics','text',p=>p.arcanaId,p=>esc(p.arcana)),
    col('level','basics','num',p=>p.level,p=>p.level),
    col('sp','basics','num',p=>p.sp,p=>p.sp),
    col('type','basics','text',p=>copy.types[p.type],p=>esc(copy.types[p.type])),
    col('subtype','basics','text',subtypeName,p=>esc(subtypeName(p))),
    ...STATS.map(k=>col(k,'stats','num',p=>p[k],p=>number(p[k]))),
    ...STATS.map((k,i)=>col(k+'8','rank8','num',p=>p.r8[i],p=>number(p.r8[i]))),
  ];
  data.characters.forEach((c,i)=>cols.push({key:'a'+i,group:'affinity',kind:'affinity',label:copy.characters[c],
    sort:p=>p.affinity[i],code:p=>p.affinity[i]}));
  [...data.physical,...data.magic].forEach((name,i)=>cols.push({key:'r'+i,group:i<data.physical.length?'physical':'magic',
    kind:'resist',label:name,sort:p=>RESIST_RANK[p.resist[i]],code:p=>p.resist[i]}));
  cols.push(col('how','more','text',p=>p.ways.map(w=>copy.how[w]).join(', '),p=>esc(p.ways.map(w=>copy.how[w]).join(', '))));
  cols.push(col('totem','more','text',p=>p.totem?p.totem.name:'',p=>text(p.totem&&p.totem.name)));
  cols.push(col('returns','more','text',p=>p.returns,p=>esc(p.returns)));
  // A Persona whose one recipe passes no skill can't inherit at all, whatever its categories (P6-1).
  cols.push(col('refuses','more','text',p=>p.pairNoSkill?99:p.refuses.length,p=>p.pairNoSkill?esc(copy.noInherit):
    p.refuses.length?p.refuses.map(r=>esc(copy.refuses[r]).replace(/\b(Outoma|Liftoma|Estoma|Traesto|Eiha|Mudo|Alpha Blaster|Omega Cluster)\b/g,s=>skillLink(s,esc))).join(', '):esc(copy.none)));
  cols.push(col('skills','more','text',p=>p.skills.map(s=>s.name).join(' '),p=>p.skills.map(s=>skillLink(s.name,esc)).join(', ')));
  return new Map(cols.map(c=>[c.key,c]));
}

const DEFAULTS={
  table:['arcana','level','sp','st','vi','dx','ag','lu','ma','md','type','how'],
  resist:['arcana','level',...Array.from({length:28},(_,i)=>'r'+i)],
};

function personaCatalog(){
  const data=readData();
  const {copy}=data;
  const searchTerms=p=>[p.name,p.arcana,copy.types[p.type],p.subtype?copy.subtypes[p.subtype]:copy.normalType,p.returns,p.totem?.name,
    ...p.skills.map(s=>s.name),...p.ways.map(w=>copy.how[w]),...p.gems.flatMap(r=>r.names),
    ...p.affinity.flatMap((a,i)=>a?[copy.characters[data.characters[i]]]:[])];
  const image=(p,small)=>small?
    '<span class="persona-thumb"><img src="assets/personas/'+p.id+'-s.webp" width="64" height="96" alt="" loading="lazy" decoding="async"></span>':
    '<img src="assets/personas/'+p.id+'.webp" width="96" height="144" alt="" loading="lazy" decoding="async">';
  return {
    items:data.personas,orders:data.arcana,orderKey:'arcana',copy,columns:columnSet(data),defaults:DEFAULTS,searchTerms,image,
  };
}

export function setupPersonas(page,signal,observeSlot){
  setupCatalog(page,signal,observeSlot,personaCatalog);
}

const FIRST=40;
// Sort keys of the fusion lists. rows arrive in the default order (sortBy,
// ascending), and ties keep that order in either direction. Best chips sort
// first: same type, then mixed, then opposed; Like, Fit, Clash, then no skill.
// Rows that pass no skill stay last both ways.
const TYPE_RANK=[1,0,2],ORDER_RANK=[3,0,1,2];
function pairSorts(F){
  const skill=r=>{
    const k=r.order?[0,1].find(k=>r.skills[k]):undefined;
    return k===undefined?null:fold(F.skills[r.skills[k]].name);
  };
  return {
    cards:(x,y)=>x.a.level+x.b.level-(y.a.level+y.b.level)||x.a.level-y.a.level,
    card:(x,y)=>x.b.level-y.b.level,
    persona:(x,y)=>x.p.level-y.p.level,
    type:(x,y)=>TYPE_RANK[x.type]-TYPE_RANK[y.type],
    order:(x,y)=>ORDER_RANK[x.order]-ORDER_RANK[y.order],
    skill:{last:r=>skill(r)===null,compare:(x,y)=>skill(x).localeCompare(skill(y))},
  };
}
// One list of card pairs with its finder, count, sortable headings and Show all
// button (a Persona's recipes, or a demon card's fusions). rows carry
// {a,b,type,order,skills}: a and b are the two cards, skills the skill each card
// could pass on (0 for none). The headings sort only when there is more than one row.
function pairList(box,rows,{text,row,count:counts,sortBy},signal){
  const data=readData(),{copy}=data,T=copy.page;
  const input=box.querySelector('input'),count=box.querySelector('.demon-count'),body=box.querySelector('tbody');
  const empty=box.querySelector('.demon-empty'),more=box.querySelector('.persona-more');
  const heads=[...box.querySelectorAll('th[data-sort-key]')],sorts=pairSorts(data.fusion);
  const sort={key:sortBy,desc:false};
  let open=false;
  function ordered(list){
    if(sort.key===sortBy&&!sort.desc)return list;
    const by=sorts[sort.key],dir=sort.desc?-1:1;
    if(typeof by==='function')return [...list].sort((x,y)=>dir*by(x,y));
    return [...list].sort((x,y)=>by.last(x)-by.last(y)||(by.last(x)?0:dir*by.compare(x,y)));
  }
  function mark(){
    for(const th of heads){
      if(th.dataset.sortKey===sort.key)th.setAttribute('aria-sort',sort.desc?'descending':'ascending');
      else th.removeAttribute('aria-sort');
    }
  }
  function draw(){
    const words=fold(input.value.trim()).split(/\s+/).filter(Boolean);
    const list=ordered(rows.filter(r=>words.every(w=>fold(text(r)).includes(w))));
    const shown=open||words.length?list:list.slice(0,FIRST);
    body.innerHTML=shown.map(row).join('');
    empty.hidden=list.length>0;
    count.textContent=list.length===1&&shown.length===1?counts.one:fill(counts.many,{shown:shown.length,count:list.length});
    more.hidden=shown.length===list.length;
    more.textContent=fill(T.recipesMore,{count:list.length});
  }
  input.addEventListener('input',event=>{
    if(input.dataset.recipeSearch){
      delete input.dataset.recipeSearch;
      if(event.isTrusted)pageTab();
    }
    draw();
  },{signal});
  function pageTab(){
    box.closest('article').dispatchEvent(new CustomEvent('page-tab',{bubbles:true,detail:{key:'fusion'}}));
  }
  more.addEventListener('click',()=>{open=true;draw();body.querySelector('tr:nth-child('+(FIRST+1)+') a')?.focus();},{signal});
  if(rows.length>1){
    for(const th of heads){
      const button=document.createElement('button');
      button.type='button';
      button.append(...th.childNodes);
      th.append(button);
    }
    mark();
    box.querySelector('thead').addEventListener('click',event=>{
      const th=event.target.closest('th[data-sort-key]');
      if(!th||!event.target.closest('button'))return;
      const key=th.dataset.sortKey;
      sort.desc=sort.key===key?!sort.desc:false;
      sort.key=key;
      mark();draw();
    },{signal});
  }
  draw();
}
// The cells both lists share: a card, the type and order chips, and the skill
// that can pass on. Card A is the first card picked and card B the second
// (0xE931C). Like and clashing orders pass card B's skill, fitting orders card A's.
function pairCells(data){
  const {copy}=data,T=copy.page,F=data.fusion;
  const none='<span class="persona-none">'+esc(T.noSkill)+'</span>';
  return {
    card:c=>'<a href="#demons/'+c.slug+'">'+esc(c.name)+'</a> <small>'+esc(c.race)+' · '+esc(copy.labels.level.replace('{level}',c.level))+'</small>',
    persona:p=>'<a href="#personas/'+p.slug+'">'+esc(p.name)+'</a> <small>'+esc(p.arcana)+' · '+esc(copy.labels.level.replace('{level}',p.level))+'</small>',
    type:r=>'<span class="persona-type">'+data.marks[r.type][r.order]+'<span>'+esc(T.typeLabels[r.type])+'</span></span>',
    order:r=>esc(T.orderLabels[r.order]),
    skills(r){
      if(!r.order)return none;
      const when=r.order===2?T.pickFirst:T.pickSecond;
      const parts=[0,1].filter(k=>r.skills[k]).map(k=>fill(esc(T.fromCard),{skill:skillLink(F.skills[r.skills[k]].name,esc),card:esc((k?r.b:r.a).name),when:esc(when)}));
      return parts.length?parts.join('<br>'):none;
    },
  };
}
// Fills the recipe list of one Persona page, once per page.
export function setupPersonaPage(page,signal){
  if(pages.has(page))return;
  const box=page.querySelector('[data-persona-recipes]');
  const data=readData();
  if(!box||!data)return;
  pages.add(page);
  const T=data.copy.page,tools=fusionTools(data),cell=pairCells(data);
  const p=tools.byId.get(Number(box.dataset.personaRecipes));
  const withGems=r=>r.gems?'<br><small class="persona-gem">'+esc(fill(T.withGems,{gems:r.gems.length>1?r.gems.slice(0,-1).join(', ')+T.gemOr+r.gems.at(-1):r.gems[0]}))+'</small>':'';
  pairList(box,tools.recipes(p),{
    text:r=>recipeText(r,data),
    row:r=>'<tr><td class="persona-pair">'+cell.card(r.a)+'<br>'+cell.card(r.b)+withGems(r)+'</td>'+
      '<td>'+cell.type(r)+'</td><td>'+cell.order(r)+'</td><td>'+cell.skills(r)+'</td></tr>',
    count:{one:T.recipesOne,many:T.recipesCount},sortBy:'cards',
  },signal);
  signal.addEventListener('abort',()=>pages.delete(page),{once:true});
}
// Fills the Fusion list of one demon page: its spell card with every other card.
export function setupDemonFusion(page,signal){
  if(pages.has(page))return;
  const box=page.querySelector('[data-demon-fusion]');
  const data=readData();
  if(!box||!data)return;
  pages.add(page);
  const T=data.copy.page,tools=fusionTools(data),cell=pairCells(data);
  const own=data.fusion.cards.find(c=>c.id===Number(box.dataset.demonFusion));
  pairList(box,tools.fusions(own),{
    text:r=>r.b.name+' '+r.b.race+' '+r.p.name+' '+r.p.arcana,
    row:r=>'<tr><td class="persona-pair">'+cell.card(r.b)+'</td><td class="persona-pair">'+cell.persona(r.p)+'</td>'+
      '<td>'+cell.type(r)+'</td><td>'+cell.order(r)+'</td><td>'+cell.skills(r)+'</td></tr>',
    count:{one:T.fusionsOne,many:T.fusionsCount},sortBy:'persona',
  },signal);
  signal.addEventListener('abort',()=>pages.delete(page),{once:true});
}
