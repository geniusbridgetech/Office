import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FileText, X, Lock, Upload, Download, Eye, Loader2, History, Paperclip } from 'lucide-react';
import { api, apiBase, downloadBlob } from '../Office/officeCommon';
import appConfig from '../../config/appConfig';
import { useToast } from '../../context/ToastContext';
import { startE2E, sealCompanyFile, openCompanyFile, rewrapFileKey } from '../../Utils/e2e';
import CandidateCv from '../AutoApply/CandidateCv';

const TYPES = { pdf: 'application/pdf', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', doc: 'application/msword' };
const secure = () => startE2E(api, parseInt(localStorage.getItem('id') || '0', 10));

/**
 * A candidate's CVs:
 *   Original CV: the candidate's own, uploaded once and locked (never changed).
 *   Company CV: made by the team; each change is a new version (v1, v2, v3 …) with what changed. All are kept.
 */
const headers = () => ({ token: localStorage.getItem('token') || '', id: localStorage.getItem('id') || '', username: localStorage.getItem('username') || '', EntryKey: appConfig.ENTRYKEY });
export const ACCEPT = '.pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const when = (d) => { try { return new Date(d).toLocaleString('en-US', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }); } catch { return ''; } };
const kb = (n) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round((n || 0) / 1024))} KB`);

/** Upload a CV: kind ORIGINAL or COMPANY, for { pipeline_id | sale_id | candidate_user_id } (none for a candidate's own). */
export async function uploadCv({ kind, file, note, target = {} }) {
  if (!file) return { error: 'True', message: 'Choose a file' };
  if (file.size > 10 * 1024 * 1024) return { error: 'True', message: 'The file is larger than 10 MB' };
  const form = new FormData();
  form.append('kind', kind); // fields before the file: the server reads them first
  Object.entries(target).forEach(([k, v]) => { if (v) form.append(k, String(v)); });
  if (note) form.append('note', note);
  // End-to-end encryption: the CV is locked here, for the company and for the candidate (when they have a key pair).
  // The server stores it without being able to read it.
  let body = file;
  try {
    await secure();
    const info = await api('getCandidateCvs', { sale_id: target.sale_id || null, pipeline_id: target.pipeline_id || null, candidate_user_id: target.candidate_user_id || null });
    if (info?.data?.e2e?.company) {
      const locked = await sealCompanyFile('cv', await file.arrayBuffer(), info.data.e2e.candidate ? [info.data.e2e.candidate] : []);
      if (!locked) return { error: 'True', message: 'CVs are encrypted. This device cannot lock the file yet. Open Chat once and try again.' };
      form.append('sealed', '1');
      form.append('e2e_keys', JSON.stringify(locked.wraps));
      body = new Blob([locked.bytes], { type: 'application/octet-stream' });
    }
  } catch (e) { return { error: 'True', message: e.message || 'Could not lock the CV' }; }
  form.append('file', body, file.name);
  try {
    const r = await fetch(`${apiBase()}/uploadCandidateCv`, { method: 'POST', headers: headers(), body: form });
    return await r.json();
  } catch { return { error: 'True', message: 'Could not upload the CV' }; }
}

/** The CV file as a Blob (fetched with the login), or null. */
export async function fetchCv(id, onProblem) {
  try {
    const r = await fetch(`${apiBase()}/candidateCvFile`, { method: 'POST', headers: { ...headers(), 'Content-Type': 'application/json' }, body: JSON.stringify({ data: { id } }) });
    if (!r.ok) return null;
    const info = await api('candidateCvKey', { id });
    if (info?.error !== 'False' || !info.data?.sealed) return await r.blob();
    // a locked CV: opened on this device
    await secure();
    const plain = await openCompanyFile('cv', await r.arrayBuffer(), info.data.key);
    // the candidate may open this CV too: lock its key for them (once)
    if (info.data.hand_to) rewrapFileKey('cv', info.data.key, info.data.hand_to).then((w) => api('saveCandidateCvKey', { id, wraps: [w] })).catch(() => { });
    return new Blob([plain], { type: TYPES[info.data.type] || 'application/octet-stream' });
  } catch (e) { if (onProblem) onProblem(e.message); return null; }
}

export async function downloadCv(cv, toast) {
  let why = '';
  const blob = await fetchCv(cv.id, (m) => { why = m; });
  if (!blob) { toast?.error(why || 'Could not open the CV'); return; }
  downloadBlob(blob, cv.name || 'cv'); // phone app: share sheet; computer: normal download
}

/** A PDF is shown inside the app; a Word file is downloaded. */
export function CvViewer({ cv, onClose }) {
  const [url, setUrl] = useState('');
  const [failed, setFailed] = useState('');
  useEffect(() => {
    let u = '';
    fetchCv(cv.id, (m) => setFailed(m)).then((b) => { if (!b) { setFailed((m) => m || 'Could not open the CV.'); return; } u = URL.createObjectURL(b); setUrl(u); });
    return () => { if (u) URL.revokeObjectURL(u); };
  }, [cv.id]);
  return createPortal(
    <div className="fixed inset-0 z-[100000] flex items-center justify-center bg-black/70 p-3 sm:p-6" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={cv.name} className="w-full max-w-4xl h-[90vh] flex flex-col rounded-xl bg-white dark:bg-slate-900 overflow-hidden">
        <div className="flex items-center gap-2 px-4 py-2.5 border-b border-slate-200 dark:border-slate-800">
          <FileText size={17} className="text-purple-600" aria-hidden="true" />
          <h2 className="flex-1 min-w-0 text-[14px] font-bold text-slate-900 dark:text-white truncate">{cv.kind === 'ORIGINAL' ? 'Original CV' : `Company CV v${cv.version}`} · {cv.name}</h2>
          {url && <a href={url} download={cv.name} className="h-8 px-2.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-[12px] font-bold inline-flex items-center gap-1"><Download size={14} /> Download</a>}
          <button type="button" onClick={onClose} className="w-8 h-8 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center cursor-pointer" aria-label="Close"><X size={17} /></button>
        </div>
        <div className="flex-1 min-h-0 bg-slate-100 dark:bg-slate-950 flex items-center justify-center">
          {failed ? <p className="text-rose-600 text-sm text-center px-6">{failed}</p> : !url ? <Loader2 className="animate-spin text-slate-400" /> : (
            <iframe title={cv.name} src={url} className="w-full h-full border-0 bg-white" />
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}

function CvLine({ cv, current, onView, toast }) {
  return (
    <div className={`flex items-start gap-2.5 rounded-lg border p-2.5 ${current ? 'border-purple-300 dark:border-purple-800 bg-purple-50/60 dark:bg-purple-950/30' : 'border-slate-200 dark:border-slate-700'}`}>
      <span className={`shrink-0 mt-0.5 px-1.5 py-0.5 rounded text-[11px] font-black ${cv.kind === 'ORIGINAL' ? 'bg-slate-800 text-white' : current ? 'bg-purple-600 text-white' : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200'}`}>
        {cv.kind === 'ORIGINAL' ? 'Original' : `v${cv.version}`}
      </span>
      <div className="flex-1 min-w-0">
        <p className="text-[13px] font-bold text-slate-900 dark:text-white truncate">
          {cv.name} {current && <span className="ml-1 text-[11px] font-bold text-purple-700 dark:text-purple-300">Current</span>}
        </p>
        {cv.note && <p className="text-[12px] text-slate-700 dark:text-slate-300">{cv.note}</p>}
        <p className="text-[11px] text-slate-500">{when(cv.uploaded_at)} · {cv.by_candidate ? `by the candidate (${cv.uploaded_by})` : cv.uploaded_by || 'staff'} · {cv.type.toUpperCase()} · {kb(cv.size)}</p>
      </div>
      <div className="flex items-center gap-1 shrink-0">
        {cv.type === 'pdf' && <button type="button" onClick={() => onView(cv)} className="h-8 px-2 rounded-md border border-slate-200 dark:border-slate-700 text-[12px] font-bold inline-flex items-center gap-1 cursor-pointer hover:border-purple-400"><Eye size={13} /> Open</button>}
        <button type="button" onClick={() => downloadCv(cv, toast)} className="h-8 px-2 rounded-md border border-slate-200 dark:border-slate-700 text-[12px] font-bold inline-flex items-center gap-1 cursor-pointer hover:border-purple-400" aria-label={`Download ${cv.name}`}><Download size={13} /></button>
      </div>
    </div>
  );
}

export default function CvModal({ saleId, pipelineId, candidateUserId, title, onClose, onChanged }) {
  const toast = useToast();
  const [data, setData] = useState(undefined); // undefined = loading, null = no record
  const [message, setMessage] = useState('');
  const [viewing, setViewing] = useState(null);
  const [busy, setBusy] = useState('');
  const [origFile, setOrigFile] = useState(null);
  const [compFile, setCompFile] = useState(null);
  const [note, setNote] = useState('');
  const origRef = useRef(null);
  const compRef = useRef(null);
  const target = { sale_id: saleId, pipeline_id: pipelineId, candidate_user_id: candidateUserId };

  const load = useCallback(async () => {
    const r = await api('getCandidateCvs', { sale_id: saleId || null, pipeline_id: pipelineId || null, candidate_user_id: candidateUserId || null });
    setData(r?.error === 'False' ? r.data : null);
    setMessage(r?.message || '');
  }, [saleId, pipelineId, candidateUserId]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && !viewing) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, viewing]);

  const upload = async (kind) => {
    const file = kind === 'ORIGINAL' ? origFile : compFile;
    if (!file) { toast.warning('Choose a file first'); return; }
    if (kind === 'COMPANY' && note.trim().length < 3) { toast.warning('Write what changed in this version'); return; }
    if (kind === 'ORIGINAL' && !window.confirm('The original CV can be uploaded only once and can never be changed. Upload this file?')) return;
    setBusy(kind);
    const r = await uploadCv({ kind, file, note: kind === 'COMPANY' ? note.trim() : '', target });
    setBusy('');
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not upload the CV'); return; }
    toast.success(r.message);
    setData(r.data);
    if (kind === 'ORIGINAL') setOrigFile(null); else { setCompFile(null); setNote(''); }
    onChanged?.(r.data);
  };

  return createPortal(
    <div className="pop fixed inset-0 z-[99999] flex items-center justify-center bg-slate-950/55 backdrop-blur-[2px] p-3" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div role="dialog" aria-modal="true" aria-label="Candidate CVs" className="pop-panel w-full max-w-2xl max-h-[92vh] flex flex-col rounded-2xl bg-white dark:bg-[#1e1c26] shadow-2xl overflow-hidden text-[13px]">
        <div className="pop-head flex items-center gap-3 px-5 py-3.5 bg-brand-800 text-white">
          <span className="w-11 h-11 rounded-xl bg-white/15 text-white flex items-center justify-center shrink-0"><FileText size={21} aria-hidden="true" /></span>
          <div className="flex-1 min-w-0">
            <h2 className="text-[17px] font-black text-white truncate">CVs · {title}</h2>
            <p className="pop-sub text-[12.5px] text-white/80 mt-0.5">{data?.original_hidden ? 'The CV prepared by our team, with every version.' : 'The original never changes. Every change to the company CV is kept as a new version.'}</p>
          </div>
          <button type="button" onClick={onClose} disabled={!!busy} className="w-9 h-9 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer shrink-0" aria-label="Close"><X size={18} /></button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {data === undefined ? <p className="flex items-center gap-2 text-slate-500"><Loader2 size={16} className="animate-spin" /> Loading…</p> : data === null ? (
            <p className="text-slate-600 dark:text-slate-300">{message || 'This candidate has no record yet.'}</p>
          ) : (
            <>
              {/* Original CV (not shown to recruiters) */}
              {!data.original_hidden && (
              <section aria-label="Original CV">
                <h3 className="text-[13px] font-black text-slate-900 dark:text-white flex items-center gap-1.5 mb-2"><Lock size={14} aria-hidden="true" /> Original CV <span className="font-normal text-slate-500">(from the candidate · uploaded once, never changed)</span></h3>
                {data.original ? (
                  <CvLine cv={data.original} onView={setViewing} toast={toast} />
                ) : data.can_upload === false ? (
                  <p className="text-[12px] text-slate-500">Not uploaded yet.</p>
                ) : (
                  <div className="rounded-lg border border-dashed border-slate-300 dark:border-slate-600 p-3">
                    <p className="text-[12px] text-slate-600 dark:text-slate-300 mb-2">Not uploaded yet. The candidate can upload it from their portal, or you can upload the file they sent.</p>
                    <input ref={origRef} type="file" accept={ACCEPT} className="hidden" onChange={(e) => setOrigFile(e.target.files?.[0] || null)} />
                    <div className="flex flex-wrap items-center gap-2">
                      <button type="button" onClick={() => origRef.current?.click()} className="h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-600 text-[12px] font-bold inline-flex items-center gap-1.5 cursor-pointer"><Paperclip size={14} /> {origFile ? 'Change file' : 'Choose PDF or Word file'}</button>
                      {origFile && <span className="text-[12px] truncate max-w-[220px]">{origFile.name}</span>}
                      <button type="button" onClick={() => upload('ORIGINAL')} disabled={!origFile || !!busy} className="h-9 px-3 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-[12px] font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50">
                        {busy === 'ORIGINAL' ? <Loader2 size={14} className="animate-spin" /> : <Lock size={14} />} Save original (once)
                      </button>
                    </div>
                  </div>
                )}
              </section>
              )}

              {/* Company CV */}
              <section aria-label="Company CV">
                <h3 className="text-[13px] font-black text-slate-900 dark:text-white flex items-center gap-1.5 mb-2"><History size={14} aria-hidden="true" /> Company CV <span className="font-normal text-slate-500">({data.company.length ? `${data.company.length} version${data.company.length === 1 ? '' : 's'}` : 'none yet'})</span></h3>
                {data.can_upload !== false && (
                <div className="rounded-lg border border-purple-200 dark:border-purple-900 bg-purple-50/50 dark:bg-purple-950/20 p-3 mb-3 space-y-2">
                  <p className="text-[12px] font-bold text-purple-900 dark:text-purple-100">{data.company.length ? `Upload a new version (v${data.company[0].version + 1})` : 'Upload the first company CV (v1)'}</p>
                  <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} placeholder={data.company.length ? 'What changed? e.g. Candidate added AWS certificate, new job title' : 'e.g. First company CV made from the original'}
                    aria-label="What changed in this version" className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[13px] outline-none focus:ring-1 focus:ring-purple-500" />
                  <input ref={compRef} type="file" accept={ACCEPT} className="hidden" onChange={(e) => setCompFile(e.target.files?.[0] || null)} />
                  <div className="flex flex-wrap items-center gap-2">
                    <button type="button" onClick={() => compRef.current?.click()} className="h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-[12px] font-bold inline-flex items-center gap-1.5 cursor-pointer"><Paperclip size={14} /> {compFile ? 'Change file' : 'Choose PDF or Word file'}</button>
                    {compFile && <span className="text-[12px] truncate max-w-[220px]">{compFile.name}</span>}
                    <button type="button" onClick={() => upload('COMPANY')} disabled={!compFile || !!busy} className="h-9 px-3 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-[12px] font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50">
                      {busy === 'COMPANY' ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />} Save as {data.company.length ? `v${data.company[0].version + 1}` : 'v1'}
                    </button>
                  </div>
                </div>
                )}
                {data.can_upload === false && data.company.length === 0 && <p className="text-[12px] text-slate-500">No company CV yet.</p>}
                <div className="space-y-2">
                  {data.company.map((cv, i) => <CvLine key={cv.id} cv={cv} current={i === 0} onView={setViewing} toast={toast} />)}
                </div>
              </section>

              {/* the CV Claude reads in Auto Apply (pipeline candidates only) */}
              {pipelineId && <CandidateCv candidateId={pipelineId} />}
            </>
          )}
        </div>
      </div>
      {viewing && <CvViewer cv={viewing} onClose={() => setViewing(null)} />}
    </div>,
    document.body
  );
}
