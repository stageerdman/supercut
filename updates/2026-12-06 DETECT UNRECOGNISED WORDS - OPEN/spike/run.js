// Transcribes a recording the app's way and saves everything to out/<name>.json.
// Usage: node run.js <file> [from s] [to s]
const fs = require('node:fs');
const path = require('node:path');
const asr = require('./asr');

(async () => {
  const [file, from, to] = process.argv.slice(2);
  const t0 = Date.now();
  const samples = asr.decode(file, { from: from && +from, to: to && +to });
  const r = await asr.transcribe(samples, { log: (m) => process.stderr.write(m + '\n') });
  const name = path.basename(file).replace(/\.\w+$/, '') + (from ? `.${from}-${to}` : '');
  fs.mkdirSync(path.join(__dirname, 'out'), { recursive: true });
  fs.writeFileSync(path.join(__dirname, 'out', name + '.json'), JSON.stringify({ file, from: +from || 0, seconds: samples.length / asr.RATE, ...r }));
  console.log(`${name}: ${(samples.length / asr.RATE).toFixed(0)} s audio, ${r.words.length} words, ${r.speech.length} runs, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  console.log(r.words.map((w) => w.w).join(' ').slice(0, 600));
})();
