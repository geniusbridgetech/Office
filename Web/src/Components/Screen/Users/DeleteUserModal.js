import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Trash2, X, ShieldAlert, CheckCircle2 } from 'lucide-react';
import { useToast } from '../../context/ToastContext';

export default function DeleteUserModal({ isOpen, onClose, user, onConfirmDelete }) {
  const toast = useToast();
  const [isDeleting, setIsDeleting] = useState(false);
  const [confirmInput, setConfirmInput] = useState('');

  useEffect(() => {
    if (isOpen) {
      setConfirmInput('');
      setIsDeleting(false);
    }
  }, [isOpen, user]);

  if (!isOpen || !user) return null;

  const targetUsername = (user.username || '').trim().toUpperCase();
  const isMatch = confirmInput.trim().toUpperCase() === targetUsername && targetUsername.length > 0;

  const getRoleLabel = (type) => {
    switch (parseInt(type)) {
      case 1:
        return 'Admin';
      case 2:
        return 'HR';
      case 3:
        return 'Manager';
      case 5:
        return 'Candidate';
      default:
        return 'User';
    }
  };

  const handlePreventPaste = (e) => {
    e.preventDefault();
    if (toast && toast.warning) {
      toast.warning('Copy-paste is disabled. Please type the username manually to confirm.');
    }
  };

  const handleConfirm = async (e) => {
    if (e) e.preventDefault();
    if (!isMatch) {
      if (toast && toast.warning) {
        toast.warning(`Please enter @${targetUsername} to confirm deletion`);
      }
      return;
    }

    setIsDeleting(true);
    try {
      await onConfirmDelete(user.id, user.username);
      onClose();
      setConfirmInput('');
    } catch (err) {
      console.error('Failed to delete user:', err);
    } finally {
      setIsDeleting(false);
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/65 backdrop-blur-xs p-4 animate-in fade-in duration-150">
      <div className="relative w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-rose-200 dark:border-rose-900/40 overflow-hidden">
        
        {/* Modal Header */}
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-rose-50/50 dark:bg-rose-950/20">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-rose-100 dark:bg-rose-900/50 text-rose-600 dark:text-rose-400 flex items-center justify-center">
              <ShieldAlert size={18} />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Confirm User Deletion
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Security verification required
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            disabled={isDeleting}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer disabled:opacity-50"
          >
            <X size={16} />
          </button>
        </div>

        {/* Modal Form */}
        <form onSubmit={handleConfirm} className="p-5 space-y-4">
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-rose-500 to-red-600 text-white flex items-center justify-center font-bold text-sm uppercase shadow-sm shrink-0">
              {user.name ? user.name.charAt(0) : targetUsername.charAt(0) || 'U'}
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-sm font-bold text-slate-900 dark:text-white truncate select-none">
                {user.name || targetUsername}
              </div>
              <div className="text-xs font-mono text-purple-600 dark:text-purple-400 font-semibold flex items-center gap-2 select-none">
                <span>@{targetUsername}</span>
                <span className="text-[10px] px-1.5 py-0.2 rounded bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300 font-sans">
                  {getRoleLabel(user.type)}
                </span>
              </div>
            </div>
          </div>

          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            This action will soft-delete <strong className="text-slate-900 dark:text-white font-bold select-none">@{targetUsername}</strong> and block all login access immediately.
          </p>

          {/* Username Input Verification */}
          <div className="space-y-1.5">
            <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 select-none">
              Type <span className="font-mono text-rose-600 dark:text-rose-400 font-bold bg-rose-50 dark:bg-rose-950/60 px-1 py-0.5 rounded border border-rose-200 dark:border-rose-900/50">{targetUsername}</span> to confirm:
            </label>
            <div className="relative">
              <input
                type="text"
                value={confirmInput}
                onChange={(e) => setConfirmInput(e.target.value.toUpperCase())}
                onPaste={handlePreventPaste}
                onCopy={(e) => e.preventDefault()}
                onCut={(e) => e.preventDefault()}
                onDrop={(e) => e.preventDefault()}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="characters"
                spellCheck="false"
                placeholder={`Enter "${targetUsername}"`}
                className={`w-full px-3 py-2 pr-8 rounded-xl bg-slate-50 dark:bg-slate-800 border text-xs font-mono font-bold uppercase transition-all focus:outline-hidden ${
                  isMatch
                    ? 'border-emerald-500 text-emerald-600 dark:text-emerald-400 focus:ring-1 focus:ring-emerald-500'
                    : 'border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-1 focus:ring-rose-500'
                }`}
              />
              {isMatch && (
                <div className="absolute right-2.5 top-1/2 -translate-y-1/2 text-emerald-500">
                  <CheckCircle2 size={16} />
                </div>
              )}
            </div>
            <p className="text-[10px] text-slate-400 dark:text-slate-500 italic select-none">
              * Copy-paste is disabled. You must type the username manually.
            </p>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              disabled={isDeleting}
              className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!isMatch || isDeleting}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white bg-gradient-to-r from-rose-600 to-red-600 hover:from-rose-700 hover:to-red-700 shadow-md shadow-rose-500/25 transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Trash2 size={14} />
              <span>{isDeleting ? 'Deleting...' : 'Confirm & Delete User'}</span>
            </button>
          </div>
        </form>

      </div>
    </div>,
    document.body
  );
}
