import {createTimeline} from './planner-timeline.mjs';
import {BattleBatch} from './planner-batch.mjs';
import {progressText,retryRounds} from './planner-progress.mjs';
import {nextStage,firstStage,phaseKind} from './boss-encounter.mjs';
import {savedAnimation} from './takeda-slot.mjs';
import {strategies,showChanges} from './planner-choices.mjs';
import {outcome} from './planner-trials.mjs';
import {reliability} from './planner-rate.mjs';
import {comparison,record,finish,timingView} from './planner-compare.mjs';
import {setupTakedaCheck} from '../compendium/bosses/takeda-view.mjs';
import {spellId} from './planner-moves.mjs';
import {itemId,itemKind} from './planner-items.mjs';
import {kind} from './planner-targets.mjs';
import catalog from './planner-data.mjs';
import {node,link} from '../tracker/tracker-dom.mjs';
import party from '../party/party-data.mjs';
import {report as autoLog,summaryText,foeLabel,levelStats,pointInstructions} from './boss-auto.mjs';
import {report as pilotLog} from './takeda-psp.mjs';
import {fromSave,examplePlan,chosen,issue,scripted,canGuide,optimize,canChooseOpening} from './planner-party.mjs';
import {fightLabel,fightPlaces,matchesFight,fightCategories,fightCategory} from './party-matchup.mjs';
import {name,skill,image,select,button,roster,boards,supplies,commands,columnText} from './planner-controls.mjs';

const find=n=>catalog.rows.find(r=>r.n===n);
function titleFor(fight){
 if(fight.n===16)return 'Pandora · Both forms';
 if(fight.n===34)return 'Pandora · Second form only';
 if(nextStage(fight.n))return fight.title.replace('Wave 1','Both waves');
 return firstStage(fight.n)!==fight.n?fight.title+' only':fight.title;
}
const notes={
 4:'This scene only happens if Ayase joins you at the factory.',
 6:'Reiji’s version of the Art Room scene.',
 7:'The Art Room scene with Elly, Brown or Ayase as your fifth member.',
 10:'“Maki’s is better.” Only the protagonist and Maki fight.',
 11:'“The Queen’s is better.” Your whole party fights.',
 13:'Nanjo, Mark and Reiji start with at most a quarter of their maximum HP.',
 14:'Maki sits out this fight.',
 15:'The second fight starts with the HP and SP you have left after beating Kandori.',
 16:'You fight both forms in a row. Check the log for your HP and SP when the second form appears.',
 34:'Start here if you’ve already beaten the first form. Both hair colors share one HP total.',
 29:'Destroy the six tentacles to expose Thanatos.',
 30:'This stronger version appears when you visit the tower last.',
 353:'Alice can flee. Check the result before counting a win.',
};
const errors={
 party:'Guide orders need a party that can survive the opening and use its Personas. Try Auto or check your loadout.',
 load:'The battle files didn’t load. Check your connection and try again.',
 coverage:'The test stopped on a move or event it can’t verify. Try different orders or a different Persona. No result recorded.',
 stale:'The starting party didn’t match the setup. Refresh your numbered save or choose a different lineup.',
 limit:'The test stopped before the fight ended. Try a different plan or roll.',
 worker:'The test couldn’t start. Reload the guide and try again.'
};
const difficulty=['Normal','Beginner','Expert'].map((v,i)=>[i,v]);
const item=id=>party.goods[id]?link(party.goods[id][0],party.goods[id][2]):'Item '+id;
function opponent(fight,change,priority,placeQuery){
 const section=node('section',null,'bp-opponent'),tools=node('div',null,'bp-picker');
 const switcher=node('div',null,'bp-switch');
 const category=fightCategory(fight);
 switcher.setAttribute('role','group');
 switcher.setAttribute('aria-label','Encounter category');
 for(const [key,text] of Object.entries(fightCategories)){
   const btn=button(text,()=>{if(key!==category)change(catalog.rows.find(r=>fightCategory(r)===key&&!scripted(r.n)));});
   btn.setAttribute('aria-pressed',String(key===category));switcher.append(btn);
 }
 const rows=catalog.rows.filter(r=>fightCategory(r)===category);
 const selectMatch=n=>change(find(+n),true,search.value);
 const picker=select('Fight',[],fight.n,selectMatch);
 const list=picker.querySelector('select');
 const search=node('input');search.type='search';search.name='opponent';search.autocomplete='off';
 search.placeholder=fight.boss?'e.g. Takeda…':fight.unused?'e.g. Wrath or #343':'e.g. Alaya Titania…';
 search.setAttribute('aria-label',fight.boss?'Find a boss':fight.unused?'Find an unused encounter':'Find a demon or place');
 const count=node('small');count.setAttribute('role','status');
 function filter(){
   const query=search.value.trim().toLowerCase();
   // A group number is an explicit lookup, even across categories.
   const matches=/^#\d+$/.test(query)?catalog.rows.filter(r=>'#'+r.n===query):
     rows.filter(r=>matchesFight([r.title,titleFor(r),'#'+r.n,...r.places||[],...r.units.map(([id])=>catalog.foes[id].name),...find(nextStage(r.n))?.units.map(([id])=>catalog.foes[id].name)||[]].join(' '),query));
   list.replaceChildren();
   if(query)list.add(new Option(matches.length?'Choose a fight':'No matches','',true,true));
   for(const r of matches){
     const label=fightLabel({...r,title:titleFor(r)},query||(r===fight?placeQuery:''))+(scripted(r.n)?' · Scene':'');
     list.add(new Option(label,r.n,false,!query&&r===fight));
   }
   if(query)list.options[0].disabled=true;
   count.textContent=query?matches.length+(matches.length===1?' match':' matches'):'';
 }
 search.oninput=filter;
 search.onkeydown=e=>{
   if(e.key==='Enter'&&!e.isComposing&&list.options.length===2&&search.value.trim()){e.preventDefault();selectMatch(list.options[1].value);}
 };
 filter();
 const searchBox=node('label',null,'bp-field');
 searchBox.append(node('span','Search'),search,count);
 tools.append(switcher,searchBox,picker);
 const profile=node('div',null,'bp-profile'),detail=node('div'),art=image(catalog.foes[fight.enemy].art);
 const title=node('h2',titleFor(fight)),links=node('div',null,'bp-foes');
 const ids=[...new Set(fight.units.map(u=>u[0]))];
 for(const id of ids){
   const f=catalog.foes[id];
   if(id===184||id===194)continue;
   const a=link(f.name+(f.level?' · Lv. '+f.level:''),f.href);
   links.append(a);
 }
 detail.append(title);
 const following=find(nextStage(fight.n));
 if(following&&fight.n!==16){
   links.prepend(node('strong','Wave 1'));
   const next=node('div',null,'bp-foes');
   next.append(node('strong','Wave 2'));
   for(const id of new Set(following.units.map(u=>u[0]))){
     const f=catalog.foes[id];
     next.append(link(f.name+(f.level?' · Lv. '+f.level:''),f.href));
   }
   detail.append(links,next);
 }else detail.append(links);
 if(!fight.boss)detail.append(node('small',[...fightPlaces(fight,placeQuery),'Group '+fight.n].join(' · ')));
 if(fight.unused){
   const note=node('small','Practice only. This group doesn’t appear in normal play.');
   const other=catalog.rows.find(r=>!r.boss&&!r.unused&&
     ids.every(id=>r.units.some(u=>u[0]===id))&&r.units.every(u=>ids.includes(u[0])));
   if(other){
     const label=other.title===fight.title?'Different positions':other.title;
     note.append(' ',link(label+' in '+other.places[0]+' · #'+other.n,'battle-planner/'+other.n));
   }
   detail.append(note);
 }
 if(!fight.boss&&!scripted(fight.n)&&!canChooseOpening(fight))detail.append(node('small','Street battles always start normally.'));
 if(fight.n===5){
   const note=node('p','With Guide orders, Nanjo opens with ');
   note.append(skill(80),'. Choose By round to set your own moves.');
   detail.append(note);
 }
 if(notes[fight.n])detail.append(node('p',notes[fight.n]));
 if(following&&fight.n!==16){
   detail.append(node('p','Wave 2 starts after you collect your rewards. The log shows level gains and remaining HP and SP.'));
   if(priority){
     const field=select('Level-up priority',levelStats.map((name,i)=>[i,name]),priority.value,priority.change);
     const input=field.querySelector('select');
     input.disabled=priority.disabled;
     input.setAttribute('aria-label','Level-up priority');
     input.setAttribute('aria-describedby','bp-points-info');
     const note=node('small','If the protagonist levels up, points go here first. At 99, the planner moves down the list and starts over after Luck.');
     note.id='bp-points-info';
     const points=node('div',null,'bp-points');
     points.append(field,note);
     detail.append(points);
   }
 }
 if(fight.n!==firstStage(fight.n)){
   const option=node('p','This test starts with your current settings. ');
   option.append(button(fight.n===34?'Start with the first form':'Start with wave 1',()=>change(find(firstStage(fight.n)))));
   detail.append(option);
 }
 profile.append(art,detail);section.append(tools,profile);return section;
}
// Describe the roles in this example. Another save may use a spell for
// protection, have no healer or have all its Magical Guards reserved.
function pandoraSteps(step,casts,names,both){
 const moves=casts.flatMap(row=>row.map((move,i)=>move&&{...move,i})).filter(Boolean);
 const used=id=>moves.find(m=>m.id===id&&!m.item);
 const barrier=moves.find(m=>m.item===13||m.id===93);
 if(barrier)step('Have ',names[barrier.i],' use ',barrier.item?item(13):skill(93),
   both?' every round in the first fight and whenever Pandora has purple hair in the second.':' every round while Pandora has purple hair.',
   ' Skip it when her hair turns blue.');
 const healing=used(100)||used(99);
 if(healing)step('Have ',names[healing.i],' cast ',skill(healing.id),' when anyone drops below 85% HP. While Pandora has purple hair, heal every round, even at full HP.');
 if(used(87))step('Have ',names[used(87).i],' cast ',skill(87),' twice to raise everyone’s Attack.',both?' Start again when the second fight begins.':'');
 if(used(91))step('If Pandora raises her Attack or Defense, have ',names[used(91).i],' use ',skill(91),' to remove the boost.');
 if(moves.some(m=>m.cmd===3))step('Use spare turns to shoot. Revive fallen allies and cure ailments before firing.');
}
function rematchSteps(step,casts,names){
 const moves=casts.flatMap(row=>row.map((move,i)=>move&&{...move,i})).filter(Boolean);
 const boost=moves.find(m=>m.id===87&&!m.item);
 if(boost)step('Have ',names[boost.i],' cast ',skill(87),
   casts[0][boost.i]?.id===87&&casts[1]?.[boost.i]?.id===87?' in rounds 1 and 2':'',' to raise the party’s Attack.');
 const barriers=casts.map(row=>row.findIndex(m=>m?.item===13||m?.id===93));
 const first=barriers.findIndex(i=>i>=0);
 if(first>=0){
   const who=barriers[first],move=casts[first][who];
   const next=barriers.findIndex(i=>i>=0&&i!==who);
   step('Reflect spells with ',move.item?item(13):skill(93),'. ',names[who],' starts in round '+(first+1)+'.',
     next<0?' Renew the barrier each round while you can.':' '+names[barriers[next]]+' takes over in round '+(next+1)+'. Follow the log to renew it each round.');
 }
 step('Shoot Mr. Bear first so he can’t keep healing both bosses. Tesso takes only a quarter of normal gun damage, so switch to melee when she moves into reach.');
 if(moves.some(m=>m.id>=95&&m.id<=100||m.id===107||m.id===108))
   step('Enter orders by hand. Check your party’s HP each round and adjust healing and revivals as needed.');
 const supplies=[];
 for(const id of [13,5,4,3]){
   const count=moves.filter(m=>m.item===id&&m.spent).length;
   if(count)supplies.push(...(supplies.length?[', ']:[]),item(id),' × '+count);
 }
 if(supplies.length)step('This fight used ',...supplies,'. You can reserve items under “Items and limits”.');
}
function resultView(original,fight,controls){
 const {plan,timing}=original;
 const {result,casts}=timing?.logs[timing.selected]??original;
 const actors=chosen(plan,fight),names=actors.map(name);
 function moveLabel(order,actor,round=1){
   const parts=action(order,actor,round);
   if(order?.potential===110)parts.unshift('Hidden potential · ',skill(110),' · ');
   else if(order?.potential)parts.unshift('Hidden potential activated · ');
   if(order?.unreached)parts.push(' · Turn skipped');
   if(order?.reason)parts.push(' · '+order.reason);
   if(!order?.item)return parts;
   if(order.spent===false)return [...parts,order.empty?' · None left':' · Item kept'];
   const labels={blocked:'Blocked by resistance',immune:'Immune to this ailment',condition:'Current ailment blocked it',miss:'Missed',applied:'Ailment applied',absorbed:'Absorbed',reflected:'Reflected'};
   const lineup=result.second&&round>result.second.round?result.second:result.initial;
   for(const [slot,{id,outcome}] of Object.entries(order.effects||{})){
     const who=order.multi?foeLabel({id,slot:+slot},catalog.foes,lineup)+' · ':'';
     parts.push(' · '+who+labels[outcome]);
   }
   if(order.spent)parts.push(' · Used 1');
   return parts;
 }
 function action(order,actor,round){
   if(!order)return [plan.pilot||plan.byRound||spellId(actor.order)||itemId(actor.order)?'No order':commands[actor.order]];
   if(order.change){
     const request='Switch to '+party.names.personas[order.change].name;
     if(!order.equipped)return [request+' · No next turn to confirm'];
     return [order.change===order.equipped?request+' · Equipped next turn':
       request+' · Still using '+party.names.personas[order.equipped].name+' next turn'];
   }
   if(order.guard)return !plan.pilot&&!plan.byRound&&kind(spellId(actor.order))==='revive'?['Guard · Waiting to use ',skill(spellId(actor.order))]:['Guard'];
   const {id,cmd,ally,enemy,row,column}=order;
   const move=order.item?item(order.item):cmd===0?'Weapon':cmd===3?'Gun':skill(id);
   if(order.item){
     const mode=itemKind(order.item);
     if(mode==='foes')return [move,' → All enemies'];
     if(mode==='lowest')return [move,' → Lowest-level enemy'];
     if(mode==='party')return [move];
   }
   if(!order.item&&cmd!==0&&cmd!==3){
     const mode=kind(id);
     if(mode==='foes')return [move,' → All enemies'];
     if(mode==='reach-many')return [move,' → All enemies in reach'];
     if(mode==='party'||mode==='lowest')return [move];
     if(mode==='allies')return [move,id===109?' → Other allies':' → Whole party'];
   }
   if(ally!=null)return [move,' → '+(order.group?'Whole party':names[ally])];
   const lineup=result.second&&round>result.second.round?result.second:result.initial;
   const target=foeLabel({id:enemy,slot:order.slot},catalog.foes,lineup);
   const square=lineup.enemies.filter(p=>p.id===enemy).length>1?
     ' (row '+row+', '+columnText(column)+')':'';
   return [move,(order.multi?' · Aim at ':' → ')+target+square];
 }
 const log=node('section',null,'bp-result');
 const takeda=plan.pilot&&fight.n===5;
 const summary=r=>takeda?(r.won?'Victory':'Defeat')+' in '+r.rounds.length+(r.rounds.length===1?' round.':' rounds.'):summaryText(r,catalog.foes);
 if(controls.rate)log.append(controls.rate.box);
 log.append(node('h2',summary(result)));
 if(controls.changes)showChanges(log,plan,controls.changes,fight);
 if(timing)log.append(timingView(timing,names,controls));
 if(result.firstTurn===2)log.append(node('p','The enemies attack before you can give orders.'));
 if(result.firstTurn===1)log.append(node('p','Your party has the first turn. Enemies join the regular turn order in round 2.'));
 if(!scripted(fight.n)&&result.rounds.length){
   const steps=node('ol');
   const step=(...parts)=>{const li=node('li');li.append(...parts);steps.append(li);};
   if(plan.style!=='pandora')step(result.firstTurn===2?'Use “Before battle” to set up your party. Switch to “Ambush” to see where everyone fights.':'Check your positions, equipment and Personas in the setup before starting.');
   if(plan.pilot){
     if(plan.style==='pandora'&&casts?.length){
       step('Choose orders by hand. Check Pandora’s hair color and your party’s HP each round.');
       pandoraSteps(step,casts,names,fight.n===16);
     }else if(plan.style==='rematch'&&casts?.length){
       rematchSteps(step,casts,names);
     }else step('Enter the orders for each round by hand. Check your HP before following the next round’s orders.');
     if(plan.weaken&&casts?.[0]){
       const casters=casts[0].flatMap((move,i)=>move?.id===83?[names[i]]:[]);
       if(casters.length)step('Have '+casters.join(' and ')+' use ',skill(83),' in round 1 to lower enemy attack.');
     }
     if(casts?.some(row=>row.some(move=>move?.change)))step('If everyone would guard, a fighter can spend a turn switching to a Persona they carry. Check which Persona is equipped before the next attack.');
   }
   else if(plan.byRound){
     step(casts?.length?'Follow the orders in each round below. A fighter can still lose their turn after you give an order.':'The battle ended before you could give an order.');
   }
   else if(casts?.length){
     step('Choose these moves by hand. If the target falls, aim at another enemy.');
     const list=node('ul');
     actors.forEach((m,i)=>{
       const li=node('li',name(m)+' · ');
       li.append(...action(casts[0][i],m,1));
       list.append(li);
     });
     steps.lastChild.append(list);
     if(result.rounds.length>1)step('Check the targets each round. Guard if there’s no valid target or you run out of SP.');
   }else{
     step('Set Auto to '+actors.map(m=>name(m)+' · '+commands[m.order]).join(', ')+'.');
     if(result.second)step('Start Auto again when '+(phaseKind(result.following)==='form'?'the second form appears':'the second wave starts')+'. If a character can’t shoot, they may guard.');
     else step('Repeat these orders each round. If a character can’t shoot, they may guard.');
   }
   if(result.second?.points)step(pointInstructions(result.second.points));
   log.append(steps);
 }
 if(!timing&&!scripted(fight.n))log.append(node('small','The log shows one battle. A different roll or a pause before confirming orders can change what happens.'));
 const report=takeda?pilotLog(result,{names,skill,item}):autoLog(result,names,catalog.foes,
   casts?.length?(round,i)=>moveLabel(casts[round-1]?.[i],actors[i],round):null,item);
 if(plan.pilot||plan.byRound){
   report.querySelector('details').open=true;
   const first=report.querySelector('details details');if(first)first.open=true;
 }
 if(!takeda)log.classList.add('boss-auto');
 log.append(report);return log;
}
const profiles=[
 ['standard','222 MHz · Fast I/O'],
 ['cpu333','333 MHz · Fast I/O'],
 ['disc','222 MHz · UMD delays'],
 ['disc333','333 MHz · UMD delays'],
 ['slow','222 MHz · Slow UMD'],
 ['slow333','333 MHz · Slow UMD']
];
function deviceSettings(save,device,expanded,disabled,edit){
 const panel=node('details',null,'bp-device');
 panel.open=expanded;
 const speed=savedAnimation(save?.battleInput);
 const normal=speed===0||speed===3;
 const fallback=save?'Fast (older import)':'Fast (sample)';
 const auto=speed==null?fallback:'From save · '+(normal?'Normal':'Fast');
 const fields=node('div',null,'bp-device-fields');
 const summary=node('summary','PPSSPP settings');
 const description=node('small',save&&speed==null?
   'This import has no animation speed. Refresh your save in the Save tracker to read it.':
   'For CPU clock 0 (Auto), choose 222 MHz. Host I/O varies by device and isn’t supported.');
 fields.append(
   select('CPU and disc timing',profiles,device.timing,value=>edit({timing:value})),
   select('Battle animations',[['auto',auto],[0,'Normal'],[2,'Fast']],device.animation??'auto',
     value=>edit({animation:value==='auto'?null:Number(value)}))
 );
 for(const field of fields.querySelectorAll('select')){
   field.disabled=disabled;
   field.setAttribute('aria-label',field.previousElementSibling.textContent);
 }
 panel.append(summary,fields,description);
 return panel;
}
export function setup(root,observe,signal){
 let device={timing:'standard',animation:null,statPriority:0,firstTurn:0,reserve:{}};
 let save=null,plan=null,slot,busy=false,failed=false,stale=false;
 let report,selected=0;
 let fight=find(5),placeQuery='',started=false,ui={},message='',last,job,timer,rate;
 const estimate=root.parentElement.querySelector('.bp-estimate');
 let estimateReady=false;
 // Keep the first selection immediate. During rapid keyboard navigation
 // WebKit can reject frequent history changes, so coalesce later ones.
 let urlTimer,lastWrite=-Infinity;
 function updateAddress(){
   const before=location.hash;
   function write(){
     if(signal.aborted||location.hash!==before||root.closest('[hidden]'))return;
     const hash='#battle-planner/'+fight.n;
     if(hash===before)return;
     history.replaceState(history.state,'',hash);
     lastWrite=performance.now();
   }
   const wait=lastWrite+180-performance.now();
   if(wait>0)urlTimer=setTimeout(write,wait);
   else write();
 }
 const status=node('p',null,'bp-status');status.setAttribute('role','status');
 const focusables=()=>[...root.querySelectorAll('button,input,select,summary')];
 let takeEarly,preview,stall,warning,original,audioJob;
 function stop(){
   stopAudio(false);
   takeEarly=null;preview=null;warning=null;
   clearTimeout(timer);
   job?.terminate();job=null;
   if(last?.timing?.working){
     last.timing.working=false;
     if(last.timing.audio)last.timing.audio.checking=false;
     last.timing.note='Comparison stopped. You can resume the remaining tests.';
   }
 }
 function clear(){
   stop();rate?.stop();rate=null;last=null;message='';
   report=null;selected=goal=0;stall=null;original=null;
 }
 function chooseStrategy(index){
   if(job||index===selected)return;
   stopAudio(false);
   // At most one test runs. A paused or finished sample belongs to its setup.
   rate.suspend(true);
   const previous=report.examples[selected];
   previous.rate=rate;previous.last=last;
   selected=index;
   const next=report.examples[index];
   last=next.last||{...next.log,suggest:true,timing:comparison(next.log)};
   plan=last.plan;ui={};
   rate=next.rate||createRate();

   refresh('strategy');
   checkAudio();
 }
 // A strategy search starts from the save. Manual edits live in a separate
 // session, even while the first result of a comparison is on screen.
 let mode='battle',other,goal=0;
 const view=createTimeline(root,signal,{switchMode,selectGoal,copy});
 function selectGoal(value){
   if(job||!report?.choices.length)return;
   goal=value;
   const index=report.choices[value];
   if(index===selected)refresh('strategy');else chooseStrategy(index);
 }
 function switchMode(next){
   if(job||mode===next)return;
   stopAudio(false);rate?.leave();view.dismiss();
   const prior={plan,last,report,selected,rate,ui,stall,original,message,goal};
   mode=next;
   if(other){
     ({plan,last,report,selected,rate,ui,stall,original,message,goal}=other);
   }else{
     rate=last=report=stall=original=null;selected=goal=0;message='';ui={};
     plan=save?fromSave(save):null;
     if(plan)plan.pilot=canGuide(fight);
   }
   other=prior;
   refresh('mode');checkAudio();
 }
 function copy(){
   if(job||!last||mode!=='suggested')return;
   const next=structuredClone(plan);
   switchMode('battle');
   clear();ui={};plan=next;plan.custom=true;
   refresh('run');view.show('edit');
 }
 function configure(patch){
   clear();device={...device,...patch};ui.move=null;ui.before=false;
   // A log from the other tab can no longer describe the changed settings.
   if(other){
     const prior=other.plan;
     other.rate?.stop();
     other=undefined;
     if(mode==='suggested'&&prior)other={plan:prior,selected:0,goal:0,ui:{},message:''};
   }
   if(mode==='suggested'&&save){plan=fromSave(save);plan.pilot=canGuide(fight);}
   refresh();
 }
 function reset(){
   clear();ui={};plan=save?fromSave(save):null;
   if(plan)plan.pilot=canGuide(fight);
 }
 function retryInfo(info){
   const note=node('small');
   note.append('Try '+info.count+' other '+(info.count===1?'setup':'setups')+' for up to '+retryRounds+' rounds each with the same starting roll. ');
   if(info.tarunda)note.append('The guide may open with ',skill(83),'. ');
   note.append('Only a win replaces your setup automatically.');
   return note;
 }
 function showWarning(info){
   const focused=warning?.contains(document.activeElement);
   warning?.remove();
   warning=null;
   if(!info){
     if(focused)root.querySelector('[data-run]')?.focus({preventScroll:true});
     return;
   }
   const text=progressText(info,name(chosen(plan,fight)[info.slot]),true);
   warning=node('div',null,'bp-preview');
   const note=node('small');
   note.setAttribute('role','status');
   warning.append(note);
   if(info.count)warning.append(retryInfo(info),button('Stop and test other formations',()=>{
     stop();
     stall={...info,stopped:true};
     execute(false,false,stall);
   }));
   status.after(warning);
   note.textContent=text+' The battle is still running.';
 }
 function refresh(focus){
   if(!started)return;
   estimate.hidden=fight.n!==5||!save;
   if(!estimate.hidden&&!estimateReady){
     setupTakedaCheck(estimate,observe,signal);
     estimateReady=true;
   }
   const old=document.activeElement,wasHere=root.contains(old);
   const id=old?.getAttribute('aria-label');
   const expanded=root.querySelector('.bp-device')?.open??false;
   const fullOpen=root.querySelector('.pm-report')?.open;
   const guided=mode==='suggested',scene=scripted(fight.n),locked=busy||!!job;
   const encounter={...fight,firstTurn:device.firstTurn};
   const hero=plan?.members.find(m=>m.id===1);
   const priority=hero&&hero.level<99?{
     value:device.statPriority,disabled:locked,
     change:value=>configure({statPriority:Number(value)})
   }:null;
   const picker=opponent(fight,(row,update,matched)=>{
     if(matched!==undefined)view.dismiss();
     choose(row,update,matched);
   },priority,placeQuery);
   const panels={fight:picker};
   const buttons=[];
   const tracker=()=>link(save?'Save tracker':'Open Save tracker','tracker');
   const opts=node('div',null,'bp-actions');
   const problem=plan&&!guided?issue(plan,fight):'';
   const active=preview&&job?preview.data:(!job||last?.timing?.working)?last:null;
   const log=active?.timing?.logs[active.timing.selected]||active;
   const run=button(job?'Cancel':guided?'Compare setups':scene?'Run scene':'Simulate',()=>{
     if(last?.timing?.working)cancelComparison();
     else if(job){stop();if(guided&&!last)reset();message='Test cancelled.';refresh('run');}
     else execute(guided,false);
   },'pm-accent');
   run.dataset.run='';run.dataset.do='execute';
   if(guided)run.dataset.suggest='';
   run.disabled=!job&&(busy||!!problem||guided&&(!save||scene));
   if(plan){
     const settings=node('div',null,'pm-settings');
     const head=node('div',null,'bp-head');
     head.append(tracker());
     if(!guided){
       head.append(button(save?'Reset to save':'Reset sample',()=>{
         reset();
         if(!save){plan=examplePlan();plan.pilot=canGuide(fight);}
         refresh();
       },'bp-link'));
       opts.append(select('Difficulty',difficulty,plan.difficulty,n=>change(()=>plan.difficulty=+n)));
     }else opts.append(node('small','Difficulty comes from your save.'));
     if(canChooseOpening(fight)){
       opts.append(select('Opening',[[0,'Normal'],[1,'First strike'],[2,'Ambush']],device.firstTurn,n=>configure({firstTurn:Number(n)})));
     }
     settings.append(head,opts);
     if(canChooseOpening(fight)){
       const note=node('small',device.firstTurn===1?'Your party acts first. Enemies join in round 2.':
         device.firstTurn===2?'Enemies attack first. Your last occupied row moves to the front, and left and right switch places.':
         'Both sides act in the usual turn order.');
       if(fight.places.some(p=>p==='Mikage-cho'||p.startsWith('Another World · ')))note.append(' On city streets, choose Normal.');
       if(!fight.unused)note.append(' ',link('Check dungeon opening odds','stats-field'));
       settings.append(note);
     }
     settings.append(deviceSettings(save,device,expanded,locked,configure));
     panels.settings=settings;
     if(!guided){
       const edit=node('div'),top=node('div',null,'pm-edit');
       const simulate=button(scene?'Run scene':'Simulate',()=>{view.dismiss();execute(false,false);},'bp-primary');
       simulate.disabled=locked||!!problem;
       top.append(select('Difficulty',difficulty,plan.difficulty,n=>change(()=>plan.difficulty=+n)),
         button(save?'Reset to save':'Reset sample',()=>head.querySelector('button').click()),simulate);
       edit.append(top);
       if(problem)edit.append(node('p',problem,'bp-warn'));
       const layout=node('div',null,'bp-layout');
       const team=roster(plan,encounter,ui,change,refresh,device.reserve);
       if(canGuide(fight))team.append(supplies(plan,ui,change,device.reserve,save,(id,n)=>{
         const reserve={...device.reserve};
         if(n)reserve[id]=n;else delete reserve[id];
         ui.stock=id;configure({reserve});
         if(!n)root.querySelector('.bp-limits input')?.focus({preventScroll:true});
       },refresh));
       layout.append(boards(plan,encounter,ui,change,refresh),team);
       edit.append(layout);panels.edit=edit;
       const editBtn=button('Edit setup',()=>{});editBtn.dataset.do='edit';editBtn.disabled=locked;
       buttons.push(editBtn);
     }else if(active&&!job){
       const review=button('Review setup',()=>{});review.dataset.do='review';review.disabled=!log.result.rounds.length;
       const use=button('Use setup',()=>{},'pm-accent');use.dataset.do='use';use.disabled=review.disabled;
       buttons.push(review,use);
     }
     if(!guided||!active||job)buttons.push(run);
   }
   view.mount({mode,goal,report:job?null:report,plan:active?.plan||plan,log,locked,hideStart:!!active,
     sample:!save,slot:save?(slot?'Slot '+String(slot).slice(-4):'Saved party'):plan?'Sample party':'',
     title:titleFor(fight),note:notes[fight.n],fight:encounter,originalFight:fight,before:save?fromSave(save):examplePlan(),
     custom:guided&&other?.plan?.custom?other.plan:null},buttons,panels);
   const {notices,tests}=view;
   if(failed||stale)notices.append(node('p',stale?'Refresh your numbered save to load its battle data.':'The new save couldn’t be read. The previous party is still loaded.','bp-warn'));
   if(!plan){
     const empty=node('div',null,'bp-empty');
     empty.append(node('h2',guided?'Use your saved party':'Choose your party'),node('p',busy?'Reading save…':guided?'Import a numbered save to compare strategies with the Personas and items you own.':'Import a numbered save or try the planner with a sample party.'),tracker());
     if(!guided){
       const sample=button('Try a sample party',()=>{plan=examplePlan();plan.pilot=canGuide(fight);refresh('run');},'bp-primary');
       sample.disabled=busy;empty.append(sample);
     }
     notices.append(empty);
     if(focus==='mode')root.querySelector('.pm-modes [aria-pressed=true]')?.focus({preventScroll:true});
     return;
   }
   if(guided&&scene)notices.append(node('small','This scripted scene has no strategy choices. Use Test my setup to run it.'));
   status.classList.remove('bp-sr');
   status.textContent=busy?'Reading save…':message||problem;
   notices.append(status);
   if(warning&&job)notices.append(warning);
   if(stall&&!job&&!busy){
     const retry=node('div',null,'bp-preview');
     const advice=stall.guard?'Try a Persona that can attack from this square.':'Try a more accurate weapon or a damaging skill.';
     if(!stall.count){
       retry.append(node('small',advice));
     }else if(stall.tried!=null){
       const count=stall.tried;
       const tested='No win within '+retryRounds+' rounds in '+count+' other setup'+(count===1?'':'s')+'. ';
       const unfinished=stall.incomplete?stall.incomplete+' unfinished. ':'';
       retry.append(node('small',tested+unfinished+'Your formation hasn’t changed. '+advice));
       if(stall.example){
         const label=outcome(stall.example.result)==='retreat'?'View retreat':'View defeat';
         const rounds=stall.example.result.rounds.length;
         retry.append(button(label+' · '+rounds+(rounds===1?' round':' rounds'),()=>execute(false,false,stall,stall.example)));
       }
     }else{
       retry.append(node('small',advice),retryInfo(stall),
         button('Test other formations',()=>execute(false,false,stall)));
     }
     notices.append(retry);
   }
   if(original&&!job){
     const note=node('div',null,'bp-preview');
     const changed=plan.weaken!==original.plan.weaken;
     note.append(node('small',changed?'This test changes the formation and opening orders. Your original fight is still unfinished.':
       'This test uses different starting squares. Your original fight is still unfinished.'),
       button(changed?'Restore setup':'Restore positions',()=>{
         const prior=original;
         clear();ui={};plan=prior.plan;stall=prior.stall;
         message=progressText(stall,name(chosen(plan,fight)[stall.slot]));
         refresh('run');
       }));
     notices.append(note);
   }
   rate?.suspend(!!job);
   if(job&&takeEarly)notices.append(button('Use early results',takeEarly,'bp-early'));
   if(preview&&job){
     const intro=node('div',null,'bp-preview');
     intro.append(node('strong',outcome(preview.data.result)==='won'?'Winning example':'First attempt'),
       node('small','Still comparing setups.'),button('Keep this setup',preview.keep));
     notices.append(intro);
   }
   if(active){
     const row=node('div',null,'pm-tests');
     const full=node('details',null,'pm-report');
     full.open=!!fullOpen||!log.result.rounds.length||focus==='log'||focus==='timing';
     full.append(node('summary',scene?'Full report':'Full report, timing and win rate'));
     if(report&&!job){
       full.append(strategies(report,selected,save,fight,i=>selectGoal(report.choices.indexOf(i))));
       if(report.rolls<12)row.append(node('small','Early results · '+report.rolls+' rolls per setup'));
     }
     full.append(resultView(active,fight,preview&&job?{changes:save}:resultControls()));
     if(!job&&!scene){
       const roll=button('Try another roll',()=>execute(false,true),'bp-link');
       roll.disabled=busy||!!problem;
       row.append(roll);
       if(guided)row.append(button('Compare again',()=>execute(true,false),'bp-link'));
     }
     tests.append(row,full);
   }
   if(view.opened())return;
   const next=focus==='strategy'?root.querySelector('.pm-strategies [aria-pressed=true]'):
     focus==='log'?root.querySelector('.bp-timing select,.bp-timing button'):
     focus==='timing'?root.querySelector('.bp-timing button,.bp-timing select'):
     focus==='mode'?root.querySelector('.pm-modes [aria-pressed=true]'):
     focus==='run'?root.querySelector('[data-run],[data-do=review]'):
     focus==='fight'?root.querySelector('[data-do=fight]'):
     wasHere&&id&&focusables().find(e=>e.getAttribute('aria-label')===id);
   if(next&&!next.disabled&&(wasHere||!document.activeElement||document.activeElement===document.body))next.focus({preventScroll:true});
 }
 function change(fn){
   clear();fn();ui.move=null;plan.custom=true;refresh();
 }
 function choose(row,update=true,matched=''){
   if(!row)return;
   placeQuery=matched;
   const manual=mode==='suggested'?other?.plan:plan;
   other?.rate?.stop();other=undefined;
   clear();fight=row;ui={};
   if(!canChooseOpening(row))device={...device,firstTurn:0};
   // Targets and round overrides belong to the previous encounter. Preserve
   // the edited party even if the player picked a fight on the strategy tab.
   if(manual?.custom){
     for(const m of manual.members)delete m.target;
     delete manual.roundOrders;delete manual.byRound;delete manual.weaken;
     if(manual.style==='pandora'||manual.style==='rematch')delete manual.style;
     if(chosen(manual,row).some(m=>m.cell<0))optimize(manual,row);
     manual.pilot=canGuide(row);
     if(mode==='suggested')other={plan:manual,selected:0,goal:0,ui:{},message:''};
   }
   plan=mode==='battle'&&manual?.custom?manual:save?fromSave(save):null;
   if(plan)plan.pilot=canGuide(row);
   clearTimeout(urlTimer);
   if(update)updateAddress();
   refresh('fight');
 }
 function snapshot(){
   return save&&{members:save.members,inventory:save.inventory,formations:save.formations,
     difficulty:save.difficulty,battleInput:save.battleInput,moon:save.moon,
     fusion:{cards:save.fusion?.cards}};
 }
 function resultControls(){
   return {rate,changes:last.suggest&&!report&&save,run:()=>compareTiming(),cancel:cancelComparison,
     stopAudio:()=>stopAudio(),pick:index=>{
       last.timing.selected=index;
       refresh('log');
       status.classList.add('bp-sr');
       status.textContent=root.querySelector('.bp-result h2').textContent;
     }};
 }
 function createRate(){
   return reliability({...device,plan,fight,save:snapshot(),manual:!!last.casts?.length,beforeStart:()=>stopAudio()});
 }
 // Background checks must leave open rounds, scroll and editor focus alone.
 function updateTiming(){
   const panel=root.querySelector('.bp-timing');
   if(!panel||!last?.timing)return;
   const active=document.activeElement;
   const focused=panel.contains(active);
   const next=timingView(last.timing,chosen(plan,fight).map(name),resultControls());
   const live=panel.querySelector('.bp-audio'),text=next.querySelector('.bp-audio');
   // Keep the live region mounted so screen readers hear the final result.
   if(live&&text){
     live.className=text.className;
     live.textContent=text.textContent;
     text.remove();
     while(live.nextSibling)live.nextSibling.remove();
     panel.append(...next.childNodes);
   }else panel.replaceChildren(...next.childNodes);
   if(focused)(panel.querySelector(active.tagName)||panel.querySelector('button,select')||root.querySelector('[data-run]'))?.focus({preventScroll:true});
 }
 function stopAudio(paint=true){
   if(!audioJob)return;
   clearTimeout(timer);
   audioJob.terminate();audioJob=null;
   const audio=last.timing.audio;
   audio.checking=false;
   if(audio.pending.length)audio.note='Music check paused. Choose Compare timing to finish it.';
   if(paint)updateTiming();
 }
 function checkAudio(){
   if(!job&&!rate?.running&&last?.timing?.audio?.pending.length)compareTiming(true);
 }
 function cancelComparison(){
   stop();
   refresh('timing');
 }
 function compareTiming(automatic=false){
   const state=last?.timing;
   if(job||!state)return;
   stopAudio(false);
   const fades=state.audio?.pending||[];
   const schedules=automatic?fades.slice():[...fades,...state.queue].slice(0,48);
   if(!schedules.length)return;
   let tested=0;
   const done=(note,focus='timing')=>{
     if(automatic){
       stopAudio(false);
       state.audio.note=note;
       updateTiming();
       return;
     }
     stop();state.note=note;refresh(focus);
   };
   const watch=()=>{
     clearTimeout(timer);
     timer=setTimeout(()=>done('The test took too long. Your previous log is still available.'),120000);
   };
   const update=()=>{
     if(automatic)return watch();
     state.note='Timing check '+(tested+1)+' of '+schedules.length+'…';
     const progress=root.querySelector('.bp-progress');
     if(progress)progress.textContent=state.note;
     watch();
   };
   try{
     const current=new BattleBatch();
     if(automatic)audioJob=current;else job=current;
     const active=()=>current===(automatic?audioJob:job);
     current.onprogress=()=>{if(active())watch();};
     current.onmessage=({data})=>{
       if(!active())return;
       if(data.error)return done(errors[data.error]||errors.worker);
       if(data.done){
         if(!automatic&&state.tried&&!state.queue.length)finish(state);
         return done('',state.logs.length>1?'log':'timing');
       }
       if(data.sample){
         record(state,data.sample);
         if(++tested<schedules.length)update();
       }
     };
     current.onerror=current.onmessageerror=()=>{if(active())done(errors.worker);};
     state.working=!automatic;
     if(state.audio){state.audio.checking=!!fades.length;state.audio.note='';}
     if(automatic)updateTiming();else refresh('timing');
     update();
     current.postMessage({...device,trackPositions:true,schedules,save:snapshot(),plan,fight,roll:last.roll,delays:last.delays,fieldPhase:last.fieldPhase});
   }catch{done(errors.worker);}
 }
 function execute(suggest,another,retry,example){
   stopAudio(false);
   if(!another&&!retry)clear();
   message='Loading battle data…';
   const fail=key=>{stop();message=errors[key]||key;refresh('run');};
   function accept({comparison:summary,...data}){
     const reading=!!preview;
     stop();
     if(suggest)report=summary;
     if(retry){original={plan,stall:retry};stall=null;ui={};}
     message='';plan=data.plan;last={...data,suggest,timing:comparison(data)};
     if(!rate&&!scripted(fight.n)){
       rate=createRate();
     }
     if(suggest)ui={};
     refresh(reading&&!root.contains(document.activeElement)?undefined:report?.examples.length>1?'strategy':'run');
     status.textContent=report&&!report.choices.length?'No win found.':root.querySelector('.bp-result h2').textContent;
     status.classList.add('bp-sr');
     
     checkAudio();
   }
   if(example)return accept(example);
   try{
     const current=job=suggest?new BattleBatch():new Worker(new URL('./planner-worker.mjs',import.meta.url),{type:'module'});
     const watch=()=>{
       if(current!==job)return;
       clearTimeout(timer);
       timer=setTimeout(()=>fail('limit'),120000);
     };
     if(suggest)current.onprogress=watch;
     watch();
     current.onmessage=({data})=>{
       if(current!==job)return;
       if('warning' in data){
         showWarning(data.warning);return;
       }
       if(data.grid){
         watch();
         status.textContent='Testing formation '+data.grid+' of '+data.total+(data.round?' · Round '+data.round:'…');
         return;
       }
       if(retry&&data.tried!=null){
         stop();
         stall={...retry,...data};
         message=progressText(stall,name(chosen(plan,fight)[stall.slot]));
         refresh('run');return;
       }
       if(data.error){
         if(data.stall&&!suggest&&!another&&!retry){
           stall=data.stall;
           return fail(progressText(stall,name(chosen(plan,fight)[stall.slot])));
         }
         return fail(data.error);
       }
       if(data.preview){
         const example=data.preview;
         preview={data:example,keep:()=>{if(current===job)accept(example);}};
         plan=example.plan;ui={};
         message='Comparing saved setups…';
         refresh();
         return;
       }
       if(data.early){
         takeEarly=()=>{
           if(job!==current)return;
           accept(data.early);
         };
         const existing=root.querySelector('.bp-early');
         if(existing)existing.onclick=takeEarly;
         else view.notices.append(button('Use early results',takeEarly,'bp-early'));
         return;
       }
       if(data.search||data.round)watch();
       if(data.search){
         status.textContent='Comparing saved setups · Roll '+data.pass+' of '+data.of+' · Setup '+data.setup+' of '+data.setups;
         return;
       }
       if(!data.result){
         status.textContent=data.round?'Round '+data.round:'Preparing battle…';return;
       }
       accept(data);
     };
     current.onerror=current.onmessageerror=()=>{if(current===job)fail('worker');};
     current.postMessage({...device,trackPositions:true,save:snapshot(),plan:suggest?null:plan,fight,suggest,another,retrySlot:retry?.slot});
     refresh('run');
   }catch{fail('worker');}
 }
 observe(({data,slot:key,busy:reading,failed:bad})=>{
   const next=data?.battleInput?data:null;
   stale=!!data&&!next;
   if(save===next&&slot===key&&busy===reading&&failed===bad)return;
   busy=reading;failed=bad;
   if(save!==next||slot!==key){
     if(slot!==key||!next)device={...device,reserve:{}};
     view.dismiss();other?.rate?.stop();other=undefined;
     save=next;slot=key;reset();
   }
   else if(busy)clear();
   refresh();
 },signal,{includeBusy:true});
 const watch=new MutationObserver(()=>{if(root.closest('[hidden]'))leave();});
 watch.observe(root.closest('article'),{attributes:true,attributeFilter:['hidden']});
 function leave(){
   view.pause();view.dismiss();
   clearTimeout(urlTimer);
   stopAudio(false);
   if(job){stop();message='Test cancelled.';}
   rate?.leave();
 }
 window.addEventListener('pageshow',e=>{if(e.persisted&&!root.closest('[hidden]'))refresh();},{signal});
 signal.addEventListener('abort',()=>{leave();watch.disconnect();},{once:true});
 window.addEventListener('pagehide',leave,{signal});
 return requested=>{
   clearTimeout(urlTimer);
   started=true;
   const target=requested&&find(+requested);
   if(target&&fight!==target)choose(target,false);
   else refresh();
 };
}
