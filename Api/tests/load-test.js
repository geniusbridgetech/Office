/**
 * Load test: many people using GBT Office at the same time — against the LOCAL TEST API only.
 *
 *   DB_DATABASE=gbt_test PORT=2101 node index.js
 *   node tests/load-test.js                 (SOCKETS=2000 LEVELS=25,50,100,200 SECONDS=15)
 *
 * Refuses to run against anything but 127.0.0.1 / localhost.
 */
const fs = require("fs");
const path = require("path");
const { io } = require("socket.io-client");

const BASE = process.env.API_URL || "http://127.0.0.1:2101";
if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(BASE)) { console.error("Load tests only run against a local test server."); process.exit(1); }
const ENTRY = "bc21e6484530fc9d0313cb816b733396";
const creds = JSON.parse(fs.readFileSync(path.join(__dirname, ".test-accounts.json"), "utf8"));
const LEVELS = (process.env.LEVELS || "25,50,100,200").split(",").map(Number);
const SECONDS = Number(process.env.SECONDS || 15);
const SOCKETS = Number(process.env.SOCKETS || 2000);

const post = async (url, data, h = {}) => {
    const t = performance.now();
    try {
        const r = await fetch(BASE + url, { method: "POST", headers: { "Content-Type": "application/json", EntryKey: ENTRY, ...h }, body: JSON.stringify({ data }) });
        const j = await r.json().catch(() => ({}));
        return { ms: performance.now() - t, ok: r.status < 500 && j.error !== "True", status: r.status, j };
    } catch (e) {
        return { ms: performance.now() - t, ok: false, status: 0, err: e.cause?.code || e.message };
    }
};
const pct = (arr, p) => { if (!arr.length) return 0; const s = [...arr].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))]; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const mem = async () => { const r = await fetch(`${BASE}/`).catch(() => null); return r ? "up" : "DOWN"; };

(async () => {
    console.log(`Load test against ${BASE}\n`);
    const sessions = [];
    for (const u of creds.accounts) {
        const r = await post("/login", { server: "GBT", username: u, password: creds.password });
        if (r.j.error === "False") sessions.push({ id: r.j.id, token: r.j.token, H: { id: String(r.j.id), token: r.j.token, username: r.j.username } });
    }
    console.log(`Signed in ${sessions.length} test accounts (virtual users share them)\n`);

    // What screens load most often
    const MIX = [
        ["getChatConversations", {}], ["getMailbox", { folder: "inbox" }], ["listOfficeFiles", {}], ["getMailCounts", {}],
        ["getPipeline", {}], ["getChatActivity", {}], ["getChatUsers", {}], ["home", {}],
    ];

    // ---------- HTTP: rising number of people clicking at once ----------
    console.log("HTTP (each virtual user loads a screen, waits for it, loads the next):");
    console.log("people   req/s   p50 ms   p95 ms   p99 ms   errors");
    const httpResults = [];
    for (const level of LEVELS) {
        const times = []; let errors = 0; const errKinds = {};
        const end = Date.now() + SECONDS * 1000;
        await Promise.all(Array.from({ length: level }, async (_, i) => {
            const s = sessions[i % sessions.length];
            let k = i;
            while (Date.now() < end) {
                const [ep, data] = MIX[k++ % MIX.length];
                const r = await post(`/${ep}`, data, s.H);
                times.push(r.ms);
                if (!r.ok) { errors++; const key = `${ep}:${r.status || r.err}`; errKinds[key] = (errKinds[key] || 0) + 1; }
            }
        }));
        const rps = times.length / SECONDS;
        httpResults.push({ level, rps, p50: pct(times, 50), p95: pct(times, 95), p99: pct(times, 99), errors, errKinds });
        console.log(`${String(level).padStart(6)} ${rps.toFixed(0).padStart(7)} ${pct(times, 50).toFixed(0).padStart(8)} ${pct(times, 95).toFixed(0).padStart(8)} ${pct(times, 99).toFixed(0).padStart(8)} ${String(errors).padStart(8)}${errors ? "  " + JSON.stringify(errKinds) : ""}`);
        await sleep(1500);
    }
    console.log(`server: ${await mem()}\n`);

    // ---------- Live connections ----------
    console.log(`Opening ${SOCKETS} live connections (like ${SOCKETS} open browser tabs)…`);
    const socks = [];
    const t0 = performance.now();
    let authed = 0; let failedConn = 0;
    for (let i = 0; i < SOCKETS; i++) {
        const s = sessions[i % sessions.length];
        const c = io(BASE, { transports: ["websocket"], forceNew: true, reconnection: false, timeout: 20000 });
        c.on("connect", () => { c.emit("active", { id: s.id, token: s.token }); authed++; });
        c.on("connect_error", () => { failedConn++; });
        socks.push({ c, s });
        if (i % 200 === 199) await sleep(150); // don't open them all in the same millisecond
    }
    const deadline = Date.now() + 60000;
    while (authed + failedConn < SOCKETS && Date.now() < deadline) await sleep(200);
    console.log(`connected ${authed}, failed ${failedConn}, in ${((performance.now() - t0) / 1000).toFixed(1)} s`);
    await sleep(2000);

    // ---------- Message fan-out ----------
    const sender = sessions[0];
    const convs = await post("/getChatConversations", {}, sender.H);
    const broadcast = (convs.j.data || []).find((c) => c.type === "broadcast") || (convs.j.data || []).find((c) => c.type === "group");
    if (broadcast) {
        const got = new Map();
        socks.forEach(({ c }, i) => { c.emit("chat_join_room", { conversation_id: broadcast.id }); c.on("chat_conversation_updated", (p) => { if (p?.last_message?.includes?.("load-")) got.set(i, performance.now()); }); });
        await sleep(1500);
        const lat = [];
        for (let n = 0; n < 5; n++) {
            got.clear();
            const sent = performance.now();
            await post("/sendChatMessage", { conversation_id: broadcast.id, message: `load-${Date.now()}-${n}`, message_type: "text" }, sender.H);
            await sleep(3000);
            const arr = [...got.values()].map((t) => t - sent);
            lat.push({ reached: got.size, p50: pct(arr, 50), p95: pct(arr, 95), max: Math.max(0, ...arr) });
        }
        console.log(`\nChat message to "${broadcast.title || "channel"}" with ${authed} open connections:`);
        lat.forEach((l, i) => console.log(`  message ${i + 1}: reached ${l.reached} tabs · p50 ${l.p50.toFixed(0)} ms · p95 ${l.p95.toFixed(0)} ms · slowest ${l.max.toFixed(0)} ms`));
    }

    // HTTP while all sockets are open
    const times = []; let errors = 0;
    const end = Date.now() + SECONDS * 1000;
    await Promise.all(Array.from({ length: 100 }, async (_, i) => {
        const s = sessions[i % sessions.length];
        let k = i;
        while (Date.now() < end) { const [ep, d] = MIX[k++ % MIX.length]; const r = await post(`/${ep}`, d, s.H); times.push(r.ms); if (!r.ok) errors++; }
    }));
    console.log(`\nHTTP with ${authed} live connections open, 100 people: ${(times.length / SECONDS).toFixed(0)} req/s · p50 ${pct(times, 50).toFixed(0)} ms · p95 ${pct(times, 95).toFixed(0)} ms · errors ${errors}`);

    socks.forEach(({ c }) => c.close());
    await sleep(1000);
    console.log(`server: ${await mem()}`);
    process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
