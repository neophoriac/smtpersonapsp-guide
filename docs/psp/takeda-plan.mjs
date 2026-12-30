// A damage projection for SEBEC formation 5. No state, UI or save access.
// Keep the game's operation order. Apply its 0–3 roll before resistance.
export function spellRange(ma,spell,target){
  const base=Math.trunc(ma*ma*((.5*spell.power+5)/10)/(6*target.md));
  const multiplier=target.bonus[spell.element];
  return [base,base+3].map(n=>Math.min(9999,n*multiplier));
}
const pair=a=>Array.isArray(a)&&a.length===2&&a.every(Number.isInteger)&&a[0]>=0&&a[1]>=a[0];
// Offensive spells use the member's weapon Hit. Recompute it for a swap.
// The party has at most five attackers against five enemies, hence no side
// advantage on the opening roll. Count successful draws out of 256.
export function battleStats(m,p,db){
  if(m.base?.length!==5||p?.stats?.length!==5||!db.accuracy[m.equipment[0]])return null;
  const values=[0,...m.base.slice(2)];
  const armor=[0,0,m.base[1]];
  for(const id of m.equipment){
    const bonus=db.accuracy[id];
    if(bonus)bonus.forEach((v,i)=>values[i]+=v);
    db.armor[id]?.forEach((v,i)=>armor[i]+=v);
  }
  const [dx,ag,lu]=values.slice(1).map((v,i)=>Math.min(99,Math.max(v,p.stats[i+2])));
  const hit=values[0]+dx+Math.floor(ag/2)+Math.floor(lu/4);
  const vi=Math.min(99,Math.max(armor[2],p.stats[1]));
  const defense=armor[0]+vi+Math.floor(ag/2)+Math.floor(m.level/5);
  const evasion=armor[1]+ag+Math.floor(dx/2)+Math.floor(lu/4);
  const st=Math.min(99,Math.max(p.stats[0],m.equipment.reduce((v,id)=>v+(db.strength[id]||0),m.base[0])));
  return {hit,dx,ag,lu,st,defense,evasion,ma:p.magic[0],md:p.magic[1]};
}
export function openingHits(m,p,db){
  const stats=battleStats(m,p,db);
  if(!stats)return null;
  const {hit}=stats;
  const rolls=enemy=>Math.max(1,Math.min(256,230+2*(hit-enemy.evasion)));
  return {agent:rolls(db.agent),takeda:rolls(db.takeda)};
}

function complete(m){
  return pair(m.hp)&&pair(m.sp)&&Array.isArray(m.equipment)&&Array.isArray(m.personas)&&
    Number.isInteger(m.personaLevel)&&m.personas.every(p=>!p||(Array.isArray(p.skills)&&
      Array.isArray(p.affinity)&&Number.isInteger(p.magic?.[0])&&p.magic[0]>0&&p.spCost>0));
}

function memberPlan(m,includeCarried,db){
  const hp=m.hp[0],sp=m.sp[0],equipped=m.personas[m.equipped];
  const cards=m.personas.filter(p=>p&&hp&&(includeCarried||p===equipped)&&
    p.level<=m.personaLevel&&p.affinity[m.id-1]>=2);
  const skills=cards.flatMap(p=>p.skills.map(id=>({id,p,swap:p!==equipped})));
  const usable=skills.filter(s=>s.p.spCost<=sp);
  const attacks=skills.filter(s=>db.spells[s.id]).map(s=>{
    const spell=db.spells[s.id],ma=s.p.magic[0];
    return {...s,agent:spell.group?spellRange(ma,spell,db.agent):null,takeda:spellRange(ma,spell,db.takeda)};
  });
  // Choose one loadout before combat. Never cast two Personas in the same round.
  const best=(a,b)=>b.takeda[0]-a.takeda[0]||a.swap-b.swap||a.p.spCost-b.p.spCost;
  const bestGroup=list=>list.filter(a=>a.agent).sort((a,b)=>b.agent[0]-a.agent[0]||best(a,b))[0];
  const ready=attacks.filter(a=>a.p.spCost<=sp);
  const group=bestGroup(ready);
  const finish=ready.filter(a=>!group||a.p===group.p).sort(best)[0];
  const option=(lo,hi)=>usable.filter(s=>s.id>=lo&&s.id<=hi).sort((a,b)=>a.swap-b.swap||b.id-a.id)[0];
  const heal=option(98,100)||option(95,97);
  const support=option(90,90);
  const chosen=group||finish||support||heal;
  const active=chosen?.p||equipped;
  // An SP item can restore access to known spells during the simulation.
  // Keep the immediate damage forecast limited to affordable casts.
  const later=attacks.filter(a=>a.p===active&&a.p.spCost>sp&&a.p.spCost<=m.sp[1]);
  return {m,after:hp-Math.floor(hp/4),group,finish,heal,support,revive:option(107,108),
    afterSP:later.length?{group:bestGroup(later),finish:later.sort(best)[0]}:null,
    hits:group?openingHits(m,active,db):null,
    needsSP:skills.some(s=>s.p.spCost>sp&&(db.spells[s.id]||[90,95,96,97,98,99,100,107,108].includes(s.id))),
    rifle:db.rifles.includes(m.equipment[1])&&!!m.equipment[2],sword:db.swords.includes(m.equipment[0]),
    active,exposure:active?db.exposure[active.id]||[]:[]};
}

// Repeat only the listed spells. An Agent represents all four, each hit
// separately for the low or high end of its range. Never spend the same SP twice.
function project(rows,db,end){
  let agent=db.agent.hp,takeda=db.takeda.hp,rounds=0,clear=null;
  const sp=rows.map(r=>r.m.sp[0]);
  while(agent>0||takeda>0){
    const opening=agent>0;
    let dealt=0;
    rows.forEach((r,i)=>{
      const cast=opening?r.group:r.finish;
      if(!cast||sp[i]<cast.p.spCost)return;
      sp[i]-=cast.p.spCost;
      if(opening)agent-=cast.agent[end];
      takeda-=cast.takeda[end];
      dealt+=opening?cast.agent[end]:cast.takeda[end];
    });
    if(!dealt)break;
    rounds++;
    if(opening&&agent<=0)clear=rounds;
  }
  return {agent:Math.max(0,agent),takeda:Math.max(0,takeda),clear,rounds,sp};
}

export function planTakeda(save,includeCarried,db){
  if(!save?.members?.length||!save.members.every(complete))return null;
  const rows=save.members.map(m=>memberPlan(m,includeCarried,db));
  const bag=save.inventory;
  const owned=ids=>ids.filter(id=>bag[id]>0);
  const stock=bag?{heal:owned([1,2,3,16,27]),revive:owned([4,5]),sp:owned([34,27]),cure:owned([10,11])}:null;
  const low=project(rows,db,0),high=project(rows,db,1);
  const shopping=[];
  if(stock){
    // A suggested reserve of one heal per ally when no one can heal the group.
    const reserve=rows.some(r=>r.heal?.id>=98)?1:rows.length;
    const heals=stock.heal.reduce((n,id)=>n+bag[id],0);
    if(heals<reserve)shopping.push({id:2,count:reserve-heals,price:200});
    if(!stock.revive.length&&!rows.some(r=>r.revive))shopping.push({id:4,count:1,price:3600});
    const short=rows.some(r=>r.needsSP)||(rows.some(r=>r.group)&&(low.agent||low.takeda));
    if(!stock.sp.length&&short)shopping.push({id:34,count:1,price:500});
  }
  return {rows,stock,shopping,low,high};
}
