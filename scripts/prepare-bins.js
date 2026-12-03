// Puts the ffmpeg binary where Tauri's `bundle.externalBin` expects it
// (src-tauri/binaries/ffmpeg-<target triple>). Tauri ships it inside the .app next to SuperCut.
const fs = require('node:fs');
const path = require('node:path');

const triple = { arm64: 'aarch64-apple-darwin', x64: 'x86_64-apple-darwin' }[process.arch];
const dest = path.join(__dirname, '..', 'src-tauri', 'binaries', `ffmpeg-${triple}`);
// A fresh checkout (e.g. the studio's merge check) may not have node_modules yet:
// install once, then carry on, so `npm test` works without a manual `npm install`.
function ffmpegPath() {
  try {
    return require('ffmpeg-static');
  } catch (e) {
    if (e.code !== 'MODULE_NOT_FOUND') throw e;
    console.log('ffmpeg-static missing: running npm install');
    require('node:child_process').execSync('npm install --no-audit --no-fund', {
      cwd: path.join(__dirname, '..'),
      stdio: 'inherit',
    });
    return require('ffmpeg-static');
  }
}
const src = ffmpegPath();

if (!fs.existsSync(dest) || fs.statSync(dest).size !== fs.statSync(src).size) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
  fs.chmodSync(dest, 0o755);
  console.log('ffmpeg ->', dest);
}
