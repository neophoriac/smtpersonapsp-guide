import data from './tracker-data.mjs';
import {rewardState} from './reward-state.mjs';
import {renderCollection} from './collection-controls.mjs';
import {node,mapLink} from './tracker-dom.mjs';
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
function reviewRow({rule,result,source}){
  const row=node('div',null,'reward-question');
  const prompt=(source.history?w[source.history]+' · ':'')+w[rule.question];
  row.setAttribute('role','group');
  row.setAttribute('aria-label',prompt);
  row.append(node('strong',prompt));
  const actions=node('div',null,'save-actions');
  function add(text,value){
    const button=node('button',text,'save-btn');
    button.type='button';
    button.dataset.review=rule.id;
    if(source.history)button.dataset.history=source.history;
    button.dataset.response=value;
    actions.append(button);
  }
  if(result.answer!==undefined){
    actions.append(node('span',label(rule,result)));
    add(w.change,'change');
  }else if(rule.limit>1){
    for(let n=0;n<=rule.limit;n++)add(n,n);
  }else{
    add(w.yes,1);
    add(w.no,0);
  }
  row.append(actions);
  return row;
}
export function setupRewards(guide,page,session,signal){
  const history=page.querySelector('[data-answer-history]');
  const total=page.querySelector('[data-reward-totals]');
  const target=page.querySelector('[data-reward-list]');
  const filter=page.querySelector('[data-reward-filter]');
  const world=page.querySelector('[data-reward-world]');
  const chip=guide.querySelector('.reward-count');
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
    const pending=rows.filter(r=>r.result.group==='need');
    const active=view.currentRewards.filter(r=>r.result.group==='need');
    const answered=rows.filter(r=>r.result.answer!==undefined);
    chip.hidden=!active.length;
    chip.textContent=active.length||'';
    for(const location of guide.querySelectorAll('[data-questions]')){
      const questions=location.closest('#story-panel')?active:pending;
      location.hidden=!questions.length;
      location.replaceChildren();
      if(!questions.length)continue;
      location.append(node(location.closest('#story-panel')?'strong':'h2',w.review),node('p',w.reason));
      for(const entry of questions)location.append(reviewRow(entry));
    }
    history.hidden=!answered.length;
    if(!answered.length)history.open=false;
    history.querySelector('div').replaceChildren(...answered.map(reviewRow));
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
  guide.addEventListener('click',e=>{
    const button=e.target.closest('button[data-review]');
    if(!button)return;
    const container=button.closest('#story-panel')||page;
    const {review,response}=button.dataset;
    const change=response==='change';
    session.answer(review,change?null:Number(response),button.dataset.history);
    const next=change?page.querySelector('[data-questions] [data-review="'+review+'"]'):
      container.querySelector('[data-questions] [data-review]');
    const fallback=container===page?history.querySelector('summary'):container.querySelector('#story-objective');
    (next||fallback).focus();
  },{signal});
  return draw;
}
