import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Copy, CreditCard, Loader2, Send, Settings, X } from 'lucide-react';
import { api, Modal } from '../Office/officeCommon';
import { useToast } from '../../context/ToastContext';
import { Button, Field, inputClass } from '../../Utils/ui';
import { formatMoney } from './pipelineConfig';

/**
 * Online payment links for one candidate (Stripe). Shown under Fee payments and Placement fee payments.
 * Send a link (emailed and/or copied for WhatsApp); when the candidate pays, the payment appears in the table above by itself.
 */
const good = (r) => r?.error === 'False';
export const STATUS = {
  OPEN: ['Waiting', 'bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-200'],
  PROCESSING: ['Bank payment clearing', 'bg-sky-100 text-sky-900 dark:bg-sky-900/40 dark:text-sky-100'],
  PAID: ['Paid', 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200'],
  FAILED: ['Payment failed', 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-200'],
  CANCELLED: ['Cancelled', 'bg-slate-100 text-slate-500 dark:bg-white/5 dark:text-slate-400 line-through'],
};
export const copy = async (text, toast) => {
  try { await navigator.clipboard.writeText(text); toast.success('Link copied. Paste it in WhatsApp or a message.'); } catch { window.prompt('Copy this link:', text); }
};

/** The Stripe key and payment choices (Admin). Used on the Stripe payments page and in a window from the candidate. */
export function StripeSettingsForm({ onSaved }) {
  const toast = useToast();
  const [s, setS] = useState(null);
  const [key, setKey] = useState('');
  const [methods, setMethods] = useState('both');
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => api('paySettings').then((r) => { if (good(r)) { setS(r.data); setMethods(r.data.methods); } else { toast.error(r?.message || 'Could not open Stripe settings'); } }), [toast]);
  useEffect(() => { load(); }, [load]);
  const send = async (data, after) => {
    setBusy(true);
    const r = await api('paySettingsSave', data);
    setBusy(false);
    if (!good(r)) { toast.error(r?.message || 'Could not save'); return; }
    toast.success(r.message); after?.(); load(); onSaved?.();
  };
  const save = () => send({ key: key.trim(), methods }, () => setKey(''));
  const remove = (slot) => {
    if (!window.confirm(`Remove the ${slot === 'live' ? 'real (live)' : 'test'} key?`)) return;
    send({ remove: slot });
  };
  const switchTo = (mode) => {
    if (mode === s.mode) return;
    if (mode === 'live' && !window.confirm('Switch to Real mode? New payment links will take real money. Links already sent stay in the mode they were made in.')) return;
    send({ mode });
  };
  if (!s) return <p className="py-6 flex items-center justify-center gap-2 text-slate-500"><Loader2 size={16} className="animate-spin" /> Loading…</p>;
  const has = s.has || { test: s.ready && !s.live, live: s.ready && s.live };
  const MODES = [
    { id: 'test', label: 'Test mode', note: 'No real money' },
    { id: 'live', label: 'Real mode', note: 'Real payments' },
  ];
  return (
    <div className="space-y-3 text-[14px]">
      <div role="radiogroup" aria-label="Stripe mode" className="grid grid-cols-2 gap-2">
        {MODES.map((m) => {
          const on = s.ready && s.mode === m.id;
          const live = m.id === 'live';
          return (
            <button key={m.id} type="button" role="radio" aria-checked={on} disabled={busy || !has[m.id]} onClick={() => switchTo(m.id)}
              className={`rounded-xl border-2 px-3 py-2.5 text-left transition cursor-pointer disabled:cursor-not-allowed ${on ? (live ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-500/10' : 'border-amber-500 bg-amber-50 dark:bg-amber-500/10') : 'border-slate-200 dark:border-slate-700 hover:border-slate-400'} ${!has[m.id] ? 'opacity-60' : ''}`}>
              <span className="flex items-center gap-2 font-black text-slate-900 dark:text-white">
                <span className={`h-3 w-3 rounded-full border-2 ${on ? (live ? 'border-emerald-600 bg-emerald-600' : 'border-amber-500 bg-amber-500') : 'border-slate-400'}`} aria-hidden="true" />
                {m.label}{on && <span className="text-[11px] font-bold text-slate-500">· on</span>}
              </span>
              <span className="block text-[12px] text-slate-500 mt-0.5">
                {has[m.id] ? `${m.note} · key ending ${s.ends?.[m.id] || s.key_end}${s.accounts?.[m.id] ? ` · ${s.accounts[m.id]}` : ''}` : `No ${live ? 'sk_live_' : 'sk_test_'} key yet`}
              </span>
            </button>
          );
        })}
      </div>
      <p className={s.ready ? (s.live ? 'font-bold text-emerald-700 dark:text-emerald-300' : 'font-bold text-amber-700 dark:text-amber-300') : 'text-slate-600 dark:text-slate-300'}>
        {!s.ready ? 'Not connected yet.' : s.live ? 'Real mode is on: new links take real money.' : 'Test mode is on: new links use no real money (test card 4242 4242 4242 4242).'}
      </p>
      <Field label="Add or change a key">
        <input className={inputClass} type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} placeholder="sk_test_… or sk_live_…" />
      </Field>
      <p className="text-[13px] text-slate-500">Stripe Dashboard → Developers → API keys → Secret key. A sk_test_ key goes to Test mode, a sk_live_ key to Real mode; keep both and switch any time. Each link stays in the mode it was made in. Keys are checked with Stripe, then stored encrypted.</p>
      <Field label="Candidates can pay by">
        <select className={inputClass} value={methods} onChange={(e) => setMethods(e.target.value)}>
          <option value="both">Bank account (ACH) or card</option>
          <option value="ach">Bank account (ACH) only: lowest fees</option>
          <option value="card">Card only</option>
        </select>
      </Field>
      <div className="flex flex-wrap justify-end gap-2 pt-1">
        {has.test && <Button variant="ghost" disabled={busy} onClick={() => remove('test')}>Remove test key</Button>}
        {has.live && <Button variant="ghost" disabled={busy} onClick={() => remove('live')}>Remove real key</Button>}
        <Button variant="primary" disabled={busy || (!s.ready && key.trim().length < 20)} onClick={save}>{busy ? 'Checking with Stripe…' : 'Save'}</Button>
      </div>
    </div>
  );
}

function StripeSettings({ onClose, onSaved }) {
  return <Modal title="Stripe settings" onClose={onClose}><StripeSettingsForm onSaved={() => { onSaved(); onClose(); }} /></Modal>;
}

export default function PayLinksPanel({ candidate, kind, onPaid }) {
  const toast = useToast();
  const [data, setData] = useState(null);
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState('');
  const [about, setAbout] = useState(kind === 'PLACEMENT' ? 'Placement fee' : 'Program fee');
  const [email, setEmail] = useState(candidate.email || '');
  const [sendEmail, setSendEmail] = useState(!!candidate.email);
  const [busy, setBusy] = useState(false);
  const [settings, setSettings] = useState(false);
  const paidSeen = useRef(null);
  const onPaidRef = useRef(onPaid);
  useEffect(() => { onPaidRef.current = onPaid; });

  const load = useCallback(async () => {
    const r = await api('payLinks', { candidate_id: candidate.id });
    if (!good(r)) return;
    setData(r.data);
    // a link that became paid since we last looked: the payments table above must show it
    const paid = r.data.links.filter((l) => l.status === 'PAID').length;
    if (paidSeen.current !== null && paid > paidSeen.current) { toast.success('A payment came in through Stripe'); onPaidRef.current?.(); }
    paidSeen.current = paid;
  }, [candidate.id, toast]);
  useEffect(() => { load(); }, [load]);

  const links = (data?.links || []).filter((l) => l.kind === kind);
  const waiting = links.some((l) => ['OPEN', 'PROCESSING'].includes(l.status) && l.opened);
  // while a candidate has the link open, look again every 20 seconds
  useEffect(() => { if (!waiting) return undefined; const t = setInterval(load, 20000); return () => clearInterval(t); }, [waiting, load]);

  const create = async () => {
    setBusy(true);
    const r = await api('payLinkCreate', { candidate_id: candidate.id, kind, amount: Number(amount), about, email, send_email: sendEmail, origin: window.location.href });
    setBusy(false);
    if (!good(r)) { toast.error(r?.message || 'Could not make the link'); return; }
    if (r.data.email_error) toast.error(r.data.email_error); else toast.success(r.message);
    copy(r.data.link, toast);
    setOpen(false); setAmount('');
    load();
  };
  const cancel = async (l) => {
    if (!window.confirm(`Cancel the ${formatMoney(l.amount, 'USD')} payment link? It will stop working.`)) return;
    const r = await api('payLinkCancel', { id: l.id });
    if (good(r)) { toast.success(r.message); load(); } else toast.error(r?.message || 'Could not cancel');
  };

  if (!data) return null;
  return (
    <div className="mt-3 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <CreditCard size={16} className="text-slate-500" aria-hidden="true" />
        <h5 className="flex-1 text-sm font-medium text-slate-900 dark:text-white">Online payment link {!data.live && data.ready && <span className="ml-1 text-[11px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-900">Stripe test mode</span>}</h5>
        {data.admin && <button type="button" onClick={() => setSettings(true)} className="text-xs font-bold text-slate-600 dark:text-slate-300 hover:underline inline-flex items-center gap-1 cursor-pointer"><Settings size={13} /> Stripe settings</button>}
        {data.ready && !open && <Button variant="secondary" icon={Send} onClick={() => setOpen(true)}><span className="whitespace-nowrap">Send payment link</span></Button>}
      </div>
      {!data.ready && <p className="mt-1 text-sm text-slate-500">Let the candidate pay online by bank (ACH) or card instead of sending bank details. {data.admin ? 'Connect Stripe in Stripe settings to start.' : 'An Admin needs to connect Stripe first.'}</p>}

      {open && (
        <div className="mt-2 grid grid-cols-2 sm:grid-cols-[110px_1fr_1fr] gap-2 items-end">
          <Field label="Amount (USD)"><input className={inputClass} type="number" min="1" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus /></Field>
          <Field label="What it is for"><input className={inputClass} value={about} maxLength={200} onChange={(e) => setAbout(e.target.value)} /></Field>
          <Field label="Candidate email"><input className={inputClass} type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
          <label className="col-span-2 sm:col-span-1 flex items-center gap-2 text-sm cursor-pointer"><input type="checkbox" checked={sendEmail} onChange={(e) => setSendEmail(e.target.checked)} /> Email it to the candidate</label>
          <div className="col-span-2 flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
            <Button variant="primary" icon={Send} disabled={busy || !(Number(amount) >= 1)} onClick={create}>{sendEmail ? 'Make and email link' : 'Make link'}</Button>
          </div>
          <p className="col-span-2 sm:col-span-3 text-xs text-slate-500">The link is copied for you too, so you can paste it in WhatsApp. When the candidate pays, the payment is added above by itself.</p>
        </div>
      )}

      {links.length > 0 && (
        <ul className="mt-2 divide-y divide-slate-100 dark:divide-slate-800">
          {links.map((l) => {
            const [label, tone] = STATUS[l.status] || STATUS.OPEN;
            return (
              <li key={l.id} className="py-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                <span className="font-bold tabular-nums">{formatMoney(l.amount, 'USD')}</span>
                <span className="text-slate-600 dark:text-slate-300">{l.about}</span>
                <span className={`text-[11px] font-bold px-1.5 py-0.5 rounded ${tone}`}>{label}{l.status === 'OPEN' && l.opened ? ' · opened' : ''}{l.status === 'PAID' && l.method ? ` · ${l.method.replace(/^Stripe /, '')}` : ''}</span>
                <span className="flex-1 text-xs text-slate-500">{l.created_name}{l.emailed ? ' · emailed' : ''}{l.problem ? ` · ${l.problem}` : ''}</span>
                {['OPEN', 'FAILED'].includes(l.status) && (<>
                  <button type="button" onClick={() => copy(l.link, toast)} className="text-xs font-bold text-[#2563c9] hover:underline inline-flex items-center gap-1 cursor-pointer"><Copy size={13} /> Copy link</button>
                  <button type="button" onClick={() => cancel(l)} className="text-xs font-bold text-slate-500 hover:text-red-600 inline-flex items-center gap-1 cursor-pointer"><X size={13} /> Cancel</button>
                </>)}
              </li>
            );
          })}
        </ul>
      )}
      {settings && <StripeSettings onClose={() => setSettings(false)} onSaved={load} />}
    </div>
  );
}
