// Sums every out/*.sim-<level>.json: fates, recall per detector, and how much recall a minimum spot length
// would cost (the dropped word's own length stands in for its spot's length).
const fs = require('node:fs');

const files = fs.readdirSync('out').filter((f) => /\.sim-(soft|mid|hard)\.json$/.test(f));
for (const level of ['soft', 'mid', 'hard']) {
  const runs = files.filter((f) => f.endsWith(`.sim-${level}.json`)).map((f) => JSON.parse(fs.readFileSync(`out/${f}`, 'utf8')));
  if (!runs.length) continue;
  const rows = runs.flatMap((r) => r.rows);
  const sum = (k) => runs.reduce((a, r) => a + r.res[k], 0);
  const dropped = rows.filter((x) => x.fate === 'dropped'), changed = rows.filter((x) => x.fate === 'changed');
  const n = (xs, f) => xs.filter(f).length;
  const pct = (a, b) => (b ? `${a}/${b} (${Math.round((100 * a) / b)}%)` : '0/0');
  console.log(`\n## ${level}: ${runs.length} recordings, ${sum('seconds').toFixed(0)} s, ${rows.length} mumbled words → kept ${n(rows, (x) => x.fate === 'kept')}, changed ${changed.length}, dropped ${dropped.length}`);
  console.log(`  A (VAD − words) finds dropped: ${pct(n(dropped, (x) => x.A), dropped.length)}`);
  console.log(`  B re-hear alone gives words:   ${pct(n(dropped, (x) => x.B), dropped.length)}, exact word ${n(dropped, (x) => x.Bexact)}`);
  console.log(`  C P(blank) dip:                ${pct(n(dropped, (x) => x.C), dropped.length)}`);
  console.log(`  D weak word on changed:        ${pct(n(changed, (x) => x.D), changed.length)}`);
  console.log(`  dropped with VAD max ≥ 0.5:    ${pct(n(dropped, (x) => x.vadMax >= 0.5), dropped.length)}`);
  console.log(`  new A spots not at a target:   ${sum('otherNewA')} (base had ${sum('baseASpots')})`);
  const len = (x) => x.aDur ?? x.e - x.s; // older runs lack aDur: the word's own length stands in
  for (const min of [0.5, 0.8, 1.2]) console.log(`  A recall if spots < ${min} s hidden: ${pct(n(dropped, (x) => x.A && len(x) >= min), dropped.length)}`);
  const miss = dropped.filter((x) => !x.A);
  console.log(`  A misses: ${miss.length}, of them VAD max < 0.5 (VAD deaf): ${n(miss, (x) => x.vadMax < 0.5)}, rest = neighbour word timing covers the gap`);
}
