/**
 * End-to-end test of the candidate pipeline against a running API + the isolated test database.
 *
 *   node tests/setup-test-db.js
 *   DB_DATABASE=gbt_test PORT=2101 node index.js     (in another terminal)
 *   npm run test:pipeline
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
    let b = {}; try { b = await r.json(); } catch (e) { }
    return { status: r.status, body: b };
};
const login = async (username) => {
    const r = await post("/login", { server: "GBT", username, password: creds.password });
    if (r.body.error !== "False") throw new Error(`login ${username} failed: ${r.body.message}`);
    return { id: String(r.body.id), token: r.body.token, username };
};

(async () => {
    const as = {};
    for (const u of creds.accounts) as[u] = await login(u);
    const A = as.T_ADMIN, HR = as.T_HR, M = as.T_MANAGER, S = as.T_SALES, C = as.T_COMPLIANCE, R = as.T_RESUME, K = as.T_MARKETING;
    const move = (h, id, to_stage, note) => post("/movePipelineCandidate", { id, to_stage, note }, h);
    const get = (h, id) => post("/getPipelineCandidate", { id }, h);
    const stageOf = async (id) => (await get(A, id)).body.data?.candidate?.stage;

    console.log("\n==== Pipeline end-to-end ====");
    // --- Sales
    let r = await post("/createPipelineCandidate", { name: "E2E Candidate", phone: "9998887777", email: "e2e@test.local", job_role: "Java Developer", visa: "H1B" }, HR);
    check("HR creates a sales entry", r.body.error === "False" && r.body.data?.id, JSON.stringify(r.body));
    const id = r.body.data.id;
    r = await post("/createPipelineCandidate", { name: "Nope" }, R);
    check("Resume team cannot create sales entries", r.status === 403);
    r = await post("/getPipeline", {}, K);
    check("Recruiter does not see unassigned Sales candidates", !(r.body.data?.candidates || []).some((c) => c.id === id));
    r = await move(S, id, "COMPLIANCE");
    check("Sales sends candidate to Compliance", r.body.error === "False", JSON.stringify(r.body));

    // --- Compliance
    r = await post("/getPipeline", { stage: "COMPLIANCE" }, C);
    check("Compliance sees it in their queue", (r.body.data?.candidates || []).some((c) => c.id === id));
    r = await post("/getPipeline", {}, S);
    check("Sales no longer sees it", !(r.body.data?.candidates || []).some((c) => c.id === id));
    r = await move(C, id, "RESUME");
    check("Cannot skip ahead without deal + agreement", r.body.error === "True" && /deal amount/i.test(r.body.message), r.body.message);
    r = await post("/updatePipelineCandidate", { id, deal_amount: 1500, currency: "USD" }, C);
    check("Compliance sets deal amount", r.body.error === "False", JSON.stringify(r.body));
    r = await post("/updatePipelineCandidate", { id, resume_url: "x" }, C);
    check("Compliance cannot edit Resume fields", r.body.error === "True");
    r = await post("/addPipelinePayment", { candidate_id: id, amount: 500, kind: "UPFRONT", method: "Zelle", paid_on: "2026-11-01" }, C);
    check("Compliance records a payment", r.body.error === "False", JSON.stringify(r.body));
    r = await post("/addPipelinePayment", { candidate_id: id, amount: 500 }, K);
    check("Recruiter cannot record payments", r.status === 403);
    r = await move(C, id, "RESUME");
    check("Still blocked until agreement signed", r.body.error === "True" && /agreement/i.test(r.body.message), r.body.message);
    r = await post("/updatePipelineCandidate", { id, agreement_signed: 1 }, C);
    check("Compliance marks agreement signed", r.body.error === "False");
    r = await move(C, id, "RESUME");
    check("Compliance passes to Resume", r.body.error === "False", JSON.stringify(r.body));

    // --- Resume
    r = await move(R, id, "MARKETING");
    check("Resume cannot pass on without a resume", r.body.error === "True" && /resume/i.test(r.body.message));
    r = await post("/updatePipelineCandidate", { id, resume_url: "data:application/pdf;base64,JVBERi0xLjQK", resume_name: "e2e.pdf" }, R);
    check("Resume team uploads resume", r.body.error === "False", JSON.stringify(r.body));
    r = await move(R, id, "MARKETING");
    check("Resume passes to Marketing", r.body.error === "False", JSON.stringify(r.body));

    // --- Marketing
    r = await post("/updatePipelineCandidate", { id, marketing_email: "x@y.com" }, K);
    check("Unassigned recruiter cannot edit", r.status === 403);
    r = await post("/assignRecruiter", { id, recruiter_id: K.id }, K);
    check("Recruiter cannot assign themselves", r.status === 403);
    r = await post("/assignRecruiter", { id, recruiter_id: K.id }, M);
    check("Manager assigns recruiter", r.body.error === "False", JSON.stringify(r.body));
    r = await post("/getPipeline", { mine: true }, K);
    check("Recruiter sees it under My candidates", (r.body.data?.candidates || []).some((c) => c.id === id));
    r = await post("/updatePipelineCandidate", { id, marketing_email: "e2e.marketing@gmail.com", portals: ["LinkedIn", "Indeed", "Dice"], linkedin_url: "https://linkedin.com/in/e2e" }, K);
    check("Recruiter saves marketing email and portals", r.body.error === "False", JSON.stringify(r.body));
    r = await post("/addPipelineSubmission", { candidate_id: id, platform: "Indeed", client_name: "Acme Corp", job_title: "Java Dev", rate: "$60/hr" }, K);
    check("Recruiter logs a job submission", r.body.error === "False", JSON.stringify(r.body));
    r = await move(K, id, "PLACED");
    check("Cannot mark placed without client + start date", r.body.error === "True" && /client/i.test(r.body.message));
    r = await post("/updatePipelineCandidate", { id, placement_client: "Acme Corp", placement_job_title: "Java Developer", placement_start_date: "2026-12-01", placement_salary: 120000, placement_salary_basis: "YEARLY" }, K);
    check("Recruiter enters placement job details", r.body.error === "False", JSON.stringify(r.body));
    r = await move(K, id, "PLACED");
    check("Recruiter marks candidate placed", r.body.error === "False", JSON.stringify(r.body));

    // --- Placement compliance
    r = await move(C, id, "COMPLETED");
    check("Cannot complete without % agreement", r.body.error === "True");
    r = await post("/updatePipelineCandidate", { id, placement_percent: 8 }, K);
    check("Recruiter cannot set the fee percentage", r.body.error === "True");
    r = await post("/updatePipelineCandidate", { id, placement_percent: 150 }, C);
    check("Rejects percentage over 100", r.body.error === "True");
    r = await post("/updatePipelineCandidate", { id, placement_percent: 8, placement_agreement_signed: 1 }, C);
    check("Compliance signs % agreement", r.body.error === "False", JSON.stringify(r.body));
    r = await post("/addPipelinePayment", { candidate_id: id, amount: 800, kind: "PLACEMENT" }, C);
    check("Compliance records placement payment", r.body.error === "False");
    r = await post("/savePipelineBgc", { candidate_id: id, status: "CLEARED", employment_check: "CLEARED", education_check: "CLEARED", identity_check: "CLEARED", criminal_check: "NOT_REQUIRED", vendor: "Checkr" }, C);
    check("Compliance saves background check", r.body.error === "False", JSON.stringify(r.body));
    r = await move(C, id, "COMPLETED");
    check("Compliance completes the journey", r.body.error === "False", JSON.stringify(r.body));

    // --- Full record
    r = await get(A, id);
    const d = r.body.data || {};
    check("Final stage is COMPLETED", d.candidate?.stage === "COMPLETED");
    check("Payments totalled (500 upfront, 800 placement)", d.candidate?.upfront_paid === 500 && d.candidate?.placement_paid === 800, JSON.stringify([d.candidate?.upfront_paid, d.candidate?.placement_paid]));
    check("Expected placement fee = 8% of 120000", d.candidate?.placement_fee_expected === 9600, String(d.candidate?.placement_fee_expected));
    check("Agreement date auto-filled", !!d.candidate?.agreement_signed_on && !!d.candidate?.placement_agreement_signed_on);
    const now = new Date();
    const todayLocal = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    check("Agreement date is today (no timezone shift)", d.candidate?.agreement_signed_on === todayLocal, `${d.candidate?.agreement_signed_on} vs ${todayLocal}`);
    check("Payment date kept exactly as entered", (d.payments || []).some((p) => p.paid_on === "2026-11-01"), JSON.stringify((d.payments || []).map((p) => p.paid_on)));
    check("Timeline has every step", ["CREATED", "MOVED", "PAYMENT", "AGREEMENT_SIGNED", "RESUME_UPLOADED", "RECRUITER_ASSIGNED", "SUBMISSION", "PLACEMENT_AGREEMENT_SIGNED", "BGC_UPDATED"].every((e) => (d.events || []).some((x) => x.event === e)), (d.events || []).map((x) => x.event).join(","));
    check("Submission linked to candidate", (d.submissions || []).length === 1 && d.submissions[0].platform === "Indeed");
    check("Portals stored as list", JSON.stringify(d.candidate?.portals) === JSON.stringify(["LinkedIn", "Indeed", "Dice"]));
    r = await post("/getPipeline", {}, A);
    check("List never includes resume file data", !(r.body.data?.candidates || []).some((c) => "resume_url" in c));
    r = await post("/getPipelineBgc", {}, C);
    check("BGC list shows the candidate", (r.body.data || []).some((b) => b.candidate_id === id && b.status === "CLEARED"));

    // --- Drop / reopen
    r = await post("/createPipelineCandidate", { name: "E2E Drop", phone: "1" }, M);
    const id2 = r.body.data.id;
    r = await move(S, id2, "DROPPED", "not interested");
    check("Sales staff cannot drop", r.status === 403);
    r = await move(M, id2, "DROPPED", "");
    check("Drop requires a reason", r.body.error === "True");
    r = await move(M, id2, "DROPPED", "Candidate not interested");
    check("Manager drops with reason", r.body.error === "False" && (await stageOf(id2)) === "DROPPED");
    r = await move(M, id2, "SALES", "Came back");
    check("Manager reopens to Sales", r.body.error === "False" && (await stageOf(id2)) === "SALES");

    // --- From a sales lead
    const leads = await post("/getSales", {}, HR);
    const inPipeline = new Set(((await post("/getPipeline", {}, A)).body.data?.candidates || []).map((c) => c.sales_lead_id));
    const lead = (leads.body.data || []).find((l) => !inPipeline.has(l.id));
    if (!lead) console.log("SKIP  no unconverted sales lead left (re-run test:setup-db for fresh data)");
    if (lead) {
        r = await post("/createPipelineCandidate", { sales_lead_id: lead.id }, HR);
        check("Sales lead converts into pipeline candidate", r.body.error === "False", JSON.stringify(r.body));
        r = await post("/createPipelineCandidate", { sales_lead_id: lead.id }, HR);
        check("Same lead cannot be added twice", r.body.error === "True");
    }

    // --- Resumes: staff view + hiring status only; Marketing is management only
    r = await post("/getCandidates", {}, S);
    check("Staff (Sales dept) can view resumes", r.body.error === "False" && Array.isArray(r.body.data), JSON.stringify(r.body).slice(0, 120));
    let cand = (r.body.data || [])[0];
    if (!cand) {
        r = await post("/createCandidate", { name: "E2E Resume Cand", role: "QA", email: "qa@test.local" }, M);
        r = await post("/getCandidates", {}, S);
        cand = (r.body.data || [])[0];
    }
    r = await post("/editCandidate", { id: cand.id, status: "INTERVIEW" }, S);
    check("Staff can change hiring status", r.body.error === "False", JSON.stringify(r.body));
    r = await post("/editCandidate", { id: cand.id, status: "MAYBE" }, S);
    check("Invalid hiring status rejected", r.body.error === "True");
    r = await post("/editCandidate", { id: cand.id, name: "Hacked name" }, S);
    check("Staff cannot edit candidate details", r.status === 403, JSON.stringify(r.body));
    r = await post("/editCandidate", { id: cand.id, status: "HIRED", notes: "x" }, S);
    check("Staff cannot sneak other fields in with a status change", r.status === 403);
    r = await post("/createCandidate", { name: "Nope" }, S);
    check("Staff cannot add candidates", r.status === 403);
    r = await post("/deleteCandidate", { id: cand.id }, S);
    check("Staff cannot delete candidates", r.status === 403);
    r = await post("/editCandidate", { id: cand.id, notes: "Manager note", status: "SHORTLISTED" }, M);
    check("Manager can edit candidate details", r.body.error === "False", JSON.stringify(r.body));
    r = await post("/getMarketingHistory", {}, S);
    check("Staff (type 4) cannot open Marketing", r.status === 403, JSON.stringify(r.body).slice(0, 120));
    r = await post("/getMarketingHistory", {}, M);
    check("Manager can open Marketing", r.body.error === "False", JSON.stringify(r.body).slice(0, 120));

    // --- Departments on users
    r = await post("/getUsers", {}, A);
    const comp = (r.body.data || []).find((u) => u.username === "T_COMPLIANCE");
    check("User list includes department", comp && comp.team === "COMPLIANCE", JSON.stringify(comp));

    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
