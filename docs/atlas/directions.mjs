import {directionSteps,correspondingStep} from './direction-steps.mjs';
import {directionCard,stepPins} from './direction-card.mjs';
import {directions} from './directions-path.mjs';
import {skillMention} from '../compendium/skill-links.mjs';

const fold=s=>s.toLowerCase().replace(/['’.-]/g,'').trim();
const fields=['from','to'];
// Name a round trip for the room visited. The card already shows the
// return point under the title, and two of these rooms share a map name.
const alayaDetours={
  'd16-07-room-185-16-15':'Trish’s Spring',
  'd16-05-room-187-18-29':'B4 · Emerald room',
  'd16-03-room-189-16-23':'B6 · Treasure room',
  'd16-01-room-197-34-39':'B8 · Reward room'
};
const damageText=n=>n===1?'1 damage tile':n+' damage tiles';
const stepsText=n=>n==null?'':n===1?'1 step':n+' steps';
function routeChoice(main,walk){
  const side=walk.turns.some(t=>t.move==='left'),back=walk.turns.some(t=>t.move==='back');
  const moves=side&&back?'Side and back steps':side?'Sidesteps':back?'Backward steps':'';
  const steps=stepsText(walk.steps);
  if(!main.alternative)return {detail:moves?[steps,moves].filter(Boolean).join(' · '):''};
  const shortcut=main.alternative.special&&main.damage===main.alternative.damage;
  const name=shortcut?(walk===main?'Forward':'Shortcut'):(walk===main?'Safer':'Shortest');
  const detail=[moves,(!shortcut||main.damage)&&damageText(walk.damage)].filter(Boolean).join(' · ');
  return {name,steps,detail,label:[name,steps,detail].filter(Boolean).join(' · ')};
}

function createPlan(world,signal){
  const listeners=new Set();
  const plan={from:'',to:'',via:[],phase:'',main:{routes:[]},shortest:false,world,
    get startName(){
      const place=this.places?.get(this.from);
      // When the previous walk took the stairs, the pin names the way back.
      // Only call it a landing if this walk starts by leaving it on foot.
      if(this.actions&&place?.type.startsWith('stairs-')&&this.result.legs[0]?.points.length>1){
        if(this.from==='d07-01-stairs-26-4')return 'Upper landing';
        const floor=place.label.match(/\b(?:Maze \d+|\d+F|B\d+)\b/)?.[0];
        if(floor)return floor+' landing';
      }
      return place?.name;
    },
    get result(){return this.shortest?this.main.alternative:this.main;},
    get other(){return this.shortest?this.main:this.main.alternative;}
  };
  plan.adapter={
    highContrast:true,
    get destinationHighlight(){
      // The puzzle player stands on the approach square at the end of the line.
      if(plan.places?.get(plan.to)?.type==='puzzles')return;
      const last=plan.result.legs?.at(-1);
      return {color:'#ffe3a5',raised:!!last&&!!plan.graph.variants[last.endNode]};
    },
    outlineColor:'#6034a1',
    chevrons:Object.freeze({color:'#422074',outlineColor:'#d7baff',followStep:true,
      contextColor:'#ada1c5',stopColor:'#e9db5b'}),
    // At overview scale a row of adjacent damage pins can obscure a whole branch.
    comparisonReveal:Object.freeze({from:1.85,to:3}),
    overviewReveal:Object.freeze({from:1.05,to:1.55}),
    obstacles:shell=>shell.querySelectorAll('.dir-resume:not([hidden])'),
    current:()=>plan.result.routes,
    alternative:()=>plan.other?.routes,
    alternativeLabel:()=>plan.other&&routeChoice(plan.main,plan.other).label,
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
  const publish=command=>{for(const fn of listeners)fn(command);};
  function itinerary(){
    if(!plan.result.routes.length)return;
    const destination=plan.places.get(plan.to).name;
    // Both endpoints of a town outing are the same. Name it for the two
    // places visited, using the storefront instead of the individual counter.
    const outing=plan.result.street&&plan.from===plan.to&&plan.via.length===2;
    const detour=plan.from===plan.to&&plan.via.find(id=>alayaDetours[id]);
    const name=outing?plan.via.map(id=>plan.places.get(plan.graph.interiors[id]||id).name).join(' and '):
      detour?alayaDetours[detour]:destination;
    return {name,usePlacePins:true,pins:stepPins,pinLabels:{ring:'#8a5cdb',rim:'#c6a3ff'},
      steps:directionSteps(plan.graph,plan.result,destination,plan.actions,plan.startName)};
  }
  plan.full=()=>[...plan.result.legs,...(plan.other?.legs||[])]
    .flatMap(({area,points})=>points.map(([x,y])=>({area,x,y})));
  plan.edit=()=>publish({planner:'Directions'});
  plan.show=(step=0,preview=false)=>{
    if(!plan.instructions)return plan.edit();
    const overview=preview&&plan.result.firstLeg>=0?plan.full():undefined;
    publish({instructions:plan.instructions,step,overview});
  };
  plan.resume=()=>plan.show(plan.bookmark?.index??0);
  plan.jump=step=>publish({step});
  plan.overview=()=>publish({fit:plan.full()});
  plan.choose=shortest=>{
    if(!plan.other||plan.shortest===shortest)return;
    const previous=plan.instructions.steps[plan.bookmark?.index??0];
    plan.shortest=shortest;
    plan.instructions=itinerary();
    plan.show(correspondingStep(previous,plan.instructions.steps));
  };
  plan.calculate=(shortest=false,actions)=>{
    // Only a walkthrough link supplies objectives. Editing or reversing the
    // trip clears them, but comparing paths keeps the same objectives.
    plan.actions=actions;
    plan.bookmark=undefined;
    const {graph,from,to,phase,via}=plan;
    let result=directions(graph,from,to,phase,via);
    if(!phase&&world==='mikage'&&from&&to&&!result.legs.length){
      const later=directions(graph,from,to,'modified',via);
      if(later.legs.length){result=later;result.later=true;}
    }
    plan.main=result;
    plan.shortest=shortest&&!!result.alternative&&!result.alternative.special;
    plan.instructions=itinerary();
  };
  plan.reset=()=>{
    plan.from=plan.to=plan.phase='';
    plan.via=[];
    plan.calculate();
    publish({clearInstructions:true});
  };
  return plan;
}

function panel(shell,plan,onEdit){
  const launcher=document.createElement('button');
  launcher.type='button';
  launcher.className='dir-launch';
  launcher.setAttribute('data-atlas-keep-selection','');
  launcher.setAttribute('aria-controls','atlas-selection');
  launcher.innerHTML='<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="5" cy="18" r="2.5"/><path d="M8 18h9a3 3 0 0 0 0-6H7a3 3 0 0 1 0-6h13m-4-4 4 4-4 4"/></svg>Directions';
  const box=document.createElement('div');
  box.className='directions';
  box.innerHTML='<div class="dir-fields">'+fields.map((field,i)=>
      '<div class="dir-row"><label for="dir-'+field+'">'+(i?'To':'From')+'</label>'+
      '<div class="dir-input"><input id="dir-'+field+'" autocomplete="off" type="search" name="'+field+'" data-end="'+field+'" placeholder="'+(i?'e.g. Mikage Hospital…':'e.g. St. Hermelin High…')+'">'+
      '<button class="dir-remove" type="button" aria-label="Clear '+(i?'destination':'starting point')+'" data-tip="Clear '+(i?'destination':'starting point')+'">'+
      '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="1.8"><path d="M4 4l8 8m0-8-8 8"/></svg></button></div></div>').join('')+
    '<button type="button" class="dir-swap" data-tip="Swap start and destination" aria-label="Swap start and destination"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M7 21V4m-5 5 5-5 5 5m5-6v17m-5-5 5 5 5-5"/></svg></button></div>'+
    '<div class="dir-results" hidden></div>'+
    '<div class="dir-status" role="status"></div>'+
    '<div class="dir-tools"><label hidden>Roads <select aria-label="Mikage roads"><option value="">Automatic</option><option value="normal">Opening</option><option value="modified">After hospital</option></select></label>'+
    '<button type="button" class="dir-show" disabled hidden>Show on map</button>'+
    '<button type="button" class="dir-clear">Clear</button></div>';
  const results=box.querySelector('.dir-results'),status=box.querySelector('.dir-status');
  const inputs=[...box.querySelectorAll('input')],swap=box.querySelector('.dir-swap');
  const clear=box.querySelector('.dir-clear'),phase=box.querySelector('select');
  const show=box.querySelector('.dir-show');
  const card=directionCard(shell,plan,routeChoice,box,choose);
  function choose(shortest){
    close();
    plan.choose(shortest);
    draw();
  }
  show.onclick=()=>{
    close();
    plan.resume();
    if(document.activeElement===show)card.focusStep();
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
      input.value=(input.dataset.end==='from'?plan.startName:p?.name)||'';
      input.dataset.tip=p?input.value+' · '+p.label:'';
      input.disabled=!places;
    }
    show.hidden=!result.routes.length;
    clear.hidden=!from&&!to&&!plan.phase;
    swap.disabled=!from&&!to;
    const endpoints=complete&&from!==to&&plan.graph.ends[from]?.[0].length&&plan.graph.ends[to]?.[1].length;
    const mayUseRoads=endpoints&&(result.street||!result.legs.length);
    phase.parentElement.hidden=world!=='mikage'||(!plan.phase&&!mayUseRoads);
    phase.value=plan.phase;
    status.replaceChildren();
    card.update();
    if(!places){note('Loading places…');return;}
    const actions=shell.querySelector('.dir-pin');
    if(actions)showPinState(actions,plan);
    if(!complete){
      note(from?'Choose a destination.':to?'Choose a starting point.':'Search by name or select a pin on the map.');
      return;
    }
    if(result.message)note(result.message);
    if(result.legs.length){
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
    if(field!=='phase')plan.via=[];
    plan[field]=id;
    plan.calculate();draw();
    plan.show(0,true);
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
        if(next)next.focus({preventScroll:true});
        else if(plan.instructions)card.focusStep();
        else swap.focus({preventScroll:true});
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
  let pointerPending=false;
  shell.addEventListener('pointerdown',e=>{
    // WebKit can put focus on the sheet body before it dispatches the
    // suggestion's click. Keep that button mounted through the whole press.
    pointerPending=!results.hidden&&(!box.contains(e.target)||results.contains(e.target));
  },true);
  shell.addEventListener('pointercancel',()=>{pointerPending=false;},true);
  shell.addEventListener('click',e=>{
    pointerPending=false;
    if(!results.hidden&&!box.contains(e.target))close();
  },true);
  box.addEventListener('keydown',e=>{
    pointerPending=false;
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
    if(results.hidden||pointerPending||!e.relatedTarget||results.contains(e.relatedTarget))return;
    if(!box.contains(e.relatedTarget)||e.relatedTarget.matches('input'))close();
  });
  swap.onclick=()=>{
    onEdit();
    close();
    [plan.from,plan.to]=[plan.to,plan.from];
    plan.via.reverse();
    plan.calculate(plan.shortest&&!plan.main.alternative?.special);draw();plan.show(0,true);
  };
  clear.onclick=()=>{
    onEdit();
    plan.from=plan.to=plan.phase='';
    plan.via=[];
    close();plan.calculate();draw();plan.edit();inputs[0].focus();
  };
  phase.onchange=()=>change('phase',phase.value);
  let request=0;
  async function load(){
    const token=++request;
    await plan.load();
    if(!launcher.isConnected||token!==request)return false;
    if(plan.graph)return true;
    status.replaceChildren();
    note('Couldn’t load directions. Reopen to retry.');
    return false;
  }
  launcher.onclick=async()=>{
    close();
    if(plan.instructions)plan.resume();
    else plan.edit();
    if(!plan.graph&&!await load())return;
    draw();
    card.edit();
    const target=inputs.find(el=>!el.value)||inputs[0];
    if(!matchMedia('(max-width:48rem)').matches)target.focus();
  };
  function dismiss(){
    request++;
    // Atlas already reports the cleared selection. A close during history
    // navigation must leave the incoming walkthrough address intact.
    close();
    plan.reset();
    draw();
  }
  draw();
  async function follow(from,to,phase,hash,via=[]){
    if(!plan.graph)plan.edit();
    if(!await load()||location.hash!==hash)return;
    close();
    plan.from=plan.places.has(from)?from:'';
    plan.to=plan.places.has(to)?to:'';
    plan.via=via;
    plan.phase=plan.world==='mikage'&&['normal','modified'].includes(phase)?phase:'';
    plan.calculate(false,plan.graph.walks?.[hash.slice(1)]);
    draw();
    if(!plan.from||!plan.to){
      status.replaceChildren();
      note('This route has an unknown stop. Choose a replacement above.');
      plan.edit();
    }else plan.show(0,true);
  }
  return {launcher,change,follow,choose,dismiss,resume:plan.resume,
    canResume:()=>plan.bookmark?.open,
    setStepFit(fitted){show.disabled=fitted;},
    select(index,planning){
      // Remember only stops Atlas actually displayed. A pin can cover the
      // directions without losing the stop or reopening over that pin later.
      if(!planning&&plan.instructions?.steps[index])plan.bookmark={index,open:true};
      else if(plan.bookmark)plan.bookmark.open=false;
      if(index===undefined)close();
      card.select(index,planning);
    }};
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
  host.addEventListener('atlas-selection-change',({target,detail})=>{
    panels.get(target)?.select(detail.travelStep,detail.travelPlanning);
  },{signal});
  function render(shell){
    if(panels.has(shell))return panels.get(shell);
    const plan=plans.get(shell.dataset.world);
    const view=panel(shell,plan,onEdit);
    panels.set(shell,view);
    shell.querySelector('[data-atlas-sidebar-top]').after(view.launcher);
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
        view.change(field,id);
      };
      actions.append(b);
    }
    actions.append(message);target.prepend(actions);
    showPinState(actions,plan);
  }
  return {render,decoratePin,adapter(world,resume){
    // Only the exact trip we left for the guide can cross a map remount.
    // Atlas drops its subscriber on unmount. The plan holds no panel nodes.
    const previous=plans.get(world);
    if(resume&&previous?.bookmark)return previous.adapter;
    const plan=createPlan(world,signal);
    plan.adapter.onStepFit=(shell,fitted)=>panels.get(shell)?.setStepFit(fitted);
    plan.adapter.onClose=()=>{
      const shell=host.querySelector('.atlas-shell');
      if(shell?.dataset.world===world)panels.get(shell)?.dismiss();
    };
    plan.adapter.selectAlternative=()=>{
      const shell=host.querySelector('.atlas-shell');
      if(shell?.dataset.world===world)panels.get(shell)?.choose(!plan.shortest);
    };
    plans.set(world,plan);return plan.adapter;
  }};
}
