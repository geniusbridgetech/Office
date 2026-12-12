import React, { useEffect, useRef, useState } from 'react';
import { Search, Loader2, X } from 'lucide-react';
import Backend from '../../../Backend/Backend';

let backend = null;
const call = async (endpoint, data = {}) => {
  if (!backend) backend = new Backend().init();
  return (await backend).call(endpoint, data);
};

/**
 * GIFs in the message box: popular ones first, a search box, and a click sends the GIF. The search runs on our
 * server (GIPHY, see Api/Route/Api/Chat/Gifs.js); the picked GIF is downloaded here and sent as a picture message.
 */
export default function GifPicker({ onPick, onClose, onError }) {
  const [q, setQ] = useState('');
  const [gifs, setGifs] = useState([]);
  const [state, setState] = useState('loading'); // loading | ready | off | error
  const [sending, setSending] = useState('');
  const boxRef = useRef(null);
  const searchRef = useRef(null);
  useEffect(() => { searchRef.current?.focus(); }, []);

  useEffect(() => {
    const away = (e) => { if (boxRef.current && !boxRef.current.contains(e.target) && !e.target.closest?.('[data-gif-button]')) onClose(); };
    const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    document.addEventListener('mousedown', away);
    window.addEventListener('keydown', key, true);
    return () => { document.removeEventListener('mousedown', away); window.removeEventListener('keydown', key, true); };
  }, [onClose]);

  // search as you type, a moment after you stop
  useEffect(() => {
    let alive = true;
    setState('loading');
    const t = setTimeout(async () => {
      try {
        const r = await call('searchGifs', { q });
        if (!alive) return;
        if (r?.error !== 'False') { setState('error'); return; }
        if (!r.data?.set_up) { setState('off'); return; }
        setGifs(r.data.gifs || []);
        setState('ready');
      } catch { if (alive) setState('error'); }
    }, q ? 350 : 0);
    return () => { alive = false; clearTimeout(t); };
  }, [q]);

  const send = async (g) => {
    if (sending) return;
    setSending(g.id);
    try {
      const res = await fetch(g.url, { mode: 'cors' });
      if (!res.ok) throw new Error('download');
      const blob = await res.blob();
      const name = `${(g.title || 'gif').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').slice(0, 40) || 'gif'}.gif`;
      await onPick(new File([blob], name, { type: 'image/gif' }));
      onClose();
    } catch {
      onError?.('That GIF could not be downloaded. Try another one.');
    } finally { setSending(''); }
  };

  // two columns, each GIF at its own height, filled shortest column first
  const cols = [[], []];
  const hgt = [0, 0];
  gifs.forEach((g) => { const c = hgt[0] <= hgt[1] ? 0 : 1; cols[c].push(g); hgt[c] += g.h / g.w; });

  return (
    <div ref={boxRef} role="dialog" aria-label="GIFs" className="absolute bottom-full mb-2 left-0 z-30 w-[372px] max-w-[calc(100vw-2rem)] rounded-xl bg-white dark:bg-slate-800 shadow-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
      <div className="flex items-center gap-2 p-2">
        <label className="flex-1 flex items-center gap-2 h-9 px-2.5 rounded-lg border-2 border-slate-200 focus-within:border-brand-500 dark:border-slate-600">
          <Search size={15} className="text-slate-500" aria-hidden="true" />
          <input ref={searchRef} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search GIFs" aria-label="Search GIFs"
            className="flex-1 min-w-0 bg-transparent outline-none text-[14px] text-slate-900 dark:text-white placeholder:text-slate-500" />
        </label>
        <button type="button" onClick={onClose} aria-label="Close GIFs" className="w-8 h-8 flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"><X size={16} /></button>
      </div>
      <p className="px-3 pb-1 text-[13px] font-bold text-slate-600 dark:text-slate-300">{q.trim() ? 'Results' : 'Popular now'}</p>
      <div className="h-72 overflow-y-auto px-2 pb-2">
        {state === 'loading' && <p className="h-full flex items-center justify-center text-slate-500"><Loader2 size={20} className="animate-spin" aria-label="Loading GIFs" /></p>}
        {state === 'off' && <p className="py-10 px-4 text-center text-sm text-slate-600 dark:text-slate-300">GIFs are not set up yet. An Admin adds a GIPHY key to the server (GIPHY_API_KEY) and restarts it. You can still send a GIF file from <b>+ → Photos &amp; videos</b>.</p>}
        {state === 'error' && <p className="py-10 text-center text-sm text-slate-500">GIF search is not answering right now. Try again in a moment.</p>}
        {state === 'ready' && !gifs.length && <p className="py-10 text-center text-sm text-slate-500">No GIFs found for “{q}”</p>}
        {state === 'ready' && gifs.length > 0 && (
          <div className="flex gap-1.5">
            {cols.map((col, i) => (
              <div key={i} className="flex-1 flex flex-col gap-1.5">
                {col.map((g) => (
                  <button key={g.id} type="button" onClick={() => send(g)} disabled={!!sending} title={g.title} aria-label={`Add GIF: ${g.title}`}
                    className="relative block w-full rounded-md overflow-hidden bg-slate-100 dark:bg-slate-700 cursor-pointer hover:ring-2 hover:ring-brand-500 disabled:cursor-wait"
                    style={{ aspectRatio: `${g.w} / ${g.h}` }}>
                    <img src={g.preview} alt="" loading="lazy" className="w-full h-full object-cover" />
                    {sending === g.id && <span className="absolute inset-0 flex items-center justify-center bg-black/40"><Loader2 size={20} className="animate-spin text-white" /></span>}
                  </button>
                ))}
              </div>
            ))}
          </div>
        )}
      </div>
      {state !== 'off' && <p className="px-3 py-1.5 text-[11px] font-bold text-slate-500 border-t border-slate-200 dark:border-slate-700 text-right">Powered by GIPHY</p>}
    </div>
  );
}
