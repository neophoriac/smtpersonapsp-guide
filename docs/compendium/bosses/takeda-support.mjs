// Formation 5 support decisions. A boost or ward takes effect on the
// caster's turn, never while the player is still choosing commands.
import {battleStats} from './takeda-plan.mjs';
import {berserkSpells,equipment,reaches} from './takeda-attacks.mjs';

const boosts={87:'attackUp',88:'defenseUp',89:'hitUp',90:'boost'};
export const disabled=p=>p.condition===14||p.condition===15;
export const able=p=>p.hp>0&&!disabled(p);
export const present=p=>p.hp>0||p.form===66;
export const canCast=(p,id)=>p.sp>=p.cost&&p.skills.includes(id);
export const protects=(p,magic)=>magic?p.magicWard||p.wall===142:p.physicalWard||p.wall===143;
const divisors=[-4,-8,-16,-32,0,32,16,8,4,8,16,32,0,-32,-16,-8];
const formName={65:'Cloak',66:'Puppet',67:'Counter',68:'Fury',69:'Berserk',70:'Wolf'};

export function applyWolf(p,db){
  // +C0..+C4 change, not the Persona's own stats. Rebuild on Rank up.
  const d=divisors[p.moon];
  if(!d||!p.member||!p.card)return;
  const s=battleStats(p.member,p.card,db);
  const adjust=v=>v+Math.trunc(v/d);
  const st=adjust(s.st),vi=adjust(s.vi),dx=adjust(s.dx),ag=adjust(s.ag),lu=adjust(s.lu);
  const hit=s.hit+dx-s.dx+(ag>>1)-(s.ag>>1)+(lu>>2)-(s.lu>>2);
  const defense=s.defense+vi-s.vi+(ag>>1)-(s.ag>>1);
  const evasion=s.evasion+ag-s.ag+(dx>>1)-(s.dx>>1)+(lu>>2)-(s.lu>>2);
  Object.assign(p,{st,vi,dx,ag,lu,hit,defense,evasion});
  p.weapons=equipment(p.member,p,db);
}
export function clearForm(p,db){
  if(p.form===70){
    Object.assign(p,battleStats(p.member,p.card,db));
    p.weapons=equipment(p.member,p,db);
  }
  p.form=0;
  p.duration=0;
}
export function endSupport(p){
  p.physicalWard=p.magicWard=false;
  if(p.wall&&!--p.wallTurns)p.wall=0;
  if(p.duration&&!--p.duration)p.form=0;
}

export function sacrifice(a,ctx,events){
  const damage=a.hp;
  a.hp=a.blind=a.terror=a.condition=0;
  if(a.form)clearForm(a,ctx.db);
  ctx.ko++;
  events?.push({target:a.slot,damage,ko:true});
}
export function resolveSupport(a,order,ctx,report){
  const {id,target}=order;
  const events=report?[]:null;
  if(id===109){
    for(const p of ctx.team)if(p.hp&&p!==a){
      events?.push({target:p.slot,heal:p.max-p.hp});
      p.hp=p.max;
    }
    sacrifice(a,ctx,events);
  }else if(formName[id]){
    if(target.condition||(id===66?present(target):!target.hp)){
      events?.push({target:target.slot,miss:true});
    }else{
      const cancel=id>=68&&target.form===id;
      if(target.form)clearForm(target,ctx.db);
      target.blind=target.terror=0;
      if(!cancel){
        target.form=id;
        target.duration=id===65?3:id===68||id===69?10:0;
        if(id===70)applyWolf(target,ctx.db);
        if(id===66)target.cell=order.cell;
      }
      events?.push({target:target.slot,status:(cancel?'cleared ':'')+formName[id],cell:order.cell});
    }
  }else{
    for(const p of ctx.team){
      if(!p.hp)continue;
      if(boosts[id]){
        const key=boosts[id];
        p[key]=Math.min(2,(p[key]||0)+1);
      }else if(id===93)p.magicWard=true;
      else if(id===94)p.physicalWard=true;
      else {p.wall=id;p.wallTurns=2;}
    }
    if(id===90)ctx.boost=Math.min(2,ctx.boost+1);
  }
  report?.({id,...(events?.length&&{events})});
}

// These are alternative policies to compare with direct attacks. Spend
// at most one extra turn on defensive or offensive setup per round.
export const danger=id=>id===68||id===69||id===109||id===223;
export const setupSkill=id=>id>=65&&id<=70||id>=87&&id<=89||id===93||id===94||id===142||id===143;
export function variants(team){
  let support=false,risk=false;
  for(const p of team)for(const card of [p,p.change?.card]){
    if(!card)continue;
    for(const id of card.skills){
      if(danger(id))risk=true;
      else if(setupSkill(id))support=true;
    }
  }
  return [...(support?['support']:[]),...(risk?['risk']:[])];
}

export function firstAid(casters,orders,team,risky){
  for(const p of team){
    if(!disabled(p)||!p.hp)continue;
    const id=p.condition+90;
    const medic=casters.find(a=>!orders.has(a)&&canCast(a,id));
    if(medic)orders.set(medic,{id,target:p});
  }
  if(!risky||casters.length<3)return;
  const a=casters.find(p=>!orders.has(p)&&canCast(p,109)&&
    casters.filter(t=>t!==p&&t.hp*2<=t.max).length>=2);
  if(a&&!casters.some(p=>!orders.has(p)&&[98,99,100].some(id=>canCast(p,id)))){
    orders.set(a,{id:109});
    return a;
  }
}
export function setupOrder(ctx,casters,enemies,orders,risky){
  const available=casters.filter(a=>!orders.has(a));
  if(!available.length)return;
  const agents=enemies.some(t=>t.kind==='agent');
  const boss=enemies.some(t=>t.kind==='takeda');
  const melee=p=>p.weapons.find(w=>w.type<8&&enemies.some(t=>reaches(p.cell,t.pos,w,t.advance)));
  const free=available.filter(p=>!p.form&&!p.condition&&!p.change);
  const protectedBy=id=>ctx.team.some(p=>p.hp&&p.wall===id);
  function cast(id,target){
    const actor=available.find(p=>canCast(p,id));
    if(!actor)return false;
    orders.set(actor,{id,target});
    return true;
  }
  if(!protectedBy(143)&&agents&&(cast(143)||cast(94)))return;
  if(boss&&!protectedBy(142)&&!protectedBy(143)&&(cast(142)||cast(93)))return;
  if(available.length<2)return;
  const physical=available.filter(p=>!p.group&&!p.finish||p.sp<p.cost);
  if(physical.some(p=>(p.attackUp||0)<2)&&cast(87))return;
  if(physical.some(p=>!p.hitUp&&p.weapons.some(w=>w.hit<ctx.db.agent.evasion+13))&&cast(89))return;
  if(agents&&casters.some(p=>!p.defenseUp)&&!protectedBy(143)&&cast(88))return;
  const front=free.find(p=>p.cell<5&&melee(p));
  if(front&&agents&&cast(67,front))return;
  const wolf=free.find(p=>p.card&&divisors[p.moon]>0&&melee(p));
  if(wolf&&cast(70,wolf))return;
  const wounded=free.find(p=>p.hp*3<p.max&&physical.includes(p));
  if(wounded&&agents&&cast(65,wounded))return;
  if(!risky)return;
  const fighter=free.find(p=>physical.includes(p)&&melee(p)&&p.hp*2>p.max);
  if(fighter&&cast(68,fighter))return;
  // Healing and physical skills do not disqualify an ally. Avoid
  // risking a turn on a Curse or Miracle spell that cannot hurt either foe.
  const mage=free.find(p=>{
    const pool=berserkSpells(p.skills);
    return p.sp>=2*p.cost&&pool.length&&pool.every(id=>ctx.db.spells[id]);
  });
  if(mage)cast(69,mage);
}
