// Formation 5 after Kandori leaves. In each row the moves are in PSP
// preference order. Bit 5*y+x denotes a reachable party cell. Recheck with
// private-research/boss-profiles/takeda-ai.cjs when changing these tables.
import {battleStats} from './takeda-plan.mjs';
import {adjustedHit,battleRandom,bestWeapon,chance,closeRanks,critical,enemyTargets,equipment,replacement,sequence,spellTargets,strikes,weaponDamage} from './takeda-attacks.mjs';
import {autoRevive,potentialFor,reserveRevive,startPower} from './takeda-potentials.mjs';
import {inflict,recover,supplies,supportOrders} from './takeda-recovery.mjs';
export {chance};
const moves=[
  [[0,103],[215,7576807],[216,7576807],[189,7]],
  [[0,796],[215,30307228],[216,30307228],[189,28]],
  [[0,14],[149,33554431],[190,31],[61,33554431],[216,33554431]],
  [[215,236775],[216,236775]],
  [[215,947100],[216,947100]]
];
// Masks for the same enemies after one row forward. Two rows forward
// puts a rear Agent in the same square as the original front Agent.
const advanced=[
  null,null,[[0,479],[149,33554431],[190,1023],[61,33554431],[216,33554431]],
  [[0,3],[215,7576807],[216,7576807]],[[0,24],[215,30307228],[216,30307228]]
];
const priorities={
  agent:[[],[255],[245,255],[235,245,255],[146,235,245,255]],
  takeda:[[],[255],[135,255],[95,179,255],[75,142,202,255],[63,120,170,215,255]]
};
const alive=x=>x.hp>0;
const health=x=>x.hp/x.max;
const weakest=(a,b)=>health(a)-health(b);
const floor=Math.floor;
const types={189:'Fist',190:'Tech',215:'Machine Gun',216:'Machine Gun',149:'Wind',61:'Nerve'};

export function enemyOrder(actor,team,rand){
  if(rand(256)<=16)return {guard:true};
  let cells=0;
  for(const p of team)cells|=1<<p.cell;
  const options=actor.advance===2?moves[actor.pos-3]:actor.advance?advanced[actor.pos]:moves[actor.pos];
  const choices=options.filter(([,mask])=>mask&cells);
  if(!choices.length)return {guard:true};
  const roll=rand(255)+1;
  const [id,mask]=choices[priorities[actor.kind][choices.length].findIndex(x=>roll<=x)];
  return {id,targets:team.filter(p=>mask&(1<<p.cell))};
}

function spellDamage(power,ma,md,guard,rand){
  const base=floor(ma*ma*((.5*power+5)/10)/(6*md));
  return (guard?floor(base/2):base)+rand(4);
}
function hurt(p,n){
  p.hp=Math.max(0,p.hp-n);
  if(!p.hp){p.blind=0;p.terror=0;}
}
function opposition(a,ctx,rand,report){
  const {team,counts,db,difficulty,focus}=ctx;
  const {guard,id,targets}=enemyOrder(a,team.filter(alive),rand);
  if(guard){a.guard=true;report?.({guard:true});return;}
  const type=id?types[id]:a.attack;
  const victims=enemyTargets(a,id,targets,rand,focus);
  const events=report?[]:null;
  for(const t of victims){
    if(!alive(a))break;
    if(!alive(t))continue;
    const code=t.resist[type];
    if(id===61){
      if(code>0&&code<=9&&rand(256)<64*code&&inflict(t,'blind')){
        ctx.blinds++;
        events?.push({target:t.slot,status:'Blind'});
      }else events?.push({target:t.slot,miss:true});
      continue;
    }
    if(rand(256)>=chance(a.hit,t.evasion,counts.foes,counts.party)){
      events?.push({target:t.slot,miss:true});continue;
    }
    let raw,crit=false;
    if(id===149)raw=spellDamage(db.actions[id],a.ma,t.md,t.guard,rand);
    else{
      const base=floor(a.atk*a.atk/(4*Math.max(t.defense,1)));
      const power=id?db.actions[id]:0;
      crit=rand(256)<critical(a,t);
      raw=Math.max(1,floor(base*((power+100)/100)))*(crit?3:1)+rand(4);
    }
    const factor=code<=9?code/4:[.5,1,2][(code-10)%3];
    let damage=floor(raw*factor);
    if(damage)damage=Math.max(1,floor(damage*[100,80,120][difficulty]/100));
    if(code>=13){
      t.hp=Math.min(t.max,t.hp+damage);
      events?.push({target:t.slot,absorb:damage});
    }else if(code>=10){
      const reflect=id===149&&damage?Math.max(1,floor(damage/4)):damage;
      hurt(a,reflect);events?.push({target:t.slot,reflect});
    }else{
      if(id!==149&&t.guard)damage=floor(damage/2);
      hurt(t,damage);
      if(!alive(t)){ctx.ko++;reserveRevive(t,ctx,rand);}
      // Formation 5 prevents the Terror flight hook.
      const terror=alive(t)&&crit&&damage>0&&damage>=floor(t.max/4)&&!rand(3)&&inflict(t,'terror');
      if(terror)ctx.terror++;
      events?.push({target:t.slot,damage,crit,terror,ko:!alive(t)});
    }
  }
  report?.({id,events});
}

// The player commits commands before speed rolls. A heal cannot anticipate
// damage later this round. Reserve an item only once and consume it on use.
function commands(ctx,policy){
  const living=ctx.team.filter(alive),targets=living.slice().sort(weakest);
  const orders=new Map(),reserves={...ctx.bag};
  const enemies=ctx.foes.filter(alive);
  const agents=enemies.some(t=>t.kind==='agent');
  const counts={party:living.length,foes:enemies.length};
  const casters=living.filter(p=>!p.unavailable).sort((a,b)=>a.priority-b.priority);
  const available=(a,ids)=>a.sp>=a.cost&&ids.find(id=>a.skills.includes(id));
  function assign(t,revive){
    const choices=revive?[108,107]:[100,99,98,97,96,95];
    for(const a of casters){
      if(orders.has(a))continue;
      const gap=t.max-t.hp;
      const items=revive?[5,4]:gap<=a.ma?[1,16,2,3,27]:gap<=2*a.ma?[2,3,1,16,27]:[3,2,1,16,27];
      const id=available(a,choices);
      const item=!id&&policy.items&&items.find(i=>reserves[i]);
      if(!id&&!item)continue;
      if(item)reserves[item]--;
      orders.set(a,{id,item,target:t,revive});
      return id>=98&&id<=100;
    }
    return false;
  }
  for(const t of ctx.team)if(!alive(t)&&t.revivable!==false)assign(t,true);
  policy.cure?.(casters,targets,orders,reserves);
  for(const t of targets){
    if(health(t)>policy.heal)break;
    if(assign(t,false))break;
  }
  supportOrders(casters,orders,reserves,policy.items);
  let boost=ctx.boost;
  for(const p of casters){
    if(orders.has(p))continue;
    const attack=agents?p.group||p.finish:p.finish;
    if(boost<2&&policy.boost&&available(p,[90])&&(!attack||living.length>=3)){
      orders.set(p,{id:90});boost++;
    }else if(policy.attack){
      orders.set(p,policy.attack(p));
    }else{
      const weapon=bestWeapon(p,enemies,counts);
      const spell=attack&&p.sp>=p.cost&&ctx.db.spells[attack];
      if(!spell){orders.set(p,weapon||{guard:true});continue;}
      // Select the strongest option by expected damage against living targets.
      const targets=spellTargets(spell,enemies);
      const ma=magicAttack(p,p.makakaja??ctx.boost);
      const estimate=targets.reduce((sum,t)=>{
        const odds=chance(adjustedHit(p,p.hit),t.evasion,counts.party,counts.foes)/256;
        const damage=spellDamage(spell.power,ma,t.md,false,()=>1)*t.bonus[spell.element];
        return sum+odds*Math.min(t.hp,damage);
      },0);
      const aim=spell.group&&!spell.area?null:targets.find(t=>t.kind==='takeda')||targets[0];
      orders.set(p,weapon&&weapon.value>estimate?weapon:{id:attack,aim});
    }
  }
  return orders;
}

// Show the orders chosen before the first initiative roll, even when a
// character gets knocked out before acting in the recorded example.
export function openingOrders(start,policy){
  const team=start.team.map(p=>({...p})),foes=start.foes.map(t=>({...t}));
  closeRanks(team,foes);
  const orders=commands({...start,team,foes,boost:0},policy);
  return new Map(start.team.map((p,i)=>[p,orders.get(team[i])]));
}

const magicAttack=(p,boost)=>p.ma+(boost?floor(p.ma*(1+boost)/8):0);

function armed(a,order,ctx,rand,report){
  const {weapon,targets,first}=order;
  const main=alive(first)?first:replacement(a,targets);
  if(!main){report?.({weapon:weapon.id,unreachable:true});return;}
  const n=strikes(weapon.hits,rand);
  const events=report?[]:null;
  ctx.weapons[a.slot] |= weapon.type<8?1:2;
  for(const t of sequence(targets,main,weapon.target,n)){
    if(rand(256)>=chance(adjustedHit(a,weapon.hit),t.evasion,ctx.counts.party,ctx.counts.foes)){
      ctx.misses++;events?.push({target:t.slot,miss:true});continue;
    }
    const crit=rand(256)<critical(a,t);
    const damage=weaponDamage(weapon,t,crit,rand(4));
    hurt(t,damage);
    events?.push({target:t.slot,damage,crit,ko:!alive(t)});
  }
  report?.({weapon:weapon.id,events});
}
function player(a,order,ctx,rand,report){
  if(order.weapon)return armed(a,order,ctx,rand,report);
  const {guard,id,item,target:t}=order;
  if(guard){a.guard=true;report?.({guard:true});return;}
  if(item)ctx.bag[item]--;
  else a.sp-=a.cost;
  if(id===90){
    ctx.boost=Math.min(2,ctx.boost+1);report?.({id});return;
  }
  if(t){
    const events=report?[]:null;
    recover(a,order,ctx.team,rand,events);
    ctx.heals++;
    report?.({item,id,events});return;
  }
  const foes=ctx.foes.filter(alive),spell=ctx.db.spells[id];
  const ma=magicAttack(a,ctx.boost);
  const hit=adjustedHit(a,a.hit);
  const aim=order.aim&&!alive(order.aim)?replacement(a,foes):order.aim;
  const targets=spellTargets(spell,foes,aim);
  const events=report?[]:null;
  for(const enemy of targets){
    if(rand(256)>=chance(hit,enemy.evasion,ctx.counts.party,ctx.counts.foes)){
      ctx.misses++;events?.push({target:enemy.slot,miss:true});continue;
    }
    // Standard Freeze and Shock attempts on these enemy IDs fail the status gate.
    const damage=Math.min(9999,spellDamage(spell.power,ma,enemy.md,enemy.guard,rand)*enemy.bonus[spell.element]);
    hurt(enemy,damage);
    events?.push({target:enemy.slot,damage,ko:!alive(enemy)});
  }
  report?.({id,events});
}

export function activeCells(save){
  const f=save?.formations;
  const cells=Number.isInteger(f?.active)&&f.active>=0&&f.active<4?f.grids?.[f.active]:null;
  return Array.isArray(cells)&&cells.length>0&&cells.length<=5&&cells.length===save.members?.length&&
    new Set(cells).size===cells.length&&cells.every(n=>Number.isInteger(n)&&n>=0&&n<25)?cells:null;
}

export function prepareFight(check,save,db){
  const cells=activeCells(save);
  if(!check?.stock||!cells||![0,1,2].includes(save.difficulty))return null;
  const team=check.rows.map(({m,active,after,group,finish,afterSP},i)=>{
    const stats=battleStats(m,active,db);
    if(!stats||!stats.md||!after||m.personaDisabled||!db.resistances[active.id])return null;
    if(afterSP&&(save.inventory[27]||save.inventory[34]))({group,finish}=afterSP);
    return {...stats,slot:i,level:m.level,cell:cells[i],hp:after,max:m.hp[1],sp:m.sp[0],cost:active.spCost,
      weapons:equipment(m,stats,db),power:potentialFor(m,active,db),rank:active.rank,persona:active.id,maxSP:m.sp[1],
      skills:active.skills,group:group?.id,finish:finish?.id,resist:db.resistances[active.id],
      priority:group?group.agent[0]*4+group.takeda[0]:finish?.takeda[0]||0};
  });
  if(team.some(p=>!p))return null;
  const foes=moves.map((_,pos)=>{
    const kind=pos===2?'takeda':'agent';
    return {...db[kind],kind,pos,slot:pos+5,max:db[kind].hp};
  });
  return {team,foes,bag:save.inventory,difficulty:save.difficulty,db};
}

export const limit=20;
export function fight(start,policy,seed,{focus=false,trace=false}={}){
  const init=x=>({...x,guard:false,blind:0,terror:0});
  const team=start.team.map(init),foes=start.foes.map(init),actors=team.concat(foes);
  const ctx={...start,team,foes,bag:{...start.bag},boost:0,ko:0,misses:0,heals:0,blinds:0,terror:0,focus};
  const rand=battleRandom(seed);
  ctx.weapons=team.map(()=>0);
  ctx.powers=team.map(()=>0);
  const log=trace?[]:null;
  let round=0,clear=null;
  while(round<limit&&team.some(alive)&&foes.some(alive)){
    round++;
    closeRanks(team,foes);
    const orders=commands(ctx,policy);
    ctx.counts={party:orders.size,foes:foes.filter(alive).length};
    const queue=actors.filter(alive);
    for(const x of queue){
      const draw=rand(256);
      x.key=draw<206?x.ag:draw<239?x.lu:x.ag+x.lu;
      x.guard=false;
    }
    queue.sort((a,b)=>b.key-a.key||a.slot-b.slot);
    const entries=trace?[]:null;
    const power=startPower(team,foes,rand);
    if(power){
      entries?.push(power);ctx.powers[power.slot]++;
      if(!clear&&!foes.some(f=>f.kind==='agent'&&alive(f)))clear=round;
    }
    const spent=new Set(power?[power.slot]:[]);
    for(const x of queue){
      if(!alive(x)||spent.has(x.slot))continue;
      if(!foes.some(alive)||!team.some(alive))break;
      const report=trace?event=>entries.push({slot:x.slot,...event}):null;
      if(x.kind)opposition(x,ctx,rand,report);
      else player(x,orders.get(x),ctx,rand,report);
      if(ctx.pending){
        const revive=autoRevive(ctx);
        if(revive){spent.add(revive.slot);entries?.push(revive);ctx.powers[revive.slot]++;}
      }
      if(!clear&&!foes.some(f=>f.kind==='agent'&&alive(f)))clear=round;
    }
    for(const x of team){
      if(x.blind)x.blind--;
      if(x.terror)x.terror--;
    }
    log?.push({entries,hp:actors.map(x=>x.hp),sp:team.map(x=>x.sp)});
  }
  const used={};
  for(const id of supplies)if(ctx.bag[id]<start.bag[id])used[id]=start.bag[id]-ctx.bag[id];
  return {round,clear,won:!foes.some(alive),lost:!team.some(alive),ko:ctx.ko,
    misses:ctx.misses,heals:ctx.heals,blinds:ctx.blinds,terror:ctx.terror,used,log,weapons:ctx.weapons,powers:ctx.powers};
}

export {commands};