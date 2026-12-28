/*
  The Growth Loop: home page "How SmartHive works" section.

  Plain JavaScript, no dependencies (the site uses no animation library and the
  CSP only allows first-party scripts). Stage copy lives in growth-loop.config.js
  and is stamped into home.html at build time.

  Interaction model
    - An invisible tour advances the active stage every 4s while the section is
      at least half in view (or fills half the screen).
    - It pauses while the cursor is over the card row (cards + 24px) or the detail
      panel, while a card has keyboard focus, and while the section is off-screen
      or the tab is hidden. After the cursor leaves it resumes 1.5s later, from
      the current stage.
    - Hovering a card for 120ms makes it active (full pop-up). Focus does the same.
    - Touch: the tour runs; a tap (or swipe on phones) picks a stage and pauses
      the tour for 8s.

  Components (sections below):
    JourneyPath + EnergyPulse   desktop SVG path, nodes, lit segment, loop arc, orb
    StageDetailPanel            column-staggered content switch + height animation
    StageCard                   hover intent, cursor tilt + glare
    TourController              timing, pause reasons, panel progress hint
    Carousel                    mobile coverflow driven by scroll position
    GrowthLoopSection           activation, keyboard, intro, camera, layout modes

  prefers-reduced-motion: no arc, pop, tilt, fly-in, pulse or tour; hover, focus
  and tap still switch the stage and the panel simply fades.
*/
(() => {
  'use strict';

  const board = document.querySelector('[data-growth-loop]');
  if (!board) return;

  /* ---------- Tunables ---------- */
  const TIMING = {
    tourStep: 4000,      // ms per stage while the tour runs
    hoverIntent: 120,    // ms the cursor must rest on a card before it activates
    resumeDelay: 1500,   // ms after the cursor leaves the row / panel
    touchHold: 8000,     // ms the tour stays paused after a tap or swipe
    rowPad: 24,          // px around the card row that still counts as "over the row"
    pulseTour: 1100,     // ms for the pulse to travel one stage during the tour
    pulseHover: 520,     // ms for the pulse to glide to a hovered card
    pulseLoop: 1800,     // ms for the 06 > loop arc > 01 trip
    activateAt: 1700,    // intro: stage 01 pops up (ms after the section enters)
    tourAt: 2000,        // intro: the tour may start
    landedAt: 2100,      // intro: entry transitions hand over to interaction ones
    camMax: 6,           // deg, camera rotateX when the section enters (eases to 0)
    camLag: 800,         // ms, scroll smoothing
    tiltMax: 8,          // deg, cursor tilt on the hovered card
    nodeGap: 28,         // px between the path nodes and the card tops
    loopApex: 22,        // px from the top of the path lane to the loop arc's peak
    coverflowDeg: 25,    // deg, side card rotation on phones
    popZ: { tour: 50, engaged: 80 } // px, keep in sync with growth-loop.css (floor light position)
  };

  /* ---------- Elements ---------- */
  const section = board.closest('.gl') || board;
  const rig = board.querySelector('.gl-rig');
  const cam = board.querySelector('.gl-cam');
  const list = board.querySelector('.gl-stages');
  const items = [...list.querySelectorAll('.gl-item')];
  const tabs = items.map((li) => li.querySelector('.gl-pos'));
  const cards = items.map((li) => li.querySelector('.gl-card'));
  const glares = items.map((li) => li.querySelector('.gl-card__glare > span'));
  const panel = board.querySelector('.gl-panel');
  const stack = board.querySelector('.gl-panel__stack');
  const progressBar = board.querySelector('.gl-panel__progress > span');
  const details = tabs.map((t) => document.getElementById(t.getAttribute('aria-controls')));
  const svg = board.querySelector('.gl-path');
  const spot = board.querySelector('.gl-spot');
  const countEl = board.querySelector('.gl-count b');
  const dots = [...board.querySelectorAll('.gl-dot')];
  const COUNT = items.length;

  /* ---------- Environment ---------- */
  const mq = {
    desktop: window.matchMedia('(min-width: 1100px)'),
    mobile: window.matchMedia('(max-width: 767.98px)'),
    reduce: window.matchMedia('(prefers-reduced-motion: reduce)'),
    fine: window.matchMedia('(hover: hover) and (pointer: fine)')
  };
  const mode = () => (mq.desktop.matches ? 'desktop' : mq.mobile.matches ? 'mobile' : 'tablet');
  const motionOK = () => !mq.reduce.matches;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const now = () => performance.now();

  const state = {
    index: -1,          // active stage (-1 until the intro activates 01)
    engaged: false,     // active by hover / focus / tap (full pop) vs tour (gentle pop)
    near: false,        // section intersects the viewport at all
    inView: false,      // section is at least half visible, or fills half the screen
    pageVisible: !document.hidden,
    introStarted: false,
    introDone: false,
    inRow: false,       // cursor over the card row (+ rowPad)
    inPanel: false,     // cursor over the detail panel
    focusIn: false,     // a card has keyboard focus
    resumeAt: 0,        // tour may not run before this time
    elapsed: 0          // ms into the current tour step
  };

  /* ======================================================================
     JourneyPath + EnergyPulse (desktop)
     ====================================================================== */
  const NS = 'http://www.w3.org/2000/svg';
  const svgEl = (tag, attrs, parent) => {
    const node = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs || {})) node.setAttribute(k, v);
    if (parent) parent.appendChild(node);
    return node;
  };

  const path = (() => {
    const defs = svgEl('defs', {}, svg);
    const grad = svgEl('linearGradient', { id: 'gl-path-grad', gradientUnits: 'userSpaceOnUse' }, defs);
    svgEl('stop', { offset: '0', 'stop-color': '#43d5a1' }, grad);
    svgEl('stop', { offset: '1', 'stop-color': '#e5a84b' }, grad);
    const orbGrad = svgEl('radialGradient', { id: 'gl-orb-grad' }, defs);
    svgEl('stop', { offset: '0', 'stop-color': '#43d5a1', 'stop-opacity': '.65' }, orbGrad);
    svgEl('stop', { offset: '1', 'stop-color': '#43d5a1', 'stop-opacity': '0' }, orbGrad);

    const track = svgEl('path', { class: 'gl-path__track' }, svg);
    const line = svgEl('path', { class: 'gl-path__line' }, svg);
    const glow = svgEl('path', { class: 'gl-path__glow' }, svg);
    const lit = svgEl('path', { class: 'gl-path__lit' }, svg);
    const loop = svgEl('path', { class: 'gl-path__loop' }, svg);
    const label = svgEl('text', { class: 'gl-path__label', 'text-anchor': 'middle' }, svg);
    label.textContent = 'THE LOOP CONTINUES';
    const nodeGroup = svgEl('g', {}, svg);
    const nodes = items.map((_, i) => {
      const g = svgEl('g', { class: 'gl-node', style: `--n:${i}` }, nodeGroup);
      return { g, halo: svgEl('circle', { class: 'gl-node__halo', r: 14 }, g), dot: svgEl('circle', { class: 'gl-node__dot', r: 4.5 }, g) };
    });
    const pulse = svgEl('g', { class: 'gl-pulse' }, svg);
    const tailLong = svgEl('path', { class: 'gl-pulse__tail gl-pulse__tail--long' }, pulse);
    const tailShort = svgEl('path', { class: 'gl-pulse__tail gl-pulse__tail--short' }, pulse);
    const orb = svgEl('g', {}, pulse);
    svgEl('circle', { r: 12, fill: 'url(#gl-orb-grad)' }, orb);
    svgEl('circle', { r: 3.2, fill: '#eafff7' }, orb);
    const measure = svgEl('path', { fill: 'none', visibility: 'hidden' }, svg);
    const route = svgEl('path', { fill: 'none', visibility: 'hidden' }, svg);

    const geo = { ok: false, nodeLen: [], total: 0, mainLen: 0, tail: 0 };
    const P = { on: false, moving: false, L: 0, from: 0, to: 0, t0: 0, dur: 0 };

    // Position relative to root from layout offsets (transforms ignored).
    const rel = (el, root) => {
      let x = 0, y = 0, n = el;
      while (n && n !== root) { x += n.offsetLeft; y += n.offsetTop; n = n.offsetParent; }
      return { x, y };
    };
    const sceneVars = () => {
      const cs = getComputedStyle(section);
      return {
        P: parseFloat(cs.getPropertyValue('--gl-perspective')) || 1800,
        oyPct: (parseFloat(cs.getPropertyValue('--gl-origin-y')) || 40) / 100
      };
    };
    // Where a point at depth z appears in the z = 0 plane (the SVG's plane),
    // given the rig's perspective and perspective-origin.
    const project = (x, y, z, v) => {
      const ox = cam.clientWidth / 2, oy = rig.clientHeight * v.oyPct;
      const f = v.P / (v.P - z);
      return { x: ox + (x - ox) * f, y: oy + (y - oy) * f };
    };

    const smoothSegments = (p) => p.slice(1).map((b, k) => {
      const a = p[k], p0 = p[k - 1] || a, p3 = p[k + 2] || b, s = 6;
      return `C ${a.x + (b.x - p0.x) / s} ${a.y + (b.y - p0.y) / s} ${b.x - (p3.x - a.x) / s} ${b.y - (p3.y - a.y) / s} ${b.x} ${b.y}`;
    });

    function layout() {
      if (mode() !== 'desktop') { geo.ok = false; return; }
      const W = cam.clientWidth, H = cam.clientHeight;
      svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
      const v = sceneVars();
      // Node = the card's top-centre at its resting arc depth, projected into the
      // SVG plane, then lifted by nodeGap. rotateY turns a card around its own
      // centre line, so the top-centre point is unaffected by the rotation.
      const pts = tabs.map((t, i) => {
        const r = rel(t, cam);
        const z = motionOK() ? parseFloat(getComputedStyle(items[i]).getPropertyValue('--tz')) || 0 : 0;
        const p = project(r.x + t.offsetWidth / 2, r.y, z, v);
        return { x: p.x, y: p.y - TIMING.nodeGap };
      });
      const segs = smoothSegments(pts);
      const start = `M ${pts[0].x} ${pts[0].y}`;
      const mainD = `${start} ${segs.join(' ')}`;
      const a = pts[COUNT - 1], b = pts[0];
      const cy = (TIMING.loopApex - 0.125 * (a.y + b.y)) / 0.75;   // cubic peak lands on loopApex
      const loopD = `M ${a.x} ${a.y} C ${a.x} ${cy} ${b.x} ${cy} ${b.x} ${b.y}`;

      geo.nodeLen = pts.map((_, i) => {
        if (!i) return 0;
        measure.setAttribute('d', `${start} ${segs.slice(0, i).join(' ')}`);
        return measure.getTotalLength();
      });
      [track, line, glow, lit].forEach((p) => p.setAttribute('d', mainD));
      loop.setAttribute('d', loopD);
      route.setAttribute('d', `${mainD} ${loopD}`);
      geo.mainLen = line.getTotalLength();
      geo.total = route.getTotalLength();
      line.setAttribute('stroke-dasharray', `${geo.mainLen} ${geo.mainLen}`);
      [lit, glow].forEach((p) => p.setAttribute('stroke-dasharray', `${geo.mainLen} ${geo.mainLen}`));
      svg.style.setProperty('--len', `${geo.mainLen}px`);
      grad.setAttribute('x1', pts[0].x); grad.setAttribute('y1', pts[0].y);
      grad.setAttribute('x2', a.x); grad.setAttribute('y2', a.y);
      nodes.forEach((n, i) => { for (const c of [n.halo, n.dot]) { c.setAttribute('cx', pts[i].x); c.setAttribute('cy', pts[i].y); } });
      label.setAttribute('x', (a.x + b.x) / 2);
      label.setAttribute('y', TIMING.loopApex + 16);

      geo.tail = Math.min(140, geo.total * 0.06);
      for (const [t, k] of [[tailLong, 1], [tailShort, 0.45]]) {
        t.setAttribute('d', route.getAttribute('d'));
        t.setAttribute('stroke-dasharray', `${geo.tail * k} ${geo.total + geo.tail}`);
      }
      const geometryChanged = Math.abs((geo.prevLen || 0) - geo.mainLen) > 0.5;
      geo.prevLen = geo.mainLen;
      geo.ok = true;
      // Only snap the lit segment when the geometry really changed (resize), not
      // on every ResizeObserver tick (e.g. while the panel animates its height).
      if (geometryChanged) setLit(state.index, false);
      if (!P.moving && state.index >= 0) P.L = geo.nodeLen[state.index];
      render();
    }

    // Brighten the path from 01 up to node i.
    function setLit(i, animate) {
      if (!geo.ok) return;
      const off = i < 0 ? geo.mainLen : geo.mainLen - geo.nodeLen[i];
      for (const p of [lit, glow]) {
        if (!animate) p.style.transition = 'none';
        p.style.strokeDashoffset = `${off}px`;
        if (!animate) { p.getBoundingClientRect(); p.style.transition = ''; }
      }
      nodes.forEach((n, k) => n.g.classList.toggle('is-lit', k === i));
    }

    function render() {
      if (!geo.ok || !geo.total) return;
      const L = ((P.L % geo.total) + geo.total) % geo.total;
      const pt = route.getPointAtLength(L);
      orb.setAttribute('transform', `translate(${pt.x.toFixed(2)} ${pt.y.toFixed(2)})`);
      tailLong.setAttribute('stroke-dashoffset', (geo.tail - L).toFixed(2));
      tailShort.setAttribute('stroke-dashoffset', (geo.tail * 0.45 - L).toFixed(2));
    }

    const pulseApi = {
      start() { P.on = true; pulse.classList.add('is-on'); render(); },
      stop() { P.on = false; P.moving = false; pulse.classList.remove('is-on', 'is-moving'); },
      // forward: tour order (06 -> 01 goes round the loop arc). Otherwise the
      // shortest way along the path (hovering back and forth).
      seek(i, forward) {
        if (!geo.ok || !P.on) return;
        const cur = ((P.L % geo.total) + geo.total) % geo.total;
        let to = geo.nodeLen[i];
        if (forward) { if (to <= cur + 0.5) to += geo.total; }
        else if (cur > geo.mainLen && Math.abs(to + geo.total - cur) < Math.abs(to - cur)) to += geo.total;
        if (Math.abs(to - cur) < 0.5) return;
        const viaLoop = to > geo.total - 0.5 || (forward && i === 0);
        Object.assign(P, { moving: true, from: cur, to, t0: now(), dur: viaLoop ? TIMING.pulseLoop : forward ? TIMING.pulseTour : TIMING.pulseHover });
        pulse.classList.add('is-moving');
      },
      step(t) {
        if (!P.on || !P.moving || !geo.ok) return false;
        const k = clamp((t - P.t0) / P.dur, 0, 1);
        P.L = P.from + (P.to - P.from) * easeInOut(k);
        if (k >= 1) { P.L %= geo.total; P.moving = false; pulse.classList.remove('is-moving'); }
        render();
        return P.moving;
      }
    };

    return { layout, setLit, pulse: pulseApi, rel, project, sceneVars, geo };
  })();

  /* ======================================================================
     StageDetailPanel
     ====================================================================== */
  const detailPanel = (() => {
    let current = details.find((d) => d && d.classList.contains('is-current')) || null;
    let sizeTimer = 0;
    return {
      show(i, animate) {
        const next = details[i];
        if (!next || next === current) return;
        const prev = current;
        current = next;
        details.forEach((d) => { if (d !== prev && d !== next) d.classList.remove('is-leaving', 'is-entering', 'is-current'); });
        if (!animate || !prev) {
          if (prev) prev.classList.remove('is-current', 'is-leaving');
          next.classList.remove('is-leaving', 'is-entering');
          next.classList.add('is-current');
          return;
        }
        const h0 = stack.offsetHeight;
        next.classList.remove('is-leaving');
        next.classList.add('is-entering', 'is-current');
        prev.classList.remove('is-current');
        prev.classList.add('is-leaving');
        const h1 = stack.offsetHeight;             // also flushes the entering start state
        if (Math.abs(h1 - h0) > 1 && motionOK()) {
          stack.classList.remove('is-sizing');
          stack.style.height = `${h0}px`;
          stack.getBoundingClientRect();
          stack.classList.add('is-sizing');
          stack.style.height = `${h1}px`;
          clearTimeout(sizeTimer);
          sizeTimer = setTimeout(() => { stack.classList.remove('is-sizing'); stack.style.height = ''; }, 480);
        }
        requestAnimationFrame(() => next.classList.remove('is-entering'));
        clearTimeout(prev._glTimer);
        prev._glTimer = setTimeout(() => prev.classList.remove('is-leaving'), 520);
      }
    };
  })();

  /* ======================================================================
     Activation (the one place the active stage changes)
     how: 'tour' | 'hover' | 'focus' | 'key' | 'tap' | 'swipe' | 'init'
     ====================================================================== */
  function activate(i, how, opts = {}) {
    i = ((i % COUNT) + COUNT) % COUNT;
    const prev = state.index;
    const engaged = !['tour', 'init', 'swipe'].includes(how) && motionOK();
    const changed = i !== prev;
    state.index = i;
    state.engaged = engaged;

    tabs.forEach((t, k) => { t.setAttribute('aria-selected', String(k === i)); t.tabIndex = k === i ? 0 : -1; });
    items.forEach((li, k) => {
      li.classList.toggle('is-active', k === i);
      li.classList.toggle('is-engaged', k === i && engaged);
    });
    list.classList.toggle('has-active', true);
    board.classList.toggle('has-active', mode() === 'desktop');
    if (countEl) countEl.textContent = String(i + 1).padStart(2, '0');
    dots.forEach((d, k) => d.classList.toggle('is-current', k === i));

    if (changed) {
      detailPanel.show(i, how !== 'init');
      path.setLit(i, how !== 'init');
      path.pulse.seek(i, how === 'tour');
      if (how !== 'tour') state.elapsed = 0;     // resume later with a fresh interval
      setProgress(0);
    }
    placeSpot();
    if (opts.focus) tabs[i].focus({ preventScroll: mode() === 'mobile' });
    if (mode() === 'mobile' && ['tour', 'key', 'tap'].includes(how)) carousel.scrollTo(i, true);
    wake();
  }

  function setEngaged(on) {
    state.engaged = on;
    items.forEach((li, k) => li.classList.toggle('is-engaged', on && k === state.index));
    placeSpot();
  }

  function placeSpot() {
    if (!spot || mode() !== 'desktop' || state.index < 0) return;
    const t = tabs[state.index];
    const v = path.sceneVars();
    const r = path.rel(t, cam);
    const z = (parseFloat(getComputedStyle(items[state.index]).getPropertyValue('--tz')) || 0) + (state.engaged ? TIMING.popZ.engaged : TIMING.popZ.tour);
    const x = path.project(r.x + t.offsetWidth / 2, 0, motionOK() ? z : 0, v).x;
    spot.style.transform = `translateX(${x.toFixed(1)}px)`;
  }

  /* ======================================================================
     TourController
     ====================================================================== */
  const tourEnabled = () => motionOK();
  const tourRunning = () => tourEnabled() && state.introDone && state.inView && state.pageVisible
    && !state.inRow && !state.inPanel && !state.focusIn && now() >= state.resumeAt;

  function setProgress(p) { if (progressBar) progressBar.style.transform = `scaleX(${clamp(p, 0, 1).toFixed(4)})`; }

  function tourTick(dt) {
    if (!tourRunning()) return false;
    if (state.engaged) setEngaged(false);        // back to the gentle tour pop
    state.elapsed += dt;
    if (state.elapsed >= TIMING.tourStep) {
      state.elapsed = 0;
      activate(state.index + 1, 'tour');
    }
    setProgress(state.elapsed / TIMING.tourStep);
    return true;
  }

  function pauseFor(ms) { state.resumeAt = Math.max(state.resumeAt, now() + ms); wake(); }

  /* ======================================================================
     StageCard: hover intent, cursor tilt + glare
     ====================================================================== */
  const hoverOK = () => mq.fine.matches && mode() !== 'mobile';
  const tiltOK = () => hoverOK() && motionOK();
  let intentTimer = 0;

  items.forEach((li, i) => {
    const card = cards[i], glare = glares[i];
    let rect = null, raf = 0, px = 0, py = 0, settle = 0;
    const apply = () => {
      raf = 0;
      if (!rect) return;
      const nx = clamp((px - rect.left) / rect.width, 0, 1) - 0.5;
      const ny = clamp((py - rect.top) / rect.height, 0, 1) - 0.5;
      card.style.transform = `rotateX(${(-ny * 2 * TIMING.tiltMax).toFixed(2)}deg) rotateY(${(nx * 2 * TIMING.tiltMax).toFixed(2)}deg)`;
      if (glare) glare.style.transform = `translate(${(px - rect.left).toFixed(1)}px, ${(py - rect.top).toFixed(1)}px)`;
    };
    li.addEventListener('pointerenter', (e) => {
      if (e.pointerType !== 'mouse' || !hoverOK()) return;
      clearTimeout(intentTimer);
      intentTimer = setTimeout(() => activate(i, 'hover'), state.index === i ? 0 : TIMING.hoverIntent);
      if (!tiltOK()) return;
      clearTimeout(settle);
      rect = card.getBoundingClientRect();
      li.classList.add('is-hover');
      card.style.willChange = 'transform';
      card.style.transition = 'transform .14s ease-out';
    });
    li.addEventListener('pointermove', (e) => {
      if (!rect) return;
      px = e.clientX; py = e.clientY;
      if (!raf) raf = requestAnimationFrame(apply);
    });
    li.addEventListener('pointerleave', () => {
      clearTimeout(intentTimer);
      if (!rect) return;
      rect = null;
      cancelAnimationFrame(raf); raf = 0;
      li.classList.remove('is-hover');
      card.style.transition = '';           // CSS spring-back
      card.style.transform = '';
      settle = setTimeout(() => { card.style.willChange = ''; }, 650);
    });
  });

  function resetTilt() {
    cards.forEach((c) => { c.style.transform = ''; c.style.transition = ''; c.style.willChange = ''; });
    items.forEach((li) => li.classList.remove('is-hover'));
  }

  // Cursor zones: the card row (+ rowPad) and the detail panel.
  let zoneRaf = 0, lastX = -1, lastY = -1;
  const inside = (r, x, y, pad) => x >= r.left - pad && x <= r.right + pad && y >= r.top - pad && y <= r.bottom + pad;
  function updateZones() {
    zoneRaf = 0;
    const wasRow = state.inRow, wasPanel = state.inPanel;
    if (lastX < 0 || !hoverOK()) { state.inRow = false; state.inPanel = false; }
    else {
      state.inRow = inside(list.getBoundingClientRect(), lastX, lastY, TIMING.rowPad);
      state.inPanel = !state.inRow && inside(panel.getBoundingClientRect(), lastX, lastY, 0);
    }
    if ((wasRow && !state.inRow) || (wasPanel && !state.inPanel)) {
      if (!state.inRow && !state.inPanel) pauseFor(TIMING.resumeDelay);
    }
    if (state.inRow || state.inPanel) state.resumeAt = Math.max(state.resumeAt, now());
  }
  document.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || !state.near) return;
    lastX = e.clientX; lastY = e.clientY;
    if (!zoneRaf) zoneRaf = requestAnimationFrame(updateZones);
  }, { passive: true });
  document.documentElement.addEventListener('mouseleave', () => { lastX = lastY = -1; updateZones(); });
  window.addEventListener('scroll', () => { if (lastX >= 0 && state.near && !zoneRaf) zoneRaf = requestAnimationFrame(updateZones); }, { passive: true });

  /* ======================================================================
     Carousel (mobile coverflow)
     ====================================================================== */
  const carousel = (() => {
    let programmatic = false, timer = 0, raf = 0, userTouch = false;
    const measure = () => {
      const center = list.scrollLeft + list.clientWidth / 2;
      let best = 0, bestD = Infinity;
      items.forEach((li, i) => {
        const c = li.offsetLeft - list.offsetLeft + li.offsetWidth / 2;
        const d = (c - center) / (li.offsetWidth + 12);
        if (Math.abs(d) < bestD) { bestD = Math.abs(d); best = i; }
        if (motionOK()) {
          const a = clamp(d, -1, 1);
          li.style.setProperty('--cf-ry', `${(a * TIMING.coverflowDeg).toFixed(2)}deg`);
          li.style.setProperty('--cf-s', (1 - Math.abs(a) * 0.08).toFixed(3));
          li.style.setProperty('--cf-o', (1 - Math.abs(a) * 0.45).toFixed(3));
        }
      });
      return best;
    };
    list.addEventListener('touchstart', () => { userTouch = true; }, { passive: true });
    list.addEventListener('touchend', () => { setTimeout(() => { userTouch = false; }, 400); }, { passive: true });
    list.addEventListener('scroll', () => {
      if (mode() !== 'mobile' || raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const best = measure();
        if (programmatic) return;
        if (userTouch) pauseFor(TIMING.touchHold);
        if (best !== state.index) activate(best, 'swipe');
      });
    }, { passive: true });
    const endProgrammatic = () => { programmatic = false; };
    list.addEventListener('scrollend', endProgrammatic);
    return {
      scrollTo(i, smooth) {
        const li = items[i];
        const left = li.offsetLeft - list.offsetLeft + li.offsetWidth / 2 - list.clientWidth / 2;
        if (Math.abs(list.scrollLeft - left) < 1) return;
        programmatic = true;
        clearTimeout(timer);
        timer = setTimeout(endProgrammatic, 900);
        list.scrollTo({ left, behavior: smooth && motionOK() ? 'smooth' : 'auto' });
      },
      refresh() { if (mode() === 'mobile') measure(); },
      clear() { items.forEach((li) => ['--cf-ry', '--cf-s', '--cf-o'].forEach((p) => li.style.removeProperty(p))); }
    };
  })();

  /* ======================================================================
     Camera: the stage eases from rotateX(6deg) to 0 as you scroll (desktop)
     ====================================================================== */
  const camera = { cur: TIMING.camMax, target: TIMING.camMax };
  function cameraTarget() {
    const r = section.getBoundingClientRect();
    const vh = window.innerHeight || 1;
    camera.target = TIMING.camMax * (1 - clamp((vh - r.top) / (vh * 0.5 + r.height * 0.5), 0, 1));
  }
  function cameraTick(dt) {
    if (mode() !== 'desktop' || !motionOK()) return false;
    camera.cur += (camera.target - camera.cur) * (1 - Math.exp(-dt / (TIMING.camLag / 3)));
    const settled = Math.abs(camera.target - camera.cur) < 0.01;
    if (settled) camera.cur = camera.target;
    cam.style.transform = `rotateX(${camera.cur.toFixed(3)}deg)`;
    return !settled;
  }
  window.addEventListener('scroll', () => { if (state.near) { cameraTarget(); wake(); } }, { passive: true });

  /* ======================================================================
     Frame loop: pulse, tour and camera share one rAF that sleeps when idle,
     off-screen or in a hidden tab. A slow heartbeat keeps the paused tour
     checking its resume time without spinning.
     ====================================================================== */
  let rafId = 0, last = 0, heartbeat = 0;
  function frame(t) {
    rafId = 0;
    const dt = last ? Math.min(64, t - last) : 16;
    last = t;
    if (!state.near || !state.pageVisible) { last = 0; return; }
    const a = path.pulse.step(t);
    const b = tourTick(dt);
    const c = cameraTick(dt);
    if (a || b || c) rafId = requestAnimationFrame(frame);
    else { last = 0; scheduleHeartbeat(); }
  }
  function wake() {
    if (!rafId && state.near && state.pageVisible && motionOK()) rafId = requestAnimationFrame(frame);
  }
  function scheduleHeartbeat() {
    clearTimeout(heartbeat);
    if (!tourEnabled() || !state.introDone) return;
    heartbeat = setTimeout(wake, 250);
  }

  /* ======================================================================
     GrowthLoopSection: click / tap, keyboard, focus
     ====================================================================== */
  let lastPointer = 'mouse';
  list.addEventListener('pointerdown', (e) => { lastPointer = e.pointerType; }, { passive: true });
  tabs.forEach((t, i) => t.addEventListener('click', () => {
    if (lastPointer === 'touch' || lastPointer === 'pen' || !mq.fine.matches) {
      pauseFor(TIMING.touchHold);
      activate(i, 'tap');
    } else {
      activate(i, lastPointer === 'mouse' && hoverOK() ? 'hover' : 'focus');
    }
    lastPointer = 'mouse';
  }));

  list.addEventListener('keydown', (e) => {
    const k = e.key;
    let next = null;
    if (k === 'ArrowRight') next = state.index + 1;
    else if (k === 'ArrowLeft') next = state.index - 1;
    else if (k === 'Home') next = 0;
    else if (k === 'End') next = COUNT - 1;
    if (next === null) return;
    e.preventDefault();
    activate(next, 'key', { focus: true });
  });

  // Keyboard focus pauses the tour and pops the focused card. Mouse clicks also
  // focus the button, so only :focus-visible (keyboard) focus counts.
  list.addEventListener('focusin', (e) => {
    const i = tabs.indexOf(e.target);
    if (i < 0 || !e.target.matches(':focus-visible')) return;
    state.focusIn = true;
    if (i !== state.index || !state.engaged) activate(i, 'focus');
  });
  list.addEventListener('focusout', (e) => {
    if (list.contains(e.relatedTarget)) return;
    if (state.focusIn) { state.focusIn = false; pauseFor(TIMING.resumeDelay); }
  });

  /* ---------- Heading word masks ---------- */
  function splitHeading() {
    const h2 = section.querySelector('.gl-h2');
    if (!h2 || h2.dataset.split) return;
    h2.dataset.split = 'true';
    let n = 0;
    const walk = (el) => {
      [...el.childNodes].forEach((node) => {
        if (node.nodeType === 1) { walk(node); return; }
        if (node.nodeType !== 3) return;
        const frag = document.createDocumentFragment();
        node.textContent.split(/(\s+)/).forEach((part) => {
          if (!part) return;
          if (/^\s+$/.test(part)) { frag.appendChild(document.createTextNode(part)); return; }
          const outer = document.createElement('span');
          outer.className = 'gl-w';
          const inner = document.createElement('span');
          inner.className = 'gl-w__i';
          inner.style.setProperty('--w', n++);
          inner.textContent = part;
          outer.appendChild(inner);
          frag.appendChild(outer);
        });
        node.replaceWith(frag);
      });
    };
    walk(h2);
  }

  /* ---------- Intro: words > subline > cards deal in > path draws > nodes pop
     > 01 pops up > tour starts (all under 2.2s) ---------- */
  function startIntro() {
    if (state.introStarted) return;
    state.introStarted = true;
    section.classList.add('is-in');
    setTimeout(() => {
      path.pulse.start();
      if (state.index < 0) activate(0, 'tour');
    }, TIMING.activateAt);
    setTimeout(() => { state.introDone = true; state.elapsed = 0; wake(); }, TIMING.tourAt);
    setTimeout(() => { section.classList.add('is-landed'); }, TIMING.landedAt);
  }

  /* ---------- Layout ---------- */
  let layoutRaf = 0;
  function relayout() {
    if (layoutRaf) return;
    layoutRaf = requestAnimationFrame(() => { layoutRaf = 0; path.layout(); placeSpot(); carousel.refresh(); });
  }
  function applyMode() {
    resetTilt();
    if (mode() !== 'desktop') cam.style.transform = '';
    if (mode() !== 'mobile') carousel.clear();
    else if (state.index >= 0) carousel.scrollTo(state.index, false);
    board.classList.toggle('has-active', mode() === 'desktop' && state.index >= 0);
    relayout();
    cameraTarget();
    wake();
  }
  function applyMotionPreference() {
    const ok = motionOK();
    board.classList.toggle('has-tour', ok);
    if (!ok) {
      path.pulse.stop();
      resetTilt();
      carousel.clear();
      cam.style.transform = '';
      setEngaged(false);
      section.classList.remove('is-armed');
      section.classList.add('is-in', 'is-landed');
      state.introDone = true;
      if (state.index < 0) activate(0, 'init');
    } else if (state.introDone) {
      path.pulse.start();
    }
    relayout();
  }

  /* ---------- Init ---------- */
  board.classList.add('is-live');
  board.classList.toggle('has-tour', motionOK());
  tabs.forEach((t, k) => { t.setAttribute('aria-selected', String(k === 0)); t.tabIndex = k === 0 ? 0 : -1; });
  if (motionOK()) {
    splitHeading();
    section.classList.add('is-armed');
    cam.style.transform = mode() === 'desktop' ? `rotateX(${camera.cur}deg)` : '';
  } else {
    section.classList.add('is-in', 'is-landed');
    state.introStarted = true;
    state.introDone = true;
    activate(0, 'init');
  }
  path.layout();
  cameraTarget();

  if ('ResizeObserver' in window) new ResizeObserver(relayout).observe(board);
  else window.addEventListener('resize', relayout);
  mq.desktop.addEventListener('change', applyMode);
  mq.mobile.addEventListener('change', applyMode);
  mq.reduce.addEventListener('change', applyMotionPreference);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(relayout);
  document.addEventListener('visibilitychange', () => { state.pageVisible = !document.hidden; if (state.pageVisible) wake(); });

  // Viewport: "in view" = at least half the section visible, or the visible part
  // fills at least half the screen (tall sections on phones). Starts the intro
  // after two frames so the armed start state is painted first.
  const thresholds = Array.from({ length: 21 }, (_, k) => k / 20);
  requestAnimationFrame(() => requestAnimationFrame(() => {
    if (!('IntersectionObserver' in window)) { state.near = state.inView = true; startIntro(); return; }
    new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        state.near = e.isIntersecting;
        const vh = e.rootBounds ? e.rootBounds.height : window.innerHeight;
        const need = Math.min(e.boundingClientRect.height, vh) * 0.5;
        state.inView = e.isIntersecting && e.intersectionRect.height >= need;
        if (e.isIntersecting && e.intersectionRatio >= 0.15) startIntro();
        if (state.near) { cameraTarget(); wake(); }
      });
    }, { threshold: thresholds }).observe(section);
  }));
})();
