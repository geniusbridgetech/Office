import React, { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { ShieldCheck, ShieldX, Loader2 } from 'lucide-react';
import appConfig from '../../config/appConfig';
import { designById, CardFront, cardSize, LOGO } from './designs';
import { DEFAULTS, toPerson, Scaled } from './IdCards';

/**
 * The page an ID card's QR code opens (no login): the card holder's photo, name, job title and ID number,
 * and whether the card is still good. Nothing private (phone, email, address) is shown.
 */
const base = () => String(appConfig.API_BASE_URL || '').replace(/\/$/, '');
const call = (endpoint, data) => fetch(`${base()}/${endpoint}`, { method: 'POST', headers: { EntryKey: appConfig.ENTRYKEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ data }) })
  .then((r) => r.json()).catch(() => ({ error: 'True', message: 'Cannot reach the server. Check your internet and try again.' }));

export default function IdVerify() {
  const { pathname } = useLocation();
  const token = pathname.replace(/^\/ID\//, '');
  const [state, setState] = useState({ loading: true });
  useEffect(() => {
    let alive = true;
    call('publicIdCard', { token }).then((r) => { if (alive) setState(r?.error === 'False' ? { data: r.data } : { error: r?.message || 'This ID card was not found.' }); });
    return () => { alive = false; };
  }, [token]);

  const d = state.data;
  const settings = d ? { ...DEFAULTS, ...d.settings } : DEFAULTS;
  const person = d ? toPerson(d.person, settings, d.person.photo, 0) : null;
  const design = designById(settings.design);
  const { w, h } = cardSize(design);
  const expired = d && settings.validity !== 'none' && /^\d{4}-\d{2}-\d{2}$/.test(settings.validUntil || '') && new Date(`${settings.validUntil}T23:59:59`) < new Date();
  const active = d && Number(d.person.status) === 1 && !expired;
  const scale = Math.min(1.15, (Math.min(window.innerWidth, 520) - 48) / (w * 3.78));

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-[#15131c] text-slate-900 dark:text-white flex flex-col items-center px-4 py-8">
      <div className="flex items-center gap-2.5">
        <img src={LOGO} alt="" className="w-10 h-10 rounded-lg" />
        <div>
          <div className="text-[17px] font-black leading-tight">{settings.companyName}</div>
          <div className="text-[13px] text-slate-600 dark:text-slate-400">ID card check</div>
        </div>
      </div>

      {state.loading && <p className="mt-10 flex items-center gap-2 text-slate-500"><Loader2 size={16} className="animate-spin" /> Checking this card…</p>}
      {state.error && (
        <div role="alert" className="mt-8 w-full max-w-md rounded-xl border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 p-5 text-center">
          <ShieldX size={34} className="mx-auto text-rose-600" aria-hidden="true" />
          <p className="mt-2 text-[17px] font-black text-rose-700 dark:text-rose-300">Card not found</p>
          <p className="mt-1 text-[14px] text-slate-700 dark:text-slate-300">{state.error}</p>
        </div>
      )}
      {d && (
        <>
          <div role="status" className={`mt-6 w-full max-w-md rounded-xl border p-4 flex items-center gap-3 ${active ? 'border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/10' : 'border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/10'}`}>
            {active ? <ShieldCheck size={30} className="text-emerald-600 shrink-0" aria-hidden="true" /> : <ShieldX size={30} className="text-rose-600 shrink-0" aria-hidden="true" />}
            <div>
              <p className={`text-[16px] font-black ${active ? 'text-emerald-800 dark:text-emerald-300' : 'text-rose-700 dark:text-rose-300'}`}>
                {active ? 'This card is valid' : expired ? 'This card has expired' : 'This card is no longer active'}
              </p>
              <p className="text-[14px] text-slate-700 dark:text-slate-300">
                {person.name} · {person.role} · {person.idNo}{person.valid ? ` · valid until ${person.valid}` : ''}
              </p>
            </div>
          </div>
          <div className="mt-6" style={{ filter: 'drop-shadow(0 8px 18px rgba(0,0,0,.25))' }}>
            <Scaled w={w} h={h} scale={scale}><CardFront design={design} person={person} company={{ name: settings.companyName, tagline: settings.tagline, website: settings.website }} /></Scaled>
          </div>
          <dl className="mt-6 w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1e1c26] divide-y divide-slate-100 dark:divide-slate-700/60 text-[15px]">
            {[['Name', person.name], ['Job title', person.role], ['Type', person.kind], ['Department', person.dept], ['ID number', person.idNo], ['With the company since', person.joined], ['Valid until', person.valid]].filter((r) => r[1]).map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4 px-4 py-2.5"><dt className="text-slate-500">{k}</dt><dd className="font-bold text-right">{v}</dd></div>
            ))}
          </dl>
          <p className="mt-4 max-w-md text-center text-[13px] text-slate-500">If the photo does not match the person holding the card, please tell {settings.companyName}.</p>
        </>
      )}
    </div>
  );
}
