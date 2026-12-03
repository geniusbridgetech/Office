import React, { useCallback, useEffect, useState } from 'react';
import { Monitor, Smartphone, Globe, Loader2, LogOut } from 'lucide-react';
import { api, Btn, Modal } from '../../Screen/Office/officeCommon';
import { useToast } from '../../context/ToastContext';

/** How long ago, in words. */
const ago = (iso) => {
  const t = iso ? new Date(iso).getTime() : NaN;
  if (Number.isNaN(t)) return '';
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 2) return 'Active now';
  if (m < 60) return `Active ${m} minutes ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `Active ${h} hour${h > 1 ? 's' : ''} ago`;
  const d = Math.round(h / 24);
  return `Active ${d} day${d > 1 ? 's' : ''} ago`;
};
const icon = (p) => (p === 'desktop' ? Monitor : p === 'phone' || p === 'phone-web' ? Smartphone : Globe);

/** Profile menu → Devices: every device signed in to your account; sign any of them out. */
export default function Devices({ onClose, onSignOutHere }) {
  const toast = useToast();
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(null);

  const load = useCallback(async () => {
    const r = await api('getMyDevices', {});
    if (r?.error !== 'False') { setErr(r?.message || 'Could not load your devices'); setData({ devices: [] }); return; }
    setErr(''); setData(r.data);
  }, []);
  useEffect(() => { load(); }, [load]);

  const signOut = async (d) => {
    if (d.current) { onClose(); onSignOutHere?.(); return; }
    if (!window.confirm(`Sign out of “${d.name}”? It will need to sign in again.`)) return;
    setBusy(d.id);
    const r = await api('signOutDevice', { id: d.id });
    setBusy(null);
    if (r?.error !== 'False') return toast.error?.(r?.message || 'Could not sign out');
    toast.success?.(r.message || 'Signed out');
    load();
  };
  const signOutOthers = async () => {
    if (!window.confirm('Sign out of every other device? Only this one stays signed in.')) return;
    setBusy('others');
    const r = await api('signOutOtherDevices', {});
    setBusy(null);
    if (r?.error !== 'False') return toast.error?.(r?.message || 'Could not sign out');
    if (r.data?.token) localStorage.setItem('token', r.data.token); // this device got its own sign-in
    toast.success?.(r.message || 'Signed out of all other devices');
    load();
  };

  const devices = data?.devices || [];
  const others = devices.filter((d) => !d.current).length + (data?.older_sign_ins ? 1 : 0);
  return (
    <Modal title="Devices" onClose={onClose} footer={<Btn onClick={onClose}>Done</Btn>}>
      <p className="text-[13px] text-slate-600 dark:text-slate-300 mb-3">
        Where your account is signed in. If you see a device you don’t know, sign it out and change your password.
      </p>
      {!data ? (
        <p className="text-[14px] text-slate-500 flex items-center gap-2"><Loader2 size={16} className="animate-spin" /> Loading…</p>
      ) : (
        <>
          <p className="text-[13px] font-bold text-slate-800 dark:text-slate-100 mb-1">
            {devices.length + (data.older_sign_ins ? 1 : 0)} device{devices.length + (data.older_sign_ins ? 1 : 0) === 1 ? '' : 's'} signed in
          </p>
          <ul className="divide-y divide-slate-200 dark:divide-slate-800">
            {devices.map((d) => {
              const I = icon(d.platform);
              return (
                <li key={d.id} className="py-2.5 flex items-center gap-3">
                  <span className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-white/10 flex items-center justify-center shrink-0"><I size={18} className="text-slate-600 dark:text-slate-300" aria-hidden="true" /></span>
                  <div className="flex-1 min-w-0">
                    <p className="text-[14px] font-bold text-slate-900 dark:text-white truncate">
                      {d.name} {d.current && <span className="ml-1 px-1.5 py-0.5 rounded bg-ok-50 text-ok-700 text-[11px] font-black align-middle">This device</span>}
                    </p>
                    <p className="text-[12px] text-slate-500 truncate">
                      {d.current ? 'Active now' : ago(d.last_active)}{d.ip ? ` · ${d.ip}` : ''}{d.signed_in ? ` · signed in ${new Date(d.signed_in).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}` : ''}
                    </p>
                  </div>
                  <Btn onClick={() => signOut(d)} disabled={busy === d.id}>{busy === d.id ? <Loader2 size={14} className="animate-spin" /> : <LogOut size={14} />} Sign out</Btn>
                </li>
              );
            })}
            {data.older_sign_ins && (
              <li className="py-2.5 flex items-center gap-3">
                <span className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-white/10 flex items-center justify-center shrink-0"><Globe size={18} className="text-slate-600 dark:text-slate-300" aria-hidden="true" /></span>
                <div className="flex-1 min-w-0">
                  <p className="text-[14px] font-bold text-slate-900 dark:text-white">Older sign-ins</p>
                  <p className="text-[12px] text-slate-500">Devices signed in before this list existed. “Sign out of all other devices” ends them.</p>
                </div>
              </li>
            )}
          </ul>
          {err && <p role="alert" className="mt-2 text-[13px] font-bold text-rose-600">{err}</p>}
          {others > 0 && (
            <Btn danger className="mt-3 w-full" onClick={signOutOthers} disabled={busy === 'others'}>
              {busy === 'others' ? 'Signing out…' : 'Sign out of all other devices'}
            </Btn>
          )}
        </>
      )}
    </Modal>
  );
}
