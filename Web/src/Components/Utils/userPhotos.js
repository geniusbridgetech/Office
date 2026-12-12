import { useEffect, useSyncExternalStore } from 'react';
import Backend from '../Backend/Backend';

/**
 * Profile photos for everyone. A person uploads their picture on the Profile page; it is saved on the server
 * (saveMyPhoto) and every open app loads the whole set once (getUserPhotos) and again when someone changes theirs.
 * Before this the picture lived only in the uploader's own browser, so nobody else ever saw it.
 *
 *   useUserPhoto(userId, name)   the picture for a person, or '' (looked up by id; by name only when exactly one
 *                                person with a photo has that name)
 */
let state = { byId: {}, byName: {} };
let loaded = false;
let loading = null;
let failedAt = 0;
const subs = new Set();
const emit = () => subs.forEach((f) => f());
const subscribe = (f) => { subs.add(f); return () => subs.delete(f); };
const key = (s) => String(s || '').trim().toLowerCase();

let backend = null;
const call = async (endpoint, data = {}) => {
  if (!backend) backend = new Backend().init();
  return (await backend).call(endpoint, data);
};
const myId = () => parseInt(localStorage.getItem('id') || '0', 10);

/** A small square-ish JPEG (about 15 KB) of a picture, for sending to the server. */
const shrink = (dataUrl, max = 192) => new Promise((resolve) => {
  const img = new Image();
  img.onload = () => {
    const k = Math.min(1, max / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.width * k));
    c.height = Math.max(1, Math.round(img.height * k));
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    resolve(c.toDataURL('image/jpeg', 0.85));
  };
  img.onerror = () => resolve('');
  img.src = dataUrl;
});

/** Save your own picture for everyone to see; '' removes it. Returns true when the server took it. */
export const saveMyPhoto = async (dataUrl) => {
  try {
    // a GIF is sent as it is, so it keeps moving (shrinking it on a canvas would keep only its first frame)
    const photo = !dataUrl ? '' : (/^data:image\/gif;/.test(dataUrl) ? dataUrl : await shrink(dataUrl));
    if (dataUrl && !photo) return false;
    const r = await call('saveMyPhoto', { photo });
    if (r?.error !== 'False') return false;
    const me = myId();
    const byId = { ...state.byId };
    if (photo) byId[me] = photo; else delete byId[me];
    state = { ...state, byId };
    emit();
    return true;
  } catch (e) { return false; }
};

export const loadUserPhotos = (force = false) => {
  if (loading) return loading;
  if (loaded && !force) return Promise.resolve();
  if (!localStorage.getItem('id')) return Promise.resolve();
  if (!force && Date.now() - failedAt < 60000) return Promise.resolve();   // the server said no: ask again in a minute, not on every avatar
  loading = call('getUserPhotos', {}).then(async (r) => {
    if (r?.error !== 'False') { failedAt = Date.now(); return; }
    failedAt = 0;
    loaded = true;
    const byId = r.data?.photos || {};
    // a name finds a photo only when one person alone has that name
    const seen = {};
    (r.data?.people || []).forEach((p) => [p.name, p.username].forEach((n) => { const k = key(n); if (k) (seen[k] = seen[k] || new Set()).add(p.id); }));
    const byName = {};
    Object.entries(seen).forEach(([k, ids]) => { if (ids.size === 1) byName[k] = byId[[...ids][0]]; });
    state = { byId, byName };
    emit();
    // your own picture: a new device gets it from the server; a picture uploaded before photos were shared
    // (so it exists only in this browser) is sent up once
    const me = myId();
    const local = localStorage.getItem('userAvatar') || '';
    if (byId[me] && !local && !localStorage.getItem('userAvatarPreset')) {
      localStorage.setItem('userAvatar', byId[me]);
      window.dispatchEvent(new Event('user_avatar_updated'));
    } else if (!byId[me] && local) {
      await saveMyPhoto(local);
    }
  }).catch(() => { failedAt = Date.now(); }).finally(() => { loading = null; });
  return loading;
};

/** Call once where the socket is known: loads the photos, and loads them again when someone changes theirs. */
export function useUserPhotoSync(socket) {
  useEffect(() => {
    loadUserPhotos();
    if (!socket) return undefined;
    let t = null;
    const changed = () => { clearTimeout(t); t = setTimeout(() => loadUserPhotos(true), 800); };
    socket.on('user_photo_changed', changed);
    return () => { clearTimeout(t); socket.off('user_photo_changed', changed); };
  }, [socket]);
}

export function useUserPhoto(userId, name) {
  const s = useSyncExternalStore(subscribe, () => state);
  useEffect(() => { loadUserPhotos(); }, []);
  return (userId && s.byId[userId]) || (name && s.byName[key(name)]) || '';
}
