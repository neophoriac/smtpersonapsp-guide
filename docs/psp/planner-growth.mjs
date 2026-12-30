import catalog from './planner-data.mjs';
import tables from './planner-growth-data.mjs';

const cap=(n,limit=99)=>Math.max(1,Math.min(limit,n));
const rankStart=[0,0,1,6,16,36,71,126,226];
export const rankPoints=rank=>[rankStart[rank],0,catalog.rankCost[rank]];
const skillOrder=[0,6,1,2,3,null,4,5];
export function learned(skills,rank){
 return skillOrder.slice(0,rank).map(i=>skills[i]).filter(Boolean);
}

// The save keeps the fused result, including item and accident changes.
// Always move from that same result so a visit to a cap cannot destroy it.
export function rerank(card,rank){
 const source=card.rankSource??card;
 if(rank===source.rank)return source;
 const stock=catalog.stock[source.id-1],g=catalog.growth[stock.growth];
 const values=[...source.stats,...source.magic].map((v,i)=>{
   const start=i*7-1;
   let total=v;
   for(let r=source.rank;r<rank;r++)total+=g[start+r];
   for(let r=source.rank;r>rank;r--)total-=g[start+r-1];
   return cap(total,i<5?99:999);
 });
 const list=[...stock.skills,source.inherited||0];
 const skills=learned(list,rank);
 return {...source,rankSource:source,rank,stats:values.slice(0,5),magic:values.slice(5),
   points:rankPoints(rank),skills,pending:list.filter(id=>id&&!skills.includes(id))};
}

export function setPersonaLevel(m,value){
 if(value===m.personaLevel)return;
 m.plOrigin??={level:m.personaLevel,exp:m.personaExp};
 m.personaLevel=value;
 if(value===m.plOrigin.level){
   m.personaExp=m.plOrigin.exp;
   delete m.plOrigin;
 }else m.personaExp=tables.xp[value];
}

export function levelStart(level){
 const exp=tables.xp[level];
 return {exp,levelExp:0,next:level===99?0:tables.xp[level+1]-exp};
}

function gains(m,level,base){
 const p=m.personaDisabled?null:m.personas[m.equipped];
 const [ma,md]=p?.magic??[1,1];
 const sp=4+Math.floor((md+ma/1.25)/49);
 if(m.id!==1){
   const [hp,...stats]=tables.members[m.id][(level-1)>>1];
   return {hp,sp,stats};
 }
 let vi=base[1],lu=base[4];
 for(const item of m.equipment){
   const extra=tables.gear[item];
   if(extra){vi+=extra[0];lu+=extra[1];}
 }
 const hp=4+Math.floor((cap(Math.max(vi,p?.stats[1]??0))+cap(Math.max(lu,p?.stats[4]??0)))/14);
 return {hp,sp};
}

export function pointsLeft(m){
 const g=m.growth;
 if(m.id!==1||!g||m.level<=g.level)return 0;
 const space=m.base.reduce((n,x)=>n+99-x,0);
 return Math.max(0,Math.min(space,3*(m.level-g.level)-g.picks.length));
}
export function assignPoints(m,index,delta){
 const {picks}=m.growth;
 if(delta>0){
   const count=Math.min(delta,pointsLeft(m),99-m.base[index]);
   for(let i=0;i<count;i++)picks.push(index);
 }else{
   for(let i=0;i>delta;i--){
     const at=picks.lastIndexOf(index);
     if(at<0)break;
     picks.splice(at,1);
   }
 }
 project(m);
}

// Manual edits are applied after growth at the level where they were made.
// A later change of gear or Rank recalculates only the projected gains.
export function manualValue(m,key,i,value){
 m[key][i]=value;
 const maximum=i===1&&(key==='hp'||key==='sp');
 if(maximum)m[key][0]=Math.min(m[key][0],value);
 if(!m.growth)return;
 const changes=m.growth.edits[m.level]??={};
 (changes[key]??={})[i]=value;
 if(maximum)changes[key][0]=m[key][0];
 if(key==='base')project(m);
}
function applyEdits(m,level){
 const edits=m.growth.edits[level];
 if(!edits)return;
 for(const [key,changes] of Object.entries(edits))Object.assign(m[key],changes);
 for(const key of ['hp','sp'])m[key][0]=Math.min(m[key][0],m[key][1]);
}
export function setLevel(m,value){
 if(m.level===value)return;
 const g=m.growth??={level:m.level,base:m.base.slice(),hp:m.hp.slice(),sp:m.sp.slice(),
   xp:{exp:m.exp,levelExp:m.levelExp,next:m.next},picks:[],edits:{}};
 m.level=value;
 if(value===g.level){
   Object.assign(m,{base:g.base,hp:g.hp,sp:g.sp},g.xp);
   delete m.growth;
   return;
 }
 // Undo discarded levels rather than iterating backwards from rounded gains.
 for(const k of Object.keys(g.edits)){
   if(+k<Math.min(value,g.level)||+k>Math.max(value,g.level))delete g.edits[k];
 }
 g.picks.length=Math.min(g.picks.length,Math.max(0,value-g.level)*3);
 Object.assign(m,levelStart(value));
 project(m);
}
export function project(m){
 const g=m.growth;
 if(!g)return;
 m.base=g.base.slice();m.hp=g.hp.slice();m.sp=g.sp.slice();
 let hp=0,sp=0;
 const dir=m.level>g.level?1:-1;
 const picks=[];
 for(let lv=g.level;lv!==m.level;lv+=dir){
   const next=lv+dir;
   // For earlier levels, the save contains no allocation history. Take
   // points from the highest stats first and mark the whole result estimated.
   if(dir<0&&m.id===1)for(let k=0;k<3;k++){
     const i=m.base.lastIndexOf(Math.max(...m.base));
     m.base[i]=cap(m.base[i]-1);
   }
   const gain=gains(m,Math.min(lv,next),m.base);
   // Multiple levels from a single victory add the running total each pass.
   hp=gain.hp+(g.together&&dir>0?hp:0);
   sp=gain.sp+(g.together&&dir>0?sp:0);
   m.hp[1]=cap(m.hp[1]+dir*hp,999);
   m.sp[1]=Math.max(0,Math.min(999,m.sp[1]+dir*sp));
   m.hp[0]=dir>0?m.hp[1]:Math.min(g.hp[0],m.hp[1]);
   m.sp[0]=dir>0?m.sp[1]:Math.min(g.sp[0],m.sp[1]);
   if(gain.stats)m.base=m.base.map((n,i)=>cap(n+dir*gain.stats[i]));
   else if(dir>0&&(!g.together||next===m.level)){
     const start=g.together?0:3*(lv-g.level);
     for(const i of g.picks.slice(start,g.together?undefined:start+3)){
       if(m.base[i]<99){m.base[i]++;picks.push(i);}
     }
   }
   applyEdits(m,next);
 }
 g.picks=picks;
}
