import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Home, X, Loader2, Building2, User, Check, Eye, EyeOff, Palette } from 'lucide-react';
import BrandEditor from './BrandEditor';
import { api } from '../../Screen/Office/officeCommon';
import { getCurrentUserType } from '../../Utils/roles';
import { workspaceName, isPersonal } from '../../Utils/workspace';

/**
 * The workspace menu under the logo at the top of the rail (like Slack): the workspace's name and address, and for
 * Admins only "Add a workspace". The server also checks that the person is an Admin (Api/Route/Login/Auth/Auth.js).
 */
export default function WorkspaceMenu({ home, onHome, children, title }) {
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [branding, setBranding] = useState(false);
  const box = useRef(null);
  const navigate = useNavigate();
  const isAdmin = getCurrentUserType() === 1;
  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc); };
  }, [open]);
  const item = 'w-full flex items-center gap-3 px-3 py-2 rounded-lg text-left text-[14px] text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer';
  return (
    <div ref={box} className="relative">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-haspopup="menu" aria-expanded={open} title={title} aria-label={`${title}: workspace menu`}
        className="w-9 h-9 rounded-lg bg-white p-1 shadow-sm hover:ring-2 hover:ring-white/40 cursor-pointer">
        {children}
      </button>
      {open && (
        <div role="menu" className="absolute left-0 top-11 z-50 w-72 p-2 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e1c26] shadow-2xl">
          <div className="px-3 pt-1.5 pb-2.5 border-b border-slate-100 dark:border-white/10 mb-1">
            <p className="text-[16px] font-black text-slate-900 dark:text-white truncate">{isPersonal() ? 'My space' : workspaceName()}</p>
            <p className="text-[12px] text-slate-500 truncate">{window.location.host}</p>
          </div>
          <button type="button" role="menuitem" className={item} onClick={() => { setOpen(false); onHome?.(); navigate(home); }}>
            <Home size={16} className="text-slate-500" aria-hidden="true" /> Home
          </button>
          {isAdmin && (
            <button type="button" role="menuitem" className={item} onClick={() => { setOpen(false); setAdding(true); }}>
              <span className="w-6 h-6 rounded-md bg-slate-100 dark:bg-white/10 flex items-center justify-center"><Plus size={15} aria-hidden="true" /></span>
              Add a workspace
            </button>
          )}
          {isAdmin && (
            <button type="button" role="menuitem" className={item} onClick={() => { setOpen(false); setBranding(true); }}>
              <span className="w-6 h-6 rounded-md bg-slate-100 dark:bg-white/10 flex items-center justify-center"><Palette size={15} aria-hidden="true" /></span>
              Logo and colours
            </button>
          )}
        </div>
      )}
      {adding && <AddWorkspace onClose={() => setAdding(false)} />}
      {branding && <BrandEditor onClose={() => setBranding(false)} />}
    </div>
  );
}

/** Admin: create another workspace (a company or a personal space) and the account that will own it. */
function AddWorkspace({ onClose }) {
  const [kind, setKind] = useState('business');
  const [company, setCompany] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(null);
  useEffect(() => {
    const esc = (e) => { if (e.key === 'Escape' && !busy) onClose(); };
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [busy, onClose]);
  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (kind === 'business' && company.trim().length < 2) { setError('Enter the company or team name'); return; }
    if (name.trim().length < 2) { setError('Enter the owner’s full name'); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) { setError('Enter a valid email address'); return; }
    if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) { setError('Use at least 8 characters with letters and numbers'); return; }
    setBusy(true);
    const r = await api('createWorkspace', { kind, name: name.trim(), email: email.trim(), password, workspace_name: company.trim() }).catch(() => null);
    setBusy(false);
    if (r?.error !== 'False') { setError(r?.message || 'Could not create the workspace. Try again.'); return; }
    setDone({ name: r.data?.workspace?.name || company.trim(), email: r.data?.owner_email || email.trim() });
  };
  const field = 'w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#16151c] text-[14px] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-800/40';
  const label = 'block text-[13px] font-bold text-slate-800 dark:text-slate-200 mb-1';
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/50" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-labelledby="add-ws-title" className="w-full max-w-md rounded-2xl bg-white dark:bg-[#1e1c26] shadow-2xl p-5 text-slate-900 dark:text-white">
        <div className="flex items-center gap-2">
          <h2 id="add-ws-title" className="text-[18px] font-black">Add a workspace</h2>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Close" className="ml-auto w-8 h-8 rounded-lg flex items-center justify-center hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"><X size={17} /></button>
        </div>
        {done ? (
          <div className="mt-4">
            <p className="flex items-center gap-2 text-[15px] font-bold text-emerald-700 dark:text-emerald-400"><Check size={18} /> {done.name} is ready</p>
            <p className="mt-2 text-[14px] text-slate-600 dark:text-slate-300">Its owner signs in with <b>{done.email}</b> and the password you set, then adds the team from Users. You stay signed in here.</p>
            <button type="button" onClick={onClose} className="mt-5 w-full h-10 rounded-lg bg-brand-800 hover:bg-brand-900 text-white text-[14px] font-bold cursor-pointer">Done</button>
          </div>
        ) : (
          <form onSubmit={submit} className="mt-4 space-y-3">
            <div role="radiogroup" aria-label="Workspace type" className="grid grid-cols-2 gap-2">
              {[['business', Building2, 'Business', 'A company or team'], ['personal', User, 'Personal', 'Just one person']].map(([k, Icon, t, sub]) => (
                <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => setKind(k)}
                  className={`p-3 rounded-xl border-2 text-left cursor-pointer ${kind === k ? 'border-brand-800 bg-brand-800/5 dark:border-fuchsia-300' : 'border-slate-200 dark:border-white/10'}`}>
                  <Icon size={17} aria-hidden="true" />
                  <span className="block mt-1 text-[14px] font-bold">{t}</span>
                  <span className="block text-[12px] text-slate-500">{sub}</span>
                </button>
              ))}
            </div>
            {kind === 'business' && (
              <div><label htmlFor="aw-company" className={label}>Company or team name</label>
                <input id="aw-company" autoFocus value={company} onChange={(e) => setCompany(e.target.value)} maxLength={80} className={field} /></div>
            )}
            <div><label htmlFor="aw-name" className={label}>Owner’s full name</label>
              <input id="aw-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={100} className={field} /></div>
            <div><label htmlFor="aw-email" className={label}>Owner’s email</label>
              <input id="aw-email" type="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@company.com" className={field} /></div>
            <div><label htmlFor="aw-pass" className={label}>Owner’s password</label>
              <div className="relative">
                <input id="aw-pass" type={show ? 'text' : 'password'} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 8 characters, letters and numbers" className={`${field} pr-10`} />
                <button type="button" onClick={() => setShow((v) => !v)} aria-label={show ? 'Hide password' : 'Show password'} className="absolute right-1 top-1 w-8 h-8 flex items-center justify-center text-slate-500 cursor-pointer">{show ? <EyeOff size={16} /> : <Eye size={16} />}</button>
              </div>
              <p className="mt-1 text-[12px] text-slate-500">The owner is the new workspace’s Admin.</p></div>
            {error && <p role="alert" className="text-[13px] font-bold text-rose-700 dark:text-rose-400">{error}</p>}
            <button type="submit" disabled={busy} className="w-full h-10 rounded-lg bg-brand-800 hover:bg-brand-900 disabled:opacity-60 text-white text-[14px] font-bold inline-flex items-center justify-center gap-2 cursor-pointer">
              {busy ? <><Loader2 size={16} className="animate-spin" /> Creating…</> : 'Create workspace'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
