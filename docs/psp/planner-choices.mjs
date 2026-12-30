import {node} from '../tracker/tracker-dom.mjs';
import {button,name} from './planner-controls.mjs';
import {chosen} from './planner-party.mjs';
import party from '../party/party-data.mjs';

const goals=['Most reliable','Fastest','Conserve resources'];
const number=n=>String(Math.round(n*10)/10);
const metricNames=['Wins','Rounds','Items','SP','Lowest HP'];
const plural=(n,label)=>n+' '+label+(n===1?'':'s');

function changes(plan,save,fight){
 const lines=[];
 for(const m of chosen(plan,fight)){
   const original=save.members[m.i],edits=[];
   if(m.equipped!==original.equipped)edits.push(party.names.personas[m.personas[m.equipped].id].name);
   for(const [slot,id] of m.equipment.entries()){
     if(id!==original.equipment[slot])edits.push(party.equipment[id][0]);
   }
   if(m.cell!==save.formations.grids[save.formations.active][m.i])
     edits.push('row '+(Math.floor(m.cell/5)+1)+', column '+(m.cell%5+1));
   if(edits.length)lines.push(name(m)+' · '+edits.join(' · '));
 }
 return lines;
}
export function showChanges(box,plan,save,fight){
 const edits=changes(plan,save,fight);
 if(!edits.length){
   box.append(node('strong','Keep your saved formation, Personas and equipment.'));
   return;
 }
 const list=node('ul',null,'bp-changes');
 for(const line of edits)list.append(node('li',line));
 box.append(node('strong','Changes from your save'),list);
 if(['pandora','rematch'].includes(plan.style)&&chosen(plan,fight).some(m=>[1,2].some(s=>m.equipment[s]!==save.members[m.i].equipment[s])))
   box.append(node('small','A gun with lower Attack can deal more damage over several shots. The planner compares guns and bullets together, counting shots, accuracy and reach.'));
}
export function strategies(report,index,save,fight,select){
 const {examples,choices,tried,unfinished}=report;
 const box=node('section',null,'bp-strategies');
 const title=node('h2','Suggested strategies');
 box.append(title);
 if(!choices.length){
   title.textContent='No win found';
   box.append(node('p','The planner tried '+plural(tried,'setup')+' from your save. The log shows one attempt. Other approaches may still work.'));
 }else{
   const intro=node('small',examples.length===1?'One setup led all three categories.':'Choose a setup to see the changes and battle log.');
   box.append(intro);
   if(report.rolls<12)box.append(node('small','Early results from '+report.rolls+' rolls per setup. A full comparison tests the finalists on 12 rolls.','bp-warn'));
   const options=node('div',null,'bp-options');
   const header=node('div',null,'bp-metrics');
   header.setAttribute('aria-hidden','true');
   for(const label of ['Strategy',...metricNames])header.append(node('span',label));
   options.append(header);
   examples.forEach(({stats},i)=>{
     const labels=goals.filter((_,g)=>choices[g]===i);
     const row=examples.length>1?button('',()=>select(i),'bp-metrics'):node('div',null,'bp-metrics');
     if(examples.length>1){
       row.setAttribute('aria-pressed',String(i===index));
       row.dataset.strategy=i;
     }
     const label=node('span',null,'bp-goals');
     for(const goal of labels)label.append(node('span',goal));
     row.append(label);
     for(const [j,value] of [(stats.wins+' / '+stats.trials),number(stats.turns),number(stats.items),number(stats.sp),Math.round(100*stats.hp)+'%'].entries()){
       const field=node('span');
       field.append(node('small',metricNames[j]),node('span',value));
       row.append(field);
     }
     options.append(row);
   });
   box.append(options);
   const {log,stats}=examples[index];
   const notes=node('small','Averages cover wins only. Lowest HP shows how much health the most injured ally had left. The 200-fight test checks your selected setup separately.');
   box.append(notes);
   const explain=node('details');
   explain.append(node('summary','How the planner compares setups'),
     node('small','The planner tried '+plural(tried,'setup')+' from your save on three shared rolls.'+(report.rolls>3?' It tested '+plural(report.finalists,'finalist')+' on '+(report.rolls-3)+' more.':'')+' The setup with the most wins leads. Ties favor fewer incomplete fights, then higher remaining HP as a percentage of each ally’s maximum. The Items column includes all supplies used in battle. SP shows the net cost after recovery.'),
     node('small','Fastest favors fewer rounds. Conserve resources favors fewer items, then less SP. Both need at least 80% as many wins as the leader and no more incomplete fights.'));
   box.append(explain);
   if(stats.incomplete)box.append(node('small',plural(stats.incomplete,'fight')+' unfinished in this setup.','bp-warn'));
   showChanges(box,log.plan,save,fight);
 }
 if(unfinished)box.append(node('small',plural(unfinished,'test')+' across all setups ended early. Only confirmed wins count.','bp-warn'));
 return box;
}
