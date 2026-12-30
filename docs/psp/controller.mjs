// Preserve Takeda's opening and priorities. Rebuild the usable actions
// from the live PSP state each round, including after a rank reset.
import db from '../compendium/bosses/takeda-data.mjs';
import {commands} from './takeda-battle.mjs';
import {spellTargets} from './takeda-attacks.mjs';
import {cellOf} from './planner-targets.mjs';
import {commandMenu,menuFoes} from './planner-commands.mjs';
export {db};

export function controller(seed,initial,policy={items:true,boost:true,heal:.8}){
 const choices=[];
 function choose(v){
   const slots=menuFoes(v);
   const team=initial.team.map(p=>{
     const a=v.party[p.slot],rank=v.ranks[p.slot];
     const menu=commandMenu(v,p.slot,p.cost,slots);
     const skills=rank.skills.filter(menu.knows);
     const group=skills.includes(p.group)?p.group:skills.find(id=>initial.db.spells[id]?.group);
     const finish=skills.includes(p.finish)?p.finish:skills.find(id=>initial.db.spells[id]);
     return {...p,hp:a.hp,sp:a.sp,cell:cellOf(v.pos[p.slot]),menu,
       makakaja:a.makakaja,blind:a.ail===9?a.timer:0,terror:a.ail===11?a.timer:0,
       unavailable:menu.skip,revivable:a.ail===17,skills,group,finish,
       weapons:menu.armed?p.weapons:[]};
   });
   const foes=initial.foes.map(t=>{
     const a=v.party[t.slot],pos=v.pos[t.slot];
     const row=t.pos<2?4:t.pos===2?3:2;
     return {...t,hp:a.id?a.hp:0,advance:pos?pos[1]-row:0};
   });
   const boost=Math.min(2,...team.filter(p=>p.hp).map(p=>p.makakaja));
   const orders=commands({...initial,team,foes,bag:v.bag,boost},policy);
   const moves=team.map(p=>{
     const o=orders.get(p);
     const spell=initial.db.spells[o?.id];
     if(spell&&!o.aim&&!spell.group)o.aim=spellTargets(spell,foes.filter(t=>t.hp))[0];
     return p.menu.submit(o);
   });
   choices.push(moves);
   return [v.round===1?seed:null,moves];
 }
 return {choose,choices};
}
