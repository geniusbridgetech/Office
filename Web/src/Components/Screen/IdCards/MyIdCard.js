import React, { useEffect, useRef, useState } from 'react';
import { IdCard, RotateCw } from 'lucide-react';
import { api } from '../Office/officeCommon';
import { designById, CardFront, CardBack, cardSize } from './designs';
import { DEFAULTS, toPerson, Scaled } from './IdCards';

/**
 * Your own ID card, shown in Profile: the same card the Admin prints, with the design, signature and
 * expiry date the Admin chose. "Turn over" shows the back. Scanning its QR code opens your ID page.
 */
export default function MyIdCard() {
  const [d, setD] = useState(null);
  const [back, setBack] = useState(false);
  useEffect(() => {
    let alive = true;
    api('getMyIdCard', {}).then((r) => { if (alive && r?.error === 'False') setD(r.data); }).catch(() => { });
    return () => { alive = false; };
  }, []);
  // the card shrinks to fit the space it has (never larger than real size)
  const holder = useRef(null);
  const [room, setRoom] = useState(0);
  useEffect(() => {
    const el = holder.current;
    if (!el) return undefined;
    const measure = () => setRoom(el.clientWidth);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [d]);
  if (!d) return null;

  const settings = { ...DEFAULTS, ...d.settings };
  // the photo the Admin put on the card; until there is one, your own profile picture on this device
  const photo = d.person.photo || localStorage.getItem('userAvatar') || '';
  const person = toPerson(d.person, settings, photo, d.workspace_id);
  const design = designById(settings.design);
  const { w, h } = cardSize(design);
  const company = {
    name: settings.companyName, tagline: settings.tagline, address: settings.address, phone: settings.phone, email: settings.email,
    website: settings.website, emergency: settings.emergency, foundLine: settings.foundLine, signature: d.signature || '',
  };
  const scale = room ? Math.min(1, room / (w * (96 / 25.4))) : 0.8;

  return (
    <section aria-label="My ID card" className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm p-4 sm:p-5">
      <div className="flex items-center gap-2">
        <IdCard size={18} className="text-brand-600 dark:text-brand-300" aria-hidden="true" />
        <h2 className="flex-1 text-[15px] font-black text-slate-900 dark:text-white">My ID card</h2>
        <button type="button" onClick={() => setBack((v) => !v)} aria-pressed={back}
          className="h-8 px-2.5 rounded-lg border border-slate-300 dark:border-slate-600 text-[13px] font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer inline-flex items-center gap-1.5">
          <RotateCw size={14} aria-hidden="true" /> {back ? 'Show front' : 'Turn over'}
        </button>
      </div>
      <div ref={holder} className="mt-3 flex justify-center overflow-hidden" style={{ filter: 'drop-shadow(0 5px 12px rgba(0,0,0,.2))' }}>
        <Scaled w={w} h={h} scale={scale}>
          {back ? <CardBack design={design} person={person} company={company} /> : <CardFront design={design} person={person} company={company} />}
        </Scaled>
      </div>
      <p className="mt-3 text-[13px] text-slate-500 text-center">
        {person.idNo}{person.valid ? ` · valid until ${person.valid}` : ''}. Scanning the QR code on the back opens your ID page.
      </p>
    </section>
  );
}
