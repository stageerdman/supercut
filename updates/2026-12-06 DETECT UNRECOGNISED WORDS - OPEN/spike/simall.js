// Runs sim.js for every conversation recording × level, one after another; skips results already on disk.
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');

const RECS = [['2026-10-27 23-49-22'], ['2026-11-18 19-23-02'], ['2026-11-19 20-16-49'], ['2026-11-20 21-41-18', '600']];
// node simall.js [level ...]   (default: all three)
const levels = process.argv.length > 2 ? process.argv.slice(2) : ['soft', 'mid', 'hard'];
const redo = process.argv.length > 2; // naming levels re-runs them even if results exist
for (const level of levels) {
  for (const [name, maxS] of RECS) {
    if (!redo && fs.existsSync(`out/${name}.sim-${level}.json`)) continue;
    const args = ['sim.js', `out/${name}.json`, level, ...(maxS ? [maxS] : [])];
    console.log('>', name, level);
    execFileSync(process.execPath, args, { stdio: 'inherit' });
  }
}
