/*
  The Growth Loop: home page "How SmartHive works" section.

  Plain JavaScript, no dependencies (the site uses no animation library and the
  CSP only allows first-party scripts). Markup lives in home.html; stage copy
  lives in growth-loop.config.js and is stamped into the page at build time.

  Components (sections below):
    JourneyPath + EnergyPulse   SVG path through the six nodes, the 06 -> 01 loop
                                arc and the glowing orb that travels along it
    StageCard tilt              pointer tilt, depth layers, glare, neighbour dimming
    StageDetailPanel            open / close / crossfade of the tabpanels
    TourController              auto-play tour with progress bar and Play/Pause
    Carousel                    mobile coverflow driven by scroll position
    GrowthLoopSection           tabs, keyboard, intro choreography, camera, wiring

  Motion is skipped entirely under prefers-reduced-motion: cards stay flat,
  there is no tilt, fly-in, pulse or tour, and the panel still works.
*/
(() => {
  'use strict';

  const board = document.querySelector('[data-growth-loop]');
  if (!board) return;

  /* ---------- Tunables ---------- */
  const TIMING = {
    tourStep: 3500,      // ms each stage stays active during the tour
    pulseLoop: 8000,     // ms for the free-running pulse to go 01 > 06 > loop > 01
    pulseHopMin: 700,    // ms, shortest pulse move between stages during the tour
    pulseHopMax: 2200,   // ms, longest (the 06 > 01 trip around the loop arc)
    pulseStart: 2300,    // ms after the intro starts (when the path has drawn)
    introDone: 2700,     // ms after the intro starts: tour may begin
    camMax: 6,           // deg, camera rotateX when the section enters (eases to 0)
    camLag: 800,         // ms, scroll smoothing ("scrub")
    tiltMax: 10,         // deg, max hover tilt
    nodeLift: 30,        // px, path nodes sit this far above the card tops (desktop)
    tabletNodeLift: 22,  // px, same for the tablet grid
    loopApex: 22,        // px from the top of the path lane to the loop arc's peak
    coverflowDeg: 25     // deg, side card rotation on mobile
  };

  /* ---------- Elements ---------- */
  const section = board.closest('.gl') || board;
  const scene = board.querySelector('.gl-scene');
  const rig = board.querySelector('.gl-rig');
  const cam = board.querySelector('.gl-cam');
  const list = board.querySelector('.gl-stages');
  const items = [...list.querySelectorAll('.gl-item')];
  const tabs = items.map((li) => li.querySelector('.gl-pos'));
  const cards = items.map((li) => li.querySelector('.gl-card'));
  const glares = items.map((li) => li.querySelector('.gl-card__glare > span'));
  const panel = board.querySelector('.gl-panel');
  const details = tabs.map((t) => document.getElementById(t.getAttribute('aria-controls')));
  const svg = board.querySelector('.gl-path');
  const spot = board.querySelector('.gl-spot');
  const tourEl = board.querySelector('.gl-tour');
  const progressBar = board.querySelector('.gl-progress > span');
  const tourBtn = board.querySelector('.gl-tour__btn');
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

  const state = {
    index: 0,          // selected stage
    open: false,       // detail panel expanded
    inView: false,     // section intersects the viewport
    pageVisible: !document.hidden,
    introStarted: false,
    landed: false,
    interacted: false  // any user interaction stops the tour for good (until Play)
  };

  /* ======================================================================
     JourneyPath + EnergyPulse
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
    const glow = svgEl('path', { class: 'gl-path__glow' }, svg);
    const line = svgEl('path', { class: 'gl-path__line' }, svg);
    const loop = svgEl('path', { class: 'gl-path__loop' }, svg);
    const label = svgEl('text', { class: 'gl-path__label', 'text-anchor': 'middle' }, svg);
    label.textContent = 'THE LOOP CONTINUES';
    const nodeGroup = svgEl('g', {}, svg);
    const nodes = items.map((_, i) => {
      const g = svgEl('g', { class: 'gl-node', style: `--n:${i}` }, nodeGroup);
      return { g, halo: svgEl('circle', { class: 'gl-node__halo', r: 12 }, g), dot: svgEl('circle', { class: 'gl-node__dot', r: 4.5 }, g) };
    });
    // Pulse: two tails (long faint + short bright) and the orb.
    const pulse = svgEl('g', { class: 'gl-pulse' }, svg);
    const tailLong = svgEl('path', { class: 'gl-pulse__tail gl-pulse__tail--long' }, pulse);
    const tailShort = svgEl('path', { class: 'gl-pulse__tail gl-pulse__tail--short' }, pulse);
    const orb = svgEl('g', {}, pulse);
    svgEl('circle', { r: 12, fill: 'url(#gl-orb-grad)' }, orb);
    svgEl('circle', { r: 3.2, fill: '#eafff7' }, orb);
    // Invisible paths used only for measuring.
    const measure = svgEl('path', { fill: 'none', visibility: 'hidden' }, svg);
    const route = svgEl('path', { fill: 'none', visibility: 'hidden' }, svg);

    const geo = { ok: false, nodeLen: [], total: 0, mainLen: 0, points: [] };

    // Position of el relative to root, from layout offsets (transforms ignored).
    const rel = (el, root) => {
      let x = 0, y = 0, n = el;
      while (n && n !== root) { x += n.offsetLeft; y += n.offsetTop; n = n.offsetParent; }
      return { x, y };
    };

    // Smooth curve through points (Catmull-Rom converted to cubic Bezier).
    const smoothSegments = (p) => p.slice(1).map((b, k) => {
      const a = p[k], p0 = p[k - 1] || a, p3 = p[k + 2] || b, s = 6;
      return `C ${a.x + (b.x - p0.x) / s} ${a.y + (b.y - p0.y) / s} ${b.x - (p3.x - a.x) / s} ${b.y - (p3.y - a.y) / s} ${b.x} ${b.y}`;
    });

    const layout = () => {
      const m = mode();
      if (m === 'mobile') { geo.ok = false; return; }
      // The SVG fills its containing block: .gl-cam on desktop; on tablet the cam
      // is display: contents, so the positioned .gl-scene. (SVG has no offsetParent.)
      const root = m === 'desktop' ? cam : scene;
      const W = root.clientWidth, H = root.clientHeight;
      svg.setAttribute('viewBox', `0 0 ${W} ${H}`);

      let pts, mainSegs, loopD, labelAt = null;
      if (m === 'desktop') {
        // Project each card's top-centre through the scene perspective so the
        // node sits where the (translateZ-shifted) card actually appears.
        const cs = getComputedStyle(section);
        const P = parseFloat(cs.getPropertyValue('--gl-perspective')) || 1600;
        const oy = rig.clientHeight * ((parseFloat(cs.getPropertyValue('--gl-origin-y')) || 70) / 100);
        const ox = W / 2;
        pts = tabs.map((t, i) => {
          const r = rel(t, root);
          const z = motionOK() ? parseFloat(getComputedStyle(items[i]).getPropertyValue('--tz')) || 0 : 0;
          const f = P / (P - z);
          const x = ox + (r.x + t.offsetWidth / 2 - ox) * f;
          const y = oy + (r.y - oy) * f;
          return { x, y: y - TIMING.nodeLift };
        });
        mainSegs = smoothSegments(pts);
        // Loop arc 06 -> 01 over the row; control Y chosen so the peak lands on loopApex.
        const a = pts[COUNT - 1], b = pts[0];
        const apex = TIMING.loopApex;
        const cy = (apex - 0.125 * (a.y + b.y)) / 0.75;
        loopD = `M ${a.x} ${a.y} C ${a.x} ${cy} ${b.x} ${cy} ${b.x} ${b.y}`;
        labelAt = { x: (a.x + b.x) / 2, y: apex + 16 };
      } else {
        // Tablet snake: row 1 left to right, down the right side, row 2 right to
        // left (the grid places it that way), loop up the left side to 01.
        pts = tabs.map((t) => { const r = rel(t, root); return { x: r.x + t.offsetWidth / 2, y: r.y - TIMING.tabletNodeLift }; });
        const xr = W + 14, xl = -14, rad = 14;
        const p2 = pts[2], p3 = pts[3], p5 = pts[5], p0 = pts[0];
        mainSegs = [
          `L ${pts[1].x} ${pts[1].y}`,
          `L ${p2.x} ${p2.y}`,
          `L ${xr - rad} ${p2.y} Q ${xr} ${p2.y} ${xr} ${p2.y + rad} L ${xr} ${p3.y - rad} Q ${xr} ${p3.y} ${xr - rad} ${p3.y} L ${p3.x} ${p3.y}`,
          `L ${pts[4].x} ${pts[4].y}`,
          `L ${p5.x} ${p5.y}`
        ];
        loopD = `M ${p5.x} ${p5.y} L ${xl + rad} ${p5.y} Q ${xl} ${p5.y} ${xl} ${p5.y - rad} L ${xl} ${p0.y + rad} Q ${xl} ${p0.y} ${xl + rad} ${p0.y} L ${p0.x} ${p0.y}`;
      }

      const start = `M ${pts[0].x} ${pts[0].y}`;
      const mainD = `${start} ${mainSegs.join(' ')}`;
      // Length along the path at each node.
      geo.nodeLen = pts.map((_, i) => {
        if (i === 0) return 0;
        measure.setAttribute('d', `${start} ${mainSegs.slice(0, i).join(' ')}`);
        return measure.getTotalLength();
      });
      [track, glow, line].forEach((p) => p.setAttribute('d', mainD));
      loop.setAttribute('d', loopD);
      route.setAttribute('d', `${mainD} ${loopD}`);
      geo.mainLen = line.getTotalLength();
      geo.total = route.getTotalLength();
      geo.points = pts;
      [glow, line].forEach((p) => p.setAttribute('stroke-dasharray', `${geo.mainLen} ${geo.mainLen}`));
      svg.style.setProperty('--len', `${geo.mainLen}px`);

      grad.setAttribute('x1', pts[0].x); grad.setAttribute('y1', pts[0].y);
      grad.setAttribute('x2', pts[COUNT - 1].x); grad.setAttribute('y2', pts[COUNT - 1].y);
      nodes.forEach((n, i) => {
        for (const c of [n.halo, n.dot]) { c.setAttribute('cx', pts[i].x); c.setAttribute('cy', pts[i].y); }
      });
      label.style.display = labelAt ? '' : 'none';
      if (labelAt) { label.setAttribute('x', labelAt.x); label.setAttribute('y', labelAt.y); }

      const tail = Math.min(140, geo.total * 0.06);
      tailLong.setAttribute('d', route.getAttribute('d'));
      tailShort.setAttribute('d', route.getAttribute('d'));
      tailLong.setAttribute('stroke-dasharray', `${tail} ${geo.total + tail}`);
      tailShort.setAttribute('stroke-dasharray', `${tail * 0.45} ${geo.total + tail}`);
      geo.tail = tail;
      geo.ok = true;
      pulseState.L = clamp(pulseState.L, 0, geo.total);
      renderPulse();
    };

    const lightNode = (i) => nodes.forEach((n, k) => n.g.classList.toggle('is-lit', k === i));

    /* ----- EnergyPulse ----- */
    const pulseState = { on: false, mode: 'free', L: 0, from: 0, to: 0, t0: 0, dur: 0, after: 'free' };

    function renderPulse() {
      if (!geo.ok || !geo.total) return;
      const L = ((pulseState.L % geo.total) + geo.total) % geo.total;
      const pt = route.getPointAtLength(L);
      orb.setAttribute('transform', `translate(${pt.x.toFixed(2)} ${pt.y.toFixed(2)})`);
      tailLong.setAttribute('stroke-dashoffset', (geo.tail - L).toFixed(2));
      tailShort.setAttribute('stroke-dashoffset', (geo.tail * 0.45 - L).toFixed(2));
    }

    const pulse_ = {
      start() { pulseState.on = true; pulse.classList.add('is-on'); },
      stop() { pulseState.on = false; pulse.classList.remove('is-on'); },
      get on() { return pulseState.on; },
      // Glide forward to stage i (through the loop arc when going 06 -> 01).
      seek(i, after) {
        if (!geo.ok) return;
        const cur = ((pulseState.L % geo.total) + geo.total) % geo.total;
        let to = geo.nodeLen[i];
        if (to <= cur + 0.5) to += geo.total;
        const dist = to - cur;
        Object.assign(pulseState, {
          mode: 'seek', from: cur, to, t0: performance.now(), after: after || 'free',
          dur: clamp((dist / geo.total) * TIMING.pulseLoop, TIMING.pulseHopMin, TIMING.pulseHopMax)
        });
      },
      free() { pulseState.mode = 'free'; },
      step(now, dt) {
        if (!pulseState.on || !geo.ok) return false;
        if (pulseState.mode === 'free') {
          pulseState.L = (pulseState.L + (geo.total * dt) / TIMING.pulseLoop) % geo.total;
        } else if (pulseState.mode === 'seek') {
          const t = clamp((now - pulseState.t0) / pulseState.dur, 0, 1);
          pulseState.L = pulseState.from + (pulseState.to - pulseState.from) * easeInOut(t);
          if (t >= 1) { pulseState.L %= geo.total; pulseState.mode = pulseState.after; }
        }
        renderPulse();
        return pulseState.mode !== 'hold';
      }
    };

    return { layout, lightNode, pulse: pulse_, geo, rel };
  })();

  /* ======================================================================
     StageDetailPanel
     ====================================================================== */
  const detailPanel = {
    show(i) { details.forEach((d, k) => d && d.classList.toggle('is-current', k === i)); },
    setOpen(open) {
      panel.classList.toggle('is-open', open);
      panel.inert = !open;
    }
  };

  /* ======================================================================
     Selection (tabs) + active visuals
     ====================================================================== */
  const tour = { running: false, paused: false, elapsed: 0, hovered: false };

  function syncActive() {
    const m = mode();
    const show = m === 'mobile' || state.open || tour.running;
    items.forEach((li, k) => li.classList.toggle('is-active', show && k === state.index));
    board.classList.toggle('has-active', show && m === 'desktop');
    path.lightNode(show ? state.index : -1);
    tabs.forEach((t, k) => t.setAttribute('aria-expanded', String(state.open && k === state.index)));
    if (m === 'tablet') scene.dataset.openRow = state.open ? String(state.index < 3 ? 1 : 2) : '';
    else delete scene.dataset.openRow;
    placeSpot();
  }

  function placeSpot() {
    if (!spot || mode() !== 'desktop') return;
    const t = tabs[state.index];
    const r = path.rel(t, cam);
    const cs = getComputedStyle(section);
    const P = parseFloat(cs.getPropertyValue('--gl-perspective')) || 1600;
    const ox = cam.clientWidth / 2;
    const x = ox + (r.x + t.offsetWidth / 2 - ox) * (P / (P - 60)); // active card sits at translateZ(60px)
    spot.style.transform = `translateX(${x.toFixed(1)}px)`;
  }

  function select(i, opts = {}) {
    i = ((i % COUNT) + COUNT) % COUNT;
    const changed = i !== state.index;
    state.index = i;
    tabs.forEach((t, k) => {
      t.setAttribute('aria-selected', String(k === i));
      t.tabIndex = k === i ? 0 : -1;
    });
    detailPanel.show(i);
    if (countEl) countEl.textContent = String(i + 1).padStart(2, '0');
    dots.forEach((d, k) => d.classList.toggle('is-current', k === i));
    if (opts.focus) tabs[i].focus({ preventScroll: mode() === 'mobile' });
    if (opts.scroll && mode() === 'mobile') carousel.scrollTo(i, true);
    syncActive();
    if (changed && path.pulse.on && opts.source !== 'scroll') path.pulse.seek(i, opts.source === 'tour' ? 'hold' : 'free');
    wake();
  }

  function setOpen(open) {
    state.open = open;
    detailPanel.setOpen(open);
    syncActive();
  }

  /* ======================================================================
     TourController
     ====================================================================== */
  function setTourButton() {
    if (!tourBtn) return;
    tourBtn.querySelector('span').textContent = tour.running ? 'Pause tour' : 'Play tour';
    const icon = tourBtn.querySelector('i');
    if (icon) icon.className = tour.running ? 'fa-solid fa-pause' : 'fa-solid fa-play';
  }

  function startTour() {
    if (!motionOK()) return;
    tour.running = true;
    tour.elapsed = 0;
    select(0, { source: 'tour', scroll: true });
    if (mode() === 'desktop') setOpen(true);
    if (path.pulse.on) path.pulse.seek(0, 'hold');
    setTourButton();
    syncActive();
    wake();
  }

  function stopTour(finished) {
    if (!tour.running) return;
    tour.running = false;
    tour.elapsed = 0;
    path.pulse.free();
    setTourButton();
    syncActive();
    if (progressBar) {
      progressBar.style.transform = finished ? 'scaleX(1)' : 'scaleX(0)';
      if (finished) setTimeout(() => { if (!tour.running) progressBar.style.transform = 'scaleX(0)'; }, 700);
    }
  }

  function tourTick(dt) {
    if (!tour.running) return false;
    if (tour.hovered || !state.inView || !state.pageVisible) return false;
    tour.elapsed += dt;
    if (tour.elapsed >= TIMING.tourStep) {
      tour.elapsed = 0;
      if (state.index === COUNT - 1) {
        // Last stage: the pulse travels the loop arc back to 01 and the tour ends there.
        select(0, { source: 'tour', scroll: true });
        if (path.pulse.on) path.pulse.seek(0, 'free');
        stopTour(true);
        return false;
      }
      select(state.index + 1, { source: 'tour', scroll: true });
    }
    if (progressBar) progressBar.style.transform = `scaleX(${((state.index + tour.elapsed / TIMING.tourStep) / COUNT).toFixed(4)})`;
    return true;
  }

  function userInteracted() {
    state.interacted = true;
    stopTour(false);
  }

  /* ======================================================================
     StageCard tilt (pointer: fine, not mobile, motion allowed)
     ====================================================================== */
  const tiltOn = () => motionOK() && mq.fine.matches && mode() !== 'mobile';

  items.forEach((li, i) => {
    const card = cards[i], glare = glares[i];
    let rect = null, raf = 0, px = 0, py = 0, settleTimer = 0;

    const apply = () => {
      raf = 0;
      if (!rect) return;
      const nx = clamp((px - rect.left) / rect.width, 0, 1) - 0.5;
      const ny = clamp((py - rect.top) / rect.height, 0, 1) - 0.5;
      const persp = mode() === 'desktop' ? '' : 'perspective(900px) ';
      card.style.transform = `${persp}rotateX(${(-ny * 2 * TIMING.tiltMax).toFixed(2)}deg) rotateY(${(nx * 2 * TIMING.tiltMax).toFixed(2)}deg)`;
      if (glare) glare.style.transform = `translate(${(px - rect.left).toFixed(1)}px, ${(py - rect.top).toFixed(1)}px)`;
    };

    li.addEventListener('pointerenter', (e) => {
      if (e.pointerType !== 'mouse' || !tiltOn()) return;
      clearTimeout(settleTimer);
      rect = card.getBoundingClientRect();
      li.classList.add('is-hover');
      list.classList.add('has-hover');
      card.style.willChange = 'transform';
      card.style.transition = 'transform .14s ease-out';
    });
    li.addEventListener('pointermove', (e) => {
      if (!rect) return;
      px = e.clientX; py = e.clientY;
      if (!raf) raf = requestAnimationFrame(apply);
    });
    li.addEventListener('pointerleave', () => {
      if (!rect) return;
      rect = null;
      cancelAnimationFrame(raf); raf = 0;
      li.classList.remove('is-hover');
      if (!list.querySelector('.is-hover')) list.classList.remove('has-hover');
      card.style.transition = '';           // CSS: 600ms cubic-bezier(.22,1,.36,1) spring back
      card.style.transform = '';
      settleTimer = setTimeout(() => { card.style.willChange = ''; }, 650);
    });
  });

  function resetTilt() {
    cards.forEach((c) => { c.style.transform = ''; c.style.transition = ''; c.style.willChange = ''; });
    items.forEach((li) => li.classList.remove('is-hover'));
    list.classList.remove('has-hover');
  }

  /* ======================================================================
     Carousel (mobile coverflow)
     ====================================================================== */
  const carousel = (() => {
    let programmatic = false, timer = 0, raf = 0;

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

    const onScroll = () => {
      if (mode() !== 'mobile' || raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const best = measure();
        if (!programmatic && best !== state.index) select(best, { source: 'scroll' });
      });
    };
    list.addEventListener('scroll', onScroll, { passive: true });

    const endProgrammatic = () => { programmatic = false; };
    list.addEventListener('scrollend', endProgrammatic);

    return {
      scrollTo(i, smooth) {
        const li = items[i];
        const left = li.offsetLeft - list.offsetLeft + li.offsetWidth / 2 - list.clientWidth / 2;
        programmatic = true;
        clearTimeout(timer);
        timer = setTimeout(endProgrammatic, 900); // fallback where scrollend is unsupported
        list.scrollTo({ left, behavior: smooth && motionOK() ? 'smooth' : 'auto' });
      },
      refresh() { if (mode() === 'mobile') measure(); },
      clear() { items.forEach((li) => ['--cf-ry', '--cf-s', '--cf-o'].forEach((p) => li.style.removeProperty(p))); }
    };
  })();

  /* ======================================================================
     Camera: whole stage eases from rotateX(6deg) to 0 as you scroll (desktop)
     ====================================================================== */
  const camera = { cur: TIMING.camMax, target: TIMING.camMax };
  function cameraTarget() {
    const r = section.getBoundingClientRect();
    const vh = window.innerHeight || 1;
    const p = clamp((vh - r.top) / (vh * 0.5 + r.height * 0.5), 0, 1);
    camera.target = TIMING.camMax * (1 - p);
  }
  function cameraTick(dt) {
    if (mode() !== 'desktop' || !motionOK()) return false;
    const k = 1 - Math.exp(-dt / (TIMING.camLag / 3));
    camera.cur += (camera.target - camera.cur) * k;
    const settled = Math.abs(camera.target - camera.cur) < 0.01;
    if (settled) camera.cur = camera.target;
    cam.style.transform = `rotateX(${camera.cur.toFixed(3)}deg)`;
    return !settled;
  }
  window.addEventListener('scroll', () => { if (state.inView) { cameraTarget(); wake(); } }, { passive: true });

  /* ======================================================================
     Frame loop: one rAF drives pulse, tour progress and camera; it sleeps
     when there is nothing to animate, the section is off-screen or the tab
     is hidden.
     ====================================================================== */
  let rafId = 0, last = 0;
  function frame(now) {
    rafId = 0;
    const dt = last ? Math.min(64, now - last) : 16;
    last = now;
    if (!state.inView || !state.pageVisible) { last = 0; return; }
    const a = path.pulse.step(now, dt) && mode() !== 'mobile';
    const b = tourTick(dt);
    const c = cameraTick(dt);
    if (a || b || c || tour.running) rafId = requestAnimationFrame(frame);
    else last = 0;
  }
  function wake() {
    if (!rafId && state.inView && state.pageVisible && motionOK()) rafId = requestAnimationFrame(frame);
  }

  /* ======================================================================
     GrowthLoopSection: tabs, keyboard, intro, layout modes
     ====================================================================== */

  // Click / tap
  tabs.forEach((t, i) => t.addEventListener('click', () => {
    if (mode() === 'mobile' && i !== state.index) { select(i, { scroll: true }); setOpen(true); return; }
    if (i === state.index && state.open) { setOpen(false); return; }
    select(i);
    setOpen(true);
  }));

  // Keyboard: Left/Right (and Home/End) move between stages, Enter opens, Esc closes.
  list.addEventListener('keydown', (e) => {
    const k = e.key;
    let next = null;
    if (k === 'ArrowRight') next = state.index + 1;
    else if (k === 'ArrowLeft') next = state.index - 1;
    else if (k === 'Home') next = 0;
    else if (k === 'End') next = COUNT - 1;
    if (next !== null) {
      e.preventDefault();
      userInteracted();
      select(next, { focus: true, scroll: true });
      return;
    }
    if (k === 'Enter') { e.preventDefault(); userInteracted(); setOpen(true); }
  });
  board.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !state.open) return;
    const fromPanel = panel.contains(document.activeElement);
    setOpen(false);
    if (fromPanel) tabs[state.index].focus({ preventScroll: true });
  });

  // Any direct interaction stops the tour (except the tour button itself).
  board.addEventListener('pointerdown', (e) => { if (!e.target.closest('.gl-tour__btn')) userInteracted(); });
  list.addEventListener('wheel', (e) => { if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) userInteracted(); }, { passive: true });
  // Hovering the cards pauses the tour so nothing changes under the cursor.
  list.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') tour.hovered = true; });
  list.addEventListener('pointerleave', () => { tour.hovered = false; wake(); });

  if (tourBtn) tourBtn.addEventListener('click', () => {
    if (tour.running) { userInteracted(); return; }
    state.interacted = false;
    startTour();
  });

  // Heading: wrap each word in a mask span for the rise animation.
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

  function startIntro() {
    if (state.introStarted) return;
    state.introStarted = true;
    section.classList.add('is-in');
    if (!motionOK()) { section.classList.add('is-landed'); state.landed = true; return; }
    setTimeout(() => { path.pulse.start(); wake(); }, TIMING.pulseStart);
    setTimeout(() => {
      section.classList.add('is-landed');
      state.landed = true;
      if (!state.interacted && state.inView) startTour();
    }, TIMING.introDone);
  }

  // Layout: rebuild path, spot and carousel when size or mode changes.
  let layoutRaf = 0;
  function relayout() {
    if (layoutRaf) return;
    layoutRaf = requestAnimationFrame(() => {
      layoutRaf = 0;
      path.layout();
      placeSpot();
      carousel.refresh();
    });
  }

  function applyMode() {
    resetTilt();
    if (mode() !== 'desktop') cam.style.transform = '';
    if (mode() !== 'mobile') carousel.clear();
    else carousel.scrollTo(state.index, false);
    syncActive();
    relayout();
    cameraTarget();
    wake();
  }

  function applyMotionPreference() {
    const ok = motionOK();
    section.classList.toggle('is-armed', ok && !state.introStarted);
    if (tourEl) tourEl.hidden = !ok;
    if (!ok) {
      stopTour(false);
      path.pulse.stop();
      resetTilt();
      carousel.clear();
      cam.style.transform = '';
      section.classList.add('is-in', 'is-landed');
    }
    relayout();
  }

  /* ---------- Init ---------- */
  board.classList.add('is-live');
  detailPanel.setOpen(false);
  select(0);
  setTourButton();
  if (motionOK()) {
    splitHeading();
    section.classList.add('is-armed');
  } else {
    section.classList.add('is-in', 'is-landed');
    state.introStarted = true;
    state.landed = true;
  }
  if (tourEl) tourEl.hidden = !motionOK();
  path.layout();
  cameraTarget();
  if (mode() === 'desktop' && motionOK()) cam.style.transform = `rotateX(${camera.cur}deg)`;

  if ('ResizeObserver' in window) new ResizeObserver(relayout).observe(scene);
  else window.addEventListener('resize', relayout);
  mq.desktop.addEventListener('change', applyMode);
  mq.mobile.addEventListener('change', applyMode);
  mq.reduce.addEventListener('change', applyMotionPreference);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(relayout);

  document.addEventListener('visibilitychange', () => {
    state.pageVisible = !document.hidden;
    if (state.pageVisible) wake();
  });

  // Viewport: start the intro once (after two frames so the armed start
  // state is painted first), and pause pulse / tour while off-screen.
  const begin = () => requestAnimationFrame(() => requestAnimationFrame(() => {
    if ('IntersectionObserver' in window) {
      new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          state.inView = entry.isIntersecting;
          if (entry.isIntersecting && entry.intersectionRatio >= 0.15) startIntro();
          if (state.inView) { cameraTarget(); wake(); }
        });
      }, { threshold: [0, 0.15] }).observe(section);
    } else {
      state.inView = true;
      startIntro();
    }
  }));
  begin();
})();
