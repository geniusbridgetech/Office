import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { UserPlus, X, Copy, Check, Users, FileSignature } from 'lucide-react';
import Backend from '../../Backend/Backend';
import AgreementModal from '../Agreements/AgreementModal';
import { pathAllowed } from '../../Utils/appMode';
import { manageableTypes, getCurrentUserType, isSalesUser } from '../../Utils/roles';

/** True for the "Deal Closed / Signed" stage. */
/** A closed deal: the stage is exactly "Deal Closed / Signed" (or "Signed" in older entries), not a note that mentions it. */
export const isDealClosed = (feedback) => ['deal closed / signed', 'signed'].includes(String(feedback || '').trim().toLowerCase());

/**
 * Asked when a Sales entry becomes "Deal Closed / Signed": add the person as a new candidate?
 * Yes → a Candidate login is made from the entry (name, phone, email) and shows in the Users list.
 * The temporary password is shown once, here, for the sales person to give to the candidate.
 */
export default function NewCandidateModal({ sale, onClose, onDone }) {
  const [phase, setPhase] = useState('ask'); // ask → saving → result
  const [result, setResult] = useState(null);
  const [copied, setCopied] = useState('');
  const [agreementOpen, setAgreementOpen] = useState(false);
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && phase !== 'saving') onClose(); };
    if (!agreementOpen) window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, phase, agreementOpen]);
  if (!sale) return null;

  const create = async () => {
    setPhase('saving');
    try {
      const backend = await new Backend().init();
      const res = await backend.createCandidateFromSale({ id: sale.id });
      setResult({ ok: res?.error === 'False', message: res?.message || 'Could not make the candidate login', ...(res?.data || {}) });
      if (res?.error === 'False' && onDone) onDone(res.data);
    } catch {
      setResult({ ok: false, message: 'Server error making the candidate login' });
    }
    setPhase('result');
  };
  const copy = async (label, text) => {
    try { await navigator.clipboard.writeText(text); setCopied(label); setTimeout(() => setCopied(''), 1500); } catch { /* ignore */ }
  };
  const loginText = result?.password ? `GBT Office login\nUsername: ${result.username}\nPassword: ${result.password}` : '';

  return createPortal(
    <div className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/60 p-3" onMouseDown={(e) => e.target === e.currentTarget && phase !== 'saving' && onClose()}>
      <div role="dialog" aria-modal="true" aria-label="Add as a new candidate"
        className="w-full max-w-md rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl p-5 text-[13px]">
        <div className="flex items-start gap-2.5">
          <span className="w-9 h-9 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0"><UserPlus size={18} aria-hidden="true" /></span>
          <div className="flex-1 min-w-0">
            <h2 className="text-[15px] font-bold text-slate-900 dark:text-white">
              {phase === 'result' ? (result?.ok ? 'Candidate added' : 'Candidate not added') : 'Deal closed! Add as a new candidate?'}
            </h2>
            <p className="text-[12px] text-slate-500 truncate">{sale.candidateName}{sale.jobRole ? ` · ${sale.jobRole}` : ''}</p>
          </div>
          {phase !== 'saving' && (
            <button type="button" onClick={onClose} className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer" aria-label="Close"><X size={16} /></button>
          )}
        </div>

        {phase !== 'result' ? (
          <>
            <p className="mt-3 text-slate-700 dark:text-slate-300">
              A <b>Candidate login</b> is made from this entry and added to the <b>Users</b> list, linked to their application.
            </p>
            <ul className="mt-2 space-y-0.5 text-[12.5px] text-slate-600 dark:text-slate-400">
              <li>Name: <b className="text-slate-800 dark:text-slate-200">{sale.candidateName}</b></li>
              <li>Phone: <b className="text-slate-800 dark:text-slate-200">{sale.contactNumber || '—'}</b></li>
              <li>Email: <b className="text-slate-800 dark:text-slate-200">{sale.email || 'none (a GBT address is used)'}</b></li>
            </ul>
            <div className="mt-4 flex gap-2">
              <button type="button" onClick={onClose} disabled={phase === 'saving'} className="flex-1 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold cursor-pointer disabled:opacity-60">Not now</button>
              <button type="button" onClick={create} disabled={phase === 'saving'} autoFocus className="flex-1 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer disabled:opacity-60">
                {phase === 'saving' ? 'Adding…' : 'Yes, add candidate'}
              </button>
            </div>
          </>
        ) : (
          <>
            <p className={`mt-3 ${result?.ok ? 'text-slate-700 dark:text-slate-300' : 'text-rose-600 dark:text-rose-400'}`}>{result?.message}</p>
            {result?.password && (
              <div className="mt-3 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 p-3">
                <p className="text-[12px] font-bold text-emerald-900 dark:text-emerald-100">Give these to the candidate. The password is shown only once.</p>
                {[['Username', result.username], ['Password', result.password]].map(([label, value]) => (
                  <div key={label} className="mt-1.5 flex items-center gap-2">
                    <span className="w-20 text-[12px] text-slate-600 dark:text-slate-400">{label}</span>
                    <code className="flex-1 font-mono font-bold text-[14px] text-slate-900 dark:text-white select-all">{value}</code>
                    <button type="button" onClick={() => copy(label, value)} className="p-1.5 rounded hover:bg-emerald-100 dark:hover:bg-emerald-900/50 cursor-pointer" aria-label={`Copy ${label.toLowerCase()}`}>
                      {copied === label ? <Check size={14} className="text-emerald-700" /> : <Copy size={14} />}
                    </button>
                  </div>
                ))}
                <button type="button" onClick={() => copy('both', loginText)} className="mt-2 text-[12px] font-bold text-emerald-800 dark:text-emerald-200 hover:underline cursor-pointer">
                  {copied === 'both' ? 'Copied' : 'Copy both'}
                </button>
              </div>
            )}
            {result?.ok && !isSalesUser() && (
              <div className="mt-3 rounded-lg border border-purple-200 dark:border-purple-800 bg-purple-50 dark:bg-purple-950/40 p-3">
                <p className="text-[12.5px] text-purple-900 dark:text-purple-100"><b>Joining Agreement ready.</b> It was made with their name. Check it, then send it to their email to sign.</p>
                <button type="button" onClick={() => setAgreementOpen(true)} className="mt-2 h-9 px-3 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-[13px] font-bold inline-flex items-center gap-1.5 cursor-pointer">
                  <FileSignature size={15} aria-hidden="true" /> Check and send Joining Agreement
                </button>
              </div>
            )}
            {agreementOpen && <AgreementModal saleId={sale.id} title={sale.candidateName} onClose={() => setAgreementOpen(false)} />}
            <div className="mt-4 flex gap-2">
              {result?.ok && pathAllowed('/Users') && manageableTypes(getCurrentUserType()).length > 0 && (
                <a href="#/Users" className="flex-1 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold text-center inline-flex items-center justify-center gap-1">
                  <Users size={14} aria-hidden="true" /> Open Users
                </a>
              )}
              <button type="button" onClick={onClose} className="flex-1 py-2 rounded-lg bg-purple-600 hover:bg-purple-700 text-white font-bold cursor-pointer">Done</button>
            </div>
          </>
        )}
      </div>
    </div>,
    document.body
  );
}
