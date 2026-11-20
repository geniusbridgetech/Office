import React, { useState, useEffect, useCallback, useRef } from 'react';
import { appMode, appName } from '../../../Utils/appMode';
import { useNavigate } from 'react-router-dom';
import {
  Eye, EyeOff, Sun, Moon, ArrowRight, ArrowLeft, MessagesSquare, GitBranch, Video, User, Building2, Check, Loader2,
  FileText, Sheet, Mail, X, ChevronRight, KeyRound, Lock, AtSign, Sparkles, ShieldCheck, Plus,
} from 'lucide-react';
import { v4 as uuid } from 'uuid';
import Backend from '../../../Backend/Backend';
import { playLogin, playError } from '../../../Sound/SoundManager';
import { useToast } from '../../../context/ToastContext';
import { useTheme } from '../../../context/ThemeContext';
import { roleLabel } from '../../../Utils/roles';

/**
 * Sign-in, like Slack:
 *   start     → Continue with Google / Apple, or type your email or username
 *   accounts  → the email is in more than one workspace: pick one
 *   password  → "Sign in as <name> · <workspace>" + password
 *   notfound  → no account for that email: create a new workspace, or use Google / Apple
 *   pick      → Google / Apple: the person's workspaces (open one, or create another)
 *   setup     → Google / Apple not registered anywhere yet: create a workspace (Personal or Business)
 *   create    → create a workspace with email + password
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
// Sign in with Apple is offered on Apple devices only (Mac, iPhone, iPad; iPadOS reports itself as a Mac with touch)
const isAppleDevice = (() => {
  if (typeof navigator === 'undefined') return false;
  const p = navigator.userAgentData?.platform || navigator.platform || '';
  return /mac|iphone|ipad|ipod/i.test(p) || /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent || '');
})();
// Inside the desktop app Google refuses to show its sign-in window, so that step happens in the real browser
const isDesktopApp = typeof navigator !== 'undefined' && /Electron/i.test(navigator.userAgent || '');
const webBase = () => (window.location.protocol === 'file:' ? 'https://office.geniusbridgetech.com/' : `${window.location.origin}${window.location.pathname}`);
const GOOGLE_JS = 'https://accounts.google.com/gsi/client';
const APPLE_JS = 'https://appleid.cdn-apple.com/appleauth/static/jsapi/appleid/1/en_US/appleid.auth.js';

const field = 'w-full h-12 px-3.5 rounded-xl bg-white dark:bg-white/[0.04] text-[16px] text-slate-900 dark:text-white placeholder-slate-400 border border-slate-300 dark:border-white/15 focus:outline-none focus:border-brand-500 focus:ring-4 focus:ring-brand-500/15 transition';
const primary = 'w-full h-12 rounded-xl font-bold text-[15px] text-white bg-gradient-to-r from-brand-700 to-aub-side hover:from-brand-800 hover:to-aub-top disabled:opacity-60 disabled:cursor-not-allowed transition-all flex items-center justify-center gap-2 cursor-pointer shadow-[0_8px_20px_-8px_rgba(74,21,75,0.6)]';

function AccountCard({ a, onClick, right }) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag type={onClick ? 'button' : undefined} onClick={onClick}
      className={`w-full flex items-center gap-3 p-3 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.02] text-left transition-colors ${onClick ? 'hover:border-brand-400 hover:bg-brand-50/50 dark:hover:bg-white/[0.06] cursor-pointer' : ''}`}>
      <span className={`w-11 h-11 rounded-xl flex items-center justify-center text-white font-black shrink-0 ${a.workspace_kind === 'personal' ? 'bg-gradient-to-br from-[#1d9bd1] to-[#1264a3]' : 'bg-gradient-to-br from-brand-600 to-aub-side'}`}>{a.initials || '?'}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-[16px] font-black truncate">{a.name}</span>
        {/* Username and role tell apart two accounts with the same company (e.g. an Admin and a User login) */}
        {(a.username || a.role) && (
          <span className="flex items-center gap-1.5 min-w-0 text-[13px] text-slate-600 dark:text-slate-300">
            {a.role && <span className="shrink-0 rounded-md bg-brand-50 dark:bg-white/10 text-brand-700 dark:text-brand-200 px-1.5 py-px text-[11px] font-bold">{a.role}</span>}
            {a.username && <span className="truncate">@{String(a.username).toLowerCase()}</span>}
          </span>
        )}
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
  const [desk, setDesk] = useState(null); // desktop app: { pair_id, secret, code } while the browser step is open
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
      role: ws.kind === 'personal' ? null : roleLabel(r.type ?? 4),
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
    if (isDesktopApp || !cfg.google_client_id || !['start', 'notfound', 'password'].includes(step)) return undefined;
    let alive = true;
    loadScript(GOOGLE_JS).then(() => {
      if (!alive || !window.google?.accounts?.id || !googleRef.current) return;
      window.google.accounts.id.initialize({ client_id: cfg.google_client_id, callback: (resp) => socialRef.current({ provider: 'google', id_token: resp.credential }), ux_mode: 'popup' });
      googleRef.current.innerHTML = '';
      window.google.accounts.id.renderButton(googleRef.current, { theme: isDark ? 'filled_black' : 'outline', size: 'large', text: 'continue_with', shape: 'rectangular', width: Math.min(420, googleRef.current.offsetWidth || 380), logo_alignment: 'center' });
    }).catch(() => { });
    return () => { alive = false; };
  }, [cfg.google_client_id, step, isDark]);

  // Desktop app: open the browser for Google, then wait for it to finish
  const deskUrl = (p) => `${webBase()}#/DesktopSignIn?pair=${p.pair_id}`;
  const desktopGoogle = async () => {
    setBusy(true);
    const r = await backend?.call('desktopAuthStart', {});
    setBusy(false);
    if (r?.error !== 'False') { failed(r?.message || 'Cannot reach the server.'); return; }
    setDesk(r.data);
    setStep('desktop');
    window.open(deskUrl(r.data), '_blank'); // the desktop shell opens this in the default browser
  };
  useEffect(() => {
    if (!desk || step !== 'desktop') return undefined;
    let stop = false;
    const started = Date.now();
    const tick = async () => {
      if (stop) return;
      const r = await backend?.call('desktopAuthPoll', { pair_id: desk.pair_id, secret: desk.secret });
      if (stop) return;
      if (r?.error !== 'False' || Date.now() - started > 10 * 60 * 1000) { setDesk(null); setStep('start'); failed('That sign-in took too long. Please try again.'); return; }
      if (r.data?.pick_token) { setDesk(null); socialRef.current({ pick_token: r.data.pick_token }); return; }
      setTimeout(tick, 2000);
    };
    const t = setTimeout(tick, 2000);
    return () => { stop = true; clearTimeout(t); };
  }, [desk, step]); // eslint-disable-line react-hooks/exhaustive-deps

  const apple = async () => {
    if (!cfg.apple_service_id) { toast.info('Sign in with Apple isn’t switched on yet: the server needs an Apple Services ID, and it only works on the live https site.'); return; }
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
  const pickToSetup = () => { setSetup({ setup_token: pick.setup_token, email: pick.email, name: pick.name }); setKind(null); setCompany(''); setStep('setup'); };

  const socialButtons = (
    <div className="grid gap-2.5">
      {cfg.google_client_id && !isDesktopApp ? (
        <div ref={googleRef} className="w-full flex justify-center min-h-[44px]" aria-label="Continue with Google" />
      ) : (
        <button type="button" disabled={busy} onClick={() => (cfg.google_client_id ? desktopGoogle() : toast.info('Google sign-in will work once your admin sets it up on the server.'))}
          className="w-full h-12 rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-white/[0.03] font-bold text-[15px] flex items-center justify-center gap-3 hover:bg-slate-50 dark:hover:bg-white/[0.07] hover:border-slate-400 transition-colors cursor-pointer">
          <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" /><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" /><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" /><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" /></svg>
          Continue with Google
        </button>
      )}
      {/* Apple: only once an Apple Services ID is set on the server, and only on Apple devices */}
      {isAppleDevice && cfg.apple_service_id && <button type="button" onClick={apple} disabled={busy}
        className="w-full h-12 rounded-xl bg-[#0b0b0c] text-white dark:bg-white dark:text-black font-bold text-[15px] flex items-center justify-center gap-3 hover:opacity-90 transition-opacity cursor-pointer disabled:opacity-60">
        <svg width="16" height="19" viewBox="0 0 17 20" aria-hidden="true" fill="currentColor"><path d="M14.1 10.6c0-2.6 2.1-3.8 2.2-3.9-1.2-1.8-3.1-2-3.7-2-1.6-.2-3.1.9-3.9.9-.8 0-2-.9-3.4-.9C3.6 4.8 2 5.8 1.1 7.4c-1.8 3.2-.5 7.9 1.3 10.5.9 1.3 1.9 2.7 3.2 2.6 1.3-.1 1.8-.8 3.3-.8 1.6 0 2 .8 3.4.8 1.4 0 2.3-1.3 3.1-2.6 1-1.5 1.4-2.9 1.4-3-.1 0-2.7-1-2.7-4.3zM11.6 3c.7-.9 1.2-2 1-3.2-1 0-2.3.7-3 1.6-.7.8-1.2 2-1.1 3.1 1.2.1 2.3-.6 3.1-1.5z" /></svg>
        Continue with Apple
      </button>}
    </div>
  );

  const kindCards = (
    <div className="grid gap-2.5" role="radiogroup" aria-label="Account type">
      {[
        ['business', Building2, 'Business', 'For my company or team', [[MessagesSquare, 'Chat'], [Video, 'Meet'], [GitBranch, 'Pipeline'], [FileText, 'Docs · Sheets · Mail']]],
        ['personal', User, 'Personal', 'Just for me', [[FileText, 'Docs'], [Sheet, 'Sheets'], [Mail, 'Mail']]],
      ].map(([k, Icon, title, sub, feats]) => (
        <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => setKind(k)}
          className={`w-full text-left p-4 rounded-2xl border-2 transition-all cursor-pointer ${kind === k ? 'border-brand-600 dark:border-brand-300 bg-brand-50/70 dark:bg-brand-950/40 shadow-sm' : 'border-slate-200 dark:border-white/10 hover:border-slate-300 dark:hover:border-white/25'}`}>
          <span className="flex items-center gap-3">
            <span className={`w-11 h-11 rounded-xl flex items-center justify-center text-white shrink-0 ${k === 'personal' ? 'bg-gradient-to-br from-[#1d9bd1] to-[#1264a3]' : 'bg-gradient-to-br from-brand-600 to-aub-side'}`}><Icon size={21} /></span>
            <span className="flex-1"><span className="block text-[16px] font-black">{title}</span><span className="block text-[13px] text-slate-500 dark:text-slate-400">{sub}</span></span>
            <span className={`w-5 h-5 rounded-full border-2 flex items-center justify-center transition-colors ${kind === k ? 'border-brand-600 bg-brand-600 dark:border-brand-300 dark:bg-brand-300' : 'border-slate-300 dark:border-white/30'}`}>{kind === k && <Check size={12} className="text-white dark:text-brand-950" />}</span>
          </span>
          <span className="mt-3 flex flex-wrap gap-1.5 pl-14">
            {feats.map(([I, l]) => <span key={l} className="inline-flex items-center gap-1 text-[12px] px-2 py-0.5 rounded-full bg-white dark:bg-white/[0.06] border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300"><I size={11} /> {l}</span>)}
          </span>
        </button>
      ))}
    </div>
  );

  const Heading = ({ icon: I, title, sub }) => (
    <div className="text-center">
      {I && <span className="mx-auto mb-4 w-12 h-12 rounded-2xl bg-brand-50 dark:bg-brand-950/60 text-brand-700 dark:text-brand-200 flex items-center justify-center"><I size={22} /></span>}
      <h1 className="text-[28px] sm:text-[30px] leading-tight font-black tracking-tight">{title}</h1>
      {sub && <p className="mt-2 text-[15px] text-slate-600 dark:text-slate-400">{sub}</p>}
    </div>
  );
  const BackLink = ({ label = 'Use a different email' }) => (
    <button type="button" onClick={back} className="mt-6 mx-auto flex items-center gap-1.5 text-[14px] font-bold text-slate-600 dark:text-slate-300 hover:text-brand-700 dark:hover:text-brand-200 cursor-pointer">
      <ArrowLeft size={15} /> {label}
    </button>
  );
  const Divider = ({ label = 'or' }) => (
    <div className="flex items-center gap-3 my-5 text-[12px] font-bold uppercase tracking-wider text-slate-400"><span className="flex-1 h-px bg-slate-200 dark:bg-white/10" />{label}<span className="flex-1 h-px bg-slate-200 dark:bg-white/10" /></div>
  );
  const Spinner = ({ label }) => <><Loader2 size={18} className="animate-spin" /> {label}</>;
  const PasswordInput = ({ id, value, onChange, autoComplete, placeholder, inputRef }) => (
    <div className="relative">
      <Lock size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
      <input ref={inputRef} id={id} type={showPassword ? 'text' : 'password'} autoComplete={autoComplete} value={value} onChange={onChange} placeholder={placeholder} className={`${field} pl-10 pr-12`} />
      <button type="button" onClick={() => setShowPassword((x) => !x)} aria-label={showPassword ? 'Hide password' : 'Show password'}
        className="absolute inset-y-0 right-0 w-12 flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer">
        {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
      </button>
    </div>
  );

  return (
    <div className="relative h-screen w-full overflow-y-auto lg:overflow-hidden overflow-x-hidden bg-[#f7f4f8] dark:bg-[#121015] text-slate-900 dark:text-white font-sans">
      {/* soft background shapes */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -top-40 -left-32 w-[520px] h-[520px] rounded-full bg-brand-300/30 dark:bg-brand-700/25 blur-3xl" />
        <div className="absolute top-1/3 -right-40 w-[480px] h-[480px] rounded-full bg-[#1d9bd1]/15 dark:bg-[#1d9bd1]/10 blur-3xl" />
        <div className="absolute -bottom-40 left-1/3 w-[460px] h-[460px] rounded-full bg-[#2bac76]/10 dark:bg-[#2bac76]/[0.07] blur-3xl" />
      </div>

      <div className="relative min-h-full lg:h-full flex flex-col">
        <header className="flex items-center justify-between px-5 sm:px-10 h-16 shrink-0">
          <div className="flex items-center gap-2.5">
            <img src="/logo.png" alt="" className="w-9 h-9 rounded-xl bg-white p-1 shadow-sm object-contain" />
            <span className="text-[19px] font-black tracking-tight">{appName()}</span>
          </div>
          <button type="button" onClick={toggleTheme} aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            className="w-10 h-10 flex items-center justify-center rounded-full text-slate-600 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-white/10 cursor-pointer">
            {isDark ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
          </button>
        </header>

        <main className="flex-1 min-h-0 w-full max-w-6xl mx-auto px-4 sm:px-8 py-4 lg:py-0 grid lg:grid-cols-[1.05fr_minmax(0,440px)] gap-10 xl:gap-14 items-center">
          {/* Left: what GBT Office is (large screens) */}
          <section className="hidden lg:block" aria-label="About GBT Office">
            <p className="inline-flex items-center gap-2 text-[13px] font-bold px-3 py-1 rounded-full bg-white/80 dark:bg-white/[0.06] border border-brand-200/60 dark:border-white/10 text-brand-700 dark:text-brand-200">
              <Sparkles size={14} /> One place for your whole team
            </p>
            <h2 className="mt-4 text-[44px] xl:text-[48px] leading-[1.05] font-black tracking-tight">Where your team<br /><span className="bg-gradient-to-r from-brand-700 via-[#a03a8f] to-[#1d9bd1] bg-clip-text text-transparent dark:from-brand-200 dark:via-[#e48cd2] dark:to-[#7cc8ec]">gets work done.</span></h2>
            <p className="mt-3 text-[16px] text-slate-600 dark:text-slate-400 max-w-lg">Chat and meetings, your candidate pipeline, and mail, documents and spreadsheets. Each company gets its own private workspace.</p>

            {/* App preview */}
            <div className="mt-7 relative max-w-[520px] [@media(max-height:780px)]:hidden" aria-hidden="true">
              <div className="rounded-2xl bg-white dark:bg-[#1c1a20] shadow-[0_30px_80px_-20px_rgba(74,21,75,0.35)] border border-black/5 dark:border-white/10 overflow-hidden">
                <div className="flex items-center gap-1.5 px-4 h-9 bg-aub-top"><span className="w-2.5 h-2.5 rounded-full bg-[#ff5f57]" /><span className="w-2.5 h-2.5 rounded-full bg-[#febc2e]" /><span className="w-2.5 h-2.5 rounded-full bg-[#28c840]" /><span className="ml-3 text-[11px] text-white/60">Shareeramtech · # general</span></div>
                <div className="flex">
                  <div className="w-36 bg-aub-side p-3 space-y-1.5 text-[11px] text-white/75">
                    <p className="font-black text-white text-[12px] mb-2">Shareeramtech</p>
                    {['# general', '# sales', '# placements'].map((c, i) => <p key={c} className={`px-2 py-1 rounded ${i === 0 ? 'bg-white/20 text-white font-bold' : ''}`}>{c}</p>)}
                    <p className="pt-2 text-white/50">Direct messages</p>
                    {['Asha R.', 'Ravi K.'].map((n) => <p key={n} className="px-2 py-1 flex items-center gap-1.5"><span className="w-1.5 h-1.5 rounded-full bg-[#2bac76]" />{n}</p>)}
                  </div>
                  <div className="flex-1 p-4 space-y-3.5">
                    {[['AR', 'Asha R.', 'bg-[#e8912d]', 'Two offers signed today 🎉'], ['RK', 'Ravi K.', 'bg-[#1264a3]', 'Moving Priya to Placement. BGC is clear.'], ['MP', 'Maya P.', 'bg-[#2bac76]', 'Updated the rate sheet, it’s in Sheets.']].map(([i, n, c, t]) => (
                      <div key={n} className="flex gap-2.5">
                        <span className={`w-8 h-8 rounded-lg ${c} text-white text-[11px] font-black flex items-center justify-center shrink-0`}>{i}</span>
                        <span><span className="block text-[12px] font-black">{n} <span className="font-normal text-slate-400">10:4{i.length}</span></span><span className="block text-[12px] text-slate-600 dark:text-slate-300">{t}</span></span>
                      </div>
                    ))}
                    <div className="h-9 rounded-lg border border-slate-200 dark:border-white/10 px-3 flex items-center text-[12px] text-slate-400">Message # general</div>
                  </div>
                </div>
              </div>
              {/* floating cards */}
              <div className="absolute -right-8 -top-6 w-48 rounded-xl bg-white dark:bg-[#232028] shadow-xl border border-black/5 dark:border-white/10 p-3">
                <p className="text-[11px] font-bold text-slate-500 mb-2 flex items-center gap-1"><GitBranch size={12} /> Pipeline</p>
                {[['Sales', 'w-[80%]', 'bg-brand-600'], ['Marketing', 'w-[55%]', 'bg-[#1d9bd1]'], ['Placed', 'w-[30%]', 'bg-[#2bac76]']].map(([l, w, c]) => (
                  <div key={l} className="mb-1.5"><p className="text-[10px] text-slate-500">{l}</p><div className="h-1.5 rounded-full bg-slate-100 dark:bg-white/10"><div className={`h-full rounded-full ${w} ${c}`} /></div></div>
                ))}
              </div>
              <div className="absolute -left-8 -bottom-7 rounded-xl bg-white dark:bg-[#232028] shadow-xl border border-black/5 dark:border-white/10 px-3 py-2.5 flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-lg bg-[#e01e5a] text-white flex items-center justify-center"><Mail size={15} /></span>
                <span className="text-[12px]"><span className="block font-black">3 new emails</span><span className="text-slate-500">Offer letter.docx attached</span></span>
              </div>
            </div>

            <ul className="mt-10 [@media(max-height:780px)]:mt-6 grid grid-cols-3 gap-4 max-w-xl text-[13px]">
              {[[ShieldCheck, 'Private', 'Every company’s data is kept apart'], [Video, 'Calls & Meet', 'Voice, video and screen share'], [FileText, 'Office files', 'Opens Word and Excel']].map(([I, t, d]) => (
                <li key={t}><I size={18} className="text-brand-700 dark:text-brand-200" /><p className="mt-1.5 font-black">{t}</p><p className="text-slate-500 dark:text-slate-400">{d}</p></li>
              ))}
            </ul>
          </section>

          {/* Right: the sign-in card */}
          <section className="w-full max-w-[460px] mx-auto lg:mx-0" aria-live="polite">
            <div className="rounded-[28px] bg-white/95 dark:bg-[#1c1a20]/95 backdrop-blur border border-black/[0.06] dark:border-white/10 shadow-[0_24px_70px_-24px_rgba(74,21,75,0.35)] p-6 sm:p-8 lg:max-h-[calc(100vh-128px)] lg:overflow-y-auto no-scrollbar">
              {step === 'start' && (
                <>
                  <Heading title={`Sign in to ${appName()}`} sub={appMode() ? `${appMode().tagline}. Use your GBT Office account.` : 'We’ll find the workspaces you belong to.'} />
                  {recent.length > 0 && (
                    <div className="mt-6" aria-label="Recently used on this device">
                      <p className="text-[12px] font-bold uppercase tracking-wider text-slate-400 mb-2">Continue as</p>
                      <ul className="space-y-2">
                        {recent.map((a) => (
                          <li key={`${a.workspace_id}-${a.username}`} className="relative group">
                            <AccountCard a={a} onClick={() => { setIdentifier(a.identifier); setAccounts([a]); choose(a); }} />
                            <button type="button" onClick={() => forgetRecent(a)} aria-label={`Remove ${a.name} from this device`} title="Remove from this device"
                              className="absolute right-10 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-800 hover:bg-slate-100 dark:hover:bg-white/10 dark:hover:text-white opacity-0 group-hover:opacity-100 focus:opacity-100 cursor-pointer"><X size={14} /></button>
                          </li>
                        ))}
                      </ul>
                      <Divider label="or use another account" />
                    </div>
                  )}
                  <div className={recent.length ? '' : 'mt-7'}>{socialButtons}</div>
                  <Divider />
                  <form onSubmit={lookup} className="space-y-3">
                    <label htmlFor="gbt-ident" className="sr-only">Email address or username</label>
                    <div className="relative">
                      <AtSign size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                      <input id="gbt-ident" type="text" inputMode="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="username"
                        value={identifier} onChange={(e) => setIdentifier(e.target.value)} placeholder="name@work-email.com or username" className={`${field} pl-10`} />
                    </div>
                    <button type="submit" disabled={busy} className={primary}>{busy ? <Spinner label="Checking…" /> : <>Continue with email <ArrowRight size={16} /></>}</button>
                  </form>
                </>
              )}

              {step === 'desktop' && desk && (
                <>
                  <Heading icon={Sparkles} title="Finish in your browser" sub="We opened your browser so you can sign in with Google." />
                  <p className="mt-6 text-center text-[14px] text-slate-600 dark:text-slate-400">Check that the browser shows this code:</p>
                  <p className="mt-2 text-center text-[34px] font-black tracking-[0.15em] font-mono text-brand-700 dark:text-brand-200" aria-label={`Code ${desk.code}`}>{desk.code}</p>
                  <p className="mt-5 flex items-center justify-center gap-2 text-[14px] text-slate-500"><Loader2 size={16} className="animate-spin" /> Waiting for you to sign in…</p>
                  <button type="button" onClick={() => window.open(deskUrl(desk), '_blank')} className="mt-5 w-full h-11 rounded-xl border border-slate-300 dark:border-white/15 font-bold text-[14px] hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer">Open the browser again</button>
                  <button type="button" onClick={() => { setDesk(null); back(); }} className="mt-4 mx-auto flex items-center gap-1.5 text-[14px] font-bold text-slate-600 dark:text-slate-300 hover:text-brand-700 cursor-pointer"><ArrowLeft size={15} /> Cancel</button>
                </>
              )}

              {step === 'accounts' && (
                <>
                  <Heading icon={Building2} title="Choose a workspace" sub={<>Workspaces for <b className="text-slate-800 dark:text-slate-200">{identifier.trim()}</b></>} />
                  <ul className="mt-6 space-y-2">{accounts.map((a) => <li key={`${a.workspace_id}-${a.username}`}><AccountCard a={a} onClick={() => choose(a)} /></li>)}</ul>
                  <BackLink />
                </>
              )}

              {step === 'password' && chosen && (
                <>
                  <Heading title="Welcome back" sub="Enter your password to continue." />
                  <div className="mt-6"><AccountCard a={chosen} right={<Check size={18} className="text-ok-600 shrink-0" aria-label="account found" />} /></div>
                  {chosen.has_password === false ? (
                    <div className="mt-5">
                      <p className="mb-4 text-[14px] text-slate-600 dark:text-slate-400 text-center"><KeyRound size={15} className="inline mr-1 -mt-0.5" /> This account signs in with Google or Apple.</p>
                      {socialButtons}
                    </div>
                  ) : (
                    <form onSubmit={signIn} className="mt-5 space-y-3" autoComplete="on">
                      <input type="text" name="username" autoComplete="username" value={chosen.username || identifier} readOnly hidden />
                      <label htmlFor="gbt-login-pass" className="sr-only">Password</label>
                      {PasswordInput({ id: 'gbt-login-pass', value: password, onChange: (e) => setPassword(e.target.value), autoComplete: 'current-password', placeholder: 'Password', inputRef: passRef })}
                      <button type="submit" disabled={busy} className={primary}>{busy ? <Spinner label="Signing in…" /> : <>Sign in <ArrowRight size={16} /></>}</button>
                      <button type="button" onClick={() => navigate('/CPassword')} className="w-full text-center text-[14px] font-bold text-brand-700 dark:text-brand-200 hover:underline cursor-pointer">Forgot your password?</button>
                    </form>
                  )}
                  <BackLink label={accounts.length > 1 ? 'Choose another workspace' : 'Use a different account'} />
                </>
              )}

              {step === 'notfound' && (
                <>
                  <Heading icon={Sparkles} title="You’re new here" sub={<>No GBT Office account uses <b className="text-slate-800 dark:text-slate-200">{identifier.trim()}</b> yet.</>} />
                  <button type="button" onClick={startCreate} className={`${primary} mt-7`}><Plus size={17} /> Create a new workspace</button>
                  <p className="mt-2 text-center text-[13px] text-slate-500">For your company (you’ll be its Admin) or just for you.</p>
                  <Divider label="or continue with" />
                  {socialButtons}
                  <p className="mt-5 text-center text-[13px] text-slate-500">Joining your company’s workspace? Ask its Admin to add you, then sign in.</p>
                  <BackLink label="Try another email" />
                </>
              )}

              {step === 'pick' && pick && (
                <>
                  <Heading icon={Building2} title="Your workspaces" sub={pick.email ? <>Signed in as <b className="text-slate-800 dark:text-slate-200">{pick.email}</b></> : 'Choose one to open.'} />
                  <ul className="mt-6 space-y-2">
                    {pick.accounts.map((a) => (
                      <li key={`${a.workspace_id}-${a.username}`}>
                        <AccountCard a={a} onClick={() => social({ pick_token: pick.pick_token, workspace_id: a.workspace_id })}
                          right={<span className="shrink-0 h-8 px-3 rounded-lg bg-brand-700 text-white text-[13px] font-bold inline-flex items-center gap-1">Open <ArrowRight size={13} /></span>} />
                      </li>
                    ))}
                  </ul>
                  {pick.setup_token && (
                    <div className="mt-6 pt-5 border-t border-slate-200 dark:border-white/10 text-center">
                      <p className="text-[13px] text-slate-500">Want to use GBT Office with another team?</p>
                      <button type="button" onClick={pickToSetup} className="mt-2 inline-flex items-center gap-1.5 text-[14px] font-bold text-brand-700 dark:text-brand-200 hover:underline cursor-pointer"><Plus size={15} /> Create a new workspace</button>
                    </div>
                  )}
                  <BackLink label="Use a different account" />
                </>
              )}

              {step === 'setup' && setup && (
                <form onSubmit={createSpace}>
                  <Heading icon={Sparkles} title={`Welcome${setup.name ? `, ${setup.name.split(' ')[0]}` : ''}!`} sub="Create your workspace. How will you use GBT Office?" />
                  {setup.email && <p className="mt-1 text-center text-[13px] text-slate-500">{setup.email}</p>}
                  <div className="mt-6">{kindCards}</div>
                  {kind === 'business' && (
                    <div className="mt-4">
                      <label htmlFor="gbt-company" className="block text-[14px] font-bold mb-1.5">Company or team name</label>
                      <input id="gbt-company" autoFocus value={company} onChange={(e) => setCompany(e.target.value)} maxLength={80} placeholder="e.g. Shareeramtech" className={field} />
                      <p className="mt-1.5 text-[12px] text-slate-500">You’ll be the Admin and can add your team from Users.</p>
                    </div>
                  )}
                  <button type="submit" disabled={busy || !kind} className={`${primary} mt-6`}>{busy ? <Spinner label="Setting up…" /> : <>{kind === 'personal' ? 'Create my space' : 'Create workspace'} <ArrowRight size={16} /></>}</button>
                  <BackLink label="Cancel" />
                </form>
              )}

              {step === 'create' && (
                <form onSubmit={createWorkspace}>
                  <Heading icon={Sparkles} title="Create a new workspace" sub="Set up GBT Office for your company or just for you." />
                  <div className="mt-6">{kindCards}</div>
                  <div className="mt-4 space-y-3">
                    {kind === 'business' && (
                      <div>
                        <label htmlFor="gbt-new-company" className="block text-[14px] font-bold mb-1.5">Company or team name</label>
                        <input id="gbt-new-company" value={company} onChange={(e) => setCompany(e.target.value)} maxLength={80} placeholder="e.g. Shareeramtech" className={field} />
                      </div>
                    )}
                    <div>
                      <label htmlFor="gbt-new-name" className="block text-[14px] font-bold mb-1.5">Your full name</label>
                      <input id="gbt-new-name" autoComplete="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} maxLength={100} className={field} />
                    </div>
                    <div>
                      <label htmlFor="gbt-new-email" className="block text-[14px] font-bold mb-1.5">Work email</label>
                      <input id="gbt-new-email" type="email" autoComplete="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="name@company.com" className={field} />
                    </div>
                    <div>
                      <label htmlFor="gbt-new-pass" className="block text-[14px] font-bold mb-1.5">Password</label>
                      {PasswordInput({ id: 'gbt-new-pass', value: form.password, onChange: (e) => setForm({ ...form, password: e.target.value }), autoComplete: 'new-password', placeholder: 'At least 8 characters, letters and numbers' })}
                    </div>
                  </div>
                  <button type="submit" disabled={busy || !kind} className={`${primary} mt-6`}>{busy ? <Spinner label="Setting up…" /> : <>{kind === 'personal' ? 'Create my space' : 'Create workspace'} <ArrowRight size={16} /></>}</button>
                  <p className="mt-3 text-center text-[12px] text-slate-500">By continuing you agree to the <button type="button" onClick={() => navigate('/Terms')} className="underline cursor-pointer">Terms of use</button> and <button type="button" onClick={() => navigate('/Privacy')} className="underline cursor-pointer">Privacy policy</button>.</p>
                  <BackLink label="Back to sign in" />
                </form>
              )}
            </div>
          </section>
        </main>

        <footer className="relative shrink-0 flex flex-wrap items-center justify-center gap-x-6 gap-y-1 px-4 h-16 text-[13px] text-slate-500">
          <span>© {new Date().getFullYear()} GeniusBridgeTech</span>
          <button type="button" onClick={() => navigate('/Terms')} className="hover:text-slate-900 dark:hover:text-white hover:underline cursor-pointer">Terms of use</button>
          <button type="button" onClick={() => navigate('/Privacy')} className="hover:text-slate-900 dark:hover:text-white hover:underline cursor-pointer">Privacy policy</button>
        </footer>
      </div>
    </div>
  );
}
