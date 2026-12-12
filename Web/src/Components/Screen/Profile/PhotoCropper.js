import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowUp, ArrowDown, ArrowLeft, ArrowRight, ZoomIn, X } from 'lucide-react';

const V = 280;     // the square you see, in pixels
const OUT = 360;   // the saved picture
const STEP = 16;   // one press of an arrow

/**
 * Place a new profile photo before it is saved: drag it (or use the arrows) to move it up, down, left and right,
 * and zoom in. What is inside the square is what everyone sees. onSave gets a square JPEG data URL.
 */
export default function PhotoCropper({ src, onCancel, onSave }) {
  const [img, setImg] = useState(null);
  const [zoom, setZoom] = useState(1);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const drag = useRef(null);

  useEffect(() => {
    const i = new Image();
    i.onload = () => {
      setImg(i);
      const s = V / Math.min(i.width, i.height);
      setPos({ x: (V - i.width * s) / 2, y: (V - i.height * s) / 2 });
    };
    i.src = src;
  }, [src]);

  const scale = img ? (V / Math.min(img.width, img.height)) * zoom : 1;
  const w = img ? img.width * scale : V;
  const h = img ? img.height * scale : V;
  // the picture always covers the whole square
  const clamp = (p, ww = w, hh = h) => ({ x: Math.min(0, Math.max(V - ww, p.x)), y: Math.min(0, Math.max(V - hh, p.y)) });
  const move = (dx, dy) => setPos((p) => clamp({ x: p.x + dx, y: p.y + dy }));

  const changeZoom = (z) => {
    if (!img) return;
    const s2 = (V / Math.min(img.width, img.height)) * z;
    // zoom around the middle of the square
    setPos((p) => {
      const cx = (V / 2 - p.x) / scale;
      const cy = (V / 2 - p.y) / scale;
      return clamp({ x: V / 2 - cx * s2, y: V / 2 - cy * s2 }, img.width * s2, img.height * s2);
    });
    setZoom(z);
  };

  useEffect(() => {
    const key = (e) => {
      const d = { ArrowUp: [0, -STEP], ArrowDown: [0, STEP], ArrowLeft: [-STEP, 0], ArrowRight: [STEP, 0] }[e.key];
      if (e.key === 'Escape') { e.stopPropagation(); onCancel(); } else if (d && e.target?.type !== 'range') { e.preventDefault(); move(d[0], d[1]); }
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  });

  const down = (e) => { drag.current = { x: e.clientX, y: e.clientY, at: pos }; e.currentTarget.setPointerCapture?.(e.pointerId); };
  const moving = (e) => { const d = drag.current; if (d) setPos(clamp({ x: d.at.x + e.clientX - d.x, y: d.at.y + e.clientY - d.y })); };
  const up = () => { drag.current = null; };

  const save = () => {
    if (!img) return;
    const c = document.createElement('canvas');
    c.width = OUT; c.height = OUT;
    c.getContext('2d').drawImage(img, -pos.x / scale, -pos.y / scale, V / scale, V / scale, 0, 0, OUT, OUT);
    onSave(c.toDataURL('image/jpeg', 0.9));
  };

  const arrow = 'w-9 h-9 flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer';
  return createPortal(
    <div className="fixed inset-0 z-[300] flex items-center justify-center p-4 bg-black/60">
      <div role="dialog" aria-modal="true" aria-label="Place your photo" className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl">
        <div className="flex items-center justify-between px-5 h-14 border-b border-slate-200 dark:border-slate-700">
          <h2 className="text-base font-black text-slate-900 dark:text-white">Place your photo</h2>
          <button type="button" onClick={onCancel} aria-label="Close" className="w-8 h-8 flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"><X size={16} /></button>
        </div>
        <div className="p-5 flex flex-col items-center gap-4">
          <p className="text-sm text-slate-600 dark:text-slate-300 text-center">Drag the photo, or use the arrows, to move it up, down, left or right.</p>
          <div className="relative rounded-2xl overflow-hidden bg-slate-200 dark:bg-slate-800 touch-none select-none cursor-grab active:cursor-grabbing ring-2 ring-brand-500"
            style={{ width: V, height: V }} onPointerDown={down} onPointerMove={moving} onPointerUp={up} onPointerCancel={up}>
            {img && <img src={src} alt="" draggable={false} className="absolute max-w-none pointer-events-none" style={{ left: pos.x, top: pos.y, width: w, height: h }} />}
          </div>
          <div className="flex items-center gap-2">
            <button type="button" className={arrow} onClick={() => move(0, -STEP)} aria-label="Move the photo up" title="Up"><ArrowUp size={16} /></button>
            <button type="button" className={arrow} onClick={() => move(0, STEP)} aria-label="Move the photo down" title="Down"><ArrowDown size={16} /></button>
            <button type="button" className={arrow} onClick={() => move(-STEP, 0)} aria-label="Move the photo left" title="Left"><ArrowLeft size={16} /></button>
            <button type="button" className={arrow} onClick={() => move(STEP, 0)} aria-label="Move the photo right" title="Right"><ArrowRight size={16} /></button>
          </div>
          <label className="w-full flex items-center gap-3 text-sm font-bold text-slate-700 dark:text-slate-200">
            <ZoomIn size={16} aria-hidden="true" /> Zoom
            <input type="range" min="1" max="3" step="0.05" value={zoom} onChange={(e) => changeZoom(parseFloat(e.target.value))} className="flex-1 accent-brand-600 cursor-pointer" />
          </label>
        </div>
        <div className="flex justify-end gap-2 px-5 py-4 border-t border-slate-200 dark:border-slate-700">
          <button type="button" onClick={onCancel} className="h-10 px-4 rounded-lg text-sm font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">Cancel</button>
          <button type="button" onClick={save} disabled={!img} className="h-10 px-5 rounded-lg text-sm font-bold bg-brand-600 hover:bg-brand-700 text-white cursor-pointer disabled:opacity-50">Save photo</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
