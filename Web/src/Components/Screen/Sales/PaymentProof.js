import { companyYmd } from '../../Utils/companyTime';
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CircleDollarSign, Paperclip, X, FileText, Download } from 'lucide-react';
import { apiBase } from '../Office/officeCommon';
import appConfig from '../../config/appConfig';

/**
 * Proof of payment for a Sales entry: a screenshot (PNG, JPG, WebP) or a PDF, kept in the server's private folder.
 * It is never at a public address: it is fetched with the person's login and opened from memory.
 */
const authHeaders = () => ({
  token: localStorage.getItem('token') || '',
  id: localStorage.getItem('id') || '',
  username: localStorage.getItem('username') || '',
  EntryKey: appConfig.ENTRYKEY,
});
export const PROOF_ACCEPT = 'image/png,image/jpeg,image/webp,application/pdf';
export const MAX_PROOF_MB = 10;

/** Upload (or replace) the proof. Returns the server's reply. */
export async function uploadPaymentProof(id, file) {
  if (!file) return { error: 'True', message: 'Choose a file' };
  if (file.size > MAX_PROOF_MB * 1024 * 1024) return { error: 'True', message: `The file is larger than ${MAX_PROOF_MB} MB` };
  const form = new FormData();
  form.append('id', String(id)); // before the file: the server reads it first
  form.append('file', file, file.name);
  try {
    const r = await fetch(`${apiBase()}/uploadSalePaymentProof`, { method: 'POST', headers: authHeaders(), body: form });
    return await r.json();
  } catch {
    return { error: 'True', message: 'Could not upload the proof' };
  }
}

/** Every proof uploaded for an entry, newest first. */
export async function listPaymentProofs(id) {
  try {
    const r = await fetch(`${apiBase()}/getSalePaymentProofs`, {
      method: 'POST', headers: { ...authHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify({ data: { id } }),
    });
    const j = await r.json();
    return j?.error === 'False' && Array.isArray(j.data) ? j.data : [];
  } catch {
    return [];
  }
}

/** A proof file as a Blob (fetched with the login), or null. Without proofId: the newest. */
export async function fetchPaymentProof(id, proofId = null) {
  try {
    const r = await fetch(`${apiBase()}/salePaymentProof`, {
      method: 'POST', headers: { ...authHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify({ data: { id, proofId } }),
    });
    if (!r.ok) return null;
    return await r.blob();
  } catch {
    return null;
  }
}

/**
 * Shows the proof inside the app (the desktop app blocks pop-up windows): a picture is shown as it is,
 * a PDF in the built-in PDF viewer. A Download button saves a copy.
 */
export function ProofViewer({ sale, onClose }) {
  const [state, setState] = useState({ loading: true, url: '', type: '' });
  const [proofs, setProofs] = useState([]); // every proof, newest first
  const [chosen, setChosen] = useState(null); // proof id on screen
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    let alive = true;
    listPaymentProofs(sale.id).then((list) => { if (alive) { setProofs(list); setChosen(list[0]?.id || 0); } });
    const onKey = (e) => { if (e.key === 'Escape') closeRef.current(); };
    window.addEventListener('keydown', onKey);
    return () => { alive = false; window.removeEventListener('keydown', onKey); };
  }, [sale.id]);
  useEffect(() => {
    if (chosen === null) return undefined;
    let url = '';
    let alive = true;
    setState({ loading: true, url: '', type: '' });
    fetchPaymentProof(sale.id, chosen || null).then((blob) => {
      if (!alive) return;
      if (!blob) { setState({ loading: false, url: '', type: '' }); return; }
      url = URL.createObjectURL(blob);
      setState({ loading: false, url, type: blob.type || '' });
    });
    return () => { alive = false; if (url) URL.revokeObjectURL(url); };
  }, [sale.id, chosen]);
  const isPdf = state.type === 'application/pdf';
  const current = proofs.find((p) => p.id === chosen);
  const fileName = current?.name || sale.paymentProofName || (isPdf ? 'payment-proof.pdf' : 'payment-proof');
  const when = (d) => { try { return new Date(d).toLocaleString('en-US', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }); } catch { return ''; } };
  return createPortal(
    <div className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/70 p-3 sm:p-6" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={`Payment proof for ${sale.candidateName}`}
        className="w-full max-w-4xl h-[88vh] flex flex-col rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl overflow-hidden">
        <div className="flex items-center gap-2 px-4 py-2.5 border-b border-slate-200 dark:border-slate-800">
          <span className="w-8 h-8 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0"><Paperclip size={16} aria-hidden="true" /></span>
          <div className="flex-1 min-w-0">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white truncate">Payment proof · {sale.candidateName}</h2>
            <p className="text-[12px] text-slate-500 truncate">
              {[sale.paymentAmount && `Paid ${sale.paymentAmount}`, sale.paymentDate && `on ${sale.paymentDate}`, current?.name, proofs.length > 1 && `${proofs.length} proofs`].filter(Boolean).join(' · ')}
            </p>
          </div>
          {state.url && (
            <a href={state.url} download={fileName}
              className="h-8 px-3 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-[12px] font-bold inline-flex items-center gap-1">
              <Download size={14} aria-hidden="true" /> Download
            </a>
          )}
          <button type="button" onClick={onClose} className="w-8 h-8 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center cursor-pointer" aria-label="Close">
            <X size={17} />
          </button>
        </div>
        {proofs.length > 1 && (
          <div className="flex gap-1.5 px-4 py-2 border-b border-slate-200 dark:border-slate-800 overflow-x-auto" role="tablist" aria-label="All payment proofs">
            {proofs.map((p, i) => (
              <button key={p.id} type="button" role="tab" aria-selected={p.id === chosen} onClick={() => setChosen(p.id)}
                className={`shrink-0 text-left px-2.5 py-1 rounded-lg border text-[11.5px] cursor-pointer ${p.id === chosen
                  ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-100'
                  : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-slate-400'}`}>
                <span className="block font-bold">{i === 0 ? 'Latest' : `Earlier #${proofs.length - i}`} · {p.type.toUpperCase()}</span>
                <span className="block opacity-80">{when(p.uploadedAt)}{p.uploadedBy ? ` · ${p.uploadedBy}` : ''}</span>
              </button>
            ))}
          </div>
        )}
        <div className="flex-1 min-h-0 bg-slate-100 dark:bg-slate-950 flex items-center justify-center overflow-auto">
          {state.loading ? (
            <p className="text-sm text-slate-500">Loading the proof…</p>
          ) : !state.url ? (
            <p className="text-sm text-rose-600">Could not open the payment proof.</p>
          ) : isPdf ? (
            <iframe title={`Payment proof for ${sale.candidateName}`} src={state.url} className="w-full h-full border-0 bg-white" />
          ) : (
            <img src={state.url} alt={`Payment proof for ${sale.candidateName}`} className="max-w-full max-h-full object-contain" />
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}

/** File chooser that shows the chosen file. */
export function ProofPicker({ file, onChange, existing }) {
  const ref = useRef(null);
  return (
    <div>
      <input ref={ref} type="file" accept={PROOF_ACCEPT} className="hidden" onChange={(e) => onChange(e.target.files?.[0] || null)} />
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => ref.current?.click()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-dashed border-slate-300 dark:border-slate-600 text-[12px] font-bold text-slate-700 dark:text-slate-200 hover:border-purple-500 hover:text-purple-700 cursor-pointer">
          <Paperclip size={14} aria-hidden="true" /> {file ? 'Change file' : existing ? 'Add another proof' : 'Attach screenshot or PDF'}
        </button>
        {file && (
          <span className="inline-flex items-center gap-1 text-[12px] text-slate-700 dark:text-slate-200 max-w-[220px]">
            <FileText size={13} aria-hidden="true" /> <span className="truncate">{file.name}</span>
            <button type="button" onClick={() => { onChange(null); if (ref.current) ref.current.value = ''; }} className="p-0.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer" aria-label="Remove the chosen file"><X size={12} /></button>
          </span>
        )}
        {!file && existing && <span className="text-[11px] text-emerald-700 dark:text-emerald-400 font-semibold">Proof already saved · earlier proofs are always kept</span>}
      </div>
      <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">Screenshot (PNG, JPG) or PDF, up to {MAX_PROOF_MB} MB.</p>
    </div>
  );
}

/** "Mark received": amount, date and the proof, in one small box. */
export function PaymentReceivedModal({ sale, onClose, onSave }) {
  const [amount, setAmount] = useState(sale?.paymentAmount || sale?.amount || '');
  const [date, setDate] = useState(() => companyYmd());
  const [file, setFile] = useState(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  if (!sale) return null;
  const submit = async (e) => {
    e.preventDefault();
    if (!amount.trim()) return;
    setSaving(true);
    const ok = await onSave({ amount: amount.trim(), date, file });
    setSaving(false);
    if (ok) onClose();
  };
  const input = 'w-full px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-1 focus:ring-purple-500 outline-none';
  return createPortal(
    <div className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/60 p-3" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form onSubmit={submit} role="dialog" aria-modal="true" aria-label={`Payment received from ${sale.candidateName}`}
        className="w-full max-w-md rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl p-5 text-xs space-y-3">
        <div className="flex items-start gap-2.5">
          <span className="w-9 h-9 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0"><CircleDollarSign size={18} aria-hidden="true" /></span>
          <div className="flex-1 min-w-0">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">Payment received</h2>
            <p className="text-[12px] text-slate-500 truncate">{sale.candidateName}</p>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer" aria-label="Close"><X size={16} /></button>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="pr-amount" className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">Amount received *</label>
            <input id="pr-amount" className={`${input} font-mono font-bold`} value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="$300" required autoFocus />
          </div>
          <div>
            <label htmlFor="pr-date" className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">Received on</label>
            <input id="pr-date" type="date" className={input} value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
        </div>
        <div>
          <p className="text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">Proof of payment</p>
          <ProofPicker file={file} onChange={setFile} existing={sale.hasPaymentProof} />
        </div>
        <div className="flex gap-2 pt-1">
          <button type="button" onClick={onClose} className="flex-1 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold cursor-pointer">Cancel</button>
          <button type="submit" disabled={saving || !amount.trim()} className="flex-1 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer disabled:opacity-60">
            {saving ? 'Saving…' : 'Save payment'}
          </button>
        </div>
      </form>
    </div>,
    document.body
  );
}
