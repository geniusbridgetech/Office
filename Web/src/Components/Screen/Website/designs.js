import React, { useEffect, useState } from 'react';
import { Check, Loader2 } from 'lucide-react';
import { Btn, cx, Modal } from '../Office/officeCommon';

/**
 * Website designer: the starting designs. Each card is a small drawing of the design made from its own
 * colours, fonts and shapes, so it always matches what the design really looks like.
 */
const SHAPE = { square: 0, soft: 3, round: 5, pill: 99 };
const grad = (c) => (c.gradient ? `linear-gradient(${c.angle}deg, ${c.primary}, ${c.accent})` : c.primary);
const tint = (hex, a) => `${hex.slice(0, 7)}${Math.round(a * 255).toString(16).padStart(2, '0')}`;

const loaded = new Set();
const loadFont = (name) => {
  if (loaded.has(name)) return;
  loaded.add(name);
  const el = document.createElement('link');
  el.rel = 'stylesheet';
  el.href = `https://fonts.googleapis.com/css?family=${name.replace(/ /g, '+')}:400,700&display=swap`;
  document.head.appendChild(el);
};

/** title: the headline to draw, with the highlighted words between stars ("Good food, *freshly made*"). button: the first button's words. */
export function DesignThumb({ t, title, button }) {
  const c = t.colors, r = SHAPE[t.buttons.shape] ?? 5;
  useEffect(() => { loadFont(t.fonts.heading); }, [t.fonts.heading]);
  const card = {
    borderRadius: Math.min(8, t.cards.radius / 2.4), border: `1px solid ${tint(c.line, t.cards.style === 'outline' ? 0.3 : 0.12)}`,
    background: t.cards.style === 'glass' ? tint(c.line, 0.06) : t.cards.style === 'outline' ? 'transparent' : c.panel,
    boxShadow: t.cards.style === 'shadow' ? `0 4px 10px -4px ${tint(c.line, 0.35)}` : 'none',
  };
  const main = t.buttons.style === 'outline' ? { boxShadow: `inset 0 0 0 1.5px ${c.primary}`, color: c.primary }
    : t.buttons.style === 'soft' ? { background: tint(c.primary, 0.16), color: c.primary } : { background: grad(c), color: c.onBrand };
  const side = t.hero?.layout === 'split', left = side || t.hero?.layout === 'left';
  const words = (
    <div style={{ textAlign: left ? 'left' : 'center', flex: 1, minWidth: 0 }}>
      <div style={{ fontFamily: `"${t.fonts.heading}", sans-serif`, fontWeight: 700, fontSize: title ? (side ? 12 : 14) : side ? 15 : 17, lineHeight: 1.1, color: c.head }}>
        {(title || 'Your *big idea* here').split('*').map((part, i) => (i % 2
          ? <span key={i} style={{ background: grad(c), WebkitBackgroundClip: 'text', color: 'transparent' }}>{part}</span> : part))}
      </div>
      <div style={{ height: 3, width: left ? '80%' : '60%', margin: left ? '7px 0 0' : '7px auto 0', borderRadius: 2, background: tint(c.muted, 0.6) }} />
      <div style={{ height: 3, width: left ? '55%' : '40%', margin: left ? '4px 0 0' : '4px auto 0', borderRadius: 2, background: tint(c.muted, 0.6) }} />
      <div style={{ display: 'flex', gap: 5, marginTop: 9, justifyContent: left ? 'flex-start' : 'center' }}>
        <span style={{ ...main, borderRadius: r, fontSize: 7, fontWeight: 700, padding: '4px 9px', textTransform: t.buttons.caps ? 'uppercase' : 'none' }}>{button || 'Button'}</span>
        <span style={{ borderRadius: r, fontSize: 7, fontWeight: 700, padding: '4px 9px', color: c.head, border: `1px solid ${tint(c.line, 0.25)}` }}>Second</span>
      </div>
    </div>
  );
  return (
    <div aria-hidden="true" style={{ background: c.bg, color: c.text }} className="relative aspect-[16/11] overflow-hidden rounded-t-xl px-3 pt-2.5 select-none">
      <div className="flex items-center gap-1.5">
        <span style={{ width: 10, height: 10, borderRadius: 3, background: grad(c) }} />
        <span style={{ height: 3, width: 26, borderRadius: 2, background: c.head }} />
        <span className="flex-1" />
        {[0, 1, 2].map((i) => <span key={i} style={{ height: 3, width: 14, borderRadius: 2, background: tint(c.muted, 0.7) }} />)}
        <span style={{ ...main, borderRadius: r, height: 9, width: 24 }} />
      </div>
      <div className="flex items-center gap-3" style={{ marginTop: side ? 16 : 14 }}>
        {words}
        {side && (
          <div style={{ ...card, width: '40%', padding: 7 }}>
            {[0, 1, 2].map((i) => <div key={i} className="flex items-center gap-1.5" style={{ marginTop: i ? 5 : 0 }}><span style={{ width: 8, height: 8, borderRadius: 99, background: grad(c) }} /><span style={{ height: 3, flex: 1, borderRadius: 2, background: tint(c.head, 0.7) }} /></div>)}
          </div>
        )}
      </div>
      <div className="absolute inset-x-3 bottom-0 grid grid-cols-3 gap-1.5" style={{ transform: 'translateY(30%)' }}>
        {[0, 1, 2].map((i) => (
          <div key={i} style={{ ...card, padding: 6, height: 44 }}>
            <span style={{ display: 'block', width: 10, height: 10, borderRadius: 3, background: grad(c) }} />
            <span style={{ display: 'block', height: 3, width: '70%', marginTop: 5, borderRadius: 2, background: c.head }} />
            <span style={{ display: 'block', height: 2, width: '90%', marginTop: 4, borderRadius: 2, background: tint(c.muted, 0.6) }} />
          </div>
        ))}
      </div>
    </div>
  );
}

/** Takes only the look of a design (colours, fonts, button and card shapes, movement, top bar style); pages and wording stay. */
export const applyLook = (site, from) => ({
  ...site, template: from.template,
  // The top banner's bridge has its own two colours; cleared so it follows the new design's colours
  pages: site.pages.map((p) => ({ ...p, sections: p.sections.map((s) => (s.type === 'hero' ? { ...s, props: { ...s.props, artFrom: '', artTo: '' } } : s)) })),
  settings: {
    ...site.settings, colors: from.settings.colors, fonts: from.settings.fonts, buttons: from.settings.buttons, cards: from.settings.cards, effects: from.settings.effects,
    header: { ...site.settings.header, style: from.settings.header.style, progress: from.settings.header.progress },
  },
});

/** The grid of designs. onPick(design, 'look' | 'all'). */
export function DesignPicker({ templates, current, onPick, busy }) {
  const [chosen, setChosen] = useState(null);
  return (
    <>
      <p className="text-[13px] text-slate-600 dark:text-slate-400">Pick a design to start from. You can change every colour, font, button and section afterwards.</p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-1" data-designs>
        {templates.map((t) => (
          <button key={t.id} type="button" onClick={() => setChosen(t)} disabled={busy}
            className={cx('text-left rounded-xl border-2 bg-white dark:bg-[#1e1c26] overflow-hidden cursor-pointer transition hover:shadow-md disabled:opacity-60', current === t.id ? 'border-ok-600' : 'border-slate-200 dark:border-slate-700 hover:border-[#3c267e]')}>
            <DesignThumb t={t} />
            <span className="block px-3 py-2.5 border-t border-slate-200 dark:border-slate-700">
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[15px] font-black text-slate-900 dark:text-white">{t.name}
                {current === t.id && <span className="inline-flex items-center gap-1 whitespace-nowrap text-[12px] font-black px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200"><Check size={12} /> In use</span>}</span>
              <span className="block text-[13px] text-slate-600 dark:text-slate-400">{t.about}</span>
            </span>
          </button>
        ))}
      </div>
      {chosen && (
        <Modal title={`Use "${chosen.name}"`} onClose={() => setChosen(null)}>
          <div className="space-y-2.5">
            <button type="button" disabled={busy} onClick={() => { onPick(chosen, 'look'); setChosen(null); }}
              className="w-full p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 text-left hover:border-[#3c267e] hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer">
              <span className="block text-[15px] font-black text-slate-900 dark:text-white">Change the look only</span>
              <span className="block text-[13px] text-slate-600 dark:text-slate-400">Colours, fonts, button and card shapes come from this design. Your pages, sections, texts and pictures stay as they are.</span>
            </button>
            <button type="button" disabled={busy} onClick={() => { onPick(chosen, 'all'); setChosen(null); }}
              className="w-full p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 text-left hover:border-[#3c267e] hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer">
              <span className="block text-[15px] font-black text-slate-900 dark:text-white">Start again from this design</span>
              <span className="block text-[13px] text-slate-600 dark:text-slate-400">Replaces the whole draft with this design's own layout and wording. Undo brings your draft back.</span>
            </button>
            <p className="text-[13px] text-slate-500 dark:text-slate-400 flex items-center gap-2">{busy && <Loader2 size={14} className="animate-spin" />} Either way, the live website does not change until you press Make live.</p>
          </div>
          <div className="mt-3 flex justify-end"><Btn onClick={() => setChosen(null)}>Cancel</Btn></div>
        </Modal>
      )}
    </>
  );
}
