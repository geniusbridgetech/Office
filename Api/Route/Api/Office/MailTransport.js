/**
 * Outside email for GBT Mail. Nothing here runs until the settings exist in Api/.env:
 *
 *   MAIL_DOMAIN=geniusbridgetech.com        addresses are <username>@MAIL_DOMAIN
 *
 *   # Sending (any SMTP provider that lets this account send as every address on the domain:
 *   # Google Workspace / Zoho / Microsoft 365 / Amazon SES / Brevo / your own Postfix)
 *   SMTP_HOST=smtp.example.com
 *   SMTP_PORT=587
 *   SMTP_SECURE=false                       true for port 465
 *   SMTP_USER=...
 *   SMTP_PASS=...
 *
 *   # Receiving: one catch-all mailbox for the domain that GBT checks every minute
 *   IMAP_HOST=imap.example.com
 *   IMAP_PORT=993
 *   IMAP_USER=...
 *   IMAP_PASS=...
 *   IMAP_FOLDER=INBOX
 *   IMAP_DELETE_AFTER=false                 true removes mail from the catch-all box once it is in GBT
 *
 * The passwords stay in the server's .env file only: they are never stored in the database,
 * returned by the API or written to logs.
 */
const env = (k, d = "") => (process.env[k] ?? d);

// A self-hosted mail server (BillionMail) answers on mail.<domain> but shows the certificate issued for
// <domain>. MAIL_TLS_NAME=<domain> accepts that: the certificate must still be a trusted one, and must
// still belong to that name. Without the setting, the certificate has to match the host as usual.
const tlsOptions = () => {
    const name = env("MAIL_TLS_NAME").trim();
    if (!name) return undefined;
    return { checkServerIdentity: (_host, cert) => require("tls").checkServerIdentity(name, cert) };
};

let smtp = null;
const canSend = () => !!(env("SMTP_HOST") && env("SMTP_USER") && env("SMTP_PASS"));
const canReceive = () => !!(env("IMAP_HOST") && env("IMAP_USER") && env("IMAP_PASS"));

const smtpTransport = () => {
    if (!smtp) {
        const nodemailer = require("nodemailer");
        smtp = nodemailer.createTransport({
            host: env("SMTP_HOST"),
            port: Number(env("SMTP_PORT", "587")),
            secure: env("SMTP_SECURE") === "true",
            auth: { user: env("SMTP_USER"), pass: env("SMTP_PASS") },
            tls: tlsOptions(),
            pool: true,
            maxConnections: 3,
        });
    }
    return smtp;
};

const fmt = (list) => (list || []).map((a) => (a.name ? { name: a.name, address: a.address } : a.address));

/** Sends to the outside recipients only (envelope), with the full To/Cc in the headers. */
const send = async (m) => {
    if (!canSend()) throw new Error("Outside email is not set up on the server");
    const envelopeTo = [...m.to, ...m.cc, ...m.bcc].map((a) => a.address);
    if (!envelopeTo.length) return;
    // Hostinger (and most providers) refuse mail "from" an address the logged-in mailbox doesn't own
    // ("553 Sender address rejected"). Each person's address only exists through the catch-all, so the mail
    // goes out from the SMTP mailbox with the person's name, and replies go to the person (Reply-To), which
    // the catch-all brings back into their GBT inbox. SMTP_SEND_AS_USER=true sends from the person's own
    // address instead (only if the provider allows it, e.g. each address is an alias of the mailbox).
    const box = env("SMTP_FROM", env("SMTP_USER")).toLowerCase();
    const asUser = env("SMTP_SEND_AS_USER") === "true" || m.from.address === box;
    const from = asUser ? fmt([m.from])[0] : { name: m.from.name || m.from.address, address: box };
    await smtpTransport().sendMail({
        from,
        replyTo: asUser ? undefined : fmt([m.from])[0],
        to: fmt(m.headerTo),
        cc: m.headerCc?.length ? fmt(m.headerCc) : undefined,
        envelope: { from: asUser ? m.from.address : box, to: envelopeTo },
        subject: m.subject,
        html: m.html,
        text: m.text,
        messageId: m.messageId,
        inReplyTo: m.inReplyTo,
        references: m.references,
        attachments: m.attachments,
    });
};

let handler = null;
const onIncoming = (fn) => { handler = fn; };

let running = false;
let started = false;
const pollOnce = async () => {
    if (running || !handler || !canReceive()) return;
    running = true;
    const { ImapFlow } = require("imapflow");
    const { simpleParser } = require("mailparser");
    const { saveUpload } = require("./common");
    const client = new ImapFlow({
        host: env("IMAP_HOST"), port: Number(env("IMAP_PORT", "993")), secure: env("IMAP_SECURE", "true") !== "false",
        auth: { user: env("IMAP_USER"), pass: env("IMAP_PASS") }, logger: false, tls: tlsOptions(),
    });
    try {
        await client.connect();
        const lock = await client.getMailboxLock(env("IMAP_FOLDER", "INBOX"));
        try {
            const uids = await client.search({ seen: false }, { uid: true });
            for (const uid of (uids || []).slice(0, 100)) {
                const msg = await client.fetchOne(uid, { source: true }, { uid: true });
                if (!msg?.source) continue;
                const p = await simpleParser(msg.source);
                const addrs = (x) => (x ? [].concat(x).flatMap((g) => g.value || []).map((v) => ({ address: v.address, name: v.name })) : []);
                const header = (k) => p.headers.get(k);
                const deliveredTo = [header("delivered-to"), header("x-original-to"), header("envelope-to")]
                    .flat().filter(Boolean).map((v) => (typeof v === "string" ? v : v.text || "")).filter(Boolean);
                const attachments = [];
                for (const a of p.attachments || []) {
                    if (a.contentDisposition === "inline" && a.cid && /^image\//.test(a.contentType)) continue;
                    try { attachments.push(saveUpload(a.content, a.filename || "attachment")); } catch { /* blocked type or too large: skipped */ }
                }
                // Inline images: put them into the HTML as data URLs so they show without remote loading
                let html = p.html || "";
                for (const a of p.attachments || []) {
                    if (a.cid && /^image\//.test(a.contentType) && a.size < 2 * 1024 * 1024) {
                        html = html.split(`cid:${a.cid}`).join(`data:${a.contentType};base64,${a.content.toString("base64")}`);
                    }
                }
                const spamFlag = String(header("x-spam-flag") || "").toUpperCase() === "YES" || /^yes/i.test(String(header("x-spam-status") || ""));
                await handler({
                    from: addrs(p.from)[0], to: addrs(p.to), cc: addrs(p.cc), deliveredTo,
                    subject: p.subject || "", html, text: p.text || "", attachments,
                    messageId: p.messageId || null, inReplyTo: p.inReplyTo || null,
                    references: Array.isArray(p.references) ? p.references.join(" ") : p.references || null,
                    date: p.date || new Date(), spam: spamFlag,
                });
                await client.messageFlagsAdd(uid, ["\\Seen"], { uid: true });
                if (env("IMAP_DELETE_AFTER") === "true") await client.messageDelete(uid, { uid: true });
            }
        } finally {
            lock.release();
        }
        await client.logout();
    } catch (e) {
        console.error("[Mail] Checking outside mail failed:", e.message);
        try { await client.logout(); } catch { /* already closed */ }
    } finally {
        running = false;
    }
};

const startReceiving = () => {
    if (started) return;
    started = true;
    const t = setInterval(pollOnce, Number(env("IMAP_POLL_SECONDS", "60")) * 1000);
    t.unref?.();
    setTimeout(pollOnce, 5000).unref?.();
};

module.exports = { canSend, canReceive, send, onIncoming, startReceiving, pollOnce };
