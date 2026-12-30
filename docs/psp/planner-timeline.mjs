import {art,starting,decimal,esc,format,movement,replay} from './planner-replay.mjs';
import {header,tools,btn,icon,line,timeline,ready} from './planner-views.mjs';
import {compareSetup} from './planner-diff.mjs';

// The simulator owns plans and results. The timeline only owns the cursor,
// board selection, playback and dialogs. Keep a cursor per log, not per boss.
export function createTimeline(root,signal,actions){
 const article=root.closest('article');
 article.classList.add('pm-page');
 const s={round:1,goal:0,actor:0,foe:null,speed:1,columns:12,playing:false};
 const frame=document.createElement('div');
 frame.className='pm';
 frame.innerHTML='<header class="pm-top"><div class="pm-name"></div><div class="pm-options"></div></header><div class="pm-controls"></div><div class="pm-notices"></div><div data-content></div><div class="pm-more-tests"></div><dialog class="pm-dialog" aria-labelledby="pm-title"></dialog>';
 frame.querySelector('.pm-name').append(article.querySelector('.crumb'),article.querySelector('h1'));
 root.replaceChildren(frame);
 const part=key=>frame.querySelector(key);
 const controls=part('.pm-controls'),content=part('[data-content]'),dialog=part('dialog');
 const options=part('.pm-options'),notices=part('.pm-notices'),tests=part('.pm-more-tests');
 const cursors=new WeakMap();
 let display,timer,returnFocus,panels,opened;
 function stop(){clearInterval(timer);s.playing=false;}
 function dismiss(){
   opened=null;
   if(dialog.open)dialog.close();
   dialog.replaceChildren();
   if(returnFocus?.isConnected)returnFocus.focus({preventScroll:true});
   returnFocus=null;
 }
 function modal(heading,html='',wide=false){
   stop();
   if(!dialog.open)returnFocus=document.activeElement;
   dialog.classList.toggle('pm-wide',wide);
   dialog.innerHTML=`<header><h2 id="pm-title">${heading}</h2>${btn('close',icon('x'),'pm-icon','Close')}</header><div class="pm-body">${html}</div>`;
   if(!dialog.open)dialog.showModal();
   return dialog.querySelector('.pm-body');
 }

 dialog.addEventListener('cancel',e=>{e.preventDefault();dismiss();},{signal});
 dialog.addEventListener('click',e=>{if(e.target.closest('a[href]'))dismiss();},{signal});
 function show(key){
   const el=panels[key];
   if(!el)return;
   if(s.playing){stop();draw();}
   opened=key;
   const body=modal(({edit:'Edit setup',fight:'Choose encounter',settings:'Battle settings'})[key],'',key!=='settings');
   body.append(el);
 }
 function mount(data,buttons,sections){
   stop();
   if(opened&&!sections[opened]||dialog.open&&!opened)dismiss();
   const scroll=dialog.querySelector('.pm-body')?.scrollTop||0;
   const focused=dialog.contains(document.activeElement)?document.activeElement:null;
   const label=focused?.getAttribute('aria-label');
   const idx=focused?[...dialog.querySelectorAll('button,input,select,summary')].indexOf(focused):-1;
   panels=sections;
   Object.assign(s,data);
   const {fight,plan,log}=data;
   const team=plan?starting(plan,fight):null;
   controls.innerHTML=header(s,{plan,art:art(fight.enemy)})+(team?tools(s,{plan,team:team.team}):'');
   if(team)part('.pm-pair').append(...buttons);
   options.innerHTML=btn('settings',icon('sliders')+'Settings','','Battle settings','aria-haspopup="dialog"');
   options.firstChild.disabled=!plan||data.locked;
   for(const el of controls.querySelectorAll('[data-do=fight],.pm-modes button,.pm-strategies button'))el.disabled=data.locked;
   notices.replaceChildren();tests.replaceChildren();
   if(log?.result.rounds.length){
     if(display?.source!==log){
       display=replay({...log,plan},fight);
       display.source=log;
       display.sample=data.sample;
       display.diff=compareSetup(data.before,display.plan,data.originalFight);
       s.round=cursors.get(log)||1;
       s.actor=0;s.foe=team.foes.find(f=>f.id===fight.enemy)?.slot??null;
     }
   }else{
     display=null;s.round=1;s.actor=0;s.foe=team?.foes.find(f=>f.id===fight.enemy)?.slot??null;
   }
   s.lineup=team;
   draw();
   if(opened){
     show(opened);
     dialog.querySelector('.pm-body').scrollTop=scroll;
     const target=label&&dialog.querySelector('[aria-label="'+CSS.escape(label)+'"]')||dialog.querySelectorAll('button,input,select,summary')[idx];
     (target?.disabled?target.closest('.bp-stepper')?.querySelector('input'):target)?.focus({preventScroll:true});
   }
 }
 function draw(){
   const focused=content.contains(document.activeElement)?document.activeElement:null;
   const before=focused?.dataset.do||focused?.dataset.field;
   if(display){
     s.round=Math.max(1,Math.min(s.round,display.rounds.length));
     cursors.set(display.source,s.round);
     content.innerHTML=timeline(s,display,display.rounds[s.round-1]);
   }else content.innerHTML=s.lineup&&!s.hideStart?ready(s,s.lineup):'';
   if(before&&!focused.isConnected){
     const next=content.querySelector('[data-do="'+before+'"],[data-field="'+before+'"]');
     (next&&!next.disabled?next:content.querySelector('.pm-slot[aria-pressed=true]'))?.focus({preventScroll:true});
   }
 }
 function explain(use=false,custom=use){
   const suggested=s.mode==='suggested'&&!s.locked;
   const compareCustom=suggested&&!!s.custom;
   custom=custom&&compareCustom;
   const notWon=suggested&&display.key!=='won';
   const diff=compareCustom&&custom?compareSetup(s.custom,display.plan,s.originalFight):display.diff;
   const body=modal(notWon?'Attempted setup':suggested?'Suggested setup':'Setup changes');
   const field=f=>`<div class="pm-change"><small>${esc(f.label)}</small><span>${esc(f.a)}</span>${icon('go')}<b>${esc(f.b)}</b></div>`;
   const review=diff.parts.length?diff.parts.join(' · '):'Same formation, Personas and gear.';
   const instruction=diff.mode==='Guide orders'?'Enter each round’s orders by hand. Check your HP before the next round.':
     diff.mode==='By round'?'Use the orders shown for each round.':'Follow the listed orders in Auto or enter them individually.';
   const rows=diff.rows.map(row=>{
     const member=display.team.find(a=>a.id===row.id);
     return `<section class="pm-change-row">
       <div>${member?`<img class="pm-face" src="${member.img}" alt="">`:''}<strong>${esc(row.name)}</strong><small>${esc(row.summary)}</small></div>
       ${row.fields.map(field).join('')}
     </section>`;
   }).join('');
   body.innerHTML=`${compareCustom?`<div class="pm-basis" role="group" aria-label="Compare with">
       ${btn('basis-save','Saved party','','','aria-pressed="'+!custom+'"')}
       ${btn('basis-test','My test setup','','','aria-pressed="'+custom+'"')}
     </div>`:''}<div class="pm-summary"><strong>${review}</strong>
     <small>${diff.mode} · ${instruction}</small></div>
     ${suggested&&s.custom?'<p class="pm-note">Using this setup will replace your edits in Test my setup.</p>':''}
     ${diff.parts.length||diff.settings.length?'<div class="pm-change pm-columns"><span></span><b>'+(custom?'Test setup':s.sample?'Sample':'Saved')+'</b><span></span><b>'+(notWon?'Attempt':suggested?'Suggested':'Test setup')+'</b></div>':''}
     ${diff.settings.map(field).join('')}
     ${rows}
     <small>${s.sample?'Sample party':'Your save stays unchanged.'}</small>
     ${suggested?btn('apply',(s.custom?'Replace my setup':'Test this setup')+' '+icon('go'),'pm-accent'):''}`;
   body.querySelectorAll('.pm-basis button').forEach(button=>button.onclick=()=>{
     explain(use,button.dataset.do==='basis-test');
     dialog.querySelector('.pm-basis [aria-pressed=true]').focus({preventScroll:true});
   });
 }
 function compare(){
   const {examples,choices,unfinished}=s.report;
   modal('Strategy comparison',`<div class="pm-metrics"><b></b><b>Reliable</b><b>Fastest</b><b>Conserve</b>${['Wins','Rounds','Items','SP','Lowest HP','Unfinished'].map((l,i)=>`<span>${l}</span>`+choices.map(k=>{
     const x=examples[k].stats;
     return '<span>'+[x.wins+'/'+x.trials,decimal(x.turns),decimal(x.items),decimal(x.sp),Math.round(x.hp*100)+'%',x.incomplete||0][i]+'</span>';
   }).join('')).join('')}</div><p>${examples.length===1?'One setup led all three categories. ':examples.length===2?'One setup led two categories. ':''}Each finalist ran ${examples[0].stats.trials} times. ${unfinished?unfinished+' tests ended early. ':''} Averages cover wins only. Lowest HP is the share of health left for the most injured ally.</p><p>The battle view shows one example. A different roll or a pause before confirming orders can change the outcome.</p>`);
 }
 function details(){
   const r=display.rounds[s.round-1];
   const changes=r.moves.length?'<strong>Movement</strong><ul class="pm-moves">'+r.moves.map(u=>'<li>'+esc(movement(u))+'</li>').join('')+'</ul>':
     '<p>'+(r.tracked?'No one changed squares.':'Only starting positions are available for this round.')+'</p>';
   modal('Round '+r.n+' of '+display.rounds.length,`<div class="pm-detail">${r.orders.map(o=>line(o)).join('')}</div><strong>${esc(s.title)} · ${format(r.boss)} HP</strong><div class="pm-details-foes">${r.foes.map(f=>'<div><img src="'+f.img+'" alt="">'+esc(f.label)+'<b>'+(f.left?'Fled':f.hp?format(f.hp)+' HP':'KO')+'</b></div>').join('')}</div>${changes}`);
 }
 function play(){
   if(display.rounds.length<=1)return;
   if(s.playing){stop();draw();return;}
   if(s.round===display.rounds.length)s.round=1;
   s.playing=true;
   timer=setInterval(()=>{
     s.round++;if(s.round>=display.rounds.length)stop();
     draw();
   },1500/s.speed);
   draw();
 }

 frame.addEventListener('click',event=>{
   const target=event.target.closest('button[data-do]');
   if(!target||target.disabled)return;
   const [key,value]=target.dataset.do.split('-');
   if(key==='close'){dismiss();return;}
   if(key==='play'){play();return;}
   if(key==='speed'){
     s.speed=({1:2,2:0.5,0.5:1})[s.speed];
     if(s.playing){stop();play();}else draw();return;
   }
   if(s.playing){stop();draw();}
   switch(key){
     case 'fight':case 'settings':case 'edit':show(key);return;
     case 'battle':case 'suggested':actions.switchMode(key);return;
     case 'goal':actions.selectGoal(+value);return;
     case 'use':case 'changes':case 'review':explain(key==='use');return;
     case 'apply':dismiss();actions.copy();return;
     case 'info':modal('How to use the planner','<p><b>Find a strategy</b> compares setups using only your saved party, Personas and inventory. Choose <b>Use setup</b> to review the changes and copy them to your test.</p><p><b>Test my setup</b> lets you edit your party, formation and orders. Nothing changes in the game or your save.</p><p>Choose an encounter by name, location or number. Settings include battle speed, opening conditions where available and PPSSPP options.</p><p>Select a round or press Play. The grids show positions after each round. Arrows mark previous squares. Numbers identify enemies of the same kind. A KO marker disappears if someone takes that square.</p><p>Playback speed only affects the timeline. Open the full report for the battle log and additional tests.</p>');return;
     case 'page':s.round=+value;break;
     case 'earlier':case 'later':{
       const page=Math.floor((s.round-1)/s.columns)+(key==='later'?1:-1);
       s.round=page*s.columns+1;break;
     }

     case 'round':{
       s.round=+value;
       const actor=event.target.closest('[data-actor]')?.dataset.actor;
       if(actor!=null)s.actor=+actor;
       break;
     }
     case 'prev':s.round=s.round===1?display.rounds.length:s.round-1;break;
     case 'next':s.round=s.round===display.rounds.length?1:s.round+1;break;
     case 'actor':s.actor=+value;break;
     case 'foe':s.foe=+value;break;
     case 'detail':details();return;
     case 'compare':compare();return;

     default:return;
   }
   draw();
 },{signal});
 frame.addEventListener('change',e=>{
   if(e.target.dataset.field==='range'){stop();s.round=Number(e.target.value);draw();}
 },{signal});
 // Keep the range element under the pointer while scrubbing, even across pages.
 frame.addEventListener('input',e=>{
   const slider=e.target;if(slider.dataset.field!=='round')return;
   stop();s.round=Number(slider.value);
   const tmp=document.createElement('div');tmp.innerHTML=timeline(s,display,display.rounds[s.round-1]);
   cursors.set(display.source,s.round);
   const fake=tmp.querySelector('input[type=range]');
   slider.style.cssText=fake.style.cssText;
   const player=slider.parentElement,updated=fake.parentElement;
   for(const a of ['prev','play','next'])player.querySelector('[data-do="'+a+'"]').replaceWith(updated.querySelector('[data-do="'+a+'"]'));
   player.querySelector('b').innerHTML=updated.querySelector('b').innerHTML;
   for(const key of ['.pm-graph','.pm-readout','.pm-field','.pm-ranges']){
     const replacement=tmp.querySelector(key);if(replacement)content.querySelector(key).replaceWith(replacement);
   }
 },{signal});
 const resize=new ResizeObserver(([entry])=>{
   if(!entry.contentRect.width)return;
   const w=entry.contentRect.width*16/parseFloat(getComputedStyle(document.documentElement).fontSize);
   const columns=w<340?3:w<410?5:w<500?6:w<565?8:w<775?9:12;
   if(s.columns!==columns){s.columns=columns;draw();}
 });
 // The header has the same width, but changing the timeline cannot resize it.
 resize.observe(frame.querySelector('.pm-top'));
 const pause=()=>{if(s.playing){stop();draw();}};
 document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();},{signal});

 signal.addEventListener('abort',()=>{stop();resize.disconnect();dismiss();},{once:true});
 return {mount,notices,tests,show,dismiss,pause,opened:()=>opened};
}

