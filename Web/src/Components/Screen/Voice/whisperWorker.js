// Speech to text on this computer, for the desktop app (it has no speech service of its own, unlike Chrome and
// the phone). Runs Whisper in the background so the page stays smooth. The model is downloaded once from Hugging Face
// (about 80 MB) and kept by the app; after that it works without the internet. The audio never leaves the computer.
import { pipeline, env } from '@huggingface/transformers';

env.allowLocalModels = false;   // models come from Hugging Face, then from the app's own cache
env.useBrowserCache = true;

// English: the "base" model (77 MB, fast). Hindi: "small" hears Hindi far better (249 MB), so it is downloaded only by
// people who speak to the app in Hindi.
const MODELS = { en: 'onnx-community/whisper-base', hi: 'onnx-community/whisper-small' };
const loadingBy = {};

const load = (send, lang) => {
  const key = /^hi/i.test(lang || '') ? 'hi' : 'en';
  const MODEL = MODELS[key];
  let loading = loadingBy[key];
  if (!loading) {
    // the library sums the files itself ("progress_total"): 0–100 and the size in bytes
    const progress = (p) => {
      if (p?.status === 'progress_total' && p.total) send({ type: 'progress', percent: p.progress, total: p.total });
    };
    const make = (device, dtype) => pipeline('automatic-speech-recognition', MODEL, { device, dtype, progress_callback: progress });
    // the 8-bit files on the processor: the smallest download (English 77 MB, Hindi 249 MB) and works on every computer
    loading = make('wasm', 'q8')
      .catch((e) => { loadingBy[key] = null; throw e; });
    loadingBy[key] = loading;
  }
  return loading;
};

self.onmessage = async (e) => {
  const { id, type, audio, lang } = e.data || {};
  const send = (m) => self.postMessage({ id, ...m });
  try {
    const asr = await load(send, lang);
    if (type === 'warm') { send({ type: 'ready' }); return; }
    const out = await asr(audio, { language: /^hi/i.test(lang || '') ? 'hindi' : 'english', task: 'transcribe', chunk_length_s: 30 });
    send({ type: 'text', text: String(out?.text || '').trim() });
  } catch (err) {
    send({ type: 'error', message: String(err?.message || err) });
  }
};
