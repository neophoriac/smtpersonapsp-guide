import {hasBit} from './save-decode.mjs';
import {marked} from './collection-state.mjs';
import {matches,rewardState} from './reward-state.mjs';

// A positive can describe an attempt, a visit or a win. The receipt of an
// item and a manual override are separate facts. Never use the story picker.
function readStep(activity,step,save,rewards){
  if(!save)return 'unknown';
  const hit=expr=>matches(save,expr);
  if(hit(activity.excluded))return 'route';
  if(hit(step.excluded))return 'party';
  if(step.reward){
    const status=rewardState(rewards.get(step.reward),save).group;
    return status==='excluded'?'party':status==='claimed'?'recorded':status;
  }
  if(hit(step.evidence))return 'visited';
  if(step.bit!=null?hasBit(save.pickups,step.bit):hit(step.done)){
    if(step.payout)return hit(rewards.get(step.payout).done)?'paid':'won';
    if(step.opened!=null)return hit(step.opened)?'opened':'won';
    if(step.repeat)return 'victory';
    if(activity.attempt)return 'attempt';
    return 'recorded';
  }
  if(hit(step.late))return 'late';
  if(hit(step.missed))return step.done==null&&step.bit==null?'past':'missed';
  if(step.gate!=null)return hit(step.gate)?'access':'locked';
  if(step.repeat)return 'visit';
  return step.done==null&&step.bit==null?'manual':'unknown';
}
const positive=new Set(['recorded','paid','opened','won','attempt','victory','visited']);
export function activityProgress(activity,state,rewards,includeStep=null){
  const raw=state.data;
  const save=raw&&!(hasBit(raw.flags,0x21)&&hasBit(raw.flags,0x22))?raw:null;
  const rows=activity.checks.map(step=>{
    const status=readStep(activity,step,save,rewards);
    const manual=marked(state,step.key);
    const done=manual?state.marks[step.key]:positive.has(status);
    const row={id:step.id,key:step.key,done,manual,status};
    if(includeStep)row.hidden=!includeStep(activity.id,step.id)||status==='party';
    return row;
  });
  const excluded=rows.every(r=>r.status==='route'&&!r.manual);
  const included=rows.filter(r=>!r.hidden&&(r.manual||!['party','route'].includes(r.status)));
  const checked=included.filter(r=>r.done).length;
  const max=included.length;
  const medal=activity.medal!=null&&save?.stock?.[activity.medal]>0;
  const coins=activity.id==='casino-games'?save?.coins:null;
  return {rows,checked,max,excluded,medal,coins};
}
