// Follow-up probe for walk-standalone.mjs: (1) where the privacy-screen pixels differ from the live page,
// (2) which blob request WebKit reports as failed, and when.
import { createRequire } from 'node:module';
import { copyFileSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../..');
const pw = createRequire(resolve(root, 'marketing/loop-video/render/package.json'))('playwright');
const empty = mkdtempSync(join(tmpdir(), 'magiccut-probe-'));
const look = resolve(here, 'probe-shots'); // git-ignored scratch for eye checks
mkdirSync(look, { recursive: true });
copyFileSync(resolve(root, 'marketing/page/standalone/index.html'), join(empty, 'index.html'));
const oneUrl = pathToFileURL(join(empty, 'index.html')).href;
const liveUrl = pathToFileURL(resolve(root, 'marketing/page/index.html')).href;

// (1) privacy: element-only shots, and the full-screen shot with the row-3 clip hidden.
{
  const b = await pw.chromium.launch();
  const shots = {};
  for (const [k, url, offline] of [['one', oneUrl, true], ['live', liveUrl, false]]) {
    const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, offline });
    const p = await ctx.newPage();
    await p.goto(url, { waitUntil: 'load' });
    await p.waitForTimeout(1000);
    await p.$eval('.privacy', (el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await p.waitForTimeout(5000);
    shots[k] = {
      el: await p.$eval('.privacy', () => 0).then(() => p.locator('.privacy').screenshot()),
      full: await p.screenshot(),
      row3: await p.locator('section.row:nth-of-type(3) video').screenshot(),
      noRows: await (async () => { await p.addStyleTag({ content: 'section.row{visibility:hidden}' }); return p.screenshot(); })(),
      info: await p.evaluate(() => [...document.querySelectorAll('section.row video')].map((v) => {
        const r = v.getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), t: v.currentTime, src: v.currentSrc.slice(0, 40) };
      })),
    };
    writeFileSync(join(look, `${k}-privacy-full.png`), shots[k].full);
    writeFileSync(join(look, `${k}-row3-rest.png`), shots[k].row3);
    await ctx.close();
  }
  console.log('privacy element alone identical:', shots.one.el.equals(shots.live.el));
  console.log('full screen identical:', shots.one.full.equals(shots.live.full));
  console.log('full screen with rows hidden identical:', shots.one.noRows.equals(shots.live.noRows));
  console.log('one:', JSON.stringify(shots.one.info));
  console.log('live:', JSON.stringify(shots.live.info));
  console.log('full shots in', empty);
  await b.close();
}

// (2) WebKit: log every blob request and failure with a timestamp and the step we were on.
for (const [w, h] of [[1440, 900], [390, 844], [1440, 900], [820, 1180]]) {
  console.log(`webkit ${w}×${h}`);
  const b = await pw.webkit.launch();
  const ctx = await b.newContext({ viewport: { width: w, height: h }, offline: true });
  const p = await ctx.newPage();
  const t0 = Date.now();
  let step = 'load';
  const ids = await (async () => ({}))();
  p.on('requestfailed', (r) => console.log(`${Date.now() - t0} ms [${step}] FAILED ${r.url().slice(-8)} → ${r.failure()?.errorText}`));
  p.on('pageerror', (e) => console.log(`[${step}] page error ${e.message}`));
  p.on('console', (m) => { if (m.type() === 'error') console.log(`[${step}] console error ${m.text()}`); });
  await p.goto(oneUrl, { waitUntil: 'load' });
  const which = async () => console.log('  film', (await p.$eval('#film', (f) => f.currentSrc.slice(-8))),
    'rows', JSON.stringify(await p.$$eval('section.row video', (vs) => vs.map((v) => v.currentSrc.slice(-8)))));
  await p.waitForTimeout(5000);
  for (const [i, el] of (await p.$$('section.row')).entries()) { step = 'row' + (i + 1); await el.evaluate((e) => e.scrollIntoView({ block: 'center' })); await p.waitForTimeout(4300); }
  step = 'closing'; await p.$eval('.closing', (e) => e.scrollIntoView({ block: 'center' })); await p.waitForTimeout(2000);
  step = 'cta'; await p.click('#again'); await p.waitForTimeout(3000);
  await which();
  void ids;
  await b.close();
}
