// Measures one run: wall time, CPU seconds (from /usr/bin/time -l), and while it runs, `top` POWER
// (Activity Monitor's energy impact) per process name and GPU use from ioreg. Silent: nothing here plays sound.
const { spawn, execFileSync } = require('child_process');

const FFMPEG = '/Applications/Magic Cut.app/Contents/MacOS/ffmpeg';

function gpuPercent() {
  const out = execFileSync('ioreg', ['-r', '-d', '1', '-c', 'IOAccelerator']).toString();
  const m = out.match(/"Device Utilization %"=(\d+)/);
  return m ? Number(m[1]) : NaN;
}

// One `top` snapshot: { name: { cpu, power } } summed over processes whose name matches `pick`.
function parseTop(text, pick) {
  const rows = {};
  const lines = text.split('\n');
  const last = lines.lastIndexOf(lines.slice().reverse().find((l) => l.startsWith('PID')));
  for (const line of lines.slice(last + 1)) {
    const m = line.match(/^\s*(\d+)\s+(.+?)\s+([\d.]+)\s+([\d.]+)\s*$/);
    if (!m || !pick.test(m[2])) continue;
    const r = (rows[m[2]] ||= { cpu: 0, power: 0 });
    r.cpu += Number(m[3]);
    r.power += Number(m[4]);
  }
  return rows;
}

function topOnce(pick) {
  // Two samples 1 s apart: the first sample of `top` has no CPU deltas.
  const out = execFileSync('top', ['-l', '2', '-s', '1', '-stats', 'pid,command,cpu,power', '-o', 'power', '-n', '40']).toString();
  return parseTop(out, pick);
}

// Samples power and GPU every ~2 s until `isDone()`; returns averages per process name.
async function sampleWhile(isDone, pick) {
  const sums = {};
  let n = 0;
  let gpu = 0;
  while (!isDone()) {
    const rows = topOnce(pick);
    gpu += gpuPercent();
    n++;
    for (const [k, v] of Object.entries(rows)) {
      const s = (sums[k] ||= { cpu: 0, power: 0 });
      s.cpu += v.cpu;
      s.power += v.power;
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  const avg = {};
  for (const [k, v] of Object.entries(sums)) avg[k] = { cpu: +(v.cpu / n).toFixed(1), power: +(v.power / n).toFixed(1) };
  return { samples: n, gpu: +(gpu / Math.max(n, 1)).toFixed(1), procs: avg };
}

function parseTime(stderr) {
  const num = (re) => Number((stderr.match(re) || [])[1]);
  return {
    wall: num(/([\d.]+) real/),
    user: num(/([\d.]+) user/),
    sys: num(/([\d.]+) sys/),
    maxRssMB: Math.round(num(/(\d+)\s+maximum resident set size/) / 1e6),
  };
}

function timed(cmd, args) {
  let err = '';
  const child = spawn('/usr/bin/time', ['-l', cmd, ...args], { stdio: ['ignore', 'ignore', 'pipe'] });
  child.stderr.on('data', (d) => (err += d));
  return new Promise((r) => child.on('exit', (code) => r({ code, err })));
}

// Runs every [cmd, args] of `jobs` at once under /usr/bin/time -l, sampling `pick` processes while they run.
async function measureAll(label, jobs, pick = /ffmpeg/) {
  let done = false;
  const start = Date.now();
  const all = Promise.all(jobs.map(([cmd, args]) => timed(cmd, args))).finally(() => (done = true));
  const [load, outs] = await Promise.all([sampleWhile(() => done, pick), all]);
  const bad = outs.find((o) => o.code !== 0);
  if (bad) throw new Error(`${label}: exit ${bad.code}: ${bad.err.slice(-800)}`);
  const times = outs.map((o) => parseTime(o.err));
  const cpu = times.reduce((s, t) => s + t.user + t.sys, 0);
  const result = { label, jobs: jobs.length, wall: +((Date.now() - start) / 1000).toFixed(1), cpuSeconds: +cpu.toFixed(1), ...load };
  console.log(JSON.stringify(result));
  return result;
}

const measure = (label, cmd, args, pick) => measureAll(label, [[cmd, args]], pick);

module.exports = { FFMPEG, measure, measureAll, sampleWhile, topOnce, gpuPercent, parseTop };
