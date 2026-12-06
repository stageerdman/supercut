// Prints each model's input/output names. Usage: node io.js <onnx>...
const ort = require('onnxruntime-node');
(async () => {
  for (const f of process.argv.slice(2)) {
    const s = await ort.InferenceSession.create(f);
    console.log(f.split('/').pop(), 'in', s.inputNames, 'out', s.outputNames);
    if (s.inputMetadata) console.log(JSON.stringify(s.inputMetadata), JSON.stringify(s.outputMetadata));
  }
})();
