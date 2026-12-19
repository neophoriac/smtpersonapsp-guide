import data from '../tracker-data.mjs';
import {rewardState} from './reward-state.mjs';
import {renderCollection} from './collection-controls.mjs';
import {node,mapLink} from '../tracker-dom.mjs';
const {w,rewards}=data;
const worlds={mikage:'town',other:'other',snow:'snow'};

function label(rule,result){
  const {status,answer,uses,items,prior}=result;
  if(answer!==undefined)return w[status]+(rule.limit>1?' '+answer+' / '+rule.limit:'');
  if(uses!==undefined)return w[status]+' '+uses+' / '+rule.limit;
  if(items?.length)return w[status]+' · '+items.length;
  return w[status]+(prior?' · '+w.prior:'');
}
export function rewardBadge(id,state){
  const rule=rewards.find(r=>r.id===id);
  if(!rule)return '';
  const result=rewardState(rule,state.data,state.answers);
  return (result.answer===undefined?w.savedProgress:w.fromYou)+' · '+label(rule,result);
}
function rewardRow({rule,result,source}){
  const row=node('div',null,'reward-row');
  row.dataset.reward=rule.id;
  row.dataset.opened=result.group==='claimed';
  const status=node('span',result.manual?w.fromYou+' · '+(result.group==='claimed'?'Collected':'Not collected'):
    (result.answer!==undefined?w.fromYou+' · ':'')+label(rule,result));
  if(source.history)status.prepend(w[source.history]+' · ');
  const links=node('div');
  if(result.items?.length)links.append(node('p',result.items.join(', ')));
  links.append(mapLink(rule));
  row.append(node('strong',rule.name),status,links);
  return row;
}
export function specialTrap(entry,world,wanted){
  if(!entry)return;
  const {rule,result}=entry;
  if(world&&world!==rule.world)return;
  if(wanted!=='allBoxes'&&(result.group==='claimed')!==(wanted==='opened'))return;
  return rewardRow(entry);
}
export function setupRewards(page,session,signal){
  const total=page.querySelector('[data-reward-totals]');
  const target=page.querySelector('[data-reward-list]');
  const filter=page.querySelector('[data-reward-filter]');
  const world=page.querySelector('[data-reward-world]');
  let rows=[];
  function list(){
    const open=new Set([...target.querySelectorAll('details[open]')].map(el=>el.dataset.rewardGroup));
    target.replaceChildren();
    for(const [id,key] of Object.entries(worlds)){
      if(world.value&&world.value!==id)continue;
      const matching=rows.filter(({rule,result})=>rule.world===id&&
        (filter.value==='allRewards'||filter.value===result.group));
      if(!matching.length)continue;
      const group=node('details');
      group.dataset.rewardGroup=id;
      group.open=open.has(id)||!!world.value||filter.value!=='allRewards';
      group.append(node('summary',w[key]+' · '+matching.length));
      for(const entry of matching){
        const {rule,source}=entry;
        const row=rewardRow(entry);
        renderCollection(row,rule,source,session.forRun(source.history));
        group.append(row);
      }
      target.append(group);
    }
    if(!target.children.length&&rows.length)target.append(node('p',w.empty));
  }
  function draw(view){
    rows=view.rewards.filter(r=>!r.rule.trap);
    total.replaceChildren();
    for(const key of ['claimed','missed','unknown','excluded','need']){
      const count=rows.filter(r=>r.result.group===key).length;
      if(!count&&['excluded','need'].includes(key))continue;
      const item=node('span',w[key]+' ');
      item.append(node('strong',count));
      total.append(item);
    }
    list();
  }
  for(const select of [filter,world])select.addEventListener('change',list,{signal});
  return draw;
}
