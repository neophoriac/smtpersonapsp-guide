import {fight} from './takeda-battle.mjs';
import {variants} from './takeda-support.mjs';
import {supplies} from './takeda-recovery.mjs';

// Space the party out with the two most vulnerable members at the back.
// Keep this independent of the test results. No searching for lucky seeds.
export function spread(start){
  const cells=[20,24,0,4,12];
  const risk=p=>p.hp/(p.resist['Machine Gun']>=10?1:Math.max(1,p.resist['Machine Gun']));
  const slots=start.team.slice().sort((a,b)=>risk(a)-risk(b)).map(p=>p.slot);
  return {...start,team:start.team.map(p=>({...p,cell:cells[slots.indexOf(p.slot)]}))};
}
const quantile=(values,fraction)=>{
  if(!values.length)return null;
  return values.sort((a,b)=>a-b)[Math.ceil(fraction*values.length)-1];
};
function summarize(row,runs){
  const victories=runs.filter(t=>t.won);
  const rounds=quantile(victories.map(t=>t.round),.5);
  const used={};
  for(const id of supplies){
    const count=quantile(runs.map(t=>t.used[id]||0),.9);
    if(count)used[id]=count;
  }
  const weapons=row.layout.team.map(({slot})=>runs.reduce((mask,t)=>mask|t.weapons[slot],0));
  const casts=row.layout.team.map(({slot})=>[0,1].map(phase=>{
    const counts=new Map();
    for(const run of runs)for(const id of run.casts[slot][phase]){
      counts.set(id,(counts.get(id)||0)+1);
    }
    return [...counts.keys()].sort((a,b)=>counts.get(b)-counts.get(a));
  }));
  const counts=key=>row.layout.team.map(({slot})=>runs.filter(t=>t[key]&1<<slot).length);
  const powers=counts('earlyPower'),later=counts('latePower'),switches=counts('changed');
  // Pick an illustrative example only after scoring all the trials.
  let sample=-1,best=-1;
  for(const [i,t] of runs.entries()){
    if(!t.won||t.round!==rounds)continue;
    const score=8*t.powers.some(Boolean)+4*t.weapons.some(Boolean)+!!t.misses+!!t.heals+!!t.blinds;
    if(score>best){sample=i;best=score;}
  }
  return {...row,total:runs.length,wins:victories.length,clean:victories.filter(t=>!t.ko).length,
    unfinished:runs.filter(t=>!t.won&&!t.lost).length,rounds,
    agents:quantile(victories.map(t=>t.clear),.5),used,blind:runs.filter(t=>t.blinds).length,
    weapons,casts,powers,later,switches,sample};
}
const seed=i=>Math.imul(i+1,0x7373521b)>>>0;
// Yield short batches so the page remains responsive. The caller cancels
// by dropping the iterator when the slot, selection or page changes.
export function* trials(start,count=500,search){
  const primary={layout:start,name:'As saved',check:search?.check};
  const alternatives=[],finalists=[primary],seen=new Set();
  const key=layout=>layout.team.map(p=>p.persona+'@'+p.cell).join();
  seen.add(key(start));
  function add(row,to){
    const id=key(row.layout);
    if(!seen.has(id)){seen.add(id);to.push(row);}
  }
  add({...primary,name:'Spread out',layout:spread(start)},finalists);
  if(search){
    for(const row of search.saved)add({...row,check:search.check},alternatives);
    // Keep a front line for short-range skills and leave the other
    // positions to long-range attackers and healers.
    for(const row of [primary,...search.parties]){
      const {layout}=row;
      const front=layout.team.slice().sort((a,b)=>a.priority-b.priority);
      const cells=[0,4,2,20,24];
      const team=layout.team.map(p=>({...p,cell:cells[front.indexOf(p)]}));
      const custom=row!==primary;
      if(custom){
        add({...row,name:'New Personas',custom},alternatives);
        add({...row,name:'New Personas · Spread',layout:spread(layout),custom},alternatives);
      }
      add({...row,name:custom?'New Personas · Front':'Front line',layout:{...layout,team},custom},alternatives);
    }
  }
  const policy=(heal,tactics)=>({heal,boost:true,items:true,physical:true,compareSpells:true,...(tactics&&{tactics})});
  // Screen additional combinations on their own small set of rolls.
  // Never reuse these rolls in the comparison or the final estimate.
  const pilot=Math.min(count,24);
  let done=0;
  const screening=alternatives.flatMap(row=>[null,...variants(row.layout.team)].map(tactics=>({row,tactics})));
  const extra=row=>variants(row.layout.team).length;
  const finalistRuns=finalists.reduce((n,row)=>n+3+extra(row),0);
  let total=pilot*screening.length+count*(finalistRuns+Math.max(0,...alternatives.map(row=>3+extra(row)))+3);
  function* evaluate(row,n,offset,focus=false){
    const runs=[];
    for(let i=0;i<n;i++){
      runs.push(fight(row.layout,row.policy,seed(i+offset),{focus}));
      if(++done%8===0)yield done/total;
    }
    const result=summarize(row,runs);
    const idx=result.sample;
    result.sample=idx<0?null:seed(offset+idx);
    return result;
  }
  let candidate,screen;
  for(const {row,tactics} of screening){
    const score=yield* evaluate({...row,policy:policy(.65,tactics)},pilot,count*4);
    if(!screen||score.wins>screen.wins||score.wins===screen.wins&&
      (score.clean>screen.clean||score.clean===screen.clean&&score.rounds<screen.rounds)){
      candidate=row;
      screen=score;
    }
  }
  if(candidate)finalists.push(candidate);
  const rows=finalists.flatMap(row=>{
    const policies=[.4,.65,.8].map(heal=>policy(heal));
    for(const tactics of variants(row.layout.team))policies.push(policy(.65,tactics));
    return policies.map(policy=>({...row,policy,changed:row.layout.team.some((p,i)=>p.cell!==start.team[i].cell)}));
  });
  total=done+count*(rows.length+3);
  const scores=[];
  for(const row of rows)scores.push(yield* evaluate(row,count,0));
  // Avoid choosing a much bloodier plan over a handful of lucky rolls.
  const best=Math.max(...scores.map(s=>s.wins));
  const top=scores.filter(s=>s.wins>=best-Math.floor(count/100)&&(!best||s.wins))
    .sort((a,b)=>b.clean-a.clean||b.wins-a.wins||a.rounds-b.rounds)[0];
  const winner=rows[scores.indexOf(top)];
  // Test again on entirely new seeds and check focused enemy fire separately.
  const result=yield* evaluate(winner,count*2,count);
  const focused=yield* evaluate(winner,count,count*3,true);
  const replay=result.sample===null?null:fight(winner.layout,winner.policy,result.sample,{trace:true});
  // With no victory, show how one actual validation trial ended. Do not
  // count the replay as another draw or present it as a winning plan.
  const attempt=replay?null:fight(winner.layout,winner.policy,seed(count),{trace:true});
  return {scores,result,focused,replay,attempt,screened:screening.length,pilot};
}
