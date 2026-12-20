// Time and progress are independent along each axis. A burst can lift the
// butterfly without turning the next few wingbeats into a downward dive.
const approachX = [[0,0],[.44,.106],[.79,.179],[1.38,.372],[1.78,.454],
  [2.26,.57],[2.83,.729],[3.22,.813],[3.61,.91],[3.92,.976],[4.12,.998],[4.2,1]];
const approachY = [[0,0],[.54,.249],[.94,.286],[1.32,.293],[1.87,.55],
  [2.28,.6],[2.65,.61],[3.23,.856],[3.72,.922],[3.98,.946],[4.2,1]];
const leaveX = [[9.963,0],[10.13,.027],[10.44,.139],[10.97,.518],
  [11.34,.631],[11.68,.855],[12,1]];
const leaveY = [[9.945,0],[10.02,.024],[10.31,.198],[10.62,.33],[10.9,.405],
  [11.35,.715],[11.7,.869],[12,1]];

function sample(keys,t){
  if(t<=keys[0][0])return keys[0][1];
  if(t>=keys.at(-1)[0])return keys.at(-1)[1];
  const slope=i=>(keys[i+1][1]-keys[i][1])/(keys[i+1][0]-keys[i][0]);
  const tangent=i=>i===0||i===keys.length-1 ? 0 : 2/(1/slope(i-1)+1/slope(i));
  const i=keys.findIndex(([s])=>s>t)-1;
  const [x,y]=keys[i], [u,v]=keys[i+1], f=(t-x)/(u-x);
  return y+(v-y)*f*f*(3-2*f)+(u-x)*f*(1-f)*((1-f)*tangent(i)-f*tangent(i+1));
}

export function target(dock,w,h){
  // The surface determines where the feet touch, never the wingspan.
  const span=Math.min(126,h*.26,Math.max(92,w*.085),Math.max(48,w*.158));
  const grip=dock.querySelector('.sidebar-resize')?.getBoundingClientRect();
  if(grip?.height>0 && grip.left>0 && grip.left<w){
    let x=grip.left+2.7;
    // At full spread the right wing reaches 42% of the span past the body.
    // On tight layouts perch a little farther onto the sidebar edge.
    const article=dock.closest('.reading')?.querySelector('#guide > article:not([hidden])');
    if(article){
      const textLeft=article.getBoundingClientRect().left+parseFloat(getComputedStyle(article).paddingLeft);
      if(textLeft>grip.left) x=Math.min(x,textLeft-span*.43-4);
    }
    return {x,y:grip.top+grip.height*.5,span,bar:0,turn:0};
  }
  const menu=dock.querySelector('.sidebar-toggle')?.getBoundingClientRect();
  if(menu?.width && menu.left>=0 && menu.right<w*.45){
    // Larger wings need more room at the left edge. Move the feet around
    // the rim and turn the body with them, leaving both tips in view.
    const turn=-38-28*Math.min(1,Math.max(0,(span-88)/38));
    const angle=(10-turn)*Math.PI/180;
    const radius=menu.width*.5+span*.06;
    return {x:menu.left+menu.width*.5+radius*Math.sin(angle),
      y:menu.top+menu.height*.5+radius*Math.cos(angle),span,bar:1,turn};
  }
  return null;
}

const settle=[[3.63,0],[4.18,1]];
const release=[[9.94,0],[10.32,1]];
export function locateAdaptive(time,anchor,w,h,rise,heading){
  const {x,y,span,bar=0}=anchor;
  const extent=span*1.43;
  const sx=sample(approachX,time), sy=sample(approachY,time);
  const ex=sample(leaveX,time), ey=sample(leaveY,time);
  // Start higher when the perch is high. A phone's height should never
  // turn a short crossing into a vertical climb at the menu.
  const run=w+extent*.64-x;
  const climb=Math.min(h*.83-y,run*.31);
  const brake=sample(settle,time);
  const approachTurn=(Math.atan2(climb,run)*180/Math.PI-15)*(1-brake);
  // Continue the flight past the left edge. Keep enough runway for the
  // launch beats even if the visible portion is only a single wingspan.
  const away=Math.max(x+extent*.72,span*4.8);
  const lift=Math.min(away*.48,y*.66);
  const launch=sample(release,time);
  const tilt=heading*Math.PI/180;
  const bearing=Math.atan2(Math.sin(tilt),Math.cos(tilt)*lift/away)*180/Math.PI;
  return {
    x:x+run*(1-sx)-away*(ex+bar*.6*(ey-ex)),
    y:y+climb*(1-sy+bar*.48*(sy-sx))-lift*ey-rise*span,
    size:extent,
    turn:approachTurn+anchor.turn*brake*(1-launch)+(bearing-heading)*launch
  };
}

// Retiming only. The path clock advances faster, while the original Blender
// frames play in order at 60 fps. Align their touchdown with the new arrival.
const land=4.2, end=12;
export const push=9.945;

export function flightTiming(multiplier){
  const arrival=land/multiplier;
  const offset=land-arrival;
  const duration=arrival+(push-land)+(end-push)/multiplier;
  return {arrival,offset,duration,multiplier};
}

// Use the original landing and launch speed during the last foot placement
// and leg push. Ease into the quicker travel across the rest of the scene.
function awayFromPerch(elapsed,length,extra){
  const settle=.22, ease=.21;
  const s=elapsed-settle;
  if(s<=0)return elapsed;
  const weighted=s<ease ? .5*s*s/ease : s-ease*.5;
  return elapsed+extra*weighted/(length-settle-ease*.5);
}

export function travelClocks(t,flight){
  const {arrival,offset,duration}=flight;
  const wings=Math.min(duration,t)+offset;
  let route=wings;
  if(wings<land)route=land-awayFromPerch(land-wings,arrival,offset);
  if(wings>push){
    const length=duration+offset-push;
    route=push+awayFromPerch(wings-push,length,end-push-length);
  }
  return {wings,route};
}

// Keep the original body turns at their original bends. Only the slow
// heading component moves with the path. The bob and roll follow the wings.
export function headingAt(clock,heading){
  const index=Math.max(0,Math.min(heading.length-1,clock*60));
  const i=Math.floor(index);
  return heading[i]+(heading[Math.min(i+1,heading.length-1)]-heading[i])*(index-i);
}

// The canvas is transparent to clicks. Test the actual unfiltered wing pixels
// only after a pointer moves into the small area around the resting pose.
export function touchesButterfly(ctx,pose,x,y){
  const u=(x-pose.x)*320/pose.size, v=(y-pose.y)*320/pose.size;
  if(u*u+v*v>160*160)return false;
  const angle=pose.turn*Math.PI/180;
  const c=Math.cos(angle),s=Math.sin(angle);
  const px=Math.floor(160+c*u+s*v);
  const py=Math.floor(160+c*v-s*u);
  return ctx.getImageData(px,py,1,1).data[3]>24;
}

// The same Blender performance is used for both slow openings. Match the
// current projected wingspan to the closing stroke before the feet push off.
// Frame bounds are in source pixels, before CSS zoom or rotation.
export function startle(frames,index,now,offset){
  const width=frame=>frames[frame][3]/frames[frame][7];
  const span=width(index);
  let nearest=570; // Start of the final fold, 9.5 seconds at 60 fps.
  for(let i=nearest+1;i<push*60;i++){
    if(Math.abs(width(i)-span)<Math.abs(width(nearest)-span))nearest=i;
  }
  const from=Math.max(now,nearest/60-offset);
  const launch=push-offset;
  const fold=Math.min(.18,launch-from);
  return {now,from,launch,fold};
}

export function flightTime(time,exit){
  if(!exit)return time;
  const elapsed=time-exit.now;
  if(elapsed>=exit.fold)return exit.launch+elapsed-exit.fold;
  return exit.from+(exit.launch-exit.from)*elapsed/exit.fold;
}
