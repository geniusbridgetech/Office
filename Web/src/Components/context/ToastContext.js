// Components/context/ToastContext.js
import React, { createContext, useCallback, useContext, useRef, useState } from "react";
import { CheckCircle2, XCircle, AlertTriangle, Info, Loader2, X } from "lucide-react";

/* ─────────────────────────── Context ─────────────────────────── */
const ToastContext = createContext(null);

/* ─────────────────────────── Config ───────────────────────────── */
// One compact dark "snackbar" look for every variant; only the status colour changes.
const TOAST_CONFIG = {
  success: { icon: CheckCircle2, label: "Success", tint: "text-emerald-400", dot: "bg-emerald-400" },
  error: { icon: XCircle, label: "Error", tint: "text-rose-400", dot: "bg-rose-400" },
  warning: { icon: AlertTriangle, label: "Warning", tint: "text-amber-300", dot: "bg-amber-300" },
  info: { icon: Info, label: "Notice", tint: "text-sky-300", dot: "bg-sky-300" },
  loading: { icon: Loader2, label: "Working", tint: "text-brand-300", dot: "bg-brand-300" },
};

/* ─────────────────────────── Single Toast Component ─────────────────────── */
function ToastItem({ id, message, type = "info", onDismiss, duration }) {
  const config = TOAST_CONFIG[type] ?? TOAST_CONFIG.info;
  const IconComponent = config.icon;
  const urgent = type === "error" || type === "warning";

  return (
    <div
      role={urgent ? "alert" : "status"}
      className="gbt-anim relative overflow-hidden pointer-events-auto select-none w-full sm:w-auto sm:min-w-[300px] sm:max-w-[380px] rounded-xl bg-neutral-900/95 dark:bg-neutral-800/95 text-white shadow-[0_12px_32px_-8px_rgba(0,0,0,0.45)] ring-1 ring-black/10 dark:ring-white/10 backdrop-blur"
      style={{ animation: "gbtToastIn 180ms cubic-bezier(0.2, 0.8, 0.2, 1)" }}
    >
      <div className="flex items-center gap-3 pl-3.5 pr-1.5 py-2.5">
        <IconComponent
          size={18}
          strokeWidth={2.25}
          aria-hidden="true"
          className={`shrink-0 ${config.tint} ${type === "loading" ? "animate-spin" : ""}`}
        />
        <p className="flex-1 min-w-0 text-[13.5px] font-medium leading-snug break-words">
          <span className="sr-only">{config.label}: </span>
          {message}
        </p>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onDismiss(id);
          }}
          className="shrink-0 w-7 h-7 rounded-lg flex items-center justify-center text-white/50 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          aria-label="Dismiss"
        >
          <X size={15} />
        </button>
      </div>

      {duration !== Infinity && (
        <div className="absolute inset-x-0 bottom-0 h-[2px] bg-white/5">
          <div
            className={`h-full ${config.dot} opacity-70`}
            style={{ animation: `shrinkWidth ${duration}ms linear forwards` }}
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


