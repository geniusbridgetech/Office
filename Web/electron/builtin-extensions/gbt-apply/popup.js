const $ = (id) => document.getElementById(id);
// Callback style works in every browser that runs this extension (Chrome and the GBT Office app's browser);
// a missing answer becomes { error } instead of a silent failure.
const ask = (type, extra = {}) => new Promise((resolve) => {
  try {
    chrome.runtime.sendMessage({ type, ...extra }, (r) => {
      const err = chrome.runtime.lastError;
      resolve(r || { error: err?.message || "GBT Apply did not answer" });
    });
  } catch (e) { resolve({ error: e?.message || "GBT Apply did not answer" }); }
});
const scoreClass = (n) => (n >= 75 ? "" : n >= 50 ? "fair" : "low");
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const PANES = ["signin", "office-out", "home", "cv-view", "settings-view"];
const show = (id) => PANES.forEach((p) => { $(p).hidden = p !== id; });

let state = {};
let cvs = null;

async function start() {
  state = await ask("state");
  state.options = state.options || {};
  const server = state.server || "live";
  if (!["live", "local"].includes(server)) $("server").add(new Option(`Test server (${server.replace(/^https?:\/\//, "")})`, server));
  $("server").value = server;
  if (!state.session) {
    $("who").textContent = "";
    if (state.office) return show("office-out");
    show("signin");
    return $("username").focus();
  }
  showHome();
}

function showHome() {
  show("home");
  $("who").textContent = state.session.office ? `${state.session.name || state.session.username} · GBT Office` : state.session.name || state.session.username;
  paintGoal();
  paintSwitch();
  if (state.profile) showCard(state.profile);
  if (!state.profile) loadCvs(); // the first time: pick the newest CV
}

function paintGoal() {
  const goal = state.options.goal || 10;
  const count = state.stats?.count || 0;
  $("count").textContent = count;
  $("goal-line").textContent = count >= goal ? `Daily goal of ${goal} reached. Well done!` : `Daily goal ${goal} · ${goal - count} to go`;
  $("ring").style.strokeDashoffset = String(207.3 * (1 - Math.min(1, count / goal)));
}
function paintSwitch() {
  $("autofill").setAttribute("aria-checked", String(state.options.autofill !== false));
}

function showCard(p) {
  const card = $("card");
  card.hidden = false;
  card.innerHTML = `${p.score != null ? `<span class="score ${scoreClass(p.score)}">CV score ${p.score}</span>` : ""}
    <b>${esc(p.name || "No name in CV")}</b>
    <div class="line">${esc(p.current_title || p.headline)}${p.current_company ? " · " + esc(p.current_company) : ""}</div>
    <div class="line">${esc(p.email)}${p.phone ? " · " + esc(p.phone) : ""}</div>`;
}

async function loadCvs() {
  const sel = $("cv");
  sel.innerHTML = "<option>Loading your CVs…</option>";
  const r = await ask("listCvs");
  if (r.error) {
    if (/sign in/i.test(r.error)) { state.session = null; return start(); }
    sel.innerHTML = `<option>${esc(r.error)}</option>`;
    return result(r.error);
  }
  cvs = r.rows;
  if (!cvs.length) {
    sel.innerHTML = `<option>No CV yet</option>`;
    $("fill").disabled = true;
    return result(state.office ? "No CV yet. Upload one in GBT Office → Auto Apply." : "No CV yet. Upload one on the GBT Apply website.");
  }
  sel.innerHTML = cvs.map((c) => `<option value="${c.id}">${esc(c.name || c.file_name)}${c.headline ? " · " + esc(c.headline).slice(0, 40) : ""}</option>`).join("");
  const want = cvs.find((c) => c.id === state.cvId) || cvs[0];
  sel.value = String(want.id);
  if (want.id !== state.cvId || !state.profile) await pick(want.id);
}

async function pick(id) {
  $("fill").disabled = true;
  const r = await ask("pickCv", { id: Number(id) });
  $("fill").disabled = false;
  if (r.error) return result(r.error);
  state.profile = r.profile;
  state.cvId = Number(id);
  showCard(r.profile);
  paintCvDetails();
}

function paintCvDetails() {
  const p = state.profile;
  if (!p) { $("cv-details").innerHTML = "<span class='muted'>Pick a CV</span>"; return; }
  const jobs = (p.experience || []).map((j) => `<div class="line">${esc(j.title)}${j.company ? " · " + esc(j.company) : ""}</div>`).join("");
  const eds = (p.education || []).map((e) => `<div class="line">${esc([e.degree, e.field].filter(Boolean).join(", "))}${e.school ? " · " + esc(e.school) : ""}</div>`).join("");
  $("cv-details").innerHTML = `${p.score != null ? `<span class="score ${scoreClass(p.score)}">CV score ${p.score}</span>` : ""}
    <b>${esc(p.name)}</b>
    <div class="line">${esc(p.email)}</div><div class="line">${esc(p.phone)}</div><div class="line">${esc(p.location)}</div>
    ${p.linkedin ? `<div class="line">${esc(p.linkedin)}</div>` : ""}
    ${jobs ? `<div class="sec">Work</div>${jobs}` : ""}
    ${eds ? `<div class="sec">Education</div>${eds}` : ""}`;
}

function result(msg, ok) {
  const el = $("result");
  el.hidden = false;
  el.className = "result" + (ok ? " ok" : "");
  el.textContent = msg;
}

// Fill the open job form. In Chrome the pop-up reaches the tab directly; in the GBT Office browser it cannot, so it
// leaves a fill request that the visible page picks up.
async function fillPage() {
  $("fill").disabled = true;
  $("fill").textContent = "Filling…";
  try {
    const done = (n, extra = "", already = 0) => (n
      ? result(`Filled ${n} field${n === 1 ? "" : "s"}. Check every answer, then submit yourself.${extra}`, true)
      : already ? result("This form is already filled. Check every answer, then submit yourself.", true)
      : result("No fields to fill were found. Open the job's application form first."));
    let tab = null;
    try { [tab] = await chrome.tabs.query({ active: true, currentWindow: true }); } catch { /* not here */ }
    if (tab?.id) {
      try {
        await chrome.scripting.insertCSS({ target: { tabId: tab.id, allFrames: true }, files: ["content.css"] }).catch(() => {});
        await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, files: ["content.js"] });
        const runs = await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, func: () => window.__gbtApply?.fill() });
        const filled = runs.reduce((n, r) => n + (r.result?.filled || 0), 0);
        const skipped = runs.flatMap((r) => r.result?.skipped || []);
        return done(filled, skipped.length ? ` Not filled: ${skipped.slice(0, 3).join(", ")}.` : "", runs.reduce((n, r) => n + (r.result?.already || 0), 0));
      } catch { /* a page the pop-up may not reach: ask the page itself */ }
    }
    const at = Date.now();
    const answer = new Promise((resolve) => {
      const on = (ch, area) => { if (area === "local" && ch.fillResult?.newValue?.at === at) { chrome.storage.onChanged.removeListener(on); resolve(ch.fillResult.newValue); } };
      chrome.storage.onChanged.addListener(on);
      setTimeout(() => { chrome.storage.onChanged.removeListener(on); resolve(null); }, 5000);
    });
    await chrome.storage.local.set({ fillRequest: { at } });
    const r = await answer;
    if (r) return done(r.filled, "", r.already);
    result("No job form answered. Open the application form, or press the purple Fill with GBT Apply button on it.");
  } finally {
    $("fill").disabled = false;
    $("fill").textContent = "Fill this page";
  }
}

// ---- buttons ----
$("signin").addEventListener("submit", async (e) => {
  e.preventDefault();
  const err = $("signin-err");
  err.hidden = true;
  const username = $("username").value.trim(), password = $("password").value;
  if (!username || !password) { err.textContent = "Type your username and password"; err.hidden = false; return; }
  $("signin-btn").disabled = true;
  $("signin-btn").textContent = "Signing in…";
  const r = await ask("signIn", { username, password, server: $("server").value });
  $("signin-btn").disabled = false;
  $("signin-btn").textContent = "Sign in";
  $("password").value = "";
  if (r.error) { err.textContent = r.error; err.hidden = false; return; }
  start();
});

$("fill").addEventListener("click", fillPage);
$("q-fill").addEventListener("click", fillPage);
$("q-cv").addEventListener("click", () => { show("cv-view"); paintCvDetails(); if (!cvs) loadCvs(); });
$("q-settings").addEventListener("click", () => {
  show("settings-view");
  $("goal").value = state.options.goal || 10;
  $("attach").checked = state.options.attachCv !== false;
  $("overwrite").checked = !!state.options.overwrite;
  $("office-note").hidden = !state.session?.office;
  $("office-name").textContent = state.session?.name || state.session?.username || "";
  $("chrome-only").hidden = !!state.session?.office;
});
document.querySelectorAll("[data-back]").forEach((b) => b.addEventListener("click", showHome));
$("cv").addEventListener("change", (e) => pick(e.target.value));

// change the pop-up's copy first and save the whole set, one save at a time, so quick clicks never undo each other
let saving = Promise.resolve();
const saveOptions = (patch) => {
  state.options = { ...state.options, ...patch };
  paintGoal(); paintSwitch();
  const options = { ...state.options };
  saving = saving.then(() => ask("setOptions", { options })).then((r) => {
    if (r?.options && r.options.goal !== state.options.goal && options.goal === state.options.goal) { state.options.goal = r.options.goal; paintGoal(); }
  });
  return saving;
};
$("autofill").addEventListener("click", () => saveOptions({ autofill: state.options.autofill === false }));
$("goal").addEventListener("change", (e) => saveOptions({ goal: Number(e.target.value) }));
$("attach").addEventListener("change", (e) => saveOptions({ attachCv: e.target.checked }));
$("overwrite").addEventListener("change", (e) => saveOptions({ overwrite: e.target.checked }));

$("signout").addEventListener("click", async () => {
  await ask("signOut");
  $("card").hidden = true;
  $("result").hidden = true;
  cvs = null;
  start();
});

start();
