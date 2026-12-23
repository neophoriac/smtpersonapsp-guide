import {node} from '../../tracker/tracker-dom.mjs';
import {activeCells,limit,openingOrders,prepareFight} from './takeda-battle.mjs';
import {partyWide} from './takeda-recovery.mjs';
import {potentialFor} from './takeda-potentials.mjs';
import {danger,disabled} from './takeda-support.mjs';
import {noTarget,partyOptions,savedLayouts,coverage} from './takeda-options.mjs';
import {trials} from './takeda-trials.mjs';

const pct=n=>Math.round(n*100)+'%';
const label=row=>row.name+({support:' · Support',risk:' · Risky moves'}[row.policy.tactics]||'');
const advice={
  65:'Use on a wounded ally to keep enemies from targeting them. They can’t cast while hidden, and an area spell can hit harder.',
  66:'A fallen ally can use weapons at 0 HP. They can’t cast or keep the party in the fight alone.',
  67:'The ally can counter physical hits with a weapon if the attacker is in reach.',
  68:'The ally attacks on their own. They hit harder with a melee weapon but lose all evasion.',
  69:'The Persona casts on its own with higher Magic Attack. You can’t pick the spell.',
  70:'Boosts the ally’s stats near a full moon. Near a new moon it lowers them instead.',
  87:'Raises Attack for weapons and physical skills. Cast up to twice.',
  88:'Raises Defense against ordinary attacks. It won’t reduce damage from skills.',
  89:'Raises Hit for weapons and physical skills. Cast up to twice.',
  93:'Reflects spells for the rest of this round.',
  94:'Reflects physical hits for the rest of this round.',
  104:'Cures Paralyze so the ally can act again.',
  105:'Cures Stone so the ally can act again.',
  109:'The caster falls to restore full HP to the other living allies. This won’t revive anyone.',
  142:'Reflects spells through the end of the next round.',
  143:'Reflects physical hits through the end of the next round.',
  223:'Base damage is twice the caster’s current HP per enemy. The caster falls even if the attack misses.'
};
const riskUse={
  68:' on a healthy ally who can reach the enemy with a melee weapon',
  69:' on an ally with a damaging spell and enough SP for two casts',
  109:' if two other allies are at half HP or less and nobody can heal the group',
  223:' when you have high HP and another ally can keep fighting'
};
const unable=condition=>condition===14?'Paralyzed · can’t act':'Turned to stone · can’t act';
const ratio=(value,total)=>value.toLocaleString('en-US')+' / '+total.toLocaleString('en-US');
const difficulty=['Normal','Beginner','Expert'];
function disclosure(title){
  const box=node('details');
  box.append(node('summary',title));
  return box;
}

function positions(team,names,portrait){
  const box=node('figure',null,'tk-positions');
  const grid=node('div');
  for(let i=0;i<25;i++){
    const cell=node('span'),actor=team.find(p=>p.cell===i);
    if(actor){
      const image=node('img');
      image.src=portrait(actor.slot);
      image.alt=names[actor.slot];
      image.width=image.height=32;
      cell.append(image);
    }
    grid.append(cell);
  }
  box.append(node('figcaption','Toward the enemies ↑'),grid);
  return box;
}

function comparison(scores,top,focused,screened,pilot,ui){
  const details=disclosure('Compare plans and test limits');
  if(screened)details.append(node('p','The guide tried '+screened+' extra setup'+(screened===1?'':'s')+' in '+pilot+' fights each. The strongest of those joined the comparison below.'));
  if(scores.some(s=>s.policy.tactics)){
    details.append(node('p','Support plans add protection and stat boosts. Risky plans also allow an ally to act on their own or fall to help the party. Each is compared with plans that use attacks, recovery and Makakaja.'));
    details.append(node('p','Mador lets the game pick an attack spell. The plan avoids allies who could waste a turn casting Curse or Miracle. Without enough SP, a Berserk ally defends.'));
  }
  const extra=scores.find(row=>row.custom);
  if(extra){
    const changes=node('p','New Personas · ');
    let first=true;
    extra.check.rows.forEach(({active},i)=>{
      if(active===scores[0].check.rows[i].active)return;
      changes.append(first?'':', ',ui.names[i],' with ',ui.persona(active));
      first=false;
    });
    details.append(changes);
  }
  const table=node('table');
  table.append(node('caption','First '+scores[0].total+' battles per plan'));
  const header=table.createTHead().insertRow();
  for(const name of ['Layout','Heal at','Wins','No KO']){
    const th=node('th',name);th.scope='col';header.append(th);
  }
  const body=table.createTBody();
  for(const row of scores){
    const tr=body.insertRow(),title=node('th',label(row));
    title.scope='row';tr.append(title);
    for(const n of [pct(row.policy.heal),row.wins,row.clean])tr.insertCell().textContent=n;
    if(row.policy===top.policy)tr.className='tk-picked';
  }
  details.append(table,
    node('p','Each plan faces the same starting rolls. When win counts are within 1% of the best result, the guide favors the plan with more wins without a knockout. It then tests that plan on new rolls.'),
    node('p','In the main trials, enemies choose a random target in range for a single attack or the center of an area spell. For a burst, the first target depends on position. The rest follow party order, skipping fallen allies.'),
    node('p','What if enemies focused on injured allies? In this separate test, single attacks and area spells targeted the ally in range with the lowest percentage of HP. Bursts kept their usual order. Your party won '+focused.wins+' of '+focused.total+' battles, '+focused.clean+' without a knockout.'),
    node('p','The simulator rolls turn order, misses and critical hits. It checks weapon reach again when a row moves forward, tracks Blind and Terror, and lets hidden potentials trigger. It spends only the SP and items available to your party.'),
    node('p','Each time you summon a Persona, it earns 3 Rank points. If its level is more than 3 above the enemies’ average at the start of the round, it earns 1 instead. A Rank gain can improve stats, teach a skill or unlock a hidden potential.'),
    node('p','The battle log gives the row and column for each revival. Count rows from the front and columns from the left. The guide tries the ally’s old square first, then the next free row in that column.'),
    node('p','The guide compares weapons, spells and physical skills each round. It favors attacks likely to deal the most damage to enemies still in reach. You can schedule one Persona change per ally. Other plans can still win.'));
  return details;
}

function promotion(ui,card,gain){
  const line=node('small');
  line.append(ui.persona(card),' reached Rank '+gain.rank);
  if(gain.learned)line.append(' and learned ',ui.skill(gain.learned));
  const stats=['St','Vi','Dx','Ag','Lu','MA','MD'];
  const changes=gain.increases.flatMap((n,i)=>n>0?[stats[i]+' +'+n]:[]);
  if(changes.length)line.append(' ('+changes.join(', ')+')');
  line.append('.');
  if(gain.unlocked)line.append(' '+ui.powerNames[gain.unlocked]+' can now trigger.');
  return line;
}

function replayView(replay,ui,team){
  const {names,skill,item,gear,powerNames}=ui;
  const box=disclosure(replay.won?'See one simulated win, turn by turn':'See one attempt, turn by turn');
  const who=i=>i<5?names[i]:i===7?'Takeda':'Agent '+({5:'A',6:'B',8:'C',9:'D'})[i];
  const outcome=e=>{
    if(e.status==='Puppet'&&e.cell!=null)return who(e.target)+' · Puppet in row '+(Math.floor(e.cell/5)+1)+', column '+(e.cell%5+1);
    if(e.relief)return who(e.target)+' · '+e.relief;
    if('heal' in e){
      const parts=[];
      if(e.heal||!('sp' in e))parts.push('+'+e.heal+' HP');
      if(e.sp)parts.push('+'+e.sp+' SP');
      if(e.cell!=null)parts.push('row '+(Math.floor(e.cell/5)+1)+', column '+(e.cell%5+1));
      if(e.cure)parts.push('cured of ailments');
      return who(e.target)+' '+(parts.join(' · ')||'already at full SP');
    }
    const action=e.miss?'miss':e.status||('absorb' in e?'absorbed '+e.absorb:
      'reflect' in e?'reflected '+e.reflect:'−'+e.damage+' HP'+(e.crit?' (critical)':'')+(e.terror?' · Terror':'')+(e.ko?' · KO':''));
    return who(e.target)+' '+action;
  };
  box.append(node('p',replay.won?'This win took the usual number of rounds for this plan.':
    replay.lost?'No ally could act at the end of round '+replay.round+'.':'This attempt reached the '+limit+'-round limit.'));
  box.append(node('p','Agents A and B start in front, C and D behind Takeda. A and C are on the left.'));
  for(const p of team)if(p.openingRank){
    const opening=node('p','Before round 1, '+who(p.slot)+' cast ');
    opening.append(skill(80),'. ',promotion(ui,{id:p.persona},p.openingRank));
    box.append(opening);
  }
  replay.log.forEach(({entries,hp,sp,puppets},i)=>{
    const foes=hp.slice(-5);
    const remaining=foes.filter(Boolean).length;
    const state=!remaining?'Victory':i===replay.log.length-1?(replay.lost?'Defeat':'Round limit'):
      remaining+(remaining===1?' foe':' foes')+' left';
    const round=disclosure('Round '+(i+1)+' · '+state);
    const list=node('ol');
    for(const step of entries){
      const line=node('li');
      line.append(node('strong',who(step.slot)),' · ');
      if(step.counter)line.append('Counter · ');
      if(step.auto)line.append(step.auto===68?'Fury · ':'Berserk · ');
      if(step.disabled)line.append(unable(step.disabled));
      else if(step.condition)line.append(step.condition===13?'Poison':'Sick');
      else if(step.change)line.append('Changed to ',ui.persona({id:step.change}));
      else if(step.power){
        line.append('Automatic · ',step.power===16?skill(110):powerNames[step.power]);
      }else line.append(step.unreachable?'Target out of reach':step.guard?'Defend':step.weapon?gear(step.weapon):step.item?item(step.item):step.id?skill(step.id):'Attack');
      if(!step.item&&advice[step.id]&&!step.unreachable&&!step.events)line.append(node('small',advice[step.id]));
      if(step.immune)line.append(node('small','No effect on these enemies.'));
      if(step.events)line.append(node('small',step.events.length?step.events.map(outcome).join(', '):'No hits'));
      if(step.gain)line.append(promotion(ui,{id:step.persona},step.gain));
      if(step.power===64){
        const reset=node('small');
        reset.append(ui.persona({id:step.persona}),' dropped to Rank 1');
        if(step.retained)reset.append(' and kept only ',skill(step.retained));
        reset.append('. It can’t earn more Rank points this fight.');
        line.append(reset);
      }
      list.append(line);
    }
    round.append(list,node('p',names.map((n,k)=>n+' '+(hp[k]?hp[k]+' HP / '+sp[k]+' SP':puppets[k]?'Puppet · 0 HP':'KO')).join(' · '),'tk-scope'));
    if(remaining)round.append(node('p',foes.map((n,k)=>n?who(k+5)+' '+n+' HP':'').filter(Boolean).join(' · '),'tk-scope'));
    box.append(round);
  });
  return box;
}

function render({scores,result:r,focused,replay,attempt,screened,pilot},ui){
  const {team}=r.layout,{names,portrait,skill,item,persona,gear,powerNames,check}=ui;
  const view=node('section',null,'tk-result');
  const won=r.wins>0;
  const head=node('h3',won?'Your battle plan':'No win in these trials');
  head.tabIndex=-1;
  const summary=node('div',null,'tk-totals');
  for(const [name,value] of [['Wins',ratio(r.wins,r.total)],['Wins without a KO',String(r.clean)],['Typical win',won?r.rounds+' round'+(r.rounds===1?'':'s'):'—']]){
    const fact=node('div');
    fact.append(node('small',name),node('strong',value));summary.append(fact);
  }
  view.append(head,summary);
  const scope=node('p',difficulty[r.layout.difficulty]+' difficulty · Simulation prototype. Your save can’t predict the rolls you’ll get in battle.','tk-scope');
  if(r.unfinished)scope.append(' Battles still going after '+limit+' rounds count as unfinished ('+r.unfinished+').');
  if(r.agents)scope.append(' In a typical win, the last Agent falls in round '+r.agents+'.');
  view.append(scope);
  if(r.custom)view.append(node('p','Equip the Personas listed below before entering. The spell estimates and supply advice now use this lineup.'));
  const cards=check.rows.flatMap(row=>[row.active,row.change?.card]).filter(Boolean);
  const known=new Set(cards.flatMap(p=>p.skills));
  const {absent,ineffective}=coverage(cards,r.layout.db);
  function note(label,ids){
    if(!ids.length)return;
    const line=node('p',label+' · ','tk-scope');
    ids.forEach((id,i)=>line.append(i?', ':'',skill(id)));
    view.append(line);
  }
  note('Skills the simulator skips',absent);
  note('Takeda and the Agents are immune',ineffective.filter(id=>!noTarget[id]));
  for(const id of ineffective)if(noTarget[id]){
    const line=node('p',null,'tk-scope');
    line.append(skill(id),' · ',noTarget[id]);
    view.append(line);
  }
  const used=new Set(r.casts.flat(2));
  for(const id of [109,223,68,69]){
    if(!known.has(id)&&!used.has(id))continue;
    const warning=node('p',null,used.has(id)?'tk-risk':'tk-scope');
    warning.append(skill(id),used.has(id)?' · ':' wasn’t used in this plan. ',advice[id]);
    view.append(warning);
  }
  if(used.has(68)||used.has(69)||used.has(67))view.append(node('p','The game chooses automatic attacks and counters. Their targets and timing can differ from this estimate.','tk-scope'));
  if(!won||r.wins<r.total*.8)view.append(node('p','This plan struggled. Check your HP and SP, bring healing items and try other Personas. These trials cover only a few ways to fight.'));
  const setup=node('div',null,'tk-setup'),text=node('div');
  const layoutName=r.name.startsWith('Formation ')?'Switch to '+r.name:'Use this formation';
  text.append(node('strong',!won?'Formation tested':r.changed?layoutName:'Keep your saved formation'));
  if(r.changed){
    for(let i=0;i<5;i++){
      const row=team.filter(x=>Math.floor(x.cell/5)===i).sort((a,b)=>a.cell-b.cell);
      if(row.length)text.append(node('p',(['Front','Second','Middle','Fourth','Back'][i])+' row · '+
        row.map(a=>names[a.slot]+([' on the left',' just left of center',' in the center',' just right of center',' on the right'][a.cell%5])).join(', ')));
    }
  }
  text.append(node('p','At the start of each round, revive fallen allies first. Heal anyone at '+pct(r.policy.heal)+' HP or lower, starting with the most injured.'));
  setup.append(text,positions(team,names,portrait));view.append(setup);
  const instructions=node('ul');
  const priority=team.slice().sort((a,b)=>a.priority-b.priority);
  const medics=priority.filter(p=>!disabled(p)&&p.change?.round!==1).filter(p=>p.skills.some(id=>id>=95&&id<=100)&&p.sp>=p.cost||
    [1,2,3,16,27].some(id=>r.layout.bag[id]));
  const first=openingOrders(r.layout,r.policy);
  const guide=node('p');
  if(medics.length){
    guide.append('Have ',node('strong',names[medics[0].slot]),' handle healing first.');
    if(medics.length>1)guide.append(' If more allies need help, use '+names[medics[1].slot]+' next.');
  }else if(team.some(p=>p.change?.round===1))guide.append('Anyone changing Personas in round 1 has to wait until the next round to heal.');
  else guide.append('Bring healing items before entering.');
  view.append(guide);
  for(const p of team){
    const row=check.rows[p.slot],line=node('li'),order=first.get(p);
    const [before,after]=r.casts[p.slot];
    const boost=before.includes(90);
    const attacks=ids=>ids.filter(id=>id!==223&&(r.layout.db.spells[id]||r.layout.db.strikes[id]||r.layout.db.breaths[id]));
    function describe(box,ids,known){
      ids.forEach((id,i)=>{
        if(i)box.append(i===ids.length-1?' or ':', ');
        box.append(skill(id));
        if(r.layout.db.spells[id]?.area)box.append(' centered on Takeda');
        if(!known.includes(id))box.append(' after learning it');
      });
    }
    line.append(node('strong',names[p.slot]),' · ',persona(row.active),' · ');
    if(order.disabled){
      line.append(unable(order.disabled));
    }else if(order.change){
      line.append('Change to ',persona(order.change),' in round 1');
    }else{
      if(p.sp<p.cost&&(p.group||p.finish))line.append('Restore SP before casting. ');
      if(boost)line.append('Use ',skill(90),' up to twice when nobody needs healing. ');
      const used=p.weapons.filter(w=>r.weapons[p.slot]&(w.type<8?1:2));
      const moves=attacks(before);
      for(const id of before.filter(danger))line.append(p.skills.includes(id)?'Use ':'Once learned, use ',skill(id),riskUse[id],'. ');
      if(moves.length){
        line.append('Attack with ');
        describe(line,moves,p.skills);
      }else if(!used.length)line.append(before.some(id=>advice[id]&&!danger(id))?'Use the skills below':before.some(danger)?'Otherwise, heal or defend':boost?'Then heal or defend':'Heal or defend');
      if(used.length){
        if(moves.length)line.append('. For a weapon attack, use ');
        else line.append(boost?'Then use ':'Use ');
        used.forEach((w,i)=>line.append(i?' or ':'',gear(w.id)));
        line.append(' against foes in reach');
      }
    }
    line.append('.');
    if(order.weapon||order.strike){
      const open=node('small','Round 1 · ');
      const enemy=['front left Agent','front right Agent','Takeda','back left Agent','back right Agent'][order.first.pos];
      open.append(order.weapon?gear(order.weapon.id):skill(order.id),order.strike?.sacrifice?' on all enemies':' on '+enemy);
      line.append(open);
    }else if(order.target){
      const open=node('small','Round 1 · ');
      open.append(order.item?item(order.item):skill(order.id),
        partyWide(order.id)||order.item===11?' for everyone':' on '+names[order.target.slot]);
      line.append(open);
    }
    if(!order.target&&!order.weapon&&!order.strike&&!order.change&&!order.disabled){
      const open=node('small','Round 1 · ');
      open.append(order.guard?'Defend':skill(order.id));
      if(order.aim)open.append(' on ',['front left Agent','front right Agent','Takeda','back left Agent','back right Agent'][order.aim.pos]);
      line.append(open);
    }
    function explain(ids,known,afterChange){
      for(const id of ids){
        if(!advice[id]||danger(id))continue;
        const note=node('small',afterChange?'After the change · ':'');
        note.append(skill(id),known.includes(id)?' · ':' (once learned) · ',advice[id]);
        line.append(note);
      }
    }
    explain(before,p.skills,false);
    function powerNote(power,count){
      if(!power)return;
      const {code,blocked}=power;
      const note=node('small');
      if(code===16)note.append(skill(110));else note.append(powerNames[code]);
      const locked=power.needsRank;
      note.append(' · ',locked?'Can trigger once this Persona reaches Rank 6.':blocked||'Triggered automatically in '+count+' of '+r.total+' battles.');
      if(locked&&count)note.append(' Triggered in '+count+' of '+r.total+' battles.');
      if(code===64&&(!blocked||count))note.append(' Restores full HP but resets the Persona to Rank 1.');
      line.append(note);
    }
    powerNote(p.power,r.powers[p.slot]);
    if(p.change){
      const {card,round}=p.change;
      const next=node('small');
      if(round!==1)next.append('Round '+round+' · Change to ',persona(card),'. ');
      const done=r.switches[p.slot];
      next.append(done?'Changed in '+ratio(done,r.total)+' battles.':'This change never took place.'+(round>1?' Try an earlier round.':''));
      const moves=attacks(after);
      if(done)for(const id of after.filter(danger))next.append(card.skills.includes(id)?' Use ':' Once learned, use ',skill(id),riskUse[id],'.');
      if(done&&moves.length){
        next.append(' With enough SP, use ');
        describe(next,moves,card.skills);
        next.append(' ('+card.spCost+' SP per cast).');
      }
      line.append(next);
      if(done)explain(after,card.skills,true);
      if(done)powerNote(potentialFor(row.m,card,r.layout.db),r.later[p.slot]);
    }
    instructions.append(line);
  }
  view.append(instructions);
  if(!team.some(p=>p.power||p.change&&potentialFor(check.rows[p.slot].m,p.change.card,r.layout.db)))view.append(node('p','None of these Personas has a hidden potential.','tk-scope'));
  const supplies=node('p');
  const stock=Object.entries(r.used);
  if(stock.length){
    supplies.append('Allow for ');
    stock.forEach(([id,n],i)=>supplies.append(i?', ':'',item(+id),' ×'+n));
    supplies.append('. Each quantity covered at least 9 in 10 trials. Keep a revive handy for unlucky turns.');
    view.append(supplies);
  }
  if(team.some(p=>!p.card))view.append(node('p','Some Personas have no saved Rank points. Their Rank stays fixed in these trials. Reload a numbered save to include Rank gains.','tk-scope'));
  view.append(replayView(replay||attempt,ui,team));
  view.append(comparison(scores,r,focused,screened,pilot,ui));
  return view;
}

export function simulation(ui,save,db,signal){
  const block=node('div',null,'tk-sim');
  const start=prepareFight(ui.check,save,db);
  if(!start){
    const refresh=!save.formations||!ui.check.stock||save.difficulty==null;
    const reason=refresh?'Reload a numbered save in the Save tracker to include formation, difficulty and supplies.':
      !activeCells(save)?'Your save has no complete active formation. Place every party member on the grid in the game, save and import that save again.':
      save.members.every(m=>[14,15].includes(m.ailment?.[0]))?'Nobody can act. Cure Paralyze or Stone before the fight.':
      save.members.some(m=>m.ailment&&![0,9,11,13,14,15,16].includes(m.ailment[0]))?'This starting ailment isn’t covered. Cure it in the game, save and import the new slot.':
      ui.check.rows.some(r=>!r.after&&r.m.hp[0])?'An ally would fall during the opening. Heal or cure them before entering the office, then import the new save.':
      ui.check.rows.some(r=>!r.after)?'Revive fallen allies before entering the office. Save and import that save again to run the simulation.':
      'Equip each character with a weapon and a Persona they can use. Then save and import that save again.';
    block.append(node('p',reason,'tk-scope'));
    return block;
  }
  const run=node('button','Simulate fight');
  run.type='button';
  const description='Prototype · '+difficulty[start.difficulty]+(ui.includeCarried?' · Compare Personas, formations and healing plans':' · Compare formations and healing plans');
  const info=node('span',description);
  info.setAttribute('role','status');
  const controls=node('div',null,'tk-run');
  controls.append(run,info);block.append(controls);
  run.addEventListener('click',()=>{
    if(run.disabled)return;
    run.disabled=true;
    const parties=partyOptions(ui.check,save,db,ui.includeCarried,ui.choices);
    const search={check:ui.check,saved:savedLayouts(start,save),parties};
    let worker,frame;
    function cleanup(){
      worker?.terminate();
      worker=null;
      if(frame!=null)cancelAnimationFrame(frame);
      signal.removeEventListener('abort',cleanup);
    }
    function current(){
      if(!signal.aborted&&block.isConnected&&block.getClientRects().length)return true;
      cleanup();
      run.disabled=false;
      info.textContent=description;
      return false;
    }
    function complete(value){
      cleanup();
      if(value.result.custom)ui.showPlan(value.result.check);
      const result=render(value,ui);
      controls.replaceWith(result);
      ui.estimate.open=false;
      if(block.getClientRects().length&&document.activeElement===document.body)result.querySelector('h3').focus({preventScroll:true});
    }
    // Local file previews and browsers that block module workers can
    // run the same iterator in small batches on the main thread.
    function fallback(){
      if(!current()||frame!=null)return;
      worker?.terminate();
      worker=null;
      const batch=trials(start,500,search);
      function tick(){
        if(!current())return;
        const until=performance.now()+7;
        let state;
        do{state=batch.next();}while(!state.done&&performance.now()<until);
        if(state.done)return complete(state.value);
        info.textContent='Testing your party… '+pct(state.value);
        frame=requestAnimationFrame(tick);
      }
      frame=requestAnimationFrame(tick);
    }
    info.textContent='Testing your party…';
    signal.addEventListener('abort',cleanup,{once:true});
    try{
      worker=new Worker(new URL('./takeda-worker.mjs',import.meta.url),{type:'module'});
      worker.onmessage=({data})=>{
        if(!worker||!current())return;
        if(data.result)return complete(data.result);
        info.textContent='Testing your party… '+data.progress+'%';
      };
      worker.onerror=event=>{event.preventDefault();fallback();};
      worker.onmessageerror=fallback;
      worker.postMessage({start,search});
    }catch{fallback();}
  });
  return block;
}
