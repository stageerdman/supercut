// The presentation page's checks (plan: marketing/page/plan.md, roadmap: updates/2026-12-03 PRESENTATION PAGE - OPEN).
// Opens index.html from file:// in headless Chromium and fails on any broken promise of the plan.
// Usage: node marketing/page/check.mjs   (needs `npm install --prefix marketing/loop-video/render` once)
//        node marketing/page/check.mjs --standalone [--webkit]
//          the same checks on the one-file build (standalone/index.html, plan: standalone/plan.md), copied alone into a
//          fresh temp folder and opened offline; --webkit runs them in Playwright WebKit (Safari's engine) instead.
import { createRequire } from 'node:module';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const pw = createRequire(resolve(here, '../loop-video/render/package.json'))('playwright');
const standalone = process.argv.includes('--standalone');
const webkit = process.argv.includes('--webkit');
const engine = webkit ? pw.webkit : pw.chromium;
let file = resolve(here, 'index.html');
if (standalone) {
  // Self-containment: the built file, alone, in a folder of its own.
  const built = resolve(here, 'standalone/index.html');
  file = resolve(mkdtempSync(resolve(tmpdir(), 'magiccut-standalone-')), 'index.html');
  copyFileSync(built, file);
}
const url = pathToFileURL(file).href;
const shots = standalone ? resolve(here, 'standalone/shots', webkit ? 'webkit' : 'chromium') : resolve(here, 'shots');
mkdirSync(shots, { recursive: true });
// Safari moves focus to buttons with Option-Tab; Tab alone skips them.
const TAB = webkit ? 'Alt+Tab' : 'Tab';

let failed = 0, passed = 0;
const ok = (cond, what, extra) => {
  if (cond) { passed++; console.log('  ✓ ' + what); }
  else { failed++; console.log('  ✗ ' + what + (extra !== undefined ? ' → ' + JSON.stringify(extra) : '')); }
};
const norm = (s) => s.replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/ /g, ' ').replace(/\s+/g, ' ').trim();

// The copy block, read from the plan.
const plan = readFileSync(resolve(here, 'plan.md'), 'utf8');
const copy = [...plan.match(/```copy\n([\s\S]*?)```/)[1].matchAll(/^\[([^\]]+)\] (.+)$/gm)].map((m) => ({ label: m[1], text: norm(m[2]) }));
const say = (label) => copy.find((c) => c.label.startsWith(label)).text;
const ALT = {
  1: 'In the transcript, the first try "So test. So today I wanna mm sorry, let me start again." is struck out; the retake "So today I wanna show you how I edit a whole video" stays. A note on the cut says: False start, redone in next line.',
  2: 'The word "um" is deleted from the line "And then I um I let it cut." and, at the same moment, the same spot on the video\'s timeline below is cut out.',
  3: 'Reviewing cuts: the accepted cuts on the timeline are outlined in green, the filler word "um" has been put back into its sentence, and the review reads: All done, 5 of 6 approved.',
};

const browser = await engine.launch();
console.log(`Checking ${standalone ? 'the standalone file, alone in ' + dirname(file) : 'marketing/page/index.html'} in ${webkit ? 'WebKit' : 'Chromium'}`);

async function open(width, height, opts = {}) {
  // The standalone file is opened with the network off: it has to carry everything itself.
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: opts.scale || 1, reducedMotion: opts.reduce ? 'reduce' : 'no-preference', offline: standalone });
  const page = await ctx.newPage();
  const errs = [], remote = [];
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  page.on('pageerror', (e) => errs.push(e.message));
  // The standalone file may only ask for itself and its own data:/blob: URLs.
  const local = (u) => (standalone ? u === url : u.startsWith('file://')) || u.startsWith('data:') || (standalone && u.startsWith('blob:'));
  page.on('request', (r) => { if (!local(r.url())) remote.push(r.url()); });
  // Media elements cancel their own range requests while streaming (ERR_ABORTED); anything else is a real failure.
  // WebKit says "cancelled" for the same thing, on the blob: URLs the standalone file plays its videos from.
  page.on('requestfailed', (r) => {
    const why = r.failure()?.errorText || '';
    const streaming = (r.resourceType() === 'media' && /ERR_ABORTED/.test(why)) || (r.url().startsWith('blob:') && /^cancelled$/i.test(why));
    if (!streaming) errs.push('failed ' + r.url() + ' ' + why);
  });
  await page.goto(url, { waitUntil: 'load' });
  return { page, ctx, errs, remote };
}
// Walk down the page like a reader, so every reveal and every row has fired.
async function walk(page) {
  await page.evaluate(async () => {
    for (let y = 0; y < document.documentElement.scrollHeight; y += innerHeight / 2) {
      window.scrollTo({ top: y, behavior: 'instant' });
      await new Promise((r) => setTimeout(r, 150));
    }
    await new Promise((r) => setTimeout(r, 600));
  });
}

// ── Phase 2: skeleton and hero ────────────────────────────────────────────────
console.log('Phase 2 · skeleton and hero');
{
  const html = readFileSync(file, 'utf8');
  const refs = [...html.matchAll(/\s(?:src|poster|href|srcset)="([^"]+)"/g)].map((m) => m[1]);
  if (standalone) {
    const notData = refs.filter((r) => !r.startsWith('data:')).map((r) => r.slice(0, 60));
    ok(refs.length >= 9 && notData.length === 0, `every src/poster/href/srcset is a data: URL (${refs.length})`, notData);
    const paths = [...html.matchAll(/\.\.\/|[\w-]+\.(?:webm|png|jpe?g)\b/g)].map((m) => m[0]);
    ok(paths.length === 0, 'no ../ path and no .webm/.png/.jpg file name in the file', paths);
    const size = statSync(file).size;
    ok(size <= 5.0e6, `the file is ${(size / 1e6).toFixed(2)} MB (≤ 5.0 MB)`, size);
    const blocks = [...html.matchAll(/<script type="application\/octet-stream" id="(m-[\w]+)" data-type="video\/mp4">/g)].map((m) => m[1]);
    ok(blocks.join() === 'm-film,m-row1,m-row2,m-row3', 'four MP4 blocks: the film and three rows', blocks);
    // Up to date and repeatable: building again from the sources gives these exact bytes.
    const cache = resolve(here, 'standalone/media/film.mp4');
    if (!existsSync(cache)) ok(false, 'the file is up to date with the source page (needs the media cache: run standalone/build.mjs)');
    else {
      const { render } = await import(pathToFileURL(resolve(here, 'standalone/build.mjs')).href);
      ok(render() === html, 'the file is up to date: a rebuild from the source page gives identical bytes');
    }
  } else {
    const missing = refs.filter((r) => !existsSync(resolve(here, r)));
    ok(refs.length >= 20 && missing.length === 0, `every src/poster/href points at a file (${refs.length})`, missing);
  }
  ok(!/https?:\/\//.test(html.replace(/<!--[\s\S]*?-->/g, '')), 'no URL anywhere in the file');
  ok(!/@font-face|@import|<link[^>]+stylesheet/.test(html), 'no web fonts or outside stylesheets');

  const { page, ctx, errs, remote } = await open(1440, 900, { scale: 2 });
  const hero = await page.evaluate(async () => {
    const v = document.getElementById('film');
    for (let i = 0; i < 50 && v.readyState < 2; i++) await new Promise((r) => setTimeout(r, 100));
    await new Promise((r) => setTimeout(r, 1200));
    return { ready: v.readyState, playing: !v.paused && v.currentTime > 0, muted: v.muted, loop: v.loop, inline: v.playsInline, src: v.currentSrc.split('/').pop() };
  });
  ok(hero.ready >= 2, 'the hero film reaches readyState ≥ 2', hero);
  ok(hero.playing && hero.muted && hero.loop && hero.inline, 'the hero film autoplays muted, looped, inline', hero);
  if (standalone) {
    const film = await page.evaluate(() => { const v = document.getElementById('film'); return { blob: v.currentSrc.startsWith('blob:'), w: v.videoWidth, h: v.videoHeight, dur: v.duration }; });
    ok(film.blob && film.w === 1920 && film.h === 1080 && Math.abs(film.dur - 25.13) < 0.1, 'the film plays from its embedded bytes (blob:), 1920 × 1080, 25 s', film);
  }

  // The film can be stopped (WCAG 2.2.2): a click on it, or the small keyboard button beside sound.
  // The button follows the film's play/pause events, which arrive a moment after the press.
  const label = async () => { await page.waitForTimeout(200); return state(); };
  const state = () => page.evaluate(() => ({ paused: document.getElementById('film').paused, label: document.getElementById('pause').getAttribute('aria-label') }));
  const start = await label();
  await page.click('#film');
  const clicked = await label();
  await page.click('#film');
  const clickedAgain = await label();
  ok(start.label === 'Pause' && clicked.paused && clicked.label === 'Play' && !clickedAgain.paused && clickedAgain.label === 'Pause',
    'a click on the film pauses it and a second click plays it', { start, clicked, clickedAgain });
  await page.evaluate(() => document.body.focus());
  let tabbed = null;
  for (let i = 0; i < 6 && tabbed !== 'pause'; i++) { await page.keyboard.press(TAB); tabbed = await page.evaluate(() => document.activeElement.id); }
  await page.keyboard.press('Enter');
  const keyed = await label();
  await page.keyboard.press('Enter');
  const keyedAgain = await label();
  ok(tabbed === 'pause' && keyed.paused && keyed.label === 'Play' && !keyedAgain.paused,
    'the pause button is reachable by keyboard and toggles the film', { tabbed, keyed, keyedAgain });
  const icon = await page.evaluate(() => getComputedStyle(document.querySelector('.closing img')).borderTopLeftRadius);
  ok(icon === '22%', 'the closing app icon has the macOS rounded-square shape', icon);
  await page.evaluate(() => { const v = document.getElementById('film'); v.pause(); v.currentTime = 0; });
  await page.waitForTimeout(400);
  await page.screenshot({ path: resolve(shots, 'desktop-1440.png') });
  await walk(page);
  ok(errs.length === 0, 'no console errors', errs);
  ok(remote.length === 0, 'no requests outside file://', remote);
  await ctx.close();

  const p = await open(390, 844, { scale: 3 });
  await p.page.waitForTimeout(1500);
  await p.page.evaluate(() => { const v = document.getElementById('film'); v.pause(); v.currentTime = 0; });
  await p.page.waitForTimeout(400);
  await p.page.screenshot({ path: resolve(shots, 'phone-390.png') });
  ok(p.errs.length === 0, 'no console errors at phone width', p.errs);
  await p.ctx.close();

  // Tall narrow screens: no full-height hero, so row 1's headline peeks in above the fold.
  for (const [w, h] of [[820, 1180], [390, 844]]) {
    const t = await open(w, h);
    const peek = await t.page.evaluate(() => Math.round(document.getElementById('r1').getBoundingClientRect().top - innerHeight));
    ok(peek < 0, `row 1 headline peeks in at ${w}×${h}`, peek);
    await t.ctx.close();
  }
}

// ── Phase 3: the rows and the privacy line ───────────────────────────────────
console.log('Phase 3 · rows and privacy');
{
  const { page, ctx } = await open(1440, 900);
  const rows = await page.evaluate(() => [...document.querySelectorAll('section.row')].map((s) => {
    const v = s.querySelector('video');
    return {
      h2: s.querySelector('h2').textContent,
      sources: [...v.querySelectorAll(':scope > source')].map((x) => x.type + ' ' + x.getAttribute('src').split('/').pop()),
      picture: [...v.querySelectorAll('picture source')].map((x) => x.type).concat(v.querySelector('picture img').getAttribute('src').split(/[.;]/)[0].includes('data:') ? 'data' : v.querySelector('picture img').getAttribute('src').split('.').pop()),
      media: v.dataset.media, block: v.dataset.media && document.getElementById(v.dataset.media)?.getAttribute('data-type'),
      img: v.querySelector('picture img').getAttribute('src').slice(0, 22), still: (v.getAttribute('poster') || '').slice(0, 22),
      alt: v.querySelector('picture img').alt, label: v.getAttribute('aria-label'),
      loop: v.loop, poster: (v.getAttribute('poster') || '').slice(0, 60),
    };
  }));
  ok(rows.length === 3, 'three rows', rows.length);
  rows.forEach((r, i) => {
    const n = i + 1;
    ok(norm(r.h2) === say(`row ${n} h2`), `row ${n} headline: ${r.h2}`);
    if (standalone) {
      ok(r.sources.length === 0 && r.media === `m-row${n}` && r.block === 'video/mp4', `row ${n} video: one embedded MP4 (${r.media})`, r);
      // The poster is read from the file: the page drops it once the clip has loaded (as on the source page).
      const poster = readFileSync(file, 'utf8').includes(`data-media="m-row${n}" poster="data:image/webp;base64,`);
      ok(r.picture.join() === 'data' && r.img === 'data:image/webp;base64' && poster, `row ${n} still: one embedded WebP (poster and <img>)`, { ...r, poster });
    } else {
      ok(r.sources[0]?.startsWith('video/webm') && r.sources[1]?.startsWith('video/mp4'), `row ${n} video: WebM then MP4`, r.sources);
      ok(r.picture.join() === 'image/webp,png', `row ${n} still: <picture> WebP + PNG`, r.picture);
    }
    ok(norm(r.alt) === ALT[n] && norm(r.label) === ALT[n], `row ${n} alt text from the plan`, r.alt);
    ok(!r.loop, `row ${n} never loops`);
  });
  const geo = await page.evaluate(() => [...document.querySelectorAll('.pic')].map((f) => {
    const b = f.getBoundingClientRect(); return { right: Math.round(b.right), w: Math.round(b.width), h: Math.round(b.height) };
  }));
  ok(geo.every((g) => g.right === 1440 && Math.abs(g.w / g.h - 1.25) < 0.01), 'desktop pictures sit flush right at 5:4', geo);

  // Plays once when half in view, ends on its last frame, does not replay while still in view.
  const once = await page.evaluate(async () => {
    const v = document.querySelectorAll('.pic video')[0];
    let plays = 0; v.addEventListener('play', () => plays++);
    v.scrollIntoView({ block: 'center', behavior: 'instant' });
    for (let i = 0; i < 80 && !v.ended; i++) await new Promise((r) => setTimeout(r, 100));
    await new Promise((r) => setTimeout(r, 800));
    return { plays, ended: v.ended, at: v.currentTime, dur: v.duration, poster: v.hasAttribute('poster') };
  });
  ok(once.plays === 1 && once.ended && Math.abs(once.at - once.dur) < 0.05, 'a row plays once on scroll-in and rests on its last frame', once);
  const again = await page.evaluate(async () => {
    const v = document.querySelectorAll('.pic video')[0];
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' });
    await new Promise((r) => setTimeout(r, 500));
    const restsOut = v.ended;
    v.scrollIntoView({ block: 'center', behavior: 'instant' });
    await new Promise((r) => setTimeout(r, 700));
    return { restsOut, playingAgain: !v.paused, fromStart: v.currentTime < 1.5 };
  });
  ok(again.restsOut && again.playingAgain && again.fromStart, 'out of view it rests on the last frame; back in view it replays from the start', again);
  if (standalone) {
    // Every clip plays from its embedded bytes, and every picture decodes.
    const all = await page.evaluate(async () => {
      const out = [];
      for (const v of document.querySelectorAll('.pic video')) {
        v.scrollIntoView({ block: 'center', behavior: 'instant' });
        for (let i = 0; i < 80 && !v.ended; i++) await new Promise((r) => setTimeout(r, 100));
        out.push({ blob: v.currentSrc.startsWith('blob:'), ended: v.ended, w: v.videoWidth, dur: +v.duration.toFixed(2) });
      }
      return out;
    });
    ok(all.length === 3 && all.every((c) => c.blob && c.ended && c.w > 0 && c.dur > 1), 'all three row clips play to their end from embedded bytes', all);
    const images = [...readFileSync(file, 'utf8').matchAll(/\s(?:src|poster|href|srcset)="(data:image\/[^"]+)"/g)].map((m) => m[1]);
    const pics = await page.evaluate(async (urls) => {
      return Promise.all(urls.map((u) => new Promise((r) => { const i = new Image(); i.onload = () => r(i.naturalWidth + '×' + i.naturalHeight); i.onerror = () => r('broken'); i.src = u; })));
    }, images);
    ok(pics.length >= 9 && !pics.includes('broken'), `every embedded picture decodes (${pics.length}: favicon, posters, stills, icon)`, pics);
  }
  const priv = await page.evaluate(() => {
    const p = document.querySelector('.privacy'), r3 = document.querySelectorAll('.pic')[2];
    const textTop = p.getBoundingClientRect().top + parseFloat(getComputedStyle(p).paddingTop);
    return { gap: Math.round(textTop - r3.getBoundingClientRect().bottom), center: getComputedStyle(p).textAlign };
  });
  ok(priv.gap >= 90 && priv.gap <= 160 && priv.center === 'center', 'privacy line: centred, about 120 px under row 3', priv);
  await ctx.close();

  const calm = await open(1440, 900, { reduce: true });
  await walk(calm.page);
  const still = await calm.page.evaluate(() => ({
    playing: [...document.querySelectorAll('video')].filter((v) => !v.paused || v.currentTime > 0).length,
    playButton: !document.getElementById('play').hidden,
    posters: [...document.querySelectorAll('.pic video')].every((v) => v.hasAttribute('poster')),
  }));
  ok(still.playing === 0 && still.playButton && still.posters, 'Reduce Motion: no video plays, stills and a play button', still);
  ok(calm.errs.length === 0, 'Reduce Motion: no console errors', calm.errs);
  await calm.ctx.close();

  for (const w of [360, 390, 768, 1440, 1920]) {
    const o = await open(w, 900);
    const wide = await o.page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    ok(wide <= 0, `no horizontal scroll at ${w} px`, wide);
    await o.ctx.close();
  }
}

// ── Phase 4: closing call and polish ──────────────────────────────────────────
console.log('Phase 4 · closing and polish');
{
  const { page, ctx, errs } = await open(1440, 900);
  await walk(page);
  // Keyboard: Tab reaches the button, and its focus ring is visible.
  await page.evaluate(() => document.querySelector('.fine').scrollIntoView());
  let focused = null;
  for (let i = 0; i < 10 && focused !== 'again'; i++) { await page.keyboard.press(TAB); focused = await page.evaluate(() => document.activeElement.id); }
  const ring = await page.evaluate(() => { const s = getComputedStyle(document.activeElement); return { style: s.outlineStyle, width: s.outlineWidth, color: s.outlineColor, offset: s.outlineOffset }; });
  ok(focused === 'again', 'the closing button is reachable by keyboard', focused);
  ok(ring.style === 'solid' && ring.width === '2px' && ring.offset === '3px' && ring.color === 'rgb(255, 255, 255)', 'it shows a 2 px white focus ring', ring);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(1500);
  const after = await page.evaluate(() => { const v = document.getElementById('film'), s = document.getElementById('sound'); return { y: scrollY, muted: v.muted, playing: !v.paused, t: v.currentTime, label: s.getAttribute('aria-label') }; });
  ok(after.y === 0 && !after.muted && after.playing && after.t < 3 && after.label === 'Sound off', '“Watch it with sound” goes to the hero, rewinds and unmutes the film', after);

  // Contrast: every text element against black.
  const low = await page.evaluate(() => {
    const lum = (c) => { const [r, g, b] = c.match(/[\d.]+/g).slice(0, 3).map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
    const bgOf = (el) => { for (; el; el = el.parentElement) { const b = getComputedStyle(el).backgroundColor; if (!/rgba\(0, 0, 0, 0\)|transparent/.test(b)) return b; } return 'rgb(0, 0, 0)'; };
    const out = [];
    document.querySelectorAll('header, h1 span, h2, h2 span, p, strong, button.cta').forEach((el) => {
      if (!el.textContent.trim()) return;
      const r = ratio(getComputedStyle(el).color, bgOf(el));
      if (r < 4.5) out.push({ text: el.textContent.slice(0, 30), r: r.toFixed(2) });
    });
    return out;
  });
  ok(low.length === 0, 'every text/background pair is ≥ 4.5 : 1', low);

  // Copy: every line of the plan's block is on the page, and every visible line on the page is in the plan.
  const pg = await page.evaluate(() => ({
    title: document.title, desc: document.querySelector('meta[name=description]').content,
    film: document.getElementById('film').getAttribute('aria-label'), sound: document.getElementById('sound').getAttribute('aria-label'),
    pause: document.getElementById('pause').getAttribute('aria-label'),
    text: document.body.innerText,
  }));
  const body = norm(pg.text);
  const misses = copy.filter(({ label, text }) => {
    if (label === 'title') return norm(pg.title) !== text;
    if (label === 'meta description') return norm(pg.desc) !== text;
    if (label === 'hero video label') return norm(pg.film) !== text;
    if (label === 'sound button') return !text.split(' / ').includes(pg.sound);
    if (label === 'pause button') return !text.split(' / ').includes(pg.pause);
    return !body.includes(text);
  });
  ok(misses.length === 0, `all ${copy.length} lines of the plan's copy are on the page`, misses.map((m) => m.label));
  const all = copy.map((c) => c.text).join(' ');
  const extra = pg.text.split('\n').map(norm).filter((l) => l && !all.includes(l));
  ok(extra.length === 0, 'every visible line on the page is in the plan', extra);
  ok(errs.length === 0, 'no console errors after the closing call', errs);
  await ctx.close();

  for (const [w, h, scale] of [[390, 844, 2], [1440, 900, 1], [1920, 1080, 1]]) {
    const o = await open(w, h, { scale });
    await walk(o.page);
    await o.page.evaluate(() => { window.scrollTo({ top: 0, behavior: 'instant' }); const v = document.getElementById('film'); v.pause(); v.currentTime = 0; });
    await o.page.waitForTimeout(500);
    await o.page.screenshot({ path: resolve(shots, `full-${w}.png`), fullPage: true });
    await o.ctx.close();
  }
  console.log('  · shots in ' + shots.replace(resolve(here, '../..') + '/', ''));
}

await browser.close();
console.log(failed ? `\n${failed} check(s) failed, ${passed} passed` : `\nAll ${passed} checks pass`);
process.exit(failed ? 1 : 0);
