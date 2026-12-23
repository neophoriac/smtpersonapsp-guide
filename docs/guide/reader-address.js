// The guide owns history and reading positions. Controls request a replacement
// of the current article's fragment without navigating on every keystroke.
export function address(page,key='',params){
  const suffix=params?.toString();
  page.dispatchEvent(new CustomEvent('reader-address',{bubbles:true,
    detail:{key,query:suffix?'?'+suffix:''}}));
}

const bound=new WeakMap();
const selector='.inv-tools input,.inv-tools select,.sk-tools input,.sk-tools select,'+
  '.demon-filter input,[data-demon-race],[data-persona-arcana],.catalog-progress select';
const fieldKey=field=>field.type==='search'?'q':field.name;
const entryKey=row=>row.dataset.item||row.dataset.skill;

function bind(page,signal){
  const fields=[...page.querySelectorAll(selector)];
  const current=()=>location.hash.split('?')[0].split('/')[1]||'';
  function publish(key){
    const params=new URLSearchParams();
    for(const field of fields)if(field.value)params.set(fieldKey(field),field.value);
    address(page,key,params);
  }
  function change(){
    const key=current();
    const row=key&&[...page.querySelectorAll('.inv-item[open],.sk-entry[open]')].find(el=>entryKey(el)===key);
    publish(row&&!row.hidden?key:'');
  }
  for(const type of ['input','change'])page.addEventListener(type,event=>{
    if(fields.includes(event.target)&&type===(event.target.type==='search'?'input':'change'))change();
  },{signal});
  page.querySelector('.sk-tools button')?.addEventListener('click',change,{signal});
  page.addEventListener('toggle',({target:row})=>{
    if(page.hidden||row.hidden||!row.matches('.inv-item,.sk-entry'))return;
    const key=entryKey(row);
    if(row.open&&key!==current())publish(key);
    else if(!row.open&&key===current())publish('');
  },{signal,capture:true});
  signal.addEventListener('abort',()=>bound.delete(page),{once:true});
  return fields;
}

export function restoreFilters(page,signal){
  if(!/^(skills|items-[a-z]+|demons|personas)$/.test(page.dataset.page))return;
  const fields=bound.get(page)||bind(page,signal);
  bound.set(page,fields);
  const params=new URLSearchParams(location.hash.split('?')[1]);
  let changed=false;
  for(const field of fields){
    const value=params.get(fieldKey(field))||'';
    if(value===field.value)continue;
    field.value=value;
    if(field.selectedIndex===-1)field.selectedIndex=0;
    changed=true;
  }
  // Existing page filters listen on the search field. Restore all values
  // together and redraw once, without rewriting the incoming address.
  if(changed)fields.find(field=>field.type==='search').dispatchEvent(new Event('input'));
}
