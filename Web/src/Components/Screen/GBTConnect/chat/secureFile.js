import { useEffect, useState } from 'react';
import { openBytes } from '../../../Utils/e2e';

// Files of encrypted chats are stored on the server locked (".enc"). They are fetched and opened on this device, and
// shown from memory. Files of other chats (and older files) are shown straight from the server, as before.
export const fileUrl = (u) => (!u ? '' : /^https?:|^data:|^blob:/.test(u) ? u : `${window.API_BASE_URL || ''}${u}`);
export const isLockedFile = (u) => /\.enc$/i.test(String(u || ''));

const TYPES = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', heic: 'image/heic',
  mp3: 'audio/mpeg', m4a: 'audio/mp4', ogg: 'audio/ogg', oga: 'audio/ogg', webm: 'audio/webm', wav: 'audio/wav', aac: 'audio/aac',
  mp4: 'video/mp4', mov: 'video/quicktime', m4v: 'video/mp4',
  pdf: 'application/pdf', txt: 'text/plain', csv: 'text/csv',
};
const typeOf = (name) => TYPES[String(name || '').split('.').pop().toLowerCase()] || 'application/octet-stream';

const opened = new Map(); // server address → Promise of the address to show (kept for as long as the app is open)

/** The address to show or download a message's file from (a locked file is fetched and opened first). */
export const attachmentUrl = (m) => {
  const src = m?.attachment_url;
  if (!isLockedFile(src)) return Promise.resolve(fileUrl(src));
  if (!opened.has(src)) {
    const p = (async () => {
      const res = await fetch(fileUrl(src));
      if (!res.ok) throw new Error('The file could not be loaded');
      const plain = await openBytes(m.conversation_id, await res.arrayBuffer());
      return URL.createObjectURL(new Blob([plain], { type: typeOf(m.attachment_name) }));
    })();
    opened.set(src, p);
    p.catch(() => opened.delete(src)); // try again later (the chat's key may not be here yet)
  }
  return opened.get(src);
};

/**
 * For a message bubble: { url, locked, loading, failed, load }.
 *  url     ready to show ('' while a locked file is not opened yet)
 *  load()  open it now and return the address (photos and voice messages open by themselves: `auto`)
 */
export function useAttachment(m, auto = true) {
  const src = m?.attachment_url;
  const locked = isLockedFile(src);
  const [state, setState] = useState({ url: locked ? '' : fileUrl(src), loading: false, failed: false });
  const load = async () => {
    if (!locked) return fileUrl(src);
    setState((s) => ({ ...s, loading: true, failed: false }));
    try {
      const url = await attachmentUrl(m);
      setState({ url, loading: false, failed: false });
      return url;
    } catch (e) {
      setState({ url: '', loading: false, failed: true });
      return '';
    }
  };
  useEffect(() => {
    if (!locked) { setState({ url: fileUrl(src), loading: false, failed: false }); return; }
    setState({ url: '', loading: false, failed: false });
    if (auto) load();
  }, [src, m?.e2e]); // eslint-disable-line react-hooks/exhaustive-deps
  return { ...state, locked, load };
}

/** Save a message's file with its own name. */
export const saveAttachment = async (m) => {
  const url = await attachmentUrl(m);
  const a = document.createElement('a');
  a.href = url;
  a.download = m.attachment_name || 'file';
  a.target = '_blank';
  a.rel = 'noreferrer';
  document.body.appendChild(a);
  a.click();
  a.remove();
};
