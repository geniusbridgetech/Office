import { isPhoneApp } from '../../Utils/platform';
import React, { useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft, Star, Share2, Cloud, CloudOff, Loader2, X, Search, Plus, MoreVertical, Trash2, RotateCcw, Copy, Pencil,
  Upload, FileSpreadsheet, FileText, Users, LayoutGrid, List as ListIcon, ExternalLink, Download, Lock, Check, Globe,
} from 'lucide-react';
import { getCurrentUserType } from '../../Utils/roles';
import Backend from '../../Backend/Backend';
import SocketContext from '../../context/SocketContext';
import { useToast } from '../../context/ToastContext';
import Avatar from '../GBTConnect/chat/Avatar';
import { listTime } from '../GBTConnect/chat/format';
import { startE2E, e2eReady, mePerson, newFileKey, fileKeyBytes, wrapFileKey, sealJson, openJson } from '../../Utils/e2e';

/* ------------------------------------------------------------------ api */
let backendPromise = null;
export const api = async (endpoint, data = {}) => {
  if (!backendPromise) backendPromise = new Backend().init();
  const b = await backendPromise;
  return b.call(endpoint, data);
};
export const apiBase = () => (window.API_BASE_URL || '').replace(/\/$/, '');
export const fileUrl = (url) => (/^https?:|^data:/.test(url || '') ? url : `${apiBase()}${url || ''}`);
export const myId = () => parseInt(localStorage.getItem('id') || '0', 10);
export const myName = () => localStorage.getItem('name') || localStorage.getItem('username') || 'Me';

/**
 * Saves a file for the person. Phone app: the iPhone/Android app's web view ignores normal downloads, so the file
 * goes to the phone's share sheet instead (Save to Files, WhatsApp, Mail...). Elsewhere: a normal download.
 */
const shareFileOnPhone = async (blob, name) => {
  let file;
  try { file = new File([blob], name || 'file', { type: blob.type || 'application/octet-stream' }); } catch { file = null; }
  const share = () => navigator.share({ files: [file], title: name });
  if (file && navigator.canShare?.({ files: [file] })) {
    try { await share(); return; } catch (e) {
      if (e?.name === 'AbortError') return; // the person closed the share sheet
      // NotAllowedError: iOS opens the share sheet only right after a tap, and building the file took too long.
      // Ask for one more tap.
      if (e?.name === 'NotAllowedError') { askTapToSave(name, share); return; }
    }
  }
  try { window.alert('This phone could not save the file. Please try it on the computer.'); } catch { /* ignore */ }
};

/** A small card at the bottom: "Your file is ready" + Save file (a fresh tap, so the share sheet is allowed). */
const askTapToSave = (name, share) => {
  document.getElementById('gbt-save-file')?.remove();
  const box = document.createElement('div');
  box.id = 'gbt-save-file';
  box.setAttribute('role', 'dialog');
  box.style.cssText = 'position:fixed;left:12px;right:12px;bottom:calc(env(safe-area-inset-bottom,0px) + 76px);z-index:99999;background:#fff;color:#0f172a;border:1px solid #e2e8f0;border-radius:16px;box-shadow:0 12px 32px rgba(0,0,0,.18);padding:14px;display:flex;align-items:center;gap:10px;font-family:inherit';
  const text = document.createElement('div');
  text.style.cssText = 'flex:1;min-width:0;font-size:14px;line-height:1.3';
  text.innerHTML = '<b style="display:block">Your file is ready</b>';
  const fname = document.createElement('span');
  fname.style.cssText = 'display:block;color:#64748b;font-size:12.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap';
  fname.textContent = name || 'file';
  text.appendChild(fname);
  const save = document.createElement('button');
  save.type = 'button';
  save.textContent = 'Save file';
  save.style.cssText = 'height:40px;padding:0 16px;border-radius:12px;background:#3c267e;color:#fff;font-weight:800;font-size:14px;border:0';
  const close = document.createElement('button');
  close.type = 'button';
  close.setAttribute('aria-label', 'Close');
  close.textContent = '×';
  close.style.cssText = 'width:32px;height:32px;border:0;background:transparent;color:#94a3b8;font-size:22px';
  save.onclick = () => { share().catch(() => {}).finally(() => box.remove()); };
  close.onclick = () => box.remove();
  box.append(text, save, close);
  document.body.appendChild(box);
};

export const downloadBlob = (blob, name) => {
  if (isPhoneApp()) { shareFileOnPhone(blob, name); return; }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
};
export const safeName = (s) => String(s || 'file').replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 120) || 'file';

export const readFileAs = (file, how = 'arrayBuffer') => new Promise((res, rej) => {
  const r = new FileReader();
  r.onload = () => res(r.result);
  r.onerror = () => rej(r.error);
  if (how === 'text') r.readAsText(file); else if (how === 'dataURL') r.readAsDataURL(file); else r.readAsArrayBuffer(file);
});

/* ------------------------------------------------------------------ end-to-end encryption of Docs and Sheets */
// A file's content is locked on this device with the file's own key before it is sent, and unlocked here after it
// is loaded: the server keeps only the locked copy. The file's key is locked for the owner, for each person the file
// is shared with, and for the company when everyone can see the file. Titles are not locked.
const OFFICE = 'office';
const clone = (o) => JSON.parse(JSON.stringify(o));
const e2eOn = async () => { try { await startE2E(api, myId()); return await e2eReady(); } catch { return false; } };

/** Hand a locked file's key to the people who may open the file and still wait for it. */
export const handOfficeKeys = async (id) => {
  try {
    if (!(await e2eOn())) return;
    const g = await api('getOfficeFileKeys', { id });
    const need = g?.data?.need || [];
    if (!g?.data?.key || !need.length) return;
    const raw = await fileKeyBytes(OFFICE, g.data.key);
    for (let i = 0; i < need.length; i += 20) {
      const keys = await Promise.all(need.slice(i, i + 20).map((p) => wrapFileKey(OFFICE, raw, p)));
      await api('saveOfficeFileKeys', { id, keys });
    }
  } catch { /* the next visit tries again */ }
};
let needsAt = 0;
/** Now and then: every locked file I can open where someone still waits for the key. */
export const handOfficeKeysAround = async () => {
  if (Date.now() - needsAt < 60000) return;
  needsAt = Date.now();
  if (!(await e2eOn())) return;
  const r = await api('officeKeyNeeds', {});
  for (const id of r?.data || []) await handOfficeKeys(id);
};

/** What getOfficeFile returned, unlocked: { data (content readable), raw (the file's key, null for a plain file) }. Throws with the reason. */
export const openOfficeFile = async (data) => {
  if (!data?.sealed) return { data, raw: null };
  await e2eOn();
  const raw = await fileKeyBytes(OFFICE, data.e2e?.key);
  let content;
  try { content = await openJson(OFFICE, raw, data.content); } catch { throw new Error('This file could not be unlocked on this device.'); }
  return { data: { ...data, content }, raw };
};
/** getOfficeFile with readable content (for downloads and copies). */
export const getOfficeFilePlain = async (id) => {
  const res = await api('getOfficeFile', { id, e2e: 1 });
  if (res?.error !== 'False') return res;
  try { return { ...res, data: (await openOfficeFile(res.data)).data }; } catch (e) { return { error: 'True', code: 'locked', message: e.message }; }
};
/** createOfficeFile: content that comes with it (an imported file, a copy) is locked before it is sent. */
export const createOfficeFile = async (params) => {
  let p = params;
  let locked = false;
  const me = params.content && (await e2eOn()) ? mePerson() : null;
  if (me) {
    const raw = newFileKey();
    const content = typeof params.content === 'string' ? JSON.parse(params.content) : params.content;
    p = { ...params, content: await sealJson(OFFICE, raw, content), e2e_keys: [await wrapFileKey(OFFICE, raw, me)] };
    locked = true;
  }
  const r = await api('createOfficeFile', p);
  if (locked && r?.data?.id) await handOfficeKeys(r.data.id);
  return r;
};
/** Make a copy: a locked file is opened here and the copy gets a key of its own. */
export const copyOfficeFile = async (id) => {
  const r = await api('copyOfficeFile', { id });
  if (r?.code !== 'sealed') return r;
  const g = await getOfficeFilePlain(id);
  if (g?.error !== 'False') return g;
  const c = await createOfficeFile({ kind: g.data.kind, title: `Copy of ${g.data.title}`.slice(0, 255), content: g.data.content });
  return c?.error === 'False' ? { ...c, message: 'Copy made' } : c;
};

const CELL_KEY = /^[A-Z]{1,3}[1-9]\d{0,6}$/;
/** Sheet cell edits put into a workbook (the same merge the server does for files that are not locked). */
const applyOps = (c, ops) => {
  for (const op of ops || []) {
    const sh = c?.sheets?.find((x) => x.id === op.sheet);
    if (!sh) continue;
    sh.cells = sh.cells || {};
    for (const [k, v] of Object.entries(op.cells || {})) {
      if (!CELL_KEY.test(k)) continue;
      if (v == null) delete sh.cells[k]; else sh.cells[k] = v;
    }
    if (op.colW) sh.colW = { ...(sh.colW || {}), ...op.colW };
    if (op.rowH) sh.rowH = { ...(sh.rowH || {}), ...op.rowH };
  }
  return c;
};

/** Upload a picture or attachment; resolves { url, name, size } or throws. */
export const uploadFile = async (file) => {
  if (file.size > 20 * 1024 * 1024) throw new Error(`${file.name} is larger than 20 MB`);
  const base64 = await readFileAs(file, 'dataURL');
  const res = await api('uploadOfficeFile', { base64, filename: file.name });
  if (res?.error !== 'False') throw new Error(res?.message || 'Upload failed');
  return res.data;
};

const KIND = {
  sheet: { label: 'Sheets', noun: 'spreadsheet', icon: FileSpreadsheet, color: 'text-ok-600', bg: 'bg-ok-600', path: '/Sheets', accept: '.xlsx,.xls,.csv,.tsv' },
  doc: { label: 'Docs', noun: 'document', icon: FileText, color: 'text-[#2563c9]', bg: 'bg-[#2563c9]', path: '/Docs', accept: '.docx,.txt,.html,.htm,.md' },
};
export const kindInfo = (k) => KIND[k] || KIND.doc;

/* ------------------------------------------------------------------ small ui */
export const cx = (...c) => c.filter(Boolean).join(' ');
export const iconBtn = 'w-8 h-8 rounded-md inline-flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed';

export function Modal({ title, onClose, children, footer, wide }) {
  useEffect(() => {
    const k = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[1000] flex items-center justify-center p-4 bg-black/40" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={title}
        className={cx('w-full bg-white dark:bg-[#1e1c26] rounded-xl shadow-2xl border border-slate-200 dark:border-slate-700 max-h-[90vh] flex flex-col', wide ? 'max-w-2xl' : 'max-w-md')}>
        <div className="flex items-center gap-2 px-5 pt-4 pb-2">
          <h2 className="flex-1 text-[19px] font-black text-slate-900 dark:text-white">{title}</h2>
          <button type="button" className={iconBtn} onClick={onClose} aria-label="Close"><X size={18} /></button>
        </div>
        <div className="px-5 pb-4 overflow-y-auto">{children}</div>
        {footer && <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-700 flex justify-end gap-2">{footer}</div>}
      </div>
    </div>
  );
}

export function Btn({ primary, danger, className, children, ...p }) {
  return (
    <button type="button" {...p}
      className={cx('h-9 px-3.5 rounded-lg text-[14px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed',
        primary ? 'bg-ok-600 hover:bg-ok-700 text-white' : danger ? 'bg-red-600 hover:bg-red-700 text-white' : 'border border-slate-300 dark:border-slate-600 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-white/5',
        className)}>
      {children}
    </button>
  );
}

/**
 * A pop-up (menu, colour picker…) drawn over the whole page, placed against the element it opens from.
 * The menu bar and the toolbars scroll sideways on narrow screens, and a scrolling row cuts off anything that
 * hangs out of it: so pop-ups are not drawn inside the row but on top of the page.
 * `className` keeps the usual words for where it goes: left-0 / right-0 and top-0 / top-8 / top-9 / top-full / bottom-9
 * (measured from the element it sits in, as before).
 */
const PLACE_WORDS = /(^|\s)(left-0|right-0|top-0|top-8|top-9|top-full|bottom-9|absolute)(?=\s|$)/g;
export const Floating = React.forwardRef(function Floating({ className = '', style, children, ...rest }, outerRef) {
  const anchor = useRef(null);
  const box = useRef(null);
  const [pos, setPos] = useState(null);
  const setRefs = (el) => { box.current = el; if (typeof outerRef === 'function') outerRef(el); else if (outerRef) outerRef.current = el; };
  const place = useCallback(() => {
    const host = anchor.current?.parentElement;
    if (!host) return;
    const r = host.getBoundingClientRect();
    const has = (w) => new RegExp(`(^|\\s)${w}(\\s|$)`).test(className);
    const p = {};
    if (has('bottom-9')) p.bottom = window.innerHeight - r.bottom + 36;
    else p.top = has('top-full') ? r.bottom + 4 : has('top-9') ? r.top + 36 : has('top-8') ? r.top + 32 : r.top;
    if (has('right-0')) p.right = window.innerWidth - r.right; else p.left = r.left;
    // keep it on screen
    const w = box.current?.offsetWidth || 0, h = box.current?.offsetHeight || 0;
    if (p.left != null && w && p.left + w > window.innerWidth - 8) p.left = Math.max(8, window.innerWidth - 8 - w);
    if (p.right != null && w && window.innerWidth - p.right - w < 8) p.right = Math.max(8, window.innerWidth - 8 - w);
    if (p.top != null && h && p.top + h > window.innerHeight - 8) p.top = Math.max(8, window.innerHeight - 8 - h);
    setPos((old) => (old && JSON.stringify(old) === JSON.stringify(p) ? old : p));
  }, [className]);
  useLayoutEffect(() => { place(); const id = requestAnimationFrame(place); return () => cancelAnimationFrame(id); }, [place]);
  useEffect(() => {
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => { window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true); };
  }, [place]);
  const cls = cx(className.replace(PLACE_WORDS, ' ').trim(), 'fixed');
  return (
    <>
      <span ref={anchor} hidden />
      {createPortal(
        <div ref={setRefs} {...rest} className={cls} style={{ ...style, ...(pos || { top: -9999, left: -9999 }), visibility: pos ? undefined : 'hidden' }}>{children}</div>,
        document.body,
      )}
    </>
  );
});

/** Dropdown menu: items [{label, icon, onClick, danger, disabled, divider, shortcut, checked}] */
export function Menu({ items, onClose, className = '', style }) {
  const ref = useRef(null);
  useEffect(() => {
    const down = (e) => { if (ref.current && !ref.current.contains(e.target)) onClose(); };
    const key = (e) => e.key === 'Escape' && onClose();
    setTimeout(() => document.addEventListener('mousedown', down), 0);
    window.addEventListener('keydown', key);
    return () => { document.removeEventListener('mousedown', down); window.removeEventListener('keydown', key); };
  }, [onClose]);
  return (
    <Floating ref={ref} role="menu" style={style}
      className={cx('absolute z-[900] min-w-[200px] py-1.5 rounded-lg bg-white dark:bg-[#1e1c26] shadow-xl border border-slate-200 dark:border-slate-700 text-[14px]', className)}>
      {items.filter(Boolean).map((it, i) => (it.divider
        ? <div key={`d${i}`} className="my-1 border-t border-slate-200 dark:border-slate-700" />
        : it.header ? <div key={`h${i}`} className="px-3 pt-1.5 pb-1 text-[12px] font-bold text-slate-500 uppercase tracking-wide">{it.header}</div>
          : (
            <button key={it.label} type="button" role="menuitem" disabled={it.disabled}
              onClick={() => { onClose(); it.onClick?.(); }}
              className={cx('w-full flex items-center gap-2.5 px-3 h-8 text-left cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed',
                it.danger ? 'text-red-600 hover:bg-red-600 hover:text-white' : 'text-slate-800 dark:text-slate-100 hover:bg-[#2563c9] hover:text-white')}>
              <span className="w-4 shrink-0 flex justify-center">{it.checked ? <Check size={15} /> : it.icon ? <it.icon size={15} /> : null}</span>
              <span className="flex-1 truncate">{it.label}</span>
              {it.shortcut && <span className="text-[12px] opacity-60">{it.shortcut}</span>}
            </button>
          )))}
    </Floating>
  );
}

/* ------------------------------------------------------------------ live file */
const randomId = () => Math.random().toString(36).slice(2) + Date.now().toString(36);

/**
 * Loads a Sheets/Docs file, keeps it saved and live.
 * onRemote(payload) is called for changes other people make (payload.patch or payload.content).
 */
export function useOfficeFile(id, { onRemote, onRenamed } = {}) {
  const socket = useContext(SocketContext);
  const [file, setFile] = useState(null);
  const [error, setError] = useState('');
  const [state, setState] = useState('saved'); // saved | saving | unsaved | error | offline
  const [viewers, setViewers] = useState([]);
  const [cursors, setCursors] = useState({});
  const versionRef = useRef(0);
  const clientId = useRef(randomId()).current;
  const remoteRef = useRef(onRemote); remoteRef.current = onRemote;
  const renamedRef = useRef(onRenamed); renamedRef.current = onRenamed;
  const queue = useRef({ patch: null, full: null, busy: false });
  const conflictRef = useRef(null);
  const timers = useRef({});
  const keyRef = useRef(null);       // the file's own key, when the file is locked (end-to-end encrypted)
  const mirrorRef = useRef(null);    // a locked file as it is on the server now, readable: saves are built on it
  const lockedRef = useRef(false);   // locked and this device cannot open it yet
  const chainRef = useRef(Promise.resolve());

  const load = useCallback(async (again) => {
    setError('');
    const res = await api('getOfficeFile', { id, e2e: 1 });
    if (res?.error !== 'False') { setError(res?.message || 'Could not open the file'); return null; }
    let data = res.data;
    keyRef.current = null;
    lockedRef.current = false;
    if (data.sealed) {
      try { const o = await openOfficeFile(data); data = o.data; keyRef.current = o.raw; } catch (e) {
        lockedRef.current = true;
        setError(e.message || 'This file is encrypted and could not be opened on this device.');
        return null;
      }
      if (data.e2e?.need?.length) handOfficeKeys(id);
    } else if ((data.role === 'owner' || data.role === 'editor') && !data.is_trashed && data.can_seal && (await e2eOn()) && mePerson()) {
      // a file from before encryption (or a new blank one): lock it now
      const raw = newFileKey();
      const up = await api('saveOfficeFile', {
        id, content: await sealJson(OFFICE, raw, data.content), base_version: data.version, client_id: clientId,
        e2e_keys: [await wrapFileKey(OFFICE, raw, mePerson())],
      });
      if (up?.error === 'False') { keyRef.current = raw; data = { ...data, sealed: true, version: up.data.version }; handOfficeKeys(id); }
      else if (up?.code === 'conflict' && !again) return load(true);   // someone changed or locked it at this moment
    }
    versionRef.current = data.version;
    mirrorRef.current = keyRef.current ? clone(data.content) : null;
    setFile(data);
    setState('saved');
    return data;
  }, [id, clientId]);

  /** Take the file as the server has it now (after a missed change, or when someone locked it while it was open). */
  const resync = useCallback(async (by) => {
    const res = await api('getOfficeFile', { id, e2e: 1 });
    if (res?.error !== 'False') return false;
    try {
      const o = await openOfficeFile(res.data);
      keyRef.current = o.raw;
      mirrorRef.current = o.raw ? clone(o.data.content) : null;
      versionRef.current = o.data.version;
      setFile((f) => (f ? { ...f, sealed: !!o.data.sealed } : f));
      remoteRef.current?.({ id, version: o.data.version, by_name: by || 'Someone', content: o.data.content });
      return true;
    } catch (e) {
      lockedRef.current = true;
      setError(e.message || 'This file is encrypted and could not be opened on this device.');
      return false;
    }
  }, [id]);

  /** A change someone else made to a locked file: unlock it, keep the mirror in step, pass it to the editor. */
  const onSealedChange = useCallback(async (p) => {
    if (p.client_id === clientId) { versionRef.current = Math.max(versionRef.current, p.version); return; }
    if (!keyRef.current || p.first) { await resync(p.by_name); return; }
    let plain;
    try { plain = await openJson(OFFICE, keyRef.current, p.relay || p.content); } catch { await resync(p.by_name); return; }
    if (p.version > versionRef.current + 1) { await resync(p.by_name); return; }   // a change was missed
    if (p.version === versionRef.current + 1) {
      if (p.relay) applyOps(mirrorRef.current, plain.ops); else mirrorRef.current = clone(plain);
      versionRef.current = p.version;
    }
    const { relay, content, ...rest } = p;
    remoteRef.current?.(p.relay ? { ...rest, patch: plain } : { ...rest, content: plain });
  }, [clientId, resync]);

  useEffect(() => { setFile(null); load(); }, [load]);

  // the key reached this device (the backup code was entered, or someone handed the file's key over): open the file
  useEffect(() => {
    const retry = () => { if (lockedRef.current) load(); };
    window.addEventListener('gbt_e2e', retry);
    return () => window.removeEventListener('gbt_e2e', retry);
  }, [load]);

  useEffect(() => {
    if (!socket || !id) return undefined;
    const join = () => socket.emit('office_join', { file_id: id });
    join();
    const onChanged = (p) => {
      if (Number(p.id) !== Number(id)) return;
      if (p.sealed) { chainRef.current = chainRef.current.then(() => onSealedChange(p)).catch(() => { }); return; }
      versionRef.current = Math.max(versionRef.current, p.version);
      if (p.client_id === clientId) return;
      remoteRef.current?.(p);
    };
    const onViewers = (p) => Number(p.id) === Number(id) && setViewers(p.viewers || []);
    const onCursor = (p) => Number(p.id) === Number(id) && setCursors((c) => ({ ...c, [p.user_id]: { ...p, at: Date.now() } }));
    const onRenamedEv = (p) => { if (Number(p.id) === Number(id)) { setFile((f) => (f ? { ...f, title: p.title } : f)); renamedRef.current?.(p.title); } };
    const onAccess = (p) => { if (Number(p.id) === Number(id) && Number(p.user_id) === myId()) load(); };
    const onVisibility = (p) => { if (Number(p.id) === Number(id)) { if (keyRef.current) handOfficeKeys(id); else load(); } };
    const onKey = (p) => { if (Number(p.id) === Number(id) && lockedRef.current) load(); };
    const on = { office_file_key: onKey, connect: join, office_file_changed: onChanged, office_viewers: onViewers, office_cursor: onCursor, office_file_renamed: onRenamedEv, office_file_access: onAccess, office_file_visibility: onVisibility };
    Object.entries(on).forEach(([e, f]) => socket.on(e, f));
    return () => {
      socket.emit('office_leave', { file_id: id });
      Object.entries(on).forEach(([e, f]) => socket.off(e, f));
    };
  }, [socket, id, clientId, load, onSealedChange]);

  // Drop cursors of people who went quiet
  useEffect(() => {
    const t = setInterval(() => setCursors((c) => {
      const ids = viewers.map((v) => String(v.id));
      const next = Object.fromEntries(Object.entries(c).filter(([uid, v]) => ids.includes(uid) && Date.now() - v.at < 120000));
      return Object.keys(next).length === Object.keys(c).length ? c : next;
    }), 5000);
    return () => clearInterval(t);
  }, [viewers]);

  const flush = useCallback(async () => {
    const q = queue.current;
    if (q.busy) return;
    if (!q.patch && !q.full) return;
    q.busy = true;
    setState('saving');
    let res;
    if (keyRef.current) {
      // A locked file: the server cannot merge, so the whole content is sent, locked, built on the version it has.
      // Cell edits are merged here; when someone else saved in between, theirs is taken first and mine go on top.
      const raw = keyRef.current;
      const ops = q.full ? null : q.patch.ops;
      let content = q.full;
      q.full = null; q.patch = null;
      try {
        for (let attempt = 0; attempt < 5; attempt++) {
          const base = versionRef.current;
          if (ops) content = applyOps(mirrorRef.current, ops);
          res = await api('saveOfficeFile', {
            id, content: await sealJson(OFFICE, raw, content), base_version: base, client_id: clientId,
            ...(ops ? { relay: await sealJson(OFFICE, raw, { ops }) } : {}),
          });
          if (res?.code !== 'conflict' || !res.data?.sealed) break;
          const latest = await openJson(OFFICE, raw, res.data.content);
          mirrorRef.current = latest;
          versionRef.current = res.data.version;
          if (!ops) { res = { ...res, data: { ...res.data, content: clone(latest) } }; break; }
        }
      } catch (e) { res = { error: 'True', message: e?.message || 'Could not lock the file' }; }
      if (res?.error === 'False') { if (!ops) mirrorRef.current = clone(content); } else if (res?.code === 'conflict') {
        if (ops) q.patch = q.patch ? { ops: [...ops, ...q.patch.ops] } : { ops }; else conflictRef.current?.(res.data);
      } else if (ops && res?.code !== 'read_only') q.patch = q.patch ? { ops: [...ops, ...q.patch.ops] } : { ops };
    } else if (q.full) {
      const content = q.full; q.full = null;
      res = await api('saveOfficeFile', { id, content, base_version: versionRef.current, client_id: clientId });
      if (res?.code === 'conflict') conflictRef.current?.(res.data);
    } else {
      const patch = q.patch; q.patch = null;
      res = await api('saveOfficeFile', { id, patch, client_id: clientId });
      if (res?.code === 'sealed') {
        // someone locked the file while it was open here: take the locked file, then my edits go on top again
        if (await resync()) { remoteRef.current?.({ id, patch }); q.patch = q.patch ? { ops: [...patch.ops, ...q.patch.ops] } : patch; q.busy = false; flushRef.current(); return; }
      }
      if (res?.error !== 'False' && res?.code !== 'read_only') {
        // put it back so the next try sends it again
        q.patch = q.patch ? { ops: [...patch.ops, ...q.patch.ops] } : patch;
      }
    }
    q.busy = false;
    if (res?.error === 'False') {
      versionRef.current = Math.max(versionRef.current, res.data.version);
      setState(q.patch || q.full ? 'unsaved' : 'saved');
      if (q.patch || q.full) flushRef.current();
    } else if (res?.code === 'conflict') {
      setState(q.patch ? 'unsaved' : 'saved');
      if (q.patch) setTimeout(() => flushRef.current(), 600);
    } else {
      setState(/reach the server/i.test(res?.message || '') ? 'offline' : 'error');
      if (q.patch) setTimeout(() => flushRef.current(), 4000);
    }
  }, [id, clientId, resync]);

  const flushRef = useRef(flush);
  flushRef.current = flush;

  const savePatch = useCallback((ops) => {
    if (!ops?.length) return;
    const q = queue.current;
    q.patch = q.patch ? { ops: [...q.patch.ops, ...ops] } : { ops };
    setState('unsaved');
    clearTimeout(timers.current.patch);
    timers.current.patch = setTimeout(() => flushRef.current(), 350);
  }, [flush]);

  const saveFull = useCallback((content, delay = 800) => {
    queue.current.full = content;
    queue.current.patch = null; // the full copy already has every cell
    setState('unsaved');
    clearTimeout(timers.current.full);
    timers.current.full = setTimeout(() => flushRef.current(), delay);
  }, [flush]);

  const rename = useCallback(async (title) => {
    const res = await api('renameOfficeFile', { id, title });
    if (res?.error === 'False') setFile((f) => ({ ...f, title: res.data.title }));
    return res;
  }, [id]);

  const sendCursor = useCallback((data) => {
    if (!socket) return;
    clearTimeout(timers.current.cursor);
    timers.current.cursor = setTimeout(() => socket.emit('office_cursor', { file_id: id, ...data }), 120);
  }, [socket, id]);

  // Warn before closing with unsaved work
  useEffect(() => {
    const before = (e) => { if (queue.current.patch || queue.current.full || queue.current.busy) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', before);
    return () => { window.removeEventListener('beforeunload', before); flush(); };
  }, [flush]);

  return {
    file, setFile, error, state, viewers, cursors, clientId, reload: load, savePatch, saveFull, rename, sendCursor, flush,
    canEdit: file?.role === 'owner' || file?.role === 'editor', onConflict: (fn) => { conflictRef.current = fn; },
    version: () => versionRef.current,
  };
}

export const PRESENCE_COLORS = ['#e8912d', '#0891b2', '#12a150', '#e11d48', '#7c3aed', '#0891b2', '#ca8a04', '#db2777'];
export const presenceColor = (uid) => PRESENCE_COLORS[Math.abs(Number(uid) || 0) % PRESENCE_COLORS.length];

/* ------------------------------------------------------------------ title bar */
export function SaveState({ state }) {
  const map = {
    saved: [Cloud, 'Saved'], saving: [Loader2, 'Saving…'], unsaved: [Cloud, 'Saving…'],
    offline: [CloudOff, 'Offline: will save when back'], error: [CloudOff, 'Not saved, retrying'],
  };
  const [I, t] = map[state] || map.saved;
  return (
    <span className={cx('inline-flex items-center gap-1 text-[12px] whitespace-nowrap', state === 'error' || state === 'offline' ? 'text-red-600' : 'text-slate-500')} aria-live="polite">
      <I size={14} className={state === 'saving' ? 'animate-spin' : ''} aria-hidden="true" /> {t}
    </span>
  );
}

export function TitleBar({ kind, live, menus, onShare }) {
  const navigate = useNavigate();
  const K = kindInfo(kind);
  const { file, state, viewers, rename, canEdit } = live;
  const [title, setTitle] = useState(file?.title || '');
  useEffect(() => setTitle(file?.title || ''), [file?.title]);
  const [starred, setStarred] = useState(!!file?.is_starred);
  useEffect(() => setStarred(!!file?.is_starred), [file?.is_starred]);
  const others = viewers.filter((v) => Number(v.id) !== myId());

  const commit = async () => {
    const t = title.trim();
    if (!t || t === file.title) { setTitle(file.title); return; }
    const r = await rename(t);
    if (r?.error !== 'False') setTitle(file.title);
  };
  const star = async () => {
    setStarred((s) => !s);
    await api('starOfficeFile', { id: file.id, starred: !starred });
  };

  return (
    <div className="flex items-start gap-2 px-2 sm:px-3 pt-2 pb-1 bg-white dark:bg-[#16151c]">
      <button type="button" onClick={() => navigate(K.path)} className={cx(iconBtn, 'mt-1')} aria-label={`Back to ${K.label}`} title={`All ${K.label.toLowerCase()}`}>
        <ArrowLeft size={18} />
      </button>
      <span className={cx('mt-0.5 w-9 h-9 rounded-lg flex items-center justify-center shrink-0 text-white', K.bg)} aria-hidden="true"><K.icon size={20} /></span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5 min-w-0">
          <input value={title} onChange={(e) => setTitle(e.target.value)} onBlur={commit} disabled={!canEdit}
            onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { setTitle(file.title); e.currentTarget.blur(); } }}
            aria-label="File name"
            className="min-w-0 max-w-[420px] w-full px-1.5 py-0.5 -ml-1.5 rounded text-[17px] font-bold text-slate-900 dark:text-white bg-transparent border border-transparent hover:border-slate-300 dark:hover:border-slate-600 focus:border-[#2563c9] focus:outline-none disabled:hover:border-transparent truncate" />
          <button type="button" onClick={star} className={iconBtn} aria-label={starred ? 'Unstar' : 'Star'} title={starred ? 'Starred' : 'Star'}>
            <Star size={16} className={starred ? 'fill-amber-400 text-amber-400' : ''} />
          </button>
          {!canEdit && <span className="inline-flex items-center gap-1 text-[12px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"><Lock size={12} /> View only</span>}
          <span className="hidden sm:inline"><SaveState state={state} /></span>
        </div>
        <div className="flex items-center gap-0.5 -ml-1.5 overflow-x-auto no-scrollbar">{menus}</div>
      </div>
      <div className="flex items-center gap-2 mt-1 shrink-0">
        {others.length > 0 && (
          <div className="hidden sm:flex -space-x-1.5" aria-label={`${others.length} other ${others.length === 1 ? 'person' : 'people'} here`}>
            {others.slice(0, 4).map((v) => (
              <span key={v.id} title={`${v.name} is here`} className="rounded-full ring-2" style={{ '--tw-ring-color': presenceColor(v.id) }}>
                <Avatar name={v.name} size="sm" />
              </span>
            ))}
            {others.length > 4 && <span className="w-8 h-8 rounded-full bg-slate-200 dark:bg-slate-700 text-xs font-bold flex items-center justify-center">+{others.length - 4}</span>}
          </div>
        )}
        <button type="button" onClick={onShare}
          className="h-9 px-3 sm:px-4 rounded-full bg-[#c2e7ff] dark:bg-[#2563c9] text-[#001d35] dark:text-white text-[14px] font-bold inline-flex items-center gap-2 hover:brightness-95 cursor-pointer">
          {(() => { const V = VISIBILITY[file?.visibility] || VISIBILITY.private; return <V.icon size={16} aria-label={V.label} />; })()} <span className="hidden sm:inline">Share</span>
        </button>
      </div>
    </div>
  );
}

/** Menu-bar button ("File", "Edit"…) that opens a Menu. */
export function MenuBarButton({ label, items }) {
  const [open, setOpen] = useState(false);
  return (
    <span className="relative">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open}
        className={cx('px-2 h-7 rounded text-[14px] text-slate-700 dark:text-slate-200 cursor-pointer hover:bg-slate-100 dark:hover:bg-white/10', open && 'bg-slate-100 dark:bg-white/10')}>
        {label}
      </button>
      {open && <Menu items={items} onClose={() => setOpen(false)} className="left-0 top-8" />}
    </span>
  );
}

/* ------------------------------------------------------------------ visibility */
export const VISIBILITY = {
  private: { icon: Lock, label: 'Only me', hint: 'Private. Nobody else can see or open it.' },
  people: { icon: Users, label: 'Specific people', hint: 'Only the people you pick (and you) can open it.' },
  everyone: { icon: Globe, label: 'Everyone', hint: 'Everyone in the workspace can view it.' },
};
const visibilityChoices = () => (getCurrentUserType() === 5 ? ['private', 'people'] : ['private', 'people', 'everyone']);

/** Small lock / people / globe badge for the file list. */
export function VisibilityBadge({ visibility }) {
  const v = VISIBILITY[visibility] || VISIBILITY.private;
  return <v.icon size={13} className="text-slate-400 shrink-0" aria-label={v.label} title={v.label === 'Only me' ? 'Private: only the owner' : v.label} />;
}

/** Three choices: Only me / Specific people / Everyone. */
export function VisibilityPicker({ value, onChange, disabled }) {
  return (
    <div role="radiogroup" aria-label="Who can see this" className="grid grid-cols-1 sm:grid-cols-3 gap-2">
      {visibilityChoices().map((k) => {
        const v = VISIBILITY[k];
        const on = value === k;
        return (
          <button key={k} type="button" role="radio" aria-checked={on} disabled={disabled} onClick={() => onChange(k)}
            className={cx('flex sm:flex-col items-start gap-2 sm:gap-1 p-2.5 rounded-lg border text-left cursor-pointer disabled:cursor-not-allowed disabled:opacity-60',
              on ? 'border-[#2563c9] bg-[#2563c9]/10' : 'border-slate-300 dark:border-slate-600 hover:bg-slate-50 dark:hover:bg-white/5')}>
            <span className="flex items-center gap-1.5 text-[14px] font-bold"><v.icon size={16} className={on ? 'text-[#2563c9]' : 'text-slate-500'} /> {v.label}</span>
            <span className="text-[12px] text-slate-500 leading-snug">{v.hint}</span>
          </button>
        );
      })}
    </div>
  );
}

/** Search box that lists colleagues (from getChatUsers) not already in `exclude`. */
function PeopleSearch({ users, exclude, onPick, autoFocus }) {
  const [q, setQ] = useState('');
  const matches = q.trim() ? users.filter((u) => !exclude.has(Number(u.id))
    && `${u.name} ${u.username} ${u.department || ''}`.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 6) : [];
  return (
    <div className="relative flex-1">
      <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
      <input autoFocus={autoFocus} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Add people by name"
        className="w-full h-10 pl-9 pr-3 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c] text-[15px] focus:outline-none focus:border-[#2563c9]" />
      {matches.length > 0 && (
        <ul className="mt-1 rounded-lg bg-white dark:bg-[#1e1c26] shadow-lg border border-slate-200 dark:border-slate-700 py-1">
          {matches.map((u) => (
            <li key={u.id}>
              <button type="button" onClick={() => { onPick(u); setQ(''); }} className="w-full flex items-center gap-2.5 px-3 py-1.5 hover:bg-slate-100 dark:hover:bg-white/5 text-left cursor-pointer">
                <Avatar name={u.name} size="sm" />
                <span className="min-w-0"><span className="block text-[14px] font-bold truncate">{u.name}</span><span className="block text-[12px] text-slate-500 truncate">{u.username}{u.department ? ` · ${u.department}` : ''}</span></span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const useColleagues = () => {
  const [users, setUsers] = useState([]);
  useEffect(() => { api('getChatUsers', {}).then((r) => setUsers((r?.data || []).filter((u) => Number(u.id) !== myId()))); }, []);
  return users;
};

/** Before a new file is made: its name and who can see it. onCreate({ title, visibility, user_ids }) */
export function NewFileDialog({ kind, initialTitle, onCreate, onClose, busy }) {
  const K = kindInfo(kind);
  const users = useColleagues();
  const [title, setTitle] = useState(initialTitle || '');
  const [visibility, setVisibility] = useState('private');
  const [people, setPeople] = useState([]);
  const needPeople = visibility === 'people' && !people.length;
  const submit = () => { if (!busy && !needPeople) onCreate({ title, visibility, user_ids: people.map((u) => u.id) }); };
  return (
    <Modal title={`New ${K.noun}`} onClose={onClose}
      footer={<><Btn onClick={onClose}>Cancel</Btn><Btn primary disabled={busy || needPeople} onClick={submit}>{busy ? 'Creating…' : 'Create'}</Btn></>}>
      <label className="block text-[13px] font-bold text-slate-500 mb-1" htmlFor="new-file-name">Name</label>
      <input id="new-file-name" autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder={`Untitled ${K.noun}`}
        onKeyDown={(e) => { if (e.key === 'Enter') submit(); }}
        className="w-full h-10 px-3 mb-4 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c] text-[15px] focus:outline-none focus:border-[#2563c9]" />
      <p className="text-[13px] font-bold text-slate-500 mb-1">Who can see it</p>
      <VisibilityPicker value={visibility} onChange={setVisibility} />
      {visibility === 'people' && (
        <div className="mt-3">
          <PeopleSearch users={users} exclude={new Set(people.map((u) => Number(u.id)))} onPick={(u) => setPeople((p) => [...p, u])} />
          {people.length > 0 ? (
            <div className="flex flex-wrap gap-1.5 mt-2">
              {people.map((u) => (
                <span key={u.id} className="inline-flex items-center gap-1 pl-2 pr-1 h-7 rounded-full bg-slate-100 dark:bg-slate-800 text-[13px]">
                  {u.name}
                  <button type="button" onClick={() => setPeople((p) => p.filter((x) => x.id !== u.id))} className="w-5 h-5 rounded-full inline-flex items-center justify-center hover:bg-slate-200 dark:hover:bg-white/10 cursor-pointer" aria-label={`Remove ${u.name}`}><X size={12} /></button>
                </span>
              ))}
            </div>
          ) : <p className="mt-2 text-[12px] text-slate-500">Pick at least one person. They can view it; you can make them editors later from Share.</p>}
        </div>
      )}
    </Modal>
  );
}

/* ------------------------------------------------------------------ share */
export function ShareDialog({ file, onClose }) {
  const toast = useToast();
  const users = useColleagues();
  const [shares, setShares] = useState(null);
  const [visibility, setVisibility] = useState(file.visibility || 'private');
  const [role, setRole] = useState('editor');
  const [owner, setOwner] = useState(file.role === 'owner');

  const load = useCallback(async () => {
    const r = await api('getOfficeFileShares', { id: file.id });
    setShares(r?.data?.shares || []);
    if (r?.data?.visibility) setVisibility(r.data.visibility);
    if (r?.data?.can_manage != null) setOwner(!!r.data.can_manage);
  }, [file.id]);
  const changeVisibility = async (v) => {
    if (v === visibility) return;
    const prev = visibility;
    setVisibility(v);
    const r = await api('setOfficeFileVisibility', { id: file.id, visibility: v });
    if (r?.error !== 'False') { setVisibility(prev); toast.error(r?.message || 'Could not change who can see this'); return; }
    toast.success(r.message);
    if (v !== 'private') handOfficeKeys(file.id);   // a locked file: its key goes to the people who can now see it
  };
  useEffect(() => { load(); }, [load]);

  const set = async (uid, r) => {
    const res = await api('shareOfficeFile', { id: file.id, user_id: uid, role: r });
    if (res?.error !== 'False') toast.error(res?.message || 'Could not update sharing');
    else if (r && !shares.some((s) => Number(s.user_id) === Number(uid))) toast.success('Shared');
    if (res?.error === 'False' && r) handOfficeKeys(file.id);
    load();
  };
  const exclude = new Set([...(shares || []).map((s) => Number(s.user_id)), Number(file.owner_id)]);
  const V = VISIBILITY[visibility] || VISIBILITY.private;

  return (
    <Modal title={`Share “${file.title}”`} onClose={onClose} footer={<Btn primary onClick={onClose}>Done</Btn>}>
      <h3 className="text-[13px] font-bold text-slate-500 mb-1">Who can see it</h3>
      {owner ? <div className="mb-4"><VisibilityPicker value={visibility} onChange={changeVisibility} /></div> : (
        <p className="mb-4 flex items-center gap-2 text-[14px]"><V.icon size={16} className="text-slate-500" /> <b>{V.label}</b> <span className="text-slate-500">· {V.hint}</span></p>
      )}

      {visibility === 'private' ? (
        <p className="text-[14px] text-slate-500 flex items-center gap-2"><Lock size={14} /> Only {Number(file.owner_id) === myId() ? 'you' : file.owner_name} can open it.{(shares || []).length > 0 ? ` The ${shares.length} people it was shared with lose access until you pick “Specific people” again.` : ''}</p>
      ) : (<>
      {owner ? (
        <div className="relative flex gap-2 mb-4">
          <PeopleSearch users={users} exclude={exclude} onPick={(u) => set(u.id, role)} />
          <select value={role} onChange={(e) => setRole(e.target.value)} aria-label="Access for new people"
            className="h-10 px-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c] text-[14px]">
            <option value="editor">Editor</option>
            <option value="viewer">Viewer</option>
          </select>
        </div>
      ) : <p className="mb-3 text-[14px] text-slate-500">Only the owner can change who has access.</p>}

      <h3 className="text-[13px] font-bold text-slate-500 mb-1">{visibility === 'everyone' ? 'Everyone can view. People added by name' : 'People with access'}</h3>
      <ul className="divide-y divide-slate-100 dark:divide-slate-800">
        <li className="flex items-center gap-3 py-2">
          <Avatar name={file.owner_name} size="sm" />
          <span className="flex-1 text-[14px] font-bold">{file.owner_name}{Number(file.owner_id) === myId() ? ' (you)' : ''}</span>
          <span className="text-[13px] text-slate-500">Owner</span>
        </li>
        {shares === null && <li className="py-3 text-slate-500 text-sm">Loading…</li>}
        {(shares || []).map((s) => (
          <li key={s.user_id} className="flex items-center gap-3 py-2">
            <Avatar name={s.name} size="sm" />
            <span className="flex-1 min-w-0"><span className="block text-[14px] font-bold truncate">{s.name}{Number(s.user_id) === myId() ? ' (you)' : ''}</span><span className="block text-[12px] text-slate-500 truncate">{s.username}</span></span>
            {owner ? (
              <select value={s.role} onChange={(e) => set(s.user_id, e.target.value === 'remove' ? null : e.target.value)} aria-label={`Access for ${s.name}`}
                className="h-8 px-1.5 rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c] text-[13px]">
                <option value="editor">Editor</option>
                <option value="viewer">Viewer</option>
                <option value="remove">Remove access</option>
              </select>
            ) : <span className="text-[13px] text-slate-500 capitalize">{s.role}</span>}
          </li>
        ))}
      </ul>
      </>)}
    </Modal>
  );
}

/* ------------------------------------------------------------------ file home */
const FILTERS = [['recent', 'Recent'], ['mine', 'Owned by me'], ['shared', 'Shared with me'], ['starred', 'Starred'], ['trash', 'Trash']];

/**
 * The start page of Sheets / Docs: new file + templates, then the file list.
 * templates: [{ name, description, content }] · onImport(file) → content to create a file from
 */
export function FileHome({ kind, templates = [], onImport, onDownload, askVisibility }) {
  const navigate = useNavigate();
  const socket = useContext(SocketContext);
  const toast = useToast();
  const K = kindInfo(kind);
  const [filter, setFilter] = useState('recent');
  const [q, setQ] = useState('');
  const [files, setFiles] = useState(null);
  const [view, setView] = useState(() => localStorage.getItem('officeView') || 'list');
  const [menu, setMenu] = useState(null);
  const [share, setShare] = useState(null);
  const [renaming, setRenaming] = useState(null);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState(null); // { title, content } waiting for "who can see it"
  const inputRef = useRef(null);

  const load = useCallback(async () => {
    const r = await api('listOfficeFiles', { kind, filter, q });
    setFiles(r?.data || []);
    handOfficeKeysAround();
  }, [kind, filter, q]);
  useEffect(() => { const t = setTimeout(load, q ? 250 : 0); return () => clearTimeout(t); }, [load, q]);
  useEffect(() => {
    if (!socket) return undefined;
    const onChange = () => load();
    const onShared = (p) => { if (p.kind === kind) toast.info(`${p.by_name} shared “${p.title}” with you`); load(); };
    socket.on('office_files_changed', onChange);
    socket.on('office_file_shared', onShared);
    return () => { socket.off('office_files_changed', onChange); socket.off('office_file_shared', onShared); };
  }, [socket, load, kind, toast]);

  const create = async (title, content, opts) => {
    if (askVisibility && !opts) { setPending({ title, content }); return; }
    setBusy(true);
    const r = await createOfficeFile({ kind, title, content, ...(opts || {}) });
    setBusy(false);
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not create the file'); return; }
    setPending(null);
    navigate(`${K.path}/${r.data.id}`);
  };
  const importFile = async (f) => {
    if (!f) return;
    setBusy(true);
    try {
      const content = await onImport(f);
      await create(f.name.replace(/\.[^.]+$/, ''), content);
    } catch (e) {
      toast.error(e.message || 'This file could not be opened');
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };
  const act = async (endpoint, data, okMsg) => {
    const r = await api(endpoint, data);
    if (r?.error !== 'False') toast.error(r?.message || 'Something went wrong'); else if (okMsg) toast.success(okMsg);
    load();
    return r;
  };
  const download = async (f, fmt) => {
    const r = await getOfficeFilePlain(f.id);
    if (r?.error !== 'False') { toast.error(r?.message); return; }
    try { await onDownload(r.data, fmt); } catch (e) { toast.error(e.message || 'Download failed'); }
  };
  const setViewMode = (v) => { setView(v); try { localStorage.setItem('officeView', v); } catch { /* ignore */ } };

  const fileMenu = (f) => (filter === 'trash' ? [
    { label: 'Restore', icon: RotateCcw, onClick: () => act('trashOfficeFile', { id: f.id, trashed: false }, 'Restored') },
    { label: 'Delete forever', icon: Trash2, danger: true, onClick: () => { if (window.confirm(`Delete “${f.title}” forever? This can't be undone.`)) act('deleteOfficeFile', { id: f.id }, 'Deleted forever'); } },
  ] : [
    { label: 'Open', icon: ExternalLink, onClick: () => navigate(`${K.path}/${f.id}`) },
    { label: 'Open in new tab', icon: ExternalLink, onClick: () => window.open(`${window.location.pathname}#${K.path}/${f.id}`, '_blank') },
    { divider: true },
    { label: 'Rename', icon: Pencil, disabled: !(f.role === 'owner' || f.role === 'editor'), onClick: () => setRenaming({ ...f, value: f.title }) },
    { label: 'Make a copy', icon: Copy, onClick: async () => { const r = await copyOfficeFile(f.id); if (r?.error !== 'False') toast.error(r?.message || 'Could not copy'); else toast.success('Copy made'); load(); } },
    { label: 'Share', icon: Share2, onClick: () => setShare(f) },
    { label: f.is_starred ? 'Remove star' : 'Add star', icon: Star, onClick: () => act('starOfficeFile', { id: f.id, starred: !f.is_starred }) },
    { divider: true },
    ...(kind === 'sheet'
      ? [{ label: 'Download as Excel (.xlsx)', icon: Download, onClick: () => download(f, 'xlsx') }, { label: 'Download as CSV', icon: Download, onClick: () => download(f, 'csv') }]
      : [{ label: 'Download as Word (.docx)', icon: Download, onClick: () => download(f, 'docx') }, { label: 'Download as web page (.html)', icon: Download, onClick: () => download(f, 'html') }, { label: 'Download as text (.txt)', icon: Download, onClick: () => download(f, 'txt') }]),
    { divider: true },
    f.role !== 'owner' && f.visibility === 'everyone' ? null : f.role === 'owner'
      ? { label: 'Move to trash', icon: Trash2, danger: true, onClick: () => act('trashOfficeFile', { id: f.id, trashed: true }, 'Moved to trash') }
      : { label: 'Remove from my files', icon: Trash2, danger: true, onClick: () => act('trashOfficeFile', { id: f.id, trashed: true }, 'Removed') },
  ]);

  const list = files || [];
  return (
    <div className="h-full min-h-0 overflow-y-auto custom-scrollbar">
      {/* New */}
      <section className="bg-slate-50 dark:bg-[#1f2226] border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-6xl mx-auto px-4 sm:px-8 py-3 sm:py-5">
          <div className="flex items-center gap-3 mb-3">
            {/* phones: the top bar already says Docs / Sheets */}
            <span className={cx('hidden sm:flex w-9 h-9 rounded-lg items-center justify-center text-white', K.bg)}><K.icon size={20} /></span>
            <h1 className="hidden sm:block text-[24px] font-black text-slate-900 dark:text-white flex-1">{K.label}</h1>
            <p className="sm:hidden flex-1 text-[14px] font-bold text-slate-700 dark:text-slate-300">Start a new {K.noun}</p>
            <input ref={inputRef} type="file" accept={K.accept} className="hidden" onChange={(e) => importFile(e.target.files?.[0])} />
            <Btn onClick={() => inputRef.current?.click()} disabled={busy}><Upload size={16} /> <span className="hidden sm:inline">Open a file from your computer</span><span className="sm:hidden">Upload</span></Btn>
          </div>
          <p className="hidden sm:block text-[14px] font-bold text-slate-700 dark:text-slate-300 mb-2">Start a new {K.noun}</p>
          <div className="-mx-4 px-4 sm:mx-0 sm:px-0 flex gap-3 sm:gap-4 overflow-x-auto no-scrollbar pb-1">
            {[{ name: `Blank ${K.noun}`, blank: true }, ...templates].map((t) => (
              <button key={t.name} type="button" disabled={busy} onClick={() => create(t.blank ? '' : t.name, t.content)}
                className="shrink-0 w-[96px] sm:w-[140px] text-left group cursor-pointer disabled:opacity-50">
                <span className="block h-[124px] sm:h-[180px] rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c] group-hover:border-[#2563c9] overflow-hidden relative">
                  {t.blank ? <span className="absolute inset-0 flex items-center justify-center"><Plus size={36} className={K.color} /></span> : (t.preview || <TemplatePreview kind={kind} />)}
                </span>
                <span className="block mt-1.5 text-[13px] sm:text-[14px] font-bold text-slate-900 dark:text-white truncate">{t.name}</span>
                {t.description && <span className="hidden sm:block text-[12px] text-slate-500 truncate">{t.description}</span>}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Files */}
      <section className="max-w-6xl mx-auto px-4 sm:px-8 py-4">
        <div className="flex flex-wrap items-center gap-2 mb-3">
          <div className="flex gap-1 overflow-x-auto no-scrollbar w-full sm:w-auto" role="tablist">
            {FILTERS.map(([k, l]) => (
              <button key={k} type="button" role="tab" aria-selected={filter === k} onClick={() => setFilter(k)}
                className={cx('shrink-0 h-8 px-3 rounded-full text-[14px] cursor-pointer border', filter === k ? 'bg-[#2563c9] border-[#2563c9] text-white font-bold' : 'border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/5')}>
                {l}
              </button>
            ))}
          </div>
          <div className="hidden sm:block flex-1" />
          <div className="relative flex-1 sm:flex-none sm:w-64">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${K.label.toLowerCase()}`} aria-label="Search files"
              className="w-full h-9 pl-9 pr-3 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c] text-[14px] focus:outline-none focus:border-[#2563c9]" />
          </div>
          <div className="flex rounded-lg border border-slate-300 dark:border-slate-600 overflow-hidden">
            <button type="button" onClick={() => setViewMode('list')} aria-label="List view" className={cx('w-9 h-9 flex items-center justify-center cursor-pointer', view === 'list' ? 'bg-slate-100 dark:bg-white/10' : '')}><ListIcon size={16} /></button>
            <button type="button" onClick={() => setViewMode('grid')} aria-label="Grid view" className={cx('w-9 h-9 flex items-center justify-center cursor-pointer', view === 'grid' ? 'bg-slate-100 dark:bg-white/10' : '')}><LayoutGrid size={16} /></button>
          </div>
        </div>

        {files === null && <p className="py-10 text-center text-slate-500 flex items-center justify-center gap-2"><Loader2 size={18} className="animate-spin" /> Loading…</p>}
        {files && !list.length && (
          <div className="py-14 text-center">
            <K.icon size={40} className={cx('mx-auto', K.color)} />
            <p className="mt-3 text-[16px] font-black">{filter === 'trash' ? 'Trash is empty' : q ? 'No files match your search' : filter === 'shared' ? 'Nothing has been shared with you yet' : filter === 'starred' ? 'No starred files' : `No ${K.label.toLowerCase()} yet`}</p>
            {filter === 'recent' && !q && <p className="text-[14px] text-slate-500 mt-1">Start one above, or open an existing file from your computer.</p>}
            {filter === 'trash' && <p className="text-[14px] text-slate-500 mt-1">Files you move to the trash stay here until you delete them forever.</p>}
          </div>
        )}

        {view === 'list' && list.length > 0 && (
          <div role="table" className="text-[14px]">
            <div role="row" className="hidden sm:grid grid-cols-[1fr_160px_150px_40px] gap-3 px-3 py-2 text-[12px] font-bold text-slate-500 border-b border-slate-200 dark:border-slate-700">
              <span>Name</span><span>Owner</span><span>Last modified</span><span />
            </div>
            {list.map((f) => (
              <div key={f.id} role="row" onDoubleClick={() => filter !== 'trash' && navigate(`${K.path}/${f.id}`)}
                className="relative grid grid-cols-[1fr_40px] sm:grid-cols-[1fr_160px_150px_40px] gap-3 items-center px-3 py-2 rounded-lg hover:bg-slate-50 dark:hover:bg-white/[0.04] border-b border-slate-100 dark:border-slate-800">
                <button type="button" onClick={() => filter !== 'trash' && navigate(`${K.path}/${f.id}`)} className="flex items-center gap-3 min-w-0 text-left cursor-pointer">
                  <K.icon size={20} className={cx('shrink-0', K.color)} />
                  <span className="min-w-0">
                    <span className="flex items-center gap-1.5"><span className="font-bold truncate text-slate-900 dark:text-white">{f.title}</span>
                      <VisibilityBadge visibility={f.visibility} />
                      {f.is_starred && <Star size={13} className="fill-amber-400 text-amber-400 shrink-0" aria-label="starred" />}</span>
                    <span className="sm:hidden block text-[12px] text-slate-500 truncate">{Number(f.owner_id) === myId() ? 'me' : f.owner_name} · {listTime(f.date_updated)}</span>
                  </span>
                </button>
                <span className="hidden sm:block truncate text-slate-600 dark:text-slate-400">{Number(f.owner_id) === myId() ? 'me' : f.owner_name}</span>
                <span className="hidden sm:block truncate text-slate-600 dark:text-slate-400" title={f.updated_by_name ? `by ${f.updated_by_name}` : ''}>{listTime(f.date_updated)}{f.updated_by_name && Number(f.owner_id) !== myId() ? '' : ''}</span>
                <span className="relative">
                  <button type="button" className={iconBtn} onClick={() => setMenu(menu === f.id ? null : f.id)} aria-label={`More actions for ${f.title}`}><MoreVertical size={16} /></button>
                  {menu === f.id && <Menu items={fileMenu(f)} onClose={() => setMenu(null)} className="right-0 top-9" />}
                </span>
              </div>
            ))}
          </div>
        )}

        {view === 'grid' && list.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
            {list.map((f) => (
              <div key={f.id} className="relative rounded-lg border border-slate-200 dark:border-slate-700 hover:border-[#2563c9] overflow-hidden bg-white dark:bg-[#1f2226]">
                <button type="button" onClick={() => filter !== 'trash' && navigate(`${K.path}/${f.id}`)} className="block w-full text-left cursor-pointer">
                  <span className="block h-32 bg-slate-50 dark:bg-[#16151c] border-b border-slate-200 dark:border-slate-700"><TemplatePreview kind={kind} /></span>
                  <span className="flex items-center gap-2 px-3 pt-2"><K.icon size={16} className={cx('shrink-0', K.color)} /><span className="font-bold text-[14px] truncate flex-1">{f.title}</span><VisibilityBadge visibility={f.visibility} /></span>
                  <span className="block px-3 pb-2 text-[12px] text-slate-500 truncate">{listTime(f.date_updated)}</span>
                </button>
                <span className="absolute right-1 bottom-1">
                  <button type="button" className={iconBtn} onClick={() => setMenu(menu === f.id ? null : f.id)} aria-label={`More actions for ${f.title}`}><MoreVertical size={16} /></button>
                  {menu === f.id && <Menu items={fileMenu(f)} onClose={() => setMenu(null)} className="right-0 bottom-9" />}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {share && <ShareDialog file={share} onClose={() => { setShare(null); load(); }} />}
      {pending && <NewFileDialog kind={kind} initialTitle={pending.title} busy={busy} onClose={() => setPending(null)}
        onCreate={(opts) => create(opts.title, pending.content, { visibility: opts.visibility, user_ids: opts.user_ids })} />}
      {renaming && (
        <Modal title="Rename" onClose={() => setRenaming(null)}
          footer={<><Btn onClick={() => setRenaming(null)}>Cancel</Btn><Btn primary onClick={async () => { await act('renameOfficeFile', { id: renaming.id, title: renaming.value }); setRenaming(null); }}>OK</Btn></>}>
          <input autoFocus value={renaming.value} onChange={(e) => setRenaming({ ...renaming, value: e.target.value })}
            onKeyDown={async (e) => { if (e.key === 'Enter') { await act('renameOfficeFile', { id: renaming.id, title: renaming.value }); setRenaming(null); } }}
            className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c] text-[15px] focus:outline-none focus:border-[#2563c9]" />
        </Modal>
      )}
    </div>
  );
}

function TemplatePreview({ kind }) {
  if (kind === 'sheet') {
    return (
      <span className="absolute inset-0 grid grid-cols-4 grid-rows-[repeat(10,1fr)] opacity-70">
        {Array.from({ length: 40 }).map((_, i) => <span key={i} className={cx('border-r border-b border-slate-200 dark:border-slate-700', i < 4 && 'bg-ok-600/15')} />)}
      </span>
    );
  }
  return (
    <span className="absolute inset-0 p-4 flex flex-col gap-1.5 opacity-70">
      <span className="h-2 w-2/3 rounded bg-slate-300 dark:bg-slate-600" />
      {Array.from({ length: 9 }).map((_, i) => <span key={i} className="h-1.5 rounded bg-slate-200 dark:bg-slate-700" style={{ width: `${70 + ((i * 37) % 30)}%` }} />)}
    </span>
  );
}

export const useDebounced = (fn, ms) => {
  const ref = useRef(fn); ref.current = fn;
  return useMemo(() => {
    let t;
    const d = (...a) => { clearTimeout(t); t = setTimeout(() => ref.current(...a), ms); };
    d.cancel = () => clearTimeout(t);
    return d;
  }, [ms]);
};
