const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const { excuteQuery } = require("../../../Database/db");
const tenant = require("../../../Database/tenant");
const E2E = require("./E2E");

/**
 * What a chat notification on a phone shows, and what it can do:
 *  - the message itself (an encrypted chat is opened on the server for this, with the key safe; see E2E.openOnServer)
 *  - the picture, when a picture was sent (a link that works for 2 days, signed by this server)
 *  - Reply: a link signed for this person and this chat, so the phone can send a reply without opening the app
 */
// The address phones use to reach this API (the notification's picture and Reply go here)
const publicApi = () => String(process.env.PUBLIC_API_URL || "https://office.geniusbridgetech.com:2100").replace(/\/+$/, "");
const UPLOADS = path.join(__dirname, "..", "..", "..", "public", "chat_uploads");

const b64u = (b) => Buffer.from(b).toString("base64url");
const sign = (label, obj) => {
    const body = b64u(JSON.stringify(obj));
    return `${body}.${b64u(crypto.createHmac("sha256", E2E.serverSecret(label)).update(body).digest()).slice(0, 32)}`;
};
const read = (label, token) => {
    const [body, mac] = String(token || "").split(".");
    if (!body || !mac) return null;
    const good = b64u(crypto.createHmac("sha256", E2E.serverSecret(label)).update(body).digest()).slice(0, 32);
    if (mac.length !== good.length || !crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(good))) return null;
    try {
        const o = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
        return o && Number(o.e) > Date.now() / 1000 ? o : null;
    } catch (e) { return null; }
};

const IMAGE_EXT = /\.(jpe?g|png|gif|webp|heic)$/i;
const MIME = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", gif: "image/gif", webp: "image/webp", heic: "image/heic" };

/**
 * The notification of one message: { body, image } — body is the text a person reads (not "New message"),
 * image a link to the picture (or ""). `fallback` is the old preview, used when the message cannot be read.
 */
const contentFor = async (convId, messageId, fallback) => {
    const m = (await excuteQuery(
        "SELECT id, message, message_type, attachment_url, attachment_name FROM chat_messages WHERE id = ? AND conversation_id = ? LIMIT 1",
        [messageId, convId]).catch(() => []))[0];
    if (!m) return { body: fallback, image: "" };
    let text = String(m.message || "");
    if (E2E.isSealed(text)) text = (await E2E.openOnServer(convId, text)) ?? "";
    let name = String(m.attachment_name || "");
    if (E2E.isSealed(name)) name = (await E2E.openOnServer(convId, name)) ?? "";
    const caption = text.trim().slice(0, 250);
    const url = String(m.attachment_url || "");
    let image = "";
    if (m.message_type === "image" && url) {
        if (/\.enc$/.test(url)) {
            // a locked picture: the link opens it on the server, only for this message, for 2 days
            if (IMAGE_EXT.test(name)) image = `${publicApi()}/pushImage/${sign("push-image", { w: tenant.current().id, m: m.id, e: Math.floor(Date.now() / 1000) + 2 * 86400 })}`;
        } else if (IMAGE_EXT.test(url)) image = `${publicApi()}${url}`;
    }
    const gif = /\.gif$/i.test(name || url);
    let body;
    switch (m.message_type) {
        case "image": body = `${gif ? "GIF" : "📷 Photo"}${caption ? ` · ${caption}` : ""}`; break;
        case "video": body = `🎥 Video${caption ? ` · ${caption}` : ""}`; break;
        case "audio": body = "🎤 Voice message"; break;
        case "file": body = `📄 ${name || "File"}${caption ? ` · ${caption}` : ""}`; break;
        case "location": body = "📍 Location"; break;
        case "live_location": body = "📍 Live location"; break;
        case "text": case "broadcast": body = caption ? text.slice(0, 1000) : fallback; break;
        default: body = fallback;
    }
    if (!body || body === "Message") body = fallback;
    return { body, image };
};

/** A Reply link for this person in this chat (lasts 7 days). */
const replyToken = (userId, convId) => sign("push-reply", { w: tenant.current().id, u: Number(userId), c: Number(convId), e: Math.floor(Date.now() / 1000) + 7 * 86400 });
const replyUrl = () => `${publicApi()}/pushReply`;

/** A Decline link for one call notification (lasts 10 minutes). */
const callToken = (userId, callId) => sign("push-call", { w: tenant.current().id, u: Number(userId), k: String(callId), e: Math.floor(Date.now() / 1000) + 600 });
const callDeclineUrl = () => `${publicApi()}/pushCallDecline`;

const inWorkspace = async (wsId, fn) => {
    const ws = await require("../../../Database/workspaces").byId(wsId || tenant.MAIN_ID).catch(() => null);
    if (!ws || ws.status !== 1) return null;
    return tenant.run(ws, fn);
};

/** GET /pushImage/:t — the picture of a notification (a locked picture is opened here). */
const PushImage = async (req, reply) => {
    const t = read("push-image", req.params.t);
    if (!t) return reply.code(404).send("Not found");
    const out = await inWorkspace(t.w, async () => {
        const m = (await excuteQuery("SELECT conversation_id, attachment_url, attachment_name FROM chat_messages WHERE id = ? AND COALESCE(is_deleted, 0) = 0 LIMIT 1", [t.m]).catch(() => []))[0];
        const file = /^\/public\/chat_uploads\/([A-Za-z0-9_.-]+)$/.exec(String(m?.attachment_url || ""))?.[1];
        if (!file) return null;
        const full = path.join(UPLOADS, file);
        if (!full.startsWith(UPLOADS) || !fs.existsSync(full)) return null;
        let buf = fs.readFileSync(full);
        let name = String(m.attachment_name || file);
        if (/\.enc$/.test(file)) {
            buf = await E2E.openFileOnServer(m.conversation_id, buf);
            name = (await E2E.openOnServer(m.conversation_id, name)) || "";
        }
        const ext = /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase();
        return buf && MIME[ext] ? { buf, type: MIME[ext] } : null;
    });
    if (!out) return reply.code(404).send("Not found");
    return reply.header("Content-Type", out.type).header("Cache-Control", "private, max-age=3600").header("X-Content-Type-Options", "nosniff").send(out.buf);
};

/** POST /pushReply { data: { t, text } } — a reply typed in the notification, sent as that person. */
const PushReply = async (req, reply) => {
    const d = req.body?.data || req.body || {};
    const t = read("push-reply", d.t);
    const text = String(d.text || "").trim().slice(0, 4000);
    if (!t) return reply.code(401).send({ error: "True", message: "This notification is too old to reply to. Open the app." });
    if (!text) return reply.send({ error: "True", message: "Nothing to send" });
    const res = await inWorkspace(t.w, async () => {
        const user = (await excuteQuery("SELECT * FROM user WHERE id = ? AND status = 1 LIMIT 1", [t.u]).catch(() => []))[0];
        if (!user) return { error: "True", message: "Account not active" };
        // an encrypted chat takes only locked text: lock it here, the way the app does
        let message = text;
        if (await E2E.isOn(t.c)) {
            message = await E2E.sealOnServer(t.c, text);
            if (!message) return { error: "True", message: "Open the app to reply in this chat." };
        }
        // the normal send (membership, blocks and everything else are checked there)
        let sent = null;
        const fakeReply = { status() { return this; }, code() { return this; }, send(x) { sent = x; return this; } };
        await require("./Chat").SendChatMessage({ userdata: user, body: { data: { conversation_id: t.c, message, message_type: "text" } } }, fakeReply);
        return sent || { error: "True", message: "Could not send" };
    });
    return reply.send(res ? { error: res.error, message: res.message } : { error: "True", message: "Could not send" });
};

/** POST /pushCallDecline { data: { t } } — Decline pressed in a call notification. */
const PushCallDecline = async (req, reply) => {
    const t = read("push-call", (req.body?.data || req.body || {}).t);
    if (!t) return reply.code(401).send({ error: "True", message: "Too old" });
    const done = await inWorkspace(t.w, () => require("./Calls").declineFromPush(t.k, t.u));
    return reply.send({ error: done ? "False" : "True", message: done ? "Declined" : "This call has ended" });
};

/** POST /pushCallStatus { t } → { ringing }: a ringing iPhone asks every few seconds, and stops ringing when the call is over. */
const PushCallStatus = async (req, reply) => {
    const t = read("push-call", (req.body?.data || req.body || {}).t);
    if (!t) return reply.send({ error: "False", ringing: false });
    const ringing = await inWorkspace(t.w, () => require("./Calls").ringingFor(t.k, t.u)).catch(() => false);
    return reply.send({ error: "False", ringing: !!ringing });
};

module.exports = { contentFor, replyToken, replyUrl, callToken, callDeclineUrl, PushImage, PushReply, PushCallDecline, PushCallStatus };
