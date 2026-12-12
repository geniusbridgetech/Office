/**
 * Users → Send message: one person, a few, or a whole department tab, by
 *   chat   GBT Connect direct message from the sender, plus a bell notification (in-app, instant)
 *   sms    a text message to the person's mobile (off until the SMS settings below are in Api/.env)
 *   email  GBT Mail from the sender to the person's email (a GBT address lands in their GBT inbox;
 *          any other address goes out by SMTP, see Office/MailTransport.js)
 * Now, or at a time: a scheduled message is kept here and sent by the server (the timer below), so it
 * goes out even when the sender's app is closed. It also shows in the sender's My reminders until it is sent.
 *
 * Only people who can manage users may send, and only to the kinds of accounts they manage
 * (Utils/Security.js manageableTypes); this is checked again when a scheduled message goes out.
 *
 * SMS settings (Api/.env). The SMS gateway is the one password reset already uses (an MSG91-style
 * sendhttp.php API). Indian DLT rules only deliver text that matches a template registered on DLT,
 * so a template for these messages must be registered first (its body: {#var#}).
 *   SMS_USER_MESSAGES=true           switches SMS on for Users → Send message
 *   SMS_AUTHKEY=...                  the gateway key (already used for password reset)
 *   SMS_USER_DLT_TE_ID=...           the DLT template id registered for these messages
 *   SMS_USER_SENDER=AUTHET           the 6-letter DLT sender id (header) the template is registered under
 *   SMS_USER_ROUTE=2                 the gateway route (optional)
 *   SMS_GATEWAY_URL=http://136.243.171.112/api/sendhttp.php   (optional)
 *
 * Tables: user_messages (per workspace), workspace_user_message_due (main database: which workspaces have one due).
 */
const axios = require("axios");
const { excuteQuery, mainQuery } = require("../../../Database/db");
const once = require("../../../Utils/once");
const tenant = require("../../../Database/tenant");
const workspaces = require("../../../Database/workspaces");
const { notify } = require("../../../Utils/Notify");
const { manageableTypes, canManageUserType, kindOf } = require("../../../Utils/Security");

const ok = (reply, data, message = "OK") => reply.status(200).send({ error: "False", status: 1, message, data });
const fail = (reply, message) => reply.status(200).send({ error: "True", status: 0, message });
const body = (req) => req.body?.data || req.body || {};
const env = (k, d = "") => String(process.env[k] ?? d).trim();

const CHANNELS = ["chat", "sms", "email"];
const MAX_PEOPLE = 500;
const MAX_TEXT = 2000;

const ensureTables = once(async () => {
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS user_messages (
            id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
            sender_id INT NOT NULL,
            sender_name VARCHAR(200) NULL,
            recipient_ids TEXT NOT NULL,
            recipient_count INT NOT NULL DEFAULT 0,
            audience VARCHAR(200) NULL,
            channels VARCHAR(40) NOT NULL,
            subject VARCHAR(200) NULL,
            body TEXT NOT NULL,
            status VARCHAR(20) NOT NULL DEFAULT 'scheduled',
            scheduled_at DATETIME NULL,
            sent_at DATETIME NULL,
            results MEDIUMTEXT NULL,
            summary VARCHAR(500) NULL,
            reminder_id INT NULL,
            cancelled_by INT NULL,
            date_created DATETIME DEFAULT CURRENT_TIMESTAMP,
            INDEX idx_um_sender (sender_id, id),
            INDEX idx_um_due (status, scheduled_at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    // My reminders (GBT Bot's table; the same definition as Agents/Bot.js, in case Bot has not made it yet)
    await excuteQuery(`CREATE TABLE IF NOT EXISTS ai_bot_reminders (
        id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        text VARCHAR(500) NOT NULL,
        due_at DATETIME NULL,
        done TINYINT NOT NULL DEFAULT 0,
        notified TINYINT NOT NULL DEFAULT 0,
        date_created DATETIME DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_abr_user (user_id, done, due_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
});
const ensureDueTable = once(async () => {
    await workspaces.ensure();
    await mainQuery(`CREATE TABLE IF NOT EXISTS workspace_user_message_due (
        workspace_id INT NOT NULL,
        due_at DATETIME NOT NULL,
        INDEX idx_wumd (due_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
});

// ---------- channels ----------
const smsSetup = () => {
    if (env("SMS_USER_MESSAGES").toLowerCase() !== "true") return { ready: false, why: "SMS is off. An admin switches it on in the server settings (SMS_USER_MESSAGES)." };
    if (!env("SMS_AUTHKEY")) return { ready: false, why: "The SMS gateway key (SMS_AUTHKEY) is missing on the server." };
    if (!env("SMS_USER_DLT_TE_ID")) return { ready: false, why: "The DLT template id for these messages (SMS_USER_DLT_TE_ID) is missing on the server." };
    return { ready: true };
};

/** 10-digit Indian mobile → 91XXXXXXXXXX; anything else → null. */
const indianMobile = (raw) => {
    let d = String(raw || "").replace(/\D/g, "");
    if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
    if (d.length === 12 && d.startsWith("91")) d = d.slice(2);
    return /^[6-9]\d{9}$/.test(d) ? `91${d}` : null;
};

const sendSms = async (mobile, text) => {
    const s = smsSetup();
    if (!s.ready) return { ok: false, error: s.why };
    const params = new URLSearchParams({
        authkey: env("SMS_AUTHKEY"), mobiles: mobile, message: text, sender: env("SMS_USER_SENDER", "AUTHET") || "AUTHET",
        route: env("SMS_USER_ROUTE", "2") || "2", country: "91", DLT_TE_ID: env("SMS_USER_DLT_TE_ID"),
    });
    try {
        const r = await axios.get(`${env("SMS_GATEWAY_URL", "http://136.243.171.112/api/sendhttp.php") || "http://136.243.171.112/api/sendhttp.php"}?${params}`, { timeout: 15000 });
        const said = String(typeof r.data === "string" ? r.data : JSON.stringify(r.data || "")).slice(0, 200);
        if (/error|invalid|fail|insufficient|not\s+allowed/i.test(said)) return { ok: false, error: `The SMS gateway said: ${said}` };
        return { ok: true };
    } catch (e) {
        return { ok: false, error: `The SMS gateway could not be reached (${e.message})` };
    }
};

const esc = (s) => String(s || "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const emailHtml = (text, sender) =>
    `<div style="white-space:pre-wrap;font-family:Arial,sans-serif;font-size:14px;line-height:1.5">${esc(text)}</div>` +
    `<p style="margin-top:18px;color:#777;font-size:12px;font-family:Arial,sans-serif">Sent by ${esc(sender.name || sender.username)} from GBT Office</p>`;

/** The direct chat between the sender and the person (made when there is none yet). */
const directChat = async (sender, person) => {
    const found = await excuteQuery(`
        SELECT c.id FROM chat_conversations c
        JOIN chat_participants p1 ON p1.conversation_id = c.id AND p1.user_id = ?
        JOIN chat_participants p2 ON p2.conversation_id = c.id AND p2.user_id = ?
        WHERE c.type = 'direct' LIMIT 1`, [sender.id, person.id]);
    if (found?.length) return found[0].id;
    const c = await excuteQuery(`
        INSERT INTO chat_conversations (type, title, created_by, created_by_name, last_message, last_message_time, last_message_sender)
        VALUES ('direct', ?, ?, ?, 'Direct conversation started', NOW(), ?)`,
        [`${sender.name} & ${person.name || person.username}`, sender.id, sender.name, sender.name]);
    await excuteQuery(`INSERT INTO chat_participants (conversation_id, user_id, username, name, role) VALUES (?, ?, ?, ?, 'member'), (?, ?, ?, ?, 'member')`,
        [c.insertId, sender.id, sender.username, sender.name, c.insertId, person.id, person.username, person.name || person.username]);
    return c.insertId;
};

const sendChat = async (sender, person, subject, text) => {
    if (Number(person.id) === Number(sender.id)) return { ok: false, error: "This is you" };
    let chat = "sent";
    try {
        const Chat = require("../Chat/Chat");
        const E2E = require("../Chat/E2E");
        const convId = await directChat(sender, person);
        // An encrypted chat takes only text locked on the sender's device, so the server cannot post into it:
        // the person still gets the notification below
        if (await E2E.isOn(convId)) chat = "encrypted";
        else await Chat.postMessage({ convId, user: sender, text: subject ? `${subject}\n\n${text}` : text, type: "text" });
    } catch (e) {
        console.error("[UserMessages] chat", e.message);
        chat = "failed";
    }
    await notify(person.id, { title: subject || `Message from ${sender.name}`, message: text.slice(0, 900), sender: sender.name, kind: "message", link: "/Chat" });
    return chat === "failed" ? { ok: true, note: "Notification only (the chat could not be opened)" }
        : chat === "encrypted" ? { ok: true, note: "Notification only (their chat with you is encrypted)" } : { ok: true };
};

// ---------- sending ----------
const loadPeople = async (ids) => {
    if (!ids.length) return [];
    return (await excuteQuery(
        `SELECT id, username, name, mobile, email, type, COALESCE(sub_admin, 0) AS sub_admin, status, team FROM user WHERE id IN (${ids.map(() => "?").join(",")})`, ids)) || [];
};

/** Sends message row `id` (status must already be 'sending'). */
const deliver = async (id) => {
    const [m] = await excuteQuery("SELECT * FROM user_messages WHERE id = ?", [id]);
    if (!m) return;
    const [sender] = await excuteQuery("SELECT id, username, name, type, COALESCE(sub_admin, 0) AS sub_admin, team, status FROM user WHERE id = ?", [m.sender_id]);
    const channels = String(m.channels || "").split(",").filter((c) => CHANNELS.includes(c));
    const ids = JSON.parse(m.recipient_ids || "[]").map(Number).filter(Boolean);
    const people = await loadPeople(ids);
    const results = [];
    const finish = async (status, summary) => {
        await excuteQuery("UPDATE user_messages SET status = ?, sent_at = NOW(), results = ?, summary = ? WHERE id = ?",
            [status, JSON.stringify(results), String(summary).slice(0, 500), id]);
        if (m.reminder_id) await excuteQuery("UPDATE ai_bot_reminders SET done = 1 WHERE id = ? AND user_id = ?", [m.reminder_id, m.sender_id]).catch(() => { });
        if (global.io) global.io.to(`user_id_${m.sender_id}`).emit("user_messages_changed", { id });
    };
    if (!sender || Number(sender.status) !== 1 || !manageableTypes(sender).length) {
        await finish("failed", "The sender can no longer send messages to users");
        return;
    }
    sender.name = sender.name || sender.username;
    const Mail = channels.includes("email") ? require("../Office/Mail") : null;
    const counts = { chat: [0, 0], sms: [0, 0], email: [0, 0] }; // [sent, not sent]
    for (const p of people) {
        const r = { id: p.id, name: p.name || p.username, username: p.username };
        if (Number(p.status) === 2 || !canManageUserType(sender, kindOf(p))) {
            for (const c of channels) { r[c] = { ok: false, error: "You don't manage this account" }; counts[c][1]++; }
            results.push(r); continue;
        }
        for (const c of channels) {
            let out;
            try {
                if (c === "chat") out = await sendChat(sender, p, m.subject, m.body);
                else if (c === "sms") {
                    const mobile = indianMobile(p.mobile);
                    out = mobile ? await sendSms(mobile, m.body) : { ok: false, error: p.mobile ? "Not an Indian mobile number" : "No mobile number" };
                } else if (c === "email") {
                    const to = String(p.email || "").trim();
                    out = to ? await Mail.sendFromUser(sender, { to: [{ address: to, name: p.name || "" }], subject: m.subject || `Message from ${sender.name}`, html: emailHtml(m.body, sender) })
                        : { ok: false, error: "No email address" };
                    if (out && !out.ok && to) out = { ok: false, error: out.error || "Could not send" };
                }
            } catch (e) {
                console.error(`[UserMessages] ${c}`, e.message);
                out = { ok: false, error: "Could not send" };
            }
            r[c] = out.ok ? (out.note ? { ok: true, note: out.note } : { ok: true }) : { ok: false, error: out.error };
            counts[c][out.ok ? 0 : 1]++;
        }
        results.push(r);
    }
    const missing = ids.length - people.length;
    const label = { chat: "Instant", sms: "SMS", email: "Email" };
    const summary = channels.map((c) => `${label[c]}: ${counts[c][0]} sent${counts[c][1] ? `, ${counts[c][1]} not sent` : ""}`).join(" · ")
        + (missing ? ` · ${missing} account${missing === 1 ? "" : "s"} no longer exist` : "");
    const sent = channels.reduce((n, c) => n + counts[c][0], 0);
    const failed = channels.reduce((n, c) => n + counts[c][1], 0) + missing;
    await finish(!sent ? "failed" : failed ? "partial" : "sent", summary);
    if (m.scheduled_at && m.reminder_id) {
        await notify(m.sender_id, { title: "Your scheduled message went out", message: `${m.subject ? `${m.subject}: ` : ""}${summary}`, kind: "message", link: "/Users", type: sent ? "success" : "error" });
    }
};

// Scheduled messages: every 20 seconds send what is due (GBT, plus workspaces that have one due)
const sendDue = async () => {
    await ensureTables();
    const due = await excuteQuery("SELECT id FROM user_messages WHERE status = 'scheduled' AND scheduled_at <= NOW() ORDER BY scheduled_at LIMIT 20");
    for (const d of due || []) {
        const r = await excuteQuery("UPDATE user_messages SET status = 'sending' WHERE id = ? AND status = 'scheduled'", [d.id]);
        if (!r.affectedRows) continue; // cancelled, or another server took it
        await deliver(d.id).catch(async (e) => {
            console.error("[UserMessages] scheduled send", e.message);
            await excuteQuery("UPDATE user_messages SET status = 'failed', summary = 'Could not send' WHERE id = ?", [d.id]).catch(() => { });
        });
    }
};
let started = false;
const startScheduler = () => {
    if (started) return;
    started = true;
    let busy = false;
    const tick = async () => {
        if (busy) return;
        busy = true;
        try {
            await tenant.run(tenant.main(), sendDue);
            await ensureDueTable();
            const rows = await mainQuery("SELECT DISTINCT workspace_id FROM workspace_user_message_due WHERE due_at <= NOW() AND workspace_id <> 1");
            for (const { workspace_id } of rows || []) {
                const ws = await workspaces.byId(workspace_id);
                if (ws?.status === 1) await tenant.run(ws, sendDue).catch(() => { });
                await mainQuery("DELETE FROM workspace_user_message_due WHERE workspace_id = ? AND due_at <= NOW()", [workspace_id]);
            }
        } catch (e) { /* the database may be restarting; try again next tick */ }
        busy = false;
    };
    const t = setInterval(tick, 20000);
    t.unref?.();
    setTimeout(tick, 8000).unref?.();
};

// ---------- routes ----------
const canSend = (u) => manageableTypes(u).length > 0;

const cleanIds = (v) => [...new Set((Array.isArray(v) ? v : []).map((x) => parseInt(x, 10)).filter((x) => x > 0))];

/** POST /getUserMessageSetup { user_ids } → which channels work, and how each person can be reached. */
const GetUserMessageSetup = async (req, reply) => {
    try {
        if (!canSend(req.userdata)) return fail(reply, "Your role cannot send messages to users.");
        const ids = cleanIds(body(req).user_ids).slice(0, MAX_PEOPLE);
        const people = (await loadPeople(ids)).filter((p) => Number(p.status) !== 2 && canManageUserType(req.userdata, kindOf(p)));
        const Mail = require("../Office/Mail");
        const inbox = await Mail.isGbtInbox(people.map((p) => p.email).filter(Boolean)).catch(() => new Map());
        const sms = smsSetup();
        return ok(reply, {
            channels: {
                chat: { ready: true },
                sms: { ...sms, provider: "SMS gateway (password reset's MSG91-style sendhttp.php)" },
                email: { ready: true, outside: !!Mail.canSendOutside() },
            },
            people: people.map((p) => {
                const email = String(p.email || "").trim().toLowerCase();
                return {
                    id: p.id, name: p.name || p.username, username: p.username,
                    has_mobile: !!indianMobile(p.mobile), has_email: !!email,
                    email_gbt: email ? !!inbox.get(email) : false,
                };
            }),
            not_allowed: ids.length - people.length,
        });
    } catch (e) {
        console.error("[UserMessages] setup", e);
        return fail(reply, "Could not load the message options.");
    }
};

/** POST /sendUserMessage { user_ids, channels, subject, text, audience, send_in_seconds? } */
const SendUserMessage = async (req, reply) => {
    try {
        await ensureTables(); startScheduler();
        const me = req.userdata || {};
        if (!canSend(me)) return fail(reply, "Your role cannot send messages to users.");
        const d = body(req);
        const ids = cleanIds(d.user_ids);
        if (!ids.length) return fail(reply, "Pick at least one person.");
        if (ids.length > MAX_PEOPLE) return fail(reply, `You can send to ${MAX_PEOPLE} people at most at a time.`);
        const channels = CHANNELS.filter((c) => (Array.isArray(d.channels) ? d.channels : []).includes(c));
        if (!channels.length) return fail(reply, "Pick how to send it: Instant, SMS or Email.");
        if (channels.includes("sms") && !smsSetup().ready) return fail(reply, smsSetup().why);
        const text = String(d.text || "").replace(/\r\n/g, "\n").trim();
        const subject = String(d.subject || "").replace(/\s+/g, " ").trim().slice(0, 200);
        if (!text) return fail(reply, "Write the message.");
        if (text.length > MAX_TEXT) return fail(reply, `The message is too long (${MAX_TEXT} characters at most).`);

        // only people this sender manages
        const people = await loadPeople(ids);
        const blocked = people.filter((p) => Number(p.status) === 2 || !canManageUserType(me, kindOf(p)));
        if (blocked.length || people.length !== ids.length) return fail(reply, "Some of these accounts are not ones you manage.");

        let secs = null;
        if (d.send_in_seconds != null && d.send_in_seconds !== "") {
            secs = Math.round(Number(d.send_in_seconds));
            if (!Number.isFinite(secs)) return fail(reply, "The scheduled time is not valid.");
            if (secs < 60) return fail(reply, "Pick a time at least a minute from now, or use Send now.");
            if (secs > 366 * 86400) return fail(reply, "You can schedule up to a year ahead.");
        }
        const audience = String(d.audience || "").trim().slice(0, 200) || (people.length === 1 ? (people[0].name || people[0].username) : `${people.length} people`);
        const r = await excuteQuery(
            `INSERT INTO user_messages (sender_id, sender_name, recipient_ids, recipient_count, audience, channels, subject, body, status, scheduled_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ${secs ? "DATE_ADD(NOW(), INTERVAL ? SECOND)" : "NULL"})`,
            [me.id, me.name || me.username, JSON.stringify(ids), ids.length, audience, channels.join(","), subject || null, text, secs ? "scheduled" : "sending", ...(secs ? [secs] : [])]
        );
        const id = r.insertId;
        if (secs) {
            // My reminders shows it until it goes out (it is already marked shown, so no pop-up: the bell says when it was sent)
            const rem = await excuteQuery("INSERT INTO ai_bot_reminders (user_id, text, due_at, notified) VALUES (?, ?, DATE_ADD(NOW(), INTERVAL ? SECOND), 1)",
                [me.id, `Scheduled message to ${audience}: ${subject || text}`.slice(0, 300), secs]).catch(() => null);
            if (rem?.insertId) await excuteQuery("UPDATE user_messages SET reminder_id = ? WHERE id = ?", [rem.insertId, id]);
            if (!tenant.isMain()) await ensureDueTable().then(() => mainQuery("INSERT INTO workspace_user_message_due (workspace_id, due_at) VALUES (?, DATE_ADD(NOW(), INTERVAL ? SECOND))", [tenant.current().id, secs]));
            const [row] = await excuteQuery("SELECT id, scheduled_at FROM user_messages WHERE id = ?", [id]);
            return ok(reply, row, `Scheduled for ${people.length === 1 ? audience : `${people.length} people`}`);
        }
        await deliver(id);
        const [row] = await excuteQuery("SELECT id, status, summary FROM user_messages WHERE id = ?", [id]);
        return ok(reply, row, row.status === "sent" ? "Message sent" : row.status === "partial" ? `Sent, but not everywhere. ${row.summary}` : `Not sent. ${row.summary}`);
    } catch (e) {
        console.error("[UserMessages] send", e);
        return fail(reply, "Could not send the message.");
    }
};

/** POST /getUserMessages { limit } → the messages I sent or scheduled (the main Admin sees everyone's). */
const GetUserMessages = async (req, reply) => {
    try {
        await ensureTables();
        const me = req.userdata || {};
        if (!canSend(me)) return fail(reply, "Your role cannot send messages to users.");
        const limit = Math.min(200, Math.max(1, parseInt(body(req).limit, 10) || 100));
        const all = require("../../../Utils/Security").isMainAdmin(me);
        const rows = await excuteQuery(
            `SELECT id, sender_id, sender_name, recipient_count, audience, channels, subject, body, status, scheduled_at, sent_at, summary, results, date_created
             FROM user_messages ${all ? "" : "WHERE sender_id = ?"} ORDER BY (status = 'scheduled') DESC, id DESC LIMIT ${limit}`, all ? [] : [me.id]);
        return ok(reply, (rows || []).map((r) => {
            let results = [];
            try { results = JSON.parse(r.results || "[]"); } catch { results = []; }
            return { ...r, channels: String(r.channels || "").split(",").filter(Boolean), results, mine: Number(r.sender_id) === Number(me.id) };
        }));
    } catch (e) {
        console.error("[UserMessages] list", e);
        return fail(reply, "Could not load the sent messages.");
    }
};

/** POST /cancelUserMessage { id } — a scheduled message that has not gone out yet. */
const CancelUserMessage = async (req, reply) => {
    try {
        await ensureTables();
        const me = req.userdata || {};
        if (!canSend(me)) return fail(reply, "Your role cannot send messages to users.");
        const id = parseInt(body(req).id, 10) || 0;
        const all = require("../../../Utils/Security").isMainAdmin(me);
        const [m] = await excuteQuery("SELECT id, sender_id, status, reminder_id FROM user_messages WHERE id = ?", [id]);
        if (!m || (!all && Number(m.sender_id) !== Number(me.id))) return fail(reply, "Message not found.");
        const r = await excuteQuery("UPDATE user_messages SET status = 'cancelled', cancelled_by = ? WHERE id = ? AND status = 'scheduled'", [me.id, id]);
        if (!r.affectedRows) return fail(reply, m.status === "cancelled" ? "It was already cancelled." : "It has already been sent.");
        if (m.reminder_id) await excuteQuery("DELETE FROM ai_bot_reminders WHERE id = ? AND user_id = ?", [m.reminder_id, m.sender_id]).catch(() => { });
        return ok(reply, { id }, "Scheduled message cancelled");
    } catch (e) {
        console.error("[UserMessages] cancel", e);
        return fail(reply, "Could not cancel the message.");
    }
};

startScheduler();

module.exports = { GetUserMessageSetup, SendUserMessage, GetUserMessages, CancelUserMessage, _test: { indianMobile, smsSetup, sendSms, emailHtml } };
