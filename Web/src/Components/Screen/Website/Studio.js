import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft, Undo2, Redo2, Monitor, Smartphone, ExternalLink, Rocket, Plus, Eye, EyeOff, Copy, Trash2, ChevronUp, ChevronDown, ChevronLeft,
  GripVertical, Loader2, Check, CloudOff, Pencil, PanelBottom, LayoutTemplate, Palette, PanelTop, Settings2, Layers, FilePlus2,
} from 'lucide-react';
import { api, Btn, cx, Modal } from '../Office/officeCommon';
import { useToast } from '../../context/ToastContext';
import { Fields, SiteIcon, blank, input } from './fields';
import { DesignPicker, applyLook } from './designs';

/**
 * Website designer: the full-screen editor.
 * Left: what to change (sections of the page, the look, the top bar, the footer, site details, designs).
 * Right: the real website showing the draft, updated as you type, at computer or phone width.
 * Every change is saved as a draft on its own; nothing reaches visitors until "Make live".
 */
const rid = () => Math.random().toString(36).slice(2, 10).padEnd(8, '0');
const clone = (v) => JSON.parse(JSON.stringify(v));
const slugify = (v) => String(v || '').toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
const noStars = (v) => String(v || '').replace(/\*/g, '');
/** Empty lines typed in a "one per line" box are left out of what the preview shows. */
const prune = (v) => (Array.isArray(v) ? (v.every((x) => typeof x === 'string') ? v.filter((x) => x.trim()) : v.map(prune))
  : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, prune(x)])) : v);

const TABS = [
  ['sections', 'Sections', Layers], ['look', 'Look', Palette], ['header', 'Top bar', PanelTop], ['footer', 'Footer', PanelBottom],
  ['site', 'Site details', Settings2], ['designs', 'Designs', LayoutTemplate],
];
const tool = 'h-9 px-2.5 rounded-lg inline-flex items-center gap-1.5 text-[14px] font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed';
const rowBtn = 'w-7 h-7 rounded-md inline-flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-200/80 dark:hover:bg-white/10 hover:text-slate-900 dark:hover:text-white cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed';

function Group({ title, children, open: startOpen = false }) {
  const [open, setOpen] = useState(startOpen);
  return (
    <section className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1e1c26]">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="w-full h-11 px-3 flex items-center gap-2 text-left text-[15px] font-black text-slate-900 dark:text-white cursor-pointer">
        <ChevronDown size={16} className={cx('transition-transform', open ? '' : '-rotate-90')} /> {title}
      </button>
      {open && <div className="px-3 pb-3.5">{children}</div>}
    </section>
  );
}

/** The website itself inside a frame. Computer view is drawn 1280 wide and shrunk to fit, so it looks like a real screen. */
function PreviewFrame({ src, device, frameRef }) {
  const box = useRef(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = box.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const phone = device === 'phone';
  const pad = 16, availW = Math.max(0, size.w - pad * 2), availH = Math.max(0, size.h - pad * 2);
  const width = phone ? 390 : Math.max(1280, availW);
  const scale = phone ? Math.min(1, availH / 844, availW / 390) : Math.min(1, availW / width);
  const height = phone ? Math.min(844, availH / scale) : availH / scale;
  return (
    <div ref={box} className="flex-1 min-w-0 min-h-0 relative bg-slate-200 dark:bg-[#0f0e14] overflow-hidden">
      {size.w > 0 && (
        <div className={cx('absolute overflow-clip bg-white shadow-xl', phone ? 'rounded-[26px] ring-8 ring-slate-800' : 'rounded-lg ring-1 ring-black/10')}
          style={{ width: width * scale, height: height * scale, left: (size.w - width * scale) / 2, top: phone ? (size.h - height * scale) / 2 : pad }}>
          <iframe ref={frameRef} src={src} title="Website preview" style={{ width, height, transform: `scale(${scale})`, transformOrigin: '0 0', border: 0 }} />
        </div>
      )}
    </div>
  );
}

export default function Studio({ boot, onClose, onLive }) {
  const toast = useToast();
  const { schema, starters } = boot;
  const typeOf = useMemo(() => Object.fromEntries(schema.types.map((t) => [t.id, t])), [schema]);

  /* ---------- the draft, with undo / redo and saving on its own ---------- */
  const [site, setSiteRaw] = useState(boot.site);
  const siteRef = useRef(boot.site);
  const hist = useRef({ past: [], future: [], at: 0 });
  const [, bump] = useState(0);
  const [save, setSave] = useState('saved'); // saved | waiting | saving | error
  const saveTimer = useRef(null);
  const saving = useRef(null);

  const doSave = useCallback(async () => {
    clearTimeout(saveTimer.current);
    if (saving.current) await saving.current;
    const sent = siteRef.current;
    setSave('saving');
    saving.current = api('siteBuilderSave', { site: prune(sent) });
    const r = await saving.current;
    saving.current = null;
    if (r?.error !== 'False') { setSave('error'); toast.error(r?.message || 'Could not save the draft. Check your connection.'); return false; }
    if (siteRef.current === sent) setSave('saved');
    return true;
  }, [toast]);

  const put = useCallback((next) => {
    siteRef.current = next;
    setSiteRaw(next);
    setSave('waiting');
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(doSave, 900);
  }, [doSave]);
  const change = useCallback((next) => {
    const h = hist.current, now = Date.now();
    // Typing makes many small changes: only keep an undo step when there was a pause
    if (now - h.at > 800) { h.past.push(siteRef.current); if (h.past.length > 60) h.past.shift(); }
    h.at = now; h.future = [];
    put(typeof next === 'function' ? next(siteRef.current) : next);
  }, [put]);
  const undo = () => { const h = hist.current; if (!h.past.length) return; h.future.push(siteRef.current); h.at = 0; put(h.past.pop()); bump((n) => n + 1); };
  const redo = () => { const h = hist.current; if (!h.future.length) return; h.past.push(siteRef.current); h.at = 0; put(h.future.pop()); bump((n) => n + 1); };
  useEffect(() => () => clearTimeout(saveTimer.current), []);
  // Leaving with unsaved typing: save first
  const close = async () => { if (save !== 'saved') await doSave(); onClose(siteRef.current); };

  /* ---------- what is being edited ---------- */
  const [tab, setTab] = useState('sections');
  const [pageId, setPageId] = useState(boot.site.pages[0].id);
  const [selId, setSelId] = useState('');
  const [device, setDevice] = useState('desktop');
  const [showPreview, setShowPreview] = useState(false); // small screens show one side at a time
  const [dialog, setDialog] = useState(null); // { kind: 'add' | 'live' | 'remove' | 'page' | 'removePage', ... }
  const [busy, setBusy] = useState(false);
  const page = site.pages.find((p) => p.id === pageId) || site.pages[0];
  const section = page.sections.find((s) => s.id === selId) || null;

  const setPage = (fn) => change((s) => ({ ...s, pages: s.pages.map((p) => (p.id === page.id ? fn(p) : p)) }));
  const setSection = (id, fn) => setPage((p) => ({ ...p, sections: p.sections.map((x) => (x.id === id ? fn(x) : x)) }));
  const setSettings = (key, value) => change((s) => ({ ...s, settings: { ...s.settings, [key]: value } }));
  const freeAnchor = (want, sections) => { const used = new Set(sections.map((x) => x.anchor)); let a = want, n = 2; while (a && used.has(a)) a = `${want}-${n++}`; return a; };

  const addSection = (type) => {
    const s = { id: rid(), type, name: '', anchor: freeAnchor(slugify(type), page.sections), hidden: false, style: blank(schema.style), props: { ...blank(typeOf[type].fields), ...clone(starters[type] || {}) } };
    setPage((p) => ({ ...p, sections: [...p.sections, s] }));
    setSelId(s.id); setDialog(null);
  };
  const copySection = (s) => setPage((p) => { const i = p.sections.findIndex((x) => x.id === s.id); const c = { ...clone(s), id: rid(), anchor: freeAnchor(s.anchor, p.sections) }; const next = [...p.sections]; next.splice(i + 1, 0, c); return { ...p, sections: next }; });
  const moveSection = (from, to) => setPage((p) => { if (to < 0 || to >= p.sections.length || from === to) return p; const next = [...p.sections]; const [it] = next.splice(from, 1); next.splice(to, 0, it); return { ...p, sections: next }; });
  const drag = useRef(-1);

  const addPage = (title) => {
    const used = new Set(site.pages.map((p) => p.slug));
    let slug = slugify(title) || 'page', n = 2;
    while (used.has(slug)) slug = `${slugify(title) || 'page'}-${n++}`;
    const p = { id: rid(), slug, title, sections: [] };
    change((s) => ({
      ...s, pages: [...s.pages, p],
      settings: { ...s.settings, header: { ...s.settings.header, links: [...s.settings.header.links, { label: title, link: { kind: 'page', value: slug, newTab: false } }] } },
    }));
    setPageId(p.id); setSelId(''); setDialog(null);
  };

  /* ---------- the preview window ---------- */
  const frame = useRef(null);
  const [ready, setReady] = useState(false);
  const fromPreview = useRef(false);
  const origin = useMemo(() => { try { return new URL(boot.site_url).origin; } catch { return '*'; } }, [boot.site_url]);
  // &t=…: a new address each time the page opens, so the browser never shows a copy of the website it saved earlier
  const [previewStamp] = useState(() => Date.now());
  const previewUrl = `${boot.site_url}/?preview=${encodeURIComponent(boot.preview_key)}&t=${previewStamp}`;
  const send = useCallback((msg) => frame.current?.contentWindow?.postMessage(msg, origin), [origin]);

  useEffect(() => {
    const onMessage = (e) => {
      if (e.source !== frame.current?.contentWindow || !e.data) return;
      if (e.data.type === 'gbt-site-ready') setReady(true);
      if (e.data.type === 'gbt-site-pick') {
        const id = String(e.data.id || '');
        const p = siteRef.current.pages.find((x) => x.sections.some((s) => s.id === id));
        if (p) { fromPreview.current = true; setPageId(p.id); setSelId(id); setTab('sections'); setShowPreview(false); }
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);
  // The draft goes to the preview a moment after each change
  useEffect(() => {
    if (!ready) return undefined;
    const t = setTimeout(() => send({ type: 'gbt-site-draft', site: prune(site) }), 120);
    return () => clearTimeout(t);
  }, [site, ready, send]);
  // The section being edited is outlined in the preview and scrolled into view (not when it was picked there)
  useEffect(() => {
    if (!ready) return;
    send({ type: 'gbt-site-select', id: selId, page: page.slug, scroll: !fromPreview.current });
    fromPreview.current = false;
  }, [selId, page.slug, ready, send]);

  /* ---------- make live ---------- */
  const makeLive = async (note) => {
    setBusy(true);
    const saved = await doSave();
    const r = saved ? await api('siteBuilderPublish', { note }) : null;
    setBusy(false);
    if (r?.error !== 'False') { if (r) toast.error(r.message || 'Could not make the design live'); return; }
    toast.success(r.message);
    onLive(r.data);
    setDialog(null);
  };

  const ctx = useMemo(() => ({
    schema, siteUrl: boot.site_url, pages: site.pages,
    anchors: page.sections.filter((s) => s.anchor).map((s) => ({ anchor: s.anchor, label: `${s.name || typeOf[s.type]?.label || s.type} (${s.anchor})` })),
  }), [schema, boot.site_url, site.pages, page.sections, typeOf]);
  const settingsOf = (t) => schema.settings.filter((g) => g.tab === t);
  const sectionTitle = (s) => s.name || typeOf[s.type]?.label || s.type;
  const sectionHint = (s) => { const first = s.props.items?.[0]; return noStars([s.props.title, s.props.groups?.[0]?.title, first?.value, first?.q, first?.title, first, s.props.caption].find((x) => typeof x === 'string' && x) || ''); };
  const saveLabel = { saved: 'Draft saved', waiting: 'Saving…', saving: 'Saving…', error: 'Not saved' }[save];

  return createPortal(
    <div className="fixed inset-0 z-[950] flex flex-col bg-slate-100 dark:bg-[#16151c] text-slate-900 dark:text-slate-100" role="dialog" aria-modal="true" aria-label="Website designer">
      {/* top bar */}
      <header className="shrink-0 h-14 px-2 sm:px-3 flex items-center gap-1 sm:gap-2 bg-white dark:bg-[#1e1c26] border-b border-slate-200 dark:border-slate-700">
        <button type="button" className={tool} onClick={close}><ArrowLeft size={17} /> <span className="hidden sm:inline">Close</span></button>
        <h1 className="hidden md:block text-[17px] font-black mx-1">Website designer</h1>
        <span className={cx('hidden sm:inline-flex items-center gap-1.5 text-[13px] font-semibold px-2', save === 'error' ? 'text-red-600' : 'text-slate-500 dark:text-slate-400')} aria-live="polite">
          {save === 'saved' ? <Check size={14} /> : save === 'error' ? <CloudOff size={14} /> : <Loader2 size={14} className="animate-spin" />} {saveLabel}
          {save === 'error' && <button type="button" onClick={doSave} className="underline cursor-pointer">Try again</button>}
        </span>
        <div className="flex-1" />
        <button type="button" className={tool} onClick={undo} disabled={!hist.current.past.length} title="Undo the last change" aria-label="Undo"><Undo2 size={17} /></button>
        <button type="button" className={tool} onClick={redo} disabled={!hist.current.future.length} title="Redo" aria-label="Redo"><Redo2 size={17} /></button>
        <div className="hidden lg:inline-flex p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 mx-1" role="group" aria-label="Preview size">
          {[['desktop', 'Computer', Monitor], ['phone', 'Phone', Smartphone]].map(([k, label, Icon]) => (
            <button key={k} type="button" aria-pressed={device === k} onClick={() => setDevice(k)}
              className={cx('h-8 px-2.5 rounded-md text-[13px] font-bold inline-flex items-center gap-1.5 cursor-pointer', device === k ? 'bg-white dark:bg-[#1e1c26] shadow-sm text-slate-900 dark:text-white' : 'text-slate-600 dark:text-slate-300')}>
              <Icon size={15} /> {label}
            </button>
          ))}
        </div>
        <button type="button" className={cx(tool, 'lg:hidden')} onClick={() => { setShowPreview(!showPreview); setDevice('phone'); }}>{showPreview ? <><Pencil size={16} /> Edit</> : <><Eye size={16} /> Preview</>}</button>
        <a className={cx(tool, 'hidden sm:inline-flex')} href={previewUrl} target="_blank" rel="noopener noreferrer" title="Open the draft in a new tab"><ExternalLink size={16} /> <span className="hidden xl:inline">Open preview</span></a>
        <Btn primary onClick={() => setDialog({ kind: 'live' })} className="!h-10 !px-4"><Rocket size={16} /> Make live</Btn>
      </header>

      <div className="flex-1 min-h-0 flex">
        {/* editor */}
        <aside className={cx('w-full lg:w-[400px] shrink-0 min-h-0 flex-col bg-slate-50 dark:bg-[#19181f] border-r border-slate-200 dark:border-slate-700', showPreview ? 'hidden lg:flex' : 'flex')}>
          <nav className="shrink-0 flex gap-0.5 p-1.5 overflow-x-auto border-b border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1e1c26]" role="tablist" aria-label="What to change">
            {TABS.map(([k, label, Icon]) => (
              <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => { setTab(k); if (k !== 'sections') setSelId(''); }}
                className={cx('h-9 px-2.5 rounded-lg text-[13px] font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer', tab === k ? 'bg-brand-800 text-white' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10')}>
                <Icon size={15} /> {label}
              </button>
            ))}
          </nav>

          <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-3">
            {/* ----- the sections of a page ----- */}
            {tab === 'sections' && !section && (
              <>
                <div className="flex items-center gap-1.5">
                  <select value={page.id} onChange={(e) => { setPageId(e.target.value); setSelId(''); }} className={cx(input, 'flex-1 font-bold')} aria-label="Page">
                    {site.pages.map((p, i) => <option key={p.id} value={p.id}>{i === 0 ? `${p.title} (first page)` : p.title}</option>)}
                  </select>
                  {page.id !== site.pages[0].id && <>
                    <button type="button" className={rowBtn} title="Rename this page" aria-label="Rename this page" onClick={() => setDialog({ kind: 'page', page })}><Pencil size={15} /></button>
                    <button type="button" className={rowBtn} title="Remove this page" aria-label="Remove this page" onClick={() => setDialog({ kind: 'removePage', page })}><Trash2 size={15} /></button>
                  </>}
                  <button type="button" className={rowBtn} title="Add a page" aria-label="Add a page" disabled={site.pages.length >= schema.limits.pages} onClick={() => setDialog({ kind: 'page' })}><FilePlus2 size={16} /></button>
                </div>
                <p className="text-[13px] text-slate-500 dark:text-slate-400">Click a section to change it, or click it in the preview. Drag to change the order.</p>
                <ul className="space-y-1.5">
                  {page.sections.map((s, i) => (
                    <li key={s.id} draggable onDragStart={() => { drag.current = i; }} onDragOver={(e) => e.preventDefault()} onDrop={() => { moveSection(drag.current, i); drag.current = -1; }}
                      className={cx('group flex items-center gap-1 pl-1 pr-1.5 h-12 rounded-xl border bg-white dark:bg-[#1e1c26]', s.hidden ? 'border-dashed border-slate-300 dark:border-slate-600 opacity-60' : 'border-slate-200 dark:border-slate-700')}>
                      <GripVertical size={15} className="text-slate-400 cursor-grab shrink-0" aria-hidden="true" />
                      <button type="button" onClick={() => setSelId(s.id)} className="flex-1 min-w-0 h-full flex items-center gap-2.5 text-left cursor-pointer">
                        <span className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-white/10 flex items-center justify-center shrink-0"><SiteIcon name={typeOf[s.type]?.icon} size={16} /></span>
                        <span className="min-w-0">
                          <span className="block text-[14px] font-bold truncate">{sectionTitle(s)}{s.hidden ? ' (hidden)' : ''}</span>
                          <span className="block text-[12px] text-slate-500 dark:text-slate-400 truncate">{sectionHint(s)}</span>
                        </span>
                      </button>
                      <button type="button" className={rowBtn} disabled={i === 0} onClick={() => moveSection(i, i - 1)} title="Move up" aria-label="Move up"><ChevronUp size={15} /></button>
                      <button type="button" className={rowBtn} disabled={i === page.sections.length - 1} onClick={() => moveSection(i, i + 1)} title="Move down" aria-label="Move down"><ChevronDown size={15} /></button>
                      <button type="button" className={rowBtn} onClick={() => setSection(s.id, (x) => ({ ...x, hidden: !x.hidden }))} title={s.hidden ? 'Show on the website' : 'Hide from the website'} aria-label={s.hidden ? 'Show' : 'Hide'}>{s.hidden ? <EyeOff size={15} /> : <Eye size={15} />}</button>
                      <button type="button" className={rowBtn} disabled={page.sections.length >= schema.limits.sections} onClick={() => copySection(s)} title="Make a copy" aria-label="Make a copy"><Copy size={14} /></button>
                      <button type="button" className={cx(rowBtn, 'hover:!bg-red-100 hover:!text-red-700 dark:hover:!bg-red-900/30')} onClick={() => setDialog({ kind: 'remove', section: s })} title="Remove" aria-label="Remove"><Trash2 size={14} /></button>
                    </li>
                  ))}
                </ul>
                {!page.sections.length && <p className="rounded-xl border border-dashed border-slate-300 dark:border-slate-600 p-4 text-center text-[14px] text-slate-600 dark:text-slate-300">This page is empty. Add its first section.</p>}
                <Btn primary className="w-full !h-10" disabled={page.sections.length >= schema.limits.sections} onClick={() => setDialog({ kind: 'add' })}><Plus size={16} /> Add a section</Btn>
                <button type="button" onClick={() => setTab('footer')} className="w-full flex items-center gap-2.5 px-3 h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1e1c26] text-left text-[14px] font-bold cursor-pointer">
                  <PanelBottom size={16} /> Footer <span className="font-normal text-[12px] text-slate-500">at the bottom of every page</span>
                </button>
              </>
            )}

            {/* ----- one section ----- */}
            {tab === 'sections' && section && (
              <>
                <button type="button" onClick={() => setSelId('')} className="inline-flex items-center gap-1 text-[14px] font-bold text-[#2563c9] dark:text-[#0891b2] hover:underline cursor-pointer"><ChevronLeft size={16} /> All sections</button>
                <div className="flex items-center gap-2.5">
                  <span className="w-9 h-9 rounded-lg bg-brand-800 text-white flex items-center justify-center shrink-0"><SiteIcon name={typeOf[section.type].icon} size={18} /></span>
                  <div className="min-w-0"><h2 className="text-[17px] font-black leading-tight truncate">{sectionTitle(section)}</h2><p className="text-[12px] text-slate-500 dark:text-slate-400">{typeOf[section.type].about}</p></div>
                </div>
                <Group title="Content" open>
                  <Fields fields={typeOf[section.type].fields} value={section.props} onChange={(props) => setSection(section.id, (x) => ({ ...x, props }))} ctx={ctx} />
                </Group>
                <Group title="Background and spacing">
                  <Fields fields={schema.style} value={section.style} onChange={(style) => setSection(section.id, (x) => ({ ...x, style }))} ctx={ctx} />
                </Group>
                <Group title="Name and link">
                  <div className="space-y-3.5">
                    <div><span className="block text-[13px] font-bold text-slate-700 dark:text-slate-200 mb-1">Name in this list</span>
                      <input value={section.name} maxLength={60} placeholder={typeOf[section.type].label} onChange={(e) => setSection(section.id, (x) => ({ ...x, name: e.target.value }))} className={input} /></div>
                    <div><span className="block text-[13px] font-bold text-slate-700 dark:text-slate-200 mb-1">Short link name</span>
                      <input value={section.anchor} maxLength={40} onChange={(e) => setSection(section.id, (x) => ({ ...x, anchor: slugify(e.target.value) }))} className={input} spellCheck={false} />
                      <p className="mt-1 text-[12px] text-slate-500 dark:text-slate-400">Menu links and buttons use this name to jump to the section. Small letters, numbers and dashes.</p></div>
                  </div>
                </Group>
              </>
            )}

            {['look', 'header', 'footer', 'site'].includes(tab) && settingsOf(tab).map((g, i) => (
              <Group key={g.k} title={g.label} open={i === 0}>
                <Fields fields={g.fields} value={site.settings[g.k]} onChange={(v) => setSettings(g.k, v)} ctx={ctx} />
              </Group>
            ))}

            {tab === 'designs' && (
              <DesignPicker templates={boot.templates} current={site.template} busy={busy}
                onPick={async (t, mode) => {
                  setBusy(true);
                  const r = await api('siteBuilderTemplate', { id: t.id });
                  setBusy(false);
                  if (r?.error !== 'False') { toast.error(r?.message || 'Could not load that design'); return; }
                  if (mode === 'look') change((s) => applyLook(s, r.data.site));
                  else { change(r.data.site); setPageId(r.data.site.pages[0].id); setSelId(''); }
                  toast.success(mode === 'look' ? `${t.name}: colours, fonts and shapes applied to your draft` : `Your draft now starts from ${t.name}`);
                }} />
            )}
          </div>
        </aside>

        {/* preview */}
        <div className={cx('relative flex-1 min-w-0 min-h-0 flex-col', showPreview ? 'flex' : 'hidden lg:flex')}>
          <PreviewFrame src={previewUrl} device={device} frameRef={frame} />
          {!ready && <p className="absolute right-4 bottom-4 px-3 py-1.5 rounded-lg bg-black/70 text-white text-[13px] font-semibold flex items-center gap-2"><Loader2 size={14} className="animate-spin" /> Opening the preview…</p>}
        </div>
      </div>

      {dialog?.kind === 'add' && (
        <Modal title="Add a section" wide onClose={() => setDialog(null)}>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {schema.types.map((t) => (
              <button key={t.id} type="button" onClick={() => addSection(t.id)}
                className="flex items-start gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-700 text-left hover:border-brand-800 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer">
                <span className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-white/10 flex items-center justify-center shrink-0"><SiteIcon name={t.icon} size={18} /></span>
                <span><span className="block text-[15px] font-black">{t.label}</span><span className="block text-[13px] text-slate-600 dark:text-slate-400">{t.about}</span></span>
              </button>
            ))}
          </div>
        </Modal>
      )}
      {dialog?.kind === 'remove' && (
        <Modal title="Remove this section?" onClose={() => setDialog(null)}
          footer={<><Btn onClick={() => setDialog(null)}>Keep it</Btn><Btn danger onClick={() => { setPage((p) => ({ ...p, sections: p.sections.filter((x) => x.id !== dialog.section.id) })); setSelId(''); setDialog(null); }}>Remove</Btn></>}>
          <p className="text-[15px] text-slate-700 dark:text-slate-200">"{sectionTitle(dialog.section)}" will be taken out of the draft. Undo brings it back. To only hide it for now, use the eye button instead.</p>
        </Modal>
      )}
      {dialog?.kind === 'removePage' && (
        <Modal title="Remove this page?" onClose={() => setDialog(null)}
          footer={<><Btn onClick={() => setDialog(null)}>Keep it</Btn><Btn danger onClick={() => { change((s) => ({ ...s, pages: s.pages.filter((p) => p.id !== dialog.page.id) })); setPageId(site.pages[0].id); setSelId(''); setDialog(null); }}>Remove</Btn></>}>
          <p className="text-[15px] text-slate-700 dark:text-slate-200">The page "{dialog.page.title}" and its {dialog.page.sections.length} sections will be taken out of the draft. Menu links to it will stop working, so remove those in Top bar.</p>
        </Modal>
      )}
      {dialog?.kind === 'page' && <PageDialog page={dialog.page} onClose={() => setDialog(null)}
        onSave={(title) => { if (dialog.page) { setPage((p) => ({ ...p, title })); setDialog(null); } else addPage(title); }} />}
      {dialog?.kind === 'live' && <LiveDialog siteUrl={boot.address?.url || boot.address?.main_url || ''} isPublic={!!(boot.address?.url || boot.address?.main_url)} busy={busy} onClose={() => setDialog(null)} onLive={makeLive} />}
    </div>
  , document.body);
}

function PageDialog({ page, onClose, onSave }) {
  const [title, setTitle] = useState(page?.title || '');
  const ok = title.trim().length > 0;
  return (
    <Modal title={page ? 'Rename the page' : 'Add a page'} onClose={onClose}
      footer={<><Btn onClick={onClose}>Cancel</Btn><Btn primary disabled={!ok} onClick={() => onSave(title.trim())}>{page ? 'Save' : 'Add page'}</Btn></>}>
      <label className="block text-[13px] font-bold text-slate-700 dark:text-slate-200 mb-1" htmlFor="site-page-title">Page name</label>
      <input id="site-page-title" autoFocus value={title} maxLength={60} onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && ok) onSave(title.trim()); }} className={input} placeholder="e.g. About us" />
      {!page && <p className="mt-2 text-[13px] text-slate-600 dark:text-slate-400">The page starts empty and a link to it is added to the menu in the top bar.</p>}
    </Modal>
  );
}

function LiveDialog({ siteUrl, isPublic, busy, onClose, onLive }) {
  const [note, setNote] = useState('');
  return (
    <Modal title="Make this design live?" onClose={onClose}
      footer={<><Btn onClick={onClose} disabled={busy}>Not yet</Btn><Btn primary disabled={busy} onClick={() => onLive(note.trim())}>{busy ? <Loader2 size={15} className="animate-spin" /> : <Rocket size={15} />} Make live</Btn></>}>
      <p className="text-[15px] text-slate-700 dark:text-slate-200">
        {isPublic ? <>Visitors to <b>{siteUrl.replace(/^https?:\/\//, '')}</b> will see this design straight away.</> : <>This design is saved as your live version. Your website has no address yet, so visitors cannot see it. Close the designer and choose one under "Your website address".</>}
        {' '}Every version is kept, so you can go back to an earlier one at any time.
      </p>
      <label className="block text-[13px] font-bold text-slate-700 dark:text-slate-200 mt-4 mb-1" htmlFor="site-live-note">Note for yourself (optional)</label>
      <input id="site-live-note" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} className={input} placeholder="e.g. New colours for Diwali" />
    </Modal>
  );
}
