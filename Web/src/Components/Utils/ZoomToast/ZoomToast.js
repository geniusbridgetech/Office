import React, { useEffect, useState } from 'react';

/**
 * Desktop app: Ctrl/Cmd + / - / 0 make the whole app bigger or smaller (electron/main.cjs). This shows the new size
 * for a moment, like Chrome's zoom bubble.
 */
export default function ZoomToast() {
  const [percent, setPercent] = useState(null);
  useEffect(() => {
    if (!window.electronAPI?.onAppZoom) return undefined;
    let timer = null;
    const off = window.electronAPI.onAppZoom((p) => {
      setPercent(p);
      clearTimeout(timer);
      timer = setTimeout(() => setPercent(null), 1600);
    });
    return () => { clearTimeout(timer); if (typeof off === 'function') off(); };
  }, []);
  if (percent == null) return null;
  const mod = /Mac/i.test(navigator.platform) ? '⌘' : 'Ctrl';
  return (
    <div role="status" aria-live="polite"
      className="fixed top-10 right-4 z-[10000] px-3 py-2 rounded-lg bg-slate-900/90 text-white text-[13px] shadow-lg pointer-events-none">
      <b className="tabular-nums">{percent}%</b>
      <span className="ml-2 text-white/70">{mod} + / − to change, {mod} 0 to reset</span>
    </div>
  );
}
