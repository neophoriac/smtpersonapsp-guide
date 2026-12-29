import boards from './puzzle-boards.mjs';
import {playerFigure} from './direction-player.mjs';
import {puzzleWalk} from './puzzle-walk.mjs';
import {puzzlePlayback} from './puzzle-playback.mjs';

const seals={
  stone:'<circle r="33"/><circle r="27" stroke-dasharray="2 5"/><path d="M0-23Q4-6 18-13Q10-2 23 0Q8 4 15 16Q2 8 0 23Q-4 8-16 16Q-9 4-23 0Q-8-3-16-16Q-4-8 0-23Z"/><circle r="8"/>',
  ice:[0,60,120].map(a=>'<path transform="rotate('+a+')" d="M0-33V33M-9-24L0-16L9-24M-9 24L0 16L9 24"/>').join('')
};
const icons={
  replay:'M3 11a9 9 0 1 1 2.6 7.4M3 4v7h7',
  back:'M5 5v14M19 5L9 12l10 7Z',
  play:'M6 4l13 8-13 8Z',
  pause:'M8 5v14m8-14v14',
  next:'M19 5v14M5 5l10 7-10 7Z',
  arrow:'M12 20V4m-7 7 7-7 7 7',
  done:'M4 13l5 5L20 6'
};
const angle={North:0,East:90,South:180,West:270};
function icon(name,rotation=0){
  return '<svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path transform="rotate('+rotation+' 12 12)" d="'+icons[name]+'"/></svg>';
}

// Match the original sine lift and change feet only above 52% of its height.
const liftFrames=Array.from({length:17},(_,i)=>({transform:'translateY('+(-5*Math.sin(i*Math.PI/16))+'px)'}));
const liftAt=Math.asin(.52)/Math.PI;
const poseFrames=opacity=>[0,liftAt,1-liftAt,1].map((offset,i)=>({
  offset,opacity:i===1?opacity:1-opacity,easing:'steps(1,end)'
}));
const standingFrames=poseFrames(0),walkingFrames=poseFrames(1);

// One unit square in the puzzle model is 100 × 100 drawing units, with one
// cell of transparent margin on each side for the entrance and exit.
function illustration(stage,board){
  const node=document.createElement('div');
  node.setAttribute('class','puzzle-board '+board.surface);
  node.setAttribute('aria-hidden','true');
  // Hide the whole layer until its first projection. Changing inherited
  // visibility would restyle every tile and both poses on that frame.
  node.style.opacity='0';
  const light='panel-light-'+board.pin;
  // Only install a seal when the walker approaches its tile. A detached
  // template keeps the opening layout independent of the symbol complexity.
  const lamp=document.createElementNS('http://www.w3.org/2000/svg','g');
  lamp.setAttribute('class','light');
  lamp.innerHTML='<rect x="-47" y="-47" width="94" height="94" rx="3" fill="url(#'+light+')" stroke="#ff9883" stroke-width="3"/>'+
    '<g class="seal">'+seals[board.surface]+'</g>';
  node.innerHTML='<svg viewBox="0 0 700 700"><defs><radialGradient id="'+light+'"><stop stop-color="#ff9875"/><stop offset=".55" stop-color="#ef3545"/><stop offset="1" stop-color="#960c32"/></radialGradient></defs>'+
    board.tiles.map((tile,k)=>tile?
      '<g data-cell="'+k+'" transform="translate('+(150+k%5*100)+' '+(150+Math.floor(k/5)*100)+')">'+
      '<rect class="slab" x="-49" y="-49" width="98" height="98" rx="4"/></g>':'').join('')+
    '</svg><div class="walker"><svg viewBox="-50 -60 100 120"><ellipse cy="31" rx="28" ry="8" fill="#100b21" opacity=".55"/></svg>'+
    '<div class="sprite"></div></div>';
  const cells=Array.from(node.querySelectorAll('[data-cell]'),cell=>[cell,1<<cell.dataset.cell]);
  const walker=node.querySelector('.walker'),sprite=node.querySelector('.sprite');
  // Keep the vector artwork at its original scale. Reuse the poses across
  // strides, even when the solution turns around and revisits a square.
  const poses=new Map();
  function pose(direction,foot){
    const key=direction+foot;
    if(!poses.has(key)){
      const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
      svg.setAttribute('viewBox','-50 -60 100 120');
      svg.innerHTML='<g transform="translate(0 -8) scale(2.55)" shape-rendering="crispEdges">'+
        playerFigure(direction.toLowerCase(),foot)+'</g>';
      poses.set(key,svg);
    }
    return poses.get(key);
  }
  const position=step=>'translate('+(100+step.x*100)+'px,'+(90+step.y*100)+'px)';
  let lights=0;
  stage.append(node);
  return {
    node,
    place(step,next){
      const changed=lights^step.lights;
      // Prepare one move ahead so the lamp starts transparent and keeps
      // its original fade on landing, including after a manual step.
      const needed=step.lights|(next?.lights??0);
      for(const [cell,bit] of cells){
        if((needed&bit)&&cell.childElementCount===1)cell.append(lamp.cloneNode(true));
        if(changed&bit)cell.classList.toggle('lit',!!(step.lights&bit));
      }
      lights=step.lights;
      walker.style.transform=position(step);
      const standing=pose((next||step).direction,0);
      if(sprite.firstChild!==standing)sprite.replaceChildren(standing);
    },
    stride(from,to,index,timing,reduced){
      // The board follows the camera. The walker moves in board coordinates
      // and the feet lift independently of the shadow.
      const start=position(from),end=reduced?start:position(to);
      const travel=walker.animate({transform:[start,end]},
        {...timing,easing:'cubic-bezier(.333333,0,.666667,1)'});
      if(reduced)return [travel];
      const foot=pose(to.direction,1+index%2);
      if(sprite.lastChild!==foot){
        if(sprite.lastChild!==sprite.firstChild)sprite.lastChild.remove();
        sprite.append(foot);
      }
      return [travel,sprite.animate(liftFrames,timing),
        sprite.firstChild.animate(standingFrames,timing),foot.animate(walkingFrames,timing)];
    }
  };
}

function controls(panel,travel,walk){
  const bar=document.createElement('section');
  bar.className='puzzle-controls';
  bar.setAttribute('aria-label','Tile puzzle solution');
  bar.setAttribute('data-atlas-sheet-controls','');
  bar.setAttribute('data-atlas-keep-selection','');
  bar.innerHTML='<div class="puzzle-readout"><strong></strong><span></span></div><div class="puzzle-buttons"></div>';
  const move=bar.querySelector('strong'),number=bar.querySelector('span'),row=bar.lastChild;
  // Keep the card structure stable during playback. Rebuilding the readout
  // makes Atlas remeasure the glass controls for every direction change.
  move.innerHTML=icon('arrow');
  const arrow=move.querySelector('path');
  const instruction=document.createTextNode(''),counter=document.createTextNode('');
  const dots=document.createElement('span');
  dots.className='puzzle-strides';
  dots.setAttribute('role','img');
  const longest=Math.max(...walk.slice(1).map(step=>step.length));
  for(let i=0;i<longest;i++)dots.append(document.createElement('i'));
  move.append(instruction,dots);
  number.append(counter);
  bar.firstChild.setAttribute('aria-atomic','true');
  function label(button,name,title,text=''){
    button.title=title;
    button.setAttribute('aria-label',title);
    button.innerHTML=icon(name)+text;
  }
  function button(name,title){
    const b=document.createElement('button');
    b.type='button';
    if(title)label(b,name,title);
    row.append(b);
    return b;
  }
  const restart=button('replay','Reset to the first square'),back=button('back','Step back one tile');
  const toggle=button(),next=button('next','Step forward one tile');
  toggle.className='puzzle-toggle';
  if(travel)panel.querySelector('.atlas-current-step').after(bar);
  else panel.querySelector('#atlas-selection-body').prepend(bar);
  const last=walk.length-1;
  let previous,action;
  return {
    bar,
    bind(player){
      restart.onclick=player.reset;
      back.onclick=()=>player.step(-1);
      next.onclick=()=>player.step(1);
      toggle.onclick=player.toggle;
    },
    show(index,playing,midStride=false){
      const done=index===last;
      const step=walk[done?last:index+1];
      const name=done?'Replay':playing?'Pause':'Play';
      if(name!==action){
        action=name;
        bar.firstChild.setAttribute('aria-live',playing?'off':'polite');
        label(toggle,name.toLowerCase(),name+' solution',name);
      }
      const focused=document.activeElement;
      const atStart=index===0;
      const atRest=atStart&&!playing&&!midStride;
      if(back.disabled!==atStart)back.disabled=atStart;
      if(next.disabled!==done)next.disabled=done;
      if(restart.disabled!==atRest)restart.disabled=atRest;
      if(focused?.disabled&&row.contains(focused))toggle.focus({preventScroll:true});
      if(previous===index)return;
      previous=index;
      const {direction,length,stride}=step;
      arrow.setAttribute('d',done?icons.done:icons.arrow);
      arrow.setAttribute('transform','rotate('+(done?0:angle[direction])+' 12 12)');
      instruction.data=done?'Solved':direction+' '+length;
      counter.data=done?'North exit':'Move '+step.move+' of '+walk[last].move;
      // Atlas watches [hidden] for panel changes. Updating progress inside
      // this fixed row shouldn't make it remeasure every glass control.
      const showDots=!done&&length>1;
      dots.classList.toggle('is-empty',!showDots);
      if(showDots){
        dots.setAttribute('aria-label',(stride-1)+' of '+length+' tiles crossed');
        for(let i=0;i<dots.children.length;i++){
          dots.children[i].classList.toggle('unused',i>=length);
          dots.children[i].classList.toggle('crossed',i<stride-1);
        }
      }
    }
  };
}

function mount(board,{stage,panel,travel,signal}){
  const walk=puzzleWalk(board);
  const art=illustration(stage,board);
  const ui=controls(panel,travel,walk);
  const player=puzzlePlayback(walk,{signal,place:art.place,stride:art.stride,show:ui.show});
  ui.bind(player);
  let inView=false,ready=false,lastTransform,visible=false;
  const observer=new IntersectionObserver(([entry])=>{
    inView=entry.isIntersecting;
    player.visible(ready&&inView);
  });
  observer.observe(art.node);
  signal.addEventListener('abort',()=>{
    observer.disconnect();
    art.node.remove();
    ui.bar.remove();
  },{once:true});
  return (a,b,settled)=>{
    const w=b.x-a.x,h=b.y-a.y;
    const transform='translate('+a.x+'px,'+a.y+'px) scale('+w/700+','+h/700+')';
    if(transform!==lastTransform){
      art.node.style.transform=transform;
      lastTransform=transform;
    }
    const readable=Math.min(w,h)>=56;
    if(readable!==visible){
      art.node.style.opacity=readable?'':'0';
      visible=readable;
    }
    // Do not play through a full-route overview or a camera flight.
    ready=settled&&readable;
    player.visible(ready&&inView);
  };
}

const overlays=new Map(boards.map(board=>[board.pin,{fit:board.fit,mount:context=>mount(board,context)}]));
export const puzzleOverlay=id=>overlays.get(id);
