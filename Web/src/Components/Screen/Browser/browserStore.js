import { useEffect, useState } from 'react';

/**
 * Work browser things kept on this computer: bookmarks (the ☆ star), pinned tabs and the bookmarks bar switch.
 * Nothing here is sent to the server.
 */
const BOOKMARKS = 'workBrowserBookmarks';
const PINNED = 'workBrowserPinned';
const BAR = 'workBrowserBookmarksBar';
const EVT = 'work-browser-bookmarks';
const isWeb = (u) => /^https?:\/\//i.test(u || '');
const isPage = (u) => /^(https?|file):\/\//i.test(u || ''); // a website or a file from this computer

const read = (k, fallback) => { try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return v ?? fallback; } catch { return fallback; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage full or blocked */ } };

export const loadBookmarks = () => {
  const v = read(BOOKMARKS, []);
  return Array.isArray(v) ? v.filter((b) => b && isPage(b.url)).slice(0, 300) : [];
};
const saveBookmarks = (list) => { write(BOOKMARKS, list); window.dispatchEvent(new Event(EVT)); };
export const findBookmark = (url) => loadBookmarks().find((b) => b.url === url);
export const addBookmark = (url, title, icon) => {
  if (!isPage(url) || findBookmark(url)) return;
  saveBookmarks([...loadBookmarks(), { url, title: String(title || '').slice(0, 120), icon: isWeb(icon) ? icon : '' }]);
};
export const removeBookmark = (url) => saveBookmarks(loadBookmarks().filter((b) => b.url !== url));
export const renameBookmark = (url, title) => saveBookmarks(loadBookmarks().map((b) => (b.url === url ? { ...b, title: String(title || '').slice(0, 120) } : b)));

/** The bookmarks list, kept current when they change anywhere on the page. */
export function useBookmarks() {
  const [list, setList] = useState(loadBookmarks);
  useEffect(() => {
    const on = () => setList(loadBookmarks());
    window.addEventListener(EVT, on);
    window.addEventListener('storage', on);
    return () => { window.removeEventListener(EVT, on); window.removeEventListener('storage', on); };
  }, []);
  return list;
}

export const loadPinned = () => {
  const v = read(PINNED, []);
  return Array.isArray(v) ? v.filter((p) => p && isPage(p.url)) : [];
};
export const savePinned = (list) => write(PINNED, list);

export const loadBarShown = () => read(BAR, true) !== false;
export const saveBarShown = (on) => write(BAR, !!on);
