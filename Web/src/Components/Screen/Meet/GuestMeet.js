import React, { useEffect, useState } from 'react';
import { Routes, Route, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Video, Loader2, ArrowRight, Users, LogOut, ShieldCheck } from 'lucide-react';
import Backend from '../../Backend/Backend';
import { useToast } from '../../context/ToastContext';
import CallProvider from '../../Calls/CallProvider';
import Meet from './Meet';

/**
 * Meetings for people without an account ("guests").
 *   GuestJoin   signed-out visitor opens a meeting link → types their name → gets a pass for that one meeting
 *   GuestShell  what a guest sees once they have the pass: only the meeting (no menus, no other pages)
 */
const shell = 'min-h-screen h-screen overflow-y-auto bg-[#f7f4f8] dark:bg-[#121015] text-slate-900 dark:text-white font-sans flex flex-col';
const Header = ({ right }) => (
  <header className="flex items-center gap-2.5 px-5 sm:px-10 h-16 shrink-0">
    <img src="logo.png" alt="" className="w-9 h-9 rounded-xl bg-white p-1 shadow-sm object-contain" />
    <span className="text-[19px] font-black tracking-tight flex-1">GBT Office <span className="font-normal text-slate-500 text-[15px]">Meet</span></span>
    {right}
  </header>
);

export function clearGuest() {
  ['token', 'id', 'username', 'name', 'userdata', 'userType', 'user_type', 'accountKind', 'guestCode', 'workspaceId', 'workspaceName'].forEach((k) => localStorage.removeItem(k));
  localStorage.setItem('IsLoggedIn', '0');
}

export function GuestJoin() {
  const { code } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const w = params.get('w') || '1';
  const [info, setInfo] = useState(null);
  const [error, setError] = useState('');
  const [name, setName] = useState(() => localStorage.getItem('guestName') || '');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      const b = await new Backend().init();
      const r = await b.call('guestMeetingInfo', { code, w });
      if (!alive) return;
      if (r?.error === 'False') { setInfo(r.data); setError(''); } else setError(r?.message || 'Meeting not found. Check the link.');
    };
    load();
    const t = setInterval(load, 8000); // shows "started" as soon as the host joins
    return () => { alive = false; clearInterval(t); };
  }, [code, w]);

  const join = async (e) => {
    e.preventDefault();
    if (name.trim().length < 2) { toast.error('Enter your name'); return; }
    setBusy(true);
    const b = await new Backend().init();
    const r = await b.call('guestJoin', { code, w, name: name.trim() });
    setBusy(false);
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not join'); return; }
    const d = r.data;
    const store = {
      token: d.token, id: d.id, username: 'GUEST', name: d.name, userType: 9, user_type: 9, IsLoggedIn: '1', sound: 'true',
      userdata: JSON.stringify({ id: d.id, name: d.name, type: 9 }), accountKind: 'guest', guestCode: d.code,
      workspaceId: d.workspace.id, workspaceName: d.workspace.name, guestName: name.trim(),
    };
    Object.entries(store).forEach(([k, v]) => localStorage.setItem(k, String(v)));
    window.location.hash = `#/Meet/${d.code}`;
    window.location.reload(); // start clean: connect as the guest
  };

  return (
    <div className={shell}>
      <Header right={<button type="button" onClick={() => navigate('/')} className="text-[14px] font-bold text-brand-700 dark:text-brand-200 hover:underline cursor-pointer">Sign in instead</button>} />
      <main className="flex-1 flex items-center justify-center px-4 py-6">
        <div className="w-full max-w-[440px] rounded-[28px] bg-white dark:bg-[#1c1a20] border border-black/[0.06] dark:border-white/10 shadow-[0_24px_70px_-24px_rgba(60, 38, 126,0.35)] p-7 sm:p-9 text-center">
          <span className="mx-auto w-14 h-14 rounded-2xl bg-brand-50 dark:bg-brand-950/60 text-brand-700 dark:text-brand-200 flex items-center justify-center"><Video size={26} /></span>
          {error ? (
            <>
              <h1 className="mt-4 text-[26px] font-black">We can’t find this meeting</h1>
              <p className="mt-2 text-[15px] text-slate-600 dark:text-slate-400">{error} Ask the person who invited you to send the link again.</p>
            </>
          ) : !info ? (
            <p className="mt-6 flex items-center justify-center gap-2 text-slate-500"><Loader2 size={18} className="animate-spin" /> Opening the meeting…</p>
          ) : (
            <>
              <p className="mt-4 text-[13px] font-bold uppercase tracking-wider text-slate-400">You’re invited to</p>
              <h1 className="mt-1 text-[28px] leading-tight font-black break-words">{info.title}</h1>
              <p className="mt-1 text-[15px] text-slate-600 dark:text-slate-400">Hosted by {info.host_name}{info.workspace_name ? ` · ${info.workspace_name}` : ''}</p>
              <p className={`mt-3 inline-flex items-center gap-1.5 text-[13px] font-bold px-3 py-1 rounded-full ${info.started ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400' : 'bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300'}`}>
                <Users size={14} /> {info.started ? `${info.people} ${info.people === 1 ? 'person is' : 'people are'} in the meeting` : 'Waiting for the host to start'}
              </p>
              <form onSubmit={join} className="mt-6 text-left">
                <label htmlFor="guest-name" className="block text-[14px] font-bold mb-1.5">Your name</label>
                <input id="guest-name" autoFocus value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="e.g. Maria Lopez" autoComplete="name"
                  className="w-full h-12 px-3.5 rounded-xl bg-white dark:bg-white/[0.04] text-[16px] border border-slate-300 dark:border-white/15 focus:outline-none focus:border-brand-500 focus:ring-4 focus:ring-brand-500/15" />
                <button type="submit" disabled={busy}
                  className="mt-4 w-full h-12 rounded-xl font-bold text-[15px] text-white bg-gradient-to-r from-brand-700 to-aub-side hover:from-brand-800 disabled:opacity-60 flex items-center justify-center gap-2 cursor-pointer">
                  {busy ? <Loader2 size={18} className="animate-spin" /> : <>Continue as a guest <ArrowRight size={16} /></>}
                </button>
              </form>
              <p className="mt-4 text-[12px] text-slate-500 flex items-start gap-1.5 text-left"><ShieldCheck size={14} className="shrink-0 mt-0.5" /> No account needed. As a guest you can only join this meeting; next you’ll check your camera and microphone.</p>
            </>
          )}
        </div>
      </main>
    </div>
  );
}

function GuestLeft() {
  const code = localStorage.getItem('guestCode');
  const navigate = useNavigate();
  const leave = () => { clearGuest(); window.location.hash = '#/'; window.location.reload(); };
  return (
    <div className="flex-1 flex items-center justify-center px-4">
      <div className="w-full max-w-[420px] rounded-[28px] bg-white dark:bg-[#1c1a20] border border-black/[0.06] dark:border-white/10 shadow-sm p-8 text-center">
        <h1 className="text-[26px] font-black">You’re out of the meeting</h1>
        <p className="mt-2 text-[15px] text-slate-600 dark:text-slate-400">You can go back in while it’s still running.</p>
        <button type="button" onClick={() => navigate(`/Meet/${code}`)} className="mt-6 w-full h-12 rounded-xl font-bold text-white bg-brand-700 hover:bg-brand-800 cursor-pointer">Rejoin</button>
        <button type="button" onClick={leave} className="mt-2 w-full h-12 rounded-xl font-bold border border-slate-300 dark:border-white/15 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer">Done</button>
      </div>
    </div>
  );
}

export function GuestShell() {
  const code = localStorage.getItem('guestCode');
  const leave = () => { clearGuest(); window.location.hash = '#/'; window.location.reload(); };
  return (
    <div className={shell}>
      <Header right={<button type="button" onClick={leave} className="h-9 px-3 rounded-lg text-[14px] font-bold inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-white/10 cursor-pointer"><LogOut size={15} /> Leave</button>} />
      <CallProvider>
        <div className="flex-1 min-h-0 flex flex-col w-full max-w-5xl mx-auto px-4 pb-6">
          <Routes>
            <Route path="/Meet/:code" element={<GuestOnly code={code} />} />
            <Route path="/Meet" element={<GuestLeft />} />
            <Route path="*" element={<Navigate to={`/Meet/${code}`} replace />} />
          </Routes>
        </div>
      </CallProvider>
    </div>
  );
}

// A guest's pass is for one meeting: any other code goes back to theirs
function GuestOnly({ code }) {
  const p = useParams();
  if (p.code !== code) return <Navigate to={`/Meet/${code}`} replace />;
  return <Meet />;
}
