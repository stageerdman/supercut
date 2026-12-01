// Dev aid: opens the real app (demo seed) at a window size and prints the geometry the picture crops need, plus a
// screenshot to work/probe-<w>x<h>.png.   node probe.mjs [w h] [--magic] [--review]
import { chromium } from './deps.mjs';
import { mkdirSync } from 'node:fs';
import { serve } from '../../loop-video/render/server.mjs';
import { buildSeed, bridgeScript } from '../../loop-video/render/seed.mjs';

const args = process.argv.slice(2);
const [w, h] = [Number(args[0]) || 1440, Number(args[1]) || 900];
const here = (p) => new URL(p, import.meta.url).pathname;
mkdirSync(here('work'), { recursive: true });
const srv = await serve();
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: w, height: h } });
page.on('pageerror', (e) => console.log('pageerror', e.message));
await page.addInitScript(bridgeScript(buildSeed(), { video: srv.url + '/marketing/loop-video/render/work/raw.webm' }));
await page.goto(srv.url + '/src/index.html');
await page.click('[data-card="demo"]');
await page.waitForTimeout(1200);
if (args.includes('--magic')) {
  await page.click('#magic');
  await page.waitForTimeout(300);
  await page.evaluate(() => window.__magicDone());
  await page.waitForTimeout(800);
}
if (args.includes('--review')) {
  await page.click('#review');
  await page.waitForTimeout(800);
}
const info = await page.evaluate(() => {
  const r = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return [Math.round(b.x), Math.round(b.y), Math.round(b.width), Math.round(b.height)]; };
  const q = (s) => document.querySelector(s);
  const words = [...document.querySelectorAll('[id^="w-1-"]')].map((e) => `${e.id.slice(4)}:${e.textContent}@${r(e).join(',')}`);
  return {
    transcript: r(q('#transcript')), timeline: r(q('#timeline')), player: r(q('#player')),
    reviewBar: r(q('[title^="Looks good"]')?.parentElement), approve: r(q('[title^="Looks good"]')),
    cuts: [...document.querySelectorAll('#timeline [data-cut]')].map(r),
    status: q('#status')?.textContent,
    words: words.join(' '),
  };
});
console.log(JSON.stringify(info, null, 1));
await page.screenshot({ path: here(`work/probe-${w}x${h}.png`) });
await browser.close();
srv.close();
