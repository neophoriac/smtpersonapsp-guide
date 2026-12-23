// Both compendiums use the same column preferences, grouped tables and lineup.
// Each page supplies its own game data, searchable terms and artwork.
import {catalogProgress} from './compendium.mjs';

const lists=new WeakSet();
export const fold=s=>s.normalize('NFKD').replace(/\p{M}/gu,'').replace(/[‘’]/g,"'").toLowerCase();
export const esc=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
// Damage taken, most protective first: absorb, reflect, null, then the multipliers.
export const RESIST_RANK=[0,.25,.5,.75,1,1.25,1.5,1.75,2,2.5,-1,-2,-3,-4,-5,-6];
const resistClass=code=>code===4?'normal':code===0?'null':code<4?'resist':code<10?'weak':code<13?'reflect':'absorb';

function loadPrefs(key,columns,defaults,orderKey){
  let saved={};
  try{saved=JSON.parse(localStorage.getItem(key))||{};}catch{}
  function keep(view){
    const list=saved.columns?.[view];
    if(!Array.isArray(list))return [...defaults[view]];
    // Older Persona defaults omitted Order in Resistances. Keep custom selections.
    if(!saved.orderColumn&&view==='resist'&&orderKey==='arcana'&&list.length===defaults.resist.length-1&&
      list.every((k,i)=>k===defaults.resist[i+1]))return [...defaults.resist];
    const valid=[...new Set(list.filter(k=>columns.has(k)))];
    return list.length&&!valid.length?[...defaults[view]]:valid;
  }
  return {
    orderColumn:true,
    view:['table','resist','lineup'].includes(saved.view)?saved.view:'table',
    sort:saved.sort==='name'||columns.has(saved.sort)?saved.sort:orderKey,
    desc:saved.desc===true,
    columns:{table:keep('table'),resist:keep('resist')},
  };
}

export function setupCatalog(page,signal,observeSlot,createCatalog){
  if(lists.has(page))return;
  const {items,orders,orderKey,copy,columns,defaults,searchTerms,image}=createCatalog(page);
  const route=page.dataset.page,demons=route==='demons',L=copy.labels;
  const key='persona:ulus10432:'+route+':v1';
  const progress=catalogProgress(page,demons);
  const prefs=loadPrefs(key,columns,defaults,orderKey);
  const save=()=>{try{localStorage.setItem(key,JSON.stringify(prefs));}catch{}};
  const el={
    input:page.querySelector('.demon-filter input'),order:page.querySelector('[data-demon-race],[data-persona-arcana]'),
    sort:page.querySelector('.demon-sort select'),direction:page.querySelector('.demon-direction'),
    views:page.querySelector('.demon-views'),picker:page.querySelector('.demon-columns'),
    list:page.querySelector('.demon-list'),empty:page.querySelector('.demon-empty'),
    count:page.querySelector('.demon-count'),
  };
  const toggle=el.picker.querySelector('button'),panel=el.picker.querySelector('.demon-column-panel');
  const baseSorts=Array.from(el.sort.options,o=>o.value);
  const search=new Map(items.map(item=>[item,fold(searchTerms(item).filter(Boolean).join(' '))]));
  const order=new Map(items.map((item,i)=>[item,i])); // game Order, then level

  // The key exposes the same explanations as the hover tips, including
  // affinities and item drops, without making every table cell a tab stop.
  const legend=document.createElement('details');
  legend.className='catalog-key';
  const definitions=entries=>'<dl>'+entries.map(([short,,long])=>
    '<div><dt>'+esc(short)+'</dt><dd>'+esc(long)+'</dd></div>').join('')+'</dl>';
  const other=demons?copy.drops.map((label,i)=>[copy.dropRates[i],null,label]):copy.affinity;
  legend.innerHTML='<summary>Resistance and '+(demons?'drop rate':'affinity')+' key</summary>'+
    definitions(copy.resist)+definitions(other);
  el.list.before(legend);

  function rows(){
    const list=[...items];
    const dir=prefs.desc?-1:1;
    if(prefs.sort===orderKey)return prefs.desc?list.reverse():list;
    const get=prefs.sort==='name'?item=>fold(item.name):columns.get(prefs.sort).sort;
    return list.sort((a,b)=>{
      const x=get(a),y=get(b);
      const c=typeof x==='number'&&typeof y==='number'?x-y:String(x).localeCompare(String(y));
      return c*dir||order.get(a)-order.get(b);
    });
  }

  function header(c){
    const sorted=prefs.sort===(c?c.key:'name');
    const label=c?c.label:copy.columns.name;
    const kind=!c?'c-name':c.key===orderKey?'c-order':({resist:'r-head',affinity:'aff',num:'num'}[c.kind]||'');
    const cls=kind?' class="'+kind+'"':'';
    return '<th scope="col"'+cls+(sorted?' aria-sort="'+(prefs.desc?'descending':'ascending')+'"':'')+'>'+
      '<button type="button" data-sort="'+(c?c.key:'name')+'"><span>'+esc(label)+'</span></button></th>';
  }
  function cell(c,p){
    if(c.kind==='resist'){
      const code=c.code(p),[short,,long]=copy.resist[code];
      return '<td class="r r-'+resistClass(code)+'" data-tip="'+esc(long)+'">'+
        (code===4?'<span aria-hidden="true">—</span><span class="sr-only">'+esc(long)+'</span>':esc(short))+'</td>';
    }
    if(c.kind==='affinity'){
      const a=c.code(p),[short,,long]=copy.affinity[a];
      return '<td class="aff a'+a+'" data-tip="'+esc(long)+'">'+esc(short)+'</td>';
    }
    // The longer text columns wrap, so the table keeps to the Guide's width.
    const wrap=c.group==='more'||c.key==='traits'||c.key==='drop';
    const cls=c.kind==='num'?'num':wrap?(c.key==='drop'?'c-wrap c-drop':'c-wrap'):'';
    return '<td'+(cls?' class="'+cls+'"':'')+'>'+c.cell(p)+'</td>';
  }
  const href=item=>route+'/'+item.slug+'/';
  function table(list){
    // Group headings help navigation. They never override a checked column.
    const cols=prefs.columns[prefs.view].map(k=>columns.get(k));
    const lastResistance=cols.findLastIndex(c=>c.kind==='resist');
    // Keep room for the last diagonal label even when more columns follow it.
    const cells=(tag,render)=>cols.map((c,i)=>render(c)+(i===lastResistance?
      '<'+tag+' class="r-pad'+(c.label.length>8?' r-pad-wide':'')+'" aria-hidden="true"></'+tag+'>':'')).join('');
    const classes='demon-table'+(prefs.view==='resist'?' demon-matrix':'')+(demons?'':' persona-table');
    return '<div class="demon-scroll"><table class="'+classes+'"><thead><tr>'+header(null)+cells('th',header)+'</tr></thead><tbody>'+
      list.map(item=>'<tr><th scope="row" class="c-name"><a href="'+href(item)+'">'+image(item,true)+
        '<span>'+esc(item.name)+progress.marks(item.id)+'</span></a></th>'+cells('td',c=>cell(c,item))+'</tr>').join('')+'</tbody></table></div>';
  }

  function lineup(list){
    const extra=prefs.sort!==orderKey&&prefs.sort!=='name'&&prefs.sort!=='level'?columns.get(prefs.sort):null;
    const value=item=>extra.code?esc(copy[extra.kind][extra.code(item)][0]):extra.cell(item);
    // Skill links must be siblings of the profile link, never nested inside it.
    return '<ul class="demon-lineup'+(demons?'':' persona-lineup')+'" data-detail="'+(extra?.key||'')+'">'+list.map(item=>
      '<li'+(demons?' style="--w:'+item.sprite[0]+'px"':'')+'><a href="'+href(item)+'">'+image(item,false)+
      '<span class="demon-lineup-name">'+esc(item.name)+'</span>'+
      '<span class="demon-lineup-meta">'+(prefs.sort===orderKey?'':esc(item[orderKey])+' · ')+
      esc(L.level.replace('{level}',item.level))+'</span>'+progress.marks(item.id)+'</a>'+
      (extra?'<span class="demon-lineup-meta">'+esc(extra.label)+' '+value(item)+'</span>':'')+
      '</li>').join('')+'</ul>';
  }
  const members=n=>(n===1?L.member:L.members).replace('{count}',n);

  // Retain the native table and row nodes while the reader types. A new
  // sort, column set, view or save invalidates the rendered cells.
  let sections=[];
  function draw(){
    const list=rows(),grouped=prefs.sort===orderKey;
    const body=prefs.view==='lineup'?lineup:table;
    const names=grouped?(prefs.desc?[...orders].reverse():orders):[null];
    sections=names.map(name=>{
      const group=grouped?list.filter(item=>item[orderKey]===name):list;
      const section=document.createElement('section');
      section.className='demon-group';
      section.innerHTML=(grouped?'<h2>'+esc(name)+' <span class="demon-group-count"></span></h2>':'')+body(group);
      const parent=section.querySelector('tbody,.demon-lineup');
      const nodes=Array.from(parent.children,(row,i)=>({row,item:group[i]}));
      return {section,parent,nodes,count:section.querySelector('.demon-group-count')};
    });
    el.list.dataset.view=prefs.view;
    filter();
  }
  function filter(){
    const words=fold(el.input.value.trim()).split(/\s+/).filter(Boolean);
    const selected=el.order.value,visible=[];
    let total=0;
    for(const {section,parent,nodes,count} of sections){
      const matches=nodes.filter(({item})=>progress.matches(item.id)&&(!selected||item[orderKey]===selected)&&
        words.every(w=>search.get(item).includes(w)));
      if(!matches.length)continue;
      if(count)count.textContent=members(matches.length);
      if(parent.childElementCount!==matches.length||matches.some(({row},i)=>row!==parent.children[i]))
        parent.replaceChildren(...matches.map(match=>match.row));
      visible.push(section);
      total+=matches.length;
    }
    if(visible.length!==el.list.childElementCount||visible.some((node,i)=>el.list.children[i]!==node))
      el.list.replaceChildren(...visible);
    el.empty.hidden=total>0;
    el.count.textContent=total+' / '+items.length;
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
    // The arrow shows the current order. Its action switches to the other one.
    const label=prefs.desc?L.ascending:L.descending;
    el.direction.setAttribute('aria-label',label);
    el.direction.dataset.tip=label;
    el.direction.classList.toggle('is-up',!prefs.desc);
    for(const radio of el.views.querySelectorAll('input'))radio.checked=radio.value===prefs.view;
    // Columns apply to the table views only.
    el.picker.hidden=prefs.view==='lineup';
    if(el.picker.hidden)closePanel(false);
    else if(!panel.hidden)fillPanel();
  }

  const same=(a,b)=>a.length===b.length&&a.every(k=>b.includes(k));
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
    panel.querySelector('[data-reset]').hidden=same(prefs.columns[prefs.view],defaults[prefs.view]);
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
  // Text columns sort A to Z first; numbers, affinity and resistances start from the top.
  const startsDescending=c=>c?c.kind!=='text':false;
  el.input.addEventListener('input',filter,{signal});
  el.order.addEventListener('change',filter,{signal});
  el.sort.addEventListener('change',()=>setSort(el.sort.value,startsDescending(columns.get(el.sort.value))),{signal});
  el.direction.addEventListener('click',()=>setSort(prefs.sort,!prefs.desc),{signal});
  el.views.addEventListener('change',event=>{
    prefs.view=event.target.value;
    save();syncControls();draw();
  },{signal});
  // Browsers sometimes consider a partly visible heading, or one under the
  // sticky name column, in view. Reveal its whole label on keyboard navigation.
  el.list.addEventListener('focusin',event=>{
    const target=event.target;
    const scroller=target.closest('.demon-scroll');
    if(!scroller||target.closest('.c-name')||scroller.scrollWidth<=scroller.clientWidth)return;
    const name=scroller.querySelector('.c-name');
    const box=scroller.getBoundingClientRect(),r=target.getBoundingClientRect();
    const left=getComputedStyle(name).position==='sticky'?name.getBoundingClientRect().right:box.left+scroller.clientLeft;
    const right=box.left+scroller.clientLeft+scroller.clientWidth;
    if(r.left<left)scroller.scrollLeft-=Math.ceil(left-r.left);
    else if(r.right>right)scroller.scrollLeft+=Math.ceil(r.right-right);
  },{signal});
  el.list.addEventListener('click',event=>{
    const button=event.target.closest('[data-sort]');
    if(!button)return;
    const key=button.dataset.sort,c=columns.get(key);
    const desc=prefs.sort===key?!prefs.desc:startsDescending(c);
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
    const selected=[...columns.keys()].filter(k=>chosen.has(k));
    prefs.columns[prefs.view]=same(selected,defaults[prefs.view])?[...defaults[prefs.view]]:selected;
    save();draw();showReset();
    // A pointer click on a checkbox in WebKit can leave focus on the body.
    // Keep Escape and the next Tab inside the column picker.
    box.focus({preventScroll:true});
  },{signal});
  panel.addEventListener('click',event=>{
    if(event.target.closest('[data-close]'))return closePanel();
    if(event.target.closest('[data-reset]')){
      prefs.columns[prefs.view]=[...defaults[prefs.view]];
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

  lists.add(page);
  signal.addEventListener('abort',()=>lists.delete(page),{once:true});
  syncControls();
  progress.start(draw,observeSlot,signal,filter);
}
