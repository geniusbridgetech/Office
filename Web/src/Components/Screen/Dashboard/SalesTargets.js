import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Trophy, Target, Check, Lock, Plus, Trash2, Gift, Sparkles, Loader2 } from 'lucide-react';
import { CountUp } from '../../Utils/Motion/Motion';
import { api, cx, Modal } from '../Office/officeCommon';

/**
 * Sales targets: levels for the month, each with an incentive and a reward.
 *   Sales person: a card that changes its look with every level reached, and a one-time celebration.
 *   Manager / Admin: the plan, the team's progress and "Set targets".
 * <TargetWatcher /> alone only shows the celebration (the Sales page uses it).
 */
const usd = (n) => `$${Math.round(Number(n) || 0).toLocaleString('en-US')}`;

const pay = (n, cur) => (cur === 'INR' ? `₹${Math.round(Number(n) || 0).toLocaleString('en-IN')}` : usd(n));
const short = (n, cur) => (n >= 1000 ? `${cur === 'INR' ? '₹' : '$'}${+(n / 1000).toFixed(1)}k` : pay(n, cur));
const prize = (t) => [t.incentive ? `${pay(t.incentive, t.cur)} ${t.word || 'incentive'}` : '', t.reward].filter(Boolean).join(' + ');
const START = { name: 'Start', bg: 'linear-gradient(120deg,#24164f 0%,#3c267e 60%,#5a3fb0 100%)', glow: '#6d4fc7' };
const LEVELS = [
  { name: 'Bronze', bg: 'linear-gradient(120deg,#6b3a17 0%,#a8642a 55%,#dc9a5b 100%)', glow: '#dc9a5b' },
  { name: 'Silver', bg: 'linear-gradient(120deg,#3b4452 0%,#6f7b8c 55%,#b9c2cf 100%)', glow: '#c9d2de' },
  { name: 'Gold', bg: 'linear-gradient(120deg,#7a4a05 0%,#c98a0a 55%,#f4c93c 100%)', glow: '#f6cf4a' },
  { name: 'Diamond', bg: 'linear-gradient(120deg,#2a1a5e 0%,#6d4fc7 50%,#2fc4e8 100%)', glow: '#5fd8f5' },
  { name: 'Legend', bg: 'linear-gradient(120deg,#7a123f 0%,#c0267a 50%,#ff9a3d 100%)', glow: '#ff9a3d' },
];
const levelAt = (i) => (i <= 0 ? START : LEVELS[Math.min(i, LEVELS.length) - 1]);
export const EXAMPLE_PLAN = [
  { amount: 10000, incentive: 2000, reward: '' },
  { amount: 20000, incentive: 3000, reward: 'Domestic trip' },
  { amount: 30000, incentive: 5000, reward: 'International trip' },
  { amount: 50000, incentive: 7000, reward: '3 International trips in a year' },
];
const CSS = `
@keyframes gbtTgtShine { 0% { transform: translateX(-120%) skewX(-18deg); } 60%, 100% { transform: translateX(320%) skewX(-18deg); } }
@keyframes gbtTgtPop { 0% { transform: scale(.6); opacity: 0; } 60% { transform: scale(1.06); opacity: 1; } 100% { transform: scale(1); opacity: 1; } }
@keyframes gbtTgtRing { 0% { transform: scale(.8); opacity: .7; } 100% { transform: scale(2.1); opacity: 0; } }
@keyframes gbtTgtBob { 0%, 100% { transform: translateY(0) rotate(-4deg); } 50% { transform: translateY(-6px) rotate(4deg); } }
.gbt-tgt-shine { animation: gbtTgtShine 3.6s ease-in-out infinite; }
.gbt-tgt-pop { animation: gbtTgtPop .55s cubic-bezier(.2,.9,.3,1.2) both; }
.gbt-tgt-ring { animation: gbtTgtRing 1.8s ease-out infinite; }
.gbt-tgt-bob { animation: gbtTgtBob 2.4s ease-in-out infinite; }
@media (prefers-reduced-motion: reduce) { .gbt-tgt-shine, .gbt-tgt-pop, .gbt-tgt-ring, .gbt-tgt-bob { animation: none; } }
`;
const Styles = () => <style>{CSS}</style>;

/* ---------------------------------------------------------------- celebration */
function Confetti() {
  const ref = useRef(null);
  useEffect(() => {
    const c = ref.current;
    if (!c || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return undefined;
    const ctx = c.getContext('2d');
    const fit = () => { c.width = window.innerWidth; c.height = window.innerHeight; };
    fit();
    window.addEventListener('resize', fit);
    const colors = ['#6d4fc7', '#f6cf4a', '#34b27b', '#3b9be0', '#ff6b8b', '#ffffff', '#ff9a3d'];
    const bits = Array.from({ length: 170 }, (_, i) => {
      const side = i % 2 ? 1 : -1;
      return {
        x: c.width / 2 + side * (c.width * 0.42), y: c.height * 0.72,
        vx: -side * (4 + Math.random() * 9), vy: -(9 + Math.random() * 11),
        w: 6 + Math.random() * 7, h: 4 + Math.random() * 5, r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4,
        col: colors[i % colors.length], delay: Math.random() * 500,
      };
    });
    let raf = 0;
    const t0 = performance.now();
    const tick = (now) => {
      const t = now - t0;
      ctx.clearRect(0, 0, c.width, c.height);
      for (const b of bits) {
        if (t < b.delay) continue;
        b.vy += 0.28; b.vx *= 0.992; b.x += b.vx; b.y += b.vy; b.r += b.vr;
        ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.r);
        ctx.globalAlpha = Math.max(0, 1 - Math.max(0, t - 3200) / 1400);
        ctx.fillStyle = b.col; ctx.fillRect(-b.w / 2, -b.h / 2, b.w, b.h); ctx.restore();
      }
      if (t < 4700) raf = requestAnimationFrame(tick); else ctx.clearRect(0, 0, c.width, c.height);
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', fit); };
  }, []);
  return <canvas ref={ref} className="absolute inset-0 w-full h-full pointer-events-none" aria-hidden="true" />;
}

function Celebration({ tier, level, onClose }) {
  useEffect(() => {
    const k = (e) => (e.key === 'Escape' || e.key === 'Enter') && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  const lv = levelAt(level);
  return (
    <div className="fixed inset-0 z-[100000] flex items-center justify-center p-4 bg-[#120b2b]/80 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="Target achieved">
      <Styles />
      <Confetti />
      <div className="gbt-tgt-pop relative w-full max-w-[420px] rounded-3xl overflow-hidden bg-white dark:bg-[#1e1c26] shadow-2xl text-center">
        <div className="relative px-6 pt-9 pb-7 text-white overflow-hidden" style={{ background: lv.bg }}>
          <span className="gbt-tgt-shine absolute inset-y-0 left-0 w-1/3 bg-white/25 blur-md" aria-hidden="true" />
          <span className="relative inline-flex items-center justify-center w-24 h-24">
            <span className="gbt-tgt-ring absolute inset-0 rounded-full border-2 border-white/70" aria-hidden="true" />
            <span className="gbt-tgt-ring absolute inset-0 rounded-full border-2 border-white/50" style={{ animationDelay: '.9s' }} aria-hidden="true" />
            <span className="gbt-tgt-bob relative w-20 h-20 rounded-full bg-white/20 ring-2 ring-white/60 flex items-center justify-center"><Trophy size={40} aria-hidden="true" /></span>
          </span>
          <p className="relative mt-4 text-[13px] font-black uppercase tracking-[0.18em] text-white/85">{lv.name} level</p>
          <h2 className="relative mt-1 text-[28px] leading-tight font-black">Target achieved!</h2>
          <p className="relative mt-1 text-[38px] leading-none font-black tabular-nums">{pay(tier.amount, tier.tcur)}</p>
        </div>
        <div className="px-6 py-5">
          <p className="text-[14px] font-bold text-slate-500 dark:text-slate-400">You earned</p>
          <p className="mt-1 text-[20px] leading-snug font-black text-slate-900 dark:text-white">{prize(tier) || 'This level'}</p>
          <button type="button" onClick={onClose} autoFocus
            className="mt-5 w-full h-12 rounded-xl bg-brand-800 hover:bg-[#2f1d66] text-white text-[16px] font-black whitespace-nowrap cursor-pointer">Awesome!</button>
        </div>
      </div>
    </div>
  );
}

/** Loads my targets, shows the celebration once for a newly reached level. */
export function useTargets(on = true) {
  const [t, setT] = useState(null);
  const [party, setParty] = useState(null);
  const [edit, setEdit] = useState(false);
  const load = useCallback(async () => {
    const r = await api('getSalesTargets', {});
    if (r?.error !== 'False' || !r.data) return;
    setT(r.data);
    const fresh = r.data.celebrate || [];
    if (fresh.length && r.data.mine) {
      const top = fresh[fresh.length - 1];
      setParty((p) => p || { tier: top, level: r.data.mine.tiers.findIndex((x) => x.amount === top.amount) + 1 });
    }
  }, []);
  useEffect(() => {
    if (!on) return undefined;
    load();
    const again = () => load();
    const tm = setInterval(() => { if (document.visibilityState === 'visible') load(); }, 60000);
    window.addEventListener('gbt-sales-changed', again);
    return () => { clearInterval(tm); window.removeEventListener('gbt-sales-changed', again); };
  }, [load, on]);
  const closeParty = useCallback(() => { setParty((p) => { if (p && !p.replay) api('seenSalesTarget', {}); return null; }); }, []);
  return { t, load, party, setParty, closeParty, edit, setEdit };
}

/** Only the celebration (for pages other than the dashboard). Tell it a sale changed with the "gbt-sales-changed" window event. */
export function TargetWatcher() {
  const { party, closeParty } = useTargets();
  return party ? <Celebration tier={party.tier} level={party.level} onClose={closeParty} /> : null;
}

/* ---------------------------------------------------------------- sales person's card */
function MyTarget({ mine, label, onReplay }) {
  const tiers = mine.tiers || [];
  const lv = levelAt(mine.reached);
  const top = tiers[tiers.length - 1].amount;
  const tc = tiers[0].tcur;
  const pct = Math.max(0, Math.min(100, (mine.amount / top) * 100));
  const done = mine.reached >= tiers.length;
  return (
    <section className="relative rounded-2xl overflow-hidden text-white shadow-[0_6px_24px_rgba(60,38,126,0.25)]" style={{ background: lv.bg }} aria-label="My sales target">
      <Styles />
      {mine.reached > 0 && <span className="gbt-tgt-shine absolute inset-y-0 left-0 w-1/4 bg-white/20 blur-md pointer-events-none" aria-hidden="true" />}
      <div className="relative p-4 sm:p-5">
        <div className="flex items-center gap-3">
          <span className={cx('w-12 h-12 rounded-2xl bg-white/15 ring-1 ring-white/40 flex items-center justify-center shrink-0', mine.reached > 0 && 'gbt-tgt-bob')}>
            {mine.reached > 0 ? <Trophy size={24} aria-hidden="true" /> : <Target size={24} aria-hidden="true" />}
          </span>
          <div className="flex-1 min-w-0">
            <p className="text-[12.5px] font-black uppercase tracking-[0.14em] text-white/80 truncate">My target · {label}</p>
            <p className="text-[30px] leading-tight font-black tabular-nums truncate"><CountUp value={pay(mine.amount, tc)} /></p>
          </div>
          <span className="shrink-0 h-8 px-3 rounded-full bg-white/20 ring-1 ring-white/40 inline-flex items-center gap-1.5 text-[13px] font-black whitespace-nowrap">
            <Sparkles size={14} aria-hidden="true" />{mine.reached > 0 ? `${lv.name} level` : 'Level 0'}
          </span>
        </div>

        <p className="mt-2 text-[14.5px] font-bold text-white/95">
          {done ? `Top level reached. You earned ${prize(tiers[tiers.length - 1]) || 'the top reward'}.`
            : <>{pay(mine.next.amount - mine.amount, tc)} more to reach {levelAt(mine.reached + 1).name}{prize(mine.next) ? <>: <span className="font-black">{prize(mine.next)}</span></> : ''}</>}
        </p>

        {/* the road: one bar, a mark at every level */}
        <div className="relative mt-4 h-3 rounded-full bg-black/25">
          <span className="absolute inset-y-0 left-0 rounded-full bg-white transition-[width] duration-1000 ease-out" style={{ width: `${pct}%`, boxShadow: `0 0 12px ${lv.glow}` }} />
          {tiers.map((t, i) => (
            <span key={t.amount} className={cx('absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-5 h-5 rounded-full ring-2 flex items-center justify-center',
              i < mine.reached ? 'bg-white ring-white text-brand-800' : 'bg-black/40 ring-white/60 text-white/80')} style={{ left: `${Math.min(100, (t.amount / top) * 100)}%`, marginLeft: i === tiers.length - 1 ? -10 : 0 }} aria-hidden="true">
              {i < mine.reached ? <Check size={12} strokeWidth={4} /> : <span className="w-1.5 h-1.5 rounded-full bg-white/80" />}
            </span>
          ))}
        </div>

        <ul className="mt-4 grid grid-cols-2 lg:grid-cols-4 gap-2">
          {tiers.map((t, i) => {
            const got = i < mine.reached;
            const Tag = got ? 'button' : 'div';
            return (
              <li key={t.amount} className="min-w-0">
                <Tag type={got ? 'button' : undefined} onClick={got ? () => onReplay(t, i + 1) : undefined} title={got ? 'Show the celebration again' : undefined}
                  className={cx('w-full h-full text-left rounded-xl px-3 py-2.5 ring-1 block', got ? 'bg-white text-slate-900 ring-white cursor-pointer hover:brightness-95' : i === mine.reached ? 'bg-white/20 ring-white/60' : 'bg-black/15 ring-white/20')}>
                  <span className="flex items-center gap-1.5 text-[11.5px] font-black uppercase tracking-wide">
                    {got ? <Check size={13} strokeWidth={4} className="text-emerald-600" aria-hidden="true" /> : <Lock size={12} className="opacity-80" aria-hidden="true" />}
                    <span className={cx('truncate', got ? 'text-emerald-700' : 'text-white/85')}>{levelAt(i + 1).name}{got ? ' · reached' : i === mine.reached ? ' · next' : ''}</span>
                  </span>
                  <span className="block mt-0.5 text-[19px] leading-tight font-black tabular-nums">{pay(t.amount, t.tcur)}</span>
                  <span className={cx('block mt-0.5 text-[12.5px] font-bold leading-snug', got ? 'text-slate-600' : 'text-white/90')}>{prize(t) || 'No reward set'}</span>
                </Tag>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------- Manager / Admin */
const inputCls = 'keep-size w-full h-11 px-3 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#1e1c26] text-[15px] text-slate-900 dark:text-white';
const numOnly = (v) => String(v).replace(/[^\d]/g, '').slice(0, 9);

function SetTargets({ t, onClose, onSaved }) {
  const blank = { amount: '', incentive: '', reward: '' };
  const rowsOf = (list) => (list && list.length ? list.map((x) => ({ amount: String(x.amount), incentive: String(x.incentive || ''), reward: x.reward || '' })) : [blank]);
  const [who, setWho] = useState(0);
  const [rows, setRows] = useState(rowsOf(t.plan));
  const [cur, setCur] = useState(t.plan?.[0]?.cur === 'INR' ? 'INR' : 'USD');
  const [tcur, setTcur] = useState(t.plan?.[0]?.tcur === 'INR' ? 'INR' : 'USD');
  const [word, setWord] = useState(t.plan?.[0]?.word === 'bonus' ? 'bonus' : 'incentive');
  const Word = word === 'bonus' ? 'Bonus' : 'Incentive';
  const sign = cur === 'INR' ? '₹' : '$';
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const pick = (id) => {
    setWho(id); setErr('');
    const p = t.team.find((x) => x.id === id);
    const list = id ? (p?.own_plan ? p.tiers : []) : t.plan;
    setRows(rowsOf(list));
    if (list?.[0]) { setCur(list[0].cur === 'INR' ? 'INR' : 'USD'); setTcur(list[0].tcur === 'INR' ? 'INR' : 'USD'); setWord(list[0].word === 'bonus' ? 'bonus' : 'incentive'); }
  };
  const set = (i, k, v) => setRows((r) => r.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const save = async () => {
    const tiers = rows.filter((r) => Number(r.amount) > 0).map((r) => ({ amount: Number(r.amount), incentive: Number(r.incentive) || 0, reward: r.reward.trim() }));
    if (!who && !tiers.length) { setErr('Add at least one level with a sales amount.'); return; }
    if (new Set(tiers.map((x) => x.amount)).size !== tiers.length) { setErr('Two levels have the same sales amount.'); return; }
    setBusy(true);
    const r = await api('saveSalesTargets', { user_id: who, tiers, cur, word, tcur });
    setBusy(false);
    if (r?.error === 'False') onSaved(); else setErr(r?.message || 'Could not save the targets');
  };
  const btn = 'h-11 px-4 rounded-xl text-[15px] font-black whitespace-nowrap cursor-pointer inline-flex items-center justify-center gap-1.5';
  return (
    <Modal title={`Set sales targets · ${t.month_label}`} onClose={onClose} wide
      footer={(
        <div className="flex items-center gap-2 w-full">
          {err && <p className="flex-1 min-w-0 text-[13.5px] font-bold text-red-600" role="alert">{err}</p>}
          <span className="flex-1" />
          <button type="button" onClick={onClose} className={cx(btn, 'border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200')}>Cancel</button>
          <button type="button" onClick={save} disabled={busy} className={cx(btn, 'bg-brand-800 hover:bg-[#2f1d66] text-white disabled:opacity-60')}>{busy && <Loader2 size={15} className="animate-spin" />}Save targets</button>
        </div>
      )}>
      <div className="space-y-3">
        <label className="block">
          <span className="block mb-1 text-[13.5px] font-bold text-slate-600 dark:text-slate-300">Who is this plan for?</span>
          <select value={who} onChange={(e) => pick(Number(e.target.value))} className={inputCls}>
            <option value={0}>Everyone in Sales</option>
            {t.team.map((p) => <option key={p.id} value={p.id}>{p.name}{p.own_plan ? ' (own plan)' : ''}</option>)}
          </select>
        </label>
        {who > 0 && <p className="text-[13px] text-slate-500 dark:text-slate-400">A plan here is only for this person. Save it with no levels to put them back on the plan for everyone.</p>}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <label className="block min-w-0">
            <span className="block mb-1 text-[13.5px] font-bold text-slate-600 dark:text-slate-300">Sales target in</span>
            <select value={tcur} onChange={(e) => setTcur(e.target.value)} className={inputCls}>
              <option value="USD">Dollar ($)</option>
              <option value="INR">Rupee (₹)</option>
            </select>
          </label>
          <label className="block min-w-0">
            <span className="block mb-1 text-[13.5px] font-bold text-slate-600 dark:text-slate-300">Reward money in</span>
            <select value={cur} onChange={(e) => setCur(e.target.value)} className={inputCls}>
              <option value="USD">Dollar ($)</option>
              <option value="INR">Rupee (₹)</option>
            </select>
          </label>
          <label className="block min-w-0">
            <span className="block mb-1 text-[13.5px] font-bold text-slate-600 dark:text-slate-300">Call it</span>
            <select value={word} onChange={(e) => setWord(e.target.value)} className={inputCls}>
              <option value="incentive">Incentive</option>
              <option value="bonus">Bonus</option>
            </select>
          </label>
        </div>
        <div className="hidden sm:grid grid-cols-[1fr_1fr_1.6fr_44px] gap-2 text-[12.5px] font-black uppercase tracking-wide text-slate-500">
          <span>Sales to reach ({tcur === 'INR' ? '₹' : '$'})</span><span>{Word} ({sign})</span><span>Extra reward</span><span />
        </div>
        {rows.map((r, i) => (
          <div key={i} className="grid grid-cols-2 sm:grid-cols-[1fr_1fr_1.6fr_44px] gap-2 items-center">
            <input inputMode="numeric" value={r.amount} onChange={(e) => set(i, 'amount', numOnly(e.target.value))} placeholder="10000" aria-label={`Level ${i + 1}: sales to reach`} className={inputCls} />
            <input inputMode="numeric" value={r.incentive} onChange={(e) => set(i, 'incentive', numOnly(e.target.value))} placeholder="2000" aria-label={`Level ${i + 1}: ${word}`} className={inputCls} />
            <input value={r.reward} onChange={(e) => set(i, 'reward', e.target.value.slice(0, 120))} placeholder="Trip, gift... (optional)" aria-label={`Level ${i + 1}: extra reward`} className={cx(inputCls, 'col-span-1')} />
            <button type="button" onClick={() => setRows((x) => (x.length > 1 ? x.filter((_, j) => j !== i) : [blank]))} aria-label={`Remove level ${i + 1}`}
              className="h-11 w-11 rounded-xl border border-slate-300 dark:border-slate-600 text-slate-500 hover:text-red-600 hover:border-red-300 inline-flex items-center justify-center cursor-pointer justify-self-end"><Trash2 size={16} /></button>
          </div>
        ))}
        <div className="flex flex-wrap gap-2 pt-1">
          <button type="button" disabled={rows.length >= 8} onClick={() => setRows((x) => [...x, blank])} className={cx(btn, 'h-10 border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 disabled:opacity-50')}><Plus size={15} />Add level</button>
          <button type="button" onClick={() => setRows(rowsOf(EXAMPLE_PLAN))} className={cx(btn, 'h-10 text-brand-800 dark:text-purple-300 hover:bg-brand-800/[0.07]')}>Fill example plan</button>
        </div>
      </div>
    </Modal>
  );
}

const card = 'rounded-2xl border border-slate-200/80 dark:border-slate-700/70 bg-white dark:bg-[#1e1c26] shadow-[0_1px_2px_rgba(0,0,0,0.04)]';
function TeamTargets({ t, onEdit }) {
  const plan = t.plan || [];
  return (
    <section className={cx(card, 'min-w-0 overflow-hidden')} aria-label="Sales targets">
      <div className="flex items-center gap-2 px-4 sm:px-5 pt-4 pb-3">
        <Target size={17} className="text-brand-800 dark:text-purple-300 shrink-0" aria-hidden="true" />
        <h2 className="flex-1 min-w-0 text-[16px] font-black text-slate-900 dark:text-white truncate">Sales targets<span className="font-bold text-slate-500 dark:text-slate-400"> · {t.month_label}</span></h2>
        <button type="button" onClick={onEdit} className="h-9 px-3.5 rounded-xl bg-brand-800 hover:bg-[#2f1d66] text-white text-[13.5px] font-black whitespace-nowrap cursor-pointer shrink-0">Set targets</button>
      </div>
      {!plan.length ? (
        <p className="px-4 sm:px-5 pb-4 text-[14px] text-slate-500 dark:text-slate-400">No targets yet. Set levels with an incentive and a reward, and every sales person sees them on their dashboard.</p>
      ) : (
        <ul className="px-4 sm:px-5 pb-3 grid grid-cols-2 lg:grid-cols-4 gap-2">
          {plan.map((x, i) => (
            <li key={x.amount} className="rounded-xl px-3 py-2.5 text-white min-w-0" style={{ background: levelAt(i + 1).bg }}>
              <span className="block text-[11.5px] font-black uppercase tracking-wide text-white/85 truncate">{levelAt(i + 1).name}</span>
              <span className="block text-[19px] leading-tight font-black tabular-nums">{pay(x.amount, x.tcur)}</span>
              <span className="flex items-start gap-1 mt-0.5 text-[12.5px] font-bold leading-snug"><Gift size={13} className="mt-0.5 shrink-0" aria-hidden="true" /><span className="min-w-0">{prize(x) || 'No reward set'}</span></span>
            </li>
          ))}
        </ul>
      )}
      {t.team.length > 0 && (plan.length > 0 || t.team.some((p) => p.own_plan)) && t.team.map((p) => {
        const tiers = p.tiers || [];
        const top = tiers.length ? tiers[tiers.length - 1].amount : 0;
        const lv = levelAt(p.reached);
        const tc = tiers[0]?.tcur || plan[0]?.tcur;
        return (
          <div key={p.id} className="flex items-center gap-3 px-4 sm:px-5 py-[11px] border-t border-slate-100 dark:border-slate-700/60">
            <span className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 text-white" style={{ background: lv.bg }} aria-hidden="true">{p.reached > 0 ? <Trophy size={16} /> : <Target size={16} />}</span>
            <span className="flex-1 min-w-0">
              <span className="flex items-center gap-2">
                <b className="text-[14.5px] text-slate-900 dark:text-white truncate">{p.name}</b>
                <span className="text-[11.5px] font-black px-2 py-0.5 rounded-full whitespace-nowrap bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-200">{p.reached > 0 ? lv.name : 'No level yet'}</span>
                {p.own_plan && <span className="text-[11.5px] font-bold text-slate-500 whitespace-nowrap">own plan</span>}
              </span>
              <span className="block mt-1.5 h-1.5 rounded-full bg-slate-100 dark:bg-white/10 overflow-hidden"><span className="block h-full rounded-full" style={{ width: `${top ? Math.min(100, (p.amount / top) * 100) : 0}%`, background: lv.bg }} /></span>
              <span className="block mt-1 text-[12.5px] text-slate-500 dark:text-slate-400 truncate">{!tiers.length ? 'No plan' : p.next ? `${pay(p.next.amount - p.amount, tc)} more to ${short(p.next.amount, tc)}` : 'Top level reached'}</span>
            </span>
            <span className="text-[16px] font-black text-slate-900 dark:text-white tabular-nums shrink-0">{pay(p.amount, tc)}</span>
          </div>
        );
      })}
    </section>
  );
}

/** The card on the dashboard: the right view for the person signed in. `s` is useTargets(). Nothing when there is nothing to show. */
export function TargetsCard({ s }) {
  const { t } = s;
  if (!t) return null;
  if (t.can_edit) return <TeamTargets t={t} onEdit={() => s.setEdit(true)} />;
  if (!t.mine || !t.mine.tiers?.length) return null;
  return <MyTarget mine={t.mine} label={t.month_label} onReplay={(tier, level) => s.setParty({ tier, level, replay: true })} />;
}
/** The "Set targets" window and the celebration. Put it on the page once. */
export function TargetsLayers({ s }) {
  return (
    <>
      {s.edit && s.t && <SetTargets t={s.t} onClose={() => s.setEdit(false)} onSaved={() => { s.setEdit(false); s.load(); }} />}
      {s.party && <Celebration tier={s.party.tier} level={s.party.level} onClose={s.closeParty} />}
    </>
  );
}
