// Turns speech into words with times. Runs off to the side so the page stays smooth. The model is in this folder, so nothing is sent anywhere.
import { pipeline, env } from './vendor/transformers.js';
const here = new URL('./vendor/', import.meta.url);
env.allowRemoteModels = false; env.allowLocalModels = true; env.localModelPath = here.pathname; env.useBrowserCache = false;
env.backends.onnx.wasm.wasmPaths = here.href; env.backends.onnx.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;
let ready;
const start = () => ready ||= pipeline('automatic-speech-recognition', 'whisper-base.en', { dtype: 'q8', device: 'wasm' });
onmessage = async ({ data: { pcm, id } }) => {
  try {
    const hear = await start(), rate = 16000, words = [], span = 28 * rate;
    // Long recordings are read in pieces, cut at the quietest moment so no word is split.
    for (let a = 0; a < pcm.length;) {
      let b = Math.min(pcm.length, a + span);
      if (b < pcm.length) { let low = Infinity, at = b; for (let i = b - 6 * rate; i < b; i += 800) { let s = 0; for (let j = i; j < i + 1600; j++) s += Math.abs(pcm[j]); if (s < low) { low = s; at = i + 800; } } b = at; }
      const piece = pcm.slice(a, b); let peak = 0; for (const v of piece) peak = Math.max(peak, Math.abs(v));
      if (peak > .003 && piece.length > 1600) for (const c of (await hear(piece, { return_timestamps: 'word' })).chunks) words.push({ text: c.text, start: a / rate + (c.timestamp[0] ?? 0), end: c.timestamp[1] == null ? null : a / rate + c.timestamp[1] });
      a = b; postMessage({ id, progress: b / pcm.length });
    }
    postMessage({ id, words });
  } catch (e) { postMessage({ id, error: String(e?.message || e) }); }
};
