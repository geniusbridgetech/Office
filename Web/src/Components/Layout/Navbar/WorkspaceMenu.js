import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Home, X, Loader2, Building2, User, Check, Eye, EyeOff, Palette } from 'lucide-react';
import BrandEditor from './BrandEditor';
import { api } from '../../Screen/Office/officeCommon';
import { getCurrentUserType } from '../../Utils/roles';
import { workspaceName, isPersonal, workspaceId, openSignedIn } from '../../Utils/workspace';
import { WORKSPACE_CATEGORIES } from '../../Utils/workspaceCategories';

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
  // my workspaces: this one, and the ones my account is linked to (the ones I created)
  const [mine, setMine] = useState([]);
  const [switching, setSwitching] = useState(0);
  useEffect(() => {
    if (!open) return;
    api('getMyWorkspaces', {}).then((r) => { if (r?.error === 'False') setMine(r.data || []); }).catch(() => {});
  }, [open]);
  const switchTo = async (id) => {
    setSwitching(id);
    const r = await api('switchWorkspace', { workspace_id: id }).catch(() => null);
    if (r?.error === 'False' && r.token) { openSignedIn(r); return; }
    setSwitching(0);
    window.alert(r?.message || 'Could not open that workspace');
  };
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
          {mine.length > 1 && (
            <div className="pb-1 mb-1 border-b border-slate-100 dark:border-white/10">
              <p className="px-3 pt-1 pb-1 text-[11px] font-bold uppercase tracking-wide text-slate-500">Your workspaces</p>
              {mine.map((w) => (
                <button key={w.id} type="button" role="menuitem" disabled={!!switching} aria-current={w.current || w.id === workspaceId() ? 'true' : undefined} aria-label={w.current ? `${w.name} (open now)` : `Switch to ${w.name}`}
                  onClick={() => { if (!w.current) switchTo(w.id); }} className={`${item} ${w.current ? 'cursor-default' : ''}`}>
                  <span aria-hidden="true" className={`w-7 h-7 rounded-lg flex items-center justify-center text-white text-[12px] font-black shrink-0 ${w.kind === 'personal' ? 'bg-gradient-to-br from-[#0891b2] to-[#2563c9]' : 'bg-gradient-to-br from-brand-600 to-brand-900'}`}>
                    {String(w.name || '?').trim().split(/\s+/).slice(0, 2).map((p) => p[0]).join('').toUpperCase()}
                  </span>
                  <span className="flex-1 min-w-0 truncate">{w.name}</span>
                  {w.current ? <Check size={16} className="text-brand-800 dark:text-fuchsia-300 shrink-0" aria-label="Open now" />
                    : switching === w.id ? <Loader2 size={15} className="animate-spin text-slate-400 shrink-0" aria-label="Opening" /> : null}
                </button>
              ))}
            </div>
          )}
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
  const [cats, setCats] = useState([]);
  const toggleCat = (id) => setCats((v) => (v.includes(id) ? v.filter((c) => c !== id) : [...v, id]));
  const [company, setCompany] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(null);
  const [opening, setOpening] = useState(false);
  const openNew = async () => {
    setOpening(true);
    const r = await api('switchWorkspace', { workspace_id: done.id }).catch(() => null);
    if (r?.error === 'False' && r.token) { openSignedIn(r); return; }
    setOpening(false);
    setError(r?.message || 'Could not open the workspace. Use the workspace menu.');
  };
  useEffect(() => {
    const esc = (e) => { if (e.key === 'Escape' && !busy) onClose(); };
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [busy, onClose]);
  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (kind === 'business' && !cats.length) { setError('Choose what the workspace is for'); return; }
    if (kind === 'business' && company.trim().length < 2) { setError('Enter the company or team name'); return; }
    if (name.trim().length < 2) { setError('Enter the owner’s full name'); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) { setError('Enter a valid email address'); return; }
    if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) { setError('Use at least 8 characters with letters and numbers'); return; }
    setBusy(true);
    const r = await api('createWorkspace', { kind, name: name.trim(), email: email.trim(), password, workspace_name: company.trim(), categories: kind === 'business' ? cats : [] }).catch(() => null);
    setBusy(false);
    if (r?.error !== 'False') { setError(r?.message || 'Could not create the workspace. Try again.'); return; }
    setDone({ id: r.data?.workspace?.id, name: r.data?.workspace?.name || company.trim(), email: r.data?.owner_email || email.trim(), cats: r.data?.workspace?.categories || [] });
  };
  const field = 'w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#16151c] text-[14px] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-800/40';
  const label = 'block text-[13px] font-bold text-slate-800 dark:text-slate-200 mb-1';
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/50" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-labelledby="add-ws-title" className={`w-full ${kind === 'business' && !done ? 'max-w-3xl' : 'max-w-md'} max-h-[calc(100vh-2rem)] overflow-y-auto rounded-2xl bg-white dark:bg-[#1e1c26] shadow-2xl p-5 text-slate-900 dark:text-white`}>
        <div className="flex items-center gap-2">
          <h2 id="add-ws-title" className="text-[18px] font-black">Add a workspace</h2>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Close" className="ml-auto w-8 h-8 rounded-lg flex items-center justify-center hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"><X size={17} /></button>
        </div>
        {done ? (
          <div className="mt-4">
            <p className="flex items-center gap-2 text-[15px] font-bold text-emerald-700 dark:text-emerald-400"><Check size={18} /> {done.name} is ready</p>
            {done.cats.length > 0 && (
              <p className="mt-2 flex flex-wrap gap-1.5">
                {WORKSPACE_CATEGORIES.filter((c) => done.cats.includes(c.id)).map((c) => (
                  <span key={c.id} className={`inline-flex items-center gap-1 h-7 px-2.5 rounded-full border text-[12px] font-bold ${c.tone}`}><c.icon size={13} aria-hidden="true" /> {c.title}</span>
                ))}
              </p>
            )}
            <p className="mt-2 text-[14px] text-slate-600 dark:text-slate-300">Its owner signs in with <b>{done.email}</b> and the password you set. You are an Admin there too: open it from the workspace menu at any time.</p>
            <div className="mt-5 grid grid-cols-2 gap-2">
              <button type="button" onClick={onClose} className="h-10 rounded-lg border border-slate-200 dark:border-white/15 hover:bg-slate-50 dark:hover:bg-white/10 text-[14px] font-bold cursor-pointer">Stay here</button>
              <button type="button" disabled={opening || !done.id} onClick={openNew} className="h-10 rounded-lg bg-brand-800 hover:bg-brand-900 disabled:opacity-60 text-white text-[14px] font-bold inline-flex items-center justify-center gap-2 cursor-pointer">
                {opening ? <Loader2 size={16} className="animate-spin" /> : null} Open {done.name}
              </button>
            </div>
            {error && <p role="alert" className="mt-2 text-[13px] font-bold text-rose-700 dark:text-rose-400">{error}</p>}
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
              <fieldset>
                <legend className="flex items-baseline gap-2 w-full mb-1.5">
                  <span className="text-[13px] font-bold text-slate-800 dark:text-slate-200">What is this workspace for?</span>
                  <span className="text-[12px] text-slate-500">Pick one or more. Its menu shows only these.</span>
                  {cats.length > 0 && <span className="ml-auto text-[12px] font-bold text-brand-800 dark:text-fuchsia-300">{cats.length} chosen</span>}
                </legend>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {WORKSPACE_CATEGORIES.map((c) => {
                    const on = cats.includes(c.id);
                    const Icon = c.icon;
                    return (
                      <button key={c.id} type="button" role="checkbox" aria-checked={on} onClick={() => toggleCat(c.id)}
                        className={`relative p-3.5 rounded-2xl border text-left bg-white dark:bg-[#16151c] cursor-pointer transition-[border-color,box-shadow,transform] duration-150 active:scale-[0.98] ${on ? 'border-brand-800 ring-2 ring-brand-800/25 shadow-md dark:border-fuchsia-300 dark:ring-fuchsia-300/25' : 'border-slate-200 dark:border-white/10 shadow-[0_2px_8px_rgba(15,23,42,0.05)] hover:border-slate-300 dark:hover:border-white/20'}`}>
                        <span className={`w-11 h-11 rounded-xl border flex items-center justify-center ${c.tone}`}><Icon size={21} strokeWidth={1.8} aria-hidden="true" /></span>
                        <span className={`absolute top-3 right-3 w-5 h-5 rounded-full flex items-center justify-center ${on ? 'bg-brand-800 dark:bg-fuchsia-300 text-white dark:text-[#1e1c26]' : 'border-2 border-slate-300 dark:border-white/20'}`} aria-hidden="true">{on && <Check size={13} strokeWidth={3} />}</span>
                        <span className="block mt-2.5 text-[15px] font-black text-slate-900 dark:text-white">{c.title}</span>
                        <span className="block text-[12.5px] leading-snug text-slate-500 dark:text-slate-400">{c.sub}</span>
                      </button>
                    );
                  })}
                </div>
              </fieldset>
            )}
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
