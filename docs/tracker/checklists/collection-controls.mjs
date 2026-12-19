import {boxKey,boxOpened,marked,trackedReward} from './collection-state.mjs';
import {rewardState} from './reward-state.mjs';
import {node} from '../tracker-dom.mjs';

// The native check owns focus. Atlas provides the label styling only.
// A due question uses the tracker's existing answers, including a real zero.
export function renderCollection(target,entry,state,session,pin=false){
  const old=target.querySelector('.collection-control');
  if(!entry||entry.trap||entry.item===false){old?.remove();return;}
  const box=entry.item?entry:null,rule=box?null:entry;
  const key=box?boxKey(box):rule.id;
  const saved=rule&&rewardState(rule,state.data);
  const question=rule?.question&&saved.group==='need';
  const kind=question?'answer':'check';
  let row=old;
  if(!row||row.dataset.key!==key||row.dataset.kind!==kind){
    const focused=old?.contains(document.activeElement);
    old?.remove();
    row=node('div',null,pin?'collection-control pin-collection':'collection-control');
    row.dataset.key=key;
    row.dataset.kind=kind;
    const label=node('label');
    const name=pin?entry.name:[entry.name,box?box.links[0].label:rule.label].join(' · ');
    if(question){
      const select=node('select');
      select.add(new Option('Unanswered',''));
      for(let i=0;i<=rule.limit;i++){
        const text=rule.limit>1?i+' / '+rule.limit:i?'Collected':'Not collected';
        select.add(new Option(text,String(i)));
      }
      select.onchange=()=>session.answer(key,select.value===''?null:Number(select.value));
      const caption=rule.limit>1?'Gifts received':'Reward';
      select.setAttribute('aria-label',caption+' · '+name);
      label.append(caption,select);
      row.append(label);
    }else{
      const check=node('input');
      check.type='checkbox';
      check.autocomplete='off';
      check.onchange=()=>session.mark(key,check.checked);
      label.className=pin?'atlas-collected-check':'quest-check';
      check.setAttribute('aria-label','Collected · '+name);
      label.append(check,'Collected');
      const reset=node('button');
      reset.type='button';
      reset.onclick=()=>{check.focus({preventScroll:true});session.mark(key,null);};
      row.append(label,reset);
    }
    target.append(row);
    if(focused)row.querySelector('input,select').focus({preventScroll:true});
  }
  if(question){
    row.querySelector('select').value=String(state.answers[key]??'');
  }else{
    row.querySelector('input').checked=box?boxOpened(box,state):trackedReward(rule,state).group==='claimed';
    const reset=row.querySelector('button');
    reset.hidden=!marked(state,key);
    const hasResult=box?!!state.data?.pickups:
      saved.group==='claimed'||saved.group==='missed'||saved.status==='visitNo';
    reset.textContent=hasResult?'Use save':'Clear mark';
    reset.setAttribute('aria-label',reset.textContent+' · '+entry.name);
  }
}

// Changing a filter match can remove the active row. Keep the same item
// under the keyboard or continue with the closest remaining visible item.
export function rememberCollectionFocus(page){
  const active=document.activeElement;
  const control=active?.closest('.collection-control');
  const list=control?.closest('[data-box-list],[data-reward-list]');
  if(!list||!page.contains(list))return;
  const key=control.dataset.key;
  const visible=()=>[...list.querySelectorAll(':scope > details[open]:not([hidden]) > [data-opened]:not([hidden]) .collection-control')];
  const index=visible().indexOf(control);
  const y=active.getBoundingClientRect().top;
  return ()=>{
    if(active.isConnected)return;
    const rows=visible();
    const row=rows.find(item=>item.dataset.key===key)||rows[Math.min(index,rows.length-1)];
    const next=row?.querySelector('input,select')||list.closest('.track-fold').querySelector('.box-filters select');
    next.focus({preventScroll:true});
    const guide=page.closest('#guide');
    guide.scrollTop+=next.getBoundingClientRect().top-y;
  };
}
