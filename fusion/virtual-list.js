/** A scroll window over borrowed records. Owns mounted rows, measured heights,
 * its spacer and observers; selection, searching and record identity stay with
 * the caller. Rows keep their natural height, including wrapped/enlarged text.
 * Explicit reveals show the whole row when possible and its start otherwise.
 * Resize, column changes and measurements follow DOM focus whose start was in
 * view, keeping it where it sat in the pane; one that was whole stays whole
 * while it fits. A keyboard selection counts as whole until the reader scrolls.
 * Without focus, measurements preserve only the ordinary scroll anchor.
 * Construction is inert until called by a mounted browser surface.
 */
export function createWindowedList({ list, scroller = list, signal, renderRow, estimateHeight = () => 64, columns = () => 1, overscan = 3 }) {
  const document = list.ownerDocument, window = document.defaultView;
  const lifetime = new AbortController();
  let items = [], heights = [], offsets = [0], mounted = new Map();
  let frame, disposed = false, rebuild = false, remeasured = false, reset = false, columnCount = 1;
  // `placed`: the scroll position focusIndex chose for its control. While it
  // stands, the reader has not scrolled, so the selection must end up whole.
  let resized = false, lastFocus, placed;
  const spacer = document.createElement('li');
  spacer.setAttribute('role', 'presentation'); spacer.setAttribute('aria-hidden', 'true');
  spacer.dataset.virtualSpacer = '';
  spacer.style.cssText = 'pointer-events:none;visibility:hidden;padding:0;margin:0;min-height:0;border:0;';
  const originalPosition = list.style.position;
  list.style.position = 'relative';
  spacer.style.gridColumn = '1 / -1';

  const estimate = () => Math.max(24, Number(estimateHeight()) || 64);
  const paneHeight = () => scroller.clientHeight || estimate() * 6;
  function changeColumns(count) {
    columnCount = count;
    heights = new Array(items.length);
    // Size mounted cells together before reading their new heights. Otherwise
    // a tall offscreen cell temporarily falls back to the estimate and the
    // next observer delivery adds the difference to scrollTop.
    for (const row of mounted.values()) row.style.width = `${100 / columnCount}%`;
    for (const [index, row] of mounted) {
      const height = row.getBoundingClientRect().height;
      if (height > 0) heights[index] = height;
    }
    rebuild = true;
    remeasured = false;
  }
  function refreshOffsets() {
    offsets = new Array(items.length + 1); offsets[0] = 0;
    let top = 0;
    const defaultHeight = estimate();
    for (let start = 0; start < items.length; start += columnCount) {
      const end = Math.min(items.length, start + columnCount);
      // Estimates reserve space only until a cell has a real measurement.
      // A measured short row must be allowed to shrink below that estimate.
      let height = 0;
      for (let index = start; index < end; index++) { offsets[index] = top; height = Math.max(height, heights[index] ?? defaultHeight); }
      top += height; offsets[end] = top;
    }
    spacer.style.height = `${offsets.at(-1)}px`;
    rebuild = false;
  }
  function indexAt(position) {
    let low = 0, high = items.length;
    while (low < high) {
      const middle = (low + high) >>> 1;
      if (offsets[middle + 1] <= position) low = middle + 1; else high = middle;
    }
    return low;
  }
  const listOffset = () => scroller === list ? 0
    : list.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;
  // Measurements replace estimates as rows mount. Keep the first row that
  // starts at or below the scroll position in place, so rows measured above it
  // (an upward scroll, or overscan around a revealed row) cannot move it away.
  function scrollAnchor() {
    const scrollTop = scroller.scrollTop, position = scrollTop - listOffset();
    if (position <= 0 || !items.length) return;
    let index = indexAt(position);
    if (offsets[index] < position) index = Math.min(items.length, (Math.floor(index / columnCount) + 1) * columnCount);
    // Keep the position read before the spacer changes: a shorter extent can
    // clamp the live scrollTop before the anchor is applied.
    return index < items.length ? { index, offset: offsets[index], scrollTop } : undefined;
  }
  function schedule() {
    if (!disposed && frame === undefined) frame = window.requestAnimationFrame(() => render());
  }
  const resize = new window.ResizeObserver(entries => {
    if (disposed) return;
    let changed = false;
    for (const entry of entries) {
      const index = Number(entry.target.dataset.virtualIndex);
      if (mounted.get(index) !== entry.target) continue;
      const height = entry.borderBoxSize?.[0]?.blockSize ?? entry.target.getBoundingClientRect().height;
      if (height > 0 && (heights[index] === undefined || Math.abs(height - heights[index]) > .5)) { heights[index] = height; changed = true; }
    }
    if (changed) { rebuild = true; remeasured = true; schedule(); }
  });
  const viewportResize = new window.ResizeObserver(() => {
    if (disposed) return;
    resized = true;
    schedule();
  });

  // Use the previous layout with the current scroll position. A host refresh
  // can run after text wraps but before ResizeObserver reports the new sizes.
  function focusWasVisible(target) {
    if (!lastFocus || lastFocus.target !== target) return false;
    const start = lastFocus.top - scroller.scrollTop;
    return start >= -1 && start < lastFocus.pane;
  }
  function measureFocus(target, row, listTop) {
    const index = Number(row.dataset.virtualIndex);
    let top = listTop + offsets[index];
    const box = target.getBoundingClientRect();
    if (target !== row && box.height) {
      // The row may still have its previous transform. Only the distance
      // within it carries over to the newly computed slot.
      top += box.top - row.getBoundingClientRect().top;
    }
    const height = box.height || heights[index] || estimate();
    return { target, top, bottom: top + height, pane: paneHeight() };
  }

  function render(reveal) {
    // setItems/revealIndex can render synchronously while a scroll frame is
    // queued. Retire that request before clearing its only owned handle.
    if (frame !== undefined) window.cancelAnimationFrame(frame);
    frame = undefined;
    if (disposed) return;
    const active = document.activeElement;
    const focused = active?.closest?.('[data-virtual-index]');
    const focusedIndex = focused?.parentElement === list ? Number(focused.dataset.virtualIndex) : undefined;
    const nextColumns = Math.max(1, Math.floor(Number(columns()) || 1));
    const regroup = nextColumns !== columnCount;
    const reflow = resized || remeasured || regroup;
    if (placed && (placed.target !== active || Math.abs(scroller.scrollTop - placed.scrollTop) >= 1)) placed = undefined;
    const follow = reflow && reveal === undefined && focusWasVisible(active);
    // Where the control sat in the pane, read before any anchor shift below.
    // A selection placed by an estimate is still meant to be whole once its
    // real height is known.
    const sat = follow ? { start: lastFocus.top - scroller.scrollTop,
      whole: Boolean(placed) || lastFocus.bottom - scroller.scrollTop <= lastFocus.pane + 1 } : undefined;
    resized = false;
    if (regroup) changeColumns(nextColumns);
    if (rebuild) {
      // Only height measurements keep the anchor. New records and column
      // changes have no comparable earlier offsets.
      const anchor = remeasured && !reset ? scrollAnchor() : undefined;
      refreshOffsets();
      const shift = anchor ? offsets[anchor.index] - anchor.offset : 0;
      if (Math.abs(shift) >= .5) scroller.scrollTop = anchor.scrollTop + shift;
    }
    remeasured = false;
    if (reset) { scroller.scrollTop = 0; reset = false; }
    const listTop = listOffset();
    if (focusedIndex === undefined) lastFocus = undefined;
    else if (reflow || lastFocus?.target !== active) {
      lastFocus = measureFocus(active, focused, listTop);
      if (follow) {
        scroller.scrollTop = scrollToKeep(lastFocus, sat);
        if (placed) placed.scrollTop = scroller.scrollTop;
      }
    }
    if (reveal !== undefined) {
      const end = Math.min(items.length, (Math.floor(reveal / columnCount) + 1) * columnCount);
      scroller.scrollTop = scrollForBox(listTop + offsets[reveal], listTop + offsets[end]);
    }
    const top = Math.max(0, scroller.scrollTop - listTop);
    const height = paneHeight();
    const start = Math.max(0, Math.floor(indexAt(top) / columnCount) * columnCount - overscan * columnCount);
    const end = Math.min(items.length, (Math.floor(indexAt(top + height) / columnCount) + 1 + overscan) * columnCount);
    const wanted = new Set(Array.from({ length: Math.max(0, end - start) }, (_, index) => start + index));
    if (focusedIndex !== undefined) wanted.add(focusedIndex);
    for (const [index, row] of mounted) if (!wanted.has(index)) { resize.unobserve(row); row.remove(); mounted.delete(index); }
    if (spacer.parentElement !== list) list.prepend(spacer);
    for (const index of [...wanted].sort((left, right) => left - right)) {
      if (index < 0 || index >= items.length) continue;
      let row = mounted.get(index);
      if (!row) {
        row = renderRow(items[index], index);
        if (disposed) return;
        if (!row) continue;
        row.dataset.virtualIndex = index;
        row.setAttribute('aria-posinset', String(index + 1)); row.setAttribute('aria-setsize', String(items.length));
        row.style.position = 'absolute'; row.style.insetInlineStart = '0'; row.style.top = '0';
        row.style.width = `${100 / columnCount}%`;
        row.style.margin = '0'; row.style.boxSizing = 'border-box';
        const following = [...mounted].filter(([other]) => other > index).sort(([left], [right]) => left - right)[0]?.[1];
        mounted.set(index, row); list.insertBefore(row, following ?? null); resize.observe(row);
      }
      row.style.transform = `translate(${index % columnCount * 100}%, ${offsets[index]}px)`;
    }
  }
  function setItems(next, { resetScroll = false } = {}) {
    if (disposed) return;
    lastFocus = placed = undefined;
    items = next; heights = new Array(items.length); rebuild = true; remeasured = false; reset ||= resetScroll;
    for (const row of mounted.values()) { resize.unobserve(row); row.remove(); }
    mounted.clear();
    render();
  }
  function scrollForBox(top, bottom) {
    const height = paneHeight();
    if (bottom - top > height || top < scroller.scrollTop) return top;
    return Math.max(scroller.scrollTop, bottom - height);
  }
  // Follow focus without undoing the reader's own scrolling: keep the control
  // where it sat in the pane. One that was whole stays whole while it fits and
  // shows its start once it no longer does. If a smaller pane would hide the
  // start of a partly visible control, the nearest edge comes into view.
  function scrollToKeep({ top, bottom }, { start, whole }) {
    const pane = paneHeight(), height = bottom - top;
    if (whole) return height > pane ? top : Math.min(top, Math.max(bottom - pane, top - start));
    if (start < pane) return top - start;
    return height > pane ? top : bottom - pane;
  }
  function revealIndex(index) {
    if (disposed || !items.length) return false;
    index = Math.max(0, Math.min(items.length - 1, index));
    render(index);
    return mounted.get(index);
  }
  function focusIndex(index, selector = 'button, a, input, [tabindex]') {
    const row = revealIndex(index);
    if (!row) return false;
    const target = row.matches(selector) ? row : row.querySelector(selector);
    target?.focus({ preventScroll: true });
    if (target && document.activeElement === target) placed = { target, scrollTop: scroller.scrollTop };
    return Boolean(target);
  }
  function destroy() {
    if (disposed) return;
    disposed = true; lifetime.abort(); signal?.removeEventListener('abort', destroy);
    if (frame !== undefined) window.cancelAnimationFrame(frame);
    resize.disconnect(); viewportResize.disconnect();
    for (const row of mounted.values()) row.remove();
    spacer.remove(); list.style.position = originalPosition;
    mounted.clear(); items = heights = []; offsets = [0]; lastFocus = placed = undefined;
  }
  try {
    if (signal?.aborted) destroy();
    else {
      list.replaceChildren(spacer);
      scroller.addEventListener('scroll', schedule, { passive: true, signal: lifetime.signal });
      list.addEventListener('focusin', event => {
        const row = event.target.closest('[data-virtual-index]');
        if (row?.parentElement === list) lastFocus = measureFocus(event.target, row, listOffset());
      }, { signal: lifetime.signal });
      // render() drops focus state once focus has really moved. Leaving the
      // browser window also fires focusout, but the control keeps focus.
      list.addEventListener('focusout', schedule, { signal: lifetime.signal });
      signal?.addEventListener('abort', destroy, { once: true });
      viewportResize.observe(scroller);
    }
  } catch (error) { destroy(); throw error; }
  return { setItems, refresh: schedule, revealIndex, focusIndex, destroy };
}
