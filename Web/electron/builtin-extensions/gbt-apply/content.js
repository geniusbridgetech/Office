// GBT Apply page script: fills job application forms from the saved CV profile.
// Rules: it only fills what the person asked for (button press), never fills passwords,
// never answers legal / visa / diversity questions, and never presses submit.
(() => {
  if (window.__gbtApply) return; // already running in this frame
  // Callback style works in every browser that runs this extension (Chrome and the GBT Office app's browser);
  // a missing answer becomes { error } instead of a silent failure.
  const askBg = (msg) => new Promise((resolve) => {
    try {
      chrome.runtime.sendMessage(msg, (r) => {
        const err = chrome.runtime.lastError;
        resolve(r || { error: err?.message || "GBT Apply did not answer" });
      });
    } catch (e) { resolve({ error: e?.message || "GBT Apply did not answer" }); }
  });

  // ---------- reading what a field is asking for ----------
  const clean = (s) => String(s || "").replace(/\s+/g, " ").trim();
  const textOf = (el) => clean(el?.innerText || el?.textContent || "");

  function labelOf(el) {
    const bits = [];
    if (el.id) {
      try { const l = document.querySelector(`label[for="${CSS.escape(el.id)}"]`); if (l) bits.push(textOf(l)); } catch { /* odd id */ }
    }
    const wrap = el.closest("label");
    if (wrap) bits.push(textOf(wrap));
    const by = el.getAttribute("aria-labelledby");
    if (by) by.split(/\s+/).forEach((id) => { const n = document.getElementById(id); if (n) bits.push(textOf(n)); });
    bits.push(el.getAttribute("aria-label"), el.getAttribute("placeholder"), el.getAttribute("title"));
    // no label tag: the question text just above the field (Lever, Ashby, many custom forms)
    if (!bits.filter(Boolean).length) {
      let box = el.parentElement;
      for (let i = 0; i < 4 && box; i++, box = box.parentElement) {
        const q = box.querySelector("label, legend, .application-label, [class*='label' i], [class*='question' i]");
        if (q && !q.contains(el)) { bits.push(textOf(q)); break; }
      }
    }
    return clean(bits.filter(Boolean).join(" ")).slice(0, 300);
  }
  const describe = (el) => {
    const label = labelOf(el).toLowerCase();
    const attrs = [el.name, el.id, el.getAttribute("autocomplete"), el.getAttribute("data-automation-id"), el.getAttribute("data-qa")]
      .filter(Boolean).join(" ").replace(/[_\-\[\]]+/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();
    return { label, attrs, all: `${label} | ${attrs}` };
  };

  // questions the person must answer themself
  const NEVER = /password|passcode|\bssn\b|social security|date of birth|\bdob\b|birth ?date|gender|\bsex\b|race|ethnic|hispanic|latino|veteran|disabilit|pronoun|sponsor|authori[sz]|visa|citizen|criminal|convict|felony|background check|drug|salary|compensation|pay expectation|refer(r?al|red)|how did you (hear|find)|source|cover ?letter|why (do )?you|tell us|additional information|signature|consent|agree|acknowledg|captcha|security code|verification code|one.?time/;

  // in order: the first rule that matches decides the field
  const RULES = [
    ["first", /first ?name|given ?name|\bfname\b|preferred first/, /last|middle/],
    ["last", /last ?name|family ?name|surname|\blname\b/, /first/],
    ["email", /e-?mail/, /recruiter|referr|manager|reference/],
    ["phone", /phone|mobile|cell\b|telephone|contact number/, /country ?code|extension|\bext\b|type|device/],
    ["linkedin", /linked ?in/],
    ["github", /git ?hub/],
    ["website", /website|portfolio|personal (site|url|page)|\bblog\b|other (link|url)/, /linked ?in|git ?hub|company/],
    ["name", /full ?name|your name|candidate name|legal name|^name\b|\| name$|^name \|/, /company|school|employer|reference|emergency|recruiter|referr|user ?name|file/],
    ["city", /\bcity\b|\btown\b/, /company|school|location/],
    ["state", /\bstate\b|province|region/, /united states|statement|company|school/],
    ["location", /location|address|where (do )?you (live|are based)|current(ly)? (based|living)|residence/, /prefer|willing|relocat|office|work location|email|company|school|zip|postal/],
    ["years", /years? (of )?(professional |relevant |related |total |work )*experience|how many years/],
    ["notice", /notice period/],
    ["school", /school|university|college|institution/, /high school diploma|year|degree|major/],
    ["degree", /degree|qualification|education level/, /field|major|discipline|year/],
    ["field", /discipline|field of study|\bmajor\b|area of study|concentration|specializ/],
    ["grad_year", /graduat|end year|end date year|year of completion|completion year|class of/],
    ["company", /company|employer|organi[sz]ation/, /school|university|why|hear|website|size/],
    ["job_title", /job title|current title|position title|title|current role|role\b|designation|position/, /salutation|prefix|applying|desired|interested|preferred|why/],
    ["job_start", /start date|from date|date started|\bfrom\b/, /available|earliest|when|could you|can you/],
    ["job_end", /end date|to date|date ended|\bto\b$/, /available|earliest|when/],
    ["job_desc", /responsibilit|(job|role|work|position) description/],
    ["skills", /\bskills?\b/, /describe|why|how/],
  ];
  // fields that repeat once per job / school: the n-th one gets the n-th entry
  const LISTED = { company: "experience", job_title: "experience", job_start: "experience", job_end: "experience", job_desc: "experience", school: "education", degree: "education", field: "education", grad_year: "education" };

  const degreeWord = (s) => {
    const t = String(s || "").toLowerCase();
    if (/ph\.? ?d|doctor/.test(t)) return "doctor";
    if (/master|m\.? ?s\b|m\.? ?sc|mba|m\.? ?tech|m\.? ?eng|\bma\b|\bmca\b/.test(t)) return "master";
    if (/bachelor|b\.? ?s\b|b\.? ?sc|b\.? ?tech|b\.? ?e\b|\bba\b|\bbca\b|b\.? ?com|undergrad/.test(t)) return "bachelor";
    if (/associate/.test(t)) return "associate";
    if (/high school|diploma|12th|secondary/.test(t)) return "high school";
    return t;
  };

  const link = (u) => (!u ? "" : /^https?:\/\//i.test(u) ? u : `https://${String(u).replace(/^\/+/, "")}`);

  function valueFor(key, p, n) {
    const job = (p.experience || [])[n] || null;
    const ed = (p.education || [])[n] || null;
    switch (key) {
      case "first": return p.first;
      case "last": return p.last;
      case "name": return p.name;
      case "email": return p.email;
      case "phone": return p.phone;
      case "linkedin": return link(p.linkedin);
      case "github": return link(p.github);
      case "website": return link(p.website);
      case "city": return p.city;
      case "state": return p.state;
      case "location": return p.location;
      case "years": return p.years;
      case "notice": return p.notice;
      case "skills": return (p.skills || []).join(", ");
      case "company": return job ? job.company : n === 0 ? p.current_company : "";
      case "job_title": return job ? job.title : n === 0 ? p.current_title : "";
      case "job_start": return job?.start || "";
      case "job_end": return job ? (/present|current|now/i.test(job.end || "") || !job.end ? "Present" : job.end) : "";
      case "job_desc": return job ? (job.highlights || []).map((h) => `• ${h}`).join("\n") : "";
      case "school": return ed ? ed.school : "";
      case "degree": return ed ? ed.degree : "";
      case "field": return ed ? ed.field : "";
      case "grad_year": return ed ? (String(ed.year || "").match(/(19|20)\d{2}(?!.*(19|20)\d{2})/)?.[0] || ed.year) : "";
      default: return "";
    }
  }

  // ---------- writing values the way a person typing would ----------
  const setNative = (el, value) => {
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
    if (setter) setter.call(el, value); else el.value = value;
  };
  const fire = (el) => {
    el.dispatchEvent(new Event("focus", { bubbles: true }));
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    el.dispatchEvent(new Event("blur", { bubbles: true }));
  };

  function pickOption(sel, key, value) {
    const want = String(value).toLowerCase().trim();
    const opts = [...sel.options].filter((o) => o.value !== "" && !/^select|^choose|^please/i.test(o.text.trim()));
    const txt = (o) => o.text.toLowerCase().trim();
    let hit = opts.find((o) => txt(o) === want) || opts.find((o) => o.value.toLowerCase() === want);
    if (!hit && key === "degree") { const w = degreeWord(value); hit = opts.find((o) => degreeWord(o.text) === w); }
    if (!hit && key === "state") hit = opts.find((o) => o.value.toUpperCase() === want.toUpperCase() || txt(o).startsWith(want));
    if (!hit && want.length >= 3) hit = opts.find((o) => txt(o).includes(want)) || opts.find((o) => want.includes(txt(o)) && txt(o).length >= 4);
    return hit || null;
  }

  const visible = (el) => {
    if (el.disabled || el.readOnly) return false;
    const r = el.getBoundingClientRect();
    const st = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && st.visibility !== "hidden" && st.display !== "none";
  };
  const TEXTY = new Set(["", "text", "email", "tel", "url", "search", "number"]);
  const fields = () => [...document.querySelectorAll("input, textarea, select")].filter((el) => {
    if (el instanceof HTMLInputElement && !TEXTY.has((el.getAttribute("type") || "").toLowerCase())) return false;
    return visible(el);
  });
  const fileInputs = () => [...document.querySelectorAll("input[type=file]")].filter((el) => !el.disabled);

  const mark = (el) => { el.classList.add("gbt-apply-filled"); el.addEventListener("input", () => el.classList.remove("gbt-apply-filled"), { once: true }); };

  async function attachCv(skipped) {
    const boxes = fileInputs();
    const describeBox = (el) => describe(el).all + " " + textOf(el.closest("div, fieldset, section")).toLowerCase().slice(0, 200);
    let box = boxes.find((el) => /resume|\bcv\b|curriculum/.test(describeBox(el)) && !/cover/.test(describe(el).all));
    if (!box && boxes.length === 1 && !/cover|photo|picture|image|transcript/.test(describeBox(boxes[0]))) box = boxes[0];
    if (!box || box.files?.length) return 0;
    const r = await askBg({ type: "cvFile" });
    if (!r?.ok) { skipped.push("CV file: " + (r?.error || "could not get it")); return 0; }
    const blob = await (await fetch(r.data_url)).blob();
    const dt = new DataTransfer();
    dt.items.add(new File([blob], r.name, { type: blob.type }));
    box.files = dt.files;
    box.dispatchEvent(new Event("input", { bubbles: true }));
    box.dispatchEvent(new Event("change", { bubbles: true }));
    const shown = box.closest("label, div") || box;
    mark(shown);
    return 1;
  }

  async function fill() {
    const r = await askBg({ type: "profile" });
    if (r?.error) { toast(`GBT Apply could not start: ${r.error}. Reload the page and try again.`, true); return { filled: 0, error: r.error }; }
    if (!r?.profile) {
      toast(r?.office ? "Sign in to GBT Office and upload your CV in Auto Apply first." : "Open the GBT Apply icon in the toolbar, sign in and pick your CV first.", true);
      return { filled: 0, error: "no profile" };
    }
    const p = r.profile, opts = r.options || {};
    const counters = {};
    let filled = 0, already = 0;
    const skipped = [];
    for (const el of fields()) {
      const d = describe(el);
      if (!d.label && !d.attrs) continue;
      if (NEVER.test(d.label) || (!d.label && NEVER.test(d.attrs))) continue;
      const rule = RULES.find(([, yes, no]) => yes.test(d.label || d.attrs) && !(no && no.test(d.label || d.attrs)))
        || (d.label ? RULES.find(([, yes, no]) => yes.test(d.attrs) && !(no && no.test(d.attrs))) : null);
      if (!rule) continue;
      const key = rule[0];
      const n = LISTED[key] ? (counters[key] = (counters[key] ?? -1) + 1) : 0;
      const value = valueFor(key, p, n);
      if (!value) continue;
      if (el.value && !opts.overwrite) { already++; continue; }
      if (el instanceof HTMLSelectElement) {
        const o = pickOption(el, key, value);
        if (!o) { skipped.push(labelOf(el) || key); continue; }
        setNative(el, o.value);
      } else {
        if (el.getAttribute("type") === "number" && !/^\d+(\.\d+)?$/.test(value)) continue;
        const max = Number(el.getAttribute("maxlength")) || 0;
        setNative(el, max > 0 ? String(value).slice(0, max) : String(value));
      }
      fire(el);
      mark(el);
      filled++;
    }
    if (opts.attachCv !== false) {
      try { filled += await attachCv(skipped); } catch (e) { skipped.push("CV file: " + e.message); }
    }
    if (filled) watchSubmit();
    if (window === window.top || filled) {
      toast(filled ? `Filled ${filled} field${filled === 1 ? "" : "s"} from ${p.name || "your CV"}. Please check every answer, then submit yourself.`
        : already ? "This form is already filled. Check every answer, then submit yourself." : "No fields to fill were found on this page.", !filled && !already);
    }
    return { filled, skipped, already };
  }

  // ---------- counting sent applications: the person presses submit after GBT Apply filled the form ----------
  let watching = false;
  function watchSubmit() {
    if (watching) return;
    watching = true;
    const page = location.origin + location.pathname;
    const sent = () => askBg({ type: "applied", page });
    document.addEventListener("submit", sent, true);
    document.addEventListener("click", (e) => {
      const b = e.target?.closest?.("button, input[type=submit], [role=button]");
      if (b && b !== btn && /submit|send application|apply now|^apply$/i.test(clean(b.innerText || b.value || b.getAttribute("aria-label")))) sent();
    }, true);
  }

  // ---------- on-page button and messages ----------
  let toastEl;
  function toast(msg, warn) {
    toastEl?.remove();
    toastEl = document.createElement("div");
    toastEl.className = "gbt-apply-toast" + (warn ? " warn" : "");
    toastEl.textContent = msg;
    document.documentElement.appendChild(toastEl);
    setTimeout(() => toastEl?.remove(), 7000);
  }

  const looksLikeApplication = () => {
    const f = fields();
    return f.some((el) => /e-?mail/.test(describe(el).all)) && (f.length >= 3 || fileInputs().length > 0);
  };
  // a job post with an "Apply" button (the form is one click away): GBT Apply presses it, then fills the form
  const APPLY_TEXT = /^(apply|apply now|apply here|apply online|easy apply|quick apply|apply for (this|the) (job|position|role)|apply to (this )?(job|position|role)|start (your )?application|i'?m interested)$/i;
  const JOB_WORDS = /responsibilit|qualification|requirements|about the (role|job|team|position)|what you('|’)?ll do|job description|who we are|experience with|years of experience/i;
  function applyButton() {
    const list = document.querySelectorAll("a, button, [role=button], input[type=button]");
    for (const el of list) {
      if (el.closest(".gbt-apply-fab, .gbt-apply-toast") || !visible(el) || el.disabled) continue;
      if (el.closest("form") && el.matches("button[type=submit], input[type=submit], form button:not([type])") && el.closest("form").querySelector("input[type=email], input[type=file]")) continue; // a form's own send button
      if (APPLY_TEXT.test(clean(el.innerText || el.value || el.getAttribute("aria-label")))) return el;
    }
    return null;
  }
  const looksLikeJobPost = () => !!applyButton() && JOB_WORDS.test((document.body?.innerText || "").slice(0, 60000));

  // after pressing the site's Apply the form may open on this page or on the next one: wait for it, then fill
  const PENDING_MS = 60000;
  function fillWhenFormShows(ms = 20000) {
    const until = Date.now() + ms;
    const tick = () => {
      if (looksLikeApplication()) {
        try { chrome.storage.local.remove("pendingFill"); } catch { /* fine */ }
        return fill();
      }
      if (Date.now() < until) setTimeout(tick, 700);
      else toast("The application form did not open. Open it, then press Fill with GBT Apply.", true);
    };
    tick();
  }
  async function openFormAndFill() {
    const a = applyButton();
    if (!a) return toast("No Apply button found on this page.", true);
    try { await chrome.storage.local.set({ pendingFill: { at: Date.now(), from: location.hostname } }); } catch { /* fine */ }
    toast("Opening the application form…");
    const href = a.tagName === "A" ? a.href : "";
    if (href && /^https?:/.test(href) && a.target === "_blank") location.href = href; // keep it in this tab
    else a.click();
    fillWhenFormShows();
  }
  // a page that opened after pressing Apply a moment ago: fill it as soon as the form is there
  try {
    chrome.storage.local.get("pendingFill", (v) => {
      const p = v?.pendingFill;
      if (p && Date.now() - p.at < PENDING_MS && window === window.top) fillWhenFormShows();
    });
  } catch { /* storage not ready */ }

  let btn;
  let autofillOn = true; // the popup's "Autofill" switch: off hides the button on pages
  function addButton() {
    if (btn || !autofillOn || !document.body || document.querySelector(".gbt-apply-fab") || !(looksLikeApplication() || (window === window.top && looksLikeJobPost()))) return;
    btn = document.createElement("button");
    btn.type = "button";
    btn.className = "gbt-apply-fab";
    btn.innerHTML = '<span class="gbt-apply-dot">✓</span> Fill with GBT Apply';
    btn.addEventListener("click", async (e) => {
      e.preventDefault(); e.stopPropagation();
      btn.disabled = true;
      try { if (looksLikeApplication()) await fill(); else await openFormAndFill(); } finally { btn.disabled = false; }
    });
    document.documentElement.appendChild(btn);
  }
  // forms often appear after the page loads (single-page job sites)
  addButton();
  let tries = 0;
  const timer = setInterval(() => { addButton(); if (btn || ++tries > 20) clearInterval(timer); }, 1500);

  // the switch, read now and followed when it changes
  const applySwitch = (o) => {
    autofillOn = !o || o.autofill !== false;
    if (!autofillOn) { btn?.remove(); btn = null; document.querySelectorAll(".gbt-apply-fab").forEach((b) => b.remove()); }
    if (autofillOn) addButton();
  };
  try { chrome.storage.local.get("options", (v) => applySwitch(v?.options)); } catch { /* storage not ready */ }
  // "Fill this page" in the pop-up: where the pop-up cannot reach the tab (the GBT Office browser), it leaves a
  // request in the extension's storage; the visible page with a form fills itself and leaves the result.
  try {
    chrome.storage.onChanged.addListener((ch, area) => {
      if (area !== "local") return;
      if (ch.options) applySwitch(ch.options.newValue);
      const req = ch.fillRequest?.newValue;
      if (!req || Date.now() - req.at > 10000 || document.visibilityState !== "visible" || !fields().length) return;
      // the page may run this script more than once (the GBT Office browser): only the first copy answers
      const root = document.documentElement;
      if (root.getAttribute("data-gbt-apply-req") === String(req.at)) return;
      root.setAttribute("data-gbt-apply-req", String(req.at));
      fill().then((r) => chrome.storage.local.set({ fillResult: { at: req.at, filled: r.filled || 0, already: r.already || 0, error: r.error || "" } })).catch(() => {});
    });
  } catch { /* storage events not available */ }

  window.__gbtApply = { fill };
  chrome.runtime.onMessage.addListener((msg, sender, reply) => {
    if (msg?.type !== "fill") return false;
    fill().then(reply).catch((e) => reply({ filled: 0, error: e.message }));
    return true;
  });
})();
