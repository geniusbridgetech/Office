const { excuteQuery } = require("../../../Database/db");
const once = require("../../../Utils/once");
const { hashPassword } = require("../../../Utils/Security");
const bcrypt = require("bcryptjs");
const tenant = require("../../../Database/tenant");
const CompanyTime = require("../../../Utils/CompanyTime");

/**
 * Desktop app close password. When an Admin sets one, recruiters (type 4) and HR (type 2) can only close the desktop app by
 * typing it; without it they can only minimise. Admin and Managers close freely. Stored as a hash.
 */
const body = (req) => req.body?.data || req.body || {};
const ok = (reply, data, message = "OK") => reply.send({ error: "False", status: 1, message, data });
const fail = (reply, message, code = 200) => reply.code(code).send({ error: "True", status: 0, message });
const canManage = (u) => Number(u?.type) === 1;
const needsPassword = (u) => [2, 4].includes(Number(u?.type));

const ensureTables = once(async () => {
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS office_settings (
            k VARCHAR(60) NOT NULL PRIMARY KEY,
            v TEXT NULL,
            updated_by VARCHAR(255) NULL,
            date_updated DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
});
const getHash = async () => (await excuteQuery("SELECT v, updated_by, date_updated FROM office_settings WHERE k = 'app_close_password'"))?.[0] || null;

/** Wrong guesses: 5 per person per 10 minutes. */
const tries = new Map();
const tooMany = (key) => {
    const now = Date.now();
    const list = (tries.get(key) || []).filter((t) => now - t < 10 * 60000);
    tries.set(key, list);
    return list.length >= 5;
};
const noteWrong = (key) => tries.set(key, [...(tries.get(key) || []), Date.now()]);

/** Is a close password needed for me, and may I change it? */
const GetAppLock = async (req, reply) => {
    try {
        await ensureTables();
        const h = await getHash();
        const me = req.userdata || {};
        return ok(reply, {
            enabled: !!h?.v, required: !!h?.v && needsPassword(me), can_manage: canManage(me),
            set_by: canManage(me) ? (h?.updated_by || "") : undefined, set_at: canManage(me) ? (h?.date_updated || null) : undefined,
        });
    } catch (e) {
        console.error("[AppLock] get", e.message);
        return fail(reply, "Could not load the setting");
    }
};

/** Admin: set a new close password ({ password }, 4+ characters) or turn it off ({ off: true }). */
const SetAppClosePassword = async (req, reply) => {
    try {
        if (!canManage(req.userdata)) return fail(reply, "Only an Admin can change the close password.", 403);
        await ensureTables();
        const d = body(req);
        const who = req.userdata.name || req.userdata.username || null;
        if (d.off === true) {
            await excuteQuery("DELETE FROM office_settings WHERE k = 'app_close_password'");
            return ok(reply, { enabled: false }, "Close password turned off. Recruiters can close the app freely.");
        }
        const pw = String(d.password || "");
        if (pw.length < 4 || pw.length > 100) return fail(reply, "Use 4 to 100 characters");
        await excuteQuery(
            "INSERT INTO office_settings (k, v, updated_by) VALUES ('app_close_password', ?, ?) ON DUPLICATE KEY UPDATE v = VALUES(v), updated_by = VALUES(updated_by)",
            [await hashPassword(pw), who]);
        return ok(reply, { enabled: true }, "Close password saved. Recruiters need it to close the desktop app.");
    } catch (e) {
        console.error("[AppLock] set", e.message);
        return fail(reply, "Could not save the close password");
    }
};

/** Check the close password typed in the desktop app. */
const VerifyAppClosePassword = async (req, reply) => {
    try {
        await ensureTables();
        const me = req.userdata || {};
        const key = `${parseInt(tenant.current().id, 10) || 1}:${me.id}`;
        if (tooMany(key)) return fail(reply, "Too many wrong tries. Wait 10 minutes, or ask an Admin.");
        const h = await getHash();
        if (!h?.v) return ok(reply, { ok: true }, "No close password is set");
        const good = await bcrypt.compare(String(body(req).password || ""), h.v);
        if (!good) { noteWrong(key); return fail(reply, "Wrong close password"); }
        tries.delete(key);
        return ok(reply, { ok: true }, "OK");
    } catch (e) {
        console.error("[AppLock] verify", e.message);
        return fail(reply, "Could not check the password");
    }
};

/** Company time zone: everyone can read it; only an Admin changes it. */
const GetCompanyTimeZone = async (req, reply) => {
    try {
        return ok(reply, { time_zone: await CompanyTime.companyTz(), default_time_zone: CompanyTime.DEFAULT_TZ, can_manage: canManage(req.userdata) });
    } catch { return ok(reply, { time_zone: CompanyTime.DEFAULT_TZ, default_time_zone: CompanyTime.DEFAULT_TZ, can_manage: false }); }
};

const SetCompanyTimeZone = async (req, reply) => {
    try {
        if (!canManage(req.userdata)) return fail(reply, "Only an Admin can change the company time zone.", 403);
        const tz = String(body(req).time_zone || "").trim();
        if (!CompanyTime.isValidTz(tz)) return fail(reply, "Pick a time zone from the list");
        await CompanyTime.setCompanyTz(tz, req.userdata?.name || req.userdata?.username || String(req.userdata?.id || ""));
        return ok(reply, { time_zone: tz }, "Company time zone saved");
    } catch { return fail(reply, "Could not save the time zone. Try again.", 500); }
};

module.exports = { GetCompanyTimeZone, SetCompanyTimeZone, GetAppLock, SetAppClosePassword, VerifyAppClosePassword };
