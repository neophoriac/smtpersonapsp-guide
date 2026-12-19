// Blender study C. Each tile is one frame at 60 fps, averaging 6.35 wingbeats/s.
const tile = 216;
const duration = 5000;

async function loadFlight(signal) {
  const image = new Image();
  image.src = new URL('../assets/butterfly-flutter.webp', import.meta.url);
  const [path] = await Promise.all([
    fetch(new URL('../assets/butterfly-flutter.json', import.meta.url), {signal}).then(r => r.json()),
    image.decode()
  ]);
  const columns = image.naturalWidth / tile;
  if (!Number.isInteger(columns) || columns * image.naturalHeight / tile !== path.length) {
    throw Error('Butterfly frames and path differ');
  }
  return {path, columns};
}

// Alternate sides on every pass. Three climbs give each arc a turn in
// both directions, with the original Blender flight first.
function animateFlight(sprite, {path, columns}, pass) {
  const size = Math.max(54, Math.min(92, innerWidth * .062)) * 1.28;
  const reverse = pass % 2 === 1;
  const arc = pass % 3;
  const start = path[0][1], end = path.at(-1)[1];
  const travel = path.map(([x, y, scale, rise]) => {
    // Reshape the recorded climb, preserving the small lifts on each wingbeat.
    const t = (start - y) / (start - end);
    if (arc === 1) y = .68 - .58 * t * (1.8 - .8 * t); // climb early
    if (arc === 2) y = .94 - .69 * t * (.24 + .76 * t); // climb late
    const s = size * scale / tile;
    return `translate3d(${100*(reverse ? 1-x : x)}vw, calc(${100*y}dvh + ${-rise*size}px), 0) scale(${reverse ? -s : s}, ${s})`;
  });
  const frames = path.map((_, i) => ({
    backgroundPosition: `${-tile*(i%columns)}px ${-tile*Math.floor(i/columns)}px`,
    easing: 'steps(1,end)'
  }));
  // Hold the final tile for its full frame. Only the flight path interpolates.
  travel.push(travel.at(-1));
  frames.push(frames.at(-1));
  const timing = {duration, fill:'both'};
  return [sprite.animate({transform:travel}, timing), sprite.animate(frames, timing)];
}

export function scheduleFlutter(lifetime) {
  const reduce = matchMedia('(prefers-reduced-motion: reduce), (forced-colors: active)');
  if (lifetime.aborted || reduce.matches) return;

  const controller = new AbortController();
  const {signal} = controller;
  let loading = false, flight, stage, animations;
  // Count wall time from navigation. Background timers can fire late, so also
  // check the deadline on return, even if the timer hasn't fired yet.
  let timer, nextAt = 60_000, pass = 0;
  function clearFlight() {
    for (const animation of animations ?? []) {
      animation.onfinish = null;
      animation.cancel();
    }
    stage?.remove();
    stage = animations = undefined;
  }
  function finish() {
    clearTimeout(timer);
    controller.abort();
    clearFlight();
  }
  function scheduleNext() {
    clearFlight();
    pass++;
    // Schedule from landing so time away never queues multiple flights.
    nextAt = performance.now() + (5 + 5 * Math.random()) * 60_000;
    update();
  }
  function update() {
    if (signal.aborted) return;
    clearTimeout(timer);
    const remaining = nextAt - performance.now();
    if (remaining > 0) {
      // Recheck even if a browser with a rounded clock wakes us a little early.
      timer = setTimeout(update, Math.ceil(remaining));
      return;
    }
    const visible = document.visibilityState === 'visible' && document.hasFocus();
    if (animations) {
      for (const animation of animations) {
        if (!visible && animation.playState === 'running') animation.pause();
        if (visible && animation.playState === 'paused') animation.play();
      }
      return;
    }
    if (!visible || loading) return;
    if (!flight) {
      loading = true;
      loadFlight(signal).then(data => {
        flight = data;
        loading = false;
        update(); // Focus may have changed during decoding.
      }).catch(finish);
      return;
    }
    stage = document.createElement('div');
    stage.className = 'guide-flutter';
    stage.setAttribute('aria-hidden', 'true');
    const sprite = document.createElement('div');
    stage.append(sprite);
    document.body.append(stage);
    animations = animateFlight(sprite, flight, pass);
    animations[0].onfinish = scheduleNext;
  }
  lifetime.addEventListener('abort', finish, {signal});
  reduce.addEventListener('change', finish, {signal});
  document.addEventListener('visibilitychange', update, {signal});
  window.addEventListener('focus', update, {signal});
  window.addEventListener('blur', update, {signal});
  window.addEventListener('pageshow', update, {signal});
  update();
}
