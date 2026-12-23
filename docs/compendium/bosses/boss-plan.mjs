// Conditional attacks against the starting lineup, independent of enemy AI.
// Each action starts from the same state. Never roll over HP or SP between profiles.
import {battleStats,canInvoke,spellBase} from './takeda-plan.mjs';
import {activeCells} from './takeda-battle.mjs';
import {incomingDamage,reflectedSpell,chance,critical,equipment,reachesCell,strikes,weaponDamage} from './takeda-attacks.mjs';

const floor=Math.floor;
const quarters=n=>n===9?10:n;
const effect=n=>n===0?'blocks':n>=13?'absorbs':n>=10?'reflects':null;
const inFight=(id,m)=>id===182?m.id===1||m.id===2:id!==153||m.id!==2;
const startingHP=(id,m)=>id===168&&[4,5,9].includes(m.id)?Math.min(m.hp[0],m.hp[1]>>2):m.hp[0];
export function enemyStats(d){
  const level=floor(d.level/5);
  const rating=(a,b,c=0)=>floor(1.5*(a+(b>>1)+c));
  return {...d,atk:rating(d.st,d.dx,level),hit:rating(d.dx,d.ag,d.lu>>2),
    defense:rating(d.vi,d.ag,level),evasion:rating(d.ag,d.dx,d.lu>>2),
    weaponResist:d.resist.slice(0,14).map(quarters)};
}

// Collapse equivalent rolls. An ALL attack hits a given target at most once.
// For split attacks count hits on the first target while the whole wave stands.
export function hitCounts(attack,targets){
  const weights=new Map();
  for(let roll=0;roll<255;roll++){
    const hits=strikes(attack.hits,()=>roll),mode=attack.target;
    const n=(mode&1)||mode===8?hits:mode&2?Math.ceil(hits/targets):Math.min(1,hits);
    weights.set(n,(weights.get(n)||0)+1);
  }
  return [...weights].map(([n,w])=>[n,w/255]);
}

function attack(ctx,card,skill,move,weapon){
  const {match,enemy,count,wave,cell,index}=ctx;
  const {stats,p}=card;
  const type=weapon?move.type:match.types.indexOf(move.element);
  if(type<0||weapon&&type>=14)return null;
  let targets=[index];
  if(weapon){
    if(cell==null||wave.cells[index]==null)return null;
    targets=wave.cells.flatMap((dest,i)=>dest!=null&&reachesCell(cell,dest,move)?[i]:[]);
    if(!targets.includes(index))return null;
    if((move.target&1)||move.target===8)targets=[index];
  }else if(move.group){
    const c=wave.cells[index];
    const radius=move.area==='5×5'?2:1;
    targets=wave.cells.flatMap((dest,i)=>!move.area||c==null||dest==null||
      Math.abs(c%5-dest%5)<=2&&Math.abs(floor(c/5)-floor(dest/5))<=radius?[i]:[]);
  }
  // With unknown positions, reject any sweep that could heal another target.
  for(const i of targets){
    const code=match.enemies[wave.ids[i]].resist[type];
    if(code>=10||i===index&&!code)return null;
  }
  const odds=chance(weapon?move.hit:stats.hit,enemy.evasion,count,wave.ids.length)/256;
  const code=enemy.resist[type];
  let low,high,mean,crit=0,counts=[[1,1]];
  if(weapon){
    const damage=(flag,roll)=>weaponDamage(move,enemy,flag,roll,0);
    low=damage(false,0);high=damage(false,3);
    crit=critical(stats,enemy)/256;
    mean=[0,1,2,3].reduce((n,r)=>n+damage(false,r)*(1-crit)+damage(true,r)*crit,0)/4;
    counts=hitCounts(move,targets.length);
  }else{
    const multiplier=quarters(code)/4;
    const base=spellBase(stats.ma,move.power,enemy.md);
    const values=[0,1,2,3].map(r=>Math.min(9999,floor((base+r)*multiplier)));
    low=values[0];high=values[3];mean=values.reduce((n,r)=>n+r,0)/4;
  }
  const avg=mean*odds*counts.reduce((sum,[n,w])=>sum+n*w,0);
  if(!avg)return null;
  return {skill,gear:skill?null:move.id,low,high,avg,crit,odds,sp:skill?p.spCost:0,
    min:counts[0][0],max:counts.at(-1)[0],type:match.types[type],code};
}

// Damage conditional on an ordinary hit. The attack choice, reach and
// temporary shields depend on the boss script and the player's next move.
function incoming(ctx,card){
  const {enemy,db,match,difficulty,cell,profile}=ctx,{stats,p}=card;
  const res=match.defense[p.id];
  if(!res||![0,1,2].includes(difficulty))return [];
  const moves=[];
  function add(type,skill,base,hits='1'){
    // An area spell can catch a secondary target. Apply reach only to
    // normal attacks and physical moves with a fixed reach mask.
    const reachable=!profile||cell==null||skill&&!db.strikes[skill]||
      profile.moves.some(([id,mask])=>id===(skill||0)&&!!(mask&(1<<cell)));
    const code=res[match.types.indexOf(type)];
    if(code==null)return;
    const result=effect(code);
    const damage=roll=>incomingDamage(base+roll,code,difficulty);
    const reflected=result==='reflects'&&db.spells[skill]?
      [0,3].map(roll=>reflectedSpell(damage(roll),ctx.id)):null;
    moves.push({type,skill,low:result?0:damage(0),high:result?0:damage(3),
      effect:result,reflected,reachable,hits});
  }
  const physical=floor(enemy.atk**2/(4*Math.max(1,stats.defense)));
  add(enemy.attack,null,Math.max(1,physical));
  for(const id of enemy.skills){
    const physicalMove=db.strikes[id];
    if(physicalMove&&id<220&&physicalMove.type<14){
      add(match.types[physicalMove.type],id,Math.max(1,floor(physical*((physicalMove.power+100)/100))),physicalMove.hits);
      continue;
    }
    const spell=db.spells[id];
    if(!spell||spell.element==='Special')continue;
    add(spell.element,id,spellBase(enemy.ma,spell.power,stats.md));
  }
  return moves;
}

function evaluate(ctx,m,p){
  if(!canInvoke(m,p)||!p.magic?.[0]||!p.magic[1]||!Array.isArray(p.skills)||!(p.spCost>0))return null;
  const stats=battleStats(m,p,ctx.db);
  if(!stats)return null;
  const card={p,stats,options:[],swap:p!==m.personas[m.equipped]};
  const add=move=>{if(move)card.options.push(move);};
  for(const move of equipment(m,stats,ctx.db))add(attack(ctx,card,null,move,true));
  for(const id of new Set(p.skills)){
    const spell=ctx.db.spells[id],strike=ctx.db.strikes[id];
    if(spell)add(attack(ctx,card,id,spell,false));
    if(strike&&id<220)add(attack(ctx,card,id,{...strike,atk:stats.personaAttack,hit:stats.personaHit},true));
  }
  card.options.sort((a,b)=>b.avg-a.avg||a.sp-b.sp);
  card.best=card.options.find(a=>a.sp<=m.sp[0]);
  card.short=card.options.find(a=>a.sp>m.sp[0]&&a.sp<=m.sp[1]);
  card.incoming=incoming(ctx,card);
  return card;
}

// At the start of battle the selector uses one priority list at Full Moon,
// one at New Moon and one for the other phases. Keep repeated entries
// (Culebre) and a possible Guard fallback in short weight tables.
function moveProfile(ai,id,position,moon){
  const key=ai.index[id]?.[position]?.[moon===8?0:moon===0?2:1];
  return Number.isInteger(moon)&&moon>=0&&moon<=15?ai.profiles[key]:null;
}
export function firstChoices(ai,id,position,moon,cells){
  if(!cells?.length||!Number.isInteger(moon)||moon<0||moon>15)return null;
  const profile=moveProfile(ai,id,position,moon);
  if(!profile)return null;
  const {moves,guard,flee,t}=profile;
  // A separate escape check depends on battle setup and the level gap.
  if(flee&&moon!==0)return null;
  const available=moves.filter(([,mask])=>cells.some(c=>mask&(1<<c)));
  const odds=new Map();
  const add=(id,weight)=>{if(weight>0)odds.set(id,(odds.get(id)||0)+weight);};
  const defend=guard?(guard+1)/256:0;
  add(-1,defend);
  let used=0;
  const cutoffs=ai.tables[t][available.length-1];
  for(const [j,[move]] of available.entries()){
    if(cutoffs[j]<=used)continue;
    add(move,(1-defend)*(cutoffs[j]-used)/255);
    used=cutoffs[j];
  }
  add(-1,(1-defend)*(255-used)/255);
  return [...odds].sort((a,b)=>b[1]-a[1]);
}

export function matchup(save,id,wave,match,db,carried){
  if(!save?.members?.length||!wave?.ids.includes(id))return null;
  const enemy=enemyStats(match.enemies[id]),cells=activeCells(save);
  const party=save.members.filter(m=>inFight(id,m));
  const count=party.filter(m=>m.hp?.[0]>0).length;
  const positions=wave.ids.flatMap((n,i)=>n===id?[i]:[]);
  const rows=party.map(m=>{
    if(!m.hp?.[0])return {m,reason:'Revive before the fight.'};
    if(m.ailment?.[0])return {m,reason:'Clear the ailment first. It can change which attacks work.'};
    if(!m.sp?.length||!m.equipment?.length||!Array.isArray(m.personas))return {m,reason:'This save is missing combat stats.'};
    const hp=startingHP(id,m);
    const cell=cells?.[save.members.indexOf(m)];
    const ctx={id,match,db,enemy,count,wave,cell,difficulty:save.difficulty};
    const cards=[];
    for(const index of positions){
      const profile=moveProfile(match.ai,id,wave.cells[index],save.moon);
      for(const p of m.personas){
        if(!p||!carried&&p!==m.personas[m.equipped])continue;
        const card=evaluate({...ctx,index,profile},m,p);
        if(card)cards.push({...card,target:wave.cells[index]});
      }
    }
    cards.sort((a,b)=>(b.best?.avg||0)-(a.best?.avg||0)||a.swap-b.swap);
    if(cards.length){
      const card=cards[0];
      const danger=c=>Math.max(0,...c.incoming.filter(a=>a.reachable).map(a=>a.high));
      const safer=danger(card)>=hp&&cards.find(c=>c.best&&c.p!==card.p&&c.target===card.target&&
        c.incoming.length&&danger(c)<hp);
      return {m,hp,card,safer};
    }
    return {m,reason:carried?'No usable Persona with complete stats.':'Check the equipped Persona or include carried Personas.'};
  });
  const unchanged=cells&&save.members.every(m=>inFight(id,m)&&m.hp?.[0]>0&&!m.ailment?.[0]);
  const opening=unchanged?positions.map(i=>({position:wave.cells[i],
    choices:firstChoices(match.ai,id,wave.cells[i],save.moon,cells)})).filter(a=>a.choices):[];
  return {enemy,rows,opening,excluded:save.members.filter(m=>!inFight(id,m)),
    weapons:!!cells&&wave.cells[positions[0]]!=null,duplicates:positions.length>1};
}
