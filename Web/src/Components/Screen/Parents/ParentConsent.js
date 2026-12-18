import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import {
  HeartHandshake, Loader2, CheckCircle2, XCircle, Video, Upload, Circle, Square, RotateCcw, Eraser, ShieldCheck, MapPin, CalendarDays, AlertTriangle, PenLine,
} from 'lucide-react';
import appConfig from '../../config/appConfig';

/**
 * The page a parent or guardian opens from their private link (#/Consent/<link>). No account, no sign-in.
 *   1. Read what the trip or event is.
 *   2. Record (or upload) a short video saying they give permission.
 *   3. Sign: drawn signature, typed name, relationship, and a tick that they agree.
 * Or: say no. The staff member is allowed to go only when both the video and the signature are in.
 */
const MAX_SECONDS = 60;
const field = 'w-full h-12 px-3.5 rounded-xl bg-white dark:bg-white/[0.04] text-[16px] text-slate-900 dark:text-white border border-slate-300 dark:border-white/15 focus:outline-none focus:border-brand-500 focus:ring-4 focus:ring-brand-500/15';
const lab = 'block text-[14px] font-bold mb-1.5';
const box = 'rounded-[22px] bg-white dark:bg-[#1c1a20] border border-black/[0.06] dark:border-white/10 shadow-sm p-5 sm:p-7';
const big = 'h-12 px-5 rounded-xl font-bold text-[15px] inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';
const primary = `${big} text-white bg-ok-600 hover:bg-ok-700`;
const plain = `${big} border border-slate-300 dark:border-white/15 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-white/5`;
const day = (s) => new Date(`${s}T00:00:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' });

const base = () => String(appConfig.API_BASE_URL || '').replace(/\/$/, '');
/** Calls made with the link only: no login is sent, even if someone is signed in on this device. */
const call = (endpoint, data) => fetch(`${base()}/${endpoint}`, { method: 'POST', headers: { EntryKey: appConfig.ENTRYKEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ data }) })
  .then((r) => r.json()).catch(() => ({ error: 'True', message: 'Cannot reach the server. Check your internet and try again.' }));
const sendVideo = (token, blob) => {
  const fd = new FormData();
  fd.append('token', token); // must come before the file
  fd.append('file', blob, blob.name || `consent.${/mp4/.test(blob.type) ? 'mp4' : 'webm'}`);
  return fetch(`${base()}/parentConsentVideo`, { method: 'POST', headers: { EntryKey: appConfig.ENTRYKEY }, body: fd })
    .then((r) => r.json()).catch(() => ({ error: 'True', message: 'The video could not be sent. Check your internet and try again.' }));
};

/* ------------------------------------------------------------------ video */
function VideoStep({ token, info, saved, onSaved }) {
  const [mode, setMode] = useState('idle');     // idle | camera | recording | review
  const [error, setError] = useState('');
  const [seconds, setSeconds] = useState(0);
  const [clip, setClip] = useState(null);       // { blob, url }
  const [busy, setBusy] = useState(false);
  const live = useRef(null);
  const stream = useRef(null);
  const recorder = useRef(null);
  const timer = useRef(null);
  const fileInput = useRef(null);
  const maxMb = info.max_video_mb || 25;

  const stopCamera = () => { stream.current?.getTracks().forEach((t) => t.stop()); stream.current = null; clearInterval(timer.current); };
  useEffect(() => () => { stopCamera(); }, []);
  useEffect(() => () => { if (clip?.url) URL.revokeObjectURL(clip.url); }, [clip]);
  useEffect(() => { if ((mode === 'camera' || mode === 'recording') && live.current && stream.current) live.current.srcObject = stream.current; }, [mode]);

  const openCamera = async () => {
    setError('');
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') { setError('This browser cannot record a video. Use “Upload a video” instead.'); return; }
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }, audio: true });
      setMode('camera');
    } catch {
      setError('The camera or microphone could not be opened. Allow them when the browser asks, or use “Upload a video” instead.');
    }
  };
  const start = () => {
    const type = ['video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'].find((t) => MediaRecorder.isTypeSupported?.(t)) || '';
    const chunks = [];
    const rec = new MediaRecorder(stream.current, { ...(type ? { mimeType: type } : {}), videoBitsPerSecond: 700000, audioBitsPerSecond: 64000 });
    rec.ondataavailable = (e) => e.data?.size && chunks.push(e.data);
    rec.onstop = () => {
      const blob = new Blob(chunks, { type: (rec.mimeType || type || 'video/webm').split(';')[0] });
      stopCamera();
      setClip({ blob, url: URL.createObjectURL(blob) });
      setMode('review');
    };
    recorder.current = rec;
    rec.start(1000);
    setSeconds(0); setMode('recording');
    timer.current = setInterval(() => setSeconds((s) => {
      if (s + 1 >= MAX_SECONDS) { clearInterval(timer.current); if (rec.state !== 'inactive') rec.stop(); }
      return s + 1;
    }), 1000);
  };
  const stop = () => { clearInterval(timer.current); if (recorder.current?.state !== 'inactive') recorder.current.stop(); };
  const again = () => { setClip(null); setMode('idle'); setError(''); };
  const pick = (e) => {
    const f = e.target.files?.[0]; e.target.value = '';
    if (!f) return;
    if (!/^video\//.test(f.type)) { setError('Choose a video file.'); return; }
    if (f.size > maxMb * 1048576) { setError(`This video is larger than ${maxMb} MB. Record it here instead: it stays small. Under a minute is enough.`); return; }
    stopCamera(); setError('');
    setClip({ blob: f, url: URL.createObjectURL(f) }); setMode('review');
  };
  const send = async () => {
    if (clip.blob.size > maxMb * 1048576) { setError(`This video is larger than ${maxMb} MB. Record a shorter one.`); return; }
    setBusy(true); setError('');
    const r = await sendVideo(token, clip.blob);
    setBusy(false);
    if (r?.error !== 'False') { setError(r?.message || 'The video could not be sent.'); return; }
    setClip(null); setMode('idle'); onSaved();
  };

  return (
    <section className={box} aria-labelledby="pc-video-h">
      <h2 id="pc-video-h" className="text-[20px] font-black flex items-center gap-2"><span className="w-8 h-8 rounded-full bg-brand-50 dark:bg-brand-950/60 text-brand-700 dark:text-brand-200 flex items-center justify-center text-[15px]">1</span> Consent video</h2>
      <p className="mt-2 text-[15px] text-slate-600 dark:text-slate-400">Record a short video of yourself (under a minute). Show your face and say, in your own language:</p>
      <blockquote className="mt-2 rounded-xl bg-slate-50 dark:bg-white/5 px-4 py-3 text-[16px] leading-relaxed">“My name is <i>(your name)</i>. I am the <i>(father / mother / guardian)</i> of <b>{info.staff_name}</b>. I give my permission for {info.staff_name} to go on <b>{info.plan.title}</b>.”</blockquote>

      {saved && mode === 'idle' && (
        <p className="mt-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 px-4 py-3 text-[15px] font-bold flex items-center gap-2" role="status"><CheckCircle2 size={20} /> Your video has been received.</p>
      )}
      {error && <p className="mt-4 rounded-xl bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-200 px-4 py-3 text-[15px] flex items-start gap-2" role="alert"><AlertTriangle size={18} className="shrink-0 mt-0.5" /> {error}</p>}

      {(mode === 'camera' || mode === 'recording') && (
        <div className="mt-4">
          <div className="relative rounded-xl overflow-hidden bg-black">
            <video ref={live} autoPlay muted playsInline className="w-full max-h-[50vh] [transform:scaleX(-1)]" aria-label="Your camera" />
            {mode === 'recording' && <span className="absolute top-3 left-3 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-red-600 text-white text-[13px] font-black tabular-nums" role="timer"><Circle size={10} fill="currentColor" /> Recording {seconds}s of {MAX_SECONDS}s</span>}
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {mode === 'camera' && <button type="button" className={`${big} text-white bg-red-600 hover:bg-red-700`} onClick={start}><Circle size={16} fill="currentColor" /> Start recording</button>}
            {mode === 'recording' && <button type="button" className={`${big} text-white bg-slate-900 hover:bg-black dark:bg-white dark:text-slate-900`} onClick={stop}><Square size={15} fill="currentColor" /> Stop</button>}
            {mode === 'camera' && <button type="button" className={plain} onClick={() => { stopCamera(); setMode('idle'); }}>Cancel</button>}
          </div>
        </div>
      )}

      {mode === 'review' && clip && (
        <div className="mt-4">
          <video src={clip.url} controls playsInline className="w-full max-h-[50vh] rounded-xl bg-black" aria-label="Your recorded video" />
          <p className="mt-2 text-[14px] text-slate-600 dark:text-slate-400">Play it once to check that your face and voice are clear, then press “Use this video”.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className={primary} onClick={send} disabled={busy}>{busy ? <><Loader2 size={18} className="animate-spin" /> Sending…</> : <><CheckCircle2 size={18} /> Use this video</>}</button>
            <button type="button" className={plain} onClick={again} disabled={busy}><RotateCcw size={16} /> Record again</button>
          </div>
        </div>
      )}

      {mode === 'idle' && (
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" className={saved ? plain : primary} onClick={openCamera}><Video size={18} /> {saved ? 'Record a different video' : 'Record with this phone or computer'}</button>
          <button type="button" className={plain} onClick={() => fileInput.current?.click()}><Upload size={16} /> Upload a video</button>
          <input ref={fileInput} type="file" accept="video/*" className="hidden" onChange={pick} aria-label="Upload a video" />
        </div>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ signature pad */
export function SignaturePad({ padRef, onInk }) {
  const canvas = useRef(null);
  const drawing = useRef(false);
  const last = useRef(null);

  const prepare = useCallback(() => {
    const c = canvas.current; if (!c) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    c.width = Math.round(c.clientWidth * ratio); c.height = Math.round(c.clientHeight * ratio);
    const g = c.getContext('2d');
    g.scale(ratio, ratio);
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, c.clientWidth, c.clientHeight); // white paper, also in dark mode
    g.strokeStyle = '#111827'; g.lineWidth = 2.4; g.lineCap = 'round'; g.lineJoin = 'round';
  }, []);
  useEffect(() => { prepare(); }, [prepare]);
  useEffect(() => { padRef.current = { clear: () => { prepare(); onInk(false); }, png: () => canvas.current.toDataURL('image/png') }; }, [padRef, prepare, onInk]);

  const point = (e) => { const r = canvas.current.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const down = (e) => { e.preventDefault(); canvas.current.setPointerCapture?.(e.pointerId); drawing.current = true; last.current = point(e); };
  const move = (e) => {
    if (!drawing.current) return;
    const p = point(e); const g = canvas.current.getContext('2d');
    g.beginPath(); g.moveTo(last.current.x, last.current.y); g.lineTo(p.x, p.y); g.stroke();
    last.current = p; onInk(true);
  };
  const up = () => { drawing.current = false; };
  return (
    <canvas ref={canvas} role="img" aria-label="Signature box: draw your signature with your finger or the mouse"
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={up}
      className="w-full h-44 rounded-xl border-2 border-dashed border-slate-400 bg-white touch-none cursor-crosshair" />
  );
}

/* ------------------------------------------------------------------ page */
export default function ParentConsent() {
  const { pathname } = useLocation();
  const token = decodeURIComponent((/^\/Consent\/([^/?#]+)/.exec(pathname) || [])[1] || '');
  const [info, setInfo] = useState(null);
  const [error, setError] = useState('');
  const [name, setName] = useState('');
  const [relationship, setRelationship] = useState('');
  const [phone, setPhone] = useState('');
  const [agree, setAgree] = useState(false);
  const [ink, setInk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState('');
  const pad = useRef(null);

  const load = useCallback(async () => {
    const r = await call('parentConsentInfo', { token });
    if (r?.error === 'False') { setInfo(r.data); setError(''); } else setError(r?.message || 'This link does not work.');
  }, [token]);
  useEffect(() => { load(); }, [load]);

  const who = () => {
    if (name.trim().length < 3) return 'Type your full name.';
    if (!relationship) return 'Choose how you are related.';
    return '';
  };
  const sign = async () => {
    const p = who() || (!info.has_video ? 'First record or upload the consent video (step 1).' : !ink ? 'Draw your signature in the box.' : !agree ? 'Tick the box to say you give your permission.' : '');
    setProblem(p); if (p) return;
    setBusy(true);
    const r = await call('parentConsentSign', { token, parent_name: name.trim(), relationship, parent_phone: phone.trim(), agree: true, signature: pad.current.png() });
    setBusy(false);
    if (r?.error !== 'False') { setProblem(r?.message || 'Could not save your signature.'); return; }
    load();
  };
  const decline = async () => {
    const p = who(); setProblem(p); if (p) return;
    setBusy(true);
    const r = await call('parentConsentDecline', { token, parent_name: name.trim(), relationship, reason: reason.trim() });
    setBusy(false);
    if (r?.error !== 'False') { setProblem(r?.message || 'Could not save your answer.'); return; }
    load();
  };

  const plan = info?.plan;
  return (
    <div className="min-h-screen h-screen overflow-y-auto bg-[#f7f4f8] dark:bg-[#121015] text-slate-900 dark:text-white font-sans">
      <header className="flex items-center gap-2.5 px-5 sm:px-10 h-16">
        <img src="logo.png" alt="" className="w-9 h-9 rounded-xl bg-white p-1 shadow-sm object-contain" />
        <span className="text-[19px] font-black tracking-tight">GBT Office <span className="font-normal text-slate-500 text-[15px]">Parent consent</span></span>
      </header>
      <main className="mx-auto w-full max-w-[680px] px-4 pb-16 space-y-4">
        {error ? (
          <div className={`${box} text-center`}>
            <span className="mx-auto w-14 h-14 rounded-2xl bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300 flex items-center justify-center"><XCircle size={28} /></span>
            <h1 className="mt-4 text-[26px] font-black">This link can’t be used</h1>
            <p className="mt-2 text-[16px] text-slate-600 dark:text-slate-400">{error}</p>
          </div>
        ) : !info ? (
          <p className="mt-10 flex items-center justify-center gap-2 text-slate-500"><Loader2 size={18} className="animate-spin" /> Opening…</p>
        ) : (
          <>
            <section className={box}>
              <span className="w-14 h-14 rounded-2xl bg-brand-50 dark:bg-brand-950/60 text-brand-700 dark:text-brand-200 flex items-center justify-center"><HeartHandshake size={28} /></span>
              <p className="mt-4 text-[13px] font-bold uppercase tracking-wider text-slate-500">{info.workspace_name} asks for your permission</p>
              <h1 className="mt-1 text-[28px] leading-tight font-black break-words">{info.staff_name} · {plan.title}</h1>
              <p className="mt-2 text-[16px] text-slate-700 dark:text-slate-300 flex flex-wrap gap-x-5 gap-y-1">
                <span className="inline-flex items-center gap-1.5"><CalendarDays size={16} /> {plan.start_date === plan.end_date ? day(plan.start_date) : `${day(plan.start_date)} to ${day(plan.end_date)}`}</span>
                {plan.place && <span className="inline-flex items-center gap-1.5"><MapPin size={16} /> {plan.place}</span>}
              </p>
              <p className="mt-1 text-[15px] text-slate-600 dark:text-slate-400">{plan.kind_label}{plan.organiser ? ` · planned by ${plan.organiser}` : ''}</p>
              {plan.details && <p className="mt-3 text-[16px] whitespace-pre-wrap">{plan.details}</p>}
            </section>

            {info.state === 'ALLOWED' && (
              <section className={`${box} text-center`} role="status">
                <span className="mx-auto w-14 h-14 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 flex items-center justify-center"><CheckCircle2 size={30} /></span>
                <h2 className="mt-4 text-[24px] font-black">Thank you. Your consent is recorded.</h2>
                <p className="mt-2 text-[16px] text-slate-600 dark:text-slate-400">{info.parent_name} ({info.relationship}) gave permission for {info.staff_name}. The video and signature have reached {info.workspace_name}. You can close this page.</p>
              </section>
            )}
            {info.state === 'DECLINED' && (
              <section className={`${box} text-center`} role="status">
                <span className="mx-auto w-14 h-14 rounded-2xl bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-200 flex items-center justify-center"><XCircle size={30} /></span>
                <h2 className="mt-4 text-[24px] font-black">Your answer is recorded: no permission</h2>
                <p className="mt-2 text-[16px] text-slate-600 dark:text-slate-400">{info.staff_name} will not go on this {plan.kind_label.toLowerCase()}. If you change your mind, ask {info.staff_name} to have the request opened again. You can close this page.</p>
              </section>
            )}

            {info.state === 'WAITING' && (
              <>
                {info.reject_reason && (
                  <p className="rounded-2xl bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-100 px-5 py-4 text-[16px] flex items-start gap-2" role="alert">
                    <AlertTriangle size={20} className="shrink-0 mt-0.5" /> <span><b>Please send it again.</b> {info.reject_reason}</span>
                  </p>
                )}
                <p className="px-1 text-[15px] text-slate-600 dark:text-slate-400">{info.staff_name} is allowed to go only after you do <b>both</b> steps: the video and the signature.</p>

                {!declining && <VideoStep token={token} info={info} saved={info.has_video} onSaved={load} />}

                <section className={box} aria-labelledby="pc-sign-h">
                  <h2 id="pc-sign-h" className="text-[20px] font-black flex items-center gap-2">
                    {!declining && <span className="w-8 h-8 rounded-full bg-brand-50 dark:bg-brand-950/60 text-brand-700 dark:text-brand-200 flex items-center justify-center text-[15px]">2</span>}
                    {declining ? 'I do not give permission' : 'Sign'}
                  </h2>
                  <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className={lab} htmlFor="pc-name">Your full name</label>
                      <input id="pc-name" className={field} value={name} maxLength={100} autoComplete="name" onChange={(e) => setName(e.target.value)} />
                    </div>
                    <div>
                      <label className={lab} htmlFor="pc-rel">You are {info.staff_name}’s</label>
                      <select id="pc-rel" className={field} value={relationship} onChange={(e) => setRelationship(e.target.value)}>
                        <option value="">Choose…</option>
                        {info.relations.map((r) => <option key={r} value={r}>{r}</option>)}
                      </select>
                    </div>
                  </div>

                  {declining ? (
                    <>
                      <label className={`${lab} mt-3`} htmlFor="pc-reason">Reason <span className="font-normal text-slate-500">(optional)</span></label>
                      <textarea id="pc-reason" className={field.replace('h-12', 'py-3 min-h-[90px]')} value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />
                    </>
                  ) : (
                    <>
                      <label className={`${lab} mt-3`} htmlFor="pc-phone">Your phone number <span className="font-normal text-slate-500">(optional, in case the company needs to call you)</span></label>
                      <input id="pc-phone" type="tel" className={field} value={phone} maxLength={30} autoComplete="tel" onChange={(e) => setPhone(e.target.value)} />
                      <div className="mt-3 flex items-end gap-2">
                        <p className={`${lab} mb-0 flex-1 flex items-center gap-1.5`}><PenLine size={15} /> Draw your signature with your finger or the mouse</p>
                        <button type="button" onClick={() => pad.current?.clear()} className="text-[14px] font-bold text-brand-700 dark:text-brand-200 hover:underline inline-flex items-center gap-1 cursor-pointer"><Eraser size={14} /> Clear</button>
                      </div>
                      <div className="mt-1.5"><SignaturePad padRef={pad} onInk={setInk} /></div>
                      <label className="mt-4 flex items-start gap-3 cursor-pointer">
                        <input type="checkbox" className="mt-1 w-5 h-5 accent-[#007a5a]" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
                        <span className="text-[16px]">I am the parent or guardian of {info.staff_name}. I have read the details above and I give my permission for {info.staff_name} to go on <b>{plan.title}</b>. Today’s date: {new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })}.</span>
                      </label>
                    </>
                  )}

                  {problem && <p className="mt-4 rounded-xl bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-200 px-4 py-3 text-[15px] flex items-start gap-2" role="alert"><AlertTriangle size={18} className="shrink-0 mt-0.5" /> {problem}</p>}

                  <div className="mt-4 flex flex-wrap gap-2">
                    {declining ? (
                      <>
                        <button type="button" className={`${big} text-white bg-red-600 hover:bg-red-700`} onClick={decline} disabled={busy}>{busy && <Loader2 size={18} className="animate-spin" />} Send: I do not give permission</button>
                        <button type="button" className={plain} onClick={() => { setDeclining(false); setProblem(''); }} disabled={busy}>Go back</button>
                      </>
                    ) : (
                      <button type="button" className={`${primary} w-full sm:w-auto`} onClick={sign} disabled={busy}>{busy ? <Loader2 size={18} className="animate-spin" /> : <CheckCircle2 size={18} />} Sign and give my permission</button>
                    )}
                  </div>
                </section>

                {!declining && (
                  <p className="text-center">
                    <button type="button" onClick={() => { setDeclining(true); setProblem(''); }} className="text-[15px] font-bold text-red-700 dark:text-red-300 hover:underline cursor-pointer">I do not give permission</button>
                  </p>
                )}
                <p className="px-1 text-[13px] text-slate-500 flex items-start gap-1.5"><ShieldCheck size={15} className="shrink-0 mt-0.5" /> Your video and signature are private. Only {info.staff_name} and the managers and HR of {info.workspace_name} can see them. They are used only for this permission.</p>
              </>
            )}
          </>
        )}
      </main>
    </div>
  );
}
