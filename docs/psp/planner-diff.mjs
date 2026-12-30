import party from '../party/party-data.mjs';
import {commands,name} from './planner-controls.mjs';
import {chosen} from './planner-party.mjs';
import {spellId} from './planner-moves.mjs';
import {difficulty} from './planner-replay.mjs';
import {itemId} from './planner-items.mjs';
import {orderMode as targetType} from './planner-rounds.mjs';
import {targets} from './planner-targets.mjs';
import catalog from './planner-data.mjs';

const slots=['Weapon','Gun','Shells','Head','Body','Arms','Feet'];
const square=c=>'Row '+(Math.floor(c/5)+1)+', col '+(c%5+1);
const card=m=>m.personas[m.equipped]||{};
const persona=p=>party.names.personas[p?.id]?.name||'None';
const gear=id=>party.equipment[id]?.[0]||'None';
const command=k=>party.names.skills[spellId(k)||-1]||party.goods[itemId(k)||-1]?.[0]||commands[k]||'Manual';
export const orderMode=p=>p.pilot?'Guide orders':p.byRound?'By round':
 p.auto.every(a=>a===p.auto[0]&&a<3)?'Auto':'Individual';

function aim(m,team,fight){
 if(m.target==null)return 'Automatic';
 if(['ally','revive'].includes(targetType(m.order)))return team[m.target]?name(team[m.target]):'Unavailable';
 const foe=targets(fight).find(t=>t[2]===m.target);
 return foe?catalog.foes[foe[0]].name+' · Row '+(5-Math.floor(foe[1]/5))+', col '+(foe[1]%5+1):'Unavailable';
}

// Report preparation separately from actions taken during battle. Match by
// character ID so removing or adding an ally never shifts another ally's kit.
export function compareSetup(before,after,fight){
 const old=chosen(before,fight),team=chosen(after,fight);
 const rows=[],counts={},settings=[];
 function changed(type){
   counts[type]=(counts[type]||0)+1;
 }
 for(const m of team){
   const prev=old.find(a=>a.id===m.id);
   const fields=[];
   const add=(type,label,a,b)=>{fields.push({label,a,b});changed(type);};
   if(!prev)add('party','Party','Out','In');
   if(prev&&prev.cell!==m.cell)add('moves','Position',square(prev.cell),square(m.cell));
   if(prev){
     const x=card(prev),y=card(m);
     for(const [key,label] of [['level','Level'],['personaLevel','Persona Lv'],['hp','HP'],['sp','SP']]){
       const format=v=>Array.isArray(v)?v.join(' / '):v;
       if(format(prev[key])!==format(m[key]))add('stats',label,format(prev[key]),format(m[key]));
     }
     ['St','Vi','Dx','Ag','Lu'].forEach((label,i)=>{
       if(prev.base[i]!==m.base[i])add('stats',label,prev.base[i],m.base[i]);
     });
     if(x.id!==y.id||x.rank!==y.rank||prev.equipped!==m.equipped){
       const describe=(p,index)=>persona(p)+' · R'+p.rank+(x.id===y.id&&x.rank===y.rank?' · Slot '+(index+1):'');
       add('cards','Persona',describe(x,prev.equipped),describe(y,m.equipped));
     }
     m.equipment.forEach((v,j)=>{
       if(prev.equipment[j]!==v)add('gear',slots[j],gear(prev.equipment[j]),gear(v));
     });
     if(!after.pilot&&!after.byRound){
       if(prev.order!==m.order)add('orders','Order',command(prev.order),command(m.order));
       const a=aim(prev,old,fight),b=aim(m,team,fight);
       if(a!==b)add('orders','Target',a,b);
     }
   }
   rows.push({id:m.id,name:name(m),summary:persona(card(m))+' · '+square(m.cell),fields});
 }
 for(const m of old)if(!team.some(a=>a.id===m.id)){
   rows.push({id:m.id,name:name(m),summary:'',fields:[{label:'Party',a:'In',b:'Out'}]});
   changed('party');
 }
 // Making room for a restricted party can displace an ally who sits out.
 // Their square is still part of the formation the player sets before entry.
 after.members.forEach((m,i)=>{
   if(team.some(a=>a.id===m.id))return;
   const j=before.members.findIndex(a=>a.id===m.id);
   if(j===-1||before.cells[j]===after.cells[i])return;
   rows.push({id:m.id,name:name(m),summary:'Sits out this fight',
     fields:[{label:'Position',a:square(before.cells[j]),b:square(after.cells[i])}]});
   changed('moves');
 });
 if(before.difficulty!==after.difficulty){
   settings.push({label:'Difficulty',a:difficulty[before.difficulty],b:difficulty[after.difficulty]});
   changed('difficulty');
 }
 if(orderMode(before)!==orderMode(after)){
   settings.push({label:'Orders',a:orderMode(before),b:orderMode(after)});
 }
 const labels={party:['member','members'],moves:['move','moves'],cards:['Persona','Personas'],gear:['gear change','gear changes'],orders:['order','orders'],stats:['stat','stats']};
 const parts=Object.keys(labels).filter(t=>counts[t]).map(t=>counts[t]+' '+labels[t][+(counts[t]!==1)]);
 if(counts.difficulty)parts.push(difficulty[after.difficulty]);
 return {rows,parts,settings,mode:orderMode(after)};
}
