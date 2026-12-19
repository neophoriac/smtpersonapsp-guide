import {hasBit} from '../../saves/save-decode.mjs';

// Expressions refer to event flags only. The ordinary object bank and the
// reader's manually chosen story position never establish a reward cutoff.
export function matches(save,expr){
  if(expr==null)return false;
  if(Number.isInteger(expr))return hasBit(save.flags,expr);
  if(expr.all)return expr.all.every(e=>matches(save,e));
  if(expr.any)return expr.any.some(e=>matches(save,e));
  if('not' in expr)return !matches(save,expr.not);
  return save.stock?.[expr.item]>0;
}
const valid=(rule,value)=>Number.isInteger(value)&&value>=0&&value<=rule.limit;
const inconsistent=save=>hasBit(save.flags,0x21)&&hasBit(save.flags,0x22);

export function rewardState(rule,save,answers={}){
  const hit=expr=>matches(save,expr);
  if(!save||inconsistent(save))return {group:'unknown',status:'unknown'};
  if(hit(rule.excluded))return {group:'excluded',status:'excluded'};
  if(hit(rule.done)){
    const status=rule.repeat?'visitYes':rule.note?'noteRead':rule.trap?'trapped':'claimed';
    const items=rule.awards?.filter((_,i)=>hit(rule.count[i]));
    return {group:'claimed',status,items};
  }
  if(hit(rule.missed))return {group:'missed',status:rule.trap?'trapPassed':'missed'};
  if(rule.question&&hit(rule.closed)){
    // Nanjo's offer plus a dagger beyond the possible chest supply is
    // positive evidence. An absent dagger cannot disprove a past gift.
    if(rule.id==='reward-778-13-8'&&hit(0x21)&&save.evidence?.dagger)
      return {group:'claimed',status:'claimed'};
    const answer=answers[rule.id];
    if(valid(rule,answer))return {group:answer?'claimed':'missed',
      status:rule.limit>1?'received':answer?'youGot':'youMissed',answer};
    return {group:'need',status:'need'};
  }
  if(rule.repeat)return {group:'unknown',status:'visitNo',prior:hit(rule.prior)};
  if(rule.limit>1)return {group:'unknown',status:'spent',uses:rule.count.filter(hit).length};
  return {group:'unknown',status:'unknown'};
}

// PSP slots have no verified run UUID. Be conservative about reusing a
// response after switching branches or loading an earlier save. Rolling
// forward to another numbered slot in the same game is common.
export function continuesRun(previous,next){
  if(!previous?.profile||previous.profile!==next.profile||next.seconds<previous.seconds||
    inconsistent(next)||inconsistent(previous))return false;
  const lost=n=>hasBit(previous.flags,n)&&!hasBit(next.flags,n);
  if([1,0x12,0x13,0x14,0x1a,0x21,0x22,0x30,0x36,0x3d,0x40,0x46,0x47,0x53,0x54,
    0x59,0x63,0x67,0x8b,0x91,0x92,0x93,0x95].some(lost))return false;
  if(hasBit(previous.flags,0x8b)&&[0x89,0x28,0x29].some(n=>
    hasBit(previous.flags,n)!==hasBit(next.flags,n)))return false;
  if(hasBit(previous.flags,0x22)&&[0x28,0x29,0x2a,0x35].some(lost))return false;
  return !previous.pickups.some((v,i)=>(v&next.pickups[i])!==v);
}
export function continuingAnswers(rules,previous,next,answers={}){
  if(!continuesRun(previous,next))return {};
  const result={};
  for(const rule of rules){
    if(rule.question&&valid(rule,answers[rule.id])&&rewardState(rule,previous).group==='need'&&
      rewardState(rule,next).group==='need')result[rule.id]=answers[rule.id];
  }
  return result;
}
