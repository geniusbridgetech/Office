const $ = (id) => document.getElementById(id);
const send = (type, data = {}) => new Promise((resolve) => {
  try {
    chrome.runtime.sendMessage({ type, ...data }, (r) => resolve(r || { ok: false, message: chrome.runtime.lastError?.message || 'No response' }));
  } catch (e) { resolve({ ok: false, message: e.message }); }
});
const esc = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const icon = (name) => `<svg aria-hidden="true"><use href="#i-${name}"/></svg>`;
const initials = (name) => String(name || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
const timeAgo = (v) => {
  const d = new Date(v); const s = (Date.now() - d.getTime()) / 1000;
  if (isNaN(s)) return '';
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
};
const STATUS = { SUBMITTED: 'Submitted', FILLED: 'Draft', NEEDS_ATTENTION: 'Needs attention', FAILED: 'Failed' };

let candidates = [];
let plan = { plan: 'FREE' };
let mode = 'FREE';
const paidReady = () => plan.plan === 'AI' && plan.ai_ready;
let view = 'viewLogin';

function show(next) {
  view = next;
  ['viewSettings', 'viewLogin', 'viewMain'].forEach((v) => { $(v).hidden = v !== next; });
  $('foot').hidden = next !== 'viewMain';
}
function message(text, kind = 'err', action) {
  const m = $('msg');
  if (!text) { m.hidden = true; m.innerHTML = ''; return; }
  m.hidden = false;
  m.className = `msg ${kind}`;
  m.innerHTML = `<span>${esc(text)}</span>`;
  if (action) {
    const b = document.createElement('button');
    b.className = 'btn';
    b.textContent = action.label;
    b.onclick = action.run;
    m.appendChild(b);
  }
}
async function busy(btn, fn) {
  btn.disabled = true;
  btn.classList.add('busy');
  try { return await fn(); } finally { btn.disabled = false; btn.classList.remove('busy'); }
}

async function init() {
  const s = await send('status');
  $('apiBase').value = s.apiBase || '';
  $('server').textContent = (s.apiBase || '').replace(/^https?:\/\//, '');
  if (!s.session) { $('who').textContent = 'Not signed in'; show('viewLogin'); setTimeout(() => $('username').focus(), 0); return; }
  $('who').textContent = `Signed in as ${s.session.name || s.session.username}`;
  show('viewMain');
  const p = await send('plan');
  if (p.ok) plan = p;
  try { mode = (await chrome.storage.local.get(['answerMode'])).answerMode || 'FREE'; } catch (e) { mode = 'FREE'; }
  renderPlan();
  renderMode();
  await loadCandidates(s.candidateId);
  if (s.lastFill && s.lastFill.candidateId === s.candidateId && Date.now() - s.lastFill.at < 30 * 60 * 1000) renderFill(s.lastFill);
}

async function loadCandidates(selected) {
  const r = await send('candidates');
  if (!r.ok) { message(r.message); if (/sign in|session/i.test(r.message || '')) init(); return; }
  candidates = r.candidates;
  const sel = $('candidate');
  sel.innerHTML = candidates.length
    ? '<option value="">Choose a candidate…</option>' + candidates.map((c) => `<option value="${c.id}">${esc(c.name)}${c.job_role ? ` · ${esc(c.job_role)}` : ''}</option>`).join('')
    : '<option value="">No candidates assigned to you</option>';
  if (selected && candidates.some((c) => c.id === selected)) sel.value = String(selected);
  renderCandidate();
}

function renderCandidate() {
  const c = candidates.find((x) => String(x.id) === $('candidate').value);
  const card = $('candCard');
  ['btnFill', 'btnLog', 'btnDraft'].forEach((b) => { $(b).disabled = !c; });
  if (!c) { card.hidden = true; $('recent').innerHTML = '<li class="empty">Choose a candidate</li>'; return; }
  const pct = Number(c.completeness) || 0;
  card.hidden = false;
  card.innerHTML = `
    <div class="avatar">${esc(initials(c.name))}</div>
    <div class="name">${esc(c.name)}</div>
    <div class="chips">
      <span class="chip brand">${esc(c.visa || 'Visa not set')}</span>
      <span class="chip">${esc(String(c.stage || '').toLowerCase().replace(/^\w/, (x) => x.toUpperCase()))}</span>
      ${c.has_resume ? '' : '<span class="chip bad">No resume</span>'}
    </div>
    <div class="meter">
      <div class="meter-top"><span>Application profile</span><b>${pct}%</b></div>
      <div class="track"><i class="${pct < 50 ? 'low' : pct < 80 ? 'mid' : ''}" style="width:${pct}%"></i></div>
    </div>
    <div class="counts"><span>Today <b>${c.applications_today}</b></span><span>All time <b>${c.applications}</b></span></div>`;
  loadRecent();
}

async function loadRecent() {
  const r = await send('recent');
  const list = $('recent');
  if (!r.ok || !r.applications?.length) { list.innerHTML = '<li class="empty">No applications yet</li>'; return; }
  list.innerHTML = r.applications.map((a) => `
    <li title="${esc(a.job_url)}">
      <span class="dot ${esc(a.status)}"></span>
      <span class="t">${esc(a.job_title || a.company || a.portal)}</span>
      <span class="m">${esc(a.portal)}${a.company ? ` · ${esc(a.company)}` : ''} · ${esc(STATUS[a.status] || a.status)} · ${esc(timeAgo(a.date_created))}</span>
    </li>`).join('');
}

function renderMode() {
  $('modeFree').setAttribute('aria-checked', String(mode === 'FREE'));
  $('modePaid').setAttribute('aria-checked', String(mode === 'AI'));
  $('modePaid').classList.toggle('locked', !paidReady());
  const note = $('modeNote');
  if (mode !== 'AI') { note.hidden = true; return; }
  note.hidden = false;
  if (paidReady()) {
    note.className = 'mode-note ok';
    note.textContent = `Paid: after the rules, AI answers the open questions from the resume. $${Number(plan.spent_this_month_usd || 0).toFixed(2)} of $${Number(plan.monthly_limit_usd || 0).toFixed(2)} used this month.`;
  } else if (plan.plan !== 'AI') {
    note.className = 'mode-note';
    note.textContent = 'Your account is on the Free plan. Ask your Admin to switch you to Paid in GBT Office → Applications → AI (Paid).';
  } else {
    note.className = 'mode-note';
    note.textContent = 'Paid is on for you, but the Admin has not added the Claude API key yet (GBT Office → Applications → AI (Paid)).';
  }
}
async function setMode(m) {
  mode = m;
  try { await chrome.storage.local.set({ answerMode: m }); } catch (e) { /* ignore */ }
  renderMode();
}

function renderPlan() {
  const line = $('planLine');
  line.hidden = false;
  line.innerHTML = plan.plan === 'AI'
    ? `Plan: <b>Paid (AI)</b> · $${Number(plan.spent_this_month_usd || 0).toFixed(2)} of $${Number(plan.monthly_limit_usd || 0).toFixed(2)} used this month${plan.ai_ready ? '' : ' · AI not set up yet'}`
    : 'Plan: <b>Free</b> · rules and question bank only';
}

function renderFill(r) {
  const canAi = plan.plan === 'AI' && plan.ai_ready && r.pending > 0;
  $('btnAi').hidden = !canAi;
  if (canAi) $('btnAiText').textContent = `Answer ${r.pending} open question${r.pending === 1 ? '' : 's'} with AI`;
  const box = $('fillResult');
  box.hidden = false;
  box.innerHTML = `
    <div class="tile ok"><b>${r.filled}</b><span>Filled</span></div>
    <div class="tile warn"><b>${r.check}</b><span>Check</span></div>
    <div class="tile bad"><b>${r.needs}</b><span>Need you</span></div>
    ${r.needsList?.length ? `<ul class="needs">${r.needsList.slice(0, 12).map((n) => `<li>${icon('alert')}<span>${esc(n)}</span></li>`).join('')}</ul>` : ''}`;
}

async function log(status, force = false) {
  const btn = status === 'SUBMITTED' ? $('btnLog') : $('btnDraft');
  const r = await busy(btn, () => send('log', { status, force }));
  if (r.duplicate) return message(r.message, 'warn', { label: 'Log it again anyway', run: () => log(status, true) });
  if (!r.ok) return message(r.message);
  const sure = status !== 'SUBMITTED' || r.looks_submitted;
  message(r.message + (sure ? '' : ' No "thank you" page was seen, so please make sure it was really submitted.'), sure ? 'ok' : 'warn');
  loadCandidates(Number($('candidate').value));
}

$('btnSettings').onclick = () => { message(''); if (view === 'viewSettings') init(); else show('viewSettings'); };
$('btnBack').onclick = () => { message(''); init(); };
$('saveApi').onclick = () => busy($('saveApi'), async () => {
  const apiBase = $('apiBase').value.trim().replace(/\/+$/, '');
  try {
    const origin = new URL(apiBase).origin + '/*';
    const has = await chrome.permissions.contains({ origins: [origin] });
    if (!has && !(await chrome.permissions.request({ origins: [origin] }))) return message('Chrome needs your permission to reach that server.');
  } catch (e) { return message('Enter the address like https://office.geniusbridgetech.com:2100'); }
  const r = await send('setApiBase', { apiBase });
  if (!r.ok) return message(r.message);
  message('Server saved', 'ok');
  init();
});
$('btnLogin').onclick = () => busy($('btnLogin'), async () => {
  if (!$('username').value.trim() || !$('password').value) return message('Enter your username and password.');
  const r = await send('login', { username: $('username').value.trim(), password: $('password').value });
  $('password').value = '';
  if (!r.ok) return message(r.message);
  message('');
  init();
});
$('password').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('btnLogin').click(); });
$('btnLogout').onclick = async () => { await send('logout'); message(''); init(); };
$('candidate').onchange = async () => {
  $('fillResult').hidden = true;
  message('');
  await send('setCandidate', { candidateId: $('candidate').value });
  renderCandidate();
};
$('btnFill').onclick = () => busy($('btnFill'), async () => {
  message('');
  const r = await send('fill');
  if (!r.ok) return message(r.message);
  renderFill(r);
  if (!r.frames) return message('No form found on this page. Open the application form (click "Apply") and try again.', 'warn');
  if (mode === 'AI' && paidReady() && r.pending > 0) {
    $('btnAi').hidden = true;
    const a = await send('aiFill');
    if (!a.ok) return message(a.message);
    renderFill({ ...a, pending: 0 });
    message(`Paid: AI answered ${a.answered} question${a.answered === 1 ? '' : 's'}${a.cost_usd ? ` (about $${Number(a.cost_usd).toFixed(3)})` : ''}. They are marked amber: read them before submitting.`, 'ok');
    const p2 = await send('plan'); if (p2.ok) { plan = p2; renderPlan(); renderMode(); }
  }
});
$('modeFree').onclick = () => setMode('FREE');
$('modePaid').onclick = () => setMode('AI');
$('btnLog').onclick = () => log('SUBMITTED');
$('btnAi').onclick = () => busy($('btnAi'), async () => {
  message('');
  const r = await send('aiFill');
  if (!r.ok) return message(r.message);
  renderFill({ ...r, pending: 0 });
  message(`AI answered ${r.answered} question${r.answered === 1 ? '' : 's'}${r.cost_usd ? ` (about $${Number(r.cost_usd).toFixed(3)})` : ''}. They are marked amber: please read them before submitting.`, 'ok');
  const p = await send('plan'); if (p.ok) { plan = p; renderPlan(); }
});
$('btnAuto').onclick = async () => { await send('openRunner'); window.close(); };
$('btnDraft').onclick = () => log('FILLED');

init();
