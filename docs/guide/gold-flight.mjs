import {target, locateAdaptive, flightTiming, travelClocks, headingAt, push,
  flightTime, startle, touchesButterfly} from './gold-motion.mjs';

const flight = flightTiming(1.5);
const folder = new URL('../assets/gold-butterfly/', import.meta.url);

// Loaded only just before the visit. Keep the decoded sheets alive through
// the two slow wing openings, then release them together, even on cancellation.
export async function prepareGold(signal) {
  const images = [];
  signal.addEventListener('abort', () => {
    for (const image of images) image?.close?.();
    images.length = 0;
  }, {once:true});
  async function get(name) {
    const response = await fetch(new URL(name, folder), {signal});
    if (!response.ok) throw Error('Missing butterfly asset');
    return response;
  }
  async function sheet(i) {
    const response = await get('wings-' + i + '.webp');
    const blob = await response.blob();
    let image;
    if (typeof createImageBitmap === 'function') {
      try { image = await createImageBitmap(blob); } catch { /* Use the image decoder below. */ }
    }
    if (!image) {
      image = new Image();
      image.src = URL.createObjectURL(blob);
      try { await image.decode(); } finally { URL.revokeObjectURL(image.src); }
    }
    if (signal.aborted) image.close?.();
    else images[i] = image;
  }
  const [{frames, sheets}, heading] = await Promise.all(
    ['motion.json', 'heading.json'].map(async name => (await get(name)).json()));
  await Promise.all(Array.from({length:sheets}, (_, i) => sheet(i)));
  return {frames, images, heading};
}

function landingSpot() {
  for (const dock of document.querySelectorAll('.sidebar-dock')) {
    const anchor = target(dock, innerWidth, innerHeight);
    if (anchor) return {dock, anchor};
  }
}

// A full-screen tool can hide the sidebar. Leave the visit pending until
// there's a real grip or menu button to land on.
export function playGold({frames, images, heading}, signal, finish) {
  const spot = landingSpot();
  if (!spot) return null;
  const stage = document.createElement('div');
  stage.className = 'guide-gold';
  const hide=document.createElement('button');
  hide.className='hide-flight';
  hide.type='button';
  hide.textContent='Hide butterfly';
  hide.addEventListener('click',finish,{signal});
  document.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&!event.defaultPrevented)finish();
  },{signal});
  const perch = document.createElement('div');
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 320;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw Error('Canvas unavailable');
  perch.append(canvas);
  perch.setAttribute('aria-hidden','true');
  stage.append(perch,hide);

  let anchor = spot.anchor, dock, relocation, rest, exit, lastTile;
  let time = 0, tick, previous, magnification;
  function takeOff() {
    if (!rest) return;
    exit = startle(frames, rest.index, time, flight.offset);
    rest = null;
  }
  function hover(event) {
    if (!rest || event.buttons || !['mouse','pen'].includes(event.pointerType)) return;
    if (touchesButterfly(ctx, rest.pose, event.clientX, event.clientY)) takeOff();
  }
  // The phone drawer can change state without changing the button's size.
  const menu = new MutationObserver(records => {
    if (records.some(r => r.oldValue !== r.target.getAttribute('aria-expanded'))) takeOff();
  });
  const measured = new WeakSet();
  const resize = new ResizeObserver(entries => {
    for (const {target} of entries) {
      if (measured.has(target)) takeOff();
      measured.add(target);
    }
  });
  function watch(side) {
    dock = side;
    menu.disconnect();
    resize.disconnect();
    const toggle = dock.querySelector('.sidebar-toggle');
    if (toggle) menu.observe(toggle, {attributes:true, attributeFilter:['aria-expanded'], attributeOldValue:true});
    resize.observe(dock);
    for (const el of dock.querySelectorAll('.sidebar-panel, .sidebar-resize')) resize.observe(el);
  }
  // Follow a moving grip on approach. After landing, launch from that
  // exact spot even if the drawer slides away before the next paint.
  function approach() {
    const next = landingSpot();
    if (!next) return;
    if (next.dock !== dock) watch(next.dock);
    const to = next.anchor;
    if ((relocation?.destination ?? anchor.bar) !== to.bar) {
      relocation = {from:anchor, destination:to.bar, start:time};
    }
    if (relocation) {
      const t = (time - relocation.start) / .38;
      if (t < 1) {
        const progress = t*t*(3-2*t);
        for (const key of ['x','y','bar','turn']) {
          to[key] = relocation.from[key] + (to[key] - relocation.from[key])*progress;
        }
      } else relocation = null;
    }
    anchor = to;
  }
  function draw(now) {
    if (previous != null) time += Math.min(100, now - previous)/1000;
    previous = now;
    const position = flightTime(time, exit);
    if (position >= flight.duration) return finish();
    const {wings, route} = travelClocks(position, flight);
    if (rest && !dock.isConnected) takeOff();
    if (!exit && route < push && (!rest || relocation)) approach();
    const index = Math.floor(wings*60 + 1e-6);
    const tile = frames[index];
    const [sheet,l,t,w,h,dx,dy,n,rise] = tile;
    const yaw = headingAt(route, heading);
    const pose = locateAdaptive(route, anchor, innerWidth, innerHeight, rise, yaw);
    pose.turn += yaw - headingAt(wings, heading);
    perch.style.transform = 'translate3d('+pose.x+'px,'+pose.y+'px,0) rotate('+pose.turn+'deg) scale('+pose.size/320+')';
    // Limit the glow surface on smaller screens without shrinking the wings.
    const pixels = pose.size*devicePixelRatio;
    const scale = pixels <= 60 ? 4 : pixels <= 125 ? 2 : 1;
    if (scale !== magnification) {
      magnification = scale;
      canvas.style.setProperty('--u', 1/scale+'px');
      canvas.style.transform = 'scale('+scale+')';
    }
    if (tile !== lastTile) {
      const ratio = 320/n;
      ctx.clearRect(0,0,320,320);
      ctx.drawImage(images[sheet],l,t,w,h,160+dx*ratio,160+dy*ratio,w*ratio,h*ratio);
      lastTile = tile;
    }
    rest = !exit && position >= flight.arrival && route < push ? {pose, index} : null;
    tick = requestAnimationFrame(draw);
  }
  function visible(active) {
    if (!active) {
      cancelAnimationFrame(tick);
      tick = previous = null;
    } else if (tick == null) tick = requestAnimationFrame(draw);
  }
  signal.addEventListener('abort', () => {
    visible(false);
    resize.disconnect();
    menu.disconnect();
    stage.remove();
  }, {once:true});
  document.addEventListener('pointermove', hover, {signal, passive:true, capture:true});
  watch(spot.dock);
  document.body.append(stage);
  visible(true);
  return visible;
}
