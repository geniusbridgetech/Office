// Auto Apply: Claude applies to jobs for a candidate in that candidate's own browser profile inside the app.
// Each candidate has one stored profile (persist:gbt-work-browser-pcand<id>): their Gmail sign-in is kept there, so
// switching candidates never asks to sign in again. The app page drives it step by step: go to a job, read its form,
// fill what Claude decided and press the button it picked. Nothing here decides what to type; it only reads and acts.
const { BrowserWindow, ipcMain, session } = require('electron');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const idOf = (v) => String(v || '').replace(/[^0-9]/g, '').slice(0, 12);
const partitionOf = (id) => `persist:gbt-work-browser-pcand${id}`;
const isWeb = (u) => /^https?:\/\//i.test(String(u || ''));

// Read one frame: its form fields (each tagged with data-gbt-id), buttons, text, and whether it shows a robot check or a password box
const READ = `(() => {
  const clean = (t) => String(t || '').replace(/\\s+/g, ' ').trim();
  const shown = (el) => { const s = getComputedStyle(el); if (s.display === 'none' || s.visibility === 'hidden') return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  let n = window.__gbtN || 0;
  const tag = (el) => { if (!el.dataset.gbtId) { n += 1; el.dataset.gbtId = 'g' + n; } window.__gbtN = n; return el.dataset.gbtId; };
  const textOf = (id) => { const e = id && document.getElementById(id); return e ? clean(e.innerText) : ''; };
  const labelOf = (el) => {
    const parts = [el.getAttribute('aria-label'), (el.getAttribute('aria-labelledby') || '').split(/\\s+/).map(textOf).join(' '),
      el.labels && el.labels[0] ? clean(el.labels[0].innerText) : '', el.closest('label') ? clean(el.closest('label').innerText) : ''];
    let t = parts.map(clean).find(Boolean) || '';
    if (!t) { let p = el.parentElement; for (let i = 0; i < 4 && p && !t; i++, p = p.parentElement) { const x = clean(p.innerText); if (x && x.length < 200) t = x; } }
    return clean(t || el.placeholder || el.name || el.id).slice(0, 300);
  };
  const groupLabel = (el) => {
    const box = el.closest('fieldset, [role=radiogroup], [role=group]');
    if (box) { const lg = box.querySelector('legend'); const t = clean(lg ? lg.innerText : (box.getAttribute('aria-label') || textOf(box.getAttribute('aria-labelledby')))); if (t) return t.slice(0, 300); }
    let p = el.parentElement; for (let i = 0; i < 5 && p; i++, p = p.parentElement) { const q = p.querySelector('legend, label:not(:has(input)), .label, p, span'); const t = q && clean(q.innerText); if (t && t.length > 3 && t.length < 250 && p.querySelectorAll('input').length > 1) return t; }
    return clean(el.name);
  };
  const fields = []; const seenGroups = new Set();
  for (const el of document.querySelectorAll('input, textarea, select')) {
    const type = (el.tagName === 'SELECT' ? 'select' : el.tagName === 'TEXTAREA' ? 'textarea' : (el.type || 'text')).toLowerCase();
    if (['hidden', 'submit', 'button', 'image', 'reset', 'password', 'search'].includes(type) || el.disabled) continue;
    if (type !== 'file' && type !== 'radio' && type !== 'checkbox' && !shown(el)) continue;
    if (type === 'radio') {
      const key = (el.form ? 'f' : '') + el.name; if (!el.name || seenGroups.has(key)) continue; seenGroups.add(key);
      const radios = [...document.querySelectorAll('input[type=radio]')].filter((r) => r.name === el.name && r.form === el.form);
      fields.push({ id: tag(el), type, label: groupLabel(el), required: radios.some((r) => r.required), value: clean((radios.find((r) => r.checked) || {}).labels?.[0]?.innerText || ''),
        options: radios.map((r) => { tag(r); return clean(r.labels && r.labels[0] ? r.labels[0].innerText : r.value).slice(0, 150); }) });
      continue;
    }
    const f = { id: tag(el), type, label: labelOf(el), required: !!el.required || el.getAttribute('aria-required') === 'true' };
    if (type === 'select') { f.options = [...el.options].map((o) => clean(o.text)).filter(Boolean).slice(0, 80); f.value = clean(el.selectedOptions[0] ? el.selectedOptions[0].text : ''); }
    else if (type === 'checkbox') { f.options = ['Yes', 'No']; f.value = el.checked ? 'Yes' : 'No'; }
    else if (type === 'file') { f.value = el.files && el.files.length ? el.files[0].name : ''; }
    else { f.value = clean(el.value).slice(0, 300); if (el.maxLength > 0) f.max = el.maxLength; if (el.getAttribute('role') === 'combobox') f.type = 'combobox'; }
    fields.push(f);
  }
  const buttons = [];
  for (const el of document.querySelectorAll('button, input[type=submit], input[type=button], [role=button], a')) {
    if (!shown(el) || el.disabled) continue;
    const t = clean(el.innerText || el.value || el.getAttribute('aria-label'));
    if (!t || t.length > 60) continue;
    if (el.tagName === 'A' && !/apply|next|continue|submit|start|proceed|review/i.test(t)) continue;
    buttons.push({ id: tag(el), text: t });
  }
  const robot = [...document.querySelectorAll('iframe')].some((f) => /recaptcha\\/(api2|enterprise)\\/(anchor|bframe)|hcaptcha\\.com|challenges\\.cloudflare\\.com/.test(f.src) && shown(f) && f.getBoundingClientRect().height > 40)
    || /verify (that )?you are (a )?human|i.?m not a robot|complete the security check/i.test(document.body ? document.body.innerText.slice(0, 4000) : '');
  const password = [...document.querySelectorAll('input[type=password]')].some(shown);
  return { url: location.href, title: document.title, text: clean(document.body ? document.body.innerText : '').slice(0, 6000), fields, buttons: buttons.slice(0, 40), captcha: robot, password };
})()`;

// Fill one frame and press a button. Values come from Claude through the server; "__CV__" is the CV file, "__LETTER__" the cover letter.
const ACT = (fills, click, files) => `(async () => {
  const fills = ${JSON.stringify(fills)}; const click = ${JSON.stringify(click || '')}; const files = ${JSON.stringify(files || {})};
  const clean = (t) => String(t || '').replace(/\\s+/g, ' ').trim().toLowerCase();
  const byId = (id) => document.querySelector('[data-gbt-id="' + id + '"]');
  const fire = (el) => { for (const t of ['input', 'change', 'blur']) el.dispatchEvent(new Event(t, { bubbles: true })); };
  const setValue = (el, v) => { const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, v); fire(el); };
  let done = 0;
  for (const f of fills) {
    const el = byId(f.id); if (!el) continue;
    try {
      el.scrollIntoView({ block: 'center' }); el.focus && el.focus();
      if (el.type === 'radio') {
        const radios = [...document.querySelectorAll('input[type=radio]')].filter((r) => r.name === el.name && r.form === el.form);
        const hit = radios.find((r) => clean(r.labels && r.labels[0] ? r.labels[0].innerText : r.value) === clean(f.value)); if (hit && !hit.checked) { hit.click(); done++; }
      } else if (el.type === 'checkbox') {
        const want = /^(yes|true|checked|on)$/i.test(f.value); if (el.checked !== want) { el.click(); done++; }
      } else if (el.tagName === 'SELECT') {
        const o = [...el.options].find((x) => clean(x.text) === clean(f.value)); if (o) { setValue(el, o.value); done++; }
      } else if (el.type === 'file') {
        const file = f.value === '__CV__' ? files.cv : f.value === '__LETTER__' ? files.letter : null;
        if (file) { const blob = await (await fetch(file.data_url)).blob(); const dt = new DataTransfer(); dt.items.add(new File([blob], file.name, { type: blob.type })); el.files = dt.files; fire(el); done++; }
      } else {
        setValue(el, f.value); done++;
        if (el.getAttribute('role') === 'combobox') { await new Promise((r) => setTimeout(r, 700)); el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); }
      }
    } catch (e) { /* the next field */ }
    await new Promise((r) => setTimeout(r, 120));
  }
  let pressed = false;
  if (click) { const b = byId(click); if (b) { b.scrollIntoView({ block: 'center' }); await new Promise((r) => setTimeout(r, 300)); b.click(); pressed = true; } }
  return { done, pressed };
})()`;

function register({ lockSession, isAppContents, icon }) {
  const wins = new Map(); // candidate id → window

  const win = (id, name, show) => {
    let w = wins.get(id);
    if (w && !w.isDestroyed()) { if (show) { w.show(); w.focus(); } return w; }
    lockSession(partitionOf(id)); // plain-Chrome browser name, the person's saved passwords, the same locks as a work browser tab
    w = new BrowserWindow({
      width: 1200, height: 860, show: false, title: `Auto Apply · ${name || 'Candidate'}`, icon, autoHideMenuBar: true,
      webPreferences: { partition: partitionOf(id), sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false },
    });
    w.webContents.setWindowOpenHandler(({ url }) => { if (isWeb(url)) w.loadURL(url).catch(() => { }); return { action: 'deny' }; }); // "apply" links that open a new tab stay in this window
    w.on('page-title-updated', (e) => { e.preventDefault(); });
    w.on('closed', () => wins.delete(id));
    wins.set(id, w);
    if (show) w.show(); else w.showInactive();
    return w;
  };
  const settle = async (wc, max = 15000) => {
    const end = Date.now() + max;
    await sleep(1200);
    while (wc.isLoading() && Date.now() < end) await sleep(300);
    await sleep(1500); // pages that draw their form after loading
  };
  const frames = (w) => { try { return w.webContents.mainFrame.framesInSubtree.filter((f) => !f.detached && isWeb(f.url)); } catch { return []; } };
  const guard = (fn) => async (e, ...a) => { if (!isAppContents(e.sender)) return { ok: false, error: 'Not allowed' }; try { return await fn(...a); } catch (err) { return { ok: false, error: String(err?.message || err).slice(0, 200) }; } };

  // { signedIn }: is a Google account signed in in this candidate's profile (read from its cookies, opens nothing)
  ipcMain.handle('aa-browser-status', guard(async (cand) => {
    const id = idOf(cand); if (!id) return { ok: false, error: 'No candidate' };
    const cookies = await session.fromPartition(partitionOf(id)).cookies.get({ domain: 'google.com' });
    return { ok: true, signedIn: cookies.some((c) => /^(SID|__Secure-1PSID|__Secure-3PSID)$/.test(c.name)) };
  }));
  // Opens the candidate's window at Google sign-in (Gmail). The person signs in; the sign-in stays in this profile.
  ipcMain.handle('aa-browser-signin', guard(async (cand, name) => {
    const id = idOf(cand); if (!id) return { ok: false, error: 'No candidate' };
    const w = win(id, name, true);
    await w.loadURL('https://accounts.google.com/ServiceLogin?continue=https%3A%2F%2Fmail.google.com%2Fmail%2F');
    return { ok: true };
  }));
  ipcMain.handle('aa-browser-goto', guard(async (cand, name, url) => {
    const id = idOf(cand); if (!id || !isWeb(url)) return { ok: false, error: 'Bad job link' };
    const w = win(id, name, false);
    w.loadURL(url).catch(() => { });
    await settle(w.webContents, 25000);
    return { ok: true, url: w.webContents.getURL() };
  }));
  // The page as Claude needs it: fields and buttons from every frame (job forms are often in a frame), ids "<process>.<frame>:<field>"
  ipcMain.handle('aa-browser-read', guard(async (cand) => {
    const w = wins.get(idOf(cand)); if (!w || w.isDestroyed()) return { ok: false, error: 'The window was closed' };
    const page = { url: w.webContents.getURL(), title: w.webContents.getTitle(), text: '', fields: [], buttons: [], captcha: false, password: false };
    for (const f of frames(w)) {
      let r; try { r = await f.executeJavaScript(READ); } catch { continue; }
      if (!r) continue;
      const pre = `${f.processId}.${f.routingId}:`;
      if (f === w.webContents.mainFrame || r.fields.length) page.text += (page.text ? '\n---\n' : '') + r.text;
      page.fields.push(...r.fields.map((x) => ({ ...x, id: pre + x.id })));
      page.buttons.push(...r.buttons.map((x) => ({ ...x, id: pre + x.id })));
      page.captcha = page.captcha || r.captcha; page.password = page.password || r.password;
    }
    page.text = page.text.slice(0, 6000); page.fields = page.fields.slice(0, 120); page.buttons = page.buttons.slice(0, 40);
    return { ok: true, page };
  }));
  // { fills: [{ id, value }], click, file: { name, data_url } } → each frame fills its own fields; then the page settles
  ipcMain.handle('aa-browser-act', guard(async (cand, act) => {
    const w = wins.get(idOf(cand)); if (!w || w.isDestroyed()) return { ok: false, error: 'The window was closed' };
    const split = (id) => { const m = /^(\d+)\.(\d+):(g\d+)$/.exec(String(id || '')); return m ? { frame: `${m[1]}.${m[2]}`, id: m[3] } : null; };
    const by = new Map();
    for (const f of (act?.fills || []).slice(0, 150)) { const s = split(f.id); if (!s) continue; if (!by.has(s.frame)) by.set(s.frame, []); by.get(s.frame).push({ id: s.id, value: String(f.value ?? '').slice(0, 5000) }); }
    const target = split(act?.click);
    let done = 0, pressed = false;
    const all = frames(w);
    for (const f of all) {
      const key = `${f.processId}.${f.routingId}`;
      const mine = by.get(key) || [];
      if (!mine.length) continue;
      try { const r = await f.executeJavaScript(ACT(mine, '', act.files || { cv: act.file })); done += r?.done || 0; } catch { /* frame went away */ }
    }
    if (target) {
      const f = all.find((x) => `${x.processId}.${x.routingId}` === target.frame);
      if (f) { try { const r = await f.executeJavaScript(ACT([], target.id, null), true); pressed = !!r?.pressed; } catch { pressed = true; /* the page moved on while clicking */ } }
    }
    await settle(w.webContents);
    return { ok: true, done, pressed, url: w.webContents.getURL() };
  }));
  // A CV or cover letter (HTML the server wrote) as an A4 PDF data URL, drawn in a hidden window with scripts off
  ipcMain.handle('aa-make-pdf', guard(async (html) => {
    if (typeof html !== 'string' || !html || html.length > 2 * 1024 * 1024) return { ok: false, error: 'bad' };
    const w = new BrowserWindow({ show: false, webPreferences: { javascript: false, sandbox: true, contextIsolation: true, nodeIntegration: false } });
    try {
      await w.loadURL(`data:text/html;charset=utf-8;base64,${Buffer.from(html, 'utf8').toString('base64')}`);
      const pdf = await w.webContents.printToPDF({ pageSize: 'A4', printBackground: true, preferCSSPageSize: true });
      return { ok: true, data_url: `data:application/pdf;base64,${pdf.toString('base64')}` };
    } finally { if (!w.isDestroyed()) await new Promise((r) => { w.once('closed', r); w.close(); }); } // closed, not destroyed: a destroyed window can fail the next PDF
  }));
  ipcMain.handle('aa-browser-show', guard(async (cand, name) => { const id = idOf(cand); if (!id) return { ok: false }; win(id, name, true); return { ok: true }; }));
  ipcMain.handle('aa-browser-close', guard(async (cand) => { const w = wins.get(idOf(cand)); if (w && !w.isDestroyed()) w.close(); return { ok: true }; }));
}

module.exports = { register, READ, ACT };
