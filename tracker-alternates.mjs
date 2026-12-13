import {node,button,toggle,panel,meter,overallMeter,percent,numerator,fraction} from './tracker-dom.mjs';

// Moon Ledger, Arcana Deck and Record Wall are views of the same guide lists.
// They emit controls and detail mounts only. The tracker handles all events,
// computes the totals and owns the real checklists (including their filters).
const span=(text,style)=>node('span',text,style);
const div=style=>node('div',null,style);
const roman=['I','II','III','IV','V','VI','VII','VIII','IX'];
const emptyScore=state=>state.included.length?'Waiting for save':'No lists tracked';

function trackAll({included,lists}){
  const tools=div('alt-tools');
  if(included.length<lists.length)tools.append(button('includeAll',true,'Track all','alt-action'));
  if(included.length)tools.append(button('includeAll',false,'Track none','alt-action'));
  return tools;
}

function disclosure(list,active,label,style){
  const opener=button('openList',list.id,label,style);
  opener.setAttribute('aria-expanded',list.id===active);
  if(list.id===active)opener.setAttribute('aria-controls','checklist-'+list.id);
  return opener;
}

const rail=list=>meter(list,'alt-meter');

function score(state){
  const view=div('alt-score');
  const pct=span(percent(state).replace('%',''),'alt-score-value');
  if(state.total)pct.append(node('small','%'));
  const info=div('alt-meta');
  if(state.total){
    const records=span();
    records.append(node('b',state.done),' of '+state.total+' records');
    info.append(records,span(state.included.length+' of '+state.lists.length+' lists tracked'));
  }else info.append(emptyScore(state));
  view.append(pct,info);
  return view;
}

function count(list){
  const counter=span(null,'alt-count');
  counter.append(span(numerator(list)),node('small',' / '+list.total));
  return counter;
}

function moonLedger(root,state){
  const hero=div('moon-sky');
  hero.append(score(state),overallMeter(state,rail(state)));
  const tools=trackAll(state);
  const filter=button('pending','','Hide collected','alt-action');
  filter.setAttribute('aria-pressed',!!state.pending);
  tools.prepend(filter);
  const head=div('alt-head');
  head.append(node('h2','Lists'),tools);
  root.append(hero,head);
  for(const list of state.lists){
    const section=node('section',null,'moon-entry');
    const line=div('moon-line');
    const open=disclosure(list,state.active,null,'moon-open');
    const name=span(null,'moon-title');
    name.append(span(list.name),node('small',list.included?(list.available?percent(list):'Waiting for save'):'Not tracked'));
    open.append(name,rail(list),count(list),span(null,'alt-chevron'));
    line.append(toggle(list,'alt-toggle'),open);
    section.append(line);
    if(list.id===state.active)section.append(panel(list,'alt-checklist'));
    root.append(section);
  }
}

function arcanaDeck(root,state){
  const active=state.lists.find(list=>list.id===state.active)??state.lists[0];
  const head=div('deck-head');
  const bar=div('deck-bar');
  const legend=div('deck-key');
  const board=div('deck-board');
  const cards=div('deck-choices');
  for(const [index,list] of state.lists.entries()){
    if(list.included&&list.available){
      const segment=rail(list);
      segment.style.flexGrow=list.total;
      segment.title=list.name+' · '+fraction(list);
      segment.classList.toggle('is-current',list===active);
      bar.append(segment);
      const key=span();
      key.append(span(roman[index]),list.name,node('b',percent(list)));
      legend.append(key);
    }
    const card=div('deck-card');
    const pick=button('openList',list.id,null,'deck-pick');
    pick.setAttribute('aria-pressed',list===active);
    pick.setAttribute('aria-controls','deck-detail');
    const numeral=span(roman[index],'deck-number');
    numeral.setAttribute('aria-hidden','true');
    pick.append(numeral,span(list.name),count(list),rail(list));
    const track=toggle(list,'alt-toggle');
    track.append('Track');
    card.append(pick,track);
    cards.append(card);
  }
  head.append(score(state),overallMeter(state,bar),legend);
  const detail=div('deck-detail');
  detail.id='deck-detail';
  const heading=div('deck-heading');
  const name=div();
  const status=span(active.available?fraction(active)+' · '+percent(active):'Waiting for save');
  status.append(span(active.included?'Tracked':'Not tracked','deck-badge'));
  name.append(node('h2',active.name),status);
  heading.append(span(roman[state.lists.indexOf(active)],'deck-index'),name);
  detail.append(heading,rail(active),panel(active,'alt-checklist'));
  board.append(cards,detail);
  root.append(head,board);
}

function recordWall(root,state){
  const grid=div('wall-layout');
  const side=div('wall-overview');
  const picks=node('fieldset',null,'wall-picks');
  picks.append(node('legend','Lists to track'));
  const panels=div('wall-panels');
  const shelf=div('wall-shelf');
  shelf.append(node('h2','Not tracked'));
  for(const list of state.lists){
    const option=toggle(list,'alt-toggle');
    option.append(span(list.name),node('small',fraction(list)));
    picks.append(option);
    if(!list.included&&state.active!==list.id){
      const show=disclosure(list,state.active,list.name,'alt-action');
      show.append(node('small',fraction(list)));
      shelf.append(show);
      continue;
    }
    const section=node('section',null,'wall-section');
    const top=div('alt-head');
    const number=count(list);
    if(list.available)number.append(node('small',' · '+percent(list)));
    top.append(node('h2',list.name),number);
    const marks=div('wall-marks');
    marks.dataset.marks=list.id;
    marks.setAttribute('aria-hidden','true');
    if(list.available){
      for(const checked of list.flags)marks.append(span(null,checked?'is-done':''));
    }else{
      marks.removeAttribute('aria-hidden');
      marks.textContent='Waiting for save';
    }
    const open=disclosure(list,state.active,'Checklist','alt-action');
    open.setAttribute('aria-label',list.name+' checklist');
    open.prepend(span(null,'alt-chevron'));
    const buttons=div('alt-tools');
    buttons.append(open);
    if(!list.included){
      const add=button('includeOne',list.id,'Track','alt-action');
      add.setAttribute('aria-label','Track '+list.name);
      buttons.append(add);
    }
    section.append(top,rail(list),marks,buttons);
    if(list.id===state.active)section.append(panel(list,'alt-checklist'));
    panels.append(section);
  }
  const tally=div('wall-total');
  if(state.total)tally.append(span(state.done),node('small',' / '+state.total));
  else tally.append('—');
  side.append(tally,overallMeter(state,rail(state)),span(state.total?percent(state)+' collected · '+(state.total-state.done)+' left':emptyScore(state)),picks,trackAll(state));
  if(!panels.childElementCount)panels.append(node('h2','Nothing is tracked'));
  if(shelf.childElementCount>1)panels.append(shelf);
  grid.append(side,panels);
  root.append(grid);
}

const layouts={d:moonLedger,e:arcanaDeck,f:recordWall};

export function renderAlternate(view){
  const root=div('alt-tracker');
  layouts[view.layout](root,view);
  return root;
}
