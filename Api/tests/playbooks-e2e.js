/**
 * Playbooks: write a routine as steps, run it, tick steps — against the LOCAL TEST API.
 *
 *   DB_DATABASE=gbt_test PORT=2101 node index.js
 *   node tests/playbooks-e2e.js
 * (No AI call is made: the test only checks the "AI is not switched on" answer.)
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
    return { http: r.status, ...(await r.json().catch(() => ({}))) };
};
const login = async (username, password = creds.password) => {
    const r = await post("/login", { server: "GBT", username, password });
    if (r.error !== "False") throw new Error(`login ${username}: ${r.message}`);
    return { id: r.id, H: { id: String(r.id), token: r.token, username: r.username } };
};

(async () => {
    const tag = Date.now().toString(36);
    const staff = await login("T_MARKETING");
    const other = await login("T_RESUME");
    const manager = await login("T_MANAGER");

    const steps = [
        { id: "a", title: "Open the profile", instructions: "Sign in yourself and open the profile page.", url: "https://www.linkedin.com/feed/" },
        { id: "b", title: "Write a headline", instructions: "Paste the new headline.", ai_prompt: "A one-line headline for a Java developer" },
        { id: "c", title: "", instructions: "no title, dropped" },
    ];
    check("Name is required", (await post("/savePlaybook", { title: " ", steps }, staff.H)).error === "True");
    check("At least one step is required", (await post("/savePlaybook", { title: "X", steps: [] }, staff.H)).error === "True");
    const bad = await post("/savePlaybook", { title: "X", steps: [{ title: "Bad", url: "javascript:alert(1)" }] }, staff.H);
    check("A link that is not http(s) is refused", bad.error === "True" && /https/.test(bad.message), JSON.stringify(bad));
    const made = await post("/savePlaybook", { title: `Daily profile ${tag}`, description: "Every morning", steps }, staff.H);
    check("Staff creates a playbook", made.error === "False" && made.data?.id > 0, JSON.stringify(made));
    const id = made.data.id;
    const priv = await post("/savePlaybook", { title: `Private ${tag}`, steps, is_shared: false }, staff.H);

    let list = await post("/listPlaybooks", {}, staff.H);
    const mine = list.data?.playbooks?.find((p) => p.id === id);
    check("It is listed with 2 steps (untitled step dropped)", mine?.steps.length === 2 && mine.can_edit === true, JSON.stringify(mine));
    list = await post("/listPlaybooks", {}, other.H);
    check("Other staff see the shared one, read-only", list.data?.playbooks?.find((p) => p.id === id)?.can_edit === false);
    check("Other staff do not see the private one", !list.data?.playbooks?.some((p) => p.id === priv.data.id));
    check("Other staff cannot open a run on the private one", (await post("/startPlaybookRun", { playbook_id: priv.data.id }, other.H)).error === "True");
    check("Other staff cannot change it", (await post("/savePlaybook", { id, title: "Hacked", steps }, other.H)).http === 403);
    check("Other staff cannot delete it", (await post("/deletePlaybook", { id }, other.H)).http === 403);
    check("A manager can change it", (await post("/savePlaybook", { id, title: `Daily profile ${tag}`, description: "Edited", steps }, manager.H)).error === "False");

    const run = await post("/startPlaybookRun", { playbook_id: id, subject: "Asha R" }, other.H);
    check("Other staff can run the shared playbook", run.error === "False" && run.data?.playbook?.steps.length === 2, JSON.stringify(run).slice(0, 200));
    const rid = run.data.id;
    let up = await post("/updatePlaybookRun", { id: rid, done: ["a", "zzz"], notes: { a: "done it", zzz: "x" } }, other.H);
    check("Ticking a step saves; unknown steps are ignored", up.error === "False" && up.data.done.length === 1 && up.data.finished === false, JSON.stringify(up));
    check("Someone else cannot tick my run", (await post("/updatePlaybookRun", { id: rid, done: ["a", "b"] }, staff.H)).error === "True");
    check("Someone else cannot open my run", (await post("/getPlaybookRun", { id: rid }, staff.H)).error === "True");
    const seen = await post("/getPlaybookRun", { id: rid }, manager.H);
    check("A manager can look at the run", seen.error === "False" && seen.data.mine === false && seen.data.notes.a === "done it" && !seen.data.notes.zzz, JSON.stringify(seen).slice(0, 200));
    check("…but cannot tick it", (await post("/updatePlaybookRun", { id: rid, done: ["a", "b"] }, manager.H)).error === "True");
    up = await post("/updatePlaybookRun", { id: rid, done: ["a", "b"] }, other.H);
    check("All steps ticked finishes the run", up.data?.finished === true);

    const mgr = await post("/listPlaybooks", {}, manager.H);
    check("Manager sees who ran what", mgr.data?.runs?.some((r) => r.id === rid && r.subject === "Asha R" && r.date_finished && r.total_steps === 2));
    check("Staff see only their own runs", !(await post("/listPlaybooks", {}, staff.H)).data?.runs?.some((r) => r.id === rid));

    const d1 = await post("/draftPlaybookText", { run_id: rid, step_id: "a" }, other.H);
    check("A step without AI set up says so", d1.error === "True" && /no AI/i.test(d1.message), JSON.stringify(d1));
    const d2 = await post("/draftPlaybookText", { run_id: rid, step_id: "b" }, other.H);
    check("AI draft without a key gives a clear message (no AI call made)", d2.error === "True" && /switched on/.test(d2.message), JSON.stringify(d2));
    check("Draft on someone else's run is refused", (await post("/draftPlaybookText", { run_id: rid, step_id: "b" }, staff.H)).message === "Run not found");

    check("Object values in ids are refused", [400, 200].includes((await post("/getPlaybookRun", { id: { a: 1 } }, other.H)).http) && (await post("/getPlaybookRun", { id: { a: 1 } }, other.H)).error === "True");
    check("No sign-in, no playbooks", (await post("/listPlaybooks", {})).error !== "False");

    check("Owner deletes it", (await post("/deletePlaybook", { id }, staff.H)).error === "False");
    await post("/deletePlaybook", { id: priv.data.id }, staff.H);
    check("Deleted playbook is gone from the list", !(await post("/listPlaybooks", {}, staff.H)).data?.playbooks?.some((p) => p.id === id));

    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
