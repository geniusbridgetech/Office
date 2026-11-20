/**
 * Candidate assignment: a manager assigns candidates to a staff member, who then sees them
 * (and only them) with every detail entered on create — against the LOCAL TEST API.
 *
 *   DB_DATABASE=gbt_test PORT=2101 MAIL_DOMAIN=gbt.test node index.js
 *   node tests/assign-e2e.js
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

(async () => {
    const tag = Date.now().toString(36);
    const manager = await login("T_MANAGER");
    const sales = await login("T_SALES");
    const resume = await login("T_RESUME");

    // 1. A new staff user (type 4, no department) — "devang" in the user's words
    const uname = `DEVANG_${tag}`.toUpperCase();
    const made = await post("/createUser", { name: `Devang ${tag}`, username: uname, password: "Staff-12345", mobile: "9000000001", type: 4 }, manager.H);
    check("Manager creates a staff user", made.error === "False", JSON.stringify(made).slice(0, 200));
    const devang = await login(uname, "Staff-12345");
    check("Staff user signs in as type 4", Number(devang.type) === 4);

    // 2. Five candidates with every field filled in
    const people = [];
    for (let i = 1; i <= 5; i++) {
        const c = {
            name: `Assign ${tag} ${i}`, email: `assign_${tag}_${i}@example.com`, phone: `555000${tag.slice(-3)}${i}`,
            job_role: "Java Developer", visa: "H1B", location: "Austin, TX",
            linkedin_url: `https://www.linkedin.com/in/assign-${tag}-${i}`, skills: "Java, Spring Boot, AWS",
            notes: `Full data candidate ${i}`, deal_amount: 1000 + i,
        };
        const r = await post("/createPipelineCandidate", c, manager.H);
        check(`Manager creates candidate ${i} with full data`, r.error === "False" && r.data?.id, JSON.stringify(r).slice(0, 200));
        people.push({ ...c, id: r.data?.id });
    }
    const ids = people.map((p) => p.id);

    // 3. Before assignment the staff user sees none of them
    let list = await post("/getPipeline", { assigned: true }, devang.H);
    check("Before assigning, staff sees none of them", list.error === "False" && !list.data.candidates.some((c) => ids.includes(c.id)));
    check("…and cannot open one", (await post("/getPipelineCandidate", { id: ids[0] }, devang.H)).status === 404);

    // 4. Only management can assign, only to active staff
    check("Staff cannot assign candidates", (await post("/assignCandidates", { ids, user_id: devang.id }, sales.H)).status === 403);
    check("Staff cannot assign to themselves", (await post("/assignCandidates", { ids, user_id: devang.id }, devang.H)).status === 403);
    check("Cannot assign to an unknown user", (await post("/assignCandidates", { ids, user_id: 99999999 }, manager.H)).error === "True");
    check("Cannot assign unknown candidates", (await post("/assignCandidates", { ids: [99999999], user_id: devang.id }, manager.H)).error === "True");
    check("Bad ids are rejected", (await post("/assignCandidates", { ids: ["x", null, -1], user_id: devang.id }, manager.H)).error === "True");

    const asg = await post("/assignCandidates", { ids, user_id: devang.id }, manager.H);
    check("Manager assigns all 5 to the staff user", asg.error === "False" && asg.data?.changed === 5, JSON.stringify(asg).slice(0, 200));

    // 5. The staff user's "Assigned to me" list
    list = await post("/getPipeline", { assigned: true }, devang.H);
    const mine = (list.data?.candidates || []).filter((c) => ids.includes(c.id));
    check("Staff sees all 5 in Assigned to me", mine.length === 5 && list.data.assigned_count >= 5, `${mine.length} / ${list.data?.assigned_count}`);
    check("…each flagged assigned_to_me with their name", mine.every((c) => c.assigned_to_me && c.assigned_name === `Devang ${tag}`));
    check("…list rows carry LinkedIn and skills", mine.every((c) => /linkedin\.com\/in\/assign-/.test(c.linkedin_url) && c.skills === "Java, Spring Boot, AWS"));
    const all = await post("/getPipeline", {}, devang.H);
    check("Staff without a department sees only their assigned candidates", all.error === "False" && all.data.candidates.length === mine.length && all.data.candidates.every((c) => c.assigned_to_me),
        `${all.data?.candidates?.length}`);

    // 6. Full details of each candidate
    for (const p of people) {
        const d = await post("/getPipelineCandidate", { id: p.id }, devang.H);
        const c = d.data?.candidate || {};
        // Sales stores names in capitals, so compare the name case-insensitively
        const okFields = String(c.name).toUpperCase() === p.name.toUpperCase() && ["email", "phone", "job_role", "visa", "location", "linkedin_url", "skills", "notes"].every((f) => c[f] === p[f]);
        check(`Staff opens ${p.name} with every field`, d.error === "False" && okFields && c.deal_amount === p.deal_amount,
            JSON.stringify({ name: c.name, linkedin_url: c.linkedin_url, skills: c.skills, location: c.location, notes: c.notes, deal: c.deal_amount }));
        check(`…with the Sales entry it came from`, d.data?.sales_lead?.linkedin_url === p.linkedin_url && !!d.data?.sales_lead?.lead_by);
        check(`…and can view but not edit at someone else's step`, d.data?.can_work === false && d.data?.can_manage === false);
    }
    check("Staff cannot edit an assigned candidate outside their step", (await post("/updatePipelineCandidate", { id: ids[0], name: "Hacked" }, devang.H)).status === 403);

    // 7. Other staff don't see them; the RESUME team doesn't see SALES-stage candidates
    const other = await post("/getPipeline", { assigned: true }, resume.H);
    check("Another staff member's Assigned list doesn't contain them", !(other.data?.candidates || []).some((c) => ids.includes(c.id)));
    check("Another staff member cannot open one", (await post("/getPipelineCandidate", { id: ids[0] }, resume.H)).status === 404);

    // 8. Management filter by assignee
    const byUser = await post("/getPipeline", { assigned_to: devang.id }, manager.H);
    check("Manager filters the pipeline by assignee", byUser.data?.candidates?.length === 5 && byUser.data.candidates.every((c) => c.assigned_to === devang.id));

    // 9. Change: move one to another staff member; remove: unassign another
    const re = await post("/assignCandidates", { ids: [ids[0]], user_id: resume.id }, manager.H);
    check("Manager reassigns one candidate to someone else", re.error === "False");
    const un = await post("/assignCandidates", { id: ids[1], user_id: null }, manager.H);
    check("Manager removes an assignment", un.error === "False");
    list = await post("/getPipeline", { assigned: true }, devang.H);
    const after = (list.data?.candidates || []).filter((c) => ids.includes(c.id)).map((c) => c.id).sort();
    check("Staff now sees exactly the 3 still assigned", JSON.stringify(after) === JSON.stringify(ids.slice(2).sort()), JSON.stringify(after));
    check("Staff can no longer open the unassigned one", (await post("/getPipelineCandidate", { id: ids[1] }, devang.H)).status === 404);
    check("The new owner can open the reassigned one", (await post("/getPipelineCandidate", { id: ids[0] }, resume.H)).error === "False");
    const tl = await post("/getPipelineCandidate", { id: ids[0] }, manager.H);
    check("Timeline records the assignment changes", (tl.data?.events || []).filter((e) => e.event === "ASSIGNED").length === 2);

    // 10. Assign straight from the create form
    const direct = await post("/createPipelineCandidate", { name: `Assign ${tag} 6`, phone: "5550009999", linkedin_url: "https://www.linkedin.com/in/x", assigned_to: devang.id }, manager.H);
    const d6 = await post("/getPipelineCandidate", { id: direct.data?.id }, devang.H);
    check("Candidate assigned on create shows for the staff user", d6.error === "False" && d6.data.candidate.assigned_to_me === true);
    const sneaky = await post("/createPipelineCandidate", { name: `Assign ${tag} 7`, phone: "5550009998", assigned_to: devang.id }, sales.H);
    const s7 = await post("/getPipelineCandidate", { id: sneaky.data?.id }, manager.H);
    check("Sales staff cannot assign on create (ignored)", sneaky.error === "False" && !s7.data?.candidate?.assigned_to);

    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
