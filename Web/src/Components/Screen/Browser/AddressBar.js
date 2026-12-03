import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Globe, Search, Clock, Star } from 'lucide-react';
import { loadBookmarks } from './browserStore';

/**
 * Chrome-style address bar for the work browser:
 *  - as you type, the best match is completed in place ("goo" → "google.com", the rest selected; → or Tab accepts it)
 *  - a list below shows matching sites you have visited and common sites, and "Search Google for …"
 *  - ↑ ↓ choose, Enter opens, Esc closes the list
 * Suggestions come from this computer only (sites opened in the work browser and a built-in list); nothing is sent.
 */
const HISTORY_KEY = 'workBrowserVisited';
const COMMON = [
  ['google.com', 'Google'], ['mail.google.com', 'Gmail'], ['youtube.com', 'YouTube'], ['linkedin.com', 'LinkedIn'],
  ['web.whatsapp.com', 'WhatsApp Web'], ['indeed.com', 'Indeed'], ['dice.com', 'Dice'], ['monster.com', 'Monster'],
  ['ziprecruiter.com', 'ZipRecruiter'], ['glassdoor.com', 'Glassdoor'], ['careerbuilder.com', 'CareerBuilder'], ['naukri.com', 'Naukri'],
  ['docs.google.com', 'Google Docs'], ['drive.google.com', 'Google Drive'], ['calendar.google.com', 'Google Calendar'],
  ['meet.google.com', 'Google Meet'], ['outlook.live.com', 'Outlook'], ['chatgpt.com', 'ChatGPT'], ['claude.ai', 'Claude'],
  ['github.com', 'GitHub'], ['wikipedia.org', 'Wikipedia'], ['amazon.com', 'Amazon'], ['facebook.com', 'Facebook'],
  ['instagram.com', 'Instagram'], ['x.com', 'X'], ['translate.google.com', 'Google Translate'], ['maps.google.com', 'Google Maps'],
].map(([host, title]) => ({ url: `https://${host === 'wikipedia.org' ? 'www.wikipedia.org' : host}/`, host, title, visits: 0, last: 0, common: true }));

const bare = (u) => String(u || '').replace(/^https?:\/\//i, '').replace(/^www\./i, '');
const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
export const loadVisited = () => { try { const v = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };

/** Called when a page opens: remembered for suggestions (address without ?… and #…, kept on this computer). */
export function rememberVisit(url, title) {
  if (!/^https?:\/\//i.test(url || '')) return;
  const clean = url.split(/[?#]/)[0];
  const list = loadVisited();
  const i = list.findIndex((x) => x.url === clean);
  const item = i >= 0 ? list[i] : { url: clean, host: hostOf(clean), title: '', visits: 0 };
  item.visits += 1; item.last = Date.now(); if (title) item.title = title;
  if (i >= 0) list.splice(i, 1);
  list.unshift(item);
  try { localStorage.setItem(HISTORY_KEY, JSON.stringify(list.slice(0, 400))); } catch { /* storage full */ }
}
export function rememberTitle(url, title) {
  if (!title) return;
  const list = loadVisited();
  const it = list.find((x) => x.url === String(url || '').split(/[?#]/)[0]);
  if (it) { it.title = title; try { localStorage.setItem(HISTORY_KEY, JSON.stringify(list)); } catch { /* ignore */ } }
}

/** Suggestions for what is typed: the best first (a site whose name starts with it), most visited next. */
function suggest(q) {
  const t = q.trim().toLowerCase();
  if (!t) return [];
  const tb = bare(t);
  const seen = new Set();
  const marks = loadBookmarks().map((b) => ({ url: b.url, host: hostOf(b.url), title: b.title, visits: 0, last: 0, bookmark: true }));
  const all = [...marks, ...loadVisited(), ...COMMON].filter((s) => {
    const k = bare(s.url).replace(/\/$/, '');
    if (seen.has(k)) return false;
    seen.add(k); return true;
  });
  return all
    .map((s) => {
      const b = bare(s.url).toLowerCase();
      let score = 0;
      if (s.host.startsWith(tb) || b.startsWith(tb)) score = 100;
      else if (s.host.split('.').some((p) => p.startsWith(tb))) score = 60;
      else if (b.includes(tb)) score = 30;
      else if ((s.title || '').toLowerCase().includes(t)) score = 20;
      if (!score) return null;
      // a site's front page before its inner pages; visited and recent ones first
      const depth = b.replace(/\/$/, '').split('/').length - 1;
      return { ...s, score: score - depth * 5 + Math.min(s.visits || 0, 30) + (s.common ? 0 : 5) + (s.bookmark ? 15 : 0) };
    })
    .filter(Boolean)
    .sort((a, b) => b.score - a.score || (b.last || 0) - (a.last || 0))
    .slice(0, 6);
}

/** The part of a suggestion to complete in place: "goo" + "gle.com". Only when it starts with what was typed. */
function completionFor(typed, s) {
  if (!s || !typed || /\s/.test(typed)) return '';
  const t = typed.toLowerCase();
  for (const form of [s.host, bare(s.url).replace(/\/$/, '')]) {
    if (form.toLowerCase().startsWith(t) && form.length > typed.length) return form.slice(typed.length);
  }
  return '';
}

export default function AddressBar({ value, onFocusChange, onGo, inputClass, inputRef }) {
  const [typed, setTyped] = useState(value);
  const [focused, setFocused] = useState(false);
  const [open, setOpen] = useState(false);
  const [pick, setPick] = useState(-1);         // highlighted row (-1 = what is typed)
  const [noComplete, setNoComplete] = useState(false); // after Backspace / Delete
  const own = useRef(null);
  const input = inputRef || own;   // the page uses it for ⌘L

  useEffect(() => { if (!focused) setTyped(value); }, [value, focused]);
  const list = useMemo(() => (focused ? suggest(typed) : []), [typed, focused]);
  const completion = !noComplete && pick < 0 ? completionFor(typed, list[0]) : '';
  const shown = pick >= 0 && list[pick] ? list[pick].url : typed + completion;

  // keep the completed part selected so typing over it replaces it, like Chrome
  useEffect(() => {
    const el = input.current;
    if (el && focused && completion) el.setSelectionRange(typed.length, typed.length + completion.length);
  }, [typed, completion, focused]);

  const go = (text) => { setOpen(false); setPick(-1); onGo(text); input.current?.blur(); };
  const rows = [...list.map((s) => ({ kind: 'site', ...s })), ...(typed.trim() ? [{ kind: 'search', url: typed.trim() }] : [])];

  const onKey = (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault(); setOpen(true);
      const max = list.length - 1;
      setPick((p) => (e.key === 'ArrowDown' ? (p >= max ? -1 : p + 1) : (p <= -1 ? max : p - 1)));
    } else if ((e.key === 'Tab' || e.key === 'ArrowRight') && completion && input.current?.selectionStart === typed.length) {
      e.preventDefault(); setTyped(typed + completion);
    } else if (e.key === 'Escape') {
      if (open) { e.preventDefault(); setOpen(false); setPick(-1); } else input.current?.blur();
    } else if (e.key === 'Backspace' || e.key === 'Delete') {
      // With the completion selected, the first Backspace only removes the completion (like Chrome)
      if (completion && input.current?.selectionStart === typed.length) e.preventDefault();
      setNoComplete(true);
    }
  };

  return (
    <form className="flex-1 relative" onSubmit={(e) => { e.preventDefault(); go(shown); }}>
      <input
        ref={input}
        value={focused ? shown : typed}
        onChange={(e) => {
          // typing replaces the selected completion; only what the person typed is kept
          const v = e.target.value;
          setTyped(v); setPick(-1); setOpen(true);
          if (!(e.nativeEvent?.inputType || '').startsWith('delete')) setNoComplete(false);
        }}
        onKeyDown={onKey}
        onFocus={(e) => { setFocused(true); onFocusChange(true); setTyped(value); setOpen(false); setNoComplete(true); setTimeout(() => e.target.select(), 0); }}
        onBlur={() => { setFocused(false); setOpen(false); setPick(-1); onFocusChange(false); }}
        role="combobox" aria-expanded={open && rows.length > 0} aria-controls="wb-suggest" aria-autocomplete="both"
        aria-label="Search or type a web address" placeholder="Search Google or type a web address" spellCheck={false} autoComplete="off"
        className={inputClass}
      />
      {focused && open && rows.length > 0 && (
        <ul id="wb-suggest" role="listbox" className="absolute left-0 right-0 top-[calc(100%+4px)] z-50 py-1 rounded-xl bg-white dark:bg-[#1e1c26] border border-slate-200 dark:border-slate-700 shadow-xl overflow-hidden">
          {rows.map((r, i) => {
            const on = r.kind === 'site' ? i === pick : pick === -1 && !completion && i === rows.length - 1 && list.length === 0;
            return (
              <li key={`${r.kind}-${r.url}`} role="option" aria-selected={on}
                onMouseDown={(e) => { e.preventDefault(); go(r.kind === 'search' ? r.url : r.url); }}
                onMouseEnter={() => r.kind === 'site' && setPick(i)}
                className={`flex items-center gap-3 px-4 h-10 cursor-pointer text-[14px] ${on ? 'bg-slate-100 dark:bg-white/10' : 'hover:bg-slate-50 dark:hover:bg-white/5'}`}>
                {r.kind === 'search' ? <Search size={16} className="text-slate-500 shrink-0" />
                  : r.bookmark ? <Star size={16} className="text-amber-500 shrink-0" />
                  : r.common ? <Globe size={16} className="text-slate-500 shrink-0" /> : <Clock size={16} className="text-slate-500 shrink-0" />}
                {r.kind === 'search' ? (
                  <span className="truncate"><b className="text-slate-900 dark:text-white">{r.url}</b> <span className="text-slate-500">— Search Google</span></span>
                ) : (
                  <span className="truncate min-w-0">
                    <span className="text-slate-900 dark:text-white">{bare(r.url).replace(/\/$/, '')}</span>
                    {r.title && <span className="text-slate-500"> — {r.title}</span>}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </form>
  );
}
