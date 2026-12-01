// Where do the clocks of a recording disagree? For each file: the audio and video streams' first timestamps, and every
// hole or overlap in the audio packets' timestamps (a raw decode to samples, which the transcript and the waveform use,
// glues the packets together and so loses each hole). Stream copy only: no decode, reads the file once.
// Usage: node probe.js <file>... Results: JSON on stdout.
const { spawnSync } = require('child_process');
const FFMPEG = require('ffmpeg-static');

function probe(file) {
  // framecrc: "#tb N: num/den" headers, then "stream, dts, pts, duration, size, crc" per packet.
  const r = spawnSync(FFMPEG, ['-hide_banner', '-nostdin', '-i', file, '-map', '0:v:0', '-map', '0:a:0', '-c', 'copy', '-f', 'framecrc', '-'],
    { encoding: 'utf8', maxBuffer: 1 << 30 });
  const tb = {};
  const first = {};
  const last = {};
  const gaps = [];
  let audioEnd = null; // where the previous audio packet ended, in seconds
  let audioPlayed = 0; // seconds of audio a raw decode would produce (sum of packet durations)
  let vframes = 0;
  const vdur = {};
  for (const line of r.stdout.split('\n')) {
    const m = line.match(/^#tb (\d+): (\d+)\/(\d+)/);
    if (m) { tb[m[1]] = Number(m[2]) / Number(m[3]); continue; }
    if (!line || line[0] === '#') continue;
    const [s, , pts, dur] = line.split(',').map((x) => Number(x.trim()));
    const t = pts * tb[s];
    const d = dur * tb[s];
    if (first[s] === undefined) first[s] = t;
    last[s] = t + d;
    if (s === 1) {
      if (audioEnd !== null && Math.abs(t - audioEnd) > 0.0015) gaps.push({ at: +t.toFixed(3), ms: +((t - audioEnd) * 1000).toFixed(1), heardBefore: +audioPlayed.toFixed(3) });
      audioEnd = t + d;
      audioPlayed += d;
    } else {
      vframes++;
      const k = d.toFixed(4);
      vdur[k] = (vdur[k] || 0) + 1;
    }
  }
  const info = r.stderr.split('\n').filter((l) => /Duration|Stream #0:[01]/.test(l)).map((l) => l.trim());
  const holes = gaps.reduce((a, g) => a + g.ms, 0);
  return {
    file: file.split('/').pop(),
    info,
    videoStart: first[0], audioStart: first[1], videoEnd: last[0], audioEnd: last[1],
    audioVsVideoStartMs: +(((first[1] ?? 0) - (first[0] ?? 0)) * 1000).toFixed(1),
    audioSamplesSeconds: +audioPlayed.toFixed(3),
    audioTimelineSeconds: +((last[1] ?? 0) - (first[1] ?? 0)).toFixed(3),
    holesTotalMs: +holes.toFixed(1),
    holeCount: gaps.length,
    holes: gaps.slice(0, 40),
    vframes,
    frameDurations: Object.fromEntries(Object.entries(vdur).sort((a, b) => b[1] - a[1]).slice(0, 6)),
    stderrTail: r.status ? r.stderr.slice(-400) : undefined,
  };
}

for (const f of process.argv.slice(2)) console.log(JSON.stringify(probe(f), null, 1));
