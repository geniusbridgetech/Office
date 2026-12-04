import { api } from '../Screen/Office/officeCommon';

/**
 * GBT Cloud Voice (the company phone) from inside GBT Office.
 * The Office server hands this browser a short phone sign-in; after that the browser talks to the Cloud Voice
 * server itself: voice('getCalls', { page: 1 }). When the sign-in runs out, a new one is fetched once and the
 * request is sent again.
 */
let session = null;   // { api_url, entry_key, id, token }
let pending = null;

/** True when this Office server is linked to a Cloud Voice server (kept fresh by AuthLayout). */
export const cloudVoiceReady = () => { try { return localStorage.getItem('cloudVoiceReady') === '1'; } catch { return false; } };

/** True when an Admin switched Cloud Voice on for me (kept fresh by AuthLayout). */
export const hasCloudVoice = () => {
  try {
    if (!cloudVoiceReady()) return false;
    const saved = localStorage.getItem('cloudVoice');
    if (saved === '1' || saved === '0') return saved === '1';
    return Number(JSON.parse(localStorage.getItem('userdata') || '{}')?.cloud_voice) === 1;
  } catch { return false; }
};

const open = (fresh) => {
  if (session && !fresh) return Promise.resolve({ ok: true, s: session });
  if (pending) return pending;
  pending = api('getCloudVoiceSession', {})
    .then((r) => {
      if (r?.error !== 'False' || !r.data?.token) { session = null; return { ok: false, message: r?.message || 'Could not open the phone' }; }
      session = r.data;
      return { ok: true, s: session };
    })
    .catch(() => ({ ok: false, message: "Can't reach the server. Check your internet and try again." }))
    .finally(() => { pending = null; });
  return pending;
};

/** Forget the phone sign-in (sign out, or Cloud Voice switched off). */
export const closeVoiceSession = () => { session = null; };

const send = async (s, name, data, keepalive) => {
  const res = await fetch(`${s.api_url}/${String(name).replace(/^\//, '')}`, {
    method: 'POST',
    headers: { token: s.token, id: String(s.id), EntryKey: s.entry_key, 'Content-Type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ data }),
    keepalive,
  });
  return res.json();
};

export const voice = async (name, data = {}, { keepalive = false } = {}) => {
  try {
    let o = await open(false);
    if (!o.ok) return { error: 'True', message: o.message };
    let json = await send(o.s, name, data, keepalive);
    if (json && (json.logout === 1 || json.logout === '1')) {
      o = await open(true);
      if (!o.ok) return { error: 'True', message: o.message };
      json = await send(o.s, name, data, keepalive);
    }
    return json;
  } catch {
    return { error: 'True', message: "Can't reach the phone server. Check your internet and try again." };
  }
};

/** A file from the phone server (a call recording): resolves a Blob, or { error } with a message. */
export const voiceBlob = async (name, data = {}) => {
  try {
    let o = await open(false);
    if (!o.ok) return { error: o.message };
    const get = (sess) => fetch(`${sess.api_url}/${name}`, {
      method: 'POST',
      headers: { token: sess.token, id: String(sess.id), EntryKey: sess.entry_key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ data }),
    });
    let res = await get(o.s);
    if ((res.headers.get('content-type') || '').includes('json')) {
      const json = await res.json();
      if (!(json && (json.logout === 1 || json.logout === '1'))) return { error: json?.message || 'Could not open the recording' };
      o = await open(true);
      if (!o.ok) return { error: o.message };
      res = await get(o.s);
      if ((res.headers.get('content-type') || '').includes('json')) return { error: (await res.json())?.message || 'Could not open the recording' };
    }
    return await res.blob();
  } catch {
    return { error: "Can't reach the phone server. Check your internet and try again." };
  }
};
