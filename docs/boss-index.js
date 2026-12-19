// Preserve the query on Back, including searches for individual wave members.
const bound=new WeakSet();
const words=text=>text.toLowerCase().replace(/['’.-]/g,'').trim().split(/\s+/);
export function setupBossIndex(page,signal){
  if(bound.has(page))return;
  bound.add(page);
  signal.addEventListener('abort',()=>bound.delete(page),{once:true});
  const input=page.querySelector('.boss-search');
  const groups=[...page.querySelectorAll('.boss-list')].map(section=>{
    const group=section.querySelector('h2').textContent;
    const rows=[...section.querySelectorAll('li')].map(el=>({
      el,text:words(group+' '+[...el.querySelectorAll('strong,small,.boss-level')].map(n=>n.textContent).join(' ')).join(' ')
    }));
    return {section,rows};
  });
  function filter(){
    const query=words(input.value);
    for(const {section,rows} of groups){
      for(const row of rows)row.el.hidden=!query.every(word=>row.text.includes(word));
      section.hidden=rows.every(row=>row.el.hidden);
    }
    page.querySelector('.boss-empty').hidden=groups.some(g=>!g.section.hidden);
  }
  input.addEventListener('input',filter,{signal});
  filter();
}
