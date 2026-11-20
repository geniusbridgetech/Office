import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { LogOut, X } from 'lucide-react';

/**
 * Sign-out confirmation in the workspace (aubergine) style.
 * Centered card on larger screens, bottom sheet on phones.
 * Esc, the backdrop, X and Cancel close it; "Sign out" calls onConfirm.
 */
export default function SignOutModal({ isOpen, onClose, onConfirm, name, username, role, workspace, renderAvatar }) {
  const cancelRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    cancelRef.current?.focus();
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return createPortal(
    <div
      className="gbt-anim fixed inset-0 z-[99999] flex items-end sm:items-center justify-center bg-[#1d0a1e]/60 backdrop-blur-[2px] sm:p-4"
      style={{ animation: 'gbtFadeIn 150ms ease-out' }}
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="signout-title"
        aria-describedby="signout-desc"
        className="gbt-anim w-full sm:max-w-[400px] bg-white dark:bg-[#1f2226] text-neutral-900 dark:text-neutral-100 rounded-t-2xl sm:rounded-2xl shadow-2xl ring-1 ring-black/5 dark:ring-white/10 overflow-hidden"
        style={{ animation: 'gbtSheetIn 200ms cubic-bezier(0.2, 0.8, 0.2, 1)', paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
      >
        {/* Phone grab handle */}
        <div className="sm:hidden flex justify-center pt-2.5" aria-hidden="true">
          <span className="w-10 h-1 rounded-full bg-neutral-300 dark:bg-white/20" />
        </div>

        <div className="flex items-start justify-between gap-3 px-5 sm:px-6 pt-4 sm:pt-6">
          <div className="min-w-0">
            <h2 id="signout-title" className="text-[19px] font-bold leading-tight">Sign out of {workspace}?</h2>
            <p id="signout-desc" className="mt-1.5 text-sm text-neutral-500 dark:text-neutral-400 leading-relaxed">
              You'll need to sign in again to get back into your workspace.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="-mr-2 -mt-1 shrink-0 w-8 h-8 rounded-lg flex items-center justify-center text-neutral-400 hover:text-neutral-700 hover:bg-neutral-100 dark:hover:text-white dark:hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Who is signing out */}
        <div className="mx-5 sm:mx-6 mt-4 flex items-center gap-3 rounded-xl border border-neutral-200 dark:border-white/10 bg-neutral-50 dark:bg-white/[0.04] px-3 py-2.5">
          {renderAvatar ? renderAvatar('w-10 h-10 text-sm', 'rounded-lg') : null}
          <div className="min-w-0 flex-1">
            <div className="text-[15px] font-semibold truncate">{name || username}</div>
            <div className="text-xs text-neutral-500 dark:text-neutral-400 truncate">@{username}{role ? ` · ${role}` : ''}</div>
          </div>
          <span className="flex items-center gap-1.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400 shrink-0">
            <span className="w-2 h-2 rounded-full bg-emerald-500" aria-hidden="true" /> Signed in
          </span>
        </div>

        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 px-5 sm:px-6 pt-5 pb-5 sm:pb-6">
          <button
            ref={cancelRef}
            type="button"
            onClick={onClose}
            className="h-11 sm:h-10 px-4 rounded-lg text-[15px] sm:text-sm font-semibold border border-neutral-300 dark:border-white/15 text-neutral-800 dark:text-neutral-100 hover:bg-neutral-100 dark:hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/50 transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="h-11 sm:h-10 px-4 rounded-lg text-[15px] sm:text-sm font-semibold text-white bg-aub-side hover:bg-brand-700 dark:bg-brand-600 dark:hover:bg-brand-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/50 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#1f2226] inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <LogOut size={16} aria-hidden="true" /> Sign out
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
