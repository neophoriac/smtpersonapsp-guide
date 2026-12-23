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

// One unit square in the puzzle model is 100 × 100 drawing units, with one
// cell of transparent margin on each side for the entrance and exit.
function illustration(stage,board){
  const node=document.createElementNS('http://www.w3.org/2000/svg','svg');
  node.setAttribute('viewBox','0 0 700 700');
  node.setAttribute('class','puzzle-board '+board.surface);
  node.setAttribute('aria-hidden','true');
  // The card can open before the renderer has projected its first frame.
  node.style.visibility='hidden';
  const light='panel-light-'+board.pin;
  node.innerHTML='<defs><radialGradient id="'+light+'"><stop stop-color="#ff9875"/><stop offset=".55" stop-color="#ef3545"/><stop offset="1" stop-color="#960c32"/></radialGradient></defs>'+
    board.tiles.map((tile,k)=>tile?
      '<g data-cell="'+k+'" transform="translate('+(150+k%5*100)+' '+(150+Math.floor(k/5)*100)+')">'+
      '<rect class="slab" x="-49" y="-49" width="98" height="98" rx="4"/>'+
      '<g class="light"><rect x="-47" y="-47" width="94" height="94" rx="3" fill="url(#'+light+')" stroke="#ff9883" stroke-width="3"/>'+
      '<g class="seal">'+seals[board.surface]+'</g></g></g>':'').join('')+
    '<g class="walker"><ellipse cy="31" rx="28" ry="8" fill="#100b21" opacity=".55"/><g class="sprite" shape-rendering="crispEdges"></g></g>';
  const cells=node.querySelectorAll('[data-cell]'),walker=node.querySelector('.walker'),sprite=node.querySelector('.sprite');
  let pose;
  stage.append(node);
  return {
    node,
    illuminate(mask){
      for(const cell of cells)cell.classList.toggle('lit',!!(mask&(1<<cell.dataset.cell)));
    },
    move(from,to,t,index){
      const blend=t*t*(3-2*t);
      const x=150+(from.x+(to.x-from.x)*blend)*100;
      const y=150+(from.y+(to.y-from.y)*blend)*100;
      const lift=Math.sin(t*Math.PI);
      const figure=playerFigure(to.direction.toLowerCase(),lift>.52?1+index%2:0);
      if(figure!==pose){sprite.innerHTML=figure;pose=figure;}
      walker.setAttribute('transform','translate('+x+' '+y+')');
      sprite.setAttribute('transform','translate(0 '+(-8-lift*5)+') scale(2.55)');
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
    show(index,playing){
      const done=index===last;
      const step=walk[done?last:index+1];
      const name=done?'Replay':playing?'Pause':'Play';
      if(name!==action){
        action=name;
        label(toggle,name.toLowerCase(),name+' solution',name);
      }
      const focused=document.activeElement;
      back.disabled=!index;
      next.disabled=done;
      restart.disabled=!index;
      if(focused?.disabled&&row.contains(focused))toggle.focus({preventScroll:true});
      bar.firstChild.setAttribute('aria-live',playing?'off':'polite');
      bar.firstChild.setAttribute('aria-atomic','true');
      if(previous===index)return;
      previous=index;
      const {direction,length,stride}=step;
      move.innerHTML=done?icon('done')+'Solved':icon('arrow',angle[direction])+direction+' '+length;
      number.textContent=done?'North exit':'Move '+step.move+' of '+walk[last].move;
      if(!done&&length>1){
        const dots=document.createElement('span');
        dots.className='puzzle-strides';
        dots.setAttribute('role','img');
        dots.setAttribute('aria-label',(stride-1)+' of '+length+' tiles crossed');
        for(let i=1;i<=length;i++){
          const dot=document.createElement('i');
          if(i<stride)dot.className='crossed';
          dots.append(dot);
        }
        move.append(dots);
      }
    }
  };
}

function mount(board,{stage,panel,travel,signal}){
  const walk=puzzleWalk(board);
  const art=illustration(stage,board);
  const ui=controls(panel,travel,walk);
  const player=puzzlePlayback(walk,{signal,move:art.move,show(index,playing){
    art.illuminate(walk[index].lights);
    ui.show(index,playing);
  }});
  ui.bind(player);
  let inView=false,ready=false;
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
    art.node.style.transform=transform;
    const readable=Math.min(w,h)>=56;
    art.node.style.visibility=readable?'visible':'hidden';
    // Do not play through a full-route overview or a camera flight.
    ready=settled&&readable;
    player.visible(ready&&inView);
  };
}

const overlays=new Map(boards.map(board=>[board.pin,{fit:board.fit,mount:context=>mount(board,context)}]));
export const puzzleOverlay=id=>overlays.get(id);
