import { FestivalCardDecor } from '../../Utils/Festival/Festival';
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
  // Live: a manager assigned or removed someone on this candidate -> "Your team" changes at once
  useEffect(() => {
    if (!socket) return undefined;
    socket.on('candidate_assignment_changed', load);
    return () => socket.off('candidate_assignment_changed', load);
  }, [socket, load]);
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

  const card = 'rounded-2xl border border-slate-200/80 dark:border-slate-700 bg-white dark:bg-[#1f2226] p-4 sm:p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)]';
  const head = 'text-[17px] font-black text-slate-900 dark:text-white';
  const sub = 'mt-0.5 text-[13.5px] leading-5 text-slate-500 dark:text-slate-400';
  const onHold = app?.stage === 'DROPPED';
  const total = app?.steps?.length || 0;
  const stepNo = Math.min(total, (app?.step_index ?? 0) + 1);
  const pct = total ? Math.round((stepNo / total) * 100) : 0;
  const status = (v) => String(v || '').toLowerCase().replace(/_/g, ' ');

  return (
    <div className="max-w-[1180px] w-full mx-auto">
      {/* ─── Where the application stands ─── */}
      <section aria-labelledby="app-status" className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-brand-800 via-brand-plum to-brand-900 text-white p-5 sm:p-6 shadow-lg shadow-brand-800/20">
<FestivalCardDecor />
        <span className="pointer-events-none absolute -right-14 -top-20 w-56 h-56 rounded-full bg-white/[0.06]" aria-hidden="true" />
        <p className="relative text-[13px] font-bold text-white/65">{new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</p>
        <h1 className="relative text-[26px] sm:text-[30px] leading-tight font-black tracking-tight">Hello{name ? `, ${name}` : ''}</h1>

        <div className="relative mt-4 rounded-2xl bg-white/10 p-4">
          {app === null && <p className="flex items-center gap-2 text-white/80"><Loader2 size={16} className="animate-spin" /> Loading…</p>}
          {app && !app.linked && (
            <>
              <h2 id="app-status" className="text-[18px] font-black">Your application isn’t connected yet</h2>
              <p className="mt-1 text-[14px] leading-5 text-white/75">Your team will connect it soon. You can already upload your documents below and message your contact.</p>
            </>
          )}
          {app?.linked && (
            <>
              <div className="flex items-center justify-between gap-3">
                <h2 id="app-status" className="text-[11px] font-bold uppercase tracking-wider text-white/60">Current step</h2>
                {!onHold && <span className="shrink-0 whitespace-nowrap rounded-full bg-[#f4c145] text-[#3b2a00] text-[11px] font-black px-2.5 py-0.5">Step {stepNo} of {total}</span>}
              </div>
              <p className="mt-1 text-[24px] leading-7 font-black">{onHold ? 'On hold' : app.stage_label}</p>
              {!onHold && <div className="mt-3 h-2 rounded-full bg-white/15 overflow-hidden" aria-hidden="true"><div className="h-full rounded-full bg-emerald-400" style={{ width: `${pct}%` }} /></div>}
              {(app.job_role || app.location) && (
                <div className="mt-3 flex flex-wrap gap-2 text-[13px] font-bold">
                  {app.job_role && <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 h-8 whitespace-nowrap"><Briefcase size={14} /> {app.job_role}</span>}
                  {app.location && <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 h-8 whitespace-nowrap"><MapPin size={14} /> {app.location}</span>}
                </div>
              )}
            </>
          )}
        </div>

        <div className="relative mt-3 grid grid-cols-3 gap-2">
          {[['Documents', docs ? docs.length : '—'], ['Submitted to', app?.linked ? app.submissions.length : '—'], ['Your team', people.length || '—']].map(([k, v]) => (
            <div key={k} className="rounded-xl bg-white/10 px-2 py-2.5 text-center min-w-0">
              <p className="text-[18px] leading-6 font-black tabular-nums">{v}</p>
              <p className="text-[11px] font-bold text-white/60 whitespace-nowrap">{k}</p>
            </div>
          ))}
        </div>
      </section>

      {app?.placement && (
        <p className="mt-3 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 px-4 py-3 text-[15px]">
          🎉 Placed{app.placement.client ? <> at <b>{app.placement.client}</b></> : ''}{app.placement.job_title ? <> as <b>{app.placement.job_title}</b></> : ''}{app.placement.start_date ? <>, starting <b>{new Date(app.placement.start_date).toLocaleDateString()}</b></> : ''}.
        </p>
      )}

      <div className="mt-4 grid gap-4 lg:grid-cols-[1fr_340px] items-start">
        <div className="space-y-4 min-w-0">
          {/* ─── The steps, top to bottom ─── */}
          {app?.linked && !onHold && (
            <section className={card} aria-labelledby="my-steps">
              <h2 id="my-steps" className={head}>Your journey</h2>
              <ol className="mt-3" aria-label="Steps">
                {app.steps.map((s, i) => {
                  const done = i < app.step_index; const now = i === app.step_index; const last = i === app.steps.length - 1;
                  return (
                    <li key={s.id} aria-current={now ? 'step' : undefined} className="relative flex items-center gap-3 pb-3 last:pb-0">
                      {!last && <span className={`absolute left-[15px] top-8 bottom-0 w-0.5 ${done ? 'bg-emerald-400' : 'bg-slate-200 dark:bg-slate-700'}`} aria-hidden="true" />}
                      <span className={`relative w-8 h-8 shrink-0 rounded-full flex items-center justify-center text-[13px] font-black ${done ? 'bg-emerald-500 text-white' : now ? 'bg-brand-800 text-white ring-4 ring-brand-800/15' : 'bg-slate-100 dark:bg-slate-800 text-slate-400'}`}>{done ? <Check size={16} /> : i + 1}</span>
                      <span className={`min-w-0 flex-1 text-[15px] truncate ${now ? 'font-black text-slate-900 dark:text-white' : done ? 'font-bold text-slate-700 dark:text-slate-200' : 'text-slate-400'}`}>{s.label}</span>
                      <span className={`shrink-0 whitespace-nowrap text-[11px] font-black px-2 py-0.5 rounded-full ${done ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400' : now ? 'bg-brand-800 text-white' : 'text-slate-400'}`}>{done ? 'Done' : now ? 'Now' : 'Next'}</span>
                    </li>
                  );
                })}
              </ol>
              {app.background_check && <p className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 text-[14px] text-slate-600 dark:text-slate-400">Background check: <b className="capitalize text-slate-900 dark:text-white">{status(app.background_check)}</b></p>}
            </section>
          )}

          {/* CV: their original (once) and the team's current CV */}
          <CandidateCvCard card={card} />

          {/* ─── Documents ─── */}
          <section className={card} aria-labelledby="my-docs">
            <h2 id="my-docs" className={head}>My documents</h2>
            <p className={sub}>Your resume and any papers your team asks for. PDF, Word or pictures, up to 20 MB each.</p>
            <div className="mt-3 grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-2">
              <label htmlFor="doc-kind" className="sr-only">Type of document</label>
              <select id="doc-kind" value={kind} onChange={(e) => setKind(e.target.value)} className="h-12 px-3 rounded-xl border border-slate-200 dark:border-slate-600 bg-white dark:bg-[#16151c] text-[15px] font-semibold text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-brand-800/30">
                {KINDS.map(([id, l]) => <option key={id} value={id}>{l}</option>)}
              </select>
              <input ref={fileRef} type="file" className="hidden" accept=".pdf,.doc,.docx,.jpg,.jpeg,.png,.txt,.rtf" onChange={(e) => upload(e.target.files?.[0])} />
              <button type="button" disabled={busy} onClick={() => fileRef.current?.click()}
                className="h-12 px-5 rounded-xl bg-brand-800 hover:bg-[#33206c] text-white font-black text-[15px] whitespace-nowrap inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60">
                {busy ? <Loader2 size={17} className="animate-spin" /> : <Upload size={17} />} Upload a file
              </button>
            </div>
            {docs === null && <p className="mt-4 text-slate-500 flex items-center gap-2"><Loader2 size={16} className="animate-spin" /> Loading…</p>}
            {docs && !docs.length && <p className="mt-3 rounded-xl bg-slate-50 dark:bg-white/5 px-3 py-3 text-[14px] text-slate-500">Nothing uploaded yet.</p>}
            <ul className="mt-3 space-y-2">
              {(docs || []).map((d) => {
                const S = DOC_STATUS[d.status] || DOC_STATUS.RECEIVED;
                return (
                  <li key={d.id} className="rounded-xl border border-slate-200/80 dark:border-slate-700 p-3">
                    <div className="flex items-center gap-3">
                      <span className="w-10 h-10 shrink-0 rounded-xl bg-brand-800/10 text-brand-800 dark:bg-white/10 dark:text-white flex items-center justify-center"><FileText size={18} /></span>
                      <span className="min-w-0 flex-1">
                        <a href={fileUrl(d.url)} target="_blank" rel="noreferrer" className="block font-bold text-[14.5px] truncate text-slate-900 dark:text-white hover:underline">{d.name}</a>
                        <span className="block text-[12px] text-slate-500 truncate">{kindLabel(d.kind)} · {d.size} · {listTime(d.date)}</span>
                      </span>
                      {d.status !== 'APPROVED' && <button type="button" onClick={() => remove(d)} aria-label={`Remove ${d.name}`} className="w-10 h-10 shrink-0 rounded-xl flex items-center justify-center text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"><Trash2 size={17} /></button>}
                    </div>
                    <div className="mt-2 flex items-start gap-2">
                      <span className={`shrink-0 whitespace-nowrap inline-flex items-center gap-1 text-[12px] font-bold px-2 py-0.5 rounded-full ${S.cls}`}><S.icon size={12} /> {S.label}</span>
                      {d.review_note && <span className="text-[13px] leading-5 text-slate-700 dark:text-slate-300">“{d.review_note}”{d.reviewed_by_name ? `, ${d.reviewed_by_name}` : ''}</span>}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>

          {/* ─── Submissions ─── */}
          {app?.linked && (
            <section className={card} aria-labelledby="my-subs">
              <h2 id="my-subs" className={head}>Where you’ve been submitted</h2>
              {!app.submissions.length && <p className={sub}>No submissions yet. They show here when your recruiter sends your profile to a client.</p>}
              <ul className="mt-2 divide-y divide-slate-100 dark:divide-slate-800">
                {app.submissions.map((s, i) => (
                  <li key={i} className="py-3 flex items-center gap-3">
                    <span className="min-w-0 flex-1"><span className="block text-[15px] font-bold truncate text-slate-900 dark:text-white">{s.job_title || 'Position'}</span><span className="block text-[13px] text-slate-500 truncate">{s.client}{s.date ? ` · ${listTime(s.date)}` : ''}</span></span>
                    <span className="shrink-0 whitespace-nowrap text-[12px] font-bold px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 capitalize">{status(s.status || 'Submitted')}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        {/* ─── People (first on a phone: the quickest way to get help) ─── */}
        <section className={`${card} order-first lg:order-none`} aria-labelledby="my-team">
          <h2 id="my-team" className={head}>Your team</h2>
          <p className={sub}>The people working on your application.</p>
          {!people.length && <p className="mt-3 rounded-xl bg-slate-50 dark:bg-white/5 px-3 py-3 text-[14px] text-slate-500">No one is assigned yet.</p>}
          <ul className="mt-3 space-y-2.5">
            {people.map((p) => (
              <li key={p.id} className="flex items-center gap-3">
                <Avatar name={p.name} size="md" square />
                <span className="min-w-0 flex-1"><span className="block font-bold text-[15px] truncate text-slate-900 dark:text-white">{p.name}</span><span className="block text-[12.5px] text-slate-500 truncate">{app?.recruiter?.id === p.id ? 'Your recruiter' : (p.department || 'GBT team')}</span></span>
                <button type="button" onClick={() => message(p)} className="h-10 px-3.5 shrink-0 rounded-xl bg-brand-800/10 hover:bg-brand-800/15 dark:bg-white/10 text-brand-800 dark:text-white text-[14px] font-black whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer"><MessageCircle size={15} /> Message</button>
              </li>
            ))}
          </ul>
          <p className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 text-[12.5px] leading-5 text-slate-500 flex items-start gap-1.5"><ExternalLink size={13} className="shrink-0 mt-0.5" /> You can also use Mail, Docs and Sheets from the menu.</p>
        </section>
      </div>
    </div>
  );
}
