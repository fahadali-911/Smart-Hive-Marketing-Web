(() => {
  const body = document.body;
  const toggle = document.getElementById('mobile-toggle');
  const drawer = document.getElementById('mobile-nav-drawer');
  const backdrop = document.getElementById('mobile-nav-backdrop');
  const close = document.getElementById('drawer-close');
  const header = document.getElementById('siteHeader');

  const closeMenu = () => {
    body.classList.remove('menu-open');
    drawer?.classList.remove('is-open');
    backdrop?.classList.remove('is-open');
    toggle?.classList.remove('is-open');
    toggle?.setAttribute('aria-expanded', 'false');
    drawer?.setAttribute('aria-hidden', 'true');
  };

  const openMenu = () => {
    body.classList.add('menu-open');
    drawer?.classList.add('is-open');
    backdrop?.classList.add('is-open');
    toggle?.classList.add('is-open');
    toggle?.setAttribute('aria-expanded', 'true');
    drawer?.setAttribute('aria-hidden', 'false');
    close?.focus();
  };

  toggle?.addEventListener('click', () => drawer?.classList.contains('is-open') ? closeMenu() : openMenu());
  close?.addEventListener('click', closeMenu);
  backdrop?.addEventListener('click', closeMenu);
  drawer?.querySelectorAll('a').forEach(link => link.addEventListener('click', closeMenu));
  document.addEventListener('keydown', event => { if (event.key === 'Escape') closeMenu(); });
  window.addEventListener('scroll', () => header?.classList.toggle('scrolled', window.scrollY > 20), { passive: true });

})();

(() => {
  const form = document.getElementById('contact-form');
  if (!form) return;

  const params = new URLSearchParams(window.location.search);
  const tracked = ['source', 'plan', 'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'gclid', 'fbclid'];
  const clean = value => (value || '').replace(/[^a-zA-Z0-9 _.,:+\-\/]/g, '').slice(0, 160);

  tracked.forEach(name => {
    const field = form.elements.namedItem(name);
    if (field) field.value = clean(params.get(name));
  });

  const source = clean(params.get('source')).toLowerCase();
  const plan = clean(params.get('plan')).toLowerCase();
  const attribution = document.getElementById('contact-attribution');
  const service = form.elements.namedItem('service');

  if (source === 'aesthetics') {
    if (service && !service.value) service.value = 'Connected growth system';
    const plans = { basic: 'Basic ($299/month)', pro: 'Pro ($549/month)', ultra: 'Ultra (from $999/month)' };
    const planName = plans[plan] ? `${plans[plan]} package selected. ` : '';
    if (attribution) {
      attribution.textContent = `${planName}We'll use this inquiry for your free med spa growth audit.`;
      attribution.hidden = false;
    }
  }
})();
