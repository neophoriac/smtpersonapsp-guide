import {canInvoke,planTakeda} from './takeda-plan.mjs';
import {setupSkill} from './takeda-support.mjs';
import {prepareFight} from './takeda-battle.mjs';

// Preserve explicit picks, including the starting card of a scheduled change.
// Test every legal single substitution. Sample combinations only when there
// are too many to check on a phone. Storage never enters this list.
export function partyOptions(check,save,db,includeCarried,choices){
  const starts=check.rows.map(({m,active})=>m.personas.indexOf(active));
  const options=check.rows.map(({m,change},i)=>{
    const ids=[starts[i]];
    if(includeCarried&&!change&&choices[i]?.start==null){
      m.personas.forEach((card,j)=>{
        if(j!==starts[i]&&canInvoke(m,card))ids.push(j);
      });
    }
    return ids;
  });
  const result=[],seen=new Set([starts.join()]);
  function add(picks){
    if(seen.has(picks.join()))return;
    seen.add(picks.join());
    const config=picks.map((start,i)=>({...choices[i],start}));
    const plan=planTakeda(save,true,db,config);
    const layout=prepareFight(plan,save,db);
    if(layout)result.push({layout,check:plan});
  }
  for(const [slot,list] of options.entries()){
    for(const id of list.slice(1)){
      const picks=starts.slice();
      picks[slot]=id;
      add(picks);
    }
  }
  const total=options.reduce((n,list)=>n*list.length,1);
  // 17 is coprime to every product of one, two or three choices per slot.
  for(let n=1;n<total&&result.length<20;n++){
    let index=n*17%total;
    add(options.map(list=>{
      const id=list[index%list.length];
      index=Math.floor(index/list.length);
      return id;
    }));
  }
  return result;
}

export function savedLayouts(start,save){
  const result=[];
  for(const [index,cells] of (save.formations.grids||[]).entries()){
    if(!Array.isArray(cells)||cells.length!==start.team.length||new Set(cells).size!==cells.length||
       !cells.every(x=>Number.isInteger(x)&&x>=0&&x<25))continue;
    const team=start.team.map((p,i)=>({...p,cell:cells[i]}));
    result.push({layout:{...start,team},name:'Formation '+(index+1)});
  }
  return result;
}

export const noTarget={
  63:'Neither enemy can heal.',
  86:'Neither enemy lowers your stats.',
  91:'Neither enemy raises its stats.',
  92:'Neither enemy uses instant death or drains levels.',
  114:'You can’t flee this battle.',
  115:'Only protects you on damage floors.',
  116:'Neither enemy can prevent Persona changes.',
  243:'Keeps weaker enemies away while you explore.',
  244:'Takes you out of a dungeon between battles.',
  140:'Neither enemy uses Ice.',
  141:'You can’t cast this before the opening Fire attack. Neither enemy uses Fire afterward.',
  162:'Takeda and the Agents never try to escape.'
};
// Distinguish skills with no job in this encounter from actions the
// simulator cannot yet evaluate. A skill may also be learned mid-fight.
export function coverage(cards,db){
  const absent=new Set(),ineffective=new Set(),seen=new Set();
  for(const card of cards){
    if(!card)continue;
    for(const id of card.skills){
      if(!id||seen.has(id))continue;
      seen.add(id);
      if(db.spells[id]||db.strikes[id]||db.breaths[id]||setupSkill(id)||id===90||id>=95&&id<=109)continue;
      if(noTarget[id]||id>=49&&id<=62||id>=71&&id<=75||id>=77&&id<=85||id>=117&&id<=131){
        ineffective.add(id);
      }else absent.add(id);
    }
  }
  return {absent:[...absent],ineffective:[...ineffective]};
}
