import {hasBit} from './save-decode.mjs';

// Room order, distinct from display order. One event per chamber even where
// the Peak launches two consecutive formations. No payout bit is a win bit.
const wins=new Map([
  ...[0x298,0x297,0x299,0x294,0x296,0x295,0x29a].map((flag,i)=>[1216+i,flag]),
  ...Array.from({length:10},(_,i)=>[1225+i,0x29b+i])
]);
export const chamberWin=event=>wins.get(event);

// Only the central passage in the Ruins requires all six outer wins. In
// the Peak there is a separate passage per chamber except the last one.
export function priorChamber(save,event){
  if(!save||!wins.has(event))return false;
  const past=save.evidence;
  if(past?.['won'+event])return true;
  if(event<=1222)return save.stock?.[383]>0||event<1222&&!!past?.ruinsCenter;
  return save.stock?.[384]>0||!!past?.['gate'+event];
}

// Called only for a verified continuation of the same numbered playthrough.
// Retain earlier positives that could disappear after changing layouts,
// spending an item, taking another transport or re-entering a dungeon.
// Do not transfer a check from a manual mark into the save's evidence.
export function carryEvidence(previous,next){
  const proof={...next.evidence};
  for(const key of ['play','cram','code','prize','poker','blackjack','dagger','down']){
    if(previous.evidence?.[key])proof[key]=true;
  }
  if(previous.evidence?.hanya&&hasBit(next.flags,0xfc))proof.hanya=true;
  for(const [event,flag] of wins){
    if(hasBit(previous.flags,flag)||priorChamber(previous,event))proof['won'+event]=true;
  }
  return proof;
}
