import {battleStats,equippedAttacks} from './takeda-plan.mjs';
import {equipment} from './takeda-attacks.mjs';
import {potentialFor} from './takeda-potentials.mjs';

// Required points since the current Rank, with surplus carried forward.
// Never infer progress from Rank alone, especially just after Revive.
const costs=[0,1,5,10,20,35,55,100];
export function startRank(member,active){
  if(!Number.isInteger(active.points?.[0])||!Number.isInteger(active.points?.[1])||
      !(active.rank>=1&&active.rank<=8)||!Number.isInteger(active.rank))return {};
  return {member,card:active,rankTotal:active.points[0],rankProgress:active.points[1]};
}

// A Change Personas command takes the turn. The incoming Persona has
// its own Rank progress and skills. HP, SP and conditions stay with the user.
export function changePersona(a,p,db){
  const m=a.member;
  Object.assign(a,{card:null,rankTotal:null,rankProgress:null,rankLocked:false,
    persona:p.id,rank:p.rank,skills:p.skills,cost:p.spCost,resist:db.resistances[p.id],
    power:potentialFor(m,p,db)},startRank(m,p),battleStats(m,p,db),equippedAttacks(p,db));
  a.weapons=equipment(m,a,db);
}

// The last enemy average is read by the game when the invocation ends.
// Each actor starts with immutable references to the imported snapshot.
// A Rank change replaces only the trial's own card and derived fields.
export function invoke(a,average,db){
  if(!a.card||a.rankLocked)return;
  const points=a.card.level<=average+3?3:1;
  a.rankTotal+=points;
  a.rankProgress+=points;
  if(a.rank>=8||a.rankProgress<costs[a.rank])return;
  const row=db.growth[a.persona],gain=row.gains[a.rank-1];
  a.rankProgress-=costs[a.rank];
  a.rank++;
  const id=a.rank===2?a.card.inherited:row.learns[a.rank];
  const learned=id&&!a.skills.includes(id)?id:null;
  // The game rebuilds slots in Rank order, even if an inherited
  // skill repeats. Announce a skill only the first time it appears.
  if(id)a.skills=[...a.skills,id];
  const stats=a.card.stats.map((x,i)=>Math.min(99,x+gain[i]));
  const magic=a.card.magic.map((x,i)=>Math.min(999,x+gain[i+5]));
  const previous=[...a.card.stats,...a.card.magic];
  const increases=[...stats,...magic].map((n,i)=>n-previous[i]);
  const p={...a.card,stats,magic,skills:a.skills,rank:a.rank};
  a.card=p;
  Object.assign(a,battleStats(a.member,p,db));
  a.weapons=equipment(a.member,a,db);
  const blocked=a.power?.blocked;
  a.power=potentialFor(a.member,p,db);
  Object.assign(a,equippedAttacks(p,db));
  const unlocked=blocked&&a.power&&!a.power.blocked?a.power.code:null;
  return {rank:a.rank,learned,unlocked,increases};
}
