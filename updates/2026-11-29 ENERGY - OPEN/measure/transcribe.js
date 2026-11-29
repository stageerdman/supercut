// Transcribes the 1 h test video with the installed app's own CLI mode (`--transcribe`: bundled ffmpeg + Silero +
// Parakeet on ONNX Runtime, exactly what the import runs), measuring CPU seconds, wall time, POWER and GPU.
const path = require('path');
const { measure } = require('./sample');

const APP = '/Applications/Magic Cut.app/Contents/MacOS/supercut';
const SRC = path.join(__dirname, 'media', process.argv[2] || 'hour-4k-hevc.mov');

measure('transcription of 1 h (Parakeet, app --transcribe)', APP, ['--transcribe', SRC], /supercut|ffmpeg/);
