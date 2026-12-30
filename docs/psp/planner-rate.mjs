import {BattleBatch} from './planner-batch.mjs';
import {node} from '../tracker/tracker-dom.mjs';
import {button} from './planner-controls.mjs';
import {sampleSize,winRate} from './planner-trials.mjs';

const tally=()=>({won:0,lost:0,retreat:0,incomplete:0});
const count=(n,one,many)=>n+' '+(n===1?one:many);

// This view owns one sample for the current plan. Progress updates leave
// focus, scroll position and expanded battle log entries alone.
export function reliability({plan,fight,save,timing,animation,statPriority,firstTurn,reserve,manual=false,beforeStart}){
 const box=node('section',null,'bp-rate');
 box.setAttribute('aria-label','Strategy win rate');
 const line=node('div',null,'bp-rate-line'),summary=node('div',null,'bp-rate-summary');
 const title=node('strong'),score=node('span'),total=node('small'),label=node('div',null,'bp-rate-label');
 const progress=node('progress'),warning=node('small',null,'bp-warn');
 progress.max=sampleSize;progress.setAttribute('aria-label','Fights tested');
 const announce=node('span',null,'bp-sr');
 announce.setAttribute('role','status');
 const action=button('',()=>worker?pause():start());
 const variation=plan.pilot||manual?'when you confirm orders each round':'when you start Auto';
 const explanation=node('small','The planner varies the starting roll, the timing of the music fade, and '+variation+'. '+
   (firstTurn?'Every test starts with '+(firstTurn===2?'an ambush. ':'a first strike. '):'')+
   (plan.pilot?'Guide orders adapt as the fight unfolds.':'Your chosen orders stay the same.'));
 label.append(title,total);summary.append(label,score);
 line.append(summary,action);box.append(line,progress,warning,explanation,announce);
 let worker,timer,stats=tally(),blocked=false,resume=false,note='';
 const tested=()=>stats.won+stats.lost+stats.retreat+stats.incomplete;
 function paint(){
   const n=tested(),done=n===sampleSize,rate=winRate(stats);
   if(!worker&&!n&&!note){
     title.textContent='Win rate';
     total.textContent='Optional · '+sampleSize+' fights';
     score.textContent='';progress.hidden=true;warning.hidden=true;
     action.disabled=blocked;action.textContent='Test win rate';
     announce.textContent='';
     return;
   }
   const detail=[count(stats.won,'win','wins'),count(stats.lost,'loss','losses')];
   if(stats.retreat)detail.push(count(stats.retreat,'escape','escapes'));
   if(stats.incomplete)detail.push(stats.incomplete+' incomplete');
   title.textContent=rate==null?(done?'No finished battles':'Testing win rate'):(done?'Win rate':'Win rate so far')+' · '+rate+'%';
   total.textContent=n+' of '+sampleSize+' tested';
   score.textContent=detail.map(s=>s.replace(' ','\u00a0')).join(' · ');
   progress.value=n;progress.hidden=done;
   const caveats=[];
   if(note)caveats.push(note);
   if(stats.incomplete){
     const finished=n-stats.incomplete;
     if(!finished)caveats.push(done?'The planner couldn’t finish any fights, so there’s no win rate.':'The rate will appear when a fight finishes.');
     else caveats.push('The rate covers only '+count(finished,'finished fight','finished fights')+'. Incomplete fights could change the estimate.');
   }
   if(stats.retreat)caveats.push('If either side escapes, the fight ends without a win.');
   warning.textContent=caveats.join(' ');
   warning.hidden=!warning.textContent;
   action.disabled=blocked;
   action.textContent=worker?'Pause test':done?'Test again':n?'Resume test':'Start test';
   if(!worker||n%50===0)announce.textContent=[total.textContent,title.textContent,warning.textContent].join('. ');
 }
 function stop(){
   clearTimeout(timer);
   worker?.terminate();
   worker=null;
 }
 function pause(message='Test paused.'){
   stop();note=message;paint();
 }
 function start(batch){
   if(worker||blocked)return;
   beforeStart?.();
   if(tested()===sampleSize)stats=tally();
   note='';
   const fail=()=>pause('The test stopped. Try again to continue.');
   try{
     const active=worker=batch||new BattleBatch();
     function watch(){
       clearTimeout(timer);
       timer=setTimeout(()=>{if(active===worker)pause('This fight took too long. Resume to try a fresh roll.');},120000);
     }
     active.onprogress=()=>{if(active===worker)watch();};
     active.onerror=active.onmessageerror=()=>{if(active===worker)fail();};
     active.onmessage=({data})=>{
       if(active!==worker)return;
       if(data.error==='load')return pause('Battle data didn’t load. Check your connection and try again.');
       if(!Object.hasOwn(stats,data.trial))return fail();
       stats[data.trial]++;
       if(tested()===sampleSize)stop();
       else watch();
       paint();
     };
     active.postMessage({trials:sampleSize-tested(),plan,save,fight,timing,animation,statPriority,firstTurn,reserve});
     watch();paint();
   }catch{fail();}
 }
 // Give a single log or a timing comparison priority on slower devices.
 function suspend(value){
   if(value===blocked)return;
   blocked=value;
   if(blocked){
     resume=!!worker;
     if(worker)pause('The test will resume after this check.');
     else paint();
   }else if(resume){resume=false;start();}
   else paint();
 }
 paint();
 function leave(){
   if(worker||resume)pause();
   resume=false;
   suspend(false);
 }
 return {box,start,suspend,stop,leave,get running(){return !!worker;}};
}
