// A selection owns one reversible walk. Only the stride needs frame callbacks.
// Wait at corners so the next compass instruction is readable before moving.
export function puzzlePlayback(steps,{signal,show,move}){
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const last=steps.length-1;
  let index=0,elapsed=0,available=false,playing=!reduced.matches;
  let timer,frame,started;
  const walking=360;
  function delay(){
    return !index?1050:steps[index].move!==steps[index+1].move?610:190;
  }
  function stop(){
    if(started!==undefined)elapsed+=performance.now()-started;
    started=undefined;
    clearTimeout(timer);
    cancelAnimationFrame(frame);
  }
  function render(){
    show(index,playing);
    if(!elapsed)move(steps[index],steps[index+1]||steps[index],0,index);
  }
  function tick(){
    const time=elapsed+performance.now()-started;
    const t=Math.min(1,Math.max(0,(time-delay())/walking));
    if(t===1){
      index++;
      elapsed=0;
      started=undefined;
      if(index===last)playing=false;
      render();
      schedule();
    }else if(!reduced.matches){
      move(steps[index],steps[index+1],t,index);
      frame=requestAnimationFrame(tick);
    }else timer=setTimeout(tick,Math.ceil(delay()+walking-time));
  }
  function schedule(){
    if(signal.aborted||!available||!playing||document.hidden||started!==undefined)return;
    started=performance.now();
    timer=setTimeout(tick,Math.max(0,delay()+(reduced.matches?walking:0)-elapsed));
  }
  function seek(target,play){
    stop();
    index=Math.max(0,Math.min(last,target));
    elapsed=0;
    playing=play&&index!==last;
    render();
    schedule();
  }
  reduced.addEventListener('change',()=>seek(index,false),{signal});
  document.addEventListener('visibilitychange',()=>document.hidden?stop():schedule(),{signal});
  signal.addEventListener('abort',stop,{once:true});
  render();
  return {
    visible(value){
      if(available===value)return;
      available=value;
      if(value)schedule();else stop();
    },
    toggle(){
      if(index===last)return seek(0,true);
      playing=!playing;
      if(playing)schedule();else stop();
      render();
    },
    reset:()=>seek(0,false),
    step:delta=>seek(index+delta,false)
  };
}
