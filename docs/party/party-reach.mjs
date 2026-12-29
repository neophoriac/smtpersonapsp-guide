// Each member owns one target preview. Selecting an attack only changes
// this grid. The names remain links to the weapon and skill references.
import {node,link} from '../tracker/tracker-dom.mjs';
import party from './party-data.mjs';
import {skillKey} from '../compendium/skill-links.mjs';
import {targetMask} from './formation-planner.mjs';
import {drawReach} from './formations.mjs';

export function actionLink(action){
  if(action.kind==='skill'){
    const label=party.names.skills[action.id];
    const a=link(label,'skills/'+skillKey(label));
    a.className='skill-link';
    return a;
  }
  const [label,,href]=party.equipment[action.id];
  return link(label,href);
}

function enemyGrid(enemies){
  const view=node('div',null,'formation-enemy');
  const grid=node('div',null,'enemy-grid');
  grid.setAttribute('role','img');
  for(let i=0;i<25;i++)grid.append(node('span'));
  for(const {cell,name} of enemies??[]){
    const marker=grid.children[cell];
    marker.className='formation-foe';
    marker.dataset.tip=name;
  }
  const empty=node('span','Out of range','enemy-empty');
  empty.setAttribute('aria-hidden','true');
  view.append(node('span','Enemy back','formation-edge'),grid,empty,node('span','Enemy front','formation-edge'));
  return {view,show(cells,caption){
    drawReach(grid,cells,caption);
    if(enemies){
      const names=enemies.filter(e=>cells[e.cell]).map(e=>e.name);
      grid.setAttribute('aria-label',caption+'. '+(names.length?'In reach, '+names.join(', '):'Out of range'));
    }
    empty.hidden=!!enemies||cells.includes(true);
  }};
}

function reachCount(from,to){
  const value=node('span',null,'formation-count');
  if(from!=null&&from!==to){
    value.append(String(from),node('span',' → '),node('strong',String(to),to>from?'reach-gain':'reach-loss'));
  }else value.textContent=String(to);
  return value;
}

export function reachDetails(member,cell,person,reason,preferred,enemies){
  const {actions,persona,lowSP,auto}=member;
  const box=node('dd',null,'formation-detail');
  if(reason)box.append(reason);
  if(auto<2&&auto!==null&&!actions.some(a=>a.auto)){
    box.append(node('p',auto===1?'No gun equipped for Auto.':'No melee weapon equipped for Auto.'));
  }
  const skills=actions.filter(a=>a.kind==='skill');
  const note=lowSP?' · Not enough SP':skills.length?'':' · Position doesn’t affect learned skills';
  const heading=persona&&node('p',party.names.personas[persona].name+note,'formation-persona');
  if(!actions.length){
    if(heading)box.append(heading);
    return box;
  }
  const selected=preferred??actions.find(a=>a.auto)??actions[0];
  const compare=reason&&member.current>=0&&member.current!==cell;
  const preview=enemyGrid(enemies);
  const occupied=enemies&&new Set(enemies.map(e=>e.cell));
  function coverage(actions,position){
    const mask=targetMask(actions,position);
    return occupied?mask.map((on,i)=>on&&occupied.has(i)):mask;
  }
  const panel=node('div',null,'formation-targets');
  const list=node('div',null,'formation-attacks');
  if(actions.length>1){
    list.setAttribute('role','radiogroup');
    list.setAttribute('aria-label','Show enemy squares within reach of '+person.name);
  }
  function line(action){
    const row=node('div',null,'formation-range');
    const name=action?actionLink(action):node('span','All listed attacks');
    const caption=name.textContent;
    if(action?.auto)name.append(node('span','Auto','formation-auto'));
    const cells=coverage(action?[action]:actions,cell);
    const to=cells.filter(Boolean).length;
    const from=compare?(action?action.range[member.current]:coverage(actions,member.current).filter(Boolean).length):null;
    function show(){preview.show(cells,person.name+' · '+caption);}
    if(actions.length===1){
      row.append(name,reachCount(from,to));
      list.append(row);
      show();
      return;
    }
    const label=node('label');
    const radio=node('input');
    radio.type='radio';
    radio.name='reach-'+person.id;
    radio.value=action?action.kind+'-'+action.id:'all';
    radio.checked=selected===action;
    radio.setAttribute('aria-label',caption+(action?.auto?', Auto':'')+
      (from!=null&&from!==to?', previously '+from:'')+(to?', '+to+' of '+(enemies?enemies.length+' enemies':'25 squares')+' in reach':', out of range'));
    if(radio.checked)show();
    radio.addEventListener('change',show);
    label.append(reachCount(from,to),radio);
    row.append(name,label);
    list.append(row);
  }
  actions.filter(a=>a.kind!=='skill').forEach(line);
  if(heading&&skills.length)list.append(heading);
  skills.forEach(line);
  if(actions.length>1)line(null);
  panel.append(list,preview.view);
  box.append(panel);
  if(heading&&!skills.length)box.append(heading);
  return box;
}
