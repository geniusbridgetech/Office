import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Upload, FileText, Loader2 } from 'lucide-react';
import { api } from '../Office/officeCommon';
import { useToast } from '../../context/ToastContext';

/**
 * "CV for Auto Apply" in a candidate's profile: the CV Claude reads to write the job-search brief and find jobs.
 * One per candidate; uploading again replaces it (its job tracker and run history stay). Hidden for people who cannot use Auto Apply.
 */
const MAX = 10 * 1024 * 1024;
const readAsDataUrl = (file) => new Promise((ok, bad) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => bad(new Error('Could not read the file')); r.readAsDataURL(file); });
const LOOK = {
  good: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30',
  fair: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30',
  low: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30',
};

export default function CandidateCv({ candidateId }) {
  const toast = useToast();
  const fileRef = useRef(null);
  const [state, setState] = useState(null); // null loading · { allowed, cv }
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await api('autoApplyListCvs');
    if (r?.error !== 'False') { setState({ allowed: false }); return; }
    setState({ allowed: true, cv: r.data.rows.find((c) => Number(c.candidate_id) === Number(candidateId)) || null });
  }, [candidateId]);
  useEffect(() => { load(); }, [load]);

  const upload = async (file) => {
    if (!file || busy) return;
    if (!/\.(pdf|docx|txt)$/i.test(file.name)) { toast.error('Upload a PDF, Word (.docx) or text file'); return; }
    if (file.size > MAX) { toast.error('The file is larger than 10 MB'); return; }
    setBusy(true);
    try {
      const r = await api('autoApplyUploadCv', { candidate_id: candidateId, name: file.name, data_url: await readAsDataUrl(file) });
      if (r?.error !== 'False') { toast.error(r?.message || 'Could not read this CV'); return; }
      toast.success(`CV for Auto Apply ${state?.cv ? 'replaced' : 'added'}${r.data.rating?.score != null ? ` · CV score ${r.data.rating.score}/100` : ''}`);
      if (r.data.note) toast.error(r.data.note);
      load();
    } catch (e) { toast.error(e.message || 'Could not upload'); } finally { setBusy(false); if (fileRef.current) fileRef.current.value = ''; }
  };

  if (!state?.allowed) return null;
  const cv = state.cv;
  return (
    <section className="border rounded-lg border-slate-200 dark:border-slate-800">
      <header className="flex items-center justify-between gap-2 px-4 py-2.5 border-b border-slate-200 dark:border-slate-800">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">CV for Auto Apply</h3>
        <button type="button" onClick={() => fileRef.current?.click()} disabled={busy}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 cursor-pointer disabled:opacity-60 disabled:cursor-wait">
          {busy ? <Loader2 size={15} className="animate-spin" /> : <Upload size={15} />} {busy ? 'Claude is reading it…' : cv ? 'Replace CV' : 'Upload CV'}
        </button>
        <input ref={fileRef} type="file" accept=".pdf,.docx,.txt" className="sr-only" onChange={(e) => upload(e.target.files?.[0])} aria-label="Choose the CV for Auto Apply" />
      </header>
      <div className="px-4 py-3">
        {cv ? (
          <div className="flex items-center gap-3">
            <FileText size={18} className="text-slate-400 shrink-0" />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-slate-800 dark:text-slate-100 truncate">{cv.file_name}</p>
              <p className="text-xs text-slate-500 truncate">{[cv.headline, cv.uploaded_by].filter(Boolean).join(' · ')}</p>
            </div>
            {cv.rating?.score != null && <span className={`px-2 py-0.5 rounded-md border text-xs font-bold ${LOOK[cv.rating.level] || LOOK.fair}`} title="CV score out of 100">{cv.rating.score}</span>}
          </div>
        ) : (
          <p className="text-sm text-slate-500">No CV for Auto Apply yet. Upload a PDF, Word or text file; Claude reads it, then the candidate shows in Auto Apply.</p>
        )}
      </div>
    </section>
  );
}
