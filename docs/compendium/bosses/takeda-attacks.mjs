// US 0x873D8 indexes a table in eighths. Code 9 jumps from 2× to 2.5×.
// Apply difficulty after resistance or the temporary wall, before reflection.
const eighths=[0,2,4,6,8,10,12,14,16,20,4,8,16,4,8,16];
export function incomingDamage(raw,code,difficulty,ward=false){
  const n=ward&&raw?Math.max(1,Math.floor(raw/4)):Math.floor(raw*eighths[code]/8);
  return n?Math.min(9999,Math.max(1,Math.floor(n*[100,80,120][difficulty]/100))):0;
}
// US 0xA8D8C checks the caster ID. The second division can round down to 0.
export function reflectedSpell(damage,casterId){
  return casterId>=153?Math.floor(damage/4):damage;
}

// Formation 5 after Kandori leaves. Slots 5–9 use these five cells.
const enemyCells=[20,24,17,10,14];
const column=c=>c%5;
const row=c=>Math.floor(c/5);
const alive=p=>p.hp>0||p.form===66;
const enemyCell=t=>enemyCells[t.pos]+5*(t.advance||0);

// A knockout clears the square. Between rounds the game closes empty
// front rows on both sides (0x8E1D8, then 0x8F998). Keep the slot IDs.
export function closeRanks(team,foes){
  let front=4,near=0;
  for(const p of team)if(alive(p))front=Math.min(front,row(p.cell));
  for(const t of foes)if(alive(t))near=Math.max(near,row(enemyCell(t)));
  if(front)for(const p of team)if(alive(p))p.cell-=5*front;
  if(near<4)for(const t of foes)if(alive(t))t.advance=(t.advance||0)+4-near;
}

// Re-aim weapons and spells only if the selected enemy has fallen.
// 0x8EC88, 0x93424 and 0x936D0 prefer the front and the user's lane.
export function replacement(p,targets){
  const lane=column(p.cell??enemyCell(p));
  let depth=0,dx=5,pick;
  for(const t of targets){
    if(!alive(t))continue;
    const c=enemyCell(t),d=Math.abs(column(c)-lane),y=row(c);
    if(y>=depth&&d<=dx){pick=t;depth=y;dx=d;}
  }
  return pick;
}
// US 0x898BC scans seven skill slots in order. A duplicate slot counts
// twice. Mador can also select Curse or Miracle spells that do nothing
// in this encounter. Other skills never enter the draw.
export function berserkSpells(skills){
  return skills.slice(0,7).filter(id=>id>=1&&id<=54||id>=77&&id<=82);
}

// The handlers for Fury (0x8ACC4) and Berserk (0x898BC) both use
// 0x8EC88 to aim. The spell draw is the only random choice here.
export function automatic(p,foes,rand,origin=p){
  if(p.form===69){
    if(p.sp<p.cost)return {guard:true};
    const choices=berserkSpells(p.skills);
    if(!choices.length)return {guard:true};
    const id=choices[rand(choices.length)];
    const aim=replacement(origin,foes);
    return aim?{id,aim}:{guard:true};
  }
  const weapon=p.weapons.find(w=>w.type<8);
  const targets=weapon?foes.filter(t=>alive(t)&&reaches(p.cell,t.pos,weapon,t.advance)):[];
  const first=replacement(origin,targets);
  return first?{weapon,first,targets}:{guard:true};
}

const average=a=>Math.floor((a.dx+a.ag+a.lu)/3);
export const critical=(a,b)=>Math.max(0,Math.min(41,16+average(a)-average(b)));
export const adjustedHit=(p,n)=>p.blind?Math.floor(n*(5-Math.ceil(p.blind/2))/5):n;
export function chance(hit,eva,count,vs){
  const threshold=Math.max(0,Math.min(255,229+2*(hit-eva)));
  return 1+threshold+Math.max(0,count-vs)*Math.floor((255-threshold)/count);
}

// US PSP 0x161100. Keep two unsigned halves to avoid rounding the 64-bit state.
// A numbered save has no live battle RNG state. Each trial supplies a new seed.
export function battleRandom(seed,high=0){
  let lo=seed>>>0,hi=high>>>0;
  return n=>{
    const a=0x4c957f2d,b=0x5851f42d;
    const low=(lo&65535)*a+1;
    const upper=(lo>>>16)*a+Math.floor(low/65536);
    hi=(Math.imul(lo,b)+Math.imul(hi,a)+Math.floor(upper/65536))>>>0;
    lo=((upper<<16)|(low&65535))>>>0;
    return (hi&0x7fffffff)%n;
  };
}

export function strikes(hits,rand){
  const roll=rand(255);
  if(hits==='ALL')return 9; // sentinel, stop after one pass
  if(hits==='0–7')return roll>>5;
  if(hits.length===1)return Number(hits);
  return Number(hits[0])+(roll>=64)+(roll>=192);
}

// 0x8FB74 updates BOTH running minima only if neither distance is worse.
// Party slot order matters. Equal distances favor the later slot.
export function firstInRange(pos,targets){
  const x=column(enemyCells[pos]);
  let depth=5,dx=5,first;
  for(const p of targets){
    const d=Math.abs(column(p.cell)-x),y=row(p.cell);
    if(y<=depth&&d<=dx){first=p;depth=y;dx=d;}
  }
  return first;
}

// 0x9B9B8/0x9BA34 and 0x9A0A0/0x9A24C. Remove the first target from
// the first pass. Add it back for each subsequent sweep, testing life
// before every strike. A miss still consumes a strike.
export function* sequence(targets,first,mode,n){
  if(!first||!n)return;
  if(mode&1||mode===8){
    while(n-->0&&alive(first))yield first;
    return;
  }
  let initial=true;
  if(alive(first)){yield first;n--;}
  while(n>0){
    let any=false;
    for(const t of targets){
      if(initial&&t===first||!alive(t))continue;
      any=true;
      yield t;
      if(--n===0)return;
    }
    if(!(mode&2)||(!initial&&!any))return;
    initial=false;
  }
}

export function enemyTargets(actor,id,targets,rand,focus){
  if(id===189||id===216){
    const first=firstInRange(actor.pos,targets);
    return sequence(targets,first,id===189?4:2,strikes(id===189?'ALL':'0–7',rand));
  }
  // Area spells choose again at resolution. Resolve that center first.
  if(id===149||id===61)rand(targets.length);
  const main=focus?targets.reduce((a,b)=>a.hp/a.max<=b.hp/b.max?a:b):targets[rand(targets.length)];
  if(id!==61&&id!==149){
    rand(255); // 0x9BE70 rolls the physical hit table even for a fixed one hit.
    return [main];
  }
  return [main,...targets.filter(p=>p!==main&&Math.abs(column(p.cell)-column(main.cell))<=2&&Math.abs(row(p.cell)-row(main.cell))<=2)];
}

// The nine reach masks in Items run from the farthest row to the nearest.
// 0x84D0C skips the five rows between the two sides. 0x80 fixes the left edge.
export function reaches(cell,pos,weapon,advance=0){
  return reachesCell(cell,enemyCells[pos]+5*advance,weapon);
}
export function reachesCell(cell,dest,weapon){
  // The range check shifts both half-column coordinates right by one
  // (US 0x84e18 and 0x84e74). A target can't use the next square over.
  const x=Math.floor(column(dest))-(weapon.target&128?0:Math.floor(column(cell))-2);
  return weapon.grid[4+row(dest)-row(cell)]?.[x]==='1';
}
export function equipment(m,p,db){
  const [melee,gun,ammo]=m.equipment;
  const list=[];
  for(const id of [melee,gun]){
    const w=db.weapons[id];
    if(!w||id===gun&&!db.shells[ammo])continue;
    const base=id===gun?db.shells[ammo]+(p.ag>>2):p.st+Math.floor(m.level/5);
    list.push({...w,id,ailment:id===gun?db.ailmentShells?.includes(ammo):!!w.ailment,grid:db.ranges[w.range],atk:w.attack+base+(p.dx>>1),
      hit:w.hit+p.dx+(p.ag>>1)+(p.lu>>2)});
  }
  return list;
}
// Apply the battle copies at resolution. An earlier ally may have cast a
// boost since orders were chosen. Keep the saved weapon and Persona intact.
export function attackValues(p,w,skill){
  if(!p.attackUp&&!p.hitUp&&p.form!==68&&!w.sacrifice)return w;
  let {atk,hit}=w;
  if(!skill&&p.form===68&&w.type<8){
    atk=Math.floor(atk*1.25);
    hit=Math.floor(hit*1.25);
  }
  if(p.attackUp)atk+=Math.floor(atk*(skill?2*p.attackUp+4:p.attackUp+1)/8);
  if(p.hitUp)hit+=Math.floor(hit*(2*p.hitUp+(skill?4:2))/8);
  return {...w,atk,hit,...(w.sacrifice&&{hp:p.hp})};
}
export function weaponDamage(weapon,t,crit,roll,condition,type=weapon.type,charge=0){
  const attack=!weapon.power&&condition===13?weapon.atk>>1:weapon.atk;
  const whole=Math.floor(attack**2/(4*Math.max(t.defense,1)));
  const base=Math.max(1,weapon.power?Math.trunc(whole*((weapon.power+100)/100)):whole);
  const hit=(weapon.sacrifice?2*weapon.hp:base)*(crit?3:1);
  const raw=hit+Math.floor(hit*charge/8)+roll;
  const damage=Math.min(9999,Math.floor(raw*t.weaponResist[type]/4));
  return t.guard?damage>>1:damage;
}

// Aim area spells at Takeda while he is alive. If only Agents remain,
// a corner cannot reach the opposite flank. A 5×3 also misses the far row.
export function spellTargets(spell,enemies,aim){
  if(!spell.group){
    if(aim)return [aim];
    const agents=enemies.filter(t=>t.kind==='agent');
    return [(agents.length?agents:enemies).reduce((a,b)=>a.hp/a.max<=b.hp/b.max?a:b)];
  }
  if(!spell.area)return aim?[aim,...enemies.filter(t=>t!==aim)]:enemies;
  const radius=spell.area==='5×5'?2:1;
  let best=[];
  for(const c of aim?[aim]:enemies){
    const pos=enemyCell(c);
    const hit=enemies.filter(t=>Math.abs(column(enemyCell(t))-column(pos))<=2&&
      Math.abs(row(enemyCell(t))-row(pos))<=radius);
    if(hit.length>best.length)best=hit;
  }
  return aim?[aim,...best.filter(t=>t!==aim)]:best;
}

// A recommendation, not an enemy rule. Choose a reachable wounded Agent
// first. Estimate useful damage for choosing between the two weapons.
export function bestWeapon(p,foes,counts,strikesById,allowSacrifice=false){
  let best=null;
  const options=strikesById&&p.sp>=p.cost?p.weapons.slice():p.weapons;
  if(options!==p.weapons){
    for(const id of p.skills){
      const skill=strikesById[id];
      if(skill&&(!skill.sacrifice||allowSacrifice))options.push({...skill,id,atk:p.personaAttack,hit:p.personaHit});
    }
  }
  for(const weapon of options){
    const targets=foes.filter(t=>alive(t)&&reaches(p.cell,t.pos,weapon,t.advance));
    if(!targets.length)continue;
    const first=targets.reduce((a,b)=>a.kind!==b.kind?(a.kind==='agent'?a:b):a.hp<=b.hp?a:b);
    const skill=!!(weapon.power||weapon.sacrifice);
    const effective=attackValues(p,weapon,skill);
    const n=strikes(weapon.hits,()=>127);
    let value=0;
    for(const t of sequence(targets,first,weapon.target,n)){
      const odds=chance(skill?effective.hit:adjustedHit(p,effective.hit),t.evasion,counts.party,counts.foes)/256;
      value+=odds*Math.min(t.hp,weaponDamage(effective,t,false,1,p.condition,weapon.type,weapon.id===220&&weapon.power?Math.min(8,(p.charge||0)+1):0));
    }
    // Require a clear payoff before trading a living ally for damage.
    if(weapon.sacrifice)value=Math.max(0,value*.7-p.hp);
    if(value>0&&(!best||value>best.value))best=skill?
      {strike:weapon,id:weapon.id,targets,first,value}:{weapon,targets,first,value};
  }
  return best;
}
