import party from '../../party/party-data.mjs';
import tracker from '../../tracker/tracker-data.mjs';
import db from './takeda-data.mjs';
import {canInvoke,planTakeda,turnLimit} from './takeda-plan.mjs';
import {simulation} from './takeda-results.mjs';
import {node,link} from '../../tracker/tracker-dom.mjs';
import {committedRoute,hasBit} from '../../saves/save-session.mjs';
import {TAKEDA_CLEAR} from '../../tracker/checklists/boss-state.mjs';
import {skillKey} from '../skill-links.mjs';
import {focusReference} from '../../guide/anchor.js';

const initialized=new WeakSet();
const span=(lo,hi)=>lo===hi?String(lo):lo+'–'+hi;
const range=values=>span(...values);
const percent=rolls=>Number((rolls*100/256).toFixed(1))+'%';
const member=m=>link(m.name||tracker.members[m.id].name,'party/'+m.id);
const persona=p=>link(party.names.personas[p.id].name,'personas/'+party.slugs[p.id]);
const gear=id=>link(party.equipment[id][0],party.equipment[id][2]);
const item=id=>link(party.goods[id][0],party.goods[id][2]);
function skill(id){
  const name=party.names.skills[id],a=link(name,'skills/'+skillKey(name));
  a.className='skill-link';
  return a;
}

function formation(page,signal){
  const figure=page.querySelector('.tk-formation'),grid=figure.querySelector('.tk-grid');
  function aim(target){
    const x=Number(target.dataset.column);
    let count=0;
    for(const [i,cell] of Array.from(grid.children).entries()){
      const hit=Math.abs(i%5-x)<=2;
      cell.toggleAttribute('data-outside',!hit);
      if(cell.tagName!=='BUTTON')continue;
      cell.setAttribute('aria-pressed',String(cell===target));
      if(hit)count++;
    }
    figure.querySelector('figcaption').textContent=target.ariaLabel+' · '+count+' of 5 in range';
  }
  grid.addEventListener('click',event=>{
    const button=event.target.closest('button');
    if(button)aim(button);
  },{signal});
}

function personaChoices(ui,choices){
  const box=node('details',null,'tk-choices');
  const custom=ui.check.rows.some(({change},i)=>change||choices[i]?.start!=null);
  box.append(node('summary',custom?'Choose Personas · Custom plan':'Choose Personas'),
    node('p','Auto lets the planner try other Personas that ally carries. Choose one to keep it as your starting Persona. You can also schedule one change during the fight. It takes a turn and costs no SP. A knockout or an automatic power can cancel it.','tk-scope'));
  for(const [slot,{m,active,change}] of ui.check.rows.entries()){
    const available=m.personas.filter(p=>canInvoke(m,p));
    if(!m.hp[0]||!active||available.length<2)continue;
    const name=ui.names[slot],row=node('div',null,'tk-choice');
    row.append(node('strong',name));
    function select(key,label,options,selected){
      const field=node('label',label),input=node('select');
      input.setAttribute('aria-label',name+' · '+label);
      input.dataset.choice=key;
      input.dataset.slot=String(slot);
      for(const [value,title] of options)input.add(new Option(title,String(value)));
      input.value=String(selected??'');
      field.append(input);
      row.append(field);
    }
    const card=p=>[m.personas.indexOf(p),party.names.personas[p.id].name+' · Rank '+p.rank];
    const automatic=choices[slot]?.start!=null?'Auto':'Auto · '+party.names.personas[active.id].name;
    select('start','Start with',[['',automatic],...available.map(card)],choices[slot]?.start);
    select('change','Change to',[['','No change'],...available.filter(p=>p!==active).map(card)],change?m.personas.indexOf(change.card):null);
    if(change)select('round','Round',Array.from({length:turnLimit},(_,i)=>[i+1,i+1]),change.round);
    box.append(row);
  }
  return box.querySelector('select')?box:null;
}

function projection({rows,low,high}){
  const summary=node('div',null,'tk-forecast');
  const label=node('strong'),body=node('p');
  if(!rows.some(r=>r.group)){
    label.textContent='Focus on one Agent at a time';
    body.textContent='None of the group spells this estimate covers are ready. Use weapons and single-target attacks to take one Agent out quickly.';
  }else if(low.takeda===0&&low.agent===0){
    label.textContent='If every spell hits';
    const clear=span(high.clear,low.clear),total=span(high.rounds,low.rounds);
    body.textContent='The Agents should fall in round '+clear+'. Expect to finish the fight in round '+total+'. Your casters have enough SP for those attacks.';
  }else{
    label.textContent='Your casters may run out of SP';
    body.textContent='With low damage rolls, '+(low.agent?'each Agent still has '+low.agent+' HP':'Takeda still has '+low.takeda+' HP')+
      ' when the listed spells run out. Restore SP or use weapons to finish the fight.';
  }
  summary.append(label,body);
  return summary;
}

function fighter(r){
  const {m,group,finish,active}=r;
  const row=node('li'),identity=node('div',null,'tk-member'),person=node('div');
  const portrait=node('img');
  portrait.alt='';portrait.src=tracker.members[m.id].thumbnail;portrait.width=44;portrait.height=44;
  person.append(member(m),node('small',m.hp[0]?r.after+' / '+m.hp[1]+' HP after Maragi':'KO'));
  identity.append(portrait,person);
  const plan=node('div',null,'tk-actions');
  row.append(identity,plan);
  if(!r.after){
    plan.textContent=m.hp[0]?'Heal or cure this ally before entering the office.':'Revive before entering the office.';
    return row;
  }
  const condition={9:'Blind',11:'Terror',13:'Poison',14:'Paralyze',15:'Stone',16:'Sick'}[m.ailment?.[0]];
  if(condition==='Paralyze'||condition==='Stone'){
    plan.append(node('small',condition+' prevents this ally from acting. Cure it before entering or have another ally use ','tk-risk'));
    plan.lastChild.append(skill(condition==='Paralyze'?104:105),' in battle.');
    return row;
  }
  if(condition)plan.append(node('small',condition+' in your save. Cure it before the fight if you can.','tk-risk'));
  const action=group||finish;
  if(action){
    const loadout=node('div');
    loadout.append(action.swap?'Equip ':'Keep ',persona(active),' · '+active.spCost+' SP per cast');
    plan.append(loadout);
    if(group){
      const line=node('div');
      line.append(skill(group.id),' · '+range(group.agent)+' per Agent, '+range(group.takeda)+' to Takeda');
      plan.append(line);
      if(r.hits)plan.append(node('small','Opening hit chance · '+percent(r.hits.agent)+' per Agent, '+percent(r.hits.takeda)+' against Takeda'));
    }
    if(finish!==group){
      const line=node('div');
      line.append('Once Takeda is alone, use ',skill(finish.id),' for '+range(finish.takeda)+' damage.');
      plan.append(line);
    }
  }else if(r.support){
    plan.append(r.support.swap?'Switch to ':'Use ',persona(r.support.p),' for ',skill(r.support.id),' to boost the party’s spells.');
  }else if(r.heal){
    plan.append(r.heal.swap?'Switch to ':'Use ',persona(r.heal.p),' for ',skill(r.heal.id),' when allies need healing.');
  }else if(!r.rifle&&!r.sword){
    plan.append('Finish a wounded Agent or use items to heal.');
  }
  if(!group&&(r.rifle||r.sword)){
    const weapons=node('div');
    if(r.rifle)weapons.append(gear(m.equipment[1]),' against Agents in range. ');
    if(r.sword)weapons.append(gear(m.equipment[0]),' against Takeda if you can reach him.');
    plan.append(weapons);
  }
  if(active&&r.exposure.length){
    const risk=node('small',null,'tk-risk');
    risk.append(persona(active),' takes extra '+r.exposure.join(' and ')+' damage.');
    plan.append(risk);
  }
  if(r.needsSP)plan.append(node('small','Low SP limits your skill choices.','tk-risk'));
  return row;
}

function supplies(check,save){
  const {rows,stock,shopping}=check,box=node('div',null,'tk-supplies');
  box.append(node('h3','Healing and supplies'));
  const healer=rows.find(r=>r.heal?.id>=98)||rows.find(r=>r.heal);
  const advice=node('p');
  if(healer){
    const {m,heal}=healer;
    advice.append(member(m),' can heal '+(heal.id>=98?'everyone':'one ally')+' with ',skill(heal.id),' on ',persona(heal.p),'.');
    if(healer.group)advice.append(' Have someone else use items when you need '+(m.name||tracker.members[m.id].name)+' to attack.');
  }else advice.append('Plan to heal with items. No one can cast Dia, Media or their stronger versions right now.');
  const backup=rows.find(r=>r.revive);
  if(backup)advice.append(' To revive an ally, ',member(backup.m),' can cast ',skill(backup.revive.id),' with ',persona(backup.revive.p),'.');
  box.append(advice);
  if(!stock){
    const note=node('p','Refresh your numbered save in the ');
    note.append(link('Save tracker','tracker'),' to check supplies.');
    box.append(note);return box;
  }
  const inventory=node('p');
  const ids=[...new Set([...stock.heal,...stock.revive,...stock.sp,...stock.cure])];
  if(ids.length){
    inventory.append('In your bag · ');
    ids.forEach((id,i)=>inventory.append(i?', ':'',item(id),' ×'+save.inventory[id]));
    box.append(inventory);
  }
  if(shopping.length){
    const line=node('p');
    if(shopping[0].id===2&&!rows.some(r=>r.heal?.id>=98))line.append('Try to carry at least one heal per ally. ');
    line.append('At the ',link('1F Item Shop','stores/sebec'),', consider buying ');
    shopping.forEach(({id,count,price},i)=>line.append(!i?'':i===shopping.length-1?' and ':', ',item(id),
      (count>1?' ×'+count:'')+' (¥'+(count*price).toLocaleString('en-US')+')'));
    line.append('.');
    const total=shopping.reduce((sum,s)=>sum+s.price*s.count,0);
    if(total>save.money)line.append(' You have ¥'+save.money.toLocaleString('en-US')+'. Buy what you can afford and heal before the fight.');
    box.append(line);
  }
  return box;
}

export function setupTakeda(page,observeSlot,signal){
  if(initialized.has(page))return;
  initialized.add(page);
  formation(page,signal);
  if(page.querySelector('[data-tk-empty]'))setupTakedaCheck(page,observeSlot,signal);
}
export function setupTakedaCheck(page,observeSlot,signal){
  const get=key=>page.querySelector('[data-tk-'+key+']');
  const empty=get('empty'),loaded=get('loaded'),results=get('results'),toggle=get('carried');
  get('jump')?.addEventListener('click',()=>focusReference(page,page.querySelector('#tk-title'),signal),{signal});
  let save,choices=[],shown;
  function draw(){
    const open=results.querySelector('.tk-choices')?.open;
    const check=shown=planTakeda(save,toggle.checked,db,choices);
    empty.hidden=!!check;
    loaded.hidden=!check;
    results.replaceChildren();
    if(!check){
      empty.replaceChildren(save?'Refresh your numbered save in the ':'Import a numbered save in the ',
        link('Save tracker','tracker'),' to simulate the fight, check your HP after Maragi and see what to buy.');
      return;
    }
    const route=committedRoute(save);
    if(route==='snow'||(route==='sebec'&&hasBit(save.flags,TAKEDA_CLEAR))){
      results.append(node('p',route==='snow'?'This is a Snow Queen save. The fight only happens on the SEBEC route.':
        'You’ve already beaten Takeda in this save. The comparison uses your current party.','tk-context'));
    }
    const list=node('ul',null,'tk-team');
    list.append(...check.rows.map(fighter));
    const scope=node('p','This estimate uses your starting Personas. It skips enemy turns, Persona changes, healing, weapons, buffs and status effects.','tk-scope');
    if(check.rows.some(r=>r.hits))scope.append(' Spells use your weapon’s Hit stat. Each target gets a separate roll.');
    const estimate=node('details',null,'tk-estimate');
    estimate.open=true;
    estimate.append(node('summary','Spell damage and hit chances'),projection(check),scope,list);
    const ui={check,skill,item,persona,gear,powerNames:db.powerNames,estimate,names:check.rows.map(({m})=>m.name||tracker.members[m.id].name),
      portrait:i=>tracker.members[check.rows[i].m.id].thumbnail};
    let picker=toggle.checked&&personaChoices(ui,choices);
    if(picker){
      picker.open=!!open;
      results.append(picker);
    }
    const stock=supplies(check,save);
    // Keep estimates and the Auto labels in sync with the winning loadout.
    // Auto remains automatic if the player changes another setting.
    ui.includeCarried=toggle.checked;
    ui.choices=choices;
    ui.showPlan=plan=>{
      shown=ui.check=plan;
      const updated=personaChoices(ui,choices);
      if(picker&&updated){
        updated.open=picker.open;
        picker.replaceWith(updated);
        picker=updated;
      }
      list.replaceChildren(...plan.rows.map(fighter));
      estimate.querySelector('.tk-forecast').replaceWith(projection(plan));
      scope.textContent='This estimate covers your starting spells only. The battle plan also checks enemy turns, weapons, physical skills, healing and status effects.';
      stock.replaceWith(supplies(plan,save));
    };
    results.append(simulation(ui,save,db,signal),estimate,stock);
  }
  results.addEventListener('change',event=>{
    const input=event.target;
    if(!input.matches('.tk-choices select'))return;
    const {slot,choice}=input.dataset;
    const entry=choices[slot]??={round:1};
    if(choice==='change'&&input.value!==''&&entry.start==null){
      const {m,active}=shown.rows[slot];
      entry.start=m.personas.indexOf(active);
    }
    entry[choice]=input.value===''?null:Number(input.value);
    if(choice==='start'&&entry.change!=null){
      const active=planTakeda(save,true,db,choices).rows[slot].active;
      if(save.members[slot].personas[entry.change]===active)entry.change=null;
    }
    draw();
    results.querySelector('[data-slot="'+slot+'"][data-choice="'+choice+'"]')?.focus({preventScroll:true});
  },{signal});
  toggle.addEventListener('change',draw,{signal});
  observeSlot(({data,slot})=>{
    if(save!==data)choices=[];
    save=data;
    const number=slot?.match(/(\d{4})$/)?.[1];
    get('slot').textContent=number?'Party · Slot '+number:'Party';
    toggle.parentElement.hidden=!data?.members?.some(m=>m.personas?.some((p,i)=>i!==m.equipped&&canInvoke(m,p)));
    draw();
  },signal);
}
