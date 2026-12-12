/**
 * Shared helpers for the starter business modules (Hotel, Restaurant, ERP).
 * A module answers only in a workspace that was created for it (workspaces.categories), and only to staff
 * (Admin, HR, Managers and staff); deleting records is for Admins and Managers.
 */
const ok = (reply, data, message = "OK") => reply.status(200).send({ error: "False", status: 1, message, data });
const bad = (reply, message) => reply.status(200).send({ error: "True", status: 0, message });
const body = (req) => req.body?.data || req.body || {};
const clean = (v, max) => String(v ?? "").replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, max);
const num = (v, min = 0, max = 1e9) => { const n = Number(v); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : min; };
const int = (v) => parseInt(v, 10) || 0;
const day = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || "")) ? String(v) : null);

/** Checks the person and the workspace; returns the person ({ id, type, canDelete }) or sends the refusal and returns null. */
const gate = (category) => (req, reply) => {
    const u = req.userdata || {};
    const type = int(u.type);
    const cats = req.workspace?.categories || [];
    if (!cats.includes(category)) { bad(reply, "This workspace is not set up for this module."); return null; }
    if (![1, 2, 3, 4].includes(type)) { bad(reply, "Only the team can use this."); return null; }
    return { id: int(u.id), type, canDelete: type === 1 || type === 3 };
};

/** Wraps a handler: gate first, then the work; any error becomes a friendly message. */
const handler = (category, label, fn) => async (req, reply) => {
    const me = gate(category)(req, reply);
    if (!me) return reply;
    try { return await fn(req, reply, me, body(req)); } catch (e) {
        console.error(`[${category}] ${label}:`, e);
        return bad(reply, "Something went wrong. Please try again.");
    }
};

module.exports = { ok, bad, clean, num, int, day, handler };
