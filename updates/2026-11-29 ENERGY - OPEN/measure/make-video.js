// Makes a silent-to-the-room 1 h test video like an iPhone .MOV (4K HEVC + AAC speech) in ./media (git-ignored).
// Speech comes from `say -o` (writes a file, never plays aloud). 60 s are encoded once, then copied 60 times.
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { FFMPEG } = require('./sample');

const dir = path.join(__dirname, 'media');
fs.mkdirSync(dir, { recursive: true });
const at = (f) => path.join(dir, f);
const ff = (args) => execFileSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-nostdin', '-y', ...args], { stdio: 'inherit' });

const text = 'Today I want to show you how the editor works. ' +
  'First we load a long recording, then we cut the pauses, um, and the repeated takes. ' +
  'So, basically, the idea is simple. We keep what matters and drop the rest. ';
execFileSync('say', ['-o', at('speech.aiff'), text.repeat(4)]);

const minute = at('minute.mov');
ff(['-stream_loop', '-1', '-i', at('speech.aiff'), '-f', 'lavfi', '-i', 'testsrc2=size=3840x2160:rate=30', '-t', '60',
  '-map', '1:v', '-map', '0:a', '-c:v', 'hevc_videotoolbox', '-b:v', '8M', '-tag:v', 'hvc1', '-g', '60',
  '-c:a', 'aac', '-b:a', '128k', '-ar', '48000', minute]);

fs.writeFileSync(at('list.txt'), `file '${minute}'\n`.repeat(60));
ff(['-f', 'concat', '-safe', '0', '-i', at('list.txt'), '-c', 'copy', '-movflags', '+faststart', at('hour-4k-hevc.mov')]);
console.log('made', at('hour-4k-hevc.mov'), (fs.statSync(at('hour-4k-hevc.mov')).size / 1e9).toFixed(2), 'GB');
