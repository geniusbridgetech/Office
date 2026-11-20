/**
 * Deleted chat messages: members never receive them; Admins get them in full (shown with the eye).
 *
 *   node tests/setup-test-db.js
 *   DB_DATABASE=gbt_test PORT=2101 node index.js
 *   node tests/chat-deleted-e2e.js          (API_URL=http://127.0.0.1:2100 to use another port)
 */
const fs = require("fs");
const path = require("path");
const { io } = require("socket.io-client");

const BASE = process.env.API_URL || "http://127.0.0.1:2101";
const ENTRY = "bc21e6484530fc9d0313cb816b733396";
const creds = JSON.parse(fs.readFileSync(path.join(__dirname, ".test-accounts.json"), "utf8"));

let pass = 0, fail = 0;
const check = (n, c, x = "") => { c ? pass++ : fail++; console.log(`${c ? "PASS" : "FAIL"}  ${n}${!c && x ? "  -> " + x : ""}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const post = async (url, data, h = {}) => {
    const r = await fetch(BASE + url, { method: "POST", headers: { "Content-Type": "application/json", EntryKey: ENTRY, ...h }, body: JSON.stringify({ data }) });
    let b = {}; try { b = await r.json(); } catch (e) { }
    return b;
};
const login = async (u) => {
    const r = await post("/login", { server: "GBT", username: u, password: creds.password });
    if (r.error !== "False") throw new Error(`login ${u}: ${r.message}`);
    return { id: String(r.id), token: r.token };
};
const connect = (u) => new Promise((res) => {
    const s = io(BASE, { transports: ["websocket"], forceNew: true, extraHeaders: { Origin: "http://localhost:5173" } });
    s.on("connect", () => { s.emit("active", { id: u.id, token: u.token }); setTimeout(() => res(s), 400); });
});

(async () => {
    const A = await login("T_MANAGER"), B = await login("T_MARKETING"), ADM = await login("T_ADMIN");
    let r = await post("/createGroupChat", { title: "Delete test " + Date.now(), participant_ids: [Number(B.id), Number(ADM.id)] }, A);
    const g = r.data?.id;
    check("group created", !!g, JSON.stringify(r));

    const m1 = (await post("/sendChatMessage", { conversation_id: g, message: "keep me" }, A)).data?.id;
    const m2 = (await post("/sendChatMessage", { conversation_id: g, message: "secret text", reply_to_id: m1 }, A)).data?.id;
    const m3 = (await post("/sendChatMessage", { conversation_id: g, message: "quoting the secret", reply_to_id: m2 }, B)).data?.id;
    const m4 = (await post("/sendChatMessage", { conversation_id: g, message: "last one" }, A)).data?.id;
    check("4 messages sent", m1 && m2 && m3 && m4);

    const sB = await connect(B);
    sB.emit("chat_join_room", { conversation_id: g });
    await sleep(300);
    const events = [];
    sB.on("chat_message_deleted", (d) => events.push(d));

    r = await post("/deleteChatMessage", { message_id: m2 }, A);
    check("sender deletes a message", r.error === "False", JSON.stringify(r));
    check("no preview change when an older message is deleted", r.data && r.data.last_message === undefined);

    r = await post("/getChatMessages", { conversation_id: g }, B);
    const bIds = (r.data || []).map((m) => m.id);
    check("member no longer receives the deleted message", !bIds.includes(m2), bIds.join(","));
    check("member still has the others", [m1, m3, m4].every((id) => bIds.includes(id)));
    const q = (r.data || []).find((m) => m.id === m3)?.reply_to;
    check("member: quote of the deleted message has no text", q && q.is_deleted === 1 && q.message === "", JSON.stringify(q));
    check("member: deleted text appears nowhere", !JSON.stringify(r.data).includes("secret text"));

    r = await post("/getChatMessages", { conversation_id: g }, ADM);
    const dm = (r.data || []).find((m) => m.id === m2);
    check("Admin receives the deleted message with its text", dm && Number(dm.is_deleted) === 1 && dm.message === "secret text", JSON.stringify(dm));
    const aq = (r.data || []).find((m) => m.id === m3)?.reply_to;
    check("Admin: quote keeps the deleted text", aq && aq.message === "secret text");

    r = await post("/deleteChatMessage", { message_id: m4 }, A);
    check("deleting the newest message returns the new preview", r.data?.last_message === "quoting the secret", JSON.stringify(r.data));
    await sleep(500);
    const ev = events.find((e) => e.message_id === m4);
    check("live event carries the new preview", ev && ev.last_message === "quoting the secret", JSON.stringify(events));
    r = await post("/getChatConversations", {}, B);
    const conv = (r.data || []).find((c) => c.id === g);
    check("chat list preview falls back to the newest visible message", conv && conv.last_message === "quoting the secret" && conv.last_message_id === m3);

    r = await post("/deleteChatMessage", { message_id: m1 }, B);
    check("member can't delete someone else's message", r.error === "True");

    sB.close();
    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
