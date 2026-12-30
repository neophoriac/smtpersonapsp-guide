import {chooseEncounter} from '../psp/party-encounter.mjs';
import {address} from '../guide/reader-address.js';
import {setArtwork} from '../guide/art-size.mjs';
// The Party page. It draws the members of the tracker's slot save into the page's
// [data-party-roster]: one tab per member, and a character sheet for the selected
// one. It reads the session and never writes it.
import {skillKey} from '../compendium/skill-links.mjs';
import party from './party-data.mjs';
import {node,link} from '../tracker/tracker-dom.mjs';
import {setupCollections} from './party-collections.mjs';
import {drawFormations} from './party-formations.mjs';

const {words:w,names,equipment}=party;
const say=(text,values)=>text.replace(/\{(\w+)\}/g,(_,k)=>values[k]);
const number=n=>n.toLocaleString('en-US');
const personaName=p=>names.personas[p.id].name;
const equippedOf=m=>m.equipped===null?null:m.personas[m.equipped];

function meter(label,[now,max]){
  const row=node('div',null,'save-meter');
  const bar=node('progress');
  bar.max=max;bar.value=now;
  bar.setAttribute('aria-label',label);
  row.append(node('span',label),node('strong',number(now)+' / '+number(max)),bar);
  return row;
}
// A Persona's five stats as a compact table.
function stats(values){
  const table=node('table',null,'party-stats');
  const head=table.createTHead().insertRow(),row=table.createTBody().insertRow();
  values.forEach((value,i)=>{
    const th=node('th'),abbr=node('abbr',w.statNames[i]);
    th.scope='col';th.setAttribute('aria-label',w.statTitles[i]);
    abbr.dataset.tip=w.statTitles[i];
    th.append(abbr);head.append(th);
    row.insertCell().textContent=value;
  });
  return table;
}
// A member's stats as bars out of 99. A tick and a note mark a lower base value.
function statBars(values,base){
  const bars=node('div',null,'party-bars');
  bars.setAttribute('role','list');
  bars.setAttribute('aria-label',w.stats);
  values.forEach((value,i)=>{
    const raised=base[i]!==value;
    const row=node('div',null,'party-bar'),track=node('span',null,'party-track'),fill=node('i');
    row.setAttribute('role','listitem');
    row.setAttribute('aria-label',w.statTitles[i]+' '+value+(raised?', '+w.base.toLowerCase()+' '+base[i]:''));
    fill.style.width=value+'%';
    track.append(fill);
    if(raised){
      const tick=node('b');
      tick.style.left=base[i]+'%';
      track.append(tick);
    }
    const label=node('abbr',w.statNames[i]);
    label.dataset.tip=w.statTitles[i];
    row.append(label,track,node('strong',String(value)));
    if(raised)row.append(node('small',w.base+' '+base[i]));
    bars.append(row);
  });
  return bars;
}
function facts(labels,values,style){
  const list=node('dl',null,style);
  labels.forEach((label,i)=>{
    const row=node('div');
    row.append(node('dt',label),node('dd',values[i]));
    list.append(row);
  });
  return list;
}
function gear(ids){
  const list=node('dl',null,'party-gear');
  ids.forEach((id,i)=>{
    const row=node('div'),dd=node('dd');
    const item=equipment[id];
    if(item){
      const a=link(item[0],item[2]);
      a.className='stock-item';
      a.style.setProperty('--frame',item[1]);
      dd.append(a);
    }else dd.append(node('span',id?'#'+id:w.none,'party-none'));
    row.append(node('dt',w.slots[i]),dd);
    list.append(row);
  });
  return list;
}
function skill(id){
  const name=names.skills[id];
  const a=link(name,'skills/'+skillKey(name));
  a.className='skill-link';
  return a;
}
function skills(ids,style){
  const list=node('ul',null,style);
  for(const id of ids){const li=node('li');li.append(skill(id));list.append(li);}
  return list;
}
// Magic attack and defense side by side, then SP per skill, the member's affinity
// and, below rank 8, the points still needed for the next rank. The game stores
// that last value only after a battle, so count it from the rank's step instead.
function personaFacts(p,owner){
  const labels=[w.battleNames[6],w.battleNames[7],w.spCost,w.affinity];
  const values=[number(p.magic[0]),number(p.magic[1]),number(p.spCost),w.affinityNames[p.affinity[owner-1]]];
  if(p.rank<8){
    labels.push(w.nextRank);
    values.push(number(names.rankSteps[p.rank]-p.points[1]));
  }
  return facts(labels,values,'party-facts');
}
// One Persona as a disclosure. The summary names it and lists its skills; opening
// it shows the full card. The equipped Persona starts open.
function persona(p,equipped,owner){
  const card=node('details',null,'party-persona');
  card.open=equipped;
  const summary=node('summary'),name=node('span',personaName(p),'party-persona-name');
  if(equipped){
    card.dataset.equipped='';
    name.append(' ',node('span',w.equipped,'party-badge'));
  }
  const preview=node('span',p.skills.length?null:w.noSkills,'party-persona-skills');
  p.skills.forEach((id,i)=>preview.append(i?' · ':'',skill(id)));
  summary.append(name,node('span',say(w.persona,{arcana:names.arcana[p.arcana],level:p.level,rank:p.rank}),'party-meta'),
    preview);
  const body=node('div',null,'party-persona-body');
  body.append(personaFacts(p,owner),stats(p.stats));
  body.append(p.skills.length?skills(p.skills,'party-skills'):node('p',w.noSkills,'party-meta'));
  if(p.pending.length){
    body.append(node('p',w.pending,'party-pending-label'),skills(p.pending,'party-skills party-pending'));
  }
  card.append(summary,body);
  return card;
}
// EXP still needed for the next Persona level, on the same curve as levels.
function personaNext(m){
  if(m.personaLevel>=99)return w.maxPersonaLevel;
  const total=names.exp.slice(0,m.personaLevel).reduce((a,b)=>a+b,0);
  return say(w.personaNext,{n:number(total-m.personaExp)});
}
// The protagonist's names come from the save; everyone else keeps the cast name.
const fullName=(m,cast,saved)=>m.id===1&&saved?.first?say(w.fullName,saved).trim():cast[m.id].name;

// Identity, vitals and stats on the left; Personas on the right; battle values and
// equipment across the bottom.
function sheet(m,cast,saved){
  const person=cast[m.id],on=equippedOf(m);
  const id=node('div',null,'party-id'),title=node('h2');
  title.append(link(fullName(m,cast,saved),'characters/'+person.id));
  id.append(title);
  if(m.name)id.append(node('p',say(w.nickname,{name:m.name}),'party-meta'));
  id.append(node('p',say(w.level,{n:m.level})+(on?' · '+personaName(on):''),'party-meta'),
    meter(w.hp,m.hp),meter(w.sp,m.sp),
    node('p',say(w.exp,{n:number(m.exp)})+' · '+(m.next?say(w.next,{n:number(m.next)}):w.maxLevel),'party-meta'),
    node('p',[say(w.personaLevel,{n:m.personaLevel}),say(w.personaExp,{n:number(m.personaExp)}),personaNext(m)].join(' · '),'party-meta'),
    node('p',w.personaLevelNote,'party-note'),
    node('h3',w.stats),statBars(m.stats,m.base),node('p',w.statsNote,'party-note'));
  const right=node('div',null,'party-personas');
  right.append(node('h3',w.personas));
  const owned=m.personas.map((p,i)=>p&&persona(p,i===m.equipped,m.id)).filter(Boolean);
  // The equipped Persona leads.
  owned.sort((a,b)=>('equipped' in b.dataset)-('equipped' in a.dataset));
  if(owned.length)right.append(...owned);
  else right.append(node('p',w.noPersonas,'party-meta'));
  const split=node('div',null,'party-split'),battle=node('div'),gearColumn=node('div');
  battle.append(node('h3',w.battle),facts(w.battleNames,m.combat.map(number),'party-battle'));
  gearColumn.append(node('h3',w.equipment),gear(m.equipment));
  split.append(battle,gearColumn);
  return [id,right,split];
}

// Roving-focus tabs: arrow keys, Home and End move between members and show them.
function tabs(members,cast,saved,select){
  const list=node('div',null,'party-tabs');
  list.setAttribute('role','tablist');
  list.setAttribute('aria-label',w.tabs);
  const buttons=members.map((m,i)=>{
    const b=node('button',null,'party-tab'),img=node('img'),text=node('span');
    const name=fullName(m,cast,saved),level=say(w.level,{n:m.level});
    b.type='button';b.id='party-tab-'+m.id;b.dataset.member=m.id;
    b.setAttribute('role','tab');b.setAttribute('aria-controls','party-panel');
    b.setAttribute('aria-label',name+', '+level);
    setArtwork(img,cast[m.id].image);img.alt='';
    // Narrow tabs swap the full name for the short name the game shows.
    const strong=node('strong');
    strong.append(node('span',name,'party-tab-full'),node('span',m.name||cast[m.id].name.split(' ')[0],'party-tab-short'));
    text.append(strong,node('small',level));
    b.append(img,text);
    b.addEventListener('click',()=>select(i));
    b.addEventListener('keydown',e=>{
      const step={ArrowRight:1,ArrowDown:1,ArrowLeft:-1,ArrowUp:-1}[e.key];
      const to=e.key==='Home'?0:e.key==='End'?members.length-1:step?(i+step+members.length)%members.length:null;
      if(to===null)return;
      e.preventDefault();
      select(to);
      buttons[to].focus();
    });
    list.append(b);
    return b;
  });
  return {list,buttons};
}

// Selects the tab of character `id` if the party has one, and returns it for the caller to focus.
export function openPartyMember(page,id){
  const tab=page.querySelector('[data-party-roster] [role=tab][data-member="'+CSS.escape(id)+'"]');
  tab?.click();
  return tab;
}

// cast: the tracker's member list, indexed by character ID (name, portrait, Characters entry).
export function setupParty(guide,cast){
  const page=guide?.querySelector('[data-page=party]');
  if(!page)return null;
  const roster=page.querySelector('[data-party-roster]');
  const formations=page.querySelector('[data-formations]');
  const collections=setupCollections(page,cast,skill);
  let shown,current=null;
  return function draw(state){
    const save=state.data;
    if(save===shown)return;
    shown=save;
    // Snapshots from an earlier tracker lack some fields; ask for a new read instead of guessing.
    const ready=!!save?.members&&!!save.names&&save.members.every(m=>Number.isInteger(m.personaLevel)&&
      m.personas.every(p=>!p||Array.isArray(p.points)));
    page.querySelector('[data-party-empty]').hidden=!!save;
    page.querySelector('[data-party-stale]').hidden=!save||ready;
    collections(ready?save:null);
    drawFormations(formations,ready?save:null,cast,chooseEncounter);
    if(!ready){
      roster.replaceChildren();
      return;
    }
    const {members,names:saved}=save;
    const panel=node('section',null,'party-member');
    panel.id='party-panel';
    panel.setAttribute('role','tabpanel');
    const {list,buttons}=tabs(members,cast,saved,select);
    function select(i,announce=true){
      buttons.forEach((b,j)=>{
        b.setAttribute('aria-selected',String(i===j));
        b.tabIndex=i===j?0:-1;
      });
      const m=members[i];
      current=m.id;
      if(announce)address(page,String(m.id));
      panel.dataset.member=m.id;
      panel.setAttribute('aria-labelledby',buttons[i].id);
      panel.replaceChildren(...sheet(m,cast,saved));
    }
    roster.replaceChildren(list,panel);
    // A newer read keeps the member already on screen when they are still in the party.
    const linked=/^#party\/(\d+)$/.exec(location.hash);
    select(Math.max(0,members.findIndex(m=>m.id===(linked?Number(linked[1]):current))),false);
  };
}
