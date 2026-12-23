var AtlasSidebar = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // entries/sidebar.js
  var sidebar_exports = {};
  __export(sidebar_exports, {
    setupSidebar: () => setupSidebar
  });

  // gesture-math.js
  function verticalGestureVelocity(samples, now) {
    const recent = samples.filter((sample) => now - sample.time <= 100);
    if (recent.length < 2) return 0;
    const last = recent.at(-1);
    let first = last, direction = 0;
    for (let index = recent.length - 2; index >= 0; index--) {
      const sample = recent[index], movement = first.y - sample.y;
      if (Math.abs(movement) > 0.5) {
        if (direction && Math.sign(movement) !== direction) break;
        direction = Math.sign(movement);
      }
      first = sample;
    }
    const elapsed = last.time - first.time;
    return elapsed >= 8 ? Math.max(-3, Math.min(3, (last.y - first.y) / elapsed)) : 0;
  }
  function verticalReleaseTarget(offset, extent, velocity) {
    if (Math.abs(velocity) >= 0.45) return velocity > 0 ? "closed" : "open";
    return offset > extent / 2 ? "closed" : "open";
  }

  // sidebar-swipe.js
  var SidebarSwipe = class {
    #layout;
    #dock;
    #panel;
    #signal;
    #canSwipe;
    #isOpen;
    #onOpen;
    #onDismiss;
    #controller = new AbortController();
    #drag;
    #settling;
    #timer;
    #offset = 0;
    #generation = 0;
    #disposed = false;
    #suppressClickUntil = 0;
    #reduced = matchMedia("(prefers-reduced-motion: reduce)");
    constructor({ layout, dock, panel, signal, canSwipe, isOpen, onOpen, onDismiss }) {
      signal?.throwIfAborted();
      this.#layout = layout;
      this.#dock = dock;
      this.#panel = panel;
      this.#signal = signal;
      this.#canSwipe = canSwipe;
      this.#isOpen = isOpen;
      this.#onOpen = onOpen;
      this.#onDismiss = onDismiss;
      const options = { signal: this.#controller.signal };
      try {
        signal?.addEventListener("abort", this.destroy, { once: true, ...options });
        dock.addEventListener("pointerdown", this.#down, options);
        dock.addEventListener("pointermove", this.#move, options);
        for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) dock.addEventListener(type, this.#up, options);
        dock.addEventListener("click", this.#click, { capture: true, ...options });
        panel.addEventListener("transitionend", this.#transitionEnd, options);
        this.#reduced.addEventListener("change", this.#motionChange, options);
      } catch (error) {
        this.destroy();
        throw error;
      }
    }
    #active() {
      return !this.#disposed && !this.#signal?.aborted;
    }
    #eligible(target) {
      return target.closest(".atlas-top-title,.sidebar-toggle,.atlas-browse-brand") && (target.closest(".sidebar-toggle") || !target.closest('a,button,input,select,textarea,summary,label,[contenteditable="true"]'));
    }
    #readOffset() {
      const parts = getComputedStyle(this.#panel).translate.split(/\s+/);
      const y = parts.length > 1 ? parseFloat(parts[1]) : 0;
      return Number.isFinite(y) ? Math.max(0, -y) : 0;
    }
    #write(offset) {
      this.#offset = offset;
      this.#panel.style.translate = `0 ${-offset}px`;
    }
    #sample(y, time) {
      const samples = this.#drag.samples, last = samples.at(-1);
      if (time < last.time || y === last.y && time === last.time) return;
      samples.push({ y, time });
      if (samples.length > 20) samples.shift();
    }
    #dropCapture() {
      const drag = this.#drag;
      this.#drag = void 0;
      if (drag && this.#dock.hasPointerCapture(drag.id)) this.#dock.releasePointerCapture(drag.id);
      return drag;
    }
    #clearSettlement() {
      clearTimeout(this.#timer);
      this.#timer = void 0;
      this.#settling = void 0;
      this.#layout.removeAttribute("data-sidebar-swipe-settling");
    }
    #down = (event) => {
      if (!this.#active()) return;
      this.#suppressClickUntil = 0;
      if (this.#drag && this.#drag.id !== event.pointerId) {
        this.#finish(true);
        return;
      }
      if (!this.#canSwipe() || this.#drag || event.button !== 0 || event.isPrimary === false || !["touch", "pen"].includes(event.pointerType) || !this.#eligible(event.target)) return;
      const wasOpen = this.#isOpen();
      if (!wasOpen && this.#settling?.target !== "closed") return;
      const offset = this.#readOffset(), generation = ++this.#generation;
      this.#layout.setAttribute("data-sidebar-swiping", "");
      this.#write(offset);
      this.#clearSettlement();
      try {
        if (!wasOpen) this.#onOpen();
      } catch (error) {
        this.cancel();
        throw error;
      }
      if (!this.#active() || generation !== this.#generation || !this.#canSwipe()) return;
      this.#drag = {
        id: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        offset,
        wasOpen,
        extent: this.#panel.offsetHeight,
        moved: false,
        vertical: false,
        samples: [{ y: event.clientY, time: event.timeStamp }]
      };
    };
    #move = (event) => {
      if (!this.#active() || this.#drag?.id !== event.pointerId) return;
      if (!this.#canSwipe()) {
        this.cancel();
        return;
      }
      const drag = this.#drag, dx = event.clientX - drag.x, dy = event.clientY - drag.y;
      if (!drag.vertical && Math.max(Math.abs(dx), Math.abs(dy)) >= 8) {
        if (Math.abs(dy) < Math.abs(dx) * 1.25) {
          this.#finish(true);
          return;
        }
        drag.vertical = true;
      }
      if (Math.abs(dy) > 4) {
        drag.moved = true;
        if (event.type !== "pointerup" && !this.#dock.hasPointerCapture(drag.id)) this.#dock.setPointerCapture(drag.id);
      }
      if (Math.abs(dy) >= Math.abs(dx)) {
        this.#sample(event.clientY, event.timeStamp);
        this.#write(Math.max(0, Math.min(drag.extent, drag.offset - dy)));
      }
    };
    #up = (event) => {
      if (!this.#active() || this.#drag?.id !== event.pointerId) return;
      if (event.type === "lostpointercapture" && event.target !== this.#dock) return;
      if (event.type === "pointerup") {
        this.#move(event);
        if (this.#drag?.id !== event.pointerId) return;
      }
      this.#finish(event.type !== "pointerup", event.timeStamp);
    };
    #finish(cancelled, time) {
      const current = this.#drag;
      if (!current) return;
      const velocity = cancelled ? 0 : -verticalGestureVelocity(current.samples, time);
      this.#dropCapture();
      if (current.moved || !cancelled && !current.wasOpen) this.#suppressClickUntil = performance.now() + 500;
      if (!current.moved && !cancelled) {
        this.cancel();
        return;
      }
      const target = cancelled ? current.wasOpen ? "open" : "closed" : verticalReleaseTarget(this.#offset, current.extent, velocity);
      this.#settle(target);
    }
    #settle(target) {
      if (!this.#active()) return;
      const generation = ++this.#generation;
      this.#clearSettlement();
      this.#settling = { target, generation };
      this.#layout.setAttribute("data-sidebar-swipe-settling", "");
      this.#layout.removeAttribute("data-sidebar-swiping");
      try {
        if (target === "closed") this.#onDismiss();
        else if (!this.#isOpen()) this.#onOpen();
      } catch (error) {
        this.cancel();
        throw error;
      }
      if (!this.#active() || generation !== this.#generation) return;
      this.#write(target === "closed" ? this.#panel.offsetHeight : 0);
      if (this.#reduced.matches) {
        this.#complete();
        return;
      }
      const style = getComputedStyle(this.#panel);
      const properties = style.transitionProperty.split(",").map((value) => value.trim());
      const durations = style.transitionDuration.split(",").map((value) => parseFloat(value) * (value.trim().endsWith("ms") ? 1 : 1e3));
      const index = properties.findLastIndex((value) => value === "translate" || value === "all");
      const duration = index < 0 ? 0 : durations[index % durations.length];
      if (!duration) this.#complete();
      else this.#timer = setTimeout(() => {
        if (this.#settling?.generation === generation) this.#complete();
      }, duration + 50);
    }
    #complete() {
      if (!this.#active()) return;
      this.#resetPose();
    }
    #resetPose() {
      this.#layout.setAttribute("data-sidebar-swipe-reset", "");
      this.#clearSettlement();
      this.#layout.removeAttribute("data-sidebar-swiping");
      this.#panel.style.removeProperty("translate");
      this.#offset = 0;
      getComputedStyle(this.#panel).getPropertyValue("clip-path");
      this.#layout.removeAttribute("data-sidebar-swipe-reset");
    }
    #transitionEnd = (event) => {
      if (event.target === this.#panel && event.propertyName === "translate" && this.#settling) this.#complete();
    };
    #motionChange = () => {
      if (this.#reduced.matches && this.#settling) this.#complete();
    };
    #click = (event) => {
      if (event.detail && performance.now() < this.#suppressClickUntil) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    };
    /** A canonical state/mode or viewport handoff cancels transient input first. */
    cancel() {
      if (this.#disposed) return;
      ++this.#generation;
      this.#dropCapture();
      this.#resetPose();
    }
    destroy = () => {
      if (this.#disposed) return;
      this.cancel();
      this.#disposed = true;
      this.#controller.abort();
      this.#layout = this.#dock = this.#panel = this.#signal = void 0;
      this.#canSwipe = this.#isOpen = this.#onOpen = this.#onDismiss = void 0;
    };
  };

  // sidebar.js
  function setupSidebar(layout, mobileOpen, centeredContent, signal, state = {}) {
    signal?.throwIfAborted();
    const lifetime = new AbortController();
    const options = { signal: lifetime.signal };
    let disposed = false;
    const dock = layout.querySelector(".sidebar-dock");
    const panel = dock.querySelector(".sidebar-panel");
    const toggle = dock.querySelector(".sidebar-toggle");
    const handle = dock.querySelector(".sidebar-resize");
    const label = toggle.querySelector(".sidebar-toggle-label").textContent.toLowerCase();
    const compact = matchMedia("(max-width: 48rem)");
    let desktopOpen = state.desktopOpen ?? true;
    mobileOpen = state.mobileOpen ?? mobileOpen;
    let drag;
    let swipe;
    const atlas = layout.classList.contains("atlas-shell");
    const visibleViewport = window.visualViewport;
    let readyFrame;
    let observer;
    const active = () => !disposed && !signal?.aborted;
    const isOpen = () => compact.matches ? mobileOpen : desktopOpen;
    const rem = () => parseFloat(getComputedStyle(document.documentElement).fontSize);
    const maxWidth = () => Math.min(36 * rem(), innerWidth * (layout.dataset.sidebarDesign === "browse" ? 0.45 : 0.55));
    const minWidth = () => 14 * rem();
    function render() {
      if (!active()) return;
      const open = isOpen();
      if (!open && (panel.contains(document.activeElement) || handle === document.activeElement)) {
        toggle.focus({ preventScroll: true });
      }
      if (!active() || open !== isOpen()) return;
      layout.toggleAttribute("data-sidebar-collapsed", !open);
      panel.inert = !open;
      toggle.setAttribute("aria-expanded", String(open));
      toggle.title = `${open ? "Hide" : "Show"} ${label}`;
      toggle.setAttribute("aria-label", toggle.title);
      if (atlas) layout.dispatchEvent(new Event("atlas-sidebar-change"));
    }
    function setOpen(open, fromSwipe = false, animate = false) {
      if (!active()) return;
      if (atlas) layout.toggleAttribute("data-sidebar-motion-instant", !animate);
      if (!fromSwipe) swipe?.cancel();
      cancelResize();
      if (compact.matches) mobileOpen = open;
      else desktopOpen = open;
      render();
    }
    function resize(width) {
      if (!active()) return;
      const clamped = Math.max(minWidth(), Math.min(width, maxWidth()));
      layout.style.setProperty("--sidebar-width", `${clamped}px`);
    }
    function widthAtPointer(clientX) {
      const edge = drag.width + Math.max(0, drag.centeredSpace - drag.width) / 2;
      const target = edge + clientX - drag.x;
      return drag.centeredSpace > 0 && target < drag.centeredSpace ? 2 * target - drag.centeredSpace : target;
    }
    function cancelResize(restore = true) {
      const current = drag;
      drag = void 0;
      if (current && restore) {
        if (current.previous) layout.style.setProperty("--sidebar-width", current.previous);
        else layout.style.removeProperty("--sidebar-width");
      }
      layout.removeAttribute("data-sidebar-resizing");
      if (current && handle.hasPointerCapture(current.id)) handle.releasePointerCapture(current.id);
    }
    function dispose() {
      if (disposed) return;
      disposed = true;
      observer?.disconnect();
      if (readyFrame !== void 0) cancelAnimationFrame(readyFrame);
      layout.removeAttribute("data-sidebar-ready");
      layout.removeAttribute("data-sidebar-motion-instant");
      swipe?.destroy();
      layout.removeAttribute("data-sidebar-keyboard");
      layout.style.removeProperty("--sidebar-visible-height");
      cancelResize();
      lifetime.abort();
      Object.assign(state, { desktopOpen, mobileOpen, width: layout.style.getPropertyValue("--sidebar-width") });
    }
    function initialize() {
      signal?.throwIfAborted();
      if (state.width) layout.style.setProperty("--sidebar-width", state.width);
      toggle.addEventListener("click", (event) => {
        setOpen(!isOpen(), false, event.detail !== 0);
      }, options);
      function updateVisibleRoom() {
        if (!active()) return;
        if (!atlas || !compact.matches) {
          layout.style.removeProperty("--sidebar-visible-height");
          return;
        }
        const top = dock.getBoundingClientRect().top;
        const visibleTop = visibleViewport?.offsetTop ?? 0;
        const visibleHeight = visibleViewport?.height ?? innerHeight;
        const room = Math.max(112, Math.min(layout.clientHeight, visibleTop + visibleHeight - top - 8));
        layout.style.setProperty("--sidebar-visible-height", `${room}px`);
        layout.toggleAttribute("data-sidebar-keyboard", mobileOpen && layout.ownerDocument.activeElement?.id === "atlas-search" && visibleHeight < innerHeight - 80);
      }
      if (atlas) {
        swipe = new SidebarSwipe({
          layout,
          dock,
          panel,
          signal: lifetime.signal,
          canSwipe: () => active() && compact.matches && !layout.hasAttribute("data-mobile-menu"),
          isOpen: () => mobileOpen,
          onOpen: () => setOpen(true, true),
          onDismiss: () => setOpen(false, true)
        });
        layout.ownerDocument.addEventListener("pointerdown", (event) => {
          if (compact.matches && mobileOpen && !dock.contains(event.target) && !event.target.closest(".atlas-mobile-actions")) setOpen(false);
        }, { capture: true, ...options });
        window.addEventListener("resize", () => {
          swipe?.cancel();
          cancelResize();
          updateVisibleRoom();
        }, options);
        visibleViewport?.addEventListener("resize", updateVisibleRoom, options);
        visibleViewport?.addEventListener("scroll", updateVisibleRoom, options);
        layout.addEventListener("focusin", updateVisibleRoom, options);
        layout.addEventListener("focusout", updateVisibleRoom, options);
        updateVisibleRoom();
        readyFrame = requestAnimationFrame(() => {
          readyFrame = void 0;
          if (active()) layout.setAttribute("data-sidebar-ready", "");
        });
      }
      handle.addEventListener("pointerdown", (event) => {
        if (!active() || compact.matches || event.button !== 0 || event.isPrimary === false || drag) return;
        const centeredSpace = centeredContent ? layout.clientWidth - parseFloat(getComputedStyle(centeredContent).maxWidth) : 0;
        drag = {
          id: event.pointerId,
          x: event.clientX,
          width: dock.offsetWidth,
          previous: layout.style.getPropertyValue("--sidebar-width"),
          centeredSpace
        };
        handle.setPointerCapture(event.pointerId);
        layout.setAttribute("data-sidebar-resizing", "");
      }, options);
      handle.addEventListener("pointermove", (event) => {
        if (event.pointerId === drag?.id) resize(widthAtPointer(event.clientX));
      }, options);
      function endDrag(event) {
        if (event.pointerId !== drag?.id) return;
        const width = widthAtPointer(event.clientX);
        if (event.type !== "pointerup" || width <= 5 * rem()) {
          cancelResize();
          if (event.type === "pointerup") setOpen(false);
        } else if (event.clientX !== drag.x) resize(width);
        cancelResize(false);
      }
      for (const event of ["pointerup", "pointercancel", "lostpointercapture"]) handle.addEventListener(event, endDrag, options);
      handle.addEventListener("keydown", (event) => {
        const width = dock.offsetWidth;
        if (event.key === "Home" || event.key === "ArrowLeft" && width <= Math.ceil(minWidth())) setOpen(false);
        else if (event.key === "End") resize(maxWidth());
        else if (event.key === "ArrowLeft") resize(width - 24);
        else if (event.key === "ArrowRight") resize(width + 24);
        else return;
        event.preventDefault();
      }, options);
      let appliedCompact = compact.matches;
      function syncBreakpoint() {
        if (!active() || appliedCompact === compact.matches) return;
        appliedCompact = compact.matches;
        if (atlas) layout.setAttribute("data-sidebar-motion-instant", "");
        swipe?.cancel();
        cancelResize();
        updateVisibleRoom();
        render();
      }
      observer = new ResizeObserver(() => {
        syncBreakpoint();
        if (!active() || compact.matches || !desktopOpen) return;
        handle.setAttribute("aria-valuenow", String(dock.offsetWidth));
        handle.setAttribute("aria-valuemax", String(Math.round(maxWidth())));
        handle.setAttribute("aria-valuetext", `${dock.offsetWidth} pixels`);
      });
      observer.observe(dock);
      compact.addEventListener("change", syncBreakpoint, options);
      render();
    }
    signal?.addEventListener("abort", dispose, { once: true, ...options });
    try {
      initialize();
    } catch (error) {
      dispose();
      throw error;
    }
    return {
      get collapsed() {
        return !isOpen();
      },
      open() {
        setOpen(true);
      },
      closeOnMobile() {
        if (!active() || !compact.matches) return false;
        swipe?.cancel();
        if (!mobileOpen) return false;
        setOpen(false);
        return true;
      }
    };
  }
  return __toCommonJS(sidebar_exports);
})();
var { setupSidebar } = AtlasSidebar;

export {setupSidebar};
