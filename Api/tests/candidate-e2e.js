/**
 * Candidate logins: what a candidate can and cannot reach — against the LOCAL TEST API.
 *
 *   DB_DATABASE=gbt_test PORT=2101 MAIL_DOMAIN=gbt.test node index.js
 *   node tests/candidate-e2e.js
 */
const fs = require("fs");
const path = require("path");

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
const login = async (username, password = creds.password) => {
    const r = await post("/login", { server: "GBT", username, password });
    if (r.error !== "False") throw new Error(`login ${username}: ${r.message}`);
    return { id: r.id, type: r.type, H: { id: String(r.id), token: r.token, username: r.username }, username: r.username };
};

(async () => {
    const tag = Date.now().toString(36);
    const sales = await login("T_SALES");
    const manager = await login("T_MANAGER");
    const recruiter = await login("T_MARKETING");
    const resume = await login("T_RESUME");

    // Sales adds a candidate to the pipeline, then creates their login
    const email = `cand_${tag}@example.com`;
    const pc = await post("/createPipelineCandidate", { name: `Cand ${tag}`, email, job_role: "Java Developer", deal_amount: 5000 }, sales.H);
    check("Sales adds a pipeline candidate", pc.error === "False", JSON.stringify(pc).slice(0, 200));
    const uname = `CAND_${tag}`.toUpperCase();
    const made = await post("/createUser", { name: `Cand ${tag}`, username: uname, password: "Cand-12345", mobile: "9000000000", type: 5, email }, sales.H);
    check("Sales can create a Candidate login, linked by email", made.error === "False" && !!made.data?.pipeline_id, JSON.stringify(made).slice(0, 250));
    check("Sales cannot create a staff login", (await post("/createUser", { name: "X", username: `X_${tag}`.toUpperCase(), password: "Pass-12345", type: 4 }, sales.H)).status === 403);
    check("Other staff cannot create Candidate logins", (await post("/createUser", { name: "X", username: `Y_${tag}`.toUpperCase(), password: "Pass-12345", type: 5 }, resume.H)).status === 403);
    const made2 = await post("/createUser", { name: `Other ${tag}`, username: `OTHER_${tag}`.toUpperCase(), password: "Cand-12345", type: 5, email: `other_${tag}@example.com` }, manager.H);
    check("Manager can create a Candidate login", made2.error === "False", JSON.stringify(made2).slice(0, 200));

    const cand = await login(uname, "Cand-12345");
    const other = await login(`OTHER_${tag}`.toUpperCase(), "Cand-12345");
    check("Candidate signs in as type 5", Number(cand.type) === 5);

    // Their own application, without money or internal notes
    const app = await post("/getMyApplication", {}, cand.H);
    check("Candidate sees their own application and step", app.error === "False" && app.data?.linked && app.data.stage === "SALES" && app.data.job_role === "Java Developer", JSON.stringify(app).slice(0, 250));
    check("…with no deal amount, payments or notes", !/deal_amount|5000|payment|notes|recruiter_id/.test(JSON.stringify(app.data)));
    check("Unlinked candidate gets an empty application", (await post("/getMyApplication", {}, other.H)).data?.linked === false);

    // Staff pages are closed
    for (const ep of ["getPipeline", "getPipelineCandidate", "getUsers", "getSales", "getCandidates", "getMarketingHistory", "createUser", "system_logs", "getUserAttendance", "home", "createGroupChat", "getCandidateDocuments", "getJobApplications", "getRecruiters"]) {
        const r = await post(`/${ep}`, { id: pc.data?.id, pipeline_id: pc.data?.id }, cand.H);
        check(`Candidate blocked from /${ep}`, r.status === 403, `${r.status} ${JSON.stringify(r).slice(0, 80)}`);
    }
    check("Candidate cannot edit someone else", (await post("/editUser", { id: sales.id, name: "Hacked" }, cand.H)).status === 403);

    // Chat: only the staff on their application
    const people = await post("/getChatUsers", {}, cand.H);
    check("Candidate's people list has only their staff", people.error === "False" && people.data.length === 1 && people.data[0].id === sales.id && !("email" in people.data[0]) && !("mobile" in people.data[0]), JSON.stringify(people.data));
    check("Candidate cannot message other staff", (await post("/createDirectChat", { target_user_id: recruiter.id }, cand.H)).error === "True");
    check("Candidate cannot message another candidate", (await post("/createDirectChat", { target_user_id: other.id }, cand.H)).error === "True");
    const dm = await post("/createDirectChat", { target_user_id: sales.id }, cand.H);
    const convId = dm.data?.id || dm.data?.conversation_id;
    check("Candidate can message their Sales contact", dm.error === "False" && !!convId, JSON.stringify(dm).slice(0, 200));
    await post("/sendChatMessage", { conversation_id: convId, message: `hello ${tag}`, message_type: "text" }, cand.H);
    const convs = await post("/getChatConversations", {}, cand.H);
    check("Candidate's chat list has only direct chats (no channels or announcements)", convs.error === "False" && convs.data.length >= 1 && convs.data.every((c) => c.type === "direct"), JSON.stringify(convs.data?.map((c) => c.type)));
    const staffConvs = await post("/getChatConversations", {}, manager.H);
    const bc = (staffConvs.data || []).find((c) => c.type === "broadcast");
    if (bc) {
        check("Candidate cannot read the announcements channel", ((await post("/getChatMessages", { conversation_id: bc.id }, cand.H)).data || []).length === 0);
        check("Candidate cannot post in a channel", (await post("/sendChatMessage", { conversation_id: bc.id, message: "x", message_type: "text" }, cand.H)).error === "True");
    }
    check("Unassigned staff don't see the candidate in their people list", !((await post("/getChatUsers", {}, recruiter.H)).data || []).some((u) => u.id === cand.id));
    check("Unassigned staff cannot message the candidate", (await post("/createDirectChat", { target_user_id: cand.id }, recruiter.H)).error === "True");
    check("Management sees the candidate", ((await post("/getChatUsers", {}, manager.H)).data || []).some((u) => u.id === cand.id));
    await post("/assignRecruiter", { id: pc.data?.id, recruiter_id: recruiter.id }, manager.H);
    check("After being assigned, the recruiter appears for the candidate", ((await post("/getChatUsers", {}, cand.H)).data || []).some((u) => u.id === recruiter.id));

    // Documents
    const b64 = `data:application/pdf;base64,${Buffer.from("%PDF-1.4 test").toString("base64")}`;
    const up = await post("/uploadMyDocument", { base64: b64, filename: "resume.pdf", kind: "RESUME" }, cand.H);
    check("Candidate uploads a resume", up.error === "False" && up.data?.status === "RECEIVED", JSON.stringify(up).slice(0, 200));
    check("Blocked file types are refused", (await post("/uploadMyDocument", { base64: b64, filename: "evil.html", kind: "OTHER" }, cand.H)).error === "True");
    check("Another candidate can't see those documents", ((await post("/getMyDocuments", {}, other.H)).data || []).length === 0);
    const docs = await post("/getCandidateDocuments", { pipeline_id: pc.data?.id }, sales.H);
    check("Staff see the candidate's documents and login", docs.error === "False" && docs.data?.documents?.length === 1 && docs.data.login?.username === uname, JSON.stringify(docs).slice(0, 200));
    const rev = await post("/reviewCandidateDocument", { id: up.data?.id, status: "APPROVED", note: "Looks good" }, sales.H);
    check("Staff approve a document", rev.error === "False" && rev.data?.status === "APPROVED");
    check("Candidate sees the review", ((await post("/getMyDocuments", {}, cand.H)).data || [])[0]?.status === "APPROVED");
    check("Approved documents can't be deleted by the candidate", (await post("/deleteMyDocument", { id: up.data?.id }, cand.H)).error === "True");
    check("Candidate can't delete someone else's document", (await post("/deleteMyDocument", { id: up.data?.id }, other.H)).error === "True");

    // Mail: only to their staff
    check("Candidate can email their contact", (await post("/sendMail", { to: [`t_sales@${DOMAIN}`], subject: `Hi ${tag}`, html: "<p>hi</p>" }, cand.H)).error === "False");
    check("Candidate cannot email other staff", (await post("/sendMail", { to: [`t_hr@${DOMAIN}`], subject: "x", html: "x" }, cand.H)).error === "True");
    check("Candidate's mail contacts are only their staff", ((await post("/getMailContacts", {}, cand.H)).data || []).filter((c) => c.internal).every((c) => [sales.id, recruiter.id].includes(c.user_id)));

    // Google sign-in email on a staff account is found at sign-in
    const g = `devang_${tag}@gmail-test.com`;
    const gu = await post("/createUser", { name: "G User", username: `G_${tag}`.toUpperCase(), password: "Pass-12345", type: 4, email: `g_${tag}@${DOMAIN}`, google_email: g }, manager.H);
    check("Create a user with a Google sign-in email", gu.error === "False", JSON.stringify(gu).slice(0, 200));
    const lk = await post("/lookupAccount", { identifier: g });
    check("That Google email finds the account at sign-in", lk.data?.accounts?.[0]?.username === `G_${tag}`.toUpperCase(), JSON.stringify(lk.data));

    // Admin: see deleted messages, edit anyone's message
    const admin = await login("T_ADMIN");
    const adm = await post("/createDirectChat", { target_user_id: sales.id }, admin.H);
    const aConv = adm.data?.id || adm.data?.conversation_id;
    const m1 = await post("/sendChatMessage", { conversation_id: aConv, message: `secret ${tag}`, message_type: "text" }, sales.H);
    const m2 = await post("/sendChatMessage", { conversation_id: aConv, message: `typo ${tag}`, message_type: "text" }, sales.H);
    const m3 = await post("/sendChatMessage", { conversation_id: aConv, message: `from admin ${tag}`, message_type: "text" }, admin.H);
    await post("/deleteChatMessage", { message_id: m1.data?.id, delete_for_everyone: true }, sales.H);
    const listed = await post("/getChatMessages", { conversation_id: aConv }, admin.H);
    check("Deleted message content is not in the normal message list", !JSON.stringify(listed.data).includes(`secret ${tag}`));
    const seen = await post("/getDeletedChatMessage", { message_id: m1.data?.id }, admin.H);
    check("Admin can reveal a deleted message", seen.error === "False" && seen.data?.message === `secret ${tag}`, JSON.stringify(seen).slice(0, 200));
    check("Non-admins cannot reveal deleted messages", (await post("/getDeletedChatMessage", { message_id: m1.data?.id }, sales.H)).error === "True");
    check("Admin cannot reveal deleted messages in chats they are not in", (await post("/getDeletedChatMessage", { message_id: 999999999 }, admin.H)).error === "True");
    const ed = await post("/editChatMessage", { message_id: m2.data?.id, message: `fixed ${tag}` }, admin.H);
    check("Admin can edit someone else's message, marked with their name", ed.error === "False" && ed.data?.edited_by_name === "Test Admin", JSON.stringify(ed).slice(0, 200));
    check("Staff cannot edit someone else's message", (await post("/editChatMessage", { message_id: m3.data?.id, message: "hacked" }, sales.H)).error === "True");
    const after = await post("/getChatMessages", { conversation_id: aConv }, sales.H);
    check("The edit shows who made it", (after.data || []).some((m) => m.id === m2.data?.id && m.message === `fixed ${tag}` && m.edited_by_name === "Test Admin"));

    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
