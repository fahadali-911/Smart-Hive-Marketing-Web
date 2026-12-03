/*
  SmartHive form integration settings — TEMPLATE.

  Copy this file to form-config.js (same folder) and replace both placeholders.
  form-config.js is git-ignored; this template is the only version in the repo.

  Both values are PUBLIC frontend identifiers: anyone can see them in the browser.
  Never put the Turnstile Secret Key, Formspree API keys, SMTP or account
  credentials in this file. The Turnstile Secret Key lives only in the Formspree
  dashboard.

  Load order on a page:  /form-config.js  ->  /form-config-check.js  ->  form scripts
*/
window.SmartHiveFormConfig = Object.freeze({
  formspreeEndpoint: 'YOUR_FORMSPREE_ENDPOINT',
  turnstileSiteKey: 'YOUR_TURNSTILE_SITE_KEY'
});
