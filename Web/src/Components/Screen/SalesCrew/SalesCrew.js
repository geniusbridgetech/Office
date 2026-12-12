import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bot, Search, Upload, Settings2, Loader2, Square, Globe, Camera, MailCheck, Repeat, CalendarCheck, Database, Star,
  Check, X, RotateCcw, Copy, Mail, Trash2, Download, Lock, ShieldCheck, Flame, MapPin, Phone, Link2, ExternalLink,
} from 'lucide-react';
import { api, Btn, Modal, cx, downloadBlob } from '../Office/officeCommon';
import PageHero, { heroMainBtn, heroQuietBtn, softCard } from '../../Utils/PageHero';
import { useToast } from '../../context/ToastContext';

/**
 * AI Sales Crew (CRM). Type who to look for; the crew finds businesses (Google Places, Apollo.io or your own list),
 * checks each website and Instagram, scores the lead and writes a personal first email. Nothing is sent from here:
 * a person reads every draft and approves, edits or skips it. Sending and follow-ups come in the next phase.
 */
const input = 'h-10 w-full px-3 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c] text-[14.5px] text-slate-900 dark:text-white outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20';
const area = input.replace('h-10', 'min-h-[180px] py-2 leading-relaxed');
const label = 'block text-[13px] font-bold text-slate-700 dark:text-slate-300 mb-1';

const STAGE = {
  found: { name: 'Found', tone: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200' },
  checked: { name: 'Checked', tone: 'bg-sky-100 text-sky-800 dark:bg-sky-900/50 dark:text-sky-200' },
  drafted: { name: 'To approve', tone: 'bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-100' },
  approved: { name: 'Approved', tone: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200' },
  skipped: { name: 'Skipped', tone: 'bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300' },
};
const TABS = [['', 'All'], ['drafted', 'To approve'], ['hot', 'Hot leads'], ['approved', 'Approved'], ['checked', 'Checked'], ['found', 'Found'], ['skipped', 'Skipped']];
const SOURCE = { places: 'Google Places', apollo: 'Apollo.io', csv: 'Your list' };
const scoreTone = (s) => (s == null ? 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400' : s >= 80 ? 'bg-rose-600 text-white' : s >= 60 ? 'bg-amber-500 text-white' : s >= 40 ? 'bg-sky-600 text-white' : 'bg-slate-400 text-white');
const short = (n) => (n == null ? '' : n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}K` : String(n));
const when = (s) => (s ? new Date(s).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '');

/* ------------------------------------------------------------------ CSV */
const parseCsv = (text) => {
  const rows = []; let row = []; let cell = ''; let q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch; continue; }
    if (ch === '"') q = true;
    else if (ch === ',' || ch === '\t' || ch === ';') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => String(c).trim()));
};
const COLS = {
  company: ['company', 'company name', 'business', 'business name', 'organization', 'organisation', 'account name', 'name of business'],
  person: ['name', 'full name', 'contact', 'contact name', 'person'], first: ['first name', 'firstname'], last: ['last name', 'lastname', 'surname'],
  title: ['title', 'job title', 'position', 'designation'], email: ['email', 'email address', 'work email', 'e-mail'],
  phone: ['phone', 'phone number', 'mobile', 'contact number'], website: ['website', 'url', 'web', 'company website', 'domain'],
  address: ['address', 'location', 'city', 'city, state'], linkedin: ['linkedin', 'linkedin url', 'person linkedin url', 'profile url'],
  instagram: ['instagram', 'instagram handle', 'ig'],
};
const rowsFromCsv = (text) => {
  const all = parseCsv(text);
  if (all.length < 2) return [];
  const head = all[0].map((h) => String(h).trim().toLowerCase());
  const at = (k) => head.findIndex((h) => COLS[k].includes(h));
  const idx = Object.fromEntries(Object.keys(COLS).map((k) => [k, at(k)]));
  return all.slice(1).map((r) => {
    const g = (k) => (idx[k] >= 0 ? String(r[idx[k]] || '').trim() : '');
    const person = g('person') || [g('first'), g('last')].filter(Boolean).join(' ');
    return { company: g('company') || (idx.company < 0 ? person : ''), person: g('company') ? person : '', title: g('title'), email: g('email'), phone: g('phone'), website: g('website'), address: g('address'), linkedin: g('linkedin'), instagram: g('instagram') };
  }).filter((x) => x.company);
};
const csvCell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;

/* ------------------------------------------------------------------ the six agents */
function AgentCard({ n, icon: Icon, name, what, value, unit, state, soon }) {
  return (
    <div className={cx(softCard, 'p-4 relative overflow-hidden', soon && 'opacity-70')}>
      <div className="flex items-center gap-2">
        <span className={cx('w-9 h-9 rounded-xl flex items-center justify-center shrink-0', soon ? 'bg-slate-100 text-slate-500 dark:bg-white/5' : 'bg-brand-50 text-brand-700 dark:bg-brand-900/40 dark:text-brand-200')}><Icon size={18} aria-hidden="true" /></span>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-black tracking-widest text-slate-400">AGENT {n}</p>
          <p className="text-[14.5px] font-black text-slate-900 dark:text-white truncate">{name}</p>
        </div>
        {state === 'working' && <Loader2 size={16} className="animate-spin text-brand-600" aria-label="Working" />}
        {state === 'done' && <Check size={16} className="text-emerald-600" aria-label="Done" />}
        {soon && <Lock size={14} className="text-slate-400" aria-label="Coming next" />}
      </div>
      {soon
        ? <p className="mt-3 text-[13px] text-slate-500">{what}<span className="block mt-1 text-[12px] font-bold text-slate-400">Coming in the next phase</span></p>
        : <><p className="mt-3 text-[28px] leading-none font-black text-slate-900 dark:text-white">{value ?? 0}<span className="ml-1.5 text-[13px] font-bold text-slate-500">{unit}</span></p>
          <p className="mt-1 text-[12.5px] text-slate-500">{what}</p></>}
    </div>
  );
}

/* ------------------------------------------------------------------ one lead */
function LeadWindow({ lead, sender, onClose, onChanged, onRemoved }) {
  const toast = useToast();
  const [f, setF] = useState({ email: lead.email || '', subject: lead.subject || '', draft: lead.draft || '', note: lead.note || '' });
  const [busy, setBusy] = useState('');
  useEffect(() => { setF({ email: lead.email || '', subject: lead.subject || '', draft: lead.draft || '', note: lead.note || '' }); }, [lead]);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const save = async (stage) => {
    setBusy(stage || 'save');
    const r = await api('crewLeadSave', { id: lead.id, ...f, ...(stage ? { stage } : {}) });
    setBusy('');
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not save'); return; }
    toast.success(r.message);
    onChanged(r.data, !!stage);
  };
  const redo = async () => {
    setBusy('redo');
    const r = await api('crewLeadRedo', { id: lead.id });
    setBusy('');
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not redo it'); return; }
    toast.success(r.message);
    onChanged(r.data, false);
  };
  const remove = async () => {
    if (!window.confirm(`Remove ${lead.company} from your leads?`)) return;
    const r = await api('crewLeadRemove', { id: lead.id });
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not remove'); return; }
    onRemoved(lead.id);
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(`Subject: ${f.subject}\n\n${f.draft}`); toast.success('Email copied'); } catch { toast.error('Could not copy'); }
  };
  const mailto = `mailto:${encodeURIComponent(f.email || '')}?subject=${encodeURIComponent(f.subject)}&body=${encodeURIComponent(f.draft)}`;
  const site = lead.website ? (/^https?:/i.test(lead.website) ? lead.website : `https://${lead.website}`) : '';

  return (
    <Modal wide title={lead.company} onClose={onClose}
      footer={<>
        <Btn danger={false} onClick={remove} className="mr-auto text-red-600"><Trash2 size={15} /> Remove</Btn>
        <Btn onClick={() => save('skipped')} disabled={!!busy}><X size={15} /> Skip</Btn>
        <Btn onClick={() => save()} disabled={!!busy}>{busy === 'save' ? <Loader2 size={15} className="animate-spin" /> : null} Save</Btn>
        <Btn primary onClick={() => save('approved')} disabled={!!busy || !f.subject.trim() || !f.draft.trim()}>{busy === 'approved' ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />} Approve</Btn>
      </>}>
      <div className="flex flex-wrap items-center gap-2 -mt-1">
        <span className={cx('px-2 py-0.5 rounded-md text-[12px] font-bold', STAGE[lead.stage]?.tone)}>{STAGE[lead.stage]?.name || lead.stage}</span>
        <span className={cx('px-2 py-0.5 rounded-md text-[12px] font-black', scoreTone(lead.score))}>{lead.score == null ? 'No score' : `${lead.score}/100`}</span>
        {lead.score >= 80 && <span className="px-2 py-0.5 rounded-md text-[12px] font-black bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-200 inline-flex items-center gap-1"><Flame size={12} /> HOT LEAD</span>}
        <span className="text-[12px] text-slate-500">from {SOURCE[lead.source] || lead.source}</span>
      </div>
      {lead.reason && <p className="mt-2 text-[13.5px] text-slate-700 dark:text-slate-300"><b>Why:</b> {lead.reason}</p>}
      {lead.problem && <p className="mt-2 text-[13px] text-red-600">{lead.problem}</p>}

      {/* what the checks found */}
      <div className="mt-3 grid gap-2 sm:grid-cols-2 text-[13px]">
        <div className="rounded-xl bg-slate-50 dark:bg-white/5 p-3 space-y-1">
          <p className="font-black text-slate-800 dark:text-slate-100">Business</p>
          {lead.person && <p>{lead.person}{lead.title ? ` · ${lead.title}` : ''}</p>}
          {lead.address && <p className="flex gap-1.5"><MapPin size={14} className="mt-0.5 shrink-0 text-slate-400" />{lead.address}</p>}
          {lead.phone && <p className="flex gap-1.5"><Phone size={14} className="mt-0.5 shrink-0 text-slate-400" />{lead.phone}</p>}
          {lead.google && <p className="flex gap-1.5"><Star size={14} className="mt-0.5 shrink-0 text-amber-500" />{lead.google.rating ?? '–'} on Google ({lead.google.reviews || 0} reviews){lead.google.type ? ` · ${lead.google.type}` : ''}</p>}
          {lead.apollo?.industry && <p>{lead.apollo.industry}{lead.apollo.employees ? ` · ${lead.apollo.employees} staff` : ''}</p>}
          {lead.linkedin && <a href={lead.linkedin} target="_blank" rel="noreferrer" className="flex gap-1.5 text-brand-700 dark:text-brand-300 hover:underline"><Link2 size={14} className="mt-0.5 shrink-0" />LinkedIn</a>}
        </div>
        <div className="rounded-xl bg-slate-50 dark:bg-white/5 p-3 space-y-1">
          <p className="font-black text-slate-800 dark:text-slate-100">Website and Instagram</p>
          {!lead.web ? <p className="text-slate-500">Not checked yet</p>
            : !lead.web.has ? <p className="text-rose-600 font-bold">No website</p>
              : <>
                <a href={site} target="_blank" rel="noreferrer" className="flex gap-1.5 text-brand-700 dark:text-brand-300 hover:underline break-all"><Globe size={14} className="mt-0.5 shrink-0" />{lead.website}<ExternalLink size={12} className="mt-1 shrink-0" /></a>
                {lead.web.problem ? <p className="text-rose-600">{lead.web.problem}</p>
                  : <p className="text-slate-600 dark:text-slate-300">{lead.web.https ? 'Secure (https)' : 'Not secure (no https)'} · {lead.web.mobile ? 'works on phones' : 'not made for phones'}{lead.web.booking ? ' · online booking' : ' · no online booking'}</p>}
              </>}
          {lead.ig && (lead.ig.unreadable
            ? <p className="flex gap-1.5 text-slate-500"><Camera size={14} className="mt-0.5 shrink-0" />@{lead.ig.username}: {lead.ig.unreadable}</p>
            : <a href={`https://instagram.com/${lead.ig.username}`} target="_blank" rel="noreferrer" className="flex gap-1.5 hover:underline"><Camera size={14} className="mt-0.5 shrink-0 text-pink-600" />@{lead.ig.username} · {short(lead.ig.followers)} followers · {lead.ig.posts} posts{lead.ig.days != null ? ` · last post ${lead.ig.days}d ago` : ''}</a>)}
          {!lead.ig && lead.web && <p className="text-slate-500 flex gap-1.5"><Camera size={14} className="mt-0.5 shrink-0" />No Instagram found</p>}
        </div>
      </div>

      {/* the email */}
      <div className="mt-4 space-y-3">
        <label className="block"><span className={label}>Send to</span><input type="email" value={f.email} onChange={set('email')} className={input} placeholder="Their email (not found: type it if you know it)" /></label>
        <label className="block"><span className={label}>Subject</span><input value={f.subject} onChange={set('subject')} className={input} placeholder={lead.score == null ? 'Not written yet' : 'Score below your setting: press Rewrite to write one'} /></label>
        <label className="block"><span className={label}>Email</span><textarea value={f.draft} onChange={set('draft')} className={area} /></label>
        {!sender && <p className="text-[12.5px] text-amber-700 dark:text-amber-300">Tip: add the sender's name in Crew settings so emails are signed for you.</p>}
        <div className="flex flex-wrap gap-2">
          <Btn onClick={redo} disabled={!!busy}>{busy === 'redo' ? <Loader2 size={15} className="animate-spin" /> : <RotateCcw size={15} />} Check again and rewrite</Btn>
          <Btn onClick={copy} disabled={!f.draft}><Copy size={15} /> Copy email</Btn>
          <a href={mailto} className={cx('h-9 px-3.5 rounded-lg text-[14px] font-bold inline-flex items-center gap-1.5 border border-slate-300 dark:border-slate-600 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-white/5', !(f.email && f.draft) && 'pointer-events-none opacity-50')}><Mail size={15} /> Open in my email</a>
        </div>
        <label className="block"><span className={label}>Your note (only you see it)</span><input value={f.note} onChange={set('note')} className={input} /></label>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ settings and import */
function SettingsWindow({ data, onClose, onSaved }) {
  const toast = useToast();
  const s = data.settings || {};
  const [f, setF] = useState({ pitch: s.pitch || '', sender: s.sender || '', model: s.model || 'claude-sonnet-5-5', minScore: s.minScore ?? 50, apollo: s.apollo || '' });
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const save = async () => {
    setBusy(true);
    const r = await api('crewSaveSettings', f);
    setBusy(false);
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not save'); return; }
    toast.success(r.message); onSaved();
  };
  const MODEL_NAME = { 'claude-sonnet-5-5': 'Claude Sonnet 5.5 (balanced, recommended)', 'claude-haiku-5-5': 'Claude Haiku 5.5 (fastest, lowest cost)', 'claude-opus-5-5': 'Claude Opus 5.5 (best writing, highest cost)' };
  return (
    <Modal wide title="Crew settings" onClose={onClose} footer={<><Btn onClick={onClose}>Cancel</Btn><Btn primary onClick={save} disabled={busy}>{busy && <Loader2 size={15} className="animate-spin" />} Save</Btn></>}>
      <div className="space-y-3">
        <label className="block"><span className={label}>What we offer (the crew pitches this)</span><textarea value={f.pitch} onChange={set('pitch')} className={area.replace('min-h-[180px]', 'min-h-[110px]')} /></label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block"><span className={label}>Sign emails as</span><input value={f.sender} onChange={set('sender')} className={input} placeholder="Sahil Garva, Genius Bridge Technologies" /></label>
          <label className="block"><span className={label}>Write emails for scores from</span><input type="number" min="0" max="100" value={f.minScore} onChange={set('minScore')} className={input} /></label>
        </div>
        <label className="block"><span className={label}>Claude model</span>
          <select value={f.model} onChange={set('model')} className={input}>{(data.models || []).map((m) => <option key={m} value={m}>{MODEL_NAME[m] || m}</option>)}</select>
        </label>
        <label className="block"><span className={label}>Apollo.io API key (for people search)</span><input value={f.apollo} onChange={set('apollo')} className={input} placeholder="Paste the key from Apollo → Settings → API keys" autoComplete="off" /></label>
        <p className="text-[12.5px] text-slate-500">The key is stored encrypted on the server and never shown again. The Claude key comes from AI Hub; Instagram from Social → Accounts.</p>
      </div>
    </Modal>
  );
}

function ImportWindow({ onClose, onStarted }) {
  const toast = useToast();
  const [rows, setRows] = useState(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const pick = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const r = rowsFromCsv(text);
    setRows(r); setName(file.name.replace(/\.(csv|tsv|txt)$/i, ''));
    if (!r.length) toast.error('No rows with a company name. The first line must have column names like Company, Name, Email, Website.');
  };
  const go = async () => {
    setBusy(true);
    const r = await api('crewImport', { name, rows });
    setBusy(false);
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not import'); return; }
    toast.success(r.message); onStarted(r.data.id);
  };
  return (
    <Modal title="Import your own list" onClose={onClose} footer={<><Btn onClick={onClose}>Cancel</Btn><Btn primary onClick={go} disabled={busy || !rows?.length}>{busy && <Loader2 size={15} className="animate-spin" />} Import {rows?.length ? rows.length : ''}</Btn></>}>
      <p className="text-[13.5px] text-slate-600 dark:text-slate-300">A CSV file from Excel, Google Sheets, Apollo or Sales Navigator tools. Column names the crew understands: Company, Name (or First name and Last name), Title, Email, Phone, Website, City, LinkedIn, Instagram.</p>
      <label className="mt-3 flex items-center justify-center gap-2 h-24 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-600 cursor-pointer hover:bg-slate-50 dark:hover:bg-white/5 text-[14px] font-bold text-slate-700 dark:text-slate-200">
        <Upload size={18} /> {rows ? `${rows.length} rows read. Pick another file` : 'Choose a CSV file'}
        <input type="file" accept=".csv,.tsv,.txt,text/csv" className="sr-only" onChange={pick} />
      </label>
      {rows?.length > 0 && <>
        <label className="block mt-3"><span className={label}>Name this list</span><input value={name} onChange={(e) => setName(e.target.value)} className={input} /></label>
        <p className="mt-2 text-[12.5px] text-slate-500">First rows: {rows.slice(0, 3).map((r) => r.company).join(', ')}{rows.length > 3 ? '…' : ''}</p>
      </>}
    </Modal>
  );
}

/* ------------------------------------------------------------------ the screen */
export default function SalesCrew() {
  const toast = useToast();
  const [data, setData] = useState(null);
  const [query, setQuery] = useState('');
  const [source, setSource] = useState('places');
  const [limit, setLimit] = useState(20);
  const [starting, setStarting] = useState(false);
  const [runId, setRunId] = useState(0);         // the search shown in the agent cards
  const [run, setRun] = useState(null);
  const [filter, setFilter] = useState({ run: 0, tab: 'drafted', q: '' });
  const [leads, setLeads] = useState(null);
  const [open, setOpen] = useState(null);
  const [win, setWin] = useState('');

  const load = useCallback(async () => {
    const r = await api('crewInit');
    if (r?.error !== 'False') { setData({ denied: r?.message || 'Could not open AI Sales Crew' }); return; }
    setData(r.data);
    setRunId((cur) => cur || r.data.runs?.[0]?.id || 0);
  }, []);
  useEffect(() => { load(); }, [load]);

  const loadLeads = useCallback(async () => {
    const r = await api('crewLeads', { run: filter.run || undefined, stage: filter.tab === 'hot' ? undefined : filter.tab || undefined, hot: filter.tab === 'hot', q: filter.q });
    if (r?.error === 'False') setLeads(r.data.leads);
  }, [filter]);
  useEffect(() => { const t = setTimeout(loadLeads, filter.q ? 300 : 0); return () => clearTimeout(t); }, [loadLeads, filter.q]);

  // follow the search that is running
  const pollRef = useRef(null);
  useEffect(() => {
    if (!runId) { setRun(null); return undefined; }
    let alive = true; let tick = 0;
    const step = async () => {
      const r = await api('crewRun', { id: runId });
      if (!alive) return;
      if (r?.error === 'False') {
        setRun(r.data);
        if (r.data.status === 'running') {
          if (++tick % 2 === 0) loadLeads();
          pollRef.current = setTimeout(step, 2500);
        } else if (tick) { loadLeads(); load(); }
      }
    };
    step();
    return () => { alive = false; clearTimeout(pollRef.current); };
  }, [runId]); // eslint-disable-line react-hooks/exhaustive-deps

  const start = async () => {
    if (query.trim().length < 3) { toast.error('Type who to look for, for example "dentists in Dallas TX"'); return; }
    setStarting(true);
    const r = await api('crewStart', { query, source, limit });
    setStarting(false);
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not start'); return; }
    toast.success(r.message);
    begin(r.data.id);
  };
  const begin = (id) => { setWin(''); setRunId(id); setFilter({ run: id, tab: '', q: '' }); load(); };
  const stop = async () => {
    const r = await api('crewStop', { id: runId });
    if (r?.error === 'False') { toast.success(r.message); setRun((x) => x && { ...x, status: 'stopped' }); load(); }
  };
  const exportCsv = () => {
    const head = ['Company', 'Person', 'Title', 'Email', 'Phone', 'Website', 'Address', 'LinkedIn', 'Instagram', 'Stage', 'Score', 'Why', 'Subject', 'Email text'];
    const lines = [head.join(','), ...(leads || []).map((l) => [l.company, l.person, l.title, l.email, l.phone, l.website, l.address, l.linkedin, l.instagram, STAGE[l.stage]?.name, l.score, l.reason, l.subject, l.draft].map(csvCell).join(','))];
    downloadBlob(new Blob([`﻿${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8' }), `AI Sales Crew leads ${new Date().toISOString().slice(0, 10)}.csv`);
  };

  const ready = data?.ready || {};
  const working = run?.status === 'running';
  const cardState = (have, total) => (working ? (have >= total && total > 0 ? 'done' : 'working') : run ? (have > 0 ? 'done' : '') : '');
  const runs = data?.runs || [];
  const stageCounts = data?.stages || {};
  const fits = (l) => (filter.tab === 'hot' ? l.score >= 80 : !filter.tab || filter.tab === l.stage);
  const changed = (l, leave) => { setLeads((xs) => (xs || []).map((x) => (x.id === l.id ? { ...x, ...l } : x)).filter((x) => x.id !== l.id || fits(x))); if (leave) setOpen(null); else setOpen((o) => (o ? { ...o, ...l } : o)); load(); };

  const chips = [
    ['Google Places', ready.places, 'Set GOOGLE_PLACES_API_KEY on the server'],
    ['Claude', ready.claude, 'Install Claude in AI Hub', '/Agents'],
    ['Instagram', ready.instagram, 'Connect Instagram in Social', '/Social?view=accounts'],
    ['Apollo.io', ready.apollo, data?.canSetUp ? 'Add the key in Crew settings' : 'Ask your Admin to add the key'],
  ];

  if (data?.denied) return <div className="p-6"><p className={cx(softCard, 'p-6 text-[15px]')}>{data.denied}</p></div>;

  return (
    <div className="p-3 sm:p-6 space-y-5 max-w-[1500px] mx-auto">
      <PageHero icon={Bot} eyebrow="CRM" title="AI Sales Crew"
        text="Type who to look for. The crew finds the businesses, checks their website and Instagram, scores each one and writes a personal first email. You read and approve every email."
        actions={<>
          <button type="button" className={heroQuietBtn} onClick={() => setWin('import')}><Upload size={17} /> Import list</button>
          {data?.canSetUp && <button type="button" className={heroQuietBtn} onClick={() => setWin('settings')}><Settings2 size={17} /> Crew settings</button>}
        </>}>
        <div className="flex flex-wrap gap-2 items-stretch">
          <div className="flex-1 min-w-[260px] relative">
            <Search size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && start()} aria-label="Who should the crew look for?"
              placeholder={source === 'apollo' ? 'e.g. IT recruiting manager Texas' : 'e.g. dentists in Dallas TX, bakeries in Pune'}
              className="h-11 w-full pl-10 pr-3 rounded-xl bg-white text-slate-900 text-[15px] outline-none placeholder:text-slate-400" />
          </div>
          <select value={source} onChange={(e) => setSource(e.target.value)} aria-label="Where to look" className="h-11 px-3 rounded-xl bg-white text-slate-900 text-[14px] font-bold outline-none">
            <option value="places">Google Places (businesses)</option>
            <option value="apollo">Apollo.io (people)</option>
          </select>
          <select value={limit} onChange={(e) => setLimit(Number(e.target.value))} aria-label="How many" className="h-11 px-3 rounded-xl bg-white text-slate-900 text-[14px] font-bold outline-none">
            {[10, 20, 40, 60].map((n) => <option key={n} value={n}>{n} leads</option>)}
          </select>
          <button type="button" className={heroMainBtn} onClick={start} disabled={starting || working}>{starting ? <Loader2 size={18} className="animate-spin" /> : <Bot size={18} />} {working ? 'Crew is working…' : 'Start the crew'}</button>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {chips.map(([name, okk, fix, to]) => (okk
            ? <span key={name} className="px-2.5 py-1 rounded-lg bg-white/15 text-[12.5px] font-bold inline-flex items-center gap-1"><Check size={13} /> {name}</span>
            : to ? <Link key={name} to={to} title={fix} className="px-2.5 py-1 rounded-lg bg-amber-400/90 text-amber-950 text-[12.5px] font-bold inline-flex items-center gap-1 hover:bg-amber-300"><X size={13} /> {name}: {fix}</Link>
              : <span key={name} title={fix} className="px-2.5 py-1 rounded-lg bg-white/10 text-white/80 text-[12.5px] font-bold inline-flex items-center gap-1"><X size={13} /> {name}{name === 'Apollo.io' ? ' (optional)' : ''}</span>))}
        </div>
      </PageHero>

      {/* the six agents, for the search picked here */}
      <section aria-label="The crew">
        <div className="flex flex-wrap items-center gap-2 mb-3">
          <h2 className="text-[17px] font-black text-slate-900 dark:text-white">The crew</h2>
          {run && <span className="text-[13px] text-slate-500 truncate max-w-[50ch]">“{run.query}” · {SOURCE[run.source]} · {when(run.at)}</span>}
          {run?.status === 'failed' && <span className="text-[13px] font-bold text-red-600">{run.error}</span>}
          {run?.status === 'stopped' && <span className="text-[13px] font-bold text-slate-500">Stopped</span>}
          <span className="flex-1" />
          {working && <Btn onClick={stop}><Square size={14} /> Stop</Btn>}
          {runs.length > 0 && (
            <select value={runId} onChange={(e) => { const id = Number(e.target.value); setRunId(id); setFilter((x) => ({ ...x, run: id })); }} aria-label="Pick a search" className="h-9 px-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c] text-[13.5px] font-bold max-w-[280px]">
              {runs.map((r) => <option key={r.id} value={r.id}>{r.query} ({r.found})</option>)}
            </select>
          )}
        </div>
        <div className="grid gap-3 grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6">
          <AgentCard n="01" icon={Search} name="Lead Finder" value={run?.found} unit="found" what={run ? `from ${SOURCE[run.source]}` : 'Google Places, Apollo or your list'} state={cardState(run?.found, 1)} />
          <AgentCard n="02" icon={Globe} name="Lead Checker" value={run?.checked} unit="checked" what="Website, phones, Instagram" state={cardState(run?.checked, run?.found)} />
          <AgentCard n="03" icon={MailCheck} name="DM Writer" value={run?.drafted} unit="emails" what={run ? `${run.hot} hot leads (80+)` : 'Score out of 100 and a personal email'} state={cardState(run?.drafted, 1)} />
          <AgentCard n="04" icon={Repeat} name="Follow-up Bot" soon what="Day 3, 7 and 14 follow-ups that stop when they reply" />
          <AgentCard n="05" icon={CalendarCheck} name="Call Booker" soon what="Reads replies; a yes gets a Google Meet call" />
          <AgentCard n="06" icon={Database} name="CRM Updater" value={(stageCounts.approved || 0)} unit="approved" what={`${stageCounts.drafted || 0} waiting for you`} state={stageCounts.approved ? 'done' : ''} />
        </div>
      </section>

      {/* the leads */}
      <section className={cx(softCard, 'p-4 sm:p-5')} aria-label="Leads">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-[17px] font-black text-slate-900 dark:text-white mr-2">Leads</h2>
          <div role="tablist" className="flex flex-wrap gap-1">
            {TABS.map(([k, name]) => (
              <button key={k || 'all'} type="button" role="tab" aria-selected={filter.tab === k} onClick={() => setFilter((x) => ({ ...x, tab: k }))}
                className={cx('h-8 px-3 rounded-lg text-[13px] font-bold cursor-pointer', filter.tab === k ? 'bg-brand-800 text-white' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10')}>
                {name}{k && k !== 'hot' && stageCounts[k] ? ` ${stageCounts[k]}` : ''}
              </button>
            ))}
          </div>
          <span className="flex-1" />
          <select value={filter.run} onChange={(e) => setFilter((x) => ({ ...x, run: Number(e.target.value) }))} aria-label="Which search" className="h-9 px-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c] text-[13.5px] max-w-[220px]">
            <option value={0}>All searches</option>
            {runs.map((r) => <option key={r.id} value={r.id}>{r.query}</option>)}
          </select>
          <input value={filter.q} onChange={(e) => setFilter((x) => ({ ...x, q: e.target.value }))} placeholder="Search leads" aria-label="Search leads" className={cx(input.replace('h-10 w-full', 'h-9 w-[180px]'))} />
          <Btn onClick={exportCsv} disabled={!leads?.length}><Download size={15} /> Export</Btn>
        </div>

        {!leads ? <p className="py-10 text-center text-slate-500"><Loader2 className="inline animate-spin" size={18} /> Loading…</p>
          : !leads.length ? (
            <div className="py-12 text-center">
              <Bot size={34} className="mx-auto text-slate-300" />
              <p className="mt-2 text-[15px] font-bold text-slate-700 dark:text-slate-200">{working ? 'The crew is working. Leads show up here as they are checked.' : 'No leads here yet'}</p>
              {!working && <p className="text-[13.5px] text-slate-500">Type who to look for above and press Start the crew, or import your own list.</p>}
            </div>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
              {leads.map((l) => (
                <li key={l.id}>
                  <button type="button" onClick={() => setOpen(l)} className="w-full text-left py-3 px-1 flex items-center gap-3 hover:bg-slate-50 dark:hover:bg-white/5 rounded-lg cursor-pointer">
                    <span className={cx('w-12 h-12 rounded-xl flex flex-col items-center justify-center shrink-0 font-black text-[16px]', scoreTone(l.score))}>{l.score ?? '–'}{l.score >= 80 && <Flame size={11} />}</span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2 min-w-0">
                        <span className="text-[15px] font-black text-slate-900 dark:text-white truncate">{l.company}</span>
                        <span className={cx('px-1.5 py-0.5 rounded-md text-[11.5px] font-bold shrink-0', STAGE[l.stage]?.tone)}>{STAGE[l.stage]?.name}</span>
                      </span>
                      <span className="block text-[13px] text-slate-500 truncate">{[l.person && `${l.person}${l.title ? `, ${l.title}` : ''}`, l.address].filter(Boolean).join(' · ') || SOURCE[l.source]}</span>
                      <span className="mt-1 flex flex-wrap gap-1.5 text-[11.5px] font-bold">
                        {l.web && (!l.web.has ? <span className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-200">No website</span>
                          : l.web.opens === false ? <span className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-200">Website down</span>
                            : <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300 inline-flex items-center gap-1"><Globe size={11} />{l.web.mobile ? 'Phone-ready' : 'Not phone-ready'}</span>)}
                        {l.ig && !l.ig.unreadable && <span className="px-1.5 py-0.5 rounded bg-pink-50 text-pink-700 dark:bg-pink-950/50 dark:text-pink-200 inline-flex items-center gap-1"><Camera size={11} />{short(l.ig.followers)}</span>}
                        {l.google?.rating && <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-200 inline-flex items-center gap-1"><Star size={11} />{l.google.rating} ({l.google.reviews})</span>}
                        {l.email ? <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-200 inline-flex items-center gap-1"><Mail size={11} />Email</span>
                          : l.stage !== 'found' && <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 dark:bg-white/10">No email</span>}
                        {l.problem && <span className="px-1.5 py-0.5 rounded bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-200 truncate max-w-[40ch]">{l.problem}</span>}
                      </span>
                    </span>
                    {l.reason && <span className="hidden lg:block w-[34%] text-[13px] text-slate-600 dark:text-slate-300 line-clamp-2">{l.reason}</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        <p className="mt-3 text-[12px] text-slate-500 flex items-center gap-1.5"><ShieldCheck size={14} /> Nothing is sent from here. Approve an email, then copy it or open it in your email. Sending and follow-ups come next.</p>
      </section>

      {open && <LeadWindow lead={open} sender={data?.settings?.sender} onClose={() => setOpen(null)} onChanged={changed}
        onRemoved={(id) => { setLeads((xs) => xs.filter((x) => x.id !== id)); setOpen(null); load(); }} />}
      {win === 'settings' && <SettingsWindow data={data} onClose={() => setWin('')} onSaved={() => { setWin(''); load(); }} />}
      {win === 'import' && <ImportWindow onClose={() => setWin('')} onStarted={begin} />}
    </div>
  );
}
