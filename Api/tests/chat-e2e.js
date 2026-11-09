/**
 * End-to-end test of GBTConnect chat (HTTP + live Socket.io) against a running API on the test DB.
 *
 *   node tests/setup-test-db.js
 *   DB_DATABASE=gbt_test PORT=2101 node index.js
 *   npm run test:chat
 */
const fs = require("fs");
const path = require("path");
const { io } = require("socket.io-client");

const BASE = process.env.API_URL || "http://127.0.0.1:2101";
const ENTRY = "bc21e6484530fc9d0313cb816b733396";
const creds = JSON.parse(fs.readFileSync(path.join(__dirname, ".test-accounts.json"), "utf8"));

let pass = 0, fail = 0;
const check = (name, cond, extra = "") => { cond ? pass++ : fail++; console.log(`${cond ? "PASS" : "FAIL"}  ${name}${!cond && extra ? "  -> " + extra : ""}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const post = async (url, data, h = {}) => {
    const r = await fetch(BASE + url, { method: "POST", headers: { "Content-Type": "application/json", EntryKey: ENTRY, ...h }, body: JSON.stringify({ data }) });
    let b = {}; try { b = await r.json(); } catch (e) { }
    return { status: r.status, body: b };
};
const login = async (username) => {
    const r = await post("/login", { server: "GBT", username, password: creds.password });
    if (r.body.error !== "False") throw new Error(`login ${username}: ${r.body.message}`);
    return { id: String(r.body.id), token: r.body.token, username, name: r.body.userdata?.name };
};
/** Connected, authenticated socket that records every event it receives. */
const connect = (u) => new Promise((resolve) => {
    const s = io(BASE, { transports: ["websocket"], forceNew: true, extraHeaders: { Origin: "http://localhost:5173" } });
    s.events = [];
    s.onAny((ev, data) => s.events.push({ ev, data }));
    s.on("connect", () => { s.emit("active", { id: u.id, token: u.token }); setTimeout(() => resolve(s), 400); });
});
const got = (s, ev, pred = () => true) => s.events.some((e) => e.ev === ev && pred(e.data));

(async () => {
    const A = await login("T_MANAGER");   // can create groups
    const B = await login("T_MARKETING");
    const C = await login("T_SALES");     // outsider for the direct chat
    console.log("\n==== GBTConnect chat end-to-end ====");

    const sB = await connect(B);
    const sC = await connect(C);
    const sA = await connect(A);
    await sleep(300);
    check("Presence: B sees A come online", got(sB, "presence_update", (d) => String(d.user_id) === A.id && d.online === true));

    // --- Direct chat
    let r = await post("/createDirectChat", { target_user_id: Number(B.id) }, A);
    check("A starts a direct chat with B", r.body.error === "False" && r.body.data?.id, JSON.stringify(r.body));
    const dm = r.body.data.id;
    r = await post("/createDirectChat", { target_user_id: Number(B.id) }, A);
    check("Starting it again reuses the same chat", r.body.data?.id === dm);

    sA.emit("chat_join_room", { conversation_id: dm });
    sB.emit("chat_join_room", { conversation_id: dm });
    sC.emit("chat_join_room", { conversation_id: dm }); // must be refused (not a member)
    await sleep(300);

    // --- Typing
    sA.emit("chat_typing", { conversation_id: dm });
    await sleep(300);
    check("B sees A typing (with user id)", got(sB, "chat_user_typing", (d) => d.conversation_id === dm && String(d.user_id) === A.id));
    check("Outsider C does not see typing", !got(sC, "chat_user_typing"));

    // --- Send + live delivery + sidebar update
    r = await post("/getChatConversations", {}, B);
    const unreadBefore = Number((r.body.data || []).find((c) => c.id === dm)?.unread_count || 0);
    r = await post("/sendChatMessage", { conversation_id: dm, message: "Hello B", temp_id: "t1" }, A);
    const m1 = r.body.data?.id;
    check("A sends a message", r.body.error === "False" && m1, JSON.stringify(r.body));
    await sleep(400);
    check("B receives it live", got(sB, "chat_new_message", (d) => d.id === m1 && d.message === "Hello B"));
    check("B's chat list gets a live update", got(sB, "chat_conversation_updated", (d) => d.conversation_id === dm && d.last_message === "Hello B"));
    check("Outsider C receives nothing", !got(sC, "chat_new_message") && !got(sC, "chat_conversation_updated"));

    // --- Unread + read receipts
    r = await post("/getChatConversations", {}, B);
    const convB = (r.body.data || []).find((c) => c.id === dm);
    check("B's unread count goes up by 1", Number(convB?.unread_count) === unreadBefore + 1, `${unreadBefore} → ${convB?.unread_count}`);
    check("B's list shows A is online", convB?.other_user?.online === true, JSON.stringify(convB?.other_user?.online));
    r = await post("/getChatMessages", { conversation_id: dm }, B);
    check("B opens the chat and sees the message", (r.body.data || []).some((m) => m.id === m1));
    await sleep(300);
    check("A gets a read receipt from B", got(sA, "chat_read", (d) => d.conversation_id === dm && String(d.user_id) === B.id && d.last_read_message_id >= m1));
    r = await post("/getChatConversations", {}, B);
    check("B's unread count is back to 0", Number((r.body.data || []).find((c) => c.id === dm)?.unread_count) === 0);
    r = await post("/getChatMessages", { conversation_id: dm }, A);
    const rsB = (r.body.read_state || []).find((x) => String(x.user_id) === B.id);
    check("read_state shows B read the message", rsB && rsB.last_read_message_id >= m1, JSON.stringify(rsB));

    // --- Reply
    r = await post("/sendChatMessage", { conversation_id: dm, message: "Hi A, replying", reply_to_id: m1 }, B);
    const m2 = r.body.data?.id;
    check("B replies to A's message", r.body.data?.reply_to?.id === m1 && r.body.data.reply_to.message === "Hello B", JSON.stringify(r.body.data?.reply_to));
    r = await post("/sendChatMessage", { conversation_id: dm, message: "bad reply", reply_to_id: 999999 }, B);
    check("Reply to a message from another chat is ignored", r.body.error === "False" && !r.body.data?.reply_to_id);
    r = await post("/getChatMessages", { conversation_id: dm }, A);
    check("Reply quote survives a reload", (r.body.data || []).find((m) => m.id === m2)?.reply_to?.sender_name !== undefined);

    // --- Reactions
    r = await post("/reactChatMessage", { message_id: m1, emoji: "👍" }, B);
    check("B reacts 👍", r.body.error === "False" && r.body.data.reactions[0]?.emoji === "👍" && r.body.data.reactions[0].count === 1, JSON.stringify(r.body));
    await sleep(300);
    check("A sees the reaction live", got(sA, "chat_message_reaction", (d) => d.message_id === m1 && d.reactions.some((x) => x.emoji === "👍")));
    r = await post("/reactChatMessage", { message_id: m1, emoji: "❤️" }, B);
    check("Changing reaction replaces it (one per person)", r.body.data.reactions.length === 1 && r.body.data.reactions[0].emoji === "❤️", JSON.stringify(r.body.data?.reactions));
    r = await post("/reactChatMessage", { message_id: m1, emoji: "👍" }, A);
    check("Two people → two reactions", r.body.data.reactions.length === 2);
    r = await post("/reactChatMessage", { message_id: m1, emoji: "👍" }, A);
    check("Same emoji again removes it", r.body.data.reactions.length === 1);
    r = await post("/reactChatMessage", { message_id: m1, emoji: "<script>" }, B);
    check("Rejects non-emoji reaction", r.body.error === "True");
    r = await post("/reactChatMessage", { message_id: m1, emoji: "😀" }, C);
    check("Outsider cannot react", r.body.error === "True");
    r = await post("/getChatMessages", { conversation_id: dm }, A);
    check("Reactions survive a reload", (r.body.data || []).find((m) => m.id === m1)?.reactions?.[0]?.users?.length === 1);

    // --- Edit / delete
    r = await post("/editChatMessage", { message_id: m1, message: "Hello B (edited)" }, A);
    check("A edits own message", r.body.error === "False");
    r = await post("/editChatMessage", { message_id: m2, message: "hack" }, A);
    check("A cannot edit B's message", r.status === 403);
    r = await post("/deleteChatMessage", { message_id: m2 }, B);
    check("B deletes own message", r.body.error === "False");
    r = await post("/getChatMessages", { conversation_id: dm }, A);
    const deleted = (r.body.data || []).find((m) => m.id === m2);
    check("Deleted message stays as a placeholder with no content", deleted && Number(deleted.is_deleted) === 1 && deleted.message === "" && !deleted.reply_to, JSON.stringify(deleted));

    // --- Attachments
    const png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
    r = await post("/uploadChatAttachment", { base64: png, filename: "dot.png" }, A);
    check("Upload image", r.body.error === "False" && r.body.data?.kind === "image", JSON.stringify(r.body));
    const img = r.body.data;
    r = await post("/uploadChatAttachment", { base64: "PGgxPmhpPC9oMT4=", filename: "evil.html" }, A);
    check("Upload of .html is rejected", r.body.error === "True");
    r = await post("/uploadChatAttachment", { base64: "UklGRiQAAABXQVZF", filename: "voice.webm" }, A);
    check("Upload voice note (webm)", r.body.error === "False" && r.body.data?.kind === "audio");
    r = await post("/sendChatMessage", { conversation_id: dm, message_type: "image", attachment_url: img.url, attachment_name: img.name, attachment_size: img.size }, A);
    check("Send image message", r.body.error === "False" && r.body.data.message_type === "image");
    r = await post("/sendChatMessage", { conversation_id: dm, message_type: "image", attachment_url: "data:image/png;base64,AAAA" }, A);
    check("Inline data: attachment rejected", r.body.error === "True");
    r = await post("/sendChatMessage", { conversation_id: dm, message_type: "image", attachment_url: "https://evil.example/x.png" }, A);
    check("External attachment URL rejected", r.body.error === "True");
    const file = await fetch(BASE + img.url);
    check("Uploaded file is served", file.status === 200);

    // --- Pagination
    for (let i = 0; i < 55; i++) await post("/sendChatMessage", { conversation_id: dm, message: `bulk ${i}` }, A);
    r = await post("/getChatMessages", { conversation_id: dm }, B);
    const page = r.body.data || [];
    check("First page = newest 50, oldest→newest", page.length === 50 && page[49].message === "bulk 54" && page[0].id < page[49].id, `${page.length} ${page[49]?.message}`);
    check("has_more is true", r.body.has_more === true);
    r = await post("/getChatMessages", { conversation_id: dm, before_id: page[0].id }, B);
    check("Older page loads messages before the first one", (r.body.data || []).length > 0 && r.body.data.every((m) => m.id < page[0].id) && r.body.data.some((m) => m.id === m1));

    // --- Mark read endpoint
    r = await post("/markChatRead", { conversation_id: dm }, B);
    check("markChatRead works", r.body.error === "False" && r.body.data.last_read_message_id >= page[49].id);
    r = await post("/markChatRead", { conversation_id: dm }, C);
    check("Outsider cannot mark read", r.status === 403);

    // --- Group chat
    r = await post("/createGroupChat", { title: "E2E Group", participant_ids: [Number(B.id), Number(C.id)] }, A);
    const grp = r.body.data?.id;
    check("Manager creates a group with B and C", r.body.error === "False" && grp, JSON.stringify(r.body));
    await sleep(300);
    sB.emit("chat_join_room", { conversation_id: grp });
    sC.emit("chat_join_room", { conversation_id: grp });
    await sleep(300);
    r = await post("/sendChatMessage", { conversation_id: grp, message: "Group hello" }, A);
    await sleep(300);
    check("Both members get the group message", got(sB, "chat_new_message", (d) => d.conversation_id === grp) && got(sC, "chat_new_message", (d) => d.conversation_id === grp));
    r = await post("/updateGroupParticipants", { conversation_id: grp, remove_user_ids: [Number(C.id)] }, A);
    check("Manager removes C from the group", r.body.error === "False", JSON.stringify(r.body));
    r = await post("/getChatMessages", { conversation_id: grp }, C);
    check("Removed member can no longer read it", r.status === 403);

    // --- Presence offline + last seen
    sA.close();
    await sleep(500);
    check("B sees A go offline with last seen", got(sB, "presence_update", (d) => String(d.user_id) === A.id && d.online === false && !!d.last_seen_at));
    r = await post("/getChatPresence", { user_ids: [Number(A.id), Number(B.id)] }, B);
    const pA = (r.body.data || []).find((x) => String(x.user_id) === A.id);
    const pB = (r.body.data || []).find((x) => String(x.user_id) === B.id);
    check("Presence API: A offline with last_seen, B online", pA && !pA.online && pA.last_seen_at && pB?.online === true, JSON.stringify(r.body.data));

    sB.close(); sC.close();
    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
