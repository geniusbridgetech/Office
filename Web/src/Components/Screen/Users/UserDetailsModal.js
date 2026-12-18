import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X, Phone, MessageSquare, Mail, CheckCircle2, UserRound } from 'lucide-react';
import { softCard } from '../../Utils/PageHero';

/** The order the option groups are shown in; an item names its group with `group`. */
const GROUPS = [
  ['documents', 'Documents'],
  ['work', 'Work'],
  ['contact', 'Contact'],
  ['account', 'Account'],
];

/**
 * The "More details" window for one person on the Users page: their main details at the top and every
 * option from the row's ⋮ menu as big tiles, grouped. `items` is the same list the ⋮ menu uses
 * ({ key, label, Icon, onClick, show, disabled, tone, group, hint }); picking one closes this window first,
 * exactly like picking it in the ⋮ menu, so the option's own window opens on its own.
 * A full-screen sheet on phones (.pop / .pop-panel), a centred window on bigger screens. Esc and a click outside close it.
 */
export default function UserDetailsModal({ user, roleBadge, department, facts = [], linkedAccounts = [], items, onClose, onToggleStatus }) {
  const who = user.name || user.username;
  const active = Number(user.status) === 1;
  const isVerified = user.is_verified === 1 || user.is_verified === true;
  const visible = items.filter((i) => i.show !== false);
  const downInside = useRef(false); // a press that started inside the window and ended outside (text drag) must not close it

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const pick = (i) => { onClose(); i.onClick(); };
  const quick = 'inline-flex items-center gap-1.5 h-9 px-3 rounded-xl bg-white/10 hover:bg-white/20 text-white text-[13px] font-bold whitespace-nowrap cursor-pointer';

  return createPortal(
    <div className="pop fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-950/55 backdrop-blur-[2px]" onMouseDown={(e) => { downInside.current = e.target !== e.currentTarget; }}
      onClick={(e) => { if (e.target === e.currentTarget && !downInside.current) onClose(); downInside.current = false; }}>
      <div role="dialog" aria-modal="true" aria-label={`${who}: details and options`}
        className="pop-panel w-full max-w-[720px] max-h-[90vh] flex flex-col bg-[#f8f8f8] dark:bg-[#16151c] rounded-3xl shadow-2xl overflow-hidden text-left">

        {/* the person: same brand card look as the page heroes */}
        <header className="relative overflow-hidden shrink-0 bg-gradient-to-br from-brand-800 via-brand-plum to-brand-900 text-white px-5 py-5 sm:px-6">
          <span aria-hidden="true" className="pointer-events-none absolute -top-28 -right-16 w-[240px] h-[240px] rounded-full bg-white/[0.08]" />
          <div className="relative flex items-start gap-3.5">
            <span className="w-14 h-14 rounded-2xl bg-white/[0.16] text-white flex items-center justify-center text-[22px] font-black uppercase shrink-0" aria-hidden="true">
              {(who || 'U').charAt(0)}
            </span>
            <div className="flex-1 min-w-0">
              <h2 className="text-[20px] sm:text-[22px] leading-tight font-black flex items-center gap-1.5 min-w-0">
                <span className="truncate">{who}</span>
                {isVerified && <CheckCircle2 size={17} className="text-emerald-300 shrink-0" aria-label="KYC verified" />}
              </h2>
              <p className="mt-0.5 text-[13.5px] text-white/80 font-mono truncate">@{user.username}{department ? ` · ${department}` : ''}</p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <span className="[&>span]:!bg-white [&>span]:!border-transparent">{roleBadge}</span>
                {onToggleStatus ? (
                  <button type="button" onClick={() => { onClose(); onToggleStatus(); }}
                    title={active ? 'Click to deactivate' : 'Click to activate'}
                    className={`pop-keep px-2.5 py-0.5 rounded-full text-[11px] font-black cursor-pointer ${active ? 'bg-emerald-400/90 text-emerald-950 hover:bg-emerald-300' : 'bg-white/25 text-white hover:bg-white/35'}`}>
                    {active ? 'Active' : 'Deactivated'}
                  </button>
                ) : (
                  <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-black ${active ? 'bg-emerald-400/90 text-emerald-950' : 'bg-white/25 text-white'}`}>{active ? 'Active' : 'Deactivated'}</span>
                )}
              </div>
            </div>
            <button type="button" onClick={onClose} aria-label="Close" className="pop-keep w-10 h-10 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center shrink-0 cursor-pointer">
              <X size={20} />
            </button>
          </div>

          {/* call, WhatsApp, email */}
          {(user.mobile || user.email) && (
            <div className="relative mt-4 flex flex-wrap gap-2">
              {user.mobile && <a href={`tel:${user.mobile}`} className={quick}><Phone size={15} /> Call</a>}
              {user.mobile && <a href={`https://wa.me/${String(user.mobile).replace(/[^0-9]/g, '')}`} target="_blank" rel="noreferrer" className={quick}><MessageSquare size={15} /> WhatsApp</a>}
              {user.email && <a href={`mailto:${user.email}`} className={quick}><Mail size={15} /> Email</a>}
            </div>
          )}
        </header>

        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-4">
          {/* main details */}
          <dl className={`${softCard} grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-3 p-4`}>
            {[
              ['Mobile', user.mobile || 'No phone number'],
              ['Email', user.email || 'No email'],
              ...facts,
            ].map(([k, v]) => (
              <div key={k} className="min-w-0">
                <dt className="text-[11.5px] font-bold uppercase tracking-wide text-slate-400">{k}</dt>
                <dd className="mt-0.5 text-[14px] font-bold text-slate-800 dark:text-slate-200 break-words">{v}</dd>
              </div>
            ))}
            {linkedAccounts.length > 0 && (
              <div className="sm:col-span-2 min-w-0">
                <dt className="text-[11.5px] font-bold uppercase tracking-wide text-slate-400">Linked accounts</dt>
                <dd className="mt-1 flex flex-wrap gap-1.5">
                  {linkedAccounts.map((acc, i) => (
                    <span key={i} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[12px] bg-brand-600/10 text-brand-800 dark:bg-white/10 dark:text-white">
                      <span className="opacity-70">{acc.platform || 'ID'}:</span><b className="truncate max-w-[180px]">{acc.handle}</b>
                    </span>
                  ))}
                </dd>
              </div>
            )}
          </dl>

          {/* every option, grouped */}
          {GROUPS.map(([g, title]) => {
            const list = visible.filter((i) => (i.group || 'account') === g);
            if (!list.length) return null;
            return (
              <section key={g}>
                <h3 className="px-1 mb-2 text-[12px] font-black uppercase tracking-wide text-slate-500 dark:text-slate-400">{title}</h3>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {list.map((i) => (
                    <button key={i.key} type="button" disabled={i.disabled} onClick={() => pick(i)}
                      className={`${softCard} group flex items-center gap-3 p-3 min-h-[64px] text-left cursor-pointer transition-colors hover:border-brand-600/50 hover:bg-brand-600/[0.04] disabled:opacity-50 disabled:cursor-not-allowed`}>
                      <span className="w-10 h-10 rounded-xl bg-brand-600/10 text-brand-600 dark:bg-white/10 dark:text-white flex items-center justify-center shrink-0 group-hover:bg-brand-600 group-hover:text-white transition-colors">
                        <i.Icon size={19} />
                      </span>
                      <span className="flex-1 min-w-0">
                        <span className={`block text-[13.5px] font-black leading-tight ${i.tone || 'text-slate-800 dark:text-slate-100'}`}>{i.label}</span>
                        {i.hint && <span className="block mt-0.5 text-[11.5px] font-semibold text-slate-500 dark:text-slate-400 leading-snug">{i.hint}</span>}
                      </span>
                    </button>
                  ))}
                </div>
              </section>
            );
          })}
          {!visible.length && (
            <p className="flex items-center gap-2 text-[13px] font-bold text-slate-500"><UserRound size={16} /> No options for this person.</p>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
