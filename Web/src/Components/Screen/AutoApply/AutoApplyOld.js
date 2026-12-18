import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  WandSparkles, Upload, FileText, Loader2, Trash2, Download, Copy, Mail, Phone, MapPin, Link2, CodeXml, Globe,
   ExternalLink, X, Briefcase, GraduationCap, Award, FolderKanban, Sparkles, Languages, Search, Clock, AlertTriangle, Gauge, Eye, EyeOff, BriefcaseBusiness, Wifi, Building2, Plane, DollarSign, ShieldCheck, ShieldAlert, ShieldQuestion, Settings2, Check, Plus, ChevronDown, KeyRound, Lock,
} from 'lucide-react';
import PageHero, { heroMainBtn, softCard } from '../../Utils/PageHero';
import { api } from '../Office/officeCommon';
import { useToast } from '../../context/ToastContext';
import ConfirmationModal from '../../Utils/ConfirmationModal/ConfirmationModal';
import { useJobHunt, HunterBar, HuntStrip, PackModal, prepareJob } from './JobHunter';

/**
 * Auto Apply: upload a CV and every detail is read out of it (contacts, experience, skills, education…) with a short summary.
 * The list on the left keeps every CV uploaded here; click one to see its details.
 */
const TYPES = '.pdf,.docx,.txt';
const sizeOf = (b) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
const when = (d) => new Date(d).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const readAsDataUrl = (file) => new Promise((ok, bad) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => bad(new Error('Could not read the file')); r.readAsDataURL(file); });

export default function AutoApply() {
  const toast = useToast();
  const [list, setList] = useState(null);
  const [openId, setOpenId] = useState(null);
  const [cv, setCv] = useState(null);
  const [busy, setBusy] = useState('');
  const [q, setQ] = useState('');
  const [toDelete, setToDelete] = useState(null);
  const [showAnalysis, setShowAnalysis] = useState(false); // the CV waiting for "Remove?" confirmation
  const fileRef = useRef(null);

  const load = useCallback(async () => {
    const r = await api('autoApplyListCvs');
    if (r?.error !== 'False') { setList([]); toast.error(r?.message || 'Could not load the CVs'); return; }
    setList(r.data.rows);
  }, [toast]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!openId) { setCv(null); return; }
    let alive = true;
    setCv(null);
    api('autoApplyGetCv', { id: openId }).then((r) => { if (alive) setCv(r?.error === 'False' ? r.data : { failed: r?.message || 'Could not open' }); });
    return () => { alive = false; };
  }, [openId]);

  const upload = async (file) => {
    if (!file) return;
    if (!/\.(pdf|docx|txt)$/i.test(file.name)) { toast.error('Upload a PDF, Word (.docx) or text file'); return; }
    if (file.size > 10 * 1024 * 1024) { toast.error('The file is larger than 10 MB'); return; }
    setBusy('upload');
    try {
      const r = await api('autoApplyUploadCv', { name: file.name, data_url: await readAsDataUrl(file) });
      if (r?.error !== 'False') { toast.error(r?.message || 'Could not read this CV'); return; }
      const sc = r.data.rating?.score;
      if (sc != null && sc < 50) toast.error(`${r.data.name || file.name}: CV score ${sc}/100, below 50. See what to fix.`);
      else toast.success(`${r.data.name || file.name}: details ready${sc != null ? `, CV score ${sc}/100` : ''}`);
      if (r.data.note) toast.error(r.data.note);
      const prof = chromeSupported() ? await autoChromeFor(r.data) : null;
      if (prof) toast.success(prof.created === false ? `Chrome profile "${prof.name}" already there: picked for this CV` : `Chrome profile "${prof.name || prof}" made for this CV`);
      if (prof?.key) {
        const st = await chromeStatus(prof.key);
        if (st && !st.signedIn) {
          toast.error(`Sign in to ${prof.name}'s Google account in the Chrome window that just opened`);
          openChrome(r.data, prof.key, prof.name);
        }
      }
      setCv(r.data); setOpenId(r.data.id);
      load();
    } catch (e) { toast.error(e.message || 'Could not upload'); } finally { setBusy(''); if (fileRef.current) fileRef.current.value = ''; }
  };
  const remove = () => cv && setToDelete(cv);
  const confirmRemove = async () => {
    if (!toDelete) return;
    setBusy('delete');
    const r = await api('autoApplyDeleteCv', { id: toDelete.id });
    setBusy('');
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not remove'); return; }
    toast.success('CV removed');
    if (openId === toDelete.id) setOpenId(null);
    setToDelete(null); load();
  };
  const download = async () => {
    setBusy('download');
    const r = await api('autoApplyCvFile', { id: cv.id });
    setBusy('');
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not download'); return; }
    const a = document.createElement('a'); a.href = r.data.data_url; a.download = r.data.name; a.click();
  };
  const copySummary = async () => {
    const text = cv.details?.summary || cv.summary || '';
    try { await navigator.clipboard.writeText(text); toast.success('Summary copied'); return; } catch { /* fall back below */ }
    // some windows block the clipboard API: copy through a hidden text box instead
    const ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    const done = document.execCommand('copy');
    ta.remove();
    if (done) toast.success('Summary copied'); else toast.error('Could not copy');
  };

  useEffect(() => { if (!openId && list?.length) setOpenId(list[0].id); }, [list, openId]);

  const shown = (list || []).filter((c) => !q || `${c.name} ${c.headline} ${c.file_name}`.toLowerCase().includes(q.toLowerCase()));

  return (
    <div className="w-full space-y-4">
      <PageHero icon={WandSparkles} eyebrow="Candidates" title="Auto Apply" text="Upload a CV: every detail is read out of it and a short summary is written."
        actions={(
          <button type="button" className={heroMainBtn} onClick={() => fileRef.current?.click()} disabled={busy === 'upload'}>
            {busy === 'upload' ? <Loader2 size={18} className="animate-spin" /> : <Upload size={18} />} {busy === 'upload' ? 'Reading CV…' : 'Upload CV'}
          </button>
        )} />
      <input ref={fileRef} type="file" accept={TYPES} className="hidden" onChange={(e) => upload(e.target.files?.[0])} aria-label="Choose a CV file" />

      <ConfirmationModal isOpen={!!toDelete} onClose={() => busy !== 'delete' && setToDelete(null)} onConfirm={confirmRemove}
        title="Remove this CV?" icon={Trash2} variant="danger" loading={busy === 'delete'} confirmText="Remove" cancelText="Cancel"
        message={toDelete ? `${toDelete.name || toDelete.file_name} (${toDelete.file_name}) and the details read from it will be removed. This cannot be undone.` : ''} />

      {/* choose the CV: a dropdown at the top */}
      <CvPicker list={list} shown={shown} q={q} setQ={setQ} openId={openId} onPick={setOpenId} onRemove={setToDelete}
        analysis={showAnalysis} onAnalysis={() => setShowAnalysis((v) => !v)} />

      <div>
        {/* the details */}
        <div className="min-w-0">
          {!openId ? (
            <div className={`${softCard} px-6 py-16 text-center`}>
              <FileText size={28} className="mx-auto text-slate-300" />
              <p className="mt-3 text-[14px] text-slate-500">{list && !list.length ? 'No CVs yet. Upload one to start.' : 'Pick a CV from the list above, or upload a new one.'}</p>
            </div>
          ) : !cv ? <div className={`${softCard} py-16 flex justify-center text-slate-400`}><Loader2 className="animate-spin" /></div>
            : cv.failed ? <div className={`${softCard} py-10 text-center text-[13px] font-bold text-rose-600`}>{cv.failed}</div>
              : <CvDetails cv={cv} busy={busy} showAnalysis={showAnalysis} onDownload={download} onDelete={remove} onCopy={copySummary}
                gmailStep={chromeSupported() ? <ChromeStep cv={cv} /> : null}
                jobsStep={<JobsStep cv={cv} />} />}
        </div>
      </div>
    </div>
  );
}

function Section({ icon: Icon, title, children }) {
  return (
    <section className={`${softCard} p-4 sm:p-5`}>
      <h3 className="flex items-center gap-2 text-[14px] font-black text-slate-900 dark:text-white"><Icon size={16} className="text-brand-800 dark:text-purple-300" /> {title}</h3>
      <div className="mt-3">{children}</div>
    </section>
  );
}
const Chips = ({ items }) => (
  <div className="flex flex-wrap gap-1.5">{items.map((s, i) => <span key={i} className="px-2.5 py-1 rounded-full bg-slate-100 dark:bg-white/10 text-[12.5px] font-bold text-slate-700 dark:text-slate-200">{s}</span>)}</div>
);

function CvDetails({ cv, busy, onDownload, onDelete, onCopy, gmailStep, jobsStep, showAnalysis }) {
  const d = cv.details || {};
  const contacts = [
    d.email && { icon: Mail, text: d.email, href: `mailto:${d.email}` },
    d.phone && { icon: Phone, text: d.phone, href: `tel:${d.phone.replace(/[^\d+]/g, '')}` },
    d.location && { icon: MapPin, text: d.location },
    d.linkedin && { icon: Link2, text: d.linkedin.replace(/^https?:\/\/(www\.)?/, ''), href: /^https?:/.test(d.linkedin) ? d.linkedin : `https://${d.linkedin}` },
    d.github && { icon: CodeXml, text: d.github.replace(/^https?:\/\/(www\.)?/, ''), href: /^https?:/.test(d.github) ? d.github : `https://${d.github}` },
    d.website && { icon: Globe, text: d.website, href: /^https?:/.test(d.website) ? d.website : `https://${d.website}` },
  ].filter(Boolean);
  const facts = [
    d.total_experience_years ? ['Experience', `${d.total_experience_years} years`] : null,
    d.current_title ? ['Current role', d.current_title] : null,
    d.current_company ? ['Company', d.current_company] : null,
    d.work_authorization ? ['Work authorization', d.work_authorization] : null,
    d.notice_period ? ['Notice period', d.notice_period] : null,
    d.expected_salary ? ['Expected salary', d.expected_salary] : null,
  ].filter(Boolean);
  const btn = 'h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-[13px] font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 whitespace-nowrap hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer disabled:opacity-60';
  return (
    <div className="space-y-4">
      {gmailStep}
      {jobsStep}
      {/* the CV analysis: hidden until "Show analysis" is clicked */}
      {showAnalysis && (<>
      {cv.rating && <ScoreCard rating={cv.rating} />}
      <section className={`${softCard} p-4 sm:p-5`}>
        <div className="flex flex-wrap items-start gap-3">
          <span className="w-12 h-12 rounded-2xl bg-gradient-to-br from-brand-800 to-brand-plum text-white text-[18px] font-black flex items-center justify-center shrink-0">{(d.name || cv.file_name).slice(0, 1).toUpperCase()}</span>
          <div className="flex-1 min-w-[180px]">
            <h2 className="text-[20px] font-black text-slate-900 dark:text-white leading-tight">{d.name || 'Name not found'}</h2>
            {(d.headline || d.current_title) && <p className="text-[14px] text-slate-600 dark:text-slate-300">{d.headline || d.current_title}</p>}
            <p className="mt-0.5 text-[12px] text-slate-400">{cv.file_name} · {sizeOf(cv.file_bytes)} · {cv.method === 'ai' ? 'read by AI' : 'read by the built-in reader'}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={btn} onClick={onDownload} disabled={busy === 'download'}>{busy === 'download' ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} />} Original</button>
            <button type="button" className={`${btn} text-rose-600 dark:text-rose-400`} onClick={onDelete} disabled={busy === 'delete'}><Trash2 size={15} /> Delete</button>
          </div>
        </div>
        {contacts.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5">
            {contacts.map((c, i) => {
              const inner = <><c.icon size={14} className="text-slate-400 shrink-0" /><span className="truncate">{c.text}</span></>;
              return c.href
                ? <a key={i} href={c.href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-[13px] text-brand-800 dark:text-purple-300 hover:underline max-w-full">{inner}</a>
                : <span key={i} className="inline-flex items-center gap-1.5 text-[13px] text-slate-600 dark:text-slate-300">{inner}</span>;
            })}
          </div>
        )}
        {facts.length > 0 && (
          <dl className="mt-4 grid grid-cols-2 sm:grid-cols-3 gap-2">
            {facts.map(([k, v]) => <div key={k} className="rounded-xl bg-slate-50 dark:bg-white/5 px-3 py-2"><dt className="text-[11.5px] text-slate-500">{k}</dt><dd className="text-[14px] font-black text-slate-900 dark:text-white truncate" title={v}>{v}</dd></div>)}
          </dl>
        )}
      </section>

      <Section icon={Sparkles} title="Summary">
        <p className="text-[14px] leading-relaxed text-slate-700 dark:text-slate-200 whitespace-pre-wrap">{d.summary || cv.summary || 'No summary.'}</p>
        <button type="button" className={`${btn} mt-3`} onClick={onCopy}><Copy size={15} /> Copy summary</button>
      </Section>

      {d.strengths?.length > 0 && (
        <Section icon={Award} title="Strengths">
          <ul className="list-disc pl-5 space-y-1 text-[14px] text-slate-700 dark:text-slate-200">{d.strengths.map((s, i) => <li key={i}>{s}</li>)}</ul>
        </Section>
      )}

      {d.experience?.length > 0 && (
        <Section icon={Briefcase} title={`Experience (${d.experience.length})`}>
          <ol className="space-y-4">
            {d.experience.map((e, i) => (
              <li key={i} className="relative pl-5 border-l-2 border-brand-800/20 dark:border-purple-400/30">
                <span className="absolute -left-[7px] top-1.5 w-3 h-3 rounded-full bg-brand-800 dark:bg-purple-400" />
                <p className="text-[14px] font-black text-slate-900 dark:text-white">{e.title || 'Role'}{e.company ? <span className="font-bold text-slate-600 dark:text-slate-300"> · {e.company}</span> : null}</p>
                <p className="text-[12.5px] text-slate-500 inline-flex items-center gap-1"><Clock size={12} /> {[e.start, e.end].filter(Boolean).join(' – ') || 'Dates not given'}{e.location ? ` · ${e.location}` : ''}</p>
                {e.highlights?.length > 0 && <ul className="mt-1.5 list-disc pl-5 space-y-0.5 text-[13.5px] text-slate-700 dark:text-slate-300">{e.highlights.map((h, j) => <li key={j}>{h}</li>)}</ul>}
              </li>
            ))}
          </ol>
        </Section>
      )}

      {(d.skills?.length > 0 || d.tools?.length > 0) && (
        <Section icon={Sparkles} title="Skills">
          {d.skills?.length > 0 && <Chips items={d.skills} />}
          {d.tools?.length > 0 && <><p className="mt-3 mb-1.5 text-[12px] font-bold text-slate-500">Tools</p><Chips items={d.tools} /></>}
        </Section>
      )}

      {d.education?.length > 0 && (
        <Section icon={GraduationCap} title="Education">
          <ul className="space-y-2">
            {d.education.map((e, i) => (
              <li key={i} className="text-[14px]">
                <span className="font-black text-slate-900 dark:text-white">{[e.degree, e.field].filter(Boolean).join(' in ')}</span>
                {(e.school || e.year) && <span className="text-slate-500"> · {[e.school, e.year].filter(Boolean).join(', ')}</span>}
              </li>
            ))}
          </ul>
        </Section>
      )}

      {d.certifications?.length > 0 && (
        <Section icon={Award} title="Certifications">
          <ul className="list-disc pl-5 space-y-1 text-[14px] text-slate-700 dark:text-slate-200">{d.certifications.map((s, i) => <li key={i}>{s}</li>)}</ul>
        </Section>
      )}

      {d.projects?.length > 0 && (
        <Section icon={FolderKanban} title="Projects">
          <ul className="space-y-2">{d.projects.map((p, i) => <li key={i} className="text-[14px]"><span className="font-black text-slate-900 dark:text-white">{p.name}</span>{p.description && <span className="text-slate-600 dark:text-slate-300"> – {p.description}</span>}</li>)}</ul>
        </Section>
      )}

      {d.languages?.length > 0 && <Section icon={Languages} title="Languages"><Chips items={d.languages} /></Section>}
      </>)}
    </div>
  );
}

/* ------------------------------------------------------------------ step 2: the candidate's Chrome profile */
const personOf = (cv) => String(cv.details?.name || cv.name || 'Candidate').replace(/\.[a-z]+$/i, '').trim().slice(0, 40);

/* the candidate's own Google Chrome profile (desktop app): { cvId: Chrome profile key } */
const CHROME_MAP = 'autoApplyChromeProfile';
const chromeSupported = () => typeof window !== 'undefined' && !!window.electronAPI?.createCandidateChrome;
const readChromeMap = () => { try { return JSON.parse(localStorage.getItem(CHROME_MAP) || '{}') || {}; } catch { return {}; } };
const chromeKeyFor = (cv) => readChromeMap()[cv.id] || null;
const setChromeFor = (cv, key) => { try { localStorage.setItem(CHROME_MAP, JSON.stringify({ ...readChromeMap(), [cv.id]: key })); } catch { /* storage off */ } };
const listChrome = async () => { try { return (await window.electronAPI.listCandidateChrome()) || { chrome: false, list: [] }; } catch { return { chrome: false, list: [] }; } };
/** On upload: the Chrome profile named after the candidate is picked, or a new one is made. Returns { key, name, created }. */
const autoChromeFor = async (cv) => {
  if (!cv?.id || chromeKeyFor(cv)) return null;
  try {
    const p = await window.electronAPI.createCandidateChrome(personOf(cv));
    if (p?.key) { setChromeFor(cv, p.key); return p; }
  } catch { /* older app */ }
  return null;
};
/** { signedIn, email }: is the candidate's Google account signed in in that Chrome profile (null: cannot tell) */
const chromeStatus = async (key) => { try { return window.electronAPI.candidateChromeStatus ? await window.electronAPI.candidateChromeStatus(key) : null; } catch { return null; } };
/** Open the candidate's Chrome profile, at a job page when given (Google's sign-in page otherwise). */
const openChrome = (cv, key, name, url) => window.electronAPI.openCandidateChrome(key, name || personOf(cv), url || '').catch(() => null);

/** Open a job page outside the app (the work browser was taken out): the computer's own browser. */
const openPage = (url) => {
  if (!/^https?:\/\//i.test(String(url || ''))) return;
  if (window.electronAPI?.openExternal) window.electronAPI.openExternal(url);
  else window.open(url, '_blank', 'noopener');
};

function ChromeStep({ cv }) {
  const toast = useToast();
  const [data, setData] = useState(null); // { chrome, list }
  const [picked, setPicked] = useState(() => chromeKeyFor(cv));
  const [changing, setChanging] = useState(false);
  const person = personOf(cv);
  const reload = async () => {
    const d = await listChrome();
    // a CV from before: the Chrome profile already named after the candidate is picked by itself
    if (!chromeKeyFor(cv)) {
      const same = d.list.find((p) => p.name.trim().toLowerCase() === person.toLowerCase());
      if (same) { setChromeFor(cv, same.key); setPicked(same.key); }
    }
    setData(d);
  };
  useEffect(() => { setPicked(chromeKeyFor(cv)); setChanging(false); reload(); }, [cv.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // the Google sign-in of the picked profile: checked now, when the app comes back to the front, and every few
  // seconds while it is not signed in (Chrome writes a new sign-in to its files a little later)
  const [status, setStatus] = useState(null);
  const check = async () => { if (picked) setStatus(await chromeStatus(picked)); };
  useEffect(() => {
    setStatus(null);
    if (!picked) return undefined;
    check();
    const onFocus = () => check();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [picked]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!picked || !status || status.signedIn) return undefined;
    const t = setInterval(check, 5000);
    return () => clearInterval(t);
  }, [picked, status?.signedIn]); // eslint-disable-line react-hooks/exhaustive-deps
  const pick = (p) => {
    setChromeFor(cv, p.key); setPicked(p.key); setChanging(false);
    toast.success(`Chrome profile "${p.name}" picked for ${person}`);
    chromeStatus(p.key).then((st) => { if (st && !st.signedIn) open(p); });
  };
  const addProfile = async () => {
    const p = await window.electronAPI.createCandidateChrome(person).catch(() => null);
    if (!p?.key) { toast.error('Could not make the Chrome profile'); return; }
    await reload(); pick(p);
  };
  const open = async (p) => {
    const r = await openChrome(cv, p.key, p.name);
    if (r && r.chrome === false) toast.error('Google Chrome is not installed: install it to use a Chrome profile');
  };
  const small = 'h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-[13px] font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 whitespace-nowrap hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer';
  if (!data) return <section className={`${softCard} p-5 flex items-center gap-2 text-slate-500`}><Loader2 size={16} className="animate-spin" /> Chrome profiles…</section>;
  const me = data.list.find((p) => p.key === picked);
  const signIn = me && status && !status.signedIn;
  const dot = (name, color = '#2563c9') => <span className="w-10 h-10 rounded-full text-white text-[16px] font-black flex items-center justify-center shrink-0" style={{ background: color }}>{(name || '?').charAt(0).toUpperCase()}</span>;

  if (signIn && !changing) {
    return (
      <section className={`${softCard} p-4 sm:p-5 flex flex-wrap items-center gap-3 border-2 border-amber-300 dark:border-amber-500/40`}>
        {dot(me.name, '#d97706')}
        <div className="flex-1 min-w-[200px]">
          <p className="text-[11.5px] font-bold uppercase tracking-wide text-amber-700 dark:text-amber-300">Step 2 · Sign in to Google first</p>
          <p className="text-[15px] font-black text-slate-900 dark:text-white truncate">{me.name}</p>
          <p className="text-[12.5px] text-slate-500">This Chrome profile has no Google account yet. Sign in to {person}'s Google account in Chrome; this step finishes by itself once it is signed in.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => open(me)} className="h-9 px-3.5 rounded-lg bg-brand-800 hover:bg-brand-900 text-white text-[13px] font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"><Globe size={15} /> Sign in to Google</button>
          <button type="button" className={small} onClick={check}>Check again</button>
          <button type="button" className={small} onClick={() => { reload(); setChanging(true); }}>Change</button>
        </div>
      </section>
    );
  }
  if (me && !changing) {
    return (
      <section className={`${softCard} p-4 sm:p-5 flex flex-wrap items-center gap-3 border border-emerald-200 dark:border-emerald-500/30`}>
        {dot(me.name)}
        <div className="flex-1 min-w-[180px]">
          <p className="text-[11.5px] font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">Step 2 done · Chrome profile{status?.signedIn ? ' · Google signed in' : ''}</p>
          <p className="text-[15px] font-black text-slate-900 dark:text-white truncate">{me.name}{status?.email ? <span className="ml-2 text-[13px] font-semibold text-slate-500">{status.email}</span> : null}</p>
          {!data.chrome && <p className="text-[12.5px] text-amber-700 dark:text-amber-300">Google Chrome is not installed on this computer: job links open in the normal browser.</p>}
        </div>
        <div className="flex gap-2">
          <button type="button" className={small} onClick={() => open(me)}><Globe size={15} /> Open Chrome</button>
          <button type="button" className={small} onClick={() => { reload(); setChanging(true); }}>Change</button>
        </div>
      </section>
    );
  }
  return (
    <section className={`${softCard} p-4 sm:p-5 border-2 border-brand-800/25 dark:border-purple-400/30`}>
      <div className="flex flex-wrap items-center gap-3">
        <span className="w-10 h-10 rounded-xl bg-brand-800 text-white text-[15px] font-black flex items-center justify-center shrink-0">2</span>
        <div className="flex-1 min-w-[200px]">
          <h3 className="text-[16px] font-black text-slate-900 dark:text-white">Pick a Chrome profile for {person}</h3>
          <p className="text-[13px] text-slate-500">Job links open in Google Chrome in this profile. Each profile keeps its own sign-ins.</p>
        </div>
        {changing && <button type="button" className={small} onClick={() => setChanging(false)}>Cancel</button>}
      </div>
      <div className="mt-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
        {data.list.map((p) => (
          <button key={p.key} type="button" onClick={() => pick(p)}
            className={`p-3 rounded-xl border text-left flex items-center gap-2.5 cursor-pointer hover:bg-slate-50 dark:hover:bg-white/5 ${p.key === picked ? 'border-brand-800 dark:border-purple-400 bg-brand-800/5' : 'border-slate-200 dark:border-slate-700'}`}>
            <span className="w-9 h-9 rounded-full bg-[#2563c9] text-white text-[15px] font-black flex items-center justify-center shrink-0">{p.name.charAt(0).toUpperCase()}</span>
            <span className="min-w-0 flex-1 text-[14px] font-bold text-slate-900 dark:text-white truncate">{p.name}</span>
            {p.key === picked && <Check size={16} className="text-brand-800 dark:text-purple-300 shrink-0" />}
          </button>
        ))}
        <button type="button" onClick={addProfile}
          className="p-3 rounded-xl border border-dashed border-slate-300 dark:border-slate-600 text-left flex items-center gap-2.5 cursor-pointer hover:bg-slate-50 dark:hover:bg-white/5">
          <span className="w-9 h-9 rounded-full bg-brand-800/10 dark:bg-purple-400/15 text-brand-800 dark:text-purple-200 flex items-center justify-center shrink-0"><Plus size={18} /></span>
          <span className="min-w-0 flex-1 text-[14px] font-bold text-brand-800 dark:text-purple-200 truncate">New profile · {person}</span>
        </button>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ the CV score */
// red under 50 (with a warning), amber 50-74, green 75 and up
const SCORE_LOOK = {
  low: { word: 'Weak CV', ring: '#e11d48', badge: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30', card: 'border-rose-300 bg-rose-50/70 dark:border-rose-500/40 dark:bg-rose-500/10', text: 'text-rose-700 dark:text-rose-300', bar: 'bg-rose-500' },
  fair: { word: 'Fair CV', ring: '#d97706', badge: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30', card: 'border-amber-200 bg-amber-50/60 dark:border-amber-500/30 dark:bg-amber-500/10', text: 'text-amber-700 dark:text-amber-300', bar: 'bg-amber-500' },
  good: { word: 'Strong CV', ring: '#059669', badge: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30', card: 'border-emerald-200 bg-emerald-50/50 dark:border-emerald-500/30 dark:bg-emerald-500/10', text: 'text-emerald-700 dark:text-emerald-300', bar: 'bg-emerald-500' },
};

function ScoreBadge({ rating }) {
  const look = SCORE_LOOK[rating.level] || SCORE_LOOK.fair;
  return (
    <span title={`CV score ${rating.score} of 100`} className={`shrink-0 h-5 px-1.5 rounded-md border text-[11px] font-black inline-flex items-center gap-0.5 whitespace-nowrap ${look.badge}`}>
      {rating.level === 'low' && <AlertTriangle size={11} />}{rating.score}
    </span>
  );
}

function ScoreCard({ rating }) {
  const look = SCORE_LOOK[rating.level] || SCORE_LOOK.fair;
  const tips = (rating.parts || []).filter((p) => p.tip);
  const deg = Math.round((rating.score / 100) * 360);
  const [open, setOpen] = useState(false); // the criteria are hidden until the eye is clicked
  return (
    <section className={`rounded-2xl border p-4 sm:p-5 ${look.card}`} aria-label={`CV score ${rating.score} of 100`}>
      <div className="flex flex-wrap items-center gap-4">
        <div className="w-[72px] h-[72px] rounded-full grid place-items-center shrink-0" style={{ background: `conic-gradient(${look.ring} ${deg}deg, rgba(148,163,184,.25) 0)` }}>
          <div className="w-[58px] h-[58px] rounded-full bg-white dark:bg-slate-900 grid place-items-center">
            <span className={`text-[22px] font-black leading-none ${look.text}`}>{rating.score}</span>
          </div>
        </div>
        <div className="flex-1 min-w-[200px]">
          <p className={`text-[12px] font-black uppercase tracking-wide inline-flex items-center gap-1 ${look.text}`}><Gauge size={14} /> CV score · {look.word}</p>
          {rating.level === 'low'
            ? <p className="mt-0.5 text-[15px] font-black text-rose-700 dark:text-rose-300 inline-flex items-start gap-1.5"><AlertTriangle size={18} className="shrink-0 mt-0.5" /> Warning: this CV scores below 50. Fix the points below before applying.</p>
            : <p className="mt-0.5 text-[15px] font-bold text-slate-800 dark:text-slate-100">{rating.score} out of 100{tips.length ? ': a few things would make it stronger.' : '. Nothing to fix.'}</p>}
        </div>
        <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open}
          aria-label={open ? 'Hide the score details' : 'Show the score details'} title={open ? 'Hide details' : 'Show details'}
          className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[13px] font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 whitespace-nowrap hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer">
          {open ? <EyeOff size={16} /> : <Eye size={16} />} {open ? 'Hide details' : 'Show details'}
        </button>
      </div>
      {open && (<>
      <div className="mt-4 rounded-xl bg-white dark:bg-slate-900/60 border border-slate-200/70 dark:border-white/10 p-4">
        <p className="text-[13px] text-slate-500 dark:text-slate-400">Criteria weighted the way recruiters and ATS systems read a resume. Points shown as earned / possible.</p>
        <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-x-8">
          {(rating.parts || []).map((p) => {
            const ratio = p.max ? p.got / p.max : 0;
            const bar = ratio >= 0.9 ? 'bg-emerald-600' : ratio >= 0.5 ? 'bg-amber-500' : 'bg-rose-500';
            return (
              <div key={p.label} className="py-3 border-b border-slate-100 dark:border-white/10">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-[14px] font-semibold text-slate-800 dark:text-slate-100">{p.label}</span>
                  <span className="text-[13px] font-black text-slate-800 dark:text-slate-100 whitespace-nowrap">{p.got} / {p.max} pts</span>
                </div>
                <div className="mt-1.5 h-1.5 rounded-full bg-slate-200/80 dark:bg-white/10 overflow-hidden"><div className={`h-full rounded-full ${bar}`} style={{ width: `${Math.max(2, ratio * 100)}%` }} /></div>
                {p.detail && <p className="mt-1.5 text-[12.5px] text-slate-500 dark:text-slate-400">{p.detail}</p>}
              </div>
            );
          })}
        </div>
      </div>
      {tips.length > 0 && (
        <ul className="mt-4 space-y-1">
          {tips.map((p) => <li key={p.label} className="text-[13px] text-slate-700 dark:text-slate-200 flex gap-2"><span className={look.text}>•</span>{p.tip}</li>)}
        </ul>
      )}
      </>)}
    </section>
  );
}

/* ------------------------------------------------------------------ step 3: find US jobs for the CV */
const POSITIONS = [
  { id: 'remote', label: 'Remote', icon: Wifi, hint: 'Work from anywhere in the US' },
  { id: 'hybrid', label: 'Hybrid', icon: Building2, hint: 'Some days in the office' },
  { id: 'onsite', label: 'On-site', icon: MapPin, hint: 'In the office, near the CV location' },
  { id: 'relocation', label: 'Relocation', icon: Plane, hint: 'On-site anywhere in the US' },
];
const MODE_WORD = { remote: 'Remote', hybrid: 'Hybrid', onsite: 'On-site', relocation: 'Relocation' };
const MATCH_LOOK = {
  strong: { word: 'STRONG MATCH', ring: '#34d399' },
  fair: { word: 'FAIR MATCH', ring: '#38bdf8' },
  low: { word: 'LOW MATCH', ring: '#fb7185' },
};
const ago = (d) => {
  if (d == null) return '';
  if (d === 0) return 'Today';
  if (d < 7) return d === 1 ? '1 day ago' : `${d} days ago`;
  if (d < 30) { const w = Math.floor(d / 7); return w === 1 ? '1 week ago' : `${w} weeks ago`; }
  const m = Math.floor(d / 30);
  return m === 1 ? '1 month ago' : `${m} months ago`;
};

function JobsStep({ cv }) {
  const toast = useToast();
  const d = cv.details || {};
  const [ask, setAsk] = useState(false);
  const [titles, setTitles] = useState([d.current_title || '']);
  const [modes, setModes] = useState(['remote', 'hybrid']);
  const [h1b, setH1b] = useState(false);
  const [similar, setSimilar] = useState(true);
  const [busy, setBusy] = useState(false);
  const [sources, setSources] = useState(null);
  const [keysOpen, setKeysOpen] = useState(false);
  useEffect(() => { api('autoApplyJobSources', {}).then((r) => r?.error === 'False' && setSources(r.data)); }, []);
  const [res, setRes] = useState(null);
  const [asked, setAsked] = useState(null);
  const [f, setF] = useState(NO_FILTERS);
  const hunt = useJobHunt(cv);
  const [onlyWorth, setOnlyWorth] = useState(false);
  const [preparing, setPreparing] = useState(null); // job id
  const [packFor, setPackFor] = useState(null); // job
  const shown = res ? filterJobs(res.jobs, f, asked?.titles).filter((j) => !onlyWorth || hunt.find(j)?.worth) : [];
  const prepare = async (job) => {
    setPreparing(job.id);
    const r = await prepareJob(cv, hunt, job);
    setPreparing(null);
    if (r.error) { toast.error(r.error); return; }
    toast.success(r.message); setPackFor(job);
  };

  useEffect(() => { setRes(null); setOnlyWorth(false); setPackFor(null); setAsk(false); setAsked(null); setF(NO_FILTERS); setTitles([cv.details?.current_title || '']); }, [cv.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // the CV's details can arrive after the card: fill an empty first title then
  useEffect(() => { const t = cv.details?.current_title; if (t) setTitles((l) => (l.length === 1 && !l[0].trim() ? [t] : l)); }, [cv.details?.current_title]);
  const suggestions = [...new Set([d.current_title, ...String(d.headline || '').split(/[|,/]/), ...(d.experience || []).map((x) => x.title), ...JOB_TITLES]
    .map((x) => String(x || '').trim()).filter((x) => x.length > 1 && x.length < 60))];

  const toggle = (id) => setModes((m) => (m.includes(id) ? m.filter((x) => x !== id) : [...m, id]));
  const search = async (e) => {
    e?.preventDefault();
    const list = [...new Set(titles.map((t) => t.trim()).filter((t) => t.length >= 2))];
    if (!list.length) { toast.error('Type a job title'); return; }
    if (!modes.length) { toast.error('Pick at least one job position'); return; }
    setBusy(true);
    const r = await api('autoApplyFindJobs', { cv_id: cv.id, titles: list, modes, h1b, similar });
    setBusy(false);
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not search jobs'); return; }
    setRes(r.data); setAsked({ title: list.join(', '), titles: list, modes: [...modes], h1b }); setAsk(false); setF(NO_FILTERS);
    toast.success(r.message);
  };
  const inBrowser = (job) => openPage(job.url);
  // desktop app: the job opens in the candidate's Chrome profile (made now if Step 2 was skipped)
  const apply = async (job) => {
    if (!chromeSupported()) { inBrowser(job); return; }
    let key = chromeKeyFor(cv);
    let name = personOf(cv);
    if (!key) { const p = await autoChromeFor(cv); key = p?.key; name = p?.name || name; }
    else { const d = await listChrome(); name = d.list.find((p) => p.key === key)?.name || name; }
    if (!key) { inBrowser(job); return; }
    const st = await chromeStatus(key);
    if (st && !st.signedIn) {
      toast.error(`Sign in to ${name}'s Google account in Chrome first, then press APPLY again`);
      openChrome(cv, key, name);
      return;
    }
    const r = await openChrome(cv, key, name, job.url);
    if (r && r.chrome === false) toast.error('Google Chrome is not installed, so your normal browser opened it');
  };

  return (
    <section className={`${softCard} p-4 sm:p-5`}>
      <div className="flex flex-wrap items-center gap-3">
        <span className="w-10 h-10 rounded-xl bg-brand-800 text-white text-[15px] font-black flex items-center justify-center shrink-0">3</span>
        <div className="flex-1 min-w-[200px]">
          <h3 className="text-[16px] font-black text-slate-900 dark:text-white">Find jobs in the US</h3>
          <p className="text-[13px] text-slate-500">
            {asked ? `${res.jobs.length} jobs for "${asked.title}" · ${asked.modes.map((m) => MODE_WORD[m]).join(', ')}${asked.h1b ? ' · H-1B sponsors only' : ''}`
              : 'Pick a job title and position; jobs from US company boards are matched to this CV.'}
          </p>
        </div>
        <button type="button" onClick={() => setAsk(true)}
          className="h-10 px-4 rounded-xl bg-brand-800 text-white text-[14px] font-bold whitespace-nowrap inline-flex items-center gap-2 hover:bg-brand-900 cursor-pointer">
          <Search size={16} /> {asked ? 'New search' : 'Find jobs'}
        </button>
      </div>

      {res && (
        <div className="mt-4 space-y-3">
          {res.jobs.length > 0 && <JobFilters jobs={res.jobs} titles={asked?.titles || []} f={f} setF={setF} />}
          {res.jobs.length > 0 && <HunterBar cv={cv} hunt={hunt} jobs={filterJobs(res.jobs, f, asked?.titles)} onlyWorth={onlyWorth} setOnlyWorth={setOnlyWorth} />}
          {!res.jobs.length && <p className="py-6 text-center text-[14px] text-slate-500">No jobs match. Try a shorter title or more positions.</p>}
          {res.jobs.length > 0 && !filterJobs(res.jobs, f, asked?.titles).length && (
            <p className="py-6 text-center text-[14px] text-slate-500">No jobs match these filters. <button type="button" onClick={() => setF(NO_FILTERS)} className="font-bold text-brand-800 dark:text-purple-300 underline cursor-pointer">Clear filters</button></p>
          )}
          {onlyWorth && !shown.length && filterJobs(res.jobs, f, asked?.titles).length > 0 && <p className="py-6 text-center text-[14px] text-slate-500">No rated job scored {hunt.meta.pass} or more yet. Rate more jobs, or turn off "Only {hunt.meta.pass}+ jobs".</p>}
          {shown.map((j) => (
            <JobCard key={j.id} job={j} onApply={() => apply(j)} onBrowser={null}>
              <HuntStrip row={hunt.find(j)} pass={hunt.meta.pass} busy={preparing === j.id} onPrepare={() => prepare(j)} onOpen={() => setPackFor(j)} />
            </JobCard>
          ))}
          {packFor && hunt.find(packFor)?.pack && (
            <PackModal cv={cv} job={packFor} row={hunt.find(packFor)} onClose={() => setPackFor(null)} onApply={() => apply(packFor)}
              onStatus={(status) => { hunt.merge([{ ...hunt.find(packFor), status }]); if (status === 'skipped') setPackFor(null); }} />
          )}
          {res.jobs.length > 0 && <p className="text-[12px] text-slate-400 text-center">Searched {res.searched.toLocaleString()} open jobs at {res.companies}+ US companies ({(res.sources || ['company boards']).join(', ')}){res.similar_titles ? ` · ${res.similar_titles} similar titles included` : ''}.</p>}
        </div>
      )}

      {sources?.admin && (
        <div className="mt-3 flex justify-end">
          <button type="button" onClick={() => setKeysOpen(true)} className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-[12.5px] font-bold text-slate-600 dark:text-slate-300 whitespace-nowrap inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer">
            <Settings2 size={14} /> Job sources · {5 + ['adzuna', 'jsearch', 'usajobs', 'jooble', 'careerjet', 'findwork', 'apijobs'].filter((k) => sources[k]).length} of 12 on
          </button>
        </div>
      )}
      {keysOpen && <JobSourcesModal sources={sources} onClose={(next) => { setKeysOpen(false); if (next) setSources(next); }} />}

      {ask && (
        <div className="fixed inset-0 z-[80] bg-slate-900/50 flex items-center justify-center p-4" onMouseDown={(e) => e.target === e.currentTarget && !busy && setAsk(false)}>
          <form onSubmit={search} role="dialog" aria-modal="true" aria-label="Find jobs"
            className="w-full max-w-[520px] rounded-2xl bg-white dark:bg-slate-900 shadow-2xl p-5 sm:p-6">
            <div className="flex items-start gap-3">
              <span className="w-10 h-10 rounded-xl bg-brand-800/10 dark:bg-purple-400/15 text-brand-800 dark:text-purple-200 flex items-center justify-center shrink-0"><BriefcaseBusiness size={20} /></span>
              <div className="flex-1">
                <h2 className="text-[18px] font-black text-slate-900 dark:text-white">Find jobs</h2>
                <p className="text-[13px] text-slate-500">For {d.name || cv.name || 'this candidate'} · US market</p>
              </div>
              <button type="button" onClick={() => !busy && setAsk(false)} aria-label="Close" className="w-8 h-8 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10 flex items-center justify-center cursor-pointer"><X size={18} /></button>
            </div>

            <p className="mt-5 text-[13px] font-bold text-slate-700 dark:text-slate-200">Job title</p>
            <div className="mt-1.5 space-y-2">
              {titles.map((t, i) => (
                <div key={i} className="flex items-center gap-2">
                  <TitleInput value={t} options={suggestions} autoFocus={i === titles.length - 1}
                    onChange={(v) => setTitles((l) => l.map((x, k) => (k === i ? v : x)))} />
                  {titles.length > 1 && (
                    <button type="button" onClick={() => setTitles((l) => l.filter((_, k) => k !== i))} aria-label={`Remove the title ${t || i + 1}`}
                      className="w-9 h-9 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/15 flex items-center justify-center shrink-0 cursor-pointer"><X size={16} /></button>
                  )}
                </div>
              ))}
            </div>
            {titles.length < 5 && (
              <button type="button" onClick={() => setTitles((l) => [...l, ''])}
                className="mt-2 h-8 px-2.5 rounded-lg text-[13px] font-bold text-brand-800 dark:text-purple-300 hover:bg-brand-800/[0.06] dark:hover:bg-purple-400/10 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer">
                <Plus size={15} /> Add another title
              </button>
            )}

            <p className="mt-5 text-[13px] font-bold text-slate-700 dark:text-slate-200">Job position</p>
            <div className="mt-1.5 grid grid-cols-2 gap-2">
              {POSITIONS.map((p) => {
                const on = modes.includes(p.id);
                return (
                  <button key={p.id} type="button" onClick={() => toggle(p.id)} aria-pressed={on}
                    className={`text-left p-3 rounded-xl border-2 flex items-start gap-2.5 cursor-pointer ${on ? 'border-brand-800 bg-brand-800/[0.05] dark:border-purple-400 dark:bg-purple-400/10' : 'border-slate-200 dark:border-slate-700 hover:border-slate-300'}`}>
                    <p.icon size={18} className={on ? 'text-brand-800 dark:text-purple-300 mt-0.5' : 'text-slate-400 mt-0.5'} />
                    <span className="flex-1 min-w-0">
                      <span className="block text-[14px] font-bold text-slate-900 dark:text-white">{p.label}</span>
                      <span className="block text-[11.5px] text-slate-500 leading-snug">{p.hint}</span>
                    </span>
                    <span className={`w-4 h-4 mt-0.5 rounded border-2 flex items-center justify-center shrink-0 ${on ? 'bg-brand-800 border-brand-800 dark:bg-purple-400 dark:border-purple-400' : 'border-slate-300'}`}>{on && <Check size={11} className="text-white" />}</span>
                  </button>
                );
              })}
            </div>

            <label className="mt-5 p-3 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center gap-3 cursor-pointer">
              <input type="checkbox" checked={h1b} onChange={(e) => setH1b(e.target.checked)} className="w-4 h-4 accent-[#3b2a7a]" />
              <span className="flex-1">
                <span className="block text-[14px] font-bold text-slate-900 dark:text-white">H-1B sponsor only</span>
                <span className="block text-[12px] text-slate-500">Only companies that sponsored H-1B before, and never jobs that say no visa</span>
              </span>
              <ShieldCheck size={18} className="text-emerald-600" />
            </label>

            <label className="mt-2 p-3 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center gap-3 cursor-pointer">
              <input type="checkbox" checked={similar} onChange={(e) => setSimilar(e.target.checked)} className="w-4 h-4 accent-[#3b2a7a]" />
              <span className="flex-1">
                <span className="block text-[14px] font-bold text-slate-900 dark:text-white">Include similar titles</span>
                <span className="block text-[12px] text-slate-500">For example AML Analyst also finds KYC, BSA, Sanctions and Financial Crimes jobs</span>
              </span>
              <Sparkles size={18} className="text-violet-600" />
            </label>

            <div className="mt-6 flex justify-end gap-2">
              <button type="button" onClick={() => setAsk(false)} disabled={busy} className="h-10 px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-[14px] font-bold text-slate-700 dark:text-slate-200 whitespace-nowrap cursor-pointer disabled:opacity-60">Cancel</button>
              <button type="submit" disabled={busy} className="h-10 px-5 rounded-xl bg-brand-800 text-white text-[14px] font-bold whitespace-nowrap inline-flex items-center gap-2 cursor-pointer disabled:opacity-70">
                {busy ? <Loader2 size={16} className="animate-spin" /> : <Search size={16} />} {busy ? 'Searching the US market…' : 'Find jobs'}
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}

// Admin: keys for the job-search services. Keys are saved on the server and never shown again.
function JobSourcesModal({ sources, onClose }) {
  const toast = useToast();
  const [v, setV] = useState({ adzuna_id: '', adzuna_key: '', jsearch_key: '', usajobs_key: '', usajobs_email: '', jooble_key: '', careerjet_affid: '', findwork_key: '', apijobs_key: '' });
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState({});
  const save = async (extra = {}) => {
    setBusy(true);
    const r = await api('autoApplySaveJobSources', { ...v, ...extra });
    if (r?.error !== 'False') { setBusy(false); toast.error(r?.message || 'Could not save'); return; }
    const n = await api('autoApplyJobSources', {});
    setBusy(false); toast.success(r.message);
    onClose(n?.data || null);
  };
  const onCount = 5 + ['adzuna', 'jsearch', 'usajobs', 'jooble', 'careerjet', 'findwork', 'apijobs'].filter((k) => sources?.[k]).length;
  const dirty = Object.values(v).some((x) => x.trim());
  const ACCENT = {
    emerald: { bar: 'bg-emerald-400', tile: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300' },
    sky: { bar: 'bg-sky-400', tile: 'bg-sky-50 text-sky-600 dark:bg-sky-500/15 dark:text-sky-300' },
    rose: { bar: 'bg-rose-400', tile: 'bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-300' },
    indigo: { bar: 'bg-indigo-400', tile: 'bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300' },
    violet: { bar: 'bg-violet-400', tile: 'bg-violet-50 text-violet-600 dark:bg-violet-500/15 dark:text-violet-300' },
  };
  const field = (k, label, type = 'password') => {
    const isPw = type === 'password';
    const vis = show[k];
    return (
      <label className="block">
        <span className="flex items-center gap-1.5 text-[11.5px] font-bold text-slate-600 dark:text-slate-300 mb-1"><KeyRound size={12} className="text-slate-400" /> {label}</span>
        <div className="relative">
          <input type={isPw && !vis ? 'password' : (type === 'email' ? 'email' : 'text')} autoComplete="off" value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} placeholder="Paste to set or change"
            className={`w-full h-11 ${isPw ? 'pr-10' : ''} px-3.5 rounded-xl border bg-slate-50 dark:bg-slate-950/60 text-[14px] text-slate-900 dark:text-white outline-none transition-colors focus:border-brand-800 focus:ring-2 focus:ring-brand-800/15 ${v[k].trim() ? 'border-brand-800/40 dark:border-purple-400/40' : 'border-slate-200 dark:border-slate-700'}`} />
          {isPw && (
            <button type="button" tabIndex={-1} aria-label={vis ? 'Hide' : 'Show'} onClick={() => setShow((s) => ({ ...s, [k]: !s[k] }))}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer">{vis ? <EyeOff size={16} /> : <Eye size={16} />}</button>
          )}
        </div>
      </label>
    );
  };
  const Row = ({ name, on, always, hint, link, accent = 'indigo', Icon = Globe, children, remove }) => {
    const a = ACCENT[accent] || ACCENT.indigo;
    return (
      <div className="relative rounded-2xl border border-slate-200 dark:border-slate-700/70 bg-white dark:bg-slate-800/40 overflow-hidden transition-shadow hover:shadow-[0_2px_14px_rgba(15,23,42,.06)]">
        <span className={`absolute left-0 inset-y-0 w-1 ${a.bar}`} />
        <div className="p-4 pl-5">
          <div className="flex items-center gap-3">
            <span className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${a.tile}`}><Icon size={18} /></span>
            <span className="flex-1 min-w-0 text-[14.5px] font-extrabold text-slate-900 dark:text-white truncate">{name}</span>
            {always ? (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"><Check size={12} /> Always on</span>
            ) : on ? (
              <div className="flex items-center gap-2.5">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"><span className="w-1.5 h-1.5 rounded-full bg-emerald-500" /> On</span>
                {remove && <button type="button" disabled={busy} onClick={() => save({ [remove]: true })} className="text-[11.5px] font-bold text-rose-600 hover:text-rose-500 whitespace-nowrap cursor-pointer disabled:opacity-50">Turn off</button>}
              </div>
            ) : (
              <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-slate-100 text-slate-500 dark:bg-white/10 dark:text-slate-400">Off</span>
            )}
          </div>
          <p className="text-[12.5px] leading-relaxed text-slate-500 dark:text-slate-400 mt-2">
            {hint}
            {link && <> <a href={link.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 font-semibold text-brand-800 dark:text-purple-300 hover:underline">{link.label}<ExternalLink size={11} /></a></>}
          </p>
          {children && <div className="mt-3 grid gap-2.5">{children}</div>}
        </div>
      </div>
    );
  };
  return (
    <div className="fixed inset-0 z-[80] bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose(null)}>
      <div role="dialog" aria-modal="true" aria-label="Job sources" className="w-full max-w-[540px] max-h-[90vh] flex flex-col rounded-3xl bg-white dark:bg-slate-900 shadow-2xl overflow-hidden">
        {/* header */}
        <div className="shrink-0 relative px-6 pt-6 pb-5 border-b border-slate-100 dark:border-slate-800">
          <div className="absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-brand-800/[0.06] to-transparent dark:from-purple-400/[0.07] pointer-events-none" />
          <div className="relative flex items-start gap-3.5">
            <span className="w-11 h-11 rounded-2xl bg-gradient-to-br from-brand-800 to-purple-600 text-white flex items-center justify-center shrink-0 shadow-lg shadow-brand-800/25"><Settings2 size={21} /></span>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-[19px] font-black text-slate-900 dark:text-white">Job sources</h2>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-brand-800/10 text-brand-800 dark:bg-purple-400/15 dark:text-purple-200">{onCount} of 12 active</span>
              </div>
              <p className="text-[13px] text-slate-500 dark:text-slate-400 mt-0.5">More sources find more jobs.</p>
              <span className="inline-flex items-center gap-1.5 mt-2 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-500 dark:bg-white/5 dark:text-slate-400"><Lock size={11} /> Keys are encrypted on the server · never shown again</span>
            </div>
            <button type="button" onClick={() => !busy && onClose(null)} aria-label="Close" className="w-8 h-8 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10 flex items-center justify-center cursor-pointer shrink-0"><X size={18} /></button>
          </div>
        </div>
        {/* sources */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-3">
          <Row name="Free sources" always accent="emerald" Icon={Sparkles} hint="About 130 US company career pages (Greenhouse, Lever, Ashby), plus remote jobs from Remotive, Himalayas, Jobicy and RemoteOK." />
          <Row name="Adzuna" on={sources?.adzuna} remove="remove_adzuna" accent="sky" Icon={Building2} hint="Jobs from thousands of US employers, banks included. Free key at" link={{ label: 'developer.adzuna.com', url: 'https://developer.adzuna.com' }}>
            {field('adzuna_id', 'App ID', 'text')}{field('adzuna_key', 'App key')}
          </Row>
          <Row name="JSearch (Google Jobs)" on={sources?.jsearch} remove="remove_jsearch" accent="rose" Icon={Globe} hint="Jobs from LinkedIn, Indeed, Glassdoor and company sites through Google Jobs. Key from" link={{ label: 'rapidapi.com', url: 'https://rapidapi.com/letscrape-6bRBa3QguO5/api/jsearch' }}>
            {field('jsearch_key', 'RapidAPI key')}
          </Row>
          <Row name="USAJOBS (US government)" on={sources?.usajobs} remove="remove_usajobs" accent="indigo" Icon={ShieldCheck} hint="Federal jobs. Most need US citizenship, so they never show with H-1B only. Free key at" link={{ label: 'developer.usajobs.gov', url: 'https://developer.usajobs.gov' }}>
            {field('usajobs_key', 'API key')}{field('usajobs_email', 'Email used to sign up', 'email')}
          </Row>
          <Row name="Jooble" on={sources?.jooble} remove="remove_jooble" accent="violet" Icon={Briefcase} hint="Jobs gathered from many US job sites. Free key at" link={{ label: 'jooble.org', url: 'https://jooble.org/api/about' }}>
            {field('jooble_key', 'API key')}
          </Row>
          <Row name="Careerjet" on={sources?.careerjet} remove="remove_careerjet" accent="sky" Icon={Globe} hint="A large US job aggregator across many sites. Free affiliate key at" link={{ label: 'partners.careerjet.com', url: 'https://partners.careerjet.com' }}>
            {field('careerjet_affid', 'Affiliate ID')}
          </Row>
          <Row name="Findwork" on={sources?.findwork} remove="remove_findwork" accent="emerald" Icon={BriefcaseBusiness} hint="US software and tech roles. Free API token at" link={{ label: 'findwork.dev', url: 'https://findwork.dev/developers/' }}>
            {field('findwork_key', 'API token')}
          </Row>
          <Row name="APIJobs" on={sources?.apijobs} remove="remove_apijobs" accent="rose" Icon={Search} hint="US jobs gathered from thousands of boards. Free key at" link={{ label: 'apijobs.dev', url: 'https://www.apijobs.dev' }}>
            {field('apijobs_key', 'API key')}
          </Row>
        </div>
        {/* footer */}
        <div className="shrink-0 flex items-center justify-between gap-2 px-6 py-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/30">
          <span className="text-[12px] text-slate-400 dark:text-slate-500 hidden sm:block">{dirty ? 'Unsaved keys' : 'Paste a key to add a source'}</span>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => onClose(null)} disabled={busy} className="h-10 px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-[14px] font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5 whitespace-nowrap cursor-pointer disabled:opacity-60">Close</button>
            <button type="button" onClick={() => save()} disabled={busy || !dirty} className="h-10 px-5 rounded-xl bg-gradient-to-br from-brand-800 to-purple-600 text-white text-[14px] font-bold whitespace-nowrap inline-flex items-center gap-2 cursor-pointer shadow-lg shadow-brand-800/25 disabled:opacity-50 disabled:shadow-none transition-shadow">
              {busy ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />} Save keys
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function JobCard({ job, onApply, onBrowser, children }) {
  const m = job.match;
  const look = MATCH_LOOK[m.level] || MATCH_LOOK.fair;
  const deg = Math.round((m.score / 100) * 360);
  const facts = [
    { icon: MapPin, text: job.location || 'United States' },
    { icon: job.mode === 'remote' ? Wifi : job.mode === 'hybrid' ? Building2 : job.shown_as === 'relocation' ? Plane : MapPin, text: job.shown_as === 'relocation' ? `On-site · relocation${job.relocation_help ? ' help offered' : ''}` : MODE_WORD[job.mode] },
    job.salary && { icon: DollarSign, text: job.salary },
    { icon: Clock, text: job.job_type || 'Full-time' },
    { icon: Briefcase, text: m.seniority + (m.years_asked != null ? ` · ${m.years_asked}+ years` : '') },
  ].filter(Boolean);
  return (
    <article className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/40 overflow-hidden flex flex-col sm:flex-row">
      <div className="flex-1 min-w-0 p-4">
        <div className="flex items-start gap-3">
          <span className="w-12 h-12 rounded-xl border border-slate-200 dark:border-slate-700 bg-white flex items-center justify-center shrink-0 overflow-hidden">
            <img src={`https://www.google.com/s2/favicons?domain=${encodeURIComponent(new URL(job.url).hostname.includes('greenhouse') || new URL(job.url).hostname.includes('lever') || new URL(job.url).hostname.includes('ashby') ? `${job.company.toLowerCase().replace(/\s+/g, '')}.com` : new URL(job.url).hostname)}&sz=64`} alt="" className="w-7 h-7" />
          </span>
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap gap-1.5 mb-1">
              {job.days != null && <span className="px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[11.5px] font-bold">{ago(job.days)}</span>}
              {job.days != null && job.days <= 7 && <span className="px-2 py-0.5 rounded-md bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 text-[11.5px] font-bold">Early applicant</span>}
              {job.h1b === 'no'
                ? <span className="px-2 py-0.5 rounded-md bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 text-[11.5px] font-bold inline-flex items-center gap-1"><ShieldAlert size={12} /> No visa sponsorship</span>
                : job.h1b === 'unknown'
                ? <span className="px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[11.5px] font-bold inline-flex items-center gap-1"><ShieldQuestion size={12} /> Check H-1B</span>
                : <span className="px-2 py-0.5 rounded-md bg-violet-50 dark:bg-violet-500/15 text-violet-700 dark:text-violet-300 text-[11.5px] font-bold inline-flex items-center gap-1"><ShieldCheck size={12} /> {job.h1b === 'yes' ? 'Sponsors H-1B' : 'H-1B sponsor before'}</span>}
              {job.similar && <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-white/10 text-slate-600 dark:text-slate-300 text-[11.5px] font-bold">Similar title</span>}
            </div>
            <h4 className="text-[16px] font-black text-slate-900 dark:text-white leading-snug">{job.title}</h4>
            <p className="text-[13px] text-slate-500 truncate"><span className="text-slate-800 dark:text-slate-200">{job.company}</span>{job.industry ? ` / ${job.industry}` : ''}{job.stage ? ` · ${job.stage}` : ''}{job.source && job.source !== 'Company careers page' ? ` · via ${job.source}` : ''}</p>
          </div>
        </div>
        <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5">
          {facts.map((f, i) => <span key={i} className="text-[13px] text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 min-w-0"><f.icon size={15} className="text-slate-400 shrink-0" /><span className="truncate">{f.text}</span></span>)}
        </div>
        {m.skills_found?.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1">
            {m.skills_found.slice(0, 8).map((s) => <span key={s} className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-white/10 text-[11.5px] font-semibold text-slate-600 dark:text-slate-300">{s}</span>)}
          </div>
        )}
        {children}
        <div className="mt-3 flex items-center justify-end gap-3">
          {job.url_note === 'Search' && <span className="text-[12px] text-slate-500">Opens a search for the employer's own job page</span>}
          {onBrowser && (
            <button type="button" onClick={onBrowser} title="Open this job in the app's own Browser instead of Chrome"
              className="h-9 px-3.5 rounded-full border border-slate-300 dark:border-white/20 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5 text-[13px] font-bold whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer">
              App Browser
            </button>
          )}
          <button type="button" onClick={onApply} className="h-9 px-4 rounded-full bg-emerald-400 hover:bg-emerald-500 text-slate-900 text-[13px] font-black whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer">
            {job.url_note === 'Search' ? 'FIND & APPLY' : 'APPLY'} <ExternalLink size={14} />
          </button>
        </div>
      </div>
      <div className="sm:w-[190px] shrink-0 bg-gradient-to-b from-slate-900 to-slate-700 text-white p-4 flex sm:flex-col items-center justify-center gap-4">
        <div className="w-[84px] h-[84px] rounded-full grid place-items-center shrink-0" style={{ background: `conic-gradient(${look.ring} ${deg}deg, rgba(255,255,255,.12) 0)` }}>
          <div className="w-[72px] h-[72px] rounded-full bg-slate-900 grid place-items-center"><span className="text-[24px] font-black">{m.score}<span className="text-[13px]">%</span></span></div>
        </div>
        <div className="flex-1 sm:flex-none w-full">
          <p className="text-[13px] font-black tracking-wide text-center">{look.word}</p>
          <div className="mt-2 space-y-1 text-[12px]">
            {[['Experience', m.experience], ['Skill', m.skill], ['Title', m.title]].map(([k, v]) => (
              <div key={k} className="flex justify-between gap-2 text-white/80"><span>{k}</span><span className="font-bold text-white">{v}%</span></div>
            ))}
          </div>
        </div>
      </div>
    </article>
  );
}

/* the job titles the dropdown offers (the CV's own titles come first) */
const JOB_TITLES = [
  // Software
  'Software Engineer', 'Senior Software Engineer', 'Staff Software Engineer', 'Principal Software Engineer', 'Lead Software Engineer', 'Junior Software Engineer', 'Software Developer', 'Senior Software Developer',
  'Application Developer', 'Frontend Engineer', 'Frontend Developer', 'Senior Frontend Engineer', 'Backend Engineer', 'Backend Developer', 'Senior Backend Engineer', 'Full Stack Engineer',
  'Full Stack Developer', 'Senior Full Stack Engineer', 'Web Developer', 'UI Developer', 'Java Developer', 'Senior Java Developer', 'Java Full Stack Developer', 'Python Developer',
  'Senior Python Developer', 'JavaScript Developer', 'TypeScript Developer', 'React Developer', 'React Native Developer', 'Angular Developer', 'Vue.js Developer', 'Node.js Developer',
  '.NET Developer', 'C# Developer', 'C++ Developer', 'Go Developer', 'Golang Engineer', 'Rust Engineer', 'Ruby on Rails Developer', 'PHP Developer',
  'Laravel Developer', 'WordPress Developer', 'Scala Developer', 'Kotlin Developer', 'Swift Developer', 'Embedded Software Engineer', 'Firmware Engineer', 'Systems Engineer',
  'Software Engineer in Test', 'SDET', 'Mobile Engineer', 'Mobile Developer', 'iOS Engineer', 'iOS Developer', 'Android Engineer', 'Android Developer',
  'Flutter Developer', 'Game Developer', 'Unity Developer', 'Unreal Engine Developer', 'Blockchain Developer', 'Smart Contract Developer', 'API Developer', 'Integration Engineer',
  'Mainframe Developer', 'COBOL Developer', 'ETL Developer', 'Informatica Developer', 'SQL Developer', 'PL/SQL Developer', 'Database Developer', 'ServiceNow Developer',
  'Salesforce Developer', 'Salesforce Administrator', 'Salesforce Architect', 'Workday Consultant', 'Workday Integration Developer', 'SAP Consultant', 'SAP ABAP Developer', 'SAP FICO Consultant',
  'SAP MM Consultant', 'SAP SD Consultant', 'SAP Basis Administrator', 'Oracle Developer', 'Oracle EBS Consultant', 'Dynamics 365 Developer', 'SharePoint Developer', 'Power BI Developer',
  'Power Platform Developer', 'RPA Developer', 'UiPath Developer', 'Pega Developer', 'Guidewire Developer', 'Mulesoft Developer', 'Technical Lead', 'Engineering Manager',
  'Senior Engineering Manager', 'Director of Engineering', 'VP of Engineering', 'CTO', 'Software Architect', 'Solutions Architect', 'Enterprise Architect', 'Technical Architect',
  'Application Architect',
  // Cloud & DevOps
  'DevOps Engineer', 'Senior DevOps Engineer', 'Site Reliability Engineer', 'Platform Engineer', 'Cloud Engineer', 'Cloud Architect', 'AWS Engineer', 'AWS Solutions Architect',
  'Azure Engineer', 'Azure Cloud Architect', 'GCP Engineer', 'Kubernetes Engineer', 'Infrastructure Engineer', 'Build and Release Engineer', 'Release Manager', 'Linux Administrator',
  'Systems Administrator', 'Windows Administrator', 'Network Engineer', 'Senior Network Engineer', 'Network Administrator', 'Network Architect', 'VMware Engineer', 'Storage Engineer',
  'Database Administrator', 'Oracle DBA', 'SQL Server DBA', 'IT Support Specialist', 'Help Desk Technician', 'Desktop Support Technician', 'Technical Support Engineer', 'IT Manager',
  'IT Director', 'IT Project Manager', 'IT Analyst', 'IT Auditor',
  // Data & AI
  'Data Engineer', 'Senior Data Engineer', 'Big Data Engineer', 'Data Architect', 'Data Analyst', 'Senior Data Analyst', 'Business Intelligence Analyst', 'BI Developer',
  'Tableau Developer', 'Reporting Analyst', 'Analytics Engineer', 'Data Scientist', 'Senior Data Scientist', 'Machine Learning Engineer', 'AI Engineer', 'Generative AI Engineer',
  'LLM Engineer', 'MLOps Engineer', 'NLP Engineer', 'Computer Vision Engineer', 'Research Scientist', 'Applied Scientist', 'Quantitative Analyst', 'Quantitative Developer',
  'Statistician', 'Data Governance Analyst', 'Data Quality Analyst', 'Master Data Analyst', 'Snowflake Developer', 'Databricks Engineer', 'Hadoop Developer', 'Spark Developer',
  // Security
  'Security Engineer', 'Cybersecurity Analyst', 'Information Security Analyst', 'SOC Analyst', 'Security Operations Analyst', 'Penetration Tester', 'Application Security Engineer', 'Cloud Security Engineer',
  'Network Security Engineer', 'Security Architect', 'IAM Engineer', 'Identity and Access Management Analyst', 'GRC Analyst', 'Cybersecurity Risk Analyst', 'Vulnerability Management Analyst', 'Incident Response Analyst',
  'Threat Intelligence Analyst', 'CISO',
  // Quality
  'QA Engineer', 'QA Analyst', 'Software Tester', 'Manual Tester', 'QA Automation Engineer', 'Test Automation Engineer', 'Selenium Tester', 'Performance Test Engineer',
  'QA Lead', 'QA Manager', 'Quality Engineer', 'Quality Assurance Specialist', 'Quality Control Inspector',
  // Product, Project & Design
  'Product Manager', 'Senior Product Manager', 'Technical Product Manager', 'Product Owner', 'Associate Product Manager', 'Director of Product', 'Project Manager', 'Senior Project Manager',
  'Technical Project Manager', 'Program Manager', 'Technical Program Manager', 'PMO Analyst', 'Scrum Master', 'Agile Coach', 'Delivery Manager', 'Business Analyst',
  'Senior Business Analyst', 'Business Systems Analyst', 'Systems Analyst', 'Functional Analyst', 'Requirements Analyst', 'Process Analyst', 'Process Improvement Analyst', 'UX Designer',
  'UI Designer', 'UI/UX Designer', 'Product Designer', 'UX Researcher', 'Graphic Designer', 'Visual Designer', 'Web Designer', 'Motion Designer',
  'Interaction Designer', 'Technical Writer', 'Content Designer',
  // Financial Crime & Compliance
  'AML Analyst', 'Senior AML Analyst', 'AML Investigator', 'AML Specialist', 'AML Compliance Officer', 'AML Manager', 'AML & KYC Analyst', 'KYC Analyst',
  'Senior KYC Analyst', 'KYC Specialist', 'CDD Analyst', 'EDD Analyst', 'Client Onboarding Analyst', 'Customer Due Diligence Analyst', 'BSA Analyst', 'BSA/AML Analyst',
  'BSA Officer', 'Financial Crimes Analyst', 'Financial Crime Compliance', 'Financial Crimes Investigator', 'Transaction Monitoring Analyst', 'Sanctions Analyst', 'OFAC Analyst', 'Sanctions Screening Analyst',
  'Fraud Analyst', 'Fraud Investigator', 'Fraud Specialist', 'Fraud Prevention Analyst', 'Anti-Fraud Analyst', 'Compliance Analyst', 'Senior Compliance Analyst', 'Compliance Officer',
  'Compliance Specialist', 'Compliance Manager', 'Regulatory Compliance Analyst', 'Regulatory Reporting Analyst', 'Compliance Testing Analyst', 'Quality Assurance Analyst AML', 'Chief Compliance Officer', 'SAR Analyst',
  'Investigations Analyst', 'Due Diligence Analyst', 'Third Party Risk Analyst', 'Vendor Risk Analyst',
  // Finance & Banking
  'Financial Analyst', 'Senior Financial Analyst', 'FP&A Analyst', 'FP&A Manager', 'Finance Manager', 'Controller', 'Assistant Controller', 'Accountant',
  'Senior Accountant', 'Staff Accountant', 'Cost Accountant', 'Tax Accountant', 'Tax Analyst', 'Auditor', 'Internal Auditor', 'External Auditor',
  'Accounts Payable Specialist', 'Accounts Receivable Specialist', 'Payroll Specialist', 'Bookkeeper', 'Billing Specialist', 'Treasury Analyst', 'Investment Analyst', 'Investment Banking Analyst',
  'Equity Research Analyst', 'Portfolio Manager', 'Wealth Management Associate', 'Financial Advisor', 'Credit Analyst', 'Credit Risk Analyst', 'Loan Officer', 'Mortgage Underwriter',
  'Underwriter', 'Loan Processor', 'Risk Analyst', 'Market Risk Analyst', 'Operational Risk Analyst', 'Enterprise Risk Analyst', 'Model Risk Analyst', 'Model Validation Analyst',
  'Actuarial Analyst', 'Actuary', 'Insurance Claims Adjuster', 'Claims Analyst', 'Bank Teller', 'Personal Banker', 'Relationship Manager', 'Branch Manager',
  'Operations Analyst', 'Banking Operations Analyst', 'Trade Support Analyst', 'Settlements Analyst', 'Reconciliation Analyst', 'Payments Analyst',
  // Sales & Marketing
  'Account Executive', 'Senior Account Executive', 'Account Manager', 'Key Account Manager', 'Sales Representative', 'Inside Sales Representative', 'Sales Development Representative', 'Business Development Representative',
  'Business Development Manager', 'Sales Manager', 'Sales Engineer', 'Solutions Engineer', 'Pre-Sales Consultant', 'Customer Success Manager', 'Customer Success Specialist', 'Marketing Manager',
  'Digital Marketing Manager', 'Digital Marketing Specialist', 'Marketing Coordinator', 'Marketing Analyst', 'Product Marketing Manager', 'Growth Marketing Manager', 'SEO Specialist', 'SEM Specialist',
  'PPC Specialist', 'Social Media Manager', 'Content Marketing Manager', 'Content Writer', 'Copywriter', 'Brand Manager', 'Email Marketing Specialist', 'Marketing Operations Manager',
  'Communications Specialist', 'Public Relations Specialist', 'Event Coordinator',
  // Operations & Supply Chain
  'Operations Manager', 'Operations Coordinator', 'Business Operations Analyst', 'Supply Chain Analyst', 'Supply Chain Manager', 'Logistics Coordinator', 'Logistics Manager', 'Procurement Specialist',
  'Purchasing Agent', 'Buyer', 'Inventory Analyst', 'Inventory Manager', 'Warehouse Manager', 'Demand Planner', 'Production Planner', 'Materials Planner',
  'Import/Export Coordinator', 'Fleet Manager', 'Facilities Manager', 'Office Manager', 'Administrative Assistant', 'Executive Assistant', 'Receptionist', 'Data Entry Clerk',
  'Virtual Assistant',
  // HR & Recruiting
  'Recruiter', 'Technical Recruiter', 'IT Recruiter', 'Senior Recruiter', 'Talent Acquisition Specialist', 'Talent Acquisition Manager', 'Sourcer', 'HR Generalist',
  'HR Coordinator', 'HR Specialist', 'HR Manager', 'HR Business Partner', 'HR Assistant', 'Benefits Specialist', 'Compensation Analyst', 'HRIS Analyst',
  'Learning and Development Specialist', 'Training Coordinator', 'Employee Relations Specialist',
  // Customer Service
  'Customer Service Representative', 'Customer Support Specialist', 'Call Center Representative', 'Client Services Associate', 'Customer Experience Specialist', 'Technical Support Specialist', 'Support Engineer', 'Service Desk Analyst',
  // Engineering
  'Mechanical Engineer', 'Electrical Engineer', 'Civil Engineer', 'Structural Engineer', 'Chemical Engineer', 'Industrial Engineer', 'Manufacturing Engineer', 'Process Engineer',
  'Project Engineer', 'Design Engineer', 'Hardware Engineer', 'Electronics Engineer', 'Controls Engineer', 'Automation Engineer', 'PLC Engineer', 'Aerospace Engineer',
  'Biomedical Engineer', 'Environmental Engineer', 'Petroleum Engineer', 'Mining Engineer', 'HVAC Engineer', 'Field Engineer', 'Test Engineer', 'Validation Engineer',
  'Reliability Engineer', 'Maintenance Engineer', 'CAD Designer', 'Drafter', 'Estimator', 'Construction Manager', 'Site Engineer',
  // Healthcare & Life Sciences
  'Registered Nurse', 'Licensed Practical Nurse', 'Nurse Practitioner', 'Medical Assistant', 'Physician Assistant', 'Pharmacist', 'Pharmacy Technician', 'Physical Therapist',
  'Occupational Therapist', 'Respiratory Therapist', 'Radiologic Technologist', 'Medical Coder', 'Medical Biller', 'Medical Billing Specialist', 'Healthcare Administrator', 'Health Information Technician',
  'Clinical Research Associate', 'Clinical Research Coordinator', 'Clinical Data Manager', 'Clinical Data Analyst', 'Healthcare Data Analyst', 'Epic Analyst', 'Regulatory Affairs Specialist', 'Pharmacovigilance Specialist',
  'Drug Safety Associate', 'Biostatistician', 'Laboratory Technician', 'Lab Analyst', 'Research Associate', 'Scientist', 'Microbiologist', 'Chemist',
  'Biologist',
  // Legal
  'Paralegal', 'Legal Assistant', 'Legal Analyst', 'Contract Manager', 'Contracts Administrator', 'Corporate Counsel', 'Attorney', 'Compliance Counsel',
  'Legal Operations Specialist', 'Privacy Analyst',
  // Education & Other
  'Teacher', 'Instructional Designer', 'Tutor', 'Academic Advisor', 'Research Assistant', 'Consultant', 'Management Consultant', 'Strategy Analyst',
  'Policy Analyst', 'Economist', 'Real Estate Agent', 'Property Manager', 'Hospitality Manager', 'Restaurant Manager', 'Retail Store Manager', 'Sales Associate',
  'Driver', 'Delivery Driver', 'Truck Driver', 'Electrician', 'Plumber', 'Mechanic', 'Technician', 'Security Guard',
];

function TitleInput({ value, onChange, options, autoFocus }) {
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const q = value.trim().toLowerCase();
  const shown = options.filter((o) => !q || o.toLowerCase().includes(q)).filter((o) => o.toLowerCase() !== q).slice(0, 200);
  const pick = (o) => { onChange(o); setOpen(false); };
  return (
    <div className="relative flex-1">
      <input value={value} autoFocus={autoFocus} placeholder="e.g. Software Engineer" role="combobox" aria-expanded={open && shown.length > 0} aria-label="Job title"
        onChange={(e) => { onChange(e.target.value); setOpen(true); setHi(0); }}
        onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 120)}
        onKeyDown={(e) => {
          if (!open || !shown.length) return;
          if (e.key === 'ArrowDown') { e.preventDefault(); setHi((h) => (h + 1) % shown.length); }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setHi((h) => (h - 1 + shown.length) % shown.length); }
          else if (e.key === 'Enter') { e.preventDefault(); pick(shown[hi]); }
          else if (e.key === 'Escape') setOpen(false);
        }}
        className="w-full h-11 pl-3 pr-9 rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-white/[0.04] text-[15px] text-slate-900 dark:text-white outline-none focus:border-brand-500" />
      <button type="button" tabIndex={-1} aria-label="Show job titles" onMouseDown={(e) => { e.preventDefault(); setOpen((v) => !v); }}
        className="absolute right-1.5 top-1.5 w-8 h-8 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10 flex items-center justify-center cursor-pointer"><ChevronDown size={16} /></button>
      {open && shown.length > 0 && (
        <ul role="listbox" className="absolute z-10 left-0 right-0 mt-1 max-h-64 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl py-1">
          {shown.map((o, i) => (
            <li key={o} role="option" aria-selected={i === hi} ref={i === hi ? (el) => el?.scrollIntoView({ block: 'nearest' }) : undefined} onMouseDown={(e) => { e.preventDefault(); pick(o); }} onMouseEnter={() => setHi(i)}
              className={`px-3 py-2 text-[14px] cursor-pointer ${i === hi ? 'bg-brand-800/[0.07] dark:bg-purple-400/15 text-brand-800 dark:text-purple-200' : 'text-slate-700 dark:text-slate-200'}`}>{o}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* the CV dropdown at the top of the page */
function CvPicker({ list, shown, q, setQ, openId, onPick, onRemove, analysis, onAnalysis }) {
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const off = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    const esc = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', off); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', off); document.removeEventListener('keydown', esc); };
  }, [open]);
  const cur = (list || []).find((c) => c.id === openId);
  const initial = (c) => (c.name || c.file_name).slice(0, 1).toUpperCase();
  return (
    <div ref={box} className="relative">
      <div className={`${softCard} flex items-center gap-2 pr-3`}>
      <button type="button" onClick={() => setOpen((v) => !v)} aria-haspopup="listbox" aria-expanded={open} disabled={!list}
        className="flex-1 min-w-0 px-4 py-3 rounded-2xl flex items-center gap-3 text-left cursor-pointer">
        <span className="text-[12px] font-black uppercase tracking-wide text-slate-400 shrink-0 hidden sm:block">CV {list ? <span className="text-slate-300">· {list.length}</span> : null}</span>
        {!list ? <Loader2 size={18} className="animate-spin text-slate-400" />
          : cur ? (
            <>
              <span className="w-9 h-9 rounded-xl bg-brand-800 text-white text-[13px] font-black flex items-center justify-center shrink-0">{initial(cur)}</span>
              <span className="flex-1 min-w-0">
                <span className="flex items-center gap-1.5 min-w-0">
                  <span className="text-[15px] font-black text-slate-900 dark:text-white truncate">{cur.name || cur.file_name}</span>
                  {cur.rating && <ScoreBadge rating={cur.rating} />}
                </span>
                <span className="block text-[12.5px] text-slate-500 truncate">{cur.headline || cur.file_name} · {when(cur.date)}{cur.uploaded_by ? ` · ${cur.uploaded_by}` : ''}</span>
              </span>
            </>
          ) : <span className="flex-1 text-[14px] text-slate-500">{list.length ? 'Choose a CV' : 'No CVs yet. Upload one to start.'}</span>}
        <ChevronDown size={18} className={`text-slate-400 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {cur && (
        <button type="button" onClick={onAnalysis} aria-pressed={!!analysis}
          className={`h-10 px-3.5 rounded-xl text-[13px] font-bold whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer shrink-0 ${analysis ? 'bg-brand-800 text-white hover:bg-brand-900' : 'border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5'}`}>
          {analysis ? <EyeOff size={16} /> : <Eye size={16} />} {analysis ? 'Hide analysis' : 'Show analysis'}
        </button>
      )}
      </div>

      {open && list && (
        <div className="absolute z-30 left-0 right-0 mt-1.5 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden">
          {list.length > 3 && (
            <label className="m-2 h-9 px-3 rounded-lg bg-slate-100 dark:bg-white/5 flex items-center gap-2 text-[13px]">
              <Search size={15} className="text-slate-400" />
              <input value={q} onChange={(e) => setQ(e.target.value)} autoFocus placeholder="Search by name or role" aria-label="Search CVs" className="flex-1 bg-transparent outline-none" />
            </label>
          )}
          <ul role="listbox" className="p-1.5 max-h-[60vh] overflow-y-auto">
            {!shown.length ? <li className="py-6 text-center text-[13px] text-slate-500">{list.length ? 'No CV matches.' : 'No CVs yet.'}</li>
              : shown.map((c) => (
                <li key={c.id} className="relative group" role="option" aria-selected={openId === c.id}>
                  <button type="button" onClick={() => { onPick(c.id); setOpen(false); }} aria-current={openId === c.id}
                    className={`w-full text-left pl-3 pr-10 py-2.5 rounded-xl flex items-center gap-3 cursor-pointer ${openId === c.id ? 'bg-brand-800/[0.08] dark:bg-purple-400/15' : 'hover:bg-slate-50 dark:hover:bg-white/5'}`}>
                    <span className="w-9 h-9 rounded-xl bg-brand-800 text-white text-[13px] font-black flex items-center justify-center shrink-0">{initial(c)}</span>
                    <span className="flex-1 min-w-0">
                      <span className="flex items-center gap-1.5 min-w-0">
                        <span className="text-[14px] font-bold text-slate-900 dark:text-white truncate">{c.name || c.file_name}</span>
                        {c.rating && <ScoreBadge rating={c.rating} />}
                      </span>
                      <span className="block text-[12.5px] text-slate-500 truncate">{c.headline || c.file_name} · {when(c.date)}{c.uploaded_by ? ` · ${c.uploaded_by}` : ''}</span>
                    </span>
                    {openId === c.id && <Check size={16} className="text-brand-800 dark:text-purple-300 shrink-0 group-hover:opacity-0" />}
                  </button>
                  <button type="button" onClick={() => { setOpen(false); onRemove(c); }} aria-label={`Remove the CV of ${c.name || c.file_name}`} title="Remove"
                    className="absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/15 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100 transition-opacity cursor-pointer">
                    <X size={16} />
                  </button>
                </li>
              ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ job result filters */
const NO_FILTERS = { date: 0, titles: [], levels: [], types: [], modes: [], sectors: [], years: [], h1b: false };
const DATE_OPTS = [[0, 'Any time'], [1, 'Past 24 hours'], [3, 'Past 3 days'], [7, 'Past week'], [14, 'Past 2 weeks'], [30, 'Past month']];
const LEVEL_OPTS = ['Intern / New Grad', 'Entry level', 'Mid level', 'Senior', 'Staff / principal'];
const TYPE_OPTS = ['Full-time', 'Part-time', 'Contract', 'Internship'];
const MODE_OPTS = [['remote', 'Remote'], ['hybrid', 'Hybrid'], ['onsite', 'Onsite'], ['relocation', 'Relocation']];
const YEAR_OPTS = [['0-2', '0-2 years'], ['3-5', '3-5 years'], ['6-9', '6-9 years'], ['10+', '10+ years']];
const yearsBand = (y) => (y == null ? null : y <= 2 ? '0-2' : y <= 5 ? '3-5' : y <= 9 ? '6-9' : '10+');
const lowerTitleFit = (title, q) => { const t = title.toLowerCase(); return q.toLowerCase().split(/\s+/).filter((w) => w.length > 1).every((w) => t.includes(w.replace(/s$/, ''))); };

function filterJobs(jobs, f) {
  return jobs.filter((j) => {
    if (f.date && (j.days == null || j.days > f.date)) return false;
    if (f.titles.length && !f.titles.some((t) => lowerTitleFit(j.title, t))) return false;
    if (f.levels.length && !f.levels.includes(j.match.seniority)) return false;
    if (f.types.length && !f.types.includes(j.job_type || 'Full-time')) return false;
    if (f.modes.length && !f.modes.includes(j.shown_as === 'relocation' ? 'relocation' : j.mode)) return false;
    if (f.sectors.length && !f.sectors.includes(j.sector || 'Other')) return false;
    if (f.years.length && !f.years.includes(yearsBand(j.match.years_asked))) return false;
    if (f.h1b && (j.h1b === 'no' || j.h1b === 'unknown')) return false;
    return true;
  });
}

function JobFilters({ jobs, titles, f, setF }) {
  const count = (fn, v) => jobs.filter((j) => fn(j) === v).length;
  const sectors = [...new Set(jobs.map((j) => j.sector || 'Other'))].sort();
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const shown = filterJobs(jobs, f, titles).length;
  const any = JSON.stringify(f) !== JSON.stringify(NO_FILTERS);
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <FilterChip label="Date Posted" single value={f.date ? [f.date] : []} onChange={(v) => set('date', v[0] || 0)}
          options={DATE_OPTS.map(([v, l]) => ({ v, l, n: v ? jobs.filter((j) => j.days != null && j.days <= v).length : jobs.length }))} />
        <FilterChip label="United States" fixed />
        {titles.length > 0 && <FilterChip label="Job title" value={f.titles} onChange={(v) => set('titles', v)}
          options={titles.map((t) => ({ v: t, l: t, n: jobs.filter((j) => lowerTitleFit(j.title, t)).length }))} />}
        <FilterChip label="Experience level" value={f.levels} onChange={(v) => set('levels', v)}
          options={LEVEL_OPTS.map((l) => ({ v: l, l, n: count((j) => j.match.seniority, l) }))} />
        <FilterChip label="Job type" value={f.types} onChange={(v) => set('types', v)}
          options={TYPE_OPTS.map((l) => ({ v: l, l, n: count((j) => j.job_type || 'Full-time', l) }))} />
        <FilterChip label="Work type" value={f.modes} onChange={(v) => set('modes', v)}
          options={MODE_OPTS.map(([v, l]) => ({ v, l, n: count((j) => (j.shown_as === 'relocation' ? 'relocation' : j.mode), v) }))} />
        <FilterChip label="Industry" value={f.sectors} onChange={(v) => set('sectors', v)}
          options={sectors.map((l) => ({ v: l, l, n: count((j) => j.sector || 'Other', l) }))} />
        <FilterChip label="Years of Experience" value={f.years} onChange={(v) => set('years', v)}
          options={YEAR_OPTS.map(([v, l]) => ({ v, l, n: count((j) => yearsBand(j.match.years_asked), v) }))} />
        <button type="button" onClick={() => set('h1b', !f.h1b)} aria-pressed={f.h1b}
          className={`h-9 px-3 rounded-xl border text-[13px] font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${f.h1b ? 'bg-emerald-50 border-emerald-300 text-emerald-800 dark:bg-emerald-500/15 dark:border-emerald-500/40 dark:text-emerald-200' : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50'}`}>
          <ShieldCheck size={15} /> H-1B only
        </button>
      </div>
      <div className="flex items-center gap-3 text-[12.5px] text-slate-500">
        <span>Showing <b className="text-slate-800 dark:text-slate-100">{shown}</b> of {jobs.length} jobs</span>
        {any && <button type="button" onClick={() => setF(NO_FILTERS)} className="font-bold text-brand-800 dark:text-purple-300 hover:underline cursor-pointer">Clear filters</button>}
      </div>
    </div>
  );
}

function FilterChip({ label, options = [], value = [], onChange, single, fixed }) {
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const off = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    const esc = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', off); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', off); document.removeEventListener('keydown', esc); };
  }, [open]);
  const on = value.length > 0;
  const first = on ? options.find((o) => o.v === value[0])?.l : null;
  const text = fixed ? label : on ? `${first}${value.length > 1 ? ` (+${value.length - 1})` : ''}` : label;
  const flip = (v) => {
    if (single) { onChange(value[0] === v || !v ? [] : [v]); setOpen(false); return; }
    onChange(value.includes(v) ? value.filter((x) => x !== v) : [...value, v]);
  };
  return (
    <div ref={box} className="relative">
      <button type="button" disabled={fixed} onClick={() => setOpen((x) => !x)} aria-haspopup="listbox" aria-expanded={open}
        className={`h-9 px-3 rounded-xl border text-[13px] font-bold inline-flex items-center gap-1.5 whitespace-nowrap ${fixed ? 'bg-emerald-50 border-emerald-200 text-emerald-900 dark:bg-emerald-500/10 dark:border-emerald-500/30 dark:text-emerald-200 cursor-default' : on ? 'bg-emerald-50 border-emerald-300 text-emerald-900 dark:bg-emerald-500/15 dark:border-emerald-500/40 dark:text-emerald-100 cursor-pointer' : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer'}`}>
        {text} {!fixed && <ChevronDown size={14} className={`transition-transform ${open ? 'rotate-180' : ''}`} />}
      </button>
      {open && (
        <ul role="listbox" aria-label={label} className="absolute z-30 mt-1 min-w-[210px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl py-1">
          {options.map((o) => {
            const sel = single ? (value[0] || 0) === o.v : value.includes(o.v);
            return (
              <li key={String(o.v)} role="option" aria-selected={sel}>
                <button type="button" onClick={() => flip(o.v)} disabled={!o.n && !sel}
                  className="w-full px-3 py-2 flex items-center gap-2.5 text-left text-[13.5px] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5 disabled:opacity-40 cursor-pointer">
                  <span className={`w-4 h-4 ${single ? 'rounded-full' : 'rounded'} border-2 flex items-center justify-center shrink-0 ${sel ? 'bg-brand-800 border-brand-800 dark:bg-purple-400 dark:border-purple-400' : 'border-slate-300 dark:border-slate-600'}`}>{sel && <Check size={10} className="text-white" />}</span>
                  <span className="flex-1">{o.l}</span>
                  <span className="text-[12px] text-slate-400">{o.n}</span>
                </button>
              </li>
            );
          })}
          {!single && value.length > 0 && (
            <li className="border-t border-slate-100 dark:border-slate-800 mt-1 pt-1">
              <button type="button" onClick={() => onChange([])} className="w-full px-3 py-2 text-left text-[13px] font-bold text-brand-800 dark:text-purple-300 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer">Clear</button>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
