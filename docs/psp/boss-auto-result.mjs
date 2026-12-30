import {enemySlots,secondBattle,battleBudget,battleGrid} from './boss-encounter.mjs';

// Slots 0–4 are allies, 5–13 enemies. The horizontal unit is half a
// square. Preserve holes and half columns. An actor who's left the battle
// can still have a sprite pointer, so never use that pointer alone.
function cellsAt(v){
  return v.party.map((actor,i)=>{
    const pos=v.pos[i];
    if(!actor.id||!pos)return null;
    const [x,y]=pos;
    return x>=0&&x<=8&&y>=0&&y<5?5*y+x/2:null;
  });
}

// Keep display-only data out of strategy comparisons and probability tests.
// The first confirmed menu is in the opening trace. Units can advance
// between an end check and the next menu, or relocate within a round.
export function battlePositions({setup,opener,events}){
  const positions={initial:cellsAt(setup),rounds:[]};
  for(const v of opener){
    if(v.type==='end'||v.type==='won'||v.type==='lost')positions.opening=cellsAt(v);
  }
  const first=opener.findLast(v=>v.type==='pre');
  let start=first?cellsAt(first):positions.initial;
  for(const v of events){
    if(v.type==='stage')positions.second=cellsAt(v);
    if(v.type==='pre')start=cellsAt(v);
    if(v.type==='end'||v.type==='transition'||v.type==='won'||v.type==='lost')
      positions.rounds[v.round-1]={start,end:cellsAt(v)};
  }
  return positions;
}

// Kenta's script places each character by ID, regardless of join order.
// Elly takes the other guest square when Brown is in the party. Characters
// outside the Snow Queen roster have no assigned spot in this scene.
function kentaGrid(party){
  const cells={1:5,2:0,3:23,4:9,5:0,6:party.some(m=>m.id===3)?9:23,7:21,8:2,9:0};
  return party.map(m=>cells[m.id]);
}

export function matchesSetup(initial,{encounter,party,cells,foes:formation,firstTurn}){
  const foes=formation??enemySlots(encounter);
  if(!initial||!foes||initial.party.length<5+foes.length||
    initial.party.slice(5).some((p,i)=>p.id!==(foes[i]??0))||
    initial.party.slice(0,5).filter(p=>p.id).length!==party.length)return false;
  const positions=[17,18].includes(encounter)?kentaGrid(party):battleGrid(cells,firstTurn);
  return party.every((m,i)=>{
    const p=initial.party[i],pos=initial.pos[i];
    const injured=encounter===13&&[4,5,9].includes(m.id);
    const hp=injured?Math.min(m.hp[0],Math.floor(p.max/4)):m.hp[0];
    return p.id===m.id&&p.hp===hp&&p.sp===m.sp[0]&&initial.ranks[i]?.id===m.personas[m.equipped].id&&
      pos&&(encounter<8&&encounter!==5||pos[0]/2+5*pos[1]===positions[i]);
  });
}

// Inactive slots may already hold HP for a later phase. Keep identity by
// battle slot, even after the engine clears a defeated enemy's ID.
export function readResult(battle,count,setup,budget=battleBudget(setup.encounter)){
  const {reason,events,opener}=battle;
  const scripted=([0,1,2,3,4,6,7,17,18].includes(setup.encounter)||setup.firstTurn===2)&&!count;
  if(!['won','lost'].includes(reason)){
    const stopped=reason==='limit'||reason==='opening limit'||(reason==='trap'&&battle.steps>budget);
    return {error:stopped?'limit':'coverage'};
  }
  if(!matchesSetup(battle.setup,setup))return {error:'stale'};
  const end=(scripted?opener:events).at(-1);
  if(end?.type!==reason||end.round!==count||(!count)!==scripted)return {error:'coverage'};
  const following=secondBattle(setup.encounter);
  let second;
  const active=[];
  const row=v=>{
    const enemies=[];
    for(const [slot,p] of v.party.slice(5).entries()){
      if(setup.encounter===5&&slot===5||setup.encounter===7&&slot===1)continue;
      if(p.id)active[slot]=p.id;
      if(active[slot])enemies.push({slot,id:active[slot],hp:p.hp,left:!p.id&&p.hp>0});
    }
    const actors=v.party.slice(0,setup.party.length);
    return {round:v.round,enemies,...(following?{sp:actors.map(p=>p.sp)}:{}),hp:actors.map(p=>p.hp),ailments:actors.map(p=>p.ail),transition:v.type==='transition'};
  };
  const initial=row(battle.setup),rounds=[];
  const opening=scripted?row(end):opener.filter(v=>v.type==='end').map(row).at(-1);
  for(const v of events){
    if(v.type==='stage'){
      const foes=following===15?[0,185]:enemySlots(following);
      if(!foes||second||!rounds[v.round-1]?.transition||v.encounter!==following||
        !setup.party.every((m,i)=>v.party[i]?.id===m.id)||
        !foes.every((id,i)=>v.party[i+5]?.id===id)||
        v.party.slice(5+foes.length).some(p=>p.id))return {error:'coverage'};
      // Slot numbers start over, including when a larger wave follows a smaller one.
      active.length=0;
      const before=battle.setup;
      const changes=[];
      if(before.supplies&&v.supplies){
        for(const id of new Set([...Object.keys(before.supplies),...Object.keys(v.supplies)])){
          const from=before.supplies[id]??0,to=v.supplies[id]??0;
          if(from!==to)changes.push([Number(id),from,to]);
        }
      }
      const ranks=setup.party.map((_,i)=>{
        const a=before.ranks?.[i],b=v.ranks?.[i];
        return a&&b&&a.id===b.id&&b.rank>a.rank?[a.rank,b.rank]:null;
      });
      const levels=setup.party.map(({id})=>{
        const a=before.levels?.[id],b=v.levels?.[id];
        return a&&b>a?[a,b]:null;
      });
      second={...row(v),encounter:following,changes,ranks,levels};
      continue;
    }
    // A form can enter and fall within one round.
    if(v.type==='pre')row(v);
    if(v.type==='end'||v.type==='transition'||v.type===reason)rounds[v.round-1]=row(v);
  }
  if(following&&!second&&(rounds.some(r=>r?.transition)||reason==='won'&&!end.escaped))return {error:'coverage'};
  if(second&&count<=second.round)return {error:'coverage'};
  if(rounds.length!==count||rounds.includes(undefined))return {error:'coverage'};
  const final=scripted?opening:rounds.at(-1);
  const fled=final.enemies.filter(p=>p.left);
  if(reason==='won'&&(final.enemies.some(p=>p.hp&&!p.left)||
    (setup.encounter===15&&!final.enemies.some(p=>p.id===185))))return {error:'coverage'};
  return {result:{...(setup.firstTurn?{firstTurn:setup.firstTurn}:{}),...(following?{following,second}:{}),...(end.escaped?{escaped:true}:{}),outcome:reason==='lost'?'lost':end.escaped||fled.length?'retreat':'won',initial,opening,rounds}};
}
