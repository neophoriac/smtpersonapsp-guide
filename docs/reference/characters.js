import {setArtwork} from '../guide/art-size.mjs';
import {focusReference} from '../guide/anchor.js';

// Images are grouped within a single character or the room sheet collection.
// Never advance into a spoiler the reader has left closed.
function bindGallery(page,signal){
  const dialog=page.querySelector('dialog');
  const picture=dialog.querySelector('img');
  const caption=dialog.querySelector('h3');
  const counter=dialog.querySelector('output');
  const stepButtons=dialog.querySelectorAll('[data-step]');
  let slides=[],index=0;
  function show(next){
    index=(next+slides.length)%slides.length;
    const slide=slides[index];
    setArtwork(picture,slide.dataset.picture);
    picture.classList.toggle('pixel-art',slide.hasAttribute('data-pixels'));
    caption.textContent=slide.dataset.label;
    counter.textContent=slides.length>1?(index+1)+' / '+slides.length:'';
    for(const button of stepButtons)button.hidden=slides.length<2;
  }
  page.addEventListener('click',event=>{
    const button=event.target.closest('button[data-picture]');
    if(!button)return;
    const group=button.closest('[data-character],.cast-fields');
    slides=[...group.querySelectorAll('[data-picture]')].filter(s=>!s.closest('details:not([open])'));
    show(slides.indexOf(button));
    dialog.showModal();
  },{signal});
  dialog.addEventListener('click',e=>{
    const step=e.target.closest('[data-step]');
    if(step)show(index+Number(step.dataset.step));
    if(e.target.closest('[data-dismiss]'))dialog.close();
    if(e.target===dialog){
      const r=dialog.getBoundingClientRect();
      if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();
    }
  },{signal});
  dialog.addEventListener('keydown',e=>{
    if(e.key==='ArrowRight'||e.key==='ArrowLeft'){
      e.preventDefault();
      show(index+(e.key==='ArrowLeft'?-1:1));
    }
  },{signal});
  dialog.addEventListener('close',()=>{
    if(dialog.open)return;
    slides=[];picture.removeAttribute('src');
    caption.textContent=counter.textContent='';
  },{signal});
  return ()=>{if(dialog.open)dialog.close();};
}
const fold=value=>value.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
export function setupCharacters(page,signal){
  const dismiss=bindGallery(page,signal);
  const firstName=page.querySelector('#cast-name');
  const player=page.querySelector('[data-player]');
  const search=page.querySelector('#cast-find');
  const groups=[...page.querySelectorAll('[data-cast-group]')];
  const entries=[...page.querySelectorAll('[data-character]')];
  const rooms=page.querySelector('.cast-fields');
  const blank=page.querySelector('[data-cast-empty]');
  function filter(){
    const query=fold(search.value);
    const words=query.split(' ');
    for(const item of entries){
      const text=fold(item.textContent);
      item.hidden=!!query&&!words.every(w=>text.includes(w));
    }
    for(const group of groups)group.hidden=!group.querySelector('[data-character]:not([hidden])');
    rooms.hidden=!!query;
    blank.hidden=groups.some(g=>!g.hidden);
  }
  function applyName(){
    const name=firstName.value.trim();
    player.textContent=name||firstName.placeholder;
    player.toggleAttribute('data-placeholder',!name);
    filter();
  }
  firstName.addEventListener('input',applyName,{signal});
  search.addEventListener('input',filter,{signal});
  function open(hash){
    search.value='';
    applyName();
    const id=hash.split('/')[1];
    if(!id)return;
    const target=entries.find(item=>item.dataset.character===id);
    if(!target)return;
    const disclosure=target.closest('details');
    if(disclosure)disclosure.open=true;
    focusReference(page,target.querySelector('h3'),signal);
  }
  return {open,dismiss};
}
