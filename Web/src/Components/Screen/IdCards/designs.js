import React from 'react';
import { qrMatrix, qrPath } from './qr';

/**
 * ID card designs. Every card is 86 × 54 mm (landscape) or 54 × 86 mm (portrait) and is drawn in millimetres,
 * so what shows on the screen is what prints. A design is { id, name, orient, t (colours), Front }.
 * The back is the same layout for every design, in that design's colours.
 */
export const LOGO = `${import.meta.env.BASE_URL}logo.png`;
export const PURPLE = '#8C46DC';
export const PINK = '#E91E63';
export const DEEP = '#3c267e';
export const G = `linear-gradient(135deg, ${PURPLE}, ${PINK})`;
const FONT = "'Inter', 'Segoe UI', 'Helvetica Neue', Arial, sans-serif";
const MONO = "'SF Mono', 'Menlo', 'Consolas', monospace";

export const mm = (n) => `${n}mm`;
export const cardSize = (d) => (d.orient === 'L' ? { w: 86, h: 54 } : { w: 54, h: 86 });
/** A box placed in millimetres from the card's top left corner. */
const box = (l, t, w, h, extra) => ({ position: 'absolute', left: mm(l), top: mm(t), ...(w == null ? null : { width: mm(w) }), ...(h == null ? null : { height: mm(h) }), boxSizing: 'border-box', ...extra });
const nameSize = (name, base) => { const n = String(name || '').length; return n <= 14 ? base : n <= 22 ? base * 0.84 : base * 0.7; };
const oneLine = { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' };

export function Logo({ s = 9, r = 2, style }) {
  return (
    <span style={{ width: mm(s), height: mm(s), borderRadius: mm(r), overflow: 'hidden', display: 'inline-block', flex: 'none', background: '#fff', ...style }}>
      <img src={LOGO} alt="" style={{ width: '124%', height: '124%', margin: '-12%', display: 'block', maxWidth: 'none' }} />
    </span>
  );
}

function Photo({ p, w, h, r = 2, bg = G, style }) {
  return (
    <span style={{ width: mm(w), height: mm(h), borderRadius: r === 'round' ? '50%' : mm(r), overflow: 'hidden', flex: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', background: bg, color: '#fff', fontWeight: 800, fontSize: mm(Math.min(w, h) * 0.36), boxSizing: 'border-box', ...style }}>
      {p.photo ? <img src={p.photo} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: r === 'round' ? '50% 20%' : '50% 50%', display: 'block' }} /> : p.initials}
    </span>
  );
}

export function QR({ value, s = 16, fg = '#111', bg = '#fff', r = 1 }) {
  const m = qrMatrix(value);
  if (!m) return null;
  const n = m.length + 4;
  return (
    <svg viewBox={`0 0 ${n} ${n}`} style={{ width: mm(s), height: mm(s), display: 'block', flex: 'none', borderRadius: mm(r), background: bg }} shapeRendering="crispEdges" role="img" aria-label={`QR code ${value}`}>
      <path d={qrPath(m, 2)} fill={fg} />
    </svg>
  );
}

/** Logo and company name in a row. */
function Brand({ co, color, sub, s = 7.5, size = 2.5, stack }) {
  return (
    <div style={{ display: 'flex', flexDirection: stack ? 'column' : 'row', alignItems: 'center', gap: mm(stack ? 1.2 : 1.8), minWidth: 0 }}>
      <Logo s={s} r={s * 0.22} />
      <div style={{ minWidth: 0, textAlign: stack ? 'center' : 'left' }}>
        <div style={{ fontSize: mm(size), fontWeight: 800, letterSpacing: '0.02em', color, lineHeight: 1.1 }}>{co.name}</div>
        {co.tagline && <div style={{ fontSize: mm(size * 0.58), color: sub || color, opacity: sub ? 1 : 0.75, marginTop: mm(0.3), lineHeight: 1.1 }}>{co.tagline}</div>}
      </div>
    </div>
  );
}

function Name({ p, size = 4.2, color, align, weight = 800 }) {
  return <div style={{ fontSize: mm(nameSize(p.name, size)), fontWeight: weight, color, lineHeight: 1.08, textAlign: align, overflow: 'hidden', maxHeight: mm(size * 2.3) }}>{p.name}</div>;
}

function Field({ label, value, color, sub, mono, size = 2.2 }) {
  if (!value) return null;
  return (
    <div style={{ minWidth: 0 }}>
      <div style={{ fontSize: mm(1.45), fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: sub, lineHeight: 1.2 }}>{label}</div>
      <div style={{ fontSize: mm(size), fontWeight: 700, color, fontFamily: mono ? MONO : undefined, lineHeight: 1.2, ...oneLine }}>{value}</div>
    </div>
  );
}

/** The usual lines under the name: ID, department, phone. */
function Fields({ p, color, sub, cols = 2, gap = 1.4, only }) {
  const all = [['ID No.', p.idNo, true], ['Department', p.dept], ['Valid until', p.valid], ['Blood group', p.blood], ['Phone', p.mobile]].filter((f) => f[1] && (!only || only.includes(f[0])));
  return (
    <div style={{ display: 'grid', gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gap: `${mm(gap)} ${mm(2.5)}` }}>
      {all.slice(0, cols * 2).map(([l, v, mono]) => <Field key={l} label={l} value={v} color={color} sub={sub} mono={mono} />)}
    </div>
  );
}

const shell = (d, children, extra) => {
  const { w, h } = cardSize(d);
  return (
    <div className="idc-card" style={{ width: mm(w), height: mm(h), position: 'relative', overflow: 'hidden', borderRadius: mm(3), background: d.t.bg, color: d.t.fg, fontFamily: FONT, boxSizing: 'border-box', lineHeight: 1.2, textAlign: 'left', ...extra }}>
      {children}
    </div>
  );
};

/* ------------------------------------------------------------------ fronts */
const FRONTS = {
  aurora: (d, p, co) => shell(d, <>
    <div style={box(0, 0, 31, 54, { background: G })} />
    <div style={box(0, 0, 31, 54, { background: 'radial-gradient(circle at 20% 10%, rgba(255,255,255,.28), transparent 55%)' })} />
    <Photo p={p} w={23} h={28} r={2.5} bg="rgba(255,255,255,.22)" style={box(4, 6, null, null, { border: `${mm(0.7)} solid #fff` })} />
    <div style={box(0, 37.5, 31, null, { textAlign: 'center', color: '#fff' })}>
      <div style={{ fontSize: mm(1.45), letterSpacing: '0.12em', fontWeight: 700, opacity: 0.85 }}>ID NO.</div>
      <div style={{ fontSize: mm(2.7), fontWeight: 800, fontFamily: MONO }}>{p.idNo}</div>
      <div style={{ fontSize: mm(1.6), marginTop: mm(1.2), fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase', opacity: 0.9 }}>{p.kind}</div>
    </div>
    <div style={box(35, 5, 47, null)}><Brand co={co} color={DEEP} sub="#6b6b70" /></div>
    <div style={box(35, 18, 47, null)}>
      <Name p={p} color="#1b1530" />
      <div style={{ fontSize: mm(2.5), fontWeight: 700, color: PINK, marginTop: mm(0.8), ...oneLine }}>{p.role}</div>
      <div style={{ height: mm(0.35), width: mm(12), background: G, margin: `${mm(2)} 0` }} />
      <Fields p={p} color="#1b1530" sub="#8a8794" only={['Department', 'Valid until', 'Phone', 'Blood group']} />
    </div>
    <div style={box(35, 50.4, 47, 0.8, { background: G, borderRadius: mm(1) })} />
  </>),

  classic: (d, p, co) => shell(d, <>
    <div style={box(0, 0, 86, 13, { background: G, display: 'flex', alignItems: 'center', padding: `0 ${mm(5)}` })}><Brand co={co} color="#fff" s={8} size={2.9} /></div>
    <Photo p={p} w={22} h={27} r={2} style={box(5, 17, null, null, { border: `${mm(0.4)} solid #e6dff5` })} />
    <div style={box(31, 17.5, 36, null)}>
      <Name p={p} color="#1b1530" size={4} />
      <div style={{ fontSize: mm(2.4), fontWeight: 700, color: PURPLE, marginTop: mm(0.8), ...oneLine }}>{p.role}</div>
      <div style={{ marginTop: mm(2.2) }}><Fields p={p} color="#1b1530" sub="#8a8794" cols={1} only={['Department', 'Valid until', 'Phone']} /></div>
    </div>
    <div style={box(68.5, 28, null, null)}><QR value={p.qr || p.idNo} s={14.5} fg={DEEP} /></div>
    <div style={box(0, 47.5, 86, 6.5, { background: '#f4effc', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: `0 ${mm(5)}`, fontSize: mm(2.2), fontWeight: 800, color: DEEP })}>
      <span style={{ fontFamily: MONO }}>{p.idNo}</span><span style={{ letterSpacing: '0.12em', textTransform: 'uppercase', fontSize: mm(1.8) }}>{p.kind}</span>
    </div>
  </>),

  midnight: (d, p, co) => shell(d, <>
    <div style={box(-12, -14, 50, 50, { borderRadius: '50%', background: 'radial-gradient(circle, rgba(140,70,220,.55), transparent 68%)' })} />
    <div style={box(56, 24, 46, 46, { borderRadius: '50%', background: 'radial-gradient(circle, rgba(233,30,99,.35), transparent 68%)' })} />
    <div style={box(6, 8, 27, 27, { borderRadius: '50%', background: G, padding: mm(0.9) })}><Photo p={p} w={25.2} h={25.2} r="round" bg="#2a2438" /></div>
    <div style={box(4.5, 39, 30, 6.5, { background: G, borderRadius: mm(3.3), display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: MONO, fontWeight: 800, fontSize: mm(2.5), color: '#fff' })}>{p.idNo}</div>
    <div style={box(40, 6, 42, null)}><Brand co={co} color="#fff" sub="#b9b3c9" s={7} size={2.3} /></div>
    <div style={box(40, 19, 42, null)}>
      <Name p={p} color="#fff" />
      <div style={{ fontSize: mm(2.5), fontWeight: 700, color: '#ff7aa8', marginTop: mm(0.8), ...oneLine }}>{p.role}</div>
      <div style={{ marginTop: mm(2.6) }}><Fields p={p} color="#f1eef8" sub="#9a93ad" only={['Department', 'Valid until', 'Phone', 'Blood group']} /></div>
    </div>
    <div style={box(0, 52.6, 86, 1.4, { background: G })} />
  </>),

  navy: (d, p, co) => shell(d, <>
    <div style={box(0, 0, 25, 54, { background: '#14284b' })} />
    <div style={box(0, 4.5, 25, null, { display: 'flex', justifyContent: 'center' })}><Logo s={8} /></div>
    <Photo p={p} w={22} h={27} r={1.5} bg="#31508a" style={box(12, 15, null, null, { border: `${mm(0.8)} solid #fff` })} />
    <div style={box(39, 5, 43, null, { fontSize: mm(2.3), fontWeight: 800, letterSpacing: '0.06em', color: '#14284b', textTransform: 'uppercase' })}>{co.name}</div>
    <div style={box(39, 9.5, 43, 0.3, { background: '#c9982f' })} />
    <div style={box(39, 14, 43, null)}>
      <Name p={p} color="#101828" />
      <div style={{ fontSize: mm(2.4), fontWeight: 700, color: '#2f6fd0', marginTop: mm(0.8), ...oneLine }}>{p.role}</div>
      <div style={{ marginTop: mm(2.6) }}><Fields p={p} color="#101828" sub="#667085" /></div>
    </div>
    <div style={box(25, 51.5, 61, 2.5, { background: '#c9982f' })} />
  </>),

  wave: (d, p, co) => shell(d, <>
    <svg viewBox="0 0 86 20" preserveAspectRatio="none" style={box(0, 36, 86, 18)}>
      <defs><linearGradient id="idc-wave" x1="0" x2="1"><stop offset="0" stopColor={PURPLE} /><stop offset="1" stopColor={PINK} /></linearGradient></defs>
      <path d="M0 9 C 18 0, 34 16, 52 8 S 78 2, 86 7 V20 H0 Z" fill="url(#idc-wave)" opacity="0.35" />
      <path d="M0 13 C 20 5, 36 19, 56 11 S 80 8, 86 11 V20 H0 Z" fill="url(#idc-wave)" />
    </svg>
    <div style={box(5, 5, 48, null)}><Brand co={co} color={DEEP} sub="#6b6b70" s={7} size={2.4} /></div>
    <div style={box(5, 17, 48, null)}>
      <Name p={p} color="#1b1530" />
      <div style={{ fontSize: mm(2.5), fontWeight: 700, color: PURPLE, marginTop: mm(0.8), ...oneLine }}>{p.role}</div>
      <div style={{ marginTop: mm(2) }}><Fields p={p} color="#1b1530" sub="#8a8794" only={['ID No.', p.valid ? 'Valid until' : 'Department']} /></div>
    </div>
    <div style={box(56, 6, 26, 26, { borderRadius: '50%', background: G, padding: mm(0.8) })}><Photo p={p} w={24.4} h={24.4} r="round" bg="#cdb8ee" style={{ border: `${mm(0.6)} solid #fff` }} /></div>
    <div style={box(5, 48.6, 76, null, { color: '#fff', fontSize: mm(1.9), fontWeight: 700, display: 'flex', justifyContent: 'space-between' })}><span>{co.website}</span><span style={{ textTransform: 'uppercase', letterSpacing: '0.1em' }}>{p.kind}</span></div>
  </>),

  minimal: (d, p, co) => shell(d, <>
    <div style={box(1.5, 1.5, 83, 51, { border: `${mm(0.25)} solid #d4d4d8`, borderRadius: mm(2) })} />
    <Photo p={p} w={21} h={26} r={1} bg="#3f3f46" style={box(6, 6.5, null, null)} />
    <div style={box(31, 6.5, 49, null)}>
      <div style={{ fontSize: mm(1.6), fontWeight: 700, letterSpacing: '0.18em', textTransform: 'uppercase', color: '#71717a' }}>{p.kind}{p.valid ? ` · valid until ${p.valid}` : ''}</div>
      <div style={{ marginTop: mm(1.4) }}><Name p={p} color="#09090b" size={4.4} weight={700} /></div>
      <div style={{ fontSize: mm(2.3), color: '#52525b', marginTop: mm(1), ...oneLine }}>{p.role}</div>
      <div style={{ height: mm(0.25), background: '#09090b', margin: `${mm(2.2)} 0 ${mm(1.8)}` }} />
      <div style={{ fontFamily: MONO, fontSize: mm(2.6), fontWeight: 700, color: '#09090b' }}>{p.idNo}</div>
    </div>
    <div style={box(6, 38.5, 74, null, { display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between' })}>
      <Brand co={co} color="#09090b" sub="#71717a" s={7} size={2.3} />
      <span style={{ width: mm(3), height: mm(3), background: G, display: 'block', marginBottom: mm(0.6) }} />
    </div>
  </>),

  diagonal: (d, p, co) => shell(d, <>
    <div style={box(0, 0, 86, 54, { background: G })} />
    <div style={box(0, 0, 86, 54, { background: '#fff', clipPath: 'polygon(40% 0, 100% 0, 100% 100%, 26% 100%)' })} />
    <Photo p={p} w={22} h={27} r={2} bg="rgba(255,255,255,.22)" style={box(4.5, 6, null, null, { border: `${mm(0.7)} solid #fff` })} />
    <div style={box(4.5, 36.5, 20, null, { color: '#fff' })}>
      <div style={{ fontSize: mm(1.45), letterSpacing: '0.12em', fontWeight: 700, opacity: 0.85 }}>ID NO.</div>
      <div style={{ fontSize: mm(2.5), fontWeight: 800, fontFamily: MONO }}>{p.idNo}</div>
    </div>
    <div style={box(40, 5, 43, null, { display: 'flex', justifyContent: 'flex-end' })}><Brand co={co} color={DEEP} sub="#6b6b70" s={7} size={2.3} /></div>
    <div style={box(40, 18, 43, null)}>
      <Name p={p} color="#1b1530" />
      <div style={{ display: 'inline-block', marginTop: mm(1.2), padding: `${mm(0.6)} ${mm(2)}`, borderRadius: mm(2), background: G, color: '#fff', fontSize: mm(2.1), fontWeight: 700, maxWidth: '100%', ...oneLine }}>{p.role}</div>
      <div style={{ marginTop: mm(2.2) }}><Fields p={p} color="#1b1530" sub="#8a8794" only={['Department', 'Valid until', 'Phone', 'Blood group']} /></div>
    </div>
  </>),

  tower: (d, p, co) => shell(d, <>
    <div style={box(-6, 0, 66, 33, { background: G, borderRadius: '0 0 50% 50% / 0 0 26% 26%' })} />
    <div style={box(0, 4, 54, null, { display: 'flex', justifyContent: 'center' })}><Brand co={co} color="#fff" s={6.5} size={2.3} /></div>
    <Photo p={p} w={27} h={27} r="round" bg="#b792ea" style={box(13.5, 17, null, null, { border: `${mm(1)} solid #fff` })} />
    <div style={box(4, 47, 46, null, { textAlign: 'center' })}>
      <Name p={p} color="#1b1530" align="center" size={4} />
      <div style={{ fontSize: mm(2.4), fontWeight: 700, color: PINK, marginTop: mm(0.8), ...oneLine }}>{p.role}</div>
    </div>
    <div style={box(6, 62.5, 42, 0.3, { background: '#e6dff5' })} />
    <div style={box(6, 65, 42, null)}><Fields p={p} color="#1b1530" sub="#8a8794" only={['ID No.', 'Department', 'Valid until', 'Phone', 'Blood group']} /></div>
    <div style={box(0, 80.5, 54, 5.5, { background: G, color: '#fff', fontSize: mm(1.9), fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', letterSpacing: '0.04em' })}>{co.website}</div>
  </>),

  nightTower: (d, p, co) => shell(d, <>
    <div style={box(-13, -20, 80, 62, { borderRadius: '50%', background: 'radial-gradient(circle, rgba(140,70,220,.6), transparent 66%)' })} />
    <div style={box(4, 4.5, 46, null, { display: 'flex', justifyContent: 'center' })}><Brand co={co} color="#fff" sub="#b9b3c9" s={6.5} size={2.2} /></div>
    <div style={box(13, 15.5, 28, 33, { background: G, borderRadius: mm(3), padding: mm(0.8) })}><Photo p={p} w={26.4} h={31.4} r={2.3} bg="#2a2438" /></div>
    <div style={box(4, 51.5, 46, null, { textAlign: 'center' })}>
      <Name p={p} color="#fff" align="center" size={4} />
      <div style={{ fontSize: mm(2.4), fontWeight: 700, color: '#ff7aa8', marginTop: mm(0.8), ...oneLine }}>{p.role}</div>
    </div>
    <div style={box(8, 67, 38, 10, { border: `${mm(0.25)} solid rgba(255,255,255,.28)`, borderRadius: mm(2), textAlign: 'center', paddingTop: mm(1.3) })}>
      <div style={{ fontSize: mm(1.45), letterSpacing: '0.14em', fontWeight: 700, color: '#9a93ad' }}>ID NO.</div>
      <div style={{ fontSize: mm(2.9), fontWeight: 800, fontFamily: MONO, color: '#fff' }}>{p.idNo}</div>
    </div>
    <div style={box(0, 79.8, 54, null, { textAlign: 'center', fontSize: mm(1.6), letterSpacing: '0.14em', textTransform: 'uppercase', color: '#b9b3c9', fontWeight: 700 })}>{p.kind}{p.valid ? ` · valid until ${p.valid}` : ''}</div>
    <div style={box(0, 84.4, 54, 1.6, { background: G })} />
  </>),

  clean: (d, p, co) => shell(d, <>
    <div style={box(4, 4.5, 46, null, { display: 'flex', justifyContent: 'center' })}><Brand co={co} color={DEEP} sub="#6b6b70" s={8} size={2.4} stack /></div>
    <Photo p={p} w={27} h={31} r={3} style={box(13.5, 22.5, null, null)} />
    <div style={box(4, 56, 46, null, { textAlign: 'center' })}>
      <Name p={p} color="#1b1530" align="center" size={4} />
      <div style={{ fontSize: mm(2.3), fontWeight: 600, color: '#6b6b70', marginTop: mm(0.8), ...oneLine }}>{p.role}</div>
    </div>
    <div style={box(0, 71.5, 54, 14.5, { background: G, color: '#fff', textAlign: 'center', paddingTop: mm(2.6) })}>
      <div style={{ fontSize: mm(1.5), letterSpacing: '0.14em', fontWeight: 700, opacity: 0.85 }}>{String(p.kind).toUpperCase()} ID</div>
      <div style={{ fontSize: mm(3.3), fontWeight: 800, fontFamily: MONO, marginTop: mm(0.5) }}>{p.idNo}</div>
      {p.valid && <div style={{ fontSize: mm(1.5), fontWeight: 700, opacity: 0.9, marginTop: mm(0.4) }}>Valid until {p.valid}</div>}
    </div>
  </>),

  ribbon: (d, p, co) => shell(d, <>
    <div style={box(0, 0, 11, 86, { background: G, display: 'flex', alignItems: 'center', justifyContent: 'center' })}>
      <span style={{ writingMode: 'vertical-rl', transform: 'rotate(180deg)', color: '#fff', fontSize: mm(2.6), fontWeight: 800, letterSpacing: '0.14em', textTransform: 'uppercase', whiteSpace: 'nowrap' }}>{co.name}</span>
    </div>
    <div style={box(11, 4.5, 43, null, { display: 'flex', justifyContent: 'center' })}><Logo s={8.5} /></div>
    <Photo p={p} w={25} h={29} r={2} style={box(20, 16, null, null, { border: `${mm(0.4)} solid #e6dff5` })} />
    <div style={box(13, 47.5, 39, null, { textAlign: 'center' })}>
      <Name p={p} color="#1b1530" align="center" size={3.7} />
      <div style={{ fontSize: mm(2.2), fontWeight: 700, color: PURPLE, marginTop: mm(0.7), ...oneLine }}>{p.role}</div>
      <div style={{ fontSize: mm(2.3), fontWeight: 800, fontFamily: MONO, color: '#1b1530', marginTop: mm(1.3) }}>{p.idNo}</div>
    </div>
    <div style={box(11, 67.5, 43, null, { display: 'flex', justifyContent: 'center' })}><QR value={p.qr || p.idNo} s={14.5} fg={DEEP} /></div>
    {p.valid && <div style={box(11, 82.6, 43, null, { textAlign: 'center', fontSize: mm(1.5), fontWeight: 700, color: '#6b6b70' })}>Valid until {p.valid}</div>}
  </>),

  slate: (d, p, co) => shell(d, <>
    <div style={box(0, 0, 54, 22, { background: '#2f3640' })} />
    <div style={box(5, 4, 44, null)}><Brand co={co} color="#fff" sub="#c3c9d2" s={6.5} size={2.2} /></div>
    <Photo p={p} w={24} h={29} r={1.5} bg="#5b6472" style={box(15, 13.5, null, null, { border: `${mm(1)} solid #fff` })} />
    <div style={box(5, 45, 44, null, { textAlign: 'center' })}>
      <Name p={p} color="#161a20" align="center" size={3.9} />
      <div style={{ fontSize: mm(2.3), fontWeight: 600, color: '#5b6472', marginTop: mm(0.8), ...oneLine }}>{p.role}</div>
    </div>
    <div style={box(6, 60.5, 42, 0.3, { background: '#d5d9df' })} />
    <div style={box(6, 63, 42, null)}><Fields p={p} color="#161a20" sub="#7b8494" only={['ID No.', 'Department', 'Valid until', 'Phone', 'Blood group']} /></div>
    <div style={box(0, 80.5, 54, 5.5, { background: '#e5e7eb', color: '#2f3640', fontSize: mm(1.8), fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center' })}>{co.website}</div>
  </>),

  blossom: (d, p, co) => shell(d, <>
    <div style={box(28, -16, 44, 44, { borderRadius: '50%', background: 'rgba(233,30,99,.14)' })} />
    <div style={box(-18, 62, 42, 42, { borderRadius: '50%', background: 'rgba(140,70,220,.14)' })} />
    <div style={box(36, 70, 26, 26, { borderRadius: '50%', background: 'rgba(233,30,99,.1)' })} />
    <div style={box(5, 5, 44, null)}><Brand co={co} color={DEEP} sub="#8a6f86" s={6.5} size={2.2} /></div>
    <div style={box(12, 17, 30, 30, { borderRadius: '50%', background: G, padding: mm(0.9) })}><Photo p={p} w={28.2} h={28.2} r="round" bg="#e9a9c6" style={{ border: `${mm(0.7)} solid #fff` }} /></div>
    <div style={box(4, 50.5, 46, null, { textAlign: 'center' })}>
      <Name p={p} color="#3a1638" align="center" size={4} />
      <div style={{ fontSize: mm(2.4), fontWeight: 700, color: PINK, marginTop: mm(0.8), ...oneLine }}>{p.role}</div>
    </div>
    <div style={box(10, 66.5, 34, 7.5, { background: '#fff', border: `${mm(0.3)} solid #f3a6c3`, borderRadius: mm(3.8), display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: MONO, fontWeight: 800, fontSize: mm(2.6), color: '#3a1638' })}>{p.idNo}</div>
    <div style={box(0, 78, 54, null, { textAlign: 'center', fontSize: mm(1.6), letterSpacing: '0.14em', textTransform: 'uppercase', color: '#8a6f86', fontWeight: 700 })}>{p.kind}{p.valid ? ` · valid until ${p.valid}` : ''}</div>
  </>),

  gold: (d, p, co) => shell(d, <>
    <div style={box(1.6, 1.6, 50.8, 82.8, { border: `${mm(0.25)} solid #d4af37`, borderRadius: mm(2) })} />
    <div style={box(4, 5.5, 46, null, { display: 'flex', justifyContent: 'center' })}><Logo s={8} /></div>
    <div style={box(4, 15, 46, null, { textAlign: 'center', color: '#d4af37', fontSize: mm(2.1), fontWeight: 700, letterSpacing: '0.14em', textTransform: 'uppercase', lineHeight: 1.15 })}>{co.name}</div>
    <Photo p={p} w={24} h={29} r={1} bg="#2a2a2e" style={box(15, 22.5, null, null, { border: `${mm(0.5)} solid #d4af37` })} />
    <div style={box(5, 54.5, 44, null, { textAlign: 'center' })}>
      <Name p={p} color="#fff" align="center" size={3.9} weight={700} />
      <div style={{ fontSize: mm(2.2), fontWeight: 600, color: '#d4af37', marginTop: mm(0.9), letterSpacing: '0.06em', textTransform: 'uppercase', ...oneLine }}>{p.role}</div>
    </div>
    <div style={box(17, 68.5, 20, 0.25, { background: '#d4af37' })} />
    <div style={box(5, 70.5, 44, null, { textAlign: 'center' })}>
      <div style={{ fontSize: mm(1.45), letterSpacing: '0.16em', fontWeight: 700, color: '#8f8a78' }}>ID NO.</div>
      <div style={{ fontSize: mm(2.9), fontWeight: 700, fontFamily: MONO, color: '#f4e7b5' }}>{p.idNo}</div>
      {p.valid && <div style={{ fontSize: mm(1.5), fontWeight: 700, color: '#8f8a78', letterSpacing: '0.08em', marginTop: mm(0.4) }}>VALID UNTIL {String(p.valid).toUpperCase()}</div>}
    </div>
  </>),
};

/* ------------------------------------------------------------------ more designs: 9 layouts, each in 6 colour sets */
export const PALETTES = [
  { id: 'brand', name: 'Brand', a: PURPLE, b: PINK, deep: DEEP },
  { id: 'ocean', name: 'Ocean', a: '#0284c7', b: '#1d4ed8', deep: '#1e3a8a' },
  { id: 'emerald', name: 'Emerald', a: '#059669', b: '#0f766e', deep: '#064e3b' },
  { id: 'sunset', name: 'Sunset', a: '#ea580c', b: '#be123c', deep: '#7c2d12' },
  { id: 'royal', name: 'Royal', a: '#4338ca', b: '#7c3aed', deep: '#312e81' },
  { id: 'graphite', name: 'Graphite', a: '#4b5563', b: '#111827', deep: '#111827' },
];
const grad = (c, deg = 135) => `linear-gradient(${deg}deg, ${c.a}, ${c.b})`;
const INK = '#161a20';
const SUB = '#6b7280';
const idBlock = (p, color, sub, size = 2.6) => (
  <>
    <div style={{ fontSize: mm(1.45), letterSpacing: '0.12em', fontWeight: 700, color: sub }}>ID NO.</div>
    <div style={{ fontSize: mm(size), fontWeight: 800, fontFamily: MONO, color }}>{p.idNo}</div>
  </>
);
const validLine = (p, color, size = 1.5) => (p.valid ? <div style={{ fontSize: mm(size), fontWeight: 700, color, marginTop: mm(0.5) }}>Valid until {p.valid}</div> : null);

const TEMPLATES = {
  // wide: name on a thick colour band along the bottom
  banner: (d, p, co) => { const c = d.c; return shell(d, <>
    <div style={box(5, 4.5, 50, null)}><Brand co={co} color={c.deep} sub={SUB} s={7} size={2.4} /></div>
    <div style={box(60, 5, 22, null, { textAlign: 'right' })}>{idBlock(p, INK, SUB, 2.4)}</div>
    <div style={box(0, 31, 86, 23, { background: grad(c, 90) })} />
    <Photo p={p} w={22} h={27} r={2} bg={c.deep} style={box(6, 17, null, null, { border: `${mm(0.8)} solid #fff` })} />
    <div style={box(32, 17.5, 50, null)}><Fields p={p} color={INK} sub={SUB} cols={3} only={['Department', 'Valid until', 'Blood group']} /></div>
    <div style={box(32, 34, 50, null, { color: '#fff' })}>
      <Name p={p} color="#fff" size={4.3} />
      <div style={{ fontSize: mm(2.4), fontWeight: 600, marginTop: mm(0.8), opacity: 0.92, ...oneLine }}>{p.role}</div>
    </div>
    <div style={box(6, 47.5, 22, null, { color: '#fff', fontSize: mm(1.6), fontWeight: 700, letterSpacing: '0.12em', textTransform: 'uppercase', textAlign: 'center' })}>{p.kind}</div>
  </>); },

  // wide: white with colour quarter-circles in two corners
  corner: (d, p, co) => { const c = d.c; return shell(d, <>
    <div style={box(58, -24, 48, 48, { borderRadius: '50%', background: grad(c) })} />
    <div style={box(-14, 42, 28, 28, { borderRadius: '50%', background: grad(c), opacity: 0.85 })} />
    <div style={box(5, 4.5, 50, null)}><Brand co={co} color={c.deep} sub={SUB} s={7} size={2.4} /></div>
    <div style={box(6, 16, 25, 25, { borderRadius: '50%', background: grad(c), padding: mm(0.8) })}><Photo p={p} w={23.4} h={23.4} r="round" bg={c.deep} style={{ border: `${mm(0.6)} solid #fff` }} /></div>
    <div style={box(35, 17, 47, null)}>
      <Name p={p} color={INK} />
      <div style={{ fontSize: mm(2.4), fontWeight: 700, color: c.a, marginTop: mm(0.8), ...oneLine }}>{p.role}</div>
      <div style={{ marginTop: mm(2.2) }}><Fields p={p} color={INK} sub={SUB} only={['ID No.', 'Department', 'Valid until', 'Blood group']} /></div>
    </div>
    <div style={box(64, 4.5, 18, null, { color: '#fff', fontSize: mm(1.7), fontWeight: 800, letterSpacing: '0.12em', textTransform: 'uppercase', textAlign: 'right' })}>{p.kind}</div>
  </>); },

  // wide: dark left half with the photo, light right half with the details
  duo: (d, p, co) => { const c = d.c; return shell(d, <>
    <div style={box(0, 0, 32, 54, { background: '#14161c' })} />
    <div style={box(0, 0, 32, 1.6, { background: grad(c, 90) })} />
    <Photo p={p} w={22} h={27} r={2} bg={grad(c)} style={box(5, 7, null, null)} />
    <div style={box(0, 37, 32, null, { textAlign: 'center' })}>{idBlock(p, '#fff', '#9aa1ad')}</div>
    <div style={box(0, 46.5, 32, null, { textAlign: 'center', fontSize: mm(1.6), fontWeight: 700, letterSpacing: '0.14em', textTransform: 'uppercase', color: '#c9ced6' })}>{p.kind}</div>
    <div style={box(32, 0, 54, 54, { background: `linear-gradient(180deg, transparent, ${c.a}1f), #fff` })} />
    <div style={box(36, 5, 46, null)}><Brand co={co} color={c.deep} sub={SUB} s={7} size={2.3} /></div>
    <div style={box(36, 18, 46, null)}>
      <Name p={p} color={INK} />
      <div style={{ fontSize: mm(2.4), fontWeight: 700, color: c.a, marginTop: mm(0.8), ...oneLine }}>{p.role}</div>
      <div style={{ height: mm(0.35), width: mm(12), background: grad(c, 90), margin: `${mm(2)} 0` }} />
      <Fields p={p} color={INK} sub={SUB} only={['Department', 'Valid until', 'Phone', 'Blood group']} />
    </div>
  </>); },

  // wide: a colour frame around a white panel, photo on the right
  frame: (d, p, co) => { const c = d.c; return shell(d, <>
    <div style={box(0, 0, 86, 54, { background: grad(c) })} />
    <div style={box(1.8, 1.8, 82.4, 50.4, { background: '#fff', borderRadius: mm(2) })} />
    <div style={box(6, 5.5, 48, null)}><Brand co={co} color={c.deep} sub={SUB} s={7} size={2.3} /></div>
    <div style={box(6, 17.5, 48, null)}>
      <Name p={p} color={INK} />
      <div style={{ display: 'inline-block', marginTop: mm(1.1), padding: `${mm(0.5)} ${mm(1.8)}`, borderRadius: mm(2), border: `${mm(0.3)} solid ${c.a}`, color: c.a, fontSize: mm(2), fontWeight: 700, maxWidth: '100%', ...oneLine }}>{p.role}</div>
      <div style={{ marginTop: mm(2) }}><Fields p={p} color={INK} sub={SUB} only={['ID No.', 'Department', 'Valid until', 'Blood group']} /></div>
    </div>
    <Photo p={p} w={22} h={27} r={2} bg={grad(c)} style={box(58, 7, null, null)} />
    <div style={box(58, 36.5, 22, 6, { background: grad(c, 90), borderRadius: mm(1.2), color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: mm(1.7), fontWeight: 800, letterSpacing: '0.12em', textTransform: 'uppercase' })}>{p.kind}</div>
  </>); },

  // wide: slanted colour stripes behind the photo, big ID along the bottom
  slash: (d, p, co) => { const c = d.c; return shell(d, <>
    <div style={box(0, 0, 86, 54, { background: grad(c), clipPath: 'polygon(0 0, 30% 0, 14% 100%, 0 100%)' })} />
    <div style={box(0, 0, 86, 54, { background: c.a, opacity: 0.25, clipPath: 'polygon(30% 0, 36% 0, 20% 100%, 14% 100%)' })} />
    <Photo p={p} w={21} h={26} r={2} bg={c.deep} style={box(9, 8, null, null, { border: `${mm(0.8)} solid #fff` })} />
    <div style={box(36, 5, 46, null, { display: 'flex', justifyContent: 'flex-end' })}><Brand co={co} color={c.deep} sub={SUB} s={6.5} size={2.2} /></div>
    <div style={box(36, 16.5, 46, null)}>
      <Name p={p} color={INK} />
      <div style={{ fontSize: mm(2.4), fontWeight: 700, color: c.a, marginTop: mm(0.8), ...oneLine }}>{p.role}</div>
      <div style={{ marginTop: mm(2) }}><Fields p={p} color={INK} sub={SUB} only={['Department', 'Valid until', 'Blood group']} cols={3} /></div>
    </div>
    <div style={box(24, 43.5, 58, 6.5, { borderTop: `${mm(0.3)} solid ${c.a}55`, paddingTop: mm(1.3), display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' })}>
      <span style={{ fontFamily: MONO, fontSize: mm(2.8), fontWeight: 800, color: INK }}>{p.idNo}</span>
      <span style={{ fontSize: mm(1.7), fontWeight: 800, letterSpacing: '0.12em', textTransform: 'uppercase', color: c.a }}>{p.kind}</span>
    </div>
  </>); },

  // tall: a big colour circle at the top, square photo
  arc: (d, p, co) => { const c = d.c; return shell(d, <>
    <div style={box(-13, -46, 80, 80, { borderRadius: '50%', background: grad(c) })} />
    <div style={box(0, 4, 54, null, { display: 'flex', justifyContent: 'center' })}><Brand co={co} color="#fff" s={6.5} size={2.2} /></div>
    <Photo p={p} w={26} h={30} r={3} bg={c.deep} style={box(14, 16, null, null, { border: `${mm(0.9)} solid #fff` })} />
    <div style={box(4, 49, 46, null, { textAlign: 'center' })}>
      <Name p={p} color={INK} align="center" size={4} />
      <div style={{ fontSize: mm(2.4), fontWeight: 700, color: c.a, marginTop: mm(0.8), ...oneLine }}>{p.role}</div>
    </div>
    <div style={box(9, 64.5, 36, 9.5, { border: `${mm(0.3)} solid ${c.a}`, borderRadius: mm(2), textAlign: 'center', paddingTop: mm(1.1) })}>{idBlock(p, INK, SUB, 2.8)}</div>
    <div style={box(0, 76.5, 54, null, { textAlign: 'center', fontSize: mm(1.6), letterSpacing: '0.12em', textTransform: 'uppercase', color: SUB, fontWeight: 700 })}>{p.kind}{p.valid ? ` · valid until ${p.valid}` : ''}</div>
    <div style={box(0, 84, 54, 2, { background: grad(c, 90) })} />
  </>); },

  // tall: dark card with a colour edge and a ringed round photo
  noir: (d, p, co) => { const c = d.c; return shell(d, <>
    <div style={box(0, 0, 3, 86, { background: grad(c, 180) })} />
    <div style={box(20, -18, 50, 50, { borderRadius: '50%', background: `radial-gradient(circle, ${c.a}66, transparent 68%)` })} />
    <div style={box(7, 5, 43, null)}><Brand co={co} color="#fff" sub="#aeb4bf" s={6.5} size={2.2} /></div>
    <div style={box(13.5, 17, 30, 30, { borderRadius: '50%', background: grad(c), padding: mm(0.9) })}><Photo p={p} w={28.2} h={28.2} r="round" bg="#262a33" /></div>
    <div style={box(6, 50.5, 45, null, { textAlign: 'center' })}>
      <Name p={p} color="#fff" align="center" size={4} />
      <div style={{ fontSize: mm(2.4), fontWeight: 700, color: '#e5e7eb', marginTop: mm(0.8), opacity: 0.85, ...oneLine }}>{p.role}</div>
    </div>
    <div style={box(10.5, 66, 36, 8.5, { background: grad(c, 90), borderRadius: mm(4.3), display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: MONO, fontWeight: 800, fontSize: mm(2.7), color: '#fff' })}>{p.idNo}</div>
    <div style={box(3, 77.5, 51, null, { textAlign: 'center', fontSize: mm(1.6), letterSpacing: '0.12em', textTransform: 'uppercase', color: '#aeb4bf', fontWeight: 700 })}>{p.kind}{p.valid ? ` · valid until ${p.valid}` : ''}</div>
  </>); },

  // tall: flat colour top, photo across the join, QR and ID in a tinted footer
  half: (d, p, co) => { const c = d.c; return shell(d, <>
    <div style={box(0, 0, 54, 30, { background: grad(c) })} />
    <div style={box(5, 4.5, 44, null)}><Brand co={co} color="#fff" s={6.5} size={2.2} /></div>
    <Photo p={p} w={25} h={29} r={2.5} bg={c.deep} style={box(14.5, 14.5, null, null, { border: `${mm(0.9)} solid #fff` })} />
    <div style={box(4, 46, 46, null, { textAlign: 'center' })}>
      <Name p={p} color={INK} align="center" size={3.9} />
      <div style={{ fontSize: mm(2.3), fontWeight: 700, color: c.a, marginTop: mm(0.8), ...oneLine }}>{p.role}</div>
    </div>
    <div style={box(0, 62, 54, 24, { background: `${c.a}16` })} />
    <div style={box(5, 65, 27, null)}>
      {idBlock(p, INK, SUB, 2.5)}
      <div style={{ fontSize: mm(1.6), fontWeight: 800, letterSpacing: '0.12em', textTransform: 'uppercase', color: c.a, marginTop: mm(1.4) }}>{p.kind}</div>
      {validLine(p, SUB)}
    </div>
    <div style={box(34, 65, null, null)}><QR value={p.qr || p.idNo} s={15} fg={c.deep} /></div>
  </>); },

  // tall: event badge, with the kind of card in big letters on top
  badge: (d, p, co) => { const c = d.c; return shell(d, <>
    <div style={box(0, 0, 54, 13, { background: grad(c, 90), color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: mm(4), fontWeight: 900, letterSpacing: '0.16em', textTransform: 'uppercase' })}>{p.kind}</div>
    <Photo p={p} w={30} h={34} r={2} bg={grad(c)} style={box(12, 17, null, null)} />
    <div style={box(4, 53.5, 46, null, { textAlign: 'center' })}>
      <Name p={p} color={INK} align="center" size={4.2} />
      <div style={{ fontSize: mm(2.3), fontWeight: 700, color: c.a, marginTop: mm(0.8), ...oneLine }}>{p.role}</div>
    </div>
    <div style={box(5, 68.5, 44, null, { display: 'flex', alignItems: 'center', gap: mm(1.8), justifyContent: 'center' })}>
      <Logo s={5.5} r={1.2} />
      <span style={{ fontSize: mm(2), fontWeight: 800, color: c.deep }}>{co.name}</span>
    </div>
    <div style={box(0, 76, 54, 10, { background: '#14161c', color: '#fff', textAlign: 'center', paddingTop: mm(1.5) })}>
      <div style={{ fontFamily: MONO, fontSize: mm(2.9), fontWeight: 800 }}>{p.idNo}</div>
      {validLine(p, '#c9ced6', 1.45)}
    </div>
  </>); },
};

const TEMPLATE_LIST = [
  { id: 'banner', name: 'Banner', orient: 'L', note: 'Name on a colour band' },
  { id: 'corner', name: 'Corner', orient: 'L', note: 'Colour circles in the corners' },
  { id: 'duo', name: 'Duo', orient: 'L', note: 'Dark and light halves', darkBack: true },
  { id: 'frame', name: 'Frame', orient: 'L', note: 'Colour frame, photo on the right' },
  { id: 'slash', name: 'Slash', orient: 'L', note: 'Slanted colour stripes' },
  { id: 'arc', name: 'Arc', orient: 'P', note: 'Big colour circle on top' },
  { id: 'noir', name: 'Noir', orient: 'P', note: 'Dark with a colour edge', darkBack: true },
  { id: 'half', name: 'Half', orient: 'P', note: 'Colour top, QR on the front' },
  { id: 'badge', name: 'Badge', orient: 'P', note: 'Event badge style' },
];
const MORE_DESIGNS = TEMPLATE_LIST.flatMap((t) => PALETTES.map((c) => ({
  id: `${t.id}-${c.id}`, tpl: t.id, c, name: `${t.name} ${c.name}`, orient: t.orient, note: t.note,
  t: t.darkBack
    ? { bg: '#14161c', fg: '#ffffff', sub: '#aeb4bf', accent: c.a, bar: grad(c, 90), barFg: '#fff', qr: '#14161c' }
    : { bg: '#ffffff', fg: INK, sub: SUB, accent: c.a, bar: grad(c, 90), barFg: '#fff', qr: c.deep },
})));

const light = { bg: '#ffffff', fg: '#1b1530', sub: '#6b6b70', accent: PURPLE, bar: G, barFg: '#fff', qr: DEEP };
const dark = { bg: '#15121f', fg: '#ffffff', sub: '#b9b3c9', accent: '#ff7aa8', bar: G, barFg: '#fff', qr: '#15121f' };

export const DESIGNS = [
  { id: 'aurora', name: 'Aurora', orient: 'L', note: 'Brand colour side panel', t: light },
  { id: 'classic', name: 'Classic', orient: 'L', note: 'Brand header, QR on the front', t: light },
  { id: 'midnight', name: 'Midnight', orient: 'L', note: 'Dark with a glow', t: dark },
  { id: 'navy', name: 'Corporate Navy', orient: 'L', note: 'Navy and gold, formal', t: { bg: '#ffffff', fg: '#101828', sub: '#667085', accent: '#2f6fd0', bar: '#14284b', barFg: '#fff', qr: '#14284b' } },
  { id: 'wave', name: 'Wave', orient: 'L', note: 'White with a brand wave', t: light },
  { id: 'minimal', name: 'Minimal', orient: 'L', note: 'Black and white, plain', t: { bg: '#fafafa', fg: '#09090b', sub: '#71717a', accent: '#09090b', bar: '#09090b', barFg: '#fff', qr: '#09090b' } },
  { id: 'diagonal', name: 'Diagonal', orient: 'L', note: 'Brand colour cut on a slant', t: light },
  { id: 'tower', name: 'Tower', orient: 'P', note: 'Brand colour top, round photo', t: light },
  { id: 'nightTower', name: 'Night Tower', orient: 'P', note: 'Dark, tall card', t: dark },
  { id: 'clean', name: 'Clean', orient: 'P', note: 'White with a brand footer', t: light },
  { id: 'ribbon', name: 'Ribbon', orient: 'P', note: 'Side ribbon, QR on the front', t: light },
  { id: 'slate', name: 'Slate', orient: 'P', note: 'Grey, formal', t: { bg: '#ffffff', fg: '#161a20', sub: '#5b6472', accent: '#2f3640', bar: '#2f3640', barFg: '#fff', qr: '#2f3640' } },
  { id: 'blossom', name: 'Blossom', orient: 'P', note: 'Soft pink', t: { bg: '#fff5f8', fg: '#3a1638', sub: '#8a6f86', accent: PINK, bar: G, barFg: '#fff', qr: '#3a1638' } },
  { id: 'gold', name: 'Black and Gold', orient: 'P', note: 'Black with gold lines', t: { bg: '#0d0d0f', fg: '#ffffff', sub: '#a9a493', accent: '#d4af37', bar: '#d4af37', barFg: '#0d0d0f', qr: '#0d0d0f' } },
  ...MORE_DESIGNS,
];
export const designById = (id) => DESIGNS.find((d) => d.id === id) || DESIGNS[0];

export function CardFront({ design, person, company }) {
  return (FRONTS[design.id] || TEMPLATES[design.tpl])(design, person, company);
}

/* ------------------------------------------------------------------ back */
function ContactLines({ co, color, sub, size = 1.9 }) {
  const rows = [co.address, co.phone && `Phone: ${co.phone}`, co.email && `Email: ${co.email}`, co.website, co.emergency && `Emergency: ${co.emergency}`].filter(Boolean);
  return (
    <div style={{ fontSize: mm(size), lineHeight: 1.35, color }}>
      {rows.map((r, i) => <div key={i} style={{ color: i === 0 ? sub : color, fontWeight: i === 0 ? 500 : 600 }}>{r}</div>)}
    </div>
  );
}

export function CardBack({ design, person: p, company: co }) {
  const t = design.t;
  const found = co.foundLine || `If found, please return this card to ${co.name}.`;
  const small = { fontSize: mm(1.6), lineHeight: 1.3, color: t.sub };
  const darkCard = /^#(0|1)/.test(t.bg);
  const sigH = design.orient === 'L' ? 7 : 5;
  const sign = (
    <div style={{ textAlign: 'center' }}>
      {co.signature && (
        <div style={{ height: mm(sigH), display: 'flex', alignItems: 'flex-end', justifyContent: 'center', marginBottom: mm(0.3) }}>
          <img src={co.signature} alt="Signature" style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain', display: 'block', background: darkCard ? '#fff' : 'transparent', borderRadius: mm(0.6), padding: darkCard ? mm(0.3) : 0, boxSizing: 'border-box' }} />
        </div>
      )}
      <div style={{ height: mm(0.25), background: t.sub, opacity: 0.7 }} />
      <div style={{ ...small, marginTop: mm(0.6), letterSpacing: '0.06em' }}>Authorised signatory</div>
    </div>
  );
  const meta = [p.joined && ['Issued', p.joined], p.valid && ['Valid until', p.valid], p.blood && ['Blood group', p.blood]].filter(Boolean);
  if (design.orient === 'L') {
    return shell(design, <>
      <div style={box(0, 0, 86, 2.2, { background: t.bar })} />
      <div style={box(5, 6, 52, null)}><Brand co={co} color={t.fg} sub={t.sub} s={7} size={2.4} /></div>
      <div style={box(5, 16.5, 52, null)}><ContactLines co={co} color={t.fg} sub={t.sub} /></div>
      <div style={box(5, 33.5, 52, null, { display: 'flex', gap: mm(4) })}>
        {meta.map(([l, v]) => <Field key={l} label={l} value={v} color={t.fg} sub={t.sub} size={2} />)}
      </div>
      <div style={box(5, 41.5, 52, null, { ...small, fontStyle: 'italic' })}>{found}</div>
      <div style={box(61.5, 6, null, null, { textAlign: 'center' })}>
        <QR value={p.qr || p.idNo} s={19} fg={t.qr} />
        <div style={{ fontFamily: MONO, fontSize: mm(2), fontWeight: 700, color: t.fg, marginTop: mm(0.8) }}>{p.idNo}</div>
      </div>
      <div style={box(60, co.signature ? 30 : 37.5, 22, null)}>{sign}</div>
      <div style={box(0, 48.5, 86, 5.5, { background: t.bar, color: t.barFg, fontSize: mm(1.5), fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: `0 ${mm(4)}`, textAlign: 'center' })}>
        Property of {co.name}. Show it on request. Not transferable.
      </div>
    </>);
  }
  return shell(design, <>
    <div style={box(0, 0, 54, 2.2, { background: t.bar })} />
    <div style={box(4, 6, 46, null, { display: 'flex', justifyContent: 'center' })}><Brand co={co} color={t.fg} sub={t.sub} s={6.5} size={2.2} /></div>
    <div style={box(0, 17.5, 54, null, { display: 'flex', flexDirection: 'column', alignItems: 'center' })}>
      <QR value={p.qr || p.idNo} s={20} fg={t.qr} />
      <div style={{ fontFamily: MONO, fontSize: mm(2.1), fontWeight: 700, color: t.fg, marginTop: mm(0.8) }}>{p.idNo}</div>
    </div>
    <div style={box(5, 43.5, 44, null, { textAlign: 'center' })}><ContactLines co={co} color={t.fg} sub={t.sub} size={1.8} /></div>
    <div style={box(5, 59.5, 44, null, { display: 'flex', justifyContent: 'center', gap: mm(3), textAlign: 'center' })}>
      {meta.slice(0, 3).map(([l, v]) => <Field key={l} label={l} value={v} color={t.fg} sub={t.sub} size={1.9} />)}
    </div>
    <div style={box(5, 66.5, 44, null, { ...small, fontStyle: 'italic', textAlign: 'center' })}>{found}</div>
    <div style={box(15, co.signature ? 70.6 : 75, 24, null)}>{sign}</div>
    <div style={box(0, 81, 54, 5, { background: t.bar, color: t.barFg, fontSize: mm(1.35), fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: `0 ${mm(3)}`, textAlign: 'center', lineHeight: 1.15 })}>
      Property of {co.name}. Not transferable.
    </div>
  </>);
}

/* ------------------------------------------------------------------ lanyard bands */
const stripes = `repeating-linear-gradient(45deg, ${PURPLE} 0 4mm, ${PINK} 4mm 8mm)`;
export const BANDS = [
  { id: 'gradient-name', name: 'Brand colours with name', bg: `linear-gradient(90deg, ${PURPLE}, ${PINK}, ${PURPLE})`, fg: '#fff', text: true, logo: true },
  { id: 'gradient', name: 'Brand colours, plain', bg: `linear-gradient(90deg, ${PURPLE}, ${PINK}, ${PURPLE})` },
  { id: 'purple', name: 'Purple with name', bg: PURPLE, fg: '#fff', text: true },
  { id: 'pink', name: 'Pink with name', bg: PINK, fg: '#fff', text: true },
  { id: 'black', name: 'Black with logo and name', bg: '#111114', fg: '#fff', text: true, logo: true },
  { id: 'navy', name: 'Navy with name', bg: '#14284b', fg: '#fff', text: true },
  { id: 'white', name: 'White with logo and name', bg: '#ffffff', fg: DEEP, text: true, logo: true, outline: true },
  { id: 'logos', name: 'Repeating logo', bg: '#f4effc', logo: true, outline: true },
  { id: 'stripes', name: 'Slanted stripes', bg: stripes },
  { id: 'edge', name: 'Black with brand edges', bg: `linear-gradient(180deg, ${PINK} 0 14%, #111114 14% 86%, ${PURPLE} 86% 100%)`, fg: '#fff', text: true },
  { id: 'dots', name: 'Purple with pink dots', bg: `radial-gradient(circle, ${PINK} 0 22%, transparent 24%) 0 0 / 5mm 5mm, ${DEEP}` },
  { id: 'grey', name: 'Grey with name', bg: '#4b5563', fg: '#fff', text: true },
];
export const bandById = (id) => BANDS.find((b) => b.id === id) || BANDS[0];
export const BAND_WIDTHS = [15, 20, 25];

/** A lanyard strip, `length` × `width` mm, lying flat. */
export function Band({ band, width = 20, length = 190, company, cut }) {
  const unit = (band.text ? String(company.name).length * width * 0.3 : 0) + (band.logo ? width : 0) + width * 0.9;
  const count = band.text || band.logo ? Math.ceil(length / unit) + 1 : 0;
  return (
    <div className="idc-band" style={{ width: mm(length), height: mm(width), background: band.bg, overflow: 'hidden', display: 'flex', alignItems: 'center', boxSizing: 'border-box', flex: 'none', outline: cut ? `${mm(0.2)} dashed #9ca3af` : band.outline ? '1px solid #e3e3e4' : undefined, fontFamily: FONT }}>
      {Array.from({ length: count }, (_, i) => (
        <span key={i} style={{ display: 'inline-flex', alignItems: 'center', gap: mm(width * 0.2), paddingLeft: mm(width * 0.45), flex: 'none', whiteSpace: 'nowrap' }}>
          {band.logo && <Logo s={width * 0.62} r={width * 0.13} />}
          {band.text && <span style={{ color: band.fg, fontWeight: 800, fontSize: mm(width * 0.36), letterSpacing: '0.06em', textTransform: 'uppercase', lineHeight: 1 }}>{company.name}</span>}
        </span>
      ))}
    </div>
  );
}
