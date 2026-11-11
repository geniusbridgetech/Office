/**
 * End-to-end test of the Apply Assistant API (what the Chrome extension and the Applications screen use).
 *
 *   node tests/setup-test-db.js
 *   DB_DATABASE=gbt_test PORT=2101 node index.js     (in another terminal)
 *   node tests/apply-e2e.js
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
    const r = await post("/login", { server: "extension", username, password: creds.password, deviceid: "gbt-apply-extension" });
    if (r.body.error !== "False") throw new Error(`login ${username} failed: ${r.body.message}`);
    return { id: String(r.body.id), token: r.body.token, username };
};

(async () => {
    const as = {};
    for (const u of creds.accounts) as[u] = await login(u);
    const A = as.T_ADMIN, M = as.T_MANAGER, S = as.T_SALES, K = as.T_MARKETING;

    console.log("\n==== Apply Assistant end-to-end ====");
    // A marketing-stage candidate assigned to the recruiter
    let r = await post("/createPipelineCandidate", { name: "Apply Tester", phone: "2145550100", email: "apply@test.local", job_role: "Data Engineer", visa: "H1B" }, M);
    const id = r.body.data?.id;
    check("Manager creates a candidate", !!id, JSON.stringify(r.body));
    await post("/updatePipelineCandidate", { id, deal_amount: 1000, agreement_signed: 1, resume_url: "data:application/pdf;base64,JVBERi0xLjQK", resume_name: "apply.pdf", marketing_email: "apply.mkt@gmail.com" }, A);
    for (const st of ["COMPLIANCE", "RESUME", "MARKETING"]) await post("/movePipelineCandidate", { id, to_stage: st }, A);
    r = await post("/assignRecruiter", { id, recruiter_id: K.id }, M);
    check("Recruiter assigned", r.body.error === "False", JSON.stringify(r.body));

    // Candidates list
    r = await post("/getApplyCandidates", {}, K);
    const mine = (r.body.data || []).find((c) => c.id === id);
    check("Recruiter sees their candidate", !!mine, JSON.stringify(r.body).slice(0, 200));
    check("Candidate has resume flag", mine && mine.has_resume === true);
    r = await post("/getApplyCandidates", {}, S);
    check("Other staff do not see it", !(r.body.data || []).some((c) => c.id === id));

    // Bundle
    r = await post("/getApplyBundle", { candidate_id: id }, K);
    const b = r.body.data || {};
    check("Bundle loads", r.body.error === "False", JSON.stringify(r.body).slice(0, 200));
    check("Profile defaults from pipeline (name split)", b.profile?.first_name === "Apply" && b.profile?.last_name === "Tester", JSON.stringify(b.profile));
    check("Marketing email used for applications", b.profile?.email === "apply.mkt@gmail.com", b.profile?.email);
    check("H1B → needs sponsorship Yes", b.derived?.needs_sponsorship === "Yes", JSON.stringify(b.derived));
    check("Question bank seeded", (b.answers || []).length >= 30, String((b.answers || []).length));
    check("Resume not sent unless asked", b.resume && b.resume.data_url === undefined);
    r = await post("/getApplyBundle", { candidate_id: id, include_resume: true }, K);
    check("Resume sent when the extension asks", /^data:application\/pdf/.test(r.body.data?.resume?.data_url || ""));
    r = await post("/getApplyBundle", { candidate_id: id }, S);
    check("Unassigned staff cannot load the bundle", r.body.error === "True" && r.status === 404);

    // Profile
    r = await post("/saveApplyProfile", { candidate_id: id, profile: { ...b.profile, city: "Dallas", state: "TX", zip: "75201", visa_status: "GC", years_experience: "7", password: "secret123", linkedin_password: "x" } }, K);
    check("Recruiter saves the profile", r.body.error === "False", JSON.stringify(r.body));
    r = await post("/getApplyBundle", { candidate_id: id }, K);
    check("Saved fields come back", r.body.data?.profile?.city === "Dallas" && r.body.data?.profile?.years_experience === "7");
    check("GC → needs sponsorship No", r.body.data?.derived?.needs_sponsorship === "No");
    check("Passwords are never stored", !("password" in (r.body.data?.profile || {})) && !("linkedin_password" in (r.body.data?.profile || {})));
    r = await post("/saveApplyProfile", { candidate_id: id, profile: { city: "X" } }, S);
    check("Unassigned staff cannot save the profile", r.body.error === "True");

    // Question bank
    r = await post("/saveAnswer", { category: "Test", priority: 99, keywords: "favou?rite colou?r", question: "Favourite colour?", answer: "Blue" }, K);
    check("Recruiter cannot edit the bank", r.status === 403);
    r = await post("/saveAnswer", { category: "Test", priority: 99, keywords: "(unclosed", answer: "x" }, M);
    check("Invalid keywords rejected", r.body.error === "True");
    r = await post("/saveAnswer", { category: "Test", priority: 99, keywords: "favou?rite colou?r", question: "Favourite colour?", answer: "Blue" }, M);
    check("Manager adds a question", r.body.error === "False", JSON.stringify(r.body));
    r = await post("/getAnswerBank", {}, K);
    const added = (r.body.data || []).find((a) => a.keywords === "favou?rite colou?r");
    check("Recruiter can read the bank", !!added);
    r = await post("/deleteAnswer", { id: added?.id }, M);
    check("Manager deletes it", r.body.error === "False");

    // Logging applications
    const job = { candidate_id: id, job_url: "https://boards.greenhouse.io/acme/jobs/123", job_title: "Data Engineer", company: "Acme",
        fields_filled: 14, fields_flagged: 2, answers: [{ q: "First name", a: "Apply" }], missing: ["Describe a project"],
        screenshot: "data:image/jpeg;base64,/9j/4AAQSkZJRg==" };
    r = await post("/logJobApplication", job, K);
    check("Recruiter logs an application", r.body.error === "False" && r.body.data?.id, JSON.stringify(r.body));
    const appId = r.body.data?.id;
    r = await post("/logJobApplication", job, K);
    check("Same job twice is flagged as duplicate", r.body.duplicate === true);
    r = await post("/logJobApplication", { ...job, force: true }, K);
    check("…but can be logged anyway", r.body.error === "False");
    r = await post("/logJobApplication", { ...job, job_url: "" }, K);
    check("Job link required", r.body.error === "True");
    r = await post("/logJobApplication", { ...job, job_url: "https://acme.wd5.myworkdayjobs.com/x", status: "FILLED", screenshot: "javascript:alert(1)" }, K);
    check("Draft saved", r.body.error === "False");
    r = await post("/logJobApplication", job, S);
    check("Unassigned staff cannot log", r.body.error === "True");

    r = await post("/getJobApplications", { candidate_id: id }, K);
    const apps = r.body.data?.applications || [];
    check("Records list", apps.length === 3, String(apps.length));
    check("Portal detected from link", apps.some((a) => a.portal === "Greenhouse") && apps.some((a) => a.portal === "Workday"));
    check("Stats count submitted today", (r.body.data?.stats?.today || 0) >= 2, JSON.stringify(r.body.data?.stats));
    r = await post("/getJobApplications", { candidate_id: id, limit: 1 }, K);
    check("Limit works", (r.body.data?.applications || []).length === 1);
    r = await post("/getJobApplications", { candidate_id: id }, S);
    check("Other staff see none of them", (r.body.data?.applications || []).length === 0);

    r = await post("/getJobApplication", { id: appId }, K);
    check("Detail has answers + screenshot", r.body.data?.answers?.[0]?.a === "Apply" && /^data:image\/jpeg/.test(r.body.data?.screenshot || ""));
    const draft = apps.find((a) => a.status === "FILLED");
    r = await post("/getJobApplication", { id: draft?.id }, K);
    check("Unsafe screenshot dropped", r.body.data && r.body.data.screenshot === null);
    r = await post("/getJobApplication", { id: appId }, S);
    check("Other staff cannot open it", r.body.error === "True");

    r = await post("/getPipelineCandidate", { id }, A);
    check("Submitted applications show in Marketing submissions", JSON.stringify(r.body.data || {}).includes("boards.greenhouse.io/acme/jobs/123"), Object.keys(r.body.data || {}).join(","));
    check("Timeline event added", JSON.stringify(r.body.data?.events || []).includes("Applied on Greenhouse"));

    // --- Auto Apply Queue
    console.log("\n==== Auto Apply Queue ====");
    r = await post("/addToApplyQueue", { candidate_id: id, urls: "https://boards.greenhouse.io/acme/jobs/555\nhttps://boards.greenhouse.io/acme/jobs/555?utm_source=x\nhttps://www.linkedin.com/jobs/view/1\nhttps://boards.greenhouse.io/acme/jobs/123\nnot a link" }, K);
    check("Queue: adds new links once (tracking params ignored)", r.body.data?.added === 1, JSON.stringify(r.body));
    check("Queue: LinkedIn refused", r.body.data?.not_allowed?.length === 1);
    check("Queue: already-applied job skipped", r.body.data?.already_applied === 1, JSON.stringify(r.body.data));
    r = await post("/addToApplyQueue", { candidate_id: id, urls: "https://boards.greenhouse.io/acme/jobs/999" }, S);
    check("Queue: other staff cannot add", r.body.error === "True");
    r = await post("/nextApplyQueueItem", { candidate_id: id }, K);
    const qi = r.body.data?.item;
    check("Queue: next item is handed out and marked running", qi?.status === "RUNNING" && /555/.test(qi.job_url), JSON.stringify(r.body));
    check("Queue: auto-submit off until the candidate authorizes", r.body.data?.auto_submit_allowed === false && r.body.data?.candidate_authorized === false);
    r = await post("/nextApplyQueueItem", { candidate_id: id }, K);
    check("Queue: empty after the only item", r.body.data?.item === null);
    r = await post("/updateApplyQueueItem", { id: qi.id, status: "NEEDS_YOU", reason: "test" }, K);
    check("Queue: result saved", r.body.error === "False");
    r = await post("/updateApplyQueueItem", { id: qi.id, status: "SUBMITTED" }, S);
    check("Queue: other staff cannot change it", r.body.error === "True");
    r = await post("/manageApplyQueue", { candidate_id: id, action: "retry" }, K);
    r = await post("/getApplyQueue", { candidate_id: id }, K);
    check("Queue: retry puts it back", r.body.data?.counts?.QUEUED === 1, JSON.stringify(r.body.data?.counts));
    r = await post("/getApplyBundle", { candidate_id: id }, K);
    await post("/saveApplyProfile", { candidate_id: id, profile: { ...r.body.data.profile, auto_submit_consent: "Yes" } }, K);
    r = await post("/getApplyBundle", { candidate_id: id }, K);
    check("Consent: authorization stamped with today's date", r.body.data?.profile?.auto_submit_consent === "Yes" && /^\d{4}-\d{2}-\d{2}$/.test(r.body.data?.profile?.auto_submit_consent_date || ""));
    r = await post("/nextApplyQueueItem", { candidate_id: id }, K);
    check("Queue: authorized + Greenhouse → auto-submit allowed", r.body.data?.auto_submit_allowed === true, JSON.stringify(r.body.data));
    r = await post("/getPipelineCandidate", { id }, A);
    check("Consent: shows on the candidate timeline", JSON.stringify(r.body.data?.events || []).includes("AUTO_SUBMIT_AUTHORIZED"));

    // --- Paid AI option
    console.log("\n==== Paid AI option ====");
    r = await post("/getApplyPlan", {}, K);
    check("AI: users start on the Free plan", r.body.data?.plan === "FREE", JSON.stringify(r.body));
    r = await post("/aiAnswerQuestions", { candidate_id: id, questions: [{ id: 0, question: "Why do you want to work here?" }] }, K);
    check("AI: Free plan is refused", r.status === 403 && /Free plan/.test(r.body.message || ""), JSON.stringify(r.body));
    r = await post("/getAiSettings", {}, M);
    check("AI: only the Admin opens AI settings", r.status === 403);
    r = await post("/saveAiSettings", { api_key: "not-a-key" }, A);
    check("AI: rejects something that is not an API key", r.body.error === "True");
    const FAKE = "sk-ant-test-" + "x".repeat(40) + "1234";
    r = await post("/saveAiSettings", { api_key: FAKE, model: "claude-opus-5-5", effort: "low" }, A);
    check("AI: Admin saves key and model", r.body.error === "False", JSON.stringify(r.body));
    r = await post("/getAiSettings", {}, A);
    check("AI: key is never sent back (only a hint)", r.body.data?.key_set === true && r.body.data?.key_hint === "••••1234" && !JSON.stringify(r.body).includes(FAKE), JSON.stringify(r.body.data?.key_hint));
    r = await post("/setApplyUserPlan", { user_id: K.id, plan: "AI", monthly_limit_usd: 5 }, M);
    check("AI: only the Admin changes plans", r.status === 403);
    r = await post("/setApplyUserPlan", { user_id: K.id, plan: "AI", monthly_limit_usd: 5 }, A);
    r = await post("/getApplyPlan", {}, K);
    check("AI: recruiter now on Paid (AI) with a $5 limit", r.body.data?.plan === "AI" && r.body.data?.monthly_limit_usd === 5 && r.body.data?.ai_ready === true, JSON.stringify(r.body.data));
    r = await post("/aiAnswerQuestions", { candidate_id: id, questions: [{ id: 0, question: "Will you require visa sponsorship?" }, { id: 1, question: "What is your gender?" }] }, K);
    check("AI: sponsorship / self-ID questions never go to AI", r.body.error === "False" && r.body.data?.answers?.length === 0, JSON.stringify(r.body));
    r = await post("/aiAnswerQuestions", { candidate_id: id, job: { title: "Data Engineer", company: "Acme" }, questions: [{ id: 0, question: "Why do you want to work at Acme?", kind: "textarea" }] }, S);
    check("AI: Free-plan staff still refused", r.body.error === "True");
    r = await post("/aiAnswerQuestions", { candidate_id: id, job: { title: "Data Engineer", company: "Acme" }, questions: [{ id: 0, question: "Why do you want to work at Acme?", kind: "textarea" }] }, K);
    check("AI: a bad key gives a clear message", r.body.error === "True" && /API key is not valid/.test(r.body.message || ""), JSON.stringify(r.body));
    const { excuteQuery } = require("../Database/db");
    const leaked = await excuteQuery("SELECT COUNT(*) n FROM system_logs WHERE payload LIKE ?", [`%${FAKE}%`]);
    check("AI: the key is not written to System Logs", Number(leaked?.[0]?.n) === 0);
    // clean up: no key, recruiter back on Free
    await post("/saveAiSettings", { remove_key: true }, A);
    await post("/setApplyUserPlan", { user_id: K.id, plan: "FREE", monthly_limit_usd: 20 }, A);

    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
