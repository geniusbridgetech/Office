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
    <div className="space-y-3 animate-in fade-in duration-150">
      <div className="bg-white dark:bg-slate-900 rounded-lg border border-slate-200/80 dark:border-slate-800/80 shadow-xs flex flex-wrap items-center gap-2 px-3 py-2">
        {/* phones: the top bar already says My candidates */}
        <span className="hidden sm:flex w-8 h-8 rounded-lg bg-purple-600 text-white items-center justify-center shrink-0"><GraduationCap size={17} aria-hidden="true" /></span>
        <h1 className="hidden sm:block text-[16px] font-bold text-slate-900 dark:text-white">My candidates</h1>
        <span className="hidden sm:inline px-1.5 py-0.5 rounded-full text-[11px] font-bold bg-purple-500/10 text-purple-700 dark:text-purple-300">{list ? list.length : '…'}</span>
        <div className="relative flex-1 min-w-0 sm:min-w-[180px] max-w-md sm:ml-1">
          <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, phone, role, skill…" aria-label="Search my candidates"
            className="w-full h-8 pl-8 pr-7 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[12px] outline-none focus:ring-1 focus:ring-purple-500" />
          {q && <button onClick={() => setQ('')} aria-label="Clear search" className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 cursor-pointer"><X size={13} /></button>}
        </div>
        <button onClick={() => { setList(null); load(); }} title="Refresh" aria-label="Refresh" className="ml-auto w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 flex items-center justify-center cursor-pointer">
          <RefreshCw size={14} className={list === null ? 'animate-spin text-purple-600' : ''} />
        </button>
      </div>

      {list === null ? (
        <p className="flex items-center gap-2 text-slate-500 text-sm p-4"><Loader2 size={16} className="animate-spin" /> Loading your candidates…</p>
      ) : shown.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800 p-10 text-center">
          <GraduationCap size={28} className="mx-auto text-slate-300" aria-hidden="true" />
          <p className="mt-2 text-sm font-bold text-slate-700 dark:text-slate-200">{q ? 'No candidate matches your search' : 'No candidates are assigned to you yet'}</p>
          {!q && <p className="text-xs text-slate-500">When a manager assigns a candidate to you, they show up here.</p>}
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {shown.map((c) => (
            <article key={c.pipeline_id} className="bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800 shadow-xs p-4 flex flex-col gap-3" aria-label={c.name}>
              <header className="flex items-start gap-3">
                <span className="w-10 h-10 rounded-lg bg-purple-600 text-white flex items-center justify-center font-bold uppercase shrink-0">{(c.name || '?').charAt(0)}</span>
                <div className="flex-1 min-w-0">
                  <h2 className="text-[15px] font-bold text-slate-900 dark:text-white truncate">{c.name}</h2>
                  <p className="text-[12px] text-slate-600 dark:text-slate-300 flex flex-wrap items-center gap-x-2">
                    {c.job_role && <span className="inline-flex items-center gap-1"><Briefcase size={12} aria-hidden="true" /> {c.job_role}</span>}
                    {c.visa && <span className="px-1 rounded border border-slate-200 dark:border-slate-700 text-[10.5px] font-bold">{c.visa}</span>}
                    {c.location && <span className="inline-flex items-center gap-1"><MapPin size={12} aria-hidden="true" /> {c.location}</span>}
                  </p>
                </div>
                <span className={`shrink-0 px-2 py-0.5 rounded-md text-[11px] font-bold ${STAGE_TONE[c.stage] || STAGE_TONE.SALES}`}>{c.stage_label}</span>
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
              <div className="hidden md:flex flex-wrap items-center gap-1.5 text-[12px]">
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
              <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-[12px]">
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

              <footer className="grid grid-cols-3 gap-2 md:flex md:flex-wrap md:items-center pt-2 border-t border-slate-100 dark:border-slate-800 [&>button]:justify-center md:[&>button]:justify-start">
                <button type="button" onClick={() => setCvFor(c)} className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-[12px] font-bold inline-flex items-center gap-1.5 cursor-pointer hover:border-purple-400">
                  <FileText size={14} aria-hidden="true" /> CVs
                  <span className="hidden md:inline text-slate-500 font-normal">{c.cv_versions ? `company v${c.cv_versions}` : 'none yet'}</span>
                </button>
                {(() => { const cr = c.credentials || { filled: 0, total: 26 }; const done = cr.filled >= cr.total; return (
                  <button type="button" onClick={() => setCredFor(c)} title="Credential form: ask the candidate and fill in their details"
                    className={`h-8 px-3 rounded-lg border text-[12px] font-bold inline-flex items-center gap-1.5 cursor-pointer ${done ? 'border-emerald-300 text-emerald-700 dark:border-emerald-800 dark:text-emerald-300' : cr.filled ? 'border-amber-300 text-amber-800 dark:border-amber-800 dark:text-amber-200' : 'border-slate-200 dark:border-slate-700 hover:border-purple-400'}`}>
                    <ClipboardList size={14} aria-hidden="true" /> Credentials <span className="font-normal">{cr.filled}/{cr.total}</span>
                  </button>
                ); })()}
                <button type="button" onClick={() => setReportFor(c)} title="This candidate's numbers day by day from the daily reports"
                  className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-[12px] font-bold inline-flex items-center gap-1.5 cursor-pointer hover:border-purple-400">
                  <BarChart3 size={14} aria-hidden="true" /> Report
                </button>
                <button type="button" onClick={() => message(c)} disabled={busy === c.pipeline_id} className="col-span-3 h-10 md:h-8 md:ml-auto px-3 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-[12px] font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60">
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
