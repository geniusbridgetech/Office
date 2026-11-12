import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Eye, EyeOff, Sun, Moon, ArrowRight, ArrowLeft, MessagesSquare, GitBranch, Video, User, Building2, Check, Loader2,
  FileText, Sheet, Mail, X, ChevronRight, KeyRound,
} from 'lucide-react';
import { v4 as uuid } from 'uuid';
import Backend from '../../../Backend/Backend';
import { playLogin, playError } from '../../../Sound/SoundManager';
import { useToast } from '../../../context/ToastContext';
import { useTheme } from '../../../context/ThemeContext';

/**
 * Sign-in, like Slack:
 *   start     → Continue with Google / Apple, or type your email or username
 *   accounts  → the email is in more than one workspace: pick one
 *   password  → "Sign in as <name> · <workspace>" + password
 *   notfound  → no account for that email: use Google / Apple, or ask an Admin
 *   setup     → first Google / Apple sign-in: Personal or Business
 * Accounts used on this device are remembered (name and workspace only, never passwords).
 */
const RECENT_KEY = 'recentAccounts';
const readRecent = () => { try { return JSON.parse(localStorage.getItem(RECENT_KEY) || '[]').slice(0, 4); } catch { return []; } };
const loadScript = (src) => new Promise((res, rej) => {
  if (document.querySelector(`script[src="${src}"]`)) { res(); return; }
  const s = document.createElement('script');
  s.src = src; s.async = true; s.onload = () => res(); s.onerror = () => rej(new Error('Could not load sign-in'));
  document.head.appendChild(s);
});
const GOOGLE_JS = 'https://accounts.google.com/gsi/client';
const APPLE_JS = 'https://appleid.cdn-apple.com/appleauth/static/jsapi/appleid/1/en_US/appleid.auth.js';

const field = 'w-full h-11 px-3 rounded-lg bg-white dark:bg-slate-900 text-[17px] text-slate-900 dark:text-white placeholder-slate-400 border border-slate-400/70 dark:border-slate-600 focus:outline-none focus:border-[#1264a3] focus:ring-4 focus:ring-[#1d9bd1]/30 transition-shadow';
const primary = 'w-full h-12 rounded-lg font-bold text-[15px] text-white bg-brand-700 hover:bg-brand-800 disabled:opacity-60 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2 cursor-pointer shadow-sm';

function AccountCard({ a, onClick, right }) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag type={onClick ? 'button' : undefined} onClick={onClick}
      className={`w-full flex items-center gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-700 text-left ${onClick ? 'hover:border-[#1264a3] hover:bg-slate-50 dark:hover:bg-white/[0.04] cursor-pointer' : ''}`}>
      <span className={`w-11 h-11 rounded-lg flex items-center justify-center text-white font-black shrink-0 ${a.workspace_kind === 'personal' ? 'bg-[#1264a3]' : 'bg-aub-side'}`}>{a.initials || '?'}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-[16px] font-black truncate">{a.name}</span>
        <span className="block text-[13px] text-slate-500 truncate">{a.workspace_kind === 'personal' ? 'Personal space' : a.workspace_name}{a.active === false ? ' · turned off' : ''}</span>
      </span>
      {right ?? (onClick && <ChevronRight size={18} className="text-slate-400 shrink-0" />)}
    </Tag>
  );
}

export default function Login() {
  const toast = useToast();
  const navigate = useNavigate();
  const { themeName, toggleTheme } = useTheme();
  const isDark = themeName === 'dark';

  const [step, setStep] = useState('start');
  const [identifier, setIdentifier] = useState('');
  const [accounts, setAccounts] = useState([]);
  const [chosen, setChosen] = useState(null);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [backend, setBackend] = useState(null);
  const [cfg, setCfg] = useState({});
  const [setup, setSetup] = useState(null); // { setup_token, email, name }
  const [pick, setPick] = useState(null); // { pick_token, accounts }
  const [kind, setKind] = useState(null);
  const [company, setCompany] = useState('');
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [recent, setRecent] = useState(readRecent);
  const [ip, setIp] = useState('');
  const [location, setLocation] = useState({ latitude: '', longitude: '', city: '', country: '' });
  const googleRef = useRef(null);
  const passRef = useRef(null);

  const device = () => ({
    server: 'GBT', device: 'Web Client', devicename: navigator.userAgent.substring(0, 30), devicetype: 'Desktop Web',
    deviceid: uuid(), deviceip: ip, ...location,
  });

  const fetchLocation = useCallback(async () => {
    try {
      if (!navigator.geolocation) return;
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const { latitude, longitude } = pos.coords;
          try { localStorage.setItem('user_location', JSON.stringify({ latitude, longitude, timestamp: new Date().toISOString() })); } catch { /* ignore */ }
          setLocation((prev) => ({ ...prev, latitude: String(latitude), longitude: String(longitude) }));
        },
        async () => {
          try {
            const res = await fetch('https://geolocation-db.com/json/').then((r) => r.json());
            setIp(res.IPv4 || '');
            setLocation({ latitude: res.latitude || '', longitude: res.longitude || '', city: res.city || 'Detected', country: res.country_name || '' });
          } catch { /* ignore */ }
        },
        { timeout: 3000, enableHighAccuracy: false },
      );
    } catch { /* ignore */ }
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const b = await new Backend().init();
        if (!alive) return;
        setBackend(b);
        fetchLocation();
        const r = await b.call('authConfig', {});
        if (alive && r?.error === 'False') setCfg(r.data || {});
      } catch (err) { console.warn('Backend init error:', err); }
    })();
    return () => { alive = false; };
  }, [fetchLocation]);

  /* ---------------- after any successful sign-in ---------------- */
  const finish = (r) => {
    const ws = r.workspace || { id: 1, name: 'GeniusBridgeTech', kind: 'business' };
    const storage = {
      userdata: r.userdata || {}, id: r.id, server: 'GBT', username: r.username, token: r.token,
      userType: r.type ?? 4, user_type: r.type ?? 4, IsLoggedIn: '1', sound: 'true', tpassword: r.tpassword || 0,
      name: r.userdata?.name || r.username, workspaceId: ws.id, workspaceName: ws.name, accountKind: ws.kind || 'business',
    };
    Object.entries(storage).forEach(([k, v]) => localStorage.setItem(k, typeof v === 'object' && v !== null ? JSON.stringify(v) : String(v)));
    localStorage.removeItem('rememberMe');
    localStorage.removeItem('savedUsername');
    // Remember this account on this device (no password, no token)
    const card = {
      identifier: r.userdata?.email || r.username, name: r.userdata?.name || r.username, username: r.username,
      initials: String(r.userdata?.name || r.username).trim().split(/\s+/).slice(0, 2).map((p) => p[0]).join('').toUpperCase(),
      workspace_id: ws.id, workspace_name: ws.name, workspace_kind: ws.kind, has_password: true,
    };
    const next = [card, ...readRecent().filter((x) => !(x.username === card.username && x.workspace_id === card.workspace_id))].slice(0, 4);
    try { localStorage.setItem(RECENT_KEY, JSON.stringify(next)); } catch { /* ignore */ }
    toast.success(ws.kind === 'personal' ? 'Welcome to your space' : `Signed in to ${ws.name}`);
    try { playLogin(); } catch { /* ignore */ }
    window.dispatchEvent(new Event('auth_state_changed'));
    navigate('/');
  };
  const failed = (msg) => { toast.error(msg || 'Something went wrong. Please try again.'); try { playError(); } catch { /* ignore */ } };

  /* ---------------- email / username first ---------------- */
  const lookup = async (e) => {
    e?.preventDefault();
    const v = identifier.trim();
    if (!v) { failed('Enter your email address or username'); return; }
    setBusy(true);
    const r = await backend?.call('lookupAccount', { identifier: v });
    setBusy(false);
    if (r?.error !== 'False') { failed(r?.message || 'Cannot reach the server. Check your connection.'); return; }
    const list = r.data.accounts || [];
    setAccounts(list);
    if (!list.length) setStep('notfound');
    else if (list.length === 1) choose(list[0]);
    else setStep('accounts');
  };
  const choose = (a) => {
    setChosen(a);
    setPassword('');
    setStep('password');
    setTimeout(() => passRef.current?.focus(), 50);
  };
  const signIn = async (e) => {
    e?.preventDefault();
    if (!password) { failed('Enter your password'); return; }
    setBusy(true);
    const r = await backend?.login({ ...device(), username: chosen.username || identifier.trim(), password, workspace_id: chosen.workspace_id }).catch(() => null);
    setBusy(false);
    if (r?.error === 'False') finish(r);
    else failed(r?.message || 'Cannot reach the server. Check your connection.');
  };

  /* ---------------- Google / Apple ---------------- */
  const social = useCallback(async (payload) => {
    setBusy(true);
    const r = await backend?.call('socialLogin', { ...device(), ...payload });
    setBusy(false);
    if (r?.error !== 'False') { failed(r?.message); return; }
    if (r.code === 'needs_setup') { setSetup(r.data); setKind(null); setCompany(''); setStep('setup'); return; }
    if (r.code === 'choose_workspace') { setPick(r.data); setStep('pick'); return; }
    finish(r);
  }, [backend, ip, location]); // eslint-disable-line react-hooks/exhaustive-deps
  const socialRef = useRef(social);
  socialRef.current = social;

  // Google's own button (rendered by Google) once a client ID is set on the server
  useEffect(() => {
    if (!cfg.google_client_id || step !== 'start' && step !== 'notfound') return undefined;
    let alive = true;
    loadScript(GOOGLE_JS).then(() => {
      if (!alive || !window.google?.accounts?.id || !googleRef.current) return;
      window.google.accounts.id.initialize({ client_id: cfg.google_client_id, callback: (resp) => socialRef.current({ provider: 'google', id_token: resp.credential }), ux_mode: 'popup' });
      googleRef.current.innerHTML = '';
      window.google.accounts.id.renderButton(googleRef.current, { theme: isDark ? 'filled_black' : 'outline', size: 'large', text: 'continue_with', shape: 'rectangular', width: Math.min(420, googleRef.current.offsetWidth || 380), logo_alignment: 'center' });
    }).catch(() => { });
    return () => { alive = false; };
  }, [cfg.google_client_id, step, isDark]);

  const apple = async () => {
    if (!cfg.apple_service_id) { toast.info('Sign in with Apple will work once your admin sets it up on the server.'); return; }
    try {
      await loadScript(APPLE_JS);
      window.AppleID.auth.init({ clientId: cfg.apple_service_id, scope: 'name email', redirectURI: cfg.apple_redirect_uri || window.location.origin, usePopup: true });
      const res = await window.AppleID.auth.signIn();
      const n = res.user?.name ? `${res.user.name.firstName || ''} ${res.user.name.lastName || ''}`.trim() : '';
      social({ provider: 'apple', id_token: res.authorization?.id_token, name: n });
    } catch (err) {
      if (err?.error !== 'popup_closed_by_user') failed('Apple sign-in didn’t finish. Please try again.');
    }
  };

  const createSpace = async (e) => {
    e?.preventDefault();
    if (!kind) { failed('Choose Personal or Business'); return; }
    if (kind === 'business' && company.trim().length < 2) { failed('Enter your company or team name'); return; }
    setBusy(true);
    const r = await backend?.call('socialSetup', { ...device(), setup_token: setup.setup_token, kind, workspace_name: company.trim() });
    setBusy(false);
    if (r?.error !== 'False') { failed(r?.message); return; }
    finish(r);
  };

  const startCreate = () => {
    setKind('business'); setCompany('');
    setForm((f) => ({ ...f, email: identifier.includes('@') ? identifier.trim() : f.email }));
    setStep('create');
  };
  const createWorkspace = async (e) => {
    e?.preventDefault();
    if (!kind) { failed('Choose Personal or Business'); return; }
    if (form.name.trim().length < 2) { failed('Enter your full name'); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) { failed('Enter a valid email address'); return; }
    if (kind === 'business' && company.trim().length < 2) { failed('Enter your company or team name'); return; }
    if (form.password.length < 8 || !/[A-Za-z]/.test(form.password) || !/\d/.test(form.password)) { failed('Use at least 8 characters with letters and numbers'); return; }
    setBusy(true);
    const r = await backend?.call('createWorkspace', { ...device(), kind, name: form.name.trim(), email: form.email.trim(), password: form.password, workspace_name: company.trim() });
    setBusy(false);
    if (r?.error !== 'False') { failed(r?.message); return; }
    finish(r);
  };

  const forgetRecent = (a) => {
    const next = recent.filter((x) => !(x.username === a.username && x.workspace_id === a.workspace_id));
    setRecent(next);
    try { localStorage.setItem(RECENT_KEY, JSON.stringify(next)); } catch { /* ignore */ }
  };
  const back = () => { setStep('start'); setPassword(''); setChosen(null); setSetup(null); setPick(null); };

  /* ---------------- pieces ---------------- */
  const socialButtons = (
    <div className="space-y-3">
      {cfg.google_client_id ? (
        <div ref={googleRef} className="w-full flex justify-center min-h-[44px]" aria-label="Continue with Google" />
      ) : (
        <button type="button" onClick={() => toast.info('Google sign-in will work once your admin sets it up on the server.')}
          className="w-full h-11 rounded-lg border border-slate-400/70 dark:border-slate-600 font-bold text-[15px] flex items-center justify-center gap-3 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer">
          <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" /><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" /><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" /><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" /></svg>
          Continue with Google
        </button>
      )}
      <button type="button" onClick={apple} disabled={busy}
        className="w-full h-11 rounded-lg bg-black text-white dark:bg-white dark:text-black font-bold text-[15px] flex items-center justify-center gap-3 hover:opacity-90 cursor-pointer disabled:opacity-60">
        <svg width="16" height="19" viewBox="0 0 17 20" aria-hidden="true" fill="currentColor"><path d="M14.1 10.6c0-2.6 2.1-3.8 2.2-3.9-1.2-1.8-3.1-2-3.7-2-1.6-.2-3.1.9-3.9.9-.8 0-2-.9-3.4-.9C3.6 4.8 2 5.8 1.1 7.4c-1.8 3.2-.5 7.9 1.3 10.5.9 1.3 1.9 2.7 3.2 2.6 1.3-.1 1.8-.8 3.3-.8 1.6 0 2 .8 3.4.8 1.4 0 2.3-1.3 3.1-2.6 1-1.5 1.4-2.9 1.4-3-.1 0-2.7-1-2.7-4.3zM11.6 3c.7-.9 1.2-2 1-3.2-1 0-2.3.7-3 1.6-.7.8-1.2 2-1.1 3.1 1.2.1 2.3-.6 3.1-1.5z" /></svg>
        Continue with Apple
      </button>
    </div>
  );
  const kindCards = (
    <div className="grid gap-3" role="radiogroup" aria-label="Account type">
                  {[
                    ['personal', User, 'Personal', 'Just for me', [[FileText, 'Docs'], [Sheet, 'Sheets'], [Mail, 'Mail']]],
                    ['business', Building2, 'Business', 'For my company or team', [[MessagesSquare, 'Chat'], [Video, 'Meet'], [GitBranch, 'Pipeline & CRM'], [FileText, 'Docs, Sheets, Mail']]],
                  ].map(([k, Icon, title, sub, feats]) => (
                    <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => setKind(k)}
                      className={`w-full text-left p-4 rounded-xl border-2 transition-colors cursor-pointer ${kind === k ? 'border-[#1264a3] bg-[#1264a3]/[0.06]' : 'border-slate-200 dark:border-slate-700 hover:border-slate-400'}`}>
                      <span className="flex items-center gap-3">
                        <span className={`w-11 h-11 rounded-lg flex items-center justify-center text-white shrink-0 ${k === 'personal' ? 'bg-[#1264a3]' : 'bg-aub-side'}`}><Icon size={22} /></span>
                        <span className="flex-1"><span className="block text-[17px] font-black">{title}</span><span className="block text-[14px] text-slate-500">{sub}</span></span>
                        <span className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${kind === k ? 'border-[#1264a3] bg-[#1264a3]' : 'border-slate-300'}`}>{kind === k && <Check size={12} className="text-white" />}</span>
                      </span>
                      <span className="mt-3 flex flex-wrap gap-1.5">
                        {feats.map(([I, l]) => <span key={l} className="inline-flex items-center gap-1 text-[12px] px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300"><I size={12} /> {l}</span>)}
                      </span>
                    </button>
                  ))}
                </div>
  );
  const Heading = ({ title, sub }) => (
    <>
      <h1 className="text-[34px] sm:text-[42px] leading-[1.1] font-black tracking-tight text-center">{title}</h1>
      {sub && <p className="mt-3 text-center text-[16px] text-slate-600 dark:text-slate-400">{sub}</p>}
    </>
  );
  const BackLink = ({ label = 'Use a different email' }) => (
    <button type="button" onClick={back} className="mt-6 mx-auto flex items-center gap-1.5 text-[15px] font-bold text-[#1264a3] dark:text-sky-400 hover:underline cursor-pointer">
      <ArrowLeft size={16} /> {label}
    </button>
  );

  return (
    <div className="h-screen max-h-screen w-full flex bg-white dark:bg-[#1a1d21] text-slate-900 dark:text-white overflow-hidden font-sans">
      {/* Left: aubergine welcome panel (large screens) */}
      <aside className="hidden lg:flex w-[46%] max-w-[640px] flex-col justify-between bg-aub-side dark:bg-aub-darkSide text-white p-12 relative overflow-hidden">
        <div className="flex items-center gap-3 relative">
          <img src="/logo.png" alt="" className="w-10 h-10 rounded-xl bg-white p-1 object-contain" />
          <div>
            <p className="text-xl font-black leading-tight">GBT Office</p>
            <p className="text-sm text-white/60">by GeniusBridgeTech</p>
          </div>
        </div>
        <div className="relative">
          <h2 className="text-[52px] leading-[1.05] font-black tracking-tight">Your work,<br />all in one place.</h2>
          <p className="mt-5 text-lg text-white/75 max-w-md">For your team: chat, meetings and your candidate pipeline. Just for you: documents, spreadsheets and mail.</p>
          <ul className="mt-10 space-y-4">
            {[[MessagesSquare, 'Chat & Meet', 'Channels, direct messages, voice and video'], [GitBranch, 'Pipeline', 'Sales to placement, one record per candidate'], [FileText, 'Docs, Sheets & Mail', 'Open and save Word and Excel files']].map(([Icon, t, d]) => (
              <li key={t} className="flex items-start gap-4">
                <span className="w-11 h-11 rounded-xl bg-white/10 flex items-center justify-center shrink-0"><Icon size={20} aria-hidden="true" /></span>
                <span><span className="block font-bold text-[17px]">{t}</span><span className="block text-white/65 text-[15px]">{d}</span></span>
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-sm text-white/50">© {new Date().getFullYear()} GeniusBridgeTech</p>
        <span className="absolute -right-24 -bottom-24 w-96 h-96 rounded-full bg-white/[0.04]" aria-hidden="true" />
        <span className="absolute right-24 bottom-40 w-40 h-40 rounded-full bg-white/[0.04]" aria-hidden="true" />
      </aside>

      {/* Right: the steps */}
      <div className="flex-1 flex flex-col min-w-0 overflow-y-auto">
        <header className="flex items-center justify-between px-5 sm:px-8 h-16 shrink-0">
          <div className="flex items-center gap-2.5 lg:invisible">
            <img src="/logo.png" alt="" className="w-9 h-9 rounded-lg object-contain" />
            <span className="text-lg font-black">GBT Office</span>
          </div>
          <button type="button" onClick={toggleTheme} aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            className="w-10 h-10 flex items-center justify-center rounded-full text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
            {isDark ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
          </button>
        </header>

        <main className="flex-1 flex items-center justify-center px-5 py-6">
          <div className="w-full max-w-[420px]" aria-live="polite">
            {step === 'start' && (
              <>
                <Heading title="Sign in to GBT Office" sub="We suggest using the email address you use at work." />
                {recent.length > 0 && (
                  <section className="mt-8" aria-label="Recently used on this device">
                    <p className="text-[13px] font-bold text-slate-500 mb-2">Continue as</p>
                    <ul className="space-y-2">
                      {recent.map((a) => (
                        <li key={`${a.workspace_id}-${a.username}`} className="relative">
                          <AccountCard a={a} onClick={() => { setIdentifier(a.identifier); choose(a); }} />
                          <button type="button" onClick={() => forgetRecent(a)} aria-label={`Remove ${a.name} from this device`} title="Remove from this device"
                            className="absolute -right-2 -top-2 w-6 h-6 rounded-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"><X size={12} /></button>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
                <div className="mt-8">{socialButtons}</div>
                <div className="flex items-center gap-4 my-6 text-[14px] text-slate-500"><span className="flex-1 h-px bg-slate-200 dark:bg-slate-700" />OR<span className="flex-1 h-px bg-slate-200 dark:bg-slate-700" /></div>
                <form onSubmit={lookup} className="space-y-4">
                  <input type="text" inputMode="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="username"
                    value={identifier} onChange={(e) => setIdentifier(e.target.value)} placeholder="name@work-email.com or username" aria-label="Email address or username" className={field} />
                  <button type="submit" disabled={busy} className={primary}>
                    {busy ? <><Loader2 size={18} className="animate-spin" /> Checking…</> : <>Continue <ArrowRight size={16} /></>}
                  </button>
                </form>
                <div className="mt-8 rounded-xl border border-slate-200 dark:border-slate-700 p-4 text-center">
                  <p className="text-[15px] font-bold">New to GBT Office?</p>
                  <p className="mt-0.5 text-[14px] text-slate-600 dark:text-slate-400">Create a workspace for your company and invite your team.</p>
                  <button type="button" onClick={startCreate} className="mt-3 h-10 px-5 rounded-lg border-2 border-brand-700 dark:border-brand-300 text-brand-700 dark:text-brand-200 font-bold text-[15px] hover:bg-brand-50 dark:hover:bg-brand-950 cursor-pointer">Create a new workspace</button>
                  <p className="mt-3 text-[13px] text-slate-500">Joining your company’s workspace? Ask its Admin to add you.</p>
                </div>
              </>
            )}

            {step === 'accounts' && (
              <>
                <Heading title="Choose a workspace" sub={<>We found these for <b>{identifier.trim()}</b></>} />
                <ul className="mt-8 space-y-2">
                  {accounts.map((a) => <li key={`${a.workspace_id}-${a.username}`}><AccountCard a={a} onClick={() => choose(a)} /></li>)}
                </ul>
                <BackLink />
              </>
            )}

            {step === 'password' && chosen && (
              <>
                <Heading title="Welcome back" />
                <div className="mt-8"><AccountCard a={chosen} right={<Check size={18} className="text-ok-600" aria-label="account found" />} /></div>
                {chosen.has_password === false ? (
                  <div className="mt-6">
                    <p className="mb-4 text-[15px] text-slate-600 dark:text-slate-400 text-center"><KeyRound size={16} className="inline mr-1 -mt-0.5" /> This account signs in with Google or Apple.</p>
                    {socialButtons}
                  </div>
                ) : (
                  <form onSubmit={signIn} className="mt-6 space-y-4" autoComplete="on">
                    <input type="text" name="username" autoComplete="username" value={chosen.username || identifier} readOnly hidden />
                    <div className="relative">
                      <label htmlFor="gbt-login-pass" className="sr-only">Password</label>
                      <input ref={passRef} id="gbt-login-pass" type={showPassword ? 'text' : 'password'} autoComplete="current-password"
                        value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password" className={`${field} pr-12`} />
                      <button type="button" onClick={() => setShowPassword((s) => !s)} aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute inset-y-0 right-0 w-12 flex items-center justify-center text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer">
                        {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                      </button>
                    </div>
                    <button type="submit" disabled={busy} className={primary}>
                      {busy ? <><Loader2 size={18} className="animate-spin" /> Signing in…</> : <>Sign in <ArrowRight size={16} /></>}
                    </button>
                    <button type="button" onClick={() => navigate('/CPassword')} className="w-full text-center text-[14px] font-bold text-[#1264a3] dark:text-sky-400 hover:underline cursor-pointer">Forgot your password?</button>
                  </form>
                )}
                <BackLink label={accounts.length > 1 ? 'Choose another workspace' : 'Use a different account'} />
              </>
            )}

            {step === 'notfound' && (
              <>
                <Heading title="We couldn’t find your account" sub={<>No account uses <b>{identifier.trim()}</b>.</>} />
                <div className="mt-8 rounded-xl bg-slate-100 dark:bg-slate-800/70 p-4 text-[15px] text-slate-700 dark:text-slate-300">
                  <p className="font-bold mb-1">New to GBT Office?</p>
                  <p>Create a workspace for your company (you’ll be its Admin), or a personal space just for you.</p>
                  <button type="button" onClick={startCreate} className={`${primary} mt-3 h-11`}>Create a new workspace <ArrowRight size={16} /></button>
                </div>
                <p className="mt-5 mb-3 text-center text-[13px] text-slate-500">or continue with</p>
                {socialButtons}
                <p className="mt-5 text-center text-[14px] text-slate-500">Joining your company’s workspace? Ask its Admin to add you, then sign in here.</p>
                <BackLink label="Try another email" />
              </>
            )}

            {step === 'pick' && pick && (
              <>
                <Heading title="Choose a workspace" sub="Your Google or Apple account is in more than one workspace." />
                <ul className="mt-8 space-y-2">
                  {pick.accounts.map((a) => <li key={`${a.workspace_id}-${a.username}`}><AccountCard a={a} onClick={() => social({ pick_token: pick.pick_token, workspace_id: a.workspace_id })} /></li>)}
                </ul>
                <BackLink label="Cancel" />
              </>
            )}

            {step === 'create' && (
              <form onSubmit={createWorkspace}>
                <Heading title="Create a new workspace" sub="Set up your company in GBT Office. You’ll be its Admin and can add your team." />
                <div className="mt-6">{kindCards}</div>
                <div className="mt-5 space-y-3">
                  {kind === 'business' && (
                    <div>
                      <label htmlFor="gbt-new-company" className="block text-[15px] font-bold mb-1.5">Company or team name</label>
                      <input id="gbt-new-company" value={company} onChange={(e) => setCompany(e.target.value)} maxLength={80} placeholder="e.g. Shareeramtech" className={field} />
                    </div>
                  )}
                  <div>
                    <label htmlFor="gbt-new-name" className="block text-[15px] font-bold mb-1.5">Your full name</label>
                    <input id="gbt-new-name" autoComplete="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} maxLength={100} className={field} />
                  </div>
                  <div>
                    <label htmlFor="gbt-new-email" className="block text-[15px] font-bold mb-1.5">Work email</label>
                    <input id="gbt-new-email" type="email" autoComplete="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="name@company.com" className={field} />
                  </div>
                  <div className="relative">
                    <label htmlFor="gbt-new-pass" className="block text-[15px] font-bold mb-1.5">Password</label>
                    <input id="gbt-new-pass" type={showPassword ? 'text' : 'password'} autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="At least 8 characters, letters and numbers" className={`${field} pr-12`} />
                    <button type="button" onClick={() => setShowPassword((x) => !x)} aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-0 bottom-0 w-12 h-11 flex items-center justify-center text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer">
                      {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                    </button>
                  </div>
                </div>
                <button type="submit" disabled={busy || !kind} className={`${primary} mt-6`}>
                  {busy ? <><Loader2 size={18} className="animate-spin" /> Setting up…</> : <>{kind === 'personal' ? 'Create my space' : 'Create workspace'} <ArrowRight size={16} /></>}
                </button>
                <p className="mt-3 text-center text-[13px] text-slate-500">Prefer not to make a password? Go back and use Continue with Google or Apple.</p>
                <BackLink label="Back to sign in" />
              </form>
            )}

            {step === 'setup' && setup && (
              <form onSubmit={createSpace}>
                <Heading title={`Welcome${setup.name ? `, ${setup.name.split(' ')[0]}` : ''}!`} sub="How will you use GBT Office? You can’t change this later." />
                {setup.email && <p className="mt-2 text-center text-[13px] text-slate-500">{setup.email}</p>}
                <div className="mt-8">{kindCards}</div>
                {kind === 'business' && (
                  <div className="mt-5">
                    <label htmlFor="gbt-company" className="block text-[15px] font-bold mb-1.5">Company or team name</label>
                    <input id="gbt-company" autoFocus value={company} onChange={(e) => setCompany(e.target.value)} maxLength={80} placeholder="e.g. Acme Staffing" className={field} />
                    <p className="mt-1.5 text-[13px] text-slate-500">You’ll be the Admin and can add your team from Users.</p>
                  </div>
                )}
                <button type="submit" disabled={busy || !kind} className={`${primary} mt-6`}>
                  {busy ? <><Loader2 size={18} className="animate-spin" /> Setting up…</> : <>{kind === 'business' ? 'Create workspace' : 'Get started'} <ArrowRight size={16} /></>}
                </button>
                <BackLink label="Cancel" />
              </form>
            )}
          </div>
        </main>
        <footer className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1 px-4 pb-5 text-[13px] text-slate-500">
          <button type="button" onClick={() => navigate('/Terms')} className="hover:text-slate-800 dark:hover:text-slate-300 hover:underline cursor-pointer">Terms of use</button>
          <button type="button" onClick={() => navigate('/Privacy')} className="hover:text-slate-800 dark:hover:text-slate-300 hover:underline cursor-pointer">Privacy policy</button>
          <button type="button" onClick={() => navigate('/Download')} className="hover:text-slate-800 dark:hover:text-slate-300 hover:underline cursor-pointer">Download the app</button>
        </footer>
      </div>
    </div>
  );
}
