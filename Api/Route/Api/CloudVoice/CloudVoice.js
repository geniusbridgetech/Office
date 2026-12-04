const { excuteQuery } = require("../../../Database/db");
const tenant = require("../../../Database/tenant");
const { ensureAppAccess } = require("../User/AppAccess");

/**
 * GBT Cloud Voice inside GBT Office: the company phone (real calls from the browser).
 *   An Admin switches it on for a person (Users). That person then gets the Phone screen.
 *   The Phone screen asks here for a phone sign-in; this server asks the Cloud Voice server for one with a key
 *   that never leaves the two servers (Api/.env: CLOUD_VOICE_URL, CLOUD_VOICE_KEY), and hands the browser a
 *   short sign-in that works only on the Cloud Voice server.
 */
const body = (req) => req.body?.data || req.body || {};
const ok = (reply, data, message = "OK") => reply.send({ error: "False", status: 1, message, data });
const fail = (reply, message, code = 200) => reply.code(code).send({ error: "True", status: 0, message });
const STAFF = [1, 2, 3, 4]; // not candidates
const CALLING = 6;          // a phone-only login with one number of their own (CallingNumber.js)

const base = () => String(process.env.CLOUD_VOICE_URL || "").replace(/\/+$/, "");
const configured = () => !!base() && String(process.env.CLOUD_VOICE_KEY || "").length >= 32;
/** The Office account's name on the Cloud Voice side: "<workspace>-<user id>". */
const refOf = (userId) => `${tenant.current().id}-${userId}`;

/** One request to the Cloud Voice server. Resolves its `data`, or throws an Error with a plain message. */
const ask = async (path, data) => {
    let res;
    try {
        res = await fetch(`${base()}${path}`, {
            method: "POST",
            headers: { "Content-Type": "application/json", "office-key": process.env.CLOUD_VOICE_KEY },
            body: JSON.stringify({ data }),
            signal: AbortSignal.timeout(10000),
        });
    } catch {
        throw new Error("The Cloud Voice server could not be reached. Please try again in a moment.");
    }
    const json = await res.json().catch(() => null);
    if (!json || json.error !== "False") throw new Error(res.status === 401 || res.status === 503 ? "The Cloud Voice link is not set up correctly. Ask your Admin." : (json?.message || "Cloud Voice could not open the phone"));
    return json.data || {};
};

/** POST /setCloudVoice { user_id, on } — Admin only: give or take away the company phone for one person. */
const SetCloudVoice = async (req, reply) => {
    try {
        if (Number(req.userdata?.type) !== 1) return fail(reply, "Only an Admin can change this", 403);
        await ensureAppAccess();
        const d = body(req);
        const userId = parseInt(d.user_id, 10);
        const [u] = await excuteQuery("SELECT id, type FROM user WHERE id = ? AND (status != 2 OR status IS NULL) LIMIT 1", [userId]);
        if (!u) return fail(reply, "Person not found");
        if (!STAFF.includes(Number(u.type))) return fail(reply, "Cloud Voice is for staff, not candidates");
        const on = d.on === true || d.on === 1 || d.on === "1";
        await excuteQuery("UPDATE user SET cloud_voice = ? WHERE id = ?", [on ? 1 : 0, userId]);
        // Switched off: their phone sign-in stops now, not when it would have run out
        if (!on && configured()) await ask("/office/revoke", { ref: refOf(userId) }).catch((e) => console.error("SetCloudVoice revoke:", e.message));
        // tell that person's open apps straight away, so Phone shows / hides without signing out
        try { if (global.io) global.io.to(tenant.room(`user_id_${userId}`)).emit("app_access_changed", { cloud_voice: on }); } catch { /* live update is best-effort */ }
        return ok(reply, { user_id: userId, cloud_voice: on }, on ? "Cloud Voice is on for this person" : "Cloud Voice is off for this person");
    } catch (e) {
        console.error("SetCloudVoice:", e);
        return fail(reply, "Could not save", 500);
    }
};

/** POST /getCloudVoiceSession — the Phone screen asks for my phone sign-in. → { api_url, entry_key, id, token } */
const GetCloudVoiceSession = async (req, reply) => {
    try {
        await ensureAppAccess();
        const me = req.userdata || {};
        const [u] = await excuteQuery("SELECT id, name, username, email, type, cloud_voice, calling_number FROM user WHERE id = ? LIMIT 1", [me.id]);
        const calling = Number(u?.type) === CALLING;
        if (calling && !u.calling_number) return fail(reply, "No phone number is given to you yet. Ask your Admin.");
        if (!u || (!calling && (Number(u.cloud_voice) !== 1 || !STAFF.includes(Number(u.type))))) return fail(reply, "Cloud Voice is not switched on for you. Ask your Admin.");
        if (!configured()) return fail(reply, "Cloud Voice is not set up on this server yet. Ask your Admin.");
        // `number`: a Calling user's own line (calls only from it, sees only its calls); everyone else has none
        const s = await ask("/office/session", { ref: refOf(u.id), name: u.name || u.username, email: u.email || "", role: u.type, number: calling ? u.calling_number : "" });
        // The browser talks to the Cloud Voice server itself from here on (sound never passes through Office)
        return ok(reply, { api_url: String(process.env.CLOUD_VOICE_PUBLIC_URL || base()).replace(/\/+$/, ""), entry_key: s.entry_key, id: s.id, token: s.token });
    } catch (e) {
        console.error("GetCloudVoiceSession:", e.message);
        return fail(reply, e.message || "Could not open the phone");
    }
};

module.exports = { SetCloudVoice, GetCloudVoiceSession, ask, refOf, configured };
