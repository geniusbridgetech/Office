import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft, ArrowRight, RotateCw, X, Plus, Home, History, Loader2, MonitorDown, Star, MoreVertical, Pin, PinOff, Copy,
  Volume2, VolumeX, Puzzle, Users, AppWindow, Search, Printer, Link2, RotateCcw, ExternalLink, Bookmark, ClipboardPaste, Scissors, TextSelect, ZoomIn, ZoomOut,
} from 'lucide-react';
import { api, cx } from '../Office/officeCommon';
import AddressBar, { rememberVisit, rememberTitle } from './AddressBar';
import ProfileMenu, { ProfilePicker, loadProfiles, saveProfiles, partitionOf, profileOfPartition, colorOf, nameOf, loadPickerOnStart, clearProfileData } from './Profiles';
import BrowserMenu, { keyLabel } from './BrowserMenu';
import FindBar from './FindBar';
import { BookmarksBar, BookmarkPopover, SiteIcon } from './Bookmarks';
import { ExtensionsManager, extensionMenuItems, extensionsSupported, useExtensions } from './Extensions';
import { useBookmarks, addBookmark, loadPinned, savePinned, loadBarShown, saveBarShown } from './browserStore';

/**
 * Work browser (desktop app only). Tabs are <webview> pages kept apart from the app.
 * Like Chrome: ☆ bookmarks and a bookmarks bar, pinned tabs (they come back next time), right-click menus on tabs
 * and pages, find on page, zoom, print, reopen a closed tab, and the usual ⌘/Ctrl keys.
 * While a website is the open tab and the app is the window in front, its time is counted and sent to the
 * server about twice a minute, with each page that was opened. Admin and Managers read it in the Browsing report; everyone else sees a plain history.
 * Only the address (without ?… and #…), the title and the seconds are sent — nothing typed, nothing from the page.
 */
const HOME = 'https://www.google.com/';
const TABS_KEY = 'workBrowserTabs';
const isDesktop = typeof window !== 'undefined' && !!window.electronAPI?.isElectron;
const ZOOMS = [0.25, 0.33, 0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3];
let seq = 0;
const newTab = (url = HOME, profile = 'main', extra = {}) => ({ id: `t${Date.now().toString(36)}${++seq}`, profile, src: url, url, title: '', icon: '', loading: true, canBack: false, canForward: false, pinned: false, audible: false, muted: false, zoom: 1, ...extra });
const isWeb = (u) => /^https?:\/\//i.test(u || '');
/** What the person typed → a web address (a search when it is not one). */
const toUrl = (text) => {
  const t = String(text || '').trim();
  if (!t) return HOME;
  if (isWeb(t)) return t;
  if (/^[^\s]+\.[a-z]{2,}(\/|:|$)/i.test(t) || /^localhost(:\d+)?(\/|$)/i.test(t)) return `https://${t}`;
  return `https://www.google.com/search?q=${encodeURIComponent(t)}`;
};
const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
/** Pinned tabs first, like Chrome. */
const ordered = (list) => [...list.filter((t) => t.pinned), ...list.filter((t) => !t.pinned)];
/** Like Chrome, each profile is its own window: Main is the Browser in the app; another profile opens its own window. */
const openProfileWindow = (id) => { try { window.electronAPI?.openWorkBrowserWindow?.(id); } catch { /* not the desktop app */ } };
const PICKED = 'workBrowserPickerShown'; // this app run already showed the profile picker
const copyText = (t) => { try { navigator.clipboard.writeText(t); } catch { /* not allowed */ } };
const iconBtn = 'w-8 h-8 rounded-md inline-flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-white/10 cursor-pointer disabled:opacity-35 disabled:cursor-default';

/**
 * `windowProfile`: this is that profile's own window (the desktop app opens one per profile, like Chrome).
 * Without it, this is the Browser inside the app's window, which is the Main profile.
 */
export default function WorkBrowser({ visible = true, windowProfile = '', windowNumber = 1 }) {
  const nav = useNavigate();
  const visibleRef = useRef(visible); visibleRef.current = visible;
  // Profiles: each has its own sign-ins and cookies, its own tabs and its own window (like Chrome profiles)
  const [profiles, setProfiles] = useState(loadProfiles);
  const profile = windowProfile || 'main'; // the one profile this window shows
  // an extra window ("New window", ⌘N) starts with one new tab and keeps nothing; the profile's first window keeps its tabs
  const extraWindow = !!windowProfile && (windowProfile === 'main' || windowNumber > 1);
  const tabsKey = windowProfile ? `${TABS_KEY}:${windowProfile}` : TABS_KEY;
  const [tabs, setTabs] = useState(() => {
    if (extraWindow) return [newTab(HOME, profile)];
    try {
      const saved = JSON.parse(localStorage.getItem(tabsKey) || '[]');
      if (Array.isArray(saved) && saved.length) {
        const list = saved.map((x) => (typeof x === 'string' ? { url: x, profile } : x))
          .filter((x) => isWeb(x.url) && (x.profile || 'main') === profile)
          .map((x) => newTab(x.url, profile, { pinned: !!x.pinned, icon: isWeb(x.icon) ? x.icon : '' }));
        if (list.length) return list;
      }
    } catch { /* ignore */ }
    // A fresh start: this profile's pinned tabs come back, plus a new tab
    const pins = loadPinned().filter((x) => x.profile === profile).map((x) => newTab(x.url, profile, { pinned: true, icon: isWeb(x.icon) ? x.icon : '' }));
    return [...pins, newTab(HOME, profile)];
  });
  const [active, setActive] = useState(() => (ordered(tabs).find((t) => !t.pinned) || tabs[0])?.id);
  const me = profiles.find((p) => p.id === profile) || profiles[0];
  const [address, setAddress] = useState('');
  const [editing, setEditing] = useState(false);
  const [menu, setMenu] = useState(null);          // { kind: 'tab' | 'page' | 'more', x, y, ... }
  const [find, setFind] = useState({ open: false, tick: 0, result: { active: 0, matches: 0 } });
  const [starBox, setStarBox] = useState(null);    // { url, anchor } after ☆
  const [barShown, setBarShown] = useState(loadBarShown);
  const bookmarks = useBookmarks();
  const [extensions] = useExtensions();
  const [extManager, setExtManager] = useState(false);
  const [extNote, setExtNote] = useState('');
  // "Who's browsing?" when the Browser first opens in this app run (unless turned off), and from "Manage profiles…"
  const [picker, setPicker] = useState(() => { try { return isDesktop && !windowProfile && loadPickerOnStart() && !sessionStorage.getItem(PICKED); } catch { return false; } });
  useEffect(() => { if (picker) try { sessionStorage.setItem(PICKED, '1'); } catch { /* ignore */ } }, [picker]);
  const views = useRef(new Map());        // tab id → <webview>
  const tabsRef = useRef(tabs); tabsRef.current = tabs;
  const activeRef = useRef(active); activeRef.current = active;
  const pending = useRef(new Map());      // address → { url, title, seconds, opened }
  const watchRef = useRef('off');         // how fast Live screens wants pictures: 'focus' | 'wall' | 'off' (told by the server)
  const closed = useRef([]);              // recently closed tabs, for "Reopen closed tab"
  const addr = useRef(null);              // the address box (⌘L)
  const star = useRef(null);
  const keyRef = useRef(() => {});

  const patch = useCallback((id, p) => setTabs((a) => a.map((t) => (t.id === id ? { ...t, ...p } : t))), []);
  const current = tabs.find((t) => t.id === active) || tabs[0];

  // Remember the open tabs while the app is running (leaving the page and coming back reopens them);
  // pinned tabs are kept on this computer and come back when the app starts again
  useEffect(() => {
    if (extraWindow) return;
    const keep = (t) => ({ url: t.url, profile: t.profile, pinned: !!t.pinned, icon: t.icon || '' });
    try { localStorage.setItem(tabsKey, JSON.stringify(tabs.filter((t) => isWeb(t.url)).map(keep))); } catch { /* ignore */ }
    // pinned tabs of every profile share one list: this window only changes its own profile's
    savePinned([...loadPinned().filter((x) => x.profile !== profile), ...tabs.filter((t) => t.pinned && isWeb(t.url)).map(keep)]);
  }, [tabs]); // eslint-disable-line react-hooks/exhaustive-deps
  const shownTabs = ordered(tabs);
  const counts = { [profile]: tabs.length };
  // a name or colour changed in another window
  useEffect(() => {
    const on = (e) => { if (!e.key || e.key === 'workBrowserProfiles') setProfiles(loadProfiles()); };
    window.addEventListener('storage', on);
    return () => window.removeEventListener('storage', on);
  }, []);
  // A profile window: its title, and it closes when its profile is removed (in any window)
  useEffect(() => {
    if (!windowProfile) return;
    const t = current?.title || hostOf(current?.url) || 'New tab';
    document.title = `${t} – ${me?.name || 'Profile'}`;
    try { window.electronAPI?.setWorkBrowserWindowTitle?.(document.title); } catch { /* ignore */ }
  }, [windowProfile, current?.title, current?.url, me?.name]);
  // A profile window's taskbar icon, like Chrome: the app icon with the profile's coloured letter in the corner
  useEffect(() => {
    if (!windowProfile || windowProfile === 'main' || !window.electronAPI?.setWorkBrowserWindowIcon || !me) return undefined;
    let gone = false;
    const img = new Image();
    img.onload = () => {
      if (gone) return;
      const S = 256;
      const c = document.createElement('canvas');
      c.width = S; c.height = S;
      const g = c.getContext('2d');
      g.drawImage(img, 0, 0, S, S);
      const r = S * 0.25;
      const x = S - r - 4;
      const y = S - r - 4;
      g.beginPath(); g.arc(x, y, r + 10, 0, Math.PI * 2); g.fillStyle = '#ffffff'; g.fill();
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fillStyle = me.color || '#64748b'; g.fill();
      g.fillStyle = '#ffffff';
      g.font = `900 ${Math.round(r * 1.15)}px system-ui, -apple-system, "Segoe UI", sans-serif`;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText((String(me.name || '?').trim()[0] || '?').toUpperCase(), x, y + r * 0.06);
      try { window.electronAPI.setWorkBrowserWindowIcon(c.toDataURL('image/png'), me.name || 'Profile'); } catch { /* ignore */ }
    };
    img.src = new URL('icon.png', document.baseURI).href;
    return () => { gone = true; };
  }, [windowProfile, me?.name, me?.color]); // eslint-disable-line react-hooks/exhaustive-deps
  // The app's window: "Main" was picked in a profile window
  useEffect(() => (!windowProfile && isDesktop && window.electronAPI.onWorkBrowserShow ? window.electronAPI.onWorkBrowserShow(() => nav('/Browser')) : undefined), [windowProfile, nav]);
  useEffect(() => { if (!editing) setAddress(current?.url && current.url !== HOME ? current.url : ''); }, [current?.url, current?.id, editing]);

  /* ---------- what gets reported ---------- */
  const note = (url, p) => {
    if (!isWeb(url)) return;
    const key = url.split(/[?#]/)[0];
    const item = pending.current.get(key) || { url, title: '', seconds: 0, opened: false };
    pending.current.set(key, { ...item, ...p, title: p.title || item.title, seconds: item.seconds + (p.seconds || 0), opened: item.opened || !!p.opened });
  };
  const flush = useCallback(() => {
    if (!pending.current.size) return;
    const items = [...pending.current.values()];
    pending.current = new Map();
    api('logBrowsing', { items }).then((r) => { if (r?.error === 'False') watchRef.current = r.data?.mode || (r.data?.watch ? 'wall' : 'off'); }).catch(() => { /* the next report carries on */ });
  }, []);
  useEffect(() => {
    if (!isDesktop) return undefined;
    // one second of time for the open tab, only while the app is the window in front
    const tick = setInterval(async () => {
      const t = tabsRef.current.find((x) => x.id === activeRef.current);
      if (!t || !visibleRef.current || document.visibilityState !== 'visible') return;
      // the page that is really showing (an address that is still loading, or failed, earns no time)
      let shown = '';
      try { shown = views.current.get(t.id)?.getURL() || ''; } catch { shown = ''; }
      if (!isWeb(shown)) return;
      let front = true;
      try { front = await window.electronAPI.isFocused(); } catch { front = document.hasFocus(); }
      if (front) note(shown, { seconds: 1, title: t.title });
    }, 1000);
    const send = setInterval(flush, 30000);
    // Live screens and screen replay (only this browser's page, never the rest of the computer, and only while
    // the app is the window in front with a web page open):
    //   · while Admin / a Manager has this person open large: a picture about 3 times a second (real time)
    //   · while someone watches the wall: one about every 1.5 seconds
    //   · always: a smaller picture about every 10 seconds, saved for the screen replay (kept 90 days)
    let stopped = false;
    let timer = null;
    let lastShot = 0;
    const toB64 = (img, width, quality) => {
      const bytes = img.resize({ width: Math.min(width, img.getSize().width || width) }).toJPEG(quality);
      let bin = '';
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
      return btoa(bin);
    };
    const snap = async () => {
      const mode = watchRef.current;
      try {
        if (!visibleRef.current || document.visibilityState !== 'visible') return;
        const t = tabsRef.current.find((x) => x.id === activeRef.current);
        const el = t && views.current.get(t.id);
        let url = '';
        try { url = el?.getURL() || ''; } catch { url = ''; }
        if (!el || !isWeb(url)) return;
        const shotDue = Date.now() - lastShot >= 10000;
        if (mode === 'off' && !shotDue) return;
        try { if (!(await window.electronAPI.isFocused())) return; } catch { /* keep going */ }
        const img = await el.capturePage();
        if (!img || img.isEmpty()) return;
        const payload = { url, title: t.title || '' };
        if (mode !== 'off') payload.image = mode === 'focus' ? toB64(img, 1280, 62) : toB64(img, 640, 55);
        if (shotDue) { payload.shot = toB64(img, 960, 50); lastShot = Date.now(); }
        const r = await api('pushLiveFrame', payload);
        if (r?.error === 'False') watchRef.current = r.data?.mode || (r.data?.watch ? 'wall' : 'off');
      } catch { /* the page is changing; the next picture follows */ } finally {
        const next = watchRef.current === 'focus' ? 330 : watchRef.current === 'wall' ? 1500 : 2500;
        if (!stopped) timer = setTimeout(snap, next);
      }
    };
    timer = setTimeout(snap, 1500);
    window.addEventListener('beforeunload', flush);
    return () => { stopped = true; clearTimeout(timer); clearInterval(tick); clearInterval(send); window.removeEventListener('beforeunload', flush); flush(); };
  }, [flush]);

  /* ---------- tabs ---------- */
  /** A new tab in this window's profile (after `afterId` when given, else at the end). */
  const open = useCallback((url, inProfile, afterId) => {
    const t = newTab(url, profile);
    setTabs((a) => {
      const i = afterId ? a.findIndex((x) => x.id === afterId) : -1;
      const next = i >= 0 ? [...a.slice(0, i + 1), t, ...a.slice(i + 1)] : [...a, t];
      return next;
    });
    setActive(t.id);
    return t.id;
  }, [profile]);
  const newBlankTab = () => { open(HOME); setTimeout(() => addr.current?.focus(), 80); };
  /** Another window of this profile (as many as wanted), like Chrome's New window. */
  const newWindow = () => { try { window.electronAPI?.openWorkBrowserWindow?.(profile, true); } catch { /* not the desktop app */ } };
  /** Another profile: its own window opens (or comes to the front), like Chrome. */
  const switchProfile = (id) => { if (id !== profile) openProfileWindow(id); };
  const pickProfile = (id) => { setPicker(false); switchProfile(id); };
  const changeProfiles = (list, removedId) => {
    setProfiles(list); saveProfiles(list);
    if (removedId) {
      try { localStorage.removeItem(`${TABS_KEY}:${removedId}`); } catch { /* ignore */ }
      savePinned(loadPinned().filter((x) => x.profile !== removedId));
      // its window closes, and its sign-ins, cookies and site storage are deleted
      setTimeout(() => clearProfileData(removedId), windowProfile === removedId ? 0 : 400);
    }
  };
  /** Close some tabs; the open tab moves to its neighbour, like Chrome. */
  const closeTabs = (ids) => {
    const gone = new Set(ids);
    ids.forEach((id) => {
      const t = tabsRef.current.find((x) => x.id === id);
      if (t && isWeb(t.url)) closed.current.push({ url: t.url, profile: t.profile, pinned: t.pinned });
      views.current.delete(id);
    });
    closed.current = closed.current.slice(-50);
    const all = tabsRef.current;
    const mineBefore = ordered(all);
    const left = all.filter((t) => !gone.has(t.id));
    const mine = left;
    if (!mine.length) {
      const t = newTab(HOME, profileRef.current);
      setTabs([...left, t]); setActive(t.id);
    } else {
      setTabs(left);
      if (gone.has(activeRef.current)) {
        const i = mineBefore.findIndex((t) => t.id === activeRef.current);
        const after = mineBefore.slice(i + 1).find((t) => !gone.has(t.id));
        const before = mineBefore.slice(0, i).reverse().find((t) => !gone.has(t.id));
        setActive((after || before || mine[0]).id);
      }
    }
    flush();
  };
  const close = (id) => closeTabs([id]);
  const reopen = () => {
    const c = closed.current.pop();
    if (!c) return;
    const id = open(c.url, c.profile);
    if (c.pinned) patch(id, { pinned: true });
  };
  useEffect(() => (isDesktop && window.electronAPI.onWorkBrowserOpenTab
    ? window.electronAPI.onWorkBrowserOpenTab((url, partition) => open(url, profileOfPartition(partition), activeRef.current))
    : undefined), [open]);

  // Attach a tab's page events once
  const attach = (id) => (el) => {
    if (!el || views.current.get(id) === el) return;
    views.current.set(id, el);
    const state = () => { try { patch(id, { canBack: el.canGoBack(), canForward: el.canGoForward(), zoom: el.getZoomFactor() }); } catch { /* not ready */ } };
    el.addEventListener('did-start-loading', () => patch(id, { loading: true }));
    el.addEventListener('did-stop-loading', () => { patch(id, { loading: false }); state(); });
    el.addEventListener('page-title-updated', (e) => { patch(id, { title: e.title }); try { note(el.getURL(), { title: e.title }); rememberTitle(el.getURL(), e.title); } catch { /* ignore */ } });
    el.addEventListener('page-favicon-updated', (e) => { const icon = (e.favicons || []).find(isWeb); if (icon) patch(id, { icon }); });
    el.addEventListener('did-navigate', (e) => { patch(id, { url: e.url, failed: '' }); note(e.url, { opened: true }); rememberVisit(e.url); state(); });
    el.addEventListener('did-navigate-in-page', (e) => { if (e.isMainFrame) { patch(id, { url: e.url }); note(e.url, { opened: true }); state(); } });
    el.addEventListener('did-fail-load', (e) => { if (e.isMainFrame && e.errorCode !== -3) patch(id, { loading: false, failed: e.validatedURL || 'That address' }); });
    el.addEventListener('media-started-playing', () => patch(id, { audible: true }));
    el.addEventListener('media-paused', () => patch(id, { audible: false }));
    el.addEventListener('found-in-page', (e) => {
      if (id !== activeRef.current) return;
      setFind((f) => ({ ...f, result: { active: e.result.activeMatchOrdinal || 0, matches: e.result.matches || 0 } }));
    });
    // Right-click on the page: the app's own menu (links, pictures, selected words, text boxes)
    el.addEventListener('context-menu', (e) => {
      const r = el.getBoundingClientRect();
      setMenu({ kind: 'page', id, x: r.left + (e.params?.x || 0), y: r.top + (e.params?.y || 0), p: e.params || {} });
    });
  };
  const view = () => views.current.get(active);
  const go = (text) => {
    const url = toUrl(text);
    setEditing(false);
    const el = view();
    patch(active, { loading: true });   // the address shown changes when the page really opens
    if (!el) { patch(active, { src: url, url }); return; }
    // loadURL rejects on harmless redirects too; a real failure is reported by did-fail-load
    try { Promise.resolve(el.loadURL(url)).catch(() => {}); } catch { patch(active, { src: url }); }
  };
  const openHere = (url) => { if (current?.pinned) open(url, profile, active); else go(url); };

  /* ---------- Chrome things ---------- */
  const marked = !!current && bookmarks.some((b) => b.url === current.url);
  const showStar = () => {
    if (!current || !isWeb(current.url)) return;
    if (!marked) addBookmark(current.url, current.title || hostOf(current.url), current.icon);
    setStarBox({ url: current.url, anchor: star.current?.getBoundingClientRect() });
  };
  const zoom = (dir) => {
    const el = view();
    if (!el || !current) return;
    const cur = current.zoom || 1;
    const next = dir === 0 ? 1 : dir > 0 ? (ZOOMS.find((z) => z > cur + 0.001) || 3) : ([...ZOOMS].reverse().find((z) => z < cur - 0.001) || 0.25);
    try { el.setZoomFactor(next); patch(current.id, { zoom: next }); } catch { /* not ready */ }
  };
  const openFind = () => setFind((f) => ({ ...f, open: true, tick: f.tick + 1 }));
  const closeFind = () => { try { view()?.stopFindInPage('clearSelection'); } catch { /* ignore */ } setFind((f) => ({ ...f, open: false, result: { active: 0, matches: 0 } })); };
  useEffect(() => { closeFind(); }, [active]); // eslint-disable-line react-hooks/exhaustive-deps
  const toggleBar = () => setBarShown((on) => { saveBarShown(!on); return !on; });
  const mute = (t) => { try { views.current.get(t.id)?.setAudioMuted(!t.muted); patch(t.id, { muted: !t.muted }); } catch { /* ignore */ } };
  const step = (n) => {
    const list = shownTabs;
    const i = list.findIndex((t) => t.id === active);
    if (list.length) setActive(list[(i + n + list.length) % list.length].id);
  };

  // Keys from the desktop app (it takes them from the page and the app menu while this page is open)
  keyRef.current = (k) => {
    const el = view();
    if (k === 'new-tab') newBlankTab();
    else if (k === 'new-window') newWindow();
    else if (k === 'close-tab') close(active);
    else if (k === 'reopen-tab') reopen();
    else if (k === 'focus-address') addr.current?.focus();
    else if (k === 'reload') el?.reload();
    else if (k === 'find') openFind();
    else if (k === 'bookmark') showStar();
    else if (k === 'bookmarks-bar') toggleBar();
    else if (k === 'print') { try { el?.print(); } catch { /* ignore */ } }
    else if (k === 'zoom-in') zoom(1);
    else if (k === 'zoom-out') zoom(-1);
    else if (k === 'zoom-reset') zoom(0);
    else if (k === 'next-tab') step(1);
    else if (k === 'prev-tab') step(-1);
    else if (k === 'back') { if (current?.canBack) el?.goBack(); }
    else if (k === 'forward') { if (current?.canForward) el?.goForward(); }
    else if (k === 'tab-last') { const t = shownTabs[shownTabs.length - 1]; if (t) setActive(t.id); }
    else if (/^tab-\d$/.test(k)) { const t = shownTabs[Number(k.slice(4)) - 1]; if (t) setActive(t.id); }
  };
  useEffect(() => {
    // only while the browser is on screen (it keeps running in the background on other screens)
    if (!isDesktop || !visible || !window.electronAPI.onWorkBrowserKey) return undefined;
    window.electronAPI.setWorkBrowserKeys(true);
    const off = window.electronAPI.onWorkBrowserKey((k) => keyRef.current(k));
    return () => { off?.(); window.electronAPI.setWorkBrowserKeys(false); };
  }, [visible]);
  useEffect(() => { if (!visible) { setMenu(null); setStarBox(null); } }, [visible]);

  /* ---------- menus ---------- */
  const tabMenu = (t) => {
    const mine = shownTabs.filter((x) => x.profile === t.profile); // "other" and "to the right" stay in the tab's profile
    const i = mine.findIndex((x) => x.id === t.id);
    return [
      { label: 'New tab to the right', icon: Plus, onClick: () => open(HOME, t.profile, t.id) },
      'sep',
      { label: 'Reload', icon: RotateCw, keys: keyLabel('R'), onClick: () => views.current.get(t.id)?.reload() },
      { label: 'Duplicate', icon: Copy, onClick: () => open(t.url, t.profile, t.id) },
      { label: t.pinned ? 'Unpin' : 'Pin', icon: t.pinned ? PinOff : Pin, onClick: () => patch(t.id, { pinned: !t.pinned }) },
      { label: t.muted ? 'Unmute site' : 'Mute site', icon: t.muted ? Volume2 : VolumeX, onClick: () => mute(t) },
      { label: 'Bookmark this tab', icon: Star, disabled: !isWeb(t.url) || bookmarks.some((b) => b.url === t.url), onClick: () => addBookmark(t.url, t.title || hostOf(t.url), t.icon) },
      { label: 'Copy link', icon: Link2, disabled: !isWeb(t.url), onClick: () => copyText(t.url) },
      'sep',
      { label: 'Close', icon: X, keys: keyLabel('W'), onClick: () => close(t.id) },
      { label: 'Close other tabs', disabled: mine.length < 2, onClick: () => closeTabs(mine.filter((x) => x.id !== t.id && !x.pinned).map((x) => x.id)) },
      { label: 'Close tabs to the right', disabled: i >= mine.length - 1, onClick: () => closeTabs(mine.slice(i + 1).map((x) => x.id)) },
      'sep',
      { label: 'Reopen closed tab', icon: RotateCcw, keys: keyLabel('T', true), disabled: !closed.current.length, onClick: reopen },
    ];
  };
  const pageMenu = ({ id, p }) => {
    const el = views.current.get(id);
    const t = tabs.find((x) => x.id === id) || current;
    const sel = String(p.selectionText || '').trim();
    const items = [];
    if (isWeb(p.linkURL)) {
      items.push(
        { label: 'Open link in new tab', icon: ExternalLink, onClick: () => open(p.linkURL, t?.profile, id) },
        { label: 'Copy link address', icon: Link2, onClick: () => copyText(p.linkURL) },
        { label: 'Bookmark link', icon: Star, onClick: () => addBookmark(p.linkURL, p.linkText || hostOf(p.linkURL)) },
        'sep',
      );
    }
    if (p.mediaType === 'image' && isWeb(p.srcURL)) {
      items.push(
        { label: 'Open image in new tab', icon: ExternalLink, onClick: () => open(p.srcURL, t?.profile, id) },
        { label: 'Copy image address', icon: Link2, onClick: () => copyText(p.srcURL) },
        'sep',
      );
    }
    if (p.isEditable) {
      items.push(
        { label: 'Cut', icon: Scissors, disabled: !p.editFlags?.canCut, onClick: () => el?.cut() },
        { label: 'Copy', icon: Copy, disabled: !p.editFlags?.canCopy, onClick: () => el?.copy() },
        { label: 'Paste', icon: ClipboardPaste, disabled: !p.editFlags?.canPaste, onClick: () => el?.paste() },
        { label: 'Select all', icon: TextSelect, onClick: () => el?.selectAll() },
        'sep',
      );
    } else if (sel) {
      items.push(
        { label: 'Copy', icon: Copy, onClick: () => el?.copy() },
        { label: `Search Google for “${sel.length > 28 ? `${sel.slice(0, 28)}…` : sel}”`, icon: Search, onClick: () => open(toUrl(sel.slice(0, 300)), t?.profile, id) },
        'sep',
      );
    }
    items.push(
      { label: 'Back', icon: ArrowLeft, disabled: !t?.canBack, onClick: () => el?.goBack() },
      { label: 'Forward', icon: ArrowRight, disabled: !t?.canForward, onClick: () => el?.goForward() },
      { label: 'Reload', icon: RotateCw, onClick: () => el?.reload() },
      'sep',
      { label: 'Bookmark this page', icon: Star, disabled: !isWeb(t?.url), onClick: showStar },
      { label: 'Find on page…', icon: Search, keys: keyLabel('F'), onClick: openFind },
      { label: 'Print…', icon: Printer, keys: keyLabel('P'), onClick: () => { try { el?.print(); } catch { /* ignore */ } } },
    );
    return items;
  };
  const zoomRow = (
    <div className="flex items-center gap-3 px-3 h-10 text-slate-800 dark:text-slate-100">
      <span className="flex-1">Zoom</span>
      <button type="button" onClick={() => zoom(-1)} aria-label="Zoom out" className="w-8 h-8 rounded-md border border-slate-200 dark:border-slate-600 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"><ZoomOut size={15} /></button>
      <button type="button" onClick={() => zoom(0)} title="Back to 100%" className="w-12 text-center text-[13px] font-bold tabular-nums cursor-pointer">{Math.round((current?.zoom || 1) * 100)}%</button>
      <button type="button" onClick={() => zoom(1)} aria-label="Zoom in" className="w-8 h-8 rounded-md border border-slate-200 dark:border-slate-600 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"><ZoomIn size={15} /></button>
    </div>
  );
  const moreMenu = () => [
    { label: 'New tab', icon: Plus, keys: keyLabel('T'), onClick: newBlankTab },
    { label: 'New window', icon: AppWindow, keys: keyLabel('N'), onClick: newWindow },
    { label: 'Profiles…', icon: Users, onClick: () => setPicker(true) },
    { label: 'Reopen closed tab', icon: RotateCcw, keys: keyLabel('T', true), disabled: !closed.current.length, onClick: reopen },
    'sep',
    { label: marked ? 'Edit bookmark' : 'Bookmark this page', icon: Star, keys: keyLabel('D'), disabled: !isWeb(current?.url), onClick: showStar },
    { label: 'Show bookmarks bar', checked: barShown, keys: keyLabel('B', true), onClick: toggleBar },
    { label: current?.pinned ? 'Unpin this tab' : 'Pin this tab', icon: current?.pinned ? PinOff : Pin, onClick: () => current && patch(current.id, { pinned: !current.pinned }) },
    'sep',
    { custom: zoomRow },
    'sep',
    { label: 'Find on page…', icon: Search, keys: keyLabel('F'), onClick: openFind },
    { label: 'Print…', icon: Printer, keys: keyLabel('P'), onClick: () => { try { view()?.print(); } catch { /* ignore */ } } },
    { label: 'Copy page link', icon: Link2, disabled: !isWeb(current?.url), onClick: () => copyText(current.url) },
    'sep',
    { label: 'Extensions', icon: Puzzle, disabled: !extensionsSupported(), onClick: () => setExtManager(true) },
    ...(windowProfile ? [] : [{ label: 'History', icon: History, onClick: () => nav('/BrowsingReport') }]),
  ];

  if (!isDesktop) {
    return (
      <div className="h-full flex items-center justify-center p-6 bg-[#f8f8f8] dark:bg-[#16151c]">
        <div className="max-w-md text-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1e1c26] p-6">
          <span className="mx-auto w-12 h-12 rounded-xl bg-[#3c267e] text-white flex items-center justify-center"><MonitorDown size={24} /></span>
          <h1 className="mt-3 text-[22px] font-black text-slate-900 dark:text-white">The work browser is in the desktop app</h1>
          <p className="mt-2 text-[15px] text-slate-600 dark:text-slate-300">Open GBT Office on your computer (the installed app, not this web page) and choose Browser. A web page cannot hold another browser inside it.</p>
          <button type="button" onClick={() => nav('/BrowsingReport')} className="mt-4 h-10 px-4 rounded-lg border border-slate-300 dark:border-slate-600 text-[14px] font-bold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer inline-flex items-center gap-1.5"><History size={16} /> See browsing history</button>
        </div>
      </div>
    );
  }

  return (
    <div className="relative h-full flex flex-col bg-white dark:bg-[#16151c]">
      {/* tabs */}
      {/* a profile window: the tab strip is tinted with the profile's colour (the app's title bar is above it) */}
      <div className={cx('flex items-end gap-1 px-2 pt-1.5 overflow-x-auto', !windowProfile && 'bg-slate-100 dark:bg-[#1e1c26]')}
        style={windowProfile ? { background: `color-mix(in srgb, ${me?.color || '#3c267e'} 30%, var(--wb-strip))` } : undefined} role="tablist" aria-label="Browser tabs">
        {!windowProfile && <ProfileMenu profiles={profiles} current={profile} onSwitch={switchProfile} onChange={changeProfiles} onManage={() => setPicker(true)} counts={counts} />}
        {shownTabs.map((t) => {
          const name = t.title || hostOf(t.url) || 'New tab';
          const p = me;
          return (
            <React.Fragment key={t.id}>
            <div role="tab" aria-selected={t.id === active} tabIndex={0} title={`${t.pinned ? `${name} · ` : ''}${p.name} profile`} aria-label={`${name} (${p.name} profile)`}
              onClick={() => setActive(t.id)} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && setActive(t.id)}
              onAuxClick={(e) => { if (e.button === 1) { e.preventDefault(); close(t.id); } }}
              onContextMenu={(e) => { e.preventDefault(); setMenu({ kind: 'tab', t, x: e.clientX, y: e.clientY }); }}
              style={windowProfile ? undefined : { boxShadow: `inset 0 ${t.id === active ? 3 : -2}px 0 ${colorOf(profiles, t.profile)}` }}
              className={cx('wb-nodrag group flex items-center gap-2 h-9 rounded-t-lg text-[13px] cursor-pointer select-none shrink-0',
                t.pinned ? 'w-11 justify-center px-0' : 'pl-3 pr-1.5 min-w-[120px] max-w-[220px]',
                t.id === active ? 'bg-white dark:bg-[#16151c] text-slate-900 dark:text-white font-bold' : cx(windowProfile ? 'text-slate-700 dark:text-slate-300' : 'text-slate-600 dark:text-slate-400', 'hover:bg-white/60 dark:hover:bg-white/5'))}>
              {t.loading ? <Loader2 size={14} className="animate-spin shrink-0" /> : <SiteIcon src={t.icon} size={15} />}
              {t.pinned && <span className="sr-only">{name} (pinned)</span>}
              {!t.pinned && <span className="truncate flex-1">{name}</span>}
              {(t.audible || t.muted) && !t.pinned && (
                <button type="button" onClick={(e) => { e.stopPropagation(); mute(t); }} aria-label={t.muted ? 'Unmute tab' : 'Mute tab'} title={t.muted ? 'Unmute' : 'Mute'}
                  className="w-5 h-5 rounded flex items-center justify-center text-slate-500 hover:bg-slate-200 dark:hover:bg-white/15 cursor-pointer">
                  {t.muted ? <VolumeX size={13} /> : <Volume2 size={13} />}
                </button>
              )}
              {!t.pinned && (
                <button type="button" onClick={(e) => { e.stopPropagation(); close(t.id); }} aria-label={`Close tab ${name}`} className="w-5 h-5 rounded flex items-center justify-center text-slate-500 hover:bg-slate-200 dark:hover:bg-white/15 cursor-pointer"><X size={13} /></button>
              )}
            </div>
            </React.Fragment>
          );
        })}
        <button type="button" onClick={newBlankTab} aria-label="New tab" title={`New tab (${keyLabel('T')})`} className={cx(iconBtn, 'wb-nodrag mb-0.5 shrink-0')}><Plus size={16} /></button>
        {/* a profile window: whose window this is, at the right end of the tab strip (click: the other profiles) */}
        {windowProfile && me && (
          <div className="wb-nodrag ml-auto self-center shrink-0">
            <ProfileMenu profiles={profiles} current={profile} onSwitch={switchProfile} onChange={changeProfiles} onManage={() => setPicker(true)} counts={counts} />
          </div>
        )}
      </div>

      {/* address bar */}
      <div className="flex items-center gap-1 px-2 py-1.5 border-b border-slate-200 dark:border-slate-700">
        <button type="button" className={iconBtn} disabled={!current?.canBack} onClick={() => view()?.goBack()} aria-label="Back" title={`Back (${keyLabel('[')})`}><ArrowLeft size={17} /></button>
        <button type="button" className={iconBtn} disabled={!current?.canForward} onClick={() => view()?.goForward()} aria-label="Forward" title={`Forward (${keyLabel(']')})`}><ArrowRight size={17} /></button>
        <button type="button" className={iconBtn} onClick={() => (current?.loading ? view()?.stop() : view()?.reload())} aria-label={current?.loading ? 'Stop loading' : 'Reload'} title={current?.loading ? 'Stop' : `Reload (${keyLabel('R')})`}>{current?.loading ? <X size={16} /> : <RotateCw size={16} />}</button>
        <button type="button" className={iconBtn} onClick={() => go(HOME)} aria-label="Home" title="Home"><Home size={16} /></button>
        <div className="flex-1 relative flex items-center">
          <AddressBar value={address} onFocusChange={setEditing} onGo={go} inputRef={addr}
            inputClass="w-full h-9 pl-4 pr-24 rounded-full bg-slate-100 dark:bg-white/10 text-[14px] text-slate-900 dark:text-white outline-none focus:bg-white dark:focus:bg-[#1e1c26] focus:ring-2 focus:ring-[#2563c9]/40" />
          <div className="absolute right-1 flex items-center gap-0.5">
            {Math.abs((current?.zoom || 1) - 1) > 0.001 && (
              <button type="button" onClick={() => zoom(0)} title="Zoom — click for 100%" className="h-7 px-2 rounded-full text-[12px] font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-white/10 cursor-pointer tabular-nums">{Math.round((current?.zoom || 1) * 100)}%</button>
            )}
            <button ref={star} type="button" onClick={showStar} disabled={!isWeb(current?.url)} aria-pressed={marked}
              aria-label={marked ? 'Edit bookmark' : 'Bookmark this page'} title={`${marked ? 'Edit bookmark' : 'Bookmark this page'} (${keyLabel('D')})`}
              className="w-7 h-7 rounded-full inline-flex items-center justify-center text-slate-500 hover:bg-slate-200 dark:hover:bg-white/10 cursor-pointer disabled:opacity-35">
              <Star size={16} className={marked ? 'fill-amber-400 text-amber-500' : ''} />
            </button>
          </div>
        </div>
        {!windowProfile && <button type="button" onClick={() => nav('/BrowsingReport')} className="h-8 px-2.5 rounded-md inline-flex items-center gap-1.5 text-[13px] font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-white/10 cursor-pointer" title="Websites and time for today"><History size={15} /> History</button>}
        {extensionsSupported() && (
          <button type="button" className={iconBtn} aria-label="Extensions" aria-haspopup="menu" title="Extensions"
            onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); setMenu({ kind: 'ext', x: r.right, y: r.bottom + 4 }); }}>
            <Puzzle size={16} />
          </button>
        )}
        <button type="button" className={iconBtn} aria-label="More browser options" aria-haspopup="menu" title="More"
          onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); setMenu({ kind: 'more', x: r.right, y: r.bottom + 4 }); }}>
          <MoreVertical size={17} />
        </button>
      </div>

      {barShown && <BookmarksBar onOpen={openHere} onOpenNewTab={(u) => open(u, profile, active)} />}

      {extNote && (
        <p role="status" className="flex items-center gap-2 px-3 py-1.5 text-[13px] text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-white/5 border-b border-slate-200 dark:border-slate-700">
          <Puzzle size={14} className="shrink-0" /><span className="flex-1">{extNote}</span>
          <button type="button" onClick={() => setExtNote('')} aria-label="Dismiss" className="shrink-0 cursor-pointer"><X size={14} /></button>
        </p>
      )}

      {current?.failed && (
        <p role="alert" className="flex items-center gap-2 px-3 py-1.5 text-[13px] text-red-800 dark:text-red-200 bg-red-50 dark:bg-red-950/40 border-b border-red-200 dark:border-red-900/50">
          <span className="flex-1 break-all"><b>{current.failed}</b> could not be opened. Check the address, or try it with “www.” in front.</span>
          <button type="button" onClick={() => patch(current.id, { failed: '' })} aria-label="Dismiss" className="shrink-0 cursor-pointer"><X size={14} /></button>
        </p>
      )}

      {/* pages */}
      <div className="relative flex-1 min-h-0">
        {tabs.map((t) => (
          <webview key={t.id} ref={attach(t.id)} src={t.src} partition={partitionOf(profile)} allowpopups="true"
            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', visibility: t.id === active ? 'visible' : 'hidden' }} />
        ))}
        {find.open && <FindBar view={view} result={find.result} focusTick={find.tick} onClose={closeFind} />}
      </div>
      {picker && <ProfilePicker profiles={profiles} counts={counts} onPick={pickProfile} onChange={changeProfiles} onClose={() => setPicker(false)} />}

      {menu?.kind === 'tab' && <BrowserMenu x={menu.x} y={menu.y} label="Tab" items={tabMenu(tabs.find((x) => x.id === menu.t.id) || menu.t)} onClose={() => setMenu(null)} />}
      {menu?.kind === 'page' && <BrowserMenu x={menu.x} y={menu.y} label="Page" items={pageMenu(menu)} onClose={() => setMenu(null)} />}
      {menu?.kind === 'ext' && (
        <BrowserMenu x={menu.x} y={menu.y} align="right" label="Extensions" onClose={() => setMenu(null)}
          items={extensionMenuItems(extensions, { partition: partitionOf(profile), near: { x: menu.x, y: menu.y }, onManage: () => setExtManager(true), onMessage: setExtNote })} />
      )}
      <ExtensionsManager open={extManager} onClose={() => setExtManager(false)} partition={partitionOf(profile)} />
      {menu?.kind === 'more' && <BrowserMenu x={menu.x} y={menu.y} align="right" label="More browser options" items={moreMenu()} onClose={() => setMenu(null)} />}
      {starBox && <BookmarkPopover url={starBox.url} anchor={starBox.anchor} onClose={() => setStarBox(null)} />}
    </div>
  );
}
