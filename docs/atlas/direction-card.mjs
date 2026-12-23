// Atlas owns the active step, the native buttons, the sheet and camera. This
// view adds Persona's route comparison, nearby stops and supporting notes.
export const stepPins=Object.freeze({
  current:Object.freeze({fill:'#d5b6ff',text:'#241339',stroke:'#6034a1'}),
  other:Object.freeze({fill:'#493364',text:'#ffffff',stroke:'#e6d6ff'})
});
const icon=path=>'<svg width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true"><path d="'+path+'"/></svg>';
const directionsIcon=icon('M7 18h10a3 3 0 0 0 0-6H7a3 3 0 0 1 0-6h12m-4-4 4 4-4 4M7 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0');
function node(tag,cls,text){
  const n=document.createElement(tag);n.className=cls;
  if(text)n.textContent=text;
  if(tag==='button')n.type='button';
  return n;
}
function label(button,text){
  button.title=text;
  button.setAttribute('aria-label',text);
}

export function directionCard(shell,plan,routeChoice,editor,choose){
  const card=shell.querySelector('#atlas-selection');
  for(const [role,palette] of [['pin',stepPins.other],['current',stepPins.current]]){
    card.style.setProperty('--'+role+'-fill',palette.fill);
    card.style.setProperty('--'+role+'-stroke',palette.stroke);
    card.style.setProperty('--'+role+'-ink',palette.text);
  }
  const get=selector=>card.querySelector(selector);
  const current=get('.atlas-current-step'),nav=get('.atlas-step-controls');
  const handle=get('[data-atlas-sheet-handle]');
  const back=get('#atlas-previous-step'),next=get('#atlas-next-step');
  const intro=node('p','from-label');
  const phoneFull=node('button','phone-full');
  phoneFull.innerHTML=directionsIcon;
  label(phoneFull,'Show full route');
  get('.atlas-selection-identity').append(intro);
  get('.atlas-selection-actions').prepend(phoneFull);
  const routeBar=node('div','route-options');
  routeBar.setAttribute('role','group');routeBar.setAttribute('aria-label','Compare routes');
  for(const shortest of [false,true]){
    const b=node('button','route-option');
    b.innerHTML='<i aria-hidden="true"></i><strong></strong><span></span>';
    b.onclick=()=>choose(shortest);
    routeBar.append(b);
  }
  const timeline=node('nav','itinerary');
  timeline.setAttribute('aria-label','Nearby stops');
  const sub=node('button','step-context');
  const prompt=node('button','dir-prompt','Edit route');
  prompt.onclick=()=>handle.click();
  prompt.hidden=true;
  current.before(prompt);
  const hint=node('p','step-hint');
  current.prepend(sub);
  current.append(hint);
  current.before(routeBar,timeline);
  const foot=node('div','route-foot');
  const full=node('button','route-full','Full route');
  full.insertAdjacentHTML('afterbegin',icon('M4 8V4h4m8 0h4v4m0 8v4h-4M8 20H4v-4'));
  full.onclick=phoneFull.onclick=()=>{
    showCurrent();
    plan.overview();
  };
  const all=node('button','open-list','All steps');
  all.insertAdjacentHTML('afterbegin',icon('M8 6h12M8 12h12M8 18h12M3 6h.5M3 12h.5M3 18h.5'));
  const list=node('ol','dir-stop-list');
  list.id='dir-stop-list';
  all.setAttribute('aria-controls',list.id);
  foot.append(all,full);
  nav.after(foot,list,editor);

  const reopen=node('button','dir-resume','Directions');
  reopen.insertAdjacentHTML('afterbegin',directionsIcon);
  reopen.setAttribute('data-atlas-keep-selection','');
  shell.querySelector('.atlas-stage').append(reopen);

  function showList(open){
    list.hidden=!open;
    all.setAttribute('aria-expanded',String(open));
    all.lastChild.textContent=open?'Hide steps':'All steps';
  }
  showList(false);
  all.onclick=()=>{
    if(card.hasAttribute('data-mobile-sheet')&&handle.getAttribute('aria-expanded')==='false'){
      handle.click();
      showList(true);
    }else showList(list.hidden);
    if(!list.hidden)list.querySelector('[aria-current]')?.scrollIntoView({block:'nearest'});
  };
  function showCurrent(){
    showList(false);
    if(card.hasAttribute('data-mobile-sheet')&&handle.getAttribute('aria-expanded')==='true')handle.click();
    get('#atlas-selection-body').scrollTop=0;
  }
  function jump(index){
    showCurrent();
    plan.jump(index);
    sub.focus({preventScroll:true});
  }
  function stop(s,i,active,detail){
    const b=node('button','stop');
    if(i===active)b.setAttribute('aria-current','step');
    if(i<active)b.classList.add('past');
    const title=node('span','stop-title',s.title);
    if(detail)title.append(node('span','stop-description',s.text));
    b.append(node('span','letter',s.letter),title);
    if(!detail)label(b,'Step '+(i+1)+' · '+s.title);
    b.onclick=()=>jump(i);
    return b;
  }
  function reflectOptions(){
    routeBar.hidden=!plan.other;
    if(!plan.other)return;
    for(const [i,b] of [...routeBar.children].entries()){
      const walk=i?plan.main.alternative:plan.main;
      const option=routeChoice(plan.main,walk);
      label(b,option.label);
      b.setAttribute('aria-pressed',String(walk===plan.result));
      b.querySelector('strong').textContent=option.name;
      b.querySelector('span').textContent=option.steps;
    }
  }
  // These callbacks remember where to resume after closing the card. They
  // are renewed from Atlas's selection event, never advanced by button clicks.
  function remember(index){
    const previous=plan.instructions?.steps[index];
    reopen.onclick=()=>plan.show(index);
    return shortest=>plan.choose(shortest,previous);
  }
  let switchRoute=remember(0);
  let presented;
  function update(){
    if(presented!==plan.instructions){
      presented=plan.instructions;
      switchRoute=remember(0);
      showList(false);
    }
    reopen.hidden=!plan.instructions||card.hasAttribute('data-directions');
  }
  function render(index){
    const steps=plan.instructions.steps,step=steps[index];
    switchRoute=remember(index);
    const origin='From '+plan.places.get(plan.from).name+' · '+
      (plan.result.legs.length===1?step.floor:steps.length+' stops');
    intro.textContent=origin;
    const option=routeChoice(plan.main,plan.result);
    if(option.detail){
      if(plan.other)intro.append(' · '+option.detail);
      else intro.replaceChildren(node('span','route-origin',origin),node('span','route-moves',option.detail));
    }
    reflectOptions();
    const single=steps.length===1;
    card.toggleAttribute('data-single-stop',single);
    sub.replaceChildren(node('span','pin-key',step.letter),'Step '+(index+1)+' of '+steps.length+' · '+step.title);
    label(sub,'Show step '+(index+1)+' of '+steps.length+' · '+step.title);
    sub.onclick=()=>jump(index);
    hint.textContent=step.hint||'';
    hint.hidden=!step.hint;
    timeline.hidden=foot.hidden=phoneFull.hidden=single;
    const first=Math.max(0,Math.min(index-1,steps.length-3));
    timeline.replaceChildren(...steps.slice(first,first+3).map((s,i)=>stop(s,first+i,index,false)));
    list.replaceChildren(...steps.map((s,i)=>{
      const row=document.createElement('li');
      row.append(stop(s,i,index,true));return row;
    }));
  }
  function setActive(active){
    if(card.hasAttribute('data-directions')===active)return;
    card.toggleAttribute('data-directions',active);
    if(active){
      nav.setAttribute('aria-label','Direction steps');
      get('#atlas-selection-body').setAttribute('aria-label','Route instructions');
      back.innerHTML=icon('M15 5l-7 7 7 7')+'<span>Previous</span>';
      next.innerHTML='<span>Next</span>'+icon('M9 5l7 7-7 7');
      label(back,'Previous');label(next,'Next');
    }else{
      nav.setAttribute('aria-label','Quest step navigation');
      get('#atlas-selection-body').setAttribute('aria-label','Marker details');
      back.textContent='Previous';next.textContent='Next';
      for(const b of [back,next]){b.removeAttribute('aria-label');b.removeAttribute('title');}
      card.removeAttribute('data-single-stop');
      showList(false);
    }
  }
  function select(index,planning=false){
    const active=!planning&&!!plan.instructions?.steps[index];
    setActive(active||planning);
    card.toggleAttribute('data-planning',planning);
    prompt.hidden=!planning;
    if(planning){
      intro.hidden=timeline.hidden=routeBar.hidden=phoneFull.hidden=foot.hidden=true;
      showList(false);
      card.removeAttribute('data-single-stop');
    }else intro.hidden=false;
    update();
    if(active)render(index);
  }
  return {update,select,choose:shortest=>switchRoute(shortest),resume:()=>reopen.onclick(),
    focusStep:()=>sub.focus({preventScroll:true}),
    edit(){
      if(card.hasAttribute('data-mobile-sheet')&&handle.getAttribute('aria-expanded')==='false')handle.click();
      editor.scrollIntoView({block:'nearest'});
    }};
}
