/**
 * Records a phone call in the browser / phone app: my microphone and the other person's voice mixed into one file.
 * startCallRecording(rtc, audioEl) → { mime, stop(): Promise<Blob | null> }, or null when this device can't record.
 * Used by VoiceProvider when Cloud Voice Settings say "Record every call"; the file goes to the Cloud Voice server.
 */
const MIMES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];

export const startCallRecording = (rtc, audioEl) => {
  try {
    if (typeof window.MediaRecorder === 'undefined') return null;
    const mime = MIMES.find((m) => window.MediaRecorder.isTypeSupported?.(m)) || '';
    const mine = rtc?.localStream;
    const theirs = rtc?.remoteStream || audioEl?.srcObject;
    if (!mine?.getAudioTracks?.().length && !theirs?.getAudioTracks?.().length) return null;

    const Ctx = window.AudioContext || window.webkitAudioContext;
    const ctx = new Ctx();
    const out = ctx.createMediaStreamDestination();
    [mine, theirs].forEach((s) => { if (s?.getAudioTracks?.().length) ctx.createMediaStreamSource(s).connect(out); });
    try { ctx.resume(); } catch { /* resumes on its own */ }

    const rec = new window.MediaRecorder(out.stream, { ...(mime ? { mimeType: mime } : {}), audioBitsPerSecond: 32000 });
    const chunks = [];
    rec.ondataavailable = (e) => { if (e.data?.size) chunks.push(e.data); };
    rec.start(5000); // a piece every 5 s, so a long call is not one big buffer
    return {
      mime: rec.mimeType || mime || 'audio/webm',
      stop: () => new Promise((resolve) => {
        const done = () => {
          try { ctx.close(); } catch { /* closed */ }
          resolve(chunks.length ? new Blob(chunks, { type: (rec.mimeType || mime || 'audio/webm').split(';')[0] }) : null);
        };
        if (rec.state === 'inactive') { done(); return; }
        rec.onstop = done;
        try { rec.stop(); } catch { done(); }
      }),
    };
  } catch {
    return null;
  }
};

/** Blob → base64 (without the "data:…;base64," head). */
export const blobToBase64 = (blob) => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(String(r.result).split(',')[1] || '');
  r.onerror = reject;
  r.readAsDataURL(blob);
});
