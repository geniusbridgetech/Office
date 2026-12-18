import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { CheckCircle2, Clock, CreditCard, Landmark, Loader2, Lock, Printer, XCircle, AlertTriangle } from 'lucide-react';
import appConfig from '../../config/appConfig';

/**
 * The page a candidate opens from their payment link (#/Pay/<link>). No account, no sign-in.
 * It shows what the payment is for and the amount; "Pay" opens Stripe's secure checkout. After paying, Stripe sends them
 * back here (?done=1) and the page waits for Stripe to confirm. Bank (ACH) payments show "On its way" until they clear.
 */
const base = () => String(appConfig.API_BASE_URL || '').replace(/\/$/, '');
/** Calls made with the link only: no login is sent, even if someone is signed in on this device. */
const call = (endpoint, data) => fetch(`${base()}/${endpoint}`, { method: 'POST', headers: { EntryKey: appConfig.ENTRYKEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ data }) })
  .then((r) => r.json()).catch(() => ({ error: 'True', message: 'Cannot reach the server. Check your internet and try again.' }));

const box = 'rounded-[18px] bg-white dark:bg-[#1c1a20] border border-black/[0.06] dark:border-white/10 shadow-sm p-6 sm:p-8';
const usd = (n) => `$${Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const when = (d) => { try { return new Date(`${String(d).replace(' ', 'T')}${/Z$/.test(String(d)) ? '' : 'Z'}`).toLocaleString(undefined, { day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit' }); } catch { return ''; } };

const Icon = ({ tone, children }) => <span className={`mx-auto w-14 h-14 rounded-2xl flex items-center justify-center ${tone}`}>{children}</span>;

export default function PayPage() {
  const { pathname, search } = useLocation();
  const token = decodeURIComponent((/^\/Pay\/([^/?#]+)/.exec(pathname) || [])[1] || '');
  const back = /(^|[?&])done=1/.test(search);
  const [info, setInfo] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [waiting, setWaiting] = useState(back);
  const tries = useRef(0);

  const load = useCallback(async () => {
    const r = await call('payInfo', { token });
    if (r?.error === 'False') { setInfo(r.data); setError(''); return r.data; }
    setError(r?.message || 'This link does not work.');
    return null;
  }, [token]);

  useEffect(() => {
    let stop = false, timer = null;
    const go = async () => {
      const d = await load();
      if (stop) return;
      // just back from Stripe: ask again for up to about a minute until Stripe has confirmed
      if (back && d && d.status === 'OPEN' && tries.current < 15) { tries.current += 1; timer = setTimeout(go, 4000); } else setWaiting(false);
    };
    go();
    return () => { stop = true; clearTimeout(timer); };
  }, [load, back]);

  const pay = async () => {
    setProblem(''); setBusy(true);
    const r = await call('payStart', { token });
    if (r?.error !== 'False' || !r.data?.url) { setBusy(false); setProblem(r?.message || 'Could not open the payment page.'); load(); return; }
    window.location.href = r.data.url;
  };

  const head = (
    <header className="no-print sticky top-0 z-10 text-white bg-gradient-to-r from-[#3d1a8f] via-[#6a32d6] to-[#b23fb4] shadow-[0_1px_0_rgba(0,0,0,0.08)]">
      <div className="mx-auto w-full max-w-[560px] px-4 h-14 flex items-center gap-3">
        <img src="logo.png" alt="" className="w-9 h-9 shrink-0 rounded-[10px] bg-white ring-2 ring-white/40 p-1 object-contain" />
        <div className="min-w-0 flex-1 leading-tight">
          <p className="truncate text-[15px] font-black tracking-tight text-white">Genius Bridge Technologies</p>
          <p className="text-[12px] text-white/75">Payment</p>
        </div>
        <span className="shrink-0 inline-flex items-center gap-1 rounded-full bg-white/15 ring-1 ring-white/25 text-white px-2.5 py-1 text-[12px] font-bold">
          <Lock size={12} aria-hidden="true" /> Secure
        </span>
      </div>
    </header>
  );

  let content;
  if (error) {
    content = (
      <div className={`${box} text-center`}>
        <Icon tone="bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300"><XCircle size={28} /></Icon>
        <h1 className="mt-3 text-[22px] font-black">Link not working</h1>
        <p className="mt-1 text-[16px] text-slate-600 dark:text-slate-300">{error}</p>
      </div>
    );
  } else if (!info || (waiting && info.status === 'OPEN')) {
    content = (
      <div className={`${box} flex flex-col items-center justify-center gap-2 text-[16px] text-slate-600 dark:text-slate-300 text-center`}>
        <Loader2 className="animate-spin" size={26} />
        {waiting ? 'Checking your payment with Stripe…' : 'Opening your payment…'}
      </div>
    );
  } else if (info.status === 'PAID') {
    content = (
      <div className={`${box} text-center`}>
        <Icon tone="bg-emerald-600 text-white"><CheckCircle2 size={30} /></Icon>
        <h1 className="mt-3 text-[24px] font-black">Paid. Thank you{info.name ? `, ${info.name}` : ''}!</h1>
        <p className="mt-1 text-[16px] text-slate-600 dark:text-slate-300">We have received {usd(info.amount)} for {info.about}{info.paid_at ? ` on ${when(info.paid_at)}` : ''}.</p>
        <dl className="mt-5 mx-auto max-w-sm text-left text-[15px] divide-y divide-slate-100 dark:divide-white/10 border-y border-slate-100 dark:border-white/10">
          <div className="flex justify-between py-2"><dt className="text-slate-500">For</dt><dd className="font-bold">{info.about}</dd></div>
          <div className="flex justify-between py-2"><dt className="text-slate-500">Amount</dt><dd className="font-bold">{usd(info.amount)}</dd></div>
          {info.method && <div className="flex justify-between py-2"><dt className="text-slate-500">Paid by</dt><dd className="font-bold">{info.method.replace(/^Stripe /, '')}</dd></div>}
        </dl>
        <p className="mt-4 text-[14px] text-slate-500">Stripe also emails you a receipt.</p>
        <button type="button" onClick={() => window.print()} className="no-print mt-4 h-11 px-4 rounded-xl border border-slate-300 dark:border-white/15 font-bold inline-flex items-center gap-2 cursor-pointer"><Printer size={17} /> Print or save as PDF</button>
      </div>
    );
  } else if (info.status === 'PROCESSING') {
    content = (
      <div className={`${box} text-center`}>
        <Icon tone="bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300"><Clock size={28} /></Icon>
        <h1 className="mt-3 text-[22px] font-black">Thank you{info.name ? `, ${info.name}` : ''}! Your bank payment is on its way.</h1>
        <p className="mt-1 text-[16px] text-slate-600 dark:text-slate-300">{usd(info.amount)} for {info.about}. Bank payments take up to 4 business days to clear. You do not need to do anything else; we will see it as soon as it arrives.</p>
      </div>
    );
  } else {
    content = (
      <div className={box}>
        <p className="text-[15px] text-slate-500">{info.name ? `Hi ${info.name},` : 'Hello,'} this is your payment for</p>
        <h1 className="mt-1 text-[24px] font-black">{info.about}</h1>
        <p className="mt-4 text-[42px] leading-none font-black tabular-nums">{usd(info.amount)} <span className="text-[16px] font-bold text-slate-500">USD</span></p>
        {info.status === 'FAILED' && (
          <p className="mt-4 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-100 px-3 py-2 text-[15px] flex gap-2"><AlertTriangle size={18} className="shrink-0 mt-0.5" /> {info.problem} You can pay again below.</p>
        )}
        <button type="button" disabled={busy} onClick={pay} className="mt-6 w-full h-14 rounded-xl bg-[#6a32d6] hover:bg-[#5a28bd] shadow-[0_6px_16px_-6px_rgba(106,50,214,0.6)] disabled:opacity-60 text-white text-[18px] font-black inline-flex items-center justify-center gap-2 cursor-pointer">
          {busy ? <Loader2 size={20} className="animate-spin" /> : <Lock size={18} />} Pay {usd(info.amount)}
        </button>
        {problem && <p className="mt-3 text-[15px] font-bold text-red-700 dark:text-red-300" role="alert">{problem}</p>}
        <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-2 text-[14px] text-slate-600 dark:text-slate-300">
          <p className="flex gap-2"><Landmark size={17} className="shrink-0 mt-0.5" /> Pay from your US bank account (ACH): sign in to your bank inside Stripe&apos;s secure page.</p>
          <p className="flex gap-2"><CreditCard size={17} className="shrink-0 mt-0.5" /> Or pay by debit or credit card.</p>
        </div>
        <p className="mt-4 text-[13px] text-slate-500 flex gap-1.5"><Lock size={14} className="shrink-0 mt-0.5" /> Payments are handled by Stripe. Genius Bridge Technologies never sees your card number or bank login.</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen h-screen overflow-y-auto bg-[#f6f3fc] dark:bg-[#121015] text-slate-900 dark:text-white font-sans print:h-auto print:bg-white">
      <style>{'@media print { .no-print { display: none !important; } }'}</style>
      {head}
      <main className="mx-auto w-full max-w-[560px] px-4 pb-16 pt-4 space-y-3">
        {info?.test && !error && (
          <div className="no-print flex items-start gap-2.5 rounded-xl border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10 px-3.5 py-2.5 text-amber-900 dark:text-amber-200">
            <AlertTriangle size={16} className="shrink-0 mt-0.5" aria-hidden="true" />
            <p className="text-[13px] leading-snug"><b>Test mode:</b> no real money moves. Use the test card <span className="whitespace-nowrap font-bold tabular-nums">4242 4242 4242 4242</span>.</p>
          </div>
        )}
        {content}
      </main>
    </div>
  );
}
