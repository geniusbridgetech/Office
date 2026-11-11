/**
 * End-to-end test of Auto Apply in a real Chrome (Chrome for Testing) with the real extension loaded,
 * against the LOCAL test API and local practice job pages. Nothing goes to a real job site.
 *
 *   APPLY_AUTO_SUBMIT_TEST_HOSTS=localhost DB_DATABASE=gbt_test PORT=2101 node Api/index.js
 *   python3 -m http.server 5199 --bind 127.0.0.1 --directory .      (from the repo root)
 *   node Extension/test/auto-apply-e2e.js
 */
const fs = require("fs");
const path = require("path");
const os = require("os");
const { spawn } = require("child_process");

const API = "http://127.0.0.1:2101";
const SITE = "http://localhost:5199/Extension/test/mock/auto";
const ENTRY = "bc21e6484530fc9d0313cb816b733396";
const CHROME = process.env.CHROME_BIN || (() => {
    const base = path.join(os.homedir(), ".cache/puppeteer/chrome");
    const dirs = fs.existsSync(base) ? fs.readdirSync(base).filter((d) => d.startsWith("mac")).sort().reverse() : [];
    for (const d of dirs) {
        const p = path.join(base, d, "chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing");
        if (fs.existsSync(p)) return p;
    }
    throw new Error("Chrome for Testing not found; set CHROME_BIN");
})();
const creds = JSON.parse(fs.readFileSync(path.join(__dirname, "../../Api/tests/.test-accounts.json"), "utf8"));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let pass = 0, fail = 0;
const check = (name, cond, extra = "") => { cond ? pass++ : fail++; console.log(`${cond ? "PASS" : "FAIL"}  ${name}${!cond && extra ? "  -> " + extra : ""}`); };
const post = async (url, data, h = {}) => (await fetch(API + url, { method: "POST", headers: { "Content-Type": "application/json", EntryKey: ENTRY, ...h }, body: JSON.stringify({ data }) })).json();

// Minimal Chrome DevTools Protocol client
async function cdp(wsUrl) {
    const ws = new WebSocket(wsUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waiting = new Map();
    ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && waiting.has(d.id)) { waiting.get(d.id)(d); waiting.delete(d.id); } };
    const call = (method, params = {}) => new Promise((res) => { const i = ++id; waiting.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
    const evaluate = async (expression) => {
        const r = await call("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
        if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || "evaluate failed");
        return r.result?.result?.value;
    };
    return { call, evaluate, close: () => ws.close() };
}

(async () => {
    // --- data: authorize the demo candidate, fresh queue with 3 practice jobs
    const l = await post("/login", { server: "x", username: "T_ADMIN", password: creds.password });
    const H = { id: String(l.id), token: l.token, username: l.username };
    const cand = ((await post("/getApplyCandidates", {}, H)).data || []).find((c) => c.name === "Aarav Shah (Demo)");
    if (!cand) throw new Error("Run Api/tests/seed-demo-candidates.js first");
    const bundle = (await post("/getApplyBundle", { candidate_id: cand.id }, H)).data;
    await post("/saveApplyProfile", { candidate_id: cand.id, profile: { ...bundle.profile, auto_submit_consent: "Yes" } }, H);
    const q0 = (await post("/getApplyQueue", { candidate_id: cand.id }, H)).data.items;
    if (q0.length) await post("/manageApplyQueue", { candidate_id: cand.id, action: "remove", ids: q0.map((x) => x.id) }, H);
    await post("/manageApplyQueue", { candidate_id: cand.id, action: "clear_done" }, H);
    const stamp = Date.now();
    const urls = ["ok", "essay", "captcha"].map((n) => `${SITE}/${n}.html?run=${stamp}`);
    const add = await post("/addToApplyQueue", { candidate_id: cand.id, urls: urls.join("\n") }, H);
    check("3 practice jobs queued", add.data?.added === 3, JSON.stringify(add));
    const blocked = await post("/addToApplyQueue", { candidate_id: cand.id, urls: "https://www.linkedin.com/jobs/view/123" }, H);
    check("LinkedIn links are refused", blocked.data?.added === 0 && blocked.data?.not_allowed?.length === 1, JSON.stringify(blocked.data));

    // --- Chrome with the extension
    const profile = fs.mkdtempSync(path.join(os.tmpdir(), "gbt-e2e-"));
    const chrome = spawn(CHROME, ["--headless=new", `--user-data-dir=${profile}`, "--remote-debugging-port=9333", `--load-extension=${path.join(__dirname, "..")}`,
        `--disable-extensions-except=${path.join(__dirname, "..")}`, "--no-first-run", "--no-default-browser-check", "about:blank"], { stdio: "ignore" });
    try {
        let extId = null;
        for (let i = 0; i < 40 && !extId; i++) {
            await sleep(500);
            try {
                const t = await (await fetch("http://127.0.0.1:9333/json")).json();
                // An unpacked extension's id comes from its folder path
                const want = [...require("crypto").createHash("sha256").update(path.resolve(__dirname, "..")).digest("hex").slice(0, 32)].map((c) => String.fromCharCode(97 + parseInt(c, 16))).join("");
                if (t.some((x) => x.url === `chrome-extension://${want}/background.js`)) extId = want;
            } catch (e) { /* starting */ }
        }
        check("Extension loaded in Chrome", !!extId);
        const runnerUrl = `chrome-extension://${extId}/runner/runner.html`;
        const created = await (await fetch(`http://127.0.0.1:9333/json/new?${encodeURIComponent(runnerUrl)}`, { method: "PUT" })).json();
        const page = await cdp(created.webSocketDebuggerUrl);
        await sleep(1500);
        // Sign in through the extension (server = local test API)
        const msg = (o) => `new Promise((r) => chrome.runtime.sendMessage(${JSON.stringify(o)}, r))`;
        await page.evaluate(msg({ type: "setApiBase", apiBase: "http://localhost:2101" }));
        const login = await page.evaluate(msg({ type: "login", username: "T_ADMIN", password: creds.password }));
        check("Extension signs in to the test server", login?.ok === true, JSON.stringify(login));
        await page.evaluate(msg({ type: "setCandidate", candidateId: cand.id }));
        await page.evaluate("location.reload(), true");
        await sleep(2500);
        const note = await page.evaluate("document.getElementById('consentNote').textContent");
        check("Runner shows the candidate is authorized", /authorized for Aarav/i.test(note), note);
        await page.evaluate(`(() => { const s = document.getElementById('pace'); s.add(new Option('10', '10')); s.value = '10'; document.getElementById('btnStart').click(); return true; })()`);

        // --- wait until the run finishes
        let state = "";
        for (let i = 0; i < 120; i++) {
            await sleep(2000);
            state = await page.evaluate("document.getElementById('state').textContent + '|' + document.getElementById('now').textContent");
            if (i > 3 && /^Stopped/.test(state)) break;
        }
        check("Run finished", /^Stopped\|(Finished|Stopped)/.test(state), state);
        const activity = await page.evaluate("[...document.querySelectorAll('#log li')].map((li) => li.textContent).reverse().join('\\n')");
        console.log("\n--- Activity ---\n" + activity + "\n");

        // --- results
        const items = (await post("/getApplyQueue", { candidate_id: cand.id }, H)).data.items;
        const by = (n) => items.find((x) => x.job_url.includes(`/${n}.html`)) || {};
        check("Complete form → submitted automatically", by("ok").status === "SUBMITTED", `${by("ok").status}: ${by("ok").reason}`);
        check("Required essay → Needs you", by("essay").status === "NEEDS_YOU" && /required/i.test(by("essay").reason || ""), `${by("essay").status}: ${by("essay").reason}`);
        check("CAPTCHA → Needs you, not solved", by("captcha").status === "NEEDS_YOU" && /captcha/i.test(by("captcha").reason || ""), `${by("captcha").status}: ${by("captcha").reason}`);

        // What the practice site actually received
        const site = await (await fetch(`http://127.0.0.1:9333/json/new?${encodeURIComponent(SITE + "/ok.html?check=1")}`, { method: "PUT" })).json();
        const sp = await cdp(site.webSocketDebuggerUrl);
        await sleep(800);
        const sent = JSON.parse(await sp.evaluate("localStorage.getItem('mock_sent_/Extension/test/mock/auto/ok.html') || 'null'") || "null");
        check("Site received the candidate's name", sent?.fn === "Aarav", JSON.stringify(sent));
        check("Sponsorship answered from the visa (H1B → Yes)", sent?.sp === "Yes", JSON.stringify(sent));
        check("Resume was attached", /Aarav_Shah_Resume\.pdf/.test(sent?.resume || ""), JSON.stringify(sent));
        check("Privacy box accepted only because the candidate authorized it", sent?.privacy === true, JSON.stringify(sent));

        const apps = (await post("/getJobApplications", { candidate_id: cand.id, limit: 10 }, H)).data.applications;
        check("Submitted job recorded in GBT Office", apps.some((a) => a.status === "SUBMITTED" && a.method === "AUTO_QUEUE" && a.job_url.includes("/ok.html")));
        check("Needs-you jobs saved as drafts with what is missing", apps.filter((a) => a.status === "NEEDS_ATTENTION" && a.method === "AUTO_QUEUE").length >= 2);
        sp.close();

        // --- A candidate who has NOT authorized auto-submit: filled, never submitted
        const meera = ((await post("/getApplyCandidates", {}, H)).data || []).find((c) => c.name === "Meera Iyer (Demo)");
        const mb = (await post("/getApplyBundle", { candidate_id: meera.id }, H)).data;
        await post("/saveApplyProfile", { candidate_id: meera.id, profile: { ...mb.profile, auto_submit_consent: "No" } }, H);
        const mq = (await post("/getApplyQueue", { candidate_id: meera.id }, H)).data.items;
        if (mq.length) await post("/manageApplyQueue", { candidate_id: meera.id, action: "remove", ids: mq.map((x) => x.id) }, H);
        await post("/addToApplyQueue", { candidate_id: meera.id, urls: `${SITE}/ok.html?meera=${stamp}` }, H);
        await page.evaluate(msg({ type: "setCandidate", candidateId: meera.id }));
        await page.evaluate("location.reload(), true");
        await sleep(2500);
        await page.evaluate(`(() => { const s = document.getElementById('pace'); s.add(new Option('10', '10')); s.value = '10'; document.getElementById('btnStart').click(); return true; })()`);
        for (let i = 0; i < 60; i++) { await sleep(2000); if (i > 2 && /^Stopped/.test(await page.evaluate("document.getElementById('state').textContent"))) break; }
        const mItem = (await post("/getApplyQueue", { candidate_id: meera.id }, H)).data.items[0] || {};
        check("Not authorized → filled but NOT submitted", mItem.status === "NEEDS_YOU" && /not authorized/i.test(mItem.reason || ""), `${mItem.status}: ${mItem.reason}`);
        const sp2 = await cdp((await (await fetch(`http://127.0.0.1:9333/json/new?${encodeURIComponent(SITE + "/ok.html?check=2")}`, { method: "PUT" })).json()).webSocketDebuggerUrl);
        await sleep(800);
        const sent2 = JSON.parse(await sp2.evaluate("localStorage.getItem('mock_sent_/Extension/test/mock/auto/ok.html') || 'null'") || "null");
        check("Site received nothing from the unauthorized candidate", sent2?.fn === "Aarav", JSON.stringify(sent2));
        sp2.close(); page.close();
    } finally {
        chrome.kill();
        await sleep(800);
        try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) { /* Chrome may still be closing */ }
    }
    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
