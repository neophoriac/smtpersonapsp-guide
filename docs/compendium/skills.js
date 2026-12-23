import {mountAtlasLinkSharing} from '../guide/guide-share.js';
import {focusReference} from '../guide/anchor.js';

function setupSkillSharing(page,signal){
  let row;
  const sharing=mountAtlasLinkSharing({
    signal,dialog:page.querySelector('#sk-share-dialog'),
    getName:()=>row.querySelector('summary strong').textContent,
    getAddress:()=>{
      if(!row?.open||row.hidden||page.hidden)return;
      const url=new URL(location.href);
      url.search='';
      url.hash='skills/'+row.dataset.skill;
      return url.href;
    },
    onStatus:message=>{
      if(row)row.querySelector('.atlas-share-status').textContent=message;
    }
  });
  page.addEventListener('click',event=>{
    const button=event.target.closest('.sk-share button');
    if(!button||button.hasAttribute('aria-busy'))return;
    const next=button.closest('[data-skill]');
    if(row!==next)sharing.reset();
    row=next;
    sharing.copy(button);
  },{signal});
  page.addEventListener('toggle',event=>{
    if(event.target===row&&!row.open)sharing.reset();
  },{signal,capture:true});
  page.closest('#guide').addEventListener('reader-leave',sharing.reset,{signal});
  return sharing;
}

const filters=new WeakMap();
const fold=s=>s.toLowerCase().replace(/['’]/g,'');
export function setupSkills(page,signal){
  if(filters.has(page))return;
  const sharing=setupSkillSharing(page,signal);
  const tools=page.querySelector('.sk-tools');
  const input=tools.querySelector('input'),source=tools.querySelector('.sk-source'),type=tools.querySelector('.sk-type'),clear=tools.querySelector('button');
  const count=page.querySelector('.sk-count');
  const sections=[...page.querySelectorAll('.sk-group')].map(section=>{
    const name=section.querySelector('h2').textContent;
    const entries=[...section.querySelectorAll('[data-skill]')].map(row=>({
      row,groups:row.dataset.sources.split(' '),
      text:fold(name+' '+[...row.querySelectorAll('summary,.sk-info p,.sk-grid strong,.sk-mechanics dt,dd')].map(el=>el.textContent).join(' '))
    }));
    return {section,name,entries};
  });
  function filter(){
    sharing.reset();
    const words=fold(input.value).trim().split(/\s+/);
    let shown=0;
    for(const {section,name,entries} of sections){
      const before=shown;
      for(const {row,text,groups} of entries){
        row.hidden=!!(type.value&&type.value!==name)||!!(source.value&&!groups.includes(source.value))||!words.every(w=>text.includes(w));
        if(!row.hidden)shown++;
      }
      section.hidden=shown===before;
    }
    clear.hidden=!input.value&&!source.value&&!type.value;
    count.textContent=shown?shown+(shown===1?' skill':' skills'):'No matches. Try a different name or clear the filters.';
  }
  function reset(){
    input.value=source.value=type.value='';
    filter();
  }
  input.addEventListener('input',filter,{signal});
  type.addEventListener('change',filter,{signal});
  source.addEventListener('change',filter,{signal});
  clear.addEventListener('click',()=>{reset();input.focus();},{signal});
  filters.set(page,reset);
  signal.addEventListener('abort',()=>filters.delete(page),{once:true});
  filter();
}
export function openSkill(page,hash,signal){
  const key=hash.split('/')[1];
  const row=[...page.querySelectorAll('[data-skill]')].find(el=>el.dataset.skill===key);
  if(!row){page.querySelector('h1').focus({preventScroll:true});return;}
  if(row.hidden)filters.get(page)();
  row.open=true;
  focusReference(page,row,signal,row.querySelector('summary'));
}
