/**
 * Attendance punches use the SERVER clock; staff can't write their own times; End Day needs the minimum work.
 *
 *   node tests/setup-test-db.js
 *   DB_DATABASE=gbt_test PORT=2101 node index.js
 *   node tests/attendance-punch-e2e.js          (API_URL=http://127.0.0.1:2100 to use another port)
 *
 * Uses the T_SALES and T_HR test accounts and only touches the gbt_test database.
 */
const fs = require("fs");
const path = require("path");
const mysql = require("mysql");
const config = require("../Database/constant.json");

const BASE = process.env.API_URL || "http://127.0.0.1:2101";
const ENTRY = "bc21e6484530fc9d0313cb816b733396";
const TEST_DB = process.env.TEST_DB || `${config.DB_DATABASE}_test`;
const TZ = process.env.ATTENDANCE_TZ || "Asia/Kolkata";
const creds = JSON.parse(fs.readFileSync(path.join(__dirname, ".test-accounts.json"), "utf8"));

let pass = 0, fail = 0;
const check = (n, c, x = "") => { c ? pass++ : fail++; console.log(`${c ? "PASS" : "FAIL"}  ${n}${!c && x ? "  -> " + x : ""}`); };
const post = async (url, data, h = {}) => {
    const r = await fetch(BASE + url, { method: "POST", headers: { "Content-Type": "application/json", EntryKey: ENTRY, ...h }, body: JSON.stringify({ data }) });
    let b = {}; try { b = await r.json(); } catch (e) { }
    return { status: r.status, body: b };
};
const login = async (u) => {
    const r = await post("/login", { server: "GBT", username: u, password: creds.password });
    if (r.body.error !== "False") throw new Error(`login ${u}: ${r.body.message}`);
    return { id: String(r.body.id), token: r.body.token };
};
const officeHHMM = () => new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date());
const hm = (v) => String(v || "").slice(0, 5);
const db = mysql.createConnection({ host: config.DB_HOST, user: config.DB_USER, password: config.DB_PASS, port: config.DB_PORT, database: TEST_DB });
const q = (sql, p = []) => new Promise((res, rej) => db.query(sql, p, (e, r) => (e ? rej(e) : res(r))));

(async () => {
    const S = await login("T_SALES"), HR = await login("T_HR");
    const today = new Date().toISOString().slice(0, 10);
    await q("DELETE FROM user_attendance WHERE user_id = ? AND attendance_date = ?", [S.id, today]);

    let r = await post("/getServerTime", {}, S);
    check("server time is available", r.body.error === "False" && !!r.body.data?.time_zone, JSON.stringify(r.body));

    // The old hole: staff sending their own times
    r = await post("/saveUserAttendance", { records: [{ attendance_date: today, punch_in: "06:00", punch_out: "23:59", status: "Present" }] }, S);
    check("staff can't save their own times (403)", r.status === 403, JSON.stringify(r.body));
    r = await post("/saveUserAttendance", { attendance_date: "2026-01-01", punch_in: "09:00", punch_out: "18:00" }, S);
    check("staff can't add a past day", r.status === 403);

    r = await post("/punchAttendance", { action: "break1_out" }, S);
    check("no break before punching in", r.status === 409);
    r = await post("/punchAttendance", { action: "punch_out" }, S);
    check("no punch out before punching in", r.status === 409);

    // Times / dates sent by the device are ignored
    const before = officeHHMM();
    r = await post("/punchAttendance", { action: "punch_in", punch_in: "06:00", time: "06:00", attendance_date: "2026-01-01" }, S);
    const after = officeHHMM();
    check("punch in saved", r.body.error === "False", JSON.stringify(r.body));
    const t = r.body.data?.time;
    check("punch-in time is the server's, not the one sent", (t === before || t === after) && hm(r.body.data?.record?.punch_in) === t, `server ${before}/${after}, saved ${t}`);
    check("punch is on today's date, not the one sent", r.body.data?.date === today);

    r = await post("/punchAttendance", { action: "punch_in" }, S);
    check("can't punch in twice", r.status === 409);
    r = await post("/punchAttendance", { action: "break2_out" }, S);
    check("breaks go in order", r.status === 409);
    r = await post("/punchAttendance", { action: "break1_out" }, S);
    check("break 1 starts", r.body.error === "False");
    r = await post("/punchAttendance", { action: "punch_out" }, S);
    check("can't punch out during a break", r.status === 409);
    r = await post("/punchAttendance", { action: "break1_in" }, S);
    check("break 1 ends", r.body.error === "False");

    r = await post("/punchAttendance", { action: "punch_out" }, S);
    check("End Day refused while minimum work is pending", r.status === 409 && /still pending/.test(r.body.message) && r.body.data?.pending_mins > 0, JSON.stringify(r.body));

    // Pretend the day started 9 hours ago with a 15-minute break (test database only)
    const [h, m] = officeHHMM().split(":").map(Number);
    const at = (minsAgo) => { const v = ((h * 60 + m - minsAgo) % 1440 + 1440) % 1440; return `${String(Math.floor(v / 60)).padStart(2, "0")}:${String(v % 60).padStart(2, "0")}`; };
    await q("UPDATE user_attendance SET punch_in = ?, break1_out = ?, break1_in = ? WHERE user_id = ? AND attendance_date = ?", [at(540), at(300), at(285), S.id, today]);
    r = await post("/punchAttendance", { action: "punch_out" }, S);
    check("End Day allowed once minimum work is done", r.body.error === "False" && !!r.body.data?.record?.punch_out, JSON.stringify(r.body));

    r = await post("/punchAttendance", { action: "break2_out" }, S);
    check("nothing after punching out", r.status === 409);
    r = await post("/punchAttendance", { action: "bogus" }, S);
    check("unknown action rejected", r.status === 400);

    // HR can still correct entries
    r = await post("/saveUserAttendance", { records: [{ user_id: Number(S.id), attendance_date: today, punch_in: "09:00", punch_out: "18:00", status: "Present" }] }, HR);
    check("HR can still correct times", r.body.error === "False", JSON.stringify(r.body));
    const row = (await q("SELECT punch_in FROM user_attendance WHERE user_id = ? AND attendance_date = ?", [S.id, today]))[0];
    check("HR correction stored", row && hm(row.punch_in) === "09:00");

    await q("DELETE FROM user_attendance WHERE user_id = ? AND attendance_date = ?", [S.id, today]);
    db.end();
    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
