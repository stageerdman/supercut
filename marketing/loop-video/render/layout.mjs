// Dev aid: the app's layout for the film (1440x900 window): rects of the player, its picture, the toolbar, the
// timeline, the transcript and the struck words after the run. To work/layout.json + work/layout_*.png.
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { serve } from './server.mjs';
import { buildSeed, bridgeScript } from './seed.mjs';

const here = (p) => new URL(p, import.meta.url).pathname;
mkdirSync(here('work'), { recursive: true });
const srv = await serve();
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
page.on('pageerror', (e) => console.log('pageerror', e.message));
await page.addInitScript(bridgeScript(buildSeed(), { video: srv.url + '/marketing/loop-video/render/work/raw.webm' }));
await page.goto(srv.url + '/src/index.html');
await page.waitForSelector('[data-card="demo"]');
await page.click('[data-card="demo"]');
await page.waitForTimeout(1200);
const layout = () => page.evaluate(() => {
  const r = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) }; };
  const q = (s) => r(document.querySelector(s));
  const v = document.getElementById('player');
  const pr = v.getBoundingClientRect();
  const k = Math.min(pr.width / (v.videoWidth || 1708), pr.height / (v.videoHeight || 1106));
  const pw = (v.videoWidth || 1708) * k, ph = (v.videoHeight || 1106) * k;
  const struck = [...document.querySelectorAll('[id^="w-1-"]')].filter((e) => getComputedStyle(e).textDecorationLine.includes('line-through')).map((e) => ({ id: e.id, t: e.textContent, ...r(e) }));
  const ids = [...new Set([...document.querySelectorAll('[id]')].map((e) => e.id))].filter((i) => !i.startsWith('w-1-'));
  return {
    player: q('#player'), picture: { x: pr.x + (pr.width - pw) / 2, y: pr.y + (pr.height - ph) / 2, w: pw, h: ph },
    video: [v.videoWidth, v.videoHeight], objectFit: getComputedStyle(v).objectFit,
    magic: q('#magic'), time: q('#time'), status: q('#status'), timeline: q('#timeline'), transcript: q('#transcript'),
    cuts: [...document.querySelectorAll('#timeline [data-cut]')].map(r), struck, ids,
    statusText: document.getElementById('status')?.textContent, timeText: document.getElementById('time')?.textContent,
  };
});
const before = await layout();
await page.screenshot({ path: here('work/layout_open.png') });
await page.click('#magic');
await page.waitForTimeout(300);
const running = await page.evaluate(() => document.getElementById('status')?.textContent);
await page.screenshot({ path: here('work/layout_running.png') });
await page.evaluate(() => window.__magicDone());
await page.waitForTimeout(1000);
const after = await layout();
await page.screenshot({ path: here('work/layout_done.png') });
const html = await page.evaluate(() => document.getElementById('transcript').innerHTML.slice(0, 2500));
const player = await page.evaluate(() => { const v = document.getElementById('player'); v.currentTime = 20.97; return new Promise((r) => setTimeout(() => r(v.currentTime), 800)); });
writeFileSync(here('work/layout.json'), JSON.stringify({ before, running, after, html, player }, null, 1));
console.log(html, '\nplayer after seek to 20.97:', player);
await browser.close();
srv.close();
