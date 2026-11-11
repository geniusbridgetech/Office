/**
 * GBT Apply Assistant — form filler (runs inside the job page, every frame).
 * Fills EMPTY fields from the candidate bundle, highlights what it did, never submits and never
 * touches password fields. Exposes window.GBTFiller.run(bundle) and .collect().
 */
(function () {
  if (window.GBTFiller) return;
  const M = window.GBTMatcher;
  const norm = (v) => M.norm(v);
  const COLORS = { filled: '#16a34a', check: '#d97706', needs: '#dc2626' };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const text = (el) => (el ? String(el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim() : '');
  const visible = (el) => !!(el && el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden');

  let lastReport = null;
  let lastBundle = null;

  // ---------- question / label discovery ----------
  const byIds = (ids) => String(ids || '').split(/\s+/).map((id) => document.getElementById(id)).filter(Boolean).map(text).join(' ');

  function questionFor(el, { group = false } = {}) {
    if (el.getAttribute('aria-labelledby')) {
      const t = byIds(el.getAttribute('aria-labelledby'));
      if (t) return t;
    }
    if (!group && el.getAttribute('aria-label')) return el.getAttribute('aria-label');
    if (!group && el.id) {
      const lab = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
      if (lab && text(lab)) return text(lab);
    }
    if (!group) {
      const parentLabel = el.closest('label');
      if (parentLabel) {
        const clone = parentLabel.cloneNode(true);
        clone.querySelectorAll('input,select,textarea,option').forEach((n) => n.remove());
        if (text(clone)) return text(clone);
      }
    }
    // Group question: fieldset legend, ARIA group, or the nearest container's leading text
    const fs = el.closest('fieldset');
    if (fs) {
      const legend = fs.querySelector('legend');
      if (legend && text(legend)) return text(legend);
    }
    const grp = el.closest('[role="radiogroup"],[role="group"]');
    if (grp) {
      if (grp.getAttribute('aria-labelledby')) { const t = byIds(grp.getAttribute('aria-labelledby')); if (t) return t; }
      if (grp.getAttribute('aria-label')) return grp.getAttribute('aria-label');
    }
    // Walk up to the question text. For a group, start above the list of choices and skip the choices' own labels.
    let node = el.parentElement;
    if (group) {
      const list = el.closest('ul, ol, [role="radiogroup"], [role="group"]');
      node = (list || el.closest('label') || el).parentElement;
    }
    const choiceLabels = group && el.name ? new Set([...document.querySelectorAll(`input[name="${CSS.escape(el.name)}"]`)].map((i) => norm(optionLabel(i)))) : null;
    for (let depth = 0; node && depth < 6; depth++, node = node.parentElement) {
      const cands = node.querySelectorAll(':scope > label, :scope > legend, :scope > [data-automation-id*="formLabel"], :scope > [class*="label"], :scope > [class*="question"], :scope > h3, :scope > h4, :scope > p, :scope > span');
      for (const q of cands) {
        const t = text(q);
        if (q.contains(el) || t.length < 2 || (choiceLabels && choiceLabels.has(norm(t)))) continue;
        return t.slice(0, 400);
      }
    }
    return el.getAttribute('placeholder') || el.getAttribute('name') || '';
  }

  const optionLabel = (input) => {
    if (input.id) {
      const lab = document.querySelector(`label[for="${CSS.escape(input.id)}"]`);
      if (lab) return text(lab);
    }
    const parent = input.closest('label');
    if (parent) return text(parent);
    return input.getAttribute('aria-label') || input.value || text(input.parentElement);
  };

  // ---------- setting values the way frameworks (React/Angular) notice ----------
  function setNativeValue(el, value) {
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
    el.focus();
    setter.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    el.dispatchEvent(new Event('blur', { bubbles: true }));
  }
  const clickLikeUser = (el) => {
    ['pointerdown', 'mousedown', 'pointerup', 'mouseup'].forEach((t) => el.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true, view: window })));
    el.click();
  };

  // ---------- highlighting ----------
  function mark(el, status, note) {
    if (!el) return;
    if (!el.dataset.gbtOutline) el.dataset.gbtOutline = el.style.outline || 'none';
    el.style.outline = `2px solid ${COLORS[status]}`;
    el.style.outlineOffset = '2px';
    el.dataset.gbtStatus = status;
    if (note) el.title = `GBT Apply Assistant: ${note}`;
  }
  function clearMarks() {
    document.querySelectorAll('[data-gbt-status]').forEach((el) => {
      el.style.outline = el.dataset.gbtOutline === 'none' ? '' : el.dataset.gbtOutline;
      delete el.dataset.gbtStatus;
      delete el.dataset.gbtOutline;
    });
  }

  const isEmpty = (el) => {
    if (el.type === 'file') return !(el.files && el.files.length);
    if (el.tagName === 'SELECT') return el.selectedIndex <= 0 || /^(select|choose|--|please)/i.test(el.options[el.selectedIndex]?.text || '');
    return !String(el.value || '').trim();
  };

  async function dataUrlToFile(dataUrl, name) {
    const res = await fetch(dataUrl);
    const blob = await res.blob();
    return new File([blob], name || 'resume.pdf', { type: blob.type || 'application/pdf' });
  }

  async function pickFromListbox(trigger, answer, ctx) {
    clickLikeUser(trigger);
    await sleep(450);
    const options = [...document.querySelectorAll('[role="option"]')].filter(visible);
    const idx = M.chooseOption(answer, options.map(text), ctx);
    if (idx < 0) {
      trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      return false;
    }
    clickLikeUser(options[idx]);
    await sleep(150);
    return true;
  }

  // ---------- searchable dropdowns (react-select on Greenhouse/Lever/Ashby, ARIA comboboxes) ----------
  const comboControl = (el) => el.closest('[class*="select__control"],[class*="-control"],[role="group"]') || el.parentElement;
  const comboHasValue = (el) => {
    const c = el.closest('[class*="select__control"],[class*="-control"]');
    return !!(c && c.querySelector('[class*="single-value"],[class*="singleValue"],[class*="multi-value"],[class*="multiValue"]'));
  };
  // Options that belong to THIS combobox (not e.g. a hidden phone-country list elsewhere on the page)
  function comboOptions(el) {
    const ids = [el.getAttribute('aria-controls'), el.getAttribute('aria-owns')].filter(Boolean);
    for (const id of ids) {
      const box = document.getElementById(id);
      if (box) { const o = [...box.querySelectorAll('[role="option"]')].filter(visible); if (o.length) return o; }
    }
    if (el.id) {
      const o = [...document.querySelectorAll(`[id^="react-select-${CSS.escape(el.id)}-option-"]`)].filter(visible);
      if (o.length) return o;
    }
    return [...document.querySelectorAll('[role="listbox"] [role="option"], [class*="select__menu"] [role="option"], [class*="-menu"] [class*="-option"]')].filter(visible);
  }
  function pressDown(target) {
    const r = target.getBoundingClientRect();
    const o = { bubbles: true, cancelable: true, button: 0, buttons: 1, clientX: r.left + 4, clientY: r.top + 4, view: window };
    target.dispatchEvent(new PointerEvent('pointerdown', o));
    target.dispatchEvent(new MouseEvent('mousedown', o));
    target.dispatchEvent(new MouseEvent('mouseup', o));
    target.dispatchEvent(new MouseEvent('click', o));
  }
  function typeInto(el, value) {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setter.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true })); // no blur: that would close the menu
  }
  async function pickCombobox(el, answer, ctx) {
    const ctrl = comboControl(el);
    el.focus();
    pressDown(ctrl.querySelector('[class*="value-container"],[class*="ValueContainer"]') || ctrl);
    await sleep(300);
    let options = comboOptions(el);
    let idx = M.chooseOption(answer, options.map(text), ctx);
    if (idx < 0) {
      // Long lists (countries, schools) only show what you search for
      typeInto(el, String(answer).slice(0, 40));
      await sleep(600);
      options = comboOptions(el);
      idx = M.chooseOption(answer, options.map(text), ctx);
    }
    if (idx < 0) {
      typeInto(el, '');
      el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      return null;
    }
    const chosen = text(options[idx]);
    pressDown(options[idx]);
    await sleep(200);
    return chosen;
  }

  // ---------- main fill ----------
  const isRequired = (el, q) => !!(el && (el.required || el.getAttribute('aria-required') === 'true' || el.closest('[aria-required="true"],.required-field,[class*="required"]'))) || /[*✱]|\(required\)/i.test(String(q || ''));
  let pending = [];   // unanswered questions (for the paid AI option), with their elements
  let lastOpts = {};

  /**
   * Fill the page. opts.autoConsent = the candidate authorized GBT to accept application terms for them
   * (only used by Auto Apply, and only when the profile says so).
   */
  async function run(bundle, opts = {}) {
    lastBundle = bundle;
    lastOpts = opts;
    pending = [];
    clearMarks();
    const mayConsent = !!opts.autoConsent && bundle.profile && bundle.profile.auto_submit_consent === 'Yes';
    const values = { profile: bundle.profile || {}, derived: bundle.derived || {}, answers: (bundle.answers || []).slice().sort((a, b) => b.priority - a.priority) };
    const report = { filled: [], check: [], needs: [], skipped: 0 };
    const typed = [];
    const record = (bucket, el, question, answer, note, required) => {
      const item = { question: String(question || '').slice(0, 300), answer: answer || '', note: note || '', required: required === undefined ? isRequired(el, question) : !!required };
      report[bucket].push(item);
      Object.defineProperty(item, 'el', { value: el, enumerable: false });
      if (bucket === 'filled' && el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') && el.type !== 'file') typed.push({ el, item });
      mark(el, bucket === 'filled' ? 'filled' : bucket === 'check' ? 'check' : 'needs', note || (answer ? `filled "${answer}"` : ''));
      return item;
    };
    // An unanswered question the paid AI may answer later
    const askLater = (kind, el, q, options, required, extra = {}) => {
      const item = record('needs', kind === 'radio' ? (el.closest('fieldset') || el) : el, q, '', 'No answer in the question bank', required);
      pending.push({ id: pending.length, kind, el, q, options: options || [], required, item, ...extra });
    };

    // 1) Radio groups & checkbox groups (one question, several choices)
    const groups = new Map();
    document.querySelectorAll('input[type="radio"], input[type="checkbox"]').forEach((inp) => {
      if (!visible(inp) && !visible(inp.closest('label') || inp.parentElement)) return;
      const key = (inp.type === 'radio' ? 'r:' : 'c:') + (inp.name || questionFor(inp, { group: true }));
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(inp);
    });
    for (const [key, inputs] of groups) {
      const isRadio = key.startsWith('r:');
      const single = !isRadio && inputs.length === 1;
      const q = single ? optionLabel(inputs[0]) || questionFor(inputs[0]) : questionFor(inputs[0], { group: true });
      if (inputs.some((i) => i.checked)) { report.skipped++; continue; }
      const d = M.decide({ label: q, type: single ? 'checkbox' : 'radio', isLong: q.length > 45 }, values);
      const groupRequired = inputs.some((i) => isRequired(i)) || /[*✱]|required/i.test(q);
      if (d.kind === 'consent') {
        if (mayConsent && single) { clickLikeUser(inputs[0]); record('check', inputs[0], q, 'Accepted', 'Accepted for the candidate (authorized auto-submit)', true); continue; }
        if (mayConsent && !single) {
          const idx = inputs.map(optionLabel).findIndex((o) => /^(yes|i agree|i accept|i acknowledge|i consent|i certify|i understand|agree|accept)/i.test(o.trim()));
          if (idx >= 0) { clickLikeUser(inputs[idx]); record('check', inputs[idx], q, optionLabel(inputs[idx]), 'Accepted for the candidate (authorized auto-submit)', true); continue; }
        }
        record('needs', inputs[0].closest('label') || inputs[0], q, '', 'Please read and confirm this yourself', groupRequired);
        continue;
      }
      if (!d.answer) {
        if (d.kind === 'none' && !single) askLater('radio', inputs[0], q, inputs.map(optionLabel), groupRequired, { inputs });
        else if (d.kind !== 'none' || groupRequired) record('needs', inputs[0].closest('fieldset') || inputs[0], q, '', d.missing ? `Add "${d.missing}" to the profile` : 'No answer in the question bank', groupRequired);
        continue;
      }
      if (single) {
        if (/^yes\b/i.test(d.answer)) { clickLikeUser(inputs[0]); record('filled', inputs[0], q, 'Yes'); }
        else record('check', inputs[0], q, d.answer, 'Left unticked — check');
        continue;
      }
      const idx = M.chooseOption(d.answer, inputs.map(optionLabel), { question: q, ...values });
      if (idx >= 0) { clickLikeUser(inputs[idx]); record('filled', inputs[idx], q, optionLabel(inputs[idx])); }
      else record('needs', inputs[0].closest('fieldset') || inputs[0], q, d.answer, `No choice matches "${d.answer}"`);
    }

    // 2) Text fields, selects, file uploads, custom dropdowns
    const controls = [...document.querySelectorAll('input, textarea, select, button[aria-haspopup="listbox"]')].filter((el) => {
      if (el.type === 'file') return true;
      if (['hidden', 'submit', 'button', 'image', 'reset', 'password', 'radio', 'checkbox', 'search'].includes(el.type) && el.tagName !== 'BUTTON') return false;
      if (el.disabled || el.readOnly) return false;
      if (el.getAttribute('aria-hidden') === 'true' || (el.tabIndex < 0 && !el.id && !el.name)) return false;
      return visible(el);
    });

    for (const el of controls) {
      const q = questionFor(el);
      const isListbox = el.tagName === 'BUTTON';
      const isCombo = el.getAttribute('role') === 'combobox' && el.tagName === 'INPUT';
      if (!isListbox && (isCombo ? comboHasValue(el) : !isEmpty(el))) { report.skipped++; continue; }
      if (isListbox && !/^(select|choose)/i.test(text(el)) && text(el)) { report.skipped++; continue; }

      const d = M.decide({
        label: q, name: el.name, id: el.id, placeholder: el.placeholder, autocomplete: el.getAttribute('autocomplete'),
        type: el.type === 'file' ? 'file' : el.tagName === 'SELECT' ? 'select' : 'text', isLong: q.length > 45 || el.tagName === 'TEXTAREA',
      }, values);

      if (d.kind === 'skip') { report.skipped++; continue; }
      if (d.kind === 'resume') {
        if (!bundle.resume?.data_url) { record('needs', el.closest('div') || el, q, '', 'No resume in the candidate file'); continue; }
        try {
          const file = await dataUrlToFile(bundle.resume.data_url, bundle.resume.name);
          const dt = new DataTransfer();
          dt.items.add(file);
          el.files = dt.files;
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
          record('filled', visible(el) ? el : el.parentElement, q || 'Resume', bundle.resume.name);
        } catch (e) {
          record('needs', el.parentElement, q || 'Resume', '', 'Could not attach the resume — upload it by hand');
        }
        continue;
      }
      if (d.kind === 'consent') {
        if (mayConsent) {
          // e-signature box: the candidate's full name; consent selects / dropdowns: the "agree" choice
          if (el.tagName !== 'SELECT' && !isListbox && !isCombo && /signature|sign/i.test(q)) { setNativeValue(el, values.derived.full_name || ''); record('check', el, q, values.derived.full_name, 'Signed with the candidate\'s name (authorized auto-submit)', true); continue; }
          if (el.tagName === 'SELECT') {
            const idx = [...el.options].findIndex((o) => /^(yes|i agree|i accept|i acknowledge|i consent|i certify|i understand|agree|accept)/i.test(o.text.trim()));
            if (idx > 0 || (idx === 0 && el.options.length === 1)) { setNativeValue(el, el.options[idx].value); record('check', el, q, el.options[idx].text, 'Accepted for the candidate (authorized auto-submit)', true); continue; }
          }
          if (isCombo) {
            const picked = await pickCombobox(el, 'Yes', { question: q, ...values });
            if (picked) { record('check', comboControl(el), q, picked, 'Accepted for the candidate (authorized auto-submit)', true); continue; }
          }
        }
        record('needs', el, q, '', 'Please read and confirm this yourself');
        continue;
      }
      if (d.kind === 'none') {
        const req = isRequired(el, q);
        const kind = el.tagName === 'SELECT' ? 'select' : isCombo ? 'combo' : isListbox ? 'listbox' : el.tagName === 'TEXTAREA' ? 'textarea' : 'text';
        const options = el.tagName === 'SELECT' ? [...el.options].map((o) => o.text).filter((t, i) => i > 0 || !/^(select|choose|--|please)/i.test(t)) : [];
        if (req || kind === 'textarea' || options.length) askLater(kind, kind === 'combo' ? comboControl(el) : el, q, options, req, { input: el, maxLength: el.maxLength > 0 ? el.maxLength : null });
        continue;
      }
      if (!d.answer) { record('needs', el, q, '', `Add "${d.missing}" to the candidate profile`); continue; }

      if (el.tagName === 'SELECT') {
        const idx = M.chooseOption(d.answer, [...el.options].map((o) => o.text), { question: q, ...values });
        if (idx >= 0) { setNativeValue(el, el.options[idx].value); record('filled', el, q, el.options[idx].text); }
        else record('needs', el, q, d.answer, `No option matches "${d.answer}"`);
      } else if (isListbox) {
        const okPick = await pickFromListbox(el, d.answer, { question: q, ...values });
        okPick ? record('check', el, q, d.answer, 'Custom dropdown — please check') : record('needs', el, q, d.answer, `No option matches "${d.answer}"`);
      } else if (isCombo) {
        const picked = await pickCombobox(el, d.answer, { question: q, ...values });
        if (picked) record(d.kind === 'bank' && d.entry && d.entry.priority < 40 ? 'check' : 'filled', comboControl(el), q, picked);
        else record('needs', comboControl(el), q, d.answer, `No choice matches "${d.answer}"`);
      } else if (el.type === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(d.answer)) {
        record('needs', el, q, d.answer, 'Enter this date by hand');
      } else {
        let v = d.answer;
        if (el.type === 'number' || el.inputMode === 'numeric') v = String(v).replace(/[^\d.]/g, '');
        setNativeValue(el, v);
        record(d.kind === 'bank' && d.entry && d.entry.priority < 40 ? 'check' : 'filled', el, q, v);
      }
    }

    // Some boxes (location / company search) clear what was typed unless a suggestion is picked
    if (typed.length) {
      await sleep(400);
      for (const { el, item } of typed) {
        if (String(el.value || '').trim()) continue;
        report.filled.splice(report.filled.indexOf(item), 1);
        item.note = `Type "${item.answer}" and pick it from the list`;
        report.needs.push(item);
        mark(el, 'needs', item.note);
      }
    }

    lastReport = report;
    if (window === window.top || report.filled.length + report.check.length + report.needs.length > 0) renderPanel(bundle, report);
    return summary(report);
  }

  const summary = (r) => ({
    filled: r.filled.length, check: r.check.length, needs: r.needs.length, skipped: r.skipped,
    requiredNeeds: r.needs.filter((x) => x.required).length,
    needsList: r.needs.slice(0, 30).map((x) => x.question + (x.note ? ` — ${x.note}` : '') + (x.required ? '' : ' (optional)')),
    // Unanswered questions, for the paid AI option (no page elements, just text)
    pending: pending.filter((p) => report_has(r, p.item)).map((p) => ({ id: p.id, kind: p.kind, question: p.q, options: p.options.slice(0, 60), required: p.required, maxLength: p.maxLength || null })),
  });
  const report_has = (r, item) => r.needs.includes(item);

  /** Fill answers that came back from the paid AI. answers: [{ id, answer, confident }] */
  async function applyAnswers(answers, { trust = false } = {}) {
    const r = lastReport;
    if (!r) return null;
    const values = { profile: lastBundle.profile || {}, derived: lastBundle.derived || {}, answers: [] };
    for (const a of answers || []) {
      const p = pending.find((x) => x.id === a.id);
      if (!p || !report_has(r, p.item) || !String(a.answer || '').trim()) continue;
      const answer = String(a.answer).trim();
      let shown = null;
      if (p.kind === 'radio') {
        const idx = M.chooseOption(answer, p.inputs.map(optionLabel));
        if (idx >= 0) { clickLikeUser(p.inputs[idx]); shown = optionLabel(p.inputs[idx]); }
      } else if (p.kind === 'select') {
        const idx = M.chooseOption(answer, [...p.input.options].map((o) => o.text));
        if (idx >= 0) { setNativeValue(p.input, p.input.options[idx].value); shown = p.input.options[idx].text; }
      } else if (p.kind === 'combo') {
        shown = await pickCombobox(p.input, answer, { question: p.q, ...values });
      } else if (p.kind === 'listbox') {
        if (await pickFromListbox(p.input, answer, {})) shown = answer;
      } else {
        const v = p.maxLength ? answer.slice(0, p.maxLength) : answer;
        setNativeValue(p.input, v);
        shown = v;
      }
      if (!shown) continue;
      r.needs.splice(r.needs.indexOf(p.item), 1);
      const item = { question: p.q, answer: shown, note: 'Answered by AI — please check', required: p.required, ai: true };
      (trust && a.confident ? r.filled : r.check).push(item);
      mark(p.el, trust && a.confident ? 'filled' : 'check', item.note);
    }
    renderPanel(lastBundle, r);
    return summary(r);
  }

  /** Job title, company and the job description text (for the paid AI option). */
  function jobContext() {
    const meta = (n) => document.querySelector(`meta[property="${n}"],meta[name="${n}"]`)?.content || '';
    const main = document.querySelector('#content, .job-description, [class*="description"], main, article') || document.body;
    return {
      url: location.href,
      title: (text(document.querySelector('h1')) || meta('og:title') || document.title || '').slice(0, 250),
      company: (meta('og:site_name') || '').slice(0, 250),
      description: text(main).slice(0, 12000),
    };
  }

  /** Things only a person can do: CAPTCHA challenges and sign-in walls. */
  function blockers() {
    const shown = (el) => el && visible(el) && el.getBoundingClientRect().width > 60 && el.getBoundingClientRect().height > 60;
    const captcha = [...document.querySelectorAll('iframe[src*="recaptcha/api2/bframe"], iframe[src*="recaptcha/enterprise/bframe"], iframe[src*="hcaptcha.com"], iframe[src*="challenges.cloudflare.com"], .cf-turnstile, #px-captcha')].some(shown);
    const login = [...document.querySelectorAll('input[type="password"]')].some(visible);
    const list = [];
    if (captcha) list.push('CAPTCHA — finish it by hand');
    if (login) list.push('The site asks to sign in or create an account');
    return list;
  }

  /** Find the button that sends the application. Never clicks anything here. */
  function findSubmit() {
    const btns = [...document.querySelectorAll('button, input[type="submit"], [role="button"]')].filter(visible).filter((b) => !b.disabled);
    const label = (b) => (b.value || text(b) || b.getAttribute('aria-label') || '').trim();
    const final = btns.find((b) => /^(submit( (my |your )?application)?|send( my)? application|apply( now)?|submit & apply|complete application)$/i.test(label(b)))
      || btns.find((b) => b.type === 'submit' && /submit|apply/i.test(label(b)));
    if (final) return { el: final, label: label(final), multiStep: false };
    const next = btns.find((b) => /^(next|continue|save (and|&) continue|review)$/i.test(label(b)));
    return next ? { el: null, label: label(next), multiStep: true } : { el: null, label: '', multiStep: false };
  }

  /** Auto Apply only: click the site's own submit button. */
  function submit() {
    const s = findSubmit();
    if (!s.el) return { clicked: false, multiStep: s.multiStep, label: s.label };
    s.el.scrollIntoView({ block: 'center' });
    clickLikeUser(s.el);
    return { clicked: true, label: s.label };
  }

  /** After submitting: did it go through, or did the site complain? */
  function afterSubmit() {
    const errors = [...document.querySelectorAll('[aria-invalid="true"], .error:not(:empty), [class*="error-message"]:not(:empty), [role="alert"]')].filter(visible).map(text).filter((t) => t && t.length < 200).slice(0, 5);
    return { looks_submitted: collect().looks_submitted, errors, blockers: blockers(), url: location.href };
  }

  // ---------- job details for the record ----------
  function collect() {
    const meta = (n) => document.querySelector(`meta[property="${n}"],meta[name="${n}"]`)?.content || '';
    const h1 = text(document.querySelector('h1'));
    const report = lastReport || { filled: [], check: [], needs: [] };
    return {
      url: location.href,
      job_title: (h1 || meta('og:title') || document.title || '').slice(0, 250),
      company: (meta('og:site_name') || '').slice(0, 250),
      answers: [...report.filled, ...report.check].map((x) => ({ q: x.question, a: x.answer })),
      missing: report.needs.map((x) => x.question),
      fields_filled: report.filled.length,
      fields_flagged: report.check.length + report.needs.length,
      looks_submitted: /thank you for (applying|your application)|application (has been |was )?(submitted|received)|we('ve| have) received your application|successfully applied/i.test(text(document.body).slice(0, 20000)),
    };
  }

  // ---------- floating panel (Shadow DOM so the job site's CSS can't break it) ----------
  const LOGO = '<svg viewBox="0 0 128 128" width="22" height="22" aria-hidden="true"><defs><linearGradient id="gbtbg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7240d4"/><stop offset="1" stop-color="#4b2296"/></linearGradient></defs><rect width="128" height="128" rx="28" fill="url(#gbtbg)"/><path d="M38 24h36l18 18v54a8 8 0 0 1-8 8H38a8 8 0 0 1-8-8V32a8 8 0 0 1 8-8z" fill="#fff"/><path d="M74 24v12a6 6 0 0 0 6 6h12z" fill="#d9ccf5"/><rect x="42" y="52" width="34" height="6" rx="3" fill="#c9b8ef"/><rect x="42" y="64" width="26" height="6" rx="3" fill="#c9b8ef"/><circle cx="88" cy="90" r="24" fill="#4b2296"/><circle cx="88" cy="90" r="19" fill="#b04fc6"/><path d="M78.5 90.5l6.5 6.5 13-14" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const PANEL_CSS = `
    :host { all: initial; }
    .p { --bg:#fff; --surface:#f7f6fb; --fg:#1c1830; --muted:#6b6681; --line:#e6e3ef; --brand:#5b2fb8; --brand-h:#4b2296;
         --ok:#157a3b; --ok-s:#e8f6ee; --ok-b:#178343; --warn:#9a5a06; --warn-s:#fdf3e1; --bad:#b42318; --bad-s:#fdecea;
         font: 13px/1.45 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; color: var(--fg); }
    @media (prefers-color-scheme: dark) { .p { --bg:#16131f; --surface:#201c2d; --fg:#ece9f6; --muted:#a39dba; --line:#322d44; --brand:#8b63e8; --brand-h:#7a50dc;
         --ok:#5dd38b; --ok-s:#17301f; --ok-b:#1f8f4c; --warn:#f0b45a; --warn-s:#382a14; --bad:#ff8a7e; --bad-s:#3a1b19; } }
    .card { width: 320px; max-height: 64vh; display: flex; flex-direction: column; background: var(--bg); border: 1px solid var(--line); border-radius: 12px;
            box-shadow: 0 18px 40px -12px rgba(28,24,48,.35), 0 2px 6px rgba(28,24,48,.08); overflow: hidden; }
    .hd { display: flex; align-items: center; gap: 9px; padding: 10px 10px 10px 12px; border-bottom: 1px solid var(--line); }
    .hd svg { flex: none; border-radius: 6px; }
    .ttl { flex: 1; min-width: 0; } .ttl b { display: block; font-size: 13px; font-weight: 650; }
    .ttl small { display: block; font-size: 12px; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .ib { width: 26px; height: 26px; display: grid; place-items: center; border: 0; border-radius: 6px; background: none; color: var(--muted); cursor: pointer; font-size: 16px; line-height: 1; }
    .ib:hover { background: var(--surface); color: var(--fg); }
    .stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; padding: 10px 12px 6px; }
    .st { border-radius: 8px; padding: 7px 9px; } .st b { display: block; font-size: 17px; line-height: 1.2; font-variant-numeric: tabular-nums; } .st span { font-size: 11px; font-weight: 600; }
    .g { background: var(--ok-s); color: var(--ok); } .a { background: var(--warn-s); color: var(--warn); } .r { background: var(--bad-s); color: var(--bad); }
    .note { padding: 2px 12px 8px; color: var(--muted); font-size: 12px; }
    ul { margin: 0; padding: 0 12px 8px; list-style: none; overflow: auto; display: flex; flex-direction: column; gap: 4px; }
    li button { width: 100%; text-align: left; display: block; padding: 7px 9px; border-radius: 7px; border: 1px solid var(--line); background: var(--surface); color: var(--fg); cursor: pointer; font: inherit; font-size: 12px; }
    li button:hover { border-color: var(--bad); }
    li small { display: block; color: var(--bad); margin-top: 2px; }
    .ft { display: grid; grid-template-columns: 1fr 1.4fr; gap: 8px; padding: 10px 12px; border-top: 1px solid var(--line); background: var(--surface); }
    .b { padding: 8px 10px; border-radius: 8px; font: 600 13px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; cursor: pointer; border: 1px solid var(--line); background: var(--bg); color: var(--fg); }
    .b:hover { border-color: var(--muted); }
    .b.s { background: var(--ok-b); border-color: var(--ok-b); color: #fff; } .b.s:hover { filter: brightness(.95); }
    .b:focus-visible, .ib:focus-visible, li button:focus-visible, .pill:focus-visible { outline: 2px solid var(--brand); outline-offset: 1px; }
    .ok { display: none; padding: 8px 12px 0; font-size: 12px; }
    .pill { display: inline-flex; align-items: center; gap: 8px; padding: 6px 12px 6px 6px; border-radius: 999px; border: 1px solid var(--line); background: var(--bg); color: var(--fg);
            box-shadow: 0 8px 22px -8px rgba(28,24,48,.35); cursor: pointer; font: 600 12px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; }
    .pill em { font-style: normal; color: var(--bad); }
  `;

  function renderPanel(bundle, report) {
    let host = document.getElementById('gbt-apply-panel');
    if (!host) {
      host = document.createElement('div');
      host.id = 'gbt-apply-panel';
      host.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:2147483647;';
      host.attachShadow({ mode: 'open' });
      document.documentElement.appendChild(host);
    }
    const s = summary(report);
    const esc = (v) => String(v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const root = host.shadowRoot;
    const minimized = host.dataset.min === '1';
    if (minimized) {
      root.innerHTML = `<style>${PANEL_CSS}</style><div class="p"><button class="pill" id="open" aria-label="Open GBT Apply Assistant">${LOGO}<span>${s.filled} filled${s.needs ? ` · <em>${s.needs} need you</em>` : ''}</span></button></div>`;
      root.getElementById('open').onclick = () => { host.dataset.min = '0'; renderPanel(bundle, report); };
      return;
    }
    root.innerHTML = `<style>${PANEL_CSS}</style>
      <div class="p"><div class="card" role="dialog" aria-label="GBT Apply Assistant">
        <div class="hd">${LOGO}<div class="ttl"><b>GBT Apply Assistant</b><small>${esc(bundle.candidate?.name || '')}</small></div>
          <button class="ib" id="min" title="Minimize" aria-label="Minimize">&#8211;</button><button class="ib" id="x" title="Close" aria-label="Close">&#215;</button></div>
        <div class="stats">
          <div class="st g"><b>${s.filled}</b><span>Filled</span></div>
          <div class="st a"><b>${s.check}</b><span>Check</span></div>
          <div class="st r"><b>${s.needs}</b><span>Need you</span></div>
        </div>
        <div class="note">${report.needs.length ? 'Fix the red fields and check the amber ones, then click the site\'s own Submit button.' : 'All set. Check the form, then click the site\'s own Submit button.'}</div>
        <ul>${report.needs.map((n, i) => `<li><button data-i="${i}">${esc(n.question || 'Field')}<small>${esc(n.note)}</small></button></li>`).join('')}</ul>
        <div class="ok" id="ok" role="status"></div>
        <div class="ft"><button class="b" id="again">Fill again</button><button class="b s" id="log">Log as submitted</button></div>
      </div></div>`;
    root.getElementById('x').onclick = () => host.remove();
    root.getElementById('min').onclick = () => { host.dataset.min = '1'; renderPanel(bundle, report); };
    root.getElementById('again').onclick = () => lastBundle && run(lastBundle);
    root.getElementById('log').onclick = () => {
      const okEl = root.getElementById('ok');
      okEl.style.display = 'block';
      okEl.style.color = 'var(--muted)';
      okEl.textContent = 'Saving…';
      chrome.runtime.sendMessage({ type: 'gbt_log_from_page' }, (res) => {
        okEl.style.color = res?.ok ? 'var(--ok)' : 'var(--bad)';
        okEl.textContent = res?.message || (res?.ok ? 'Saved in GBT Office' : 'Could not save');
      });
    };
    root.querySelectorAll('li button').forEach((btn) => {
      btn.onclick = () => {
        const marked = [...document.querySelectorAll('[data-gbt-status="needs"]')][Number(btn.dataset.i)];
        if (marked) { marked.scrollIntoView({ behavior: 'smooth', block: 'center' }); marked.focus?.(); }
      };
    });
  }

  window.GBTFiller = { run, status: () => (lastReport ? summary(lastReport) : null), collect, clearMarks, applyAnswers, jobContext, blockers, findSubmit, submit, afterSubmit };
})();
