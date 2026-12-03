import React, { useCallback, useEffect, useState } from 'react';
import { FileText, CheckCircle2, XCircle, Loader2, UserCheck } from 'lucide-react';
import { api, fileUrl } from '../Office/officeCommon';
import { useToast } from '../../context/ToastContext';
import askText from '../../Utils/askText';

const KIND = { RESUME: 'Resume', ID: 'ID proof', VISA: 'Visa / work permit', EDUCATION: 'Education', EXPERIENCE: 'Experience letter', CERTIFICATE: 'Certificate', OTHER: 'Other' };
const TONE = { RECEIVED: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300', APPROVED: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400', REJECTED: 'bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-400' };

/** Documents the candidate uploaded from their own login, with Approve / Ask again for staff. */
export default function CandidateDocs({ pipelineId }) {
  const toast = useToast();
  const [data, setData] = useState(null);
  const load = useCallback(async () => {
    const r = await api('getCandidateDocuments', { pipeline_id: pipelineId });
    setData(r?.error === 'False' ? r.data : { login: null, documents: [] });
  }, [pipelineId]);
  useEffect(() => { load(); }, [load]);

  const review = async (d, status) => {
    const note = status === 'REJECTED' ? await askText({ title: 'Ask for a new document', label: 'What should the candidate fix? (they will see this)', multiline: true, okLabel: 'Send back' }) : '';
    if (status === 'REJECTED' && note === null) return;
    const r = await api('reviewCandidateDocument', { id: d.id, status, note });
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not save'); return; }
    load();
  };

  if (!data) return <p className="text-sm text-slate-500 flex items-center gap-2"><Loader2 size={14} className="animate-spin" /> Loading…</p>;
  return (
    <div>
      <p className="text-sm text-slate-600 dark:text-slate-400 flex items-center gap-1.5">
        <UserCheck size={15} />
        {data.login ? <>Candidate login: <b>@{data.login.username}</b>{Number(data.login.status) !== 1 ? ' (turned off)' : ''}</> : 'No candidate login yet. Create one in Users with the role Candidate and this email.'}
      </p>
      {!data.documents.length && data.login && <p className="mt-2 text-sm text-slate-500">The candidate hasn’t uploaded anything yet.</p>}
      <ul className="mt-2 divide-y divide-slate-100 dark:divide-slate-800">
        {data.documents.map((d) => (
          <li key={d.id} className="py-2 flex flex-wrap items-center gap-2">
            <FileText size={18} className="text-slate-400 shrink-0" />
            <span className="min-w-0 flex-1">
              <a href={fileUrl(d.url)} target="_blank" rel="noreferrer" className="block text-sm font-semibold truncate text-[#2563c9] dark:text-[#0891b2] hover:underline">{d.name}</a>
              <span className="block text-xs text-slate-500">{KIND[d.kind] || 'Other'} · {d.size} · {new Date(d.date).toLocaleDateString()}{d.review_note ? ` · “${d.review_note}”` : ''}</span>
            </span>
            <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${TONE[d.status] || TONE.RECEIVED}`}>{d.status === 'REJECTED' ? 'Asked again' : d.status === 'APPROVED' ? 'Approved' : 'New'}</span>
            {d.status !== 'APPROVED' && <button type="button" onClick={() => review(d, 'APPROVED')} className="h-8 px-2.5 rounded-md border border-slate-300 dark:border-slate-600 text-xs font-semibold inline-flex items-center gap-1 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer"><CheckCircle2 size={14} /> Approve</button>}
            {d.status !== 'REJECTED' && <button type="button" onClick={() => review(d, 'REJECTED')} className="h-8 px-2.5 rounded-md border border-slate-300 dark:border-slate-600 text-xs font-semibold inline-flex items-center gap-1 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer"><XCircle size={14} /> Ask again</button>}
          </li>
        ))}
      </ul>
    </div>
  );
}
