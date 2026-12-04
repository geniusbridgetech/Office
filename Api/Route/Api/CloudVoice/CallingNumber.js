const { excuteQuery } = require("../../../Database/db");
const { ensureAppAccess } = require("../User/AppAccess");
const { ask, refOf, configured } = require("./CloudVoice");

/**
 * Calling users (user type 6): a phone-only login with exactly one company number of their own.
 *   The number is one of the Cloud Voice company numbers. One number belongs to one Calling user
 *   (user.calling_number is UNIQUE, and the checks below say who has it).
 *   Cloud Voice is told straight away, so that number stops ringing and calling for everyone else
 *   (Cloud Voice: Route/Office /office/assign).
 */
const CALLING = 6;
const body = (req) => req.body?.data || req.body || {};

/** "(732) 517-6440", "7325176440", "+1 732 517 6440" → "+17325176440"; "" when it can't be a number. */
const cleanNumber = (raw) => {
    const s = String(raw || "").trim();
    const d = s.replace(/\D/g, "");
    if (!s.startsWith("+") && d.length === 10) return `+1${d}`;
    return /^[1-9]\d{7,14}$/.test(d) ? `+${d}` : "";
};

/** The company numbers from Cloud Voice: [{ number, label }], or null when Cloud Voice can't be asked. */
const companyNumbers = async () => {
    if (!configured()) return null;
    try { return (await ask("/office/numbers", {})).numbers || []; } catch { return null; }
};

/**
 * Checks a number for a Calling user (before it is saved). Resolves the clean number, or throws an Error with a
 * message for the Admin. `userId` is the person getting it (null while creating them).
 */
const checkNumber = async (raw, userId) => {
    await ensureAppAccess();
    const number = cleanNumber(raw);
    if (!number) throw new Error("Choose the phone number this Calling user calls from.");
    const [taken] = await excuteQuery(
        "SELECT id, name, username FROM user WHERE calling_number = ? AND id != ? AND (status != 2 OR status IS NULL) LIMIT 1",
        [number, userId || 0]);
    if (taken) throw new Error(`This number is already given to ${taken.name || `@${taken.username}`}. One number can belong to only one Calling user.`);
    const list = await companyNumbers();
    if (list && !list.some((n) => n.number === number)) throw new Error("This number is not one of the company numbers in Cloud Voice.");
    return number;
};

/** Tells Cloud Voice who has the number now (best-effort: the person's next phone sign-in sets it too). */
const tellCloudVoice = async (userId) => {
    if (!configured()) return;
    try {
        const [u] = await excuteQuery("SELECT id, name, username, email, type, calling_number FROM user WHERE id = ? LIMIT 1", [userId]);
        if (!u) return;
        await ask("/office/assign", { ref: refOf(u.id), name: u.name || u.username, email: u.email || "", role: u.type, number: Number(u.type) === CALLING ? (u.calling_number || "") : "" });
    } catch (e) {
        console.error("CallingNumber tell Cloud Voice:", e.message);
    }
};

/** A deleted Calling user gives their number back, so it can be given to someone else. */
const releaseNumber = async (userId) => {
    await ensureAppAccess();
    const r = await excuteQuery("UPDATE user SET calling_number = NULL WHERE id = ? AND calling_number IS NOT NULL", [userId]);
    if (r.affectedRows) await tellCloudVoice(userId);
};

/** POST /getCallingNumbers — Admin: the company numbers for the "Assigned number" list, with who has each. */
const GetCallingNumbers = async (req, reply) => {
    try {
        if (Number(req.userdata?.type) !== 1) return reply.code(403).send({ error: "True", message: "Only an Admin can see this" });
        await ensureAppAccess();
        const list = await companyNumbers();
        const holders = await excuteQuery(
            "SELECT id, name, username, calling_number FROM user WHERE calling_number IS NOT NULL AND (status != 2 OR status IS NULL)");
        const byNumber = Object.fromEntries(holders.map((h) => [h.calling_number, { user_id: h.id, name: h.name || h.username }]));
        return reply.send({
            error: "False",
            data: {
                ready: list !== null,
                numbers: (list || []).map((n) => ({ number: n.number, label: n.label || "", taken_by: byNumber[n.number] || null })),
            },
        });
    } catch (e) {
        console.error("GetCallingNumbers:", e);
        return reply.code(500).send({ error: "True", message: "Could not load the company numbers" });
    }
};

module.exports = { CALLING, cleanNumber, checkNumber, tellCloudVoice, releaseNumber, GetCallingNumbers, body };
