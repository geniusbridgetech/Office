/**
 * GBT Apply Assistant — service worker.
 * Talks to the GBT Office API (login, candidates, bundle, records), injects the filler into the
 * current tab and takes the screenshot for the record. Never stores job-site passwords.
 */
const ENTRY_KEY = 'bc21e6484530fc9d0313cb816b733396';
const DEFAULT_API = 'https://office.geniusbridgetech.com:2100';

const store = {
  get: (keys) => chrome.storage.local.get(keys),
  set: (obj) => chrome.storage.local.set(obj),
  remove: (keys) => chrome.storage.local.remove(keys),
};

async function settings() {
  const s = await store.get(['apiBase', 'session', 'candidateId']);
  return { apiBase: (s.apiBase || DEFAULT_API).replace(/\/+$/, ''), session: s.session || null, candidateId: s.candidateId || null };
}

async function api(endpoint, data = {}, { auth = true } = {}) {
  const { apiBase, session } = await settings();
  if (auth && !session) throw new Error('Please sign in to GBT Office first.');
  const headers = { EntryKey: ENTRY_KEY, 'Content-Type': 'application/json', accept: 'application/json' };
  if (auth) Object.assign(headers, { id: String(session.id), token: session.token, username: session.username });
  let res;
  try {
    res = await fetch(`${apiBase}/${endpoint}`, { method: 'POST', headers, body: JSON.stringify({ data }) });
  } catch (e) {
    throw new Error(`Cannot reach GBT Office at ${apiBase}. Check the server address.`);
  }
  const json = await res.json().catch(() => ({}));
  // The server does not know this request at all → it runs an older GBT Office without the Apply Assistant
  if (res.status === 404 && /not found/i.test(json.message || json.error || '')) {
    throw new Error(`The GBT Office server at ${apiBase.replace(/^https?:\/\//, '')} does not have the Apply Assistant yet. Ask your admin to update the server, or choose another server with ⚙.`);
  }
  if (json.logout === 1 || json.logout === '1') {
    await store.remove(['session']);
    throw new Error(json.message || 'Session expired. Please sign in again.');
  }
  return json;
}

const isError = (r) => String(r?.error) !== 'False';

async function activeTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !/^https?:/.test(tab.url || '')) throw new Error('Open the job application page first.');
  return tab;
}

async function inject(tabId) {
  await chrome.scripting.executeScript({ target: { tabId, allFrames: true }, files: ['lib/matcher.js', 'content/filler.js'] });
}

// Run a function in every frame we can reach and return the per-frame results
async function inFrames(tabId, func, args = []) {
  const results = await chrome.scripting.executeScript({ target: { tabId, allFrames: true }, func, args });
  return results.map((r) => ({ frameId: r.frameId, result: r.result })).filter((r) => r.result);
}

async function loadBundle(candidateId) {
  const r = await api('getApplyBundle', { candidate_id: candidateId, include_resume: true });
  if (isError(r)) throw new Error(r.message || 'Could not load the candidate');
  return r.data;
}

async function fill(tabId) {
  const { candidateId } = await settings();
  if (!candidateId) throw new Error('Choose a candidate first.');
  const bundle = await loadBundle(candidateId);
  await inject(tabId);
  const frames = await inFrames(tabId, async (b) => (window.GBTFiller ? window.GBTFiller.run(b) : null), [bundle]);
  const total = { filled: 0, check: 0, needs: 0, skipped: 0, needsList: [], frames: frames.length };
  for (const f of frames) {
    total.filled += f.result.filled; total.check += f.result.check; total.needs += f.result.needs; total.skipped += f.result.skipped;
    total.needsList.push(...(f.result.needsList || []));
  }
  await store.set({ lastFill: { tabId, at: Date.now(), candidateId, ...total } });
  return { ...total, candidate: bundle.candidate.name, completeness: bundle.completeness };
}

async function logApplication(tabId, { status = 'SUBMITTED', notes = '', force = false } = {}) {
  const { candidateId } = await settings();
  if (!candidateId) throw new Error('Choose a candidate first.');
  await inject(tabId);
  const frames = await inFrames(tabId, () => (window.GBTFiller ? window.GBTFiller.collect() : null));
  const tab = await chrome.tabs.get(tabId);
  const top = frames.find((f) => f.frameId === 0)?.result || {};
  const merged = { answers: [], missing: [], fields_filled: 0, fields_flagged: 0, looks_submitted: false };
  for (const f of frames) {
    merged.answers.push(...f.result.answers);
    merged.missing.push(...f.result.missing);
    merged.fields_filled += f.result.fields_filled;
    merged.fields_flagged += f.result.fields_flagged;
    merged.looks_submitted = merged.looks_submitted || f.result.looks_submitted;
  }
  let screenshot = null;
  try {
    screenshot = await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'jpeg', quality: 55 });
  } catch (e) { /* screenshots are a bonus; the record still saves */ }

  const r = await api('logJobApplication', {
    candidate_id: candidateId, job_url: tab.url, job_title: top.job_title || tab.title, company: top.company || '',
    status, notes, force, method: 'EXTENSION', screenshot,
    answers: merged.answers, missing: merged.missing, fields_filled: merged.fields_filled, fields_flagged: merged.fields_flagged,
  });
  if (r.duplicate) return { ok: false, duplicate: true, message: r.message };
  if (isError(r)) throw new Error(r.message || 'Could not save the record');
  return { ok: true, id: r.data?.id, looks_submitted: merged.looks_submitted, message: status === 'SUBMITTED' ? 'Saved in GBT Office ✓' : 'Saved as draft' };
}

const handlers = {
  async status() {
    const s = await settings();
    const { lastFill } = await store.get(['lastFill']);
    return { ok: true, apiBase: s.apiBase, session: s.session && { name: s.session.name, username: s.session.username, type: s.session.type }, candidateId: s.candidateId, lastFill };
  },
  async setApiBase({ apiBase }) {
    const clean = String(apiBase || '').trim().replace(/\/+$/, '');
    if (!/^https?:\/\/[^\s/]+(:\d+)?$/.test(clean)) throw new Error('Enter the server like https://office.geniusbridgetech.com:2100');
    await store.set({ apiBase: clean });
    return { ok: true };
  },
  async login({ username, password }) {
    const r = await api('login', { server: 'extension', username, password, deviceid: 'gbt-apply-extension', fcm: '' }, { auth: false });
    if (isError(r) || !r.token) throw new Error(r.message || 'Sign in failed');
    // Make sure this server has the Apply Assistant before keeping the session
    const probe = await fetch(`${(await settings()).apiBase}/getApplyCandidates`, {
      method: 'POST', headers: { EntryKey: ENTRY_KEY, 'Content-Type': 'application/json', id: String(r.id), token: r.token, username: r.username }, body: '{"data":{}}',
    }).catch(() => null);
    if (probe && probe.status === 404) throw new Error('Signed in, but this GBT Office server does not have the Apply Assistant yet. Ask your admin to update the server, or choose another server with ⚙.');
    // Only the GBT Office session token is kept — never the password.
    const u = r.userdata || {};
    await store.set({ session: { id: r.id, token: r.token, username: r.username, type: r.type, name: u.name || r.username } });
    return { ok: true };
  },
  async logout() {
    await store.remove(['session', 'candidateId', 'lastFill']);
    return { ok: true };
  },
  async candidates() {
    const r = await api('getApplyCandidates');
    if (isError(r)) throw new Error(r.message);
    return { ok: true, candidates: r.data || [] };
  },
  async setCandidate({ candidateId }) {
    await store.set({ candidateId: candidateId ? Number(candidateId) : null, lastFill: null });
    return { ok: true };
  },
  async fill() {
    const tab = await activeTab();
    return { ok: true, ...(await fill(tab.id)) };
  },
  async log(msg) {
    const tab = await activeTab();
    return logApplication(tab.id, msg);
  },
  async recent() {
    const { candidateId } = await settings();
    const r = await api('getJobApplications', { candidate_id: candidateId, limit: 5 });
    if (isError(r)) throw new Error(r.message);
    return { ok: true, ...(r.data || {}) };
  },
};

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  const run = async () => {
    // The floating panel on the job page asks to log the tab it lives in
    if (msg.type === 'gbt_log_from_page') return logApplication(sender.tab.id, { status: 'SUBMITTED' });
    const h = handlers[msg.type];
    if (!h) throw new Error('Unknown request');
    return h(msg);
  };
  run().then(sendResponse).catch((e) => sendResponse({ ok: false, message: e.message || String(e) }));
  return true; // async response
});
