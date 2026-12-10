import React, { useCallback, useEffect, useRef, useState } from 'react';
import { InAppBrowser, DefaultWebViewOptions, DefaultiOSWebViewOptions, DefaultAndroidWebViewOptions, iOSViewStyle, ToolbarPosition } from '@capacitor/inappbrowser';
import { Search, Star, Trash2, History, Globe, X, ArrowUpRight } from 'lucide-react';
import { api, cx } from '../Office/officeCommon';
import { useBookmarks, addBookmark, removeBookmark } from './browserStore';
import { rememberVisit, loadVisited } from './AddressBar';
import { SiteIcon } from './Bookmarks';

/**
 * Browser in the phone app (iPhone / Android). A website cannot sit inside the page on a phone the way a desktop tab
 * does, so pages open in the in-app browser (over the app, with Done, back and forward); this screen is the start page:
 * address bar, quick sites, bookmarks and recent sites. Time on each site goes to the browsing report like on desktop
 * (address without ?… and #…, title-less, seconds only).
 */
const isWeb = (u) => /^https?:\/\//i.test(u || '');
const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
const favicon = (u) => { const h = hostOf(u); return h ? `https://www.google.com/s2/favicons?domain=${h}&sz=64` : ''; };
const toUrl = (text) => {
  const t = String(text || '').trim();
  if (!t) return 'https://www.google.com/';
  if (isWeb(t)) return t;
  if (/^[^\s]+\.[a-z]{2,}(\/|:|$)/i.test(t)) return `https://${t}`;
  return `https://www.google.com/search?q=${encodeURIComponent(t)}`;
};
const QUICK = [
  ['https://www.google.com/', 'Google'], ['https://www.linkedin.com/', 'LinkedIn'], ['https://www.indeed.com/', 'Indeed'],
  ['https://www.dice.com/', 'Dice'], ['https://mail.google.com/', 'Gmail'], ['https://www.naukri.com/', 'Naukri'],
  ['https://calendar.google.com/', 'Calendar'], ['https://chatgpt.com/', 'ChatGPT'],
];

export default function MobileBrowser() {
  const bookmarks = useBookmarks();
  const [text, setText] = useState('');
  const [recent, setRecent] = useState(() => loadVisited().slice(0, 12));
  const [openNow, setOpenNow] = useState('');
  const cur = useRef(null);          // { url, since } — the page on screen in the in-app browser
  const queue = useRef([]);          // items waiting to be sent

  // send the time to the browsing report (the server takes at most 150 s per report, so long stays are split)
  const send = useCallback(() => {
    const items = queue.current.splice(0);
    for (let i = 0; i < items.length; i += 1) {
      const it = items[i];
      let left = Math.round(it.seconds);
      let first = true;
      do {
        const part = Math.min(150, left);
        api('logBrowsing', { items: [{ url: it.url, title: '', seconds: part, opened: first && it.opened }] }).catch(() => { /* best effort */ });
        left -= part; first = false;
      } while (left > 0);
    }
  }, []);
  const stopCurrent = useCallback(() => {
    if (!cur.current) return;
    const secs = Math.min(4 * 3600, (Date.now() - cur.current.since) / 1000);
    queue.current.push({ url: cur.current.url, seconds: secs, opened: cur.current.opened });
    cur.current = null;
  }, []);
  const startPage = useCallback((url) => {
    if (!isWeb(url)) return;
    const clean = url.split(/[?#]/)[0];
    if (cur.current?.url === clean) return;
    stopCurrent();
    cur.current = { url: clean, since: Date.now(), opened: true };
    rememberVisit(url);
    setOpenNow(clean);
  }, [stopCurrent]);

  useEffect(() => {
    const subs = [];
    InAppBrowser.addListener('browserPageNavigationCompleted', (e) => startPage(e?.url)).then((h) => subs.push(h)).catch(() => {});
    InAppBrowser.addListener('browserClosed', () => { stopCurrent(); send(); setOpenNow(''); setRecent(loadVisited().slice(0, 12)); }).then((h) => subs.push(h)).catch(() => {});
    // the app going to the background stops the clock
    const vis = () => { if (document.visibilityState === 'hidden') { const u = cur.current?.url; stopCurrent(); send(); if (u) cur.current = null; } };
    document.addEventListener('visibilitychange', vis);
    const t = setInterval(() => { if (cur.current && Date.now() - cur.current.since > 60000) { const u = cur.current.url; stopCurrent(); cur.current = { url: u, since: Date.now(), opened: false }; send(); } }, 30000);
    return () => { subs.forEach((h) => h.remove?.()); document.removeEventListener('visibilitychange', vis); clearInterval(t); stopCurrent(); send(); };
  }, [startPage, stopCurrent, send]);

  const open = async (raw) => {
    const url = toUrl(raw);
    setText('');
    startPage(url);
    try {
      await InAppBrowser.openInWebView({
        url,
        options: {
          ...DefaultWebViewOptions,
          showURL: true, showToolbar: true, showNavigationButtons: true, closeButtonText: 'Done', toolbarPosition: ToolbarPosition.TOP,
          iOS: { ...DefaultiOSWebViewOptions, viewStyle: iOSViewStyle.FULL_SCREEN, allowsBackForwardNavigationGestures: true, allowInLineMediaPlayback: true },
          android: { ...DefaultAndroidWebViewOptions, hardwareBack: true, allowZoom: true },
        },
      });
    } catch {
      stopCurrent(); setOpenNow('');
      window.open(url, '_blank');
    }
  };

  const marked = (u) => bookmarks.some((b) => b.url === u);
  const card = 'rounded-2xl bg-white dark:bg-[#1e1c26] border border-slate-200/80 dark:border-slate-700/70';

  return (
    <div className="h-full overflow-y-auto bg-[#f8f8fa] dark:bg-[#16151c]">
      <div className="px-3 pt-3 pb-6 space-y-4 max-w-xl mx-auto">
        {/* address bar */}
        <form onSubmit={(e) => { e.preventDefault(); open(text); }} className="relative">
          <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input value={text} onChange={(e) => setText(e.target.value)} inputMode="url" enterKeyHint="go" autoCapitalize="none" autoCorrect="off" spellCheck={false}
            placeholder="Search Google or type a website" aria-label="Search or website address"
            className="keep-size w-full h-12 pl-11 pr-11 rounded-2xl bg-white dark:bg-[#1e1c26] border border-slate-200 dark:border-slate-700 text-[16px] text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-brand-800/30 shadow-sm" />
          {text && <button type="button" onClick={() => setText('')} aria-label="Clear" className="absolute right-3 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-slate-100 dark:bg-white/10 flex items-center justify-center text-slate-500"><X size={14} /></button>}
        </form>

        {openNow && (
          <p className="text-[12.5px] text-slate-500 flex items-center gap-1.5 px-1"><span className="w-1.5 h-1.5 rounded-full bg-emerald-500" /> Open: {hostOf(openNow)}</p>
        )}

        {/* quick sites */}
        <section>
          <h2 className="px-1 mb-2 text-[13px] font-black uppercase tracking-wide text-slate-500">Quick sites</h2>
          <div className="grid grid-cols-4 gap-2">
            {QUICK.map(([u, name]) => (
              <button key={u} type="button" onClick={() => open(u)} className="flex flex-col items-center gap-1.5 py-2 rounded-2xl active:bg-slate-100 dark:active:bg-white/5 cursor-pointer">
                <span className="w-12 h-12 rounded-2xl bg-white dark:bg-[#1e1c26] border border-slate-200 dark:border-slate-700 flex items-center justify-center shadow-sm"><SiteIcon src={favicon(u)} size={24} /></span>
                <span className="text-[12px] font-bold text-slate-700 dark:text-slate-200 truncate max-w-full">{name}</span>
              </button>
            ))}
          </div>
        </section>

        {/* bookmarks */}
        <section className={card}>
          <div className="flex items-center gap-2 px-4 pt-3.5 pb-2">
            <Star size={16} className="text-amber-500" aria-hidden="true" />
            <h2 className="flex-1 text-[15px] font-black text-slate-900 dark:text-white">Bookmarks</h2>
          </div>
          {!bookmarks.length && <p className="px-4 pb-3.5 text-[13.5px] text-slate-500">Tap ☆ next to a recent site to keep it here.</p>}
          {bookmarks.map((b) => (
            <div key={b.url} className="flex items-center gap-3 px-4 py-2.5 border-t border-slate-100 dark:border-slate-800">
              <button type="button" onClick={() => open(b.url)} className="flex-1 min-w-0 flex items-center gap-3 text-left cursor-pointer">
                <SiteIcon src={b.icon || favicon(b.url)} size={20} />
                <span className="min-w-0">
                  <b className="block truncate text-[14px] text-slate-900 dark:text-white">{b.title || hostOf(b.url)}</b>
                  <span className="block truncate text-[12px] text-slate-500">{hostOf(b.url)}</span>
                </span>
              </button>
              <button type="button" onClick={() => removeBookmark(b.url)} aria-label={`Remove ${b.title || hostOf(b.url)}`} className="w-9 h-9 rounded-full flex items-center justify-center text-slate-400 active:bg-slate-100 dark:active:bg-white/10"><Trash2 size={16} /></button>
            </div>
          ))}
        </section>

        {/* recent */}
        <section className={card}>
          <div className="flex items-center gap-2 px-4 pt-3.5 pb-2">
            <History size={16} className="text-brand-800 dark:text-purple-300" aria-hidden="true" />
            <h2 className="flex-1 text-[15px] font-black text-slate-900 dark:text-white">Recent</h2>
          </div>
          {!recent.length && <p className="px-4 pb-3.5 text-[13.5px] text-slate-500">Sites you open show here.</p>}
          {recent.map((v) => (
            <div key={v.url} className="flex items-center gap-3 px-4 py-2.5 border-t border-slate-100 dark:border-slate-800">
              <button type="button" onClick={() => open(v.url)} className="flex-1 min-w-0 flex items-center gap-3 text-left cursor-pointer">
                <SiteIcon src={favicon(v.url)} size={20} />
                <span className="min-w-0">
                  <b className="block truncate text-[14px] text-slate-900 dark:text-white">{v.title || v.host || hostOf(v.url)}</b>
                  <span className="block truncate text-[12px] text-slate-500">{v.url.replace(/^https?:\/\/(www\.)?/, '')}</span>
                </span>
                <ArrowUpRight size={15} className="text-slate-300 shrink-0" />
              </button>
              <button type="button" onClick={() => (marked(v.url) ? removeBookmark(v.url) : addBookmark(v.url, v.title || v.host || hostOf(v.url), favicon(v.url)))}
                aria-label={marked(v.url) ? 'Remove bookmark' : 'Bookmark'} aria-pressed={marked(v.url)}
                className="w-9 h-9 rounded-full flex items-center justify-center active:bg-slate-100 dark:active:bg-white/10">
                <Star size={17} className={cx(marked(v.url) ? 'fill-amber-400 text-amber-500' : 'text-slate-400')} />
              </button>
            </div>
          ))}
        </section>

        <p className="px-1 text-[12px] text-slate-500 flex gap-1.5"><Globe size={13} className="shrink-0 mt-0.5" /> Sites open inside GBT Office. Tap Done to come back here. Time on work sites counts in your browsing report, like on the computer.</p>
      </div>
    </div>
  );
}
