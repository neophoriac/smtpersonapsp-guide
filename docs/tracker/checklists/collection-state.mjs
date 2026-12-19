import {hasBit} from '../../saves/save-decode.mjs';
import {continuesRun,rewardState} from './reward-state.mjs';

// A pickup can appear in more than one rendering of the same room.
export const boxKey=entry=>'pickup:'+entry.bit;
export const marked=(state,key)=>typeof state.marks?.[key]==='boolean';
export function boxOpened(entry,state){
  const key=boxKey(entry);
  return entry.item&&marked(state,key)?state.marks[key]:hasBit(state.data?.pickups,entry.bit);
}
export function trackedReward(rule,state){
  if(rule.trap||!marked(state,rule.id))return rewardState(rule,state.data,state.answers);
  return state.marks[rule.id]?{group:'claimed',status:'claimed',manual:true}:
    {group:'unknown',status:'uncollected',manual:true};
}
export function collectedPins({objects,rewards},state,world){
  const ids=new Set();
  for(const entry of objects){
    if(!entry.item||!boxOpened(entry,state))continue;
    for(const link of entry.links)if(link.world===world)ids.add(link.id);
  }
  for(const rule of rewards){
    if(!rule.trap&&rule.world===world&&trackedReward(rule,state).group==='claimed')ids.add(rule.id);
  }
  return ids;
}

// Marks are local corrections. Drop them on a new run, rewind, or route fork.
// A fresh visit and a newly due question must not inherit a stale check.
export function continuingMarks(rules,state,next){
  if(state.data&&!continuesRun(state.data,next))return {};
  const marks={...state.marks};
  if(!state.data||state.data.seconds!==next.seconds||state.data.event!==next.event){
    for(const key of Object.keys(marks))if(key.startsWith('visit:'))delete marks[key];
  }
  for(const rule of rules){
    if(!marked(state,rule.id))continue;
    const newVisit=rule.repeat&&(!state.data||state.data.seconds!==next.seconds||state.data.event!==next.event||
      rewardState(rule,state.data).group!==rewardState(rule,next).group);
    if(newVisit||(rule.question&&rewardState(rule,next).group==='need'))delete marks[rule.id];
  }
  return marks;
}
