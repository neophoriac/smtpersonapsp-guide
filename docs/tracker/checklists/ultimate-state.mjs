import {hasBit} from '../../saves/save-decode.mjs';
import {knownPersonas} from '../../saves/save-history.mjs';
import {committedRoute} from '../../saves/save-session.mjs';
import {marked} from './collection-state.mjs';

// Only the third tower settles the total. Spent Ambrosia still counts
// toward the number of items and fusions this playthrough can earn.
export function ambrosiaStatus(save){
  const set=n=>hasBit(save?.flags,n);
  const held=save?.stock?.[108];
  const traded=[158,159,160,161,162,163].filter(set).length;
  const settled=Number.isInteger(held)&&[0x91,0x92,0x93].every(set);
  return {held,traded,limit:settled?Math.min(5,held+traded):null};
}

// A party can split temporarily in Alaya Cavern. The recruitment flags
// still identify the fifth member even while only two people are present.
function partyFor(save,route,set){
  if(route==='snow'){
    if(!set(0x8b))return null;
    return [1,7,8,...[3,4,6].filter((_,i)=>set([0x28,0x89,0x29][i]))];
  }
  const recruit=[3,6,7,9].find((_,i)=>set([0x28,0x29,0x2a,0x35][i]));
  if(recruit)return [1,2,4,5,recruit];
  return save?.party?.length===5?save.party:null;
}

function routeProgress(route,steps,source,scope){
  const save=committedRoute(source.data)===route?source.data:null;
  const set=n=>hasBit(save?.flags,n);
  const party=partyFor(save,route,set);
  const known=save?knownPersonas(save):new Set();
  const carried=new Map();
  for(const member of save?.members||[])for(const p of member.personas)if(p)carried.set(p.id,p);
  const stored=new Map((save?.storedPersonas||[]).map(p=>[p.id,p]));
  const snow=route==='snow';
  const closed=snow?scope.branches.failed:scope.branches.short;
  const budget=snow?ambrosiaStatus(save):null;
  const fixed=snow?budget.limit!=null:set(0x166)||set(0x7b);
  const remaining=snow&&fixed?budget.held:0;
  const inactive=!save&&!!scope.current;
  const rows=steps.map(step=>{
    const {id,key,persona,item,member}=step;
    const owned=carried.get(persona)||stored.get(persona);
    const manual=!inactive&&marked(source,key);
    const hasItem=save?.inventory?.[item]>0;
    const acquired=set(step.award)||hasItem||known.has(persona);
    const status=owned?(carried.has(persona)?'carried':'stored'):
      known.has(persona)?'previous':party&&!party.includes(member)?'party':
      closed||fixed&&!remaining&&!acquired?'unavailable':hasItem?'ingredient':
      acquired?'received':snow&&fixed?'trade':'unknown';
    const done=manual?source.marks[key]:known.has(persona);
    return {id,key,done,manual,status,acquired,history:source.history,rank:owned?.rank,
      readOnly:inactive||!manual&&['party','unavailable'].includes(status),
      hidden:!scope.available(route)||closed||status==='party'&&!manual};
  });
  const checked=rows.filter(row=>row.done&&!row.hidden).length;
  // Count each unique ingredient once even after fusion consumes it.
  const earned=rows.filter(row=>row.acquired&&!row.hidden).length;
  const max=closed?0:fixed?Math.min(5,Math.max(earned+remaining,checked)):5;
  if(checked>=max)for(const row of rows){
    if(!row.done&&!row.manual&&!row.readOnly){
      row.readOnly=true;
      row.status='complete';
    }
  }
  return {route,rows,checked,max,inactive,remaining:snow&&fixed?remaining:null,
    hidden:!scope.available(route)||closed};
}

// Unlike a shared opening scene, each route needs its own fusion evidence
// and its own manual corrections, even for the same Persona.
export function ultimateProgress(activity,scope){
  const groups=['sebec','snow'].map(route=>routeProgress(route,
    activity.checks.filter(step=>step.route===route),scope.source(route),scope));
  const counted=groups.filter(g=>!g.hidden&&!g.inactive);
  const sum=key=>counted.reduce((n,g)=>n+g[key],0);
  return {groups,rows:groups.flatMap(g=>g.rows),checked:sum('checked'),max:sum('max'),excluded:!counted.length};
}
