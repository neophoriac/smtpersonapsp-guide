import data from './tracker-data.mjs';
import {committedRoute,createSaveSession,hasBit,recordedPoint} from '../saves/save-session.mjs';
import {setupBoard} from './tracker-board.mjs';
import {trackerView} from './tracker-lists.mjs';
import {bossAt} from './checklists/boss-state.mjs';
import {bindSources,drawSources,drawSyncTimes} from './tracker-sources.mjs';
import {folderPointer} from './tracker-sync-status.mjs';
import {setupOptional} from './checklists/optional.mjs';
import {ambrosiaStatus} from './checklists/ultimate-state.mjs';
import {storyChoices} from './story-choices.mjs';
import {node,link,mapLink} from './tracker-dom.mjs';
import {setupRewards,rewardBadge,specialTrap} from './checklists/reward-view.mjs';
import {setupReview} from './tracker-review.mjs';
import {boxKey,marked} from './checklists/collection-state.mjs';
import {createMapProgress} from '../atlas/map-progress.mjs';
import {renderCollection,rememberCollectionFocus} from './checklists/collection-controls.mjs';

const {w,points,members,milestones,locations,objects,pinBits,towers,shards}=data;
function clock(seconds){
  return [Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60].map(n=>String(n).padStart(2,'0')).join(':');
}
function moon(n){
  return n===0?w.newMoon:n===8?w.fullMoon:(n<8?w.waxing:w.waning)+' · '+Math.min(n,16-n)+'/8';
}
function meter(label,n,total){
  const row=node('div',null,'save-meter');
  const bar=node('progress');
  bar.max=total;bar.value=n;
  bar.setAttribute('aria-label',label);
  row.append(node('span',label),node('strong',n+' / '+total),bar);
  return row;
}
function saveDetails(page,save,route){
  const facts=page.querySelector('[data-save-details] .save-facts');
  facts.replaceChildren();
  function fact(label,value){
    const row=node('div'),dd=node('dd');
    dd.append(value);row.append(node('dt',label),dd);facts.append(row);
  }
  const location=locations[save.event];
  if(location)fact(w.savedAt,mapLink(location));
  fact(w.level,String(save.level));
  fact(w.time,clock(save.seconds));
  fact(w.money,'¥'+save.money.toLocaleString('en-US'));
  if(Number.isInteger(save.coins))fact('Casino coins',save.coins.toLocaleString('en-US'));
  fact(w.moon,moon(save.moon));
  if(route==='snow'&&save.towerRunning)fact(w.towerTime,clock(save.towerSeconds));
}
function snow(page,save){
  const set=n=>hasBit(save.flags,n);
  const stock=page.querySelector('[data-ambrosia]');
  stock.replaceChildren();
  const {held,traded}=ambrosiaStatus(save);
  for(const [key,n] of [['held',held],['traded',traded]]){
    if(n===undefined)continue;
    const row=node('div');
    row.append(node('dt',w[key]),node('dd',n));
    stock.append(row);
  }
  page.querySelector('[data-shards]').replaceChildren(meter(w.shards,shards.filter(set).length,shards.length));
  const status=page.querySelector('.tower-status');
  status.replaceChildren();
  for(const t of towers){
    const row=node('div');
    const later=t.id==='thanatos'&&!set(t.flag)&&towers.some(other=>set(other.flag));
    row.append(link(milestones[t.id],later?'snow-thanatos-later':t.page),node('strong',set(t.flag)?w.cleared:w.pending));
    status.append(row);
  }
}
// Chapter links follow the active numbered slot. Reading a chapter never
// counts as beating its boss, even when both routes are on the tracker.
function drawTowerLinks(root,save){
  for(const nav of root.querySelectorAll('[data-tower-nav]')){
    const active=committedRoute(save)==='snow';
    const cleared=towers.filter(t=>active&&hasBit(save.flags,t.flag));
    const status=nav.querySelector('[data-tower-progress]');
    const text=active?'Last save · '+cleared.length+' of '+towers.length+' towers cleared · '+
      shards.filter(bit=>hasBit(save.flags,bit)).length+' of '+shards.length+' Mirror Shards':'';
    if(status.textContent!==text)status.textContent=text;
    const focus=nav.querySelector('a:focus');
    const choices=nav.querySelector('[data-tower-choices]');
    for(const link of choices.querySelectorAll('[data-tower]')){
      link.hidden=cleared.some(t=>t.id===link.dataset.tower)||
        (cleared.length>0&&link.hasAttribute('data-first-only'));
    }
    choices.hidden=!choices.querySelector('a:not([hidden])');
    // On the last tower the latest regular save can still predate the win.
    // Keep the conditional instructions available there and without a save.
    const finish=nav.querySelector('[data-tower-finish]');
    finish.hidden=active&&!choices.hidden;
    if(focus?.closest('[hidden]')){
      (choices.hidden?finish:choices).querySelector('a:not([hidden])').focus({preventScroll:true});
    }
  }
}
const boxState=(entry,opened)=>opened?(entry.item?w.opened:w.trapped):w.unopened;
function syncFilters(page,view){
  for(const filter of page.querySelectorAll('[data-world-filter],[data-trap-world],[data-reward-world]')){
    const rewards=filter.hasAttribute('data-reward-world');
    const traps=filter.hasAttribute('data-trap-world');
    const worlds=new Set();
    if(!rewards)for(const {entry} of view.objects){
      if(entry.item!==traps)for(const link of entry.links)worlds.add(link.world);
    }
    if(rewards||traps)for(const {rule} of view.rewards){
      if(!!rule.trap===traps)worlds.add(rule.world);
    }
    for(const option of filter.options)option.hidden=!!option.value&&!worlds.has(option.value);
    if(!worlds.has(filter.value))filter.value='';
  }
  const filter=page.querySelector('[data-reward-filter]');
  filter.querySelector('[value=excluded]').hidden=!!view.scope.route;
  if(view.scope.route&&filter.value==='excluded')filter.selectedIndex=0;
}
function listBoxes(page,view,session,traps=false){
  const save=view.scope.runs[0].data;
  const list=page.querySelector(traps?'[data-trap-list]':'[data-box-list]');
  const wanted=page.querySelector(traps?'[data-trap-filter]':'[data-box-filter]').value;
  const world=page.querySelector(traps?'[data-trap-world]':'[data-world-filter]').value;
  const expanded=new Set([...list.querySelectorAll('details[open]')].map(n=>n.dataset.group));
  const groups=new Map();
  list.replaceChildren();
  const extra=page.querySelector('[data-scripted-trap]');
  if(traps){
    page.querySelector('[data-track=traps] .box-filters').hidden=!save;
    extra.hidden=true;
    extra.querySelector('div').replaceChildren();
  }
  for(const {entry,source,done:opened} of view.objects){
    if(entry.item===traps||traps&&!save)continue;
    if(wanted!=='allBoxes'&&opened!==(wanted==='opened'))continue;
    const dests=entry.links.filter(t=>!world||t.world===world);
    if(!dests.length)continue;
    const place=dests[0];
    const key=w[{mikage:'town',other:'other',snow:'snow'}[place.world]]+' · '+place.label.split(' · ')[0];
    if(!groups.has(key))groups.set(key,[]);
    const row=node('div',null,'tracked-box');
    row.dataset.opened=opened;
    const locations=node('div');
    for(const d of dests)locations.append(mapLink(d));
    const manual=entry.item&&marked(source,boxKey(entry));
    const status=manual?w.fromYou+' · '+(opened?'Collected':'Not collected'):boxState(entry,opened);
    row.append(node('strong',entry.name),node('span',source.history?w[source.history]+' · '+status:status),locations);
    if(entry.item)renderCollection(row,entry,source,session.forRun(source.history));
    groups.get(key).push(row);
  }
  const trap=traps&&save&&specialTrap(view.rewards.find(r=>r.rule.trap),world,wanted);
  if(!groups.size&&!trap&&(!traps||save))list.append(node('p',w.empty));
  for(const [key,rows] of groups){
    const group=node('details');
    group.dataset.group=key;
    group.open=expanded.has(key)||groups.size===1;
    group.append(node('summary',key+' · '+rows.length),...rows);
    list.append(group);
  }
  if(trap){
    extra.hidden=false;
    extra.querySelector('div').append(trap);
  }
}
function drawQuiz(target,quiz){
  target.replaceChildren();
  if(!quiz)return;
  const result=quiz.passed?'You can still reach the full ending.':
    'This save leads to the short ending. To try again, reload a save from before the quiz.';
  const answers=node('div',null,'quiz-answers');
  quiz.answers.forEach((correct,i)=>{
    const answer=node('span','Question '+(i+1)+' ');
    answer.dataset.correct=correct;
    answer.append(node('strong',correct?'Correct':'Incorrect'));
    answers.append(answer);
  });
  target.append(answers,node('span',result));
}
function drawChoices(page,guide,choices){
  const box=page.querySelector('.story-choices');
  box.hidden=!Object.values(choices).some(Boolean);
  for(const row of box.querySelectorAll('[data-choice]')){
    const key=row.dataset.choice,value=choices[key];
    row.hidden=!value;
    const dd=row.querySelector('dd');
    if(key==='quiz')drawQuiz(dd,value);
    else dd.textContent=value||'';
  }
  const quiz=guide.querySelector('[data-saved-quiz]');
  if(quiz){
    quiz.hidden=!choices.quiz;
    drawQuiz(quiz,choices.quiz);
    if(choices.quiz)quiz.prepend(node('strong','Quiz result in your save'));
  }
  for(const el of guide.querySelectorAll('[data-saved-alaya]')){
    el.hidden=!choices.alaya;
    el.textContent=choices.alaya?'Saved score · '+choices.alaya:'';
  }
}
function drawStory(page,guide,state){
  const {chosen,manual,data:save}=state;
  const label=chosen?.label||(save&&manual===null?w.noPoint:w.all);
  for(const el of guide.querySelectorAll('[data-story-value]'))el.textContent=label;
  const chip=guide.querySelector('.story-chip');
  chip.querySelector('.story-short').textContent=chosen?.compact||w.emptyChip;
  const count=chip.querySelector('.reward-count').textContent;
  chip.setAttribute('aria-label',[w.compactStatus,label,chip.querySelector('.save-mode').textContent,
    count&&w.need+' '+count].filter(Boolean).join(' · '));
  chip.dataset.tip=label;
  page.querySelector('[data-track-route]').textContent=chosen?w[chosen.route]:w.objective;
  for(const links of guide.querySelectorAll('.story-links')){
    links.hidden=!chosen;
    if(chosen)links.querySelector('[data-story-chapter]').href='#'+chosen.page;
  }
  const help=state.live?w.panelFollow:manual!==null&&save?w.panelPaused:!chosen&&!save?w.noSaveHint:w.panelHelp;
  for(const el of guide.querySelectorAll('[data-story-help]'))el.textContent=help;
  const timeline=page.querySelector('[data-timeline]');
  for(const button of timeline.querySelectorAll('button')){
    const recorded=recordedPoint(save,points.find(p=>p.id===button.dataset.point));
    button.dataset.recorded=recorded;
    button.lastElementChild.textContent=save?(recorded?w.recorded:w.notRecorded):'';
    if(chosen?.id===button.dataset.point)button.setAttribute('aria-current','step');
    else button.removeAttribute('aria-current');
  }
}
function buildChoices(page,select){
  select.add(new Option(w.all,''));
  const timeline=page.querySelector('[data-timeline]');
  for(const route of ['opening','sebec','snow']){
    const opt=node('optgroup');opt.label=w[route];select.append(opt);
    const section=node('details');
    section.append(node('summary',w[route]));
    for(const p of points.filter(p=>p.route===route)){
      opt.append(new Option(p.label,p.id));
      const button=node('button');
      button.type='button';
      button.dataset.point=p.id;
      button.append(node('span',p.label),node('small'));
      section.append(button);
    }
    timeline.append(section);
  }
}
function panelEvents(control,chip,panel,select,signal){
  function show(open,focus=false){
    panel.hidden=!open;
    chip.setAttribute('aria-expanded',String(open));
    if(focus)(open?select:chip).focus({preventScroll:true});
  }
  chip.addEventListener('click',()=>show(panel.hidden),{signal});
  control.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&!panel.hidden){e.preventDefault();e.stopPropagation();show(false,true);}
  },{signal});
  control.addEventListener('focusout',e=>{if(e.relatedTarget&&!control.contains(e.relatedTarget))show(false);},{signal});
  document.addEventListener('pointerdown',e=>{if(!control.contains(e.target))show(false);},{signal,capture:true});
  panel.addEventListener('click',e=>{if(e.target.closest('a'))show(false);},{signal});
  control.closest('#guide').addEventListener('reader-leave',()=>show(false),{signal});
  return show;
}

export function setupTracker(guide,signal,currentPin,onProgress){
  const page=guide?.querySelector('[data-page=tracker]');
  const select=guide?.querySelector('#story-objective');
  const session=createSaveSession(points,signal,draw,data.rewards,()=>board?.both);
  // Subscribers see the active numbered slot only, including same-tab imports.
  const slotListeners=new Set();
  function observeSlot(listener,until,{includeBusy=false}={}){
    if(until.aborted)return;
    const notify=({data,slot,busy,inputIssue},changed)=>{
      if(includeBusy)listener({data,slot,busy,failed:inputIssue?.kind==='file'});
      else if(changed)listener({data,slot});
    };
    notify(session.snapshot(),true);
    slotListeners.add(notify);
    until.addEventListener('abort',()=>slotListeners.delete(notify),{once:true});
  }
  const progress=createMapProgress(data,session);
  const drawRewards=page&&setupRewards(page,session,signal);
  const drawReview=page&&setupReview(guide,page,session,w,signal);
  const drawOptional=page&&setupOptional(guide,session,data,signal);
  let showStory,partyReady=false;
  function bindParty(setupParty){
    if(partyReady)return;
    const drawParty=setupParty(guide,members);
    observeSlot(drawParty,signal);
    partyReady=true;
  }
  const board=page&&setupBoard(page,data,signal,()=>{
    draw(session.snapshot(),'layout');
    session.rescanFolder();
  },onProgress);
  let previous,view,connections;
  function decoratePin(shell,id){
    const target=shell.querySelector('#atlas-selection-collectible');
    if(!target)return;
    target.querySelector('[data-save-badge]')?.remove();
    const state=session.snapshot(),save=state.data;
    progress.decorate(target,id,state);
    let status;
    let ref='tracker';
    if(Object.hasOwn(data.bossPins,id)){
      const boss=view&&bossAt(view.bosses,id);
      if(!boss)return;
      ref+='/boss-'+boss.id;
      status='Bosses · '+boss.status;
    }else if(!save)return;
    else if(Object.hasOwn(pinBits,id)){
      const bit=pinBits[id],entry=objects.find(o=>o.bit===bit);
      status=w.savedProgress+' · '+boxState(entry,hasBit(save.pickups,bit));
    }else status=rewardBadge(id,state);
    if(!status)return;
    const badge=link(status,ref);
    if(!page)badge.href='index.html#'+ref;
    badge.dataset.saveBadge='';
    target.append(badge);
  }
  function draw(state,reason){
    const slotChanged=previous?.data!==state.data||previous?.slot!==state.slot;
    if(slotChanged||previous?.busy!==state.busy||previous?.inputIssue!==state.inputIssue){
      for(const notify of slotListeners)notify(state,slotChanged);
    }
    if(reason==='sync'){
      if(page)drawSyncTimes(page,state);
      return;
    }
    const boxesChanged=reason==='layout'||!previous||previous.data!==state.data||previous.marks!==state.marks||previous.retained!==state.retained;
    const changed=boxesChanged||previous.answers!==state.answers;
    const restoreFocus=changed&&page&&rememberCollectionFocus(page);
    const projected=page&&(changed||previous.system.data!==state.system.data);
    if(projected){
      view=trackerView(data,state,board.both);
      if(boxesChanged)syncFilters(page,view);
    }
    if(changed)progress.refresh();
    if(changed||projected){
      const {shell,id}=currentPin();
      if(id)decoratePin(shell,id);
    }
    if(changed){
      drawRewards?.(view);
      if(page){
        const choices=storyChoices(state.data);
        drawOptional(state,view,choices);
        if(previous?.data!==state.data){
          drawChoices(page,guide,choices);
          drawTowerLinks(guide,state.data);
        }
      }
      drawReview?.(view);
    }
    if(!page){previous=state;return;}
    const selectFocus=guide.querySelector(':is([data-save-action],[data-system-action],.save-view):focus');
    drawSources(guide,page,state,view.scope);
    connections?.draw(state);
    select.value=state.chosen?.id||'';
    drawStory(page,guide,state);
    if(boxesChanged){
      const save=state.data;
      page.querySelector('[data-save-details]').hidden=!save;
      page.querySelector('[data-track=snow]').hidden=!save||state.saved?.route!=='snow';
      if(save){
        saveDetails(page,save,state.saved?.route);
        if(state.saved?.route==='snow')snow(page,save);
      }
      listBoxes(page,view,session);
      listBoxes(page,view,session,true);
    }
    if(projected)board.draw(view);
    if(restoreFocus)restoreFocus();
    if(selectFocus?.closest('[hidden]')){
      const panel=selectFocus.closest('#story-panel');
      const settings=selectFocus.closest('.save-manager');
      let target;
      if(panel)target=panel.querySelector('.save-view:not([hidden])')||select;
      else if(settings){
        const actions=selectFocus.closest('.save-actions');
        const resume=actions?.querySelector(':is([data-save-action=reconnect],[data-system-action=reconnect],[data-save-action=sync],[data-system-action=sync]):not([hidden])');
        target=resume&&!resume.closest('[hidden]')?resume:settings.querySelector('[data-close-manager]');
      }else target=selectFocus.closest('section,.save-connect')?.querySelector('button:not([hidden]),select');
      target?.focus({preventScroll:!settings});
    }
    previous=state;
  }
  if(page){
    buildChoices(page,select);
    connections=bindSources(guide,page,session,signal);
    folderPointer?.addEventListener('change',()=>draw(session.snapshot()),{signal});
    showStory=panelEvents(guide.querySelector('[data-story-control]'),guide.querySelector('.story-chip'),guide.querySelector('#story-panel'),select,signal);
    guide.addEventListener('click',event=>{
      const button=event.target.closest('button');
      if(!button)return;
      if(button.dataset.point)session.select(button.dataset.point);
      if(button.dataset.saveAction==='select')showStory(true,true);
      if(button.dataset.saveAction==='saved')session.select(null);
    },{signal});
    select.addEventListener('change',()=>session.select(select.value),{signal});
    for(const el of page.querySelectorAll(':is([data-track=boxes],[data-track=traps]) .box-filters select')){
      const traps=!!el.closest('[data-track=traps]');
      el.addEventListener('change',()=>listBoxes(page,view,session,traps),{signal});
    }
    session.start().then(connections.reconnectOnOpen);
  }
  function visit(article){
    if(!page||article===page||!view)return;
    const state=session.snapshot();
    drawTowerLinks(article,state.data);
    if(!article.querySelector('[data-saved-quiz],[data-saved-alaya],[data-side-step]'))return;
    const choices=storyChoices(state.data);
    drawOptional(state,view,choices,article);
    drawChoices(page,guide,choices);
  }
  return {visit,showStory,bindParty,observeSlot,decoratePin,adapter:progress.adapter,showOptional:board?.showOptional,showBoss:board?.showBoss,showList:board?.showList};
}
