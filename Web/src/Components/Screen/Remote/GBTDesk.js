import React, { useContext, useEffect, useMemo, useState, useCallback } from 'react';
import { MonitorSmartphone, RefreshCw, Monitor, Circle, Settings2, ScreenShare, ShieldCheck, Copy, Check, Keyboard, CheckCircle2, XCircle, ExternalLink, RotateCw } from 'lucide-react';
import PageHero, { heroIconBtn, softCard } from '../../Utils/PageHero';
import SocketContext from '../../context/SocketContext';
import { useToast } from '../../context/ToastContext';
import { api } from '../Office/officeCommon';
import { useRemote } from '../../Remote/RemoteProvider';
import { isDesktopApp } from '../../Utils/platform';

const electronAPI = () => (typeof window !== 'undefined' ? window.electronAPI : null);

const ROLE = { 1: 'Admin', 2: 'HR', 3: 'Manager', 4: 'Staff', 5: 'Candidate', 6: 'Calling' };
const AV_TONE = { 1: 'bg-brand-100 text-brand-700 dark:bg-brand-900/50 dark:text-brand-200', 2: 'bg-sky-100 text-sky-700 dark:bg-sky-950/50 dark:text-sky-200', 3: 'bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-200', 4: 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-200' };
const initials = (n) => (n || '?').trim().split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
const fmtId = (c) => String(c || '').replace(/\D/g, '').replace(/(\d{3})(\d{3})(\d{0,3})/, (m, a, b, d) => (d ? `${a} ${b} ${d}` : `${a} ${b}`)) || '— — —';
const idleText = (d) => {
  if (d.active) return 'Active now';
  const s = d.idle_seconds || 0;
  if (s < 60) return 'Idle a moment';
  const m = Math.floor(s / 60);
  if (m < 60) return `Idle ${m} min`;
  const h = Math.floor(m / 60);
  return `Idle ${h}h ${m % 60}m`;
};

export default function GBTDesk() {
  const socket = useContext(SocketContext);
  const toast = useToast();
  const { startRemote, startRemoteByCode, myCode, myId } = useRemote();
  const [devices, setDevices] = useState([]);
  const [allowed, setAllowed] = useState(false); // may this person connect out (Admin, or Manager when allowed)
  const [isAdmin, setIsAdmin] = useState(false);
  const [allowManagers, setAllowManagers] = useState(false);
  const [savingSetting, setSavingSetting] = useState(false);
  const [checked, setChecked] = useState(false);
  const [codeInput, setCodeInput] = useState('');
  const [copied, setCopied] = useState(false);
  const desktop = isDesktopApp();
  const [perm, setPerm] = useState(null); // { screen, platform } — can this PC share its screen

  const checkPerm = useCallback(async () => {
    if (!desktop || !electronAPI()?.remote?.permissions) return;
    try { setPerm(await electronAPI().remote.permissions()); } catch (e) { /* ignore */ }
  }, [desktop]);

  useEffect(() => {
    if (!desktop) return undefined;
    checkPerm();
    const onFocus = () => checkPerm(); // re-check when the person comes back from System Settings
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [desktop, checkPerm]);

  const openScreenSettings = async () => {
    try { await electronAPI()?.remote?.openScreenSettings?.(); } catch (e) { /* ignore */ }
    setTimeout(checkPerm, 1500);
  };

  const isMac = perm?.platform === 'darwin';
  const screenOk = !!perm && (perm.platform !== 'darwin' || perm.screen === 'granted');

  const refresh = useCallback((tries = 0) => {
    if (!socket) return;
    socket.emit('remote_watch', {}, (r) => {
      if (!r?.ok) {
        if (tries < 5) { setTimeout(() => refresh(tries + 1), 1200); return; }
        setChecked(true); setAllowed(false); // staff: ID-only view, no error
        return;
      }
      setChecked(true); setAllowed(true);
      setDevices(r.devices || []);
      setIsAdmin(!!r.i_am_admin);
      setAllowManagers(!!r.can_control_managers);
    });
  }, [socket]);

  useEffect(() => {
    if (!socket) return undefined;
    refresh();
    const onConnect = () => refresh();
    socket.on('connect', onConnect);
    const onList = (d) => setDevices(d.devices || []);
    const onGone = ({ user_id }) => setDevices((list) => list.filter((x) => x.id !== user_id));
    const onActivity = (u) => setDevices((list) => list.map((x) => (x.id === u.user_id ? { ...x, idle_seconds: u.idle_seconds, active: u.active, last_activity_at: u.last_activity_at } : x)));
    socket.on('remote_devices', onList);
    socket.on('remote_device_gone', onGone);
    socket.on('remote_activity_update', onActivity);
    return () => { socket.emit('remote_unwatch'); socket.off('connect', onConnect); socket.off('remote_devices', onList); socket.off('remote_device_gone', onGone); socket.off('remote_activity_update', onActivity); };
  }, [socket, refresh]);

  const copyId = () => {
    const raw = String(myCode || '').replace(/\D/g, '');
    if (!raw) return;
    try { navigator.clipboard.writeText(raw); } catch (e) { /* ignore */ }
    setCopied(true); setTimeout(() => setCopied(false), 1500);
  };

  const saveManagers = async (on) => {
    setSavingSetting(true); setAllowManagers(on);
    const r = await api('saveRemoteSettings', { allow_managers: on });
    setSavingSetting(false);
    if (r?.error === 'True') { setAllowManagers(!on); toast.error(r.message || 'Could not save'); }
  };

  const list = useMemo(() => devices.filter((d) => d.id !== myId).sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name)), [devices, myId]);
  const online = list.length;
  const active = list.filter((d) => d.active).length;
  const canConnect = (d) => d.can_control && d.id !== myId && (isAdmin || d.type === 4);

  const tiles = [
    { label: 'PCs online', value: online, tone: 'text-brand-700 dark:text-brand-300' },
    { label: 'Active now', value: active, tone: 'text-emerald-600 dark:text-emerald-400' },
    { label: 'Away', value: online - active, tone: 'text-slate-500 dark:text-slate-400' },
  ];

  return (
    <div className="p-4 sm:p-6 max-w-6xl mx-auto">
      <PageHero
        icon={MonitorSmartphone}
        eyebrow="GBTDesk"
        title="Remote connect"
        text="Connect to any office PC by its ID and help live — like AnyDesk. The person always sees a banner while you are connected."
        actions={allowed ? <button className={heroIconBtn} onClick={() => refresh()} title="Refresh"><RefreshCw size={18} /></button> : null}
      >
        {isAdmin && (
          <div className="grid grid-cols-3 gap-3 mt-4">
            {tiles.map((t) => (
              <div key={t.label} className="rounded-xl bg-white/10 px-4 py-3">
                <div className={`text-2xl font-black ${t.tone}`}>{t.value}</div>
                <div className="text-[12px] text-white/70 font-semibold">{t.label}</div>
              </div>
            ))}
          </div>
        )}
      </PageHero>

      {/* Your own GBTDesk ID — everyone sees this, like AnyDesk's "This Desk" */}
      <div className={`${softCard} p-5 mt-5 flex flex-wrap items-center gap-4`}>
        <div className="w-12 h-12 rounded-2xl bg-brand-600 text-white flex items-center justify-center shrink-0"><MonitorSmartphone size={24} /></div>
        <div className="min-w-0">
          <div className="text-[12px] font-bold uppercase tracking-wide text-slate-400">Your GBTDesk ID</div>
          <div className="text-2xl sm:text-3xl font-black text-slate-800 dark:text-slate-100 tabular-nums tracking-wide">{fmtId(myCode)}</div>
        </div>
        <button onClick={copyId} disabled={!myCode} className="ml-auto inline-flex items-center gap-1.5 rounded-xl bg-slate-100 dark:bg-white/10 hover:bg-slate-200 dark:hover:bg-white/20 text-slate-700 dark:text-slate-200 text-[13px] font-bold px-3.5 py-2 disabled:opacity-50">
          {copied ? <Check size={15} className="text-emerald-600" /> : <Copy size={15} />} {copied ? 'Copied' : 'Copy ID'}
        </button>
      </div>

      {/* Screen-sharing permission — only matters in the desktop app. Green tick when allowed, red + steps when not. */}
      {desktop && (
        <div className={`${softCard} p-5 mt-4`}>
          <div className="flex items-center gap-3">
            {screenOk
              ? <CheckCircle2 size={24} className="text-emerald-500 shrink-0" />
              : <XCircle size={24} className="text-rose-500 shrink-0" />}
            <div className="min-w-0 flex-1">
              <div className="text-sm font-bold text-slate-800 dark:text-slate-100">
                {screenOk ? 'Screen sharing is allowed' : 'Screen sharing needs your permission'}
              </div>
              <div className="text-[12px] text-slate-500 dark:text-slate-400">
                {screenOk
                  ? 'An admin can see this PC when they connect.'
                  : 'Your Mac is blocking screen sharing until you allow GBT Office.'}
              </div>
            </div>
            <button onClick={checkPerm} className="inline-flex items-center gap-1.5 rounded-xl bg-slate-100 dark:bg-white/10 hover:bg-slate-200 dark:hover:bg-white/20 text-slate-700 dark:text-slate-200 text-[12px] font-bold px-3 py-1.5 shrink-0">
              <RotateCw size={13} /> Check again
            </button>
          </div>

          {!screenOk && isMac && (
            <div className="mt-4 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-100 dark:border-rose-900/40 p-4">
              <ol className="text-[13px] text-slate-700 dark:text-slate-200 space-y-1.5 list-decimal pl-4">
                <li>Press <b>Open settings</b> below.</li>
                <li>Under <b>Screen Recording</b>, turn <b>on</b> “GBT Office”.</li>
                <li>Already on? After an update macOS treats it as a new app: select “GBT Office”, press <b>–</b> to remove it, then press <b>+</b> and add it again from Applications.</li>
                <li><b>Quit GBT Office fully, then open it again.</b></li>
                <li>Come back here and press <b>Check again</b> — the mark turns green.</li>
              </ol>
              <button onClick={openScreenSettings} className="mt-3 inline-flex items-center gap-2 rounded-xl bg-brand-600 hover:bg-brand-500 text-white text-[13px] font-bold px-4 py-2">
                <ExternalLink size={15} /> Open settings
              </button>
            </div>
          )}
        </div>
      )}

      {allowed ? (
        <>
          {/* Connect by ID (AnyDesk-style) */}
          <div className={`${softCard} p-5 mt-4`}>
            <div className="text-sm font-bold text-slate-800 dark:text-slate-100 mb-2 flex items-center gap-2"><Keyboard size={16} className="text-brand-500" /> Connect to a PC by ID</div>
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); startRemoteByCode(codeInput); }}>
              <input
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value)}
                inputMode="numeric"
                placeholder="Enter GBTDesk ID (e.g. 123 456 789)"
                className="flex-1 h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#15141c] px-4 text-[15px] tabular-nums text-slate-800 dark:text-slate-100 outline-none focus:border-brand-500"
              />
              <button type="submit" className="h-11 px-5 rounded-xl bg-brand-600 hover:bg-brand-500 text-white text-[14px] font-bold inline-flex items-center gap-2 shrink-0"><ScreenShare size={16} /> Connect</button>
            </form>
          </div>

          {isAdmin && (
            <div className={`${softCard} p-4 mt-4 flex items-center gap-3`}>
              <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-200 flex items-center justify-center shrink-0"><Settings2 size={18} /></div>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-bold text-slate-800 dark:text-slate-100">Let Managers connect too</div>
                <div className="text-[12px] text-slate-500 dark:text-slate-400">When on, Managers can connect to staff PCs. Admins can always connect to any PC.</div>
              </div>
              <button onClick={() => saveManagers(!allowManagers)} disabled={savingSetting} className={`relative w-12 h-7 rounded-full transition-colors shrink-0 ${allowManagers ? 'bg-brand-600' : 'bg-slate-300 dark:bg-slate-600'}`} aria-pressed={allowManagers}>
                <span className={`absolute top-0.5 left-0.5 w-6 h-6 rounded-full bg-white shadow transition-transform ${allowManagers ? 'translate-x-5' : ''}`} />
              </button>
            </div>
          )}

          {/* Address book — the office PCs that are online */}
          <div className="mt-4 mb-2 text-[12px] font-bold uppercase tracking-wide text-slate-400 px-1">Office PCs online</div>
          {list.length === 0 ? (
            <div className={`${softCard} p-10 text-center`}>
              <Monitor size={32} className="mx-auto text-slate-300 dark:text-slate-600" />
              <div className="mt-3 text-sm font-semibold text-slate-600 dark:text-slate-300">No office PCs are online</div>
              <div className="text-[12px] text-slate-400 mt-1">A PC shows here when the person is signed in to the desktop app.</div>
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {list.map((d) => (
                <div key={d.id} className={`${softCard} p-4 flex items-center gap-3`}>
                  <div className={`relative w-11 h-11 rounded-full flex items-center justify-center font-black text-sm shrink-0 ${AV_TONE[d.type] || AV_TONE[4]}`}>
                    {initials(d.name)}
                    {/* Admins see active/idle (green/grey). Everyone else sees only a plain "online" dot — no activity tracking. */}
                    <Circle size={11} className={`absolute -bottom-0.5 -right-0.5 rounded-full ${isAdmin ? (d.active ? 'fill-emerald-500 text-emerald-500' : 'fill-slate-400 text-slate-400') : 'fill-brand-500 text-brand-500'}`} strokeWidth={0} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-bold text-slate-800 dark:text-slate-100 truncate">{d.name}</div>
                    <div className="text-[12px] text-slate-500 dark:text-slate-400 truncate">
                      {ROLE[d.type] || 'Staff'} · <span className="tabular-nums">{fmtId(d.code)}</span>
                      {isAdmin && <> · <span className={d.active ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : ''}>{idleText(d)}</span></>}
                    </div>
                  </div>
                  <button onClick={() => startRemote(d)} disabled={!canConnect(d)} title={d.can_control ? 'Open a live view of this PC' : 'This device cannot be controlled'}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-brand-600 hover:bg-brand-500 text-white text-[13px] font-bold px-3.5 py-2 shrink-0 disabled:opacity-40 disabled:cursor-not-allowed">
                    <ScreenShare size={15} /> Connect
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="mt-5 flex items-start gap-2 text-[12px] text-slate-400 px-1">
            <ShieldCheck size={15} className="shrink-0 mt-0.5" />
            <span>Every connection is recorded (who connected to which PC and when). The person always sees an &ldquo;Admin is connected&rdquo; banner while you are connected.</span>
          </div>
        </>
      ) : (
        checked && (
          <div className={`${softCard} p-6 mt-4 flex items-start gap-3`}>
            <ShieldCheck size={20} className="text-brand-500 shrink-0 mt-0.5" />
            <div>
              <div className="text-sm font-bold text-slate-800 dark:text-slate-100">Need help on your PC?</div>
              <div className="text-[13px] text-slate-500 dark:text-slate-400 mt-1">Give your GBTDesk ID above to your admin. They can connect to your PC to help, and you will see a banner the whole time they are connected.</div>
            </div>
          </div>
        )
      )}
    </div>
  );
}
