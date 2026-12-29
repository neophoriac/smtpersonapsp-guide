import {button,node} from './tracker-dom.mjs';
import {reviews} from './checklists/manual-checks.mjs';

const preview=5;

function reviewRow({id,prompt,source,manual,answer,limit},w,both){
  const row=node('div',null,'reward-question');
  const route=source.history||both;
  const text=route?w[route]+' · '+prompt:prompt;
  row.setAttribute('role','group');
  row.setAttribute('aria-label',text);
  row.append(node('strong',text));
  const actions=node('div',null,'save-actions');
  function add(label,value){
    const action=button('review',id,label,'save-btn');
    action.dataset.response=value;
    if(manual)action.dataset.manual='';
    if(source.history)action.dataset.history=source.history;
    actions.append(action);
  }
  if(answer!==undefined){
    actions.append(node('span',limit>1?answer+' / '+limit:answer?w.yes:w.no));
    add(w.change,'change');
  }else if(limit>1){
    for(let n=0;n<=limit;n++)add(n,n);
  }else{
    add(w.yes,1);
    add(w.no,0);
  }
  row.append(actions);
  return row;
}

// Both surfaces use the same marks and answers as their corresponding
// checklist rows. Only the number of questions shown is local to each panel.
export function setupReview(guide,page,session,w,signal){
  const chip=guide.querySelector('.reward-count');
  const history=page.querySelector('[data-answer-history]');
  const panels=[...guide.querySelectorAll('[data-questions]')];
  const expanded=new Set();
  // Change clears the old answer before the replacement is selected.
  // Keep the question attached to its original playthrough in between.
  let editing;
  function render(panel,entries,route){
    const size=entries.length;
    if(size<=preview)expanded.delete(panel);
    panel.hidden=!size;
    panel.replaceChildren();
    if(!size)return;
    const heading=node(panel.closest('#story-panel')?'strong':'h2',w.review+' · '+size);
    const all=expanded.has(panel);
    panel.append(heading,node('p',w.reason));
    entries.forEach((entry,index)=>{
      const row=reviewRow(entry,w,route);
      row.hidden=!all&&index>=preview;
      panel.append(row);
    });
    if(size>preview){
      const more=button('reviewMore','',all?'Show fewer':'Show all '+size,'save-btn');
      more.setAttribute('aria-expanded',String(all));
      panel.append(more);
    }
  }
  function draw(view){
    const {scope}=view;
    const runs=scope.both?scope.runs:null;
    if(editing&&!runs?.some(run=>run.history===editing.route))editing=null;
    const entries=reviews(view.activities,view.rewards,w,runs,editing);
    const pending=entries.filter(e=>e.answer===undefined);
    const active=scope.both?reviews(view.currentActivities,view.currentRewards,w,null,editing)
      .filter(e=>e.answer===undefined):pending;
    const answered=entries.filter(e=>e.answer!==undefined);
    const route=scope.both&&(scope.current||'opening');
    chip.hidden=!active.length;
    chip.textContent=active.length||'';
    for(const panel of panels){
      const story=panel.closest('#story-panel');
      render(panel,story?active:pending,!story&&route);
    }
    history.hidden=!answered.length;
    if(!answered.length)history.open=false;
    history.querySelector('summary').textContent=w.answers+' · '+answered.length;
    history.querySelector('div').replaceChildren(...answered.map(e=>reviewRow(e,w,route)));
  }
  guide.addEventListener('click',e=>{
    const action=e.target.closest('button[data-review],button[data-review-more]');
    if(!action)return;
    const story=action.closest('#story-panel');
    const panel=(story||page).querySelector('[data-questions]');
    if(action.hasAttribute('data-review-more')){
      // The next render uses the same expansion choice while answers are edited.
      const open=!expanded.has(panel);
      if(open)expanded.add(panel);else expanded.delete(panel);
      const rows=panel.querySelectorAll('.reward-question');
      rows.forEach((row,i)=>row.hidden=!open&&i>=preview);
      action.textContent=open?'Show fewer':'Show all '+rows.length;
      action.setAttribute('aria-expanded',String(open));
      (open?rows[preview].querySelector('button'):action).focus();
      return;
    }
    const {review,response,manual,history:run}=action.dataset;
    const change=response==='change';
    if(change&&run)editing={id:review,route:run};
    else if(editing?.id===review)editing=null;
    const index=[...panel.querySelectorAll('.reward-question')].indexOf(action.closest('.reward-question'));
    if(change)expanded.add(panel);
    if(manual!==undefined)session.mark(review,change?null:response==='1',run);
    else session.answer(review,change?null:Number(response),run);
    const rows=[...panel.querySelectorAll('.reward-question:not([hidden])')];
    const next=change?panel.querySelector('[data-review="'+review+'"]'):
      rows[Math.min(index,rows.length-1)]?.querySelector('button');
    (next||story?.querySelector('#story-objective')||history.querySelector('summary')).focus();
  },{signal});
  return draw;
}
