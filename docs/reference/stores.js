import {address} from '../guide/reader-address.js';
import {focusReference} from '../guide/anchor.js';

// Native disclosures and controls remain the state for each entry. Save a
// snapshot only while filtering so clearing a search restores the reader's view.
const fold=value=>value.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const expand=(entry,open)=>{
  entry.querySelector('.stock-expand').setAttribute('aria-expanded',String(open));
  entry.querySelector('.stock-body').hidden=!open;
};
function select(entry,index) {
  for(const button of entry.querySelectorAll('[data-pick]'))button.setAttribute('aria-pressed',String(+button.dataset.pick===index));
  for(const table of entry.querySelectorAll('[data-list]'))table.hidden=+table.dataset.list!==index;
}

// Guide-wide search can target an item in a later or otherwise hidden menu.
export function revealStock(target) {
  const entry=target.closest('[data-entry]');
  if(!entry)return;
  expand(entry,true);
  const table=target.closest('[data-list]');
  if(table)select(entry,+table.dataset.list);
}

export function setupStores(page,signal) {
  const field=page.querySelector('#store-find');
  const sales=page.querySelector('.store-sales');
  const groups=[...page.querySelectorAll('[data-section]')];
  const indexRows=table=>[...table.querySelectorAll('tbody tr:has(td)')].map(tr=>({tr,text:fold([...tr.cells].map(cell=>cell.textContent).join(' '))}));
  const sellers=indexRows(sales);
  const entries=[...page.querySelectorAll('[data-entry]')].map(entry=>({
    entry,area:entry.closest('[data-section]'),
    name:fold([entry.closest('[data-section]').querySelector('h2'),entry.querySelector('h3 span'),...entry.querySelectorAll('.store-locations a')]
      .map(node=>node.textContent).join(' ')),
    lists:[...entry.querySelectorAll('[data-list]')].map(indexRows),
  }));
  let original;
  function filter(){
    const query=fold(field.value);
    if(!query&&!original)return;
    if(!original)original={sales:sales.open,views:entries.map(({entry})=>({
      open:!entry.querySelector('.stock-body').hidden,phase:+entry.querySelector('[data-list]:not([hidden])').dataset.list,
    }))};
    const words=query.split(' ');
    const matches=text=>!!query&&words.every(word=>text.includes(word));
    const visible=new Set();
    entries.forEach(({entry,area,name,lists},index)=>{
      let first=-1;
      lists.forEach((list,i)=>{
        for(const {tr,text} of list){
          const hit=matches(text);
          tr.classList.toggle('stock-match',hit);
          if(hit&&first<0)first=i;
        }
      });
      entry.hidden=!!query&&first<0&&!matches(name);
      if(!entry.hidden)visible.add(area);
      expand(entry,query?!entry.hidden:original.views[index].open);
      select(entry,query?Math.max(0,first):original.views[index].phase);
    });
    let saleHit=false;
    for(const {tr,text} of sellers){
      const hit=matches(text);
      tr.hidden=!!query&&!hit;
      tr.classList.toggle('stock-match',hit);
      saleHit ||= hit;
    }
    for(const group of sales.querySelectorAll('.sales-group'))group.hidden=!group.querySelector('tr:not([hidden]) td');
    sales.open=query?saleHit:original.sales;
    if(saleHit)visible.add(sales.closest('[data-section]'));
    for(const section of groups)section.hidden=!!query&&!visible.has(section);
    page.querySelector('.store-contents').hidden=!!query;
    page.querySelector('[data-shops-empty]').hidden=!query||visible.size>0;
    if(!query)original=undefined;
  }
  field.addEventListener('input',filter,{signal});
  page.addEventListener('click',event=>{
    const button=event.target.closest('button');
    const entry=button?.closest('[data-entry]');
    if(!entry)return;
    if(button.matches('.stock-expand'))expand(entry,button.getAttribute('aria-expanded')!=='true');
    if(button.hasAttribute('data-pick')){
      select(entry,+button.dataset.pick);
      address(page,entry.dataset.entry+'/'+button.dataset.pick);
    }
  },{signal});
  return hash=>{
    field.value='';filter();
    const [,id,phase]=hash.split('/');
    if(!id)return;
    const match=entries.find(({entry})=>entry.dataset.entry===id);
    const section=groups.find(n=>n.dataset.section===id);
    if(!section&&!match)return;
    if(match){
      expand(match.entry,true);
      select(match.entry,/^\d+$/.test(phase)&&Number(phase)<match.lists.length?Number(phase):0);
    }
    if(id==='selling')sales.open=true;
    const target=match?match.entry.querySelector('.stock-expand'):section.querySelector('h2');
    focusReference(page,target,signal);
  };
}
