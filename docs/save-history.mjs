import templates from './persona-history-data.mjs';
import {hasBit} from './save-decode.mjs';
import {chamberWin} from './save-evidence.mjs';

const signatures=new Map(),rewards=new Map(),totems=new Map();
for(const [id,key,reward,totem] of templates){
  signatures.set(key,id);
  if(reward)rewards.set(reward,id);
  if(totem)totems.set(id,totem);
}

export function ownedPersonas(save){
  const ids=new Set((save.storedPersonas||[]).map(p=>p.id));
  for(const member of save.members||[])for(const p of member.personas)if(p)ids.add(p.id);
  return ids;
}

// Positive evidence only. A matching row can show prior possession, but
// cannot tell us whether the player released it or a story event removed it.
export function knownPersonas(save){
  const ids=ownedPersonas(save);
  for(const id of save.history?.personas||[])ids.add(id);
  for(const [id,key] of save.stockTraces||[]){
    const match=signatures.get(key);
    if(match&&(!id||id===match))ids.add(match);
  }
  const receipt=item=>{
    const id=rewards.get(item);
    if(id)ids.add(id);
  };
  for(const [item,count] of Object.entries(save.inventory||{}))if(count>0)receipt(Number(item));
  for(const member of save.members||[])for(const item of member.equipment||[])receipt(item);
  // Set iteration visits new entries once. A required totem can in turn be
  // an exclusive release reward, even after it was consumed (e.g. Morning Star).
  for(const id of ids)receipt(totems.get(id));
  return ids;
}

const finals=new Map([[1222,[383,0x293]],[1234,[384,0x292]]]);
export function minimumWins(save,event){
  if(!save||!finals.has(event))return 0;
  const [medal,payout]=finals.get(event);
  const count=save.stock?.[medal]??0;
  const medals=Number.isInteger(count)&&count>0&&count<=127?count:0;
  const paid=hasBit(save.flags,payout),won=hasBit(save.flags,chamberWin(event));
  // One payout per visit. An unpaid victory is additional to the medals
  // still held. Never add counts from two snapshots of the same playthrough.
  const observed=Math.max(medals,Number(paid))+Number(won&&!paid);
  return Math.max(observed,save.history?.wins[event]||0,save.evidence?.['won'+event]?1:0);
}

// The session supplies a previous snapshot only after its continuation check.
// Old snapshots can still contribute live stock, equipment and medals.
export function withHistory(decoded,previous){
  const {stockTraces,...save}=decoded;
  const ids=knownPersonas(decoded);
  if(previous)for(const id of knownPersonas(previous))ids.add(id);
  const wins={};
  for(const event of finals.keys())wins[event]=Math.max(minimumWins(decoded,event),minimumWins(previous,event));
  return {...save,history:{personas:[...ids],wins}};
}

export function validHistory(history){
  return Array.isArray(history?.personas)&&history.personas.length<=100&&
    history.personas.every(id=>Number.isInteger(id)&&id>=1&&id<=100)&&
    [...finals.keys()].every(id=>Number.isInteger(history.wins?.[id])&&history.wins[id]>=0&&history.wins[id]<=128);
}
