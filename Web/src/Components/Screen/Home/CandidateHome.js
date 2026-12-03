import React, { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Check, Upload, FileText, Trash2, MessageCircle, Loader2, Clock, CheckCircle2, XCircle, Briefcase, MapPin, ExternalLink } from 'lucide-react';
import { api, fileUrl, readFileAs } from '../Office/officeCommon';
import SocketContext from '../../context/SocketContext';
import { useToast } from '../../context/ToastContext';
import { useChatNav } from '../../context/ChatNavContext';
import Avatar from '../GBTConnect/chat/Avatar';
import CandidateCvCard from '../Cvs/CandidateCvCard';
import { listTime } from '../GBTConnect/chat/format';

const KINDS = [['RESUME', 'Resume'], ['ID', 'ID proof'], ['VISA', 'Visa / work permit'], ['EDUCATION', 'Education'], ['EXPERIENCE', 'Experience letter'], ['CERTIFICATE', 'Certificate'], ['OTHER', 'Other']];
const kindLabel = (k) => KINDS.find(([id]) => id === k)?.[1] || 'Other';
const DOC_STATUS = {
  RECEIVED: { label: 'Received', cls: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300', icon: Clock },
  APPROVED: { label: 'Approved', cls: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400', icon: CheckCircle2 },
  REJECTED: { label: 'Needs a new copy', cls: 'bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-400', icon: XCircle },
};

/** Home for a Candidate: where their application stands, their documents, and who to talk to. */
export default function CandidateHome() {
  const toast = useToast();
  const socket = useContext(SocketContext);
  const chat = useChatNav();
  const [app, setApp] = useState(null);
  const [docs, setDocs] = useState(null);
  const [people, setPeople] = useState([]);
  const [kind, setKind] = useState('RESUME');
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);
  const name = (localStorage.getItem('name') || '').split(' ')[0];

  const load = useCallback(async () => {
    api('getMyApplication', {}).then((r) => setApp(r?.data || { linked: false }));
    api('getMyDocuments', {}).then((r) => setDocs(r?.data || []));
    api('getMyContacts', {}).then((r) => setPeople(r?.data || []));
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!socket) return undefined;
    const on = () => api('getMyDocuments', {}).then((r) => setDocs(r?.data || []));
    socket.on('portal_documents_changed', on);
    return () => socket.off('portal_documents_changed', on);
  }, [socket]);

  const upload = async (file) => {
    if (!file) return;
    if (file.size > 20 * 1024 * 1024) { toast.error('That file is larger than 20 MB'); return; }
    setBusy(true);
    const base64 = await readFileAs(file, 'dataURL');
    const r = await api('uploadMyDocument', { base64, filename: file.name, kind });
    setBusy(false);
    if (fileRef.current) fileRef.current.value = '';
    if (r?.error !== 'False') { toast.error(r?.message || 'Upload failed'); return; }
    toast.success('Uploaded. Your team has been told.');
    setDocs((d) => [r.data, ...(d || [])]);
  };
  const remove = async (d) => {
    if (!window.confirm(`Remove “${d.name}”?`)) return;
    const r = await api('deleteMyDocument', { id: d.id });
    if (r?.error !== 'False') { toast.error(r?.message); return; }
    setDocs((x) => x.filter((y) => y.id !== d.id));
  };
  const message = async (p) => {
    const r = await api('createDirectChat', { target_user_id: p.id });
    const id = r?.data?.id || r?.data?.conversation_id;
    if (r?.error !== 'False' || !id) { toast.error(r?.message || 'Could not open the chat'); return; }
    chat?.reload?.();
    chat?.open(id);
  };

  const card = 'rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1f2226] p-5';
  return (
    <div className="max-w-5xl w-full mx-auto">
      <h1 className="text-[28px] sm:text-[32px] font-black text-slate-900 dark:text-white">Hello{name ? `, ${name}` : ''}</h1>
      <p className="mt-1 text-[16px] text-slate-600 dark:text-slate-400">Here’s where your application stands.</p>

      {/* Status */}
      <section className={`${card} mt-6`} aria-labelledby="app-status">
        {app === null && <p className="flex items-center gap-2 text-slate-500"><Loader2 size={16} className="animate-spin" /> Loading…</p>}
        {app && !app.linked && (
          <>
            <h2 id="app-status" className="text-[18px] font-black">Your application isn’t connected yet</h2>
            <p className="mt-1 text-[15px] text-slate-600 dark:text-slate-400">Your team will connect it soon. You can already upload your documents below and message your contact.</p>
          </>
        )}
        {app?.linked && (
          <>
            <div className="flex flex-wrap items-start gap-x-6 gap-y-2">
              <div className="flex-1 min-w-[200px]">
                <h2 id="app-status" className="text-[13px] font-bold uppercase tracking-wider text-slate-500">Current step</h2>
                <p className="text-[24px] font-black text-brand-700 dark:text-brand-200">{app.stage === 'DROPPED' ? 'On hold' : app.stage_label}</p>
              </div>
              <div className="text-[14px] text-slate-600 dark:text-slate-400 space-y-1">
                {app.job_role && <p className="flex items-center gap-1.5"><Briefcase size={15} /> {app.job_role}</p>}
                {app.location && <p className="flex items-center gap-1.5"><MapPin size={15} /> {app.location}</p>}
              </div>
            </div>
            {app.stage !== 'DROPPED' && (
              <ol className="mt-5 grid grid-cols-2 sm:grid-cols-6 gap-2" aria-label="Steps">
                {app.steps.map((s, i) => {
                  const done = i < app.step_index; const now = i === app.step_index;
                  return (
                    <li key={s.id} aria-current={now ? 'step' : undefined}
                      className={`rounded-xl px-3 py-2.5 border text-[13px] ${now ? 'border-brand-600 bg-brand-50 dark:bg-brand-950/40 font-black text-brand-800 dark:text-brand-100' : done ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50/60 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300' : 'border-slate-200 dark:border-slate-700 text-slate-500'}`}>
                      <span className="flex items-center gap-1.5">
                        <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-black shrink-0 ${done ? 'bg-emerald-600 text-white' : now ? 'bg-brand-700 text-white' : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'}`}>{done ? <Check size={12} /> : i + 1}</span>
                        {s.label}
                      </span>
                    </li>
                  );
                })}
              </ol>
            )}
            {app.placement && (
              <p className="mt-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 px-4 py-3 text-[15px]">
                🎉 Placed{app.placement.client ? <> at <b>{app.placement.client}</b></> : ''}{app.placement.job_title ? <> as <b>{app.placement.job_title}</b></> : ''}{app.placement.start_date ? <>, starting <b>{new Date(app.placement.start_date).toLocaleDateString()}</b></> : ''}.
              </p>
            )}
            {app.background_check && <p className="mt-3 text-[14px] text-slate-600 dark:text-slate-400">Background check: <b className="capitalize">{String(app.background_check).toLowerCase().replace(/_/g, ' ')}</b></p>}
          </>
        )}
      </section>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-6 min-w-0">
          {/* CV: their original (once) and the team's current CV */}
          <CandidateCvCard card={card} />
          {/* Documents */}
          <section className={card} aria-labelledby="my-docs">
            <h2 id="my-docs" className="text-[18px] font-black">My documents</h2>
            <p className="text-[14px] text-slate-600 dark:text-slate-400">Upload your resume and any papers your team asks for (PDF, Word or pictures, up to 20 MB each).</p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <label htmlFor="doc-kind" className="sr-only">Type of document</label>
              <select id="doc-kind" value={kind} onChange={(e) => setKind(e.target.value)} className="h-10 px-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c] text-[14px]">
                {KINDS.map(([id, l]) => <option key={id} value={id}>{l}</option>)}
              </select>
              <input ref={fileRef} type="file" className="hidden" accept=".pdf,.doc,.docx,.jpg,.jpeg,.png,.txt,.rtf" onChange={(e) => upload(e.target.files?.[0])} />
              <button type="button" disabled={busy} onClick={() => fileRef.current?.click()}
                className="h-10 px-4 rounded-lg bg-ok-600 hover:bg-ok-700 text-white font-bold text-[14px] inline-flex items-center gap-2 cursor-pointer disabled:opacity-60">
                {busy ? <Loader2 size={16} className="animate-spin" /> : <Upload size={16} />} Upload a file
              </button>
            </div>
            {docs === null && <p className="mt-4 text-slate-500 flex items-center gap-2"><Loader2 size={16} className="animate-spin" /> Loading…</p>}
            {docs && !docs.length && <p className="mt-4 text-[14px] text-slate-500">Nothing uploaded yet.</p>}
            <ul className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
              {(docs || []).map((d) => {
                const S = DOC_STATUS[d.status] || DOC_STATUS.RECEIVED;
                return (
                  <li key={d.id} className="py-2.5 flex items-center gap-3">
                    <FileText size={20} className="text-slate-400 shrink-0" />
                    <span className="min-w-0 flex-1">
                      <a href={fileUrl(d.url)} target="_blank" rel="noreferrer" className="block font-bold text-[14px] truncate text-[#2563c9] dark:text-[#0891b2] hover:underline">{d.name}</a>
                      <span className="block text-[12px] text-slate-500">{kindLabel(d.kind)} · {d.size} · {listTime(d.date)}</span>
                      {d.review_note && <span className="block text-[13px] text-slate-700 dark:text-slate-300 mt-0.5">“{d.review_note}”{d.reviewed_by_name ? `, ${d.reviewed_by_name}` : ''}</span>}
                    </span>
                    <span className={`shrink-0 inline-flex items-center gap-1 text-[12px] font-bold px-2 py-0.5 rounded-full ${S.cls}`}><S.icon size={12} /> {S.label}</span>
                    {d.status !== 'APPROVED' && <button type="button" onClick={() => remove(d)} aria-label={`Remove ${d.name}`} className="w-8 h-8 rounded-md flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"><Trash2 size={15} /></button>}
                  </li>
                );
              })}
            </ul>
          </section>

          {/* Submissions */}
          {app?.linked && (
            <section className={card} aria-labelledby="my-subs">
              <h2 id="my-subs" className="text-[18px] font-black">Where you’ve been submitted</h2>
              {!app.submissions.length && <p className="mt-1 text-[14px] text-slate-500">No submissions yet. They’ll show here as your recruiter sends your profile to clients.</p>}
              <ul className="mt-2 divide-y divide-slate-100 dark:divide-slate-800">
                {app.submissions.map((s, i) => (
                  <li key={i} className="py-2.5 flex items-center gap-3 text-[14px]">
                    <span className="min-w-0 flex-1"><span className="block font-bold truncate">{s.job_title || 'Position'}</span><span className="block text-[13px] text-slate-500 truncate">{s.client}</span></span>
                    <span className="shrink-0 text-[12px] font-bold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 capitalize">{String(s.status || 'Submitted').toLowerCase().replace(/_/g, ' ')}</span>
                    <span className="shrink-0 text-[12px] text-slate-500 w-20 text-right">{s.date ? listTime(s.date) : ''}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        {/* People */}
        <section className={`${card} h-fit`} aria-labelledby="my-team">
          <h2 id="my-team" className="text-[18px] font-black">Your team</h2>
          <p className="text-[14px] text-slate-600 dark:text-slate-400">The people working on your application.</p>
          {!people.length && <p className="mt-3 text-[14px] text-slate-500">No one is assigned yet.</p>}
          <ul className="mt-3 space-y-2">
            {people.map((p) => (
              <li key={p.id} className="flex items-center gap-3">
                <Avatar name={p.name} size="md" square />
                <span className="min-w-0 flex-1"><span className="block font-bold text-[14px] truncate">{p.name}</span><span className="block text-[12px] text-slate-500 truncate">{p.department || 'GBT team'}{app?.recruiter?.id === p.id ? ' · your recruiter' : ''}</span></span>
                <button type="button" onClick={() => message(p)} className="h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-600 text-[13px] font-bold inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer"><MessageCircle size={14} /> Message</button>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-[12px] text-slate-500 flex items-center gap-1"><ExternalLink size={12} /> You can also use Mail, Docs and Sheets from the menu.</p>
        </section>
      </div>
    </div>
  );
}
