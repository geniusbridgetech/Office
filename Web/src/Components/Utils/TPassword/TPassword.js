import React, { useState } from 'react';
import { X, Lock } from 'lucide-react';

export default function TPassword({ open, isOpen, setOpen, onClose, onConfirm, title, subtitle }) {
    const [password, setPassword] = useState("");

    const isVisible = open !== undefined ? open : (isOpen !== undefined ? isOpen : true);
    const handleClose = () => {
        if (typeof setOpen === 'function') setOpen(false);
        if (typeof onClose === 'function') onClose();
    };

    if (!isVisible) return null;

    const handleSubmit = (e) => {
        if (e && e.preventDefault) e.preventDefault();
        if (!password.trim()) return;
        onConfirm(password);
        setPassword("");
        handleClose();
    };

    return (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center z-[9999] p-4 select-none animate-fade-in">
            <div className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl w-full max-w-sm overflow-hidden shadow-2xl transition-all">
                {/* Header */}
                <div className="flex items-center justify-between px-4 py-3.5 border-b border-[var(--border)] bg-[var(--background)]/50">
                    <div className="flex items-center gap-2">
                        <div className="p-1.5 rounded-lg bg-amber-500/10 text-amber-500 border border-amber-500/20">
                            <Lock size={15} />
                        </div>
                        <h3 className="text-xs font-semibold text-[var(--text)] uppercase tracking-wider">
                            {title || "Transaction Password"}
                        </h3>
                    </div>
                    <button
                        type="button"
                        onClick={handleClose}
                        className="text-[var(--textSecondary)] hover:text-[var(--text)] p-1 rounded-lg hover:bg-[var(--background)] transition-all cursor-pointer"
                        aria-label="Close"
                    >
                        <X size={16} />
                    </button>
                </div>

                {/* Form */}
                <form onSubmit={handleSubmit} className="p-4 flex flex-col gap-4">
                    {subtitle && (
                        <p className="text-[11px] text-[var(--textSecondary)] leading-relaxed font-medium">
                            {subtitle}
                        </p>
                    )}

                    <div className="flex flex-col gap-1.5">
                        <label className="text-[10px] font-semibold text-[var(--textSecondary)] uppercase tracking-wider">
                            Transaction Password <span className="text-[var(--sell)]">*</span>
                        </label>
                        <input
                            type="password"
                            placeholder="••••••••"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            className="w-full h-10 px-3 bg-[var(--background)] border border-[var(--border)] rounded-xl text-xs text-[var(--text)] placeholder:[var(--textSecondary)]/40 outline-none focus:border-amber-500 transition-all font-semibold"
                            autoFocus
                            required
                        />
                    </div>

                    <div className="flex items-center justify-end gap-2 pt-1 border-t border-[var(--border)]">
                        <button
                            type="button"
                            onClick={handleClose}
                            className="h-9 px-4 rounded-xl border border-[var(--border)] text-xs font-semibold text-[var(--textSecondary)] hover:bg-[var(--background)] uppercase tracking-wider transition-all cursor-pointer"
                        >
                            Cancel
                        </button>
                        <button
                            type="submit"
                            className="h-9 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-600 active:bg-emerald-700 text-white text-xs font-semibold uppercase tracking-wider shadow-sm transition-all cursor-pointer"
                        >
                            Confirm & Submit
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}