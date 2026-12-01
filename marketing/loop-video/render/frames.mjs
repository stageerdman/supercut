// Step 2 of a render: the app shots (2-8) as PNG frames, 1920x1080, 60 fps, into work/frames/app_00000.png...
// The real app (src/) runs in director.html's iframe with the seed's fake Tauri bridge; this script presses the
// real buttons at the storyboard's times and paints camera, pointer, tooltip and supers per frame.
//   node frames.mjs                 every app frame
//   node frames.mjs --at 6.3 9.8    stills only, to work/stills/at_6.30.png ...
//   node frames.mjs --overlays      the caption and end-super layers for the footage, to work/overlays/
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { serve } from './server.mjs';
import { bridgeScript } from './seed.mjs';
import { FPS, seed, SHOTS, EV, SUPERS, CAPTIONS, JOINS, PAUSED_AT, APP_FROM, APP_TO, CLEAN_AT, cleanToSource } from './film.mjs';

const here = (p) => new URL(p, import.meta.url).pathname;
const args = process.argv.slice(2);
const ats = args.includes('--at') ? args.slice(args.indexOf('--at') + 1).map(Number) : null;
const overlays = args.includes('--overlays');

const srv = await serve();
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
page.on('pageerror', (e) => console.log('pageerror', e.message));
await page.addInitScript(bridgeScript(seed, { video: srv.url + '/marketing/loop-video/render/work/raw.webm' }));
await page.goto(srv.url + '/director.html');

if (overlays) {
  mkdirSync(here('work/overlays'), { recursive: true });
  await page.evaluate(() => { document.documentElement.style.background = document.body.style.background = 'transparent'; });
  const none = { cam: { k: 1, tx: 0, ty: 0 }, foot: 0 };
  await page.evaluate(() => { document.getElementById('win').style.display = 'none'; });
  for (const [i, c] of CAPTIONS.entries()) {
    await page.evaluate((s) => window.paint(s), { ...none, cap: c.text });
    await page.screenshot({ path: here(`work/overlays/cap_${i}.png`), omitBackground: true });
  }
  await page.evaluate((s) => window.paint(s), { ...none, end: true });
  await page.screenshot({ path: here('work/overlays/end.png'), omitBackground: true });
  console.log('overlays', CAPTIONS.length + 1);
  await browser.close();
  srv.close();
  process.exit(0);
}

const app = page.frame({ url: /\/src\/index\.html/ }) ?? (await (await page.$('#app')).contentFrame());
await app.waitForSelector('[data-card="demo"]');
await app.addStyleTag({ content: '*,*::before,*::after{transition:none!important;animation:none!important;caret-color:transparent!important}' });
// The transcript divider (z-10, later in the DOM) paints its hairline over the export popover (also z-10): lift the popover.
await app.addStyleTag({ content: '#export-popup{z-index:20}' });

// ---- helpers in the app ----
const rect = (sel) => app.evaluate((s) => { const r = document.querySelector(s)?.getBoundingClientRect(); return r && { x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width, h: r.height, left: r.x, top: r.y }; }, sel);
const click = (sel) => app.evaluate((s) => document.querySelector(s).click(), sel);
const settle = (ms = 250) => page.waitForTimeout(ms);
async function seek(t) {
  await app.evaluate(async (t) => {
    const v = document.getElementById('player');
    if (!v) return;
    v.muted = true;
    if (!v.paused) v.pause();
    if (v.readyState < 1) await new Promise((r) => v.addEventListener('loadedmetadata', r, { once: true }));
    if (Math.abs(v.currentTime - t) > 0.004) {
      const done = new Promise((r) => v.addEventListener('seeked', r, { once: true }));
      v.currentTime = t;
      await done;
    }
  }, t);
}

const ease = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const lerp = (a, b, x) => a + (b - a) * x;
const camOf = ({ k, cx, cy }) => ({ k, tx: 960 - k * cx, ty: 540 - k * cy });
const shotAt = (t) => SHOTS.filter((s) => s.at <= t + 1e-9).at(-1);

// ---- pointer paths: [from point or selector, to point or selector, t0, t1], resolved when first needed ----
const PATHS = [
  { from: [880, 330], to: '#magic', t0: 4.75, t1: 5.3, until: 5.9, clicks: [EV.magic] },
  { from: 'w5+', to: 'w5', t0: 8.9, t1: 9.45, until: 10.5, clicks: [] },
  { from: [1060, 330], to: '#review', t0: 10.5, t1: 10.82, until: 11.0, clicks: [EV.review] },
  { from: '#review', to: '[title^="Looks good"]', t0: 11.0, t1: 11.45, until: 13.1, clicks: EV.checks },
  { from: [1150, 260], to: '#export', t0: 13.1, t1: 13.38, until: 13.5, clicks: [EV.exportBtn] },
  { from: '#export', to: '#export-popup [data-primary]', t0: 13.5, t1: 13.74, until: CLEAN_AT, clicks: [EV.exportGo] },
];
const resolved = new Map();
async function point(p) {
  if (Array.isArray(p)) return { x: p[0], y: p[1] };
  if (resolved.has(p)) return resolved.get(p);
  let r;
  if (p === 'w5' || p === 'w5+') {
    const w = await rect('#w-1-5');
    r = p === 'w5' ? { x: w.x, y: w.y + w.h / 2 + 1 } : { x: w.x + 70, y: w.y + 90 };
  } else r = await rect(p);
  resolved.set(p, r);
  return r;
}
async function pointer(t, k) {
  const path = PATHS.find((p) => t >= p.t0 && t < p.until);
  if (!path) return null;
  const a = await point(path.from);
  const b = await point(path.to);
  const x = ease((t - path.t0) / (path.t1 - path.t0));
  const down = path.clicks.some((c) => t >= c - 0.06 && t < c + 0.06);
  return { x: lerp(a.x, b.x, x), y: lerp(a.y, b.y, x), down, scale: 1.25 / k };
}

// ---- the cascade: Magic's cuts land one by one, the readout counts down ----
async function cascade(t) {
  const landed = Math.floor((t - EV.done) / EV.cascadeStep) + 1;
  const x = Math.min(1, Math.max(0, (t - EV.done) / (EV.countTo - EV.done)));
  const shown = lerp(seed.seconds, seed.seconds - seed.cuts.reduce((n, c) => n + c.e - c.s, 0), 1 - Math.pow(1 - x, 3));
  await app.evaluate(({ cuts, words, landed, shown, settled }) => {
    const sorted = [...cuts].sort((a, b) => a.s - b.s);
    sorted.forEach((c, i) => {
      const on = i < landed;
      words.forEach((w, j) => {
        if (Math.min(w.e, c.e) - Math.max(w.s, c.s) < 0.5 * (w.e - w.s)) return;
        const el = document.getElementById(`w-1-${j}`);
        if (el) Object.assign(el.style, on ? { textDecorationLine: '', color: '' } : { textDecorationLine: 'none', color: 'inherit' });
      });
      document.querySelectorAll('#timeline [data-cut]').forEach((b) => {
        const s = Number(b.querySelector('[data-edge="s"]')?.getAttribute('aria-valuenow'));
        if (Math.abs(s - c.s) < 0.06) b.style.visibility = on ? '' : 'hidden';
      });
    });
    const time = document.getElementById('time');
    const status = document.getElementById('status');
    window.__final ??= { time: time.textContent, status: status.textContent };
    const mm = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
    if (settled) {
      time.textContent = window.__final.time;
      status.textContent = window.__final.status;
    } else {
      time.textContent = window.__final.time.split(' / ')[0] + ' / ' + mm(shown);
      status.textContent = window.__running ?? '';
    }
  }, { cuts: seed.cuts, words: seed.words, landed, shown, settled: t >= EV.countTo });
}

// ---- events, in order; each runs once when the clock passes it ----
const events = [
  [APP_FROM - 0.001, async () => { await click('[data-card="demo"]'); await settle(1200); await seek(PAUSED_AT); }],
  [EV.magic, async () => { await click('#magic'); await settle(300); await app.evaluate(() => { window.__running = document.getElementById('status').textContent; }); }],
  [EV.done, async () => { await app.evaluate(() => window.__magicDone()); await settle(400); }],
  [EV.review, async () => { await click('#review'); await settle(400); }],
  ...EV.checks.map((c) => [c, async () => { await click('[title^="Looks good"]'); await settle(300); }]),
  [EV.exportBtn, async () => { await click('#export'); await settle(250); }],
  [EV.exportGo, async () => { await click('#export-popup [data-primary]'); await settle(250); }],
  [EV.exported, async () => {
    await app.evaluate((s) => { window.__cleanSeconds = s; window.__exportDone(); }, seed.seconds - seed.cuts.reduce((n, c) => n + c.e - c.s, 0));
    await settle(300);
  }],
  [CLEAN_AT, async () => { // the done popover closes as the film leaves the app
    await app.evaluate(() => document.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })));
    await settle(200);
  }],
];
let next = 0;

function playerTime(t) {
  if (t >= CLEAN_AT) return cleanToSource(t - CLEAN_AT);
  if (t < EV.review) return PAUSED_AT;
  const i = EV.checks.filter((c) => t >= c).length;
  return JOINS[i];
}

mkdirSync(here('work/frames'), { recursive: true });
mkdirSync(here('work/stills'), { recursive: true });
const first = Math.round(APP_FROM * FPS);
const last = Math.round(APP_TO * FPS);
let shot8 = null;
let cascaded = false;
for (let f = first; f < last; f++) {
  const t = f / FPS;
  const want = ats ? ats.some((a) => Math.round(a * FPS) === f) : true;
  if (ats && f > Math.max(...ats.map((a) => Math.round(a * FPS)))) break;
  while (next < events.length && events[next][0] <= t) await events[next++][1]();
  if (!want) continue;

  await seek(playerTime(t));
  if (t >= EV.done && !cascaded) {
    await cascade(t);
    cascaded = t >= EV.countTo;
  }
  if (t >= EV.progress[0] && t < EV.exported) {
    const x = Math.min(1, (t - EV.progress[0]) / (EV.progress[1] - EV.progress[0]));
    await app.evaluate((d) => window.__TAURI__.event.emit('export://progress', { done: d, total: 1000 }), Math.round(x * 1000));
  }

  const shot = shotAt(t);
  let cam;
  if (shot.cam) cam = shot.cam;
  else {
    shot8 ??= await rect('#player');
    const to = { k: 1920 / shot8.w, cx: shot8.x, cy: shot8.y };
    const x = ease((t - CLEAN_AT) / (APP_TO - CLEAN_AT));
    const from = SHOTS[0].cam;
    cam = { k: Math.exp(lerp(Math.log(from.k), Math.log(to.k), x)), cx: lerp(from.cx, to.cx, x), cy: lerp(from.cy, to.cy, x) };
  }
  const ptr = await pointer(t, cam.k);
  let tip = null;
  if (t >= 9.6 && t < 10.5) {
    const w = await rect('#w-1-5');
    const title = await app.evaluate(() => document.getElementById('w-1-5').title.split(' · ')[0]);
    tip = { x: 1134, y: w.top - 25, text: title, scale: 1 };
  }
  const su = SUPERS.find((s) => t >= s.from && t < s.to);
  await page.evaluate((s) => window.paint(s), { cam: camOf(cam), radius: 10, ptr, tip, foot: 0, cap: null, sup: su?.text ?? null, supTop: !!su?.top, supX: su?.x ?? null, supY: su?.y ?? null, end: false });
  const path = ats ? here(`work/stills/at_${t.toFixed(2)}.png`) : here(`work/frames/app_${String(f - first).padStart(5, '0')}.png`);
  await page.screenshot({ path });
  if (!ats && (f - first) % 60 === 0) console.log('frame', f - first, 't', t.toFixed(2));
}
console.log('done');
await browser.close();
srv.close();
