import React, { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';

/**
 * Motion for the existing design: nothing here changes how a screen looks at rest, only how it arrives.
 *   NavPill       the highlight behind the active menu row / rail button; it slides to the next one
 *   CountUp       a number that counts up to its value ("42", "6 h", "2 days")
 *   usePageEnter  a short fade-and-rise when a different page opens
 * Everything stops for people who turned on "reduce motion" on their computer.
 * The entrance of cards and rows is plain CSS: see "Motion layer" in App.css.
 */
const SPRING = { type: 'spring', stiffness: 520, damping: 40, mass: 0.7 };

/** Put it first inside a `relative isolate` row; it only renders in the active one. */
export function NavPill({ show, id = 'side-pill', className = 'rounded-[inherit] bg-white dark:bg-brand-300 shadow-[0_4px_12px_rgba(0,0,0,0.18)]' }) {
  const still = useReducedMotion();
  if (!show) return null;
  return <motion.span layoutId={id} aria-hidden="true" transition={still ? { duration: 0 } : SPRING} className={`absolute inset-0 -z-10 ${className}`} />;
}

const easeOut = (p) => 1 - Math.pow(1 - p, 3);
/** Counts the leading whole number of `value` up from the number shown before. Anything else is shown as it is. */
export function CountUp({ value, duration = 650 }) {
  const still = useReducedMotion();
  const text = value === null || value === undefined ? '' : String(value);
  const m = text.match(/^(\d{1,7})(?![\d.,:])(.*)$/s);
  const target = m ? Number(m[1]) : null;
  const [shown, setShown] = useState(target);
  const from = useRef(0);
  useEffect(() => {
    if (target === null) return undefined;
    if (still || target === from.current) { setShown(target); from.current = target; return undefined; }
    const start = from.current; let raf; let t0 = null;
    const step = (t) => {
      if (t0 === null) t0 = t;
      const p = Math.min(1, (t - t0) / duration);
      setShown(Math.round(start + (target - start) * easeOut(p)));
      if (p < 1) raf = requestAnimationFrame(step); else from.current = target;
    };
    raf = requestAnimationFrame(step);
    return () => { cancelAnimationFrame(raf); from.current = target; };
  }, [target, still, duration]);
  if (target === null) return <>{text}</>;
  return <>{shown === null ? target : shown}{m[2]}</>;
}

/** Plays a short entrance on `ref` each time `key` changes (a different page), without remounting anything. */
export function usePageEnter(ref, key, enabled = true) {
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    const el = ref.current;
    if (!enabled || !el || typeof el.animate !== 'function') return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    el.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.2,.8,.2,1)' });
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
}
