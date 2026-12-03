import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { UserPlus, Loader2, Send, UserCheck, BadgeDollarSign, ArrowRightCircle, ExternalLink, Users, Bot } from 'lucide-react';
import { api, Btn, Modal, cx } from '../Office/officeCommon';
import { useToast } from '../../context/ToastContext';
import { isSalesUser } from '../../Utils/roles';

/**
 * LinkedIn leads (from the GBT Sales Helper browser extension).
 *   Admin, HR, Managers: everyone's connection requests per day, accepted / joined, fees, and each lead.
 *   Sales staff: their own.
 * "Move to Sales" turns a person who agreed to join into a Sales entry (and Pipeline candidate) with the agreed fee.
 */
const input = 'h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c] text-[15px] text-slate-900 dark:text-white outline-none focus:border-[#2563c9] focus:ring-2 focus:ring-[#2563c9]/25';
const label = 'block text-[13px] font-bold text-slate-700 dark:text-slate-300 mb-1';
const card = 'rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1e1c26]';
const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const nice = (s) => new Date(`${s}T00:00:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
const when = (s) => new Date(s).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
const money = (n) => `$${Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
const TONE = {
  REQUESTED: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200',
  ACCEPTED: 'bg-sky-100 text-sky-800 dark:bg-sky-900/50 dark:text-sky-200',
  REPLIED: 'bg-violet-100 text-violet-800 dark:bg-violet-900/50 dark:text-violet-200',
  INTERESTED: 'bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-100',
  JOINED: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200',
  NOT_INTERESTED: 'bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-200',
};
const VISAS = ['USC', 'GC', 'H1B', 'H4 EAD', 'OPT', 'CPT', 'STEM OPT', 'L2 EAD', 'Other'];

function MoveToSales({ lead, onClose, onDone }) {
  const toast = useToast();
  const [f, setF] = useState({ fee: '', phone: '', email: '', visa: '', notes: '' });
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const go = async () => {
    if (!(Number(f.fee) > 0)) { toast.error('Type the joining fee they agreed to'); return; }
    setBusy(true);
    const r = await api('moveLeadToSales', { id: lead.id, ...f });
    setBusy(false);
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not move to Sales'); return; }
    toast.success(r.message); onDone();
  };
  return (
    <Modal title={`Move ${lead.name} to Sales`} onClose={onClose}
      footer={<><Btn onClick={onClose}>Cancel</Btn><Btn primary onClick={go} disabled={busy}>{busy ? <Loader2 size={15} className="animate-spin" /> : <ArrowRightCircle size={15} />} Move to Sales</Btn></>}>
      <p className="text-[14px] text-slate-600 dark:text-slate-300">They agreed to join. This adds them to Sales and the Pipeline (Sales step), credited to {lead.owner_name}, with their LinkedIn link and job title.</p>
      <div className="mt-3 grid grid-cols-2 gap-3">
        <div><label className={label} htmlFor="mv-fee">Joining fee ($)</label><input id="mv-fee" type="number" min="1" inputMode="decimal" className={cx(input, 'w-full')} value={f.fee} onChange={set('fee')} placeholder="300" autoFocus /></div>
        <div><label className={label} htmlFor="mv-visa">Visa</label><select id="mv-visa" className={cx(input, 'w-full')} value={f.visa} onChange={set('visa')}><option value="">Not known yet</option>{VISAS.map((v) => <option key={v}>{v}</option>)}</select></div>
        <div><label className={label} htmlFor="mv-phone">Phone <span className="font-normal text-slate-500">(optional)</span></label><input id="mv-phone" type="tel" className={cx(input, 'w-full')} value={f.phone} onChange={set('phone')} /></div>
        <div><label className={label} htmlFor="mv-email">Email <span className="font-normal text-slate-500">(optional)</span></label><input id="mv-email" type="email" className={cx(input, 'w-full')} value={f.email} onChange={set('email')} /></div>
        <div className="col-span-2"><label className={label} htmlFor="mv-notes">Notes <span className="font-normal text-slate-500">(optional)</span></label><textarea id="mv-notes" className={cx(input, 'w-full h-auto py-2 min-h-[70px]')} value={f.notes} onChange={set('notes')} /></div>
      </div>
    </Modal>
  );
}

export default function LinkedInLeads() {
  const toast = useToast();
  const [from, setFrom] = useState(() => ymd(new Date(Date.now() - 6 * 86400000)));
  const [to, setTo] = useState(() => ymd(new Date()));
  const [owner, setOwner] = useState('');
  const [status, setStatus] = useState('');
  const [data, setData] = useState(null);
  const [moving, setMoving] = useState(null);

  const load = useCallback(async () => {
    const r = await api('getLeadReport', { from, to, owner_id: owner, status });
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not load'); setData((d) => d || { error: r?.message }); return; }
    setData(r.data);
  }, [from, to, owner, status, toast]);
  useEffect(() => { load(); }, [load]);

  const setLeadStatus = async (lead, value) => {
    if (value === 'JOINED' && !lead.sale_id) { setMoving(lead); return; } // joining goes through Move to Sales (needs the fee)
    const r = await api('updateLead', { id: lead.id, status: value });
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not save'); return; }
    load();
  };

  const totals = data && !data.error ? {
    sent: data.people.reduce((s, p) => s + p.sent, 0),
    accepted: data.people.reduce((s, p) => s + p.accepted, 0),
    joined: data.people.reduce((s, p) => s + p.joined, 0),
    fees: data.people.reduce((s, p) => s + p.fees, 0),
  } : null;

  return (
    <div className="w-full">
      <div className="flex flex-wrap items-center gap-3">
        <span className="w-11 h-11 rounded-xl bg-[#0a66c2] text-white flex items-center justify-center shrink-0"><UserPlus size={22} /></span>
        <div className="flex-1 min-w-[200px]">
          <h1 className="text-[26px] leading-tight font-black text-slate-900 dark:text-white">LinkedIn leads</h1>
          <p className="text-[14px] text-slate-600 dark:text-slate-400">{data?.all ? 'LinkedIn outreach requests, candidate replies, and who joined.' : 'The LinkedIn candidates you reached out to and closed.'}</p>
        </div>
        {isSalesUser() && (
          <Link to="/LinkedInBot" className="inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-[#3c267e] hover:bg-[#4a2f9c] text-white text-[14px] font-bold">
            <Bot size={16} /> Open LinkedIn Bot
          </Link>
        )}
      </div>

      <div className={cx(card, 'mt-4 p-3 flex flex-wrap items-end gap-3')}>
        <div><label className={label} htmlFor="ll-from">From</label><input id="ll-from" type="date" className={input} value={from} max={to} onChange={(e) => e.target.value && setFrom(e.target.value)} /></div>
        <div><label className={label} htmlFor="ll-to">To</label><input id="ll-to" type="date" className={input} value={to} min={from} onChange={(e) => e.target.value && setTo(e.target.value)} /></div>
        {data?.all && (
          <div><label className={label} htmlFor="ll-owner">Sales person</label>
            <select id="ll-owner" className={input} value={owner} onChange={(e) => setOwner(e.target.value)}>
              <option value="">Everyone</option>{data.owners.map((o) => <option key={o.owner_id} value={o.owner_id}>{o.owner_name}</option>)}
            </select></div>
        )}
        <div><label className={label} htmlFor="ll-status">Status</label>
          <select id="ll-status" className={input} value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All</option>{Object.entries(data?.statuses || {}).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select></div>
        <Btn onClick={() => { const t = ymd(new Date()); setFrom(t); setTo(t); }}>Today</Btn>
      </div>

      {!data ? <p className="mt-6 text-sm text-slate-500 flex items-center gap-2"><Loader2 size={14} className="animate-spin" /> Loading…</p> : data.error ? <p className={cx(card, 'mt-4 p-4')}>{data.error}</p> : (
        <>
          <div className="mt-3 grid grid-cols-2 lg:grid-cols-4 gap-3">
            {[[Send, 'Requests sent', totals.sent], [UserCheck, 'Accepted or more', totals.accepted], [Users, 'Joined', totals.joined], [BadgeDollarSign, 'Joining fees', money(totals.fees)]].map(([Icon, t, v]) => (
              <div key={t} className={cx(card, 'p-3')}>
                <p className="text-[13px] font-bold text-slate-600 dark:text-slate-300 flex items-center gap-1.5"><Icon size={14} /> {t}</p>
                <p className="text-[26px] font-black text-slate-900 dark:text-white tabular-nums leading-tight">{v}</p>
              </div>
            ))}
          </div>

          {data.all && data.people.length > 0 && (
            <section className={cx(card, 'mt-3 overflow-x-auto')} aria-labelledby="ll-people">
              <h2 id="ll-people" className="px-4 pt-3 text-[15px] font-black text-slate-900 dark:text-white">By sales person</h2>
              <table className="w-full text-[14px] mt-2">
                <thead><tr className="text-left text-slate-500 border-b border-slate-200 dark:border-slate-700"><th className="px-4 py-2">Sales person</th><th className="px-4 py-2 text-right">Sent</th><th className="px-4 py-2 text-right">Accepted+</th><th className="px-4 py-2 text-right">Joined</th><th className="px-4 py-2 text-right">Fees</th></tr></thead>
                <tbody>{data.people.map((p) => (
                  <tr key={p.owner_id} className="border-b border-slate-100 dark:border-slate-800 last:border-0">
                    <td className="px-4 py-2 font-bold text-slate-900 dark:text-white">{p.owner_name}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{p.sent}</td><td className="px-4 py-2 text-right tabular-nums">{p.accepted}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{p.joined}</td><td className="px-4 py-2 text-right tabular-nums">{money(p.fees)}</td>
                  </tr>))}</tbody>
              </table>
            </section>
          )}

          {data.per_day.length > 0 && (
            <section className={cx(card, 'mt-3 p-4')} aria-labelledby="ll-days">
              <h2 id="ll-days" className="text-[15px] font-black text-slate-900 dark:text-white">Requests per day <span className="font-bold text-slate-500">· target {data.target} a day</span></h2>
              <ul className="mt-2 space-y-1.5">
                {data.per_day.map((r) => (
                  <li key={`${r.day}-${r.owner_id}`} className="flex items-center gap-3 text-[14px]">
                    <span className="w-28 shrink-0 text-slate-600 dark:text-slate-300">{nice(r.day)}</span>
                    {data.all && <span className="w-36 shrink-0 font-bold text-slate-900 dark:text-white truncate">{r.owner_name}</span>}
                    <span className="flex-1 h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden"><i className={cx('block h-full', r.n >= data.target ? 'bg-emerald-600' : 'bg-[#0a66c2]')} style={{ width: `${Math.min(100, (r.n / data.target) * 100)}%` }} /></span>
                    <span className="w-16 text-right tabular-nums font-bold">{r.n}</span>
                  </li>))}
              </ul>
            </section>
          )}

          <h2 className="mt-5 mb-2 text-[15px] font-black text-slate-900 dark:text-white">Leads ({data.leads.length})</h2>
          {!data.leads.length && (
            <div className={cx(card, 'p-4 text-[15px] text-slate-600 dark:text-slate-300')}>
              <p>No LinkedIn leads in these days yet.</p>
              {isSalesUser() && (
                <Link to="/LinkedInBot" className="mt-3 inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-[#3c267e] hover:bg-[#4a2f9c] text-white text-[14px] font-bold">
                  <Bot size={15} /> Start LinkedIn Bot
                </Link>
              )}
            </div>
          )}
          <ul className="space-y-2">
            {data.leads.map((l) => (
              <li key={l.id} className={cx(card, 'p-3 flex flex-wrap items-center gap-3')}>
                <div className="flex-1 min-w-[220px]">
                  <a href={l.profile_url} target="_blank" rel="noopener noreferrer" className="text-[16px] font-black text-[#2563c9] dark:text-[#0891b2] hover:underline inline-flex items-center gap-1">{l.name} <ExternalLink size={13} /></a>
                  <p className="text-[13px] text-slate-600 dark:text-slate-300 truncate">{l.headline}{l.location ? ` · ${l.location}` : ''}</p>
                  <p className="text-[12px] text-slate-500">{data.all ? `${l.owner_name} · ` : ''}sent {when(l.requested_at)}{l.follow_up && !l.sale_id ? ` · follow up ${nice(l.follow_up)}` : ''}</p>
                </div>
                {l.sale_id ? (
                  <span className="inline-flex items-center gap-2">
                    <span className={cx('text-[13px] font-black px-2 py-0.5 rounded-full', TONE.JOINED)}>Joined · {money(l.fee)}</span>
                    <span className="text-[13px] font-bold text-slate-600 dark:text-slate-300">In Sales</span>
                  </span>
                ) : (
                  <>
                    <select aria-label={`Status of ${l.name}`} className={cx(input, 'h-9 text-[14px]', TONE[l.status])} value={l.status} onChange={(e) => setLeadStatus(l, e.target.value)}>
                      {Object.entries(data.statuses).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                    </select>
                    <Btn primary onClick={() => setMoving(l)}><ArrowRightCircle size={15} /> Move to Sales</Btn>
                  </>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
      {moving && <MoveToSales lead={moving} onClose={() => setMoving(null)} onDone={() => { setMoving(null); load(); }} />}
    </div>
  );
}
