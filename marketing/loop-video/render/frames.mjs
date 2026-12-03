// Step 2 of a render: beats 2-7 (film 3.70-15.80) as PNG frames, 1920x1080, 60 fps, into work/frames/app_00000.png...
// The real app (src/) runs in director.html's iframe with the seed's fake Tauri bridge; this script presses the
// real ✦ Magic Cut at the storyboard's time and paints camera, window fade, footage layer, pause button, pointer and
// supers per frame. The run's result (the cut blocks, the strikes, the readout) is shown landing block by block.
//   node frames.mjs                 every app frame
//   node frames.mjs --at 6.3 9.8    stills only, to work/stills/at_6.30.png ...
//   node frames.mjs --range 7.8 8.4 only the app frames in [7.8, 8.4) (to patch a full render after a small change)
//   node frames.mjs --overlays      the caption and end-super layers for the footage, to work/overlays/
import { chromium } from 'playwright';
import { mkdirSync, readFileSync } from 'node:fs';
import { serve } from './server.mjs';
import { bridgeScript } from './seed.mjs';
import { FPS, seed, EV, STOP, SUPERS, SUPER_IN, SUPER_OUT, CAPTIONS, CAM, TARGETS, APP_FROM, APP_TO, CLEAN_AT, FREEZE_SRC, PRESS_MS } from './film.mjs';

const here = (p) => new URL(p, import.meta.url).pathname;
const args = process.argv.slice(2);
const ats = args.includes('--at') ? args.slice(args.indexOf('--at') + 1).map(Number) : null;
const overlays = args.includes('--overlays');
const range = args.includes('--range') ? args.slice(args.indexOf('--range') + 1, args.indexOf('--range') + 3).map(Number) : null;

const srv = await serve();
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
page.on('pageerror', (e) => console.log('pageerror', e.message));
await page.addInitScript(bridgeScript(seed, { video: srv.url + '/marketing/loop-video/render/work/raw.webm' }));
await page.goto(srv.url + '/director.html');

if (overlays) {
  mkdirSync(here('work/overlays'), { recursive: true });
  await page.evaluate(() => { document.documentElement.style.background = document.body.style.background = 'transparent'; });
  const none = { cam: { k: 1, tx: 0, ty: 0 }, win: 0 };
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

// ---- motion ----
const clamp = (x) => Math.min(1, Math.max(0, x));
const ease = (x) => { x = clamp(x); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
const easeOut = (x) => 1 - Math.pow(1 - clamp(x), 3);
const lerp = (a, b, x) => a + (b - a) * x;
const ramp = (t, a, d) => clamp((t - a) / d);

function camAt(t) {
  let cur = TARGETS[CAM[0].to];
  for (const m of CAM.slice(1)) {
    if (t <= m.from) break;
    const to = TARGETS[m.to];
    const x = ease((t - m.from) / (m.at - m.from));
    cur = { k: Math.exp(lerp(Math.log(cur.k), Math.log(to.k), x)), cx: lerp(cur.cx, to.cx, x), cy: lerp(cur.cy, to.cy, x) };
  }
  return { k: cur.k, tx: 960 - cur.k * cur.cx, ty: 540 - cur.k * cur.cy };
}

const PIC = { x: 72.1, y: 52, w: 975.8, h: 632 }; // the player's picture in the app (layout.mjs)
const FOOT_DIR = '/marketing/loop-video/render/work/foot/';
function footAt(t, cam) {
  let src = null;
  if (t < STOP.shrink[1]) src = 'freeze.png';
  else if (t >= CLEAN_AT) src = `clean_${String(Math.min(24, Math.round((t - CLEAN_AT) * 30))).padStart(3, '0')}.png`;
  if (!src) return null;
  const dim = t < STOP.shrink[0] ? STOP.dim * ramp(t, STOP.dimFrom, STOP.dimMs) : t < STOP.shrink[1] ? STOP.dim * (1 - ease(ramp(t, STOP.shrink[0], STOP.shrink[1] - STOP.shrink[0]))) : 0;
  return { src: FOOT_DIR + src, x: cam.k * PIC.x + cam.tx, y: cam.k * PIC.y + cam.ty, w: cam.k * PIC.w, h: cam.k * PIC.h, dim };
}
function winAt(t) {
  if (t < STOP.shrink[0]) return 0;
  if (t < CLEAN_AT) return ease(ramp(t, STOP.shrink[0], STOP.shrink[1] - STOP.shrink[0]));
  return 1 - ease(ramp(t, CLEAN_AT, APP_TO - CLEAN_AT));
}
function btnAt(t) {
  if (t < STOP.btnIn || t >= STOP.btnOut + STOP.btnOutMs) return null;
  const x = ramp(t, STOP.btnIn, STOP.btnInMs);
  return { a: x * (1 - ramp(t, STOP.btnOut, STOP.btnOutMs)), s: 0.9 + 0.1 * easeOut(x) };
}
const MAGIC = { x: 1322, y: 10, w: 102, h: 32 }; // ✦ Magic Cut before the run (layout.mjs)
const PTR = { from: [1380, 860], to: [MAGIC.x + MAGIC.w / 2, MAGIC.y + MAGIC.h / 2], until: 9.0 };
function ptrAt(t, k) {
  if (t < EV.ptrIn || t >= PTR.until) return null;
  const x = ease((t - EV.ptrIn) / (EV.ptrRest - EV.ptrIn));
  return { x: lerp(PTR.from[0], PTR.to[0], x), y: lerp(PTR.from[1], PTR.to[1], x), scale: 1.5 / k, down: t >= EV.magic && t < EV.magic + PRESS_MS };
}
function glowAt(t) {
  if (t < EV.magic || t >= EV.magic + EV.glowMs) return null;
  return { ...MAGIC, a: Math.sin(Math.PI * (t - EV.magic) / EV.glowMs) };
}
function supAt(t) {
  const s = SUPERS.find((s) => t >= s.from && t < s.to);
  if (!s) return null;
  const i = easeOut(ramp(t, s.from, SUPER_IN));
  const o = ramp(t, s.to - SUPER_OUT, SUPER_OUT);
  return { text: s.text, a: i * (1 - o), dy: 8 * (1 - i) };
}

// ---- the run's result, landing: 8 blocks (cuts 0 and 1 touch: one block), the words they strike, the readout ----
const { raw: RAWW } = JSON.parse(readFileSync(here('data/clean-words.json'), 'utf8'));
const blocks = [];
for (const c of [...seed.cuts].sort((a, b) => a.s - b.s)) {
  const last = blocks.at(-1);
  if (last && c.s <= last.e + 0.001) last.e = Math.max(last.e, c.e);
  else blocks.push({ s: c.s, e: c.e });
}
const over = (w, b) => Math.max(0, Math.min(w.e, b.e) - Math.max(w.s, b.s));
blocks.forEach((b) => { b.words = []; });
seed.words.forEach((w, i) => {
  if (RAWW[i].kept !== false) return;
  const b = blocks.reduce((best, b) => (over(w, b) > over(w, best) ? b : best), blocks[0]);
  b.words.push(i);
});
const KEEP_UNSTRUCK = seed.words.map((_, i) => i).filter((i) => RAWW[i].kept !== false); // app strikes 26, 27, 46; the file keeps them
const landAt = (i) => EV.cutsFrom + (i * (EV.cutsTo - EV.cutsFrom)) / (blocks.length - 1);
const RUNS = [[0, 11], [30, 35], [45, 45]]; // the struck runs, top to bottom: they vanish in beat 6

async function result(t) {
  const shown = blocks.map((b, i) => ramp(t, landAt(i), 0.2));
  const gone = seed.seconds - blocks.reduce((n, b, i) => n + (t >= landAt(i) ? b.e - b.s : 0), 0);
  const vanish = RUNS.map((_, j) => t - (EV.vanishFrom + j * EV.vanishStep));
  await app.evaluate(({ blocks, shown, gone, keep, runs, vanish, fadeMs, closeMs, settled }) => {
    const st = (window.__st ??= {});
    if (!st.size) {
      const k = getComputedStyle(document.getElementById('w-1-12'));
      st.size = k.fontSize;
      st.time = document.getElementById('time').textContent;
      st.status = document.getElementById('status').textContent;
    }
    const els = [...document.querySelectorAll('#timeline [data-cut]')].sort((a, b) => a.getBoundingClientRect().x - b.getBoundingClientRect().x);
    els.forEach((el, i) => { el.style.opacity = shown[i] ?? 1; });
    const plain = (i, on) => {
      const el = document.getElementById(`w-1-${i}`);
      if (!el) return;
      el.style.textDecorationLine = on ? 'none' : '';
      el.style.color = on ? st.color : '';
    };
    keep.forEach((i) => plain(i, true));
    blocks.forEach((b, i) => b.words.forEach((w) => plain(w, shown[i] <= 0)));
    runs.forEach(([a, b], j) => {
      const x = vanish[j];
      for (let i = a; i <= b; i++) {
        const el = document.getElementById(`w-1-${i}`);
        if (x <= 0) { el.style.opacity = ''; el.style.fontSize = ''; el.style.display = ''; continue; }
        el.style.opacity = String(Math.max(0, 1 - x / fadeMs));
        const c = Math.min(1, Math.max(0, (x - fadeMs) / closeMs));
        const e = 1 - Math.pow(1 - c, 3);
        el.style.fontSize = `${parseFloat(st.size) * (1 - e)}px`;
        el.style.display = c >= 1 ? 'none' : '';
      }
    });
    const mm = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
    document.getElementById('time').textContent = `${st.time.split(' / ')[0]} / ${mm(gone)}`;
    document.getElementById('status').textContent = settled ? st.status : window.__running;
  }, { blocks, shown, gone, keep: KEEP_UNSTRUCK, runs: RUNS, vanish, fadeMs: EV.fadeMs, closeMs: EV.closeMs, settled: t >= EV.cutsTo });
}

// ---- events, in order; each runs once when the clock passes it ----
const events = [
  [EV.open, async () => {
    await click('[data-card="demo"]');
    await settle(1200);
    await seek(FREEZE_SRC);
    await app.evaluate(() => { window.__st = { color: getComputedStyle(document.getElementById('w-1-12')).color }; });
  }],
  [EV.magic, async () => {
    await click('#magic');
    await settle(300);
    await app.evaluate(() => { window.__running = document.getElementById('status').textContent; });
  }],
  [EV.done, async () => { await app.evaluate(() => window.__magicDone()); await settle(400); }],
];
let next = 0;

mkdirSync(here('work/frames'), { recursive: true });
mkdirSync(here('work/stills'), { recursive: true });
const first = Math.round(APP_FROM * FPS);
const last = Math.round(APP_TO * FPS);
for (let f = first; f < last; f++) {
  const t = f / FPS;
  const want = ats ? ats.some((a) => Math.round(a * FPS) === f) : range ? t >= range[0] - 1e-9 && t < range[1] : true;
  if (ats && f > Math.max(...ats.map((a) => Math.round(a * FPS)))) break;
  if (range && t >= range[1]) break;
  while (next < events.length && events[next][0] <= t) await events[next++][1]();
  if (!want) continue;

  await seek(FREEZE_SRC);
  if (t >= EV.done) await result(t);
  const cam = camAt(t);
  await page.evaluate((s) => window.paint(s), { cam, win: winAt(t), foot: footAt(t, cam), btn: btnAt(t), ptr: ptrAt(t, cam.k), glow: glowAt(t), sup: supAt(t) });
  await page.evaluate(() => window.footReady());
  const path = ats ? here(`work/stills/at_${t.toFixed(2)}.png`) : here(`work/frames/app_${String(f - first).padStart(5, '0')}.png`);
  await page.screenshot({ path });
  if (!ats && (f - first) % 60 === 0) console.log('frame', f - first, 't', t.toFixed(2));
}
console.log('done');
await browser.close();
srv.close();
