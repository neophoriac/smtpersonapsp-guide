// One selection owns the animations for its current stride. The travel
// animation is the clock for both the figure and the floor lights.
export function puzzlePlayback(steps,{signal,show,place,stride}){
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const last=steps.length-1;
  let index=0,available=false,playing=!reduced.matches;
  let animations;
  function cancel(){
    if(!animations)return;
    animations[0].onfinish=null;
    for(const animation of animations)animation.cancel();
    animations=undefined;
  }
  function display(){
    place(steps[index],steps[index+1]);
    show(index,playing);
  }
  function sync(){
    if(signal.aborted)return;
    if(!available||!playing||document.hidden){
      for(const animation of animations||[])animation.pause();
      return;
    }
    if(animations){
      for(const animation of animations)animation.play();
      return;
    }
    // The camera has settled. Keep the longer pause for changes of direction.
    const delay=!index?240:steps[index].move!==steps[index+1].move?610:190;
    animations=stride(steps[index],steps[index+1],index,{delay,duration:360,fill:'forwards'},reduced.matches);
    const travel=animations[0];
    travel.onfinish=()=>{
      if(animations?.[0]!==travel||signal.aborted||travel.playState!=='finished')return;
      cancel();
      index++;
      if(index===last)playing=false;
      display();
      sync();
    };
  }
  function seek(target,play){
    cancel();
    index=Math.max(0,Math.min(last,target));
    playing=play&&index!==last;
    display();
    sync();
  }
  reduced.addEventListener('change',()=>seek(index,false),{signal});
  document.addEventListener('visibilitychange',sync,{signal});
  signal.addEventListener('abort',cancel,{once:true});
  display();
  return {
    visible(value){
      if(available===value)return;
      available=value;
      sync();
    },
    toggle(){
      if(index===last)return seek(0,true);
      playing=!playing;
      show(index,playing,Boolean(animations));
      sync();
    },
    reset:()=>seek(0,false),
    step:delta=>seek(index+delta,false)
  };
}
