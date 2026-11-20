/**
 * Workspaces and sign-in test against a running API on the test DB.
 * Checks that a new business / personal workspace can't see GBT's data (or each other's), live events included.
 *
 *   DB_DATABASE=gbt_test PORT=2101 MAIL_DOMAIN=gbt.test node index.js
 *   node tests/workspace-e2e.js
 *
 * Google/Apple tokens can't be made in a test, so the test signs the short-lived setup / pick tokens the
 * server would issue after verifying them (same JWT_KEY); verifying Google/Apple itself is not covered here.
 */
require("dotenv").config();
const fs = require("fs");
const path = require("path");
const jwt = require("jsonwebtoken");
const { io } = require("socket.io-client");

const BASE = process.env.API_URL || "http://127.0.0.1:2101";
const DOMAIN = process.env.MAIL_DOMAIN || "gbt.test";
const ENTRY = "bc21e6484530fc9d0313cb816b733396";
const creds = JSON.parse(fs.readFileSync(path.join(__dirname, ".test-accounts.json"), "utf8"));

let pass = 0, fail = 0;
const check = (name, cond, extra = "") => { cond ? pass++ : fail++; console.log(`${cond ? "PASS" : "FAIL"}  ${name}${!cond && extra ? "  -> " + extra : ""}`); };
const post = async (url, data, h = {}) => {
    const r = await fetch(BASE + url, { method: "POST", headers: { "Content-Type": "application/json", EntryKey: ENTRY, ...h }, body: JSON.stringify({ data }) });
    return { status: r.status, ...(await r.json().catch(() => ({}))) };
};
const session = (r) => ({ id: r.id, token: r.token, username: r.username, H: { id: String(r.id), token: r.token, username: r.username }, ws: r.workspace });
const login = async (username, password = creds.password, extra = {}) => post("/login", { server: "GBT", username, password, ...extra });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sock = (s) => new Promise((res) => {
    const c = io(BASE, { transports: ["websocket"] });
    c.on("connect", () => { c.emit("active", { id: s.id, token: s.token }); setTimeout(() => res(c), 400); });
});
const setupToken = (sub, email, name) => jwt.sign({ purpose: "setup", provider: "google", sub, email, name }, process.env.JWT_KEY, { expiresIn: "15m" });

(async () => {
    const tag = Date.now().toString(36);

    // ---------- email-first sign-in ----------
    const lk = await post("/lookupAccount", { identifier: "t_manager@test.local" });
    const acct = lk.data?.accounts?.[0];
    check("Email lookup finds the GBT account", lk.error === "False" && acct?.workspace_id === 1 && acct.name === "Test Manager", JSON.stringify(lk));
    check("Lookup shows no email, phone or ids", acct && !("email" in acct) && !("mobile" in acct) && !("user_id" in acct) && !("id" in acct));
    check("Lookup by username works too", (await post("/lookupAccount", { identifier: "T_MANAGER" })).data?.accounts?.length === 1);
    check("Unknown email finds nothing", (await post("/lookupAccount", { identifier: `nobody_${tag}@example.com` })).data?.accounts?.length === 0);
    const byEmail = await login("t_manager@test.local");
    check("Sign in with email + password", byEmail.error === "False" && byEmail.workspace?.id === 1, JSON.stringify(byEmail).slice(0, 200));
    check("Wrong password refused", (await login("t_manager@test.local", "wrong-password")).error === "True");
    check("Old open sign-up is gone", (await post("/signup_register", { username: "X", password: "y" })).status === 404);
    const cfg = await post("/authConfig", {});
    check("Auth config returns no secrets", cfg.error === "False" && !JSON.stringify(cfg).match(/secret|private|pass/i));

    const gbt = session(byEmail);
    const gbtB = session(await login("T_MARKETING"));

    // ---------- first Google sign-in → Business workspace ----------
    const ownerEmail = `owner_${tag}@acme-test.com`;
    const noKind = await post("/socialSetup", { setup_token: setupToken(`g-${tag}`, ownerEmail, "Acme Owner") });
    check("Setup needs Personal or Business", noKind.error === "True");
    check("Business needs a name", (await post("/socialSetup", { setup_token: setupToken(`g-${tag}`, ownerEmail, "Acme Owner"), kind: "business", workspace_name: "" })).error === "True");
    check("Forged setup token refused", (await post("/socialSetup", { setup_token: jwt.sign({ purpose: "setup", sub: "x" }, "not-the-key"), kind: "personal" })).error === "True");
    const biz = await post("/socialSetup", { setup_token: setupToken(`g-${tag}`, ownerEmail, "Acme Owner"), kind: "business", workspace_name: `Acme ${tag}` });
    check("Business workspace created, owner signed in as Admin", biz.error === "False" && biz.workspace?.kind === "business" && biz.workspace.id > 1 && Number(biz.type) === 1, JSON.stringify(biz).slice(0, 300));
    const acme = session(biz);

    const pickTok = jwt.sign({ purpose: "pick", provider: "google", sub: `g-${tag}`, email: ownerEmail }, process.env.JWT_KEY, { expiresIn: "15m" });
    const relog = await post("/socialLogin", { pick_token: pickTok });
    check("Google sign-in again shows the workspace list", relog.error === "False" && relog.code === "choose_workspace" && relog.data.accounts.some((a) => a.workspace_id === acme.ws.id) && !!relog.data.setup_token, JSON.stringify(relog).slice(0, 200));
    const opened = await post("/socialLogin", { pick_token: relog.data.pick_token, workspace_id: acme.ws.id });
    check("Choosing it from the list opens it", opened.error === "False" && opened.workspace?.id === acme.ws.id);
    check("A workspace that isn't theirs can't be opened", (await post("/socialLogin", { pick_token: relog.data.pick_token, workspace_id: 1 })).error === "True");
    const second = await post("/socialSetup", { setup_token: relog.data.setup_token, kind: "business", workspace_name: `Second ${tag}` });
    check("Create another workspace from the list", second.error === "False" && second.workspace?.id !== acme.ws.id, JSON.stringify(second).slice(0, 200));
    const both = await post("/socialLogin", { pick_token: pickTok });
    check("…and both now appear in the list", [acme.ws.id, second.workspace?.id].every((id) => both.data?.accounts?.some((a) => a.workspace_id === id)), JSON.stringify(both.data?.accounts));
    check("Owner email lookup shows the new workspace", ((await post("/lookupAccount", { identifier: ownerEmail })).data?.accounts || []).some((a) => a.workspace_id === acme.ws.id && !a.has_password));

    // ---------- isolation ----------
    const acmeUsers = await post("/getChatUsers", {}, acme.H);
    check("New workspace sees only its own people", acmeUsers.error === "False" && acmeUsers.data.length === 1, JSON.stringify(acmeUsers.data?.map((u) => u.username)));
    const gbtPipe = await post("/getPipeline", {}, gbt.H);
    const acmePipe = await post("/getPipeline", {}, acme.H);
    const count = (r) => (Array.isArray(r.data) ? r.data.length : (r.data?.candidates || r.data?.items || []).length);
    check("New workspace's pipeline is empty", acmePipe.error === "False" && count(acmePipe) === 0, JSON.stringify(acmePipe).slice(0, 200));
    check("GBT pipeline still answers", gbtPipe.error === "False");
    const acmeFile = await post("/createOfficeFile", { kind: "doc", title: `Acme secret ${tag}` }, acme.H);
    const gbtFiles = await post("/listOfficeFiles", { kind: "doc" }, gbt.H);
    check("GBT can't see the new workspace's files", !(gbtFiles.data || []).some((f) => f.title === `Acme secret ${tag}`));
    const sameId = await post("/getOfficeFile", { id: acmeFile.data.id }, gbt.H);
    check("Same file id in GBT is not Acme's file", sameId.data?.title !== `Acme secret ${tag}`);
    check("Acme token with a GBT user id is refused", (await post("/getChatUsers", {}, { ...acme.H, id: String(gbt.id) })).status === 401);
    check("GBT token can't act as Acme user", (await post("/getChatUsers", {}, { ...gbt.H, id: String(acme.id) })).status === 401);

    // Admin adds a colleague; usernames are unique across workspaces
    const dupe = await post("/createUser", { name: "Copy", username: "T_SALES", password: "Pass-12345", type: 4 }, acme.H);
    check("Usernames used elsewhere are refused", dupe.error === "True", JSON.stringify(dupe));
    const uname = `ACME_${tag}`.toUpperCase();
    const made = await post("/createUser", { name: "Acme Staff", username: uname, password: "Pass-12345", type: 4, email: `staff_${tag}@acme-test.com` }, acme.H);
    check("Admin adds a colleague", made.error === "False", JSON.stringify(made));
    const staffLk = await post("/lookupAccount", { identifier: `staff_${tag}@acme-test.com` });
    check("Colleague is found by email at sign-in", staffLk.data?.accounts?.[0]?.workspace_id === acme.ws.id && staffLk.data.accounts[0].has_password);
    const staff = await login(`staff_${tag}@acme-test.com`, "Pass-12345");
    check("Colleague signs in to the right workspace", staff.error === "False" && staff.workspace?.id === acme.ws.id, JSON.stringify(staff).slice(0, 200));
    check("…and not into GBT with that username", (await login(uname, "Pass-12345")).workspace?.id === acme.ws.id);

    // Live events stay inside a workspace
    const sAcme = await sock(acme);
    const seenAcme = [];
    ["presence_update", "chat_conversation_updated", "chat_new_message", "system_log_live"].forEach((e) => sAcme.on(e, (p) => seenAcme.push([e, p])));
    const sB = await sock(gbtB);
    await sleep(300);
    const conv = await post("/createDirectChat", { target_user_id: gbtB.id }, gbt.H);
    await post("/sendChatMessage", { conversation_id: conv.data?.id || conv.data?.conversation_id, message: `gbt only ${tag}`, message_type: "text" }, gbt.H);
    await sleep(600);
    check("New workspace gets no GBT live events (presence, chat)", !seenAcme.some(([, p]) => JSON.stringify(p).includes(`gbt only ${tag}`) || Number(p?.user_id) === Number(gbtB.id)), JSON.stringify(seenAcme).slice(0, 300));
    const seenB = [];
    sB.on("presence_update", (p) => seenB.push(p));
    const acmeStaffSock = await sock(session(staff));
    await sleep(500);
    check("GBT gets no presence events from the new workspace", !seenB.some((p) => Number(p.user_id) === Number(staff.id) && Number(p.user_id) !== Number(gbtB.id)) || seenB.length === 0, JSON.stringify(seenB));
    sAcme.close(); sB.close(); acmeStaffSock.close();

    // Mail between workspaces
    const acmeAddr = `${biz.username.toLowerCase()}@${DOMAIN}`;
    const m1 = await post("/sendMail", { to: [`t_marketing@${DOMAIN}`], subject: `From Acme ${tag}`, html: "<p>hello GBT</p>" }, acme.H);
    check("New workspace can mail a GBT colleague", m1.error === "False", JSON.stringify(m1));
    const inboxB = await post("/getMailbox", { folder: "inbox" }, gbtB.H);
    const got = (inboxB.data?.threads || []).find((t) => t.subject === `From Acme ${tag}`);
    check("…and it arrives in their inbox", !!got);
    const thr = got && await post("/getMailThread", { thread_key: got.thread_key }, gbtB.H);
    const rep = got && await post("/sendMail", { to: [acmeAddr], subject: `Re: From Acme ${tag}`, html: "<p>hi back</p>", reply_to_message_id: thr.data.messages[0].id }, gbtB.H);
    check("GBT can reply across workspaces", rep?.error === "False", JSON.stringify(rep));
    const acmeInbox = await post("/getMailbox", { folder: "inbox" }, acme.H);
    const back = (acmeInbox.data?.threads || []).find((t) => t.subject === `Re: From Acme ${tag}`);
    check("Reply arrives in the new workspace, in the same conversation", !!back && (await post("/getMailThread", { thread_key: back.thread_key }, acme.H)).data?.messages?.length === 2);
    check("GBT colleagues aren't suggested as Acme contacts unless mailed", !((await post("/getMailContacts", {}, acme.H)).data || []).some((c) => c.internal && c.address === `t_sales@${DOMAIN}`));

    // ---------- Personal space ----------
    const per = await post("/socialSetup", { setup_token: setupToken(`p-${tag}`, `solo_${tag}@gmail-test.com`, "Solo Person"), kind: "personal" });
    check("Personal space created", per.error === "False" && per.workspace?.kind === "personal" && per.workspace.id !== acme.ws.id, JSON.stringify(per).slice(0, 200));
    const solo = session(per);
    check("Personal space sees only its owner", (await post("/getChatUsers", {}, solo.H)).data?.length === 1);
    check("Personal space can't see Acme's files", !((await post("/listOfficeFiles", { kind: "doc" }, solo.H)).data || []).some((f) => f.title === `Acme secret ${tag}`));

    // ---------- "Create a new workspace" with email + password ----------
    const shEmail = `admin_${tag}@shareeram-test.com`;
    check("Weak password refused", (await post("/createWorkspace", { kind: "business", name: "Sh Admin", email: shEmail, password: "short", workspace_name: "Sh" })).error === "True");
    check("Bad email refused", (await post("/createWorkspace", { kind: "business", name: "Sh Admin", email: "not-an-email", password: "Strong-123", workspace_name: "Shareeram" })).error === "True");
    const sh = await post("/createWorkspace", { kind: "business", name: "Sh Admin", email: shEmail, password: "Strong-123", workspace_name: `Shareeram ${tag}` });
    check("Create a business workspace with email + password", sh.error === "False" && sh.workspace?.kind === "business" && Number(sh.type) === 1, JSON.stringify(sh).slice(0, 200));
    const shLogin = await login(shEmail, "Strong-123");
    check("Its Admin signs in with email + password", shLogin.error === "False" && shLogin.workspace?.id === sh.workspace?.id);
    check("…and sees only their own workspace's people", (await post("/getChatUsers", {}, session(shLogin).H)).data?.length === 1);
    // Someone registers a workspace with another person's email; that person's Google sign-in must not land in it
    const victim = `victim_${tag}@gmail-test.com`;
    await post("/createWorkspace", { kind: "business", name: "Attacker", email: victim, password: "Strong-123", workspace_name: `Trap ${tag}` });
    const vSetup = jwt.sign({ purpose: "pick", provider: "google", sub: `v-${tag}`, email: victim }, process.env.JWT_KEY, { expiresIn: "15m" });
    const vLogin = await post("/socialLogin", { pick_token: vSetup });
    check("Google sign-in is not linked to an account with an unproven email", vLogin.code === "needs_setup", JSON.stringify(vLogin).slice(0, 200));

    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
