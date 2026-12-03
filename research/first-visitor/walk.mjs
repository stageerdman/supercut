// Columbo's first-visitor walk: opens the page like a stranger and takes the shots a stranger would see.
// Usage: node research/first-visitor/walk.mjs
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../..');
const { chromium } = createRequire(resolve(root, 'marketing/loop-video/render/package.json'))('playwright');
const url = pathToFileURL(resolve(root, 'marketing/page/index.html')).href;
const out = resolve(here, 'shots');
mkdirSync(out, { recursive: true });

const sizes = [
  ['mbp-1440x900', 1440, 900, 2],
  ['mba-1280x800', 1280, 800, 2],
  ['ipad-820x1180', 820, 1180, 2],
  ['iphone-390x844', 390, 844, 3],
  ['small-360x740', 360, 740, 2],
];
const browser = await chromium.launch();
for (const [name, w, h, s] of sizes) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: s });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForTimeout(5000); // the five-second test
  await page.screenshot({ path: resolve(out, `${name}-0-first5s.png`) });
  const info = await page.evaluate(() => {
    const f = document.getElementById('film');
    const r = f.getBoundingClientRect();
    const sub = document.querySelector('.hero .sub').getBoundingClientRect();
    return {
      filmTop: Math.round(r.top), filmBottom: Math.round(r.bottom), vh: innerHeight,
      filmVisiblePct: Math.round(100 * Math.max(0, Math.min(innerHeight, r.bottom) - Math.max(0, r.top)) / r.height),
      subBottom: Math.round(sub.bottom), paused: f.paused, t: f.currentTime.toFixed(1), dur: f.duration,
      scrollW: document.documentElement.scrollWidth, w: innerWidth,
      docH: document.documentElement.scrollHeight,
    };
  });
  console.log(name, JSON.stringify(info), errs.length ? 'ERRORS ' + errs.join(' | ') : '');
  // Each row as it lands: scroll so the row is centred, wait for the clip (3 s), shoot.
  const rows = await page.$$('section.row');
  for (let i = 0; i < rows.length; i++) {
    await rows[i].evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await page.waitForTimeout(800);
    await page.screenshot({ path: resolve(out, `${name}-${i + 1}a-row-early.png`) });
    await page.waitForTimeout(3500);
    await page.screenshot({ path: resolve(out, `${name}-${i + 1}b-row-rest.png`) });
  }
  await page.$eval('.privacy', (el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await page.waitForTimeout(600);
  await page.screenshot({ path: resolve(out, `${name}-4-privacy.png`) });
  await page.$eval('.closing', (el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await page.waitForTimeout(800);
  await page.screenshot({ path: resolve(out, `${name}-5-closing.png`) });
  await page.click('#again');
  await page.waitForTimeout(1500);
  const after = await page.evaluate(() => { const f = document.getElementById('film'); const r = f.getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), muted: f.muted, paused: f.paused, t: f.currentTime.toFixed(1) }; });
  await page.screenshot({ path: resolve(out, `${name}-6-after-cta.png`) });
  console.log('  after CTA', JSON.stringify(after));
  await ctx.close();
}
await browser.close();
