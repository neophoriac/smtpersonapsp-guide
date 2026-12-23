import party from '../../party/party-data.mjs';
import tracker from '../../tracker/tracker-data.mjs';
import db from './takeda-data.mjs';
import match from './boss-matchups.mjs';
import {matchup} from './boss-plan.mjs';
import {node,link} from '../../tracker/tracker-dom.mjs';
import {skillKey} from '../skill-links.mjs';
import {committedRoute} from '../../saves/save-session.mjs';

const initialized=new WeakSet();
const span=(low,high)=>low===high?String(low):low+'–'+high;
const name=m=>m.name||tracker.members[m.id].name;
function skill(id){
  const text=party.names.skills[id],a=link(text,'skills/'+skillKey(text));
  a.className='skill-link';
  return a;
}
function action(a){
  const row=node('div',null,'boss-command');
  const label=node('span');
  label.append(a.skill?skill(a.skill):link(party.equipment[a.gear][0],party.equipment[a.gear][2]));
  if(a.sp)label.append(' · '+a.sp+' SP');
  const avg=a.avg<1?'<1':Math.round(a.avg);
  row.append(label,node('strong',avg+' avg.'));
  row.append(node('small',span(a.low,a.high)+' per hit · '+Number((a.odds*100).toFixed(1))+'% hit'+
    (a.min!==1||a.max!==1?' · '+span(a.min,a.max)+' attempts':'')));
  return row;
}
function fighter({m,hp,card,reason,safer},duplicates){
  const row=node('div',null,'boss-fighter'),who=node('div'),choices=node('div'),risk=node('div');
  who.append(link(name(m),'party/'+m.id));
  row.append(who,choices,risk);
  if(!card){choices.append(reason);return row;}
  const {p,swap,best,options,short,incoming}=card;
  const persona=node('div');
  persona.append(swap?'Switch to ':'',link(party.names.personas[p.id].name,'personas/'+party.slugs[p.id]));
  who.append(persona,node('small',hp+' HP · '+m.sp[0]+' SP'));
  if(best){
    choices.append(action(best));
    if(duplicates&&card.target!=null){
      choices.append(node('small','Target row '+(5-Math.floor(card.target/5))+', column '+(card.target%5+1)+' from the front left.'));
    }
    const others=options.filter(a=>a!==best&&a.sp<=m.sp[0]);
    if(others.length){
      const more=node('details');
      more.append(node('summary','Other attacks'),...others.map(action));
      choices.append(more);
    }
  }else choices.append('No safe attack in the moves checked. Heal or guard instead.');
  if(short&&short.avg>(best?.avg||0)){
    const note=node('div');
    note.append('Recover '+(short.sp-m.sp[0])+' SP for ',skill(short.skill),'.');
    choices.append(note);
  }
  for(const a of incoming){
    const line=node('div');
    line.append(a.skill?skill(a.skill):'Normal attack',' · ',!a.reachable?'Out of reach':a.effect?
      {blocks:'Blocked',absorbs:'Absorbed',reflects:'Reflected'}[a.effect]:span(a.low,a.high)+' HP');
    if(a.reachable&&a.reflected)line.append(' · '+span(...a.reflected)+' damage to the caster');
    if(a.reachable&&!a.effect&&a.hits!=='1'&&a.hits!=='ALL')line.append(' per hit');
    if(a.reachable&&a.high>=hp)line.append(' ',node('strong',a.low>=hp?'Lethal':'May be lethal'));
    risk.append(line);
  }
  if(!incoming.length)risk.append('Damage unknown.');
  else if(safer){
    const note=node('div',null,'boss-safer');
    note.append('With ',link(party.names.personas[safer.p.id].name,'personas/'+party.slugs[safer.p.id]),
      ', you could survive any one of these ordinary hits.');
    risk.append(note);
  }
  return row;
}
function openingMoves({opening,duplicates,enemy},moon){
  const view=node('details',null,'boss-moves');
  const phase=moon===8?'Full Moon':moon===0?'New Moon':Math.min(moon,16-moon)+'/8 '+(moon>8?'waning':'waxing');
  view.append(node('summary','First move estimates · '+phase));
  view.append(node('p','These estimates show which move '+enemy.name+' might choose if everyone stays in place. The game then picks a target and checks for a hit.'));
  for(const {position,choices} of opening){
    if(duplicates)view.append(node('strong','Row '+(5-Math.floor(position/5))+', column '+(position%5+1)+' from the front left'));
    const list=node('dl');
    for(const [id,rate] of choices){
      const pair=node('div'),label=node('dt');
      label.append(id===-1?'Guard':id===0?'Normal attack':skill(id));
      pair.append(label,node('dd',Number((rate*100).toFixed(1))+'%'));
      list.append(pair);
    }
    view.append(list);
  }
  return view;
}
function report(save,id,wave,carried){
  const box=node('div',null,'boss-check');
  const data=matchup(save,id,wave,match,db,carried);
  if(!data){
    const p=node('p');
    p.append(save?'Refresh your numbered save in the ':'Import a numbered save in the ',link('Save tracker','tracker'),
      ' to compare attacks, SP costs and damage to each party member.');
    box.append(p);
    return box;
  }
  const {enemy,rows,excluded,weapons,duplicates}=data;
  const route=committedRoute(save);
  const sebec=[153,163,168,169,170,171,177,178,182,183,185,193].includes(id)||id>=197&&id<=216;
  if(id!==152&&((route==='snow'&&sebec)||(route==='sebec'&&!sebec))){
    box.append(node('p','This fight is on the other route. The comparison uses your current party for practice.'));
  }
  if(excluded.length)box.append(node('p','Out of this fight · '+excluded.map(name).join(', ')));
  if(id===182&&!rows.some(r=>r.m.id===2))box.append(node('p','Maki fights alongside you here. This save has no stats for her.'));
  if(id===154||id===155){
    box.append(node('p','Choose a Fire or Elec tentacle above to check your attacks. Choose Exposed once all six are down.'));
    return box;
  }
  if(!weapons)box.append(node('p','Spells only. The exact starting squares are unknown, so weapon and physical skill reach can’t be checked.'));
  if(id===174||id===171)box.append(node('p','These attacks work only while All Guard is down.'));
  if(data.opening.length)box.append(openingMoves(data,save.moon));
  else box.append(node('p','First move odds are unavailable for this lineup or phase. Use the damage ranges to check which hits you can survive.','boss-scope'));
  box.append(node('p','The first attack listed for each member has the highest average damage against '+enemy.name+
    ' among the moves checked. Averages include misses and critical hits. Ranges show one ordinary hit.'));
  const head=node('div',null,'boss-fighter boss-columns');
  head.append(node('strong','Party'),node('strong','Your attacks'),node('strong','If the enemy hits'));
  box.append(head,...rows.map(row=>fighter(row,duplicates)));
  box.append(node('p','Each estimate starts with the same lineup. A critical hit or several hits in a row can deal more damage. Special moves, ailments, guards and turn order can change the outcome, so these numbers can’t predict a win.', 'boss-scope'));
  return box;
}

export function setupBossParty(page,observeSlot,signal){
  if(initialized.has(page))return;
  initialized.add(page);
  let save;
  const panels=[...page.querySelectorAll('[data-boss-check]')].map(panel=>{
    const id=Number(panel.dataset.bossCheck),waves=match.waves[id],body=panel.lastElementChild;
    const tools=node('div',null,'boss-comparison-tools'),label=node('label'),include=node('input');
    include.type='checkbox';
    label.append(include,' Include carried Personas');
    tools.append(link('Party','party'),label);
    const select=node('select');
    if(waves.length>1){
      select.setAttribute('aria-label','Enemy group');
      waves.forEach((w,i)=>select.append(node('option','Group '+(i+1))));
      tools.append(select);
    }
    const output=node('div');
    body.append(tools,output);
    const draw=()=>{
      if(!panel.open)return;
      tools.hidden=!save?.members?.length||id===154||id===155;
      label.hidden=!save?.members?.some(m=>m.personas?.some((p,i)=>p&&i!==m.equipped));
      output.replaceChildren(report(save,id,waves[Math.max(select.selectedIndex,0)],include.checked));
    };
    panel.addEventListener('toggle',draw,{signal});
    tools.addEventListener('change',draw,{signal});
    return draw;
  });
  observeSlot(({data})=>{
    if(data===save)return;
    save=data;
    for(const draw of panels)draw();
  },signal);
}
