import {activityProgress} from './optional-state.mjs';

const labels={
  unknown:'Not recorded', manual:'Manual check',recorded:'Recorded in save',visited:'Visit confirmed by shard',
  route:'Other route',party:'Different party',missed:'Missed',past:'Window closed · manual check',
  late:'Late attempt recorded',attempt:'Attempt recorded',access:'Access unlocked · confirm passage',
  locked:'Access locked',visit:'No win this visit',victory:'Won this visit',
  paid:'Won · reward collected',won:'Won · return to the room',opened:'Won · passage open',
};
function connect(root,activity,session,signal){
  let history;
  const count=root.querySelector('[data-side-count]');
  const bar=root.querySelector('progress');
  const fact=root.querySelector('.side-fact');
  const drawRows=activity.checks.map(step=>{
    const li=root.querySelector('[data-side-step="'+step.id+'"]');
    const check=li.querySelector('input'),reset=li.querySelector('button'),status=li.querySelector('.side-state');
    check.addEventListener('change',()=>session.mark(step.key,check.checked,history),{signal});
    reset.addEventListener('click',()=>{
      check.focus({preventScroll:true});
      session.mark(step.key,null,history);
    },{signal});
    return (row,loaded)=>{
      li.hidden=!!row.hidden;
      check.checked=row.done;
      reset.hidden=!row.manual;
      reset.textContent=loaded?'Use save':'Reset';
      li.dataset.done=row.done;
      li.dataset.state=row.status;
      const source=loaded?labels[row.status]:'';
      status.textContent=row.manual?['Manual',source==='Manual check'?'':source].filter(Boolean).join(' · '):source;
      status.hidden=!status.textContent;
    };
  });
  return (progress,loaded,route)=>{
    history=route;
    const {rows,checked,max,excluded,medal,coins}=progress;
    const choices=activity.alternatives||(activity.id==='ambrosia-exchanges'&&max===7);
    const value=excluded?'Other route':choices?checked+' done':checked+' / '+max;
    if(count.textContent!==value)count.textContent=value;
    if(bar){
      bar.hidden=excluded||choices;
      bar.max=max||1;
      bar.value=checked;
    }
    fact.textContent=medal?'Medal in inventory':Number.isInteger(coins)?'Casino coins · '+coins.toLocaleString('en-US'):'';
    fact.hidden=!fact.textContent;
    rows.forEach((row,i)=>drawRows[i](row,loaded));
  };
}

// Both views stay mounted. Update controls in place so keyboard focus and
// expanded groups survive an import or a change elsewhere on the map.
export function setupOptional(guide,session,data,signal){
  const rewards=new Map(data.rewards.map(r=>[r.id,r]));
  const updates=data.activities.map(activity=>{
    const [chapter,tracker]=['data-page','data-side-list'].map(attr=>
      connect(guide.querySelector('['+attr+'="'+activity.id+'"]'),activity,session,signal));
    return (state,view)=>{
      const progress=activityProgress(activity,state,rewards);
      chapter(progress,!!state.data);
      const current=view.activities.get(activity.id);
      tracker(current?.progress||progress,!!(current?.source||state).data,current?.source.history);
    };
  });
  return (state,view)=>{for(const update of updates)update(state,view);};
}
