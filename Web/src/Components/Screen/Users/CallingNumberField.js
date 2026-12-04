import React, { useEffect, useState } from 'react';
import { api } from '../Office/officeCommon';
import { pretty } from '../../Voice/phone';

/**
 * "Assigned number" for a Calling user: one of the company's Cloud Voice numbers. A number already given to
 * another Calling user can't be picked (the server refuses it too). If the company numbers can't be loaded,
 * the number can be typed instead.
 *   value / onChange: "+17325176440"; userId: the person being edited (their own number stays pickable)
 */
export default function CallingNumberField({ value, onChange, userId, id = 'calling-number' }) {
  const [list, setList] = useState(null); // null loading, [] none, or the numbers
  const [typed, setTyped] = useState(false);

  useEffect(() => {
    let live = true;
    api('getCallingNumbers', {}).then((r) => {
      if (!live) return;
      if (r?.error === 'False' && r.data?.ready) setList(r.data.numbers || []);
      else { setList([]); setTyped(true); }
    }).catch(() => { if (live) { setList([]); setTyped(true); } });
    return () => { live = false; };
  }, []);

  const cls = 'w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-purple-500 outline-none font-mono font-semibold';
  const takenByOther = (n) => n.taken_by && Number(n.taken_by.user_id) !== Number(userId || 0);
  const free = (list || []).filter((n) => !takenByOther(n));

  return (
    <div className="sm:col-span-2">
      <label htmlFor={id} className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">Assigned number *</label>
      {list === null ? (
        <div className={`${cls} text-slate-400 font-sans font-normal`}>Loading the company numbers…</div>
      ) : typed ? (
        <input id={id} type="tel" inputMode="tel" required value={value || ''} onChange={(e) => onChange(e.target.value)}
          placeholder="+1 (732) 517-6440" maxLength={24} className={cls} />
      ) : (
        <select id={id} required value={value || ''} onChange={(e) => onChange(e.target.value)} className={`${cls} cursor-pointer`}>
          <option value="">Choose a number…</option>
          {list.map((n) => (
            <option key={n.number} value={n.number} disabled={takenByOther(n)}>
              {pretty(n.number)}{n.label ? ` · ${n.label}` : ''}{takenByOther(n) ? ` (given to ${n.taken_by.name})` : ''}
            </option>
          ))}
        </select>
      )}
      <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
        {typed
          ? 'The company numbers could not be loaded, so type the number. It must be one of the company numbers in GBT Cloud Voice.'
          : list && list.length === 0
            ? 'There are no company numbers yet. Add one in GBT Cloud Voice first.'
            : free.length === 0
              ? 'Every company number is already given to a Calling user.'
              : 'This person calls only from this number and answers only its calls. One number belongs to one Calling user.'}
      </p>
    </div>
  );
}
