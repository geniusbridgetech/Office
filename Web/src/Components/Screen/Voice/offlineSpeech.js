// Listening in the desktop app: record from the microphone until the person stops talking, then turn it into text on
// this computer (whisperWorker.js). The first time, the speech model is downloaded once (about 80 MB).

let worker = null;
let seq = 0;
const waiting = new Map();   // id → { resolve, reject, onProgress }
const READY_KEY = 'offlineSpeechReady';   // + '-en' / '-hi': that language's model is on this computer
const keyOf = (lang) => `${READY_KEY}-${/^hi/i.test(lang || '') ? 'hi' : 'en'}`;

const getWorker = () => {
  if (worker) return worker;
  worker = new Worker(new URL('./whisperWorker.js', import.meta.url), { type: 'module' });
  worker.onmessage = (e) => {
    const m = e.data || {};
    const w = waiting.get(m.id);
    if (!w) return;
    if (m.type === 'progress') { w.onProgress?.(m); return; }
    waiting.delete(m.id);
    if (m.type === 'error') w.reject(new Error(m.message));
    else { try { localStorage.setItem(keyOf(w.lang), '1'); } catch { /* private mode */ } w.resolve(m); }
  };
  worker.onerror = () => { waiting.forEach((w) => w.reject(new Error('The speech engine stopped. Try again.'))); waiting.clear(); worker = null; };
  return worker;
};

const ask = (msg, onProgress) => new Promise((resolve, reject) => {
  const id = ++seq;
  waiting.set(id, { resolve, reject, onProgress, lang: msg.lang });
  getWorker().postMessage({ id, ...msg }, msg.audio ? [msg.audio.buffer] : []);
});

/** True once the model has been downloaded on this computer. */
export const offlineReady = (lang) => { try { return localStorage.getItem(keyOf(lang)) === '1'; } catch { return false; } };

/** Load the model in the background (only when it is already downloaded: never starts the big download by itself). */
export const warmOffline = (lang) => { if (offlineReady(lang)) ask({ type: 'warm', lang }).catch(() => { }); };

/** The download so far: 0–99 (100 only once it is ready), and its size in MB. */
const progressTracker = (onStage) => (m) => {
  onStage?.({ stage: 'download', percent: Math.min(99, Math.round(m.percent || 0)), mb: Math.round((m.total || 0) / 1e6) });
};

let stopNow = null;
/** Stop recording now; listenOffline then goes on to turn what was said into text. */
export const stopOffline = () => { if (stopNow) stopNow(); };

/**
 * Record one question and return its text ("" when nothing was said).
 * onStage({ stage: 'listening' | 'download' | 'thinking', percent? }) tells the page what is happening.
 */
export async function listenOffline({ lang = 'en-IN', maxMs = 15000, quietMs = 1300, onStage } = {}) {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('This computer has no microphone the app can use.');
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  } catch (e) {
    throw new Error(e?.name === 'NotAllowedError'
      ? 'Allow the microphone for GBT Office: System Settings → Privacy & Security → Microphone.'
      : 'Could not open the microphone. Check that one is connected.');
  }
  // the model loads while the person talks (it is ready by the time they finish)
  const warming = offlineReady(lang) ? ask({ type: 'warm', lang }).catch(() => { }) : null;

  const ctx = new AudioContext({ sampleRate: 16000 });   // Whisper wants 16 kHz, mono
  const src = ctx.createMediaStreamSource(stream);
  const node = ctx.createScriptProcessor(4096, 1, 1);
  const chunks = [];
  onStage?.({ stage: 'listening' });

  await new Promise((resolve) => {
    const started = performance.now();
    let floor = 0; let floorN = 0; let spoke = false; let lastVoice = 0; let done = false;
    const finish = () => { if (done) return; done = true; stopNow = null; resolve(); };
    stopNow = finish;
    node.onaudioprocess = (ev) => {
      if (done) return;
      const data = ev.inputBuffer.getChannelData(0);
      chunks.push(new Float32Array(data));
      let sum = 0;
      for (let i = 0; i < data.length; i += 1) sum += data[i] * data[i];
      const rms = Math.sqrt(sum / data.length);
      const now = performance.now();
      // the first half second sets the room's own noise level; speech is well above it
      if (now - started < 500) { floor = (floor * floorN + rms) / (floorN + 1); floorN += 1; return; }
      if (rms > Math.max(0.012, floor * 3)) { spoke = true; lastVoice = now; }
      if (spoke && now - lastVoice > quietMs) finish();            // a pause after speaking: finished
      else if (!spoke && now - started > 7000) finish();           // nothing said
      else if (now - started > maxMs) finish();                    // too long
    };
    src.connect(node); node.connect(ctx.destination);
  });

  node.disconnect(); src.disconnect();
  stream.getTracks().forEach((t) => t.stop());
  await ctx.close().catch(() => { });

  const length = chunks.reduce((n, c) => n + c.length, 0);
  if (length < 16000 * 0.4) return '';
  const audio = new Float32Array(length);
  let at = 0;
  chunks.forEach((c) => { audio.set(c, at); at += c.length; });
  // nothing above the room noise: do not send silence to the model (it makes up words for it)
  let peak = 0;
  for (let i = 0; i < audio.length; i += 160) peak = Math.max(peak, Math.abs(audio[i]));
  if (peak < 0.02) return '';

  await warming;
  onStage?.({ stage: offlineReady(lang) ? 'thinking' : 'download', percent: 0 });
  const track = progressTracker(onStage);
  const out = await ask({ type: 'text', audio, lang }, (m) => track(m));
  onStage?.({ stage: 'thinking' });
  return cleanText(out.text);
}

/** Whisper writes these for a cough, music or silence: not a question. */
const NOISE = /^[\s.,!?…\-–—]*(\[.*?\]|\(.*?\)|thank you\.?|thanks for watching!?|you|bye\.?)?[\s.,!?…\-–—]*$/i;
const cleanText = (t) => {
  const s = String(t || '').replace(/\s+/g, ' ').trim();
  return NOISE.test(s) ? '' : s;
};
