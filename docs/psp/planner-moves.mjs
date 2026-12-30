import db from '../compendium/bosses/takeda-data.mjs';
import match from '../compendium/bosses/boss-matchups.mjs';
import {spellBase,canInvoke} from '../compendium/bosses/takeda-plan.mjs';
import catalog from './planner-data.mjs';
import {affected,battleSkill,targets} from './planner-targets.mjs';
import {commandMenu,menuFoes} from './planner-commands.mjs';
import {itemId,requestItem} from './planner-items.mjs';
export {skipsSkillMenu} from './planner-commands.mjs';
export {targets};

// Keep saved Auto codes 0–3 distinct from manual spell choices.
export const spellCode=id=>1000+id;
export const spellId=order=>order>=1000&&order<2000?order-1000:0;
export function spells(m,p=m.personas[m.equipped]){
 if(!canInvoke(m,p))return [];
 return [...new Set(p.skills.filter(battleSkill))];
}
function pick(id,p,foes,preferred){
 const spell=db.spells[id],element=match.types.indexOf(spell.element);
 let best;
 for(const aim of foes){
   const hit=affected(id,foes,aim);
   let score=0;
   for(const [enemy] of hit){
     const {resist,md}=catalog.foes[enemy],code=resist[element];
     if(code>=10){score=-Infinity;break;}
     score+=spellBase(p.magic[0],spell.power,md)*(code===9?10:code)/4;
   }
   if(aim[2]===preferred)return {aim,hit,score};
   if(!best||score>best.score)best={aim,hit,score};
 }
 return best;
}
export function recommendSpell(m,fight){
 let best;
 for(const [index,p] of m.personas.entries()){
   if(!p||p.spCost>m.sp[0])continue;
   for(const id of spells(m,p)){
     if(!db.spells[id]||id>155)continue;
     const choice=pick(id,p,targets(fight));
     if(choice?.score>0&&(!best||choice.score>best.score))best={index,id,score:choice.score};
   }
 }
 return best;
}
// Target indexes refer to the current battle lineup, including story restrictions.
// Resolve them anew after movement, knockouts and enemy replacements.
// The US Skill menu uses the next battle roll for Sweet Trap (0x92e8c,
// 0x8663c). Use the trial's starting roll before any of the turn's actions.
// Multiple casters draw in party order, advancing the same state as the PSP.
export function manualTurn(v,actors,seed=null){
 let next=seed;
 function draw(){
   const bytes=(next??v.rng).match(/../g).reverse().join('');
   const state=BigInt.asUintN(64,BigInt('0x'+bytes)*0x5851f42d4c957f2dn+1n);
   next=state.toString(16).padStart(16,'0').match(/../g).reverse().join('');
   return Number(state>>32n)&0x7fffffff;
 }
 const orders=buildOrders(v,actors,draw);
 return [next,orders];
}
// The native cursor chooses Sweet Trap's target itself. Only check that
// the spell has a target here, without predicting or advancing a roll.
export function manualRequests(v,actors){
 return buildOrders(v,actors);
}
export function manualOrders(v,actors){
 return manualTurn(v,actors)[1];
}
function buildOrders(v,actors,draw){
 const foes=menuFoes(v);
 return actors.map((m,i)=>{
   const id=spellId(m.order),p=m.personas[m.equipped];
   const menu=commandMenu(v,i,p?.spCost,foes);
   if(menu.skip)return null;
   const item=itemId(m.order);
   if(item)return requestItem(item,m.target,v,i,foes);
   // Mixed rounds leave Auto weapon selection to the PSP when permitted.
   if(!id)return m.order===2||!menu.armed?menu.guard:null;
   if(!spells(m,p).includes(id))return menu.guard;
   if(id===219&&!draw){
     // No target index is submitted for a game-aimed spell.
     return menu.knows(id)&&v.party[i].sp>=p.spCost&&foes.length?[1,id,0]:menu.guard;
   }
   return menu.submit({id,target:{slot:m.target},aim:{slot:m.target==null?null:m.target+5}},draw);
 });
}
