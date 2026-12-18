import React, { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { PhoneCall, Phone, Settings, ExternalLink, Plus, Trash2, Loader2, X, Pencil, Check, History, Hash } from 'lucide-react';
import { api } from '../Office/officeCommon';
import { useToast } from '../../context/ToastContext';

/**
 * Calling (Admin only): the company's calling service (Global Alliance) from inside GBT Office.
 * "Call" opens the service's click-to-call address with the number, or (without one) hands the number to the calling
 * app installed on the computer. Every call started here is noted in the call history.
 */
const field = 'w-full h-8 px-2.5 rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c] text-[13px] text-slate-900 dark:text-white outline-none focus:border-[#2563c9] focus:ring-2 focus:ring-[#2563c9]/25';
const label = 'block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-0.5';
const card = 'rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1e1c26]';
const digits = (s) => String(s || '').replace(/[^\d+]/g, '').replace(/(?!^)\+/g, '');
/** "(214) 555-0199" + country 1 → "+12145550199" */
const e164 = (raw, cc) => {
  const d = digits(raw);
  if (d.startsWith('+')) return d;
  const only = d.replace(/\D/g, '');
  return only.length === 10 && cc ? `+${cc}${only}` : `+${only}`;
};
const pretty = (n) => { const m = /^\+1(\d{3})(\d{3})(\d{4})$/.exec(n || ''); return m ? `+1 (${m[1]}) ${m[2]}-${m[3]}` : n; };
const openOut = (url) => {
  if (window.electronAPI?.openExternal) window.electronAPI.openExternal(url);
  else if (/^tel:/i.test(url)) window.location.href = url;
  else window.open(url, '_blank', 'noopener');
};

function SettingsBox({ s, onClose, onSaved }) {
  const toast = useToast();
  const [f, setF] = useState({ ...s });
  const [busy, setBusy] = useState(false);
  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    const r = await api('saveCallingSettings', f);
    setBusy(false);
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not save'); return; }
    toast.success(r.message); onSaved(); onClose();
  };
  return createPortal(
    <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/50 p-3" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <form onSubmit={save} role="dialog" aria-modal="true" aria-label="Calling settings" className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#1e1c26] border border-slate-200 dark:border-slate-700 shadow-2xl p-5 space-y-3">
        <div className="flex items-center gap-2">
          <h2 className="flex-1 text-[17px] font-black text-slate-900 dark:text-white">Calling settings</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="w-8 h-8 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10 flex items-center justify-center cursor-pointer"><X size={17} /></button>
        </div>
        <div><label htmlFor="cs-name" className={label}>Calling service</label><input id="cs-name" className={field} value={f.name} maxLength={60} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
        <div><label htmlFor="cs-web" className={label}>Website / login address</label><input id="cs-web" className={field} value={f.web_url} maxLength={500} onChange={(e) => setF({ ...f, web_url: e.target.value })} placeholder="https://… (the page you sign in to)" /></div>
        <div>
          <label htmlFor="cs-dial" className={label}>Click-to-call address (optional)</label>
          <input id="cs-dial" className={field} value={f.dial_url} maxLength={500} onChange={(e) => setF({ ...f, dial_url: e.target.value })} placeholder="https://…/dial?to={number}" />
          <p className="mt-1 text-[12px] text-slate-500">If the service can start a call from a link, paste it with <b>{'{number}'}</b> where the number goes. Leave empty to use the calling app installed on this computer.</p>
        </div>
        <div className="w-40"><label htmlFor="cs-cc" className={label}>Country code for 10-digit numbers</label><input id="cs-cc" className={field} value={f.country_code} maxLength={4} onChange={(e) => setF({ ...f, country_code: e.target.value })} /></div>
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="h-8 px-3 rounded-md border border-slate-300 dark:border-slate-600 text-[13px] font-bold cursor-pointer">Cancel</button>
          <button type="submit" disabled={busy} className="h-8 px-4 rounded-md bg-brand-800 hover:bg-brand-900 text-white text-[13px] font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60">{busy && <Loader2 size={13} className="animate-spin" />} Save</button>
        </div>
      </form>
    </div>,
    document.body
  );
}

export default function Calling() {
  const toast = useToast();
  const [d, setD] = useState(null);
  const [to, setTo] = useState('');
  const [toName, setToName] = useState('');
  const [from, setFrom] = useState('');
  const [note, setNote] = useState('');
  const [showSettings, setShowSettings] = useState(false);
  const [edit, setEdit] = useState(null); // { id?, number, label, user_id }
  const load = useCallback(async () => {
    const r = await api('getCalling', {});
    if (r?.error === 'False') { setD(r.data); setFrom((f) => f || r.data.numbers[0]?.number || ''); } else setD({ error: r?.message || 'Could not load calling' });
  }, []);
  useEffect(() => { load(); }, [load]);
  const s = d?.settings || {};

  const call = async (e) => {
    e?.preventDefault();
    const num = e164(to, s.country_code);
    if (num.replace('+', '').length < 7) { toast.warning('Write the full number'); return; }
    const url = s.dial_url ? s.dial_url.replace('{number}', encodeURIComponent(num)) : `tel:${num}`;
    openOut(url);
    await api('logCall', { to_number: num, to_name: toName, from_number: from, note });
    setNote('');
    toast.success(`Calling ${pretty(num)} with ${s.name || 'Global Alliance'}`);
    load();
  };
  const saveNumber = async (e) => {
    e.preventDefault();
    const r = await api('saveCallingNumber', edit);
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not save'); return; }
    toast.success(r.message); setEdit(null); load();
  };

  if (!d) return <p className="text-sm text-slate-500 flex items-center gap-2"><Loader2 size={14} className="animate-spin" /> Loading…</p>;
  if (d.error) return <p role="alert" className="text-[14px] font-bold text-rose-700">{d.error}</p>;

  return (
    <div className="w-full space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="w-10 h-10 rounded-xl bg-brand-800 text-white hidden sm:flex items-center justify-center"><PhoneCall size={19} /></span>
        <div className="flex-1 min-w-[200px] hidden sm:block">
          <h1 className="text-[21px] leading-tight font-black text-slate-900 dark:text-white">Calling · {s.name}</h1>
          <p className="text-[13px] text-slate-600 dark:text-slate-400">Call US numbers with {s.name} from GBT Office. Every call started here is kept in the history.</p>
        </div>
        {s.web_url && <button type="button" onClick={() => openOut(s.web_url)} className="h-8 px-3 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[13px] font-bold inline-flex items-center gap-1.5 cursor-pointer"><ExternalLink size={14} /> Open {s.name}</button>}
        <button type="button" onClick={() => setShowSettings(true)} className="h-8 px-3 rounded-md border border-slate-300 dark:border-slate-600 text-[13px] font-bold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer"><Settings size={14} /> Settings</button>
      </div>

      {!s.web_url && !s.dial_url && (
        <p className="rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 px-3 py-2 text-[13px] text-amber-900 dark:text-amber-200">
          Open <b>Settings</b> and paste the {s.name} website or login address. Until then, Call hands the number to the calling app installed on this computer.
        </p>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(300px,380px)_1fr] gap-3 items-start">
        {/* dialer */}
        <form onSubmit={call} className={`${card} p-4 space-y-2.5`}>
          <h2 className="text-[14px] font-black text-slate-900 dark:text-white flex items-center gap-1.5"><Phone size={15} /> Make a call</h2>
          <div><label htmlFor="cl-to" className={label}>Number</label><input id="cl-to" className={`${field} font-mono`} value={to} onChange={(e) => setTo(e.target.value)} placeholder="(214) 555-0199 or +1…" inputMode="tel" autoComplete="off" /></div>
          <div><label htmlFor="cl-name" className={label}>Who (optional)</label><input id="cl-name" className={field} value={toName} maxLength={255} onChange={(e) => setToName(e.target.value)} placeholder="Candidate or client name" /></div>
          {d.numbers.length > 0 && (
            <div><label htmlFor="cl-from" className={label}>From number</label>
              <select id="cl-from" className={field} value={from} onChange={(e) => setFrom(e.target.value)}>
                {d.numbers.map((n) => <option key={n.id} value={n.number}>{pretty(n.number)}{n.label ? ` · ${n.label}` : ''}</option>)}
              </select>
            </div>
          )}
          <div><label htmlFor="cl-note" className={label}>Note (optional)</label><input id="cl-note" className={field} value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} placeholder="Why you are calling" /></div>
          {to && <p className="text-[12px] text-slate-500">Dials <b className="font-mono text-slate-800 dark:text-slate-100">{pretty(e164(to, s.country_code))}</b>{s.dial_url ? ` through ${s.name}` : ' with the calling app on this computer'}</p>}
          <button type="submit" className="w-full h-9 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[14px] font-bold inline-flex items-center justify-center gap-2 cursor-pointer"><PhoneCall size={16} /> Call</button>
        </form>

        <div className="space-y-3 min-w-0">
          {/* company numbers */}
          <section className={`${card} p-4`}>
            <div className="flex items-center gap-2 mb-2">
              <h2 className="flex-1 text-[14px] font-black text-slate-900 dark:text-white flex items-center gap-1.5"><Hash size={15} /> Our {s.name} numbers ({d.numbers.length})</h2>
              {!edit && <button type="button" onClick={() => setEdit({ number: '', label: '', user_id: '' })} className="h-8 px-2.5 rounded-md border border-slate-300 dark:border-slate-600 text-[12.5px] font-bold inline-flex items-center gap-1 cursor-pointer"><Plus size={13} /> Add number</button>}
            </div>
            {edit && (
              <form onSubmit={saveNumber} className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_1fr_auto] gap-2 items-end mb-3 rounded-lg bg-slate-50 dark:bg-white/5 p-2.5">
                <div><label htmlFor="cn-num" className={label}>Number</label><input id="cn-num" autoFocus className={`${field} font-mono`} value={edit.number} onChange={(e) => setEdit({ ...edit, number: e.target.value })} placeholder="+1 214 555 0100" /></div>
                <div><label htmlFor="cn-label" className={label}>Name</label><input id="cn-label" className={field} value={edit.label || ''} maxLength={120} onChange={(e) => setEdit({ ...edit, label: e.target.value })} placeholder="e.g. Sales line" /></div>
                <div><label htmlFor="cn-user" className={label}>Used by</label>
                  <select id="cn-user" className={field} value={edit.user_id || ''} onChange={(e) => setEdit({ ...edit, user_id: e.target.value })}>
                    <option value="">— Shared —</option>
                    {d.staff.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                  </select>
                </div>
                <div className="flex gap-1">
                  <button type="submit" aria-label="Save number" className="h-8 w-8 rounded-md bg-brand-800 text-white flex items-center justify-center cursor-pointer"><Check size={15} /></button>
                  <button type="button" onClick={() => setEdit(null)} aria-label="Cancel" className="h-8 w-8 rounded-md border border-slate-300 dark:border-slate-600 flex items-center justify-center cursor-pointer"><X size={15} /></button>
                </div>
              </form>
            )}
            {!d.numbers.length && !edit ? <p className="text-[13px] text-slate-500">No numbers yet. Add the US numbers you have with {s.name}.</p> : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {d.numbers.map((n) => (
                  <li key={n.id} className="py-1.5 flex items-center gap-3 text-[13px]">
                    <b className="font-mono text-slate-900 dark:text-white w-44">{pretty(n.number)}</b>
                    <span className="flex-1 min-w-0 truncate text-slate-600 dark:text-slate-300">{n.label || '—'}{n.user_name ? ` · ${n.user_name}` : ' · shared'}</span>
                    <button type="button" onClick={() => setEdit({ ...n, user_id: n.user_id || '' })} aria-label={`Change ${n.number}`} className="w-7 h-7 rounded text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10 flex items-center justify-center cursor-pointer"><Pencil size={13} /></button>
                    <button type="button" onClick={async () => { if (window.confirm(`Remove ${pretty(n.number)}?`)) { await api('deleteCallingNumber', { id: n.id }); load(); } }} aria-label={`Remove ${n.number}`} className="w-7 h-7 rounded text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center justify-center cursor-pointer"><Trash2 size={13} /></button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* history */}
          <section className={`${card} p-4`}>
            <h2 className="text-[14px] font-black text-slate-900 dark:text-white flex items-center gap-1.5 mb-2"><History size={15} /> Call history</h2>
            {!d.log.length ? <p className="text-[13px] text-slate-500">No calls yet.</p> : (
              <>
              {/* phones: one line per call with a Call again button */}
              <ul className="sm:hidden divide-y divide-slate-100 dark:divide-slate-800 -mx-1">
                {d.log.map((c) => (
                  <li key={c.id} className="px-1 py-2.5 flex items-center gap-3">
                    <span className="min-w-0 flex-1">
                      <span className="block text-[14.5px] font-bold text-slate-900 dark:text-white truncate">{c.to_name || pretty(c.to_number)}</span>
                      <span className="block text-[12px] text-slate-500 truncate">{c.to_name ? <span className="font-mono">{pretty(c.to_number)} · </span> : null}{new Date(c.date_created).toLocaleString('en-US', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })} · {c.user_name}</span>
                      {c.note && <span className="block text-[12.5px] text-slate-600 dark:text-slate-300 truncate">{c.note}</span>}
                    </span>
                    <button type="button" aria-label={`Call ${c.to_name || c.to_number} again`} onClick={() => { setTo(c.to_number); setToName(c.to_name || ''); window.scrollTo({ top: 0, behavior: 'smooth' }); }} className="shrink-0 w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 inline-flex items-center justify-center cursor-pointer"><PhoneCall size={17} /></button>
                  </li>
                ))}
              </ul>
              <div className="hidden sm:block overflow-x-auto max-h-[420px] overflow-y-auto">
                <table className="w-full text-[13px]">
                  <thead className="sticky top-0 bg-white dark:bg-[#1e1c26]"><tr className="text-left text-[10.5px] uppercase tracking-wide text-slate-500"><th className="py-1 font-bold">When</th><th className="py-1 font-bold">Called</th><th className="py-1 font-bold">From</th><th className="py-1 font-bold">By</th><th className="py-1 font-bold">Note</th><th /></tr></thead>
                  <tbody>
                    {d.log.map((c) => (
                      <tr key={c.id} className="border-t border-slate-100 dark:border-slate-800">
                        <td className="py-1.5 whitespace-nowrap text-slate-500">{new Date(c.date_created).toLocaleString('en-US', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</td>
                        <td className="py-1.5"><b className="font-mono">{pretty(c.to_number)}</b>{c.to_name ? <span className="text-slate-500"> · {c.to_name}</span> : null}</td>
                        <td className="py-1.5 font-mono text-slate-600 dark:text-slate-300">{c.from_number ? pretty(c.from_number) : '—'}</td>
                        <td className="py-1.5">{c.user_name}</td>
                        <td className="py-1.5 text-slate-600 dark:text-slate-300 max-w-[220px] truncate">{c.note || ''}</td>
                        <td className="py-1.5 text-right"><button type="button" onClick={() => { setTo(c.to_number); setToName(c.to_name || ''); window.scrollTo({ top: 0, behavior: 'smooth' }); }} className="h-7 px-2 rounded-md text-[12px] font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 inline-flex items-center gap-1 cursor-pointer"><PhoneCall size={12} /> Again</button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              </>
            )}
          </section>
        </div>
      </div>
      {showSettings && <SettingsBox s={s} onClose={() => setShowSettings(false)} onSaved={load} />}
    </div>
  );
}
