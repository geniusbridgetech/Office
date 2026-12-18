import { companyYmd } from '../../Utils/companyTime';
import React, { useCallback, useEffect, useState } from 'react';
import { PartyPopper, Plus, Pencil, Trash2, AlertTriangle, Loader2 } from 'lucide-react';
import { api, Btn, Modal, cx } from '../Office/officeCommon';
import { useToast } from '../../context/ToastContext';
import { FestivalIcon, FESTIVAL_ICONS } from '../../Utils/Festival/Festival';

/**
 * Festivals (Admin and HR): the India and USA festival list. Around each festival the app shows its theme
 * (logo badge, greeting banner, colours). Dates that follow the moon are marked "check date".
 */
const input = 'h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c] text-[15px] text-slate-900 dark:text-white outline-none focus:border-[#2563c9] focus:ring-2 focus:ring-[#2563c9]/25';
const label = 'block text-[13px] font-bold text-slate-700 dark:text-slate-300 mb-1';
const card = 'rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1e1c26]';
const COUNTRY = { ALL: 'India and USA', IN: 'India', US: 'USA' };
const nice = (s) => new Date(`${s}T00:00:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
const changed = () => window.dispatchEvent(new Event('gbt_festivals_changed'));

function Editor({ f, icons, onClose, onSaved }) {
  const toast = useToast();
  const [v, setV] = useState(() => ({ name: '', date: '', country: 'ALL', icon: 'star', color1: '#9b4dca', color2: '#e0457b', greeting: '', priority: 1, enabled: true, ...f }));
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setV((x) => ({ ...x, [k]: e.target.value }));
  const save = async () => {
    setBusy(true);
    const r = await api('saveFestival', v);
    setBusy(false);
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not save'); return; }
    toast.success(r.message); changed(); onSaved();
  };
  return (
    <Modal wide title={f?.id ? `Change ${f.name}` : 'Add a festival'} onClose={onClose}
      footer={<><Btn onClick={onClose}>Cancel</Btn><Btn primary onClick={save} disabled={busy}>{busy && <Loader2 size={15} className="animate-spin" />} Save</Btn></>}>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div><label className={label} htmlFor="fe-name">Name</label><input id="fe-name" className={cx(input, 'w-full')} value={v.name} maxLength={100} onChange={set('name')} autoFocus /></div>
        <div><label className={label} htmlFor="fe-date">Date</label><input id="fe-date" type="date" className={cx(input, 'w-full')} value={v.date} onChange={set('date')} /></div>
        <div><label className={label} htmlFor="fe-country">Country</label>
          <select id="fe-country" className={cx(input, 'w-full')} value={v.country} onChange={set('country')}>{Object.entries(COUNTRY).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></div>
        <div><label className={label} htmlFor="fe-priority">When two festivals are close, show</label>
          <select id="fe-priority" className={cx(input, 'w-full')} value={v.priority} onChange={set('priority')}><option value="3">This one first (big festival)</option><option value="2">Normal</option><option value="1">Only if nothing bigger</option></select></div>
        <div className="sm:col-span-2"><label className={label} htmlFor="fe-greeting">Greeting on the banner</label><input id="fe-greeting" className={cx(input, 'w-full')} value={v.greeting} maxLength={200} onChange={set('greeting')} placeholder={`Happy ${v.name || 'festival'}!`} /></div>
      </div>
      <p className={cx(label, 'mt-4')}>Picture</p>
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Picture">
        {icons.map((ic) => (
          <button key={ic} type="button" role="radio" aria-checked={v.icon === ic} aria-label={ic} onClick={() => setV((x) => ({ ...x, icon: ic }))}
            className={cx('w-11 h-11 rounded-lg border flex items-center justify-center cursor-pointer bg-white', v.icon === ic ? 'border-[#2563c9] ring-2 ring-[#2563c9]/40' : 'border-slate-300 dark:border-slate-600')}>
            <FestivalIcon icon={ic} c1={v.color1} c2={v.color2} size={26} />
          </button>
        ))}
      </div>
      <div className="mt-4 flex flex-wrap items-end gap-4">
        <div><label className={label} htmlFor="fe-c1">Colour 1</label><input id="fe-c1" type="color" className="h-10 w-16 rounded border border-slate-300" value={v.color1} onChange={set('color1')} /></div>
        <div><label className={label} htmlFor="fe-c2">Colour 2</label><input id="fe-c2" type="color" className="h-10 w-16 rounded border border-slate-300" value={v.color2} onChange={set('color2')} /></div>
        <div className="flex-1 min-w-[220px]">
          <p className={label}>Preview</p>
          <div className="flex items-center gap-3 rounded-lg px-3 py-2 text-white" style={{ background: `linear-gradient(90deg, ${v.color1}, ${v.color2})` }}>
            <span className="w-8 h-8 rounded-full bg-white flex items-center justify-center"><FestivalIcon icon={v.icon} c1={v.color1} c2={v.color2} size={22} /></span>
            <span className="text-[14px] font-bold [text-shadow:0_1px_2px_rgba(0,0,0,.35)]">{v.greeting || `Happy ${v.name || 'festival'}!`}</span>
          </div>
        </div>
      </div>
    </Modal>
  );
}

export default function Festivals() {
  const toast = useToast();
  const [year, setYear] = useState(new Date().getFullYear());
  const [data, setData] = useState(null);
  const [edit, setEdit] = useState(null);

  const load = useCallback(async () => {
    const r = await api('getFestivals', { year });
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not load'); setData((d) => d || { error: r?.message }); return; }
    setData(r.data);
  }, [year, toast]);
  useEffect(() => { load(); }, [load]);

  const saveSetting = async (patch) => {
    const r = await api('saveFestivalSettings', patch);
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not save'); return; }
    setData((d) => ({ ...d, settings: r.data.settings })); changed();
  };
  const toggle = async (f) => {
    const r = await api('toggleFestival', { id: f.id, enabled: !f.enabled });
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not change'); return; }
    changed(); load();
  };
  const remove = async (f) => {
    if (!window.confirm(`Delete ${f.name}?`)) return;
    const r = await api('deleteFestival', { id: f.id });
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not delete'); return; }
    changed(); load();
  };

  const s = data?.settings;
  const today = companyYmd();
  return (
    <div className="w-full">
      <div className="flex flex-wrap items-center gap-3">
        <span className="w-11 h-11 rounded-xl bg-brand-800 text-white flex items-center justify-center shrink-0"><PartyPopper size={22} /></span>
        <div className="flex-1 min-w-[200px]">
          <h1 className="text-[26px] leading-tight font-black text-slate-900 dark:text-white">Festivals</h1>
          <p className="text-[14px] text-slate-600 dark:text-slate-400">Around each festival, GBT Office shows its picture on the logo, a greeting and its colours, for everyone.</p>
        </div>
        <Btn primary onClick={() => setEdit({ date: `${year}-01-01` })}><Plus size={16} /> Add a festival</Btn>
      </div>

      {!data ? <p className="mt-6 text-sm text-slate-500 flex items-center gap-2"><Loader2 size={14} className="animate-spin" /> Loading…</p> : data.error ? <p className={cx(card, 'mt-4 p-4')}>{data.error}</p> : (
        <>
          <section className={cx(card, 'mt-4 p-4 flex flex-wrap items-end gap-4')} aria-label="Settings">
            <label className="flex items-center gap-2 text-[15px] font-bold text-slate-900 dark:text-white cursor-pointer">
              <input type="checkbox" className="w-5 h-5 accent-[#007a5a]" checked={s.enabled} onChange={(e) => saveSetting({ enabled: e.target.checked })} /> Festival themes on
            </label>
            <div><label className={label} htmlFor="fs-before">Start, days before</label><input id="fs-before" type="number" min="0" max="30" className={cx(input, 'w-24')} value={s.days_before} onChange={(e) => saveSetting({ days_before: e.target.value })} /></div>
            <div><label className={label} htmlFor="fs-after">End, days after</label><input id="fs-after" type="number" min="0" max="30" className={cx(input, 'w-24')} value={s.days_after} onChange={(e) => saveSetting({ days_after: e.target.value })} /></div>
            <div><label className={label} htmlFor="fs-country">Festivals of</label>
              <select id="fs-country" className={input} value={s.country} onChange={(e) => saveSetting({ country: e.target.value })}>{Object.entries(COUNTRY).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></div>
            <span className="flex-1" />
            <div><label className={label} htmlFor="fs-year">Year</label>
              <select id="fs-year" className={input} value={year} onChange={(e) => setYear(Number(e.target.value))}>{[...new Set([...data.years, year])].sort().map((y) => <option key={y} value={y}>{y}</option>)}</select></div>
          </section>

          {data.festivals.some((f) => f.needs_check) && (
            <p className="mt-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-100 px-3 py-2 text-[14px] flex items-start gap-2">
              <AlertTriangle size={17} className="shrink-0 mt-0.5" /> Festivals marked “check date” follow the moon. Their dates come from published calendars and can move by a day; open one and press Save once it is right.
            </p>
          )}

          <ul className={cx(card, 'mt-3 divide-y divide-slate-100 dark:divide-slate-800')}>
            {data.festivals.map((f) => {
              const past = f.date < today;
              return (
                <li key={f.id} className={cx('flex flex-wrap items-center gap-3 px-4 py-2.5', !f.enabled && 'opacity-55', past && 'bg-slate-50/60 dark:bg-white/[.02]')}>
                  <span className="w-28 shrink-0 text-[14px] font-bold text-slate-700 dark:text-slate-200 tabular-nums">{nice(f.date)}</span>
                  <span className="w-9 h-9 rounded-full flex items-center justify-center shrink-0" style={{ background: `linear-gradient(135deg, ${f.color1}, ${f.color2})` }}>
                    <span className="w-7 h-7 rounded-full bg-white flex items-center justify-center"><FestivalIcon icon={f.icon} c1={f.color1} c2={f.color2} size={20} /></span>
                  </span>
                  <span className="flex-1 min-w-[160px]">
                    <span className="block text-[15px] font-bold text-slate-900 dark:text-white">{f.name}</span>
                    <span className="block text-[13px] text-slate-500 truncate">{COUNTRY[f.country]}{f.greeting ? ` · ${f.greeting}` : ''}</span>
                  </span>
                  {f.needs_check && <span className="text-[12px] font-black px-2 py-0.5 rounded bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-100">Check date</span>}
                  <label className="flex items-center gap-1.5 text-[13px] font-bold text-slate-600 dark:text-slate-300 cursor-pointer">
                    <input type="checkbox" className="w-4 h-4 accent-[#007a5a]" checked={f.enabled} onChange={() => toggle(f)} aria-label={`Show ${f.name}`} /> On
                  </label>
                  <Btn onClick={() => setEdit(f)} aria-label={`Change ${f.name}`}><Pencil size={14} /> Change</Btn>
                  {f.custom && <Btn onClick={() => remove(f)} aria-label={`Delete ${f.name}`}><Trash2 size={14} /></Btn>}
                </li>
              );
            })}
            {!data.festivals.length && <li className="px-4 py-4 text-[15px] text-slate-600 dark:text-slate-300">No festivals in {year}. Press “Add a festival”.</li>}
          </ul>
        </>
      )}
      {edit && <Editor f={edit} icons={data?.icons?.length ? data.icons.filter((i) => FESTIVAL_ICONS.includes(i)) : FESTIVAL_ICONS} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); load(); }} />}
    </div>
  );
}
