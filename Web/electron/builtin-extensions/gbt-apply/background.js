// GBT Apply background worker: the only place that talks to the GBT server.
// The popup and the page script ask it by message, so the sign-in token never touches a job website.

const SERVERS = {
  live: "https://office.geniusbridgetech.com:2100",
  local: "http://127.0.0.1:2100",
};
const ENTRY_KEY = "bc21e6484530fc9d0313cb816b733396"; // the public app key every GBT client sends (not a secret)

const store = {
  get: (keys) => chrome.storage.local.get(keys),
  set: (obj) => chrome.storage.local.set(obj),
  remove: (keys) => chrome.storage.local.remove(keys),
};

async function serverUrl() {
  const { server = "live" } = await store.get("server");
  // developers can also store a full address (for example a test server on another port)
  return SERVERS[server] || (/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(server) ? server : SERVERS.live);
}

// Inside the GBT Office app the person is already signed in: the app makes the call with that sign-in
// (the extension never sees the token). Anywhere else (Chrome) the extension signs in by itself.
const office = () => (typeof globalThis.__gbtExt === "object" && globalThis.__gbtExt ? globalThis.__gbtExt : null);
async function officeMe() {
  const o = office();
  if (!o) return null;
  try { const r = await o.call("gbt.me", null); return r && r.office ? r : null; } catch { return null; }
}

async function call(path, data, signedIn = true) {
  if (signedIn && (await officeMe())) {
    const r = await office().call("gbt.api", { path, data });
    if (!r) throw new Error("GBT Office did not answer. Try again.");
    if (r.signedOut) { await store.remove(["profile", "cvId"]); throw new Error(r.message || "Sign in to GBT Office first"); }
    if (r.error === "True" || r.status === 0) throw new Error(r.message || "Something went wrong");
    return r;
  }
  const headers = { EntryKey: ENTRY_KEY, "Content-Type": "application/json", accept: "application/json" };
  if (signedIn) {
    const { session } = await store.get("session");
    if (!session) throw new Error("Please sign in first");
    Object.assign(headers, { token: session.token, id: String(session.id), username: session.username });
  }
  let res;
  try { res = await fetch((await serverUrl()) + path, { method: "POST", headers, body: JSON.stringify({ data }) }); }
  catch { throw new Error("Cannot reach the GBT server. Check your internet and try again."); }
  const json = await res.json().catch(() => ({}));
  if (res.status === 401 && signedIn) {
    await store.remove(["session", "profile", "cvId"]);
    throw new Error("Your sign-in has ended. Please sign in again.");
  }
  if (json.error === "True" || json.status === 0) throw new Error(json.message || "Something went wrong");
  return json;
}

// the built-in CV reader sometimes reads "Title, Company — City, ST" as title "Title, Company" and company "City, ST"
const LOOKS_LIKE_PLACE = /^[A-Za-z .'-]+,\s*[A-Z]{2}$/;
function tidyJob(j) {
  const x = { ...j };
  if (LOOKS_LIKE_PLACE.test(x.company || "") && /,\s*\S/.test(x.title || "")) {
    const i = x.title.lastIndexOf(",");
    x.location = x.location || x.company;
    x.company = x.title.slice(i + 1).trim();
    x.title = x.title.slice(0, i).trim();
  }
  return x;
}

// what the page script needs to fill a form: the CV details plus a few ready-made pieces
function toProfile(cv) {
  const d = cv.details || {};
  const name = String(d.name || cv.name || "").trim().replace(/\s+/g, " ");
  const parts = name.split(" ");
  const first = parts.length > 1 ? parts.slice(0, -1).join(" ") : name;
  const last = parts.length > 1 ? parts[parts.length - 1] : "";
  const loc = String(d.location || "");
  const [city = "", state = ""] = loc.split(",").map((s) => s.trim());
  const experience = (d.experience || []).slice(0, 5).map(tidyJob);
  const ed = (d.education || [])[0] || {};
  const job = experience[0] || {};
  return {
    cv_id: cv.id, file_name: cv.file_name, score: cv.rating?.score ?? null,
    name, first, last, email: d.email || "", phone: d.phone || "", location: loc, city, state,
    linkedin: d.linkedin || "", github: d.github || "", website: d.website || "",
    current_company: (LOOKS_LIKE_PLACE.test(d.current_company || "") ? job.company : d.current_company) || job.company || "",
    current_title: job.title && String(d.current_title || "").startsWith(job.title) ? job.title : d.current_title || job.title || "",
    headline: d.headline || cv.headline || "", years: d.total_experience_years ? String(Math.round(d.total_experience_years)) : "",
    salary: d.expected_salary || "", notice: d.notice_period || "",
    school: ed.school || "", degree: ed.degree || "", field: ed.field || "", grad_year: ed.year || "",
    experience, education: (d.education || []).slice(0, 3),
    skills: (d.skills || []).slice(0, 30), summary: d.summary || cv.summary || "",
  };
}

const today = () => new Date().toLocaleDateString("en-CA"); // YYYY-MM-DD on this computer
const OPTIONS = { attachCv: true, overwrite: false, autofill: true, goal: 10 };
async function readStats() {
  const { stats } = await store.get("stats");
  return stats && stats.day === today() ? stats : { day: today(), count: 0, pages: [] };
}

const handlers = {
  async signIn({ username, password, server }) {
    if (server) await store.set({ server });
    let { deviceid } = await store.get("deviceid");
    if (!deviceid) { deviceid = crypto.randomUUID(); await store.set({ deviceid }); }
    const r = await call("/login", {
      username: String(username || "").trim(), password,
      server: "GBT", device: "GBT Apply extension", devicename: "Chrome extension", devicetype: "Browser Extension", deviceid, platform: "web",
    }, false);
    if (!r.token) throw new Error(r.message || "Could not sign in");
    const session = { token: r.token, id: r.id, username: r.username, name: r.userdata?.name || r.username };
    await store.set({ session });
    return { session };
  },
  async signOut() {
    await call("/signOut", {}).catch(() => {});
    await store.remove(["session", "profile", "cvId"]);
    return {};
  },
  async state() {
    const s = await store.get(["session", "profile", "cvId", "server", "options", "owner"]);
    const stats = await readStats();
    const out = { ...s, options: { ...OPTIONS, ...(s.options || {}) }, stats: { day: stats.day, count: stats.count } };
    const me = await officeMe();
    if (me) {
      // the Office sign-in decides who this is; a different person's saved CV is dropped
      out.office = true;
      out.session = me.signedIn ? { name: me.name, username: me.username, office: true } : null;
      if (!me.signedIn || s.owner !== me.username) {
        await store.remove(["profile", "cvId"]);
        delete out.profile; delete out.cvId;
        if (me.signedIn) await store.set({ owner: me.username });
      }
    }
    return out;
  },
  async setOptions({ options }) {
    const { options: old } = await store.get("options");
    const next = { ...OPTIONS, ...(old || {}), ...(options || {}) };
    next.goal = Math.min(100, Math.max(1, Math.round(Number(next.goal)) || OPTIONS.goal));
    await store.set({ options: next });
    return { options: next };
  },
  // the page tells us an application was sent (the person pressed submit after a fill): one per page a day
  async applied({ page }) {
    const stats = await readStats();
    const key = String(page || "").slice(0, 300);
    if (key && stats.pages.includes(key)) return { count: stats.count };
    stats.count += 1;
    stats.pages = [...stats.pages, key].slice(-200);
    await store.set({ stats });
    return { count: stats.count };
  },
  async listCvs() {
    const r = await call("/autoApplyListCvs", {});
    return { rows: r.data?.rows || [] };
  },
  async pickCv({ id }) {
    const r = await call("/autoApplyGetCv", { id });
    const profile = toProfile(r.data);
    await store.set({ cvId: id, profile });
    return { profile };
  },
  // the CV file itself, for forms with a resume upload box
  async cvFile() {
    const { cvId } = await store.get("cvId");
    if (!cvId) throw new Error("Pick a CV first");
    const r = await call("/autoApplyCvFile", { id: cvId });
    return { name: r.data.name, data_url: r.data.data_url };
  },
  async profile() {
    const st = await handlers.state(); // also checks who is signed in to GBT Office
    let profile = st.profile || null;
    // signed in but no CV picked yet: use the newest one
    if (!profile && st.session) {
      try {
        const { rows } = await handlers.listCvs();
        if (rows[0]) profile = (await handlers.pickCv({ id: rows[0].id })).profile;
      } catch { /* the page says what to do */ }
    }
    return { profile, options: st.options, office: !!st.office };
  },
};

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  const fn = handlers[msg?.type];
  if (!fn) return false;
  // a job page may only read the profile and the CV file; signing in and out happens in the popup
  const fromPage = sender.tab && !String(sender.url || "").startsWith(chrome.runtime.getURL(""));
  if (fromPage && !["profile", "cvFile", "applied"].includes(msg.type)) { reply({ error: "Not allowed" }); return false; }
  fn(msg).then((data) => reply({ ok: true, ...data })).catch((e) => reply({ error: e.message || "Something went wrong" }));
  return true;
});
