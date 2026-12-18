import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { UserRoundCheck, Plus, X, Loader2, ChevronLeft, ChevronRight, Copy, Check, Send, Trash2, ChevronDown } from 'lucide-react';
import { api, Btn, cx, iconBtn } from '../Office/officeCommon';
import { useToast } from '../../context/ToastContext';

/**
 * Daily candidate update — what the team used to post in the WhatsApp group:
 *
 *     Sahil:   Lexi – 1 Interview
 *     Priti:   Kelechi – 1 Call
 *     Prospect – Daniel, Noah, Lexi
 *
 * Type the day's lines once; everyone in the department (and HR / Admin) reads them here, with totals.
 * Each department sees only its own lines.
 */
const input = 'h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c] text-[15px] text-slate-900 dark:text-white outline-none focus:border-[#2563c9] focus:ring-2 focus:ring-[#2563c9]/25';
const card = 'rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1e1c26]';
const nice = (s) => new Date(`${s}T00:00:00`).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
const short = (s) => new Date(`${s}T00:00:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
const shift = (s, n) => { const d = new Date(`${s}T00:00:00`); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const TONE = { INTERVIEW: 'bg-violet-100 text-violet-800 dark:bg-violet-900/50 dark:text-violet-200', SCREENING: 'bg-sky-100 text-sky-800 dark:bg-sky-900/50 dark:text-sky-200', CALL: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200', OFFER: 'bg-amber-100 text-amber-900 dark:bg-amber-900/50 dark:text-amber-100', REJECTION: 'bg-red-100 text-red-800 dark:bg-red-900/50 dark:text-red-200' };
const tone = (k) => TONE[k] || 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200';
let seq = 0;
const blank = (who) => ({ key: ++seq, for_user_id: who, candidate: '', kind: 'INTERVIEW', qty: 1, note: '' });

/** "1 Interview", "3 Screening", "Rejection" */
const itemText = (i, kinds) => (kinds.find((k) => k.key === i.kind)?.counted ? `${i.qty} ${i.kind_label}` : i.kind_label);

/** The day as plain text, in the old group-message style. */
const asText = (data) => {
  const out = [`Candidate update · ${nice(data.date)}`, ''];
  for (const p of data.people) {
    out.push(`${p.name}:`);
    for (const c of p.candidates) out.push(`${c.name} - ${c.items.map((i) => itemText(i, data.kinds) + (i.note ? ` (${i.note})` : '')).join(', ')}`);
    if (p.prospects.length) out.push(`Prospect - ${p.prospects.map((x) => x.candidate_name).join(', ')}`);
    for (const n of p.notes) out.push(n.note);
    out.push('');
  }
  const t = data.totals.filter((x) => x.total > 0).map((x) => `${x.total} ${x.total === 1 ? x.label : x.plural}`).join(' · ');
  if (t) out.push(`Total: ${t}`);
  return out.join('\n').trim();
};

/* ------------------------------------------------------------------ add lines */
function AddLines({ data, candidates, onSaved }) {
  const toast = useToast();
  const me = data.me.id;
  const [date, setDate] = useState(data.open_days.includes(data.date) ? data.date : data.today);
  const [rows, setRows] = useState(() => [blank(me)]);
  const [prospects, setProspects] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const many = data.colleagues.length > 1;
  const set = (key, patch) => setRows((a) => a.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const byName = useMemo(() => new Map(candidates.map((c) => [c.name.trim().toLowerCase(), c.id])), [candidates]);
  const counted = (k) => !!data.kinds.find((x) => x.key === k)?.counted;
  const lastWho = rows[rows.length - 1]?.for_user_id || me;

  const save = async () => {
    const lines = rows.filter((r) => r.candidate.trim()).map((r) => {
      const id = byName.get(r.candidate.trim().toLowerCase());
      return { for_user_id: r.for_user_id, candidate_id: id || undefined, candidate_name: id ? undefined : r.candidate.trim(), kind: r.kind, qty: r.qty, note: r.note };
    });
    prospects.split(/[,\n]/).map((s) => s.trim()).filter(Boolean).forEach((name) => lines.push({ for_user_id: lastWho, candidate_id: byName.get(name.toLowerCase()) || undefined, candidate_name: name, kind: 'PROSPECT' }));
    if (note.trim()) lines.push({ for_user_id: lastWho, kind: 'NOTE', note: note.trim() });
    if (!lines.length) { toast.error('Type a candidate’s name on at least one line'); return; }
    setBusy(true);
    const r = await api('saveCandidateUpdates', { date, rows: lines });
    setBusy(false);
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not save'); return; }
    toast.success(r.message || 'Saved');
    setRows([blank(lastWho)]); setProspects(''); setNote('');
    onSaved(date);
  };

  return (
    <section className={cx(card, 'mt-4 p-4 sm:p-5')} aria-labelledby="add-h">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="add-h" className="text-[18px] font-black text-slate-900 dark:text-white">Add update</h2>
        <span className="flex-1" />
        <label htmlFor="cu-day" className="text-[13px] font-bold text-slate-600 dark:text-slate-300">For</label>
        <select id="cu-day" className={input} value={date} onChange={(e) => setDate(e.target.value)}>
          {data.open_days.map((d, i) => <option key={d} value={d}>{i === 0 ? `Today · ${short(d)}` : short(d)}</option>)}
        </select>
      </div>
      <p className="mt-1 text-[14px] text-slate-600 dark:text-slate-400">One line per candidate and type, like “Lexi – 1 Interview”. Pick the name from the list if the candidate is in the Pipeline, or just type it.</p>

      <datalist id="cu-candidates">{candidates.map((c) => <option key={c.id} value={c.name}>{c.job_role || ''}</option>)}</datalist>
      <ul className="mt-3 space-y-2">
        {rows.map((r, i) => (
          <li key={r.key} className="flex flex-wrap items-center gap-2">
            {many && (
              <select aria-label={`Line ${i + 1}: who did it`} className={cx(input, 'w-full sm:w-40')} value={r.for_user_id} onChange={(e) => set(r.key, { for_user_id: Number(e.target.value) })}>
                {data.colleagues.map((p) => <option key={p.id} value={p.id}>{p.name}{p.id === me ? ' (me)' : ''}</option>)}
              </select>
            )}
            <input aria-label={`Line ${i + 1}: candidate`} list="cu-candidates" className={cx(input, 'flex-1 min-w-[150px]')} value={r.candidate} maxLength={200} placeholder="Candidate name" onChange={(e) => set(r.key, { candidate: e.target.value })} />
            <select aria-label={`Line ${i + 1}: type`} className={cx(input, 'w-[150px]')} value={r.kind} onChange={(e) => set(r.key, { kind: e.target.value })}>
              {data.kinds.filter((k) => !['PROSPECT', 'NOTE'].includes(k.key)).map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}
            </select>
            <input aria-label={`Line ${i + 1}: how many`} type="number" min="1" max="500" inputMode="numeric" className={cx(input, 'w-[72px] text-center', !counted(r.kind) && 'invisible')} value={r.qty} onChange={(e) => set(r.key, { qty: e.target.value })} tabIndex={counted(r.kind) ? 0 : -1} />
            <input aria-label={`Line ${i + 1}: note`} className={cx(input, 'flex-1 min-w-[150px]')} value={r.note} maxLength={2000} placeholder="Note (optional)" onChange={(e) => set(r.key, { note: e.target.value })}
              onKeyDown={(e) => { if (e.key === 'Enter' && i === rows.length - 1 && r.candidate.trim()) { e.preventDefault(); setRows((a) => [...a, blank(r.for_user_id)]); } }} />
            <button type="button" className={iconBtn} onClick={() => setRows((a) => (a.length > 1 ? a.filter((x) => x.key !== r.key) : [blank(me)]))} aria-label={`Remove line ${i + 1}`} title="Remove line"><X size={16} /></button>
          </li>
        ))}
      </ul>
      <Btn className="mt-2" onClick={() => setRows((a) => [...a, blank(lastWho)])}><Plus size={15} /> Add a line</Btn>

      <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label htmlFor="cu-prospects" className="block text-[13px] font-bold text-slate-700 dark:text-slate-300 mb-1">Prospects <span className="font-normal text-slate-500">(names with commas, optional)</span></label>
          <input id="cu-prospects" list="cu-candidates" className={cx(input, 'w-full')} value={prospects} onChange={(e) => setProspects(e.target.value)} placeholder="Daniel, Noah, Lexi" />
        </div>
        <div>
          <label htmlFor="cu-note" className="block text-[13px] font-bold text-slate-700 dark:text-slate-300 mb-1">Anything else <span className="font-normal text-slate-500">(optional)</span></label>
          <input id="cu-note" className={cx(input, 'w-full')} value={note} maxLength={2000} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Daniel got a rejection from Blackrock" />
        </div>
      </div>
      <Btn primary className="mt-4" onClick={save} disabled={busy}>{busy ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />} Save update</Btn>
    </section>
  );
}

/* ------------------------------------------------------------------ page */
export default function CandidateUpdates() {
  const toast = useToast();
  const [date, setDate] = useState('');
  const [who, setWho] = useState('');
  const [data, setData] = useState(null);
  const [candidates, setCandidates] = useState([]);
  const [copied, setCopied] = useState(false);
  const [showQuiet, setShowQuiet] = useState(false);

  const load = useCallback(async (d = date, w = who) => {
    const r = await api('getCandidateProgress', { date: d || undefined, for_user_id: w || undefined });
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not load the daily update'); return; }
    setData(r.data); setDate(r.data.date);
  }, [date, who, toast]);
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { api('searchProgressCandidates', {}).then((r) => { if (r?.error === 'False') setCandidates(r.data.candidates || []); }); }, []);

  const go = (d) => { setDate(d); load(d, who); };
  const remove = async (i) => {
    if (!window.confirm('Remove this line?')) return;
    const r = await api('deleteCandidateUpdate', { id: i.id });
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not remove'); return; }
    load();
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(asText(data)); setCopied(true); setTimeout(() => setCopied(false), 1500); }
    catch { toast.error('Could not copy'); }
  };
  const del = (i) => i.can_delete && <button type="button" onClick={() => remove(i)} aria-label={`Remove ${i.kind_label} for ${i.candidate_name || 'note'}`} title="Remove" className="ml-1 text-slate-400 hover:text-red-600 cursor-pointer align-middle"><Trash2 size={13} /></button>;

  if (!data) return <p className="text-sm text-slate-500 flex items-center gap-2"><Loader2 size={14} className="animate-spin" /> Loading…</p>;
  const today = data.today;
  const totals = data.totals.filter((t) => t.total > 0);

  return (
    <div className="w-full">
      <div className="flex flex-wrap items-center gap-3">
        <span className="w-11 h-11 rounded-xl bg-brand-800 text-white flex items-center justify-center shrink-0"><UserRoundCheck size={22} /></span>
        <div className="flex-1 min-w-[200px]">
          <h1 className="text-[26px] leading-tight font-black text-slate-900 dark:text-white">Candidate updates</h1>
          <p className="text-[14px] text-slate-600 dark:text-slate-400">{data.can_see_all ? 'Every department’s daily candidate update: interviews, calls, screenings and prospects.' : 'Your department’s daily candidate update: interviews, calls, screenings and prospects.'}</p>
        </div>
      </div>

      <AddLines key={data.me.id} data={data} candidates={candidates} onSaved={(d) => go(d)} />

      <div className={cx(card, 'mt-4 p-3 flex flex-wrap items-center gap-3')}>
        <div className="flex items-center gap-1">
          <button type="button" className={iconBtn} onClick={() => go(shift(date, -1))} aria-label="Previous day"><ChevronLeft size={18} /></button>
          <input type="date" aria-label="Day" className={input} value={date} max={today} onChange={(e) => e.target.value && go(e.target.value)} />
          <button type="button" className={iconBtn} onClick={() => go(shift(date, 1))} disabled={date >= today} aria-label="Next day"><ChevronRight size={18} /></button>
          {date !== today && <Btn className="ml-1" onClick={() => go(today)}>Today</Btn>}
        </div>
        <span className="flex-1" />
        {data.colleagues.length > 1 && (
          <>
            <label htmlFor="cu-who" className="text-[13px] font-bold text-slate-600 dark:text-slate-300">Show</label>
            <select id="cu-who" className={input} value={who} onChange={(e) => { setWho(e.target.value); load(date, e.target.value); }}>
              <option value="">Everyone</option>
              {data.colleagues.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </>
        )}
        <Btn onClick={copy} disabled={!data.people.length}>{copied ? <Check size={15} /> : <Copy size={15} />} {copied ? 'Copied' : 'Copy as text'}</Btn>
      </div>

      <h2 className="mt-5 mb-2 text-[15px] font-black text-slate-900 dark:text-white">{nice(date)}</h2>
      {totals.length > 0 && (
        <dl className="flex flex-wrap gap-2 mb-3">
          {totals.map((t) => (
            <div key={t.key} className={cx('rounded-lg px-3 py-1.5 flex items-baseline gap-1.5', tone(t.key))}>
              <dd className="text-[20px] font-black tabular-nums leading-none">{t.total}</dd>
              <dt className="text-[13px] font-bold">{t.total === 1 ? t.label : t.plural}</dt>
            </div>
          ))}
        </dl>
      )}

      {!data.people.length && <p className={cx(card, 'p-4 text-[15px] text-slate-600 dark:text-slate-300')}>No update for this day yet.</p>}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        {data.people.map((p) => (
          <article key={p.user_id} className={cx(card, 'p-4')}>
            <h3 className="text-[17px] font-black text-slate-900 dark:text-white">{p.name}</h3>
            <ul className="mt-2 space-y-1.5">
              {p.candidates.map((c) => (
                <li key={c.key} className="text-[15px] text-slate-800 dark:text-slate-200">
                  <span className="font-bold">{c.name}</span>{' – '}
                  {c.items.map((i) => (
                    <span key={i.id} className="inline-block mr-1.5 mb-0.5">
                      <span className={cx('text-[13px] font-bold px-1.5 py-0.5 rounded', tone(i.kind))}>{itemText(i, data.kinds)}</span>
                      {i.note && <span className="text-[14px] text-slate-600 dark:text-slate-400"> {i.note}</span>}
                      {i.posted_by && <span className="text-[12px] text-slate-500"> · by {i.posted_by}</span>}
                      {del(i)}
                    </span>
                  ))}
                </li>
              ))}
              {p.prospects.length > 0 && (
                <li className="text-[15px] text-slate-800 dark:text-slate-200">
                  <span className="font-bold">Prospect</span>{' – '}
                  {p.prospects.map((x, n) => <span key={x.id}>{x.candidate_name}{del(x)}{n < p.prospects.length - 1 ? ', ' : ''}</span>)}
                </li>
              )}
              {p.notes.map((n) => <li key={n.id} className="text-[15px] text-slate-700 dark:text-slate-300 italic">{n.note}{del(n)}</li>)}
            </ul>
          </article>
        ))}
      </div>

      {data.pipeline.length > 0 && (
        <section className="mt-5">
          <h2 className="text-[15px] font-black text-slate-900 dark:text-white mb-2">Recorded by the Pipeline this day</h2>
          <ul className={cx(card, 'divide-y divide-slate-100 dark:divide-slate-800')}>
            {data.pipeline.map((e) => (
              <li key={e.id} className="px-4 py-2 text-[14px] text-slate-700 dark:text-slate-300"><b className="text-slate-900 dark:text-white">{e.candidate_name}</b> · {e.label}{e.note ? ` · ${e.note}` : ''}{e.user_name ? ` · ${e.user_name}` : ''}</li>
            ))}
          </ul>
        </section>
      )}

      {data.can_see_all && data.quiet.length > 0 && (
        <section className="mt-5">
          <button type="button" onClick={() => setShowQuiet((v) => !v)} aria-expanded={showQuiet} className="flex items-center gap-1.5 text-[15px] font-black text-slate-900 dark:text-white cursor-pointer">
            <ChevronDown size={16} className={cx('transition-transform', !showQuiet && '-rotate-90')} /> Pipeline candidates with no update this day ({data.quiet.length})
          </button>
          {showQuiet && (
            <ul className={cx(card, 'mt-2 divide-y divide-slate-100 dark:divide-slate-800')}>
              {data.quiet.map((c) => (
                <li key={c.id} className="px-4 py-2 flex flex-wrap items-center gap-x-3 text-[14px]">
                  <b className="text-slate-900 dark:text-white">{c.name}</b>
                  <span className="text-slate-600 dark:text-slate-400">{[c.job_role, c.stage, c.recruiter_name && `Recruiter: ${c.recruiter_name}`].filter(Boolean).join(' · ')}</span>
                  <span className="ml-auto text-slate-500">{c.last_update ? `Last update ${short(c.last_update)}` : 'No update yet'}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
