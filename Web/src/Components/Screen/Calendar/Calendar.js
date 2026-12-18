import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, Plus, PartyPopper, Plane, Loader2, Trash2, Search, Users, User, Pencil } from 'lucide-react';
import { api, Modal, Btn, cx, iconBtn, myId } from '../Office/officeCommon';
import { useToast } from '../../context/ToastContext';

/**
 * Calendar.
 *   Admin, HR and Managers: add holidays (for everyone or chosen people) and leave (for chosen people) by hand.
 *   Admin, HR, Managers: open any person's month — days worked, holidays, leave, absent.
 *   Everyone else: their own month.
 */
const pad = (n) => String(n).padStart(2, '0');
const iso = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
const todayIso = () => { const t = new Date(); return iso(t.getFullYear(), t.getMonth() + 1, t.getDate()); };
const nice = (s) => new Date(`${s}T00:00:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
const range = (e) => (e.date_from === e.date_to ? nice(e.date_from) : `${nice(e.date_from)} – ${nice(e.date_to)}`);
const WEEK = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const input = 'w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c] text-[15px] text-slate-900 dark:text-white outline-none focus:border-[#2563c9] focus:ring-2 focus:ring-[#2563c9]/25';
const label = 'block text-[13px] font-bold text-slate-700 dark:text-slate-300 mb-1';
const card = 'rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1e1c26]';

// Colour is never the only signal: every day also carries a word
const KIND = {
  WORKED: { word: 'Worked', cell: 'bg-emerald-50 dark:bg-emerald-950/40', chip: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-200', dot: 'bg-emerald-500' },
  HOLIDAY: { word: 'Holiday', cell: 'bg-violet-50 dark:bg-violet-950/40', chip: 'bg-violet-100 text-violet-800 dark:bg-violet-900/60 dark:text-violet-200', dot: 'bg-violet-500' },
  LEAVE: { word: 'Leave', cell: 'bg-amber-50 dark:bg-amber-950/40', chip: 'bg-amber-100 text-amber-900 dark:bg-amber-900/60 dark:text-amber-100', dot: 'bg-amber-500' },
  ABSENT: { word: 'Absent', cell: 'bg-red-50 dark:bg-red-950/40', chip: 'bg-red-100 text-red-800 dark:bg-red-900/60 dark:text-red-200', dot: 'bg-red-500' },
  NONE: { word: '', cell: '', chip: '', dot: 'bg-slate-300' },
};

/* ------------------------------------------------------------------ add / edit */
function EntryModal({ init, people, leaveTypes, onClose, onSaved }) {
  const toast = useToast();
  const [kind, setKind] = useState(init.kind || 'HOLIDAY');
  const [from, setFrom] = useState(init.date_from || todayIso());
  const [to, setTo] = useState(init.date_to || init.date_from || todayIso());
  const [title, setTitle] = useState(init.title || '');
  const [leaveType, setLeaveType] = useState(init.leave_type || leaveTypes[0] || 'Casual');
  const [note, setNote] = useState(init.note || '');
  const [all, setAll] = useState(init.id ? !!init.applies_all : init.kind !== 'LEAVE' && !(init.user_ids || []).length);
  const [picked, setPicked] = useState(() => new Set(init.user_ids || (init.users || []).map((u) => u.id)));
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const isLeave = kind === 'LEAVE';
  const everyone = !isLeave && all;
  const shown = useMemo(() => { const s = q.trim().toLowerCase(); return s ? people.filter((p) => `${p.name} ${p.department}`.toLowerCase().includes(s)) : people; }, [people, q]);
  const toggle = (id) => setPicked((old) => { const n = new Set(old); n.has(id) ? n.delete(id) : n.add(id); return n; });

  const save = async () => {
    if (!isLeave && !title.trim()) { toast.error('Give the holiday a name, for example Diwali'); return; }
    if (to < from) { toast.error('The last day can’t be before the first day'); return; }
    if (!everyone && !picked.size) { toast.error(isLeave ? 'Choose who is on leave' : 'Choose the people, or pick Everyone'); return; }
    setBusy(true);
    const r = await api('saveCalendarEntry', { id: init.id, kind, date_from: from, date_to: to, title: isLeave ? '' : title, leave_type: leaveType, note, applies_all: everyone, user_ids: everyone ? [] : [...picked] });
    setBusy(false);
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not save'); return; }
    toast.success(r.message || 'Saved');
    onSaved();
  };
  const remove = async () => {
    if (!window.confirm('Remove this from the calendar?')) return;
    const r = await api('deleteCalendarEntry', { id: init.id });
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not remove'); return; }
    onSaved();
  };

  return (
    <Modal wide title={init.id ? (isLeave ? 'Edit leave' : 'Edit holiday') : (isLeave ? 'Add leave' : 'Add holiday')} onClose={onClose}
      footer={<>
        {init.id && <Btn danger onClick={remove} className="mr-auto"><Trash2 size={15} /> Remove</Btn>}
        <Btn onClick={onClose}>Cancel</Btn>
        <Btn primary onClick={save} disabled={busy}>{busy && <Loader2 size={15} className="animate-spin" />} Save</Btn>
      </>}>
      {!init.id && (
        <div className="grid grid-cols-2 gap-2 mb-4" role="radiogroup" aria-label="What to add">
          {[['HOLIDAY', 'Holiday', PartyPopper, 'A day off, for everyone or some people'], ['LEAVE', 'Leave', Plane, 'Time off for one person or a few']].map(([k, t, Icon, sub]) => (
            <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => setKind(k)}
              className={cx('p-3 rounded-xl border-2 text-left cursor-pointer', kind === k ? 'border-brand-800 bg-brand-800/5 dark:border-brand-300 dark:bg-white/5' : 'border-slate-200 dark:border-slate-700 hover:border-slate-400')}>
              <span className="flex items-center gap-2 text-[15px] font-black text-slate-900 dark:text-white"><Icon size={17} /> {t}</span>
              <span className="block text-[13px] text-slate-500 mt-0.5">{sub}</span>
            </button>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className={label} htmlFor="ce-from">First day</label>
          <input id="ce-from" type="date" className={input} value={from} onChange={(e) => { setFrom(e.target.value); if (to < e.target.value) setTo(e.target.value); }} />
        </div>
        <div>
          <label className={label} htmlFor="ce-to">Last day <span className="font-normal text-slate-500">(same day for one day)</span></label>
          <input id="ce-to" type="date" className={input} value={to} min={from} onChange={(e) => setTo(e.target.value)} />
        </div>
      </div>

      {isLeave ? (
        <div className="mt-3">
          <label className={label} htmlFor="ce-type">Type of leave</label>
          <select id="ce-type" className={input} value={leaveType} onChange={(e) => setLeaveType(e.target.value)}>
            {leaveTypes.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </div>
      ) : (
        <div className="mt-3">
          <label className={label} htmlFor="ce-title">Holiday name</label>
          <input id="ce-title" className={input} value={title} maxLength={150} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Diwali, Thanksgiving, Company day off" />
        </div>
      )}
      <div className="mt-3">
        <label className={label} htmlFor="ce-note">Note <span className="font-normal text-slate-500">(optional)</span></label>
        <input id="ce-note" className={input} value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} placeholder={isLeave ? 'e.g. approved by phone' : ''} />
      </div>

      <fieldset className="mt-4">
        <legend className={label}>{isLeave ? 'Who is on leave?' : 'Who gets this holiday?'}</legend>
        {!isLeave && (
          <div className="flex gap-2 mb-2">
            <button type="button" aria-pressed={all} onClick={() => setAll(true)} className={cx('h-9 px-3 rounded-lg border text-[14px] font-bold inline-flex items-center gap-1.5 cursor-pointer', all ? 'bg-brand-800 border-brand-800 text-white' : 'border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200')}><Users size={15} /> Everyone</button>
            <button type="button" aria-pressed={!all} onClick={() => setAll(false)} className={cx('h-9 px-3 rounded-lg border text-[14px] font-bold inline-flex items-center gap-1.5 cursor-pointer', !all ? 'bg-brand-800 border-brand-800 text-white' : 'border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200')}><User size={15} /> Chosen people</button>
          </div>
        )}
        {!everyone && (
          <div className="rounded-lg border border-slate-200 dark:border-slate-700">
            <div className="flex items-center gap-2 px-3 h-10 border-b border-slate-200 dark:border-slate-700">
              <Search size={15} className="text-slate-400" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search people" aria-label="Search people" className="flex-1 bg-transparent outline-none text-[14px] text-slate-900 dark:text-white" />
              <span className="text-[13px] font-bold text-slate-500">{picked.size} chosen</span>
            </div>
            <ul className="max-h-48 overflow-y-auto py-1">
              {shown.map((p) => (
                <li key={p.id}>
                  <label className="flex items-center gap-2.5 px-3 py-1.5 text-[15px] text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer">
                    <input type="checkbox" className="w-4 h-4" checked={picked.has(p.id)} onChange={() => toggle(p.id)} />
                    <span className="flex-1 truncate">{p.name}</span>
                    {p.department && <span className="text-[13px] text-slate-500 truncate">{p.department}</span>}
                  </label>
                </li>
              ))}
              {!shown.length && <li className="px-3 py-2 text-[14px] text-slate-500">No one matches.</li>}
            </ul>
          </div>
        )}
      </fieldset>
    </Modal>
  );
}

/* ------------------------------------------------------------------ page */
export default function CalendarPage() {
  const toast = useToast();
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [people, setPeople] = useState([]);
  const [leaveTypes, setLeaveTypes] = useState(['Casual', 'Sick', 'Paid', 'Unpaid', 'Half day', 'Other']);
  const [canPick, setCanPick] = useState(false);
  const [who, setWho] = useState(String(myId()));   // a person's id, or 'ALL' (every holiday and leave)
  const [data, setData] = useState(null);
  const [edit, setEdit] = useState(null);

  useEffect(() => {
    api('getCalendarPeople').then((r) => {
      if (r?.error !== 'False') return;
      setPeople(r.data.people || []);
      setCanPick((r.data.people || []).length > 1);
      if (r.data.leave_types) setLeaveTypes(r.data.leave_types);
    });
  }, []);

  const load = useCallback(async () => {
    const r = await api('getCalendar', { year, month, user_id: who === 'ALL' ? '' : who });
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not load the calendar'); return; }
    setData(r.data);
  }, [year, month, who, toast]);
  useEffect(() => { load(); }, [load]);

  const step = (d) => { const t = new Date(year, month - 1 + d, 1); setYear(t.getFullYear()); setMonth(t.getMonth() + 1); };
  const canEdit = !!data?.can_edit;
  const all = who === 'ALL';
  const today = todayIso();
  const monthName = new Date(year, month - 1, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });

  // Grid cells: blanks before the 1st, then each day
  const cells = useMemo(() => {
    const first = new Date(year, month - 1, 1).getDay();
    const last = new Date(year, month, 0).getDate();
    const out = Array.from({ length: first }, () => null);
    for (let d = 1; d <= last; d++) {
      const date = iso(year, month, d);
      const day = data?.days?.find((x) => x.date === date) || null;
      const entries = (data?.entries || []).filter((e) => e.date_from <= date && e.date_to >= date);
      out.push({ d, date, day, entries });
    }
    return out;
  }, [year, month, data]);

  const add = (kind, date) => setEdit({ kind, date_from: date || (today.startsWith(`${year}-${pad(month)}`) ? today : iso(year, month, 1)), user_ids: !all && kind === 'LEAVE' ? [Number(who)] : [] });
  const s = data?.summary;

  return (
    <div className="w-full">
      {/* one compact bar: title, person, month, the month's counts, and the buttons */}
      <div className={cx(card, 'p-2.5 flex flex-wrap items-center gap-2')}>
        <span className="hidden sm:flex w-9 h-9 rounded-lg bg-brand-800 text-white items-center justify-center shrink-0"><CalendarDays size={18} /></span>
        <h1 className="hidden sm:block text-[19px] font-black text-slate-900 dark:text-white mr-1">Calendar</h1>
        {canPick && (
          <>
            <label htmlFor="cal-who" className="sr-only">Show</label>
            <select id="cal-who" className={cx(input.replace(/\bw-full\b/, '').replace(/\bh-10\b/, ''), 'h-9 text-[14px] w-56 max-w-full')} value={who} onChange={(e) => { setData(null); setWho(e.target.value); }}>
              <option value="ALL">All holidays and leave</option>
              {people.map((p) => <option key={p.id} value={p.id}>{p.name}{p.id === myId() ? ' (you)' : ''}</option>)}
            </select>
          </>
        )}
        <div className="flex items-center w-full sm:w-auto">
          <button type="button" className={iconBtn} onClick={() => step(-1)} aria-label="Previous month"><ChevronLeft size={18} /></button>
          <span className="flex-1 sm:flex-none min-w-[130px] text-center text-[15px] font-black text-slate-900 dark:text-white" aria-live="polite">{monthName}</span>
          <button type="button" className={iconBtn} onClick={() => step(1)} aria-label="Next month"><ChevronRight size={18} /></button>
          <button type="button" onClick={() => { setYear(now.getFullYear()); setMonth(now.getMonth() + 1); }} className="ml-1 h-8 px-2.5 rounded-lg border border-slate-300 dark:border-slate-600 text-[13px] font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer">Today</button>
        </div>
        {s && (
          <dl className="flex flex-wrap items-center gap-1.5">
            {[['WORKED', 'worked', s.worked, s.late || s.half ? `${s.late} late, ${s.half} half day` : ''], ['HOLIDAY', 'holiday', s.holiday, ''], ['LEAVE', 'leave', s.leave, ''], ['ABSENT', 'absent', s.absent, '']].map(([k, t, n, sub]) => (
              <div key={k} title={sub || undefined} className="h-8 px-2.5 rounded-full bg-slate-100 dark:bg-white/10 flex items-center gap-1.5 text-[13px]">
                <span className={cx('w-2 h-2 rounded-full', KIND[k].dot)} aria-hidden="true" />
                <dd className="font-black text-slate-900 dark:text-white tabular-nums">{n}</dd>
                <dt className="text-slate-600 dark:text-slate-300">{t}</dt>
              </div>
            ))}
          </dl>
        )}
        <span className="flex-1" />
        {canEdit && <>
          <Btn onClick={() => add('LEAVE')}><Plane size={15} /> Add leave</Btn>
          <Btn primary onClick={() => add('HOLIDAY')}><Plus size={15} /> Add holiday</Btn>
        </>}
      </div>

      <div className="mt-3 flex flex-col xl:flex-row gap-3 items-start">
        {/* the month */}
        <div className={cx(card, 'flex-1 min-w-0 w-full overflow-hidden')}>
          {!data ? <p className="p-6 text-sm text-slate-500 flex items-center gap-2"><Loader2 size={14} className="animate-spin" /> Loading…</p> : (
            <div className="overflow-x-auto">
              <div className="md:min-w-[560px]">
                <div className="grid grid-cols-7 border-b border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-white/5">
                  {WEEK.map((w) => <div key={w} className="px-0.5 sm:px-2 py-1 text-center sm:text-left text-[10.5px] sm:text-[11px] font-black uppercase tracking-wide text-slate-500">{w}</div>)}
                </div>
                <div className="grid grid-cols-7">
                  {cells.map((c, i) => {
                    if (!c) return <div key={`b${i}`} className="min-h-[52px] sm:min-h-[64px] border-b border-r border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-black/10" />;
                    const kind = all ? (c.entries.some((e) => e.kind === 'HOLIDAY') ? 'HOLIDAY' : c.entries.length ? 'LEAVE' : 'NONE') : (c.day?.kind || 'NONE');
                    const k = KIND[kind];
                    const a = c.day?.attendance;
                    return (
                      <div key={c.date} className={cx('group min-h-[52px] sm:min-h-[64px] p-0.5 sm:p-1 border-b border-r border-slate-100 dark:border-slate-800 flex flex-col gap-0.5', k.cell)}>
                        <div className="flex items-center justify-center sm:justify-start gap-1">
                          <span className={cx('w-6 h-6 rounded-full flex items-center justify-center text-[12.5px] font-bold', c.date === today ? 'bg-brand-800 text-white' : 'text-slate-800 dark:text-slate-200')} aria-label={c.date === today ? `${nice(c.date)}, today` : nice(c.date)}>{c.d}</span>
                          {!all && k.word && <span className={cx('hidden sm:inline text-[10.5px] font-black px-1 py-px rounded', k.chip)}>{a?.status && kind === 'WORKED' && a.status !== 'Present' ? a.status : k.word}</span>}
                          {canEdit && <button type="button" onClick={() => add('HOLIDAY', c.date)} className="ml-auto w-5 h-5 rounded flex items-center justify-center text-slate-400 opacity-0 group-hover:opacity-100 focus:opacity-100 hover:text-slate-900 hover:bg-black/5 dark:hover:text-white dark:hover:bg-white/10 cursor-pointer" aria-label={`Add a holiday or leave on ${nice(c.date)}`} title="Add here"><Plus size={13} /></button>}
                        </div>
                        {!all && kind === 'WORKED' && a && <span className="hidden sm:block text-[11px] text-slate-600 dark:text-slate-300 truncate">{[a.punch_in, a.punch_out].filter(Boolean).join(' – ')}{a.hours && !/^0?0:00/.test(a.hours) ? ` · ${a.hours}` : ''}</span>}
                        {c.entries.map((e) => {
                          const text = e.kind === 'LEAVE' ? `${e.leave_type || 'Leave'}${all && e.users?.length ? `: ${e.users.map((u) => u.name).join(', ')}` : ''}` : e.title;
                          const cls = cx('block w-full text-left text-[9.5px] sm:text-[11px] font-bold px-0.5 sm:px-1 py-px rounded truncate', KIND[e.kind].chip);
                          return canEdit
                            ? <button key={e.id} type="button" onClick={() => setEdit(e)} title={`${text} — click to change`} className={cx(cls, 'cursor-pointer hover:ring-2 hover:ring-black/20 dark:hover:ring-white/30')}>{text}</button>
                            : <span key={e.id} title={text} className={cls}>{text}</span>;
                        })}
                        {!all && !c.entries.length && c.day?.holiday && <span className={cx('text-[9.5px] sm:text-[11px] font-bold px-0.5 sm:px-1 py-px rounded truncate', KIND.HOLIDAY.chip)}>{c.day.holiday.title}</span>}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* this month's holidays and leave, beside the month on wide screens */}
        {data && (
          <section className={cx(card, 'w-full xl:w-80 shrink-0')}>
            <h2 className="px-3 py-2 text-[13px] font-black text-slate-900 dark:text-white border-b border-slate-100 dark:border-slate-800">Holidays and leave · {monthName}</h2>
            {!data.entries.length
              ? <p className="px-3 py-3 text-[13px] text-slate-500">Nothing this month{canEdit ? '. Use “Add holiday” or “Add leave”.' : '.'}</p>
              : (
                <ul className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[520px] overflow-y-auto">
                  {data.entries.map((e) => (
                    <li key={e.id} className="flex items-center gap-2 px-3 py-2">
                      <span className={cx('w-1.5 self-stretch rounded-full', KIND[e.kind].dot)} aria-hidden="true" />
                      <span className="min-w-0 flex-1">
                        <span className="block text-[13.5px] font-bold text-slate-900 dark:text-white truncate">{e.kind === 'LEAVE' ? `${e.leave_type || 'Leave'} leave` : e.title}</span>
                        <span className="block text-[12px] text-slate-500 truncate">
                          {range(e)}
                          {canEdit ? ` · ${e.applies_all ? 'Everyone' : (e.users || []).map((u) => u.name).join(', ') || 'Chosen people'}` : ''}
                          {e.note ? ` · ${e.note}` : ''}
                        </span>
                      </span>
                      {canEdit && <button type="button" className={iconBtn} onClick={() => setEdit(e)} aria-label={`Change ${e.title}`} title="Change"><Pencil size={14} /></button>}
                    </li>
                  ))}
                </ul>
              )}
          </section>
        )}
      </div>

      {edit && <EntryModal init={edit} people={people} leaveTypes={leaveTypes} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); load(); }} />}
    </div>
  );
}
