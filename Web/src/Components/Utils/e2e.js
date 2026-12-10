// End-to-end encryption for chat (like WhatsApp): messages are locked on this device and only the members of the
// chat can open them. The server stores and passes on locked text it cannot read.
//
//  - Each person has a key pair (ECDH P-256). The private key stays on their devices; the server keeps a copy that is
//    locked with the person's backup code, which the server never sees. A new device opens that copy with the code.
//  - Each chat has its own key (AES-256-GCM). It is locked once for every member with that member's public key.
//  - A message is "e2e1:" + base64(iv + ciphertext), tied to its chat (it cannot be opened as part of another chat).
//
// Everything else in the app works with plain text: messages are opened as they arrive from the server and locked just
// before they are sent.
export const PREFIX = 'e2e1:';
export const isSealed = (t) => typeof t === 'string' && t.startsWith(PREFIX);
export const LOCKED_TEXT = 'Encrypted message. Waiting for this chat’s key.';

const te = new TextEncoder();
const td = new TextDecoder();
const subtle = () => (typeof crypto !== 'undefined' ? crypto.subtle : null);
export const supported = () => !!subtle() && typeof indexedDB !== 'undefined';

const b64 = (buf) => {
  const b = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
  return btoa(s);
};
const unb64 = (s) => Uint8Array.from(atob(String(s)), (c) => c.charCodeAt(0));
const rand = (n) => crypto.getRandomValues(new Uint8Array(n));
const ECDH = { name: 'ECDH', namedCurve: 'P-256' };

// ---- this device's copy of the private key ----
const idb = () => new Promise((resolve, reject) => {
  const r = indexedDB.open('gbt-e2e', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('keys');
  r.onsuccess = () => resolve(r.result);
  r.onerror = () => reject(r.error);
});
const idbDo = async (mode, fn) => {
  const db = await idb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('keys', mode);
      const req = fn(tx.objectStore('keys'));
      tx.oncomplete = () => resolve(req && req.result);
      tx.onerror = () => reject(tx.error);
    });
  } finally { db.close(); }
};
const localGet = (userId) => idbDo('readonly', (s) => s.get(`u${userId}`)).catch(() => null);
const localSet = (userId, rec) => idbDo('readwrite', (s) => s.put(rec, `u${userId}`));

// ---- the backup code ----
const CODE_ABC = '23456789ABCDEFGHJKMNPQRSTVWXYZ'; // no 0/O, 1/I/L, U: easy to read and type
const makeCode = () => {
  // unbiased: a byte is used only when it falls inside a whole number of alphabets
  const out = [];
  while (out.length < 20) rand(40).forEach((b) => { if (b < 240 && out.length < 20) out.push(CODE_ABC[b % 30]); });
  return out.join('').replace(/(.{5})(?=.)/g, '$1-');
};
const cleanCode = (code) => String(code || '').toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1').replace(/[^A-Z0-9]/g, '');
const codeKey = async (code, salt, rounds) => {
  const base = await subtle().importKey('raw', te.encode(cleanCode(code)), 'PBKDF2', false, ['deriveKey']);
  return subtle().deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: rounds }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
};
const lockPrivate = async (jwk, code) => {
  const salt = rand(16);
  const iv = rand(12);
  const n = 250000;
  const ct = await subtle().encrypt({ name: 'AES-GCM', iv }, await codeKey(code, salt, n), te.encode(JSON.stringify(jwk)));
  return JSON.stringify({ v: 1, n, s: b64(salt), i: b64(iv), c: b64(ct) });
};
const openPrivate = async (wrapped, code) => {
  const w = JSON.parse(wrapped);
  const pt = await subtle().decrypt({ name: 'AES-GCM', iv: unb64(w.i) }, await codeKey(code, unb64(w.s), Number(w.n) || 250000), unb64(w.c));
  return JSON.parse(td.decode(pt));
};

// ---- locking a chat's key for one member ----
const sharedKey = async (priv, pub, salt) => {
  const bits = await subtle().deriveBits({ name: 'ECDH', public: pub }, priv, 256);
  const hk = await subtle().importKey('raw', bits, 'HKDF', false, ['deriveKey']);
  return subtle().deriveKey({ name: 'HKDF', hash: 'SHA-256', salt, info: te.encode('gbt-e2e-chat-key') }, hk, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
};
// `tag` says what the key is for (a chat, a file, the company key): a lock made for one thing does not open as another
const wrapTag = async (rawKey, publicJwk, tag) => {
  const pub = await subtle().importKey('jwk', typeof publicJwk === 'string' ? JSON.parse(publicJwk) : publicJwk, ECDH, false, []);
  const eph = await subtle().generateKey(ECDH, true, ['deriveBits']);
  const ephRaw = new Uint8Array(await subtle().exportKey('raw', eph.publicKey));
  const iv = rand(12);
  const ct = await subtle().encrypt({ name: 'AES-GCM', iv, additionalData: te.encode(tag) }, await sharedKey(eph.privateKey, pub, ephRaw), rawKey);
  return `1.${b64(ephRaw)}.${b64(iv)}.${b64(ct)}`;
};
const unwrapTag = async (wrapped, priv, tag) => {
  const [v, e, i, c] = String(wrapped).split('.');
  if (v !== '1') throw new Error('unknown key format');
  const ephRaw = unb64(e);
  const pub = await subtle().importKey('raw', ephRaw, ECDH, false, []);
  return subtle().decrypt({ name: 'AES-GCM', iv: unb64(i), additionalData: te.encode(tag) }, await sharedKey(priv, pub, ephRaw), unb64(c));
};
const wrapFor = (rawKey, publicJwk, convId) => wrapTag(rawKey, publicJwk, `chat-key:${convId}`);
const unwrap = async (wrapped, priv, convId) => subtle().importKey('raw', await unwrapTag(wrapped, priv, `chat-key:${convId}`), 'AES-GCM', true, ['encrypt', 'decrypt']);

// ---- state ----
// status: 'off' (not started / not for this person) · 'unsupported' · 'ready' · 'locked' (this device needs the backup code)
const st = { status: 'off', userId: 0, keyId: '', priv: null, jwk: null, serverKey: null, code: null, staff: true, hasSafe: false };
const co = { keyId: '', pub: null, priv: null, wrapped: '', data: null, dataWrapped: '' }; // the company's key pair: pub for everyone, priv for staff who hold it
let api = null;                  // (endpoint, data) => Promise
const chats = new Map();         // conversation id → { on, wrapped, need, ready, members }
const keys = new Map();          // conversation id → { wrapped, key }   (opened chat keys)
let users = {};                  // user id → { key_id, public_key }
let loaded = false;
const changed = () => { try { window.dispatchEvent(new Event('gbt_e2e')); } catch { /* no window */ } };
const unsavedFlag = () => `gbt_e2e_unsaved_${st.userId}`;

export const e2eStatus = () => ({
  status: st.status,
  code: st.code,
  ask: st.status === 'locked' ? { code: ask.code, state: ask.state } : null,   // this device waits for my other device
  requests: st.status === 'ready' ? requests : [],                              // my other devices that wait for this one
  unsaved: st.status === 'ready' && (() => { try { return localStorage.getItem(unsavedFlag()) === '1'; } catch { return false; } })(),
});
/** Is this chat encrypted? */
export const isSecure = (convId) => !!chats.get(Number(convId))?.on;

const usePrivate = async (jwk, keyId) => {
  st.priv = await subtle().importKey('jwk', jwk, ECDH, false, ['deriveBits']);
  st.jwk = jwk;
  st.keyId = keyId;
  st.status = 'ready';
};

const createIdentity = async (replace) => {
  const pair = await subtle().generateKey(ECDH, true, ['deriveBits']);
  const jwk = await subtle().exportKey('jwk', pair.privateKey);
  const pub = await subtle().exportKey('jwk', pair.publicKey);
  const keyId = b64(rand(15)).replace(/\+/g, '-').replace(/\//g, '_');
  const code = makeCode();
  const res = await api('setE2EKey', { key_id: keyId, public_key: JSON.stringify({ kty: pub.kty, crv: pub.crv, x: pub.x, y: pub.y }), private_wrapped: await lockPrivate(jwk, code), replace: replace ? 1 : 0 });
  if (res?.error !== 'False') {
    // another of my devices made the key first: this one needs the backup code
    if (res?.data?.key) { st.serverKey = res.data.key; st.status = 'locked'; return; }
    throw new Error(res?.message || 'Could not set up secure chat');
  }
  await localSet(st.userId, { keyId, jwk });
  await usePrivate(jwk, keyId);
  st.serverKey = { key_id: keyId, public_key: JSON.stringify({ kty: pub.kty, crv: pub.crv, x: pub.x, y: pub.y }), private_wrapped: '' };
  st.hasSafe = false;
  await saveSafe();   // nobody has to keep a backup code: the key safe opens it on a new device
};

// ---- the key safe: the server keeps a spare copy of my key (locked with the server's own key), so a new phone or
// computer where I sign in opens my encrypted chats by itself: no backup code, no "allow it" on another device ----
const saveSafe = async () => {
  if (st.status !== 'ready' || !st.jwk || st.hasSafe || !api) return;
  try {
    const res = await api('saveE2ESafe', { key_id: st.keyId, jwk: JSON.stringify(st.jwk) });
    if (res?.error === 'False') st.hasSafe = true;
  } catch { /* the next start tries again */ }
};
const trySafe = async () => {
  if (!api || !st.serverKey) return false;
  try {
    const res = await api('getE2ESafe', {});
    const d = res?.error === 'False' ? res.data : null;
    if (!d?.jwk || d.key_id !== st.serverKey.key_id) return false;
    const jwk = JSON.parse(d.jwk);
    const pub = JSON.parse(st.serverKey.public_key || 'null');
    if (!pub || jwk.x !== pub.x || jwk.y !== pub.y || !jwk.d) return false;   // must be the half of my public key
    await localSet(st.userId, { keyId: d.key_id, jwk });
    await usePrivate(jwk, d.key_id);
    st.hasSafe = true;
    return true;
  } catch { return false; }
};
// no spare copy and no other device of mine answered: start again with a new key (the other members' apps hand
// the chats' keys over again for it, so the chats open again)
let resetTimer = null;
const resetIfStillLocked = () => {
  clearTimeout(resetTimer);
  resetTimer = setTimeout(async () => {
    if (st.status !== 'locked') return;
    if (await trySafe()) { stopAsk(); ask.state = ''; ask.code = ''; await refreshE2E(); changed(); return; }
    try { await resetE2E(); } catch { /* tries again on the next start */ } finally { changed(); }
  }, 45000);
};

// ---- a new phone or computer gets the key from one of my devices that has it (no backup code to type) ----
// The new device makes a one-time key pair and asks. A device that has my key shows the request with a 6-digit code;
// the same code is on the new device. When I approve, my private key is locked for the one-time key and passed on.
// The code is made from the one-time key, so a request that did not come from my new device shows another code.
const DEVICE_TAG = 'device-key';
const ask = { id: '', code: '', priv: null, state: '', timer: null };   // state: '' · 'waiting' · 'denied' · 'expired'
let requests = [];                                                       // [{ id, code, device, public_key }]
const pubCode = async (jwk) => {
  const h = new Uint8Array(await subtle().digest('SHA-256', te.encode(`gbt-device:${jwk.x}.${jwk.y}`)));
  const n = (((h[0] << 16) | (h[1] << 8) | h[2]) >>> 0) % 1000000;
  return String(n).padStart(6, '0').replace(/(\d{3})(\d{3})/, '$1 $2');
};
const deviceName = () => {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  const what = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android phone' : /Windows/.test(ua) ? 'Windows computer' : /Mac/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux computer' : 'Device';
  const app = typeof window !== 'undefined' && window.electronAPI ? 'desktop app' : /; wv\)|Capacitor/.test(ua) || (typeof window !== 'undefined' && window.Capacitor?.isNativePlatform?.()) ? 'phone app' : 'browser';
  return `${what} (${app})`;
};
const stopAsk = () => { if (ask.timer) clearInterval(ask.timer); ask.timer = null; };
/** This device has no key: ask my other devices (safe to call again: it starts a new request). */
export const askOtherDevice = async () => {
  if (st.status !== 'locked' || !api) return;
  stopAsk();
  try {
    const pair = await subtle().generateKey(ECDH, false, ['deriveBits']);
    const pub = await subtle().exportKey('jwk', pair.publicKey);
    const id = b64(rand(15)).replace(/\+/g, '-').replace(/\//g, '_');
    const res = await api('askE2EDevice', { id, public_key: JSON.stringify({ kty: pub.kty, crv: pub.crv, x: pub.x, y: pub.y }), device: deviceName() });
    if (res?.error !== 'False') { ask.state = ''; ask.code = ''; return; }
    ask.id = id; ask.priv = pair.privateKey; ask.code = await pubCode(pub); ask.state = 'waiting';
    ask.timer = setInterval(checkAsk, 5000);   // also when the live connection is down
  } catch { ask.state = ''; ask.code = ''; } finally { changed(); }
};
let checking = false;
const checkAsk = async () => {
  if (st.status !== 'locked' || ask.state !== 'waiting' || !ask.id) { stopAsk(); return; }
  if (checking) return;
  checking = true;
  try {
    const res = await api('getE2EDevice', { id: ask.id });
    const d = res?.error === 'False' ? res.data : null;
    if (!d || d.status === 'PENDING') return;
    stopAsk();
    if (d.status === 'APPROVED' && d.wrapped) {
      const jwk = JSON.parse(td.decode(await unwrapTag(d.wrapped, ask.priv, DEVICE_TAG)));
      // the key that arrived must be the one this account has now
      if (!st.serverKey || st.serverKey.key_id !== d.key_id) { const now = await api('getE2EState', {}); st.serverKey = now?.data?.key || st.serverKey; }
      const pub = st.serverKey?.public_key ? JSON.parse(st.serverKey.public_key) : null;
      if (!pub || st.serverKey.key_id !== d.key_id || pub.x !== jwk.x || pub.y !== jwk.y) { ask.state = 'expired'; return; }
      await localSet(st.userId, { keyId: d.key_id, jwk });
      await usePrivate(jwk, d.key_id);
      ask.state = ''; ask.code = ''; ask.priv = null; ask.id = '';
      await saveSafe();
      await refreshE2E();
    } else {
      ask.state = d.status === 'DENIED' ? 'denied' : 'expired';
      // no device answered in time: ask again quietly in a minute (another of my devices may be open by then)
      if (ask.state === 'expired') setTimeout(() => { if (st.status === 'locked' && ask.state === 'expired') askOtherDevice(); }, 60000);
    }
  } catch { /* the next check tries again */ } finally { checking = false; changed(); }
};
/** On a device that has the key: my other devices that wait for it. */
const loadRequests = async () => {
  if (st.status !== 'ready' || !api) { requests = []; return; }
  try {
    const res = await api('listE2EDevices', {});
    if (res?.error !== 'False') return;
    const out = [];
    for (const r of res.data.requests || []) {
      try { out.push({ id: r.id, device: r.device || 'Another device', public_key: r.public_key, code: await pubCode(JSON.parse(r.public_key)) }); } catch { /* a broken request is not shown */ }
    }
    requests = out;
  } catch { /* stays as it was */ } finally { changed(); }
  // My own new phone or computer (signed in with my password) gets the chat key at once: no popup, no code to compare.
  for (const r of [...requests]) {
    try { await answerDevice(r.id, true); } catch { /* the next live message tries again */ }
  }
};
/** The live message "a device asked / was answered": the asking device looks for its answer, the others list the requests. */
export const deviceEvent = () => (st.status === 'locked' ? checkAsk() : loadRequests());
/** Approve (hand my key to that device) or refuse a waiting device. Returns '' or an error text. */
export const answerDevice = async (id, approve) => {
  const r = requests.find((x) => x.id === id);
  if (!r || st.status !== 'ready' || !st.jwk) return 'This request is no longer waiting.';
  const data = { id, approve: approve ? 1 : 0 };
  if (approve) {
    data.key_id = st.keyId;
    data.wrapped = await wrapTag(te.encode(JSON.stringify(st.jwk)), r.public_key, DEVICE_TAG);
  }
  const res = await api('answerE2EDevice', data);
  requests = requests.filter((x) => x.id !== id);
  changed();
  return res?.error === 'False' ? '' : (res?.message || 'Could not save the answer.');
};
/**
 * The live message "keys changed". When it is about my own account (another of my devices started again with a new
 * key), this device checks whether its key is still the account's key: if not, it asks the other device for the new one.
 */
export const keysChanged = async (p) => {
  if (p && Number(p.user_id) === st.userId && api && (st.status === 'ready' || st.status === 'locked')) {
    try {
      const res = await api('getE2EState', {});
      const server = res?.error === 'False' ? res.data.key : null;
      if (server && server.key_id !== (st.status === 'ready' ? st.keyId : st.serverKey?.key_id)) {
        st.serverKey = server;
        if (st.status === 'ready') { st.status = 'locked'; st.priv = null; st.jwk = null; st.keyId = ''; st.code = null; keys.clear(); requests = []; }
        changed();
        if (await trySafe()) await refreshE2E();
        else { askOtherDevice(); resetIfStillLocked(); }
      }
    } catch { /* the next start checks again */ }
  }
  return refreshE2E();
};

let starting = null;
/** Start secure chat for the signed-in person (safe to call many times). `call` is (endpoint, data) => Promise. */
export const startE2E = (call, userId) => {
  api = call;
  const id = Number(userId) || 0;
  if (!id) return Promise.resolve();
  if (starting && st.userId === id) return starting;
  st.userId = id;
  starting = (async () => {
    try {
      if (!supported()) { st.status = 'unsupported'; return; }
      const res = await api('getE2EState', {});
      if (res?.error !== 'False' || !res.data?.allowed) { st.status = 'off'; return; }
      st.staff = res.data.staff !== false;
      st.hasSafe = !!res.data.has_safe;
      try { localStorage.removeItem(unsavedFlag()); } catch { /* no backup code to save any more */ }
      const server = res.data.key;
      const local = await localGet(id);
      st.serverKey = server;
      if (server && local && local.keyId === server.key_id) await usePrivate(local.jwk, local.keyId);
      else if (server) { st.status = 'locked'; await trySafe(); }   // a new device: the key safe opens it
      else { await createIdentity(false); if (st.status === 'locked') await trySafe(); }   // another of my devices was first
      if (st.status === 'ready') await saveSafe();          // fills the key safe the first time
      await refreshE2E();
      if (st.status === 'locked') { askOtherDevice(); resetIfStillLocked(); }   // no spare copy: my other device, else a new key
      else if (st.status === 'ready') loadRequests();
    } catch (e) {
      st.status = st.status === 'ready' ? 'ready' : 'off';
      starting = null;   // try again the next time
    } finally { changed(); }
  })();
  return starting;
};

let refreshing = null;
/** Load the chats' keys again (after someone handed over a key, a new member, a new chat …). */
export const refreshE2E = () => {
  if (!api || st.status === 'off' || st.status === 'unsupported') return Promise.resolve();
  if (refreshing) return refreshing;
  refreshing = (async () => {
    try {
      const res = await api('getE2EChatKeys', {});
      if (res?.error !== 'False') return;
      users = res.data.users || {};
      chats.clear();
      (res.data.chats || []).forEach((c) => chats.set(Number(c.id), c));
      loaded = true;
      if (st.status !== 'ready') return;
      for (const c of chats.values()) {
        if (!c.wrapped) { keys.delete(Number(c.id)); continue; }
        const have = keys.get(Number(c.id));
        if (have && have.wrapped === c.wrapped) continue;
        try { keys.set(Number(c.id), { wrapped: c.wrapped, key: await unwrap(c.wrapped, st.priv, c.id) }); } catch { keys.delete(Number(c.id)); }
      }
      // hand the key to members who have a key pair but not this chat's key yet (a new member, a new phone)
      for (const c of chats.values()) {
        const k = keys.get(Number(c.id));
        if (!k || !Array.isArray(c.need) || !c.need.length) continue;
        try {
          const raw = await subtle().exportKey('raw', k.key);
          const wraps = [];
          for (const uid of c.need) if (users[uid]) wraps.push({ user_id: uid, key_id: users[uid].key_id, wrapped: await wrapFor(raw, users[uid].public_key, c.id) });
          if (wraps.length) await api('saveE2EChatKeys', { conversation_id: c.id, wraps });
        } catch { /* the next refresh tries again */ }
      }
      await refreshCompany();
    } finally { refreshing = null; changed(); }
  })();
  return refreshing;
};

// ---- the company key (files that belong to the company: CVs …) ----
const COMPANY_TAG = 'company-key';
const DATA_TAG = 'company-data';
const refreshCompany = async () => {
  try {
    let res = await api('getE2ECompany', {});
    if (res?.error !== 'False') return;
    let d = res.data;
    if (!d.company && d.can_create && st.status === 'ready') {
      // the first Admin to open the new app makes the company's key pair
      const pair = await subtle().generateKey(ECDH, true, ['deriveBits']);
      const pub = await subtle().exportKey('jwk', pair.publicKey);
      const priv = await subtle().exportKey('jwk', pair.privateKey);
      const myPub = { kty: st.jwk.kty, crv: st.jwk.crv, x: st.jwk.x, y: st.jwk.y };
      const keyId = b64(rand(15)).replace(/\+/g, '-').replace(/\//g, '_');
      await api('setE2ECompany', { key_id: keyId, public_key: JSON.stringify({ kty: pub.kty, crv: pub.crv, x: pub.x, y: pub.y }), wrapped: await wrapTag(te.encode(JSON.stringify(priv)), myPub, COMPANY_TAG) });
      res = await api('getE2ECompany', {});
      if (res?.error !== 'False') return;
      d = res.data;
    }
    if (!d.company) { co.keyId = ''; co.pub = null; co.priv = null; co.wrapped = ''; co.data = null; co.dataWrapped = ''; return; }
    co.keyId = d.company.key_id;
    co.pub = d.company.public_key;
    if (d.mine && st.status === 'ready') {
      if (co.wrapped !== d.mine || !co.priv) {
        try {
          const jwk = JSON.parse(td.decode(await unwrapTag(d.mine, st.priv, COMPANY_TAG)));
          co.priv = await subtle().importKey('jwk', jwk, ECDH, false, ['deriveBits']);
          co.jwk = jwk;
          co.wrapped = d.mine;
        } catch { co.priv = null; co.wrapped = ''; }
      }
    } else { co.priv = null; co.wrapped = ''; }
    // the company's data key: it locks the private fields of records (notes, reasons, bank details). The app of the
    // first member of staff who holds the company key makes it; it is kept on the server locked with the company key.
    if (co.priv) {
      let dk = d.company.data_key || '';
      if (!dk) {
        const made = await api('setE2ECompanyData', { key_id: co.keyId, wrapped: await wrapTag(rand(32), co.pub, DATA_TAG) });
        dk = made?.data?.data_key || '';
      }
      if (dk && (dk !== co.dataWrapped || !co.data)) {
        try { co.data = await subtle().importKey('raw', await unwrapTag(dk, co.priv, DATA_TAG), 'AES-GCM', false, ['encrypt', 'decrypt']); co.dataWrapped = dk; } catch { co.data = null; co.dataWrapped = ''; }
      }
    } else { co.data = null; co.dataWrapped = ''; }
    // hand the company key to staff who have a key pair but not this key yet
    if (co.priv && co.jwk && Array.isArray(d.need) && d.need.length) {
      const wraps = [];
      for (const uid of d.need) if (d.users[uid]) wraps.push({ user_id: uid, key_id: d.users[uid].key_id, wrapped: await wrapTag(te.encode(JSON.stringify(co.jwk)), d.users[uid].public_key, COMPANY_TAG) });
      if (wraps.length) await api('saveE2ECompanyKeys', { wraps });
    }
  } catch { /* the next refresh tries again */ }
};
/** Can files be locked for the company on this device? (the company has a key) */
export const companyReady = async () => {
  if (st.status === 'off' || st.status === 'unsupported') return false;
  if (starting) await starting;
  if (!co.pub) await refreshE2E();
  return !!co.pub;
};

/**
 * Lock a file for the company (and for the people in `people`: [{ user_id, key_id, public_key }], e.g. the candidate
 * whose CV it is). `scope` names the kind of file ("cv"). Returns { bytes, wraps: [{ user_id, key_id, wrapped }] }
 * (user_id 0 = the company), or null when the company has no key yet.
 */
export const sealCompanyFile = async (scope, bytes, people = []) => {
  if (!(await companyReady())) return null;
  const key = await subtle().generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
  const raw = await subtle().exportKey('raw', key);
  const iv = rand(12);
  const ct = new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv, additionalData: te.encode(`file:${scope}`) }, key, bytes));
  const out = new Uint8Array(12 + ct.length);
  out.set(iv); out.set(ct, 12);
  const wraps = [{ user_id: 0, key_id: co.keyId, wrapped: await wrapTag(raw, co.pub, `file-key:${scope}`) }];
  for (const p of people) if (p && p.public_key) wraps.push({ user_id: p.user_id, key_id: p.key_id, wrapped: await wrapTag(raw, p.public_key, `file-key:${scope}`) });
  return { bytes: out, wraps };
};

/** The file's own key from its lock: `key` is { wrapped, via: 'me' | 'company' }. Throws when this device cannot. */
const fileKeyRaw = async (scope, key) => {
  if (starting) await starting;
  if (st.status === 'locked') throw new Error('Enter your backup code in Chat first to open encrypted files on this device.');
  if (st.status !== 'ready' || !key) throw new Error('This file is encrypted and its key has not reached this device yet.');
  if (key.via === 'company') {
    if (!co.priv) await refreshE2E();
    if (!co.priv) throw new Error('The company key has not reached this device yet. It arrives when a colleague who has it is online.');
    return unwrapTag(key.wrapped, co.priv, `file-key:${scope}`);
  }
  return unwrapTag(key.wrapped, st.priv, `file-key:${scope}`);
};
/** The contents of a locked company file (ArrayBuffer). */
export const openCompanyFile = async (scope, buf, key) => {
  const raw = await fileKeyRaw(scope, key);
  const k = await subtle().importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
  const all = new Uint8Array(buf);
  return subtle().decrypt({ name: 'AES-GCM', iv: all.slice(0, 12), additionalData: te.encode(`file:${scope}`) }, k, all.slice(12));
};
/** The file's key locked for one more person ({ user_id, key_id, public_key }), e.g. the candidate. */
export const rewrapFileKey = async (scope, key, person) => ({
  user_id: person.user_id, key_id: person.key_id, wrapped: await wrapTag(await fileKeyRaw(scope, key), person.public_key, `file-key:${scope}`),
});

// ---- private fields of records (notes, reasons, bank details) ----
// Locked with the company's data key before they are sent ("e2c1:…") and opened after they are loaded, in one place
// (Backend.js), so the screens work with plain text. Only staff hold the key. Old plain values keep working.
export const FIELD = 'e2c1:';
export const FIELD_LOCKED = 'Encrypted. Opening on this device… Reload in a moment.';
const FIELD_AAD = te.encode('company-data');
let dataTried = 0;
const dataKey = async () => {
  if (starting) await starting;
  if (!co.data && st.status === 'ready' && Date.now() - dataTried > 30000) { dataTried = Date.now(); await refreshE2E(); }
  return co.data;
};
/** A text ready to send: locked when this device holds the data key, as it is when not (or when it is empty). */
export const sealField = async (v) => {
  if (typeof v !== 'string' || !v.trim() || v.startsWith(FIELD)) return v;
  const k = await dataKey();
  if (!k) return v;
  const iv = rand(12);
  const ct = new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv, additionalData: FIELD_AAD }, k, te.encode(v)));
  const out = new Uint8Array(12 + ct.length);
  out.set(iv); out.set(ct, 12);
  return FIELD + b64(out);
};
const openField = async (v, k) => {
  if (!k) return FIELD_LOCKED;
  try {
    const all = unb64(v.slice(FIELD.length));
    return td.decode(await subtle().decrypt({ name: 'AES-GCM', iv: all.slice(0, 12), additionalData: FIELD_AAD }, k, all.slice(12)));
  } catch { return FIELD_LOCKED; }
};
/** Every locked field anywhere inside a server answer, opened in place. Returns the same value. */
export const openFields = async (value) => {
  const k = await dataKey();
  const walk = async (v) => {
    if (typeof v === 'string') return v.startsWith(FIELD) ? openField(v, k) : v;
    if (Array.isArray(v)) { for (let i = 0; i < v.length; i++) if (v[i] && (typeof v[i] === 'object' || typeof v[i] === 'string')) v[i] = await walk(v[i]); return v; }
    if (v && typeof v === 'object') { for (const key of Object.keys(v)) if (v[key] && (typeof v[key] === 'object' || typeof v[key] === 'string')) v[key] = await walk(v[key]); return v; }
    return v;
  };
  return walk(value);
};

// ---- files with a key of their own (Docs and Sheets) ----
/** Me, as someone a key can be locked for: { user_id, key_id, public_key }, or null when this device is not ready. */
export const mePerson = () => (st.status === 'ready' && st.jwk
  ? { user_id: st.userId, key_id: st.keyId, public_key: { kty: st.jwk.kty, crv: st.jwk.crv, x: st.jwk.x, y: st.jwk.y } }
  : null);
/** Waits for the start-up, then says whether this device can lock and unlock. */
export const e2eReady = async () => { if (starting) await starting; return st.status === 'ready'; };
export const newFileKey = () => rand(32);
/** A file's own key (raw bytes) from its lock { wrapped, via }. Throws with the reason when this device cannot. */
export const fileKeyBytes = (scope, key) => fileKeyRaw(scope, key);
/** A file's key locked for one person or the company: { user_id, key_id, wrapped }. */
export const wrapFileKey = async (scope, raw, person) => ({
  user_id: person.user_id, key_id: person.key_id, wrapped: await wrapTag(raw, person.public_key, `file-key:${scope}`),
});
/** Any value (it is turned into JSON) locked with a file's key: "e2e1:…". */
export const sealJson = async (scope, raw, value) => {
  const k = await subtle().importKey('raw', raw, 'AES-GCM', false, ['encrypt']);
  const iv = rand(12);
  const ct = new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv, additionalData: te.encode(`file:${scope}`) }, k, te.encode(JSON.stringify(value))));
  const out = new Uint8Array(12 + ct.length);
  out.set(iv); out.set(ct, 12);
  return PREFIX + b64(out);
};
export const openJson = async (scope, raw, text) => {
  const k = await subtle().importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
  const all = unb64(String(text).slice(PREFIX.length));
  return JSON.parse(td.decode(await subtle().decrypt({ name: 'AES-GCM', iv: all.slice(0, 12), additionalData: te.encode(`file:${scope}`) }, k, all.slice(12))));
};

/** This device: open my key with the backup code. Returns '' or an error text. */
export const unlockE2E = async (code) => {
  if (!st.serverKey?.private_wrapped) return 'Nothing to unlock.';
  let jwk;
  try { jwk = await openPrivate(st.serverKey.private_wrapped, code); } catch { return 'That code is not right. Check it and try again.'; }
  await localSet(st.userId, { keyId: st.serverKey.key_id, jwk });
  await usePrivate(jwk, st.serverKey.key_id);
  stopAsk(); ask.state = ''; ask.code = '';
  await saveSafe();
  await refreshE2E();
  return '';
};

/** Lost the code: a new key pair. The other members' apps hand the chats' keys over again when they are next online. */
export const resetE2E = async () => {
  keys.clear();
  await createIdentity(true);
  if (st.status === 'ready') { stopAsk(); ask.state = ''; ask.code = ''; }
  await refreshE2E();
};

/** A new backup code for the same key (the old code stops working). Returns the code. */
export const newBackupCode = async () => {
  if (st.status !== 'ready' || !st.jwk) return '';
  const code = makeCode();
  const res = await api('setE2EBackup', { key_id: st.keyId, private_wrapped: await lockPrivate(st.jwk, code) });
  if (res?.error !== 'False') throw new Error(res?.message || 'Could not make a new code');
  st.code = code;
  try { localStorage.setItem(unsavedFlag(), '1'); } catch { /* private mode */ }
  changed();
  return code;
};
export const backupSaved = () => {
  st.code = null;
  try { localStorage.removeItem(unsavedFlag()); } catch { /* private mode */ }
  changed();
};

// ---- messages ----
const aad = (convId) => te.encode(`chat:${Number(convId)}`);
const sealWith = async (key, convId, text) => {
  const iv = rand(12);
  const ct = new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv, additionalData: aad(convId) }, key, te.encode(String(text))));
  const out = new Uint8Array(12 + ct.length);
  out.set(iv); out.set(ct, 12);
  return PREFIX + b64(out);
};

/** Turn encryption on for a chat that is ready for it: make its key and lock it for every member with a key pair. */
const turnOn = async (c) => {
  const key = await subtle().generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
  const raw = await subtle().exportKey('raw', key);
  const wraps = [];
  for (const uid of c.members || []) if (users[uid]) wraps.push({ user_id: uid, key_id: users[uid].key_id, wrapped: await wrapFor(raw, users[uid].public_key, c.id) });
  const res = await api('saveE2EChatKeys', { conversation_id: c.id, create: 1, wraps });
  // (when another member's app was a moment faster, theirs is the chat's key: it arrives with the refresh)
  await refreshE2E();
  return res?.error === 'False';
};

/**
 * The key to lock with before sending to this chat: null when the chat is not encrypted (encryption is turned on
 * first when the chat is ready for it). Throws when the chat is encrypted and this device cannot lock yet.
 */
const keyToSend = async (convId) => {
  const id = Number(convId);
  if (st.status === 'off' || st.status === 'unsupported') {
    if (st.status === 'unsupported' && isSecure(id)) throw new Error('This chat is encrypted and this device cannot send encrypted messages.');
    return null;
  }
  if (!loaded) await refreshE2E();
  let c = chats.get(id);
  if (!c) { await refreshE2E(); c = chats.get(id); }       // a chat made a moment ago
  if (!c) return null;                                        // announcements: not encrypted
  if (!c.on && c.ready && st.status === 'ready') { try { await turnOn(c); } catch { /* stays as it was */ } c = chats.get(id) || c; }
  if (!c.on) return null;
  if (st.status !== 'ready') throw new Error('Enter your backup code first to send in this encrypted chat.');
  let k = keys.get(id);
  if (!k) { await refreshE2E(); k = keys.get(id); }
  if (!k) throw new Error('This chat’s key has not reached this device yet. It arrives when another member is online.');
  return k.key;
};

/** Text ready to send to this chat: locked when the chat is encrypted, the text itself when it is not. */
export const sealFor = async (convId, text) => {
  const plain = String(text ?? '');
  const key = await keyToSend(convId);
  if (!key || !plain) return plain;                           // (nothing to lock: an attachment without a caption)
  return sealWith(key, convId, plain);
};

/** Will what is sent to this chat be locked? */
export const willSeal = async (convId) => !!(await keyToSend(convId));

/**
 * A file ready to upload to this chat: { bytes, name } locked with the chat's key (the name too), or null when the
 * chat is not encrypted (the file is then uploaded as it is).
 */
export const sealFile = async (convId, bytes, name) => {
  const key = await keyToSend(convId);
  if (!key) return null;
  const iv = rand(12);
  const ct = new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv, additionalData: te.encode(`file:${Number(convId)}`) }, key, bytes));
  const out = new Uint8Array(12 + ct.length);
  out.set(iv); out.set(ct, 12);
  // a very long name is cut in the middle, keeping its ending (.pdf)
  const n = String(name || 'file');
  const short = n.length > 120 ? `${n.slice(0, 100)}…${n.slice(-15)}` : n;
  return { bytes: out, name: await sealWith(key, convId, short) };
};

/** The contents of a locked file (ArrayBuffer); throws when this device cannot open it. */
export const openBytes = async (convId, buf) => {
  const k = keys.get(Number(convId));
  if (!k) throw new Error('This chat’s key has not reached this device yet.');
  const all = new Uint8Array(buf);
  return subtle().decrypt({ name: 'AES-GCM', iv: all.slice(0, 12), additionalData: te.encode(`file:${Number(convId)}`) }, k.key, all.slice(12));
};
export const bytesToBase64 = (bytes) => b64(bytes);

/** The text of a locked message; null when this device cannot open it (yet). Plain text comes back as it is. */
export const openText = async (convId, text) => {
  if (!isSealed(text)) return text;
  const k = keys.get(Number(convId));
  if (!k) return null;
  try {
    const all = unb64(text.slice(PREFIX.length));
    return td.decode(await subtle().decrypt({ name: 'AES-GCM', iv: all.slice(0, 12), additionalData: aad(convId) }, k.key, all.slice(12)));
  } catch { return null; }
};

/** A message as the screens use it: `message` in plain text. `e2e`: 'ok' (was locked, opened) or 'locked'. */
export const openMessage = async (m) => {
  if (!m) return m;
  let out = m;
  if (isSealed(m.message)) {
    const t = await openText(m.conversation_id, m.message);
    out = { ...m, message: t === null ? LOCKED_TEXT : t, e2e: t === null ? 'locked' : 'ok' };
  }
  if (isSealed(m.attachment_name)) {
    const n = await openText(m.conversation_id, m.attachment_name);
    out = { ...out, attachment_name: n ?? 'Encrypted file', e2e: n === null ? 'locked' : (out.e2e || 'ok') };
  }
  if (m.reply_to && (isSealed(m.reply_to.message) || isSealed(m.reply_to.attachment_name))) {
    const r = { ...m.reply_to };
    if (isSealed(r.message)) { const t = await openText(m.conversation_id, r.message); r.message = t === null ? 'Encrypted message' : t.slice(0, 300); }
    if (isSealed(r.attachment_name)) r.attachment_name = (await openText(m.conversation_id, r.attachment_name)) ?? 'Encrypted file';
    out = { ...out, reply_to: r };
  }
  return out;
};
export const openMessages = (list) => Promise.all((list || []).map(openMessage));

/** The chat list's preview line. */
export const openPreview = async (convId, text) => {
  if (!isSealed(text)) return text;
  const t = await openText(convId, text);
  return t === null ? 'Encrypted message' : t.slice(0, 500);
};
export const openConversations = async (list) => {
  if (!(list || []).some((c) => isSealed(c.last_message))) return list || [];
  if (!loaded && starting) await starting;
  return Promise.all(list.map(async (c) => (isSealed(c.last_message) ? { ...c, last_message: await openPreview(c.id, c.last_message) } : c)));
};

/** Members mentioned in a text (@username or @name): the server cannot read an encrypted message to find them. */
export const mentionIds = (text, participants) => {
  const t = String(text || '').toLowerCase();
  if (!t.includes('@')) return [];
  return (participants || []).filter((p) => [p.username, p.name].some((h) => h && t.includes(`@${String(h).toLowerCase()}`))).map((p) => Number(p.user_id)).filter(Boolean);
};
