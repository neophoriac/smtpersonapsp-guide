// Opt-in experiment. The wing roots and body share the thorax in the
// original 1254-square artwork. Keep the antennae on the body as it banks.
const pivot = '48.65% 51.04%';
const pieces = {
  left: '0 0, 52% 0, 50.2% 47.6%, 48.65% 51.04%, 44% 54%, 31% 70%, 0 74%',
  right: '65% 41%, 100% 38%, 100% 100%, 29% 100%, 39% 66%, 46% 55%, 48.65% 51.04%, 52% 49.8%',
  body: '34% 64%, 45% 53%, 47% 49%, 50.2% 47%, 52% 37%, 64% 42%, 53% 49.7%, 50% 53%, 46% 55.8%, 38% 66%'
};

// Cubic interpolation through alternating climbs, shallow dips and glides.
// Each point gives viewport x, y, bank angle and apparent size.
const path = [
  [-10,82,12,.78],[10,67,22,.95],[23,68,-9,.88],[36,49,26,1],
  [48,42,12,1.08],[61,46,-12,.94],[75,30,18,.84],[87,25,8,.8],[110,3,28,.62]
];
function pose(t) {
  const u=t*(path.length-1), i=Math.min(Math.floor(u),path.length-2), f=u-i;
  const a=path[Math.max(0,i-1)], b=path[i], c=path[i+1], d=path[Math.min(i+2,path.length-1)];
  return b.map((v,k)=>{
    const m=(c[k]-a[k])/2, n=(d[k]-v)/2;
    return v+f*(m+f*(3*(c[k]-v)-2*m-n+f*(2*(v-c[k])+m+n)));
  });
}

function keyframes(duration) {
  const travel=[], bank=[], left=[], right=[];
  const steps=Math.ceil(duration/12);
  const tau=Math.PI*2;
  for(let i=0;i<=steps;i++){
    const t=i/steps, s=t*duration/1000;
    const [x,y,roll,size]=pose(t);
    // Open the wings into a glide just after each crest. Keep the
    // wingbeat in real seconds, even on shorter phone flights.
    const wave=Math.cos((t-.18)*tau*2.4);
    const beat=tau*4.3*s+.68*Math.sin(7*s);
    const glide=Math.pow(Math.max(0,wave),4);
    const fold=7+(1-.88*glide)*(29-40*Math.cos(beat));
    const bob=(1-glide)*Math.sin(beat)*2.1;
    const heading=62+23*wave-6*Math.sin(5*s);
    travel.push(`translate3d(${x.toFixed(3)}vw,calc(${y.toFixed(3)}dvh + ${bob.toFixed(2)}px),0) scale(${size.toFixed(3)})`);
    bank.push(`rotateZ(${heading.toFixed(2)}deg) rotateX(-21deg) rotateY(${roll.toFixed(2)}deg)`);
    left.push(`rotateY(${fold.toFixed(2)}deg) rotateZ(-43deg)`);
    right.push(`rotateY(${(-fold).toFixed(2)}deg) rotateZ(-43deg)`);
  }
  return {travel,bank,left,right};
}

export async function previewFlight(guide, signal, autoplay) {
  const url = new URL('../assets/butterfly-favicon.png',import.meta.url);
  const image = new Image();
  image.src=url;
  try { await image.decode(); } catch { return; }
  if(signal.aborted) return;
  const reduce=matchMedia('(prefers-reduced-motion: reduce), (forced-colors: active)');
  const replay=document.createElement('button');
  replay.type='button';
  replay.id='flight-preview';
  replay.style.cssText='position:fixed;bottom:calc(1rem + env(safe-area-inset-bottom));right:calc(4.5rem + env(safe-area-inset-right));z-index:40;color:var(--plum);background:var(--nav);font:inherit;border:1px solid var(--edge);border-radius:.6rem;padding:.65rem .95rem;cursor:pointer';
  guide.append(replay);
  const stage=document.createElement('div');
  stage.id='butterfly-stage';
  stage.setAttribute('aria-hidden','true');
  stage.style.cssText='position:fixed;inset:0;pointer-events:none;overflow:clip;z-index:1000';
  const flyer=document.createElement('div');
  flyer.style.cssText='width:clamp(54px,6.2vw,92px);aspect-ratio:1;position:absolute;left:0;top:0;perspective:340px;translate:-50% -50%';
  stage.append(flyer);
  const rig=document.createElement('div');
  rig.style.cssText='position:absolute;inset:0;transform-style:preserve-3d;transform-origin:'+pivot;
  flyer.append(rig);
  const layers={};
  for(const [name,mask] of Object.entries(pieces)){
    const part=image.cloneNode();
    part.style.cssText=`position:absolute;inset:0;width:100%;height:100%;transform-origin:${pivot};clip-path:polygon(${mask});transform:rotateZ(-43deg)`;
    rig.append(part);
    layers[name]=part;
  }
  let running=[];
  function stop(){
    for(const animation of running) {
      animation.onfinish=null;
      animation.cancel();
    }
    running=[];
    stage.remove();
  }
  function play(){
    stop();
    if(document.hidden || signal.aborted) return;
    const light=document.documentElement.dataset.guideTheme==='light';
    flyer.style.filter=light?'drop-shadow(0 1px 5px #8143b961)':'brightness(1.85) saturate(1.16) drop-shadow(0 0 7px #c08affbc)';
    if(reduce.matches){
      flyer.style.transform='translate(88vw,20dvh)';
      rig.style.transform='rotateZ(43deg)';
      document.body.append(stage);
      replay.textContent='Hide butterfly';
      return;
    }
    const duration=Math.min(6200,Math.max(3900,innerWidth*3.9));
    const frames=keyframes(duration);
    document.body.append(stage);
    const animate=(node,transform)=>node.animate({transform},{duration,fill:'both'});
    running=[animate(flyer,frames.travel),animate(rig,frames.bank),
      animate(layers.left,frames.left),animate(layers.right,frames.right)];
    running[0].onfinish=stop;
  }
  function preference(){
    stop();
    replay.textContent=reduce.matches?'Show butterfly':'Replay flight';
  }
  preference();
  reduce.addEventListener('change',preference,{signal});
  replay.addEventListener('click',()=>reduce.matches && stage.isConnected?preference():play(),{signal});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)preference();},{signal});
  signal.addEventListener('abort',()=>{stop();replay.remove();},{once:true});
  if(autoplay && !reduce.matches)play();
}
