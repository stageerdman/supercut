// Downloads the Parakeet preprocessor (nemo128.onnx, log-mel features) into ./models. The app has it compiled in
// Rust; the spike needs it as ONNX. Usage: node fetch.js
const fs = require('node:fs');
const path = require('node:path');

const URL = 'https://huggingface.co/istupakov/parakeet-tdt-0.6b-v3-onnx/resolve/main/nemo128.onnx';
(async () => {
  const dir = path.join(__dirname, 'models');
  fs.mkdirSync(dir, { recursive: true });
  const r = await fetch(URL);
  if (!r.ok) throw new Error(`${r.status} ${URL}`);
  const b = Buffer.from(await r.arrayBuffer());
  fs.writeFileSync(path.join(dir, 'nemo128.onnx'), b);
  console.log(`nemo128.onnx ${b.length} bytes`);
})();
