import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { FileSignature, Loader2, CheckCircle2, XCircle, Eraser, ShieldCheck, Printer } from 'lucide-react';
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

const box = 'rounded-[18px] bg-white dark:bg-[#1c1a20] border border-black/[0.06] dark:border-white/10 shadow-sm p-5 sm:p-8';
const field = 'w-full h-12 px-3.5 rounded-xl bg-white dark:bg-white/[0.04] text-[16px] text-slate-900 dark:text-white border border-slate-300 dark:border-white/15 focus:outline-none focus:border-brand-500 focus:ring-4 focus:ring-brand-500/15';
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

  const load = useCallback(async () => {
    const r = await call('agreementInfo', { token });
    if (r?.error === 'False') { setInfo(r.data); setError(''); } else setError(r?.message || 'This link does not work.');
  }, [token]);
  useEffect(() => { load(); }, [load]);

  const sign = async () => {
    const p = name.trim().length < 3 ? 'Type your full name.' : !ink ? 'Draw your signature in the box.' : !agree ? 'Tick the box to say you agree.' : '';
    setProblem(p); if (p) return;
    setBusy(true);
    const r = await call('agreementSign', { token, signed_name: name.trim(), agree: true, signature: pad.current.png() });
    setBusy(false);
    if (r?.error !== 'False') { setProblem(r?.message || 'Could not save your signature.'); return; }
    window.scrollTo?.(0, 0);
    load();
  };

  return (
    <div className="min-h-screen h-screen overflow-y-auto bg-[#f7f4f8] dark:bg-[#121015] text-slate-900 dark:text-white font-sans print:h-auto print:bg-white">
      <style>{AGREEMENT_CSS}{'@media print { .no-print { display: none !important; } }'}</style>
      <header className="no-print flex items-center gap-2.5 px-5 sm:px-10 h-16">
        <img src="logo.png" alt="" className="w-9 h-9 rounded-xl bg-white p-1 shadow-sm object-contain" />
        <span className="text-[19px] font-black tracking-tight">Genius Bridge Technologies <span className="font-normal text-slate-500 text-[15px]">{info?.title || 'Agreement'}</span></span>
      </header>
      <main className="mx-auto w-full max-w-[820px] px-4 pb-16 space-y-4">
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
              <div className={`${box} no-print flex items-start gap-3 border-emerald-300`}>
                <span className="w-11 h-11 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0"><CheckCircle2 size={24} /></span>
                <div className="flex-1">
                  <h1 className="text-[20px] font-black">Signed. Thank you, {info.signed_name}.</h1>
                  <p className="text-[15px] text-slate-600 dark:text-slate-300">Your {info.title} was signed on {when(info.signed_at)}. Genius Bridge Technologies has a copy. You can print or save one for yourself.</p>
                  <button type="button" onClick={() => window.print()} className="mt-3 h-11 px-4 rounded-xl border border-slate-300 dark:border-white/15 font-bold inline-flex items-center gap-2 cursor-pointer"><Printer size={17} /> Print or save as PDF</button>
                </div>
              </div>
            ) : (
              <div className={`${box} no-print flex items-start gap-3`}>
                <span className="w-11 h-11 rounded-xl bg-brand-600 text-white flex items-center justify-center shrink-0"><FileSignature size={22} /></span>
                <div>
                  <h1 className="text-[20px] font-black">{info.candidate_name}, please read and sign your {info.title}</h1>
                  <p className="text-[15px] text-slate-600 dark:text-slate-300">Read the whole agreement below. At the end, type your full name, draw your signature and tick that you agree.</p>
                </div>
              </div>
            )}

            <article className={`${box} !bg-white`} aria-label="Agreement">
              <div className="gbt-agreement" dangerouslySetInnerHTML={{ __html: info.html }} />
              {info.signed && (
                <p className="gbt-agreement mt-4"><b>Signed electronically by {info.signed_name}</b> on {when(info.signed_at)}.</p>
              )}
            </article>

            {!info.signed && (
              <section className={`${box} no-print space-y-4`} aria-label="Sign the agreement">
                <h2 className="text-[19px] font-black flex items-center gap-2"><ShieldCheck size={20} className="text-emerald-600" /> Sign</h2>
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
          </>
        )}
      </main>
    </div>
  );
}
