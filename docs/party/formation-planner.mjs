import {weaponReach} from './formations.mjs';

// Cells go from front left (0) to back right (24). Each action stores
// the number of enemy squares it can reach from each player cell.
export function readPartyReach(save,{counts,patterns,weapons,abilities}){
  const {active,grids,auto}=save.formations;
  return save.members.map((member,i)=>{
    const current=grids[active]?.[i]??-1;
    const persona=member.personas[member.equipped];
    const actions=[];
    for(const slot of [0,1]){
      const id=member.equipment[slot],index=weapons[id];
      if(counts[index])actions.push({id,range:counts[index],pattern:patterns[index],kind:slot===0?'weapon':'gun',auto:auto[i]===slot});
    }
    const lowSP=persona&&member.sp[0]<persona.spCost;
    if(persona&&!lowSP){
      for(const id of new Set(persona.skills)){
        const index=abilities[id],range=counts[index];
        if(range&&range.some(n=>n!==range[0]))actions.push({id,range,pattern:patterns[index],kind:'skill'});
      }
    }
    return {current,auto:auto[i],persona:persona?.id,lowSP,actions};
  });
}

const row=cell=>Math.floor(cell/5);
const column=cell=>cell%5;
const cells=Array.from({length:25},(_,i)=>i);
// Each occupied square blocks itself and its orthogonal neighbors.
const blocks=cells.map(i=>cells.reduce((mask,j)=>
  Math.abs(row(i)-row(j))+Math.abs(column(i)-column(j))<=1?mask|(1<<j):mask,0));

// One or more attacks can reach the same square. Count it once on the
// combined grid, while the planner still evaluates each attack separately.
export function targetMask(actions,cell){
  const masks=actions.map(({pattern})=>weaponReach(pattern.rows,pattern.fixed,row(cell),column(cell)));
  return cells.map(i=>masks.some(mask=>mask[i]));
}

// The checker draws the enemy back row first. Describe the targets from
// the player's side, starting with the enemy front row.
export function targetRows(action,cell){
  const targets=targetMask([action],cell);
  const rows=[[],[],[],[],[]];
  targets.forEach((on,i)=>{if(on)rows[4-row(i)].push(column(i)+1);});
  return rows;
}

// Explain this member's own attacks with the rest of the lineup in place.
// An open cell must preserve the gaps and leave someone in the front row.
export function placementReason(members,grid,index,skillsFirst=false){
  const member=members[index],cell=grid[index];
  const attacks=member.actions.filter(a=>a.auto||a.kind==='skill'||member.auto!==2);
  const varies=a=>a.range.some(n=>n!==a.range[0]);
  const tier=a=>a.auto?(skillsFirst?1:0):a.kind==='skill'?(skillsFirst?0:1):2;
  const options=attacks.filter(a=>varies(a)&&a.range[cell]>0);
  options.sort((a,b)=>tier(a)-tier(b)||b.range[cell]-a.range[cell]);
  const action=options[0]??attacks.find(a=>a.range[cell]>0);
  const out=attacks.filter(a=>!a.range[cell]);
  const front=cell<5&&!grid.some((other,i)=>i!==index&&other<5);
  const occupied=grid.reduce((mask,c,i)=>i===index?mask:mask|blocks[c],0);
  const open=cells.filter(c=>c!==cell&&!(occupied&(1<<c))&&(!front||c<5));
  const tied=open.some(c=>attacks.every(a=>a.range[c]===a.range[cell]));
  // Keep the lead attack for the initial grid, and account for every
  // other positional skill in the explanation, including zero reach above.
  const skills=options.filter(a=>a.kind==='skill'&&a!==action);
  const facts={action,skills,out,front,tied};
  if(!action||!varies(action))return {...facts,reason:out.length?'unreachable':'free'};
  facts.rows=targetRows(action,cell);
  if(action.range[cell]===Math.max(...action.range))return {...facts,reason:'maximum'};
  if(!open.some(c=>action.range[c]))return {...facts,reason:'only'};
  const better=open.filter(c=>action.range[c]>action.range[cell]);
  if(!better.length)return {...facts,reason:'widest'};
  // When the position balances two attacks, identify the one that benefits.
  const second=options.find(a=>a.kind!=='skill'&&better.every(c=>a.range[c]<a.range[cell]));
  return {...facts,reason:'combined',second};
}

// Compare totals lexicographically. Keep as many attacks in range as
// possible before maximizing the number of squares those attacks cover.
// Bounds come from 5 members, 7 learned skills each and 25 enemy squares.
const autoBonus=5*25+1,skillBonus=35*25+1;
const autoLimit=5*(autoBonus+25),skillLimit=35*(skillBonus+25);
function rating(member,cell,skillsFirst){
  let auto=0,skills=0,other=0;
  for(const action of member.actions){
    const count=action.range[cell];
    if(!count)continue;
    if(action.auto)auto+=autoBonus+count;
    else if(action.kind==='skill')skills+=skillBonus+count;
    else if(member.auto!==2)other+=count;
  }
  // Each multiplier exceeds the whole party's maximum lower-priority
  // contribution. The final sum stays within exact integer precision.
  const primary=skillsFirst?skills*(autoLimit+1)+auto:auto*(skillLimit+1)+skills;
  const gear=primary*(10*25+1)+other;
  const from=member.current;
  const distance=from<0?0:Math.abs(row(cell)-row(from))+Math.abs(column(cell)-column(from));
  return (gear*6+Number(cell===from))*41-distance;
}

export function suggestFormation(members,skillsFirst=false){
  return bestFormation(members,(member,cell)=>rating(member,cell,skillsFirst));
}

// Use the same legality checks and search for encounter-specific scores.
// Each square's score must be independent of the other assignments.
export function bestFormation(members,scoreCell){
  if(!members.length||members.length>5)return null;
  const options=members.map(member=>cells.map(cell=>({cell,score:scoreCell(member,cell)}))
    .sort((a,b)=>b.score-a.score));
  // Ignore conflicts for an optimistic upper bound. Once a branch cannot
  // beat the best legal grid, skip it and the remaining lower scores.
  const limit=Array(members.length+1).fill(0);
  for(let i=members.length-1;i>=0;i--)limit[i]=limit[i+1]+options[i][0].score;
  const chosen=[];
  let best=-Infinity,grid=null;
  function search(i,blocked,score,front){
    const last=i===members.length-1;
    for(const {cell,score:gain} of options[i]){
      if(score+gain+limit[i+1]<=best)break;
      if(blocked&(1<<cell))continue;
      chosen[i]=cell;
      if(last){
        if(!front&&cell>=5)continue;
        best=score+gain;
        grid=chosen.slice();
      }else search(i+1,blocked|blocks[cell],score+gain,front||cell<5);
    }
  }
  search(0,0,0,false);
  return grid;
}
