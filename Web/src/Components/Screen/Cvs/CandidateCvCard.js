import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FileText, Lock, Upload, Loader2, Download } from 'lucide-react';
import { api } from '../Office/officeCommon';
import { useToast } from '../../context/ToastContext';
import { uploadCv, downloadCv, ACCEPT } from './CvModal';

/**
 * The candidate's own CV card (candidate portal home): they upload their original CV once (it is then locked),
 * and can download it and the company's current CV.
 */
export default function CandidateCvCard({ card }) {
  const toast = useToast();
  const [data, setData] = useState(undefined);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);
  const load = useCallback(async () => {
    const r = await api('getCandidateCvs', {});
    setData(r?.error === 'False' ? r.data : null);
  }, []);
  useEffect(() => { load(); }, [load]);

  const upload = async (file) => {
    if (!file) return;
    if (!window.confirm('Your original CV can be uploaded only once and cannot be changed later. Upload this file?')) return;
    setBusy(true);
    const r = await uploadCv({ kind: 'ORIGINAL', file });
    setBusy(false);
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not upload your CV'); return; }
    toast.success('Your original CV is saved');
    load();
  };

  if (data === null) return null; // not connected to an application yet
  const current = data?.current;
  return (
    <section className={card} aria-labelledby="my-cv">
      <h2 id="my-cv" className="text-[17px] font-black text-slate-900 dark:text-white">My CV</h2>
      {data === undefined ? <p className="mt-2 flex items-center gap-2 text-slate-500"><Loader2 size={16} className="animate-spin" /> Loading…</p> : (
        <div className="mt-3 space-y-3">
          {data.original ? (
            <div className="flex items-center gap-3 rounded-xl border border-slate-200 dark:border-slate-700 p-3">
              <Lock size={18} className="text-slate-500 shrink-0" aria-hidden="true" />
              <div className="flex-1 min-w-0">
                <p className="text-[15px] font-bold truncate">Your original CV · {data.original.name}</p>
                <p className="text-[13px] text-slate-500">Saved. It stays exactly as you sent it.</p>
              </div>
              <button type="button" onClick={() => downloadCv(data.original, toast)} className="h-10 px-3 shrink-0 rounded-xl bg-brand-800/10 dark:bg-white/10 text-brand-800 dark:text-white text-[14px] font-black whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer"><Download size={15} /> Download</button>
            </div>
          ) : (
            <div className="rounded-xl bg-slate-50 dark:bg-white/5 p-4">
              <p className="text-[14.5px] leading-6 text-slate-700 dark:text-slate-300">Upload <b>your own CV</b> (PDF or Word, up to 10 MB). You can upload it <b>only once</b>, so choose your latest version.</p>
              <input ref={fileRef} type="file" accept={ACCEPT} className="hidden" onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ''; }} />
              <button type="button" disabled={busy} onClick={() => fileRef.current?.click()} className="mt-3 w-full sm:w-auto h-12 px-5 rounded-xl bg-brand-800 hover:bg-[#33206c] text-white font-black text-[15px] whitespace-nowrap inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60">
                {busy ? <Loader2 size={17} className="animate-spin" /> : <Upload size={17} />} Upload my CV
              </button>
            </div>
          )}
          {current && (
            <div className="flex items-center gap-3 rounded-xl border border-brand-200 dark:border-brand-900 bg-brand-50/60 dark:bg-brand-950/30 p-3">
              <FileText size={18} className="text-brand-700 shrink-0" aria-hidden="true" />
              <div className="flex-1 min-w-0">
                <p className="text-[15px] font-bold truncate">CV prepared by our team (version {current.version})</p>
                {current.note && <p className="text-[13px] text-slate-600 dark:text-slate-400 truncate">{current.note}</p>}
              </div>
              <button type="button" onClick={() => downloadCv(current, toast)} className="h-10 px-3 shrink-0 rounded-xl bg-brand-800/10 dark:bg-white/10 text-brand-800 dark:text-white text-[14px] font-black whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer"><Download size={15} /> Download</button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
