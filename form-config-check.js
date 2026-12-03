/*
  SmartHive form configuration check.

  Reads window.SmartHiveFormConfig (set by the git-ignored /form-config.js) and
  exposes one read-only object, window.SmartHiveForms:

    SmartHiveForms.ok        true only when both values are present and valid
    SmartHiveForms.config    the frozen settings when ok, otherwise null
    SmartHiveForms.errors    error codes (never the values themselves)

  Form scripts must check SmartHiveForms.ok before submitting, and show a
  configuration error instead of a success message when it is false.

  The rules here match scripts/write-form-config.js.
*/
(() => {
  const ENDPOINT = /^https:\/\/formspree\.io\/f\/[A-Za-z0-9]+$/;
  const SITE_KEY = /^[0-9]x[A-Za-z0-9_-]{8,}$/;
  const PLACEHOLDER = /YOUR_|PLACEHOLDER|<|>/i;

  const raw = window.SmartHiveFormConfig;
  const errors = [];

  if (!raw || typeof raw !== 'object') {
    errors.push('config-missing');
  } else {
    const endpoint = typeof raw.formspreeEndpoint === 'string' ? raw.formspreeEndpoint.trim() : '';
    const siteKey = typeof raw.turnstileSiteKey === 'string' ? raw.turnstileSiteKey.trim() : '';

    if (!endpoint) errors.push('endpoint-missing');
    else if (PLACEHOLDER.test(endpoint)) errors.push('endpoint-placeholder');
    else if (!endpoint.startsWith('https://')) errors.push('endpoint-not-https');
    else if (!/^https:\/\/formspree\.io\//.test(endpoint)) errors.push('endpoint-not-formspree');
    else if (!ENDPOINT.test(endpoint)) errors.push('endpoint-bad-format');

    if (!siteKey) errors.push('sitekey-missing');
    else if (PLACEHOLDER.test(siteKey)) errors.push('sitekey-placeholder');
    else if (!SITE_KEY.test(siteKey)) errors.push('sitekey-bad-format');
  }

  const ok = errors.length === 0;
  if (!ok) {
    // Error codes only: never print configuration values or visitor data.
    console.error('SmartHive forms: configuration invalid (' + errors.join(', ') + '). Form submissions are disabled.');
  }

  Object.defineProperty(window, 'SmartHiveForms', {
    value: Object.freeze({ ok, config: ok ? raw : null, errors: Object.freeze(errors.slice()) }),
    writable: false,
    configurable: false
  });
})();
