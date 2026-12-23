export function node(tag,text,style){
  const el=document.createElement(tag);
  if(text!=null)el.textContent=text;
  if(style)el.className=style;
  return el;
}
export function link(text,hash){
  const a=node('a',text);
  a.href='#'+hash;
  return a;
}
export const mapLink=place=>link(place.label,'map='+place.world+'&pin='+place.id);

export function button(key,value,label,style='board-action'){
  const el=node('button',label,style);
  el.type='button';
  el.dataset[key]=value;
  return el;
}
export function toggle(list,style='board-choose'){
  const label=node('label',null,style);
  const input=node('input');
  input.type='checkbox';
  input.dataset.include=list.id;
  input.checked=list.included;
  input.setAttribute('aria-label','Track '+list.name);
  label.append(input);
  return label;
}
export const numerator=list=>list.available===false?'—':list.done;
const progressFormat=new Intl.NumberFormat(undefined,{style:'percent',maximumFractionDigits:1});
export const percent=({done,total,available})=>total&&available!==false?progressFormat.format(Math.floor(1000*done/total)/1000):'—';
export const fraction=list=>numerator(list)+' / '+list.total;
export function meter(list,style='board-meter'){
  const bar=node('span',null,style);
  const fill=node('i');
  fill.style.width=(list.total?100*list.done/list.total:0)+'%';
  bar.setAttribute('aria-hidden','true');
  bar.append(fill);
  return bar;
}
export function overallMeter(state,bar=meter(state)){
  const {done,total}=state;
  if(total){
    bar.removeAttribute('aria-hidden');
    bar.setAttribute('role','progressbar');
    bar.setAttribute('aria-label','Guide progress');
    bar.setAttribute('aria-valuenow',done);
    bar.setAttribute('aria-valuemax',total);
    bar.setAttribute('aria-valuetext',fraction(state)+' · '+percent(state));
  }else bar.setAttribute('aria-hidden','true');
  return bar;
}
export function panel(list,style='board-detail'){
  const mount=node('div',null,style);
  mount.dataset.listPanel=list.id;
  mount.id='checklist-'+list.id;
  return mount;
}
