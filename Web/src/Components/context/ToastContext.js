// Components/context/ToastContext.js
import React, { createContext, useCallback, useContext, useRef, useState } from "react";
import { CheckCircle2, XCircle, AlertTriangle, Info, Loader2, X } from "lucide-react";

/* ─────────────────────────── Context ─────────────────────────── */
const ToastContext = createContext(null);

/* ─────────────────────────── Config ───────────────────────────── */
const TOAST_CONFIG = {
  success: {
    icon: CheckCircle2,
    title: "Success",
    accentBorder: "border-emerald-500/30 dark:border-emerald-500/40",
    bgClass: "bg-white/95 dark:bg-slate-900/95 text-slate-900 dark:text-white",
    iconBg: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
    barBg: "bg-emerald-500",
  },
  error: {
    icon: XCircle,
    title: "Error",
    accentBorder: "border-rose-500/30 dark:border-rose-500/40",
    bgClass: "bg-white/95 dark:bg-slate-900/95 text-slate-900 dark:text-white",
    iconBg: "bg-rose-500/15 text-rose-600 dark:text-rose-400",
    barBg: "bg-rose-500",
  },
  warning: {
    icon: AlertTriangle,
    title: "Warning",
    accentBorder: "border-amber-500/30 dark:border-amber-500/40",
    bgClass: "bg-white/95 dark:bg-slate-900/95 text-slate-900 dark:text-white",
    iconBg: "bg-amber-500/15 text-amber-600 dark:text-amber-400",
    barBg: "bg-amber-500",
  },
  info: {
    icon: Info,
    title: "Notice",
    accentBorder: "border-indigo-500/30 dark:border-indigo-500/40",
    bgClass: "bg-white/95 dark:bg-slate-900/95 text-slate-900 dark:text-white",
    iconBg: "bg-indigo-500/15 text-indigo-600 dark:text-indigo-400",
    barBg: "bg-indigo-500",
  },
  loading: {
    icon: Loader2,
    title: "Processing",
    accentBorder: "border-purple-500/30 dark:border-purple-500/40",
    bgClass: "bg-white/95 dark:bg-slate-900/95 text-slate-900 dark:text-white",
    iconBg: "bg-purple-500/15 text-purple-600 dark:text-purple-400",
    barBg: "bg-purple-500",
  }
};

/* ─────────────────────────── Single Toast Component ─────────────────────── */
function ToastItem({ id, message, type = "info", onDismiss, duration }) {
  const config = TOAST_CONFIG[type] ?? TOAST_CONFIG.info;
  const IconComponent = config.icon;

  return (
    <div
      role="alert"
      className={`relative overflow-hidden rounded-2xl border shadow-xl backdrop-blur-xl transition-all duration-200 pointer-events-auto select-none min-w-[280px] max-w-sm animate-in slide-in-from-top-2 fade-in ${config.accentBorder} ${config.bgClass}`}
    >
      <div className="p-3 flex items-start gap-3">
        <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${config.iconBg}`}>
          <IconComponent size={18} className={type === "loading" ? "animate-spin" : ""} />
        </div>

        <div className="flex-1 min-w-0 pr-1">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
            {config.title}
          </div>
          <div className="text-xs font-semibold leading-snug mt-0.5 break-words">
            {message}
          </div>
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onDismiss(id);
          }}
          className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors cursor-pointer shrink-0"
          aria-label="Dismiss"
        >
          <X size={14} />
        </button>
      </div>

      {duration !== Infinity && (
        <div className="h-0.5 w-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
          <div
            className={`h-full ${config.barBg}`}
            style={{
              animation: `shrinkWidth ${duration}ms linear forwards`,
            }}
          />
        </div>
      )}
    </div>
  );
}

/* ─────────────────────────── Toast Provider ─────────────────────────── */
let _id = 0;

export function ToastProvider({ children, position = "top-right", maxToasts = 5 }) {
  const [toasts, setToasts] = useState([]);
  const timers = useRef({});

  const dismiss = useCallback((id) => {
    clearTimeout(timers.current[id]);
    delete timers.current[id];
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const show = useCallback(
    (message, { type = "info", duration = 4000 } = {}) => {
      const id = ++_id;
      setToasts((prev) => {
        const next = [{ id, message, type, duration }, ...prev];
        return next.slice(0, maxToasts);
      });
      if (duration !== Infinity) {
        timers.current[id] = setTimeout(() => dismiss(id), duration);
      }
      return id;
    },
    [dismiss, maxToasts]
  );

  // Convenience helpers
  const toast = useCallback(
    (msg, opts) => show(msg, { type: "info", ...opts }),
    [show]
  );
  toast.show = (msg, type = "info", opts = {}) =>
    show(msg, { type: typeof type === "string" ? type : "info", duration: 4000, ...opts });
  toast.success = (msg, opts) => show(msg, { type: "success", duration: 4000, ...opts });
  toast.error = (msg, opts) => show(msg, { type: "error", duration: 5000, ...opts });
  toast.warning = (msg, opts) => show(msg, { type: "warning", duration: 4500, ...opts });
  toast.info = (msg, opts) => show(msg, { type: "info", duration: 4000, ...opts });
  toast.loading = (msg, opts) => show(msg, { type: "loading", duration: Infinity, ...opts });
  toast.dismiss = dismiss;

  const isTop = position.startsWith("top");
  const isRight = position.endsWith("right");
  const isLeft = position.endsWith("left");

  const posClass = `fixed z-[999999] flex flex-col gap-2 pointer-events-none max-w-md w-full px-3 sm:px-0 ${
    isRight ? "right-0 sm:right-4 items-center sm:items-end" : isLeft ? "left-0 sm:left-4 items-center sm:items-start" : "left-1/2 -translate-x-1/2 items-center"
  }`;

  const containerStyle = {
    top: isTop ? "calc(env(safe-area-inset-top, 0px) + 12px)" : undefined,
    bottom: !isTop ? "calc(env(safe-area-inset-bottom, 0px) + 12px)" : undefined,
  };

  return (
    <ToastContext.Provider value={toast}>
      {children}
      <div
        className={posClass}
        style={containerStyle}
        aria-live="polite"
        aria-atomic="false"
      >
        {toasts.map((t) => (
          <ToastItem key={t.id} {...t} onDismiss={dismiss} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

/* ─────────────────────────── Hook ─────────────────────────── */
export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used inside <ToastProvider>");
  return ctx;
}


