// Columbo's first-visitor walk of the ONE-FILE page (marketing/page/standalone/index.html).
// It copies the file alone into an empty temp folder, turns the network off, and walks it like a stranger at the same
// five sizes as walk.mjs, in Chromium and WebKit (Safari's engine). Next to it, it opens the live page
// (marketing/page/index.html with its asset folders) at the same size and compares: layout of every key element,
// identical pixels for the still parts, how fast things appear, and that every clip plays.
// Usage: node research/first-visitor/walk-standalone.mjs        (shots → research/first-visitor/standalone-shots/)
import { createRequire } from 'node:module';
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../..');
const pw = createRequire(resolve(root, 'marketing/loop-video/render/package.json'))('playwright');
const built = resolve(root, 'marketing/page/standalone/index.html');
const empty = mkdtempSync(join(tmpdir(), 'magiccut-one-file-'));
copyFileSync(built, join(empty, 'index.html'));
const folder = readdirSync(empty);
const oneUrl = pathToFileURL(join(empty, 'index.html')).href;
const liveUrl = pathToFileURL(resolve(root, 'marketing/page/index.html')).href;
const out = resolve(here, 'standalone-shots');
mkdirSync(out, { recursive: true });
console.log(`one file: ${(statSync(built).size / 1e6).toFixed(2)} MB, alone in ${empty} (folder holds: ${folder.join(', ')})`);

const sizes = [
  ['mbp-1440x900', 1440, 900, 2],
  ['mba-1280x800', 1280, 800, 2],
  ['ipad-820x1180', 820, 1180, 2],
  ['iphone-390x844', 390, 844, 3],
  ['small-360x740', 360, 740, 2],
];
const problems = [];
const flag = (where, what) => { problems.push(`${where}: ${what}`); console.log('  ✗ ' + what); };

// Timings measured inside the page: first paint, parsed, loaded, the film's first moving frame.
const TIMING = `(() => {
  window.__t = {};
  const f = () => document.getElementById('film');
  document.addEventListener('DOMContentLoaded', () => {
    __t.dcl = performance.now();
    f().addEventListener('playing', () => { __t.filmPlaying ??= performance.now(); });
    f().addEventListener('loadeddata', () => { __t.filmFrame ??= performance.now(); });
  });
  addEventListener('load', () => { __t.load = performance.now(); });
})();`;

const KEYS = ['#h1', '.hero .sub', '#film', '#pause', '#sound', 'section.row:nth-of-type(1)', 'section.row:nth-of-type(2)',
  'section.row:nth-of-type(3)', '.privacy', '.closing', '.closing img', '#again'];
const layout = (page) => page.evaluate((keys) => Object.fromEntries(keys.map((k) => {
  const el = document.querySelector(k);
  if (!el) return [k, null];
  const r = el.getBoundingClientRect();
  return [k, [r.x, r.y + scrollY, r.width, r.height].map((n) => Math.round(n))];
})), KEYS);

async function open(browser, url, w, h, s, offline) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: s, offline });
  const page = await ctx.newPage();
  const errs = [], asked = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  page.on('request', (r) => { const u = r.url(); if (!u.startsWith('data:') && !u.startsWith('blob:') && u !== url) asked.push(u); });
  page.on('requestfailed', (r) => { const u = r.url(); if (!u.startsWith('data:')) errs.push('failed: ' + u.slice(0, 80)); });
  await page.addInitScript(TIMING);
  const t0 = Date.now();
  await page.goto(url, { waitUntil: 'load' });
  const wall = Date.now() - t0;
  return { ctx, page, errs, asked, wall };
}

for (const engine of ['chromium', 'webkit']) {
  const browser = await pw[engine].launch();
  console.log(`\n=== ${engine} ===`);
  for (const [name, w, h, s] of sizes) {
    const where = `${engine} ${name}`;
    console.log(`\n${where}`);
    const one = await open(browser, oneUrl, w, h, s, true);
    const live = await open(browser, liveUrl, w, h, s, false);
    const p = one.page;

    // First five seconds, as a stranger sees them.
    await p.waitForTimeout(5000);
    await live.page.waitForTimeout(5000);
    if (engine === 'chromium') await p.screenshot({ path: resolve(out, `${name}-0-first5s.png`) });
    const first = await p.evaluate(() => {
      const f = document.getElementById('film');
      return { ...__t, paused: f.paused, t: +f.currentTime.toFixed(1), dur: +f.duration.toFixed(2), src: f.currentSrc.slice(0, 5),
        imgs: [...document.images].map((i) => i.complete && i.naturalWidth > 0), scrollW: document.documentElement.scrollWidth };
    });
    const ms = (n) => (n == null ? '—' : Math.round(n) + ' ms');
    console.log(`  load ${ms(first.load)} (wall ${one.wall} ms) · parsed ${ms(first.dcl)} · film first frame ${ms(first.filmFrame)} · film moving ${ms(first.filmPlaying)}`);
    console.log(`  film at 5 s: ${first.paused ? 'PAUSED' : 'playing'} t=${first.t}s of ${first.dur}s from ${first.src}…`);
    if (first.paused || first.t <= 0) flag(where, 'the hero film is not playing after 5 s');
    if (first.src !== 'blob:') flag(where, 'the film does not come from the file itself');
    if (first.imgs.some((ok) => !ok)) flag(where, `a picture did not load (${JSON.stringify(first.imgs)})`);
    if (first.scrollW > w) flag(where, `sideways scroll (${first.scrollW} > ${w})`);
    if (first.filmPlaying > 1500) flag(where, `the film takes ${Math.round(first.filmPlaying)} ms to start moving`);

    // Same layout as the live page?
    const [a, b] = [await layout(p), await layout(live.page)];
    const off = KEYS.filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]));
    if (off.length) flag(where, 'layout differs from the live page: ' + off.map((k) => `${k} ${JSON.stringify(a[k])} vs ${JSON.stringify(b[k])}`).join('; '));
    else console.log(`  ✓ layout matches the live page (${KEYS.length} elements, to the pixel)`);

    // Each row as it lands: clip starts, plays once, rests.
    const rows = await p.$$('section.row');
    for (let i = 0; i < rows.length; i++) {
      await rows[i].evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
      const t0 = Date.now();
      await p.waitForTimeout(800);
      if (engine === 'chromium') await p.screenshot({ path: resolve(out, `${name}-${i + 1}a-row-early.png`) });
      const early = await rows[i].evaluate((el) => { const v = el.querySelector('video'); return { t: +v.currentTime.toFixed(2), ready: v.readyState, src: v.currentSrc.slice(0, 5) }; });
      await p.waitForTimeout(3500);
      if (engine === 'chromium') await p.screenshot({ path: resolve(out, `${name}-${i + 1}b-row-rest.png`) });
      const rest = await rows[i].evaluate((el) => { const v = el.querySelector('video'); return { t: +v.currentTime.toFixed(2), dur: +v.duration.toFixed(2), paused: v.paused, ended: v.ended }; });
      console.log(`  row ${i + 1}: at 0.8 s t=${early.t} (ready ${early.ready}, ${early.src}) · at 4.3 s t=${rest.t}/${rest.dur} ${rest.paused ? 'resting' : 'still playing'}`);
      if (early.src !== 'blob:') flag(where, `row ${i + 1} clip has no embedded source`);
      if (early.t <= 0) flag(where, `row ${i + 1} clip had not started 0.8 s after it scrolled in`);
      if (!rest.paused) flag(where, `row ${i + 1} clip did not come to rest`);
    }

    // Still parts: identical pixels to the live page?
    for (const [sel, tag] of [['.privacy', '4-privacy'], ['.closing', '5-closing']]) {
      for (const pg of [p, live.page]) { await pg.$eval(sel, (el) => el.scrollIntoView({ block: 'center', behavior: 'instant' })); await pg.waitForTimeout(1200); }
      const [x, y] = [await p.screenshot(), await live.page.screenshot()];
      if (engine === 'chromium') await p.screenshot({ path: resolve(out, `${name}-${tag}.png`) });
      if (x.equals(y)) console.log(`  ✓ ${sel} is pixel-identical to the live page`);
      else flag(where, `${sel} differs from the live page in pixels`);
    }

    // "Watch it with sound" → back to the film, from 0, with sound.
    await p.click('#again');
    await p.waitForTimeout(1500);
    const after = await p.evaluate(() => { const f = document.getElementById('film'); const r = f.getBoundingClientRect(); return { top: Math.round(r.top), muted: f.muted, paused: f.paused, t: +f.currentTime.toFixed(1) }; });
    if (engine === 'chromium') await p.screenshot({ path: resolve(out, `${name}-6-after-cta.png`) });
    console.log(`  after "Watch it with sound": ${JSON.stringify(after)}`);
    if (after.muted || after.paused || after.t > 3) flag(where, 'the closing button did not replay the film with sound');

    if (one.asked.length) flag(where, 'the file asked for outside things: ' + one.asked.join(', '));
    if (one.errs.length) flag(where, 'errors: ' + one.errs.join(' | '));
    else console.log('  ✓ no errors, nothing asked from outside');
    await one.ctx.close();
    await live.ctx.close();
  }
  await browser.close();
}

// A slower phone: Chromium with the CPU slowed 4× (a mid-range phone) and 6× (an old one), at 390×844.
{
  const browser = await pw.chromium.launch();
  for (const rate of [4, 6]) {
    const { ctx, page, wall } = await (async () => {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, offline: true });
      const page = await ctx.newPage();
      const cdp = await ctx.newCDPSession(page);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate });
      await page.addInitScript(TIMING);
      await page.addInitScript(() => {
        new PerformanceObserver((l) => { for (const e of l.getEntries()) if (e.name === 'first-contentful-paint') __t.fcp = e.startTime; }).observe({ type: 'paint', buffered: true });
      });
      const t0 = Date.now();
      await page.goto(oneUrl, { waitUntil: 'load' });
      return { ctx, page, wall: Date.now() - t0 };
    })();
    await page.waitForTimeout(4000);
    const t = await page.evaluate(() => __t);
    const r = (n) => (n == null ? '—' : Math.round(n));
    console.log(`\nslow phone (CPU ÷${rate}), 390×844: first paint ${r(t.fcp)} ms · parsed ${r(t.dcl)} ms · load ${r(t.load)} ms (wall ${wall}) · film first frame ${r(t.filmFrame)} ms · moving ${r(t.filmPlaying)} ms`);
    // Row 1 decode under load.
    await page.$eval('section.row', (el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await page.waitForTimeout(800);
    const r1 = await page.$eval('section.row video', (v) => +v.currentTime.toFixed(2));
    console.log(`  row 1 clip 0.8 s after scrolling in: t=${r1}`);
    await ctx.close();
  }
  await browser.close();
}

console.log(problems.length ? `\n${problems.length} problem(s):\n- ` + problems.join('\n- ') : '\nNo problems found.');
