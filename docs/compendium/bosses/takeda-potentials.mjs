// The scripted opening clears its lock before normal rounds. Formation 5
// separately vetoes the entire Dodge family (0x862B0), even at critical HP.
export function potentialFor(member,persona,db){
  const code=db.alpha.includes(persona.id)?16:persona.potential||0;
  if(!code)return null;
  let blocked='';
  if(code>=32&&code<=36)blocked='Dodge cannot trigger against Takeda and the Agents.';
  else if(member.personaDisabled)blocked='This Persona is unavailable.';
  else if(persona.affinity[member.id-1]!==3)blocked='Requires Best affinity.';
  else if(!(persona.rank>=6))return {code,blocked:'Requires Rank 6.',needsRank:true};
  return {code,blocked};
}

// Only one start-of-round power can fire. The scan is by party slot,
// independent of initiative. It costs no SP, and replaces that actor's turn.
export function startPower(team,foes,rand){
  for(const p of team){
    if(!p.hp||!p.power||p.power.blocked)continue;
    const {code}=p.power;
    if(code!==16&&(code<48||code>53))continue;
    const tier=p.hp*16<=p.max?4:p.hp*8<=p.max?8:code===16&&p.hp*4<=p.max?16:0;
    if(!tier||rand(tier))continue;
    rand(256); // The automatic invocation still chooses a voice.
    const step={slot:p.slot,id:code===16?110:97,power:code,events:[]};
    if(p.blind>4){step.events.push({target:p.slot,miss:true});return step;}
    if(code===16){
      const damage=[49,96].includes(p.persona)?500:999;
      for(const t of foes)if(t.hp){
        rand(256); // The accuracy draw runs even though the result is overridden.
        rand(4); // Base damage is rolled before the fixed damage override.
        t.hp=Math.max(0,t.hp-damage);
        if(!t.hp)rand(256);
        step.events.push({target:t.slot,damage,ko:!t.hp});
      }
    }else{
      const hp=p.hp,sp=p.sp,variant=code-48;
      if(variant%3!==0)p.hp=Math.min(p.max,hp+(variant<3?p.max>>1:p.max));
      if(variant%3!==1)p.sp=Math.min(p.maxSP,sp+(variant<3?p.maxSP>>1:p.maxSP));
      if(variant>=3)p.condition=p.blind=p.terror=0;
      step.events.push({target:p.slot,heal:p.hp-hp,sp:p.sp-sp,cure:variant>=3});
    }
    return step;
  }
  return null;
}

export function reserveRevive(p,ctx,rand){
  if(ctx.pending||p.power?.code!==64||p.power.blocked||rand(4))return;
  ctx.pending=p;
}

export function autoRevive(ctx){
  const p=ctx.pending;
  ctx.pending=null;
  if(!p||!ctx.team.some(x=>x.hp))return null;
  p.hp=p.max;
  p.condition=p.terror=p.blind=0;
  p.rank=1;
  p.rankTotal=p.rankProgress=0;
  p.rankLocked=true;
  p.power=null;
  p.skills=p.skills.slice(0,1);
  const first=p.skills[0],spell=ctx.db.spells[first];
  p.group=spell?.group?first:null;
  p.finish=spell?first:null;
  return {slot:p.slot,id:108,power:64,retained:first,events:[{target:p.slot,cell:p.cell,heal:p.hp,rank:1}]};
}
