import {directions} from './directions-path.mjs';
import {skillMention} from '../compendium/skill-links.mjs';

const fold=s=>s.toLowerCase().replace(/['’.-]/g,'').trim();
const fields=['from','to'];
const damageText=n=>n===1?'1 damage tile':n+' damage tiles';
const stepsText=n=>n==null?'':n===1?'1 step':n+' steps';
const routeName=shortest=>shortest?'Shortest':'Safer';
const routeLabel=(shortest,walk)=>[routeName(shortest),stepsText(walk.steps),damageText(walk.damage)].filter(Boolean).join(' · ');

function createPlan(world,signal){
  const listeners=new Set();
  const plan={from:'',to:'',phase:'',open:false,main:{routes:[]},shortest:false,world,
    get result(){return this.shortest?this.main.alternative:this.main;},
    get other(){return this.shortest?this.main:this.main.alternative;}
  };
  plan.adapter={
    highContrast:true,
    outlineColor:'#6034a1',
    // At overview scale a row of adjacent damage pins can obscure a whole branch.
    comparisonReveal:Object.freeze({from:1.85,to:3}),
    obstacles:shell=>shell.querySelectorAll('.dir-quick:not([hidden])'),
    current:()=>plan.result.routes,
    alternative:()=>plan.other?.routes,
    alternativeLabel:()=>plan.other&&routeLabel(!plan.shortest,plan.other),
    subscribe(fn,view){
      listeners.add(fn);
      view.addEventListener('abort',()=>listeners.delete(fn),{once:true});
    }
  };
  plan.load=()=>{
    if(!plan.pending)plan.pending=fetch(new URL('./directions-'+world+'.json',import.meta.url),{signal})
      .then(r=>{if(!r.ok)throw Error('Directions unavailable');return r.json();})
      .then(g=>{
        plan.graph=g;
        plan.places=new Map(g.places.map(([id,name,area,type])=>{
          const label=g.areas[area][0];
          return [id,{id,name,label,type,key:fold(name+' '+label)}];
        }));
      }).catch(()=>{plan.pending=null;});
    return plan.pending;
  };
  plan.show=(index=plan.leg,preview=false)=>{
    if(!plan.result.routes.length)return;
    const {legs}=plan.result;
    plan.leg=index;
    const locations=parts=>parts.flatMap(({area,points})=>points.map(([x,y])=>({area,x,y})));
    const other=plan.other?.legs||[];
    const both=[...legs,...other];
    // A walk can visit the same floor twice, with a different corridor on each visit.
    let focus=both;
    if(index>=0){
      const {area}=legs[index];
      const parallel=other[index]?.area===area?[other[index]]:other.filter(l=>l.area===area);
      focus=[legs[index],...parallel];
    }
    const fit=locations(focus);
    const overview=preview&&index>=0?locations(both):undefined;
    for(const fn of listeners)fn({fit,overview});
  };
  plan.choose=shortest=>{
    if(!plan.other||plan.shortest===shortest)return;
    const area=plan.result.legs[plan.leg]?.area;
    plan.shortest=shortest;
    if(area&&plan.result.legs[plan.leg]?.area!==area){
      plan.leg=plan.result.legs.findIndex(l=>l.area===area);
    }
    for(const fn of listeners)fn();
  };
  plan.calculate=(shortest=false)=>{
    const {graph,from,to,phase}=plan;
    let result=directions(graph,from,to,phase);
    if(!phase&&world==='mikage'&&from&&to&&!result.legs.length){
      const later=directions(graph,from,to,'modified');
      if(later.legs.length){result=later;result.later=true;}
    }
    plan.main=result;
    plan.shortest=shortest&&!!result.alternative;
    plan.leg=plan.result.firstLeg??-1;
    for(const fn of listeners)fn();
  };
  return plan;
}

function panel(shell,plan,onEdit){
  const box=document.createElement('details');
  box.className='directions';
  box.setAttribute('data-atlas-keep-selection','');
  box.innerHTML='<summary><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="5" cy="18" r="2.5"/><path d="M8 18h9a3 3 0 0 0 0-6H7a3 3 0 0 1 0-6h13m-4-4 4 4-4 4"/></svg>Directions <span></span></summary>'+
    '<div class="dir-body"><div class="dir-fields">'+fields.map((field,i)=>
      '<div class="dir-row"><label for="dir-'+field+'">'+(i?'To':'From')+'</label>'+
      '<div class="dir-input"><input id="dir-'+field+'" autocomplete="off" type="search" data-end="'+field+'" placeholder="'+(i?'Destination':'Starting point')+'">'+
      '<button class="dir-remove" type="button" aria-label="Clear '+(i?'destination':'starting point')+'" data-tip="Clear '+(i?'destination':'starting point')+'">'+
      '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="1.8"><path d="M4 4l8 8m0-8-8 8"/></svg></button></div></div>').join('')+
    '<button type="button" class="dir-swap" data-tip="Swap start and destination" aria-label="Swap start and destination"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M7 21V4m-5 5 5-5 5 5m5-6v17m-5-5 5 5 5-5"/></svg></button></div>'+
    '<div class="dir-results" hidden></div>'+
    '<div class="dir-choices" role="group" aria-label="Compare routes" hidden>'+
      [false,true].map(shortest=>'<button type="button"><strong>'+routeName(shortest)+'</strong><span></span><small></small></button>').join('')+
    '</div><div class="dir-status" role="status"></div>'+
    '<div class="dir-tools"><label hidden>Roads <select aria-label="Mikage roads"><option value="">Automatic</option><option value="normal">Opening</option><option value="modified">After hospital</option></select></label>'+
    '<button type="button" class="dir-show" hidden>Show on map</button>'+
    '<button type="button" class="dir-all" hidden>Full route</button>'+
    '<button type="button" class="dir-clear">Clear</button></div></div>';
  box.open=plan.open;
  const results=box.querySelector('.dir-results'),status=box.querySelector('.dir-status');
  const inputs=[...box.querySelectorAll('input')],swap=box.querySelector('.dir-swap');
  const clear=box.querySelector('.dir-clear'),phase=box.querySelector('select');
  const summary=box.querySelector('summary span');
  const show=box.querySelector('.dir-show');
  const all=box.querySelector('.dir-all');
  const choices=box.querySelector('.dir-choices');
  function choose(shortest){
    if(!plan.other||plan.shortest===shortest)return;
    close();
    plan.choose(shortest);
    draw();
  }
  const quick=choices.cloneNode(true);
  quick.classList.add('dir-quick');
  quick.setAttribute('data-atlas-keep-selection','');
  for(const group of [choices,quick]){
    group.firstElementChild.onclick=()=>choose(false);
    group.lastElementChild.onclick=()=>choose(true);
  }
  function markLeg(){
    status.querySelectorAll('.dir-legs a').forEach((a,i)=>{
      if(i===plan.leg)a.setAttribute('aria-current','step');
      else a.removeAttribute('aria-current');
    });
    all.hidden=show.hidden||plan.result.legs.length<2||plan.leg<0;
  }
  show.onclick=()=>plan.show();
  all.onclick=()=>{
    plan.show(-1);
    if(document.activeElement===all)show.focus({preventScroll:true});
    markLeg();
  };
  function close(){results.hidden=true;results.replaceChildren();}
  function note(...parts){
    const p=document.createElement('p');p.append(...parts);status.append(p);
  }
  function requirement(text,id){
    const link=document.createElement('a');
    link.href='#map='+plan.world+'&pin='+encodeURIComponent(id);
    link.textContent=plan.places.get(id).name;
    note(text);status.lastElementChild.append(link,'.');
  }
  function draw(){
    const {from,to,places,result,world}=plan;
    const complete=from&&to;
    for(const input of inputs){
      const p=places?.get(plan[input.dataset.end]);
      input.value=p?.name||'';
      input.dataset.tip=p?p.name+' · '+p.label:'';
      input.disabled=!places;
    }
    show.hidden=!result.routes.length;
    clear.hidden=!from&&!to&&!plan.phase;
    swap.disabled=!from&&!to;
    const endpoints=complete&&from!==to&&plan.graph.ends[from]?.[0].length&&plan.graph.ends[to]?.[1].length;
    const mayUseRoads=endpoints&&(result.street||!result.legs.length);
    phase.parentElement.hidden=world!=='mikage'||(!plan.phase&&!mayUseRoads);
    phase.value=plan.phase;
    summary.textContent=to?places.get(to).name:from?'Choose destination':'';
    for(const group of [choices,quick]){
      group.hidden=!plan.other;
      if(!plan.other)continue;
      for(const [i,button] of [...group.children].entries()){
        const walk=i?plan.main.alternative:plan.main;
        button.setAttribute('aria-pressed',String(walk===result));
        button.setAttribute('aria-label',routeLabel(!!i,walk));
        button.querySelector('span').textContent=stepsText(walk.steps);
        button.querySelector('small').textContent=damageText(walk.damage);
      }
    }
    status.replaceChildren();
    all.hidden=true;
    if(!places){note('Loading places…');return;}
    const actions=shell.querySelector('.dir-pin');
    if(actions)showPinState(actions,plan);
    if(!complete){
      note(from?'Choose a destination.':to?'Choose a starting point.':'Search this map or choose From or To on a pin.');
      return;
    }
    if(result.message)note(result.message);
    if(result.legs.length){
      const trail=document.createElement('div');
      trail.className='dir-legs';
      for(const [index,{area}] of result.legs.entries()){
        const a=document.createElement('a');
        a.href='#map='+world+'&area='+encodeURIComponent(area);
        a.textContent=plan.graph.areas[area][0];
        if(result.routes.length){
          a.dataset.tip='Show '+a.textContent+' on the route';
          a.onclick=e=>{
            if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey||e.button)return;
            e.preventDefault();
            plan.show(index);
            markLeg();
          };
        }
        trail.append(a);
      }
      status.append(trail);
      markLeg();
      if(result.street&&world==='mikage'&&!plan.phase)note(plan.main.later?'Using roads after the hospital.':'Using opening roads.');
      if(result.damage){
        note((plan.other?'':'This route crosses '+damageText(result.damage)+'. ')+'Use ',skillMention('Liftoma'),' or a Core Shield to protect your party.');
      }
      for(const id of result.levers)requirement('To open this crossing, pull the ',plan.graph.switches[id]);
      for(const id of result.puzzles)requirement('The line assumes you’ve solved the ',id);
    }
  }
  function change(field,id){
    onEdit();
    close();
    plan[field]=id;
    plan.calculate();draw();
    if(field==='phase'||id)plan.show(plan.leg,true);
  }
  function suggest(input){
    const text=fold(input.value);
    close();
    if(!text)return;
    const matches=[];
    for(const p of plan.places.values()){
      if(!text.split(/\s+/).every(word=>p.key.includes(word)))continue;
      const score=(fold(p.name)===text?0:p.key.startsWith(text)?1:2)+(p.type==='doorway'?3:0);
      matches.push({p,score});
    }
    for(const {p} of matches.sort((a,b)=>a.score-b.score).slice(0,30)){
      const b=document.createElement('button');
      b.type='button';b.textContent=p.name;
      const label=document.createElement('small');label.textContent=p.label;b.append(label);
      b.addEventListener('click',()=>{
        change(input.dataset.end,p.id);
        const next=inputs.find(el=>!el.value);
        (next||(show.hidden?swap:show)).focus({preventScroll:true});
      });
      results.append(b);
    }
    if(!matches.length)results.textContent='No matching pins on this map.';
    results.hidden=false;
    results.scrollTop=0;
  }
  for(const input of inputs){
    input.nextElementSibling.onclick=()=>{
      const other=inputs.find(el=>el!==input),text=other.value;
      change(input.dataset.end,'');
      other.value=text;
      input.focus({preventScroll:true});
    };
    input.addEventListener('focus',()=>input.select());
    input.addEventListener('input',()=>{
      const text=input.value;
      if(plan[input.dataset.end]){change(input.dataset.end,'');input.value=text;}
      suggest(input);
    });
  }
  // A press moves focus before the click. Collapsing the results then would
  // move the toolbar out from under the pointer. Tab still closes them on blur.
  let pointerOutside=false;
  shell.addEventListener('pointerdown',e=>{
    pointerOutside=!results.hidden&&!box.contains(e.target);
  },true);
  shell.addEventListener('pointercancel',()=>{pointerOutside=false;},true);
  shell.addEventListener('click',e=>{
    pointerOutside=false;
    if(!results.hidden&&!box.contains(e.target))close();
  },true);
  box.addEventListener('keydown',e=>{
    pointerOutside=false;
    if(results.hidden)return;
    const button=e.target.closest('button');
    if(e.key==='Escape'){close();inputs.find(i=>i.value&&!plan[i.dataset.end])?.focus();}
    else if(e.key==='Enter'&&e.target.matches('input'))results.firstElementChild?.click();
    else if(e.key==='ArrowDown')(button?.nextElementSibling||results.firstElementChild)?.focus();
    else if(e.key==='ArrowUp')(button?.previousElementSibling||results.lastElementChild)?.focus();
    else return;
    e.preventDefault();e.stopPropagation();
  });
  box.addEventListener('focusout',e=>{
    if(results.hidden||pointerOutside||!e.relatedTarget||results.contains(e.relatedTarget))return;
    if(!box.contains(e.relatedTarget)||e.relatedTarget.matches('input'))close();
  });
  swap.onclick=()=>{
    onEdit();
    close();
    [plan.from,plan.to]=[plan.to,plan.from];
    plan.calculate(plan.shortest);draw();plan.show(plan.leg,true);
  };
  clear.onclick=()=>{
    onEdit();
    plan.from=plan.to=plan.phase='';
    close();plan.calculate();draw();inputs[0].focus();
  };
  phase.onchange=()=>change('phase',phase.value);
  box.addEventListener('toggle',()=>{
    plan.open=box.open;
    if(box.open&&!plan.graph)load();
  });
  async function load(){
    draw();await plan.load();
    if(!box.isConnected)return;
    if(plan.graph)draw();
    else{
      status.replaceChildren();
      note('Couldn’t load directions. Reopen to retry.');
    }
  }
  draw();
  async function follow(from,to,phase,hash){
    box.open=true;
    await plan.load();
    if(!box.isConnected||location.hash!==hash||!plan.graph)return;
    close();
    plan.from=plan.places.has(from)?from:'';
    plan.to=plan.places.has(to)?to:'';
    plan.phase=plan.world==='mikage'&&['normal','modified'].includes(phase)?phase:'';
    plan.calculate();
    draw();
    if(!plan.from||!plan.to){
      status.replaceChildren();
      note('This route has an unknown stop. Choose a replacement above.');
    }else plan.show(plan.leg,true);
  }
  return {box,quick,change,follow,choose};
}

function showPinState(actions,plan){
  const id=actions.dataset.pin;
  for(const button of actions.querySelectorAll('button')){
    button.setAttribute('aria-pressed',String(plan[button.dataset.endPoint]===id));
  }
  const selected=id===plan.from||id===plan.to;
  const message=actions.querySelector('small');
  message.textContent=!selected?'':plan.from&&plan.to?
    plan.result.routes.length?'Route set':plan.from===plan.to?'Same pin':plan.result.legs.length?'Same access':'No path':
    plan.from?'Pick an end':'Pick a start';
  message.dataset.tip=selected?plan.result.message:'';
}

export function setupDirections(host,signal,onEdit){
  const plans=new Map(),panels=new WeakMap();
  function render(shell){
    if(panels.has(shell))return panels.get(shell);
    const plan=plans.get(shell.dataset.world);
    const view=panel(shell,plan,onEdit);
    panels.set(shell,view);
    shell.querySelector('[data-atlas-sidebar-top]').after(view.box);
    shell.querySelector('.atlas-stage').append(view.quick);
    return view;
  }
  function decoratePin(shell,id){
    const target=shell.querySelector('#atlas-selection-collectible');
    if(!target)return;
    target.querySelector('.dir-pin')?.remove();
    const plan=plans.get(shell.dataset.world);
    const actions=document.createElement('div');
    actions.className='dir-pin';
    actions.dataset.pin=id;
    actions.setAttribute('data-atlas-keep-selection','');
    const message=document.createElement('small');
    message.setAttribute('role','status');
    for(const field of fields){
      const b=document.createElement('button');
      b.type='button';b.textContent=field==='from'?'From here':'To here';
      b.dataset.endPoint=field;
      b.onclick=async()=>{
        await plan.load();
        if(!actions.isConnected)return;
        if(!plan.graph){message.textContent='Couldn’t load directions. Try again.';return;}
        const view=render(shell);
        view.box.open=true;
        view.change(field,id);
      };
      actions.append(b);
    }
    actions.append(message);target.prepend(actions);
    showPinState(actions,plan);
  }
  return {render,decoratePin,adapter(world){
    const plan=createPlan(world,signal);
    plan.adapter.selectAlternative=()=>{
      const shell=host.querySelector('.atlas-shell');
      if(shell?.dataset.world===world)panels.get(shell)?.choose(!plan.shortest);
    };
    plans.set(world,plan);return plan.adapter;
  }};
}
