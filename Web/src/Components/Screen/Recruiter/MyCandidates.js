import { FestivalCardDecor } from '../../Utils/Festival/Festival';
import React, { useCallback, useContext, useEffect, useMemo, useState } from 'react';
import SocketContext from '../../context/SocketContext';
import {
  GraduationCap, Search, X, RefreshCw, Phone, MessageSquare, Mail, ExternalLink, MapPin, Briefcase, FileText,
  MessageCircle, CheckCircle2, Clock, FileSignature, UserRound, Loader2, ClipboardList, BarChart3,
} from 'lucide-react';
import { api } from '../Office/officeCommon';
import { useToast } from '../../context/ToastContext';
import { useChatNav } from '../../context/ChatNavContext';
import CvModal from '../Cvs/CvModal';
import CredentialFormModal from '../Credentials/CredentialFormModal';
import CandidateReportModal from './CandidateReportModal';

/**
 * My candidates (for recruiters): everyone assigned to me, with their whole profile, their agreements and CVs,
 * and a button to message them in GBT chat.
 */
const when = (d) => { try { return d ? new Date(d).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' }) : ''; } catch { return ''; } };
const STAGE_TONE = {
  SALES: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200',
  COMPLIANCE: 'bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300',
  RESUME: 'bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-200',
  MARKETING: 'bg-purple-50 text-purple-700 dark:bg-purple-950/50 dark:text-purple-300',
  PLACED: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
  COMPLETED: 'bg-emerald-600 text-white',
};

const cardCls = 'rounded-2xl border border-slate-200/80 dark:border-slate-700/70 bg-white dark:bg-[#1e1c26] shadow-[0_1px_2px_rgba(0,0,0,0.04)]';

function AgreementChip({ label, status }) {
  const s = status === 'SIGNED' ? ['bg-emerald-50 border-emerald-300 text-emerald-700 dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-300', CheckCircle2, 'signed']
    : status === 'SENT' ? ['bg-amber-50 border-amber-300 text-amber-800 dark:bg-amber-950/40 dark:border-amber-800 dark:text-amber-200', Clock, 'sent']
      : ['bg-slate-50 border-slate-200 text-slate-500 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-400', FileSignature, 'not signed'];
  const Icon = s[1];
  return <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[11px] font-bold ${s[0]}`}><Icon size={11} aria-hidden="true" /> {label} {s[2]}</span>;
}

export default function MyCandidates() {
  const toast = useToast();
  const chat = useChatNav();
  const [list, setList] = useState(null);
  const [q, setQ] = useState('');
  const [cvFor, setCvFor] = useState(null);
  const [credFor, setCredFor] = useState(null);
  const [reportFor, setReportFor] = useState(null);
  const [busy, setBusy] = useState(0);

  const load = useCallback(async () => {
    const r = await api('getMyCandidates', {});
    if (r?.error === 'False') setList(r.data || []); else { setList([]); toast.error(r?.message || 'Could not load your candidates'); }
  }, [toast]);
  useEffect(() => { load(); }, [load]);
  // Live: a manager assigned or removed a candidate -> the list changes at once, no reload needed
  const socket = useContext(SocketContext);
  useEffect(() => {
    if (!socket) return undefined;
    socket.on('candidate_assignment_changed', load);
    return () => socket.off('candidate_assignment_changed', load);
  }, [socket, load]);

  const shown = useMemo(() => (list || []).filter((c) => !q.trim()
    || `${c.name} ${c.email} ${c.phone} ${c.job_role} ${c.visa} ${c.location} ${c.skills}`.toLowerCase().includes(q.trim().toLowerCase())), [list, q]);

  const counts = useMemo(() => {
    const l = list || [];
    return [
      [l.length, 'Assigned to me'],
      [l.filter((c) => c.stage === 'MARKETING').length, 'In marketing'],
      [l.filter((c) => ['PLACED', 'COMPLETED'].includes(c.stage)).length, 'Placed'],
      [l.filter((c) => c.credentials && c.credentials.filled >= c.credentials.total).length, 'Credentials complete'],
    ];
  }, [list]);

  const message = async (c) => {
    if (!c.login) { toast.warning(`${c.name} has no GBT login yet, so you can't chat in the app`); return; }
    setBusy(c.pipeline_id);
    const r = await api('createDirectChat', { target_user_id: c.login.id });
    setBusy(0);
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not start the chat'); return; }
    window.dispatchEvent(new Event('gbt_chat_refresh'));
    chat?.open(r.data.id);
  };

  return (
    <div className="w-full max-w-[1180px] mx-auto space-y-4 animate-in fade-in duration-150">
      {/* the purple card from Home: title, my counts and the search */}
      <section className="relative overflow-hidden page-hero rounded-3xl sm:rounded-2xl bg-gradient-to-br from-brand-800 via-brand-plum to-brand-900 text-white px-5 py-5 sm:px-5 sm:pt-5 sm:pb-3.5 shadow-lg shadow-brand-800/20">
<FestivalCardDecor />
        <span aria-hidden="true" className="pointer-events-none absolute -top-32 -right-16 w-[300px] h-[300px] rounded-full bg-white/[0.08]" />
        <span aria-hidden="true" className="pointer-events-none absolute -bottom-36 right-44 w-[200px] h-[200px] rounded-full bg-white/[0.08]" />
        <div className="relative flex items-center gap-3">
          <span className="w-12 h-12 rounded-xl bg-white/[0.14] flex items-center justify-center shrink-0"><GraduationCap size={24} aria-hidden="true" /></span>
          <div className="flex-1 min-w-0">
            <p className="text-[13px] font-bold uppercase tracking-wide text-white/70">Recruiter</p>
            <h1 className="text-[22px] sm:text-[28px] leading-tight font-black truncate">My candidates</h1>
          </div>
          <button onClick={() => { setList(null); load(); }} title="Refresh" aria-label="Refresh" className="w-10 h-10 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center shrink-0 cursor-pointer">
            <RefreshCw size={17} className={list === null ? 'animate-spin' : ''} />
          </button>
        </div>
        <div className="relative mt-5 grid grid-cols-2 lg:grid-cols-4 gap-3">
          {counts.map(([n, t]) => (
            <div key={t} className="rounded-2xl bg-white/10 px-4 py-3 min-w-0">
              <p className="text-[24px] leading-none font-black tabular-nums">{list ? n : '…'}</p>
              <p className="mt-1.5 text-[13px] font-bold text-white/75 truncate">{t}</p>
            </div>
          ))}
        </div>
        <div className="relative mt-4">
          <Search size={17} className="absolute left-4 top-1/2 -translate-y-1/2 text-white/70" aria-hidden="true" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, phone, role, skill…" aria-label="Search my candidates"
            className="w-full h-11 pl-11 pr-10 rounded-xl bg-white/10 focus:bg-white/15 border border-transparent focus:border-white/30 text-[15px] text-white placeholder:text-white/60 outline-none" />
          {q && <button onClick={() => setQ('')} aria-label="Clear search" className="absolute right-3 top-1/2 -translate-y-1/2 text-white/80 cursor-pointer"><X size={16} /></button>}
        </div>
      </section>

      {list === null ? (
        <p className="flex items-center gap-2 text-slate-500 text-sm p-4"><Loader2 size={16} className="animate-spin" /> Loading your candidates…</p>
      ) : shown.length === 0 ? (
        <div className={`${cardCls} px-6 py-12 text-center`}>
          <span className="mx-auto w-14 h-14 rounded-2xl bg-brand-800/[0.07] text-brand-800 dark:bg-white/10 dark:text-white flex items-center justify-center"><GraduationCap size={26} aria-hidden="true" /></span>
          <p className="mt-4 text-[18px] font-black text-slate-900 dark:text-white">{q ? 'No candidate matches your search' : 'No candidates are assigned to you yet'}</p>
          <p className="mt-1 text-[14px] text-slate-500 dark:text-slate-400">{q ? 'Try a shorter word, or clear the search.' : 'When a manager assigns a candidate to you, they show up here with their profile, CVs and agreements.'}</p>
          {q && <button type="button" onClick={() => setQ('')} className="mt-5 h-11 px-5 rounded-xl bg-brand-800 hover:bg-[#33206c] text-white text-[14px] font-black inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"><X size={16} /> Clear search</button>}
        </div>
      ) : (
        <div className="grid gap-3.5 md:grid-cols-2">
          {shown.map((c) => (
            <article key={c.pipeline_id} className={`${cardCls} p-5 flex flex-col gap-3.5`} aria-label={c.name}>
              <header className="flex items-start gap-3">
                <span className="w-11 h-11 rounded-xl bg-brand-800/[0.07] text-brand-800 dark:bg-white/10 dark:text-white flex items-center justify-center text-[14px] font-black uppercase shrink-0">{String(c.name || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('')}</span>
                <div className="flex-1 min-w-0">
                  <h2 className="text-[16px] font-black text-slate-900 dark:text-white truncate">{c.name}</h2>
                  <p className="text-[13px] text-slate-600 dark:text-slate-300 flex flex-wrap items-center gap-x-2">
                    {c.job_role && <span className="inline-flex items-center gap-1"><Briefcase size={12} aria-hidden="true" /> {c.job_role}</span>}
                    {c.visa && <span className="px-1 rounded border border-slate-200 dark:border-slate-700 text-[10.5px] font-bold">{c.visa}</span>}
                    {c.location && <span className="inline-flex items-center gap-1"><MapPin size={12} aria-hidden="true" /> {c.location}</span>}
                  </p>
                </div>
                <span className={`shrink-0 px-2.5 py-0.5 rounded-full text-[12px] font-black whitespace-nowrap ${STAGE_TONE[c.stage] || STAGE_TONE.SALES}`}>{c.stage_label}</span>
              </header>

              {/* Contact — phones: four big buttons */}
              <div className="md:hidden grid grid-cols-4 gap-2">
                {[
                  { label: 'Call', icon: Phone, href: c.phone ? `tel:${c.phone}` : '', tone: 'text-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 dark:text-emerald-300' },
                  { label: 'WhatsApp', icon: MessageSquare, href: c.phone ? `https://wa.me/${c.phone.replace(/[^0-9]/g, '')}` : '', tone: 'text-green-700 bg-green-50 dark:bg-green-950/40 dark:text-green-300', ext: true },
                  { label: 'Email', icon: Mail, href: c.email ? `mailto:${c.email}` : '', tone: 'text-purple-700 bg-purple-50 dark:bg-purple-950/40 dark:text-purple-300' },
                  { label: 'LinkedIn', icon: ExternalLink, href: c.linkedin_url || '', tone: 'text-blue-700 bg-blue-50 dark:bg-blue-950/40 dark:text-blue-300', ext: true },
                ].map((b) => (b.href ? (
                  <a key={b.label} href={b.href} {...(b.ext ? { target: '_blank', rel: 'noreferrer' } : {})} className={`flex flex-col items-center gap-1 py-2 rounded-xl text-[11px] font-bold ${b.tone}`}>
                    <b.icon size={18} aria-hidden="true" /> {b.label}
                  </a>
                ) : (
                  <span key={b.label} aria-disabled="true" className="flex flex-col items-center gap-1 py-2 rounded-xl text-[11px] font-bold text-slate-400 bg-slate-50 dark:bg-white/5">
                    <b.icon size={18} aria-hidden="true" /> {b.label}
                  </span>
                )))}
              </div>
              {/* Contact — tablets and computers */}
              <div className="hidden md:flex empty:!hidden flex-wrap items-center gap-2 text-[13px] [&>a]:h-8 [&>a]:px-2.5 [&>a]:rounded-lg">
                {c.phone && (
                  <>
                    <a href={`tel:${c.phone}`} className="inline-flex items-center gap-1 h-7 px-2 rounded-md border border-slate-200 dark:border-slate-700 font-mono font-semibold hover:border-emerald-400"><Phone size={12} aria-hidden="true" /> {c.phone}</a>
                    <a href={`https://wa.me/${c.phone.replace(/[^0-9]/g, '')}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 h-7 px-2 rounded-md border border-slate-200 dark:border-slate-700 font-bold text-emerald-700 dark:text-emerald-400 hover:border-emerald-400"><MessageSquare size={12} aria-hidden="true" /> WhatsApp</a>
                  </>
                )}
                {c.email && <a href={`mailto:${c.email}`} className="inline-flex items-center gap-1 h-7 px-2 rounded-md border border-slate-200 dark:border-slate-700 hover:border-purple-400 max-w-[220px]"><Mail size={12} aria-hidden="true" /> <span className="truncate">{c.email}</span></a>}
                {c.linkedin_url && <a href={c.linkedin_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 h-7 px-2 rounded-md border border-slate-200 dark:border-slate-700 font-bold text-blue-700 dark:text-blue-300 hover:border-blue-400"><ExternalLink size={12} aria-hidden="true" /> LinkedIn</a>}
              </div>

              {/* Profile */}
              <dl className="grid grid-cols-[130px_1fr] gap-x-3 gap-y-1.5 text-[13px] rounded-xl bg-slate-50 dark:bg-white/[0.04] px-3.5 py-3">
                <dt className="text-slate-500">Assigned to you</dt><dd className="text-slate-800 dark:text-slate-200">{when(c.assigned_on) || '—'}{c.assigned_by ? ` by ${c.assigned_by}` : ''}</dd>
                <dt className="text-slate-500">Sales rep</dt><dd className="text-slate-800 dark:text-slate-200">{c.sales_rep || '—'}</dd>
                <dt className="text-slate-500">GBT login</dt>
                <dd className="text-slate-800 dark:text-slate-200 inline-flex items-center gap-1"><UserRound size={12} aria-hidden="true" /> {c.login ? `@${c.login.username}${c.login.active ? '' : ' (deactivated)'}` : 'Not made yet'}</dd>
                {c.placement && (<><dt className="text-slate-500">Placed</dt><dd className="text-slate-800 dark:text-slate-200">{[c.placement.job_title, c.placement.client].filter(Boolean).join(' at ')}{c.placement.start_date ? `, from ${when(c.placement.start_date)}` : ''}</dd></>)}
                {c.skills && (<><dt className="text-slate-500">Skills</dt><dd className="text-slate-800 dark:text-slate-200 line-clamp-2">{c.skills}</dd></>)}
              </dl>

              <div className="flex flex-wrap gap-1.5">
                <AgreementChip label="Joining" status={c.joining_agreement} />
                <AgreementChip label="Final" status={c.final_agreement} />
              </div>

              <footer className="grid grid-cols-3 gap-2 md:flex md:flex-wrap md:items-center pt-3 border-t border-slate-100 dark:border-slate-700/60 [&>button]:justify-center md:[&>button]:justify-start [&>button]:whitespace-nowrap">
                <button type="button" onClick={() => setCvFor(c)} className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-[13px] font-bold inline-flex items-center gap-1.5 cursor-pointer hover:border-brand-800">
                  <FileText size={14} aria-hidden="true" /> CVs
                  <span className="hidden md:inline text-slate-500 font-normal">{c.cv_versions ? `company v${c.cv_versions}` : 'none yet'}</span>
                </button>
                {(() => { const cr = c.credentials || { filled: 0, total: 26 }; const done = cr.filled >= cr.total; return (
                  <button type="button" onClick={() => setCredFor(c)} title="Credential form: ask the candidate and fill in their details"
                    className={`h-9 px-3 rounded-xl border text-[13px] font-bold inline-flex items-center gap-1.5 cursor-pointer ${done ? 'border-emerald-300 text-emerald-700 dark:border-emerald-800 dark:text-emerald-300' : cr.filled ? 'border-amber-300 text-amber-800 dark:border-amber-800 dark:text-amber-200' : 'border-slate-200 dark:border-slate-700 hover:border-purple-400'}`}>
                    <ClipboardList size={14} aria-hidden="true" /> Credentials <span className="font-normal">{cr.filled}/{cr.total}</span>
                  </button>
                ); })()}
                <button type="button" onClick={() => setReportFor(c)} title="This candidate's numbers day by day from the daily reports"
                  className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-[13px] font-bold inline-flex items-center gap-1.5 cursor-pointer hover:border-brand-800">
                  <BarChart3 size={14} aria-hidden="true" /> Report
                </button>
                <button type="button" onClick={() => message(c)} disabled={busy === c.pipeline_id} className="col-span-3 h-10 md:h-9 md:ml-auto px-4 rounded-xl bg-brand-800 hover:bg-[#33206c] text-white text-[13px] font-black inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60">
                  {busy === c.pipeline_id ? <Loader2 size={14} className="animate-spin" /> : <MessageCircle size={14} aria-hidden="true" />} Message
                </button>
              </footer>
            </article>
          ))}
        </div>
      )}

      {cvFor && <CvModal pipelineId={cvFor.pipeline_id} title={cvFor.name} onClose={() => setCvFor(null)} />}
      {reportFor && <CandidateReportModal pipelineId={reportFor.pipeline_id} title={reportFor.name} onClose={() => setReportFor(null)} />}
      {credFor && <CredentialFormModal pipelineId={credFor.pipeline_id} title={credFor.name} onClose={() => setCredFor(null)} onSaved={load} />}
    </div>
  );
}
