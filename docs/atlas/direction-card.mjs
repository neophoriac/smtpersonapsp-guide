// Atlas owns the active step, the native buttons, the sheet and camera. This
// view adds Persona's route comparison, full stop list and supporting notes.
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
  card.style.setProperty('--pin-fill',stepPins.other.fill);
  card.style.setProperty('--pin-stroke',stepPins.other.stroke);
  card.style.setProperty('--pin-ink',stepPins.other.text);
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
  const sub=node('button','step-context');
  const letter=node('span','pin-key'),context=document.createTextNode('');
  sub.append(letter,context);
  const prompt=node('button','dir-prompt','Edit route');
  prompt.onclick=()=>handle.click();
  prompt.hidden=true;
  current.before(prompt);
  const hint=node('p','step-hint');
  current.prepend(sub);
  current.append(hint);
  current.before(routeBar);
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
  // Keep the phone shortcut in the fixed toolbar, outside the sliding
  // reader. Both sizes open the same list and use the same selected step.
  const phoneAll=all.cloneNode(true);
  phoneAll.className='phone-steps';
  phoneAll.setAttribute('data-atlas-keep-selection','');
  shell.querySelector('.atlas-tools').prepend(phoneAll);
  for(const detail of [list,editor])detail.setAttribute('data-atlas-sheet-detail','');
  foot.append(all,full);
  nav.after(foot,list,editor);

  const reopen=node('button','dir-resume','Directions');
  reopen.insertAdjacentHTML('afterbegin',directionsIcon);
  reopen.setAttribute('data-atlas-keep-selection','');
  shell.querySelector('.atlas-stage').append(reopen);

  // A swipe, Escape and the handle can all return to the current step.
  // Watch only the open list, and leave the gesture itself to Atlas.
  const collapse=new MutationObserver(()=>{
    if(list.inert)showList(false);
  });
  function showList(open){
    collapse.disconnect();
    list.hidden=!open;
    if(open)collapse.observe(list,{attributes:true,attributeFilter:['inert']});
    for(const button of [all,phoneAll]){
      button.setAttribute('aria-expanded',String(open));
      button.lastChild.textContent=open?'Hide steps':'All steps';
    }
  }
  showList(false);
  all.onclick=phoneAll.onclick=event=>{
    if(card.hasAttribute('data-mobile-sheet')&&handle.getAttribute('aria-expanded')==='false'){
      handle.click();
      showList(true);
    }else showList(list.hidden);
    if(list.hidden)get('#atlas-selection-body').scrollTop=0;
    else{
      const active=list.querySelector('[aria-current]');
      if(event.detail===0)active?.focus({preventScroll:true});
      active?.scrollIntoView({block:'nearest'});
    }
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
  function stop(s,i,active){
    const b=node('button','stop');
    if(i===active)b.setAttribute('aria-current','step');
    const title=node('span','stop-title',s.title);
    title.append(node('span','stop-description',s.text));
    b.append(node('span','letter',s.letter),title);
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
  reopen.onclick=plan.resume;
  let presented,rendered;
  function update(){
    if(presented!==plan.instructions){
      presented=plan.instructions;
      rendered=undefined;
      showList(false);
    }
    const hide=!plan.instructions||card.hasAttribute('data-directions');
    if(reopen.hidden!==hide)reopen.hidden=hide;
  }
  function renderRoute(steps,index){
    const step=steps[index];
    const origin=(plan.from===plan.to?'Round trip from ':'From ')+plan.startName+' · '+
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
    foot.hidden=phoneFull.hidden=single;
    list.replaceChildren(...steps.map((s,i)=>{
      const row=document.createElement('li');
      row.append(stop(s,i,index));return row;
    }));
  }
  // The itinerary is immutable. Keep its controls and stop list mounted
  // when moving between stops, including while All steps is open.
  function render(index){
    const steps=plan.instructions.steps,step=steps[index];
    if(rendered!==plan.instructions){
      renderRoute(steps,index);
      rendered=plan.instructions;
    }else{
      list.querySelector('[aria-current]')?.removeAttribute('aria-current');
      list.children[index].firstElementChild.setAttribute('aria-current','step');
    }
    if(letter.firstChild)letter.firstChild.data=step.letter;
    else letter.textContent=step.letter;
    context.data='Step '+(index+1)+' of '+steps.length+' · '+step.title;
    label(sub,'Show step '+(index+1)+' of '+steps.length+' · '+step.title);
    sub.onclick=()=>jump(index);
    if(hint.textContent!==(step.hint||''))hint.textContent=step.hint||'';
    if(hint.hidden!==!step.hint)hint.hidden=!step.hint;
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
    if(!active)rendered=undefined;
    if(prompt.hidden!==!planning)prompt.hidden=!planning;
    if(planning){
      intro.hidden=routeBar.hidden=phoneFull.hidden=foot.hidden=true;
      showList(false);
      card.removeAttribute('data-single-stop');
    }else if(intro.hidden)intro.hidden=false;
    update();
    if(active)render(index);
  }
  return {update,select,
    focusStep:()=>sub.focus({preventScroll:true}),
    edit(){
      if(card.hasAttribute('data-mobile-sheet')&&handle.getAttribute('aria-expanded')==='false')handle.click();
      editor.scrollIntoView({block:'nearest'});
    }};
}
