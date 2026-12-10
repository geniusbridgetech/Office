// Runs in every page of the work browser (never in the app's own pages). Saved passwords, like Chrome's:
//  - a sign-in form of a website that has a saved password is filled in;
//  - when the person signs in with a password that is not saved yet, the browser offers to save it.
// The page's own scripts cannot see this script or talk to the app through it (it runs apart from the page).
// Passwords are kept by the app on this computer, locked with the computer's own key store; they are never sent
// to the GBT server.
// The same list also offers the saved autofill (payment cards, contact info, identity documents, travel numbers)
// under a field that asks for one. The page gets a value only when the person clicks it in the list.
const { ipcRenderer } = require('electron');

(() => {
  let secure = false;
  try { secure = location.protocol === 'https:' || /^(localhost|127\.0\.0\.1)$/.test(location.hostname); } catch { /* no address */ }
  if (!secure) return;

  const visible = (el) => {
    if (!el || el.disabled || el.readOnly || el.type === 'hidden') return false;
    const r = el.getBoundingClientRect();
    if (r.width < 8 || r.height < 8) return false;
    const s = getComputedStyle(el);
    return s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0.05;
  };
  const USERISH = /user|email|e-mail|login|identifier|account|phone|mobile|uname|userid|signin/i;
  const isText = (el) => el.tagName === 'INPUT' && ['text', 'email', 'tel', ''].includes(String(el.getAttribute('type') || '').toLowerCase());
  const looksLikeUser = (el) => isText(el) && (/(username|email)/i.test(el.autocomplete || '') || el.type === 'email' || USERISH.test(`${el.name} ${el.id} ${el.getAttribute('aria-label') || ''} ${el.placeholder || ''}`));
  const scopeOf = (el) => el.form || el.closest('form') || document;

  /** The sign-in fields on the page now: { user, pass } (either may be missing). */
  const fields = () => {
    const passes = [...document.querySelectorAll('input[type="password"]')].filter(visible);
    const pass = passes.find((p) => !/new-password/i.test(p.autocomplete || '')) || null;
    if (pass) {
      const before = [...scopeOf(pass).querySelectorAll('input')].filter((i) => isText(i) && visible(i) && (pass.compareDocumentPosition(i) & Node.DOCUMENT_POSITION_PRECEDING));
      return { user: before.reverse().find(looksLikeUser) || before[0] || null, pass, passes };
    }
    // a sign-in in two steps (Google, Microsoft): the first page asks only for the name
    const users = [...document.querySelectorAll('input')].filter((i) => visible(i) && looksLikeUser(i));
    const one = users.length === 1 ? users[0] : null;
    const few = one && [...scopeOf(one).querySelectorAll('input')].filter((i) => isText(i) && visible(i)).length <= 2;
    const strong = one && (/(username)/i.test(one.autocomplete || '') || /^(identifier|username|login|user|userid|email|loginfmt|session\[username_or_email\])$/i.test(one.name || one.id || ''));
    return { user: one && few && strong ? one : null, pass: null, passes };
  };

  const setValue = (el, value) => {
    try {
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      set.call(el, value);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    } catch { /* the page replaced the field */ }
  };

  // ---- filling ----
  let saved = null;       // what the app has for this website: [{ username, password }], newest used first
  let asked = 0;
  let touched = false;    // the person typed in a sign-in field: nothing is filled over their typing
  const load = async () => {
    if (saved && Date.now() - asked < 20000) return saved;
    asked = Date.now();
    try { saved = await ipcRenderer.invoke('gbt-pw-list'); } catch { saved = []; }
    if (!Array.isArray(saved)) saved = [];
    return saved;
  };
  const fill = async () => {
    const f = fields();
    if (!f.user && !f.pass) return;
    const list = await load();
    if (!list.length || touched) return;
    const now = fields();
    const typedUser = now.user && now.user.value ? now.user.value.trim().toLowerCase() : '';
    const pick = (typedUser && list.find((c) => c.username.toLowerCase() === typedUser)) || (!typedUser ? list[0] : null);
    if (!pick) return;
    if (now.user && !now.user.value && pick.username) setValue(now.user, pick.username);
    if (now.pass && !now.pass.value) { setValue(now.pass, pick.password); try { ipcRenderer.send('gbt-pw-used', pick.username); } catch { /* closing */ } }
  };
  let timer = null;
  let hadForm = false;
  const soon = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      // the sign-in form went away and came back without a new page (signing out of a one-page website): start afresh
      const f = fields();
      const has = !!(f.user || f.pass);
      if (has && !hadForm) { touched = false; asked = 0; }
      hadForm = has;
      if (!has && boxFor && !kindOf(boxFor)) hideBox();   // (an autofill list may be open on a page with no sign-in)
      fill();
    }, 350);
  };

  // ---- choosing among the saved accounts (the list under the sign-in field, like Chrome's) ----
  // Drawn inside a closed box the website's own scripts cannot look into, and it answers only to real clicks.
  let box = null;
  let boxFor = null;
  function hideBox() { if (box) { try { box.remove(); } catch { /* gone */ } } box = null; boxFor = null; }
  const place = () => {
    if (!box || !boxFor) return;
    if (!boxFor.isConnected || !visible(boxFor)) { hideBox(); return; }
    const r = boxFor.getBoundingClientRect();
    const w = Math.min(Math.max(r.width, 260), 380);
    const h = box.getBoundingClientRect().height || 0;
    const below = r.bottom + 4 + h <= window.innerHeight || r.top < h + 8;
    box.style.left = `${Math.max(8, Math.min(r.left, window.innerWidth - w - 8))}px`;
    box.style.top = `${below ? r.bottom + 4 : r.top - h - 4}px`;
    box.style.width = `${w}px`;
  };
  const use = (c) => {
    const f = fields();
    if (f.user && c.username) setValue(f.user, c.username);
    if (f.pass) { setValue(f.pass, c.password); try { ipcRenderer.send('gbt-pw-used', c.username); } catch { /* closing */ } }
    hideBox();
  };
  /** The list under a field: rows are [{ main, sub, pick }]. */
  const drawBox = (field, title, list) => {
    hideBox();
    const host = document.createElement('div');
    host.style.cssText = 'all:initial;position:fixed;z-index:2147483647;left:0;top:0;';
    const root = host.attachShadow({ mode: 'closed' });
    const card = document.createElement('div');
    card.style.cssText = 'box-sizing:border-box;width:100%;background:#fff;color:#1f1b2e;border:1px solid #ddd6f3;border-radius:12px;box-shadow:0 12px 32px rgba(40,20,90,.28);overflow:hidden;font:14px/1.3 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;';
    const head = document.createElement('div');
    head.textContent = title;
    head.style.cssText = 'padding:8px 12px;font-size:11px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:#fff;background:#4c2889;white-space:nowrap;';
    card.appendChild(head);
    const rows = document.createElement('div');
    rows.style.cssText = 'max-height:232px;overflow-y:auto;';
    list.forEach((c) => {
      const row = document.createElement('div');
      row.style.cssText = 'display:flex;align-items:center;gap:10px;padding:9px 12px;cursor:pointer;';
      const dot = document.createElement('div');
      dot.textContent = (c.main || '?').trim().charAt(0).toUpperCase() || '?';
      dot.style.cssText = 'flex:none;width:28px;height:28px;border-radius:50%;background:#ede7fb;color:#4c2889;font-weight:700;display:flex;align-items:center;justify-content:center;';
      const text = document.createElement('div');
      text.style.cssText = 'min-width:0;flex:1;';
      const name = document.createElement('div');
      name.textContent = c.main;
      name.style.cssText = 'font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;';
      const sub = document.createElement('div');
      sub.textContent = c.sub || '';
      sub.style.cssText = 'font-size:12px;color:#7a7391;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;';
      text.appendChild(name); text.appendChild(sub);
      row.appendChild(dot); row.appendChild(text);
      row.addEventListener('mouseenter', () => { row.style.background = '#f4f0fd'; });
      row.addEventListener('mouseleave', () => { row.style.background = ''; });
      // mousedown, so the field keeps the cursor; only a real press of the mouse counts
      row.addEventListener('mousedown', (e) => { e.preventDefault(); e.stopPropagation(); if (e.isTrusted && e.button === 0) c.pick(); }, true);
      rows.appendChild(row);
    });
    card.appendChild(rows);
    root.appendChild(card);
    (document.body || document.documentElement).appendChild(host);
    box = host; boxFor = field;
    place();
  };
  const showBox = async (field) => {
    const list = await load();
    if (!list.length || document.activeElement !== field) return false;
    if (box && boxFor === field) return true;
    drawBox(field, 'Saved passwords', list.map((c) => ({ main: c.username || 'No username', sub: '••••••••', pick: () => use(c) })));
    return true;
  };

  // ---- autofill: payment cards, contact info, identity documents, travel numbers ----
  const TITLES = { card: 'Payment methods', contact: 'Contact info', id: 'Identity docs', travel: 'Travel' };
  const AC = {
    name: ['contact', 'name'], 'given-name': ['contact', 'first'], 'family-name': ['contact', 'last'], email: ['contact', 'email'],
    tel: ['contact', 'phone'], 'tel-national': ['contact', 'phone'], organization: ['contact', 'company'],
    'street-address': ['contact', 'line1'], 'address-line1': ['contact', 'line1'], 'address-line2': ['contact', 'line2'],
    'address-level2': ['contact', 'city'], 'address-level1': ['contact', 'state'], 'postal-code': ['contact', 'zip'],
    country: ['contact', 'country'], 'country-name': ['contact', 'country'],
    'cc-name': ['card', 'name'], 'cc-number': ['card', 'number'], 'cc-exp': ['card', 'exp'], 'cc-exp-month': ['card', 'month'], 'cc-exp-year': ['card', 'year'],
  };
  const RULES = [
    [/cvv|cvc|csc|security.?code|card.?code|otp|captcha|coupon|promo|search|password/, null],          // never filled
    [/card.?(number|num|no)\b|cc.?(number|num|no)\b|cardnumber|ccnumber/, ['card', 'number']],
    [/name.?on.?card|card.?holder|cc.?name|cardname/, ['card', 'name']],
    [/exp\w*.?(month|mm)\b|cc.?month|card.?month/, ['card', 'month']],
    [/exp\w*.?(year|yy|yyyy)\b|cc.?year|card.?year/, ['card', 'year']],
    [/expir|exp.?date|cc.?exp|card.?exp|\bmm ?\/ ?yy/, ['card', 'exp']],
    [/passport/, ['id', 'number', 'Passport']],
    [/driv\w*.?licen[cs]e|licen[cs]e.?(number|num|no)\b|\bdl.?(number|num|no)\b/, ['id', 'number', 'Driving licence']],
    [/national.?id|aadhaa?r|\bpan.?(number|num|no|card)\b|identity.?(number|num|no)\b|id.?card.?(number|num|no)\b/, ['id', 'number', 'National ID']],
    [/frequent.?fl[iy]|loyalty|mileage|miles.?(number|num|no)\b|ffn|membership.?(number|num|no)\b/, ['travel', 'number', 'Frequent flyer']],
    [/known.?travel|\bktn\b|trusted.?travel/, ['travel', 'number', 'Known traveller number']],
    [/redress/, ['travel', 'number', 'Redress number']],
    [/licen[cs]e.?plate|number.?plate|plate.?(number|num|no)\b|vehicle.?(number|num|no|reg)|registration.?(number|num|no)\b/, ['travel', 'number', 'Vehicle']],
    [/first.?name|fname|given.?name|forename/, ['contact', 'first']],
    [/last.?name|lname|surname|family.?name/, ['contact', 'last']],
    [/full.?name|your.?name|contact.?name|\bname\b/, ['contact', 'name']],
    [/e-?mail/, ['contact', 'email']],
    [/phone|mobile|\btel\b|contact.?(number|num|no)\b/, ['contact', 'phone']],
    [/company|organi[sz]ation|business.?name/, ['contact', 'company']],
    [/address.?(line)?.?2|apartment|\bapt\b|suite|landmark/, ['contact', 'line2']],
    [/address|street/, ['contact', 'line1']],
    [/city|town|district/, ['contact', 'city']],
    [/state|province|region/, ['contact', 'state']],
    [/zip|postal|post.?code|pin.?code|pincode/, ['contact', 'zip']],
    [/country/, ['contact', 'country']],
  ];
  const fillable = (el) => {
    if (!el || !visible(el)) return false;
    if (el.tagName === 'SELECT') return true;
    return el.tagName === 'INPUT' && ['text', 'email', 'tel', 'number', ''].includes(String(el.getAttribute('type') || '').toLowerCase());
  };
  const labelOf = (el) => {
    let t = '';
    try { if (el.labels && el.labels[0]) t = el.labels[0].textContent || ''; } catch { /* no label */ }
    return t.slice(0, 80);
  };
  /** What a field asks for: { kind, key, type } or null. */
  const kindOf = (el) => {
    if (!fillable(el)) return null;
    const tokens = String(el.getAttribute('autocomplete') || '').toLowerCase().split(/\s+/).filter(Boolean);
    const last = tokens[tokens.length - 1] || '';
    if (last === 'cc-csc' || /password|one-time-code/.test(last)) return null;
    if (AC[last]) return { kind: AC[last][0], key: AC[last][1] };
    const text = `${el.name || ''} ${el.id || ''} ${el.getAttribute('aria-label') || ''} ${el.placeholder || ''} ${labelOf(el)}`
      .replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().replace(/[_\-.\[\]]+/g, ' ');
    for (const [re, to] of RULES) if (re.test(text)) return to ? { kind: to[0], key: to[1], type: to[2] } : null;
    return null;
  };
  const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
  /** The text for one field, from a saved item: a list of ways to write it (the first is typed, any can match a menu). */
  const valuesFor = (c, f, el) => {
    const v = (x) => String(x || '').trim();
    if (c.kind === 'contact') {
      const parts = v(f.name).split(/\s+/).filter(Boolean);
      if (c.key === 'first') return [parts[0] || ''];
      if (c.key === 'last') return [parts.length > 1 ? parts.slice(1).join(' ') : ''];
      return [v(f[c.key])];
    }
    if (c.kind === 'card') {
      const mm = v(f.month); const yyyy = v(f.year);
      if (c.key === 'month') return mm ? [mm, String(Number(mm)), MONTHS[Number(mm) - 1], MONTHS[Number(mm) - 1].slice(0, 3)] : [''];
      if (c.key === 'year') return yyyy ? (el.maxLength === 2 ? [yyyy.slice(-2), yyyy] : [yyyy, yyyy.slice(-2)]) : [''];
      if (c.key === 'exp') return mm && yyyy ? [(el.maxLength === 7 || /yyyy/i.test(el.placeholder || '')) ? `${mm}/${yyyy}` : `${mm}/${yyyy.slice(-2)}`] : [''];
      return [v(f[c.key])];
    }
    return [v(f.number)];
  };
  const put = (el, values) => {
    const list = values.filter(Boolean);
    if (!list.length) return;
    if (el.tagName === 'SELECT') {
      const want = list.map((x) => x.toLowerCase());
      const opt = [...el.options].find((o) => want.includes(String(o.value).trim().toLowerCase()) || want.includes(String(o.textContent).trim().toLowerCase()))
        || [...el.options].find((o) => want.some((w) => w.length > 2 && String(o.textContent).trim().toLowerCase().startsWith(w)));
      if (!opt) return;
      try { el.value = opt.value; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); } catch { /* the page replaced it */ }
      return;
    }
    setValue(el, list[0]);
  };
  const useItem = async (field, c, id) => {
    hideBox();
    let got = null;
    try { got = await ipcRenderer.invoke('gbt-af-get', id); } catch { /* closing */ }
    if (!got || !got.fields || got.kind !== c.kind) return;
    if (c.kind === 'id' || c.kind === 'travel') { put(field, valuesFor(c, got.fields, field)); return; }   // one number, one field
    // the rest of the same form: empty fields only, and the one that was clicked
    const all = [...scopeOf(field).querySelectorAll('input, select')];
    for (const el of all) {
      const k = kindOf(el);
      if (!k || k.kind !== c.kind) continue;
      if (el !== field && el.tagName !== 'SELECT' && el.value) continue;
      put(el, valuesFor(k, got.fields, el));
    }
  };
  const lists = {};   // kind → { at, rows }
  const showFill = async (field) => {
    const c = kindOf(field);
    if (!c) return;
    let l = lists[c.kind];
    if (!l || Date.now() - l.at > 20000) {
      let rows = [];
      try { rows = await ipcRenderer.invoke('gbt-af-list', c.kind); } catch { rows = []; }
      l = lists[c.kind] = { at: Date.now(), rows: Array.isArray(rows) ? rows : [] };
    }
    const typed = c.type ? l.rows.filter((r) => r.type === c.type) : l.rows;
    const rows = typed.length ? typed : l.rows;
    if (!rows.length || document.activeElement !== field) return;
    if (box && boxFor === field) return;
    drawBox(field, TITLES[c.kind], rows.map((r) => ({ main: r.title || TITLES[c.kind], sub: r.sub || '', pick: () => useItem(field, c, r.id) })));
  };
  const signInField = (el) => {
    if (!el || el.tagName !== 'INPUT') return false;
    const f = fields();
    return el === f.user || el === f.pass;
  };

  // ---- offering to save ----
  const here = location.origin;  // read now: by the time the app hears the offer, signing in may have opened another page
  let lastSent = '';
  const offer = () => {
    try {
      const all = [...document.querySelectorAll('input[type="password"]')].filter((p) => p.value);
      const f = fields();
      const pass = (f.pass && f.pass.value ? f.pass : null) || all[0];
      const user = f.user && f.user.value ? f.user.value.trim() : '';
      if (!pass) { if (user) ipcRenderer.send('gbt-pw-user', user.slice(0, 200), here); return; }  // step one of two: remember the name
      const password = pass.value;
      if (!password || password.length > 500) return;
      const key = `${user}\n${password}`;
      if (key === lastSent) return;
      lastSent = key;
      ipcRenderer.send('gbt-pw-offer', { username: user.slice(0, 200), password, origin: here });
    } catch { /* nothing to offer */ }
  };

  const start = () => {
    soon();
    try { new MutationObserver(soon).observe(document.documentElement, { childList: true, subtree: true }); } catch { /* no page */ }
    document.addEventListener('input', (e) => { if (e.isTrusted && e.target && e.target.tagName === 'INPUT') { touched = true; hideBox(); } }, true);
    // the list of saved accounts opens when a sign-in field is clicked or reached with Tab
    // (a field that asks for a card, an address, a document or a travel number offers the saved autofill instead)
    const open = async (e) => {
      const el = e.target;
      if (!e.isTrusted || !el || (el.tagName !== 'INPUT' && el.tagName !== 'SELECT')) return;
      if (signInField(el)) { if (await showBox(el)) return; if (fields().pass) return; }   // a sign-in form: passwords only
      if (el.tagName === 'INPUT') showFill(el);
    };
    document.addEventListener('focusin', open, true);
    document.addEventListener('click', open, true);
    document.addEventListener('focusout', () => setTimeout(() => { if (box && document.activeElement !== boxFor) hideBox(); }, 120), true);
    document.addEventListener('mousedown', (e) => { if (box && e.target !== boxFor && e.target !== box) hideBox(); }, true);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' || e.key === 'Tab') hideBox(); }, true);
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    document.addEventListener('submit', offer, true);
    document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target && e.target.tagName === 'INPUT') offer(); }, true);
    document.addEventListener('click', (e) => {
      const b = e.target && e.target.closest ? e.target.closest('button, input[type="submit"], [role="button"]') : null;
      if (b) offer();
    }, true);
    window.addEventListener('pagehide', offer, true);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true }); else start();
})();
