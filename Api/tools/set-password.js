/**
 * Set (or reset) a user's password from the terminal — for when a login has no password or phone number,
 * so "Forgot password" can't be used. The password is typed at a hidden prompt and stored as a bcrypt hash.
 *
 *   node tools/set-password.js GENIUSBRIDGETECH
 *
 * Works for any workspace: the username is looked up in the main database and in the workspace directory.
 */
const readline = require("readline");
const mysql = require("mysql");
const config = require("../Database/constant.json");
const { hashPassword } = require("../Utils/Security");

const username = String(process.argv[2] || "").trim();
if (!username) {
    console.error("Usage: node tools/set-password.js <USERNAME>");
    process.exit(1);
}
const MAIN = process.env.DB_DATABASE || config.DB_DATABASE;
const conn = mysql.createConnection({
    host: process.env.DB_HOST || config.DB_HOST, port: process.env.DB_PORT || config.DB_PORT,
    user: process.env.DB_USER || config.DB_USER, password: process.env.DB_PASS !== undefined ? process.env.DB_PASS : config.DB_PASS,
});
const q = (sql, p = []) => new Promise((res, rej) => conn.query(sql, p, (e, r) => (e ? rej(e) : res(r))));
const id = (n) => "`" + String(n).replace(/`/g, "``") + "`";

/** Prompt without echoing what is typed. */
const askHidden = (label) => new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = (s) => { if (s.includes(label)) rl.output.write(s); };
    rl.question(label, (v) => { rl.close(); process.stdout.write("\n"); resolve(v); });
});

(async () => {
    // Which database holds this user?
    let db = MAIN;
    let userId = null;
    const [m] = await q(`SELECT id FROM ${id(MAIN)}.user WHERE username = ? LIMIT 1`, [username]);
    if (m) userId = m.id;
    else {
        const [a] = await q(
            `SELECT wa.user_id, w.db_name FROM ${id(MAIN)}.workspace_accounts wa JOIN ${id(MAIN)}.workspaces w ON w.id = wa.workspace_id WHERE wa.username = ? LIMIT 1`,
            [username]
        );
        if (!a || !a.db_name) throw new Error(`No account named ${username}`);
        db = a.db_name;
        userId = a.user_id;
        const [u] = await q(`SELECT id FROM ${id(db)}.user WHERE id = ? LIMIT 1`, [userId]);
        if (!u) throw new Error(`${username} is listed but missing from ${db}`);
    }

    const p1 = await askHidden(`New password for ${username}: `);
    if (String(p1).length < 8) throw new Error("Use at least 8 characters.");
    const p2 = await askHidden("Type it again: ");
    if (p1 !== p2) throw new Error("The two passwords don't match.");

    await q(`UPDATE ${id(db)}.user SET password = ?, status = 1 WHERE id = ?`, [await hashPassword(p1), userId]);
    console.log(`Password set for ${username}. They can sign in now.`);
})()
    .catch((e) => { console.error(e.message); process.exitCode = 1; })
    .finally(() => conn.end());
