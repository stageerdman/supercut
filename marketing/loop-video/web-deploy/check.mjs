// Poll URLs until each page and its video files answer 200 (or time out).
// Usage: node check.mjs <maxSeconds> <baseUrl...>
const [max, ...bases] = process.argv.slice(2);
const files = ['', 'magiccut-loop_1080p.mp4', 'magiccut-loop_1080p.webm', 'magiccut-loop_poster.jpg'];
const end = Date.now() + Number(max) * 1000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const base of bases) {
  let ok = false, last = '';
  while (!ok && Date.now() < end) {
    try {
      const rs = await Promise.all(files.map((f) => fetch(base + f, { method: 'HEAD' })));
      last = rs.map((r, i) => `${r.status} ${r.headers.get('content-type')} ${r.headers.get('content-length')} /${files[i]}`).join('\n  ');
      ok = rs.every((r) => r.status === 200);
    } catch (e) { last = 'error ' + (e.cause?.code || e.message); }
    if (!ok) await sleep(15000);
  }
  console.log(ok ? 'OK  ' : 'NOT YET', base, '\n  ' + last);
}
