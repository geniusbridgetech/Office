const $ = (id) => document.getElementById(id);
const send = (type, data = {}) => new Promise((resolve) => chrome.runtime.sendMessage({ type, ...data }, (r) => resolve(r || { ok: false, message: chrome.runtime.lastError?.message || 'No response' })));
const esc = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

let candidates = [];

function show(view) {
  ['viewSettings', 'viewLogin', 'viewMain'].forEach((v) => { $(v).hidden = v !== view; });
}
function message(text, kind = 'err', action) {
  const m = $('msg');
  if (!text) { m.hidden = true; return; }
  m.hidden = false;
  m.className = `msg ${kind}`;
  m.innerHTML = esc(text);
  if (action) {
    const b = document.createElement('button');
    b.textContent = action.label;
    b.onclick = action.run;
    m.appendChild(document.createElement('br'));
    m.appendChild(b);
  }
}
async function busy(btn, label, fn) {
  const old = btn.textContent;
  btn.disabled = true;
  btn.textContent = label;
  try { return await fn(); } finally { btn.disabled = false; btn.textContent = old; }
}

async function init() {
  const s = await send('status');
  $('apiBase').value = s.apiBase || '';
  $('server').textContent = (s.apiBase || '').replace(/^https?:\/\//, '');
  if (!s.session) { $('who').textContent = 'Not signed in'; show('viewLogin'); return; }
  $('who').textContent = s.session.name || s.session.username;
  show('viewMain');
  await loadCandidates(s.candidateId);
  if (s.lastFill && s.lastFill.candidateId === s.candidateId && Date.now() - s.lastFill.at < 30 * 60 * 1000) renderFill(s.lastFill);
}

async function loadCandidates(selected) {
  const r = await send('candidates');
  if (!r.ok) { message(r.message); if (/sign in|session/i.test(r.message)) init(); return; }
  candidates = r.candidates;
  const sel = $('candidate');
  sel.innerHTML = '<option value="">Choose a candidate…</option>' + candidates.map((c) =>
    `<option value="${c.id}">${esc(c.name)}${c.job_role ? ` — ${esc(c.job_role)}` : ''}</option>`).join('');
  if (!candidates.length) sel.innerHTML = '<option value="">No candidates assigned to you</option>';
  if (selected && candidates.some((c) => c.id === selected)) sel.value = String(selected);
  renderCandidate();
}

function renderCandidate() {
  const c = candidates.find((x) => String(x.id) === $('candidate').value);
  const info = $('candInfo');
  ['btnFill', 'btnLog', 'btnDraft'].forEach((b) => { $(b).disabled = !c; });
  if (!c) { info.hidden = true; $('recent').innerHTML = '<li class="muted">—</li>'; return; }
  info.hidden = false;
  const pct = Number(c.completeness) || 0;
  info.innerHTML = `<b>${esc(c.name)}</b> · ${esc(c.visa || 'visa not set')} · ${esc(c.stage)}<br>
    Applied today: <b>${c.applications_today}</b> · total: <b>${c.applications}</b>${c.has_resume ? '' : ' · <span style="color:#b91c1c">no resume</span>'}
    <div class="bar" title="Profile ${pct}% complete"><i style="width:${pct}%"></i></div>
    <small>Profile ${pct}% complete${pct < 80 ? ' — fill the Application profile in GBT Office for better results' : ''}</small>`;
  loadRecent();
}

async function loadRecent() {
  const r = await send('recent');
  const list = $('recent');
  if (!r.ok || !r.applications?.length) { list.innerHTML = '<li class="muted">No applications yet</li>'; return; }
  list.innerHTML = r.applications.map((a) => `<li>${esc(a.job_title || a.job_url)}<small>${esc(a.portal)}${a.company ? ` · ${esc(a.company)}` : ''} · ${esc(a.status)} · ${new Date(a.date_created).toLocaleString()}</small></li>`).join('');
}

function renderFill(r) {
  const box = $('fillResult');
  box.hidden = false;
  box.innerHTML = `<div class="g"><b>${r.filled}</b>filled</div><div class="a"><b>${r.check}</b>check</div><div class="r"><b>${r.needs}</b>need you</div>` +
    (r.needsList?.length ? `<ul class="needs">${r.needsList.slice(0, 12).map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : '');
}

async function log(status, force = false) {
  const btn = status === 'SUBMITTED' ? $('btnLog') : $('btnDraft');
  const r = await busy(btn, 'Saving…', () => send('log', { status, force }));
  if (r.duplicate) return message(r.message, 'warn', { label: 'Log again anyway', run: () => log(status, true) });
  if (!r.ok) return message(r.message);
  message(r.message + (status === 'SUBMITTED' && !r.looks_submitted ? ' (No "thank you" page seen — make sure it was submitted.)' : ''), r.looks_submitted || status !== 'SUBMITTED' ? 'ok' : 'warn');
  loadCandidates(Number($('candidate').value));
}

$('btnSettings').onclick = () => { message(''); show($('viewSettings').hidden ? 'viewSettings' : 'viewMain'); if (!$('viewSettings').hidden) return; init(); };
$('saveApi').onclick = async () => {
  const apiBase = $('apiBase').value.trim().replace(/\/+$/, '');
  // Servers outside the built-in list need the user's OK once
  try {
    const origin = new URL(apiBase).origin + '/*';
    const has = await chrome.permissions.contains({ origins: [origin] });
    if (!has && !(await chrome.permissions.request({ origins: [origin] }))) return message('Chrome needs permission to reach that server.');
  } catch (e) { return message('Enter the server like https://office.geniusbridgetech.com:2100'); }
  const r = await send('setApiBase', { apiBase });
  if (!r.ok) return message(r.message);
  message('Server saved', 'ok');
  init();
};
$('btnLogin').onclick = () => busy($('btnLogin'), 'Signing in…', async () => {
  const r = await send('login', { username: $('username').value.trim(), password: $('password').value });
  $('password').value = '';
  if (!r.ok) return message(r.message);
  message('');
  init();
});
$('password').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('btnLogin').click(); });
$('btnLogout').onclick = async () => { await send('logout'); init(); };
$('candidate').onchange = async () => {
  $('fillResult').hidden = true;
  message('');
  await send('setCandidate', { candidateId: $('candidate').value });
  renderCandidate();
};
$('btnFill').onclick = () => busy($('btnFill'), 'Filling…', async () => {
  message('');
  const r = await send('fill');
  if (!r.ok) return message(r.message);
  renderFill(r);
  if (!r.frames) message('No form found on this page. Open the application form (click "Apply") and try again.', 'warn');
});
$('btnLog').onclick = () => log('SUBMITTED');
$('btnDraft').onclick = () => log('FILLED');

init();
