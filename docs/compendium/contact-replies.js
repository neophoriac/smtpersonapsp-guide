// US PSP dialogue extracted by private-research/negotiation/contact-replies.cjs.
// Fetch the shared lines only when someone opens a group or searches.
import {contactSearch} from './contact-search.mjs';
let book;
function loadReplies(){
  return book??=fetch(new URL('contact-replies.json',import.meta.url)).then(response=>{
    if(!response.ok)throw Error('Missing Contact replies');
    return response.json();
  }).catch(error=>{book=null;throw error;});
}

const moods=['Eager','Angry','Scared','Happy'];
const requests=['Yen','Life Stone','Gem','HP'];
const esc=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const mood=g=>'<span class="talk-mood m-'+moods[g].toLowerCase()+'">'+moods[g]+'</span>';

function effect([g,amount],gem=false){
  if(g===null)return 'No mood change';
  return mood(g)+' '+(gem&&amount?'+75 / +50':'+'+amount);
}

function answerList(answers,fill){
  const best=Math.max(...answers.map(([,g,n])=>g===0?n:0));
  const options=answers.map(([label,g,n,request],i)=>{
    const pick=best>0&&g===0&&n===best;
    return '<div'+(pick?' class="talk-pick"':'')+'><dt><span>'+(i+1)+'.</span> '+esc(fill(label))+
      (request?' <small>Then a request</small>':'')+'</dt><dd>'+
      (pick?'<span class="sr-only">Best for Eager. </span>':'')+effect([g,n])+'</dd></div>';
  });
  return '<dl>'+options.join('')+'</dl>';
}

function openingGroups(rows,data,fill){
  // Keep the best matching group first. Give statements their own heading
  // after any questions or requests, even when a search narrows the group.
  const groups=new Map();
  for(const {key,prompt} of rows){
    const {start,answers,request}=data.lines[key];
    if(!groups.has(start))groups.set(start,{interactive:[],statements:[]});
    const {interactive,statements}=groups.get(start);
    const line='<p>'+esc(prompt)+'</p>';
    if(answers||request){
      interactive.push('<div class="talk-line">'+line+
        (answers?answerList(answers,fill):'<small>Then a request</small>')+'</div>');
    }else statements.push('<li class="talk-line">'+line+'</li>');
  }
  const intro='<p>When you choose <strong>Answer</strong>, the demon says one of the lines below. The game has already added 50 to each listed mood and capped it at 70.</p>';
  return intro+Array.from(groups,([start,{interactive,statements}])=>{
    const {moon,moods}=data.starts[start];
    const title=statements.length===1?'Alternative opening with no reply choices':'Alternative openings with no reply choices';
    const alternatives=statements.length
      ?'<div class="talk-alternatives"><h4>'+title+'</h4><ul>'+statements.join('')+'</ul></div>':'';
    return '<div class="talk-question talk-opening"><h3><span>'+esc(moon)+'</span> '+
      '<span>Boosts '+moods.map(mood).join(' and ')+'</span></h3>'+interactive.join('')+alternatives+'</div>';
  }).join('');
}

function requestCard(r,i,fill,gems){
  const row=(label,outcomes,pick=false)=>{
    const values=[...new Set(outcomes.map(o=>effect(o,i===2)))];
    return '<div'+(pick?' class="talk-pick"':'')+'><dt>'+label+'</dt><dd>'+
      (pick?'<span class="sr-only">Guaranteed Eager gain. </span>':'')+values.join(' or ')+'</dd></div>';
  };
  return '<div class="talk-question"><small>'+requests[i]+'</small><h3>'+esc(fill(r.text))+'</h3><dl>'+
    row('Give',[r.give],r.give[0]===0&&r.give[1]>0)+row('Refuse',r.refuse)+(r.short?row('Can’t pay',r.short):'')+'</dl>'+
    (i===2?'<p>For '+gems.slice(0,7).map(esc).join(', ')+' or '+esc(gems[7])+', the gain is 75. Other gems give 50. A +0 stays at zero.</p>':'')+
    (i===3?'<p>The speaker keeps at least 1 HP. The demon with the least HP recovers the amount it asked for.</p>':'')+'</div>';
}

function renderReply(row,data,finder,id){
  const {group,key}=row;
  if(group==='requests')return requestCard(data.requests[key],data.demons[id].requests.indexOf(key),finder.fill,data.gems);
  const q=data.lines[key];
  const context=esc(data.actions[q.source[0]])+' · '+mood(q.source[1])+(q.conditional?' · Repeated reaction only':'');
  return '<div class="talk-question"><small>'+context+'</small><h3>'+esc(row.prompt)+'</h3>'+
    answerList(q.answers,finder.fill)+'</div>';
}

const ready=new WeakMap();
export function setupContactReplies(page,signal){
  const root=page.querySelector('[data-replies]');
  if(!root)return;
  if(ready.has(root))return ready.get(root);
  const input=root.querySelector('input'),status=root.querySelector('[role=status]');
  const groups=[...root.querySelectorAll('details')];
  let data,finder,pending,prior,revision=0,fromSearch=false;
  function show(group,list,leads=[]){
    const body=group.querySelector('div');
    body.innerHTML=group.dataset.group==='opening'?openingGroups(list,data,finder.fill):
      list.map(row=>renderReply(row,data,finder,root.dataset.replies)).join('');
    if(group.dataset.group==='requests'){
      body.insertAdjacentHTML('afterbegin','<p>When you see “or”, the game picks one result at random. “Can’t pay” applies if you agree but lack the money or Life Stone.</p>');
      for(const row of leads.toReversed()){
        const note=document.createElement('p');
        note.textContent='“'+row.prompt+'” leads to a request. Check what the demon asks for next.';
        body.prepend(note);
      }
    }
  }
  function filter(){
    const query=input.value.trim();
    const matches=query?finder.find(query).hits:finder.rows;
    const leads=query?matches.filter(r=>r.group==='leads'):[];
    const showRequests=leads.length||query&&matches.some(r=>r.group==='opening'&&data.lines[r.key].request);
    if(query&&!prior)prior=groups.filter(g=>g.open);
    let target;
    for(const group of groups){
      const key=group.dataset.group;
      const list=(key==='requests'&&showRequests?finder.rows:matches).filter(r=>r.group===key);
      group.hidden=!list.length;
      group.querySelector('summary span').textContent=list.length;
      if(query)group.open=!!list.length;
      else if(prior)group.open=prior.includes(group);
      if(group.open){
        show(group,list,leads);
        if(matches[0]?.group===key)target=group.querySelector('.talk-question');
        if(key==='requests'&&matches[0]?.group==='leads')target=group.querySelector('p');
      }else group.querySelector('div').replaceChildren();
    }
    if(!query)prior=null;
    status.textContent=!query?'':!matches.length?'No matches. Try a shorter phrase or a reply.':
      matches.length+(matches.length===1?' match':' matches');
    return target||input;
  }
  async function load(){
    if(finder)return filter();
    if(pending)return pending;
    status.textContent='Loading replies…';
    pending=loadReplies().then(book=>{
      if(signal.aborted)return;
      data=book;
      finder=contactSearch(data,root.dataset.replies);
      return filter();
    }).catch(()=>{
      status.textContent='Couldn’t load replies. Reopen a section or type again to retry.';
      return input;
    }).finally(()=>{pending=null;});
    return pending;
  }
  input.addEventListener('input',()=>{
    revision++;
    if(fromSearch){
      fromSearch=false;
      page.dispatchEvent(new CustomEvent('page-tab',{bubbles:true,detail:{key:'negotiation'}}));
    }
    load();
  },{signal});
  for(const group of groups)group.addEventListener('toggle',()=>{
    if(!group.open)return;
    if(!finder)load();
    else if(!group.querySelector('div').childElementCount)
      show(group,finder.rows.filter(row=>row.group===group.dataset.group));
  },{signal});
  async function open(query){
    const current=++revision;
    if(!query&&!fromSearch)return;
    fromSearch=!!query;
    input.value=query||'';
    const target=await load();
    if(query&&current===revision&&target&&!signal.aborted)return target;
  }
  ready.set(root,open);
  signal.addEventListener('abort',()=>ready.delete(root),{once:true});
  return open;
}
