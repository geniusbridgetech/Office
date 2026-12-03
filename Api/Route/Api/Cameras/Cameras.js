/**
 * Office cameras (CCTV) — Admin only.
 *
 * Each workspace adds its own cameras (CP Plus / Dahua recorders, or any RTSP address). Cameras live in the
 * workspace's own database, so one workspace never sees another's. Camera passwords are encrypted on the server
 * and never sent back to the app.
 *
 * Video goes through go2rtc running next to this API (see docs/CAMERAS.md):
 *   - this API tells go2rtc which RTSP address belongs to which stream (stream names carry the workspace id),
 *   - the app plays a camera with WebRTC: it sends its offer here, we pass it to go2rtc and return the answer,
 *   - snapshots (thumbnails, "Test") come through here too.
 * go2rtc's own API listens on 127.0.0.1 only, so nobody reaches it without going through these Admin checks.
 *
 * Tables (per workspace):
 *   office_cameras   one row per camera: name, kind (CPPLUS | RTSP), address parts, sealed password / URL, order
 */
const crypto = require("crypto");
const { excuteQuery } = require("../../../Database/db");
const tenant = require("../../../Database/tenant");
const once = require("../../../Utils/once");

const GO2RTC = (process.env.GO2RTC_URL || "http://127.0.0.1:1984").replace(/\/+$/, "");
const MAX_CAMERAS = 32;
const KINDS = ["CPPLUS", "RTSP"];

const body = (req) => req.body?.data || req.body || {};
const ok = (reply, data, message = "OK") => reply.send({ error: "False", status: 1, message, data });
const fail = (reply, message, code = 200) => reply.code(code).send({ error: "True", status: 0, message });
const isAdmin = (u) => Number(u?.type) === 1;
const clip = (v, n) => String(v ?? "").trim().slice(0, n);

const ensureTables = once(async () => {
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS office_cameras (
            id INT AUTO_INCREMENT PRIMARY KEY,
            name VARCHAR(80) NOT NULL,
            kind VARCHAR(10) NOT NULL DEFAULT 'CPPLUS',
            host VARCHAR(255) NULL,
            port INT NULL,
            username VARCHAR(120) NULL,
            secret TEXT NULL,
            channel INT NULL,
            enabled TINYINT(1) NOT NULL DEFAULT 1,
            sort_order INT NOT NULL DEFAULT 0,
            created_by VARCHAR(255) NULL,
            date_created DATETIME DEFAULT CURRENT_TIMESTAMP,
            date_updated DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
});

// ---------- passwords / RTSP addresses: encrypted at rest with a key made from the server secret ----------
const key = () => crypto.createHash("sha256").update(`gbt-cameras:${process.env.JWT_KEY || ""}`).digest();
const seal = (plain) => {
    if (!plain) return null;
    const iv = crypto.randomBytes(12);
    const c = crypto.createCipheriv("aes-256-gcm", key(), iv);
    const data = Buffer.concat([c.update(String(plain), "utf8"), c.final()]);
    return `v1:${iv.toString("base64")}:${c.getAuthTag().toString("base64")}:${data.toString("base64")}`;
};
const unseal = (stored) => {
    try {
        const [v, iv, tag, data] = String(stored || "").split(":");
        if (v !== "v1") return "";
        const d = crypto.createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64"));
        d.setAuthTag(Buffer.from(tag, "base64"));
        return Buffer.concat([d.update(Buffer.from(data, "base64")), d.final()]).toString("utf8");
    } catch { return ""; }
};

// ---------- addresses ----------
const HOST_RE = /^[A-Za-z0-9.-]{1,253}$|^\[[0-9A-Fa-f:]+\]$/;
const validHost = (h) => HOST_RE.test(h || "");
const validRtsp = (u) => {
    try { const x = new URL(u); return ["rtsp:", "rtsps:"].includes(x.protocol) && !!x.hostname; } catch { return false; }
};
/** Hide the password in an RTSP address shown to the Admin. */
const maskRtsp = (u) => { try { const x = new URL(u); if (x.password) x.password = "****"; return x.toString(); } catch { return ""; } };

/** RTSP address of a camera; quality "sub" (light, for the grid) or "main" (full quality). */
function rtspOf(row, quality) {
    if (row.kind === "RTSP") return unseal(row.secret);
    const user = encodeURIComponent(row.username || "");
    const pass = encodeURIComponent(unseal(row.secret) || "");
    const auth = user ? `${user}${pass ? `:${pass}` : ""}@` : "";
    const sub = quality === "main" ? 0 : 1;
    return `rtsp://${auth}${row.host}:${row.port || 554}/cam/realmonitor?channel=${row.channel || 1}&subtype=${sub}`;
}

/** go2rtc stream name: workspace + camera + quality, so workspaces never share a stream. */
const streamName = (row, quality) => `gbt_w${tenant.current().id}_c${row.id}_${quality === "main" ? "main" : "sub"}`;

// ---------- go2rtc ----------
const go = (path, opts = {}, ms = 8000) => fetch(`${GO2RTC}${path}`, { ...opts, signal: AbortSignal.timeout(ms) });

/** Make sure go2rtc knows this stream (cheap; repeated after go2rtc restarts). */
const registered = new Map(); // stream name -> { url, at }
async function ensureStream(row, quality) {
    const name = streamName(row, quality);
    const url = rtspOf(row, quality);
    if (!url) throw new Error("This camera's password could not be read. Edit the camera and type it again.");
    const hit = registered.get(name);
    if (hit && hit.url === url && Date.now() - hit.at < 5 * 60000) return name;
    const r = await go(`/api/streams?name=${encodeURIComponent(name)}&src=${encodeURIComponent(url)}`, { method: "PUT" });
    if (!r.ok) throw new Error(`The video server answered ${r.status}`);
    registered.set(name, { url, at: Date.now() });
    return name;
}
async function dropStreams(row) {
    for (const q of ["sub", "main"]) {
        const name = streamName(row, q);
        registered.delete(name);
        await go(`/api/streams?src=${encodeURIComponent(name)}`, { method: "DELETE" }).catch(() => { });
    }
}
const videoServerDown = (e) => /fetch failed|ECONNREFUSED|timeout|aborted/i.test(String(e?.message || e?.cause?.code || e));
const VIDEO_DOWN = "The video server (go2rtc) is not running on the CRM server. See docs/CAMERAS.md to set it up.";

// ---------- rows ----------
const getRow = async (id) => (await excuteQuery("SELECT * FROM office_cameras WHERE id = ?", [parseInt(id, 10) || 0]))?.[0] || null;
const publicRow = (r) => ({
    id: r.id, name: r.name, kind: r.kind, enabled: !!r.enabled, sort_order: r.sort_order,
    host: r.kind === "CPPLUS" ? r.host : null, port: r.kind === "CPPLUS" ? r.port : null,
    username: r.kind === "CPPLUS" ? r.username : null, channel: r.kind === "CPPLUS" ? r.channel : null,
    has_password: r.kind === "CPPLUS" ? !!r.secret : null,
    rtsp: r.kind === "RTSP" ? maskRtsp(unseal(r.secret)) : null,
});

/** Admin gate for every endpoint. */
const guard = async (req, reply) => {
    if (!isAdmin(req.userdata)) { fail(reply, "Only an Admin can see the office cameras.", 403); return false; }
    await ensureTables();
    return true;
};

// ---------- endpoints ----------
const GetCameras = async (req, reply) => {
    try {
        if (!(await guard(req, reply))) return;
        const rows = await excuteQuery("SELECT * FROM office_cameras ORDER BY sort_order, id");
        return ok(reply, { cameras: rows.map(publicRow), max: MAX_CAMERAS });
    } catch (e) {
        console.error("GetCameras:", e.message);
        return fail(reply, "Could not load the cameras.", 500);
    }
};

/** Add or change a camera: { id?, name, kind, host, port, username, password, channel, rtsp, enabled }. */
const SaveCamera = async (req, reply) => {
    try {
        if (!(await guard(req, reply))) return;
        const d = body(req);
        const id = parseInt(d.id, 10) || 0;
        const prev = id ? await getRow(id) : null;
        if (id && !prev) return fail(reply, "This camera was not found");
        if (!id) {
            const n = Number((await excuteQuery("SELECT COUNT(*) n FROM office_cameras"))?.[0]?.n || 0);
            if (n >= MAX_CAMERAS) return fail(reply, `You can add up to ${MAX_CAMERAS} cameras.`);
        }
        const name = clip(d.name, 80);
        if (!name) return fail(reply, "Type a name for the camera, for example Reception");
        const kind = KINDS.includes(String(d.kind).toUpperCase()) ? String(d.kind).toUpperCase() : "CPPLUS";
        const enabled = d.enabled === undefined ? 1 : (d.enabled ? 1 : 0);
        let host = null, port = null, username = null, channel = null, secret = prev?.kind === kind ? prev.secret : null;

        if (kind === "CPPLUS") {
            host = clip(d.host, 255);
            if (!validHost(host)) return fail(reply, "Type the recorder's IP address, for example 192.168.1.108");
            port = parseInt(d.port, 10) || 554;
            if (port < 1 || port > 65535) return fail(reply, "The RTSP port is a number from 1 to 65535 (usually 554)");
            channel = parseInt(d.channel, 10) || 1;
            if (channel < 1 || channel > 256) return fail(reply, "The channel is the camera number on the recorder (1, 2, 3 …)");
            username = clip(d.username, 120) || null;
            if (d.password) secret = seal(String(d.password).slice(0, 200));
            if (!secret && !prev) return fail(reply, "Type the recorder's password");
        } else {
            const url = String(d.rtsp || "").trim();
            if (url && !url.includes("****")) {
                if (!validRtsp(url) || url.length > 1000) return fail(reply, "Type a full RTSP address, starting with rtsp://");
                secret = seal(url);
            }
            if (!secret) return fail(reply, "Type the camera's RTSP address");
        }

        const by = req.userdata?.name || req.userdata?.username || null;
        let row;
        if (prev) {
            await dropStreams(prev); // the address may have changed
            await excuteQuery("UPDATE office_cameras SET name = ?, kind = ?, host = ?, port = ?, username = ?, secret = ?, channel = ?, enabled = ? WHERE id = ?",
                [name, kind, host, port, username, secret, channel, enabled, prev.id]);
            row = await getRow(prev.id);
        } else {
            const order = Number((await excuteQuery("SELECT COALESCE(MAX(sort_order), 0) + 1 n FROM office_cameras"))?.[0]?.n || 1);
            const r = await excuteQuery("INSERT INTO office_cameras (name, kind, host, port, username, secret, channel, enabled, sort_order, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                [name, kind, host, port, username, secret, channel, enabled, order, by]);
            row = await getRow(r.insertId);
        }
        return ok(reply, publicRow(row), prev ? "Camera saved" : "Camera added");
    } catch (e) {
        console.error("SaveCamera:", e.message);
        return fail(reply, "Could not save the camera.", 500);
    }
};

const DeleteCamera = async (req, reply) => {
    try {
        if (!(await guard(req, reply))) return;
        const row = await getRow(body(req).id);
        if (!row) return fail(reply, "This camera was not found");
        await dropStreams(row);
        await excuteQuery("DELETE FROM office_cameras WHERE id = ?", [row.id]);
        return ok(reply, { id: row.id }, "Camera removed");
    } catch (e) {
        console.error("DeleteCamera:", e.message);
        return fail(reply, "Could not remove the camera.", 500);
    }
};

/** New order: { ids: [3, 1, 2 …] }. */
const OrderCameras = async (req, reply) => {
    try {
        if (!(await guard(req, reply))) return;
        const ids = (Array.isArray(body(req).ids) ? body(req).ids : []).map((x) => parseInt(x, 10)).filter(Boolean).slice(0, MAX_CAMERAS);
        for (let i = 0; i < ids.length; i++) await excuteQuery("UPDATE office_cameras SET sort_order = ? WHERE id = ?", [i + 1, ids[i]]);
        return ok(reply, { ids });
    } catch { return fail(reply, "Could not change the order.", 500); }
};

/** WebRTC: { id, quality: 'sub' | 'main', sdp } → { sdp } (the answer). */
const CameraWebrtc = async (req, reply) => {
    try {
        if (!(await guard(req, reply))) return;
        const d = body(req);
        const row = await getRow(d.id);
        if (!row || !row.enabled) return fail(reply, "This camera is off or was removed");
        const sdp = String(d.sdp || "");
        if (!sdp.startsWith("v=0") || sdp.length > 20000) return fail(reply, "The video request was not valid");
        const name = await ensureStream(row, d.quality === "main" ? "main" : "sub");
        const r = await go(`/api/webrtc?src=${encodeURIComponent(name)}`, { method: "POST", headers: { "Content-Type": "application/sdp" }, body: sdp }, 15000);
        const answer = await r.text();
        if (!r.ok || !answer.startsWith("v=0")) return fail(reply, `The camera did not answer (${r.status}). Check the address and that the recorder is on.`);
        return ok(reply, { sdp: answer });
    } catch (e) {
        if (videoServerDown(e)) return fail(reply, VIDEO_DOWN);
        return fail(reply, e.message || "Could not open the camera.");
    }
};

/** A still picture: { id, quality } → image/jpeg. Used for thumbnails, "Test" and when live video cannot start. */
const CameraSnapshot = async (req, reply) => {
    try {
        if (!(await guard(req, reply))) return;
        const d = body(req);
        const row = await getRow(d.id);
        if (!row) return fail(reply, "This camera was not found", 404);
        const name = await ensureStream(row, d.quality === "main" ? "main" : "sub");
        const r = await go(`/api/frame.jpeg?src=${encodeURIComponent(name)}`, {}, 15000);
        if (!r.ok) return fail(reply, "No picture from this camera. Check the address, user name, password and channel.", 502);
        const buf = Buffer.from(await r.arrayBuffer());
        if (!buf.length) return fail(reply, "No picture from this camera yet", 502);
        return reply.header("Content-Type", "image/jpeg").header("Cache-Control", "private, no-store").send(buf);
    } catch (e) {
        if (videoServerDown(e)) return fail(reply, VIDEO_DOWN, 503);
        return fail(reply, e.message || "Could not get a picture.", 502);
    }
};

/** Is the video server reachable? (shown on the Cameras screen) */
const CameraServerStatus = async (req, reply) => {
    if (!(await guard(req, reply))) return;
    try {
        const r = await go("/api", {}, 3000);
        return ok(reply, { running: r.ok });
    } catch { return ok(reply, { running: false, message: VIDEO_DOWN }); }
};

module.exports = { GetCameras, SaveCamera, DeleteCamera, OrderCameras, CameraWebrtc, CameraSnapshot, CameraServerStatus, rtspOf, ensureTables };
