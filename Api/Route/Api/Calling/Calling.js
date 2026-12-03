const { excuteQuery } = require("../../../Database/db");
const once = require("../../../Utils/once");

/**
 * Calling (Admin only): the company's calling service (Global Alliance) inside GBT Office.
 *   Settings   the service's name, its website / login address, and (if it has one) its click-to-call address with
 *              {number} where the phone number goes. Without one, calls go to the calling app on the computer (tel:).
 *   Numbers    the company's US numbers and who uses each one.
 *   Call log   each call started from here: who, which number, from which company number, when, and a note.
 */
const body = (req) => req.body?.data || req.body || {};
const ok = (reply, data, message = "OK") => reply.send({ error: "False", status: 1, message, data });
const fail = (reply, message, code = 200) => reply.code(code).send({ error: "True", status: 0, message });
const clean = (s, max) => String(s ?? "").replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, max);
const isAdmin = (u) => Number(u?.type) === 1;
const digits = (s) => String(s || "").replace(/[^\d+]/g, "").replace(/(?!^)\+/g, "");
const DEFAULTS = { name: "Global Alliance", web_url: "", dial_url: "", country_code: "1" };

const ensureTables = once(async () => {
    await excuteQuery(`CREATE TABLE IF NOT EXISTS calling_settings (id INT NOT NULL PRIMARY KEY, data TEXT NOT NULL) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS calling_numbers (
            id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
            number VARCHAR(30) NOT NULL,
            label VARCHAR(120) NULL,
            user_id INT NULL,
            date_created DATETIME DEFAULT CURRENT_TIMESTAMP,
            UNIQUE KEY uq_calling_number (number)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS calling_log (
            id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
            user_id INT NOT NULL,
            user_name VARCHAR(255) NULL,
            to_number VARCHAR(30) NOT NULL,
            to_name VARCHAR(255) NULL,
            from_number VARCHAR(30) NULL,
            note VARCHAR(500) NULL,
            date_created DATETIME DEFAULT CURRENT_TIMESTAMP,
            INDEX idx_calling_log (date_created)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
});
const getSettings = async () => {
    const [r] = await excuteQuery("SELECT data FROM calling_settings WHERE id = 1");
    try { return { ...DEFAULTS, ...(r ? JSON.parse(r.data) : {}) }; } catch { return { ...DEFAULTS }; }
};
const guard = (req, reply) => { if (!isAdmin(req.userdata)) { fail(reply, "Calling is for Admin only", 403); return false; } return true; };

/** Everything for the Calling page: settings, the company numbers (with who uses them), the latest calls, staff to pick. */
const GetCalling = async (req, reply) => {
    try {
        if (!guard(req, reply)) return;
        await ensureTables();
        const numbers = await excuteQuery(
            `SELECT n.id, n.number, n.label, n.user_id, COALESCE(NULLIF(u.name, ''), u.username) AS user_name
             FROM calling_numbers n LEFT JOIN user u ON u.id = n.user_id ORDER BY n.id`);
        const log = await excuteQuery("SELECT * FROM calling_log ORDER BY id DESC LIMIT 200");
        const staff = await excuteQuery("SELECT id, COALESCE(NULLIF(name, ''), username) AS name FROM user WHERE status = 1 AND type IN (1, 2, 3, 4) ORDER BY name");
        return ok(reply, { settings: await getSettings(), numbers: numbers || [], log: log || [], staff: staff || [] });
    } catch (e) {
        console.error("[Calling] get", e.message);
        return fail(reply, "Could not load calling");
    }
};

const SaveCallingSettings = async (req, reply) => {
    try {
        if (!guard(req, reply)) return;
        await ensureTables();
        const d = body(req);
        const s = await getSettings();
        s.name = clean(d.name ?? s.name, 60) || "Global Alliance";
        const web = clean(d.web_url ?? s.web_url, 500);
        if (web && !/^https:\/\/\S+$/i.test(web)) return fail(reply, "The website address must start with https://");
        const dial = clean(d.dial_url ?? s.dial_url, 500);
        if (dial && (!/^https:\/\/\S+$/i.test(dial) || !dial.includes("{number}"))) return fail(reply, "The click-to-call address must start with https:// and contain {number}");
        const cc = String(d.country_code ?? s.country_code).replace(/\D/g, "").slice(0, 4);
        Object.assign(s, { web_url: web, dial_url: dial, country_code: cc || "1" });
        await excuteQuery("INSERT INTO calling_settings (id, data) VALUES (1, ?) ON DUPLICATE KEY UPDATE data = VALUES(data)", [JSON.stringify(s)]);
        return ok(reply, s, "Calling settings saved");
    } catch (e) {
        console.error("[Calling] settings", e.message);
        return fail(reply, "Could not save the settings");
    }
};

/** Add or change a company number: { id?, number, label, user_id }. */
const SaveCallingNumber = async (req, reply) => {
    try {
        if (!guard(req, reply)) return;
        await ensureTables();
        const d = body(req);
        const number = digits(d.number);
        if (number.replace("+", "").length < 7) return fail(reply, "Write the full phone number");
        const label = clean(d.label, 120) || null;
        const userId = parseInt(d.user_id, 10) || null;
        if (d.id) await excuteQuery("UPDATE calling_numbers SET number = ?, label = ?, user_id = ? WHERE id = ?", [number, label, userId, parseInt(d.id, 10)]);
        else await excuteQuery("INSERT INTO calling_numbers (number, label, user_id) VALUES (?, ?, ?)", [number, label, userId]);
        return ok(reply, {}, d.id ? "Number saved" : "Number added");
    } catch (e) {
        return fail(reply, e.code === "ER_DUP_ENTRY" ? "This number is already in the list" : "Could not save the number");
    }
};
const DeleteCallingNumber = async (req, reply) => {
    try {
        if (!guard(req, reply)) return;
        await ensureTables();
        await excuteQuery("DELETE FROM calling_numbers WHERE id = ?", [parseInt(body(req).id, 10) || 0]);
        return ok(reply, {}, "Number removed");
    } catch { return fail(reply, "Could not remove the number"); }
};

/** Note a call started from GBT Office: { to_number, to_name, from_number, note }. */
const LogCall = async (req, reply) => {
    try {
        if (!guard(req, reply)) return;
        await ensureTables();
        const d = body(req);
        const to = digits(d.to_number);
        if (to.replace("+", "").length < 5) return fail(reply, "Write the number to call");
        const me = req.userdata;
        await excuteQuery("INSERT INTO calling_log (user_id, user_name, to_number, to_name, from_number, note) VALUES (?, ?, ?, ?, ?, ?)",
            [me.id, me.name || me.username || null, to, clean(d.to_name, 255) || null, digits(d.from_number) || null, clean(d.note, 500) || null]);
        return ok(reply, {}, "Call noted");
    } catch (e) {
        console.error("[Calling] log", e.message);
        return fail(reply, "Could not note the call");
    }
};

module.exports = { ensureTables, GetCalling, SaveCallingSettings, SaveCallingNumber, DeleteCallingNumber, LogCall };
