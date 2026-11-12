/**
 * Bad-input test for every API route — against the LOCAL TEST API only.
 * Sends broken bodies, wrong types, injection strings and huge values, and checks that nothing crashes (HTTP 500),
 * leaks database / code details, hangs, or lets a signed-out request through.
 *
 *   DB_DATABASE=gbt_test PORT=2101 node index.js
 *   node tests/fuzz-test.js
 */
const fs = require("fs");
const path = require("path");

const BASE = process.env.API_URL || "http://127.0.0.1:2101";
if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(BASE)) { console.error("Only runs against a local test server."); process.exit(1); }
const ENTRY = "bc21e6484530fc9d0313cb816b733396";
const creds = JSON.parse(fs.readFileSync(path.join(__dirname, ".test-accounts.json"), "utf8"));

// Every route the API registers
const routes = new Set();
const walk = (d) => fs.readdirSync(d).forEach((f) => {
    const p = path.join(d, f);
    if (fs.statSync(p).isDirectory()) walk(p);
    else if (f.endsWith(".js")) for (const m of fs.readFileSync(p, "utf8").matchAll(/fastify\.post\("([^"]+)"/g)) routes.add(m[1]);
});
walk(path.join(__dirname, "../Route"));
// Left out: they reach outside services (WhatsApp/SMS, the paid AI) even with bad input
const SKIP = new Set(["/cpassword_send_otp", "/aiAnswerQuestions"]);
const PUBLIC = new Set(["/login", "/authConfig", "/lookupAccount", "/socialLogin", "/socialSetup", "/createWorkspace", "/cpassword_verify_otp", "/cpassword_update", "/cpassword_send_otp", "/system_log_store"]);

const KEYS = ["id", "user_id", "conversation_id", "message_id", "thread_key", "thread_keys", "file_id", "candidate_id", "pipeline_id", "page", "limit", "q", "search", "filter",
    "kind", "type", "status", "title", "name", "username", "email", "password", "message", "content", "patch", "to", "cc", "subject", "html", "folder", "label", "value", "action",
    "base64", "filename", "date", "from", "start", "end", "role", "team", "code", "stage", "amount", "month", "year", "emoji", "otp", "identifier", "workspace_id", "setup_token", "id_token"];
const BIG = "A".repeat(200000);
const WEIRD = ["' OR 1=1 -- ", "abc", -1, 99999999999, { $gt: "" }, [1, 2, [3]], null, true, BIG, "<script>alert(1)</script>", "../../../../etc/passwd", "\u0000￿", "{{7*7}}${7*7}", ""];

const LEAK = /\bER_[A-Z_]{4,}\b|sqlMessage|sqlState|\bSELECT [^"]{3,80} FROM\b|\bINSERT INTO\b|You have an error in your SQL|at [\w.<>]+ \(\/|node_modules|TypeError|ReferenceError|Cannot read prop/;

let problems = [];
const send = async (route, body, headers = {}, raw = false) => {
    const t = Date.now();
    try {
        const r = await fetch(BASE + route, {
            method: "POST", headers: { "Content-Type": "application/json", EntryKey: ENTRY, ...headers },
            body: raw ? body : JSON.stringify(body), signal: AbortSignal.timeout(15000),
        });
        const text = await r.text();
        return { status: r.status, text, ms: Date.now() - t };
    } catch (e) {
        return { status: 0, text: String(e.message), ms: Date.now() - t };
    }
};
const note = (route, what, detail) => { problems.push({ route, what, detail: String(detail).slice(0, 240) }); };
const inspect = (route, label, r) => {
    if (r.status >= 500) note(route, `HTTP ${r.status} (${label})`, r.text);
    else if (r.status === 0) note(route, `no answer (${label})`, r.text);
    if (r.ms > 8000) note(route, `slow ${r.ms} ms (${label})`, "");
    if (LEAK.test(r.text)) note(route, `leaks details (${label})`, r.text.match(LEAK)?.[0]);
};
const alive = async () => (await fetch(`${BASE}/`).then((x) => x.ok).catch(() => false));

(async () => {
    const lg = await send("/login", { data: { server: "GBT", username: "T_SALES", password: creds.password } });
    const s = JSON.parse(lg.text);
    if (s.error !== "False") throw new Error("Could not sign in the test user");
    const H = { id: String(s.id), token: s.token, username: s.username };
    const list = [...routes].filter((r) => !SKIP.has(r)).sort();
    console.log(`Checking ${list.length} routes (${SKIP.size} skipped: ${[...SKIP].join(", ")})…\n`);
    let n = 0;
    for (const route of list) {
        // 1. Signed out
        if (!PUBLIC.has(route)) {
            const r = await send(route, { data: {} });
            if (r.status !== 401) note(route, `signed-out request not refused (HTTP ${r.status})`, r.text);
            const forged = await send(route, { data: {} }, { id: "1", token: "eyJhbGciOiJIUzI1NiJ9.eyJpZCI6MX0.forged", username: "ADMIN" });
            if (forged.status !== 401) note(route, `forged token not refused (HTTP ${forged.status})`, forged.text);
            n += 2;
        }
        // 2. Broken bodies
        for (const [label, body, raw] of [["not JSON", "{oops", true], ["empty", "", true], ["no data", {}], ["data null", { data: null }], ["data array", { data: [] }], ["data string", { data: "x" }]]) {
            inspect(route, label, await send(route, body, H, raw)); n++;
        }
        // 3. Every common field set to each strange value
        for (const v of WEIRD) {
            const data = Object.fromEntries(KEYS.map((k) => [k, v]));
            inspect(route, `fields = ${typeof v === "string" ? JSON.stringify(v.slice(0, 20)) : JSON.stringify(v)?.slice(0, 20)}`, await send(route, { data }, H)); n++;
        }
        if (!(await alive())) { note(route, "SERVER WENT DOWN", ""); break; }
    }
    // Dedupe by route + kind of problem
    const seen = new Set();
    problems = problems.filter((p) => { const k = `${p.route}|${p.what.replace(/\(.*\)/, "")}`; if (seen.has(k)) return false; seen.add(k); return true; });
    console.log(`${n} requests sent. Server ${await alive() ? "still up" : "DOWN"}.\n`);
    if (!problems.length) console.log("No problems found.");
    else { console.log(`${problems.length} problems:`); problems.forEach((p) => console.log(`- ${p.route}: ${p.what}${p.detail ? `  -> ${p.detail}` : ""}`)); }
    process.exit(problems.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
