/**
 * Checks GBT Mail's outside-email settings in Api/.env:
 *   node tests/mail-check.js
 * - DNS: where the domain's mail is delivered (MX)
 * - IMAP: can GBT log in to the catch-all mailbox, and how many unread messages wait there
 * - SMTP: can GBT log in to send
 * Passwords are never printed.
 */
require("dotenv").config({ path: require("path").join(__dirname, "..", ".env") });
const dns = require("dns").promises;
const env = (k, d = "") => process.env[k] ?? d;
const domain = env("MAIL_DOMAIN", "geniusbridgetech.com");

(async () => {
    let bad = 0;
    try {
        const mx = (await dns.resolveMx(domain)).sort((a, b) => a.priority - b.priority);
        console.log(`MX for ${domain}: ${mx.map((m) => m.exchange).join(", ") || "none"}`);
    } catch (e) { console.log(`MX lookup failed: ${e.message}`); bad++; }

    if (!(env("IMAP_HOST") && env("IMAP_USER") && env("IMAP_PASS"))) {
        console.log("IMAP: NOT SET (IMAP_HOST / IMAP_USER / IMAP_PASS missing) -> outside mail is never received"); bad++;
    } else {
        const { ImapFlow } = require("imapflow");
        const c = new ImapFlow({
            host: env("IMAP_HOST"), port: Number(env("IMAP_PORT", "993")), secure: env("IMAP_SECURE", "true") !== "false",
            auth: { user: env("IMAP_USER"), pass: env("IMAP_PASS") }, logger: false,
        });
        try {
            await c.connect();
            const st = await c.status(env("IMAP_FOLDER", "INBOX"), { messages: true, unseen: true });
            console.log(`IMAP: OK  ${env("IMAP_USER")}  ${st.messages} messages, ${st.unseen} unread (GBT imports the unread ones)`);
            await c.logout();
        } catch (e) { console.log(`IMAP: FAILED  ${e.responseText || e.message}`); bad++; }
    }

    if (!(env("SMTP_HOST") && env("SMTP_USER") && env("SMTP_PASS"))) {
        console.log("SMTP: NOT SET -> mail to outside addresses is not sent"); bad++;
    } else {
        const t = require("nodemailer").createTransport({
            host: env("SMTP_HOST"), port: Number(env("SMTP_PORT", "587")), secure: env("SMTP_SECURE") === "true",
            auth: { user: env("SMTP_USER"), pass: env("SMTP_PASS") },
        });
        try { await t.verify(); console.log(`SMTP: OK  ${env("SMTP_USER")}`); }
        catch (e) { console.log(`SMTP: FAILED  ${e.message}`); bad++; }
    }
    process.exit(bad ? 1 : 0);
})();
