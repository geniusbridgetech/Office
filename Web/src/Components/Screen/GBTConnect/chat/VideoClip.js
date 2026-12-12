import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, RotateCcw, Send, Square, Mic, MicOff, Video, VideoOff } from 'lucide-react';

const MAX_SECS = 120;   // a clip of up to two minutes (about 15 MB at most, under the 20 MB file limit)
const fmt = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
// chat shows .mp4 as a video (a .webm file is taken for a voice message), so clips are recorded as MP4
const MIME = () => ['video/mp4;codecs=avc1,mp4a', 'video/mp4'].find((t) => window.MediaRecorder?.isTypeSupported?.(t)) || '';

/**
 * Record a short video clip from the camera and send it, like a voice message with a picture: see yourself,
 * Record, Stop, watch it back, then Send or Record again. Calls onSend(file).
 */
export default function VideoClip({ onClose, onSend, onError }) {
  const live = useRef(null);
  const [stream, setStream] = useState(null);
  const [rec, setRec] = useState(null);
  const [secs, setSecs] = useState(0);
  const [clip, setClip] = useState(null);   // { url, file }
  const [cam, setCam] = useState(true);
  const [mic, setMic] = useState(true);
  const [sending, setSending] = useState(false);
  const [picture, setPicture] = useState('wait');   // 'wait' for the first frame, 'ok', or 'none' (no picture came)
  const [tries, setTries] = useState(0);

  useEffect(() => {
    let s = null; let alive = true;
    if (!MIME()) { onError?.('Video clips are not supported in this browser. Update it, or use the desktop app.'); onClose(); return undefined; }
    setPicture('wait');
    navigator.mediaDevices?.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 } }, audio: true })
      .then((m) => { if (!alive) { m.getTracks().forEach((t) => t.stop()); return; } s = m; setStream(m); })
      .catch(() => { onError?.('Camera and microphone permission is needed to record a video clip'); onClose(); });
    return () => { alive = false; s?.getTracks().forEach((t) => t.stop()); };
  }, [tries]); // eslint-disable-line react-hooks/exhaustive-deps
  // Show the camera: set the stream on the preview whenever it (re)appears and start it playing ourselves; autoplay
  // alone sometimes never starts in the desktop app, which leaves a spinning, empty preview.
  const showLive = (el) => {
    live.current = el;
    if (!el || !stream) return;
    if (el.srcObject !== stream) el.srcObject = stream;
    el.muted = true;
    const p = el.play?.();
    if (p?.catch) p.catch(() => { /* tried again when the picture data arrives */ });
  };
  useEffect(() => { showLive(live.current); }, [stream, clip]); // eslint-disable-line react-hooks/exhaustive-deps
  // No picture after 6 seconds: the camera is busy in another app, blocked, or not sending frames
  useEffect(() => {
    if (!stream || clip || picture !== 'wait') return undefined;
    const t = setTimeout(() => setPicture((x) => (x === 'wait' ? 'none' : x)), 6000);
    return () => clearTimeout(t);
  }, [stream, clip, picture]);
  const retry = () => { stream?.getTracks().forEach((t) => t.stop()); setStream(null); setTries((n) => n + 1); };
  useEffect(() => () => { if (clip) URL.revokeObjectURL(clip.url); }, [clip]);

  useEffect(() => {
    const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  });

  useEffect(() => {
    if (!rec) return undefined;
    const t = setInterval(() => setSecs((x) => { if (x + 1 >= MAX_SECS) stop(); return x + 1; }), 1000);
    return () => clearInterval(t);
  }, [rec]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = (kind) => {
    const on = kind === 'video' ? !cam : !mic;
    stream?.getTracks().filter((t) => t.kind === kind).forEach((t) => { t.enabled = on; });
    if (kind === 'video') setCam(on); else setMic(on);
  };

  const start = () => {
    if (!stream) return;
    const mime = MIME();
    const r = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 900000 });
    const chunks = [];
    r.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    r.onstop = () => {
      const file = new File(chunks, `video-clip-${Date.now()}.mp4`, { type: 'video/mp4' });
      setClip({ url: URL.createObjectURL(file), file });
    };
    r.start(1000);
    setSecs(0);
    setRec(r);
  };
  const stop = () => { setRec((r) => { if (r && r.state !== 'inactive') r.stop(); return null; }); };
  const again = () => { setClip(null); setSecs(0); };
  const close = () => { if (rec && rec.state !== 'inactive') rec.stop(); onClose(); };
  const send = async () => {
    if (!clip || sending) return;
    if (clip.file.size > 20 * 1024 * 1024) { onError?.('This clip is larger than 20 MB. Record a shorter one.'); return; }
    setSending(true);
    try { await onSend(clip.file); onClose(); } finally { setSending(false); }
  };

  const round = 'w-10 h-10 flex items-center justify-center rounded-full bg-black/55 text-white hover:bg-black/75 cursor-pointer';
  return createPortal(
    <div className="fixed inset-0 z-[220] flex items-center justify-center p-4 bg-black/60">
      <div role="dialog" aria-modal="true" aria-label="Record video clip" className="w-full max-w-2xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl">
        <div className="flex items-center justify-between px-5 h-14 border-b border-slate-200 dark:border-slate-700">
          <h2 className="text-lg font-black text-slate-900 dark:text-white">Record video clip</h2>
          <button type="button" onClick={close} aria-label="Close" className="w-9 h-9 flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"><X size={18} /></button>
        </div>
        <div className="p-5">
          <div className="relative aspect-video rounded-xl overflow-hidden bg-black">
            {clip
              ? <video key="clip" src={clip.url} controls autoPlay className="w-full h-full object-contain" aria-label="Your recorded clip" />
              : <video key="live" ref={showLive} autoPlay muted playsInline disablePictureInPicture controlsList="nodownload nofullscreen noremoteplayback"
                  onLoadedData={(e) => { setPicture('ok'); e.currentTarget.play?.()?.catch?.(() => {}); }} onPlaying={() => setPicture('ok')}
                  className="w-full h-full object-cover -scale-x-100" aria-label="Your camera" />}
            {!clip && !cam && <p className="absolute inset-0 flex items-center justify-center text-white/80 text-sm font-bold">Camera is off</p>}
            {!clip && cam && picture === 'wait' && <p className="absolute inset-0 flex items-center justify-center text-white/80 text-sm font-bold">Starting the camera…</p>}
            {!clip && cam && picture === 'none' && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-8 text-center text-white bg-black/70">
                <p className="text-[15px] font-bold">No picture from the camera</p>
                <p className="text-[13px] text-white/75">Close other apps that use the camera (Zoom, Teams, FaceTime, a browser tab), then try again. On a Mac, check System Settings → Privacy &amp; Security → Camera.</p>
                <button type="button" onClick={retry} className="h-9 px-4 rounded-lg bg-white text-slate-900 text-sm font-bold cursor-pointer">Try again</button>
              </div>
            )}
            {!clip && (
              <div className="absolute left-3 bottom-3 flex gap-2">
                <button type="button" onClick={() => toggle('video')} className={round} aria-label={cam ? 'Turn camera off' : 'Turn camera on'} title={cam ? 'Camera off' : 'Camera on'}>{cam ? <Video size={18} /> : <VideoOff size={18} />}</button>
                <button type="button" onClick={() => toggle('audio')} className={round} aria-label={mic ? 'Turn microphone off' : 'Turn microphone on'} title={mic ? 'Mute' : 'Unmute'}>{mic ? <Mic size={18} /> : <MicOff size={18} />}</button>
              </div>
            )}
            {rec && <span className="absolute top-3 left-3 flex items-center gap-2 px-2.5 h-7 rounded-full bg-black/60 text-white text-sm font-bold tabular-nums"><span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse" />{fmt(secs)} / {fmt(MAX_SECS)}</span>}
          </div>
        </div>
        <div className="flex items-center justify-end gap-2 px-5 py-4 border-t border-slate-200 dark:border-slate-700">
          {clip ? (
            <>
              <button type="button" onClick={again} className="h-10 px-4 rounded-lg text-sm font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 cursor-pointer"><RotateCcw size={15} /> Record again</button>
              <button type="button" onClick={send} disabled={sending} className="h-10 px-5 rounded-lg text-sm font-bold bg-ok-600 hover:bg-[#148567] text-white flex items-center gap-2 cursor-pointer disabled:opacity-60"><Send size={15} /> {sending ? 'Sending…' : 'Send clip'}</button>
            </>
          ) : rec ? (
            <button type="button" onClick={stop} className="h-10 px-5 rounded-lg text-sm font-bold bg-slate-900 dark:bg-white text-white dark:text-slate-900 flex items-center gap-2 cursor-pointer"><Square size={14} /> Stop</button>
          ) : (
            <button type="button" onClick={start} disabled={!stream} className="h-10 px-5 rounded-lg text-sm font-bold bg-red-600 hover:bg-red-700 text-white cursor-pointer disabled:opacity-50">Record</button>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
