// Screenshot the one-liner hero mockup at desktop and phone size, on the poster frame, and report errors.
// Usage: node heroshot.mjs <file-or-url> <outDir>
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const [target, out] = process.argv.slice(2);
const url = /^https?:/.test(target) ? target : pathToFileURL(resolve(target)).href;
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
for (const [name, w, h, scale] of [['desktop', 1440, 900, 2], ['phone', 390, 844, 3]]) {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: scale });
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.on('requestfailed', (r) => errs.push('failed ' + r.url()));
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForTimeout(2500);
  const st = await page.evaluate(async () => {
    const v = document.querySelector('video');
    const played = !v.paused && v.currentTime > 0;
    v.pause(); v.currentTime = 0;
    await new Promise((r) => setTimeout(r, 400));
    const h1 = document.querySelector('h1').getBoundingClientRect();
    return { played, src: v.currentSrc.split('/').pop(), w: v.videoWidth, h1Lines: Math.round(h1.height / parseFloat(getComputedStyle(document.querySelector('h1')).lineHeight)), overflow: document.documentElement.scrollWidth > innerWidth, below: document.querySelector('video').getBoundingClientRect().bottom > innerHeight };
  });
  await page.screenshot({ path: `${out}/hero-${name}.png` });
  console.log(name, JSON.stringify(st), errs.length ? errs : 'no errors');
  await page.close();
}
await browser.close();
