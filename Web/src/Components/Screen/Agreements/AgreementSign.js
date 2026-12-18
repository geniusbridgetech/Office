import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { FileSignature, Loader2, CheckCircle2, XCircle, Eraser, ShieldCheck, Printer, Lock, ArrowDown, BookOpen, PenLine, Type } from 'lucide-react';
import appConfig from '../../config/appConfig';
import { SignaturePad } from '../Parents/ParentConsent';
import { AGREEMENT_CSS } from './agreementStyle';

/**
 * The page a candidate opens from their private link (#/Agreement/<link>). No account, no sign-in.
 * They read the whole Services Agreement, type their full name, draw their signature and tick "I agree".
 */
const base = () => String(appConfig.API_BASE_URL || '').replace(/\/$/, '');
/** Calls made with the link only: no login is sent, even if someone is signed in on this device. */
const call = (endpoint, data) => fetch(`${base()}/${endpoint}`, { method: 'POST', headers: { EntryKey: appConfig.ENTRYKEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ data }) })
  .then((r) => r.json()).catch(() => ({ error: 'True', message: 'Cannot reach the server. Check your internet and try again.' }));

const box = 'rounded-[18px] bg-white dark:bg-[#1c1a20] border border-black/[0.06] dark:border-white/10 shadow-sm p-4 sm:p-8';
const field = 'w-full h-12 px-3.5 rounded-xl bg-white dark:bg-white/[0.04] text-[16px] text-slate-900 dark:text-white border border-slate-300 dark:border-white/15 focus:outline-none focus:border-brand-500 focus:ring-4 focus:ring-brand-500/15';
/** Phones: the agreement text a little smaller and tighter, and nothing wider than the screen. */
const PHONE_CSS = `
@media (max-width: 639px) {
  .gbt-agreement { font-size: 14.5px; line-height: 1.65; overflow-wrap: anywhere; }
  .gbt-agreement h1 { font-size: 19px; margin-bottom: 10px; }
  .gbt-agreement h2 { font-size: 15px; margin: 16px 0 6px; }
  .gbt-agreement ol { padding-left: 22px; }
  .gbt-agreement ul { padding-left: 20px; }
  .gbt-agreement table { display: block; max-width: 100%; overflow-x: auto; }
  .gbt-agreement img { max-width: 100%; height: auto; }
}`;
const STEPS = [[BookOpen, 'Read'], [Type, 'Type your name'], [PenLine, 'Sign']];
const when = (d) => { try { return new Date(d).toLocaleString(undefined, { day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit' }); } catch { return ''; } };

export default function AgreementSign() {
  const { pathname } = useLocation();
  const token = decodeURIComponent((/^\/Agreement\/([^/?#]+)/.exec(pathname) || [])[1] || '');
  const [info, setInfo] = useState(null);
  const [error, setError] = useState('');
  const [name, setName] = useState('');
  const [agree, setAgree] = useState(false);
  const [ink, setInk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const pad = useRef(null);
  const scroller = useRef(null);
  const signBox = useRef(null);
  const [progress, setProgress] = useState(0);
  const [signInView, setSignInView] = useState(false);

  const load = useCallback(async () => {
    const r = await call('agreementInfo', { token });
    if (r?.error === 'False') { setInfo(r.data); setError(''); } else setError(r?.message || 'This link does not work.');
  }, [token]);
  useEffect(() => { load(); }, [load]);
  // how far they have read (the bar under the header) and whether the signing box is on screen (hides the "Sign now" bar)
  const onScroll = () => {
    const el = scroller.current; if (!el) return;
    const max = el.scrollHeight - el.clientHeight;
    setProgress(max > 0 ? Math.min(1, el.scrollTop / max) : 1);
  };
  useEffect(() => {
    const el = signBox.current;
    if (!el || typeof IntersectionObserver === 'undefined') return undefined;
    const io = new IntersectionObserver(([e]) => setSignInView(e.isIntersecting), { root: scroller.current, threshold: 0.15 });
    io.observe(el);
    return () => io.disconnect();
  }, [info]);
  const goSign = () => signBox.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const first = String(info?.candidate_name || '').trim().split(/\s+/)[0] || '';

  const sign = async () => {
    const p = name.trim().length < 3 ? 'Type your full name.' : !ink ? 'Draw your signature in the box.' : !agree ? 'Tick the box to say you agree.' : '';
    setProblem(p); if (p) return;
    setBusy(true);
    const r = await call('agreementSign', { token, signed_name: name.trim(), agree: true, signature: pad.current.png() });
    setBusy(false);
    if (r?.error !== 'False') { setProblem(r?.message || 'Could not save your signature.'); return; }
    scroller.current?.scrollTo?.({ top: 0 });
    load();
  };

  return (
    <div ref={scroller} onScroll={onScroll} className="min-h-screen h-screen overflow-y-auto bg-[#f6f3fc] dark:bg-[#121015] text-slate-900 dark:text-white font-sans print:h-auto print:bg-white">
      <style>{AGREEMENT_CSS}{PHONE_CSS}{'@media print { .no-print { display: none !important; } }'}</style>
      <header className="no-print sticky top-0 z-20 text-white bg-gradient-to-r from-[#3d1a8f] via-[#6a32d6] to-[#b23fb4]">
        <div className="mx-auto w-full max-w-[820px] px-4 h-14 flex items-center gap-3">
          <img src="logo.png" alt="" className="w-9 h-9 shrink-0 rounded-[10px] bg-white ring-2 ring-white/40 p-1 object-contain" />
          <div className="min-w-0 flex-1 leading-tight">
            <p className="truncate text-[15px] font-black tracking-tight">Genius Bridge Technologies</p>
            <p className="truncate text-[12px] text-white/75">{info?.title || 'Agreement'}</p>
          </div>
          <span className="shrink-0 inline-flex items-center gap-1 rounded-full bg-white/15 ring-1 ring-white/25 px-2.5 py-1 text-[12px] font-bold"><Lock size={12} aria-hidden="true" /> Secure</span>
        </div>
        {info && !info.signed && (
          <div className="h-1 bg-white/15" role="progressbar" aria-label="How much you have read" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}>
            <div className="h-full bg-white transition-[width] duration-150" style={{ width: `${Math.round(progress * 100)}%` }} />
          </div>
        )}
      </header>
      <main className={`mx-auto w-full max-w-[820px] px-3 sm:px-4 pt-3 sm:pt-5 space-y-3 sm:space-y-4 ${info && !info.signed ? 'pb-28 sm:pb-16' : 'pb-16'}`}>
        {error ? (
          <div className={`${box} text-center`}>
            <span className="mx-auto w-14 h-14 rounded-2xl bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300 flex items-center justify-center"><XCircle size={28} /></span>
            <h1 className="mt-3 text-[22px] font-black">Link not working</h1>
            <p className="mt-1 text-[16px] text-slate-600 dark:text-slate-300">{error}</p>
          </div>
        ) : !info ? (
          <div className={`${box} flex items-center justify-center gap-2 text-[16px] text-slate-500`}><Loader2 className="animate-spin" size={20} /> Opening your agreement…</div>
        ) : (
          <>
            {info.signed ? (
              <div className={`${box} no-print flex flex-col sm:flex-row items-start gap-3 border-emerald-300`}>
                <span className="w-11 h-11 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0"><CheckCircle2 size={24} /></span>
                <div className="flex-1">
                  <h1 className="text-[20px] font-black">Signed. Thank you, {info.signed_name}.</h1>
                  <p className="text-[15px] text-slate-600 dark:text-slate-300">Your {info.title} was signed on {when(info.signed_at)}. Genius Bridge Technologies has a copy. You can print or save one for yourself.</p>
                  <button type="button" onClick={() => window.print()} className="mt-3 w-full sm:w-auto h-11 px-4 rounded-xl border border-slate-300 dark:border-white/15 font-bold inline-flex items-center justify-center gap-2 cursor-pointer"><Printer size={17} /> Print or save as PDF</button>
                </div>
              </div>
            ) : (
              <div className={`${box} no-print`}>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#6a32d6]/10 text-[#5a28bd] dark:text-violet-300 px-2.5 py-1 text-[12px] font-black uppercase tracking-wide"><FileSignature size={13} aria-hidden="true" /> {info.title}</span>
                <h1 className="mt-2.5 text-[20px] sm:text-[24px] leading-tight font-black">Hi {first}, please read and sign</h1>
                <p className="mt-1 text-[14px] sm:text-[15px] text-slate-600 dark:text-slate-300">It takes about five minutes. Read the agreement, then sign at the end.</p>
                <ol className="mt-3.5 grid grid-cols-3 gap-2" aria-label="Steps">
                  {STEPS.map(([Icon, label], i) => (
                    <li key={label} className="rounded-xl bg-[#f6f3fc] dark:bg-white/5 px-2 py-2.5 text-center">
                      <span className="mx-auto w-8 h-8 rounded-full bg-[#6a32d6] text-white grid place-items-center text-[13px] font-black" aria-hidden="true"><Icon size={15} /></span>
                      <span className="mt-1.5 block text-[12px] sm:text-[13px] font-bold leading-tight"><span className="sr-only">Step {i + 1}: </span>{label}</span>
                    </li>
                  ))}
                </ol>
                <button type="button" onClick={goSign} className="mt-3 w-full sm:w-auto h-10 px-4 rounded-xl border border-slate-200 dark:border-white/15 text-[14px] font-bold text-slate-700 dark:text-slate-200 inline-flex items-center justify-center gap-1.5 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer">
                  <ArrowDown size={16} aria-hidden="true" /> Already read it? Go to signing
                </button>
              </div>
            )}

            <article className={`${box} !bg-white`} aria-label="Agreement">
              <div className="gbt-agreement" dangerouslySetInnerHTML={{ __html: info.html }} />
              {info.signed && (
                <p className="gbt-agreement mt-4"><b>Signed electronically by {info.signed_name}</b> on {when(info.signed_at)}.</p>
              )}
            </article>

            {!info.signed && (
              <section ref={signBox} className={`${box} no-print space-y-4 scroll-mt-20`} aria-label="Sign the agreement">
                <div>
                  <h2 className="text-[19px] font-black flex items-center gap-2"><ShieldCheck size={20} className="text-emerald-600" /> Sign your {info.title}</h2>
                  <p className="mt-0.5 text-[13px] text-slate-500">Your signature is saved securely with the date, time and this device.</p>
                </div>
                <div>
                  <label htmlFor="ag-name" className="block text-[14px] font-bold mb-1.5">Your full name</label>
                  <input id="ag-name" className={field} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" placeholder={info.candidate_name} />
                </div>
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-[14px] font-bold">Your signature</span>
                    <button type="button" onClick={() => pad.current?.clear()} className="text-[14px] font-bold text-slate-600 dark:text-slate-300 inline-flex items-center gap-1 cursor-pointer"><Eraser size={15} /> Clear</button>
                  </div>
                  <div className="mt-1.5"><SignaturePad padRef={pad} onInk={setInk} /></div>
                  <p className="mt-1 text-[13px] text-slate-500">Draw with your finger or the mouse.</p>
                </div>
                <label className="flex items-start gap-3 text-[15px] cursor-pointer">
                  <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-1 w-5 h-5 accent-emerald-600" />
                  <span>I have read this {info.title} and I agree to it. I understand that typing my name and drawing my signature here is my electronic signature.</span>
                </label>
                {problem && <p role="alert" className="text-[15px] font-bold text-red-600 dark:text-red-400">{problem}</p>}
                <button type="button" onClick={sign} disabled={busy} className="w-full h-12 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[16px] inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60">
                  {busy ? <Loader2 size={18} className="animate-spin" /> : <FileSignature size={18} />} {busy ? 'Signing…' : `Sign the ${info.title}`}
                </button>
                {info.expires && <p className="text-[13px] text-slate-500 text-center">This link works until {when(info.expires)}.</p>}
              </section>
            )}

            {!info.signed && !signInView && (
              <div className="no-print sm:hidden fixed inset-x-0 bottom-0 z-20 bg-white/95 dark:bg-[#1c1a20]/95 backdrop-blur border-t border-slate-200 dark:border-white/10 px-3 pt-2.5 pb-[max(10px,env(safe-area-inset-bottom))]">
                <div className="flex items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] font-black leading-tight">{progress >= 0.97 ? 'You reached the end' : `${Math.round(progress * 100)}% read`}</p>
                    <p className="text-[12px] text-slate-500 leading-tight truncate">Read it all, then sign at the end</p>
                  </div>
                  <button type="button" onClick={goSign} className="shrink-0 h-11 px-4 rounded-xl bg-[#6a32d6] hover:bg-[#5a28bd] text-white text-[14px] font-black inline-flex items-center gap-1.5 shadow-[0_6px_16px_-6px_rgba(106,50,214,0.6)] cursor-pointer">
                    <PenLine size={16} aria-hidden="true" /> Sign now
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
