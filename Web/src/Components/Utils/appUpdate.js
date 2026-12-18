import { useEffect, useState } from 'react';

/**
 * Desktop app updates: a new version downloads by itself in the background. This tells a page whether one is
 * downloading or ready, so people who never close the app can restart into it (profile menu).
 * { enabled, current, status: 'idle' | 'checking' | 'downloading' | 'ready' | 'up-to-date' | 'error', version, percent }
 * Off the desktop app (website, phones) it stays { enabled: false }.
 */
export function useAppUpdate() {
  const api = typeof window !== 'undefined' ? window.electronAPI : null;
  const [s, setS] = useState({ enabled: false, status: 'idle' });
  useEffect(() => {
    if (!api?.getUpdateState) return undefined;
    let alive = true;
    api.getUpdateState().then((r) => { if (alive && r) setS(r); }).catch(() => { });
    const off = api.onUpdateStatus?.((d) => setS((cur) => ({ ...cur, ...d, version: d.version || cur.version })));
    return () => { alive = false; if (typeof off === 'function') off(); };
  }, [api]);
  const check = async () => {
    setS((cur) => ({ ...cur, status: 'checking' }));
    const r = await api?.checkForUpdates?.().catch(() => null);
    // no update: "update-not-available" arrives as "up-to-date"; a failed check says so here
    if (!r || r.error) setS((cur) => ({ ...cur, status: 'error' }));
    else if (r.version && r.version === s.current) setS((cur) => ({ ...cur, status: 'up-to-date' }));
  };
  const restart = () => api?.restartToUpdate?.();
  return { ...s, check, restart };
}
