(() => {
  const trackedParams = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'gclid', 'fbclid'];
  const current = new URLSearchParams(window.location.search);

  document.querySelectorAll('a[data-ae-cta]').forEach(link => {
    const url = new URL(link.getAttribute('href'), window.location.origin);
    trackedParams.forEach(key => {
      const value = current.get(key);
      if (value && !url.searchParams.has(key)) url.searchParams.set(key, value);
    });
    link.href = `${url.pathname}${url.search}${url.hash}`;

    link.addEventListener('click', () => {
      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push({
        event: 'aesthetics_cta_click',
        cta_name: link.dataset.aeCta || 'unknown',
        selected_plan: link.dataset.aePlan || null
      });
    });
  });
})();

(() => {
  const elements = [...document.querySelectorAll('[data-ae-reveal]')];
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!elements.length || reduced || !('IntersectionObserver' in window)) return;

  document.documentElement.classList.add('ae-motion');
  const observer = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add('is-in');
      observer.unobserve(entry.target);
    });
  }, { threshold: 0.08, rootMargin: '0px 0px -5% 0px' });

  elements.forEach(element => observer.observe(element));
})();

(() => {
  const items = [...document.querySelectorAll('.ae-accordion details')];
  items.forEach(item => item.addEventListener('toggle', () => {
    if (!item.open) return;
    items.forEach(other => {
      if (other !== item) other.open = false;
    });
  }));
})();

// Website showcase: per-preview scroll progress and hint, plus mobile swipe dots.
(() => {
  const browsers = [...document.querySelectorAll('.ae-showcase .ae-browser')];
  browsers.forEach(browser => {
    const view = browser.querySelector('.ae-browser-view');
    const bar = browser.querySelector('.ae-browser-progress span');
    if (!view) return;
    let queued = false;
    const update = () => {
      queued = false;
      const max = view.scrollHeight - view.clientHeight;
      const ratio = max > 0 ? Math.min(1, view.scrollTop / max) : 1;
      if (bar) bar.style.width = `${(ratio * 100).toFixed(1)}%`;
      browser.classList.toggle('is-scrolled', view.scrollTop > 24);
      browser.classList.toggle('is-end', ratio > 0.98);
    };
    view.addEventListener('scroll', () => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(update);
    }, { passive: true });
    update();
  });

  const track = document.getElementById('ae-showcase-track');
  const dots = [...document.querySelectorAll('.ae-showcase-dots button')];
  const items = track ? [...track.children] : [];
  if (!track || !dots.length || items.length !== dots.length) return;

  const setActive = index => dots.forEach((dot, i) => dot.setAttribute('aria-current', i === index ? 'true' : 'false'));
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  dots.forEach((dot, index) => dot.addEventListener('click', () => {
    const item = items[index];
    const offset = item.getBoundingClientRect().left - track.getBoundingClientRect().left;
    track.scrollTo({ left: track.scrollLeft + offset - (track.clientWidth - item.clientWidth) / 2, behavior: reduced ? 'auto' : 'smooth' });
    setActive(index);
  }));

  if (!('IntersectionObserver' in window)) return;
  const observer = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (entry.isIntersecting && entry.intersectionRatio >= 0.6) setActive(items.indexOf(entry.target));
    });
  }, { root: track, threshold: [0.6] });
  items.forEach(item => observer.observe(item));
})();

// Treatments: switch the image to the treatment being hovered, focused or tapped.
(() => {
  const rows = [...document.querySelectorAll('.ae-treatment')];
  const images = [...document.querySelectorAll('#ae-treatment-visual img')];
  if (!rows.length || !images.length) return;

  const activate = key => {
    rows.forEach(row => {
      const on = row.dataset.treatment === key;
      row.classList.toggle('is-active', on);
      row.querySelector('button')?.setAttribute('aria-pressed', String(on));
    });
    images.forEach(img => {
      const on = img.dataset.treatment === key;
      img.classList.toggle('is-active', on);
      if (on) img.removeAttribute('aria-hidden'); else img.setAttribute('aria-hidden', 'true');
    });
  };

  rows.forEach(row => {
    const key = row.dataset.treatment;
    // Mouse hover previews a treatment; touch relies on the tap (click) below.
    row.addEventListener('pointerenter', event => { if (event.pointerType === 'mouse') activate(key); });
    row.querySelector('button')?.addEventListener('focus', () => activate(key));
    row.querySelector('button')?.addEventListener('click', () => activate(key));
  });
})();

// Roadmap: draw the progress line and activate milestones once, when the roadmap comes into view.
(() => {
  const track = document.getElementById('ae-roadmap-track');
  if (!track) return;
  // In the vertical layout, end the line at the last milestone rather than the bottom of the last card.
  const lastNode = track.querySelector('.ae-phase:last-child .ae-phase-node');
  const fitLine = () => {
    if (!lastNode) return;
    const t = track.getBoundingClientRect(), n = lastNode.getBoundingClientRect();
    track.style.setProperty('--ae-line-end', Math.max(0, Math.round(t.bottom - (n.top + n.height / 2))) + 'px');
  };
  fitLine();
  if ('ResizeObserver' in window) new ResizeObserver(fitLine).observe(track); else window.addEventListener('resize', fitLine);
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduced || !('IntersectionObserver' in window)) { track.classList.add('is-drawn'); return; }
  const observer = new IntersectionObserver(entries => {
    if (!entries.some(entry => entry.isIntersecting)) return;
    track.classList.add('is-drawn');
    observer.disconnect();
  }, { threshold: 0.2 });
  observer.observe(track);
})();

// Pricing: left-to-right card entrance, and the compact comparison accordion.
(() => {
  const grid = document.getElementById('ae-price-grid');
  const cards = grid ? [...grid.querySelectorAll('.ae-price-card')] : [];
  const motion = document.documentElement.classList.contains('ae-motion');
  if (!cards.length || !motion || !('IntersectionObserver' in window)) {
    cards.forEach(card => card.classList.add('is-in'));
  } else {
    // Replayable: play when ~20% is visible; reset only once it has fully left the viewport,
    // so small scroll movements never restart it while it is on screen.
    const watch = (target, onShow, onHide, enterRatio) => {
      const observer = new IntersectionObserver(entries => entries.forEach(entry => {
        if (entry.isIntersecting && entry.intersectionRatio >= enterRatio) onShow();
        else if (!entry.isIntersecting) onHide();
      }), { threshold: [0, enterRatio] });
      observer.observe(target);
      return observer;
    };
    const stacked = window.matchMedia('(max-width: 900px)').matches;
    if (stacked) {
      // Phones and tablets: each card fades up on its own, in Basic, Pro, Ultra order.
      cards.forEach(card => watch(card, () => card.classList.add('is-in'), () => card.classList.remove('is-in'), 0.15));
    } else {
      // Three columns: one trigger for the grid; CSS staggers Basic, Pro, Ultra.
      watch(grid, () => cards.forEach(card => card.classList.add('is-in')), () => cards.forEach(card => card.classList.remove('is-in')), 0.2);
    }
  }

  const toggle = document.querySelector('.ae-compare-toggle');
  const panel = document.getElementById('ae-compare-panel');
  if (!toggle || !panel) return;
  document.documentElement.classList.add('ae-js');
  const label = toggle.querySelector('.ae-compare-label');
  const cats = [...panel.querySelectorAll('.ae-compare-cat')];

  const openCat = target => cats.forEach(cat => {
    const on = cat === target;
    cat.classList.toggle('is-open', on);
    cat.querySelector('.ae-compare-cat-btn').setAttribute('aria-expanded', String(on));
  });

  toggle.addEventListener('click', () => {
    const open = toggle.getAttribute('aria-expanded') !== 'true';
    toggle.setAttribute('aria-expanded', String(open));
    panel.classList.toggle('is-open', open);
    label.textContent = open ? label.dataset.open : label.dataset.closed;
    if (open) openCat(cats[0]);
  });

  cats.forEach(cat => cat.querySelector('.ae-compare-cat-btn').addEventListener('click', () => {
    if (cat.classList.contains('is-open')) {
      cat.classList.remove('is-open');
      cat.querySelector('.ae-compare-cat-btn').setAttribute('aria-expanded', 'false');
    } else {
      openCat(cat);
    }
  }));
})();

// Why SmartHive: replayable entrance. Plays at ~20% visibility, resets only once fully out of view.
(() => {
  const groups = [...document.querySelectorAll('[data-why-group]')];
  const all = [...document.querySelectorAll('[data-why-anim]')];
  if (!all.length) return;
  const motion = document.documentElement.classList.contains('ae-motion');
  if (!motion || !('IntersectionObserver' in window)) { all.forEach(el => el.classList.add('is-in')); return; }
  const watch = (target, items, ratio) => {
    new IntersectionObserver(entries => entries.forEach(entry => {
      if (entry.isIntersecting && entry.intersectionRatio >= ratio) items.forEach(el => el.classList.add('is-in'));
      else if (!entry.isIntersecting) items.forEach(el => el.classList.remove('is-in'));
    }), { threshold: [0, ratio] }).observe(target);
  };
  if (window.matchMedia('(max-width: 900px)').matches) {
    all.forEach(el => watch(el, [el], 0.15));
  } else {
    groups.forEach(group => watch(group, [...group.querySelectorAll('[data-why-anim]')], 0.2));
  }
})();

// SmartHive system motion graphic: a 6s timeline (+ hold) that loops while visible,
// pauses and rewinds when the section leaves, and has a pause/play control.
(() => {
  const stage = document.getElementById('ae-vid');
  if (!stage) return;
  const control = document.querySelector('.ae-vid-control');
  const bar = document.querySelector('.ae-msys-progress span');
  const svgs = [...stage.querySelectorAll('svg')];
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Without motion support the finished frame (the default markup state) stays on screen.
  if (reduced || !('IntersectionObserver' in window) || !window.requestAnimationFrame) return;

  const STEPS = ['s1', 'a-sig', 'p1', 's2', 'b-cursor', 'b-click', 's3', 'p2', 'c-chip1', 's4', 'p3', 'd-t1', 'c-chip2', 'd-t2', 'd-t3', 's5', 'p4', 'e-slot', 'c-chip3', 'e-confirm', 's6', 'f-tag'];
  const add = (...names) => stage.classList.add(...names);
  const cam = key => { stage.dataset.cam = key; };
  const motion = seg => svgs.forEach(svg => svg.querySelectorAll('.ae-vdot--' + seg + ' animateMotion').forEach(anim => { try { anim.beginElement(); } catch (e) { /* SMIL unsupported: dots stay hidden */ } }));
  const LENGTH = 6000, LOOP = 7900;
  const events = [
    [0, () => { cam('a'); add('s1'); }],
    [250, () => add('a-sig')],
    [500, () => { add('p1'); motion('p1'); }],
    [1000, () => { cam('b'); add('s2'); }],
    [1250, () => add('b-cursor')],
    [1750, () => add('b-click')],
    [2000, () => { cam('c'); add('s3', 'p2'); motion('p2'); stage.classList.remove('b-cursor'); }],
    [2400, () => add('c-chip1')],
    [3000, () => { cam('d'); add('s4', 'p3'); motion('p3'); }],
    [3300, () => add('d-t1')],
    [3450, () => add('c-chip2')],
    [3550, () => add('d-t2')],
    [3800, () => add('d-t3')],
    [4000, () => { cam('e'); add('s5', 'p4'); motion('p4'); }],
    [4450, () => add('e-slot')],
    [4600, () => add('c-chip3')],
    [4750, () => add('e-confirm')],
    [5000, () => { cam('all'); add('s6'); }],
    [5250, () => add('f-tag')],
    [7400, () => add('is-fading')]
  ];

  let t = 0, next = 0, playing = false, userPaused = false, last = 0, raf = 0;
  const rewind = () => {
    stage.classList.add('is-instant');
    stage.classList.remove(...STEPS, 'is-fading');
    cam('a');
    t = 0; next = 0;
    if (bar) bar.style.width = '0%';
    void stage.offsetWidth;
    stage.classList.remove('is-instant');
  };
  const tick = now => {
    if (!playing) return;
    t += Math.min(now - last, 250);
    last = now;
    while (next < events.length && events[next][0] <= t) events[next++][1]();
    if (bar) bar.style.width = Math.min(100, (t / LENGTH) * 100).toFixed(2) + '%';
    if (t >= LOOP) rewind();
    raf = requestAnimationFrame(tick);
  };
  const setControl = () => {
    if (!control) return;
    control.setAttribute('aria-label', playing ? 'Pause animation' : 'Play animation');
    control.innerHTML = '<i class="fa-solid ' + (playing ? 'fa-pause' : 'fa-play') + '" aria-hidden="true"></i>';
  };
  const play = () => {
    if (playing) return;
    playing = true;
    stage.classList.remove('is-paused');
    svgs.forEach(svg => svg.unpauseAnimations && svg.unpauseAnimations());
    last = performance.now();
    raf = requestAnimationFrame(tick);
    setControl();
  };
  const pause = () => {
    playing = false;
    cancelAnimationFrame(raf);
    stage.classList.add('is-paused');
    svgs.forEach(svg => svg.pauseAnimations && svg.pauseAnimations());
    setControl();
  };

  stage.classList.add('is-live');
  rewind();
  if (control) {
    control.hidden = false;
    control.addEventListener('click', () => {
      if (playing) { userPaused = true; pause(); } else { userPaused = false; play(); }
    });
  }
  setControl();

  // Play when 40% visible; when it fully leaves, pause and rewind so it starts fresh on return.
  new IntersectionObserver(entries => entries.forEach(entry => {
    if (entry.isIntersecting && entry.intersectionRatio >= 0.4) { if (!userPaused) play(); }
    else if (!entry.isIntersecting) { pause(); rewind(); }
  }), { threshold: [0, 0.4] }).observe(stage);
})();

// Growth problems: waterfall entrance, once per visit. One trigger for the grid on
// tablet/desktop; on phones each card (and the CTA) is revealed as it arrives.
(() => {
  const flow = document.getElementById('ae-pflow');
  if (!flow) return;
  const motion = document.documentElement.classList.contains('ae-motion');
  if (!motion || !('IntersectionObserver' in window)) { flow.classList.add('is-in'); return; }
  if (window.matchMedia('(max-width: 680px)').matches) {
    const items = [...flow.querySelectorAll('.ae-pcard, .ae-pcta')];
    const each = new IntersectionObserver(entries => entries.forEach(entry => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add('is-in');
      each.unobserve(entry.target);
      if (items.every(item => item.classList.contains('is-in'))) each.disconnect();
    }), { threshold: 0.15 });
    items.forEach(item => each.observe(item));
  } else {
    const once = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      flow.classList.add('is-in');
      once.disconnect();
    }, { threshold: 0.12 });
    once.observe(flow);
  }
})();
