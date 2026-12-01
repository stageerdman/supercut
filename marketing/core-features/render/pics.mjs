// Renders the core-feature pictures (spec: ../pictures.md) from the real app: the app runs in Chromium on the loop
// video's demo seed (the real words, the real Magic run, the real footage); each frame crops the app's own pixels
// into cards on stage.html and adds only the overlays the spec names (picture 1's tooltip, picture 2's key cap).
//
//   node pics.mjs [1 2 3]            render the pictures (default all) into ../images/
//   node pics.mjs 1 --at 0 1500 2983 stills at those ms only, into work/at/ (for checking)
//
// Out, per picture: NN-name.png + .webp (the hero still, 2400 x 1920) and .mp4 + .webm (1200 x 960, 60 fps, 3 s).
import { chromium, ffmpeg } from './deps.mjs';
import { mkdirSync, rmSync, copyFileSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { serve } from '../../loop-video/render/server.mjs';
import { buildSeed, bridgeScript } from '../../loop-video/render/seed.mjs';

const here = (p) => new URL(p, import.meta.url).pathname;
const OUT = here('../images/');
const FPS = 60;
const FRAMES = 180; // 3.0 s; the last frame is the still
const W = 1200, H = 960, CARD_X = 96, GAP = 24;

const args = process.argv.slice(2);
const atIdx = args.indexOf('--at');
const ats = atIdx >= 0 ? args.slice(atIdx + 1).map(Number) : null;
const which = (atIdx >= 0 ? args.slice(0, atIdx) : args).map(Number).filter(Boolean);

const seed = buildSeed();
const clamp = (x) => Math.min(1, Math.max(0, x));
const easeOut = (x) => 1 - Math.pow(1 - clamp(x), 3);
const NO_MOTION = '*,*::before,*::after{transition:none!important;animation:none!important;caret-color:transparent!important}';

// ---- the app ----
async function openApp(browser, srv, { w, h, k }) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2 * k });
  const app = await ctx.newPage();
  app.on('pageerror', (e) => console.log('app error:', e.message));
  await app.addInitScript(bridgeScript(seed, { video: srv.url + '/marketing/loop-video/render/work/raw.webm' }));
  await app.addInitScript(() => localStorage.setItem('transcriptWidth', '320'));
  await app.goto(srv.url + '/src/index.html');
  await app.click('[data-card="demo"]');
  await app.waitForTimeout(1200);
  await app.addStyleTag({ content: NO_MOTION });
  return app;
}

async function runMagic(app) {
  await app.click('#magic');
  await app.waitForTimeout(300);
  await app.evaluate(() => window.__magicDone());
  await app.waitForTimeout(800);
}

const rect = (app, sel) => app.evaluate((s) => {
  const el = document.querySelector(s);
  if (!el) return null;
  const b = el.getBoundingClientRect();
  return { x: b.x, y: b.y, w: b.width, h: b.height, text: el.textContent, title: el.title };
}, sel);

// The panel colour behind a point: the first non-transparent background up the tree.
const fillAt = (app, x, y) => app.evaluate(([x, y]) => {
  for (let el = document.elementFromPoint(x, y); el; el = el.parentElement) {
    const c = getComputedStyle(el).backgroundColor;
    if (c && c !== 'transparent' && !/rgba\(.*,\s*0\)$/.test(c)) return c;
  }
  return '#0e0f11';
}, [x, y]);

const pause = (app, t) => app.evaluate((t) => {
  const v = document.getElementById('player');
  v.pause();
  if (t != null) v.currentTime = t;
}, t);

// The timeline's one part frame (the clip), as the app draws it: x(t) = left + t * width / seconds.
const partFrame = (app) => app.evaluate(() => {
  const el = document.querySelector('#timeline .rounded-\\[10px\\]');
  const b = el.getBoundingClientRect();
  return { x: b.x, w: b.width };
});

// Pin the timeline view: `pps` app points per second, source time `t` at viewport x `atX`. Uses the app's own zoom
// slider (main.js: #zoom input -> timeline.zoomTo) and its scroll; nothing else in the view changes.
async function pinView(app, { pps, t, atX }) {
  const sec = seed.seconds;
  await app.evaluate(() => { const z = document.getElementById('zoom'); z.step = 'any'; z.value = 0; z.dispatchEvent(new Event('input')); });
  const fit = (await partFrame(app)).w / sec;
  const z = Math.log(pps / fit) / Math.log(300 / fit);
  await app.evaluate((v) => { const el = document.getElementById('zoom'); el.value = v; el.dispatchEvent(new Event('input')); }, z * 100);
  for (let i = 0; i < 3; i++) {
    const f = await partFrame(app);
    const dx = f.x + (t * f.w) / sec - atX;
    if (Math.abs(dx) < 0.05) break;
    await app.evaluate((dx) => { document.getElementById('timeline').scrollLeft += dx; }, dx);
  }
  await app.waitForTimeout(50);
  const f = await partFrame(app);
  return { pps: f.w / sec, x: f.x + (t * f.w) / sec };
}

// ---- cards ----
// A card is an app region { x, y, w, h } (pt) plus padding { t, b, l } (pt) in the panel's own colour, at scale k.
function layoutCards(defs, k) {
  const heights = defs.map((d) => Math.round((d.pad.t + d.r.h + d.pad.b) * k));
  const total = heights.reduce((a, b) => a + b, 0) + GAP * (defs.length - 1);
  let top = Math.round((H - total) / 2);
  return defs.map((d, i) => {
    const c = { ...d, top, height: heights[i], ix: d.pad.l * k, iy: d.pad.t * k, iw: d.r.w * k, ih: d.r.h * k };
    top += heights[i] + GAP;
    return c;
  });
}
// App point -> canvas px, inside card c.
const toCanvas = (c, k, x, y) => ({ x: CARD_X + c.ix + (x - c.r.x) * k, y: c.top + c.iy + (y - c.r.y) * k });

async function grab(app, r) {
  const buf = await app.screenshot({ clip: { x: r.x, y: r.y, width: r.w, height: r.h }, type: 'png' });
  return 'data:image/png;base64,' + buf.toString('base64');
}

// ---- the pictures ----
const PICS = {
  1: {
    name: '01-best-take', k: 2.6, win: { w: 1440, h: 900 },
    async setup(app) {
      await runMagic(app);
      // The struck words, in reading order (line, then x), as the app struck them.
      const struck = await app.evaluate(() => [...document.querySelectorAll('[id^="w-1-"]')]
        .filter((e) => getComputedStyle(e).textDecorationLine.includes('line-through'))
        .map((e) => { const b = e.getBoundingClientRect(); return { id: e.id, x: b.x, y: b.y, w: b.width }; })
        .sort((a, b) => a.y - b.y || a.x - b.x));
      this.all = struck;
      this.sorry = await rect(app, '#w-1-7');
      if (this.sorry.text.trim() !== 'sorry,') throw new Error(`w-1-7 is "${this.sorry.text}", not "sorry,"`);
      this.tipText = this.sorry.title.split(' · ')[0];
      console.log('pic 1 tooltip:', this.tipText, '| struck words:', struck.length);
      // Three lines (boxes 22.5 pt apart from y 120.25): the region ends at line 3's box, before line 4 ("evening.").
      const r = { x: 1121, y: 118, w: 297, h: 70 };
      this.struck = struck.filter((s) => s.y < r.y + r.h);
      let at = 0; // the strike's path: the struck words end to end, line 1 then line 2
      for (const s of this.struck) { s.mid = at + s.w / 2; at += s.w; }
      this.total = at;
      console.log('pic 1 struck in frame:', this.struck.length);
      this.cards = layoutCards([{ r, pad: { t: 36, b: 14, l: 1 }, fill: await fillAt(app, r.x + 4, r.y + 40) }], this.k);
    },
    async step(app, t) {
      const p = (clamp((t - 500) / 360)) * this.total;
      const n = this.struck.filter((s) => p >= s.mid).length;
      if (n !== this.shown) {
        await app.evaluate(({ ids, n }) => ids.forEach((id, i) => {
          Object.assign(document.getElementById(id).style, i < n ? { textDecorationLine: '', color: '' } : { textDecorationLine: 'none', color: 'inherit' });
        }), { ids: this.struck.map((s) => s.id), n });
        this.shown = n;
      }
      return `s${n}`;
    },
    overlay(t) {
      if (t < 1000) return {};
      const c = this.cards[0], s = this.sorry;
      const a = toCanvas(c, this.k, s.x + s.w / 2, s.y);
      return { tip: { cx: a.x, bottom: a.y - 8, text: this.tipText, k: this.k, opacity: easeOut((t - 1000) / 120) } };
    },
  },

  2: {
    name: '02-delete-a-word', k: 2.6, win: { w: 1440, h: 900 },
    async setup(app) {
      const um = await rect(app, '#w-1-45');
      if (um.text.trim() !== 'um') throw new Error(`w-1-45 is "${um.text}", not "um"`);
      this.um = um;
      await pause(app, 30); // the playhead parks before the visible span
      const w = seed.words[45];
      const atX = (520 - CARD_X) / this.k; // "um" centred at canvas x 520 in both cards
      this.view = { pps: 240 / this.k, t: (w.s + w.e) / 2, atX };
      const got = await pinView(app, this.view);
      // "um" is 4 s from the end: the app clamps the scroll, so it can't reach atX. The crop follows it instead.
      const tl = await app.evaluate(() => { const b = document.getElementById('timeline').getBoundingClientRect(); return { x: b.x, r: b.right }; });
      const track = { x: got.x - atX, y: 728, w: 1104 / this.k, h: 128 };
      console.log('pic 2 view:', got, 'track crop x', track.x.toFixed(1), '..', (track.x + track.w).toFixed(1), 'timeline', tl);
      if (track.x < tl.x || track.x + track.w > tl.r) throw new Error('pic 2: the track crop leaves the timeline');
      this.view.atX = got.x; // re-pins after the click and the cut put "um" back here
      const line = { x: 1121, y: um.y - 2.25, w: 297, h: 24.5 };
      const padL = atX - (um.x + um.w / 2 - line.x);
      this.cards = layoutCards([
        { r: line, pad: { t: 12, b: 12, l: padL }, fill: await fillAt(app, line.x + 4, line.y + 2) },
        { r: track, pad: { t: 0, b: 0, l: 0 }, fill: await fillAt(app, 4, track.y + 4) },
      ], this.k);
    },
    async step(app, t) {
      if (t >= 500 && !this.selected) {
        this.selected = true;
        await app.mouse.click(this.um.x + this.um.w / 2, this.um.y + this.um.h / 2);
        await app.mouse.move(5, 5);
        await app.waitForTimeout(200);
        await pause(app, 30);
        await pinView(app, this.view);
      }
      if (t >= 900 && !this.cut) {
        this.cut = true;
        await app.keyboard.press('Backspace');
        await app.waitForTimeout(300);
        await pause(app, 30);
        await pinView(app, this.view);
      }
      return this.cut ? 'cut' : this.selected ? 'sel' : 'before';
    },
    overlay(t) {
      if (t < 500 || t >= 1200) return {};
      const c = this.cards[0], u = this.um;
      const right = toCanvas(c, this.k, u.x + u.w, u.y + u.h / 2);
      const opacity = t < 620 ? easeOut((t - 500) / 120) : t < 1020 ? 1 : 1 - easeOut((t - 1020) / 180);
      return { key: { cx: right.x + 24 + 48, cy: right.y, opacity, pressed: t >= 900 && t < 1020 } };
    },
  },

  3: {
    name: '03-every-cut', k: 2.8, win: { w: 800, h: 560 },
    async setup(app) {
      await runMagic(app);
      await app.click('#review');
      await app.waitForTimeout(800);
      await app.click('[title^="Looks good"]');
      await pause(app);
      await app.mouse.move(5, 5);
      await app.waitForTimeout(800);
      await pause(app);
      // Two cards: the review bar (under the player) and the timeline. In the app an empty 40 pt row sits between
      // them (y 344..384 at 800 x 560), so one card would show a blank band; the player above the bar stays out.
      const bar = await rect(app, '#review-bar');
      const seg = await rect(app, '#review-bar [role="group"]');
      const tl = await rect(app, '#timeline');
      const X = 176; // the timeline crop's left edge (the view is pinned relative to it)
      // The bar: from just past the filter segment (cropped off, as the spec allows) to the bar's right end. The card
      // runs on to the canvas edge in the bar's own fill; the counter stays well inside.
      const bx = seg.x + seg.w + 1;
      const barR = { x: bx, y: bar.y + 1, w: bar.x + bar.w - bx - 1, h: bar.h - 1 };
      const track = { x: X, y: tl.y + 1, w: 1104 / this.k, h: 524 - tl.y - 1 };
      const padL = 16;
      const counterRight = CARD_X + (padL + 468 - bx) * this.k; // the counter ends at app x 468 (probed)
      console.log('pic 3 bar', bar, 'seg right', bx, 'timeline y', tl.y, 'counter right (canvas)', counterRight.toFixed(0));
      if (counterRight > W - 48) throw new Error('pic 3: the counter is too close to the right edge');
      this.view = { pps: 150 / this.k, t: 28.6, atX: X + 48 / this.k };
      console.log('pic 3 view:', await pinView(app, this.view));
      this.ok = await rect(app, '[title^="Looks good"]');
      this.cards = layoutCards([
        { r: barR, pad: { t: 12, b: 12, l: padL }, fill: await app.evaluate(() => getComputedStyle(document.getElementById('review-bar')).backgroundColor) },
        { r: track, pad: { t: 0, b: 0, l: 0 }, fill: await fillAt(app, X + 2, track.y + 2) },
      ], this.k);
    },
    async step(app, t) {
      if (t >= 1000 && !this.down) {
        this.down = true;
        await app.mouse.move(this.ok.x + this.ok.w / 2, this.ok.y + this.ok.h / 2);
        await app.mouse.down();
      }
      if (t >= 1120 && !this.up) {
        this.up = true;
        await app.mouse.up();
        await pause(app);
        await app.mouse.move(5, 5);
        await app.waitForTimeout(400); // the app frames the next stop; the view is pinned again below
        await pause(app);
        await pinView(app, this.view);
      }
      return this.up ? 'next' : this.down ? 'down' : 'before';
    },
    overlay: () => ({}),
  },
};

// ---- render ----
function encode(dir, name) {
  const ff = (...a) => execFileSync(ffmpeg, ['-y', '-loglevel', 'error', ...a]);
  const frames = ['-framerate', String(FPS), '-i', `${dir}/f_%05d.png`, '-vf', `scale=${W}:${H}:flags=lanczos`, '-an'];
  ff(...frames, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20', '-preset', 'slow', '-movflags', '+faststart', OUT + name + '.mp4');
  ff(...frames, '-c:v', 'libvpx-vp9', '-pix_fmt', 'yuv420p', '-b:v', '0', '-crf', '35', '-row-mt', '1', OUT + name + '.webm');
  copyFileSync(`${dir}/f_${String(FRAMES - 1).padStart(5, '0')}.png`, OUT + name + '.png');
  ff('-i', OUT + name + '.png', '-c:v', 'libwebp', '-quality', '90', OUT + name + '.webp');
  for (const ext of ['png', 'webp', 'mp4', 'webm']) console.log(`  ${name}.${ext}  ${(statSync(OUT + name + '.' + ext).size / 1024).toFixed(0)} KB`);
}

const srv = await serve();
const browser = await chromium.launch();
const stage = await (await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2 })).newPage();
await stage.goto(srv.url + '/marketing/core-features/render/stage.html');
mkdirSync(OUT, { recursive: true });

try {
  for (const n of which.length ? which : [1, 2, 3]) {
    const pic = PICS[n];
    console.log(`picture ${n}: ${pic.name}`);
    const app = await openApp(browser, srv, { ...pic.win, k: pic.k });
    await pic.setup(app);
    const dir = here(ats ? 'work/at' : `work/${pic.name}`);
    if (!ats) rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    const wanted = ats ? new Set(ats.map((a) => Math.min(FRAMES - 1, Math.round((a * FPS) / 1000)))) : null;
    let lastKey = null, lastPaint = null, imgs = [];
    for (let f = 0; f < FRAMES; f++) {
      if (wanted && f > Math.max(...wanted)) break;
      const t = (f * 1000) / FPS;
      const key = await pic.step(app, t);
      if (wanted && !wanted.has(f)) continue;
      if (key !== lastKey) {
        imgs = [];
        for (const c of pic.cards) imgs.push(await grab(app, c.r));
        lastKey = key;
      }
      const ov = pic.overlay(t);
      const spec = {
        cards: pic.cards.map((c, i) => ({ top: c.top, height: c.height, fill: c.fill, img: imgs[i], key: `${key}:${i}`, ix: c.ix, iy: c.iy, iw: c.iw, ih: c.ih })),
        tip: ov.tip ?? null, key: ov.key ?? null,
      };
      const sig = JSON.stringify({ key, ov });
      const file = ats ? `${dir}/${pic.name}_${Math.round(t)}ms.png` : `${dir}/f_${String(f).padStart(5, '0')}.png`;
      if (!ats && sig === lastPaint) {
        copyFileSync(`${dir}/f_${String(f - 1).padStart(5, '0')}.png`, file);
        continue;
      }
      await stage.evaluate((s) => window.paint(s), spec);
      await stage.screenshot({ path: file });
      lastPaint = sig;
      if (ats) console.log('  ' + file);
    }
    await app.context().close();
    if (!ats) encode(dir, pic.name);
  }
} finally {
  await browser.close();
  srv.close();
}
