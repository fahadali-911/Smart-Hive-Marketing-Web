#!/usr/bin/env node
/*
  Writes the git-ignored /form-config.js at deploy time from environment variables,
  so Git-based hosting (Vercel builds from GitHub) gets the file without it ever
  being committed. Node built-ins only; no dependencies.

    FORMSPREE_ENDPOINT   e.g. https://formspree.io/f/abc123
    TURNSTILE_SITE_KEY   the Turnstile *Site* Key (public). Never the Secret Key.

  Usage:  node scripts/write-form-config.js
  Exits with an error (and writes nothing) if a value is missing or invalid, so a
  production deploy can never ship placeholders or an empty configuration.
  On Vercel previews with no values set it exits cleanly without writing the file,
  and the forms show as unavailable there (smarthive-forms.js never submits from
  non-production hosts anyway).
  The rules match form-config-check.js. Values are never printed.
*/
const fs = require('fs');
const path = require('path');

const ENDPOINT = /^https:\/\/formspree\.io\/f\/[A-Za-z0-9]+$/;
const SITE_KEY = /^[0-9]x[A-Za-z0-9_-]{8,}$/;
const PLACEHOLDER = /YOUR_|PLACEHOLDER|<|>/i;

const endpoint = (process.env.FORMSPREE_ENDPOINT || '').trim();
const siteKey = (process.env.TURNSTILE_SITE_KEY || '').trim();
const vercelEnv = process.env.VERCEL_ENV || '';
// Vercel previews and `vercel dev` may run without values: no file is written and
// the site's forms show as unavailable. Production (and non-Vercel runs) must have both.
if (!endpoint && !siteKey && (vercelEnv === 'preview' || vercelEnv === 'development')) {
  console.log(`form-config.js not written for ${vercelEnv}: no values set, inquiry forms will be disabled.`);
  process.exit(0);
}
const problems = [];
if (!endpoint) problems.push('FORMSPREE_ENDPOINT is not set');
else if (PLACEHOLDER.test(endpoint) || !ENDPOINT.test(endpoint)) problems.push('FORMSPREE_ENDPOINT is not a valid https://formspree.io/f/<id> URL');
if (!siteKey) problems.push('TURNSTILE_SITE_KEY is not set');
else if (PLACEHOLDER.test(siteKey) || !SITE_KEY.test(siteKey)) problems.push('TURNSTILE_SITE_KEY does not look like a Turnstile site key');

if (problems.length) {
  console.error('form-config not written:\n  - ' + problems.join('\n  - '));
  process.exit(1);
}

const out = `/*
  SmartHive form integration settings — generated at deploy time by
  scripts/write-form-config.js. Git-ignored; do not commit.
*/
window.SmartHiveFormConfig = Object.freeze({
  formspreeEndpoint: ${JSON.stringify(endpoint)},
  turnstileSiteKey: ${JSON.stringify(siteKey)}
});
`;
fs.writeFileSync(path.resolve(__dirname, '..', 'form-config.js'), out);
console.log('form-config.js written (values not shown).');
