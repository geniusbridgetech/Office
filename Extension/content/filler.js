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
  async function run(bundle) {
    lastBundle = bundle;
    clearMarks();
    const values = { profile: bundle.profile || {}, derived: bundle.derived || {}, answers: (bundle.answers || []).slice().sort((a, b) => b.priority - a.priority) };
    const report = { filled: [], check: [], needs: [], skipped: 0 };
    const typed = [];
    const record = (bucket, el, question, answer, note) => {
      const item = { question: String(question || '').slice(0, 300), answer: answer || '', note: note || '' };
      report[bucket].push(item);
      if (bucket === 'filled' && el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') && el.type !== 'file') typed.push({ el, item });
      mark(el, bucket === 'filled' ? 'filled' : bucket === 'check' ? 'check' : 'needs', note || (answer ? `filled "${answer}"` : ''));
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
      if (d.kind === 'consent') { record('needs', inputs[0].closest('label') || inputs[0], q, '', 'Please read and confirm this yourself'); continue; }
      if (!d.answer) { if (d.kind !== 'none' || /[*✱]|required/i.test(q)) record('needs', inputs[0].closest('fieldset') || inputs[0], q, '', d.missing ? `Add "${d.missing}" to the profile` : 'No answer in the question bank'); continue; }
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
      if (d.kind === 'consent') { record('needs', el, q, '', 'Please read and confirm this yourself'); continue; }
      if (d.kind === 'none') {
        if (el.required || el.getAttribute('aria-required') === 'true' || /[*✱]/.test(q)) record('needs', el, q, '', 'No answer in the question bank');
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
    needsList: r.needs.slice(0, 30).map((x) => x.question + (x.note ? ` — ${x.note}` : '')),
  });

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
    host.shadowRoot.innerHTML = `
      <style>
        .card{font:13px/1.4 -apple-system,Segoe UI,Roboto,sans-serif;width:320px;max-height:60vh;display:flex;flex-direction:column;background:#fff;color:#0f172a;border:1px solid #e2e8f0;border-radius:10px;box-shadow:0 12px 28px -8px rgb(15 23 42/.25)}
        .hd{display:flex;align-items:center;justify-content:space-between;padding:10px 12px;border-bottom:1px solid #e2e8f0}
        .hd b{font-size:13px}.hd small{display:block;color:#64748b;font-size:12px}
        .x{border:0;background:none;font-size:18px;cursor:pointer;color:#64748b}
        .stats{display:flex;gap:6px;padding:10px 12px}
        .st{flex:1;border-radius:8px;padding:6px 8px;font-size:12px}.st b{display:block;font-size:16px}
        .g{background:#f0fdf4;color:#166534}.a{background:#fffbeb;color:#92400e}.r{background:#fef2f2;color:#991b1b}
        ul{margin:0;padding:0 12px 8px;list-style:none;overflow:auto}
        li{padding:6px 8px;margin:4px 0;border-radius:6px;background:#f8fafc;cursor:pointer;font-size:12px}
        li:hover{background:#f1f5f9}
        .ft{display:flex;gap:8px;padding:10px 12px;border-top:1px solid #e2e8f0}
        button.b{flex:1;padding:8px 10px;border-radius:6px;font:600 13px -apple-system,Segoe UI,sans-serif;cursor:pointer;border:1px solid #cbd5e1;background:#fff;color:#334155}
        button.p{background:#6548c0;border-color:#6548c0;color:#fff}
        .note{padding:0 12px 8px;color:#64748b;font-size:12px}
        .ok{padding:8px 12px;color:#166534;font-size:12px;display:none}
      </style>
      <div class="card" role="dialog" aria-label="GBT Apply Assistant">
        <div class="hd"><div><b>GBT Apply Assistant</b><small>${esc(bundle.candidate?.name || '')}</small></div><button class="x" aria-label="Close">×</button></div>
        <div class="stats">
          <div class="st g"><b>${s.filled}</b>filled</div>
          <div class="st a"><b>${s.check}</b>check</div>
          <div class="st r"><b>${s.needs}</b>need you</div>
        </div>
        ${report.needs.length ? `<div class="note">Fix the red fields, check the amber ones, then click the site's Submit button.</div>` : `<div class="note">Check the form, then click the site's Submit button.</div>`}
        <ul>${report.needs.map((n, i) => `<li data-i="${i}">${esc(n.question || 'Field')}<br><small style="color:#b91c1c">${esc(n.note)}</small></li>`).join('')}</ul>
        <div class="ok" id="ok"></div>
        <div class="ft"><button class="b" id="again">Fill again</button><button class="b p" id="log">Log as submitted</button></div>
      </div>`;
    const root = host.shadowRoot;
    root.querySelector('.x').onclick = () => host.remove();
    root.getElementById('again').onclick = () => lastBundle && run(lastBundle);
    root.getElementById('log').onclick = () => {
      const okEl = root.getElementById('ok');
      okEl.style.display = 'block';
      okEl.textContent = 'Saving…';
      chrome.runtime.sendMessage({ type: 'gbt_log_from_page' }, (res) => {
        okEl.style.color = res?.ok ? '#166534' : '#b91c1c';
        okEl.textContent = res?.message || (res?.ok ? 'Saved in GBT Office' : 'Could not save');
      });
    };
    root.querySelectorAll('li').forEach((li) => {
      li.onclick = () => {
        const marked = [...document.querySelectorAll('[data-gbt-status="needs"]')][Number(li.dataset.i)];
        if (marked) { marked.scrollIntoView({ behavior: 'smooth', block: 'center' }); marked.focus?.(); }
      };
    });
  }

  window.GBTFiller = { run, collect, clearMarks };
})();
