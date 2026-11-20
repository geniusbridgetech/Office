/**
 * Meeting guests (outside people with a link, no account) — against the LOCAL TEST API.
 *   DB_DATABASE=gbt_test PORT=2101 node index.js   →   node tests/guest-e2e.js
 */
const fs = require("fs");
const path = require("path");
const { io } = require("socket.io-client");
const BASE = process.env.API_URL || "http://127.0.0.1:2101";
const ENTRY = "bc21e6484530fc9d0313cb816b733396";
const creds = JSON.parse(fs.readFileSync(path.join(__dirname, ".test-accounts.json"), "utf8"));
let pass = 0, fail = 0;
const check = (name, cond, extra = "") => { cond ? pass++ : fail++; console.log(`${cond ? "PASS" : "FAIL"}  ${name}${!cond && extra ? "  -> " + extra : ""}`); };
const post = async (url, data, h = {}) => {
    const r = await fetch(BASE + url, { method: "POST", headers: { "Content-Type": "application/json", EntryKey: ENTRY, ...h }, body: JSON.stringify({ data }) });
    return { http: r.status, ...(await r.json().catch(() => ({}))) };
};
const sock = (id, token) => new Promise((res) => { const c = io(BASE, { transports: ["websocket"], forceNew: true }); c.on("connect", () => { c.emit("active", { id, token }); setTimeout(() => res(c), 400); }); });
const ask = (s, ev, data) => new Promise((res) => { const t = setTimeout(() => res({ ok: false, timeout: true }), 3000); s.emit(ev, data, (r) => { clearTimeout(t); res(r); }); });

(async () => {
    const lg = await post("/login", { server: "GBT", username: "T_MANAGER", password: creds.password });
    const H = { id: String(lg.id), token: lg.token, username: lg.username };
    const m1 = await post("/createMeeting", { title: "Client call" }, H);
    const m2 = await post("/createMeeting", { title: "Other meeting" }, H);
    const code = m1.data?.code; const other = m2.data?.code;
    check("Host creates a meeting", !!code && !!other);

    const info = await post("/guestMeetingInfo", { code, w: 1 });
    check("A visitor can see the meeting's title before joining", info.error === "False" && info.data?.title === "Client call" && info.data.started === false, JSON.stringify(info));
    check("Unknown code is refused", (await post("/guestMeetingInfo", { code: "zzz-zzzz-zzz", w: 1 })).error === "True");
    check("A name is required", (await post("/guestJoin", { code, w: 1, name: "" })).error === "True");
    const g = await post("/guestJoin", { code, w: 1, name: "Maria <b>Client</b>" });
    check("Guest gets a pass, with a cleaned name", g.error === "False" && g.data?.id < 0 && g.data.name === "Maria bClient/b (Guest)", JSON.stringify(g.data));
    const GH = { id: String(g.data.id), token: g.data.token, username: "GUEST" };

    check("Guest can read their meeting", (await post("/getMeeting", { code }, GH)).error === "False");
    check("Guest cannot read another meeting", (await post("/getMeeting", { code: other }, GH)).http === 403);
    for (const ep of ["getChatUsers", "getChatConversations", "getPipeline", "getUsers", "getMailbox", "listOfficeFiles", "createMeeting", "getMyMeetings", "home", "sendChatMessage"]) {
        check(`Guest blocked from /${ep}`, (await post(`/${ep}`, {}, GH)).http === 403);
    }
    check("A guest pass can't be used with a real user's id", (await post("/getMeeting", { code }, { ...GH, id: String(lg.id) })).http === 401);

    const gs = await sock(g.data.id, g.data.token);
    const early = await ask(gs, "meeting_join", { code });
    check("Guest can't start the meeting; waits for the host", early.ok === false && early.code === "not_started", JSON.stringify(early));
    check("Guest can't join a different meeting", (await ask(gs, "meeting_join", { code: other })).ok === false);
    check("Guest can't start a call", (await ask(gs, "call_start", { conversation_id: 1, kind: "audio" })).timeout === true);

    const hs = await sock(lg.id, lg.token);
    const joinedEvents = [];
    hs.on("call_participant_joined", (p) => joinedEvents.push(p));
    const hj = await ask(hs, "meeting_join", { code });
    check("Host joins the meeting", hj.ok === true, JSON.stringify(hj).slice(0, 200));
    const gj = await ask(gs, "meeting_join", { code });
    check("Guest joins once the host is in", gj.ok === true && gj.call?.participants?.length === 2, JSON.stringify(gj).slice(0, 300));
    await new Promise((r) => setTimeout(r, 300));
    check("Host sees them marked as a guest", joinedEvents.some((e) => e.participant?.guest === true && /\(Guest\)$/.test(e.participant.name)), JSON.stringify(joinedEvents));
    check("Guest is not the host and can't remove people", (await ask(gs, "call_host_action", { call_id: gj.call.id, action: "remove", target: lg.id })).timeout === true);
    const removed = new Promise((res) => { gs.on("call_host_action", (p) => res(p)); setTimeout(() => res(null), 2000); });
    await ask(hs, "call_host_action", { call_id: hj.call.id, action: "remove", target: g.data.id });
    check("Host can remove the guest", (await removed)?.action === "removed");
    gs.close(); hs.close();
    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
