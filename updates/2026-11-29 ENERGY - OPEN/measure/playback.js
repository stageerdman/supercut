// Stand-in for playback in the editor: the webview decodes the full 4K HEVC source in real time with VideoToolbox.
// One stream = the shown <video>; two = shown + twin playing ahead near a cut. Decode only, 60 s each, no sound.
const path = require('path');
const { FFMPEG, measureAll } = require('./sample');

const SRC = path.join(__dirname, 'media', 'hour-4k-hevc.mov');
const decode = (at) => [FFMPEG, ['-hide_banner', '-loglevel', 'error', '-nostdin', '-re', '-hwaccel', 'videotoolbox',
  '-ss', String(at), '-t', '60', '-i', SRC, '-an', '-f', 'null', '-']];
const proxy = (at) => [FFMPEG, ['-hide_banner', '-loglevel', 'error', '-nostdin', '-re', '-hwaccel', 'videotoolbox',
  '-ss', String(at), '-t', '60', '-i', path.join(__dirname, 'media', 'out', 'c.mp4'), '-an', '-f', 'null', '-']];

(async () => {
  await measureAll('playback decode: 1 x 4K HEVC at 1x', [decode(0)]);
  await measureAll('playback decode: 2 x 4K HEVC at 1x (shown + twin)', [decode(0), decode(600)]);
  await measureAll('playback decode: 1 x 720p H.264 proxy at 1x', [proxy(0)]);
})();
