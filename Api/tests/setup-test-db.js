/**
 * Creates (or refreshes) an isolated copy of the app database for testing, plus one test account
 * per role/department. Your real database is only read, never changed.
 *
 *   node tests/setup-test-db.js            → copies <DB_DATABASE> to <DB_DATABASE>_test
 *   DB_DATABASE=gbt_test PORT=2101 node index.js   → run the API against the copy
 *
 * Test passwords are written to tests/.test-accounts.json (git-ignored).
 */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const mysql = require("mysql");
const bcrypt = require("bcryptjs");
const config = require("../Database/constant.json");

const SOURCE = config.DB_DATABASE;
const TARGET = process.env.TEST_DB || `${SOURCE}_test`;
if (TARGET === SOURCE) throw new Error("Test database must differ from the real one");

const conn = mysql.createConnection({
    host: config.DB_HOST, user: config.DB_USER, password: config.DB_PASS, port: config.DB_PORT, multipleStatements: false,
});
const q = (sql, params = []) => new Promise((res, rej) => conn.query(sql, params, (e, r) => (e ? rej(e) : res(r))));
const id = (name) => "`" + String(name).replace(/`/g, "``") + "`";

const ACCOUNTS = [
    { username: "T_ADMIN", name: "Test Admin", type: 1, team: null },
    { username: "T_HR", name: "Test HR", type: 2, team: null },
    { username: "T_MANAGER", name: "Test Manager", type: 3, team: null },
    { username: "T_SALES", name: "Test Sales", type: 4, team: "SALES" },
    { username: "T_COMPLIANCE", name: "Test Compliance", type: 4, team: "COMPLIANCE" },
    { username: "T_RESUME", name: "Test Resume", type: 4, team: "RESUME" },
    { username: "T_MARKETING", name: "Test Recruiter", type: 4, team: "MARKETING" },
];

(async () => {
    await q(`DROP DATABASE IF EXISTS ${id(TARGET)}`);
    await q(`CREATE DATABASE ${id(TARGET)} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    const tables = await q("SELECT table_name AS t FROM information_schema.tables WHERE table_schema = ? AND table_type = 'BASE TABLE'", [SOURCE]);
    for (const { t } of tables) {
        await q(`CREATE TABLE ${id(TARGET)}.${id(t)} LIKE ${id(SOURCE)}.${id(t)}`);
        await q(`INSERT INTO ${id(TARGET)}.${id(t)} SELECT * FROM ${id(SOURCE)}.${id(t)}`);
    }
    // Never keep plain-text passwords or live session tokens in a copy
    await q(`UPDATE ${id(TARGET)}.user SET cpassword = '', token = ''`).catch(() => { });
    await q(`ALTER TABLE ${id(TARGET)}.user ADD COLUMN team VARCHAR(30) NULL`).catch(() => { });

    const password = "Test-" + crypto.randomBytes(6).toString("base64url");
    const hash = await bcrypt.hash(password, 10);
    for (const a of ACCOUNTS) {
        await q(
            `INSERT INTO ${id(TARGET)}.user (name, username, password, cpassword, email, mobile, type, status, department, team, date_created)
             VALUES (?, ?, ?, '', ?, ?, ?, 1, ?, ?, NOW())`,
            [a.name, a.username, hash, `${a.username.toLowerCase()}@test.local`, "9" + String(100000000 + a.type * 1000 + ACCOUNTS.indexOf(a)).slice(0, 9),
                a.type, a.team ? a.team[0] + a.team.slice(1).toLowerCase() : "Test", a.team]
        );
    }
    const out = path.join(__dirname, ".test-accounts.json");
    fs.writeFileSync(out, JSON.stringify({ database: TARGET, password, accounts: ACCOUNTS.map((a) => a.username) }, null, 2));
    console.log(`Copied ${tables.length} tables from ${SOURCE} to ${TARGET} and created ${ACCOUNTS.length} test accounts.`);
    console.log(`Credentials saved to ${path.relative(process.cwd(), out)}`);
    conn.end();
})().catch((e) => { console.error("Setup failed:", e.code || "", e.sqlMessage || e.message); conn.end(); process.exit(1); });
