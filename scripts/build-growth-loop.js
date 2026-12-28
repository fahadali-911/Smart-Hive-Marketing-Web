#!/usr/bin/env node
/*
  Growth Loop: stamps the six stages from growth-loop.config.js into home.html.

  Generated blocks (never edit them by hand; the next build overwrites them):
    <!-- growth-loop:cards -->    the stage cards (tabs)
    <!-- growth-loop:details -->  the detail panels (tabpanels)
    <!-- growth-loop:dots -->     the mobile carousel dots

  Build:  node scripts/build-growth-loop.js          (part of npm run build:shared)
  Check:  node scripts/build-growth-loop.js --check  (part of npm run check)
*/
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const PAGE = path.join(ROOT, 'home.html');
const { stages } = require(path.join(ROOT, 'growth-loop.config.js'));

/* ---------- Validation: the layout is designed for exactly six stages ---------- */
const problems = [];
if (!Array.isArray(stages) || stages.length !== 6) problems.push('growth-loop.config.js: expected exactly 6 stages');
const seen = new Set();
(stages || []).forEach((s, i) => {
  const at = `stage ${i + 1}`;
  for (const key of ['id', 'number', 'title', 'description', 'icon', 'kpi', 'bottleneck']) {
    if (typeof s[key] !== 'string' || !s[key].trim()) problems.push(`${at}: missing "${key}"`);
  }
  if (s.id && !/^[a-z0-9-]+$/.test(s.id)) problems.push(`${at}: id must be lowercase letters, digits or dashes`);
  if (seen.has(s.id)) problems.push(`${at}: duplicate id "${s.id}"`);
  seen.add(s.id);
  if (!Array.isArray(s.tactics) || s.tactics.length !== 3) problems.push(`${at}: "tactics" needs exactly 3 items`);
  if (!Array.isArray(s.tools) || s.tools.length < 2 || s.tools.length > 4) problems.push(`${at}: "tools" needs 2 to 4 items`);
  (s.tools || []).forEach((t, j) => { if (!t || !t.label || !t.icon) problems.push(`${at}: tool ${j + 1} needs a label and an icon`); });
});
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }

/* ---------- Templates ---------- */
const esc = (v) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const cls = (v) => String(v).replace(/[^a-z0-9 -]/gi, '');

// Structure: tab button (.gl-pos: arc position) > .gl-pop (pop-up / push-back)
// > .gl-card (cursor tilt) > depth layers. --z is each layer's translateZ when the
// card is active; at rest growth-loop.css scales it down with --depth.
// Depths: icon 50px, title 32px, KPI chip 24px, description 16px, number row 8px.
const card = (s, i) => `          <li class="gl-item" role="presentation" style="--i:${i}">
            <button class="gl-pos" type="button" role="tab" id="gl-tab-${s.id}" aria-controls="gl-detail-${s.id}" aria-selected="${i === 0}" tabindex="${i === 0 ? 0 : -1}" aria-label="Stage ${esc(s.number)}: ${esc(s.title)}" aria-describedby="gl-desc-${s.id} gl-kpi-${s.id}">
              <span class="gl-pop">
                <span class="gl-card">
                  <span class="gl-card__glare" aria-hidden="true"><span></span></span>
                  <span class="gl-card__top gl-layer" style="--z:8px" aria-hidden="true"><span class="gl-num">${esc(s.number)}</span><span class="gl-rule"></span><span class="gl-label">Stage</span></span>
                  <span class="gl-icon gl-layer" style="--z:50px" aria-hidden="true"><i class="${cls(s.icon)}"></i></span>
                  <span class="gl-title gl-layer" style="--z:32px" aria-hidden="true">${esc(s.title)}</span>
                  <span class="gl-desc gl-layer" style="--z:16px" id="gl-desc-${s.id}">${esc(s.description)}</span>
                  <span class="gl-kpi gl-layer" style="--z:24px" id="gl-kpi-${s.id}"><span class="gl-kpi__k">Tracks</span> ${esc(s.kpi)}</span>
                </span>
              </span>
            </button>
          </li>`;

const detail = (s, i) => `              <div class="gl-detail${i === 0 ? ' is-current' : ''}" role="tabpanel" id="gl-detail-${s.id}" aria-labelledby="gl-tab-${s.id}" tabindex="0">
                <div class="gl-detail__head" style="--c:0">
                  <span class="gl-detail__num" aria-hidden="true">${esc(s.number)}</span>
                  <h3 class="gl-detail__title">${esc(s.title)}</h3>
                  <p class="gl-detail__lede">${esc(s.description)}</p>
                </div>
                <div class="gl-detail__grid">
                  <div class="gl-detail__col" style="--c:1"><h4 class="gl-detail__label">What we do</h4><ul class="gl-tactics">${s.tactics.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></div>
                  <div class="gl-detail__col" style="--c:2"><h4 class="gl-detail__label">Tools</h4><ul class="gl-tools">${s.tools.map((t) => `<li><i class="${cls(t.icon)}" aria-hidden="true"></i>${esc(t.label)}</li>`).join('')}</ul></div>
                  <div class="gl-detail__col" style="--c:3"><h4 class="gl-detail__label">What we measure</h4><p class="gl-measure">${esc(s.kpi)}</p></div>
                  <div class="gl-detail__col gl-detail__col--warn" style="--c:4"><h4 class="gl-detail__label">Common bottleneck</h4><p class="gl-bottleneck">${esc(s.bottleneck)}</p></div>
                </div>
              </div>`;

const blocks = {
  cards: stages.map(card).join('\n'),
  details: stages.map(detail).join('\n'),
  dots: stages.map((s, i) => `<span class="gl-dot${i === 0 ? ' is-current' : ''}"></span>`).join('')
};

/* ---------- Stamp ---------- */
const check = process.argv.includes('--check');
const before = fs.readFileSync(PAGE, 'utf8');
let html = before;
for (const [name, body] of Object.entries(blocks)) {
  const re = new RegExp(`(<!-- growth-loop:${name} -->)[\\s\\S]*?(<!-- /growth-loop:${name} -->)`);
  if (!re.test(html)) { console.error(`home.html: missing <!-- growth-loop:${name} --> markers`); process.exit(1); }
  const inline = name === 'dots';
  html = html.replace(re, (m, open, close) => inline ? `${open}${body}${close}` : `${open}\n${body}\n          ${close}`);
}

if (html === before) { console.log('growth loop: home.html up to date'); process.exit(0); }
if (check) { console.error('growth loop: home.html is out of date, run npm run build:shared'); process.exit(1); }
fs.writeFileSync(PAGE, html);
console.log('growth loop: updated home.html');
