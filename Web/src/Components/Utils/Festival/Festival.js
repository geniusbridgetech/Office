import React, { createContext, useContext, useEffect, useState } from 'react';
import { useWorkspaceBrand } from '../workspaceBrand';
import { X } from 'lucide-react';
import { api } from '../../Screen/Office/officeCommon';

/**
 * Festival themes. Around a festival (by default a week before to a week after; Admin can change it on the
 * Festivals page) the app shows a small festival picture on the logo, a greeting banner and the festival's colours.
 */
const FestivalContext = createContext(null);
export const useFestival = () => useContext(FestivalContext);

const pad = (n) => String(n).padStart(2, '0');
const localToday = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

export function FestivalProvider({ children }) {
  const [festival, setFestival] = useState(null);
  useEffect(() => {
    let alive = true;
    const today = localToday();
    // Asked once a day per browser (the answer only changes from day to day)
    try {
      const cached = JSON.parse(sessionStorage.getItem('gbtFestival') || 'null');
      if (cached && cached.today === today) { setFestival(cached.festival); return undefined; }
    } catch { /* ask again */ }
    api('getActiveFestival', { today }).then((r) => {
      if (!alive || r?.error !== 'False') return;
      setFestival(r.data.festival || null);
      try { sessionStorage.setItem('gbtFestival', JSON.stringify({ today, festival: r.data.festival || null })); } catch { /* not kept */ }
    });
    const onChanged = () => { try { sessionStorage.removeItem('gbtFestival'); } catch { /* ignore */ } };
    window.addEventListener('gbt_festivals_changed', onChanged);
    return () => { alive = false; window.removeEventListener('gbt_festivals_changed', onChanged); };
  }, []);
  return <FestivalContext.Provider value={festival}>{children}</FestivalContext.Provider>;
}

/* ------------------------------------------------------------------ pictures (24 × 24) */
const P = {
  diya: (c1, c2) => (<><path d="M3 13h18c0 4-4 7-9 7s-9-3-9-7z" fill={c1} /><path d="M12 3c2 3 3 5 1.6 7.2-.5.8-2.7.8-3.2 0C9 8 10 6 12 3z" fill={c2} /><path d="M12 6.5c.8 1.2 1 2.2.4 3-.3.3-.6.3-.8 0-.6-.8-.4-1.8.4-3z" fill="#fff3bf" /></>),
  holi: (c1, c2) => (<><circle cx="8" cy="9" r="5" fill={c1} opacity=".9" /><circle cx="16" cy="9" r="4.5" fill={c2} opacity=".9" /><circle cx="12" cy="15.5" r="5" fill="#ffd43b" opacity=".9" /></>),
  kite: (c1, c2) => (<><path d="M12 2l7 8-7 8-7-8z" fill={c1} /><path d="M12 2v16M5 10h14" stroke={c2} strokeWidth="1.4" /><path d="M12 18c-1 2 1 2.5 0 4" stroke={c2} strokeWidth="1.4" fill="none" /></>),
  tricolor: () => (<><rect x="2" y="5" width="20" height="4.7" fill="#ff9933" /><rect x="2" y="9.7" width="20" height="4.6" fill="#ffffff" /><rect x="2" y="14.3" width="20" height="4.7" fill="#138808" /><circle cx="12" cy="12" r="1.9" fill="none" stroke="#000080" strokeWidth=".8" /></>),
  usflag: () => (<><rect x="2" y="5" width="20" height="14" fill="#fff" />{[0, 2, 4, 6].map((i) => <rect key={i} x="2" y={5 + i * 2} width="20" height="2" fill="#b22234" />)}<rect x="2" y="5" width="9" height="7" fill="#3c3b6e" /><circle cx="4.5" cy="7.3" r=".6" fill="#fff" /><circle cx="7.5" cy="7.3" r=".6" fill="#fff" /><circle cx="6" cy="9.7" r=".6" fill="#fff" /></>),
  tree: (c1, c2) => (<><path d="M12 2l5 7h-2.5l4 6h-3l3.5 4h-14L8.5 15h-3l4-6H7z" fill={c2} /><rect x="10.8" y="19" width="2.4" height="3" fill="#8b5a2b" /><circle cx="12" cy="2.6" r="1.4" fill="#ffd43b" /><circle cx="10" cy="12" r=".9" fill={c1} /><circle cx="14" cy="15.5" r=".9" fill={c1} /></>),
  pumpkin: (c1, c2) => (<><ellipse cx="12" cy="14" rx="9" ry="7" fill={c1} /><path d="M12 7c0 4 0 9 0 14M7.5 8.5c-1.5 3-1.5 8 0 11M16.5 8.5c1.5 3 1.5 8 0 11" stroke="#c2410c" strokeWidth="1" fill="none" /><path d="M12 7c0-2 1-3.5 3-4" stroke={c2} strokeWidth="1.8" fill="none" /></>),
  leaf: (c1, c2) => (<><path d="M12 2l1.6 4 3.4-2-1 4 4 .4-3 3 2.5 3-4-.6.4 4L12 15l-3.9 2.8.4-4-4 .6L7 11.4 4 8.4 8 8 7 4l3.4 2z" fill={c1} /><path d="M12 15v7" stroke={c2} strokeWidth="1.6" /></>),
  heart: (c1) => (<path d="M12 21s-8-5.2-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.8-8 11-8 11z" fill={c1} />),
  moon: (c1, c2) => (<><path d="M15 3a9 9 0 1 0 6 15.5A7.5 7.5 0 0 1 15 3z" fill={c2} /><path d="M18 6l.8 1.8 1.9.2-1.4 1.3.4 1.9-1.7-1-1.7 1 .4-1.9-1.4-1.3 1.9-.2z" fill={c1} /></>),
  rakhi: (c1, c2) => (<><path d="M2 12h20" stroke={c2} strokeWidth="1.6" /><circle cx="12" cy="12" r="5" fill={c1} /><circle cx="12" cy="12" r="2.4" fill="#ffd43b" />{[0, 60, 120, 180, 240, 300].map((a) => <circle key={a} cx={12 + 6.6 * Math.cos((a * Math.PI) / 180)} cy={12 + 6.6 * Math.sin((a * Math.PI) / 180)} r="1.3" fill={c2} />)}</>),
  shamrock: (c1) => (<><circle cx="12" cy="7.5" r="3.6" fill={c1} /><circle cx="7.6" cy="12.5" r="3.6" fill={c1} /><circle cx="16.4" cy="12.5" r="3.6" fill={c1} /><path d="M12 13c0 4 1 6 3 8" stroke={c1} strokeWidth="1.6" fill="none" /></>),
  egg: (c1, c2) => (<><path d="M12 2.5c4 0 7 6 7 11a7 7 0 0 1-14 0c0-5 3-11 7-11z" fill={c1} /><path d="M5.4 12l2.2-1.5 2.2 1.5 2.2-1.5 2.2 1.5 2.2-1.5 2.2 1.5" stroke={c2} strokeWidth="1.4" fill="none" /><circle cx="12" cy="16.5" r="1.3" fill={c2} /></>),
  fireworks: (c1, c2) => (<>{[0, 45, 90, 135, 180, 225, 270, 315].map((a, i) => <path key={a} d={`M12 12L${12 + 9 * Math.cos((a * Math.PI) / 180)} ${12 + 9 * Math.sin((a * Math.PI) / 180)}`} stroke={i % 2 ? c2 : c1} strokeWidth="1.8" strokeLinecap="round" />)}<circle cx="12" cy="12" r="2" fill="#fff3bf" /></>),
  flower: (c1, c2) => (<>{[0, 60, 120, 180, 240, 300].map((a) => <ellipse key={a} cx="12" cy="6.5" rx="3" ry="4.5" fill={c1} transform={`rotate(${a} 12 12)`} />)}<circle cx="12" cy="12" r="3" fill={c2} /></>),
  star: (c1, c2) => (<path d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5L2.5 9.4l6.6-.9z" fill={c1} stroke={c2} strokeWidth="1" />),
  flame: (c1, c2) => (<><path d="M12 2c3 4 6 6.5 6 11a6 6 0 0 1-12 0c0-3 1.5-4.5 3-6 0 2 1 3 2 3 0-3-.5-5 1-8z" fill={c1} /><path d="M12 12c1.5 2 2.5 3 2.5 4.8a2.5 2.5 0 0 1-5 0c0-1.5 1-2.6 2.5-4.8z" fill={c2} /></>),
};
export const FESTIVAL_ICONS = Object.keys(P);

export function FestivalIcon({ icon, c1 = '#9b4dca', c2 = '#e0457b', size = 24, title }) {
  const draw = P[icon] || P.star;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : true}>
      {draw(c1, c2)}
    </svg>
  );
}

/** The app logo, wearing the festival: a ring in its colours and its picture in the corner. */
export function FestivalLogo({ className = '', imgClass = 'w-full h-full object-contain' }) {
  const f = useFestival();
  const ws = useWorkspaceBrand(); // the workspace's own logo, when its Admin uploaded one
  return (
    <span className={`relative block ${className}`}>
      <img src={ws?.logo || 'logo.png'} alt="" className={imgClass} />
      {f && (
        <>
          <span className="pointer-events-none absolute -inset-1 rounded-[12px]" style={{ boxShadow: `0 0 0 2px ${f.color1}, 0 0 0 4px ${f.color2}` }} aria-hidden="true" />
          <span className="pointer-events-none absolute -right-2.5 -bottom-2.5 w-[22px] h-[22px] rounded-full bg-white flex items-center justify-center shadow" title={f.name}>
            <FestivalIcon icon={f.icon} c1={f.color1} c2={f.color2} size={17} title={f.name} />
          </span>
        </>
      )}
    </span>
  );
}

/** Greeting strip at the top of the page. Closing it hides it until tomorrow. */
export function FestivalBanner() {
  const f = useFestival();
  const key = f ? `gbtFestivalHidden:${f.id}:${localToday()}` : '';
  const [hidden, setHidden] = useState(false);
  useEffect(() => { try { setHidden(!!key && localStorage.getItem(key) === '1'); } catch { setHidden(false); } }, [key]);
  if (!f || hidden) return null;
  const when = f.days === 0 ? 'Today' : f.days > 0 ? `In ${f.days} day${f.days === 1 ? '' : 's'}` : null;
  return (
    <div className="relative shrink-0 flex items-center gap-3 px-4 py-2 text-white" style={{ background: `linear-gradient(90deg, ${f.color1}, ${f.color2})` }} role="note" aria-label={f.name}>
      <span className="w-8 h-8 rounded-full bg-white/95 flex items-center justify-center shrink-0"><FestivalIcon icon={f.icon} c1={f.color1} c2={f.color2} size={22} /></span>
      <p className="flex-1 min-w-0 text-[14px] sm:text-[15px] font-bold leading-snug [text-shadow:0_1px_2px_rgba(0,0,0,.35)]">
        {f.greeting || `Happy ${f.name}!`}{when && <span className="font-medium opacity-90"> · {when}</span>}
      </p>
      <button type="button" onClick={() => { try { localStorage.setItem(key, '1'); } catch { /* ignore */ } setHidden(true); }}
        className="w-8 h-8 rounded-md hover:bg-white/20 flex items-center justify-center shrink-0 cursor-pointer" aria-label="Hide the festival greeting for today">
        <X size={17} />
      </button>
    </div>
  );
}
