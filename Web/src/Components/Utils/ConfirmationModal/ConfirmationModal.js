import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Loader2, X } from 'lucide-react';

export default function ConfirmationModal({
    isOpen,
    onClose,
    onConfirm,
    title = "Confirm Action",
    message = "Are you sure you want to proceed with this action?",
    confirmText = "Confirm",
    cancelText = "Cancel",
    variant = "danger", // 'danger' | 'warning' | 'info' | 'success'
    loading = false,
    icon: Icon = AlertTriangle,
    showDetails = null,
    detailsLabel = "Details",
    className = "",
}) {
    // All hooks must be called before any conditional returns
    // Handle escape key
    useEffect(() => {
        const handleEscape = (e) => {
            if (e.key === 'Escape' && !loading) {
                onClose();
            }
        };
        document.addEventListener('keydown', handleEscape);
        return () => document.removeEventListener('keydown', handleEscape);
    }, [onClose, loading]);

    // Prevent body scroll when modal is open
    useEffect(() => {
        if (isOpen) {
            document.body.style.overflow = 'hidden';
        } else {
            document.body.style.overflow = 'unset';
        }
        return () => {
            document.body.style.overflow = 'unset';
        };
    }, [isOpen]);

    // Variant configurations
    const variants = {
        danger: {
            iconBg: 'bg-red-500/10',
            iconColor: 'text-[var(--sell)]',
            buttonBg: 'bg-red-600 hover:bg-red-700 focus:ring-red-500 focus:ring-2 focus:ring-offset-2',
            borderColor: 'border-red-500/20',
            accentColor: 'bg-red-500',
            gradientAccent: 'from-red-500 to-orange-500',
            shadowColor: 'shadow-red-500/20',
        },
        warning: {
            iconBg: 'bg-amber-500/10',
            iconColor: 'text-amber-500',
            buttonBg: 'bg-amber-600 hover:bg-amber-700 focus:ring-amber-500 focus:ring-2 focus:ring-offset-2',
            borderColor: 'border-amber-500/20',
            accentColor: 'bg-amber-500',
            gradientAccent: 'from-amber-500 to-yellow-500',
            shadowColor: 'shadow-amber-500/20',
        },
        info: {
            iconBg: 'bg-blue-500/10',
            iconColor: 'text-blue-500',
            buttonBg: 'bg-blue-600 hover:bg-blue-700 focus:ring-blue-500 focus:ring-2 focus:ring-offset-2',
            borderColor: 'border-blue-500/20',
            accentColor: 'bg-blue-500',
            gradientAccent: 'from-blue-500 to-cyan-500',
            shadowColor: 'shadow-blue-500/20',
        },
        success: {
            iconBg: 'bg-green-500/10',
            iconColor: 'text-[var(--buy)]',
            buttonBg: 'bg-green-600 hover:bg-green-700 focus:ring-green-500 focus:ring-2 focus:ring-offset-2',
            borderColor: 'border-green-500/20',
            accentColor: 'bg-green-500',
            gradientAccent: 'from-green-500 to-emerald-500',
            shadowColor: 'shadow-green-500/20',
        },
    };

    const currentVariant = variants[variant] || variants.danger;

    // Handle backdrop click to close
    const handleBackdropClick = (e) => {
        if (e.target === e.currentTarget && !loading) {
            onClose();
        }
    };

    // Conditional return AFTER all hooks are called
    if (!isOpen) return null;

    return createPortal(
        <div
            className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/65 backdrop-blur-xs p-4 animate-in fade-in duration-150"
            onClick={handleBackdropClick}
        >
            <div
                className={`relative w-full max-w-md bg-[var(--card)] rounded-2xl shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200 ${currentVariant.shadowColor} ${className}`}
                onClick={(e) => e.stopPropagation()}
            >
                {/* Top accent bar - gradient */}
                <div className={`h-1 w-full bg-gradient-to-r ${currentVariant.gradientAccent}`} />

                <div className="p-6">
                    {/* Close button (X) */}
                    {!loading && (
                        <button
                            onClick={onClose}
                            className="absolute top-4 right-4 p-1.5 rounded-lg hover:bg-[var(--background)] text-[var(--textSecondary)] hover:text-[var(--text)] transition-colors cursor-pointer z-10"
                        >
                            <X size={18} />
                        </button>
                    )}

                    {/* Icon */}
                    <div className="flex items-center justify-center mb-4 mt-2">
                        <div className={`w-14 h-14 rounded-full ${currentVariant.iconBg} flex items-center justify-center`}>
                            <Icon className={`w-8 h-8 ${currentVariant.iconColor}`} />
                        </div>
                    </div>

                    {/* Title */}
                    <h3 className="text-lg font-semibold text-[var(--text)] text-center mb-2">
                        {title}
                    </h3>

                    {/* Message */}
                    <p className="text-sm text-[var(--textSecondary)] text-center mb-4">
                        {message}
                    </p>

                    {/* Details */}
                    {showDetails && (
                        <div className="mb-4 p-3 bg-[var(--background)] rounded-lg border border-[var(--border)]">
                            <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--textSecondary)] mb-1">
                                {detailsLabel}
                            </div>
                            <div className="text-sm font-medium text-[var(--text)] break-words">
                                {showDetails}
                            </div>
                        </div>
                    )}

                    {/* Action Buttons */}
                    <div className="flex gap-3 mt-2">
                        <button
                            onClick={onClose}
                            disabled={loading}
                            className="flex-1 px-4 py-2.5 bg-[var(--background)] hover:bg-[var(--border)]/20 text-[var(--text)] font-semibold rounded-xl text-sm transition-all cursor-pointer border border-[var(--border)] disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                            {cancelText}
                        </button>
                        <button
                            onClick={onConfirm}
                            disabled={loading}
                            className={`flex-1 px-4 py-2.5 text-white font-semibold rounded-xl text-sm transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 ${currentVariant.buttonBg}`}
                        >
                            {loading ? (
                                <>
                                    <Loader2 size={16} className="animate-spin" />
                                    Processing...
                                </>
                            ) : (
                                confirmText
                            )}
                        </button>
                    </div>
                </div>
            </div>
        </div>,
        document.body
    );
}