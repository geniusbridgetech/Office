/**
 * GBT Auto Apply — works through a candidate's queue of job links in its own browser window.
 * Submits only when: the candidate authorized auto-submit, the site is supported, nothing required is
 * left unanswered, and there is no CAPTCHA or sign-in. Everything else goes to "Needs you".
 */
const $ = (id) => document.getElementById(id);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const esc = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const send = (type, data = {}) => new Promise((resolve) => chrome.runtime.sendMessage({ type, ...data }, (r) => resolve(r || { ok: false, message: chrome.runtime.lastError?.message || 'No response' })));
const api = (endpoint, data) => send('api', { endpoint, data });

const STATUS_LABEL = { QUEUED: 'Queued', RUNNING: 'Working', SUBMITTED: 'Submitted', NEEDS_YOU: 'Needs you', FAILED: 'Failed', SKIPPED: 'Skipped' };
let candidates = [];
let plan = { plan: 'FREE' };
let running = false;
let stopRequested = false;
let workWindowId = null;
let filter = '';
let submittedThisRun = 0;

// ---------- small UI helpers ----------
function log(text, kind = '') {
  const li = document.createElement('li');
  li.innerHTML = `<time>${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</time><span class="${kind}">${esc(text)}</span>`;
  $('log').prepend(li);
  while ($('log').children.length > 200) $('log').lastChild.remove();
}
function now(text, busy = true) {
  $('now').className = busy ? 'now' : 'now idle';
  $('now').innerHTML = busy ? `<div class="step"><span class="spin"></span><span>${esc(text)}</span></div>` : esc(text);
}
function setRunning(on) {
  running = on;
  $('btnStart').disabled = on;
  $('btnStop').disabled = !on;
  $('candidate').disabled = on;
  $('state').textContent = on ? 'Running' : 'Stopped';
  $('state').className = on ? 'state running' : 'state';
}
const candidate = () => candidates.find((c) => String(c.id) === $('candidate').value);

// ---------- Free / Paid ----------
const paidReady = () => plan.plan === 'AI' && plan.ai_ready;
function renderMode() {
  const ready = paidReady();
  $('paidState').textContent = ready ? `$${Number(plan.spent_this_month_usd || 0).toFixed(2)} of $${Number(plan.monthly_limit_usd || 0).toFixed(2)} used` : 'Locked';
  $('paidState').className = ready ? 'ready' : 'locked';
  const note = $('modeNote');
  if (!$('useAi').checked) { note.hidden = true; return; }
  note.hidden = false;
  if (ready) { note.className = 'note ok'; note.textContent = 'Paid: for each job, AI answers the questions the rules could not, using the resume. AI never answers sponsorship, work authorization, self-identification or salary.'; }
  else if (plan.plan !== 'AI') { note.className = 'note warn'; note.textContent = 'Your account is on the Free plan. Ask your Admin to switch you to Paid in GBT Office → Applications → AI (Paid). Until then this run uses Free.'; }
  else { note.className = 'note warn'; note.textContent = 'Paid is on for you, but the Admin has not added the Claude API key yet. Until then this run uses Free.'; }
}
document.querySelectorAll('input[name="mode"]').forEach((r) => { r.onchange = () => { try { localStorage.setItem('gbt_mode', r.value); } catch (e) { /* ignore */ } renderMode(); }; });
try { if (localStorage.getItem('gbt_mode') === 'AI') $('useAi').checked = true; } catch (e) { /* ignore */ }

// ---------- loading ----------
async function init() {
  const s = await send('status');
  if (!s.session) { $('who').textContent = 'Sign in from the extension icon first, then reload this page.'; $('btnStart').disabled = true; return; }
  $('who').textContent = `Signed in as ${s.session.name || s.session.username} · ${s.apiBase.replace(/^https?:\/\//, '')}`;
  const p = await api('getApplyPlan', {});
  if (p.ok && p.data) plan = p.data;
  renderMode();
  const r = await api('getApplyCandidates', {});
  if (!r.ok) { log(r.message || 'Could not load candidates', 'bad'); return; }
  candidates = r.data || [];
  $('candidate').innerHTML = candidates.length ? candidates.map((c) => `<option value="${c.id}">${esc(c.name)}${c.job_role ? ` · ${esc(c.job_role)}` : ''}</option>`).join('') : '<option value="">No candidates assigned to you</option>';
  if (s.candidateId && candidates.some((c) => c.id === s.candidateId)) $('candidate').value = String(s.candidateId);
  try { const pace = localStorage.getItem('gbt_pace'); if (pace) $('pace').value = pace; const lim = localStorage.getItem('gbt_limit'); if (lim) $('limit').value = lim; } catch (e) { /* ignore */ }
  await showCandidate();
}

async function showCandidate() {
  const c = candidate();
  if (!c) { $('candInfo').innerHTML = ''; return; }
  const b = await api('getApplyBundle', { candidate_id: c.id });
  const authorized = b.ok && b.data?.profile?.auto_submit_consent === 'Yes';
  $('candInfo').innerHTML = `<span class="chip brand">${esc(c.visa || 'Visa not set')}</span><span class="chip">Profile ${Number(c.completeness) || 0}%</span>
    ${c.has_resume ? '<span class="chip ok">Resume</span>' : '<span class="chip bad">No resume</span>'}<span class="chip">Today ${c.applications_today}</span>`;
  $('consentNote').className = authorized ? 'note ok' : 'note warn';
  $('consentNote').textContent = authorized
    ? `Auto-submit is authorized for ${c.name}${b.data.profile.auto_submit_consent_date ? ` (since ${b.data.profile.auto_submit_consent_date})` : ''}. Jobs with everything answered are submitted automatically.`
    : `${c.name} has not authorized auto-submit, so jobs are filled and saved as "Needs you" for a person to submit. Turn it on in GBT Office → Applications → Candidate profiles.`;
  await loadQueue();
}

async function loadQueue() {
  const c = candidate();
  if (!c) return;
  const r = await api('getApplyQueue', { candidate_id: c.id, status: filter || undefined });
  if (!r.ok) return;
  const counts = r.data.counts || {};
  const stat = (k, label, cls) => `<div class="stat ${cls}"><b>${counts[k] || 0}</b><span>${label}</span></div>`;
  $('stats').innerHTML = stat('QUEUED', 'Queued', '') + stat('SUBMITTED', 'Submitted', 'ok') + stat('NEEDS_YOU', 'Needs you', 'warn') + stat('FAILED', 'Failed', 'bad') + `<div class="stat info"><b>${submittedThisRun}</b><span>This run</span></div>`;
  $('tabs').innerHTML = [['', 'All'], ['QUEUED', 'Queued'], ['NEEDS_YOU', 'Needs you'], ['SUBMITTED', 'Submitted'], ['FAILED', 'Failed']]
    .map(([k, l]) => `<button data-f="${k}" class="${filter === k ? 'on' : ''}">${l}</button>`).join('');
  $('tabs').querySelectorAll('button').forEach((b) => { b.onclick = () => { filter = b.dataset.f; loadQueue(); }; });
  const items = r.data.items || [];
  $('queue').innerHTML = items.length ? items.map((q) => `
    <li><span class="pill ${q.status}">${STATUS_LABEL[q.status] || q.status}</span>
      <span class="u"><a href="${esc(q.job_url)}" target="_blank" rel="noopener">${esc(q.job_url.replace(/^https?:\/\//, ''))}</a></span>
      <span class="p">${esc(q.portal || '')}</span>
      ${q.reason ? `<span class="r">${esc(q.reason)}</span>` : ''}</li>`).join('') : '<li class="empty">Nothing here yet. Paste job links on the left.</li>';
}

// ---------- the work window ----------
async function workTab() {
  if (workWindowId !== null) {
    try { const w = await chrome.windows.get(workWindowId, { populate: true }); if (w.tabs?.[0]) return w.tabs[0]; } catch (e) { workWindowId = null; }
  }
  const w = await chrome.windows.create({ url: 'about:blank', focused: false, width: 1280, height: 900 });
  workWindowId = w.id;
  return w.tabs[0];
}
function waitForLoad(tabId, timeout = 45000) {
  return new Promise((resolve) => {
    const done = (ok) => { chrome.tabs.onUpdated.removeListener(onUpd); clearTimeout(t); resolve(ok); };
    const onUpd = (id, info) => { if (id === tabId && info.status === 'complete') done(true); };
    const t = setTimeout(() => done(false), timeout);
    chrome.tabs.onUpdated.addListener(onUpd);
  });
}
// The page with the actual form: Lever and Ashby keep it on /apply and /application
function formUrl(url) {
  try {
    const u = new URL(url);
    if (/jobs\.lever\.co$/.test(u.hostname) && !/\/apply\/?$/.test(u.pathname) && u.pathname.split('/').filter(Boolean).length === 2) u.pathname = u.pathname.replace(/\/?$/, '/apply');
    if (/jobs\.ashbyhq\.com$/.test(u.hostname) && !/\/application\/?$/.test(u.pathname) && u.pathname.split('/').filter(Boolean).length === 2) u.pathname = u.pathname.replace(/\/?$/, '/application');
    return u.toString();
  } catch (e) { return url; }
}
async function inject(tabId) {
  await chrome.scripting.executeScript({ target: { tabId, allFrames: true }, files: ['lib/matcher.js', 'content/filler.js'] });
}
async function inFrames(tabId, func, args = [], frameIds) {
  const res = await chrome.scripting.executeScript({ target: frameIds ? { tabId, frameIds } : { tabId, allFrames: true }, func, args });
  return res.filter((r) => r.result).map((r) => ({ frameId: r.frameId, result: r.result }));
}
const merge = (frames) => frames.reduce((t, f) => {
  const r = f.result;
  t.filled += r.filled || 0; t.check += r.check || 0; t.needs += r.needs || 0; t.requiredNeeds += r.requiredNeeds || 0;
  t.needsList.push(...(r.needsList || []));
  (r.pending || []).forEach((p) => t.pending.push({ ...p, frameId: f.frameId }));
  return t;
}, { filled: 0, check: 0, needs: 0, requiredNeeds: 0, needsList: [], pending: [] });

// ---------- one job ----------
async function applyOne(c, bundle, next) {
  const item = next.item;
  const tab = await workTab();
  now(`Opening ${item.job_url}`);
  await chrome.tabs.update(tab.id, { url: formUrl(item.job_url) });
  await waitForLoad(tab.id);
  await sleep(3000); // let the site's own scripts build the form
  try { await inject(tab.id); } catch (e) {
    return { status: 'FAILED', reason: 'Could not open this site (allow access when Chrome asks, or the page did not load)' };
  }

  now('Filling the form');
  const autoConsent = !!next.auto_submit_allowed;
  let result = merge(await inFrames(tab.id, async (b, o) => (window.GBTFiller ? window.GBTFiller.run(b, o) : null), [bundle, { autoConsent }]));
  if (!result.filled && !result.needs && !result.check) return { status: 'NEEDS_YOU', reason: 'No application form found on this page (it may need an "Apply" click or a sign-in)' };

  // Paid AI: answer what the rules could not
  if ($('useAi').checked && paidReady() && result.pending.length) {
    now(`Asking AI about ${result.pending.length} question(s)`);
    const ctx = (await inFrames(tab.id, () => (window.GBTFiller ? window.GBTFiller.jobContext() : null), [], [0]))[0]?.result || {};
    const ai = await api('aiAnswerQuestions', { candidate_id: c.id, job: ctx, questions: result.pending.map(({ frameId, ...q }) => q) });
    if (ai.ok && ai.data?.answers?.length) {
      const byFrame = {};
      ai.data.answers.forEach((a) => { const p = result.pending.find((x) => x.id === a.id); if (p) (byFrame[p.frameId] = byFrame[p.frameId] || []).push(a); });
      for (const [fid, answers] of Object.entries(byFrame)) await inFrames(tab.id, async (a) => (window.GBTFiller ? window.GBTFiller.applyAnswers(a, { trust: true }) : null), [answers], [Number(fid)]);
      result = merge(await inFrames(tab.id, () => (window.GBTFiller ? window.GBTFiller.status() : null)));
      log(`AI answered ${ai.data.answers.filter((a) => a.answer).length} question(s)${ai.data.cost_usd ? ` ($${Number(ai.data.cost_usd).toFixed(3)})` : ''}`);
    } else if (!ai.ok) log(`AI: ${ai.message}`, 'warn');
  }

  const blockers = (await inFrames(tab.id, () => (window.GBTFiller ? window.GBTFiller.blockers() : null))).flatMap((f) => f.result);
  const logDraft = async (reason) => {
    const col = (await inFrames(tab.id, () => (window.GBTFiller ? window.GBTFiller.collect() : null), [], [0]))[0]?.result || {};
    const r = await api('logJobApplication', { candidate_id: c.id, job_url: item.job_url, job_title: col.job_title, company: col.company, status: 'NEEDS_ATTENTION', method: 'AUTO_QUEUE', notes: reason, answers: col.answers, missing: col.missing, fields_filled: col.fields_filled, fields_flagged: col.fields_flagged });
    return r.data?.id;
  };

  if (!next.candidate_authorized) return { status: 'NEEDS_YOU', reason: `Filled ${result.filled} fields. Auto-submit is not authorized for this candidate — submit by hand.`, application_id: await logDraft('Auto-submit not authorized') };
  if (!next.auto_submit_allowed) return { status: 'NEEDS_YOU', reason: `Filled ${result.filled} fields. Automatic submit is not supported on ${item.portal || 'this site'} yet — submit by hand.`, application_id: await logDraft('Site not supported for auto-submit') };
  if (blockers.length) return { status: 'NEEDS_YOU', reason: blockers.join('; '), application_id: await logDraft(blockers.join('; ')) };
  if (result.requiredNeeds > 0) {
    const list = result.needsList.filter((n) => !/\(optional\)$/.test(n)).slice(0, 3).join(' | ');
    return { status: 'NEEDS_YOU', reason: `${result.requiredNeeds} required question(s) left: ${list}`, application_id: await logDraft('Required questions left') };
  }

  // Everything required is answered → submit
  now('Submitting');
  const found = await inFrames(tab.id, () => { if (!window.GBTFiller) return null; const s = window.GBTFiller.findSubmit(); return { has: !!s.el, multiStep: s.multiStep, label: s.label }; });
  const target = found.find((f) => f.result.has);
  if (!target) return { status: 'NEEDS_YOU', reason: found.some((f) => f.result.multiStep) ? 'This form has several pages — finish it by hand' : 'Could not find the Submit button', application_id: await logDraft('No submit button') };
  await inFrames(tab.id, () => window.GBTFiller.submit(), [], [target.frameId]);

  // Wait for the confirmation (the page may navigate)
  for (let i = 0; i < 25; i++) {
    await sleep(1000);
    let after;
    try { await inject(tab.id); after = (await inFrames(tab.id, () => (window.GBTFiller ? window.GBTFiller.afterSubmit() : null))).map((f) => f.result); } catch (e) { continue; }
    if (after.some((a) => a.looks_submitted)) {
      let screenshot = null;
      try { screenshot = await chrome.tabs.captureVisibleTab(workWindowId, { format: 'jpeg', quality: 55 }); } catch (e) { /* optional */ }
      const r = await api('logJobApplication', {
        candidate_id: c.id, job_url: item.job_url, job_title: after[0]?.title || '', status: 'SUBMITTED', method: 'AUTO_QUEUE', force: true,
        fields_filled: result.filled, fields_flagged: result.check, screenshot, notes: 'Submitted automatically by Auto Apply',
      });
      return { status: 'SUBMITTED', reason: `Submitted (${result.filled} fields filled)`, application_id: r.data?.id };
    }
    const blocked = after.flatMap((a) => a.blockers);
    if (blocked.length) return { status: 'NEEDS_YOU', reason: `After Submit: ${blocked.join('; ')}`, application_id: await logDraft('Blocked after submit') };
    const errs = after.flatMap((a) => a.errors);
    if (i >= 4 && errs.length) return { status: 'NEEDS_YOU', reason: `The site showed errors: ${errs.slice(0, 2).join(' | ')}`, application_id: await logDraft('Site errors after submit') };
  }
  return { status: 'NEEDS_YOU', reason: 'Clicked Submit but no confirmation appeared — check whether it went through', application_id: await logDraft('No confirmation after submit') };
}

// ---------- the loop ----------
async function start() {
  const c = candidate();
  if (!c) return;
  // One-time permission so jobs on any company site can be filled and screenshotted
  try {
    const has = await chrome.permissions.contains({ origins: ['<all_urls>'] });
    if (!has && !(await chrome.permissions.request({ origins: ['<all_urls>'] }))) log('Without "all sites" access only the built-in job sites work, and no screenshots are saved.', 'warn');
  } catch (e) { /* ignore */ }
  try { localStorage.setItem('gbt_pace', $('pace').value); localStorage.setItem('gbt_limit', $('limit').value); } catch (e) { /* ignore */ }
  setRunning(true);
  stopRequested = false;
  submittedThisRun = 0;
  log(`Started for ${c.name}`);
  const b = await api('getApplyBundle', { candidate_id: c.id, include_resume: true });
  if (!b.ok) { log(b.message || 'Could not load the candidate', 'bad'); setRunning(false); return; }
  const bundle = b.data;
  const limit = Number($('limit').value) || 25;
  const pace = Math.max(10, Number($('pace').value) || 45);
  let todayCount = Number(c.applications_today) || 0;

  while (!stopRequested) {
    if (todayCount >= limit) { log(`Daily limit of ${limit} reached for ${c.name}.`, 'warn'); break; }
    const next = await api('nextApplyQueueItem', { candidate_id: c.id });
    if (!next.ok) { log(next.message || 'Could not get the next job', 'bad'); break; }
    if (next.data?.retry) continue;
    if (!next.data?.item) { log('Queue is empty — all done.', 'ok'); break; }
    let res;
    try { res = await applyOne(c, bundle, next.data); } catch (e) { res = { status: 'FAILED', reason: String(e.message || e).slice(0, 300) }; }
    await api('updateApplyQueueItem', { id: next.data.item.id, status: res.status, reason: res.reason, application_id: res.application_id });
    if (res.status === 'SUBMITTED') { submittedThisRun++; todayCount++; }
    log(`${STATUS_LABEL[res.status]}: ${next.data.item.job_url.replace(/^https?:\/\//, '').slice(0, 70)} — ${res.reason}`, res.status === 'SUBMITTED' ? 'ok' : res.status === 'NEEDS_YOU' ? 'warn' : 'bad');
    await loadQueue();
    if (stopRequested) break;
    for (let s = pace; s > 0 && !stopRequested; s--) { now(`Next job in ${s}s`, false); await sleep(1000); }
  }
  now(stopRequested ? 'Stopped' : 'Finished', false);
  setRunning(false);
  loadQueue();
}

// ---------- buttons ----------
$('candidate').onchange = async () => { await send('setCandidate', { candidateId: $('candidate').value }); showCandidate(); };
$('btnAdd').onclick = async () => {
  const c = candidate();
  if (!c) return;
  $('btnAdd').disabled = true;
  const r = await api('addToApplyQueue', { candidate_id: c.id, urls: $('links').value });
  $('btnAdd').disabled = false;
  $('addMsg').textContent = r.message || '';
  if (r.ok) { $('links').value = ''; log(r.message); loadQueue(); }
};
$('btnStart').onclick = () => start();
$('btnStop').onclick = () => { stopRequested = true; now('Stopping after this job…'); };
$('btnRetry').onclick = async () => { const c = candidate(); if (!c) return; const r = await api('manageApplyQueue', { candidate_id: c.id, action: 'retry' }); log(r.message || 'Retry'); loadQueue(); };
$('btnClear').onclick = async () => { const c = candidate(); if (!c) return; const r = await api('manageApplyQueue', { candidate_id: c.id, action: 'clear_done' }); log(r.message || 'Cleared'); loadQueue(); };
window.addEventListener('beforeunload', (e) => { if (running) { e.preventDefault(); e.returnValue = ''; } });

init();
setInterval(() => { if (!running) loadQueue(); }, 15000);
