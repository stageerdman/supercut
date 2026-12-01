// Dev aid: opens the real app with the demo seed, runs Magic and Review, saves screenshots and a DOM summary to
// work/probe/. Use it to check the staged app before a render.
import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import { serve } from './server.mjs';
import { buildSeed, bridgeScript } from './seed.mjs';

const out = new URL('./work/probe/', import.meta.url).pathname;
await mkdir(out, { recursive: true });
const srv = await serve();
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
page.on('pageerror', (e) => console.log('pageerror', e.message));
page.on('console', (m) => m.type() === 'error' && console.log('console', m.text()));
await page.addInitScript(bridgeScript(buildSeed(), { video: srv.url + '/marketing/loop-video/render/work/raw.webm' }));
await page.goto(srv.url + '/src/index.html');
await page.waitForTimeout(800);
await page.screenshot({ path: out + '0-home.png' });
await page.click('[data-card="demo"]');
await page.waitForTimeout(1000);
await page.screenshot({ path: out + '1-open.png' });
await page.click('#magic');
await page.waitForTimeout(500);
await page.screenshot({ path: out + '2-running.png' });
await page.evaluate(() => window.__magicDone());
await page.waitForTimeout(1000);
await page.screenshot({ path: out + '3-done.png' });
const info = await page.evaluate(() => ({
  status: document.querySelector('#status')?.outerHTML,
  time: document.querySelector('#time')?.outerHTML,
  magic: document.querySelector('#magic')?.outerHTML,
  review: document.querySelector('#review')?.outerHTML,
  cutBlocks: [...document.querySelectorAll('#timeline [data-cut]')].slice(0, 3).map((e) => e.outerHTML),
  nCutBlocks: document.querySelectorAll('#timeline [data-cut]').length,
  words: [...document.querySelectorAll('#transcript [id^="w-1-"]')].slice(0, 12).map((e) => e.outerHTML),
}));
await page.click('#review');
await page.waitForTimeout(800);
await page.screenshot({ path: out + '4-review.png' });
info.reviewBar = await page.evaluate(() => document.querySelector('#player-column')?.innerHTML.slice(0, 3000));
await writeFile(out + 'dom.json', JSON.stringify(info, null, 2));
await browser.close();
srv.close();
