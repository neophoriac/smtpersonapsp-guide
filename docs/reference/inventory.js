// Filters belong to a single article. Remember them across map visits, but
// never let a filter hide a destination chosen through the global search.
const filters=new WeakMap();
const fold=s=>s.normalize('NFKD').replace(/\p{M}/gu,'').replace(/[‘’]/g,"'").toLowerCase();

export function setupInventory(page,signal){
  if(filters.has(page))return;
  const input=page.querySelector('input[type=search]');
  const select=page.querySelector('.inv-tools select');
  const status=page.querySelector('.inv-tools [role=status]');
  const empty=page.querySelector('.inv-empty');
  const groups=Array.from(page.querySelectorAll('.inv-section'),section=>({
    section,rows:Array.from(section.querySelectorAll('.inv-item'),row=>({
      row,users:row.dataset.users.split(' '),
      text:fold(Array.from(row.querySelectorAll('.stock-item, .inv-cell, dd'),part=>part.textContent).join(' ')),
    }))
  }));
  const total=groups.reduce((n,g)=>n+g.rows.length,0);
  function filter(){
    const words=fold(input.value.trim()).split(/\s+/);
    const user=select?.value;
    let count=0;
    for(const {section,rows} of groups){
      const before=count;
      for(const {row,users,text} of rows){
        row.hidden=!!(user&&!users.includes(user))||!words.every(word=>text.includes(word));
        if(!row.hidden)count++;
      }
      section.hidden=count===before;
    }
    empty.hidden=count!==0;
    status.textContent=count+' / '+total;
  }
  input.addEventListener('input',filter,{signal});
  select?.addEventListener('change',filter,{signal});
  filters.set(page,()=>{
    input.value='';
    if(select)select.value='';
    filter();
  });
  signal.addEventListener('abort',()=>filters.delete(page),{once:true});
  filter();
}

export function revealInventory(target){
  if(!target.closest('.inventory'))return;
  if(target.closest('[hidden]'))filters.get(target.closest('article'))?.();
  const item=target.closest('.inv-item');
  if(item)item.open=true;
}
