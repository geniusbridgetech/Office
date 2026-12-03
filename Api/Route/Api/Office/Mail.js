const crypto = require("crypto");
const sanitizeHtml = require("sanitize-html");
const { excuteQuery } = require("../../../Database/db");
const once = require("../../../Utils/once");
const { getAuthUser, body, ok, fail, emitUser, parseJSON, publicFilePath } = require("./common");
const transport = require("./MailTransport");
const tenant = require("../../../Database/tenant");
const workspaces = require("../../../Database/workspaces");
const { mainQuery } = require("../../../Database/db");

/**
 * GBT Mail. Every active user has the address <username>@MAIL_DOMAIN.
 *  - Mail between GBT addresses is delivered inside the app.
 *  - Mail to any other address goes out through SMTP (SMTP_* in Api/.env); mail from outside comes in
 *    through IMAP (IMAP_* in Api/.env, a catch-all mailbox for the domain) — see MailTransport.js.
 * Each person has their own copy (mail_box row) of a message with their own flags: read, starred,
 * labels, archived, trashed… so one person deleting a mail never removes it for anyone else.
 */
const DOMAIN = () => String(process.env.MAIL_DOMAIN || "geniusbridgetech.com").toLowerCase();
const EMAIL_RE = /^[^\s@<>(),;:"\\[\]]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/;
const PAGE = 50;

const ensureTables = once(async () => {
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS mail_messages (
            id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
            thread_key VARCHAR(40) NOT NULL,
            from_user_id INT NULL,
            from_address VARCHAR(320) NOT NULL,
            from_name VARCHAR(200) NULL,
            to_list TEXT NULL,
            cc_list TEXT NULL,
            bcc_list TEXT NULL,
            subject VARCHAR(998) NULL,
            body_html LONGTEXT NULL,
            body_text MEDIUMTEXT NULL,
            attachments TEXT NULL,
            message_id VARCHAR(255) NULL,
            in_reply_to VARCHAR(255) NULL,
            refs TEXT NULL,
            is_external TINYINT(1) NOT NULL DEFAULT 0,
            status VARCHAR(20) NOT NULL DEFAULT 'sent',
            send_error TEXT NULL,
            scheduled_at DATETIME NULL,
            date_sent DATETIME NULL,
            date_created DATETIME DEFAULT CURRENT_TIMESTAMP,
            INDEX idx_mm_thread (thread_key),
            INDEX idx_mm_msgid (message_id),
            INDEX idx_mm_status (status, scheduled_at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS mail_box (
            id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
            user_id INT NOT NULL,
            message_id INT NOT NULL,
            thread_key VARCHAR(40) NOT NULL,
            in_inbox TINYINT(1) NOT NULL DEFAULT 0,
            in_sent TINYINT(1) NOT NULL DEFAULT 0,
            is_draft TINYINT(1) NOT NULL DEFAULT 0,
            is_scheduled TINYINT(1) NOT NULL DEFAULT 0,
            is_read TINYINT(1) NOT NULL DEFAULT 0,
            is_starred TINYINT(1) NOT NULL DEFAULT 0,
            is_important TINYINT(1) NOT NULL DEFAULT 0,
            is_spam TINYINT(1) NOT NULL DEFAULT 0,
            is_trashed TINYINT(1) NOT NULL DEFAULT 0,
            labels TEXT NULL,
            snoozed_until DATETIME NULL,
            date_trashed DATETIME NULL,
            UNIQUE KEY uq_mb (user_id, message_id),
            INDEX idx_mb_thread (user_id, thread_key)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS mail_labels (
            id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
            user_id INT NOT NULL,
            name VARCHAR(80) NOT NULL,
            color VARCHAR(20) NULL,
            UNIQUE KEY uq_ml (user_id, name)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS mail_settings (
            user_id INT NOT NULL PRIMARY KEY,
            signature_html TEXT NULL,
            undo_seconds INT NOT NULL DEFAULT 5,
            vacation_on TINYINT(1) NOT NULL DEFAULT 0,
            vacation_subject VARCHAR(255) NULL,
            vacation_html TEXT NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
});

// ---------- helpers ----------
const newKey = () => crypto.randomBytes(12).toString("hex");
const newMessageId = () => `<${Date.now().toString(36)}.${crypto.randomBytes(8).toString("hex")}@${DOMAIN()}>`;
const addressOf = (username) => `${String(username).toLowerCase()}@${DOMAIN()}`;

const cleanMailHtml = (html) => sanitizeHtml(String(html || ""), {
    allowedTags: sanitizeHtml.defaults.allowedTags.concat(["img", "h1", "h2", "span", "u", "s", "del", "font", "center", "hr", "style"].filter((t) => t !== "style")),
    allowedAttributes: {
        "*": ["style", "align", "valign", "width", "height", "bgcolor", "border", "cellpadding", "cellspacing", "colspan", "rowspan", "dir"],
        a: ["href", "name", "target", "rel"],
        img: ["src", "alt", "title", "width", "height", "style"],
        font: ["color", "face", "size"],
    },
    allowedSchemes: ["http", "https", "mailto", "tel", "cid", "data"],
    allowedSchemesByTag: { img: ["http", "https", "data", "cid"] },
    transformTags: { a: sanitizeHtml.simpleTransform("a", { target: "_blank", rel: "noopener noreferrer" }) },
});
const toText = (html) => sanitizeHtml(String(html || "").replace(/<(br|\/p|\/div|\/li|\/h\d|\/tr)[^>]*>/gi, "$&\n"), { allowedTags: [], allowedAttributes: {} })
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim().slice(0, 20000);
const esc = (s) => String(s || "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

/** "Name <a@b.com>", "a@b.com" or {address,name} → {address, name} (address lower-cased), or null. */
const parseAddress = (x) => {
    if (!x) return null;
    if (typeof x === "object") {
        const address = String(x.address || "").trim().toLowerCase();
        return EMAIL_RE.test(address) ? { address, name: String(x.name || "").trim().slice(0, 200) } : null;
    }
    const s = String(x).trim();
    const m = s.match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/);
    const address = (m ? m[2] : s).trim().toLowerCase();
    return EMAIL_RE.test(address) ? { address, name: m ? m[1].trim().slice(0, 200) : "" } : null;
};
const parseList = (list) => {
    const arr = Array.isArray(list) ? list : String(list || "").split(/[,;]/);
    const out = []; const bad = [];
    for (const raw of arr) {
        if (!raw || (typeof raw === "string" && !raw.trim())) continue;
        const a = parseAddress(raw);
        if (a) { if (!out.some((o) => o.address === a.address)) out.push(a); } else bad.push(typeof raw === "string" ? raw.trim() : JSON.stringify(raw));
    }
    return { list: out, bad };
};
const isInternal = (address) => address.endsWith(`@${DOMAIN()}`);

/**
 * Active users by address: Map(address as written → user).
 * A company-domain address belongs to the user with that username (asha@… → ASHA), or, when there is no such
 * username, to the user whose profile email is exactly that address (dhirajrajput@… saved on Dhiraj's profile).
 */
const usersByAddress = async (addresses) => {
    const mine = [...new Set(addresses.filter(isInternal))];
    if (!mine.length) return new Map();
    const names = mine.map((a) => a.slice(0, -(DOMAIN().length + 1)));
    const rows = await excuteQuery(`SELECT id, username, name FROM user WHERE status = 1 AND LOWER(username) IN (${names.map(() => "?").join(",")})`, names);
    const out = new Map((rows || []).map((u) => [addressOf(u.username), u]));
    const rest = mine.filter((a) => !out.has(a));
    if (rest.length) {
        const marks = rest.map(() => "?").join(",");
        const byEmail = await excuteQuery(`SELECT id, username, name, LOWER(email) AS e1, LOWER(google_email) AS e2 FROM user WHERE status = 1 AND (LOWER(email) IN (${marks}) OR LOWER(google_email) IN (${marks})) ORDER BY id`, [...rest, ...rest])
            .catch(() => excuteQuery(`SELECT id, username, name, LOWER(email) AS e1, NULL AS e2 FROM user WHERE status = 1 AND LOWER(email) IN (${marks}) ORDER BY id`, rest))
            .catch(() => []);
        for (const a of rest) {
            const hits = (byEmail || []).filter((u) => u.e1 === a || u.e2 === a);
            // only when exactly one person has it: a shared address (info@…) is not anyone's inbox
            if (hits.length === 1) out.set(a, { id: hits[0].id, username: hits[0].username, name: hits[0].name });
        }
    }
    return out;
};
/** Each user once, even when two of the written addresses are theirs. */
const uniqueUsers = (map) => [...new Map([...map.values()].map((u) => [Number(u.id), u])).values()];

/** GBT-domain addresses that belong to another workspace: Map(workspaceId → { ws, addresses }). */
const otherWorkspaces = async (addresses) => {
    const out = new Map();
    for (const a of addresses.filter(isInternal)) {
        const ws = await workspaces.workspaceOfUsername(a.slice(0, -(DOMAIN().length + 1))).catch(() => null);
        if (!ws || ws.id === tenant.current().id) continue;
        if (!out.has(ws.id)) out.set(ws.id, { ws, addresses: [] });
        out.get(ws.id).addresses.push(a);
    }
    return out;
};

const cleanAttachments = (list) => (Array.isArray(list) ? list : [])
    .filter((a) => a && publicFilePath(a.url))
    .slice(0, 30)
    .map((a) => ({ url: a.url, name: String(a.name || "file").slice(0, 255), size: String(a.size || "").slice(0, 20), type: String(a.type || "").slice(0, 100) }));

const getSettings = async (userId) => {
    const [s] = await excuteQuery("SELECT * FROM mail_settings WHERE user_id = ?", [userId]);
    return { signature_html: s?.signature_html || "", undo_seconds: s?.undo_seconds ?? 5, vacation_on: !!s?.vacation_on, vacation_subject: s?.vacation_subject || "", vacation_html: s?.vacation_html || "" };
};

const notify = (userId, event, payload) => emitUser(userId, event, payload);

// ---------- delivery ----------
/**
 * Sends a message row that is ready (status draft/scheduled → sent): copies it into every GBT
 * recipient's inbox and hands outside addresses to SMTP. Returns { ok, error }.
 */
const deliver = async (messageId) => {
    const [m] = await excuteQuery("SELECT * FROM mail_messages WHERE id = ?", [messageId]);
    if (!m) return { ok: false, error: "Message not found" };
    const to = parseJSON(m.to_list, []); const cc = parseJSON(m.cc_list, []); const bcc = parseJSON(m.bcc_list, []);
    const all = [...to, ...cc, ...bcc];
    const internal = await usersByAddress(all.map((a) => a.address));
    // Colleagues' addresses that live in another workspace: hand the message to that workspace
    const elsewhere = await otherWorkspaces(all.map((a) => a.address).filter((a) => !internal.has(a)));
    const elsewhereSet = new Set([...elsewhere.values()].flatMap((x) => x.addresses));
    // Everything else goes out by SMTP, including company-domain mailboxes that are not GBT Office users
    const isOutside = (a) => !internal.has(a.address) && !elsewhereSet.has(a.address);
    const external = all.filter(isOutside);

    await excuteQuery("UPDATE mail_messages SET status = 'sent', date_sent = NOW(), send_error = NULL WHERE id = ?", [m.id]);
    if (m.from_user_id) {
        await excuteQuery(
            "UPDATE mail_box SET is_draft = 0, is_scheduled = 0, in_sent = 1, is_read = 1 WHERE user_id = ? AND message_id = ?",
            [m.from_user_id, m.id]
        );
    }
    for (const u of uniqueUsers(internal)) {
        await excuteQuery(
            `INSERT INTO mail_box (user_id, message_id, thread_key, in_inbox, is_read) VALUES (?, ?, ?, 1, ?)
             ON DUPLICATE KEY UPDATE in_inbox = 1`,
            [u.id, m.id, m.thread_key, Number(u.id) === Number(m.from_user_id) ? 0 : 0]
        );
        notify(u.id, "mail_new", { thread_key: m.thread_key, subject: m.subject, from_name: m.from_name || m.from_address });
        autoReply(u, m).catch(() => { });
    }
    for (const { ws, addresses } of elsewhere.values()) {
        const copy = {
            from: { address: m.from_address, name: m.from_name || "" }, to, cc, deliveredTo: addresses.filter((a) => bcc.some((b) => b.address === a)),
            subject: m.subject, html: m.body_html, text: m.body_text, attachments: parseJSON(m.attachments, []),
            messageId: m.message_id, inReplyTo: m.in_reply_to, references: m.refs, date: new Date(), spam: false,
        };
        await tenant.run(ws, () => receiveExternal(copy)).catch((e) => console.error("[Mail] cross-workspace delivery", e.message));
    }

    let error = null;
    if (external.length) {
        try {
            const atts = parseJSON(m.attachments, []).map((a) => ({ filename: a.name, path: publicFilePath(a.url) })).filter((a) => a.path);
            await transport.send({
                from: { name: m.from_name || "", address: m.from_address },
                to: to.filter(isOutside), cc: cc.filter(isOutside), bcc: bcc.filter(isOutside),
                // GBT colleagues still appear in the headers so outside people can "reply all"
                headerTo: to, headerCc: cc,
                subject: m.subject || "", html: m.body_html || "", text: m.body_text || "", messageId: m.message_id,
                inReplyTo: m.in_reply_to || undefined, references: m.refs || undefined, attachments: atts,
            });
        } catch (e) {
            error = e.message || "Could not send to outside addresses";
            await excuteQuery("UPDATE mail_messages SET status = 'failed', send_error = ? WHERE id = ?", [error.slice(0, 2000), m.id]);
        }
    }
    if (m.from_user_id) notify(m.from_user_id, "mail_changed", { thread_key: m.thread_key });
    return { ok: !error, error };
};

/** Out-of-office reply (once per sender per 4 days, never to automatic mail or to yourself). */
const autoReply = async (recipient, m) => {
    const s = await getSettings(recipient.id);
    if (!s.vacation_on || !m.from_address || Number(m.from_user_id) === Number(recipient.id)) return;
    if (/^(no-?reply|mailer-daemon|postmaster)@/i.test(m.from_address) || /^auto:/i.test(m.subject || "")) return;
    const recent = await excuteQuery(
        `SELECT 1 FROM mail_messages WHERE from_user_id = ? AND status = 'sent' AND date_sent > NOW() - INTERVAL 4 DAY AND to_list LIKE ? AND subject LIKE 'Auto:%' LIMIT 1`,
        [recipient.id, `%${m.from_address.replace(/[%_\\]/g, "\\$&")}%`]
    );
    if (recent.length) return;
    const html = cleanMailHtml(s.vacation_html || "I'm away at the moment and will reply when I'm back.");
    const r = await excuteQuery(
        `INSERT INTO mail_messages (thread_key, from_user_id, from_address, from_name, to_list, cc_list, bcc_list, subject, body_html, body_text, attachments, message_id, in_reply_to, refs, status)
         VALUES (?, ?, ?, ?, ?, '[]', '[]', ?, ?, ?, '[]', ?, ?, ?, 'sending')`,
        [m.thread_key, recipient.id, addressOf(recipient.username), recipient.name, JSON.stringify([{ address: m.from_address, name: m.from_name || "" }]),
            `Auto: ${s.vacation_subject || m.subject || "Away"}`.slice(0, 998), html, toText(html), newMessageId(), m.message_id, m.message_id]
    );
    await excuteQuery("INSERT INTO mail_box (user_id, message_id, thread_key, in_sent, is_read) VALUES (?, ?, ?, 1, 1)", [recipient.id, r.insertId, m.thread_key]);
    await deliver(r.insertId);
};

/** Mail that came in from outside (MailTransport's IMAP poller). */
const receiveExternal = async (p) => {
    await ensureTables();
    const recipients = [...(p.to || []), ...(p.cc || []), ...(p.deliveredTo || [])].map(parseAddress).filter(Boolean);
    const users = await usersByAddress(recipients.map((r) => r.address));
    if (!users.size) return 0;
    if (p.messageId) {
        const dup = await excuteQuery("SELECT id FROM mail_messages WHERE message_id = ? AND is_external = 1 LIMIT 1", [p.messageId]);
        if (dup.length) return 0;
    }
    let threadKey = null;
    const refs = [p.inReplyTo, ...String(p.references || "").split(/\s+/)].filter(Boolean);
    if (refs.length) {
        const t = await excuteQuery(`SELECT thread_key FROM mail_messages WHERE message_id IN (${refs.map(() => "?").join(",")}) ORDER BY id DESC LIMIT 1`, refs);
        threadKey = t[0]?.thread_key || null;
    }
    threadKey = threadKey || newKey();
    const from = parseAddress(p.from) || { address: "unknown@unknown", name: "" };
    const html = p.html ? cleanMailHtml(p.html) : `<div style="white-space:pre-wrap">${esc(p.text || "")}</div>`;
    const r = await excuteQuery(
        `INSERT INTO mail_messages (thread_key, from_address, from_name, to_list, cc_list, bcc_list, subject, body_html, body_text, attachments, message_id, in_reply_to, refs, is_external, status, date_sent)
         VALUES (?, ?, ?, ?, ?, '[]', ?, ?, ?, ?, ?, ?, ?, 1, 'received', ?)`,
        [threadKey, from.address, from.name, JSON.stringify((p.to || []).map(parseAddress).filter(Boolean)), JSON.stringify((p.cc || []).map(parseAddress).filter(Boolean)),
            String(p.subject || "").slice(0, 998), html, p.text ? String(p.text).slice(0, 20000) : toText(html), JSON.stringify(p.attachments || []),
            p.messageId || null, p.inReplyTo || null, p.references || null, p.date || new Date()]
    );
    for (const u of uniqueUsers(users)) {
        await excuteQuery(
            "INSERT IGNORE INTO mail_box (user_id, message_id, thread_key, in_inbox, is_spam) VALUES (?, ?, ?, ?, ?)",
            [u.id, r.insertId, threadKey, p.spam ? 0 : 1, p.spam ? 1 : 0]
        );
        if (!p.spam) notify(u.id, "mail_new", { thread_key: threadKey, subject: p.subject, from_name: from.name || from.address });
        autoReply(u, { ...p, from_address: from.address, from_name: from.name, thread_key: threadKey, message_id: p.messageId, subject: p.subject }).catch(() => { });
    }
    return users.size;
};

// Scheduled send: every 30 seconds send what is due (GBT, plus workspaces that have mail due)
const sendDue = async () => {
    await ensureTables();
    const due = await excuteQuery("SELECT id FROM mail_messages WHERE status = 'scheduled' AND scheduled_at <= NOW() LIMIT 50");
    for (const d of due) {
        const r = await excuteQuery("UPDATE mail_messages SET status = 'sending' WHERE id = ? AND status = 'scheduled'", [d.id]);
        if (r.affectedRows) await deliver(d.id);
    }
};
let schedulerStarted = false;
const startScheduler = () => {
    if (schedulerStarted) return;
    schedulerStarted = true;
    const tick = async () => {
        try {
            await tenant.run(tenant.main(), sendDue);
            await workspaces.ensure();
            const rows = await mainQuery("SELECT DISTINCT workspace_id FROM workspace_mail_due WHERE due_at <= NOW() AND workspace_id <> 1");
            for (const { workspace_id } of rows) {
                const ws = await workspaces.byId(workspace_id);
                if (ws?.status === 1) await tenant.run(ws, sendDue).catch(() => { });
                await mainQuery("DELETE FROM workspace_mail_due WHERE workspace_id = ? AND due_at <= NOW()", [workspace_id]);
            }
        } catch (e) { /* the database may be restarting; try again next tick */ }
    };
    const t = setInterval(tick, 30000);
    t.unref?.();
};

// ---------- folders and search ----------
const FOLDERS = {
    inbox: "b.in_inbox = 1 AND b.is_trashed = 0 AND b.is_spam = 0 AND b.is_draft = 0 AND (b.snoozed_until IS NULL OR b.snoozed_until <= NOW())",
    starred: "b.is_starred = 1 AND b.is_trashed = 0 AND b.is_spam = 0",
    snoozed: "b.snoozed_until > NOW() AND b.is_trashed = 0",
    important: "b.is_important = 1 AND b.is_trashed = 0 AND b.is_spam = 0",
    sent: "b.in_sent = 1 AND b.is_trashed = 0 AND b.is_draft = 0 AND b.is_scheduled = 0",
    scheduled: "b.is_scheduled = 1 AND b.is_trashed = 0",
    drafts: "b.is_draft = 1 AND b.is_trashed = 0",
    all: "b.is_trashed = 0 AND b.is_spam = 0 AND b.is_draft = 0",
    spam: "b.is_spam = 1 AND b.is_trashed = 0",
    trash: "b.is_trashed = 1",
};

const like = (s) => `%${String(s).replace(/[%_\\]/g, "\\$&")}%`;
/** Gmail-style search: from: to: subject: label: has:attachment is:unread|read|starred|important before: after: and free words. */
const parseSearch = (q) => {
    const where = []; const params = [];
    const tokens = String(q || "").match(/(\w+:"[^"]*"|\w+:\S+|"[^"]*"|\S+)/g) || [];
    for (let t of tokens) {
        const m = t.match(/^(\w+):(.*)$/);
        const key = m?.[1]?.toLowerCase();
        let val = (m ? m[2] : t).replace(/^"|"$/g, "");
        if (!val) continue;
        if (key === "from") { where.push("(m.from_address LIKE ? OR m.from_name LIKE ?)"); params.push(like(val), like(val)); }
        else if (key === "to") { where.push("(m.to_list LIKE ? OR m.cc_list LIKE ?)"); params.push(like(val), like(val)); }
        else if (key === "subject") { where.push("m.subject LIKE ?"); params.push(like(val)); }
        else if (key === "label") { where.push("b.labels LIKE ?"); params.push(like(JSON.stringify(val).slice(1, -1))); }
        else if (key === "has" && /^attach/.test(val)) where.push("m.attachments IS NOT NULL AND m.attachments <> '[]'");
        else if (key === "is") {
            val = val.toLowerCase();
            if (val === "unread") where.push("b.is_read = 0"); else if (val === "read") where.push("b.is_read = 1");
            else if (val === "starred") where.push("b.is_starred = 1"); else if (val === "important") where.push("b.is_important = 1");
        } else if ((key === "before" || key === "after") && /^\d{4}[-/]\d{1,2}[-/]\d{1,2}$/.test(val)) {
            where.push(`COALESCE(m.date_sent, m.date_created) ${key === "before" ? "<" : ">="} ?`); params.push(val.replace(/\//g, "-"));
        } else {
            where.push("(m.subject LIKE ? OR m.body_text LIKE ? OR m.from_name LIKE ? OR m.from_address LIKE ? OR m.to_list LIKE ?)");
            const v = like(m ? t : val); params.push(v, v, v, v, v);
        }
    }
    return { where, params };
};

const summarizeThreads = async (userId, keys, folder) => {
    if (!keys.length) return [];
    const rows = await excuteQuery(
        `SELECT b.*, m.subject, m.from_user_id, m.from_address, m.from_name, m.to_list, m.body_text, m.attachments, m.status, m.scheduled_at, m.send_error,
                COALESCE(m.date_sent, m.date_created) AS date
         FROM mail_box b JOIN mail_messages m ON m.id = b.message_id
         WHERE b.user_id = ? AND b.thread_key IN (${keys.map(() => "?").join(",")}) ${folder === "trash" ? "" : "AND b.is_trashed = 0"}
         ORDER BY date ASC, m.id ASC`,
        [userId, ...keys]
    );
    const by = new Map(keys.map((k) => [k, []]));
    rows.forEach((r) => by.get(r.thread_key)?.push(r));
    return keys.map((k) => {
        const list = by.get(k) || [];
        if (!list.length) return null;
        const sent = list.filter((r) => !r.is_draft);
        const mineSent = sent.filter((r) => r.in_sent || r.is_scheduled);
        const last = (folder === "drafts" ? list.filter((r) => r.is_draft).pop()
            : (folder === "sent" || folder === "scheduled") ? mineSent[mineSent.length - 1] : sent[sent.length - 1]) || list[list.length - 1];
        const people = [];
        sent.forEach((r) => {
            const who = Number(r.from_user_id) === Number(userId) ? "me" : (r.from_name || r.from_address);
            if (!people.includes(who)) people.push(who);
        });
        const labels = [...new Set(list.flatMap((r) => parseJSON(r.labels, [])))];
        return {
            thread_key: k,
            subject: last.subject || "",
            snippet: String(last.body_text || "").replace(/\s+/g, " ").slice(0, 200),
            date: last.date,
            count: sent.length || list.length,
            has_draft: list.some((r) => r.is_draft),
            unread: list.some((r) => !r.is_read && !r.is_draft),
            starred: list.some((r) => r.is_starred),
            important: list.some((r) => r.is_important),
            has_attachment: list.some((r) => parseJSON(r.attachments, []).length > 0),
            labels,
            people,
            to: folder === "sent" || folder === "drafts" || folder === "scheduled" ? parseJSON(last.to_list, []).map((a) => a.name || a.address) : null,
            snoozed_until: list.find((r) => r.snoozed_until)?.snoozed_until || null,
            scheduled_at: last.status === "scheduled" ? last.scheduled_at : null,
            failed: list.some((r) => r.status === "failed"),
            in_inbox: list.some((r) => r.in_inbox),
            draft_id: folder === "drafts" ? last.message_id : null,
        };
    }).filter(Boolean);
};

const GetMailbox = async (req, reply) => {
    try {
        await ensureTables(); startScheduler();
        const user = getAuthUser(req);
        if (!user.id) return fail(reply, "Please sign in");
        const { folder = "inbox", label, q = "", page = 0 } = body(req);
        const where = ["b.user_id = ?"]; const params = [user.id];
        if (label) { where.push("b.labels LIKE ? AND b.is_trashed = 0"); params.push(like(JSON.stringify(String(label)))); }
        else where.push(q && folder === "inbox" ? "b.is_trashed = 0 AND b.is_spam = 0" : FOLDERS[folder] || FOLDERS.inbox);
        const s = parseSearch(q);
        where.push(...s.where); params.push(...s.params);
        const rows = await excuteQuery(
            `SELECT b.thread_key, MAX(COALESCE(m.date_sent, m.date_created)) AS d
             FROM mail_box b JOIN mail_messages m ON m.id = b.message_id
             WHERE ${where.join(" AND ")} GROUP BY b.thread_key ORDER BY d DESC LIMIT 5000`,
            params
        );
        const p = Math.max(0, parseInt(page, 10) || 0);
        const keys = rows.slice(p * PAGE, p * PAGE + PAGE).map((r) => r.thread_key);
        const threads = await summarizeThreads(user.id, keys, label ? "label" : folder);
        return ok(reply, { threads, total: rows.length, page: p, page_size: PAGE });
    } catch (e) {
        console.error("[Mail] GetMailbox", e);
        return fail(reply, "Could not load mail", { data: { threads: [], total: 0 } });
    }
};

const GetMailThread = async (req, reply) => {
    try {
        await ensureTables();
        const user = getAuthUser(req);
        const { thread_key, include_trashed } = body(req);
        const rows = await excuteQuery(
            `SELECT b.id AS box_id, b.is_read, b.is_starred, b.is_important, b.is_draft, b.is_spam, b.is_trashed, b.in_inbox, b.labels, b.snoozed_until,
                    m.id, m.thread_key, m.from_user_id, m.from_address, m.from_name, m.to_list, m.cc_list, m.bcc_list, m.subject, m.body_html,
                    m.attachments, m.status, m.send_error, m.scheduled_at, m.is_external, COALESCE(m.date_sent, m.date_created) AS date, m.in_reply_to
             FROM mail_box b JOIN mail_messages m ON m.id = b.message_id
             WHERE b.user_id = ? AND b.thread_key = ? ${include_trashed ? "" : "AND b.is_trashed = 0"}
             ORDER BY date ASC, m.id ASC`,
            [user.id, String(thread_key || "")]
        );
        if (!rows.length) return fail(reply, "This conversation was not found", { code: "not_found" });
        await excuteQuery("UPDATE mail_box SET is_read = 1 WHERE user_id = ? AND thread_key = ? AND is_read = 0", [user.id, String(thread_key)]);
        const messages = rows.map((r) => ({
            id: r.id, thread_key: r.thread_key, mine: Number(r.from_user_id) === Number(user.id),
            from: { address: r.from_address, name: r.from_name || "" },
            to: parseJSON(r.to_list, []), cc: parseJSON(r.cc_list, []),
            // Bcc is only ever shown to the person who sent the mail
            bcc: Number(r.from_user_id) === Number(user.id) ? parseJSON(r.bcc_list, []) : [],
            subject: r.subject || "", html: r.body_html || "", attachments: parseJSON(r.attachments, []), date: r.date,
            status: r.status, send_error: r.send_error, scheduled_at: r.scheduled_at, is_external: !!r.is_external,
            is_draft: !!r.is_draft, is_starred: !!r.is_starred, is_important: !!r.is_important, was_unread: !r.is_read,
            labels: parseJSON(r.labels, []), is_spam: !!r.is_spam, is_trashed: !!r.is_trashed, in_inbox: !!r.in_inbox,
        }));
        notify(user.id, "mail_changed", { thread_key });
        return ok(reply, { thread_key, subject: messages.find((m) => !m.is_draft)?.subject || messages[0].subject, messages });
    } catch (e) {
        console.error("[Mail] GetMailThread", e);
        return fail(reply, "Could not open this conversation");
    }
};

/** Builds (or updates) a message row owned by the user from compose fields. */
const upsertOutgoing = async (user, d, status) => {
    const to = parseList(d.to); const cc = parseList(d.cc); const bcc = parseList(d.bcc);
    const bad = [...to.bad, ...cc.bad, ...bcc.bad];
    if (bad.length) throw Object.assign(new Error(`These addresses aren't valid: ${bad.slice(0, 3).join(", ")}`), { user: true });
    if (status !== "draft" && !to.list.length && !cc.list.length && !bcc.list.length) throw Object.assign(new Error("Add at least one recipient"), { user: true });
    if (to.list.length + cc.list.length + bcc.list.length > 200) throw Object.assign(new Error("Too many recipients (200 at most)"), { user: true });

    if (status !== "draft") {
        const all = [...to.list, ...cc.list, ...bcc.list].map((a) => a.address);
        const found = await usersByAddress(all);
        const elsewhere = await otherWorkspaces(all.filter((a) => isInternal(a) && !found.has(a)));
        const elsewhereSet = new Set([...elsewhere.values()].flatMap((x) => x.addresses));
        // A company-domain address nobody in GBT Office has may still be a real mailbox (for example in Google
        // Workspace), so it is sent out like any outside address when outside mail is set up
        const missing = all.filter((a) => isInternal(a) && !found.has(a) && !elsewhereSet.has(a));
        if (missing.length && !transport.canSend()) {
            throw Object.assign(new Error(`No GBT Office user has the address ${missing[0]}. Pick the person from the list that appears as you type their name, or ask an Admin to save this address as the email on their profile.`), { user: true });
        }
        // Candidates write to the staff on their application (and to outside addresses), not to everyone at GBT
        if (Number(user.type) === 5) {
            const okIds = new Set(await require("../Portal/Portal").contactIdsOf(user.id));
            const blocked = [...found.values()].find((u) => !okIds.has(Number(u.id)) && Number(u.id) !== Number(user.id));
            if (blocked || elsewhereSet.size) throw Object.assign(new Error("You can email the people working on your application."), { user: true });
        }
        if (all.some((a) => !found.has(a) && !elsewhereSet.has(a)) && !transport.canSend()) {
            throw Object.assign(new Error("Sending to outside addresses isn't set up on the server yet. Ask your admin to add the SMTP settings, or send to GBT addresses only."), { user: true });
        }
    }

    const html = cleanMailHtml(d.html);
    const attachments = cleanAttachments(d.attachments);
    const subject = String(d.subject || "").slice(0, 998);
    const fromName = user.name;

    // Replying keeps the conversation together
    let threadKey = null; let inReplyTo = null; let refs = null;
    if (d.reply_to_message_id) {
        const [p] = await excuteQuery(
            `SELECT m.thread_key, m.message_id, m.refs FROM mail_messages m JOIN mail_box b ON b.message_id = m.id AND b.user_id = ? WHERE m.id = ?`,
            [user.id, parseInt(d.reply_to_message_id, 10)]
        );
        if (p) { threadKey = p.thread_key; inReplyTo = p.message_id; refs = [p.refs, p.message_id].filter(Boolean).join(" ").slice(-4000); }
    }

    let id = d.draft_id ? parseInt(d.draft_id, 10) : null;
    if (id) {
        const [own] = await excuteQuery(
            "SELECT m.id, m.thread_key FROM mail_messages m JOIN mail_box b ON b.message_id = m.id AND b.user_id = ? WHERE m.id = ? AND m.from_user_id = ? AND m.status IN ('draft','scheduled')",
            [user.id, id, user.id]
        );
        if (!own) id = null; else threadKey = threadKey || own.thread_key;
    }
    threadKey = threadKey || newKey();
    const fields = [threadKey, JSON.stringify(to.list), JSON.stringify(cc.list), JSON.stringify(bcc.list), subject, html, toText(html), JSON.stringify(attachments), inReplyTo, refs];
    if (id) {
        await excuteQuery(
            `UPDATE mail_messages SET thread_key = ?, to_list = ?, cc_list = ?, bcc_list = ?, subject = ?, body_html = ?, body_text = ?, attachments = ?,
                in_reply_to = COALESCE(?, in_reply_to), refs = COALESCE(?, refs), status = ?, scheduled_at = ?, from_name = ?, date_created = NOW() WHERE id = ?`,
            [...fields, status, d.scheduled_at || null, fromName, id]
        );
        await excuteQuery("UPDATE mail_box SET thread_key = ?, is_draft = ?, is_scheduled = ? WHERE user_id = ? AND message_id = ?",
            [threadKey, status === "draft" ? 1 : 0, status === "scheduled" ? 1 : 0, user.id, id]);
    } else {
        const r = await excuteQuery(
            `INSERT INTO mail_messages (thread_key, to_list, cc_list, bcc_list, subject, body_html, body_text, attachments, in_reply_to, refs, status, scheduled_at,
                from_user_id, from_address, from_name, message_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [...fields, status, d.scheduled_at || null, user.id, addressOf(user.username), fromName, newMessageId()]
        );
        id = r.insertId;
        await excuteQuery("INSERT INTO mail_box (user_id, message_id, thread_key, is_draft, is_scheduled, is_read) VALUES (?, ?, ?, ?, ?, 1)",
            [user.id, id, threadKey, status === "draft" ? 1 : 0, status === "scheduled" ? 1 : 0]);
    }
    return { id, thread_key: threadKey };
};

const SendMail = async (req, reply) => {
    try {
        await ensureTables(); startScheduler();
        const user = getAuthUser(req);
        if (!user.id) return fail(reply, "Please sign in");
        const d = body(req);
        let when = null;
        if (d.scheduled_at) {
            when = new Date(d.scheduled_at);
            if (Number.isNaN(when.getTime())) return fail(reply, "The scheduled time is not valid");
            if (when.getTime() < Date.now() + 30000) when = null;
            else if (when.getTime() > Date.now() + 365 * 86400000) return fail(reply, "You can schedule up to a year ahead");
        }
        const row = await upsertOutgoing(user, { ...d, scheduled_at: when }, when ? "scheduled" : "sending");
        if (when) {
            if (!tenant.isMain()) await workspaces.ensure().then(() => mainQuery("INSERT INTO workspace_mail_due (workspace_id, due_at) VALUES (?, ?)", [tenant.current().id, when]));
            notify(user.id, "mail_changed", { thread_key: row.thread_key });
            return ok(reply, { ...row, scheduled_at: when }, "Send scheduled");
        }
        const r = await deliver(row.id);
        if (!r.ok) return ok(reply, { ...row, warning: r.error }, `Delivered inside GBT, but sending outside failed: ${r.error}`);
        return ok(reply, row, "Message sent");
    } catch (e) {
        if (e.user) return fail(reply, e.message);
        console.error("[Mail] SendMail", e);
        return fail(reply, "Could not send the message");
    }
};

const SaveMailDraft = async (req, reply) => {
    try {
        await ensureTables();
        const user = getAuthUser(req);
        if (!user.id) return fail(reply, "Please sign in");
        const row = await upsertOutgoing(user, body(req), "draft");
        notify(user.id, "mail_changed", { thread_key: row.thread_key });
        return ok(reply, { draft_id: row.id, thread_key: row.thread_key }, "Draft saved");
    } catch (e) {
        if (e.user) return fail(reply, e.message);
        console.error("[Mail] SaveMailDraft", e);
        return fail(reply, "Could not save the draft");
    }
};

const GetMailDraft = async (req, reply) => {
    try {
        const user = getAuthUser(req);
        const id = parseInt(body(req).draft_id, 10);
        const [m] = await excuteQuery(
            `SELECT m.* FROM mail_messages m JOIN mail_box b ON b.message_id = m.id AND b.user_id = ? WHERE m.id = ? AND m.from_user_id = ? AND m.status IN ('draft','scheduled')`,
            [user.id, id, user.id]
        );
        if (!m) return fail(reply, "Draft not found");
        // The message this draft replies to, so sending keeps the thread
        const [parent] = m.in_reply_to ? await excuteQuery(
            "SELECT m.id FROM mail_messages m JOIN mail_box b ON b.message_id = m.id AND b.user_id = ? WHERE m.message_id = ? LIMIT 1", [user.id, m.in_reply_to]
        ) : [];
        return ok(reply, {
            draft_id: m.id, thread_key: m.thread_key, to: parseJSON(m.to_list, []), cc: parseJSON(m.cc_list, []), bcc: parseJSON(m.bcc_list, []),
            subject: m.subject || "", html: m.body_html || "", attachments: parseJSON(m.attachments, []), reply_to_message_id: parent?.id || null,
            scheduled_at: m.status === "scheduled" ? m.scheduled_at : null,
        });
    } catch (e) {
        return fail(reply, "Could not open the draft");
    }
};

/** Discard one draft (never touches the rest of its conversation). */
const DeleteMailDraft = async (req, reply) => {
    try {
        await ensureTables();
        const user = getAuthUser(req);
        const id = parseInt(body(req).draft_id, 10);
        const [m] = await excuteQuery(
            "SELECT m.id, m.thread_key FROM mail_messages m JOIN mail_box b ON b.message_id = m.id AND b.user_id = ? WHERE m.id = ? AND m.from_user_id = ? AND m.status IN ('draft','scheduled')",
            [user.id, id, user.id]
        );
        if (!m) return fail(reply, "Draft not found");
        await excuteQuery("DELETE FROM mail_box WHERE message_id = ?", [m.id]);
        await excuteQuery("DELETE FROM mail_messages WHERE id = ?", [m.id]);
        notify(user.id, "mail_changed", { thread_key: m.thread_key });
        return ok(reply, { draft_id: id }, "Draft discarded");
    } catch (e) {
        return fail(reply, "Could not discard the draft");
    }
};

const ACTIONS = {
    read: "is_read = 1", unread: "is_read = 0", unstar: "is_starred = 0",
    important: "is_important = 1", unimportant: "is_important = 0",
    archive: "in_inbox = 0, snoozed_until = NULL", inbox: "in_inbox = 1, is_spam = 0, is_trashed = 0, snoozed_until = NULL",
    trash: "is_trashed = 1, date_trashed = NOW()", untrash: "is_trashed = 0, date_trashed = NULL",
    spam: "is_spam = 1, in_inbox = 0", notspam: "is_spam = 0, in_inbox = IF(in_sent = 1 AND in_inbox = 0, 0, 1)",
    unsnooze: "snoozed_until = NULL",
};

const UpdateMailThreads = async (req, reply) => {
    try {
        await ensureTables();
        const user = getAuthUser(req);
        const { thread_keys, action, value } = body(req);
        const keys = (Array.isArray(thread_keys) ? thread_keys : [thread_keys]).map(String).filter(Boolean).slice(0, 500);
        if (!keys.length) return fail(reply, "Choose at least one conversation");
        const inKeys = `thread_key IN (${keys.map(() => "?").join(",")})`;
        const base = [user.id, ...keys];

        if (ACTIONS[action]) {
            await excuteQuery(`UPDATE mail_box SET ${ACTIONS[action]} WHERE user_id = ? AND ${inKeys} AND is_draft = 0`, base);
            if (action === "untrash" || action === "trash") await excuteQuery(`UPDATE mail_box SET ${ACTIONS[action]} WHERE user_id = ? AND ${inKeys} AND is_draft = 1`, base);
        } else if (action === "star") {
            // Gmail stars the newest message of the conversation
            for (const k of keys) {
                await excuteQuery(
                    `UPDATE mail_box SET is_starred = 1 WHERE id = (SELECT id FROM (SELECT b.id FROM mail_box b JOIN mail_messages m ON m.id = b.message_id
                     WHERE b.user_id = ? AND b.thread_key = ? AND b.is_trashed = 0 ORDER BY COALESCE(m.date_sent, m.date_created) DESC, m.id DESC LIMIT 1) x)`,
                    [user.id, k]
                );
            }
        } else if (action === "snooze") {
            const until = new Date(value);
            if (Number.isNaN(until.getTime()) || until.getTime() < Date.now()) return fail(reply, "Choose a time in the future");
            await excuteQuery(`UPDATE mail_box SET snoozed_until = ?, in_inbox = 1 WHERE user_id = ? AND ${inKeys} AND is_draft = 0`, [until, ...base]);
        } else if (action === "label_add" || action === "label_remove" || action === "move_label") {
            const name = String(value || "").trim().slice(0, 80);
            if (!name) return fail(reply, "Choose a label");
            const rows = await excuteQuery(`SELECT id, labels FROM mail_box WHERE user_id = ? AND ${inKeys}`, base);
            for (const r of rows) {
                const set = new Set(parseJSON(r.labels, []));
                if (action === "label_remove") set.delete(name); else set.add(name);
                await excuteQuery(`UPDATE mail_box SET labels = ?${action === "move_label" ? ", in_inbox = 0" : ""} WHERE id = ?`, [JSON.stringify([...set]), r.id]);
            }
        } else if (action === "delete_forever") {
            const rows = await excuteQuery(`SELECT id, message_id, is_draft FROM mail_box WHERE user_id = ? AND ${inKeys} AND (is_trashed = 1 OR is_spam = 1 OR is_draft = 1)`, base);
            for (const r of rows) {
                await excuteQuery("DELETE FROM mail_box WHERE id = ?", [r.id]);
                const left = await excuteQuery("SELECT 1 FROM mail_box WHERE message_id = ? LIMIT 1", [r.message_id]);
                if (!left.length) await excuteQuery("DELETE FROM mail_messages WHERE id = ? AND status IN ('draft','scheduled','sent','received','failed')", [r.message_id]);
            }
        } else if (action === "cancel_schedule") {
            // Scheduled mail goes back to Drafts
            const rows = await excuteQuery(`SELECT message_id FROM mail_box WHERE user_id = ? AND ${inKeys} AND is_scheduled = 1`, base);
            for (const r of rows) {
                await excuteQuery("UPDATE mail_messages SET status = 'draft', scheduled_at = NULL WHERE id = ? AND status = 'scheduled' AND from_user_id = ?", [r.message_id, user.id]);
                await excuteQuery("UPDATE mail_box SET is_scheduled = 0, is_draft = 1 WHERE user_id = ? AND message_id = ?", [user.id, r.message_id]);
            }
        } else {
            return fail(reply, "Unknown action");
        }
        notify(user.id, "mail_changed", { thread_keys: keys });
        return ok(reply, { thread_keys: keys, action }, "Done");
    } catch (e) {
        console.error("[Mail] UpdateMailThreads", e);
        return fail(reply, "Could not update");
    }
};

const GetMailCounts = async (req, reply) => {
    try {
        await ensureTables(); startScheduler();
        const user = getAuthUser(req);
        const count = async (cond) => (await excuteQuery(
            `SELECT COUNT(DISTINCT b.thread_key) AS n FROM mail_box b WHERE b.user_id = ? AND ${cond}`, [user.id]
        ))[0].n;
        const labels = await excuteQuery("SELECT name, color FROM mail_labels WHERE user_id = ? ORDER BY name", [user.id]);
        const unreadRows = await excuteQuery("SELECT labels FROM mail_box WHERE user_id = ? AND is_read = 0 AND is_trashed = 0 AND labels IS NOT NULL AND labels <> '[]'", [user.id]);
        const labelUnread = {};
        unreadRows.forEach((r) => parseJSON(r.labels, []).forEach((l) => { labelUnread[l] = (labelUnread[l] || 0) + 1; }));
        return ok(reply, {
            inbox: await count(`${FOLDERS.inbox} AND b.is_read = 0`),
            drafts: await count(FOLDERS.drafts),
            spam: await count(`${FOLDERS.spam} AND b.is_read = 0`),
            scheduled: await count(FOLDERS.scheduled),
            snoozed: await count(FOLDERS.snoozed),
            labels: labels.map((l) => ({ ...l, unread: labelUnread[l.name] || 0 })),
        });
    } catch (e) {
        console.error("[Mail] GetMailCounts", e);
        return fail(reply, "Could not load counts", { data: { inbox: 0, labels: [] } });
    }
};

const SaveMailLabel = async (req, reply) => {
    try {
        await ensureTables();
        const user = getAuthUser(req);
        const { name, color, old_name } = body(req);
        const n = String(name || "").trim().slice(0, 80);
        if (!n) return fail(reply, "Label name can't be empty");
        if (/^(inbox|sent|drafts|spam|trash|starred|important|all|scheduled|snoozed)$/i.test(n)) return fail(reply, "That name is used by a built-in folder");
        const c = /^#[0-9a-f]{6}$/i.test(color || "") ? color : null;
        if (old_name && old_name !== n) {
            await excuteQuery("UPDATE mail_labels SET name = ?, color = ? WHERE user_id = ? AND name = ?", [n, c, user.id, old_name]);
            const rows = await excuteQuery("SELECT id, labels FROM mail_box WHERE user_id = ? AND labels LIKE ?", [user.id, like(JSON.stringify(old_name))]);
            for (const r of rows) await excuteQuery("UPDATE mail_box SET labels = ? WHERE id = ?", [JSON.stringify(parseJSON(r.labels, []).map((l) => (l === old_name ? n : l))), r.id]);
        } else {
            await excuteQuery("INSERT INTO mail_labels (user_id, name, color) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE color = VALUES(color)", [user.id, n, c]);
        }
        notify(user.id, "mail_changed", {});
        return ok(reply, { name: n, color: c }, "Label saved");
    } catch (e) {
        if (e.code === "ER_DUP_ENTRY") return fail(reply, "You already have a label with that name");
        return fail(reply, "Could not save the label");
    }
};

const DeleteMailLabel = async (req, reply) => {
    try {
        const user = getAuthUser(req);
        const n = String(body(req).name || "");
        await excuteQuery("DELETE FROM mail_labels WHERE user_id = ? AND name = ?", [user.id, n]);
        const rows = await excuteQuery("SELECT id, labels FROM mail_box WHERE user_id = ? AND labels LIKE ?", [user.id, like(JSON.stringify(n))]);
        for (const r of rows) await excuteQuery("UPDATE mail_box SET labels = ? WHERE id = ?", [JSON.stringify(parseJSON(r.labels, []).filter((l) => l !== n)), r.id]);
        notify(user.id, "mail_changed", {});
        return ok(reply, { name: n }, "Label deleted");
    } catch (e) {
        return fail(reply, "Could not delete the label");
    }
};

const GetMailSettings = async (req, reply) => {
    try {
        await ensureTables();
        const user = getAuthUser(req);
        return ok(reply, {
            ...(await getSettings(user.id)),
            address: addressOf(user.username), name: user.name, domain: DOMAIN(),
            can_send_outside: transport.canSend(), can_receive_outside: transport.canReceive(),
        });
    } catch (e) {
        return fail(reply, "Could not load settings");
    }
};

const SaveMailSettings = async (req, reply) => {
    try {
        await ensureTables();
        const user = getAuthUser(req);
        const d = body(req);
        const undo = [0, 5, 10, 20, 30].includes(Number(d.undo_seconds)) ? Number(d.undo_seconds) : 5;
        await excuteQuery(
            `INSERT INTO mail_settings (user_id, signature_html, undo_seconds, vacation_on, vacation_subject, vacation_html) VALUES (?, ?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE signature_html = VALUES(signature_html), undo_seconds = VALUES(undo_seconds), vacation_on = VALUES(vacation_on),
             vacation_subject = VALUES(vacation_subject), vacation_html = VALUES(vacation_html)`,
            [user.id, cleanMailHtml(d.signature_html || "").slice(0, 10000), undo, d.vacation_on ? 1 : 0, String(d.vacation_subject || "").slice(0, 255), cleanMailHtml(d.vacation_html || "").slice(0, 10000)]
        );
        return ok(reply, await getSettings(user.id), "Settings saved");
    } catch (e) {
        return fail(reply, "Could not save settings");
    }
};

/** People to suggest in To/Cc/Bcc: every colleague plus outside addresses this person has written to or heard from. */
const GetMailContacts = async (req, reply) => {
    try {
        await ensureTables();
        const user = getAuthUser(req);
        let staff = await excuteQuery("SELECT id, username, name, department, type FROM user WHERE status = 1 ORDER BY name");
        // Candidates: only the staff on their application. Staff: candidates only when assigned to them (management: all)
        const Portal = require("../Portal/Portal");
        if (Number(user.type) === 5) { const ok2 = new Set(await Portal.contactIdsOf(user.id)); staff = staff.filter((u) => ok2.has(Number(u.id))); }
        else { const mine = await Portal.candidateIdsFor(user); if (mine) { const set = new Set(mine); staff = staff.filter((u) => Number(u.type) !== 5 || set.has(Number(u.id))); } }
        const out = (staff || []).map((u) => ({ address: addressOf(u.username), name: u.name || u.username, internal: true, user_id: u.id, department: u.department || "" }));
        const seen = new Set(out.map((c) => c.address));
        const recent = await excuteQuery(
            `SELECT m.from_address, m.from_name, m.to_list, m.cc_list, m.from_user_id FROM mail_box b JOIN mail_messages m ON m.id = b.message_id
             WHERE b.user_id = ? ORDER BY m.id DESC LIMIT 400`, [user.id]
        );
        for (const r of recent) {
            const people = Number(r.from_user_id) === Number(user.id) ? [...parseJSON(r.to_list, []), ...parseJSON(r.cc_list, [])] : [{ address: r.from_address, name: r.from_name }];
            for (const p of people) {
                if (p?.address && !seen.has(p.address)) { seen.add(p.address); out.push({ address: p.address, name: p.name || "", internal: false }); }
            }
        }
        return ok(reply, out);
    } catch (e) {
        return fail(reply, "Could not load contacts", { data: [] });
    }
};

/** Outside mail from the catch-all mailbox: each workspace with a recipient gets its copy. */
const routeIncoming = async (p) => {
    const addrs = [...(p.to || []), ...(p.cc || []), ...(p.deliveredTo || [])].map(parseAddress).filter(Boolean).map((a) => a.address).filter(isInternal);
    const seen = new Map();
    for (const a of addrs) {
        const ws = await workspaces.workspaceOfUsername(a.slice(0, -(DOMAIN().length + 1))).catch(() => null);
        if (ws && !seen.has(ws.id)) seen.set(ws.id, ws);
    }
    let n = 0;
    for (const ws of seen.values()) n += await tenant.run(ws, () => receiveExternal(p));
    return n;
};
transport.onIncoming(routeIncoming);
transport.startReceiving();
startScheduler();

module.exports = {
    ensureTables, receiveExternal, routeIncoming, parseSearch, parseList,
    GetMailbox, GetMailThread, SendMail, SaveMailDraft, GetMailDraft, DeleteMailDraft, UpdateMailThreads, GetMailCounts,
    SaveMailLabel, DeleteMailLabel, GetMailSettings, SaveMailSettings, GetMailContacts,
};
