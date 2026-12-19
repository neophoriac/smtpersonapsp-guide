// The Demons list page (#demons). demons.cjs ships the toolbar, an empty list
// and the rows as JSON. This module owns the list's state (view, sort,
// direction and each view's columns, kept in localStorage; the filter and
// race last as long as the page) and draws the chosen view from it.
// Every demon links to its own #demons/<slug> page, which is static HTML.
import {skillLink} from './skill-links.mjs';
import {catalogProgress} from './compendium.mjs';
const KEY='persona:ulus10432:demons:v1';
const lists=new WeakMap();
const fold=s=>s.normalize('NFKD').replace(/\p{M}/gu,'').replace(/[‘’]/g,"'").toLowerCase();
const esc=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const number=n=>n.toLocaleString('en-US');
const RATES=[25,13,6.6,1.2,100];
// Damage taken, most protective first: absorb, reflect, null, then the multipliers.
const RESIST_RANK=[0,.25,.5,.75,1,1.25,1.5,1.75,2,2.5,-1,-2,-3,-4,-5,-6];
const resistClass=code=>code===4?'normal':code===0?'null':code<4?'resist':code<10?'weak':code<13?'reflect':'absorb';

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

// Resistances view: fixed widths (rem) for every other column; the resistance
// columns share what is left equally, never under MIN_RESIST, so the whole
// matrix fits a 1440px window with the sidebar open, beside a classic
// scrollbar up to 17px, whichever sort is chosen.
const WIDTHS={race:4.25,level:2.5,gender:4.5,traits:9,type:5,subtype:5.5,attack:5.5,card:4,hp:3.25,sp:3.25,st:2.75,vi:2.75,dx:2.75,ag:2.75,
  lu:2.75,ma:3.25,md:3.25,exp:4.5,pexp:5.5,yen:4.5,drop:7.5,chance:3.75,skills:14,places:14};
// 21.5px holds the widest label in use (Ab½, 21px). The spacer holds the slanted
// last header with its sort arrow (Almighty, 37px).
const NAME_WIDTH=9,MIN_RESIST=1.34375,PAD_WIDTH=2.375;

const DEFAULTS={
  table:['race','level','hp','sp','st','vi','dx','ag','lu','ma','md','type','drop'],
  resist:['race','level',...Array.from({length:28},(_,i)=>'r'+i)],
};

function loadPrefs(columns){
  let saved={};
  try{saved=JSON.parse(localStorage.getItem(KEY))||{};}catch{}
  const keep=list=>Array.isArray(list)?list.filter(k=>columns.has(k)):undefined;
  return {
    view:['table','resist','lineup'].includes(saved.view)?saved.view:'table',
    sort:saved.sort==='race'||saved.sort==='name'||columns.has(saved.sort)?saved.sort:'race',
    desc:saved.desc===true,
    columns:{table:keep(saved.columns?.table)||[...DEFAULTS.table],resist:keep(saved.columns?.resist)||[...DEFAULTS.resist]},
  };
}

export function setupDemons(page,signal,observeSlot){
  if(lists.has(page))return;
  const progress=catalogProgress(page,true);
  const source=page.querySelector('.demon-data');
  const data=JSON.parse(source.textContent);
  const {copy}=data,L=copy.labels;
  const columns=columnSet(data);
  const prefs=loadPrefs(columns);
  const save=()=>{try{localStorage.setItem(KEY,JSON.stringify(prefs));}catch{}};
  const el={
    input:page.querySelector('.demon-filter input'),race:page.querySelector('[data-demon-race]'),
    sort:page.querySelector('[data-demon-sort]'),direction:page.querySelector('[data-demon-direction]'),
    views:page.querySelector('.demon-views'),picker:page.querySelector('[data-demon-columns]'),
    list:page.querySelector('[data-demon-list]'),empty:page.querySelector('.demon-empty'),
    count:page.querySelector('.demon-count'),
  };
  const toggle=el.picker.querySelector('button'),panel=el.picker.querySelector('.demon-column-panel');
  const baseSorts=Array.from(el.sort.options,o=>o.value);
  const search=new Map(data.demons.map(d=>[d,fold([d.name,d.race,d.gender,...d.traits,d.type?copy.types[d.type]:copy.normalType,d.subtype?copy.subtypes[d.subtype]:copy.normalType,d.attack,d.drop,
    ...d.skills,...d.places.flatMap(([name,route,when])=>[name,copy.routes[route],when])].filter(Boolean).join(' '))]));
  const order=new Map(data.demons.map((d,i)=>[d,i])); // race, then level

  function rows(){
    const words=fold(el.input.value.trim()).split(/\s+/).filter(Boolean);
    const race=el.race.value;
    const list=data.demons.filter(d=>progress.matches(d.id)&&(!race||d.race===race)&&words.every(w=>search.get(d).includes(w)));
    const dir=prefs.desc?-1:1;
    if(prefs.sort==='race')return prefs.desc?list.reverse():list;
    const get=prefs.sort==='name'?d=>fold(d.name):columns.get(prefs.sort).sort;
    return list.sort((a,b)=>{
      const x=get(a),y=get(b);
      const c=typeof x==='number'&&typeof y==='number'?x-y:String(x).localeCompare(String(y));
      return c*dir||order.get(a)-order.get(b);
    });
  }
  // Grouped by race only in race order; a race heading makes the Race column redundant.
  const grouped=()=>prefs.sort==='race';
  const visible=()=>prefs.columns[prefs.view].map(k=>columns.get(k)).filter(c=>c&&!(grouped()&&c.key==='race'));

  function header(c){
    const sorted=prefs.sort===(c?c.key:'name');
    const label=c?c.label:copy.columns.name;
    const cls=c?(c.kind==='text'?'':' class="'+(c.kind==='resist'?'r-head':'num')+'"'):' class="c-name"';
    return '<th scope="col"'+cls+(sorted?' aria-sort="'+(prefs.desc?'descending':'ascending')+'"':'')+'>'+
      '<button type="button" data-sort="'+(c?c.key:'name')+'"><span>'+esc(label)+'</span></button></th>';
  }
  function cell(c,d){
    if(c.kind==='resist'){
      const code=c.code(d),[short,,long]=copy.resist[code];
      return '<td class="r r-'+resistClass(code)+'" data-tip="'+esc(long)+'">'+
        (code===4?'<span aria-hidden="true">—</span><span class="sr-only">'+esc(long)+'</span>':esc(short))+'</td>';
    }
    return '<td'+(c.kind==='num'?' class="num"':'')+'>'+c.cell(d)+'</td>';
  }
  // Whole-step scales keep the pixel art crisp; table thumbnails only shrink to fit.
  const art=(d,box)=>{const k=box?Math.max(1,Math.min(2,Math.floor(box/Math.max(...d.sprite)))):1;
    return '<img src="assets/demons/'+d.id+'.png" width="'+d.sprite[0]*k+'" height="'+d.sprite[1]*k+'" alt="" loading="lazy" decoding="async">';};
  function table(list){
    const cols=visible();
    // A spacer column after a last resistance column holds its slanted header.
    const pad=cols.at(-1)?.kind==='resist';
    let open='<table class="demon-table">';
    if(prefs.view==='resist'){
      const min=cols.reduce((sum,c)=>sum+(c.kind==='resist'?MIN_RESIST:WIDTHS[c.key]),NAME_WIDTH+(pad?PAD_WIDTH:0));
      open='<table class="demon-table demon-matrix" style="min-width:'+min+'rem"><colgroup><col style="width:'+NAME_WIDTH+'rem">'+
        cols.map(c=>c.kind==='resist'?'<col>':'<col style="width:'+WIDTHS[c.key]+'rem">').join('')+
        (pad?'<col style="width:'+PAD_WIDTH+'rem">':'')+'</colgroup>';
    }
    const spacer=tag=>pad?'<'+tag+' class="r-pad" aria-hidden="true"></'+tag+'>':'';
    return '<div class="demon-scroll">'+open+'<thead><tr>'+header(null)+cols.map(header).join('')+spacer('th')+'</tr></thead><tbody>'+
      list.map(d=>'<tr><th scope="row" class="c-name"><a href="#demons/'+d.slug+'"><span class="demon-thumb">'+art(d)+'</span>'+
        '<span>'+esc(d.name)+progress.marks(d.id)+'</span></a></th>'+cols.map(c=>cell(c,d)).join('')+spacer('td')+'</tr>').join('')+'</tbody></table></div>';
  }
  // Native-size sprites stand on one baseline, as in the race lineup preview.
  function lineup(list){
    const extra=prefs.sort!=='race'&&prefs.sort!=='name'&&prefs.sort!=='level'?columns.get(prefs.sort):null;
    return '<ul class="demon-lineup">'+list.map(d=>'<li style="--w:'+d.sprite[0]+'px"><a href="#demons/'+d.slug+'">'+art(d)+
      '<span class="demon-lineup-name">'+esc(d.name)+'</span>'+
      '<span class="demon-lineup-meta">'+esc(L.level.replace('{level}',d.level))+'</span>'+progress.marks(d.id)+
      (extra?'<span class="demon-lineup-meta">'+esc(extra.label)+' '+(extra.kind==='resist'?esc(copy.resist[extra.code(d)][0]):extra.cell(d))+'</span>':'')+
      '</a></li>').join('')+'</ul>';
  }
  const members=n=>(n===1?L.member:L.members).replace('{count}',n);

  function draw(){
    const list=rows();
    const body=prefs.view==='lineup'?lineup:table;
    if(grouped()){
      const races=prefs.desc?[...data.races].reverse():data.races;
      el.list.innerHTML=races.map(race=>{
        const group=list.filter(d=>d.race===race);
        return group.length?'<section class="demon-group"><h2>'+esc(race)+' <span class="demon-group-count">'+
          esc(members(group.length))+'</span></h2>'+body(group)+'</section>':'';
      }).join('');
    }else el.list.innerHTML=list.length?'<section class="demon-group">'+body(list)+'</section>':'';
    el.list.dataset.view=prefs.view;
    el.empty.hidden=list.length>0;
    el.count.textContent=list.length+' / '+data.demons.length;
  }

  function syncControls(){
    if(!baseSorts.includes(prefs.sort)&&!el.sort.querySelector('[data-extra]')){
      el.sort.insertAdjacentHTML('beforeend','<option data-extra></option>');
    }
    const extra=el.sort.querySelector('[data-extra]');
    if(extra){
      if(baseSorts.includes(prefs.sort))extra.remove();
      else{extra.value=prefs.sort;extra.textContent=columns.get(prefs.sort).label;}
    }
    el.sort.value=prefs.sort;
    const label=prefs.desc?L.descending:L.ascending;
    el.direction.setAttribute('aria-label',label);
    el.direction.dataset.tip=label;
    el.direction.classList.toggle('is-up',!prefs.desc);
    for(const radio of el.views.querySelectorAll('input'))radio.checked=radio.value===prefs.view;
    // Columns apply to the table views only.
    el.picker.hidden=prefs.view==='lineup';
    if(el.picker.hidden)closePanel(false);
    else if(!panel.hidden)fillPanel();
  }

  const same=(a,b)=>a.length===b.length&&a.every((k,i)=>k===b[i]);
  function fillPanel(){
    const chosen=new Set(prefs.columns[prefs.view]);
    const groups=Object.entries(copy.groups).map(([group,title])=>{
      const items=[...columns.values()].filter(c=>c.group===group);
      return '<fieldset><legend>'+esc(title)+'</legend>'+items.map(c=>
        '<label><input type="checkbox" value="'+c.key+'"'+(chosen.has(c.key)?' checked':'')+'><span>'+esc(c.label)+'</span></label>').join('')+
        '</fieldset>';
    }).join('');
    panel.innerHTML='<div class="demon-panel-head"><strong>'+esc(L.columnsTitle)+'</strong>'+
      '<button type="button" data-reset hidden>'+esc(L.reset)+'</button>'+
      '<button type="button" data-close aria-label="'+esc(L.close)+'"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>'+
      '<div class="demon-panel-groups">'+groups+'</div>';
    showReset();
  }
  // Reset shows only when the view's columns differ from its defaults.
  function showReset(){
    panel.querySelector('[data-reset]').hidden=same(prefs.columns[prefs.view],DEFAULTS[prefs.view]);
  }
  function openPanel(){
    fillPanel();
    panel.hidden=false;
    toggle.setAttribute('aria-expanded','true');
    panel.querySelector('input')?.focus();
  }
  function closePanel(focus=true){
    if(panel.hidden)return;
    panel.hidden=true;
    toggle.setAttribute('aria-expanded','false');
    if(focus)toggle.focus();
  }

  function setSort(key,desc){
    prefs.sort=key;
    prefs.desc=desc;
    save();syncControls();draw();
  }
  el.input.addEventListener('input',draw,{signal});
  el.race.addEventListener('change',draw,{signal});
  el.sort.addEventListener('change',()=>{
    const c=columns.get(el.sort.value);
    setSort(el.sort.value,c?c.kind!=='text':false);
  },{signal});
  el.direction.addEventListener('click',()=>setSort(prefs.sort,!prefs.desc),{signal});
  el.views.addEventListener('change',event=>{
    prefs.view=event.target.value;
    save();syncControls();draw();
  },{signal});
  el.list.addEventListener('click',event=>{
    const button=event.target.closest('[data-sort]');
    if(!button)return;
    const key=button.dataset.sort,c=columns.get(key);
    const desc=prefs.sort===key?!prefs.desc:c?c.kind!=='text':false;
    setSort(key,desc);
    el.list.querySelector('[data-sort="'+key+'"]')?.focus();
  },{signal});
  toggle.addEventListener('click',()=>panel.hidden?openPanel():closePanel(),{signal});
  panel.addEventListener('change',event=>{
    const box=event.target.closest('input[type=checkbox]');
    if(!box)return;
    // Keep the order of the definitions, whatever order the boxes were ticked in.
    const chosen=new Set(prefs.columns[prefs.view]);
    if(box.checked)chosen.add(box.value);else chosen.delete(box.value);
    prefs.columns[prefs.view]=[...columns.keys()].filter(k=>chosen.has(k));
    save();draw();showReset();
  },{signal});
  panel.addEventListener('click',event=>{
    if(event.target.closest('[data-close]'))return closePanel();
    if(event.target.closest('[data-reset]')){
      prefs.columns[prefs.view]=[...DEFAULTS[prefs.view]];
      save();draw();
      const chosen=new Set(prefs.columns[prefs.view]);
      for(const box of panel.querySelectorAll('input[type=checkbox]'))box.checked=chosen.has(box.value);
      showReset();
      // Reset hides itself, so focus moves to the first box.
      panel.querySelector('input')?.focus();
    }
  },{signal});
  el.picker.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&!panel.hidden){event.stopPropagation();closePanel();}
  },{signal});

  lists.set(page,{draw});
  signal.addEventListener('abort',()=>lists.delete(page),{once:true});
  syncControls();
  progress.start(draw,observeSlot,signal);
}
