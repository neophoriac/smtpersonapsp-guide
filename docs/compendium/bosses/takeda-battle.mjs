// Formation 5 after Kandori leaves. In each row the moves are in PSP
// preference order. Bit 5*y+x denotes a reachable party cell. Recheck with
// private-research/boss-profiles/takeda-ai.cjs when changing these tables.
import {startRank,invoke,changePersona} from './takeda-rank.mjs';
import {spellBase,battleStats,canInvoke,conditionDamage,openingSP,turnLimit} from './takeda-plan.mjs';
import {able,applyWolf,clearForm,disabled,endSupport,firstAid,present,protects,resolveSupport,sacrifice,setupOrder,setupSkill} from './takeda-support.mjs';
import {incomingDamage,reflectedSpell,attackValues,adjustedHit,automatic,battleRandom,bestWeapon,chance,closeRanks,critical,enemyTargets,equipment,reaches,replacement,sequence,spellTargets,strikes,weaponDamage} from './takeda-attacks.mjs';
import {autoRevive,potentialFor,reserveRevive,startPower} from './takeda-potentials.mjs';
import {inflict,partyWide,recover,revivalCells,supplies,supportOrders} from './takeda-recovery.mjs';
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
const visible=p=>alive(p)&&p.form!==65;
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
  const roll=rand(255)+1;
  if(!choices.length)return {guard:true};
  const [id,mask]=choices[priorities[actor.kind][choices.length].findIndex(x=>roll<=x)];
  return {id,targets:team.filter(p=>mask&(1<<p.cell))};
}

function spellDamage(power,ma,md,guard,rand){
  const base=spellBase(ma,power,md);
  return (guard?floor(base/2):base)+rand(4);
}
function hurt(p,n){
  p.hp=Math.max(0,p.hp-n);
  if(!p.hp){p.condition=0;p.blind=0;p.terror=0;}
}
// Hit reactions consume seven calls (0x2E230/0x2E26C), including when
// a successful Delyte causes Blind without damage.
function hitReaction(rand,count=7){
  for(let k=0;k<count;k++)rand(8);
}
function opposition(a,ctx,rand,report,prepared){
  const {team,counts,db,difficulty,focus}=ctx;
  const {guard,id,targets}=prepared||enemyOrder(a,team.filter(visible),rand);
  if(guard){a.guard=true;report?.({guard:true});return;}
  const type=id?types[id]:a.attack;
  // Only Delyte spends enemy SP in this encounter. Even at the round
  // limit Takeda cannot exhaust his starting 680 SP.
  if(id===61)a.sp-=4;
  const victims=enemyTargets(a,id,targets,rand,focus);
  // A cloaked ally cannot be the primary target but can be in the area.
  if((id===61||id===149)&&team.some(p=>p.form===65)){
    const c=victims[0].cell;
    for(const p of team)if(p.hp&&p.form===65&&Math.abs(c%5-p.cell%5)<=2&&
        Math.abs(floor(c/5)-floor(p.cell/5))<=2)victims.push(p);
  }
  let counters;
  const events=report?[]:null;
  // Reactions overlap when Takeda resolves an area spell. The first
  // two draws precede the next target, then three, then the last two.
  const area=id===61||id===149;
  let now=0,next=0,last=0;
  function reaction(){
    if(!area)return hitReaction(rand);
    now+=2;next+=3;last+=2;
  }
  for(const t of victims){
    if(area){hitReaction(rand,now);now=next;next=last;last=0;}
    if(!alive(a))break;
    if(!alive(t))continue;
    const code=t.resist[type];
    if(id===61){
      if(protects(t,true)){
        events?.push({target:t.slot,status:'blocked Delyte'});
      }else if(code>0&&code<=9&&rand(256)<64*code&&inflict(t,'blind')){
        ctx.blinds++;
        reaction();
        events?.push({target:t.slot,status:'Blind'});
      }else events?.push({target:t.slot,miss:true});
      continue;
    }
    if(!disabled(t)&&rand(256)>=chance(a.hit,t.form===68?0:t.evasion,counts.foes,counts.party)){
      events?.push({target:t.slot,miss:true});continue;
    }
    let raw,crit=false;
    const ward=protects(t,id===149);
    if(id===149){
      const md=t.condition===15?floor(7*t.md/8):t.md;
      raw=spellDamage(db.actions[id],a.ma,Math.max(1,md),!ward&&t.guard,ward?()=>0:rand);
    }else{
      let def=t.condition===15?floor(7*t.defense/8):t.defense;
      if(!id&&t.defenseUp)def+=floor(def*(t.defenseUp+1)/4);
      const base=floor(a.atk*a.atk/(4*Math.max(def,1)));
      const power=id?db.actions[id]:0;
      crit=rand(256)<critical(a,t);
      raw=Math.max(1,floor(base*((power+100)/100)))*(crit?3:1)+rand(4);
    }
    let damage=incomingDamage(raw,code,difficulty,ward);
    // Takeda quarters spell damage a second time on the way back.
    // The first step has a minimum of 1, the second may round to 0.
    if(!ward&&code>=13){
      t.hp=Math.min(t.max,t.hp+damage);
      events?.push({target:t.slot,absorb:damage});
    }else if(ward||code>=10){
      const reflect=id===149?reflectedSpell(damage,181):damage;
      hurt(a,reflect);events?.push({target:t.slot,reflect});
    }else{
      if(id!==149&&t.guard)damage=floor(damage/2);
      if(t.form===65&&id===149){damage=floor(damage*1.5);clearForm(t,db);}
      hurt(t,damage);
      if(!alive(t)){
        if(t.form)clearForm(t,db);
        ctx.ko++;
        reserveRevive(t,ctx,rand);
      }else if(damage&&id!==149&&t.form===67){
        counters??=[];
        if(!counters.includes(t))counters.push(t);
      }
      // Formation 5 prevents the Terror flight hook.
      const terror=alive(t)&&crit&&damage>0&&damage>=floor(t.max/4)&&!rand(3)&&inflict(t,'terror');
      if(terror)ctx.terror++;
      if(damage&&alive(t))reaction();
      events?.push({target:t.slot,damage,crit,terror,ko:!alive(t)});
    }
  }
  hitReaction(rand,now+next+last);
  report?.({id,events});
  // 0x88324 inserts each counter immediately after the current turn.
  // The last ally struck therefore gets the first reply.
  if(!counters)return;
  for(const p of counters.reverse()){
    if(!alive(p)||!alive(a))continue;
    const weapon=p.weapons.find(w=>w.type<8&&reaches(p.cell,a.pos,w,a.advance));
    if(weapon){
      p.guard=false;
      armed(p,{weapon,first:a,targets:[a]},ctx,rand,
        report?step=>report({...step,slot:p.slot,counter:true}):null);
    }
  }
}

// The player commits commands before speed rolls. A heal cannot anticipate
// damage later this round. Reserve an item only once and consume it on use.
function commands(ctx,policy){
  const living=ctx.team.filter(alive),targets=living.slice().sort(weakest);
  const orders=new Map(),reserves={...ctx.bag};
  const enemies=ctx.foes.filter(alive);
  const agents=enemies.some(t=>t.kind==='agent');
  const counts={party:living.length,foes:enemies.length};
  const risky=policy.tactics==='risk';
  const casters=living.filter(p=>{
    if(disabled(p)){orders.set(p,{disabled:p.condition});return false;}
    if(p.form===68||p.form===69){orders.set(p,{auto:p.form});return false;}
    if(p.form===65){
      orders.set(p,bestWeapon(p,enemies,counts)||{guard:true});
      return false;
    }
    if(!p.change||p.change.round!==(ctx.round||1))return true;
    orders.set(p,{change:p.change.card});
    return false;
  }).sort((a,b)=>a.priority-b.priority);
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
  for(const t of ctx.team){
    if(t.form===66){orders.set(t,bestWeapon(t,enemies,counts)||{guard:true});continue;}
    if(alive(t))continue;
    assign(t,true);
    if(policy.tactics&&![...orders.values()].some(o=>o.target===t)){
      const caster=casters.find(p=>!orders.has(p)&&available(p,[66]));
      if(caster)orders.set(caster,{id:66,target:t,revive:true});
    }
  }
  const donor=firstAid(casters,orders,living,risky);
  if(!donor)for(const t of targets){
    if(health(t)>policy.heal)break;
    if(assign(t,false))break;
  }
  supportOrders(casters,orders,reserves,policy.items,policy.compareSpells&&ctx.db);
  if(policy.tactics&&!donor)setupOrder(ctx,casters,enemies,orders,risky);
  let sacrificeAvailable=risky&&!donor&&casters.length>=2;
  let boost=ctx.boost;
  for(const p of casters){
    if(orders.has(p))continue;
    const attack=agents?p.group||p.finish:p.finish;
    if(boost<2&&policy.boost&&available(p,[90])&&(!attack||living.length>=3)){
      orders.set(p,{id:90});boost++;
    }else{
      const weapon=bestWeapon(p,enemies,counts,policy.physical&&ctx.db.strikes,sacrificeAvailable);
      let pick=weapon;
      if(p.sp>=p.cost){
        // A breath covers lanes relative to the caster. A centered spell
        // covers squares around a selected enemy, regardless of the caster.
        const ma=magicAttack(p);
        for(const id of policy.compareSpells?p.skills:[attack]){
          const spell=ctx.db.spells[id]||ctx.db.breaths[id];
          if(!spell)continue;
          const targets=spell.grid?enemies.filter(t=>reaches(p.cell,t.pos,spell,t.advance)):spellTargets(spell,enemies);
          if(!targets.length)continue;
          let value=0;
          for(const t of targets){
            const odds=chance(adjustedHit(p,p.hit),t.evasion,counts.party,counts.foes)/256;
            const damage=floor(spellDamage(spell.power,ma,t.md,false,()=>1)*t.bonus[spell.element]);
            value+=odds*Math.min(t.hp,damage);
          }
          if(pick&&(pick.value>value||pick.value===value&&!pick.weapon&&!pick.strike))continue;
          const aim=spell.grid||spell.group&&!spell.area?null:targets.find(t=>t.kind==='takeda')||targets[0];
          pick={id,aim,value,...(spell.grid&&{targets})};
        }
      }
      if(pick?.strike?.sacrifice)sacrificeAvailable=false;
      orders.set(p,pick||{guard:true});
    }
  }
  if(living.length!==ctx.team.length)revivalCells(ctx.team,orders);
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

function magicAttack(p){
  const ma=p.form===69?floor(p.ma*1.25):p.ma;
  return ma+(p.boost?floor(ma*(1+p.boost)/8):0);
}

function armed(a,order,ctx,rand,report){
  const {targets,first}=order,weapon=attackValues(a,order.strike||order.weapon,!!order.strike);
  const label=report&&(order.strike?{id:order.id}:{weapon:weapon.id});
  const main=alive(first)?first:replacement(a,targets);
  if(!main){report?.({...label,unreachable:true});return;}
  if(order.strike)a.sp-=a.cost;
  const n=strikes(weapon.hits,rand);
  const events=report?[]:null;
  if(!order.strike)ctx.weapons[a.slot] |= weapon.type<8?1:2;
  for(const t of sequence(targets,main,weapon.target,n)){
    const type=order.strike&&order.id===222?rand(24):weapon.type;
    if(rand(256)>=chance(order.strike?weapon.hit:adjustedHit(a,weapon.hit),t.evasion,ctx.counts.party,ctx.counts.foes)){
      ctx.misses++;events?.push({target:t.slot,miss:true});continue;
    }
    const crit=rand(256)<critical(a,t);
    // Viper Smash increments the caster's charge on a hit (US 0x98554).
    const charged=order.strike&&order.id===220;
    if(charged)a.charge=Math.min(8,(a.charge||0)+1);
    const damage=weaponDamage(weapon,t,crit,rand(4),a.condition,type,charged?a.charge:0);
    hurt(t,damage);
    if(weapon.ailment&&alive(t))rand(8); // Status checks for blades, shells and skills precede immunity.
    // Even an immune target rolls for Terror on a heavy critical hit.
    if(crit&&alive(t)&&damage>=floor(t.max/4))rand(3);
    if(!alive(t))rand(256); // 0x86F90 checks for a drop on defeat.
    events?.push({target:t.slot,damage,crit,ko:!alive(t)});
  }
  if(weapon.sacrifice)sacrifice(a,ctx,events);
  report?.({...label,events});
}
function player(a,order,ctx,rand,report){
  if(order.change){
    changePersona(a,order.change,ctx.db);
    ctx.changed|=1<<a.slot;
    report?.({change:a.persona});
    return;
  }
  if(order.weapon)return armed(a,order,ctx,rand,report);
  const {guard,id,item,target:t}=order;
  if(guard){a.guard=true;report?.({guard:true});return;}
  if(!item)rand(256); // 0x98960 chooses the voice before checking the target.
  if(order.strike)return armed(a,order,ctx,rand,report);
  // A cancelled heal costs neither the item nor SP. Group cures still
  // apply to other allies when the original target falls.
  if(t&&!alive(t)&&!order.revive&&item!==11&&!partyWide(id)){
    report?.({item,id,unreachable:true});
    return;
  }
  if(item)ctx.bag[item]--;
  else a.sp-=a.cost;
  if(id===90||id===109||setupSkill(id))return resolveSupport(a,order,ctx,report);
  if(t){
    const events=report?[]:null;
    recover(a,order,ctx.team,rand,events);
    ctx.heals++;
    report?.({item,id,events});return;
  }
  const foes=ctx.foes.filter(alive),spell=ctx.db.spells[id]||ctx.db.breaths[id];
  if(id>=49&&id<=54||id>=77&&id<=82){
    // Berserk can spend SP on Curse and Miracle even against immune foes.
    const mode=(id>=77?id-77:id-49)%3;
    const mask={group:mode>0,area:mode===1?'5×3':null};
    for(const enemy of spellTargets(mask,foes,order.aim))rand(256);
    report?.({id,immune:true});return;
  }
  // Megidolaon and Maziodyne draw 75 times for their visual effect
  // before rolling accuracy and damage (US executable 0xA44F0).
  if(id===30||id===48)for(let k=0;k<75;k++)rand(30);
  if(id===18||id===45)for(let k=0;k<18;k++)rand(256); // 0xA3A70 / 0xA3B20
  const ma=magicAttack(a);
  const hit=adjustedHit(a,a.hit);
  const aim=order.aim&&!alive(order.aim)?replacement(a,foes):order.aim;
  const targets=spell.grid?order.targets.filter(alive):spellTargets(spell,foes,aim);
  const events=report?[]:null;
  for(const enemy of targets){
    if(rand(256)>=chance(hit,enemy.evasion,ctx.counts.party,ctx.counts.foes)){
      ctx.misses++;events?.push({target:enemy.slot,miss:true});continue;
    }
    // Standard Freeze and Shock attempts on these enemy IDs fail the status gate.
    const damage=Math.min(9999,floor(spellDamage(spell.power,ma,enemy.md,enemy.guard,rand)*enemy.bonus[spell.element]));
    hurt(enemy,damage);
    // A defeat rolls for a drop instead of a secondary ailment. On a
    // surviving target the status roll precedes the immunity gate.
    if(!alive(enemy)||spell.element==='Ice'||spell.element==='Elec'||spell.element==='Nerve')rand(256);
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
  const team=check.rows.map(({m,active,after,group,finish,afterSP,change},i)=>{
    const stats=battleStats(m,active,db);
    if(!stats||!stats.md||!after||!canInvoke(m,active)||!db.resistances[active.id])return null;
    if(afterSP&&(save.inventory[27]||save.inventory[34]))({group,finish}=afterSP);
    const [status=0,stage=0]=m.ailment||[];
    if(![0,9,11,13,14,15,16].includes(status))return null;
    const actor={moon:save.moon,blind:status===9?stage*2:0,terror:status===11?stage*2:0,condition:status>=13?status:0,
      ...stats,...startRank(m,active),slot:i,level:m.level,cell:cells[i],hp:after,max:m.hp[1],sp:openingSP(m,active),cost:active.spCost,
      weapons:equipment(m,stats,db),power:potentialFor(m,active,db),rank:active.rank,persona:active.id,maxSP:m.sp[1],
      skills:active.skills,group:group?.id,finish:finish?.id,resist:db.resistances[active.id],
      priority:group?group.agent[0]*4+group.takeda[0]:finish?.takeda[0]||0};
    // Nanjo's scripted invocation uses the cached level average including Kandori.
    if(change){
      actor.change=change;
      actor.member=m;
    }
    if(m.id===4)actor.openingRank=invoke(actor,29,db);
    return actor;
  });
  if(team.some(p=>!p)||!team.some(able))return null;
  const foes=moves.map((_,pos)=>{
    const kind=pos===2?'takeda':'agent';
    return {...db[kind],kind,pos,slot:pos+5,max:db[kind].hp};
  });
  return {team,foes,bag:save.inventory,difficulty:save.difficulty,db};
}

// A lone survivor can still finish the fight well beyond round 20.
export const limit=turnLimit;
export function fight(start,policy,seed,{focus=false,trace=false,seedHigh=0}={}){
  const init=x=>({blind:0,terror:0,...x,guard:false,boost:0});
  const team=start.team.map(init),foes=start.foes.map(init),actors=team.concat(foes);
  const ctx={...start,team,foes,bag:{...start.bag},changed:0,earlyPower:0,latePower:0,boost:0,ko:0,misses:0,heals:0,blinds:0,terror:0,focus};
  const rand=battleRandom(seed,seedHigh);
  ctx.weapons=team.map(()=>0);
  const casts=team.map(()=>[[],[]]);
  ctx.powers=team.map(()=>0);
  function recordPower(slot){
    ctx.powers[slot]++;
    if(ctx.changed&1<<slot)ctx.latePower|=1<<slot;
    else ctx.earlyPower|=1<<slot;
  }
  const log=trace?[]:null;
  let round=0,clear=null;
  while(round<limit&&team.some(able)&&foes.some(alive)){
    ctx.round=++round;
    closeRanks(team,foes);
    // Last round's Guard has expired when comparing weapons with spells.
    for(const enemy of foes)enemy.guard=false;
    const orders=commands(ctx,policy);
    ctx.counts={party:orders.size,foes:foes.filter(alive).length};
    const queue=actors.filter(present);
    for(const x of queue){
      const draw=rand(256);
      x.key=draw<206?x.ag:draw<239?x.lu:x.ag+x.lu;
      x.guard=!!orders.get(x)?.guard;
    }
    queue.sort((a,b)=>b.key-a.key||a.slot-b.slot);
    const entries=trace?[]:null;
    // A fallen Agent counts for the whole round in which it falls.
    const average=floor(foes.reduce((sum,t)=>sum+(t.hp?t.level:0),0)/ctx.counts.foes);
    const power=startPower(team,foes,rand);
    if(power){
      power.persona=team[power.slot].persona;
      power.gain=invoke(team[power.slot],average,start.db);
      entries?.push(power);recordPower(power.slot);
      if(!clear&&!foes.some(f=>f.kind==='agent'&&alive(f)))clear=round;
    }
    const spent=new Set(power?[power.slot]:[]);
    let ahead=false,prepared;
    // Once Revive spends an upcoming turn, the game prepares the next
    // living enemy's command before this turn resolves (including its voice).
    function prepareNext(index){
      let next=index+1;
      while(next<queue.length&&!alive(queue[next]))next++;
      const actor=queue[next];
      return actor?.kind?{actor,order:enemyOrder(actor,team.filter(visible),rand)}:null;
    }
    for(let index=0;index<queue.length;index++){
      const x=queue[index];
      if(!present(x))continue;
      if(spent.has(x.slot)){
        // Revive has already used this turn. Its voice plays again,
        // and the command queue now runs one slot ahead.
        if(x.rankLocked){ahead=true;prepared=prepareNext(index);rand(256);}
        continue;
      }
      if(!foes.some(alive))break;
      if(!team.some(able)){
        // The game finishes choosing commands for the remaining enemies
        // before declaring defeat. None of those commands get a turn.
        if(x.kind)enemyOrder(x,[],rand);
        continue;
      }
      const report=trace?event=>entries.push({slot:x.slot,persona:x.persona,...event}):null;
      const selected=prepared?.actor===x?prepared.order:null;
      prepared=ahead?prepareNext(index):null;
      if(x.kind)opposition(x,ctx,rand,report,selected);
      else {
        const chosen=orders.get(x),sp=x.sp;
        if(!chosen||chosen.disabled){report?.({disabled:chosen?.disabled});continue;}
        // The next automatic command is queued while the previous actor
        // still owns the aim cursor. Reach comes from the attacker.
        const origin=index?queue[index-1]:x;
        const order=chosen.auto?automatic(x,foes,rand,origin):chosen;
        player(x,order,ctx,rand,chosen.auto&&report?event=>report({...event,auto:chosen.auto}):report);
        if(order.id&&!order.item&&x.sp<sp){
          const used=casts[x.slot][ctx.changed&1<<x.slot?1:0];
          if(!used.includes(order.id))used.push(order.id);
          const gain=invoke(x,average,start.db);
          if(gain&&x.form===70)applyWolf(x,start.db);
          if(gain&&entries)entries.at(-1).gain=gain;
        }
      }
      if(ctx.pending){
        const revive=autoRevive(ctx);
        if(revive){
          rand(256); // Voice for the immediate revival.
          revive.persona=team[revive.slot].persona;
          spent.add(revive.slot);
          entries?.push(revive);
          recordPower(revive.slot);
        }
      }
      if(!clear&&!foes.some(f=>f.kind==='agent'&&alive(f)))clear=round;
    }
    // Poison and Sick resolve after the last turn, unless the fight is over.
    if(foes.some(alive))for(const p of team)if((p.condition===13||p.condition===16)&&p.hp){
      const condition=p.condition,damage=conditionDamage(condition,p.max);
      hurt(p,damage);
      if(!p.hp)ctx.ko++;
      else if(damage)hitReaction(rand);
      entries?.push({slot:p.slot,condition,events:[{target:p.slot,damage,ko:!p.hp}]});
    }
    for(const x of team){
      if(x.form||x.wall||x.magicWard||x.physicalWard)endSupport(x);
      if(x.blind)x.blind--;
      if(x.terror)x.terror--;
    }
    log?.push({entries,hp:actors.map(x=>x.hp),sp:team.map(x=>x.sp),puppets:team.map(x=>x.form===66)});
  }
  const used={};
  for(const id of supplies)if(ctx.bag[id]<start.bag[id])used[id]=start.bag[id]-ctx.bag[id];
  // 0x8C63C checks victory before the 0x8D4A4 party scan, including
  // a final Binal Strike that also takes the last ally out.
  const won=!foes.some(alive);
  return {round,clear,won,lost:!won&&!team.some(able),ko:ctx.ko,
    misses:ctx.misses,heals:ctx.heals,blinds:ctx.blinds,terror:ctx.terror,used,log,casts,weapons:ctx.weapons,powers:ctx.powers,
    changed:ctx.changed,earlyPower:ctx.earlyPower,latePower:ctx.latePower};
}
