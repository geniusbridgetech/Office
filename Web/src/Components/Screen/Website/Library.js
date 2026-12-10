import React, { useMemo, useState } from 'react';
import { Check, Copy, LayoutTemplate, Loader2, Mail, Search, Wand2 } from 'lucide-react';
import { Btn, cx, Modal } from '../Office/officeCommon';
import { useToast } from '../../context/ToastContext';
import { DesignThumb } from './designs';

/**
 * Website designer: the ready-made templates and the request for a custom-built website.
 *
 * A template is a business type (restaurant, clinic, salon …) in a colour style. The server sends the two lists
 * (boot.library) and makes the full website when one is chosen; here they are paired up, searched and drawn.
 */
const PAGE = 24;
const SUPPORT = 'support@geniusbridgetech.com';
const card = 'rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1e1c26]';
const field = 'h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#15131c] text-[15px] text-slate-900 dark:text-white outline-none focus:border-brand-800 focus:ring-2 focus:ring-brand-800/20';

export const libraryId = (type, style) => `l-${type}-${style}`;

/** onPick({ id, name }) replaces the draft with that template. current: the id of the design the draft was made from. */
export function TemplateLibrary({ library, current, busy, onPick }) {
  const [q, setQ] = useState('');
  const [group, setGroup] = useState('');
  const [style, setStyle] = useState('');
  const [shown, setShown] = useState(PAGE);
  const [open, setOpen] = useState(null); // the business type whose colour styles are being chosen
  const [chosen, setChosen] = useState(null); // { type, style } waiting for a yes

  const groups = useMemo(() => [...new Set(library.types.map((t) => t.group))], [library]);
  const types = useMemo(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return library.types.filter((t) => {
      if (group && t.group !== group) return false;
      // A typed word has to start a word of the template ("dent" finds Dental, not students)
      const hay = `${t.name} ${t.group} ${t.about} ${t.services.join(' ')}`.toLowerCase().split(/[^a-z0-9]+/);
      return words.every((w) => hay.some((h) => h.startsWith(w)));
    });
  }, [library, q, group]);
  // Each business type is drawn in a different colour style, so the page shows the range at a glance
  const styleFor = (t) => library.styles.find((s) => s.id === style) || library.styles[library.types.indexOf(t) % library.styles.length];
  const reset = (fn) => (e) => { fn(e.target.value); setShown(PAGE); };
  const list = types.slice(0, shown);

  return (
    <section className={cx(card, 'p-4 sm:p-5')}>
      <h2 className="text-[17px] font-black text-slate-900 dark:text-white flex items-center gap-2"><LayoutTemplate size={18} /> Ready-made templates</h2>
      <p className="mt-1 text-[14px] text-slate-600 dark:text-slate-400">{library.count} templates: {library.types.length} kinds of business, each in {library.styles.length} colour styles. Each one comes with its own headline, services, steps and questions written for that business. Pick one, then change anything you like in the designer.</p>

      <div className="mt-3 flex flex-wrap gap-2">
        <label className="relative flex-1 min-w-[220px]">
          <span className="sr-only">Search templates</span>
          <Search size={16} className="absolute left-3 top-3 text-slate-400" aria-hidden="true" />
          <input type="search" value={q} onChange={reset(setQ)} placeholder="Search: restaurant, clinic, salon, shop…" className={cx(field, 'w-full pl-9')} />
        </label>
        <label><span className="sr-only">Kind of business</span>
          <select value={group} onChange={reset(setGroup)} className={field}>
            <option value="">All kinds of business</option>
            {groups.map((g) => <option key={g} value={g}>{g}</option>)}
          </select></label>
        <label><span className="sr-only">Colour style</span>
          <select value={style} onChange={reset(setStyle)} className={field}>
            <option value="">Mixed colour styles</option>
            {library.styles.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select></label>
      </div>

      <p className="mt-2 text-[13px] text-slate-600 dark:text-slate-400" role="status">
        {types.length ? `${types.length} ${types.length === 1 ? 'kind' : 'kinds'} of business, ${types.length * library.styles.length} templates.` : 'Nothing matches that search. Try a shorter word, or choose "All kinds of business".'}
      </p>

      <div className="mt-2 grid gap-3 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {list.map((t) => {
          const s = styleFor(t), id = libraryId(t.id, s.id);
          const inUse = String(current || '').startsWith(`l-${t.id}-`);
          return (
            <button key={t.id} type="button" disabled={busy} onClick={() => setOpen(t)}
              className={cx('text-left rounded-xl border-2 bg-white dark:bg-[#1e1c26] overflow-hidden cursor-pointer transition hover:shadow-md disabled:opacity-60', inUse ? 'border-ok-600' : 'border-slate-200 dark:border-slate-700 hover:border-brand-800')}>
              <DesignThumb t={s} title={t.title} button={t.button} key={id} />
              <span className="block px-3 py-2.5 border-t border-slate-200 dark:border-slate-700">
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[15px] font-black text-slate-900 dark:text-white">{t.name}
                  {inUse && <span className="inline-flex items-center gap-1 whitespace-nowrap text-[12px] font-black px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200"><Check size={12} /> In use</span>}</span>
                <span className="block text-[13px] text-slate-600 dark:text-slate-400">{t.group} · {library.styles.length} colour styles</span>
              </span>
            </button>
          );
        })}
      </div>
      {types.length > shown && (
        <div className="mt-3 flex justify-center"><Btn onClick={() => setShown((n) => n + PAGE)}>Show more ({types.length - shown} more)</Btn></div>
      )}

      {open && !chosen && (
        <Modal wide title={`${open.name}: choose a colour style`} onClose={() => setOpen(null)}>
          <p className="text-[14px] text-slate-600 dark:text-slate-400">{open.about}</p>
          <p className="mt-1 text-[13px] text-slate-600 dark:text-slate-400">Comes with: {open.services.join(', ')}.</p>
          <div className="mt-3 grid gap-3 grid-cols-2 sm:grid-cols-3">
            {library.styles.map((s) => {
              const id = libraryId(open.id, s.id);
              return (
                <button key={s.id} type="button" disabled={busy} onClick={() => setChosen({ type: open, style: s })}
                  className={cx('text-left rounded-xl border-2 overflow-hidden cursor-pointer transition hover:shadow-md disabled:opacity-60', current === id ? 'border-ok-600' : 'border-slate-200 dark:border-slate-700 hover:border-brand-800')}>
                  <DesignThumb t={s} title={open.title} button={open.button} />
                  <span className="block px-2.5 py-2 border-t border-slate-200 dark:border-slate-700 text-[14px] font-black text-slate-900 dark:text-white">{s.name}
                    {current === id && <span className="ml-1.5 text-[12px] font-black text-emerald-700 dark:text-emerald-300">In use</span>}
                    <span className="block text-[12px] font-normal text-slate-600 dark:text-slate-400">{s.about}</span></span>
                </button>
              );
            })}
          </div>
        </Modal>
      )}
      {chosen && (
        <Modal title={`Use "${chosen.type.name}, ${chosen.style.name}"?`} onClose={() => setChosen(null)}
          footer={<><Btn onClick={() => setChosen(null)}>Back</Btn>
            <Btn primary disabled={busy} onClick={() => { onPick({ id: libraryId(chosen.type.id, chosen.style.id), name: chosen.type.name }); setChosen(null); setOpen(null); }}>
              {busy ? <Loader2 size={15} className="animate-spin" /> : <Wand2 size={15} />} Use this template</Btn></>}>
          <p className="text-[15px] text-slate-700 dark:text-slate-200">This replaces your whole draft with the template's layout and wording. Your business name, logo and contact details are kept.</p>
          <p className="mt-2 text-[14px] text-slate-600 dark:text-slate-400">The live website does not change until you press Make live. In the designer, Undo brings your old draft back.</p>
        </Modal>
      )}
    </section>
  );
}

/** For a business that wants a website built for it: writes to GBT's support address. */
export function CustomRequest({ business }) {
  const toast = useToast();
  const subject = `Custom website request${business ? `: ${business}` : ''}`;
  const text = `Hello,\n\nWe would like a custom website${business ? ` for ${business}` : ''}.\n\nWhat we need:\n\nPages we want:\n\nExample websites we like:\n\nBy when:\n\nPhone number to reach us:\n\nThank you.`;
  const href = `mailto:${SUPPORT}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`;
  const copy = async () => {
    try { await navigator.clipboard.writeText(SUPPORT); toast.success('Email address copied'); }
    catch { toast.error(`Could not copy. The address is ${SUPPORT}`); }
  };
  return (
    <section className={cx(card, 'p-4 sm:p-5 flex flex-wrap items-center gap-4')}>
      <div className="flex-1 min-w-[240px]">
        <h2 className="text-[17px] font-black text-slate-900 dark:text-white flex items-center gap-2"><Wand2 size={18} /> Need something made just for you?</h2>
        <p className="mt-1 text-[14px] text-slate-600 dark:text-slate-400">If the templates are not enough, our team can design and build a custom website for your business. Send us what you need and we will reply by email.</p>
        <p className="mt-1.5 text-[14px] text-slate-700 dark:text-slate-200">Write to <a href={href} className="font-bold underline text-brand-800 dark:text-[#b9a6f5]">{SUPPORT}</a></p>
      </div>
      <div className="flex flex-wrap gap-2">
        <a href={href} className="h-10 px-4 rounded-lg text-[14px] font-bold inline-flex items-center gap-1.5 bg-ok-600 hover:bg-ok-700 text-white"><Mail size={16} /> Request custom development</a>
        <Btn className="!h-10" onClick={copy}><Copy size={15} /> Copy email address</Btn>
      </div>
    </section>
  );
}
