// US PSP menus extracted by private-research/negotiation/contact-replies.cjs.
// Fetch the shared lines only when someone opens a group or searches.
let book;
function loadReplies(){
  return book??=fetch(new URL('contact-replies.json',import.meta.url)).then(response=>{
    if(!response.ok)throw Error('Missing Contact replies');
    return response.json();
  }).catch(error=>{book=null;throw error;});
}

const moods=['Eager','Angry','Scared','Happy'];
const requests=['Yen','Life Stone','Gem','HP'];
const fold=s=>s.toLowerCase().replace(/['’]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
const esc=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const mood=g=>'<span class="talk-mood m-'+moods[g].toLowerCase()+'">'+moods[g]+'</span>';

function effect([g,amount],gem=false){
  if(g===null)return 'No mood change';
  return mood(g)+' '+(gem&&amount?'+75 / +50':'+'+amount);
}

function questionCard(q,context,fill){
  const best=Math.max(...q.answers.map(([,g,n])=>g===0?n:0));
  const options=q.answers.map(([label,g,n,request],i)=>{
    const pick=best>0&&g===0&&n===best;
    return '<div'+(pick?' class="talk-pick"':'')+'><dt><span>'+(i+1)+'.</span> '+esc(fill(label))+
      (request?' <small>Then a request</small>':'')+'</dt><dd>'+
      (pick?'<span class="sr-only">Best for Eager. </span>':'')+effect([g,n])+'</dd></div>';
  });
  return '<div class="talk-question"><small>'+context+'</small><h3>'+esc(fill(q.text))+'</h3>'+
    '<dl>'+options.join('')+'</dl></div>';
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

function entries(data,id){
  const d=data.demons[id];
  const fill=s=>s.replaceAll('[demon]',d.name).replaceAll('[order]',d.order);
  const questions=keys=>keys.map(k=>{
    const q=data.questions[k];
    const action=q.source?data.actions[q.source[0]]:'';
    const context=q.moon||esc(action)+' · '+mood(q.source[1])+(q.conditional?' · Repeated reaction only':'');
    const words=[q.text,action,q.moon,...q.answers.map(a=>a[0])].join(' ');
    return {match:fold(fill(words)),html:()=>questionCard(q,context,fill)};
  });
  return {
    contact:questions(d.contact),opening:questions(d.opening),
    requests:d.requests.map((k,i)=>{
      const r=data.requests[k];
      const match=fold(fill(requests[i]+' '+r.text+' '+(i===2?data.gems.join(' '):'')));
      return {match,html:()=>requestCard(r,i,fill,data.gems)};
    }),
    leads:d.leads.map(k=>fill(data.leads[k]))
  };
}

const ready=new WeakSet();
export function setupContactReplies(page,signal){
  const root=page.querySelector('[data-replies]');
  if(!root||ready.has(root))return;
  ready.add(root);
  const input=root.querySelector('input'),status=root.querySelector('[role=status]');
  const groups=[...root.querySelectorAll('details')];
  let rows,loading=false,prior;
  function show(group,list){
    const body=group.querySelector('div');
    body.innerHTML=list.map(entry=>entry.html()).join('');
    if(group.dataset.group==='requests'){
      body.insertAdjacentHTML('afterbegin','<p>When you see “or”, the game picks one result at random. “Can’t pay” applies if you agree but lack the money or Life Stone.</p>');
    }
  }
  function filter(){
    const terms=fold(input.value).split(' ').filter(Boolean);
    const matches=s=>terms.every(t=>s.includes(t));
    if(terms.length&&!prior)prior=groups.filter(g=>g.open);
    const lead=terms.length&&!rows.requests.some(r=>matches(r.match))&&rows.leads.find(s=>matches(fold(s)));
    let count=0;
    for(const group of groups){
      const key=group.dataset.group;
      const list=key==='requests'&&lead?rows.requests:rows[key].filter(r=>matches(r.match));
      count+=list.length;
      group.hidden=!list.length;
      group.querySelector('summary span').textContent=list.length;
      if(terms.length)group.open=!!list.length;
      else if(prior)group.open=prior.includes(group);
      if(group.open){
        show(group,list);
        if(key==='requests'&&lead){
          const note=document.createElement('p');
          note.textContent='“'+lead+'” leads to a request. Check what the demon asks for next.';
          group.querySelector('div').prepend(note);
        }
      }
      else group.querySelector('div').replaceChildren();
    }
    if(!terms.length)prior=null;
    status.textContent=!terms.length?'':!count?'No matches. Try a shorter phrase or a reply.':
      count+(count===1?' match':' matches');
  }
  async function load(){
    if(loading)return;
    loading=true;
    status.textContent='Loading replies…';
    try{
      const data=await loadReplies();
      if(signal.aborted)return;
      rows=entries(data,root.dataset.replies);
      filter();
    }catch{
      status.textContent='Couldn’t load replies. Reopen a section or type again to retry.';
    }finally{loading=false;}
  }
  input.addEventListener('input',()=>rows?filter():load(),{signal});
  for(const group of groups)group.addEventListener('toggle',()=>{
    if(!group.open)return;
    if(!rows)load();
    else if(!group.querySelector('div').childElementCount)show(group,rows[group.dataset.group]);
  },{signal});
  signal.addEventListener('abort',()=>ready.delete(root),{once:true});
}
