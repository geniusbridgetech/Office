/**
 * Sheets / Docs / Mail test against a running API on the test DB.
 *
 *   DB_DATABASE=gbt_test PORT=2101 MAIL_DOMAIN=gbt.test node index.js
 *   node tests/office-e2e.js
 */
const fs = require("fs");
const path = require("path");
const { io } = require("socket.io-client");

const BASE = process.env.API_URL || "http://127.0.0.1:2101";
const DOMAIN = process.env.MAIL_DOMAIN || "gbt.test";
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
    return { id: r.id, token: r.token, H: { id: String(r.id), token: r.token, username: r.username }, username: r.username, addr: `${r.username.toLowerCase()}@${DOMAIN}` };
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sock = (u) => new Promise((res) => {
    const s = io(BASE, { transports: ["websocket"] });
    s.on("connect", () => { s.emit("active", { id: u.id, token: u.token }); setTimeout(() => res(s), 300); });
});

(async () => {
    const A = await login("T_MANAGER");
    const B = await login("T_MARKETING");
    const C = await login("T_SALES");
    const tag = Date.now().toString(36);

    /* ---------------- Sheets & Docs ---------------- */
    const sheet = await post("/createOfficeFile", { kind: "sheet", title: `Budget ${tag}` }, A.H);
    const sid = sheet.data?.id;
    check("Create spreadsheet", !!sid, JSON.stringify(sheet));
    const got = await post("/getOfficeFile", { id: sid }, A.H);
    check("Owner opens it with a blank sheet", got.data?.role === "owner" && got.data.content?.sheets?.length === 1);
    check("Outsider can't open it", (await post("/getOfficeFile", { id: sid }, C.H)).error === "True");
    check("Outsider can't save it", (await post("/saveOfficeFile", { id: sid, patch: { ops: [{ sheet: "s1", cells: { A1: { v: "x" } } }] } }, C.H)).error === "True");
    check("Signed-out request refused", (await post("/getOfficeFile", { id: sid })).error !== "False");

    await post("/shareOfficeFile", { id: sid, user_id: B.id, role: "viewer" }, A.H);
    check("Viewer can open", (await post("/getOfficeFile", { id: sid }, B.H)).data?.role === "viewer");
    check("Viewer can't save", (await post("/saveOfficeFile", { id: sid, patch: { ops: [{ sheet: "s1", cells: { A1: { v: "x" } } }] } }, B.H)).code === "read_only");
    check("Only the owner can share", (await post("/shareOfficeFile", { id: sid, user_id: C.id, role: "editor" }, B.H)).error === "True");
    await post("/shareOfficeFile", { id: sid, user_id: B.id, role: "editor" }, A.H);

    // live: B listens while A edits
    const sB = await sock(B);
    const seen = [];
    sB.on("office_file_changed", (p) => seen.push(p));
    sB.emit("office_join", { file_id: sid });
    const sC = await sock(C);
    const seenC = [];
    sC.on("office_file_changed", (p) => seenC.push(p));
    sC.emit("office_join", { file_id: sid });
    await sleep(400);

    // two people typing in different cells at the same moment both stick
    await Promise.all([
        post("/saveOfficeFile", { id: sid, patch: { ops: [{ sheet: "s1", cells: { A1: { v: "10" }, A2: { v: "=A1*2" } } }] }, client_id: "a" }, A.H),
        post("/saveOfficeFile", { id: sid, patch: { ops: [{ sheet: "s1", cells: { B1: { v: "hello" } } }] }, client_id: "b" }, B.H),
    ]);
    const after = await post("/getOfficeFile", { id: sid }, A.H);
    const cells = after.data.content.sheets[0].cells;
    check("Simultaneous edits in different cells are both kept", cells.A1?.v === "10" && cells.A2?.v === "=A1*2" && cells.B1?.v === "hello", JSON.stringify(cells));
    await sleep(400);
    check("Editor gets live changes", seen.some((p) => p.client_id === "a" && p.patch));
    check("Someone without access gets no live changes", seenC.length === 0);
    check("Bad cell names are ignored", !(await post("/saveOfficeFile", { id: sid, patch: { ops: [{ sheet: "s1", cells: { "../../x": { v: 1 }, __proto__: { v: 1 } } }] } }, A.H), (await post("/getOfficeFile", { id: sid }, A.H)).data.content.sheets[0].cells["../../x"]));

    // full save on an old version is refused with the latest copy
    const fresh = await post("/getOfficeFile", { id: sid }, A.H);
    const v = fresh.data.version;
    const full = await post("/saveOfficeFile", { id: sid, content: { ...fresh.data.content, sheets: [...fresh.data.content.sheets, { id: "s2", name: "Two", cells: {} }] }, base_version: v }, A.H);
    check("Full save on the latest version works", full.error === "False", JSON.stringify(full));
    const stale = await post("/saveOfficeFile", { id: sid, content: fresh.data.content, base_version: v }, B.H);
    check("Stale full save is refused as a conflict", stale.code === "conflict" && stale.data?.content?.sheets?.length === 2);

    await post("/renameOfficeFile", { id: sid, title: `Renamed ${tag}` }, B.H);
    const listB = await post("/listOfficeFiles", { kind: "sheet", filter: "shared" }, B.H);
    check("Shared file shows for B with the new name", (listB.data || []).some((f) => f.id === sid && f.title === `Renamed ${tag}`));
    check("Not in C's list", !((await post("/listOfficeFiles", { kind: "sheet" }, C.H)).data || []).some((f) => f.id === sid));

    await post("/shareOfficeFile", { id: sid, user_id: B.id, role: null }, A.H);
    check("Removing access works", (await post("/getOfficeFile", { id: sid }, B.H)).error === "True");
    sB.close(); sC.close();

    const doc = await post("/createOfficeFile", { kind: "doc", title: `Notes ${tag}`, content: { html: '<p onclick="steal()">Hi<script>alert(1)</script><img src="x" onerror="bad()"><a href="javascript:alert(1)">x</a></p>' } }, A.H);
    const d = await post("/getOfficeFile", { id: doc.data.id }, A.H);
    check("Document HTML is cleaned (no scripts, handlers or javascript: links)", !/script|onclick|onerror|javascript:/i.test(d.data.content.html), d.data.content.html);
    check("Viewer copy works", (await post("/copyOfficeFile", { id: doc.data.id }, A.H)).data?.id > 0);
    check("Trash needs owner", (await post("/trashOfficeFile", { id: doc.data.id, trashed: true }, C.H)).error === "True");
    await post("/trashOfficeFile", { id: doc.data.id, trashed: true }, A.H);
    check("Trashed file is in Trash", ((await post("/listOfficeFiles", { kind: "doc", filter: "trash" }, A.H)).data || []).some((f) => f.id === doc.data.id));
    check("Delete forever", (await post("/deleteOfficeFile", { id: doc.data.id }, A.H)).error === "False");

    /* ---------------- Mail ---------------- */
    const settings = await post("/getMailSettings", {}, A.H);
    check("Mail address", settings.data?.address === A.addr, JSON.stringify(settings.data));

    const sBm = await sock(B);
    const newMail = [];
    sBm.on("mail_new", (p) => newMail.push(p));
    const sent = await post("/sendMail", {
        to: [`Recruiter <${B.addr}>`], cc: [], bcc: [C.addr], subject: `Hello ${tag}`,
        html: `<p>Hi <b>there</b><script>x()</script><img src=x onerror=y></p>`,
    }, A.H);
    check("Send to a colleague", sent.error === "False", JSON.stringify(sent));
    await sleep(300);
    check("Recipient gets a live notification", newMail.some((p) => p.subject === `Hello ${tag}`));

    const inboxB = await post("/getMailbox", { folder: "inbox" }, B.H);
    const tB = (inboxB.data?.threads || []).find((t) => t.subject === `Hello ${tag}`);
    check("In B's inbox, unread", !!tB && tB.unread, JSON.stringify(inboxB).slice(0, 300));
    const counts = await post("/getMailCounts", {}, B.H);
    check("Unread count", counts.data?.inbox >= 1);
    const sentA = await post("/getMailbox", { folder: "sent" }, A.H);
    check("In A's Sent", (sentA.data?.threads || []).some((t) => t.thread_key === sent.data.thread_key));

    const thB = await post("/getMailThread", { thread_key: tB.thread_key }, B.H);
    const mB = thB.data?.messages?.[0];
    check("HTML is cleaned", mB && !/script|onerror/i.test(mB.html), mB?.html);
    check("Bcc is hidden from the To recipient", mB && mB.bcc.length === 0);
    const thC = await post("/getMailThread", { thread_key: tB.thread_key }, C.H);
    check("Bcc recipient got it", thC.error === "False");
    check("Bcc recipient can't see other Bcc", thC.data?.messages?.[0]?.bcc?.length === 0);
    const thA = await post("/getMailThread", { thread_key: tB.thread_key }, A.H);
    check("Sender sees the Bcc", thA.data?.messages?.[0]?.bcc?.[0]?.address === C.addr);
    const T = await login("T_COMPLIANCE");
    check("Someone not on the mail can't open it", (await post("/getMailThread", { thread_key: tB.thread_key }, T.H)).error === "True");
    check("Opening marks it read", !((await post("/getMailbox", { folder: "inbox" }, B.H)).data.threads.find((t) => t.thread_key === tB.thread_key)?.unread));

    const rep = await post("/sendMail", { to: [A.addr], subject: `Re: Hello ${tag}`, html: "<p>Thanks!</p>", reply_to_message_id: mB.id }, B.H);
    check("Reply stays in the same conversation", rep.data?.thread_key === tB.thread_key);
    const thA2 = await post("/getMailThread", { thread_key: tB.thread_key }, A.H);
    check("A sees 2 messages in the thread", thA2.data?.messages?.length === 2);
    check("A can't reply on a message they never got", (await post("/sendMail", { to: [B.addr], subject: "x", html: "x", reply_to_message_id: 999999999 }, A.H)).data?.thread_key !== tB.thread_key);

    check("Unknown GBT address is refused", (await post("/sendMail", { to: [`nobody_${tag}@${DOMAIN}`], subject: "x", html: "x" }, A.H)).error === "True");
    check("Bad address is refused", (await post("/sendMail", { to: ["not an email"], subject: "x", html: "x" }, A.H)).error === "True");
    const ext = await post("/sendMail", { to: ["someone@example.com"], subject: "x", html: "x" }, A.H);
    check("Outside address refused clearly while SMTP isn't set up", ext.error === "True" && /outside/i.test(ext.message), ext.message);
    check("No recipients refused", (await post("/sendMail", { to: [], subject: "x", html: "x" }, A.H)).error === "True");

    // labels, archive, star, search, trash, spam
    check("Create label", (await post("/saveMailLabel", { name: `Clients ${tag}`, color: "#1264a3" }, B.H)).error === "False");
    check("Built-in names are refused", (await post("/saveMailLabel", { name: "Inbox" }, B.H)).error === "True");
    await post("/updateMailThreads", { thread_keys: [tB.thread_key], action: "label_add", value: `Clients ${tag}` }, B.H);
    check("Label view", ((await post("/getMailbox", { label: `Clients ${tag}` }, B.H)).data?.threads || []).some((t) => t.thread_key === tB.thread_key));
    await post("/updateMailThreads", { thread_keys: [tB.thread_key], action: "star" }, B.H);
    check("Starred view", ((await post("/getMailbox", { folder: "starred" }, B.H)).data?.threads || []).some((t) => t.thread_key === tB.thread_key));
    await post("/updateMailThreads", { thread_keys: [tB.thread_key], action: "archive" }, B.H);
    check("Archive removes from inbox", !((await post("/getMailbox", { folder: "inbox" }, B.H)).data?.threads || []).some((t) => t.thread_key === tB.thread_key));
    check("…but it's in All mail", ((await post("/getMailbox", { folder: "all" }, B.H)).data?.threads || []).some((t) => t.thread_key === tB.thread_key));
    check("Search from:", ((await post("/getMailbox", { folder: "all", q: `from:${A.username.toLowerCase()} ${tag}` }, B.H)).data?.threads || []).some((t) => t.thread_key === tB.thread_key));
    check("Search finds nothing for junk", ((await post("/getMailbox", { folder: "all", q: `zzz${tag}qqq` }, B.H)).data?.threads || []).length === 0);
    check("A's copy is not affected by B's archive", ((await post("/getMailbox", { folder: "inbox" }, A.H)).data?.threads || []).some((t) => t.thread_key === tB.thread_key));
    await post("/updateMailThreads", { thread_keys: [tB.thread_key], action: "trash" }, B.H);
    check("Trash", ((await post("/getMailbox", { folder: "trash" }, B.H)).data?.threads || []).some((t) => t.thread_key === tB.thread_key));
    check("Can't act on someone else's mail", (await post("/updateMailThreads", { thread_keys: [tB.thread_key], action: "delete_forever" }, T.H)).error === "False"
        && (await post("/getMailThread", { thread_key: tB.thread_key }, A.H)).error === "False");
    await post("/updateMailThreads", { thread_keys: [tB.thread_key], action: "delete_forever" }, B.H);
    check("Delete forever for B only", (await post("/getMailThread", { thread_key: tB.thread_key, include_trashed: true }, B.H)).error === "True"
        && (await post("/getMailThread", { thread_key: tB.thread_key }, A.H)).error === "False");

    // snooze
    const s2 = await post("/sendMail", { to: [B.addr], subject: `Snooze ${tag}`, html: "x" }, A.H);
    await post("/updateMailThreads", { thread_keys: [s2.data.thread_key], action: "snooze", value: new Date(Date.now() + 3600e3).toISOString() }, B.H);
    check("Snoozed mail leaves the inbox", !((await post("/getMailbox", { folder: "inbox" }, B.H)).data?.threads || []).some((t) => t.thread_key === s2.data.thread_key)
        && ((await post("/getMailbox", { folder: "snoozed" }, B.H)).data?.threads || []).some((t) => t.thread_key === s2.data.thread_key));

    // drafts & scheduled
    const dr = await post("/saveMailDraft", { to: [B.addr], subject: `Draft ${tag}`, html: "<p>wip</p>" }, A.H);
    check("Save draft", dr.data?.draft_id > 0);
    check("Draft is only in Drafts, not delivered", ((await post("/getMailbox", { folder: "drafts" }, A.H)).data?.threads || []).some((t) => t.subject === `Draft ${tag}`)
        && !((await post("/getMailbox", { folder: "inbox" }, B.H)).data?.threads || []).some((t) => t.subject === `Draft ${tag}`));
    check("Someone else can't open the draft", (await post("/getMailDraft", { draft_id: dr.data.draft_id }, B.H)).error === "True");
    check("…or send it", (await post("/sendMail", { to: [C.addr], subject: "hijack", html: "x", draft_id: dr.data.draft_id }, B.H)).data?.thread_key !== dr.data.thread_key);
    const sentDraft = await post("/sendMail", { to: [B.addr], subject: `Draft ${tag}`, html: "<p>done</p>", draft_id: dr.data.draft_id }, A.H);
    check("Sending a draft delivers it and empties Drafts", sentDraft.error === "False" && !((await post("/getMailbox", { folder: "drafts" }, A.H)).data?.threads || []).some((t) => t.subject === `Draft ${tag}`));

    const sch = await post("/sendMail", { to: [B.addr], subject: `Later ${tag}`, html: "x", scheduled_at: new Date(Date.now() + 86400e3).toISOString() }, A.H);
    check("Schedule send", sch.error === "False" && !!sch.data.scheduled_at);
    check("Scheduled mail isn't delivered yet", !((await post("/getMailbox", { folder: "inbox" }, B.H)).data?.threads || []).some((t) => t.subject === `Later ${tag}`)
        && ((await post("/getMailbox", { folder: "scheduled" }, A.H)).data?.threads || []).some((t) => t.subject === `Later ${tag}`));
    await post("/updateMailThreads", { thread_keys: [sch.data.thread_key], action: "cancel_schedule" }, A.H);
    check("Cancel schedule moves it to Drafts", ((await post("/getMailbox", { folder: "drafts" }, A.H)).data?.threads || []).some((t) => t.subject === `Later ${tag}`));
    const del = await post("/deleteMailDraft", { draft_id: sch.data.id }, A.H);
    check("Discard draft", del.error === "False");

    const contacts = await post("/getMailContacts", {}, A.H);
    check("Contacts list colleagues", (contacts.data || []).some((c) => c.address === B.addr && c.internal));
    check("Settings save", (await post("/saveMailSettings", { undo_seconds: 10, signature_html: "<p>A<script>x</script></p>" }, A.H)).data?.signature_html === "<p>A</p>");
    await post("/saveMailSettings", { undo_seconds: 5, signature_html: "" }, A.H);
    sBm.close();

    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
