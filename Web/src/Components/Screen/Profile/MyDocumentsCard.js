import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { FileText, CheckCircle2, Eye, X, Download, ShieldCheck, Loader2 } from 'lucide-react';
import { api } from '../Office/officeCommon';

/**
 * My documents on the profile: offer letter, Aadhaar card, PAN card, experience letter and leaving letter.
 * HR / Admin add them (Users → Verify KYC Documents). Each shows "Added" with View, or "Not added".
 */
const toBlobUrl = (dataUrl) => {
  const m = /^data:([^;,]+)(;base64)?,(.*)$/s.exec(String(dataUrl || ''));
  if (!m) return { url: dataUrl, type: '' };
  const bin = m[2] ? atob(m[3]) : decodeURIComponent(m[3]);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return { url: URL.createObjectURL(new Blob([bytes], { type: m[1] })), type: m[1] };
};

function Viewer({ doc, onClose }) {
  const [file] = useState(() => toBlobUrl(doc.file));
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); if (file.url?.startsWith('blob:')) URL.revokeObjectURL(file.url); };
  }, [file.url, onClose]);
  const isPdf = file.type === 'application/pdf';
  const ext = isPdf ? 'pdf' : (file.type.split('/')[1] || 'png');
  return createPortal(
    <div className="fixed inset-0 z-[100000] flex items-center justify-center bg-black/70 p-3 sm:p-6" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={doc.label} className="w-full max-w-4xl h-[88vh] flex flex-col rounded-xl bg-white dark:bg-slate-900 overflow-hidden">
        <div className="flex items-center gap-2 px-4 py-2.5 border-b border-slate-200 dark:border-slate-800">
          <FileText size={17} className="text-purple-600" aria-hidden="true" />
          <h2 className="flex-1 text-[14px] font-bold text-slate-900 dark:text-white">{doc.label}</h2>
          <a href={file.url} download={`${doc.key}.${ext}`} className="h-8 px-2.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-[12px] font-bold inline-flex items-center gap-1"><Download size={14} /> Download</a>
          <button type="button" onClick={onClose} className="w-8 h-8 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center cursor-pointer" aria-label="Close"><X size={17} /></button>
        </div>
        <div className="flex-1 min-h-0 bg-slate-100 dark:bg-slate-950 flex items-center justify-center overflow-auto">
          {isPdf ? <iframe title={doc.label} src={file.url} className="w-full h-full border-0 bg-white" />
            : <img src={file.url} alt={doc.label} className="max-w-full max-h-full object-contain" />}
        </div>
      </div>
    </div>,
    document.body
  );
}

export default function MyDocumentsCard() {
  const [data, setData] = useState(undefined);
  const [viewing, setViewing] = useState(null);
  useEffect(() => {
    api('getMyStaffDocuments', {}).then((r) => setData(r?.error === 'False' ? r.data : null));
  }, []);
  if (data === null) return null;
  const added = data?.documents?.filter((d) => d.file).length || 0;

  return (
    <div className="rounded-2xl bg-white dark:bg-[#1e1c26] border border-slate-200/80 dark:border-slate-700/70 shadow-[0_1px_2px_rgba(0,0,0,0.04)] p-4 sm:p-6 space-y-4">
      <div className="flex items-center gap-2.5">
        <div className="max-sm:hidden p-2 rounded-xl bg-purple-100 dark:bg-purple-950/60 text-purple-600 dark:text-purple-300"><FileText size={17} /></div>
        <div className="flex-1 min-w-0">
          <h3 className="text-sm sm:text-base max-sm:text-[15px] font-semibold max-sm:font-black text-slate-900 dark:text-white">My documents</h3>
          <p className="max-sm:hidden text-xs text-slate-500 dark:text-slate-400">Added by HR. Ask HR if something is missing or wrong.</p>
        </div>
        {data?.verified && <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold"><ShieldCheck size={13} /> Verified</span>}
        {data && <span className="text-[12px] text-slate-500 whitespace-nowrap max-sm:px-2 max-sm:py-0.5 max-sm:rounded-full max-sm:font-bold max-sm:bg-slate-100 max-sm:dark:bg-slate-800">{added} of {data.documents.length} added</span>}
      </div>
      {data === undefined ? (
        <p className="flex items-center gap-2 text-sm text-slate-500"><Loader2 size={15} className="animate-spin" /> Loading…</p>
      ) : (
        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
          {data.documents.map((d) => (
            <li key={d.key} className="flex items-center gap-3 py-2.5">
              <span className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${d.file ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-300' : 'bg-slate-100 text-slate-400 dark:bg-slate-800'}`}>
                {d.file ? <CheckCircle2 size={16} /> : <FileText size={16} />}
              </span>
              <div className="flex-1 min-w-0">
                <p className="text-[13px] font-semibold text-slate-900 dark:text-white">{d.label}</p>
                <p className={`text-[12px] ${d.file ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-400'}`}>
                  {d.file ? 'Added' : 'Not added'}{d.number ? ` · ${d.number}` : ''}
                </p>
              </div>
              {d.file && (
                <button type="button" onClick={() => setViewing(d)} className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-[12px] font-bold inline-flex items-center gap-1 cursor-pointer hover:border-purple-400">
                  <Eye size={13} /> View
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {viewing && <Viewer doc={viewing} onClose={() => setViewing(null)} />}
    </div>
  );
}
