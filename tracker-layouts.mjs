import {node,button,toggle,panel,meter,overallMeter,percent,fraction} from './tracker-dom.mjs';
import {renderAlternate} from './tracker-alternates.mjs';

const paths={
  boxes:'M3 10V7q0-3 3-3h12q3 0 3 3v3M3 10h18v9H3zM10 10v3h4v-3M7 5v5M17 5v5',
  traps:'M12 3 2 20h20L12 3ZM12 9v4m0 3v.4',
  rewards:'M3 9h18v4H3zM5 13v8h14v-8M12 9v12m0-12C1 9 6 0 10 5Zm0 0c11 0 6-9 2-4Z',
  optional:'M5 21V4m0 1q4-3 8-1t7-1v11q-3 3-7 1t-8 0',
  shards:'M12 2 4 9l8 13 8-13-8-7ZM4 9h16M12 2l-3 7 3 13 3-13-3-7',
  towers:'M3 21h18M6 21l1-11-2-2V3h3v3h3V3h2v3h3V3h3v5l-2 2 1 11M7 10h10m-7 11v-4a2 2 0 0 1 4 0v4',
  spellCards:'M5 6h11v15H5zM8 3h11v15M10.5 10 8 13.5l2.5 3.5 2.5-3.5Z',
  movies:'M3 4h18v16H3zM7 4v16M17 4v16M3 9h4m10 0h4M3 15h4m10 0h4M11 9l4 3-4 3Z',
  routes:'M5 21v-6a4 4 0 0 1 4-4h6a4 4 0 0 0 4-4V3m-4 4 4-4 4 4M5 16V3m-4 4 4-4 4 4',
  arrow:'m9 6 6 6-6 6',down:'m6 9 6 6 6-6',
  tune:'M3 7h3m5 0h10M3 17h10m5 0h3M6 5h5v4H6zm7 10h5v4h-5z'
};
const icon=k=>'<svg width="22" height="22" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[k]+'"/></svg>';

function overall(state){
  const {done,total,included,lists}=state;
  const summary=node('div',null,'board-total');
  const headline=node('div',null,'board-row');
  headline.append(node('span','Guide progress'),node('strong',percent(state)));
  const counts=node('div',null,'board-row');
  const message=total?done+' of '+total+' complete':included.length?'Waiting for save':'Choose lists to track';
  counts.append(node('span',message),node('span',included.length+' of '+lists.length+' lists'));
  summary.append(headline,overallMeter(state),counts);
  return summary;
}
function listTitle(state){
  const row=node('div',null,'board-row board-title');
  const all=state.included.length===state.lists.length;
  row.append(node('h2','Tracking lists'),button('includeAll',!all,all?'Track none':'Track all'));
  return row;
}
function chooser(state){
  const header=node('div',null,'board-row board-title');
  const menu=button('editLists','open','Choose lists');
  menu.insertAdjacentHTML('afterbegin',icon('tune'));
  menu.setAttribute('aria-expanded',state.choosing);
  header.append(node('h2','Progress by list'),menu);
  if(state.choosing){
    const choices=node('section',null,'board-choices');
    choices.append(listTitle(state));
    for(const list of state.lists){
      const label=toggle(list);
      label.prepend(node('span',list.name));
      choices.append(label);
    }
    choices.append(button('editLists','close','Done'));
    header.append(choices);
  }
  return header;
}
function category(state,list){
  const row=node('div',null,'board-line');
  const active=state.active===list.id;
  const open=button('openList',list.id,null,'board-open');
  const compact=state.layout==='c';
  const expandable=state.layout==='a';
  open.setAttribute(expandable?'aria-expanded':'aria-pressed',active);
  if(active)open.setAttribute('aria-controls','checklist-'+list.id);
  if(!list.included)open.classList.add('is-excluded');
  if(!compact)row.append(toggle(list));
  const symbol=node('span',null,'board-glyph');
  symbol.innerHTML=icon(list.id);
  const end=node('span',null,'board-end');
  if(expandable)end.append(node('span',percent(list)));
  end.insertAdjacentHTML('beforeend',icon(active?'down':'arrow'));
  open.append(symbol,node('span',list.name,'board-name'),node('span',fraction(list),'board-value'),meter(list),end);
  row.append(open);
  const section=node('section',null,'board-category');
  section.append(row);
  if(expandable&&active)section.append(panel(list));
  return section;
}

export function renderLayout(state){
  const {layout,lists,active}=state;
  if('def'.includes(layout))return renderAlternate(state);
  const root=node('div',null,'board-layout layout-'+layout);
  const nav=node('div',null,'board-categories');
  const current=lists.find(l=>l.id===active);
  const rows=lists.map(list=>category(state,list));
  if(layout==='a'){
    nav.append(...rows);
    root.append(overall(state),listTitle(state),nav);
    return root;
  }
  if(layout==='b'){
    nav.append(overall(state),listTitle(state),...rows);
    root.append(nav);
  }else{
    nav.append(...rows);
    root.append(overall(state),chooser(state),nav);
  }
  const detail=panel(current);
  const title=node('div',null,'board-row board-detail-title');
  title.append(node('h2',current.name),node('span',fraction(current)));
  detail.append(title,meter(current));
  root.append(detail);
  return root;
}
