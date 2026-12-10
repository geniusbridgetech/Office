import React, { useEffect, useRef, useState } from 'react';
import { Monitor, X, MousePointerClick, Eye, Maximize2 } from 'lucide-react';

/**
 * The Admin's live view of a staff PC. Shows the screen and, while control is on, sends the Admin's
 * mouse and keyboard to that PC as positions relative to the screen (so it works at any size).
 */
export default function RemoteViewer({ viewing, onClose, onInput }) {
  const videoRef = useRef(null);
  const frameRef = useRef(null);
  const lastMove = useRef(0);
  const [control, setControl] = useState(true);

  useEffect(() => {
    if (videoRef.current && viewing.stream) {
      videoRef.current.srcObject = viewing.stream;
      videoRef.current.play().catch(() => {});
    }
  }, [viewing.stream]);

  const norm = (e) => {
    const r = videoRef.current.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
  };
  const inside = (e) => { const r = videoRef.current.getBoundingClientRect(); return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom; };

  const onMove = (e) => {
    if (!control || !videoRef.current || !inside(e)) return;
    const now = performance.now();
    if (now - lastMove.current < 30) return;
    lastMove.current = now;
    const p = norm(e); onInput({ t: 'move', x: p.x, y: p.y });
  };
  const onDown = (e) => {
    if (!control || !inside(e)) return;
    e.preventDefault();
    frameRef.current?.focus();
    const p = norm(e); onInput({ t: 'down', x: p.x, y: p.y, button: e.button });
  };
  const onUp = (e) => { if (!control || !inside(e)) return; e.preventDefault(); onInput({ t: 'up', button: e.button }); };
  const onWheel = (e) => {
    if (!control || !inside(e)) return;
    e.preventDefault();
    onInput({ t: 'scroll', dx: Math.max(-10, Math.min(10, Math.round(e.deltaX / 100))), dy: Math.max(-10, Math.min(10, Math.round(e.deltaY / 100))) });
  };
  const keyEv = (e, down) => {
    if (!control) return;
    // let the Admin leave with the viewer's own Escape instead of sending it
    if (e.key === 'Escape') { if (down) onClose(); return; }
    e.preventDefault();
    onInput({ t: 'key', down, key: e.key, code: e.code, text: e.key.length === 1 ? e.key : '', ctrl: e.ctrlKey, alt: e.altKey, shift: e.shiftKey, meta: e.metaKey });
  };

  return (
    <div className="fixed inset-0 z-[9999] bg-slate-950/95 backdrop-blur-sm flex flex-col">
      <div className="flex items-center gap-3 px-4 py-2.5 bg-slate-900 text-white border-b border-white/10">
        <Monitor size={18} className="text-brand-300" />
        <div className="min-w-0">
          <div className="text-sm font-semibold truncate">{viewing.target?.name || 'Office PC'}</div>
          <div className="text-[11px] text-white/50 truncate">{control ? 'You are viewing and controlling this PC' : 'Viewing only'}</div>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <button
            onClick={() => setControl((c) => !c)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${control ? 'bg-brand-600 hover:bg-brand-500' : 'bg-white/10 hover:bg-white/20'}`}
            title={control ? 'Stop controlling (watch only)' : 'Take control'}
          >
            {control ? <MousePointerClick size={14} /> : <Eye size={14} />}
            {control ? 'Control on' : 'View only'}
          </button>
          <button onClick={() => videoRef.current?.requestFullscreen?.()} className="inline-flex items-center justify-center rounded-lg bg-white/10 hover:bg-white/20 p-1.5" title="Full screen">
            <Maximize2 size={14} />
          </button>
          <button onClick={onClose} className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 px-3 py-1.5 text-xs font-semibold" title="End connection">
            <X size={14} /> End
          </button>
        </div>
      </div>
      <div
        ref={frameRef}
        tabIndex={0}
        className="flex-1 min-h-0 flex items-center justify-center outline-none p-2"
        onPointerMove={onMove}
        onPointerDown={onDown}
        onPointerUp={onUp}
        onWheel={onWheel}
        onKeyDown={(e) => keyEv(e, true)}
        onKeyUp={(e) => keyEv(e, false)}
        onContextMenu={(e) => e.preventDefault()}
        style={{ cursor: control ? 'crosshair' : 'default' }}
      >
        {!viewing.stream && (
          <div className="text-white/70 text-sm flex flex-col items-center gap-3">
            <div className="h-8 w-8 rounded-full border-2 border-white/20 border-t-brand-400 animate-spin" />
            Connecting to the PC…
          </div>
        )}
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className={`max-h-full max-w-full rounded-lg shadow-2xl ${viewing.stream ? '' : 'hidden'}`}
          style={{ objectFit: 'contain' }}
        />
      </div>
      {control && <div className="px-4 py-1.5 bg-slate-900 text-[11px] text-white/45 text-center border-t border-white/10">Click the screen first, then type. Press <b className="text-white/70">Esc</b> to end. The person sees a banner showing you are connected.</div>}
    </div>
  );
}
