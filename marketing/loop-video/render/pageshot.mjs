// Open the published page in a real browser at a few screen sizes; screenshot it and report whether the video plays.
// Usage: node pageshot.mjs <url> <outDir>
import { chromium, webkit } from 'playwright';
import { mkdirSync } from 'node:fs';
const [url, out] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const sizes = [['desktop', 1440, 900], ['phone', 390, 844], ['ultrawide', 2560, 1080]];
for (const [engineName, engine] of [['chromium', chromium], ['webkit', webkit]]) {
  let browser;
  try { browser = await engine.launch(); } catch (e) { console.log(engineName, 'unavailable:', e.message.split('\n')[0]); continue; }
  for (const [name, w, h] of sizes) {
    const page = await browser.newPage({ viewport: { width: w, height: h } });
    const errs = [];
    page.on('pageerror', (e) => errs.push(e.message));
    page.on('requestfailed', (r) => errs.push('failed ' + r.url()));
    await page.goto(url, { waitUntil: 'load' });
    await page.waitForTimeout(3500);
    const st = await page.evaluate(() => {
      const v = document.querySelector('video');
      return { t: +v.currentTime.toFixed(2), paused: v.paused, muted: v.muted, src: v.currentSrc.split('/').pop(), w: v.videoWidth, err: v.error && v.error.code };
    });
    await page.screenshot({ path: `${out}/${engineName}-${name}.png` });
    await page.click('#s');
    const after = await page.evaluate(() => ({ muted: document.querySelector('video').muted, pressed: document.querySelector('#s').getAttribute('aria-pressed') }));
    console.log(engineName, name, JSON.stringify(st), 'after click', JSON.stringify(after), errs.length ? errs : 'no errors');
    await page.close();
  }
  await browser.close();
}
