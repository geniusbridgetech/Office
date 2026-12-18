import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CreditCard, RefreshCw, Copy, Landmark, Link2, CheckCircle2, Search, Send, X, Loader2 } from 'lucide-react';
import { api } from '../Office/officeCommon';
import PageHero, { heroQuietBtn, softCard } from '../../Utils/PageHero';
import { useToast } from '../../context/ToastContext';
import { StripeSettingsForm, STATUS, copy } from '../Pipeline/PayLinksPanel';
import { formatMoney } from '../Pipeline/pipelineConfig';
import { Button, Field, inputClass } from '../../Utils/ui';

/**
 * Stripe payments (Admin): connect Stripe once, and see every candidate payment link and whether it is paid.
 * Links are sent from the candidate's window (Fee payments → Online payment link).
 */
const good = (r) => r?.error === 'False';
const when = (d) => { try { return new Date(d).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }); } catch { return ''; } };

/** Pick a candidate, enter the amount, and send them a payment link (emailed and copied for WhatsApp). */
function SendLink({ onSent }) {
  const toast = useToast();
  const [q, setQ] = useState('');
  const [found, setFound] = useState([]);
  const [who, setWho] = useState(null);
  const [kind, setKind] = useState('UPFRONT');
  const [amount, setAmount] = useState('');
  const [about, setAbout] = useState('Program fee');
  const [email, setEmail] = useState('');
  const [sendEmail, setSendEmail] = useState(true);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (who || q.trim().length < 2) { setFound([]); return undefined; }
    const t = setTimeout(async () => { const r = await api('payCandidates', { q: q.trim() }); if (good(r)) setFound(r.data.candidates); }, 250);
    return () => clearTimeout(t);
  }, [q, who]);
  const pick = (c) => { setWho(c); setEmail(c.email || ''); setSendEmail(!!c.email); setFound([]); };
  const reset = () => { setWho(null); setQ(''); setAmount(''); };
  const send = async () => {
    setBusy(true);
    const r = await api('payLinkCreate', { candidate_id: who.id, kind, amount: Number(amount), about, email, send_email: sendEmail, origin: window.location.href });
    setBusy(false);
    if (!good(r)) { toast.error(r?.message || 'Could not make the link'); return; }
    if (r.data.email_error) toast.error(r.data.email_error); else toast.success(r.message);
    copy(r.data.link, toast);
    reset(); onSent();
  };
  return (
    <section className={`${softCard} p-5`}>
      <h2 className="text-[17px] font-black text-slate-900 dark:text-white mb-1">Send a payment link</h2>
      <p className="text-[13px] text-slate-500 mb-3">The candidate gets a secure link to pay by bank (ACH) or card. When they pay, it is recorded on them by itself.</p>
      {!who ? (
        <div className="relative max-w-xl">
          <Search size={16} className="absolute left-3 top-3 text-slate-400" aria-hidden="true" />
          <input className={`${inputClass} pl-9`} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find the candidate: name, email or phone" aria-label="Find the candidate" />
          {found.length > 0 && (
            <ul className="absolute z-10 mt-1 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1e1c26] shadow-lg max-h-72 overflow-y-auto">
              {found.map((c) => (
                <li key={c.id}><button type="button" onClick={() => pick(c)} className="w-full text-left px-3 py-2 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer">
                  <span className="font-bold text-slate-900 dark:text-white">{c.name}</span>
                  <span className="ml-2 text-[12px] text-slate-500">{[c.email, c.phone, c.stage].filter(Boolean).join(' · ')}</span>
                </button></li>
              ))}
            </ul>
          )}
          {q.trim().length >= 2 && !found.length && <p className="mt-1 text-[13px] text-slate-500">Type more of the name, email or phone.</p>}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-[15px]">
            <span className="font-black text-slate-900 dark:text-white">{who.name}</span>
            <span className="text-[13px] text-slate-500">{[who.email, who.phone].filter(Boolean).join(' · ')}</span>
            <button type="button" onClick={reset} className="ml-auto text-[13px] font-bold text-slate-500 hover:text-slate-800 inline-flex items-center gap-1 cursor-pointer"><X size={14} /> Change</button>
          </div>
          <div className="grid gap-3 sm:grid-cols-[160px_120px_1fr]">
            <Field label="Fee"><select className={inputClass} value={kind} onChange={(e) => { setKind(e.target.value); setAbout(e.target.value === 'PLACEMENT' ? 'Placement fee' : 'Program fee'); }}><option value="UPFRONT">Program fee</option><option value="PLACEMENT">Placement fee</option></select></Field>
            <Field label="Amount (USD)"><input className={inputClass} type="number" min="1" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus /></Field>
            <Field label="What it is for (the candidate sees this)"><input className={inputClass} value={about} maxLength={200} onChange={(e) => setAbout(e.target.value)} /></Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-[1fr_auto] items-end">
            <Field label="Candidate email"><input className={inputClass} type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
            <label className="flex items-center gap-2 text-sm cursor-pointer h-10"><input type="checkbox" checked={sendEmail} onChange={(e) => setSendEmail(e.target.checked)} /> Email it</label>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={reset}>Cancel</Button>
            <Button variant="primary" icon={busy ? Loader2 : Send} disabled={busy || !(Number(amount) >= 1)} onClick={send}>{sendEmail ? 'Make and email link' : 'Make link'}</Button>
          </div>
          <p className="text-[12px] text-slate-500">The link is also copied for you, so you can paste it in WhatsApp.</p>
        </div>
      )}
    </section>
  );
}

export default function Payments() {
  const toast = useToast();
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const seen = useRef(null); // link id -> status, to say "Paid" when one changes
  const load = useCallback(async (quiet) => {
    if (!quiet) setBusy(true);
    const r = await api('payLinksRecent');
    if (!quiet) setBusy(false);
    if (!good(r)) { if (!quiet) setData({ denied: r?.message || 'Payments are not available for your account.' }); return; }
    const before = seen.current;
    if (before) {
      for (const l of r.data.links) {
        if (before[l.id] && before[l.id] !== l.status) {
          if (l.status === 'PAID') toast.success(`${l.candidate_name || 'A candidate'} paid ${formatMoney(l.amount)}`);
          else if (l.status === 'PROCESSING') toast.success(`${l.candidate_name || 'A candidate'} paid by bank. It clears in up to 4 business days.`);
          else if (l.status === 'FAILED') toast.error(`${l.candidate_name || 'A candidate'}'s payment failed`);
        }
      }
    }
    seen.current = Object.fromEntries(r.data.links.map((l) => [l.id, l.status]));
    setData(r.data);
  }, [toast]);
  useEffect(() => { load(); }, [load]);
  // Live: while a link is waiting, check every 15 seconds (only while this window is on screen).
  const watch = !!data?.ready && (data?.links || []).some((l) => l.status === 'OPEN' || l.status === 'PROCESSING');
  useEffect(() => {
    if (!watch) return undefined;
    const t = setInterval(() => { if (document.visibilityState === 'visible') load(true); }, 15000);
    const back = () => { if (document.visibilityState === 'visible') load(true); };
    document.addEventListener('visibilitychange', back);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', back); };
  }, [watch, load]);

  if (data?.denied) return <div className="p-6"><p className={`${softCard} p-6 text-[15px]`}>{data.denied}</p></div>;
  const links = data?.links || [];
  const paid = links.filter((l) => l.status === 'PAID');
  const waiting = links.filter((l) => ['OPEN', 'PROCESSING', 'FAILED'].includes(l.status));
  const sum = (list) => list.reduce((a, l) => a + Number(l.amount || 0), 0);

  return (
    <div className="p-3 sm:p-6 space-y-5 max-w-[1200px] mx-auto">
      <PageHero icon={CreditCard} eyebrow="Billing" title="Stripe payments"
        text="Candidates pay their fees online by bank (ACH) or card. Each payment is recorded on the candidate by itself, so nobody has to send bank details or type payments in."
        actions={<button type="button" className={heroQuietBtn} onClick={() => load()} disabled={busy}><RefreshCw size={17} className={busy ? 'animate-spin' : ''} /> Check now</button>}>
        <div className="flex flex-wrap gap-2">
          {[['Paid', `${formatMoney(sum(paid), 'USD')} · ${paid.length}`], ['Waiting', `${formatMoney(sum(waiting), 'USD')} · ${waiting.length}`], ['Stripe', !data ? '…' : data.ready ? (data.live ? 'Real mode' : 'Test mode') : 'Not connected']].map(([k, v]) => (
            <span key={k} className="rounded-xl bg-white/10 px-3 py-2 text-[13px]"><span className="text-white/70">{k}</span> <b className="ml-1 text-[15px]">{v}</b></span>
          ))}
        </div>
      </PageHero>

      {data?.ready && <SendLink onSent={() => load()} />}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <section className={`${softCard} p-5`}>
          <h2 className="text-[17px] font-black text-slate-900 dark:text-white mb-3">Connect Stripe</h2>
          {data?.admin ? <StripeSettingsForm onSaved={() => load()} /> : <p className="text-[14px] text-slate-600 dark:text-slate-300">An Admin connects Stripe here.</p>}
          <ol className="mt-5 space-y-2 text-[13px] text-slate-600 dark:text-slate-300 list-decimal pl-5">
            <li>Make the Stripe account with your US LLC (EIN and US bank account) at stripe.com.</li>
            <li>In Stripe → Settings → Payment methods, turn on <b>ACH Direct Debit</b> (lowest fees) and Cards.</li>
            <li>Copy the Secret key (Developers → API keys) and paste it above. Try a test key (sk_test_…) first.</li>
            <li>Then use <b>Send a payment link</b> at the top of this page.</li>
          </ol>
        </section>

        <section className={`${softCard} p-5`}>
          <h2 className="text-[17px] font-black text-slate-900 dark:text-white mb-1">Payment links</h2>
          <p className="text-[13px] text-slate-500 mb-3">The latest 100. Bank payments show “clearing” for up to 4 business days.</p>
          {!data ? <p className="text-slate-500 text-[14px]">Loading…</p> : !links.length ? (
            <div className="py-8 text-center text-slate-500"><Link2 size={26} className="mx-auto" /><p className="mt-2 text-[15px] font-bold text-slate-700 dark:text-slate-200">No payment links yet</p><p className="text-[13px]">Send one from a candidate&apos;s Fee payments.</p></div>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {links.map((l) => {
                const [label, tone] = STATUS[l.status] || STATUS.OPEN;
                return (
                  <li key={l.id} className="py-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[14px]">
                    <span className="font-bold text-slate-900 dark:text-white min-w-[140px]">{l.candidate_name || `Candidate ${l.candidate_id}`}</span>
                    <span className="font-bold tabular-nums">{formatMoney(l.amount, 'USD')}</span>
                    <span className="text-slate-600 dark:text-slate-300">{l.about}</span>
                    <span className={`text-[11px] font-bold px-1.5 py-0.5 rounded ${tone}`}>{l.status === 'PAID' ? <CheckCircle2 size={11} className="inline -mt-0.5 mr-0.5" /> : l.status === 'PROCESSING' ? <Landmark size={11} className="inline -mt-0.5 mr-0.5" /> : null}{label}{l.status === 'OPEN' && l.opened ? ' · opened' : ''}{l.status === 'PAID' && l.method ? ` · ${l.method.replace(/^Stripe /, '')}` : ''}</span>
                    {!l.live && <span className="text-[11px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-900">test</span>}
                    <span className="flex-1 text-[12px] text-slate-500 text-right">{l.created_name} · {when(l.created_at)}</span>
                    {['OPEN', 'FAILED'].includes(l.status) && <button type="button" onClick={() => copy(l.link, toast)} className="text-[12px] font-bold text-[#2563c9] hover:underline inline-flex items-center gap-1 cursor-pointer"><Copy size={13} /> Copy link</button>}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
