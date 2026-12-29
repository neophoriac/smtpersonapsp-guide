import {hasBit} from '../../saves/save-decode.mjs';
import {marked} from './collection-state.mjs';
import {matches,rewardState} from './reward-state.mjs';
import {priorChamber} from '../../saves/save-evidence.mjs';
import {routeScope} from '../tracker-routes.mjs';
import {ambrosiaStatus,ultimateProgress} from './ultimate-state.mjs';

const conditional=new Set(['code','prize','poker','blackjack','hanya','five','six','down']);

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
  // Alice has a persistent defeat bit. Older snapshots may lack the bit
  // entirely, which is different from reading a zero in a numbered save.
  if(step.proof==='alice'){
    const defeated=save.evidence?.alice;
    return typeof defeated==='boolean'?(defeated?'defeated':'undefeated'):'unknown';
  }
  if(step.proof&&save.evidence?.[step.proof])return conditional.has(step.proof)?'inferred':'recorded';
  if(step.bit!=null?hasBit(save.pickups,step.bit):hit(step.done)){
    if(step.payout)return hit(rewards.get(step.payout).done)?'paid':'won';
    if(step.opened!=null)return hit(step.opened)?'opened':'won';
    if(step.repeat)return 'victory';
    if(activity.attempt)return 'attempt';
    return 'recorded';
  }
  // Keep the payout and current visit separate from a past victory. Legacy
  // snapshots have no map probes and still show their medal on its own.
  if(step.chamber&&save.evidence&&priorChamber(save,step.chamber))return 'prior';
  if(hit(step.late))return 'late';
  if(hit(step.missed))return step.done==null&&step.bit==null?'past':'missed';
  if(step.gate!=null)return hit(step.gate)?'access':'locked';
  if(step.repeat)return 'visit';
  return step.done==null&&step.bit==null?'manual':'unknown';
}
const positive=new Set(['recorded','defeated','paid','opened','won','attempt','victory','visited','inferred','prior','carried','stored','previous']);
// A cutoff or an unlocked door alone says nothing about a manual answer.
// Only offer to restore a result when the slot resolves that step.
export function hasStepResult(status){
  return positive.has(status)||['undefeated','missed','late','visit'].includes(status);
}
// Hidden rows, and rows for another route or party, count only when marked by
// hand. A page that shows some of the steps counts that part the same way.
export function countRows(rows){
  const excluded=rows.every(r=>r.status==='route'&&!r.manual);
  const included=rows.filter(r=>!r.hidden&&(r.manual||!['party','route'].includes(r.status)));
  return {checked:included.filter(r=>r.done).length,max:included.length,excluded};
}
export function activityProgress(activity,state,rewards,includeStep=null){
  if(activity.id==='ultimate-personas')return ultimateProgress(activity,routeScope(state));
  const raw=state.data;
  const save=raw&&!(hasBit(raw.flags,0x21)&&hasBit(raw.flags,0x22))?raw:null;
  const rows=activity.checks.map(step=>{
    const status=readStep(activity,step,save,rewards);
    const manual=marked(state,step.key);
    const done=manual?state.marks[step.key]:positive.has(status);
    const row={id:step.id,key:step.key,done,manual,status};
    if(step.chamber)row.chamber=step.chamber;
    if(includeStep)row.hidden=!includeStep(activity.id,step.id)||status==='party';
    return row;
  });
  const {checked,max:available,excluded}=countRows(rows);
  // The exchange checklist also counts the first conversation with Raiho/Reiho.
  const trades=activity.id==='ambrosia-exchanges'?ambrosiaStatus(save).limit:null;
  const max=trades==null?available:Math.min(available,Math.max(checked,trades+1));
  const medal=activity.medal!=null&&save?.stock?.[activity.medal]>0;
  const coins=activity.id==='casino-games'?save?.coins:null;
  return {rows,checked,max,excluded,medal,coins};
}
