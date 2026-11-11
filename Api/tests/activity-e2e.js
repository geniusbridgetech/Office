/**
 * Activity feed test (getChatActivity) against a running API on the test DB.
 *
 *   DB_DATABASE=gbt_test PORT=2101 node index.js
 *   node tests/activity-e2e.js
 */
const fs = require("fs");
const path = require("path");

const BASE = process.env.API_URL || "http://127.0.0.1:2101";
const ENTRY = "bc21e6484530fc9d0313cb816b733396";
const creds = JSON.parse(fs.readFileSync(path.join(__dirname, ".test-accounts.json"), "utf8"));

let pass = 0, fail = 0;
const check = (name, cond, extra = "") => { cond ? pass++ : fail++; console.log(`${cond ? "PASS" : "FAIL"}  ${name}${!cond && extra ? "  -> " + extra : ""}`); };
const post = async (url, data, h = {}) => {
    const r = await fetch(BASE + url, { method: "POST", headers: { "Content-Type": "application/json", EntryKey: ENTRY, ...h }, body: JSON.stringify({ data }) });
    return r.json().catch(() => ({}));
};
const login = async (username) => {
    const r = await post("/login", { server: "GBT", username, password: creds.password });
    if (r.error !== "False") throw new Error(`login ${username}: ${r.message}`);
    return { id: r.id, H: { id: String(r.id), token: r.token, username: r.username }, name: r.userdata?.name || r.username, username: r.username };
};

(async () => {
    const A = await login("T_MANAGER");
    const B = await login("T_MARKETING");
    const C = await login("T_SALES");

    const dc = await post("/createDirectChat", { target_user_id: B.id }, A.H);
    const convId = dc.data?.id || dc.data?.conversation_id;
    check("Direct chat between A and B", !!convId, JSON.stringify(dc).slice(0, 200));

    const tag = Date.now().toString(36);
    const mine = await post("/sendChatMessage", { conversation_id: convId, message: `B's message ${tag}`, message_type: "text" }, B.H);
    const mention = await post("/sendChatMessage", { conversation_id: convId, message: `Hi @${B.username} please check ${tag}`, message_type: "text" }, A.H);
    const reply = await post("/sendChatMessage", { conversation_id: convId, message: `Thread reply ${tag}`, message_type: "text", reply_to_id: mine.data?.id }, A.H);
    await post("/reactChatMessage", { message_id: mine.data?.id, emoji: "👍" }, A.H);
    check("Messages sent", mention.error === "False" && reply.error === "False", JSON.stringify(mention).slice(0, 160));

    const act = await post("/getChatActivity", {}, B.H);
    const items = act.data || [];
    check("Activity loads", act.error === "False", act.message);
    check("Mention shows for B", items.some((i) => i.kind === "mention" && i.message_id === mention.data?.id && i.unread));
    check("Thread reply shows for B", items.some((i) => i.kind === "reply" && i.message_id === reply.data?.id));
    check("Reaction shows for B", items.some((i) => i.kind === "reaction" && i.message_id === mine.data?.id && i.emoji === "👍"));
    check("B's own message is not activity", !items.some((i) => i.kind !== "reaction" && i.sender_id === B.id));

    const actA = await post("/getChatActivity", {}, A.H);
    check("A does not see B's mention of A's chat as A's activity", !(actA.data || []).some((i) => i.message_id === mention.data?.id));

    const actC = await post("/getChatActivity", {}, C.H);
    check("Outsider C sees nothing from A–B chat", !(actC.data || []).some((i) => i.conversation_id === convId));

    const noAuth = await post("/getChatActivity", {});
    check("Signed-out request is refused", noAuth.error !== "False");

    await post("/markChatRead", { conversation_id: convId }, B.H);
    const after = await post("/getChatActivity", {}, B.H);
    check("Mention is read after B opens the chat", (after.data || []).some((i) => i.message_id === mention.data?.id && !i.unread));

    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
