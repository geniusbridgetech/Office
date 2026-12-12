import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { createPortal } from 'react-dom';
import { useWorkspaceBrand } from '../workspaceBrand';
import { X } from 'lucide-react';
import { api } from '../../Screen/Office/officeCommon';
import { setServerFestival } from '../festivals';
import { getPrefs, applyFrameTheme } from '../Prefs/prefs';

/**
 * Festival themes. Around a festival (by default 15 days before to a week after; Admin can change it on the
 * Festivals page) the app shows a small festival picture on the logo, a greeting banner and the festival's colours
 * (the colours, top-bar effect and the 3D office follow this answer too: see Utils/festivals.js).
 */
const FestivalContext = createContext(null);
export const useFestival = () => useContext(FestivalContext);

const pad = (n) => String(n).padStart(2, '0');
const localToday = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

export function FestivalProvider({ children }) {
  const [festival, setFestivalState] = useState(null);
  // the app's colours and the 3D office follow the same festival
  const setFestival = (f) => {
    NOW_FEST = f || null;
    setFestivalState(f);
    setServerFestival(f);
    try { const p = getPrefs(); applyFrameTheme(p.frameTheme, p.customTheme); } catch { /* not ready */ }
  };
  useEffect(() => {
    let alive = true;
    const today = localToday();
    // Asked once a day per browser (the answer only changes from day to day)
    try {
      const cached = JSON.parse(sessionStorage.getItem('gbtFestivalDay') || 'null');
      if (cached && cached.today === today) { setFestival(cached.festival); return undefined; }
    } catch { /* ask again */ }
    api('getActiveFestival', { today }).then((r) => {
      if (!alive || r?.error !== 'False') return;
      setFestival(r.data.festival || null);
      try { sessionStorage.setItem('gbtFestivalDay', JSON.stringify({ today, festival: r.data.festival || null })); } catch { /* not kept */ }
    });
    const onChanged = () => { try { sessionStorage.removeItem('gbtFestivalDay'); } catch { /* ignore */ } };
    window.addEventListener('gbt_festivals_changed', onChanged);
    return () => { alive = false; window.removeEventListener('gbt_festivals_changed', onChanged); };
  }, []);
  useClickSparkles(festival);
  return <FestivalContext.Provider value={festival}>{children}<FestivalVisit f={festival} /></FestivalContext.Provider>;
}

/** During a festival every click sends out a small burst of sparks in its colours (not with reduced motion, and not
 *  when "Festival look" is off). Plain elements, removed when they finish: nothing for React to redraw. */
function useClickSparkles(f) {
  useEffect(() => {
    if (!f) return undefined;
    const off = () => { try { const p = getPrefs(); return p.festivalLook === false || p.xmasLook === false; } catch { return false; } };
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return undefined;
    const colors = [f.color1, f.color2, '#ffd43b', '#ffffff'];
    const onDown = (e) => {
      if (off() || e.button !== 0) return;
      const host = document.createElement('span');
      host.className = 'fest-spark-host';
      host.style.left = `${e.clientX}px`; host.style.top = `${e.clientY}px`;
      for (let i = 0; i < 10; i++) {
        const s = document.createElement('i');
        const a = (i / 10) * Math.PI * 2 + Math.random() * 0.5, d = 18 + Math.random() * 22;
        s.style.setProperty('--dx', `${Math.cos(a) * d}px`); s.style.setProperty('--dy', `${Math.sin(a) * d}px`);
        s.style.background = colors[i % colors.length];
        if (i % 3 === 0) s.className = 'star';
        host.appendChild(s);
      }
      document.body.appendChild(host);
      setTimeout(() => host.remove(), 650);
    };
    window.addEventListener('pointerdown', onDown, true);
    return () => window.removeEventListener('pointerdown', onDown, true);
  }, [f]);
}

/* ------------------------------------------------------------------ festival visitors */
// Now and then (every 25 to 50 minutes) a visitor for the festival flies across the top of the screen and drops a
// present: Santa's sleigh at Christmas, a kite at Sankranti, a sky lantern at Diwali, a plane with the flag on
// Independence Day… Click the present to open it. Not with reduced motion or with "Festival look" off.
const GIFTS = [
  { e: '⭐', t: 'A gold star', m: 'For all the great work you do.' },
  { e: '🎯', t: 'Extra focus', m: 'The next hour is yours: close that deal!' },
  { e: '🎁', t: 'A surprise', m: 'Someone on the team thinks you are awesome.' },
  { e: '🚀', t: 'A rocket boost', m: 'Your best week starts now.' },
  { e: '🍀', t: 'Good luck', m: 'Every call today goes your way.' },
];
// a few presents of each festival's own (by festival key, else by its picture)
const FEST_GIFTS = {
  tree: [{ e: '🍪', t: 'A warm cookie', m: 'Take a 2-minute break, you have earned it.' }, { e: '☕', t: 'A hot chocolate', m: 'Stay cosy and keep going!' }, { e: '🧦', t: 'Lucky socks', m: 'Every call today goes your way.' }],
  diya: [{ e: '🪔', t: 'A lit diya', m: 'May your year be full of light and success.' }, { e: '🍬', t: 'A box of mithai', m: 'Sweet wins are coming your way.' }, { e: '🎆', t: 'Fireworks', m: 'Celebrate every placement this month!' }],
  holi: [{ e: '🎨', t: 'A pot of gulal', m: 'Add some colour to your day!' }, { e: '🥛', t: 'A glass of thandai', m: 'Cool, calm and closing deals.' }, { e: '🌈', t: 'A rainbow', m: 'Bright days ahead.' }],
  kite: [{ e: '🪁', t: 'A kite', m: 'Fly high this year!' }, { e: '🍯', t: 'Til-gud', m: 'Speak sweet, stay sweet.' }],
  tricolor: [{ e: '🇮🇳', t: 'The tricolour', m: 'Proud of our team and our country.' }, { e: '🍬', t: 'Laddoos', m: 'Sweet celebrations for everyone!' }],
  usflag: [{ e: '🇺🇸', t: 'Stars and stripes', m: 'Celebrating with our US clients and candidates.' }, { e: '🎆', t: 'Fireworks', m: 'Have a great holiday!' }],
  moon: [{ e: '🌙', t: 'A crescent moon', m: 'Eid Mubarak! Peace and joy to you.' }, { e: '🍮', t: 'Sheer khurma', m: 'A sweet treat for a sweet day.' }],
  rakhi: [{ e: '🧵', t: 'A rakhi', m: 'Celebrating the bond of care and support.' }, { e: '🍬', t: 'Sweets', m: 'Share the sweetness with your team.' }],
  flower: [{ e: '🌸', t: 'Fresh flowers', m: 'A fresh, happy day to you.' }, { e: '🍬', t: 'Prasad', m: 'Blessings for a great year.' }],
  flame: [{ e: '🔥', t: 'The winning fire', m: 'May good always win, at work and beyond.' }, { e: '🏹', t: 'A bow and arrow', m: 'Hit every target this month.' }],
  pumpkin: [{ e: '🎃', t: 'A pumpkin', m: 'Happy Halloween! Treats, no tricks.' }, { e: '🍬', t: 'Candy', m: 'Sweet!' }],
  leaf: [{ e: '🥧', t: 'A slice of pie', m: 'Thankful for you.' }, { e: '🦃', t: 'A feast', m: 'Grateful for our candidates, clients and team.' }],
  heart: [{ e: '💝', t: 'A heart', m: 'You are appreciated!' }, { e: '🌹', t: 'A rose', m: 'Have a lovely day.' }],
  fireworks: [{ e: '🎆', t: 'Fireworks', m: 'Here is to a brilliant year ahead!' }, { e: '🥂', t: 'A toast', m: 'To new goals and big wins.' }],
};
const giftsFor = (f) => [...(FEST_GIFTS[f.icon] || []), ...(FEST_GIFTS[f.icon] ? [] : GIFTS)];
const VISIT_NEXT = 'gbtSantaNext';
const nextVisitAt = () => Date.now() + (25 + Math.random() * 25) * 60000;

function SantaSleigh() {
  return (
    <svg width="230" height="80" viewBox="0 0 230 80" aria-hidden="true">
      {/* reindeer */}
      {[0, 46].map((x) => (
        <g key={x} transform={`translate(${x} 18)`}>
          <ellipse cx="22" cy="22" rx="15" ry="8" fill="#8b5a2b" />
          <rect x="10" y="26" width="3" height="13" rx="1.5" fill="#6b4226" /><rect x="30" y="26" width="3" height="13" rx="1.5" fill="#6b4226" />
          <path d="M8 20 L2 8 L9 13" fill="#8b5a2b" />
          <circle cx="6" cy="10" r="5.5" fill="#8b5a2b" />
          <path d="M5 4 l-3 -6 M5 4 l2 -6 M8 4 l4 -5" stroke="#5c3a1a" strokeWidth="1.6" strokeLinecap="round" />
          <circle cx="1" cy="11" r="2.2" fill={x === 0 ? '#ff2d2d' : '#3a2410'} />
        </g>
      ))}
      <path d="M44 36 L96 44" stroke="#c9a227" strokeWidth="1.4" />
      {/* sleigh */}
      <path d="M96 30 h70 q12 0 12 14 v6 h-74 q-10 0 -8 -20 z" fill="#c1121f" />
      <path d="M92 62 h88 q10 0 12 -8" stroke="#d4af37" strokeWidth="3" fill="none" strokeLinecap="round" />
      <rect x="138" y="14" width="20" height="18" rx="2" fill="#2b9348" /><rect x="146" y="14" width="4" height="18" fill="#ffd43b" />
      {/* santa */}
      <circle cx="122" cy="20" r="9" fill="#ffd8b5" />
      <path d="M112 18 q10 -18 22 -4 z" fill="#d62828" /><circle cx="135" cy="12" r="3" fill="#fff" />
      <path d="M113 22 q9 14 18 0 z" fill="#fff" />
      <rect x="110" y="26" width="24" height="12" rx="5" fill="#d62828" />
    </svg>
  );
}

/** A kite with a long tail (Makar Sankranti). */
function KiteFly({ c1, c2 }) {
  return (
    <svg width="250" height="172" viewBox="0 0 160 110" aria-hidden="true">
      <path d="M30 6 L52 30 L30 58 L8 30 Z" fill={c1} stroke="#fff" strokeWidth="1.6" /><path d="M30 6 V58 M8 30 H52" stroke={c2} strokeWidth="2" />
      <path d="M30 58 q 10 12 0 22 t 4 22" stroke={c2} strokeWidth="1.6" fill="none" />
      {[66, 78, 90].map((y, i) => <path key={y} d={`M${28 + (i % 2) * 6} ${y} l6 -4 l0 8 z`} fill={i % 2 ? c1 : c2} />)}
      <path d="M52 30 Q 100 60 160 70" stroke="rgba(255,255,255,.7)" strokeWidth="1" fill="none" />
    </svg>
  );
}
/** A small plane towing a banner in the festival's colours (Independence Day, Republic Day, US holidays). */
function PlaneBanner({ c1, c2, label }) {
  return (
    <svg width="300" height="70" viewBox="0 0 300 70" aria-hidden="true">
      <path d="M8 34 q 4 -8 22 -8 h40 l14 -12 h8 l-6 12 h10 q8 0 8 8 t-8 8 h-10 l6 12 h-8 l-14 -12 h-40 q-18 0 -22 -8 z" fill="#e9ecef" stroke="#adb5bd" />
      <circle cx="30" cy="31" r="3" fill="#4dabf7" /><circle cx="40" cy="31" r="3" fill="#4dabf7" />
      <path d="M110 34 L130 34" stroke="#868e96" strokeWidth="1.2" />
      <rect x="130" y="18" width="160" height="32" rx="3" fill="#fff" />
      <rect x="130" y="18" width="160" height="10.6" fill={c1} /><rect x="130" y="39.4" width="160" height="10.6" fill={c2} />
      <text x="210" y="37.5" textAnchor="middle" fontSize="10" fontWeight="800" fill="#212529">{label}</text>
    </svg>
  );
}
/** A glowing sky lantern (Diwali, Dussehra, New Year…). */
function SkyLantern({ c1, c2 }) {
  return (
    <svg width="140" height="171" viewBox="0 0 90 110" aria-hidden="true">
      <defs><radialGradient id="fv-glow"><stop offset="0" stopColor="#fff3bf" stopOpacity=".9" /><stop offset="1" stopColor={c1} stopOpacity="0" /></radialGradient></defs>
      <circle cx="45" cy="50" r="44" fill="url(#fv-glow)" />
      <path d="M25 22 h40 l-6 52 h-28 z" fill={c1} /><path d="M31 74 h28 l-3 6 h-22 z" fill={c2} />
      <path d="M45 22 v52" stroke={c2} strokeWidth="1.4" opacity=".7" />
      <path className="bday-flame" d="M45 86 c 4 6 4 10 0 13 c -4 -3 -4 -7 0 -13 z" fill="#ffb703" />
    </svg>
  );
}
/** A bunch of balloons in the festival's colours (Holi and the rest). */
function BalloonBunch({ c1, c2 }) {
  const cs = [c1, c2, '#ffd43b', c1, c2];
  return (
    <svg width="170" height="184" viewBox="0 0 120 130" aria-hidden="true">
      {[[30, 30], [60, 22], [90, 32], [45, 52], [76, 52]].map(([x, y], i) => (
        <g key={i}><path d={`M${x} ${y + 18} Q ${60} 100 60 120`} stroke="rgba(255,255,255,.75)" strokeWidth="1" fill="none" />
          <ellipse cx={x} cy={y} rx="15" ry="19" fill={cs[i]} /><ellipse cx={x - 5} cy={y - 7} rx="4" ry="6" fill="#fff" opacity=".35" /></g>
      ))}
    </svg>
  );
}
/** A crescent moon carrying a lantern (Eid). */
function MoonLantern({ c1, c2 }) {
  return (
    <svg width="165" height="165" viewBox="0 0 120 120" aria-hidden="true">
      <path d="M70 6 a46 46 0 1 0 40 72 a38 38 0 1 1 -40 -72 z" fill={c2} />
      <path d="M60 62 v14" stroke={c2} strokeWidth="1.6" />
      <path d="M50 76 h20 l-3 4 v18 l3 4 h-20 l3 -4 v-18 z" fill={c1} />
      <circle cx="60" cy="89" r="4" fill="#fff3bf" />
      <path d="M96 22 l1.6 3.4 3.7.5-2.7 2.6.7 3.7-3.3-1.8-3.3 1.8.7-3.7-2.7-2.6 3.7-.5z" fill="#fff" className="fest-star" />
    </svg>
  );
}
/** Which visitor comes for this festival. */
function Visitor({ f }) {
  const c1 = f.color1, c2 = f.color2;
  if (f.fkey === 'christmas' || f.icon === 'tree') return <SantaSleigh />;
  if (f.icon === 'kite') return <KiteFly c1={c1} c2={c2} />;
  if (f.icon === 'tricolor') return <PlaneBanner c1="#ff9933" c2="#138808" label={f.name.replace(/\s*\(.*\)/, '').toUpperCase()} />;
  if (f.icon === 'usflag') return <PlaneBanner c1="#b22234" c2="#3c3b6e" label={f.name.replace(/\s*\(.*\)/, '').toUpperCase()} />;
  if (['diya', 'flame', 'fireworks', 'star'].includes(f.icon)) return <SkyLantern c1={c1} c2={c2} />;
  if (f.icon === 'moon') return <MoonLantern c1={c1} c2={c2} />;
  return <BalloonBunch c1={c1} c2={c2} />;
}
const visitorName = (f) => (f.fkey === 'christmas' || f.icon === 'tree' ? 'Santa' : f.icon === 'kite' ? 'The kite' : ['tricolor', 'usflag'].includes(f.icon) ? 'The flag plane'
  : ['diya', 'flame', 'fireworks', 'star'].includes(f.icon) ? 'The sky lantern' : f.icon === 'moon' ? 'The Eid moon' : 'The festival balloons');

function FestivalVisit({ f }) {
  const [run, setRun] = useState(null);     // { id, dropX } while the visitor flies
  const [gift, setGift] = useState(null);   // { id, x, opened, g }
  const fRef = useRef(f);
  fRef.current = f;
  const on = !!f;
  useEffect(() => {
    if (!on) return undefined;
    const go = () => {
      if (document.hidden) return;
      const p = (() => { try { return getPrefs(); } catch { return {}; } })();
      if (p.festivalLook === false || p.xmasLook === false || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
      if (document.querySelector('.santa-fly')) return;   // one visitor at a time
      // the flight itself lives outside React's tree (like the shower of pictures) and removes itself
      const host = document.createElement('div');
      host.className = 'santa-fly';
      document.body.appendChild(host);
      const root = createRoot(host);
      root.render(<Visitor f={fRef.current} />);
      setTimeout(() => { root.unmount(); host.remove(); }, 7400);
      setRun({ id: Date.now(), dropX: 30 + Math.random() * 45 });
    };
    const tick = () => {
      let at = 0;
      try { at = Number(localStorage.getItem(VISIT_NEXT)) || 0; } catch { /* none */ }
      if (!at) { at = Date.now() + (2 + Math.random() * 8) * 60000; try { localStorage.setItem(VISIT_NEXT, String(at)); } catch { /* ignore */ } }
      if (Date.now() >= at) { try { localStorage.setItem(VISIT_NEXT, String(nextVisitAt())); } catch { /* ignore */ } go(); }
    };
    const t = setInterval(tick, 20000);
    tick();
    const now = () => go();
    window.addEventListener('gbt_santa_now', now);   // window.dispatchEvent(new Event('gbt_santa_now')) to see the visitor now
    return () => { clearInterval(t); window.removeEventListener('gbt_santa_now', now); };
  }, [on]);
  useEffect(() => {
    if (!run || !f) return undefined;
    const list = giftsFor(f);
    // the visitor crosses in 7 s; the present drops when it passes the chosen spot
    const drop = setTimeout(() => setGift({ id: run.id, x: run.dropX, opened: false, g: list[Math.floor(Math.random() * list.length)] }), 7000 * (1 - run.dropX / 100) * 0.92);
    const end = setTimeout(() => setRun(null), 7200);
    return () => { clearTimeout(drop); clearTimeout(end); };
  }, [run]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!gift || gift.opened) return undefined;
    const t = setTimeout(() => setGift(null), 90000);   // left alone, the present goes after a minute and a half
    return () => clearTimeout(t);
  }, [gift]);
  if (!f) return null;
  const xmas = f.fkey === 'christmas' || f.icon === 'tree';
  const box = xmas ? ['#d62828', '#e63946', '#ffd43b'] : [f.color1, f.color1, f.color2];
  return (
    <>
      {gift && !gift.opened && (
        <button type="button" key={gift.id} className="santa-gift" style={{ left: `${gift.x}%` }} title={`A present from ${visitorName(f).replace(/^The /, 'the ')}! Click to open`}
          aria-label={`A ${f.name} present. Open it`} onClick={(e) => { setGift({ ...gift, opened: true }); festRain(f); e.stopPropagation(); }}>
          <span className="santa-gift-box"><svg width="66" height="71" viewBox="0 0 54 58" aria-hidden="true">
            <rect x="4" y="22" width="46" height="34" rx="4" fill={box[0]} />
            <rect x="1" y="14" width="52" height="11" rx="3" fill={box[1]} />
            <rect x="1" y="14" width="52" height="11" rx="3" fill="#fff" opacity=".18" />
            <rect x="23" y="14" width="8" height="42" fill={box[2]} />
            <path d="M27 14 c -8 -14 -22 -6 0 0 c 22 -6 8 -14 0 0" fill="none" stroke={box[2]} strokeWidth="4" />
          </svg></span>
          <span className="santa-gift-tag" aria-hidden="true">Open me!</span>
        </button>
      )}
      {gift?.opened && (
        <div role="dialog" aria-label="Your present" className="santa-card fixed left-1/2 top-1/2 z-[9998] -translate-x-1/2 -translate-y-1/2 w-[min(92vw,360px)] rounded-3xl bg-white dark:bg-[#22202b] shadow-2xl p-7 text-center">
          <div className="text-[64px] leading-none">{gift.g.e}</div>
          <p className="mt-3 text-[12px] font-bold uppercase tracking-[0.18em]" style={{ color: xmas ? '#c1121f' : f.color1 }}>{visitorName(f)} brought you</p>
          <h2 className="mt-1 text-[24px] font-black text-slate-900 dark:text-white">{gift.g.t}</h2>
          <p className="mt-2 text-[15px] text-slate-600 dark:text-slate-300">{gift.g.m}</p>
          <button type="button" onClick={() => setGift(null)} className="mt-5 h-11 px-6 rounded-2xl hover:brightness-110 text-white font-bold cursor-pointer"
            style={{ background: xmas ? '#c1121f' : f.color1 }}>{xmas ? 'Thank you, Santa!' : `Happy ${f.name.replace(/\s*\(.*\)/, '')}!`}</button>
        </div>
      )}
    </>
  );
}

/** A little Santa hat (Christmas) to sit on a profile picture: put it inside a `relative` box around the picture. */
export function FestivalHat({ className = '-top-[11px] -right-[9px]' }) {
  const f = useFestival();
  let off = false;
  try { const p = getPrefs(); off = p.festivalLook === false || p.xmasLook === false; } catch { /* on */ }
  if (!f || off || f.fkey !== 'christmas') return null;
  return (
    <svg aria-hidden="true" width="26" height="22" viewBox="0 0 26 22" className={`pointer-events-none absolute rotate-[18deg] drop-shadow ${className}`}>
      <path d="M3 17 C 6 6, 13 1, 21 4 C 18 6, 17 10, 18 15 Z" fill="#d62828" />
      <path d="M8 9 C 11 5, 15 4, 18 5" stroke="#a61b1b" strokeWidth="1" fill="none" opacity=".6" />
      <rect x="1" y="15" width="19" height="5.5" rx="2.75" fill="#ffffff" />
      <circle cx="21.5" cy="5" r="3" fill="#ffffff" />
    </svg>
  );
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

/* ---- festive words in chat: "Merry Christmas", "Happy Diwali"… set off a shower of that festival's picture ---- */
const GREETING_SHOWERS = [
  [/merry\s*christ?mas|happy\s*holidays|\bxmas\b/i, { icon: 'tree', color1: '#c8102e', color2: '#1e7b34' }],
  [/happy\s*diwali|shubh\s*deep(a|aw)ali|happy\s*deepavali/i, { icon: 'diya', color1: '#f59f00', color2: '#c2255c' }],
  [/happy\s*holi\b/i, { icon: 'holi', color1: '#ff3d7f', color2: '#2bc0e4' }],
  [/eid\s*mubarak/i, { icon: 'moon', color1: '#0b8457', color2: '#d4af37' }],
  [/happy\s*new\s*year/i, { icon: 'fireworks', color1: '#f5b400', color2: '#7b2ff7' }],
  [/happy\s*(b'?day|birthday)|\bhbd\b/i, { icon: 'star', color1: '#ff4d6d', color2: '#ffd43b' }],
  [/happy\s*(independence|republic)\s*day|jai\s*hind/i, { icon: 'tricolor', color1: '#ff9933', color2: '#138808' }],
  [/happy\s*(4th|fourth)\s*of\s*july/i, { icon: 'usflag', color1: '#b22234', color2: '#3c3b6e' }],
  [/happy\s*(makar\s*)?(sankranti|pongal|lohri|uttarayan)/i, { icon: 'kite', color1: '#ff9933', color2: '#ffcc00' }],
  [/happy\s*thanksgiving/i, { icon: 'leaf', color1: '#c45508', color2: '#8b4513' }],
  [/happy\s*halloween/i, { icon: 'pumpkin', color1: '#ff7518', color2: '#4b2a6b' }],
  [/happy\s*(rakhi|raksha\s*bandhan)/i, { icon: 'rakhi', color1: '#f76707', color2: '#e64980' }],
  [/happy\s*(dussehra|dasara|vijayadashami)/i, { icon: 'flame', color1: '#e8590c', color2: '#f59f00' }],
  [/happy\s*(ganesh\s*chaturthi|navratri|janmashtami|baisakhi|vaisakhi)|ganpati\s*bappa/i, { icon: 'flower', color1: '#f76707', color2: '#d6336c' }],
];
/** The shower for a chat message's words, or null. */
export const greetingShower = (text) => {
  const t = String(text || '');
  if (!t || t.length > 400) return null;
  const hit = GREETING_SHOWERS.find(([re]) => re.test(t));
  return hit ? hit[1] : null;
};
/** Rain a festival picture across the screen (used by chat greetings). Off with reduced motion or "Festival look" off. */
export function festivalShower(look) {
  try { const p = getPrefs(); if (p.festivalLook === false || p.xmasLook === false) return; } catch { /* on */ }
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  festRain(look);
}

/** A shower of the festival's picture across the screen for a few seconds. */
function festRain(f) {
  if (document.querySelector('.fest-rain')) return;
  const host = document.createElement('div');
  host.className = 'fest-rain';
  document.body.appendChild(host);
  const root = createRoot(host);
  const drops = Array.from({ length: 36 }, (_, i) => ({ i, left: Math.random() * 100, delay: Math.random() * 1.6, dur: 2.4 + Math.random() * 1.8, size: 20 + Math.round(Math.random() * 22), spin: `${Math.round(Math.random() * 720 - 360)}deg` }));
  root.render(<>{drops.map((d) => (
    <span key={d.i} style={{ left: `${d.left}%`, animationDelay: `${d.delay}s`, animationDuration: `${d.dur}s`, '--spin': d.spin }}>
      <FestivalIcon icon={f.icon} c1={f.color1} c2={f.color2} size={d.size} />
    </span>
  ))}</>);
  setTimeout(() => { root.unmount(); host.remove(); }, 4800);
}

/** The festival to dress the page for: none when the person turned "Festival look" off in Preferences. */
const useFestivalDecor = () => {
  const f = useFestival();
  let off = false;
  try { const p = getPrefs(); off = p.festivalLook === false || p.xmasLook === false; } catch { /* default on */ }
  return off ? null : f;
};
const countdown = (f) => (f.days > 1 ? `${f.days} days to ${f.name}` : f.days === 1 ? `${f.name} is tomorrow!` : f.days === 0 ? (f.greeting || `Happy ${f.name}!`) : `Happy ${f.name}!`);

/** Top bar pill: the festival's picture and how many days are left. Clicking it celebrates. */
export function FestivalPill({ className = '' }) {
  const f = useFestivalDecor();
  if (!f) return null;
  return (
    <button type="button" onClick={() => festRain(f)} title={`${f.greeting || f.name} · click to celebrate`} aria-label={`${countdown(f)}. Celebrate`}
      className={`fest-pill h-9 shrink-0 items-center gap-1.5 pl-1.5 pr-3 rounded-xl text-white text-[13px] font-bold cursor-pointer hover:brightness-110 ${className}`}
      style={{ background: `linear-gradient(90deg, ${f.color1}, ${f.color2})` }}>
      <span className="fest-pill-icon w-6 h-6 rounded-full bg-white/95 flex items-center justify-center shrink-0"><FestivalIcon icon={f.icon} c1={f.color1} c2={f.color2} size={16} /></span>
      <span className="whitespace-nowrap [text-shadow:0_1px_2px_rgba(0,0,0,.3)]">{countdown(f)}</span>
    </button>
  );
}

/** Decorations for a big coloured greeting card: a garland of the festival's pictures swinging along the top, a
 *  large faint picture in the corner and the festival's greeting. Put it first inside a `relative overflow-hidden` card. */
export function FestivalCardDecor({ garland = true, bigIcon = 'right-6 -bottom-6', iconSize = 150 }) {
  const f = useFestivalDecor();
  if (!f) return null;
  const n = 11;
  const snowy = f.fkey === 'christmas' || f.icon === 'tree';
  return (
    <>
      {snowy && <span aria-hidden="true" className="fest-snowcap" />}
      {bigIcon && (
        <span aria-hidden="true" className={`pointer-events-none absolute opacity-[0.16] rotate-[-12deg] ${bigIcon}`}>
          <FestivalIcon icon={f.icon} c1="#ffffff" c2="#ffffff" size={iconSize} />
        </span>
      )}
      {garland && <span aria-hidden="true" className="pointer-events-none absolute left-0 right-0 top-0 h-9 flex justify-around px-10">
        <svg className="absolute inset-x-0 top-0 w-full h-5" preserveAspectRatio="none" viewBox="0 0 100 10"><path d="M0 1 Q 12.5 9 25 1 T 50 1 T 75 1 T 100 1" stroke="rgba(255,255,255,.45)" strokeWidth=".5" fill="none" vectorEffect="non-scaling-stroke" /></svg>
        {Array.from({ length: n }, (_, i) => (
          <span key={i} className="fest-swing relative block" style={{ top: `${4 + 6 * Math.abs(Math.sin((i / (n - 1)) * Math.PI * 4))}px`, animationDelay: `${(i % 4) * -0.45}s` }}>
            <FestivalIcon icon={f.icon} c1={i % 2 ? f.color1 : '#ffffff'} c2={i % 2 ? '#ffffff' : f.color2} size={16} />
          </span>
        ))}
      </span>}
    </>
  );
}

const Pine = ({ x, y, s = 1 }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`}>
    <rect x="-1.6" y="-4" width="3.2" height="5" fill="#6b4226" />
    <path d="M0 -34 L11 -16 L5 -16 L14 -4 L-14 -4 L-5 -16 L-11 -16 Z" fill="#1f6b3a" />
    <path d="M0 -34 L5 -26 L1 -27 L0 -24 L-2 -27 L-5 -26 Z M-11 -16 L-6 -18 L-3 -16 L2 -18 L6 -16 L11 -16 L5 -16 Z M-14 -4 L-8 -7 L-3 -5 L3 -7 L8 -5 L14 -4 Z" fill="#fff" opacity=".92" />
  </g>
);
const Present = ({ x, y, w, h, c, r }) => (
  <g>
    <rect x={x} y={y - h} width={w} height={h} rx="1.2" fill={c} />
    <rect x={x + w / 2 - 1.2} y={y - h} width="2.4" height={h} fill={r} />
    <rect x={x} y={y - h / 2 - 1.2} width={w} height="2.4" fill={r} />
    <path d={`M${x + w / 2} ${y - h} c -4 -5 -8 -1 0 0 c 4 -5 8 -1 0 0`} fill="none" stroke={r} strokeWidth="1.6" />
  </g>
);

/** A small festival scene at the bottom of the side menu: snowy hills, pines, a snowman and presents at
 *  Christmas; the festival's pictures standing on a hill in its colours at other festivals. */
export function FestivalScene() {
  const f = useFestivalDecor();
  if (!f) return null;
  const xmas = f.fkey === 'christmas' || f.icon === 'tree';
  return (
    <div aria-hidden="true" className="pointer-events-none mx-2.5 -mb-1 h-[74px] shrink-0 relative">
      <svg className="absolute inset-0 w-full h-full" viewBox="0 0 240 74" preserveAspectRatio="xMidYMax slice">
        {xmas ? (
          <>
            <path d="M0 58 Q 60 36 120 54 T 240 50 L240 74 L0 74 Z" fill="#ffffff" opacity=".55" />
            <Pine x={40} y={56} s={1.1} />
            <Pine x={62} y={60} s={0.75} />
            <Pine x={206} y={56} s={1.2} />
            <path d="M0 66 Q 70 52 140 64 T 240 62 L240 74 L0 74 Z" fill="#ffffff" opacity=".92" />
            {/* snowman */}
            <g transform="translate(150 64)">
              <circle cy="-7" r="8" fill="#fff" /><circle cy="-20" r="5.6" fill="#fff" />
              <circle cx="-2" cy="-21" r=".9" fill="#222" /><circle cx="2" cy="-21" r=".9" fill="#222" />
              <path d="M0 -19.5 l4 1 l-4 .8 z" fill="#f08c00" />
              <rect x="-4.5" y="-31" width="9" height="6" fill="#222" /><rect x="-6.5" y="-25.6" width="13" height="1.6" fill="#222" />
              <path d="M-5 -15.5 h10 v2.4 h-10 z M3 -14 v6 h2.4 v-6 z" fill="#d62828" />
            </g>
            <Present x={92} y={69} w={14} h={11} c="#d62828" r="#ffd43b" />
            <Present x={106} y={69} w={10} h={8} c="#1f6b3a" r="#ffffff" />
            <Present x={172} y={69} w={11} h={13} c="#ffd43b" r="#d62828" />
            <path className="fest-star" d="M40 13 l1.6 3.4 3.7.5-2.7 2.6.7 3.7-3.3-1.8-3.3 1.8.7-3.7-2.7-2.6 3.7-.5z" fill="#ffd43b" />
          </>
        ) : (
          <path d="M0 60 Q 60 44 120 58 T 240 56 L240 74 L0 74 Z" fill={f.color1} opacity=".35" />
        )}
      </svg>
      {!xmas && (
        <div className="absolute inset-x-3 bottom-2 flex items-end justify-around">
          {[22, 30, 40, 30, 22].map((s, i) => (
            <span key={i} className="fest-pill-icon" style={{ animationDelay: `${i * -0.35}s` }}><FestivalIcon icon={f.icon} c1={f.color1} c2={f.color2} size={s} /></span>
          ))}
        </div>
      )}
    </div>
  );
}

/** One line for a greeting card: the festival's greeting and days left. */
export function FestivalLine({ className = '' }) {
  const f = useFestivalDecor();
  if (!f) return null;
  return (
    <p className={`flex items-center gap-2 text-[14px] font-bold text-white/90 ${className}`}>
      <span className="w-6 h-6 rounded-full bg-white/95 flex items-center justify-center shrink-0"><FestivalIcon icon={f.icon} c1={f.color1} c2={f.color2} size={16} /></span>
      <span className="truncate">{f.greeting || `Happy ${f.name}!`}{f.days > 0 && <span className="font-medium text-white/70"> · {f.days === 1 ? 'tomorrow' : `in ${f.days} days`}</span>}</span>
    </p>
  );
}

/** Home card: one festival surprise a day. A wiggling present until you open it, then today's gift until tomorrow. */
export function FestivalSurprise() {
  const f = useFestivalDecor();
  const day = localToday();
  const key = f ? `gbtSurprise:${f.id}:${day}` : '';
  const [open, setOpen] = useState(false);
  const [show, setShow] = useState(false);
  useEffect(() => { try { setOpen(!!key && localStorage.getItem(key) === '1'); } catch { setOpen(false); } }, [key]);
  useEffect(() => {
    if (!show) return undefined;
    const esc = (e) => { if (e.key === 'Escape') setShow(false); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [show]);
  if (!f) return null;
  const list = giftsFor(f);
  const n = day.split('-').reduce((a, x) => a * 31 + Number(x), 7);
  const g = list[n % list.length];
  const unwrap = () => {
    try { localStorage.setItem(key, '1'); } catch { /* still opens */ }
    setOpen(true); setShow(true); festRain(f);
  };
  return (
    <>
      <button type="button" onClick={open ? () => setShow(true) : unwrap}
        title={open ? "Today's surprise" : 'Open today\'s surprise'} aria-label={open ? "Show today's surprise" : "Open today's surprise"}
        className={`h-10 px-3 rounded-xl bg-white/10 hover:bg-white/20 flex items-center gap-2 shrink-0 cursor-pointer text-[13px] font-bold ${open ? '' : 'fest-surprise'}`}>
        <span className="text-[20px] leading-none" aria-hidden="true">{open ? g.e : '🎁'}</span>
        <span className="hidden sm:inline">{open ? "Today's surprise" : 'Open me!'}</span>
      </button>
      {show && createPortal(
        <div className="fixed inset-0 z-[230] flex items-center justify-center p-4 bg-black/50" onClick={() => setShow(false)}>
          <div role="dialog" aria-modal="true" aria-label="Today's surprise" onClick={(e) => e.stopPropagation()}
            className="santa-card relative w-full max-w-sm rounded-3xl overflow-hidden bg-white dark:bg-slate-900 shadow-2xl text-center">
            <div className="h-24 flex items-center justify-center" style={{ background: `linear-gradient(135deg, ${f.color1}, ${f.color2})` }}>
              <span className="text-[56px] leading-none drop-shadow" aria-hidden="true">{g.e}</span>
            </div>
            <div className="px-6 py-5">
              <p className="text-[12px] font-bold uppercase tracking-wide text-slate-500">{f.name} · today's surprise</p>
              <h2 className="mt-1 text-xl font-black text-slate-900 dark:text-white">{g.t}</h2>
              <p className="mt-2 text-[15px] text-slate-600 dark:text-slate-300">{g.m}</p>
              <p className="mt-3 text-[13px] text-slate-500">A new surprise waits here tomorrow.</p>
              <button type="button" onClick={() => setShow(false)} className="mt-4 h-10 px-6 rounded-xl text-sm font-bold text-white cursor-pointer" style={{ background: f.color1 }}>Thanks!</button>
            </div>
          </div>
        </div>, document.body)}
    </>
  );
}

/* ---- punching in or out during a festival: a shower and a festive card ---- */
let NOW_FEST = null;
const PUNCH_WORDS = {
  in: ['Have a joyful day!', 'Spread some cheer today!', 'Make today sparkle!', 'Wishing you a bright, happy day!'],
  out: ['Enjoy the celebrations tonight!', 'Time to celebrate with family!', 'Great work today. Go enjoy the festivities!', 'Rest well and celebrate!'],
};
/** Call after a successful punch in ('in') or out ('out'). Nothing outside a festival or with "Festival look" off. */
export function festivalPunch(kind) {
  let f = NOW_FEST;
  if (!f) { try { f = JSON.parse(sessionStorage.getItem('gbtFestivalDay') || 'null')?.festival || null; } catch { f = null; } }
  if (!f) return;
  try { const p = getPrefs(); if (p.festivalLook === false || p.xmasLook === false) return; } catch { /* on */ }
  if (!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) festRain(f);
  const words = PUNCH_WORDS[kind === 'out' ? 'out' : 'in'];
  const line = words[Math.floor(Math.random() * words.length)];
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  const done = () => { try { root.unmount(); } catch { /* gone */ } host.remove(); };
  root.render(
    <div role="status" className="fest-punch fixed left-1/2 top-24 z-[240] -translate-x-1/2 flex items-center gap-3 pl-2 pr-5 py-2 rounded-full text-white shadow-2xl cursor-pointer"
      style={{ background: `linear-gradient(90deg, ${f.color1}, ${f.color2})` }} onClick={done}>
      <span className="w-10 h-10 rounded-full bg-white flex items-center justify-center shrink-0"><FestivalIcon icon={f.icon} c1={f.color1} c2={f.color2} size={26} /></span>
      <span className="leading-tight [text-shadow:0_1px_2px_rgba(0,0,0,.3)]">
        <span className="block text-[15px] font-black">{kind === 'out' ? 'Day ended' : 'Good to see you!'} {f.days === 0 ? `Happy ${f.name}!` : ''}</span>
        <span className="block text-[13px] font-semibold opacity-90">{line}</span>
      </span>
    </div>,
  );
  setTimeout(done, 4200);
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
      <button type="button" onClick={() => festRain(f)} title="Celebrate!" aria-label={`Celebrate ${f.name}`}
        className="w-8 h-8 rounded-full bg-white/95 flex items-center justify-center shrink-0 cursor-pointer hover:scale-110 active:scale-95 transition-transform"><FestivalIcon icon={f.icon} c1={f.color1} c2={f.color2} size={22} /></button>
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
