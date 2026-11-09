import React from 'react';

/**
 * Small shared UI primitives for the professional look:
 * flat surfaces, thin borders, one brand colour, no gradients / glow / blur.
 */

const cx = (...c) => c.filter(Boolean).join(' ');

const BUTTON_VARIANTS = {
  primary: 'bg-brand-600 hover:bg-brand-700 text-white border border-brand-600 hover:border-brand-700',
  secondary: 'bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-200 dark:border-slate-600',
  ghost: 'bg-transparent hover:bg-slate-100 text-slate-600 border border-transparent dark:hover:bg-slate-800 dark:text-slate-300',
  danger: 'bg-white hover:bg-red-50 text-red-700 border border-red-200 dark:bg-slate-800 dark:hover:bg-red-950/40 dark:text-red-400 dark:border-red-900',
};

export function Button({ variant = 'secondary', size = 'md', className, icon: Icon, children, ...props }) {
  return (
    <button
      type="button"
      {...props}
      className={cx(
        'inline-flex items-center justify-center gap-1.5 rounded-md font-medium transition-colors cursor-pointer',
        'disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-1',
        size === 'sm' ? 'px-2.5 py-1 text-xs' : 'px-3.5 py-2 text-sm',
        BUTTON_VARIANTS[variant] || BUTTON_VARIANTS.secondary,
        className
      )}
    >
      {Icon && <Icon size={size === 'sm' ? 14 : 16} aria-hidden="true" />}
      {children}
    </button>
  );
}

export function Card({ className, children, ...props }) {
  return (
    <div {...props} className={cx('bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg', className)}>
      {children}
    </div>
  );
}

export function PageHeader({ title, subtitle, actions }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-xl font-semibold text-slate-900 dark:text-white">{title}</h1>
        {subtitle && <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</p>}
      </div>
      {actions && <div className="flex items-center gap-2 shrink-0">{actions}</div>}
    </div>
  );
}

const BADGE_TONES = {
  neutral: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  brand: 'bg-brand-50 text-brand-700 dark:bg-brand-950 dark:text-brand-300',
  green: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400',
  amber: 'bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-400',
  red: 'bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-400',
  blue: 'bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-400',
};

export function Badge({ tone = 'neutral', className, children }) {
  return (
    <span className={cx('inline-flex items-center rounded px-1.5 py-0.5 text-xs font-medium whitespace-nowrap', BADGE_TONES[tone] || BADGE_TONES.neutral, className)}>
      {children}
    </span>
  );
}

export const inputClass =
  'w-full px-3 py-2 text-sm rounded-md bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-brand-500 focus:ring-1 focus:ring-brand-500 disabled:bg-slate-50 disabled:text-slate-500 dark:disabled:bg-slate-900';

export function Field({ label, hint, children, className }) {
  return (
    <label className={cx('block', className)}>
      <span className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">{label}</span>
      {children}
      {hint && <span className="block text-xs text-slate-500 mt-1">{hint}</span>}
    </label>
  );
}

export function EmptyState({ icon: Icon, title, children }) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-12 px-4">
      {Icon && <Icon size={28} className="text-slate-400 mb-2" aria-hidden="true" />}
      <p className="text-sm font-medium text-slate-700 dark:text-slate-300">{title}</p>
      {children && <p className="text-sm text-slate-500 mt-1 max-w-sm">{children}</p>}
    </div>
  );
}
