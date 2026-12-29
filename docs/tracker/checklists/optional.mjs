import {activityProgress,countRows,hasStepResult} from './optional-state.mjs';
import {storyChoices} from '../story-choices.mjs';
import {routeScope} from '../tracker-routes.mjs';
import {ultimateProgress} from './ultimate-state.mjs';

const labels={
  carried:'In your party',stored:'In the Velvet Room',previous:'Previously owned',
  ingredient:'Fusion item in inventory',received:'Item claimed · fusion unconfirmed',
  trade:'Available for one Ambrosia',unavailable:'Item unavailable this run',
  complete:'All available fusions marked',
  defeated:'Defeated',undefeated:'Not defeated',
  unknown:'Not recorded', manual:'Manual check',recorded:'Recorded in save',visited:'Visit confirmed by shard',
  route:'Other route',party:'Different party',missed:'Missed',past:'Window closed · manual check',
  late:'Late attempt recorded',attempt:'Attempt recorded',access:'Access unlocked · confirm passage',
  locked:'Access locked',visit:'No win this visit',victory:'Won this visit',
  prior:'Won on an earlier visit',inferred:'Inferred from save',
  paid:'Won · reward collected',won:'Won · return to the room',opened:'Won · passage open',
};
function stepLabel(step,row,loaded,choices){
  if(step.persona){
    if(row.manual)return row.done?'Marked done':'Marked incomplete';
    if(row.rank)return labels[row.status]+' · Rank '+row.rank;
    return row.status==='unknown'?'':labels[row.status];
  }
  if(step.proof==='alice'){
    if(row.manual)return row.done?'Marked done':'Marked incomplete';
    return row.status==='unknown'?'Needs numbered save':labels[row.status];
  }
  const detail=step.key==='side:recruiting-reiji:factory'?choices.reiji:
    step.key==='side:other-scenes:forest'?choices.reply:null;
  if(detail)return row.manual?(row.done?'Marked done · ':'Marked incomplete · ')+detail:detail;
  const source=loaded?labels[row.status]:'';
  if(!row.manual)return source;
  if(row.status==='past')return row.done?'Confirmed by you':'Skipped by you';
  return source&&source!=='Manual check'?'Manual · '+source:'Manual';
}
// A view on another guide page names the steps it covers. It shows read-only
// ticks for the rows it has and counts only those steps. Full views show,
// mark and count every step.
function connect(root,activity,session,signal){
  const tracker=root.hasAttribute('data-side-list');
  const count=root.querySelector('[data-side-count]');
  const bar=root.querySelector('progress');
  const fact=root.querySelector('.side-fact');
  const part=root.dataset.sideSteps?.split(' ');
  const drawRows=activity.checks.map(step=>{
    const li=root.querySelector('[data-side-step="'+step.id+'"]');
    if(!li){
      if(part)return null;
      throw new Error(activity.id+' has no row for '+step.id);
    }
    if(part){
      const label=li.querySelector('[data-side-tick]');
      return row=>{
        li.dataset.done=row.done;
        li.dataset.state=row.status;
        label.textContent=row.done?' (ticked)':' (not ticked)';
      };
    }
    let history;
    const check=li.querySelector('input'),reset=li.querySelector('button'),status=li.querySelector('.side-state');
    check.addEventListener('change',()=>session.mark(step.key,check.checked,history),{signal});
    reset.addEventListener('click',()=>{
      check.focus({preventScroll:true});
      session.mark(step.key,null,history);
    },{signal});
    return (row,loaded,choices,route)=>{
      history=step.persona?row.history:route;
      li.hidden=!!row.hidden&&(tracker||!step.persona);
      if(step.persona)check.closest('.side-control').hidden=row.readOnly;
      check.checked=row.done;
      reset.hidden=!row.manual;
      reset.textContent=hasStepResult(row.status)?'Use save':'Clear mark';
      li.dataset.done=row.done;
      li.dataset.state=row.status;
      status.textContent=stepLabel(step,row,loaded,choices);
      // The bet explains the dialogue but the conversation stays manual.
      if(step.key==='side:opening-errands:bet'&&choices.bet)
        status.textContent+=' · '+choices.bet;
      status.hidden=!status.textContent;
    };
  });
  return (progress,loaded,choices,route)=>{
    const {rows,medal,coins}=progress;
    const {checked,max,excluded}=part?countRows(rows.filter(r=>part.includes(r.id))):progress;
    const alternatives=!part&&(activity.alternatives||(activity.id==='ambrosia-exchanges'&&max===7));
    const value=progress.groups&&!max?'No items available':excluded?'Other route':alternatives?checked+' done':checked+' / '+max;
    if(count&&count.textContent!==value)count.textContent=value;
    if(bar){
      bar.hidden=excluded||alternatives||!max;
      bar.max=max||1;
      bar.value=checked;
    }
    if(fact){
      fact.textContent=activity.id==='alaya-rewards'&&choices.alaya?'Saved score · '+choices.alaya:
        medal?'Medal in inventory':Number.isInteger(coins)?'Casino coins · '+coins.toLocaleString('en-US'):'';
      fact.hidden=!fact.textContent;
    }
    for(const group of progress.groups||[]){
      const section=root.querySelector('[data-ultimate-list="'+group.route+'"]');
      section.hidden=tracker&&(group.hidden||group.inactive||!group.max);
      const message=group.inactive?'Load this route’s save to track it':!group.max?'No items available':
        group.checked+' / '+group.max+(group.remaining!=null?' · '+group.remaining+' Ambrosia left':'');
      section.querySelector('[data-route-count]').textContent=' · '+message;
    }
    rows.forEach((row,i)=>drawRows[i]?.(row,loaded,choices,route));
  };
}

// Both views stay mounted. Update controls in place so keyboard focus and
// expanded groups survive an import or a change elsewhere on the map.
export function setupOptional(guide,session,data,signal){
  const rewards=new Map(data.rewards.map(r=>[r.id,r]));
  const updates=data.activities.map(activity=>{
    const tracker=connect(guide.querySelector('[data-side-list="'+activity.id+'"]'),activity,session,signal);
    const chapters=new WeakMap();
    return (state,view,choices,chapter)=>{
      const progress=activity.id==='ultimate-personas'?ultimateProgress(activity,routeScope(state,true)):activityProgress(activity,state,rewards);
      const selector='[data-page="'+activity.id+'"],[data-side-part="'+activity.id+'"]';
      const roots=chapter?.matches(selector)?[chapter]:(chapter||guide).querySelectorAll(selector);
      for(const root of roots){
        if(!chapters.has(root))chapters.set(root,connect(root,activity,session,signal));
        chapters.get(root)(progress,!!state.data,choices);
      }
      if(chapter)return;
      const current=view.activities.get(activity.id);
      const source=current?.source||state;
      tracker(current?.progress||progress,!!source.data,source.data===state.data?choices:storyChoices(source.data),source.history);
    };
  });
  return (state,view,choices,chapter)=>{for(const update of updates)update(state,view,choices,chapter);};
}
