import {hasBit} from '../saves/save-decode.mjs';
import {boxRoute,eventRoute,routeScope} from './tracker-routes.mjs';
import {activityProgress} from './checklists/optional-state.mjs';
import {ultimateProgress} from './checklists/ultimate-state.mjs';
import {boxOpened,trackedReward} from './checklists/collection-state.mjs';
import {bossRecords} from './checklists/boss-state.mjs';

export const listNames={
  boxes:'Item boxes',traps:'Trap boxes',rewards:'Story rewards',optional:'Optional activities',
  bosses:'Bosses',shards:'Mirror shards',towers:'Towers',spellCards:'Spell-card credits',movies:'Movie gallery',routes:'Route clears'
};

// Optional content is one record per guide page. Do not require mutually
// exclusive paths, an absent party member or the other tower shortcut.
export function finishedActivity(id,{rows,checked,max,excluded}){
  if(excluded||!max)return false;
  const done=key=>rows.some(row=>row.id===key&&row.done);
  if(id==='nemesis-shortcuts')return done('five')||done('six')||
    ['present','luna','bird','sol'].every(done);
  if(id==='ambrosia-exchanges')return done('intro')&&checked>=Math.min(6,max);
  return checked===max;
}

function projectRewards(data,scope){
  return data.rewards.filter(scope.reward).map(rule=>{
    const source=scope.source(eventRoute(rule),s=>trackedReward(rule,s).group==='claimed');
    const result=trackedReward(rule,source);
    return {rule,source,result,done:result.group==='claimed'};
  });
}
function projectActivities(data,scope,rules){
  const activities=new Map();
  for(const a of data.activities){
    if(!scope.activity(a))continue;
    if(a.id==='ultimate-personas'){
      const progress=ultimateProgress(a,scope);
      if(!progress.excluded&&progress.max)activities.set(a.id,{progress,done:finishedActivity(a.id,progress)});
      continue;
    }
    const owner=a.id==='alice'&&scope.branches.short?'snow':eventRoute(a);
    const source=scope.source(owner,s=>finishedActivity(a.id,activityProgress(a,s,rules)));
    const progress=activityProgress(a,source,rules,scope.route||scope.both?scope.step:null);
    activities.set(a.id,{source,progress,done:finishedActivity(a.id,progress)});
  }
  return activities;
}
// Keep original indices for profile records so filtering cannot relabel movies.
export function trackerView(data,state,both=false){
  const scope=routeScope(state,both);
  const rules=new Map(data.rewards.map(r=>[r.id,r]));
  const objects=data.objects.filter(scope.box).map(entry=>{
    const source=scope.source(boxRoute(entry.bit),s=>boxOpened(entry,s));
    return {entry,source,done:boxOpened(entry,source)};
  });
  const rewards=projectRewards(data,scope);
  const activities=projectActivities(data,scope,rules);
  // The Story chip always describes the current slot, even in Both routes.
  const current=both?routeScope(state):scope;
  const currentRewards=both?projectRewards(data,current):rewards;
  const currentActivities=both?projectActivities(data,current,rules):activities;
  const list=(id,flags,available=true,indices=null)=>({
    id,name:listNames[id],flags,total:flags.length,available,indices,
    done:available?flags.filter(Boolean).length:0
  });
  const bank=(id,sources,accept=()=>true)=>{
    const names=data.completion[id];
    const valid=sources.map(s=>s?.[id]).filter(bits=>Array.isArray(bits)&&bits.length===names.length&&bits.every(b=>typeof b==='boolean'));
    const indices=names.map((_,i)=>i).filter(accept);
    return list(id,indices.map(i=>valid.some(bits=>bits[i])),!!valid.length,indices);
  };
  const snow=scope.source('snow')?.data;
  const set=n=>hasBit(snow?.flags,n);
  const system=state.system?.data;
  const bosses=bossRecords(data.bossPins,scope,system,activities);
  const encounters=bosses.flatMap(group=>group.rows);
  const counted=encounters.filter(row=>row.counted);
  const bossFlags=counted.length?counted.map(row=>row.done):encounters.filter(row=>row.waiting==='slot').map(()=>false);
  const lists=[
    list('boxes',objects.filter(r=>r.entry.item).map(r=>r.done)),
    list('traps',[...objects.filter(r=>!r.entry.item),...rewards.filter(r=>r.rule.trap)].map(r=>r.done),!!state.data),
    list('rewards',rewards.filter(r=>!r.rule.trap).map(r=>r.done)),
    list('optional',Array.from(activities.values(),a=>a.done)),
    list('bosses',bossFlags,!!counted.length)
  ];
  if(scope.available('snow')){
    lists.push(list('shards',data.shards.slice(0,scope.shardLimit).map(set),!!snow),
      list('towers',data.towers.map(t=>set(t.flag)),!!snow));
  }
  lists.push(bank('spellCards',scope.runs.map(s=>s.data),scope.card),
    bank('movies',[system],scope.movie),
    bank('routes',[system],i=>scope.available(i===0?'sebec':'snow')));
  return {scope,lists,objects,rewards,currentRewards,activities,currentActivities,bosses,avatar:scope.runs.some(s=>s.data?.avatarAwarded)};
}
export const completionLists=(data,state,both)=>trackerView(data,state,both).lists;

// The denominator is counted in records. A missing source is not evidence
// that the corresponding list is empty, including for old stored snapshots.
export function summarize(records,selected){
  const lists=records.map(list=>({...list,included:selected.has(list.id)}));
  const included=lists.filter(l=>l.included);
  const available=included.filter(l=>l.available);
  const sum=k=>available.reduce((total,list)=>total+list[k],0);
  return {lists,included,total:sum('total'),done:sum('done')};
}
