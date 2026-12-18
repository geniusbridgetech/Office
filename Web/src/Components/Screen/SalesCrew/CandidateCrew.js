import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bot, Search, Upload, Settings2, Loader2, Square, FileText, MailCheck, Database, Check, X, RotateCcw, Copy, Mail, Trash2, Download,
  ShieldCheck, Flame, MapPin, Phone, Link2, ExternalLink, Briefcase, GraduationCap, UserPlus, MessageCircle, FileUp, Users,
} from 'lucide-react';
import { api, Btn, Modal, cx, downloadBlob } from '../Office/officeCommon';
import PageHero, { heroMainBtn, heroQuietBtn, softCard } from '../../Utils/PageHero';
import { useToast } from '../../context/ToastContext';
import { input, area, label, AgentCard, scoreTone, parseCsv, csvCell, when } from './crewCommon';

/**
 * AI Sales Crew, Candidates mode. Type a role and a place ("Java Developer, Texas"): the crew finds US IT resumes
 * (public resumes on the web, Apollo.io, CV files or a CSV list), reads each one, scores it for the roles we place
 * and writes a LinkedIn note, an email and a WhatsApp message. A person approves each one and moves the good ones
 * into Sales, which starts their Pipeline record. Nothing is sent from here.
 */
const STAGE = {
  found: { name: 'Found', tone: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200' },
  read: { name: 'Read', tone: 'bg-sky-100 text-sky-800 dark:bg-sky-900/50 dark:text-sky-200' },
  drafted: { name: 'To approve', tone: 'bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-100' },
  approved: { name: 'Approved', tone: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200' },
  moved: { name: 'In Sales', tone: 'bg-brand-100 text-brand-800 dark:bg-brand-900/50 dark:text-brand-200' },
  skipped: { name: 'Skipped', tone: 'bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300' },
};
const TABS = [['', 'All'], ['drafted', 'To approve'], ['hot', 'Hot (80+)'], ['approved', 'Approved'], ['moved', 'In Sales'], ['read', 'Read'], ['skipped', 'Skipped']];
const SOURCE = { web: 'Public resumes', apollo: 'Apollo.io', file: 'CV files', csv: 'Your list' };
const money = (n) => (n == null ? '' : n < 0.01 ? `$${n.toFixed(4)}` : `$${n.toFixed(2)}`);
const MODEL_NAME = { 'claude-haiku-5-5': 'Claude Haiku 5.5 (lowest cost, recommended)', 'claude-sonnet-5-5': 'Claude Sonnet 5.5 (better writing)', 'claude-opus-5-5': 'Claude Opus 5.5 (best, highest cost)' };

/* ------------------------------------------------------------------ CSV of candidates */
const COLS = {
  name: ['name', 'full name', 'candidate', 'candidate name'], first: ['first name', 'firstname'], last: ['last name', 'lastname', 'surname'],
  title: ['title', 'job title', 'current title', 'position', 'headline', 'role'], company: ['company', 'current company', 'employer'],
  email: ['email', 'email address', 'e-mail', 'personal email', 'work email'], phone: ['phone', 'phone number', 'mobile', 'contact number', 'cell'],
  linkedin: ['linkedin', 'linkedin url', 'linkedin profile', 'profile url'], location: ['location', 'city', 'city, state', 'address', 'state'],
  skills: ['skills', 'key skills', 'technologies'], experience: ['experience', 'years of experience', 'total experience'], url: ['resume', 'resume url', 'cv', 'url'],
};
const rowsFromCsv = (text) => {
  const all = parseCsv(text);
  if (all.length < 2) return [];
  const head = all[0].map((h) => String(h).trim().toLowerCase());
  const idx = Object.fromEntries(Object.keys(COLS).map((k) => [k, head.findIndex((h) => COLS[k].includes(h))]));
  return all.slice(1).map((r) => {
    const g = (k) => (idx[k] >= 0 ? String(r[idx[k]] || '').trim() : '');
    return { name: g('name') || [g('first'), g('last')].filter(Boolean).join(' '), title: g('title'), company: g('company'), email: g('email'), phone: g('phone'), linkedin: g('linkedin'), location: g('location'), skills: g('skills'), experience: g('experience'), url: g('url') };
  }).filter((x) => x.name);
};
const asBase64 = (file) => new Promise((ok, bad) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = bad; r.readAsDataURL(file); });

const Chip = ({ tone, icon: Icon, children }) => <span className={cx('px-1.5 py-0.5 rounded inline-flex items-center gap-1', tone)}>{Icon && <Icon size={11} />}{children}</span>;
const copyText = async (toast, text, what) => { try { await navigator.clipboard.writeText(text); toast.success(`${what} copied`); } catch { toast.error('Could not copy'); } };

/* ------------------------------------------------------------------ one candidate */
function CandidateWindow({ lead, sender, onClose, onChanged, onRemoved }) {
  const toast = useToast();
  const pick = (l) => ({ name: l.name || '', email: l.email || '', phone: l.phone || '', linkedin: l.linkedin || '', li_note: l.li_note || '', subject: l.subject || '', email_body: l.email_body || '', whatsapp: l.whatsapp || '', note: l.note || '' });
  const [f, setF] = useState(pick(lead));
  const [busy, setBusy] = useState('');
  useEffect(() => { setF(pick(lead)); }, [lead]);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const moved = lead.stage === 'moved';
  const call = async (what, endpoint, payload) => {
    setBusy(what);
    const r = await api(endpoint, payload);
    setBusy('');
    return r;
  };
  const save = async (stage) => {
    const r = await call(stage || 'save', 'candLeadSave', { id: lead.id, ...f, ...(stage ? { stage } : {}) });
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not save'); return; }
    toast.success(r.message); onChanged(r.data, !!stage);
  };
  const redo = async () => {
    const r = await call('redo', 'candLeadRedo', { id: lead.id });
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not redo it'); return; }
    toast.success(r.message); onChanged(r.data, false);
  };
  const move = async (allowDuplicate = false) => {
    // keep the edits first, so Sales gets the corrected name, phone and email
    const s = await call('move', 'candLeadSave', { id: lead.id, ...f });
    if (s?.error !== 'False') { toast.error(s?.message || 'Could not save'); return; }
    const r = await call('move', 'candMove', { id: lead.id, allowDuplicate });
    if (r?.duplicate) { if (window.confirm(`${r.message}\n\nAdd to Sales anyway?`)) move(true); return; }
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not add to Sales'); return; }
    toast.success(r.message); onChanged(r.data, true);
  };
  const remove = async () => {
    if (!window.confirm(`Remove ${lead.name || 'this candidate'} from your list?`)) return;
    const r = await api('candLeadRemove', { id: lead.id });
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not remove'); return; }
    onRemoved(lead.id);
  };
  const jobs = lead.profile?.jobs || [];
  const edu = lead.profile?.education || [];
  const mailto = `mailto:${encodeURIComponent(f.email)}?subject=${encodeURIComponent(f.subject)}&body=${encodeURIComponent(f.email_body)}`;
  const wa = `https://wa.me/${String(f.phone).replace(/\D/g, '').replace(/^(\d{10})$/, '1$1')}?text=${encodeURIComponent(f.whatsapp)}`;

  return (
    <Modal wide title={lead.name || lead.headline || 'Candidate'} onClose={onClose}
      footer={moved ? <Btn onClick={onClose}>Close</Btn> : <>
        <Btn onClick={remove} className="mr-auto text-red-600"><Trash2 size={15} /> Remove</Btn>
        <Btn onClick={() => save('skipped')} disabled={!!busy}><X size={15} /> Skip</Btn>
        <Btn onClick={() => save()} disabled={!!busy}>{busy === 'save' && <Loader2 size={15} className="animate-spin" />} Save</Btn>
        {lead.stage !== 'approved' && <Btn onClick={() => save('approved')} disabled={!!busy || !(f.li_note || f.email_body || f.whatsapp)}>{busy === 'approved' ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />} Approve</Btn>}
        <Btn primary onClick={() => move()} disabled={!!busy || !f.name.trim()}>{busy === 'move' ? <Loader2 size={15} className="animate-spin" /> : <UserPlus size={15} />} Move to Sales</Btn>
      </>}>
      <div className="flex flex-wrap items-center gap-2 -mt-1">
        <span className={cx('px-2 py-0.5 rounded-md text-[12px] font-bold', STAGE[lead.stage]?.tone)}>{STAGE[lead.stage]?.name || lead.stage}</span>
        <span className={cx('px-2 py-0.5 rounded-md text-[12px] font-black', scoreTone(lead.score))}>{lead.score == null ? 'No score' : `${lead.score}/100`}</span>
        {lead.score >= 80 && lead.stage !== 'skipped' && <span className="px-2 py-0.5 rounded-md text-[12px] font-black bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-200 inline-flex items-center gap-1"><Flame size={12} /> HOT</span>}
        <span className="text-[12px] text-slate-500">from {SOURCE[lead.source] || lead.source}</span>
        {lead.url && <a href={lead.url} target="_blank" rel="noreferrer" className="text-[12.5px] font-bold text-brand-700 dark:text-brand-300 hover:underline inline-flex items-center gap-1"><FileText size={13} /> Open the resume <ExternalLink size={11} /></a>}
      </div>
      {lead.reason && <p className="mt-2 text-[13.5px] text-slate-700 dark:text-slate-300"><b>Why:</b> {lead.reason}</p>}
      {lead.looking && <p className="mt-1 text-[13.5px] text-emerald-700 dark:text-emerald-300"><b>Looking:</b> {lead.looking}</p>}
      {lead.problem && <p className="mt-1 text-[13px] text-red-600">{lead.problem}</p>}
      {moved && <p className="mt-2 text-[13.5px] font-bold text-brand-700 dark:text-brand-300">In Sales{lead.sales_id ? ` (entry #${lead.sales_id})` : ''}. Follow up from the <Link to="/Sales" className="underline">Sales screen</Link>.</p>}

      <div className="mt-3 grid gap-2 sm:grid-cols-2 text-[13px]">
        <div className="rounded-xl bg-slate-50 dark:bg-white/5 p-3 space-y-1.5">
          <p className="font-black text-slate-800 dark:text-slate-100">Profile</p>
          {lead.headline && <p>{lead.headline}</p>}
          {lead.location && <p className="flex gap-1.5"><MapPin size={14} className="mt-0.5 shrink-0 text-slate-400" />{lead.location}</p>}
          {lead.years != null && <p><b>{lead.years} years</b> of experience</p>}
          {lead.visa && <p>Work authorization: <b>{lead.visa}</b></p>}
          {lead.skills?.length > 0 && <p className="flex flex-wrap gap-1 pt-1">{lead.skills.map((s) => <span key={s} className="px-1.5 py-0.5 rounded bg-white dark:bg-white/10 border border-slate-200 dark:border-white/10 text-[12px]">{s}</span>)}</p>}
        </div>
        <div className="rounded-xl bg-slate-50 dark:bg-white/5 p-3 space-y-1.5">
          <p className="font-black text-slate-800 dark:text-slate-100 flex items-center gap-1.5"><Briefcase size={14} /> Work</p>
          {!jobs.length && !lead.current_title && <p className="text-slate-500">{lead.stage === 'found' ? 'Not read yet' : 'Not in the resume'}</p>}
          {!jobs.length && lead.current_title && <p><b>{lead.current_title}</b>{lead.current_company ? ` at ${lead.current_company}` : ''}</p>}
          {jobs.slice(0, 5).map((j, i) => <p key={i}><b>{j.title}</b>{j.company ? ` at ${j.company}` : ''} <span className="text-slate-500">· {[j.start, j.end].filter(Boolean).join(' – ')}</span></p>)}
          {edu.length > 0 && <p className="pt-1 flex gap-1.5"><GraduationCap size={14} className="mt-0.5 shrink-0 text-slate-400" />{edu.map((e) => [e.degree, e.school, e.year].filter(Boolean).join(', ')).join(' · ')}</p>}
        </div>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className="block"><span className={label}>Name</span><input value={f.name} onChange={set('name')} disabled={moved} className={input} /></label>
        <label className="block"><span className={label}>Phone</span><input value={f.phone} onChange={set('phone')} disabled={moved} className={input} placeholder="Not on the resume" /></label>
        <label className="block"><span className={label}>Email</span><input type="email" value={f.email} onChange={set('email')} disabled={moved} className={input} placeholder="Not on the resume" /></label>
        <label className="block"><span className={label}>LinkedIn</span><input value={f.linkedin} onChange={set('linkedin')} disabled={moved} className={input} placeholder="https://www.linkedin.com/in/…" /></label>
      </div>

      <div className="mt-4 space-y-3">
        <div>
          <label className="block"><span className={label}>LinkedIn connection note <span className="font-normal text-slate-500">({f.li_note.length}/300)</span></span><textarea value={f.li_note} onChange={set('li_note')} disabled={moved} maxLength={300} className={area.replace('min-h-[180px]', 'min-h-[80px]')} /></label>
          <div className="mt-1.5 flex flex-wrap gap-2">
            <Btn onClick={() => copyText(toast, f.li_note, 'Note')} disabled={!f.li_note}><Copy size={15} /> Copy note</Btn>
            {f.linkedin && <a href={f.linkedin} target="_blank" rel="noreferrer" className="h-9 px-3.5 rounded-lg text-[14px] font-bold inline-flex items-center gap-1.5 border border-slate-300 dark:border-slate-600 hover:bg-slate-50 dark:hover:bg-white/5"><Link2 size={15} /> Open LinkedIn</a>}
          </div>
        </div>
        <label className="block"><span className={label}>Email subject</span><input value={f.subject} onChange={set('subject')} disabled={moved} className={input} placeholder={lead.score == null ? 'Not written yet' : 'Score below your setting: press Read again and rewrite'} /></label>
        <div>
          <label className="block"><span className={label}>Email</span><textarea value={f.email_body} onChange={set('email_body')} disabled={moved} className={area} /></label>
          <div className="mt-1.5 flex flex-wrap gap-2">
            <Btn onClick={() => copyText(toast, `Subject: ${f.subject}\n\n${f.email_body}`, 'Email')} disabled={!f.email_body}><Copy size={15} /> Copy email</Btn>
            <a href={mailto} className={cx('h-9 px-3.5 rounded-lg text-[14px] font-bold inline-flex items-center gap-1.5 border border-slate-300 dark:border-slate-600 hover:bg-slate-50 dark:hover:bg-white/5', !(f.email && f.email_body) && 'pointer-events-none opacity-50')}><Mail size={15} /> Open in my email</a>
          </div>
        </div>
        <div>
          <label className="block"><span className={label}>WhatsApp message</span><textarea value={f.whatsapp} onChange={set('whatsapp')} disabled={moved} className={area.replace('min-h-[180px]', 'min-h-[80px]')} /></label>
          <div className="mt-1.5 flex flex-wrap gap-2">
            <Btn onClick={() => copyText(toast, f.whatsapp, 'WhatsApp message')} disabled={!f.whatsapp}><Copy size={15} /> Copy</Btn>
            <a href={wa} target="_blank" rel="noreferrer" className={cx('h-9 px-3.5 rounded-lg text-[14px] font-bold inline-flex items-center gap-1.5 border border-slate-300 dark:border-slate-600 hover:bg-slate-50 dark:hover:bg-white/5', !(f.phone && f.whatsapp) && 'pointer-events-none opacity-50')}><MessageCircle size={15} /> Open WhatsApp</a>
          </div>
        </div>
        {!sender && !moved && <p className="text-[12.5px] text-amber-700 dark:text-amber-300">Tip: add the sender's name in Crew settings so emails are signed for you.</p>}
        {!moved && <Btn onClick={redo} disabled={!!busy}>{busy === 'redo' ? <Loader2 size={15} className="animate-spin" /> : <RotateCcw size={15} />} Read again and rewrite</Btn>}
        <label className="block"><span className={label}>Your note</span><input value={f.note} onChange={set('note')} disabled={moved} className={input} /></label>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ settings */
function SettingsWindow({ data, onClose, onSaved }) {
  const toast = useToast();
  const s = data.settings || {};
  const [f, setF] = useState({ provider: s.provider || 'brave', searchKey: s.searchKey || '', pitch: s.pitch || '', roles: s.roles || '', sender: s.sender || '', model: s.model || '', minScore: s.minScore ?? 50 });
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const save = async () => {
    setBusy(true);
    const r = await api('candSaveSettings', f);
    setBusy(false);
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not save'); return; }
    toast.success(r.message); onSaved();
  };
  return (
    <Modal wide title="Candidate crew settings" onClose={onClose} footer={<><Btn onClick={onClose}>Cancel</Btn><Btn primary onClick={save} disabled={busy}>{busy && <Loader2 size={15} className="animate-spin" />} Save</Btn></>}>
      <div className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-[200px_1fr]">
          <label className="block"><span className={label}>Web search</span>
            <select value={f.provider} onChange={set('provider')} className={input}><option value="brave">Brave Search API</option><option value="serper">Serper (Google results)</option></select>
          </label>
          <label className="block"><span className={label}>Its API key</span><input value={f.searchKey} onChange={set('searchKey')} className={input} autoComplete="off"
            placeholder={f.provider === 'serper' ? 'From serper.dev → API key' : 'From api-dashboard.search.brave.com → API keys'} /></label>
        </div>
        <label className="block"><span className={label}>The IT roles we place (the crew scores for these)</span><input value={f.roles} onChange={set('roles')} className={input} /></label>
        <label className="block"><span className={label}>What we offer job seekers</span><textarea value={f.pitch} onChange={set('pitch')} className={area.replace('min-h-[180px]', 'min-h-[100px]')} /></label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block"><span className={label}>Sign messages as</span><input value={f.sender} onChange={set('sender')} className={input} placeholder="Your name, Genius Bridge Technologies" /></label>
          <label className="block"><span className={label}>Write messages for scores from</span><input type="number" min="0" max="100" value={f.minScore} onChange={set('minScore')} className={input} /></label>
        </div>
        <label className="block"><span className={label}>Claude model</span>
          <select value={f.model} onChange={set('model')} className={input}>{(data.models || []).map((m) => <option key={m.id} value={m.id}>{MODEL_NAME[m.id] || m.id}{m.perResume != null ? ` · about ${money(m.perResume)} a resume` : ''}</option>)}</select>
        </label>
        <p className="text-[12.5px] text-slate-500">Keys are stored encrypted on the server and never shown again. The Apollo.io key is the one in the business crew's settings; the Claude key comes from AI Hub.</p>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ CV files and CSV lists */
function UploadWindow({ onClose, onStarted }) {
  const toast = useToast();
  const [files, setFiles] = useState([]);
  const [rows, setRows] = useState(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const pickCvs = (e) => {
    const list = [...(e.target.files || [])];
    const big = list.filter((x) => x.size > 5 * 1024 * 1024);
    if (big.length) toast.error(`${big.length} file(s) are bigger than 5 MB and were left out.`);
    const okFiles = list.filter((x) => x.size <= 5 * 1024 * 1024).slice(0, 20);
    if (list.length > 20) toast.error('Up to 20 CV files at a time.');
    setFiles(okFiles); setRows(null); setName(okFiles.length ? `${okFiles.length} CV files` : '');
  };
  const pickCsv = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const r = rowsFromCsv(await file.text());
    setRows(r); setFiles([]); setName(file.name.replace(/\.(csv|tsv|txt)$/i, ''));
    if (!r.length) toast.error('No rows with a name. The first line must have column names like Name, Title, Email, Phone, LinkedIn, Location.');
  };
  const go = async () => {
    setBusy(true);
    const payload = files.length ? { name, files: await Promise.all(files.map(async (x) => ({ name: x.name, data: await asBase64(x) }))) } : { name, rows };
    const r = await api('candUpload', payload);
    setBusy(false);
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not upload'); return; }
    toast.success(r.message); onStarted(r.data.id);
  };
  const box = 'flex items-center justify-center gap-2 h-24 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-600 cursor-pointer hover:bg-slate-50 dark:hover:bg-white/5 text-[14px] font-bold text-slate-700 dark:text-slate-200 text-center px-3';
  return (
    <Modal title="Add CVs or a candidate list" onClose={onClose}
      footer={<><Btn onClick={onClose}>Cancel</Btn><Btn primary onClick={go} disabled={busy || !(files.length || rows?.length)}>{busy && <Loader2 size={15} className="animate-spin" />} Add {files.length || rows?.length || ''}</Btn></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={box}><FileUp size={18} /> {files.length ? `${files.length} CVs chosen` : 'CV files (PDF or Word, up to 20)'}
          <input type="file" multiple accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" className="sr-only" onChange={pickCvs} />
        </label>
        <label className={box}><Upload size={18} /> {rows ? `${rows.length} rows read` : 'A CSV list (Obra, Monster, Dice, Indeed exports)'}
          <input type="file" accept=".csv,.tsv,.txt,text/csv" className="sr-only" onChange={pickCsv} />
        </label>
      </div>
      <p className="mt-2 text-[12.5px] text-slate-500">CSV column names the crew understands: Name (or First and Last name), Title, Company, Email, Phone, LinkedIn, Location, Skills, Experience, Resume URL.</p>
      {(files.length > 0 || rows?.length > 0) && <>
        <label className="block mt-3"><span className={label}>Name this batch</span><input value={name} onChange={(e) => setName(e.target.value)} className={input} /></label>
        <p className="mt-2 text-[12.5px] text-slate-500 truncate">{files.length ? files.map((x) => x.name).join(', ') : rows.slice(0, 3).map((x) => x.name).join(', ')}</p>
      </>}
    </Modal>
  );
}

/* ------------------------------------------------------------------ one row in the list */
function CandidateRow({ l, onOpen }) {
  const jobs = l.profile?.jobs || [];
  const edu = l.profile?.education?.[0];
  const current = jobs[0] || (l.current_title ? { title: l.current_title, company: l.current_company, start: l.current_since, end: 'Present' } : null);
  return (
    <li>
      <button type="button" onClick={() => onOpen(l)} className="w-full text-left py-3 px-1 flex gap-3 hover:bg-slate-50 dark:hover:bg-white/5 rounded-lg cursor-pointer">
        <span className={cx('w-12 h-12 rounded-xl flex flex-col items-center justify-center shrink-0 font-black text-[16px]', l.stage === 'skipped' ? 'bg-slate-200 text-slate-500 dark:bg-white/10' : scoreTone(l.score))}>{l.score ?? '–'}{l.score >= 80 && l.stage !== 'skipped' && <Flame size={11} />}</span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2 min-w-0">
            <span className="text-[15px] font-black text-slate-900 dark:text-white truncate">{l.name || l.headline || 'Not read yet'}</span>
            <span className={cx('px-1.5 py-0.5 rounded-md text-[11.5px] font-bold shrink-0', STAGE[l.stage]?.tone)}>{STAGE[l.stage]?.name}</span>
          </span>
          <span className="block text-[13px] text-slate-500 truncate">{[l.location, l.years != null && `${l.years} years`, SOURCE[l.source]].filter(Boolean).join(' · ')}</span>
          {current && <span className="block text-[13px] text-slate-700 dark:text-slate-300 truncate"><b>{current.title}</b>{current.company ? ` at ${current.company}` : ''}{current.start ? <span className="text-slate-500"> · {current.start} – {current.end || 'Present'}</span> : null}</span>}
          {jobs[1] && <span className="block text-[12.5px] text-slate-500 truncate">Before: {jobs.slice(1, 3).map((j) => `${j.title}${j.company ? ` at ${j.company}` : ''}`).join(' · ')}</span>}
          {edu && <span className="block text-[12.5px] text-slate-500 truncate">{[edu.degree, edu.school].filter(Boolean).join(', ')}</span>}
          <span className="mt-1 flex flex-wrap gap-1.5 text-[11.5px] font-bold">
            {l.email && <Chip tone="bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-200" icon={Mail}>Email</Chip>}
            {l.phone && <Chip tone="bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-200" icon={Phone}>Phone</Chip>}
            {l.linkedin && <Chip tone="bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-200" icon={Link2}>LinkedIn</Chip>}
            {l.stage !== 'found' && !l.email && !l.phone && !l.linkedin && <Chip tone="bg-slate-100 text-slate-500 dark:bg-white/10">No contact on the resume</Chip>}
            {l.visa && <Chip tone="bg-violet-50 text-violet-700 dark:bg-violet-950/50 dark:text-violet-200">{l.visa}</Chip>}
            {(l.skills || []).slice(0, 4).map((s) => <Chip key={s} tone="bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300">{s}</Chip>)}
            {l.problem && <Chip tone="bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-200">{l.problem}</Chip>}
          </span>
        </span>
        {(l.reason || l.looking) && <span className="hidden lg:block w-[32%] text-[13px] text-slate-600 dark:text-slate-300 line-clamp-3">{l.looking ? <b className="text-emerald-700 dark:text-emerald-300">{l.looking}. </b> : null}{l.reason}</span>}
      </button>
    </li>
  );
}

/* ------------------------------------------------------------------ the screen */
export default function CandidateCrew({ modeSwitch }) {
  const toast = useToast();
  const [data, setData] = useState(null);
  const [query, setQuery] = useState('');
  const [source, setSource] = useState('web');
  const [limit, setLimit] = useState(20);
  const [starting, setStarting] = useState(false);
  const [runId, setRunId] = useState(0);
  const [run, setRun] = useState(null);
  const [filter, setFilter] = useState({ run: 0, tab: 'drafted', q: '' });
  const [leads, setLeads] = useState(null);
  const [open, setOpen] = useState(null);
  const [win, setWin] = useState('');

  const load = useCallback(async () => {
    const r = await api('candInit');
    if (r?.error !== 'False') { setData({ denied: r?.message || 'Could not open the candidate crew' }); return; }
    setData(r.data);
    setRunId((cur) => cur || r.data.runs?.[0]?.id || 0);
  }, []);
  useEffect(() => { load(); }, [load]);

  const loadLeads = useCallback(async () => {
    const r = await api('candLeads', { run: filter.run || undefined, stage: filter.tab === 'hot' ? undefined : filter.tab || undefined, hot: filter.tab === 'hot', q: filter.q });
    if (r?.error === 'False') setLeads(r.data.leads);
  }, [filter]);
  useEffect(() => { const t = setTimeout(loadLeads, filter.q ? 300 : 0); return () => clearTimeout(t); }, [loadLeads, filter.q]);

  const pollRef = useRef(null);
  useEffect(() => {
    if (!runId) { setRun(null); return undefined; }
    let alive = true; let tick = 0;
    const step = async () => {
      const r = await api('candRun', { id: runId });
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

  const begin = (id) => { setWin(''); setRunId(id); setFilter({ run: id, tab: '', q: '' }); load(); };
  const start = async () => {
    if (query.trim().length < 3) { toast.error('Type the role and the place, for example "Java Developer, Texas"'); return; }
    setStarting(true);
    const r = await api('candStart', { query, source, limit });
    setStarting(false);
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not start'); return; }
    toast.success(r.message); begin(r.data.id);
  };
  const stop = async () => {
    const r = await api('candStop', { id: runId });
    if (r?.error === 'False') { toast.success(r.message); setRun((x) => x && { ...x, status: 'stopped' }); load(); }
  };
  const exportCsv = () => {
    const head = ['Name', 'Location', 'Years', 'Current title', 'Current company', 'Email', 'Phone', 'LinkedIn', 'Work authorization', 'Skills', 'Stage', 'Score', 'Why', 'Resume', 'LinkedIn note', 'Email subject', 'Email', 'WhatsApp'];
    const lines = [head.join(','), ...(leads || []).map((l) => [l.name, l.location, l.years, l.current_title, l.current_company, l.email, l.phone, l.linkedin, l.visa, (l.skills || []).join('; '), STAGE[l.stage]?.name, l.score, l.reason, l.url, l.li_note, l.subject, l.email_body, l.whatsapp].map(csvCell).join(','))];
    downloadBlob(new Blob([`﻿${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8' }), `Candidates ${new Date().toISOString().slice(0, 10)}.csv`);
  };

  const ready = data?.ready || {};
  const working = run?.status === 'running';
  const cardState = (have, total) => (working ? (have >= total && total > 0 ? 'done' : 'working') : run ? (have > 0 ? 'done' : '') : '');
  const runs = data?.runs || [];
  const stageCounts = data?.stages || {};
  const est = data?.estimate?.perResume;
  const fits = (l) => (filter.tab === 'hot' ? l.score >= 80 && l.stage !== 'skipped' : !filter.tab || filter.tab === l.stage);
  const changed = (l, leave) => { setLeads((xs) => (xs || []).map((x) => (x.id === l.id ? { ...x, ...l } : x)).filter((x) => x.id !== l.id || fits(x))); if (leave) setOpen(null); else setOpen((o) => (o ? { ...o, ...l } : o)); load(); };
  const needs = source === 'apollo' ? ready.apollo : ready.search;

  const chips = [
    ['Web search', ready.search, data?.canSetUp ? 'Add a Brave or Serper key in Crew settings' : 'Ask your Admin to add a search key'],
    ['Claude', ready.claude, 'Install Claude in AI Hub', '/Agents'],
    ['Apollo.io', ready.apollo, data?.canSetUp ? 'Add the key in the business crew settings' : 'Ask your Admin to add the key'],
  ];

  if (data?.denied) return <div className="p-6"><p className={cx(softCard, 'p-6 text-[15px]')}>{data.denied}</p></div>;

  return (
    <div className="p-3 sm:p-6 space-y-5 max-w-[1500px] mx-auto">
      <PageHero icon={Users} eyebrow="CRM" title="AI Sales Crew · Candidates"
        text="Type a role and a place. The crew finds US IT resumes, reads each one, scores it for the roles you place and writes a LinkedIn note, an email and a WhatsApp message. You approve each one and move the good ones into Sales."
        actions={<>
          {modeSwitch}
          <button type="button" className={heroQuietBtn} onClick={() => setWin('upload')}><FileUp size={17} /> Add CVs or a list</button>
          {data?.canSetUp && <button type="button" className={heroQuietBtn} onClick={() => setWin('settings')}><Settings2 size={17} /> Crew settings</button>}
        </>}>
        <div className="flex flex-wrap gap-2 items-stretch">
          <div className="flex-1 min-w-[260px] relative">
            <Search size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && start()} aria-label="Role and place"
              placeholder="e.g. Java Developer, Texas · QA Analyst, Houston" className="h-11 w-full pl-10 pr-3 rounded-xl bg-white text-slate-900 text-[15px] outline-none placeholder:text-slate-400" />
          </div>
          <select value={source} onChange={(e) => setSource(e.target.value)} aria-label="Where to look" className="h-11 px-3 rounded-xl bg-white text-slate-900 text-[14px] font-bold outline-none">
            <option value="web">Public resumes on the web</option>
            <option value="apollo">Apollo.io (people)</option>
          </select>
          <select value={limit} onChange={(e) => setLimit(Number(e.target.value))} aria-label="How many" className="h-11 px-3 rounded-xl bg-white text-slate-900 text-[14px] font-bold outline-none">
            {[10, 20, 30, 50].map((n) => <option key={n} value={n}>{n} candidates</option>)}
          </select>
          <button type="button" className={heroMainBtn} onClick={start} disabled={starting || working}>{starting ? <Loader2 size={18} className="animate-spin" /> : <Bot size={18} />} {working ? 'Crew is working…' : 'Start the crew'}</button>
        </div>
        {est != null && <p className="mt-2 text-[12.5px] text-white/85">AI cost: at most about <b>{money(est * limit)}</b> for {limit} (about {money(est)} a resume). Pages that are not resumes are skipped before any AI is used.</p>}
        <div className="mt-2 flex flex-wrap gap-2">
          {chips.map(([name, okk, fix, to]) => (okk
            ? <span key={name} className="px-2.5 py-1 rounded-lg bg-white/15 text-[12.5px] font-bold inline-flex items-center gap-1"><Check size={13} /> {name}</span>
            : to ? <Link key={name} to={to} title={fix} className="px-2.5 py-1 rounded-lg bg-amber-400/90 text-amber-950 text-[12.5px] font-bold inline-flex items-center gap-1 hover:bg-amber-300"><X size={13} /> {name}: {fix}</Link>
              : <span key={name} title={fix} className={cx('px-2.5 py-1 rounded-lg text-[12.5px] font-bold inline-flex items-center gap-1', name === 'Apollo.io' ? 'bg-white/10 text-white/80' : 'bg-amber-400/90 text-amber-950')}><X size={13} /> {name}{name === 'Apollo.io' ? ' (optional)' : `: ${fix}`}</span>))}
        </div>
        {!needs && <p className="mt-2 text-[12.5px] text-white/85">You can still add CVs or a CSV list without any key.</p>}
      </PageHero>

      <section aria-label="The crew">
        <div className="flex flex-wrap items-center gap-2 mb-3">
          <h2 className="text-[17px] font-black text-slate-900 dark:text-white">The crew</h2>
          {run && <span className="text-[13px] text-slate-500 truncate max-w-[60ch]">“{run.query}” · {SOURCE[run.source]} · {when(run.at)}{run.cost ? ` · AI ${money(run.cost)}` : ''}</span>}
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
        <div className="grid gap-3 grid-cols-2 xl:grid-cols-4">
          <AgentCard n="01" icon={Search} name="Candidate Finder" value={run?.found} unit="found" what={run ? `from ${SOURCE[run.source]}` : 'Public resumes, Apollo, CVs or your list'} state={cardState(run?.found, 1)} />
          <AgentCard n="02" icon={FileText} name="Resume Reader" value={run?.read} unit="read" what={run ? `${run.skipped} skipped (not a resume, or already in Sales)` : 'Opens each resume, finds the contacts'} state={cardState(run?.read, run?.found)} />
          <AgentCard n="03" icon={MailCheck} name="Scorer & Writer" value={run?.drafted} unit="written" what={run ? `${run.hot} hot candidates (80+)` : 'Score out of 100, LinkedIn note, email, WhatsApp'} state={cardState(run?.drafted, 1)} />
          <AgentCard n="06" icon={Database} name="CRM" value={stageCounts.moved || 0} unit="in Sales" what={`${stageCounts.drafted || 0} waiting for you · ${stageCounts.approved || 0} approved`} state={stageCounts.moved ? 'done' : ''} />
        </div>
      </section>

      <section className={cx(softCard, 'p-4 sm:p-5')} aria-label="Candidates">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-[17px] font-black text-slate-900 dark:text-white mr-2">Candidates</h2>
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
          <input value={filter.q} onChange={(e) => setFilter((x) => ({ ...x, q: e.target.value }))} placeholder="Name, skill, city" aria-label="Search candidates" className={cx(input.replace('h-10 w-full', 'h-9 w-[180px]'))} />
          <Btn onClick={exportCsv} disabled={!leads?.length}><Download size={15} /> Export</Btn>
        </div>

        {!leads ? <p className="py-10 text-center text-slate-500"><Loader2 className="inline animate-spin" size={18} /> Loading…</p>
          : !leads.length ? (
            <div className="py-12 text-center">
              <Users size={34} className="mx-auto text-slate-300" />
              <p className="mt-2 text-[15px] font-bold text-slate-700 dark:text-slate-200">{working ? 'The crew is reading. Candidates show up here as they are scored.' : 'No candidates here yet'}</p>
              {!working && <p className="text-[13.5px] text-slate-500">Type a role and a place above and press Start the crew, or add CVs or a list.</p>}
            </div>
          ) : <ul className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">{leads.map((l) => <CandidateRow key={l.id} l={l} onOpen={setOpen} />)}</ul>}
        <p className="mt-3 text-[12px] text-slate-500 flex items-center gap-1.5"><ShieldCheck size={14} /> Nothing is sent from here. The crew reads only public pages (never LinkedIn or pages behind a login) and does not guess anyone's nationality, race, age or gender.</p>
      </section>

      {open && <CandidateWindow lead={open} sender={data?.settings?.sender} onClose={() => setOpen(null)} onChanged={changed}
        onRemoved={(id) => { setLeads((xs) => xs.filter((x) => x.id !== id)); setOpen(null); load(); }} />}
      {win === 'settings' && <SettingsWindow data={data} onClose={() => setWin('')} onSaved={() => { setWin(''); load(); }} />}
      {win === 'upload' && <UploadWindow onClose={() => setWin('')} onStarted={begin} />}
    </div>
  );
}
