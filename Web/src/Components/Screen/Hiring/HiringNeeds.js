import React, { useCallback, useEffect, useState } from 'react';
import { BriefcaseBusiness, Plus, Loader2, CheckCircle2, Pencil, X, AlertTriangle, CalendarDays, Users } from 'lucide-react';
import { api, cx, Modal, Btn } from '../Office/officeCommon';
import { useToast } from '../../context/ToastContext';
import { field, label } from './hiringCommon';
import { useKeepUnsaved, useResumeUnsaved, UnsavedNote } from '../../Utils/keepUnsaved';

/**
 * Hiring needs: Admin and Managers tell HR which job positions to fill, how many people and by when.
 * The card sits at the top of the home screen (Dashboard) for HR, Managers and Admin, and on the Hiring page.
 *   HR             sees the open needs (due within 5 days = urgent, in red) and marks one filled or "1 more hired".
 *   Admin/Manager  also add, change and cancel them.
 * Everyone else sees nothing (the server answers with an empty list).
 */
const TEAMS = ['Sales', 'Recruiting', 'Resume', 'Compliance', 'HR', 'IT', 'Support', 'Social Media', 'BGC'];
const QUICK_DAYS = [1, 2, 3, 4, 5];
const whenText = (n) => (n < 0 ? `${-n} ${-n === 1 ? 'day' : 'days'} late` : n === 0 ? 'Due today' : n === 1 ? 'Due tomorrow' : `Due in ${n} days`);
const niceDate = (s) => { const d = new Date(`${s}T00:00:00`); return isNaN(d) ? s : d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }); };
const plus = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

/** Add or change one need (Admin / Manager). */
function NeedForm({ need, onClose, onSaved }) {
  const toast = useToast();
  const [f, setF] = useState({
    position: need?.position || '', team: need?.team || '', openings: need?.openings || 1, notes: need?.notes || '',
    days: need ? 0 : 5, date: need?.need_by || '',
  });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const keep = useKeepUnsaved({ id: 'hiringneed-new', label: 'Hiring need', path: '/Hiring', value: f, setValue: setF, active: !need, summary: f.position, ignore: ['days', 'date'] });
  const set = (k) => (e) => { setF({ ...f, [k]: e.target.value }); setErr(''); };
  const save = async (e) => {
    e?.preventDefault();
    if (f.position.trim().length < 2) return setErr('Type the job position');
    if (!f.days && !f.date) return setErr('Pick by when the position is needed');
    setBusy(true);
    const r = await api('saveHiringNeed', {
      ...(need ? { id: need.id } : {}), position: f.position, team: f.team, openings: f.openings, notes: f.notes,
      ...(f.days ? { within_days: f.days } : { need_by: f.date }),
    }).catch(() => null);
    setBusy(false);
    if (r?.error !== 'False') return setErr(r?.message || 'Could not save');
    toast.success(r.message);
    keep.clear();
    onSaved();
  };
  return (
    <Modal title={need ? 'Edit hiring need' : 'New hiring need'} onClose={() => !busy && onClose()} wide
      footer={<>
        <Btn onClick={onClose} disabled={busy}>Cancel</Btn>
        <Btn primary onClick={save} disabled={busy} className="whitespace-nowrap">{busy && <Loader2 size={15} className="animate-spin" />} {need ? 'Save' : 'Send to HR'}</Btn>
      </>}>
      <form onSubmit={save} className="space-y-3.5">
        <UnsavedNote keep={keep} what="hiring need" />
        <div className="grid grid-cols-1 sm:grid-cols-[1fr_180px] gap-3">
          <div>
            <label htmlFor="hn-pos" className={label}>Job position</label>
            <input id="hn-pos" autoFocus className={field} value={f.position} onChange={set('position')} maxLength={120} placeholder="e.g. Sales executive" autoComplete="off" />
          </div>
          <div>
            <label htmlFor="hn-team" className={label}>Team <span className="font-normal text-slate-500">(optional)</span></label>
            <select id="hn-team" className={field} value={f.team} onChange={set('team')}>
              <option value="">Any team</option>
              {[...new Set([...TEAMS, ...(f.team ? [f.team] : [])])].map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </div>
        </div>
        <div>
          <label htmlFor="hn-n" className={label}>How many people</label>
          <input id="hn-n" type="number" min={1} max={50} className={cx(field, 'max-w-[140px]')} value={f.openings} onChange={set('openings')} />
        </div>
        <div>
          <span className={label}>Needed within</span>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Needed within">
            {QUICK_DAYS.map((n) => (
              <button key={n} type="button" role="radio" aria-checked={f.days === n} onClick={() => { setF({ ...f, days: n, date: '' }); setErr(''); }}
                className={cx('h-9 px-3.5 rounded-lg text-[14px] font-bold whitespace-nowrap cursor-pointer border',
                  f.days === n ? 'bg-brand-700 border-brand-700 text-white' : 'border-slate-300 dark:border-slate-600 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-white/5')}>
                {n} {n === 1 ? 'day' : 'days'}
              </button>
            ))}
            <label className={cx('h-9 pl-3 pr-1 rounded-lg inline-flex items-center gap-2 border text-[14px] font-bold whitespace-nowrap',
              !f.days && f.date ? 'border-brand-700 ring-2 ring-brand-700/20' : 'border-slate-300 dark:border-slate-600', 'text-slate-800 dark:text-slate-100')}>
              <CalendarDays size={15} /> Date
              <input type="date" min={plus(0)} value={f.date} onChange={(e) => { setF({ ...f, date: e.target.value, days: 0 }); setErr(''); }}
                className="h-8 bg-transparent text-[13.5px] font-normal outline-none" aria-label="Needed by date" />
            </label>
          </div>
          <p className="mt-1.5 text-[12.5px] text-slate-500">
            {f.days ? `HR must fill it by ${niceDate(plus(f.days))}.` : f.date ? `HR must fill it by ${niceDate(f.date)}.` : ''} Within 5 days shows as urgent on HR's home screen.
          </p>
        </div>
        <div>
          <label htmlFor="hn-notes" className={label}>Notes for HR <span className="font-normal text-slate-500">(optional)</span></label>
          <textarea id="hn-notes" rows={3} className={cx(field, 'h-auto py-2')} value={f.notes} onChange={set('notes')} maxLength={2000} placeholder="Skills, shift, salary range…" />
        </div>
        {err && <p role="alert" className="text-[13px] font-bold text-rose-600">{err}</p>}
        <button type="submit" className="hidden" aria-hidden="true" tabIndex={-1} />
      </form>
    </Modal>
  );
}

/** Needs this person has already seen in the pop-up (kept on this device, per account). */
const seenKey = () => `hiringNeedsSeen:${localStorage.getItem('workspaceId') || 1}:${localStorage.getItem('id') || 0}`;
const loadSeen = () => { try { return new Set(JSON.parse(localStorage.getItem(seenKey()) || '[]')); } catch { return new Set(); } };
const saveSeen = (ids) => { try { localStorage.setItem(seenKey(), JSON.stringify([...ids].slice(-300))); } catch { /* full */ } };

/** HR: a pop-up on the home screen for each hiring need they have not seen yet. */
function NewNeedsAlert({ needs, onDone }) {
  const one = needs.length === 1;
  return (
    <Modal title={one ? 'New hiring need' : `${needs.length} new hiring needs`} onClose={onDone}
      footer={<Btn primary onClick={onDone} className="whitespace-nowrap" autoFocus>Got it</Btn>}>
      <p className="text-[14px] text-slate-600 dark:text-slate-300 mb-3">The company needs {one ? 'this position' : 'these positions'} filled. You can see {one ? 'it' : 'them'} at the top of your home screen.</p>
      <ul className="space-y-2.5">
        {needs.map((n) => (
          <li key={n.id} className={cx('rounded-xl border p-3', n.urgent ? 'border-rose-200 bg-rose-50/60 dark:border-rose-900/60 dark:bg-rose-950/30' : 'border-slate-200 dark:border-slate-700')}>
            <div className="flex items-center gap-2">
              <BriefcaseBusiness size={16} className={n.urgent ? 'text-rose-600' : 'text-brand-700 dark:text-brand-200'} />
              <p className="flex-1 min-w-0 text-[15px] font-black text-slate-900 dark:text-white truncate">{n.position}{n.team && <span className="font-normal text-slate-500"> · {n.team}</span>}</p>
              <span className={cx('px-2 py-0.5 rounded-md text-[12px] font-black whitespace-nowrap', n.urgent ? 'bg-rose-600 text-white' : 'bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-200')}>{whenText(n.days_left)}</span>
            </div>
            <p className="mt-1 text-[13px] text-slate-600 dark:text-slate-300">
              {n.openings} {n.openings === 1 ? 'person' : 'people'} · by {niceDate(n.need_by)}{n.created_by_name ? ` · from ${n.created_by_name}` : ''}
            </p>
            {n.notes && <p className="mt-1 text-[13px] text-slate-500 dark:text-slate-400 line-clamp-3">{n.notes}</p>}
          </li>
        ))}
      </ul>
    </Modal>
  );
}

/** The card. `compact`: the phone home screen. `alert`: pop up new needs (HR's home screen). */
const CHANGED = 'gbt_hiring_needs_changed';   // a need was added or changed: every list loads again

/**
 * "New hiring need" (Admin and Managers): a button that opens the form. Used in the Hiring page's purple header,
 * next to "New job card". The unsaved-work bar's Continue opens it too.
 */
export function HiringNeedButton({ className = '' }) {
  const [canSet, setCanSet] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let on = true;
    api('getHiringNeeds', {}).then((r) => { if (on && r?.error === 'False') setCanSet(!!r.data?.can_set); }).catch(() => { });
    return () => { on = false; };
  }, []);
  useResumeUnsaved('hiringneed-new', () => setOpen(true), canSet);
  if (!canSet) return null;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={className}><Plus size={17} /> New hiring need</button>
      {open && <NeedForm need={null} onClose={() => setOpen(false)} onSaved={() => { setOpen(false); window.dispatchEvent(new Event(CHANGED)); }} />}
    </>
  );
}

/**
 * The open hiring needs. `alert`: the home screen (HR gets a pop-up for new ones).
 * `listOnly`: the Hiring page, where "New hiring need" is a button in the header: no Add button here, and nothing at
 * all while there is no open need.
 */
export default function HiringNeeds({ compact = false, className = '', alert = false, listOnly = false }) {
  const toast = useToast();
  const [d, setD] = useState(null);
  const [form, setForm] = useState(null);       // null | 'new' | need
  const [busyId, setBusyId] = useState(0);
  const [fresh, setFresh] = useState([]);      // HR: needs not seen yet, shown in the pop-up
  const load = useCallback(async () => {
    const r = await api('getHiringNeeds', {}).catch(() => null);
    if (r?.error !== 'False') return;
    setD(r.data);
    // HR (they cannot add needs): pop up the open needs they have not seen yet
    // the home screen holds both the phone and the computer layout: only the one on screen pops up
    const onScreen = window.matchMedia(compact ? '(max-width: 767.98px)' : '(min-width: 768px)').matches;
    if (alert && onScreen && !r.data.can_set) {
      const seen = loadSeen();
      setFresh((r.data.needs || []).filter((n) => !seen.has(n.id)));
    }
  }, [alert, compact]);
  useEffect(() => {
    load();
    const t = setInterval(() => { if (document.visibilityState === 'visible') load(); }, alert ? 30000 : 60000);
    window.addEventListener(CHANGED, load);
    return () => { clearInterval(t); window.removeEventListener(CHANGED, load); };
  }, [load]);

  const update = async (n, p, msg) => {
    setBusyId(n.id);
    const r = await api('updateHiringNeed', { id: n.id, ...p }).catch(() => null);
    setBusyId(0);
    if (r?.error !== 'False') return toast.error(r?.message || 'Could not save');
    toast.success(msg);
    load();
  };

  const seenAll = () => { const s = loadSeen(); fresh.forEach((n) => s.add(n.id)); saveSeen(s); setFresh([]); };
  const popup = fresh.length > 0 && <NewNeedsAlert needs={fresh} onDone={seenAll} />;

  if (!d?.can_see) return null;
  const needs = d.needs || [];
  if (!needs.length && (!d.can_set || listOnly)) return popup || null;     // nothing open (Hiring page, or HR): no card
  const urgent = needs.filter((n) => n.urgent).length;

  return (
    <section aria-label="Hiring needs" className={cx('rounded-2xl border bg-white dark:bg-[#1e1c26] shadow-[0_1px_2px_rgba(0,0,0,0.04)]',
      urgent ? 'border-rose-200 dark:border-rose-900/60' : 'border-slate-200/80 dark:border-slate-700/70', className)}>
      <div className={cx('flex items-center gap-3', compact ? 'px-4 pt-3.5 pb-2' : 'px-5 pt-4 pb-2.5')}>
        <span className={cx('w-9 h-9 rounded-xl flex items-center justify-center shrink-0', urgent ? 'bg-rose-50 text-rose-600 dark:bg-rose-950/40 dark:text-rose-300' : 'bg-brand-50 text-brand-700 dark:bg-white/10 dark:text-brand-200')}>
          {urgent ? <AlertTriangle size={18} /> : <BriefcaseBusiness size={18} />}
        </span>
        <div className="flex-1 min-w-0">
          <h2 className="text-[16px] font-black text-slate-900 dark:text-white truncate">Hiring needs</h2>
          <p className="text-[13px] text-slate-500 dark:text-slate-400 truncate">
            {!needs.length ? 'No open positions. Add one for HR.' : `${needs.length} open · ${urgent ? `${urgent} due within ${d.urgent_days || 5} days` : 'none urgent'}`}
          </p>
        </div>
        {d.can_set && !listOnly && (
          <button type="button" onClick={() => setForm('new')} className="h-9 px-3.5 rounded-lg bg-brand-700 hover:bg-brand-800 text-white text-[14px] font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer">
            <Plus size={16} /> {compact ? 'Add' : 'Add need'}
          </button>
        )}
      </div>

      {needs.length > 0 && (
        <ul className="divide-y divide-slate-100 dark:divide-slate-800 border-t border-slate-100 dark:border-slate-800">
          {needs.map((n) => (
            <li key={n.id} className={cx('flex gap-3', compact ? 'px-4 py-3 flex-col' : 'px-5 py-3 items-center')}>
              <div className="flex items-start gap-3 flex-1 min-w-0">
                <span className={cx('mt-0.5 px-2 py-0.5 rounded-md text-[12px] font-black whitespace-nowrap shrink-0',
                  n.late ? 'bg-rose-600 text-white' : n.urgent ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300' : 'bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-200')}>
                  {whenText(n.days_left)}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[15px] font-bold text-slate-900 dark:text-white truncate">
                    {n.position}{n.team && <span className="font-normal text-slate-500"> · {n.team}</span>}
                  </p>
                  <p className="text-[13px] text-slate-500 dark:text-slate-400 flex flex-wrap gap-x-3">
                    <span className="inline-flex items-center gap-1 whitespace-nowrap"><Users size={13} /> {n.filled}/{n.openings} hired</span>
                    <span className="whitespace-nowrap">By {niceDate(n.need_by)}</span>
                    {n.created_by_name && <span className="whitespace-nowrap">From {n.created_by_name}</span>}
                  </p>
                  {n.notes && <p className="mt-1 text-[13px] text-slate-600 dark:text-slate-300 line-clamp-2">{n.notes}</p>}
                </div>
              </div>
              <div className={cx('flex items-center gap-1.5 shrink-0', compact && 'pl-0')}>
                {busyId === n.id && <Loader2 size={16} className="animate-spin text-slate-400" />}
                {n.openings > 1 && n.filled < n.openings - 1 && (
                  <Btn onClick={() => update(n, { filled: n.filled + 1 }, `${n.filled + 1} of ${n.openings} hired`)} disabled={!!busyId} className="whitespace-nowrap">+1 hired</Btn>
                )}
                <Btn onClick={() => update(n, { status: 'FILLED' }, `${n.position}: filled`)} disabled={!!busyId} className="whitespace-nowrap"><CheckCircle2 size={15} /> Filled</Btn>
                {d.can_set && (
                  <>
                    <button type="button" onClick={() => setForm(n)} aria-label={`Edit ${n.position}`} title="Edit" className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"><Pencil size={15} /></button>
                    <button type="button" onClick={() => update(n, { status: 'CANCELLED' }, `${n.position}: cancelled`)} disabled={!!busyId} aria-label={`Cancel ${n.position}`} title="Cancel this need" className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 cursor-pointer"><X size={16} /></button>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {popup}
      {form && <NeedForm need={form === 'new' ? null : form} onClose={() => setForm(null)} onSaved={() => { setForm(null); load(); }} />}
    </section>
  );
}
