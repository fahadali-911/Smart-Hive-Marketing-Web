/*
  SmartHive inquiry forms: Formspree submission + Cloudflare Turnstile.

  Load order:  /form-config.js -> /form-config-check.js -> /smarthive-forms.js
  Any <form data-smarthive-form="name"> on the page is wired once. Optional data
  attributes point at the form's own markup:
    data-field=".contact-field"   data-field-error=".contact-error"
    data-status=".contact-status" data-submit=".contact-submit"
  and a <div data-turnstile></div> inside the form holds the security widget.

  Where it runs decides how it behaves:
    live     smarthivemarketing.com (and www): real Site Key, real Formspree POST.
    local    localhost / 127.0.0.1: Cloudflare's official test Site Keys and a mock
             transport; nothing is sent to Formspree. Test switches (local only):
             ?mockform=success|invalid|captcha|limit|network|malformed|server
             ?mockcaptcha=pass|block|interactive
    preview  any other host (e.g. Vercel previews): submissions disabled, email offered.

  Never logs form data or verification tokens. Success is shown only after
  Formspree answers { ok: true } (or the local mock does).
*/
(() => {
  if (window.SmartHiveFormHandler) return;

  const HOST = window.location.hostname;
  const LIVE = ['smarthivemarketing.com', 'www.smarthivemarketing.com'].includes(HOST);
  const LOCAL = ['localhost', '127.0.0.1', '::1', '[::1]'].includes(HOST);
  const MODE = LIVE ? 'live' : LOCAL ? 'local' : 'preview';
  const params = new URLSearchParams(window.location.search);

  // Cloudflare's documented test keys (always pass / always block / interactive). Local only.
  const TEST_SITE_KEYS = { pass: '1x00000000000000000000AA', block: '2x00000000000000000000AB', interactive: '3x00000000000000000000FF' };
  const TURNSTILE_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=__smarthiveTurnstileReady';
  const REQUEST_TIMEOUT = 20000;
  const SCRIPT_TIMEOUT = 15000;

  const MESSAGES = {
    verifying: 'Completing a quick security check…',
    ready: 'Security check complete. You can send your inquiry.',
    readyAgain: 'Security check complete. Please send your inquiry again.',
    submitting: 'Sending your inquiry…',
    success: 'Thank you. Your inquiry has been received and we will be in touch soon.',
    invalid: 'Please review the highlighted fields.',
    needToken: 'Please complete the security check before sending.',
    expired: 'The security check expired. Please complete it again before sending.',
    captchaFailed: 'The security check could not be verified. Please complete it again.',
    captchaUnavailable: 'The security check could not load. Please refresh the page, or',
    limit: 'We are receiving a high number of requests right now. Please try again in a few minutes, or',
    network: 'We could not reach our inquiry service. Your details are still here — please try again, or',
    rejected: 'We could not send your inquiry. Please try again, or',
    config: 'Our inquiry form is temporarily unavailable. Please',
    preview: 'Inquiries can only be sent from the live website. Please'
  };

  /* ---------- Turnstile script: loaded once per page ---------- */
  let turnstilePromise = null;
  const loadTurnstile = () => {
    if (turnstilePromise) return turnstilePromise;
    turnstilePromise = new Promise((resolve, reject) => {
      if (window.turnstile && typeof window.turnstile.render === 'function') { resolve(window.turnstile); return; }
      const timer = window.setTimeout(() => reject(new Error('turnstile-timeout')), SCRIPT_TIMEOUT);
      window.__smarthiveTurnstileReady = () => {
        window.clearTimeout(timer);
        if (window.turnstile && typeof window.turnstile.render === 'function') resolve(window.turnstile);
        else reject(new Error('turnstile-missing'));
      };
      const script = document.createElement('script');
      script.src = TURNSTILE_SRC;
      script.async = true;
      script.onerror = () => { window.clearTimeout(timer); reject(new Error('turnstile-load')); };
      document.head.appendChild(script);
    });
    return turnstilePromise;
  };

  /* ---------- Helpers ---------- */
  const businessEmailLink = () => {
    const source = document.querySelector('a.sh-email-link[href^="mailto:"]');
    if (!source) return null;
    const link = document.createElement('a');
    link.href = source.getAttribute('href');
    link.textContent = source.getAttribute('href').replace(/^mailto:/, '');
    return link;
  };
  const oneLine = value => value.replace(/\s+/g, ' ').trim();
  const multiLine = value => value.replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').replace(/\n{4,}/g, '\n\n\n').trim();
  const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  const PHONE = /^[+()\d\s.\-]{7,30}$/;

  /* ---------- Transport ---------- */
  const parseFormspree = async response => {
    let json = null;
    try { json = JSON.parse(await response.text()); } catch { json = null; }
    if (response.ok && json && json.ok === true) return { ok: true };
    if (response.status === 429) return { ok: false, kind: 'limit' };
    if (!json) return { ok: false, kind: response.ok ? 'malformed' : (response.status >= 500 ? 'server' : 'rejected') };
    const errors = Array.isArray(json.errors) ? json.errors : [];
    const text = errors.map(e => `${e.code || ''} ${e.message || ''}`).join(' ') + ' ' + (json.error || '');
    if (/captcha|turnstile/i.test(text)) return { ok: false, kind: 'captcha' };
    const fields = errors.filter(e => e && typeof e.field === 'string' && e.field);
    if (fields.length) return { ok: false, kind: 'invalid', fields };
    if (response.status >= 500) return { ok: false, kind: 'server' };
    return { ok: false, kind: 'rejected' };
  };

  const sendLive = async (endpoint, body) => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT);
    try {
      const response = await fetch(endpoint, { method: 'POST', body, headers: { Accept: 'application/json' }, credentials: 'omit', cache: 'no-store', signal: controller.signal });
      return await parseFormspree(response);
    } catch {
      return { ok: false, kind: 'network' };
    } finally {
      window.clearTimeout(timer);
    }
  };

  // Local mock: exercises the same response parsing without contacting Formspree.
  const sendMock = async () => {
    await new Promise(r => window.setTimeout(r, 600));
    const json = (status, payload) => new Response(JSON.stringify(payload), { status, headers: { 'Content-Type': 'application/json' } });
    switch (params.get('mockform')) {
      case 'invalid': return parseFormspree(json(422, { errors: [{ field: 'email', code: 'TYPE_EMAIL', message: 'should be an email' }] }));
      case 'captcha': return parseFormspree(json(422, { errors: [{ code: 'TURNSTILE_FAILED', message: 'CAPTCHA verification failed' }] }));
      case 'limit': return parseFormspree(json(429, { error: 'Too many requests' }));
      case 'server': return parseFormspree(json(503, { error: 'Service unavailable' }));
      case 'malformed': return parseFormspree(new Response('<html>ok</html>', { status: 200 }));
      case 'network': return { ok: false, kind: 'network' };
      default: return parseFormspree(json(200, { ok: true, next: '/thanks' }));
    }
  };

  /* ---------- One form ---------- */
  const setup = form => {
    if (form.dataset.shFormReady === 'true') return;
    form.dataset.shFormReady = 'true';

    const pick = (attr, fallback) => form.getAttribute(attr) || fallback;
    const wrapSel = pick('data-field', '.contact-field');
    const errSel = pick('data-field-error', '.contact-error');
    const status = form.querySelector(pick('data-status', '[role="status"]'));
    const submit = form.querySelector(pick('data-submit', '[type="submit"]'));
    const widgetBox = form.querySelector('[data-turnstile]');
    const formName = form.dataset.smarthiveForm || form.id || 'inquiry';
    const submitLabel = submit ? submit.innerHTML : '';

    let token = '';
    let widgetId = null;
    let busy = false;
    let available = false;
    let leadSent = false;
    let resendNeeded = false; // true after Formspree rejected the security check

    const setStatus = (state, text, offerEmail = false) => {
      form.dataset.state = state;
      if (!status) return;
      status.dataset.state = state;
      status.textContent = text;
      if (offerEmail) {
        const link = businessEmailLink();
        if (link) status.append(' email us at ', link, '.');
        else status.append(' contact us directly.');
      }
    };
    const setFieldError = (control, message = '') => {
      const wrap = control.closest(wrapSel);
      const error = wrap ? wrap.querySelector(errSel) : null;
      if (wrap) wrap.classList.toggle('has-error', Boolean(message));
      control.setAttribute('aria-invalid', message ? 'true' : 'false');
      if (error) error.textContent = message;
    };
    const controls = () => [...form.querySelectorAll('input, select, textarea')].filter(c => c.name && c.type !== 'hidden' && c.name !== '_gotcha' && !c.closest('[data-turnstile]'));
    const disable = (state, text) => {
      available = false;
      if (submit) submit.disabled = true;
      setStatus(state, text, true);
    };

    controls().forEach(control => {
      const clear = () => setFieldError(control);
      control.addEventListener('input', clear);
      control.addEventListener('change', clear);
    });

    const validate = () => {
      let first = null;
      controls().forEach(control => {
        const raw = control.value || '';
        const value = control.tagName === 'TEXTAREA' ? multiLine(raw) : oneLine(raw);
        const max = Number(control.getAttribute('maxlength')) || 0;
        let message = '';
        if (control.required && !value) message = 'Please complete this field.';
        else if (value && control.type === 'email' && (!EMAIL.test(value) || value.length > 254)) message = 'Please enter a valid email address.';
        else if (value && control.type === 'tel' && (!PHONE.test(value) || value.replace(/\D/g, '').length < 7)) message = 'Please enter a valid phone number.';
        else if (value && control.type === 'url' && !/^https?:\/\/[^\s.]+\.[^\s]{2,}$/i.test(value)) message = 'Please enter a valid website address, starting with https://.';
        else if (max && value.length > max) message = `Please keep this under ${max} characters.`;
        setFieldError(control, message);
        if (message && !first) first = control;
      });
      return first;
    };

    const payload = currentToken => {
      const data = new FormData(form);
      // Normalise text and drop empty optional attribution fields.
      for (const [key, value] of [...data.entries()]) {
        if (typeof value !== 'string') continue;
        const field = form.elements.namedItem(key);
        const clean = field && field.tagName === 'TEXTAREA' ? multiLine(value) : oneLine(value);
        if (!clean && key !== '_gotcha') data.delete(key); else data.set(key, clean);
      }
      const source = (data.get('source') || '').toString().toLowerCase();
      const brand = source === 'aesthetics' ? 'SmartHive Aesthetics' : 'SmartHive Marketing';
      const who = (data.get('business') || data.get('name') || 'New inquiry').toString().slice(0, 80);
      const plan = (data.get('plan') || '').toString();
      data.set('_subject', `${brand} inquiry${plan ? ` (${plan} plan)` : ''}: ${who}`);
      data.set('brand', brand);
      data.set('form_name', formName);
      data.set('page', window.location.pathname);
      data.set('submitted_at', new Date().toISOString());
      data.set('cf-turnstile-response', currentToken);
      return data;
    };

    const freshToken = () => {
      token = '';
      if (widgetId !== null && window.turnstile) { try { window.turnstile.reset(widgetId); } catch { /* widget gone */ } }
    };

    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (busy) return;
      if (!available) return; // the status already explains why and offers the email address

      const invalid = validate();
      if (invalid) { setStatus('invalid', MESSAGES.invalid); invalid.focus(); return; }

      let current = token;
      if (!current && widgetId !== null && window.turnstile) { try { current = window.turnstile.getResponse(widgetId) || ''; } catch { current = ''; } }
      if (!current) { setStatus('captcha', MESSAGES.needToken); return; }

      busy = true;
      leadSent = false;
      if (submit) { submit.disabled = true; submit.textContent = 'Sending…'; }
      setStatus('submitting', MESSAGES.submitting);

      resendNeeded = false;
      const body = payload(current);
      const result = MODE === 'live' ? await sendLive(window.SmartHiveForms.config.formspreeEndpoint, body) : await sendMock();

      freshToken(); // tokens are single-use: always get a new one for the next attempt
      busy = false;
      if (submit) { submit.disabled = false; submit.innerHTML = submitLabel; }

      if (result.ok) {
        // Keep the visitor's attribution (source, plan, UTM) for any follow-up inquiry.
        const hidden = [...form.querySelectorAll('input[type="hidden"]')].filter(i => i.name && !i.closest('[data-turnstile]')).map(i => [i, i.value]);
        form.reset();
        hidden.forEach(([input, value]) => { input.value = value; });
        controls().forEach(control => setFieldError(control));
        setStatus('success', MESSAGES.success);
        if (!leadSent) {
          leadSent = true;
          window.dataLayer = window.dataLayer || [];
          window.dataLayer.push({ event: 'generate_lead', form_id: formName, lead_source: body.get('source') || 'direct', selected_plan: body.get('plan') || null, brand: body.get('brand') });
        }
        return;
      }

      switch (result.kind) {
        case 'invalid': {
          let first = null;
          result.fields.forEach(({ field }) => {
            const control = form.elements.namedItem(field);
            if (control && control.setAttribute) { setFieldError(control, field === 'email' ? 'Please enter a valid email address.' : 'Please check this field.'); first = first || control; }
          });
          setStatus('invalid', MESSAGES.invalid);
          if (first) first.focus();
          break;
        }
        case 'captcha': resendNeeded = true; setStatus('captcha', MESSAGES.captchaFailed); break;
        case 'limit': setStatus('error', MESSAGES.limit, true); break;
        case 'network': setStatus('error', MESSAGES.network, true); break;
        default: setStatus('error', MESSAGES.rejected, true);
      }
    });

    /* Availability: configuration and environment first, then the security widget. */
    if (!window.SmartHiveForms || !window.SmartHiveForms.ok) { disable('unavailable', MESSAGES.config); return; }
    if (MODE === 'preview') { disable('unavailable', MESSAGES.preview); return; }
    if (!widgetBox) { disable('unavailable', MESSAGES.config); return; }

    const siteKey = MODE === 'live'
      ? window.SmartHiveForms.config.turnstileSiteKey
      : (TEST_SITE_KEYS[params.get('mockcaptcha')] || TEST_SITE_KEYS.pass);

    if (submit) submit.disabled = true;
    setStatus('verifying', MESSAGES.verifying);
    loadTurnstile().then(turnstile => {
      try {
        widgetId = turnstile.render(widgetBox, {
          sitekey: siteKey,
          action: formName.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32) || 'inquiry',
          theme: 'light',
          size: 'flexible',
          // A fresh token only replaces "verifying" or security-check messages; error,
          // validation and success messages stay visible.
          callback: value => {
            token = value; available = true; if (submit) submit.disabled = false;
            if (busy || !['verifying', 'captcha'].includes(form.dataset.state)) return;
            setStatus('ready', resendNeeded ? MESSAGES.readyAgain : MESSAGES.ready);
          },
          'expired-callback': () => { token = ''; setStatus('captcha', MESSAGES.expired); freshToken(); },
          'timeout-callback': () => { token = ''; setStatus('captcha', MESSAGES.expired); freshToken(); },
          'error-callback': () => { token = ''; setStatus('captcha', MESSAGES.captchaUnavailable, true); return true; }
        });
        available = true;
        if (submit) submit.disabled = false;
      } catch {
        disable('captcha', MESSAGES.captchaUnavailable);
      }
    }).catch(() => disable('captcha', MESSAGES.captchaUnavailable));
  };

  const init = () => document.querySelectorAll('form[data-smarthive-form]').forEach(setup);
  window.SmartHiveFormHandler = Object.freeze({ mode: MODE, init, setup });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
