// Join breakdown on the final 22-cut state left by `node cut-speed.js 4` (media/today/list.txt, graph.txt and
// media/grid-4/list.txt). What does the join cost, and which part: the picture copy, the sound graph, the bytes
// written, or the number of files? And how fast is a WINDOW join (only the pieces ±60 s around the playhead)?
// Also: why the grid pieces' sound came out 1.34 s short — one piece's picture and sound lengths, and a fixed piece.
// Usage: node join.js. Results: stdout + results-join.json.
const fs = require('fs');
const path = require('path');
const { spawn, spawnSync } = require('child_process');

const FFMPEG = '/Applications/Magic Cut.app/Contents/MacOS/ffmpeg';
const DIR = path.join(__dirname, 'media');
const SRC = path.join(DIR, 'proxy-15min.mp4');
const T = path.join(DIR, 'today');
const G = path.join(DIR, 'grid-4');
const OUT = path.join(DIR, 'join');
const QUIET = ['-hide_banner', '-loglevel', 'error', '-nostdin', '-y'];
const FPS = 30;

function run(args) {
  return new Promise((ok, no) => {
    const p = spawn(FFMPEG, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    p.stderr.on('data', (d) => { err += d; });
    p.on('close', (code) => (code === 0 ? ok() : no(new Error(`ffmpeg ${code}: ${err.slice(0, 400)}`))));
  });
}
// best of 3 wall seconds (the first run warms the disk cache like the app's second edit does)
async function best(args) {
  let b = Infinity;
  for (let k = 0; k < 3; k++) { const t = Date.now(); await run(args); b = Math.min(b, (Date.now() - t) / 1000); }
  return +b.toFixed(3);
}
function lengthOf(file, stream) {
  const err = spawnSync(FFMPEG, ['-hide_banner', '-nostdin', '-i', file, '-map', `0:${stream}`, '-f', 'null', '-'], { encoding: 'utf8' }).stderr;
  const t = [...err.matchAll(/time=(\d+):(\d+):([\d.]+)/g)].pop();
  return t ? +(Number(t[1]) * 3600 + Number(t[2]) * 60 + Number(t[3])).toFixed(3) : null;
}
const mb = (f) => +(fs.statSync(f).size / 1e6).toFixed(1);
const filesOf = (list) => fs.readFileSync(list, 'utf8').trim().split('\n').map((l) => l.slice(6, -1));
// piece-<startMs>-<frames>.mov / clip-<startMs>-<frames>.mp4
const framesOf = (f) => Number(path.basename(f).split('.')[0].split('-')[2]);

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const r = {};
  const tList = path.join(T, 'list.txt');
  const gList = path.join(G, 'list.txt');
  const gFiles = filesOf(gList);

  // 1) today's join as the app does it (picture copy + sound graph + faststart)
  const todayFull = path.join(OUT, 'today-full.mov');
  r.todayFull = await best([...QUIET, '-f', 'concat', '-safe', '0', '-i', tList, '-i', SRC, '-filter_complex_script', path.join(T, 'graph.txt'),
    '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'pcm_s16le', '-movflags', '+faststart', '-f', 'mov', todayFull]);
  r.todayFullMB = mb(todayFull);
  // 1b) same without faststart
  r.todayNoFaststart = await best([...QUIET, '-f', 'concat', '-safe', '0', '-i', tList, '-i', SRC, '-filter_complex_script', path.join(T, 'graph.txt'),
    '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'pcm_s16le', '-f', 'mov', path.join(OUT, 'today-nofs.mov')]);
  // 2) picture only: concat copy of the clips
  r.todayPictureOnly = await best([...QUIET, '-f', 'concat', '-safe', '0', '-i', tList, '-c', 'copy', '-f', 'mov', path.join(OUT, 'today-pic.mov')]);
  // 3) sound only: the graph to PCM
  // (input 0 is a dummy so the graph's [1:a] still points at the source)
  r.todaySoundOnly = await best([...QUIET, '-f', 'lavfi', '-i', 'anullsrc', '-i', SRC, '-filter_complex_script', path.join(T, 'graph.txt'),
    '-map', '[a]', '-c:a', 'pcm_s16le', '-f', 'mov', path.join(OUT, 'today-snd.mov')]);
  // 3b) sound only, AAC instead of PCM (4x fewer bytes)
  r.todaySoundOnlyAac = await best([...QUIET, '-f', 'lavfi', '-i', 'anullsrc', '-i', SRC, '-filter_complex_script', path.join(T, 'graph.txt'),
    '-map', '[a]', '-c:a', 'aac', '-b:a', '128k', '-f', 'mov', path.join(OUT, 'today-snd-aac.mov')]);

  // 4) grid: 232 files copy, to null (reading + demux only) vs to a file (plus writing)
  r.gridFiles = gFiles.length;
  r.gridToNull = await best([...QUIET, '-f', 'concat', '-safe', '0', '-i', gList, '-c', 'copy', '-f', 'null', '-']);
  const gridFull = path.join(OUT, 'grid-full.mov');
  r.gridToFile = await best([...QUIET, '-f', 'concat', '-safe', '0', '-i', gList, '-c', 'copy', '-f', 'mov', gridFull]);
  r.gridFullMB = mb(gridFull);
  r.gridPictureOnly = await best([...QUIET, '-f', 'concat', '-safe', '0', '-i', gList, '-an', '-c', 'copy', '-f', 'mov', path.join(OUT, 'grid-pic.mov')]);

  // 5) window join: the pieces whose place in the edit is within ±60 s of a playhead in the middle
  let at = 0;
  const placed = gFiles.map((f) => { const p = { f, s: at, e: at + framesOf(f) / FPS }; at = p.e; return p; });
  const mid = at / 2;
  const win = placed.filter((p) => p.e > mid - 60 && p.s < mid + 60);
  const wList = path.join(OUT, 'window.txt');
  fs.writeFileSync(wList, win.map((p) => `file '${p.f}'\n`).join(''));
  r.windowPieces = win.length;
  r.windowSeconds = +(win[win.length - 1].e - win[0].s).toFixed(2);
  r.windowJoin = await best([...QUIET, '-f', 'concat', '-safe', '0', '-i', wList, '-c', 'copy', '-f', 'mov', path.join(OUT, 'window.mov')]);
  // 5b) window ±20 s
  const win20 = placed.filter((p) => p.e > mid - 20 && p.s < mid + 20);
  const w20 = path.join(OUT, 'window20.txt');
  fs.writeFileSync(w20, win20.map((p) => `file '${p.f}'\n`).join(''));
  r.window20Pieces = win20.length;
  r.window20Join = await best([...QUIET, '-f', 'concat', '-safe', '0', '-i', w20, '-c', 'copy', '-f', 'mov', path.join(OUT, 'window20.mov')]);

  // 6) sound drift: one grid piece's own lengths, and the concat's
  const one = gFiles[Math.floor(gFiles.length / 2)];
  r.onePiece = { file: path.basename(one), want: +(framesOf(one) / FPS).toFixed(4), picture: lengthOf(one, 'v'), sound: lengthOf(one, 'a') };
  r.gridFullLengths = { picture: lengthOf(gridFull, 'v'), sound: lengthOf(gridFull, 'a') };
  console.log(JSON.stringify(r, null, 1));
  fs.writeFileSync(path.join(__dirname, 'results-join.json'), JSON.stringify(r, null, 1));
}

main().catch((e) => { console.error(e); process.exit(1); });
