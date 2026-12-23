// Blender study C. Each tile is one frame at 60 fps, averaging 6.35 wingbeats/s.
const tile = 216;
const framesPerSecond = 60;
const maxFlightMs = 5000;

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
  return {path, columns, image};
}

// Alternate sides on every pass. Each of the three climbs runs both ways.
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const bearing = (a, b) => Math.atan2(a.y - b.y, b.x - a.x) * 180 / Math.PI;

export function purpleCrossing(path, width, height, arc) {
  const size = clamp(width * .062, 54, 92) * 1.28 * .9;
  const margin = Math.max(size * .68, width * .09);
  const distance = width + 2 * margin;
  // Keep the original frame rate. A shorter crossing uses a continuous
  // excerpt of the Blender flight at about 3.35 sprite widths per second.
  const count = clamp(Math.round(framesPerSecond * distance / (size * 3.35)), 120, path.length);
  const first = Math.round((path.length - count) * [.34, 0, .94][arc]);
  const start = path[first], end = path[first + count - 1];
  const middle = [.47, .36, .63][arc] * height;
  const climb = Math.min(height * .75, distance * .425) * [1, .81, .87][arc];
  const yStart = clamp(middle + climb / 2, climb + size * .45, height - size * .42);
  const bend = [0, .58, -.58][arc];
  const points = path.slice(first, first + count).map(([x, y, , rise], k) => {
    const t = (start[1] - y) / (start[1] - end[1]);
    const f = (x - start[0]) / (end[0] - start[0]);
    const u = t + bend * t * (1 - t);
    // Soften the steepest turns without changing the lift of each wingbeat.
    const py = yStart - climb * (u * .79 + f * .21);
    return {
      i:first + k, x:-margin + distance * (f * .83 + k / (count - 1) * .17),
      y:py, size, drawY:py - rise * size / .9
    };
  });
  // Compare the new heading with the original wide-screen path over roughly
  // two strokes. The little rolls and forward pushes stay in the artwork.
  const source = path.map(([x, y]) => ({x:x * 1.67, y}));
  return points.map((point, k) => {
    const lo = points[Math.max(0, k - 10)], hi = points[Math.min(count - 1, k + 10)];
    const ref = bearing(source[lo.i], source[hi.i]);
    return {...point, turn:(ref * .72 + 7.5 - bearing(lo, hi)) * .9};
  });
}

function animateFlight(sprite, {path, columns, image}, pass) {
  image.className='wing-sheet';
  image.alt='';
  image.width=image.naturalWidth;
  image.height=image.naturalHeight;
  sprite.append(image);
  // Hold the launch dimensions for this pass so mobile browser bars
  // appearing or disappearing cannot move the butterfly mid-stroke.
  const width = innerWidth;
  const route = purpleCrossing(path, width, innerHeight, pass % 3);
  const reverse = pass % 2 === 1;
  const travel = route.map(({x, drawY, size, turn}) => {
    const s = size / tile;
    return `translate3d(${reverse ? width-x : x}px, ${drawY}px, 0) scale(${reverse ? -s : s}, ${s}) rotate(${turn}deg)`;
  });
  const frames = route.map(({i}) => ({
    transform: `translate3d(${-tile*(i%columns)}px,${-tile*Math.floor(i/columns)}px,0)`,
    easing: 'steps(1,end)'
  }));
  // Hold the final tile for its full frame. Only the flight path interpolates.
  travel.push(travel.at(-1));
  frames.push(frames.at(-1));
  const timing = {duration:route.length * 1000 / framesPerSecond, fill:'both'};
  return [sprite.animate({transform:travel}, timing), image.animate(frames, timing)];
}

const foreground = () => document.visibilityState === 'visible' && document.hasFocus();

// Keep the deadline and the single visit across reloads in this tab. The
// guide still works with storage blocked, with one visit per document.
function scheduleGold(lifetime, purpleFlying) {
  const key = 'persona:gold-flight:' + new URL('../', import.meta.url).pathname;
  const read = () => { try { return sessionStorage.getItem(key); } catch { return null; } };
  const write = value => { try { sessionStorage.setItem(key, value); } catch { /* private browsing */ } };
  const saved = read();
  if (saved === 'seen') return () => false;
  const due = Number(saved) || Date.now() + 25 * 60_000;
  write(String(due));
  const controller = new AbortController();
  const {signal} = controller;
  let timer, loading, start, playback;
  function finish() {
    clearTimeout(timer);
    controller.abort();
    start = playback = null;
  }
  function update() {
    if (signal.aborted) return;
    clearTimeout(timer);
    if (playback) return playback(foreground());
    if (read() === 'seen') return finish(); // A different history entry ran it.
    const remaining = due - Date.now();
    if (remaining > 15_000) {
      timer = setTimeout(update, remaining - 15_000);
      return;
    }
    if (!foreground() || loading) return;
    if (!start) {
      loading = true;
      import('./gold-flight.mjs').then(async ({prepareGold, playGold}) => {
        if (signal.aborted) return;
        const data = await prepareGold(signal);
        if (signal.aborted) return;
        start = () => playGold(data, signal, finish);
        loading = false;
        update();
      }).catch(finish);
      return;
    }
    if (remaining > 0) {
      timer = setTimeout(update, remaining);
      return;
    }
    if (!purpleFlying()) playback = start();
    if (playback) {
      write('seen');
      start = null;
    } else timer = setTimeout(update, 1000);
  }
  lifetime.addEventListener('abort', finish, {signal});
  document.addEventListener('visibilitychange', update, {signal});
  for (const event of ['focus','blur','pageshow']) window.addEventListener(event, update, {signal});
  update();
  return () => !signal.aborted && (playback || (Date.now() >= due - maxFlightMs && Date.now() < due + 15_000));
}

export function scheduleFlutter(lifetime) {
  const reduce = matchMedia('(prefers-reduced-motion: reduce), (forced-colors: active)');
  if (lifetime.aborted || reduce.matches) return;

  const controller = new AbortController();
  const {signal} = controller;
  let loading = false, flight, stage, animations;
  const goldDue = scheduleGold(signal, () => !!animations);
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
    if (signal.aborted) return;
    // A missed download should neither skip a path nor cancel the gold visit.
    // Retry on the next ordinary interval, including after a network outage.
    if (stage) pass++;
    clearFlight();
    loading = false;
    // Schedule from now so time away never queues multiple flights.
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
    const visible = foreground();
    if (animations) {
      for (const animation of animations) {
        if (!visible && animation.playState === 'running') animation.pause();
        if (visible && animation.playState === 'paused') animation.play();
      }
      return;
    }
    if (!visible || loading) return;
    if (goldDue()) {
      timer = setTimeout(update, 1000);
      return;
    }
    if (!flight) {
      loading = true;
      loadFlight(signal).then(data => {
        flight = data;
        loading = false;
        update(); // Focus may have changed during decoding.
      }).catch(scheduleNext);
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
