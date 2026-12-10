import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Clock, Plus, Pencil, Trash2, Users as UsersIcon, X, Loader2, Search, RefreshCw, Coffee, Zap, Eye } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import Backend from '../../Backend/Backend';
import { getCurrentUserType, roleLabel, teamLabel } from '../../Utils/roles';
import { api } from '../Office/officeCommon';

/*
 * Shifts: Admin and HR set up named shifts (start, end, breaks, power hours) and assign people to them.
 * Power hours are quiet, fast-work times: when one starts, the app fills the screen with a popup (PowerHourPopup).
 * Admin and Managers choose which groups (HR, Recruiters, Sales) get that popup.
 * The "My day" card and the attendance hour totals then follow each person's shift.
 * The server checks every permission; this screen only hides what can't be used.
 */

const toMins = (t) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(t || ''));
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};
const span = (a, b) => {
  const x = toMins(a); const y = toMins(b);
  if (x == null || y == null) return 0;
  return ((y - x) % 1440 + 1440) % 1440;
};
const fmt12 = (t) => {
  const v = toMins(t);
  if (v == null) return t || '';
  const h = Math.floor(v / 60); const m = v % 60;
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};
const fmtDur = (mins) => {
  const m = Math.max(0, Math.round(mins));
  const h = Math.floor(m / 60);
  return h ? `${h}h ${String(m % 60).padStart(2, '0')}m` : `${m}m`;
};
const targets = (s) => {
  const gross = span(s.start_time, s.end_time);
  const brk = (s.breaks || []).reduce((t, b) => t + span(b.start, b.end), 0);
  return { gross, brk, net: Math.max(0, gross - brk) };
};
/** The auto close time is after the shift's end and before its next start. */
const autoCloseOk = (s) => {
  const a = toMins(s.auto_close); const st = toMins(s.start_time); const en = toMins(s.end_time);
  if (a == null || st == null || en == null) return false;
  const wrap = (x, y) => ((y - x) % 1440 + 1440) % 1440;
  return wrap(st, a) >= wrap(st, en) && wrap(st, a) > 0;
};
const crossesMidnight = (s) => toMins(s.end_time) != null && toMins(s.end_time) <= toMins(s.start_time);

const inputCls = 'w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-900 dark:text-white focus:outline-hidden focus:ring-1 focus:ring-purple-500';
const btnPrimary = 'flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs shadow-md transition-all cursor-pointer disabled:opacity-50';
// Shift editor: each part of the form is its own card with an icon heading
const sectionCls = 'p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900';
const sectionHead = 'flex items-center gap-2 text-[13px] font-bold text-slate-900 dark:text-white';
const sectionIcon = 'w-6 h-6 rounded-lg flex items-center justify-center shrink-0';
const fieldLabel = 'font-semibold text-slate-600 dark:text-slate-300';
const countPill = 'px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[10px] font-bold text-slate-500 dark:text-slate-400';
const addBtn = 'flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 font-bold hover:bg-purple-100 dark:hover:bg-purple-950/70 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed';
const trashBtn = 'p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer';
const btnGhost = 'flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 font-bold text-xs hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50';

function Modal({ title, onClose, children, footer, wide }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50" onMouseDown={onClose}>
      <div className={`w-full ${wide ? 'max-w-2xl' : 'max-w-lg'} max-h-[90vh] flex flex-col bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xl`} onMouseDown={(e) => e.stopPropagation()} role="dialog" aria-label={title}>
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 dark:border-slate-800">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">{title}</h2>
          <button type="button" onClick={onClose} className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer" aria-label="Close"><X size={16} /></button>
        </div>
        <div className={`p-4 overflow-y-auto flex-1 ${wide ? 'bg-slate-50 dark:bg-slate-950/40' : ''}`}>{children}</div>
        {footer && <div className="flex justify-end gap-2 px-4 py-3 border-t border-slate-100 dark:border-slate-800">{footer}</div>}
      </div>
    </div>
  );
}

const blankShift = () => ({ name: '', start_time: '09:00', end_time: '18:00', grace_mins: 5, breaks: [{ name: 'Lunch break', start: '13:00', end: '13:45' }], power_hours: [] });
const POWER_TITLE = 'Power hour has started';
const POWER_MESSAGE = 'Stay quiet and work fast.';
const POWER_END_TITLE = 'Power hour is over';
const POWER_END_MESSAGE = 'Good work. Back to normal pace.';
/** Tells the popup (PowerHourPopup) that power hours or the switches changed, so it reads them again. */
const powerHoursChanged = () => window.dispatchEvent(new Event('gbt_power_hours_changed'));
const previewPowerHour = (p, ended = false) => window.dispatchEvent(new CustomEvent('gbt_power_hour_preview', { detail: { start: p.start, end: p.end, ended, title: (p.title || '').trim() || POWER_TITLE, message: (p.message || '').trim() || POWER_MESSAGE, end_title: (p.end_title || '').trim() || POWER_END_TITLE, end_message: (p.end_message || '').trim() || POWER_END_MESSAGE } }));

function ShiftEditor({ initial, isDefault = false, maxBreaks, maxPowerHours = 6, onClose, onSaved }) {
  const toast = useToast();
  const [form, setForm] = useState(() => ({ ...blankShift(), ...(initial || {}), breaks: (initial?.breaks || blankShift().breaks).map((b) => ({ ...b })), power_hours: (initial?.power_hours || []).map((p) => ({ end_title: POWER_END_TITLE, end_message: POWER_END_MESSAGE, ...p })) }));
  const [saving, setSaving] = useState(false);
  const t = targets(form);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const setPower = (i, k, v) => setForm((f) => ({ ...f, power_hours: f.power_hours.map((p, j) => (j === i ? { ...p, [k]: v } : p)) }));
  const setBreak = (i, k, v) => setForm((f) => ({ ...f, breaks: f.breaks.map((b, j) => (j === i ? { ...b, [k]: v } : b)) }));

  const save = async () => {
    if (!form.name.trim()) { toast.warning('Give the shift a name.'); return; }
    if (form.power_hours.some((p) => !p.start || !p.end)) { toast.warning('Set a start and an end time for each power hour.'); return; }
    if (form.auto_close && !autoCloseOk(form)) { toast.warning(`Auto close must be after the shift ends (${fmt12(form.end_time)}) and before it starts again.`); return; }
    setSaving(true);
    try {
      const backend = await new Backend().init();
      const body = { name: form.name, start_time: form.start_time, end_time: form.end_time, grace_mins: Number(form.grace_mins), breaks: form.breaks, power_hours: form.power_hours, auto_close: form.auto_close || '' };
      const res = isDefault
        ? await backend.saveDefaultShift(body)
        : await backend.saveShift({ ...(initial?.id ? { id: initial.id } : {}), ...body });
      if (res?.error === 'False') {
        toast.success(isDefault ? 'Default shift updated' : initial?.id ? 'Shift updated' : 'Shift created');
        powerHoursChanged();
        onSaved(res.data);
      } else {
        toast.error(res?.message || 'Could not save the shift.');
      }
    } finally {
      setSaving(false);
    }
  };

  const resetDefault = async () => {
    setSaving(true);
    try {
      const backend = await new Backend().init();
      const res = await backend.saveDefaultShift({ reset: true });
      if (res?.error === 'False') { toast.success('Default shift reset to 6:30 PM – 3:30 AM'); onSaved(res.data); }
      else toast.error(res?.message || 'Could not reset the default shift.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      wide
      title={isDefault ? 'Edit default shift' : initial?.id ? `Edit ${initial.name}` : 'New shift'}
      onClose={onClose}
      footer={<>
        {isDefault && initial?.customized && (
          <button type="button" className={`${btnGhost} mr-auto`} onClick={resetDefault} disabled={saving}>Reset to original</button>
        )}
        <button type="button" className={btnGhost} onClick={onClose}>Cancel</button>
        <button type="button" className={btnPrimary} onClick={save} disabled={saving}>
          {saving && <Loader2 size={14} className="animate-spin" />} {initial?.id || isDefault ? 'Save changes' : 'Create shift'}
        </button>
      </>}
    >
      <div className="space-y-3 text-xs">
        {/* The day at a glance: totals and a bar with the breaks (amber) and power hours (purple) */}
        <div className="p-3 rounded-xl bg-gradient-to-br from-brand-800 to-[#5b2a86] text-white">
          <div className="grid grid-cols-3 gap-2 text-center">
            {[['Shift length', fmtDur(t.gross)], ['Breaks', fmtDur(t.brk)], ['Work target', fmtDur(t.net)]].map(([label, value]) => (
              <div key={label} className="py-1.5 rounded-lg bg-white/10">
                <div className="text-[10px] uppercase tracking-wider text-white/65 font-bold">{label}</div>
                <div className="text-sm font-black">{value}</div>
              </div>
            ))}
          </div>
          <div className="relative mt-3 h-2.5 rounded-full bg-white/15 overflow-hidden" aria-hidden="true">
            {t.gross > 0 && form.power_hours.map((p, i) => (toMins(p.start) != null && toMins(p.end) != null ? (
              <span key={`p${i}`} className="absolute inset-y-0 bg-[#c4b5fd]" style={{ left: `${(span(form.start_time, p.start) / t.gross) * 100}%`, width: `${Math.max(1, (span(p.start, p.end) / t.gross) * 100)}%` }} />
            ) : null))}
            {t.gross > 0 && form.breaks.map((b, i) => (toMins(b.start) != null && toMins(b.end) != null ? (
              <span key={`b${i}`} className="absolute inset-y-0 bg-[#f4c145]" style={{ left: `${(span(form.start_time, b.start) / t.gross) * 100}%`, width: `${Math.max(1, (span(b.start, b.end) / t.gross) * 100)}%` }} />
            ) : null))}
          </div>
          <div className="mt-1.5 flex items-center justify-between text-[10px] text-white/70 font-semibold">
            <span>{fmt12(form.start_time)}</span>
            <span className="flex items-center gap-3">
              <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-[#f4c145]" /> Break</span>
              <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-[#c4b5fd]" /> Power hour</span>
            </span>
            <span>{fmt12(form.end_time)}{crossesMidnight(form) ? ' (next day)' : ''}</span>
          </div>
        </div>

        {isDefault && (
          <p className="p-2.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/30 text-indigo-700 dark:text-indigo-300 text-[11px]">
            Everyone with no shift follows this plan on their My day card and in their attendance hours.
          </p>
        )}

        <section className={sectionCls}>
          <h3 className={sectionHead}><span className={`${sectionIcon} bg-purple-100 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300`}><Clock size={14} /></span> Shift times</h3>
          <label className="block mt-2.5">
            <span className={fieldLabel}>Shift name</span>
            <input className={`${inputCls} mt-1`} value={form.name} maxLength={80} placeholder="e.g. US night shift" onChange={(e) => set('name', e.target.value)} autoFocus />
          </label>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-2">
            <label className="block">
              <span className={fieldLabel}>Start</span>
              <input type="time" className={`${inputCls} mt-1`} value={form.start_time} onChange={(e) => set('start_time', e.target.value)} />
            </label>
            <label className="block">
              <span className={fieldLabel}>End</span>
              <input type="time" className={`${inputCls} mt-1`} value={form.end_time} onChange={(e) => set('end_time', e.target.value)} />
            </label>
            <label className="block">
              <span className={fieldLabel}>Late after (min)</span>
              <input type="number" min="0" max="120" className={`${inputCls} mt-1`} value={form.grace_mins} onChange={(e) => set('grace_mins', e.target.value)} />
            </label>
            <div>
              <label className="block" htmlFor="shift-auto-close">
                <span className={fieldLabel}>Auto close <span className="font-normal text-slate-400">(optional)</span></span>
              </label>
              <input id="shift-auto-close" type="time" className={`${inputCls} mt-1`} value={form.auto_close || ''} onChange={(e) => set('auto_close', e.target.value)} aria-describedby="shift-auto-close-help" />
            </div>
          </div>
          {crossesMidnight(form) && <p className="mt-2 text-[11px] text-indigo-600 dark:text-indigo-400">Overnight shift: ends the next morning at {fmt12(form.end_time)}.</p>}
          <p id="shift-auto-close-help" className={`mt-2 text-[11px] ${form.auto_close && !autoCloseOk(form) ? 'text-rose-600 dark:text-rose-400 font-semibold' : 'text-slate-400'}`}>
            {form.auto_close
              ? (autoCloseOk(form)
                ? `Auto close: anyone on this shift who has not pressed “End my day” by ${fmt12(form.auto_close)} is ended automatically. Their day is recorded as ending at ${fmt12(form.end_time)}, or at their last punch if that was later. `
                : `Auto close: pick a time after the shift ends (${fmt12(form.end_time)}) and before it starts again (${fmt12(form.start_time)}). `)
              : 'Auto close: set a time after the shift ends, for example 5:00 AM. Anyone who forgot to end their day is ended automatically at that time.'}
            {form.auto_close && <button type="button" onClick={() => set('auto_close', '')} className="text-purple-600 dark:text-purple-400 font-bold hover:underline cursor-pointer">Turn off</button>}
          </p>
        </section>

        <section className={sectionCls}>
          <div className="flex items-center justify-between gap-2">
            <h3 className={sectionHead}><span className={`${sectionIcon} bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300`}><Coffee size={14} /></span> Breaks <span className={countPill}>{form.breaks.length} of {maxBreaks}</span></h3>
            <button type="button" disabled={form.breaks.length >= maxBreaks}
              onClick={() => setForm((f) => ({ ...f, breaks: [...f.breaks, { name: `Break ${f.breaks.length + 1}`, start: '', end: '' }] }))}
              className={addBtn}>
              <Plus size={13} /> Add break
            </button>
          </div>
          {form.breaks.length === 0 && <p className="mt-2 text-slate-400">No breaks. Add one if this shift has planned breaks.</p>}
          <div className="mt-2 space-y-1.5">
            {form.breaks.map((b, i) => (
              <div key={i} className="flex flex-wrap sm:flex-nowrap items-center gap-1.5">
                <input className={`${inputCls} basis-full sm:basis-auto sm:flex-1`} value={b.name} maxLength={40} placeholder="Break name" aria-label={`Break ${i + 1} name`} onChange={(e) => setBreak(i, 'name', e.target.value)} />
                <input type="time" className={`${inputCls} flex-1 sm:flex-none sm:!w-28`} value={b.start} aria-label={`Break ${i + 1} start`} onChange={(e) => setBreak(i, 'start', e.target.value)} />
                <span className="text-slate-400">to</span>
                <input type="time" className={`${inputCls} flex-1 sm:flex-none sm:!w-28`} value={b.end} aria-label={`Break ${i + 1} end`} onChange={(e) => setBreak(i, 'end', e.target.value)} />
                <span className="hidden sm:block w-12 text-right text-[11px] text-slate-400">{b.start && b.end ? fmtDur(span(b.start, b.end)) : ''}</span>
                <button type="button" onClick={() => setForm((f) => ({ ...f, breaks: f.breaks.filter((_, j) => j !== i) }))}
                  className={trashBtn} aria-label={`Remove break ${i + 1}`}>
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
        </section>

        <section className={sectionCls}>
          <div className="flex items-center justify-between gap-2">
            <h3 className={sectionHead}><span className={`${sectionIcon} bg-purple-600 text-white`}><Zap size={14} fill="currentColor" /></span> Power hours <span className={countPill}>{form.power_hours.length} of {maxPowerHours}</span></h3>
            <button type="button" disabled={form.power_hours.length >= maxPowerHours}
              onClick={() => setForm((f) => ({ ...f, power_hours: [...f.power_hours, { start: '', end: '', title: POWER_TITLE, message: POWER_MESSAGE, end_title: POWER_END_TITLE, end_message: POWER_END_MESSAGE }] }))}
              className={addBtn}>
              <Plus size={13} /> Add power hour
            </button>
          </div>
          <p className="mt-1.5 text-[11px] text-slate-400">A quiet, fast-work time. Everyone on this shift gets a full-screen popup when it starts, and another when it ends.</p>
          <div className="mt-2 space-y-2">
            {form.power_hours.map((p, i) => (
              <div key={i} className="rounded-xl border border-purple-200 dark:border-purple-900/60 overflow-hidden">
                <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 px-2.5 py-2 bg-purple-50 dark:bg-purple-950/30">
                  <span className="flex items-center gap-1.5 font-bold text-purple-800 dark:text-purple-200 whitespace-nowrap basis-full sm:basis-auto sm:mr-auto">
                    <span className="w-5 h-5 rounded-full bg-purple-600 text-white text-[10px] flex items-center justify-center">{i + 1}</span>
                    Power hour {p.start && p.end ? <span className="font-semibold text-purple-500 dark:text-purple-400">· {fmtDur(span(p.start, p.end))}</span> : null}
                  </span>
                  <input type="time" className={`${inputCls} flex-1 sm:flex-none sm:!w-28 !bg-white dark:!bg-slate-900`} value={p.start} aria-label={`Power hour ${i + 1} start`} onChange={(e) => setPower(i, 'start', e.target.value)} />
                  <span className="text-slate-400">to</span>
                  <input type="time" className={`${inputCls} flex-1 sm:flex-none sm:!w-28 !bg-white dark:!bg-slate-900`} value={p.end} aria-label={`Power hour ${i + 1} end`} onChange={(e) => setPower(i, 'end', e.target.value)} />
                  <button type="button" onClick={() => setForm((f) => ({ ...f, power_hours: f.power_hours.filter((_, j) => j !== i) }))}
                    className={trashBtn} aria-label={`Remove power hour ${i + 1}`}>
                    <Trash2 size={14} />
                  </button>
                </div>
                <div className="p-2.5 grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {[
                    { head: 'When it starts', tk: 'title', mk: 'message', tph: POWER_TITLE, mph: POWER_MESSAGE, ended: false },
                    { head: 'When it ends', tk: 'end_title', mk: 'end_message', tph: POWER_END_TITLE, mph: POWER_END_MESSAGE, ended: true },
                  ].map((c) => (
                    <div key={c.tk} className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] uppercase tracking-wider font-bold text-slate-500 dark:text-slate-400">{c.head}</span>
                        <button type="button" onClick={() => previewPowerHour(p, c.ended)} aria-label={`Preview the ${c.ended ? 'end' : 'start'} popup for power hour ${i + 1}`}
                          className="flex items-center gap-1 px-2 py-1 rounded-md bg-brand-800 hover:bg-[#4b3199] text-white text-[11px] font-bold cursor-pointer">
                          <Eye size={12} /> Preview
                        </button>
                      </div>
                      <input className={inputCls} value={p[c.tk] || ''} maxLength={60} placeholder={`Title: ${c.tph}`} aria-label={`Power hour ${i + 1} ${c.ended ? 'end' : 'start'} popup title`} onChange={(e) => setPower(i, c.tk, e.target.value)} />
                      <input className={inputCls} value={p[c.mk] || ''} maxLength={200} placeholder={`Message: ${c.mph}`} aria-label={`Power hour ${i + 1} ${c.ended ? 'end' : 'start'} popup message`} onChange={(e) => setPower(i, c.mk, e.target.value)} />
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </Modal>
  );
}

function AssignModal({ shift, people, assignableTypes, onClose, onSaved }) {
  const toast = useToast();
  const candidates = useMemo(() => people.filter((p) => assignableTypes.includes(Number(p.type)) && Number(p.status) !== 0), [people, assignableTypes]);
  const initiallyOn = useMemo(() => new Set(candidates.filter((p) => Number(p.shift_id) === Number(shift.id)).map((p) => p.id)), [candidates, shift.id]);
  const [checked, setChecked] = useState(() => new Set(initiallyOn));
  const [q, setQ] = useState('');
  const [saving, setSaving] = useState(false);

  const shown = candidates.filter((p) => !q.trim() || `${p.name} ${p.username}`.toLowerCase().includes(q.trim().toLowerCase()));
  const toggle = (id) => setChecked((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const added = [...checked].filter((id) => !initiallyOn.has(id));
  const removed = [...initiallyOn].filter((id) => !checked.has(id));

  const save = async () => {
    setSaving(true);
    try {
      const backend = await new Backend().init();
      if (added.length) {
        const r = await backend.assignShift({ shift_id: shift.id, user_ids: added });
        if (r?.error !== 'False') { toast.error(r?.message || 'Could not assign the shift.'); return; }
      }
      if (removed.length) {
        const r = await backend.assignShift({ shift_id: null, user_ids: removed });
        if (r?.error !== 'False') { toast.error(r?.message || 'Could not remove people from the shift.'); return; }
      }
      toast.success(`${shift.name}: ${added.length} added, ${removed.length} removed`);
      onSaved();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title={`People on ${shift.name}`}
      onClose={onClose}
      footer={<>
        <span className="mr-auto self-center text-[11px] text-slate-500">{checked.size} selected</span>
        <button type="button" className={btnGhost} onClick={onClose}>Cancel</button>
        <button type="button" className={btnPrimary} onClick={save} disabled={saving || (!added.length && !removed.length)}>
          {saving && <Loader2 size={14} className="animate-spin" />} Save
        </button>
      </>}
    >
      <div className="relative mb-2">
        <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
        <input className={`${inputCls} pl-8`} placeholder="Search people" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
      </div>
      <div className="flex gap-3 mb-2 text-[11px] font-bold">
        <button type="button" className="text-purple-600 dark:text-purple-400 hover:underline cursor-pointer" onClick={() => setChecked((s) => new Set([...s, ...shown.map((p) => p.id)]))}>Select all shown</button>
        <button type="button" className="text-slate-500 hover:underline cursor-pointer" onClick={() => setChecked((s) => { const n = new Set(s); shown.forEach((p) => n.delete(p.id)); return n; })}>Clear shown</button>
      </div>
      {shown.length === 0 && <p className="text-xs text-slate-400 py-4 text-center">No people to show.</p>}
      <ul className="divide-y divide-slate-100 dark:divide-slate-800">
        {shown.map((p) => (
          <li key={p.id}>
            <label className="flex items-center gap-2.5 py-2 cursor-pointer text-xs">
              <input type="checkbox" className="accent-purple-600" checked={checked.has(p.id)} onChange={() => toggle(p.id)} />
              <span className="flex-1 min-w-0">
                <span className="font-semibold text-slate-800 dark:text-slate-100">{p.name || p.username}</span>
                <span className="text-slate-400"> · {roleLabel(p.type)}{Number(p.type) === 4 ? ` · ${teamLabel(p.team)}` : ''}</span>
              </span>
              <span className="text-[11px] text-slate-400 shrink-0">
                {p.shift_id && Number(p.shift_id) !== Number(shift.id) ? `Now: ${p.shift_name}` : !p.shift_id ? 'Default' : ''}
              </span>
            </label>
          </li>
        ))}
      </ul>
    </Modal>
  );
}

function ConfirmDelete({ shift, onClose, onDeleted }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const del = async () => {
    setBusy(true);
    try {
      const backend = await new Backend().init();
      const r = await backend.deleteShift({ id: shift.id });
      if (r?.error === 'False') { toast.success(`"${shift.name}" deleted`); onDeleted(); }
      else toast.error(r?.message || 'Could not delete the shift.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      title="Delete shift?"
      onClose={onClose}
      footer={<>
        <button type="button" className={btnGhost} onClick={onClose} autoFocus>Cancel</button>
        <button type="button" onClick={del} disabled={busy}
          className="flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs shadow-md cursor-pointer disabled:opacity-50">
          {busy ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />} Delete shift
        </button>
      </>}
    >
      <p className="text-xs text-slate-600 dark:text-slate-300">
        <b className="text-slate-900 dark:text-white">{shift.name}</b> ({fmt12(shift.start_time)} – {fmt12(shift.end_time)}) will be deleted.
      </p>
      <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">
        {shift.user_count
          ? <>{shift.user_count} {shift.user_count === 1 ? 'person goes' : 'people go'} back to the default plan.</>
          : 'Nobody is on this shift.'} Past attendance is not changed.
      </p>
    </Modal>
  );
}

export default function Shifts() {
  const toast = useToast();
  const type = getCurrentUserType();
  const canManage = type === 1 || type === 2;
  const [data, setData] = useState(null);
  const [people, setPeople] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(null); // {} = new, shift = edit
  const [assigning, setAssigning] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [savingAudience, setSavingAudience] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const backend = await new Backend().init();
      const [s, u] = await Promise.all([backend.getShifts(), canManage ? backend.getUsers() : Promise.resolve(null)]);
      if (s?.error === 'False') setData(s.data); else toast.error(s?.message || 'Could not load shifts.');
      if (u?.error === 'False') setPeople(Array.isArray(u.data) ? u.data : []);
    } finally {
      setLoading(false);
    }
  }, [canManage]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { load(); }, [load]);

  const shifts = data?.shifts || [];
  const def = data?.default_shift;

  // Who sees the power hour popup: Admin and Managers switch it per group; the server follows these switches
  const audience = data?.power_audience;
  const canEditAudience = !!data?.can_edit_power_audience;
  const setAudience = async (key, on) => {
    setSavingAudience(key);
    try {
      const r = await api('savePowerHourAudience', { [key]: on });
      if (r?.error === 'False') { setData((d) => ({ ...d, power_audience: r.data })); powerHoursChanged(); }
      else toast.error(r?.message || 'Could not save the switch.');
    } finally {
      setSavingAudience('');
    }
  };
  const AudienceCard = () => audience ? (
    <div className="p-4 rounded-xl border border-purple-200 dark:border-purple-900/60 bg-purple-50/60 dark:bg-purple-950/20">
      <div className="flex flex-col lg:flex-row lg:items-center gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-white"><Zap size={15} className="text-purple-600 dark:text-purple-400" /> Who sees the power hour popup</h2>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            When a power hour starts, people on that shift get a full-screen popup. {canEditAudience ? 'Switch it on or off for each group.' : 'Admin or a Manager can switch it on or off for each group.'} Admin and Managers always see it on their own shift.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {[['hr', 'HR'], ['recruiter', 'Recruiters'], ['sales', 'Sales']].map(([k, label]) => (
            <button key={k} type="button" role="switch" aria-checked={!!audience[k]} aria-label={`Show the power hour popup to ${label}`}
              disabled={!canEditAudience || savingAudience === k} onClick={() => setAudience(k, !audience[k])}
              title={canEditAudience ? `${audience[k] ? 'Hide the popup from' : 'Show the popup to'} ${label}` : 'Only Admin or a Manager can change this'}
              className={`flex items-center gap-2 h-9 pl-3 pr-2 rounded-xl border text-xs font-bold cursor-pointer disabled:cursor-not-allowed disabled:opacity-70 ${audience[k] ? 'border-purple-300 dark:border-purple-700 bg-white dark:bg-slate-900 text-purple-800 dark:text-purple-200' : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-500 dark:text-slate-400'}`}>
              {label}
              <span className={`relative w-8 h-[18px] rounded-full transition-colors ${audience[k] ? 'bg-purple-600' : 'bg-slate-300 dark:bg-slate-600'}`}>
                <span className={`absolute top-0.5 left-0.5 w-3.5 h-3.5 rounded-full bg-white shadow transition-transform ${audience[k] ? 'translate-x-3.5' : ''}`} />
              </span>
              <span className="w-6 text-left text-[10px] font-semibold">{audience[k] ? 'On' : 'Off'}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  ) : null;
  const unassigned = people.filter((p) => (data?.assignable_types || []).includes(Number(p.type)) && !p.shift_id && Number(p.status) !== 0).length;

  const ShiftCard = ({ s, isDefault }) => {
    const t = targets(s);
    return (
      <div className={`p-4 rounded-xl border bg-white dark:bg-slate-900 shadow-xs ${isDefault ? 'border-dashed border-slate-300 dark:border-slate-700' : 'border-slate-200 dark:border-slate-800'}`}>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">{s.name}</h3>
            {isDefault && <div className="text-[11px] text-slate-500 dark:text-slate-400">{canManage ? 'For everyone with no shift' : 'Your shift'}</div>}
            <div className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 font-mono">
              {fmt12(s.start_time)} – {fmt12(s.end_time)}{crossesMidnight(s) && <span className="font-sans text-indigo-500"> (next day)</span>}
            </div>
          </div>
          {isDefault && (
            <span className="shrink-0 px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[10px] font-bold text-slate-500 dark:text-slate-400">
              {s.customized ? 'Edited' : 'Default'}
            </span>
          )}
        </div>
        <div className="flex flex-wrap gap-1 mt-2.5">
          {(s.breaks || []).length === 0 && <span className="text-[11px] text-slate-400">No breaks</span>}
          {(s.breaks || []).map((b, i) => (
            <span key={i} className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 text-[11px]">
              <Coffee size={11} /> {b.name} {fmt12(b.start)}–{fmt12(b.end)}
            </span>
          ))}
        </div>
        {(s.power_hours || []).length > 0 && (
          <div className="flex flex-wrap gap-1 mt-1">
            {s.power_hours.map((p, i) => (
              <button key={i} type="button" onClick={() => previewPowerHour(p)} title={`${p.title} ${p.message} Click to see the popup.`}
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-purple-50 dark:bg-purple-950/40 text-purple-800 dark:text-purple-300 text-[11px] hover:bg-purple-100 dark:hover:bg-purple-950/70 cursor-pointer">
                <Zap size={11} /> Power hour {fmt12(p.start)}–{fmt12(p.end)}
              </button>
            ))}
          </div>
        )}
        <div className="flex items-center justify-between gap-2 mt-3 text-[11px] text-slate-500 dark:text-slate-400">
          <span>Work target <b className="text-slate-700 dark:text-slate-200">{fmtDur(t.net)}</b> · late after {s.grace_mins} min{s.auto_close ? <> · auto close <b className="text-slate-700 dark:text-slate-200">{fmt12(s.auto_close)}</b></> : null}</span>
          {!canManage ? null : isDefault ? (
            <span>{unassigned} with no shift</span>
          ) : (
            <button type="button" onClick={() => setAssigning(s)} className="flex items-center gap-1 font-bold text-purple-600 dark:text-purple-400 hover:underline cursor-pointer">
              <UsersIcon size={13} /> {s.user_count} {s.user_count === 1 ? 'person' : 'people'} · Assign
            </button>
          )}
        </div>
        {!isDefault && s.users?.length > 0 && (
          <div className="mt-2 text-[11px] text-slate-500 dark:text-slate-400 truncate" title={s.users.map((u) => u.name || u.username).join(', ')}>
            {s.users.slice(0, 6).map((u) => u.name || u.username).join(', ')}{s.users.length > 6 ? ` +${s.users.length - 6} more` : ''}
          </div>
        )}
        {!isDefault && s.created_by_name && <div className="mt-1 text-[10px] text-slate-400">Created by {s.created_by_name}</div>}
        {(() => {
          const canEdit = isDefault ? !!data?.can_edit_default : !!s.can_modify;
          const lockedWhy = isDefault ? 'Only Admin can change the default shift' : 'Only Admin or the HR person who created this shift can change it';
          if (!canManage || (isDefault && !canEdit)) return null;
          return (
            <div className="flex gap-2 mt-3 pt-3 border-t border-slate-100 dark:border-slate-800">
              <button type="button" disabled={!canEdit} title={canEdit ? `Edit ${s.name}` : lockedWhy}
                onClick={() => setEditing(isDefault ? { ...data.default_shift, __default: true } : s)}
                className="flex-1 flex items-center justify-center gap-1.5 h-8 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:border-purple-300 hover:text-purple-700 hover:bg-purple-50 dark:hover:bg-purple-950/30 dark:hover:text-purple-300 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:text-slate-700">
                <Pencil size={13} /> Edit
              </button>
              {!isDefault && (
                <button type="button" disabled={!canEdit} title={canEdit ? `Delete ${s.name}` : lockedWhy}
                  onClick={() => setDeleting(s)}
                  className="flex-1 flex items-center justify-center gap-1.5 h-8 rounded-lg border border-rose-200 dark:border-rose-900/60 text-xs font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent">
                  <Trash2 size={13} /> Delete
                </button>
              )}
            </div>
          );
        })()}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-3 flex-wrap">
            <h1 className="flex items-center gap-2 text-lg font-bold text-slate-900 dark:text-white"><Clock size={18} className="text-purple-600" /> Shifts</h1>
            {canManage && (
              <button type="button" className={btnPrimary} onClick={() => setEditing({})}>
                <Plus size={15} /> New shift
              </button>
            )}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
            {canManage
              ? <>Set start, end, break and power hour times, then assign people. {type === 1 ? 'You can assign HR, Managers and Users.' : 'You can assign Managers and Users.'}</>
              : type === 3
                ? 'Shifts are set up by Admin and HR. Below is your own shift. You can choose who sees the power hour popup.'
                : <>Shifts are set up by Admin and HR. Your shift times show on your <b>My day</b> card on the Dashboard.</>}
          </p>
          {data?.time_zone && (
            <p className="text-xs font-semibold text-purple-700 dark:text-purple-300 mt-1">
              All times here are in the company time zone: {String(data.time_zone).replace(/_/g, ' ')}. If the time zone is changed, shift times move with it.
            </p>
          )}
        </div>
        <button type="button" className={`${btnGhost} self-start`} onClick={load} disabled={loading}>
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Refresh
        </button>
      </div>

      {loading && !data ? (
        <div className="flex items-center justify-center gap-2 py-16 text-xs text-slate-400"><Loader2 size={18} className="animate-spin text-purple-600" /> Loading shifts…</div>
      ) : (<>
        {(canManage || canEditAudience) && AudienceCard()}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {shifts.map((s) => <ShiftCard key={s.id} s={s} />)}
          {canManage && shifts.length === 0 && (
            <button type="button" onClick={() => setEditing({})}
              className="flex flex-col items-center justify-center gap-1.5 p-6 rounded-xl border-2 border-dashed border-purple-200 dark:border-purple-900/60 text-purple-700 dark:text-purple-300 hover:bg-purple-50 dark:hover:bg-purple-950/30 cursor-pointer">
              <Plus size={20} />
              <span className="text-sm font-bold">Create your first shift</span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">Name it, set start, end and breaks, then assign people.</span>
            </button>
          )}
          {def && (canManage || shifts.length === 0) && <ShiftCard s={def} isDefault />}
        </div>
      </>)}

      {editing && (
        <ShiftEditor
          initial={editing.id || editing.__default ? editing : null}
          isDefault={!!editing.__default}
          maxBreaks={data?.max_breaks || 5}
          maxPowerHours={data?.max_power_hours || 6}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); load(); }}
        />
      )}
      {deleting && (
        <ConfirmDelete shift={deleting} onClose={() => setDeleting(null)} onDeleted={() => { setDeleting(null); load(); }} />
      )}
      {assigning && (
        <AssignModal
          shift={assigning}
          people={people}
          assignableTypes={data?.assignable_types || []}
          onClose={() => setAssigning(null)}
          onSaved={() => { setAssigning(null); load(); }}
        />
      )}
    </div>
  );
}
