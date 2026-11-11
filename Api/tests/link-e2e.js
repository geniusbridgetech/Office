/**
 * One person through every screen: Sales → Pipeline → Resumes → Marketing, always the same record.
 *
 *   DB_DATABASE=gbt_test PORT=2101 node index.js     (in another terminal)
 *   node tests/link-e2e.js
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
const login = async (u) => { const r = await post("/login", { server: "x", username: u, password: creds.password }); return { id: String(r.body.id), token: r.body.token, username: u }; };

(async () => {
    const A = await login("T_ADMIN"), HR = await login("T_HR"), M = await login("T_MANAGER");
    const tag = String(Date.now()).slice(-6);
    const findSale = async (name) => ((await post("/getSales", { month: "ALL", search: name }, A)).body.data || []).find((s) => s.candidateName === name);
    const pipeOf = async (id) => (await post("/getPipelineCandidate", { id }, A)).body.data;

    console.log("\n==== Sales → Pipeline ====");
    let r = await post("/createSale", { candidateName: `Link Test ${tag}`, jobRole: "DevOps Engineer", visa: "H1B", contactNumber: "214-555-0199", email: `link${tag}@example.com`, amount: "$500", month: "November" }, HR);
    check("HR adds a Sales entry", r.body.error === "False", JSON.stringify(r.body).slice(0, 200));
    const name = `LINK TEST ${tag}`;
    let sale = await findSale(name);
    check("Sales list shows its pipeline step automatically", sale?.pipelineStage === "SALES" && !!sale?.pipelineId, JSON.stringify(sale));
    const pid = sale.pipelineId;
    let p = await pipeOf(pid);
    check("Pipeline has the same person (no second entry)", p?.candidate?.name === name && p.candidate.phone === "214-555-0199" && p.candidate.visa === "H1B", JSON.stringify(p?.candidate).slice(0, 200));
    check("Deal amount taken from the Sales amount", Number(p.candidate.deal_amount) === 500);
    const list = (await post("/getPipeline", { search: name }, A)).body.data.candidates.filter((c) => c.name === name);
    check("Exactly one pipeline row for the person", list.length === 1, String(list.length));

    console.log("\n==== Edit in Sales → everywhere ====");
    r = await post("/editSale", { id: sale.id, contactNumber: "214-555-0100", jobRole: "Site Reliability Engineer" }, HR);
    p = await pipeOf(pid);
    check("Phone and role edited in Sales show in Pipeline", p.candidate.phone === "214-555-0100" && p.candidate.job_role === "Site Reliability Engineer", JSON.stringify(p.candidate).slice(0, 200));

    console.log("\n==== Pipeline → Resumes ====");
    await post("/updatePipelineCandidate", { id: pid, agreement_signed: 1, resume_url: "data:application/pdf;base64,JVBERi0xLjQK", resume_name: "link.pdf" }, A);
    await post("/movePipelineCandidate", { id: pid, to_stage: "COMPLIANCE" }, A);
    await post("/movePipelineCandidate", { id: pid, to_stage: "RESUME" }, A);
    const resumes = (await post("/getCandidates", { search: name }, A)).body.data || [];
    const res = resumes.find((x) => x.name === name);
    check("Reaching the Resume step adds the person to Resumes", !!res && res.phone === "214-555-0100" && res.role === "Site Reliability Engineer", JSON.stringify(res).slice(0, 200));
    check("Resumes row has the same resume file", res?.resumeUrl?.startsWith("data:application/pdf"));
    const resAgain = (await post("/getCandidates", { search: name }, A)).body.data.filter((x) => x.name === name);
    check("Only one Resumes row", resAgain.length === 1);

    console.log("\n==== Edit in Resumes → everywhere ====");
    r = await post("/editCandidate", { id: res.id, phone: "214-555-0111", email: `new${tag}@example.com` }, M);
    check("Manager edits the Resumes row", r.body.error === "False", JSON.stringify(r.body).slice(0, 150));
    p = await pipeOf(pid);
    sale = await findSale(name);
    check("Resumes edit shows in Pipeline", p.candidate.phone === "214-555-0111" && p.candidate.email === `new${tag}@example.com`);
    check("Resumes edit shows in Sales", sale?.contactNumber === "214-555-0111" && sale?.email === `new${tag}@example.com`, JSON.stringify(sale).slice(0, 200));

    console.log("\n==== Marketing (both ways) ====");
    await post("/movePipelineCandidate", { id: pid, to_stage: "MARKETING" }, A);
    r = await post("/createMarketingEntry", { candidateId: res.id, candCode: res.candCode, candidateName: name, platform: "Dice", clientName: "Northwind", jobTitle: "SRE" }, M);
    check("Marketing screen entry saved", r.body.error === "False", JSON.stringify(r.body).slice(0, 150));
    p = await pipeOf(pid);
    check("…and shows in the Pipeline drawer", (p.submissions || []).some((x) => x.platform === "Dice" && x.client_name === "Northwind"), JSON.stringify(p.submissions));
    r = await post("/addPipelineSubmission", { candidate_id: pid, platform: "Indeed", client_name: "Contoso", job_title: "DevOps" }, A);
    const mk = ((await post("/getMarketingHistory", { search: name }, A)).body.data || []).filter((x) => x.candidateName === name);
    check("Pipeline submission shows in the Marketing screen", mk.some((x) => x.platform === "Indeed" && x.clientName === "Contoso") && mk.some((x) => x.platform === "Dice"), JSON.stringify(mk.map((x) => x.platform)));
    check("Marketing rows point at the same Resumes person", mk.every((x) => String(x.candidateId) === String(res.id)), JSON.stringify(mk.map((x) => x.candidateId)));

    console.log("\n==== Added directly in Resumes ====");
    r = await post("/createCandidate", { name: `Direct Resume ${tag}`, role: "QA Engineer", email: `direct${tag}@example.com`, phone: "555-0123" }, M);
    const dp = ((await post("/getPipeline", { search: `Direct Resume ${tag}` }, A)).body.data.candidates || [])[0];
    check("A Resumes-only person appears in Pipeline at the Resume step", dp?.stage === "RESUME", JSON.stringify(dp).slice(0, 150));

    console.log("\n==== Old Pipeline form ====");
    r = await post("/createPipelineCandidate", { name: `Form Person ${tag}`, phone: "555-0124", job_role: "BA", visa: "GC" }, HR);
    check("Pipeline 'add' also creates the Sales entry", r.body.error === "False" && !!r.body.data?.sales_lead_id, JSON.stringify(r.body));
    sale = await findSale(`FORM PERSON ${tag}`);
    check("…so Sales and Pipeline list the same people", sale?.pipelineId === r.body.data.id, JSON.stringify(sale).slice(0, 150));

    console.log("\n==== Delete in Sales ====");
    await post("/deleteSale", { id: sale.id }, A);
    p = await pipeOf(r.body.data.id);
    check("Deleting a Sales entry drops the person still at the Sales step", p?.candidate?.stage === "DROPPED", p?.candidate?.stage);

    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
