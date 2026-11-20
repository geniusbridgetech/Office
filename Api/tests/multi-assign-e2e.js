/**
 * Multi-staff assignment: a candidate (pipeline record or Candidate login) can be assigned to several
 * staff members, each assign / remove is kept as history, and only management can change it —
 * against the LOCAL TEST API.
 *
 *   DB_DATABASE=gbt_test PORT=2101 MAIL_DOMAIN=gbt.test node index.js
 *   node tests/multi-assign-e2e.js      (or API_URL=http://127.0.0.1:2102 node tests/multi-assign-e2e.js)
 */
const fs = require("fs");
const path = require("path");

const BASE = process.env.API_URL || "http://127.0.0.1:2101";
if (/:2100\b/.test(BASE)) throw new Error("Refusing to run against the real API on port 2100");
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
const j = (x) => JSON.stringify(x).slice(0, 240);

(async () => {
    const tag = Date.now().toString(36);
    const admin = await login("T_ADMIN");
    const hr = await login("T_HR");
    const manager = await login("T_MANAGER");
    const sales = await login("T_SALES");
    const resume = await login("T_RESUME");

    // Two fresh staff users with no department ("Devang" and "Ravi")
    const mk = async (n) => {
        const u = `${n}_${tag}`.toUpperCase();
        const r = await post("/createUser", { name: `${n} ${tag}`, username: u, password: "Staff-12345", mobile: "9000000010", type: 4 }, manager.H);
        if (r.error !== "False") throw new Error(`create ${u}: ${r.message}`);
        return login(u, "Staff-12345");
    };
    const devang = await mk("DEVANG");
    const ravi = await mk("RAVI");

    // 1. A Candidate login made from the Users screen, with no pipeline record yet ("John")
    const juser = `JOHN_${tag}`.toUpperCase();
    const jmade = await post("/createUser", { name: `John ${tag}`, username: juser, password: "Cand-12345", type: 5, email: `john_${tag}@example.com`, mobile: "5551230000" }, manager.H);
    check("Manager creates the John candidate login", jmade.error === "False", j(jmade));
    const users = await post("/getUsers", {}, admin.H);
    const john = (users.data || []).find((u) => u.username === juser);
    check("Users list: John has no assignees yet", john && Array.isArray(john.assignees) && john.assignees.length === 0, j(john));

    let g = await post("/getCandidateAssignment", { candidate_user_id: john.id }, admin.H);
    check("Assignment of an unlinked login: not linked, nobody", g.error === "False" && g.data.linked === false && g.data.assignees.length === 0, j(g));

    // 2. Only management can see or change assignments
    for (const [who, u] of [["User (Sales)", sales], ["User (Devang)", devang]]) {
        check(`${who} cannot read assignments`, (await post("/getCandidateAssignment", { candidate_user_id: john.id }, u.H)).status === 403);
        check(`${who} cannot assign`, (await post("/setCandidateAssignees", { candidate_user_id: john.id, user_ids: [devang.id] }, u.H)).status === 403);
    }
    const cand = await login(juser, "Cand-12345");
    check("The candidate cannot assign themselves", (await post("/setCandidateAssignees", { candidate_user_id: john.id, user_ids: [devang.id] }, cand.H)).status === 403);

    // 3. Bad input
    check("user_ids must be a list", (await post("/setCandidateAssignees", { candidate_user_id: john.id, user_ids: "x" }, admin.H)).error === "True");
    check("Unknown staff rejected", (await post("/setCandidateAssignees", { candidate_user_id: john.id, user_ids: [99999999] }, admin.H)).error === "True");
    check("Cannot assign to a candidate login", (await post("/setCandidateAssignees", { candidate_user_id: john.id, user_ids: [cand.id] }, admin.H)).error === "True");
    check("Cannot assign to Admin", (await post("/setCandidateAssignees", { candidate_user_id: john.id, user_ids: [admin.id] }, admin.H)).error === "True");
    check("Unknown candidate login → not found", (await post("/setCandidateAssignees", { candidate_user_id: 99999999, user_ids: [devang.id] }, admin.H)).status === 404);
    check("A staff id is not a candidate login", (await post("/getCandidateAssignment", { candidate_user_id: devang.id }, admin.H)).status === 404);

    // 4. Assign John to Devang AND Ravi (creates his pipeline record)
    let s = await post("/setCandidateAssignees", { candidate_user_id: john.id, user_ids: [devang.id, ravi.id] }, manager.H);
    check("Manager assigns John to Devang and Ravi", s.error === "False" && s.data.added === 2 && s.data.assignees.length === 2 && s.data.pipeline_id, j(s));
    const pid = s.data?.pipeline_id;
    check("…a pipeline record was created and linked", !!pid);

    for (const [who, u] of [["Devang", devang], ["Ravi", ravi]]) {
        const l = await post("/getPipeline", { assigned: true }, u.H);
        const row = (l.data?.candidates || []).find((c) => c.id === pid);
        check(`${who} sees John in Assigned to me`, row && row.assigned_to_me === true && l.data.assigned_count >= 1, j(l.data?.candidates?.map((c) => c.id)));
        check(`…with both names shown`, row && /DEVANG/i.test(row.assigned_name) && /RAVI/i.test(row.assigned_name), row?.assigned_name);
        check(`${who} can open John's record`, (await post("/getPipelineCandidate", { id: pid }, u.H)).error === "False");
    }
    const contacts = await post("/getMyContacts", {}, cand.H);
    const cids = (contacts.data || contacts.data?.contacts || []).map?.((c) => Number(c.id)) || [];
    check("John's portal lists Devang and Ravi as contacts", cids.includes(Number(devang.id)) && cids.includes(Number(ravi.id)), j(contacts.data));

    const users2 = await post("/getUsers", {}, admin.H);
    const john2 = (users2.data || []).find((u) => u.username === juser);
    check("Users list: John shows both assignees and his pipeline id", john2?.assignees?.length === 2 && john2.pipeline_id === pid, j(john2));

    // Same through the pipeline id
    g = await post("/getCandidateAssignment", { pipeline_id: pid }, hr.H);
    check("HR reads the assignment by pipeline id", g.error === "False" && g.data.linked && g.data.assignees.length === 2, j(g));

    // 5. Remove Ravi, add Test Resume (one save)
    s = await post("/setCandidateAssignees", { candidate_user_id: john.id, user_ids: [devang.id, resume.id] }, hr.H);
    check("HR swaps Ravi for Test Resume", s.error === "False" && s.data.added === 1 && s.data.removed === 1, j(s));
    const rl = await post("/getPipeline", { assigned: true }, ravi.H);
    check("Ravi no longer sees John", !(rl.data?.candidates || []).some((c) => c.id === pid));
    check("Ravi can no longer open John", (await post("/getPipelineCandidate", { id: pid }, ravi.H)).status === 404);
    check("Saving the same list again changes nothing", (await post("/setCandidateAssignees", { candidate_user_id: john.id, user_ids: [resume.id, devang.id] }, hr.H)).data?.added === 0);

    // 6. History: every assign and remove, newest first, with who did it
    g = await post("/getCandidateAssignment", { candidate_user_id: john.id }, admin.H);
    const h = g.data?.history || [];
    check("History has 4 entries (2 assigned, 1 removed, 1 assigned)", h.length === 4 && h.filter((x) => x.action === "ASSIGNED").length === 3 && h.filter((x) => x.action === "REMOVED").length === 1, j(h));
    check("…newest first: Resume assigned and Ravi removed by HR", h[0]?.by_id === hr.id && h.slice(0, 2).some((x) => x.action === "REMOVED" && x.user_id === ravi.id), j(h.slice(0, 2)));
    check("…first entries by the Manager", h.slice(2).every((x) => x.by_id === manager.id && x.action === "ASSIGNED"), j(h.slice(2)));
    const detail = await post("/getPipelineCandidate", { id: pid }, manager.H);
    check("Candidate drawer data includes assignees and history", detail.data?.assignees?.length === 2 && detail.data?.assign_history?.length === 4, j(detail.data?.assignees));
    check("…staff never get the history", (await post("/getPipelineCandidate", { id: pid }, devang.H)).data?.assign_history?.length === 0);
    check("Timeline notes the changes", (detail.data?.events || []).filter((e) => e.event === "ASSIGNED").length >= 2);

    // 7. The Pipeline bulk assign still replaces; "add" / "remove" modes keep the others
    let a = await post("/assignCandidates", { ids: [pid], user_id: ravi.id, mode: "add" }, manager.H);
    check("Bulk 'add' adds Ravi and keeps the others", a.error === "False" && (await post("/getCandidateAssignment", { pipeline_id: pid }, admin.H)).data.assignees.length === 3, j(a));
    a = await post("/assignCandidates", { ids: [pid], user_id: ravi.id, mode: "remove" }, manager.H);
    check("Bulk 'remove' takes only Ravi off", a.error === "False" && (await post("/getCandidateAssignment", { pipeline_id: pid }, admin.H)).data.assignees.length === 2);
    a = await post("/assignCandidates", { ids: [pid], user_id: devang.id }, manager.H);
    const after = (await post("/getCandidateAssignment", { pipeline_id: pid }, admin.H)).data;
    check("Plain assign makes Devang the only one (old behaviour)", a.error === "False" && after.assignees.length === 1 && after.assignees[0].id === devang.id, j(after.assignees));
    check("Staff cannot use add mode", (await post("/assignCandidates", { ids: [pid], user_id: ravi.id, mode: "add" }, sales.H)).status === 403);

    // 8. Empty list removes everyone
    s = await post("/setCandidateAssignees", { candidate_user_id: john.id, user_ids: [] }, admin.H);
    check("Empty list removes everyone", s.error === "False" && s.data.assignees.length === 0, j(s));
    check("Devang no longer sees John", !((await post("/getPipeline", { assigned: true }, devang.H)).data?.candidates || []).some((c) => c.id === pid));
    const total = (await post("/getCandidateAssignment", { pipeline_id: pid }, admin.H)).data.history.length;
    check("…and history keeps every step (8 changes)", total === 8, String(total));

    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
