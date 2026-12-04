// Builds the one-file page: marketing/page/standalone/index.html (plan: ./plan.md).
// Step 1 re-encodes the hero film (1080p30 H.264 + AAC, ≤ 3.0 MB, SSIM ≥ 0.97) and its poster (WebP ≤ 60 KB) into
// ./media (a git-ignored cache, re-made only when a source changes). Step 2 inlines every picture as a data: URL and
// every video as a base64 block that a small loader turns into a blob: URL, then writes index.html.
// Usage: node marketing/page/standalone/build.mjs   (needs `npm install --prefix marketing/loop-video/render` once)
//        node marketing/page/standalone/build.mjs --media   (step 1 only, prints the film/poster report)
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const page = resolve(here, '..');
const media = resolve(here, 'media');
const ffmpeg = createRequire(resolve(page, '../loop-video/render/package.json'))('ffmpeg-static');

export const SRC = {
  html: resolve(page, 'index.html'),
  film: resolve(page, '../loop-video/final/magiccut-loop_1080p.mp4'),
  poster: resolve(page, '../loop-video/final/magiccut-loop_poster.jpg'),
  icon: resolve(page, '../../src-tauri/icons/128x128@2x.png'),
  favicon: resolve(page, '../../src-tauri/icons/32x32.png'),
  row: (name, ext) => resolve(page, `../core-features/images/${name}.${ext}`),
};
export const OUT = resolve(here, 'index.html');
export const LIMITS = { film: 3.0e6, filmMax: 3.5e6, ssim: 0.97, poster: 60e3, file: 5.0e6, durTol: 0.05 };
const ROWS = ['01-best-take', '02-delete-a-word', '03-every-cut'];

// ── ffmpeg helpers ──────────────────────────────────────────────────────────────
function ff(args) {
  const r = spawnSync(ffmpeg, ['-hide_banner', '-nostdin', ...args], { encoding: 'utf8', maxBuffer: 64e6 });
  if (r.status !== 0) throw new Error('ffmpeg failed: ' + args.join(' ') + '\n' + r.stderr.slice(-2000));
  return r.stderr;
}
// What ffmpeg says about a file: duration, video size/fps/codec, audio codec.
export function probe(file) {
  const r = spawnSync(ffmpeg, ['-hide_banner', '-i', file], { encoding: 'utf8' }).stderr;
  const d = r.match(/Duration: (\d+):(\d+):([\d.]+)/);
  const line = r.match(/Stream #\S+.*Video: [^\n]*/)?.[0] || '';
  const v = line.match(/Video: (\w+)[^\n]*?, (\d{2,5})x(\d{2,5})/);
  const fps = line.match(/, ([\d.]+) fps/);
  const a = r.match(/Stream #\S+.*Audio: (\w+)/);
  return {
    duration: d ? +d[1] * 3600 + +d[2] * 60 + +d[3] : NaN,
    vcodec: v?.[1], width: +v?.[2], height: +v?.[3], fps: fps ? +fps[1] : NaN, acodec: a?.[1],
  };
}
// Exact duration of the video stream, by decoding it (the container line is rounded to 10 ms).
function streamDuration(file) {
  const out = ff(['-i', file, '-map', '0:v:0', '-f', 'null', '-']);
  const t = [...out.matchAll(/time=(\d+):(\d+):([\d.]+)/g)].pop();
  return +t[1] * 3600 + +t[2] * 60 + +t[3];
}
export function ssim(encoded, source) {
  const out = ff(['-i', encoded, '-i', source, '-lavfi', '[1:v]fps=30[ref];[0:v][ref]ssim', '-f', 'null', '-']);
  return +out.match(/All:([\d.]+)/)[1];
}
const sha = (...files) => createHash('sha256').update(files.map((f) => readFileSync(f).toString('base64')).join('|')).digest('hex').slice(0, 16);

// ── Step 1: the film and the poster ─────────────────────────────────────────────
function encodeFilm(crf, out) {
  ff(['-y', '-i', SRC.film, '-map', '0:v:0', '-map', '0:a:0', '-vf', 'fps=30',
    '-c:v', 'libx264', '-profile:v', 'high', '-preset', 'veryslow', '-tune', 'animation', '-crf', String(crf),
    '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '96k', '-ac', '2',
    '-map_metadata', '-1', '-fflags', '+bitexact', '-flags:v', '+bitexact', '-flags:a', '+bitexact',
    '-movflags', '+faststart', out]);
  return statSync(out).size;
}

export function buildMedia({ log = console.log } = {}) {
  mkdirSync(media, { recursive: true });
  const film = resolve(media, 'film.mp4'), poster = resolve(media, 'poster.webp'), note = resolve(media, 'media.json');
  const key = sha(SRC.film, SRC.poster) + '-v1';
  const cached = existsSync(note) && JSON.parse(readFileSync(note, 'utf8'));
  if (cached?.key === key && existsSync(film) && existsSync(poster)) { log('  · film and poster from cache (' + note.replace(page + '/', '') + ')'); return cached; }

  // The film: the lowest CRF (best quality) that fits in 3.0 MB, as long as SSIM holds; else quality wins up to 3.5 MB.
  log('  · re-encoding the film (1080p30, x264 veryslow); takes a few minutes');
  const tries = [];
  const tmp = (crf) => resolve(media, `film-crf${crf}.mp4`);
  const attempt = (crf) => {
    const size = encodeFilm(crf, tmp(crf)), s = ssim(tmp(crf), SRC.film), t = { crf, size, ssim: s };
    tries.push(t);
    log(`    crf ${crf}: ${(size / 1e6).toFixed(2)} MB, SSIM ${s.toFixed(4)}`);
    return t;
  };
  const fits = (t) => t.size <= LIMITS.film && t.ssim >= LIMITS.ssim;
  let pick = null;
  // Start at CRF 24 (the plan). If it fits, step down while the next one still fits; if not, step up until one does.
  let t = attempt(24);
  if (fits(t)) {
    pick = t;
    for (let crf = 23; crf >= 18; crf--) { const n = attempt(crf); if (!fits(n)) break; pick = n; }
  } else {
    for (let crf = 25; crf <= 32 && t.ssim >= LIMITS.ssim; crf++) { t = attempt(crf); if (fits(t)) { pick = t; break; } }
  }
  if (!pick) pick = tries.filter((x) => x.ssim >= LIMITS.ssim && x.size <= LIMITS.filmMax).sort((a, b) => a.crf - b.crf)[0] || null;
  if (!pick) throw new Error('no CRF keeps SSIM ≥ 0.97 within 3.5 MB: ' + JSON.stringify(tries));
  renameSync(tmp(pick.crf), film);
  for (const x of tries) if (existsSync(tmp(x.crf))) unlinkSync(tmp(x.crf));

  // The poster: the highest WebP quality that fits in 60 KB.
  let q = 90, psize;
  for (; q >= 40; q -= 5) {
    ff(['-y', '-i', SRC.poster, '-c:v', 'libwebp', '-quality', String(q), '-compression_level', '6', '-map_metadata', '-1', '-fflags', '+bitexact', poster]);
    psize = statSync(poster).size;
    if (psize <= LIMITS.poster) break;
  }
  const info = { key, film: { ...pick, tries }, poster: { quality: q, size: psize } };
  writeFileSync(note, JSON.stringify(info, null, 2) + '\n');
  return info;
}

// Every promise of the plan's film section, as a list of [ok, what, detail].
export function mediaReport() {
  const film = resolve(media, 'film.mp4'), poster = resolve(media, 'poster.webp');
  const f = probe(film), p = probe(poster), src = probe(SRC.film);
  const dur = streamDuration(film), srcDur = streamDuration(SRC.film);
  const size = statSync(film).size, s = ssim(film, SRC.film), psize = statSync(poster).size;
  return [
    [size <= LIMITS.filmMax && (size <= LIMITS.film || s >= LIMITS.ssim), `film ${(size / 1e6).toFixed(2)} MB (≤ 3.0 MB, 3.5 MB only to keep SSIM)`, size],
    [s >= LIMITS.ssim, `film SSIM ${s.toFixed(4)} vs the source at 30 fps (≥ 0.97)`, s],
    [f.vcodec === 'h264' && f.width === 1920 && f.height === 1080 && Math.round(f.fps) === 30, 'film is H.264 1920 × 1080 at 30 fps', f],
    [f.acodec === 'aac', 'film has an AAC audio track', f.acodec],
    [Math.abs(dur - srcDur) <= LIMITS.durTol, `film runs ${dur.toFixed(3)} s, source ${srcDur.toFixed(3)} s (within 0.05 s)`, { dur, srcDur, src: src.duration }],
    [p.vcodec === 'webp' && p.width === 1920 && p.height === 1080 && psize <= LIMITS.poster, `poster WebP 1920 × 1080, ${(psize / 1e3).toFixed(1)} KB (≤ 60 KB)`, { ...p, psize }],
  ];
}

// ── Step 2: the one file ────────────────────────────────────────────────────────
const b64 = (file) => readFileSync(file).toString('base64');
const dataUrl = (file, type) => `data:${type};base64,${b64(file)}`;

// Exact, named replacements: each must match exactly once, or the build fails.
function swap(html, name, from, to) {
  const n = html.split(from).length - 1;
  if (n !== 1) throw new Error(`replacement "${name}" matched ${n} times (expected 1); has index.html changed? Update build.mjs.`);
  return html.replace(from, () => to);
}

// The loader: a base64 block in the page → a blob: URL, decoded once and cached.
const LOADER = `<script>
// Standalone build: every video sits in this file as a base64 block; media(id) turns one into a blob: URL, once.
window.media = (function () {
  var urls = {};
  return function (id) {
    if (urls[id]) return urls[id];
    var el = document.getElementById(id), bin = atob(el.textContent.replace(/\\s+/g, '')), bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    el.textContent = '';
    return (urls[id] = URL.createObjectURL(new Blob([bytes], { type: el.getAttribute('data-type') })));
  };
})();
</script>
`;

export function render() {
  let h = readFileSync(SRC.html, 'utf8');
  const filmFile = resolve(media, 'film.mp4'), posterFile = resolve(media, 'poster.webp');
  for (const f of [filmFile, posterFile]) if (!existsSync(f)) throw new Error('missing ' + f + ': run the media step first');

  h = swap(h, 'favicon', 'href="../../src-tauri/icons/32x32.png"', `href="${dataUrl(SRC.favicon, 'image/png')}"`);
  h = swap(h, 'loader', `<script>document.documentElement.classList.add('js');</script>\n`,
    `<script>document.documentElement.classList.add('js');</script>\n` + LOADER);

  // Hero: one MP4 from the loader, a WebP poster. The block is parsed after this script, so wait for the DOM.
  h = swap(h, 'film poster', 'poster="../loop-video/final/magiccut-loop_poster.jpg"', `poster="${dataUrl(posterFile, 'image/webp')}"`);
  h = swap(h, 'film sources',
    '        <source src="../loop-video/final/magiccut-loop_1080p.webm" type="video/webm">\n        <source src="../loop-video/final/magiccut-loop_1080p.mp4" type="video/mp4">\n', '');
  h = swap(h, 'film autoplay',
    `        // Autoplay unless the visitor asked for less motion (the attribute alone would ignore that).
        (function () {
          var f = document.getElementById('film');
          if (!matchMedia('(prefers-reduced-motion: reduce)').matches) { f.autoplay = true; f.play().catch(function () {}); }
        })();`,
    `        // Autoplay unless the visitor asked for less motion (the attribute alone would ignore that).
        // Standalone: the film's bytes are at the end of the file, so its src is set once the page is parsed.
        (function () {
          var f = document.getElementById('film');
          function go() {
            f.src = media('m-film');
            if (!matchMedia('(prefers-reduced-motion: reduce)').matches) { f.autoplay = true; f.play().catch(function () {}); }
          }
          if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go); else go();
        })();`);

  // Rows: no <source>; a data-media id the row script loads from; the still once as WebP, poster and fallback <img>.
  const blocks = [['m-film', filmFile]];
  ROWS.forEach((name, i) => {
    const id = `m-row${i + 1}`, still = dataUrl(SRC.row(name, 'webp'), 'image/webp');
    blocks.push([id, SRC.row(name, 'mp4')]);
    h = swap(h, `row ${i + 1} poster`, `preload="metadata" poster="../core-features/images/${name}.webp"`, `preload="metadata" data-media="${id}" poster="${still}"`);
    h = swap(h, `row ${i + 1} sources`,
      `        <source src="../core-features/images/${name}.webm" type="video/webm">\n        <source src="../core-features/images/${name}.mp4" type="video/mp4">\n`, '');
    h = swap(h, `row ${i + 1} picture`,
      `          <source srcset="../core-features/images/${name}.webp" type="image/webp">\n          <img src="../core-features/images/${name}.png"`,
      `          <img src="${still}"`);
  });
  h = swap(h, 'row load', `      v.preload = 'auto';\n      v.load();`, `      v.src = media(v.dataset.media);\n      v.preload = 'auto';\n      v.load();`);
  h = swap(h, 'icon', 'src="../../src-tauri/icons/128x128@2x.png"', `src="${dataUrl(SRC.icon, 'image/png')}"`);

  // The video bytes: after the markup, before the page script (so the script can decode them at once).
  const wrap = (s) => s.replace(/.{1,76}/g, '$&\n');
  const tail = blocks.map(([id, f]) => `<script type="application/octet-stream" id="${id}" data-type="video/mp4">\n${wrap(b64(f))}</script>\n`).join('');
  h = swap(h, 'blocks', '</main>\n\n<script>\n', `</main>\n\n<!-- Standalone build: the videos, base64 (built by marketing/page/standalone/build.mjs; do not edit). -->\n${tail}\n<script>\n`);

  // Nothing outside may be left.
  const left = [...h.matchAll(/\.\.\/|\.webm\b|\.png\b|\.jpe?g\b|https?:\/\//g)].map((m) => h.slice(Math.max(0, m.index - 40), m.index + 20));
  if (left.length) throw new Error('outside references left in the standalone file:\n' + left.join('\n'));
  return h;
}

// ── CLI ─────────────────────────────────────────────────────────────────────────
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  console.log('Standalone page · step 1: film and poster');
  const info = buildMedia();
  let bad = 0;
  for (const [ok, what, detail] of mediaReport()) { console.log(`  ${ok ? '✓' : '✗'} ${what}`); if (!ok) { bad++; console.log('    → ' + JSON.stringify(detail)); } }
  if (info.film.size > LIMITS.film) console.log(`  ! the film needs ${(info.film.size / 1e6).toFixed(2)} MB to keep SSIM ≥ 0.97 (over the 3.0 MB target)`);
  if (bad) { console.log(`\n${bad} media check(s) failed`); process.exit(1); }
  if (process.argv.includes('--media')) process.exit(0);

  console.log('Standalone page · step 2: the one file');
  const html = render();
  writeFileSync(OUT, html);
  const size = Buffer.byteLength(html);
  console.log(`  ✓ wrote ${OUT.replace(page + '/', 'marketing/page/')} (${(size / 1e6).toFixed(2)} MB)`);
  if (size > LIMITS.file) { console.log('  ✗ over the 5.0 MB cap'); process.exit(1); }
}
