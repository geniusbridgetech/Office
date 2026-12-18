const crypto = require("crypto");
const axios = require("axios");
const { excuteQuery } = require("../../../Database/db");
const tenant = require("../../../Database/tenant");
const workspaces = require("../../../Database/workspaces");
const once = require("../../../Utils/once");
const Notify = require("../../../Utils/Notify");
const { hasTeamAccess } = require("../../../Utils/Security");

/**
 * Payment links (Pipeline → candidate → Fee payments): the candidate pays online with Stripe instead of being sent
 * the company's bank details.
 *
 *  1. Compliance (or management) enters the amount and sends the link. It is emailed and can be copied for WhatsApp.
 *  2. The candidate opens #/Pay/<token> (no login), sees what it is for, and presses Pay. The server makes a Stripe
 *     Checkout page for that moment, so the link itself never expires; it works until it is paid or cancelled.
 *  3. When Stripe says it is paid, the payment is written into pipeline_payments (method "Stripe card" or "Stripe bank (ACH)")
 *     and whoever sent the link is told. Bank (ACH) payments take up to 4 business days to clear: until then the link
 *     shows "Processing". A job checks open links every 5 minutes, so no Stripe webhook has to be set up.
 *
 * The Stripe secret key is saved by an Admin, encrypted (AES-GCM, key made from the server secret), in pay_settings.
 */
const body = (req) => req.body?.data || req.body || {};
const ok = (reply, data, message = "OK") => reply.send({ error: "False", status: 1, message, data });
const fail = (reply, message, code = 200) => reply.code(code).send({ error: "True", status: 0, message });
const clean = (v, n) => String(v ?? "").replace(/\u0000/g, "").trim().slice(0, n);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const nameOf = (u) => clean(u?.name || u?.username || "Staff", 120);
const money = (n) => `$${Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const ensureTables = once(async () => {
    const end = "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci";
    await excuteQuery(`CREATE TABLE IF NOT EXISTS pay_settings (k VARCHAR(40) PRIMARY KEY, v TEXT NULL) ${end}`);
    await excuteQuery(`CREATE TABLE IF NOT EXISTS pipeline_pay_links (
        id INT AUTO_INCREMENT PRIMARY KEY,
        candidate_id INT NOT NULL,
        kind VARCHAR(20) NOT NULL DEFAULT 'UPFRONT',
        amount DECIMAL(12,2) NOT NULL,
        currency VARCHAR(10) NOT NULL DEFAULT 'USD',
        about VARCHAR(200) NULL,
        email VARCHAR(255) NULL,
        token VARCHAR(80) NOT NULL,
        link VARCHAR(500) NULL,
        status VARCHAR(12) NOT NULL DEFAULT 'OPEN',
        problem VARCHAR(300) NULL,
        session_id VARCHAR(120) NULL,
        session_url TEXT NULL,
        session_expires DATETIME NULL,
        intent_id VARCHAR(120) NULL,
        method VARCHAR(40) NULL,
        payment_id INT NULL,
        live TINYINT(1) NOT NULL DEFAULT 0,
        created_by INT NULL,
        created_name VARCHAR(120) NULL,
        created_at DATETIME NULL,
        emailed_at DATETIME NULL,
        opened_at DATETIME NULL,
        paid_at DATETIME NULL,
        UNIQUE KEY uq_ppl_token (token),
        KEY idx_ppl_candidate (candidate_id),
        KEY idx_ppl_status (status)
    ) ${end}`);
});

/* ───────────────────────── the Stripe key, encrypted at rest ───────────────────────── */

const secret = () => crypto.createHash("sha256").update(`gbt-pay:${process.env.JWT_KEY || ""}`).digest();
const seal = (text) => {
    const iv = crypto.randomBytes(12);
    const c = crypto.createCipheriv("aes-256-gcm", secret(), iv);
    const data = Buffer.concat([c.update(String(text), "utf8"), c.final()]);
    return `v1:${iv.toString("base64")}:${c.getAuthTag().toString("base64")}:${data.toString("base64")}`;
};
const unseal = (stored) => {
    try {
        const [v, iv, tag, data] = String(stored || "").split(":");
        if (v !== "v1") return "";
        const d = crypto.createDecipheriv("aes-256-gcm", secret(), Buffer.from(iv, "base64"));
        d.setAuthTag(Buffer.from(tag, "base64"));
        return Buffer.concat([d.update(Buffer.from(data, "base64")), d.final()]).toString("utf8");
    } catch { return ""; }
};
const getVal = async (k) => (await excuteQuery("SELECT v FROM pay_settings WHERE k = ?", [k]))?.[0]?.v || "";
const setVal = (k, v) => excuteQuery("INSERT INTO pay_settings (k, v) VALUES (?, ?) ON DUPLICATE KEY UPDATE v = VALUES(v)", [k, v]);

const METHODS = { both: ["us_bank_account", "card"], ach: ["us_bank_account"], card: ["card"] };
/**
 * Two keys are kept, one for Test mode and one for Real (live) mode, and an Admin switches between them.
 * New links use the mode that is on; each link keeps the mode it was made in, so a test link never takes real money.
 */
const settings = async () => {
    await ensureTables();
    const old = unseal(await getVal("stripe_key")); // the single key from the first version
    if (old) {
        const slot = /^(sk|rk)_live_/.test(old) ? "live" : "test";
        if (!unseal(await getVal(`key_${slot}`))) { await setVal(`key_${slot}`, seal(old)); await setVal(`account_${slot}`, await getVal("account_name")); }
        if (!(await getVal("mode"))) await setVal("mode", slot);
        await setVal("stripe_key", "");
    }
    const keys = { test: unseal(await getVal("key_test")), live: unseal(await getVal("key_live")) };
    let mode = (await getVal("mode")) === "live" ? "live" : "test";
    if (!keys[mode] && keys[mode === "live" ? "test" : "live"]) mode = mode === "live" ? "test" : "live";
    const methods = METHODS[await getVal("methods")] ? await getVal("methods") : "both";
    return {
        key: keys[mode], live: mode === "live", mode, methods,
        account: await getVal(`account_${mode}`),
        has: { test: !!keys.test, live: !!keys.live },
        ends: { test: keys.test.slice(-4), live: keys.live.slice(-4) },
        accounts: { test: await getVal("account_test"), live: await getVal("account_live") },
        /** the key for a link's own mode */
        keyFor: (l) => keys[Number(l?.live) ? "live" : "test"],
    };
};

/* ───────────────────────── Stripe over HTTPS (form-encoded, as Stripe expects) ───────────────────────── */

/** Flattens { a: { b: [1] } } into Stripe's a[b][0]=1 form fields. */
const form = (obj, prefix = "", out = new URLSearchParams()) => {
    for (const [k, v] of Object.entries(obj)) {
        if (v === undefined || v === null) continue;
        const name = prefix ? `${prefix}[${k}]` : k;
        if (typeof v === "object") form(v, name, out); else out.append(name, String(v));
    }
    return out;
};
const stripe = async (key, method, path, data, idem) => {
    const r = await axios({
        method, url: `https://api.stripe.com/v1/${path}`, timeout: 30000,
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/x-www-form-urlencoded", ...(idem ? { "Idempotency-Key": idem } : {}) },
        data: data ? form(data).toString() : undefined,
    });
    return r.data;
};
const stripeWhy = (e) => {
    const st = e.response?.status, m = String(e.response?.data?.error?.message || e.message || "");
    if (st === 401) return "Stripe did not accept the secret key. An Admin can change it in Stripe settings.";
    if (st === 403) return "This Stripe key is not allowed to make payments. Use the secret key (sk_…) or a restricted key with Checkout Sessions write access.";
    if (/payment method type.*us_bank_account|us_bank_account.*not.*(enabled|activated)/i.test(m)) return "Bank (ACH) payments are not turned on in your Stripe account. Turn on ACH Direct Debit in Stripe → Settings → Payment methods, or choose Card only in Stripe settings.";
    if (/activat|not yet.*live|account.*cannot/i.test(m)) return "Your Stripe account is not fully set up yet. Finish the account details in the Stripe Dashboard.";
    return `Stripe could not do this${st ? ` (${st})` : ""}: ${m.slice(0, 160)}`;
};

/* ───────────────────────── writing a payment in once it is paid ───────────────────────── */

const METHOD_NAME = { card: "Stripe card", us_bank_account: "Stripe bank (ACH)", link: "Stripe Link", cashapp: "Stripe Cash App", amazon_pay: "Stripe Amazon Pay" };

/** Records the payment (once) and tells the person who sent the link. */
const markPaid = async (l, intentId, type) => {
    const method = METHOD_NAME[type] || "Stripe";
    const upd = await excuteQuery("UPDATE pipeline_pay_links SET status = 'PAID', problem = NULL, intent_id = ?, method = ?, paid_at = NOW() WHERE id = ? AND status <> 'PAID'", [intentId || null, method, l.id]);
    if (!upd?.affectedRows) return;
    const ins = await excuteQuery(
        `INSERT INTO pipeline_payments (candidate_id, kind, amount, currency, paid_on, method, reference, note, recorded_by, recorded_by_name)
         VALUES (?, ?, ?, 'USD', CURDATE(), ?, ?, ?, NULL, 'Stripe')`,
        [l.candidate_id, l.kind, l.amount, method, intentId || null, `Paid online with the payment link${l.about ? `: ${l.about}` : ""}${l.live ? "" : " (Stripe test mode)"}`]);
    await excuteQuery("UPDATE pipeline_pay_links SET payment_id = ? WHERE id = ?", [ins?.insertId || null, l.id]);
    await excuteQuery("INSERT INTO pipeline_events (candidate_id, event, to_stage, note, user_id, user_name) VALUES (?, 'PAYMENT', NULL, ?, NULL, 'Stripe')",
        [l.candidate_id, `Paid ${money(l.amount)} online (${method})`]).catch(() => { });
    const [c] = await excuteQuery("SELECT name FROM pipeline_candidates WHERE id = ?", [l.candidate_id]).catch(() => []);
    if (l.created_by) {
        await Notify.notify(l.created_by, { title: `${c?.name || "A candidate"} paid ${money(l.amount)}`, message: `Paid online by ${method}. It is recorded in the Pipeline.`, link: "/Pipeline", kind: "payment", sender: "Stripe" }).catch(() => { });
    }
};

/** Asks Stripe about the link's latest Checkout page and updates the link. Returns the fresh row. */
const refresh = async (l, key) => {
    if (!l.session_id || ["PAID", "CANCELLED"].includes(l.status) || !key) return l;
    let s;
    try { s = await stripe(key, "get", `checkout/sessions/${encodeURIComponent(l.session_id)}?expand[]=payment_intent.payment_method`); } catch (e) {
        if (e.response?.status === 404) { await excuteQuery("UPDATE pipeline_pay_links SET session_id = NULL, session_url = NULL WHERE id = ?", [l.id]); }
        return l;
    }
    const pi = s.payment_intent && typeof s.payment_intent === "object" ? s.payment_intent : null;
    const type = pi?.payment_method?.type || "";
    if (s.payment_status === "paid") await markPaid(l, pi?.id || s.payment_intent, type);
    else if (s.status === "complete" && pi && ["requires_payment_method", "canceled"].includes(pi.status) && l.status === "PROCESSING") {
        // the bank payment did not go through: the candidate can try again with the same link
        await excuteQuery("UPDATE pipeline_pay_links SET status = 'FAILED', problem = ?, session_id = NULL, session_url = NULL WHERE id = ?",
            [clean(pi.last_payment_error?.message || "The bank did not complete the payment.", 300), l.id]);
        if (l.created_by) await Notify.notify(l.created_by, { title: "A payment did not go through", message: `${money(l.amount)} bank payment failed. The candidate can pay again with the same link.`, link: "/Pipeline", kind: "payment", sender: "Stripe" }).catch(() => { });
    } else if (s.status === "complete") {
        await excuteQuery("UPDATE pipeline_pay_links SET status = 'PROCESSING', problem = NULL, method = ? WHERE id = ? AND status IN ('OPEN', 'FAILED')", [METHOD_NAME[type] || null, l.id]);
    } else if (s.status === "expired") {
        await excuteQuery("UPDATE pipeline_pay_links SET session_id = NULL, session_url = NULL WHERE id = ?", [l.id]);
    }
    return (await excuteQuery("SELECT * FROM pipeline_pay_links WHERE id = ?", [l.id]))[0] || l;
};

/* ───────────────────────── staff side (login required) ───────────────────────── */

const canSend = (u) => hasTeamAccess(u, "COMPLIANCE");
const view = (l) => ({
    id: l.id, kind: l.kind, amount: Number(l.amount), currency: l.currency, about: l.about || "", email: l.email || "", link: l.link || "",
    status: l.status, problem: l.problem || "", method: l.method || "", live: !!Number(l.live), created_name: l.created_name || "",
    created_at: l.created_at || null,
    emailed: !!l.emailed_at, opened: !!l.opened_at, paid_at: l.paid_at || null,
});

/** Where the candidate's link points: the address staff are using (checked), else the live Office. */
const linkBase = (origin) => {
    try {
        const u = new URL(String(origin || ""));
        const host = u.hostname.toLowerCase();
        const okHost = host === "localhost" || host === "127.0.0.1" || host === "geniusbridgetech.com" || host.endsWith(".geniusbridgetech.com")
            || (process.env.PUBLIC_WEB_HOST && host === process.env.PUBLIC_WEB_HOST.toLowerCase());
        if ((u.protocol === "https:" || u.protocol === "http:") && okHost) return `${u.origin}${u.pathname.replace(/[^/]*$/, "")}`;
    } catch { /* fall back */ }
    return "https://office.geniusbridgetech.com/";
};

/** The candidate's links, and whether Stripe is ready. */
const PayLinks = async (req, reply) => {
    const u = req.userdata;
    if (!canSend(u)) return fail(reply, "Only Compliance, Managers, HR and Admin can see payment links.", 403);
    const s = await settings();
    const id = parseInt(body(req).candidate_id, 10) || 0;
    let rows = await excuteQuery(`SELECT * FROM pipeline_pay_links WHERE candidate_id = ? ORDER BY id DESC LIMIT 30`, [id]);
    // a link waiting for Stripe is checked when someone looks at it
    if ((s.has.test || s.has.live) && rows.some((l) => l.session_id && ["OPEN", "PROCESSING", "FAILED"].includes(l.status))) {
        for (const l of rows) if (l.session_id && ["OPEN", "PROCESSING", "FAILED"].includes(l.status)) await refresh(l, s.keyFor(l)).catch(() => { });
        rows = await excuteQuery(`SELECT * FROM pipeline_pay_links WHERE candidate_id = ? ORDER BY id DESC LIMIT 30`, [id]);
    }
    return ok(reply, { ready: !!s.key, live: s.live, methods: s.methods, admin: Number(u.type) === 1, links: rows.map(view) });
};

/** The latest links for every candidate (the Stripe payments page). Links waiting for Stripe are checked first. */
const PayLinksRecent = async (req, reply) => {
    const u = req.userdata;
    if (!canSend(u)) return fail(reply, "Only Compliance, Managers, HR and Admin can see payment links.", 403);
    const s = await settings();
    const q = `SELECT l.*, c.name AS candidate_name FROM pipeline_pay_links l LEFT JOIN pipeline_candidates c ON c.id = l.candidate_id ORDER BY l.id DESC LIMIT 100`;
    let rows = await excuteQuery(q);
    const open = rows.filter((l) => l.session_id && ["OPEN", "PROCESSING"].includes(l.status));
    if (open.length) { for (const l of open.slice(0, 10)) await refresh(l, s.keyFor(l)).catch(() => { }); rows = await excuteQuery(q); }
    return ok(reply, { ready: !!s.key, live: s.live, admin: Number(u.type) === 1, links: rows.map((l) => ({ ...view(l), candidate_id: l.candidate_id, candidate_name: l.candidate_name || "" })) });
};

/** Candidates to pick from on the Stripe payments page (name, email or phone). */
const PayCandidates = async (req, reply) => {
    const u = req.userdata;
    if (!canSend(u)) return fail(reply, "Only Compliance, Managers, HR and Admin can send payment links.", 403);
    const q = clean(body(req).q, 80);
    if (q.length < 2) return ok(reply, { candidates: [] });
    const like = `%${q.replace(/[%_\\]/g, "")}%`;
    const rows = await excuteQuery(
        "SELECT id, name, email, phone, stage FROM pipeline_candidates WHERE name LIKE ? OR email LIKE ? OR phone LIKE ? ORDER BY (stage IN ('DROPPED', 'COMPLETED')), id DESC LIMIT 12",
        [like, like, like]).catch(() => []);
    return ok(reply, { candidates: (rows || []).map((r) => ({ id: r.id, name: r.name || "", email: r.email || "", phone: r.phone || "", stage: r.stage || "" })) });
};

/** Makes a link (and emails it when asked). */
const PayLinkCreate = async (req, reply) => {
    const u = req.userdata;
    if (!canSend(u)) return fail(reply, "Only Compliance, Managers, HR and Admin can send payment links.", 403);
    const s = await settings();
    if (!s.key) return fail(reply, "Stripe is not set up yet. An Admin can add the Stripe key in Stripe settings.");
    const d = body(req);
    const [c] = await excuteQuery("SELECT id, name, email FROM pipeline_candidates WHERE id = ?", [parseInt(d.candidate_id, 10) || 0]);
    if (!c) return fail(reply, "Candidate not found.", 404);
    const amount = Math.round(Number(d.amount) * 100) / 100;
    if (!(amount >= 1) || amount > 50000) return fail(reply, "Enter an amount between $1 and $50,000.");
    const kind = String(d.kind || "").toUpperCase() === "PLACEMENT" ? "PLACEMENT" : "UPFRONT";
    const about = clean(d.about, 200) || (kind === "PLACEMENT" ? "Placement fee" : "Program fee");
    const email = clean(d.email || c.email, 255).toLowerCase();
    if (d.send_email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail(reply, "Enter the candidate's email address, or turn off Email it.");
    const token = `${parseInt(tenant.current().id, 10) || 1}.${crypto.randomBytes(24).toString("hex")}`;
    const link = `${linkBase(d.origin)}#/Pay/${token}`;
    const ins = await excuteQuery(
        `INSERT INTO pipeline_pay_links (candidate_id, kind, amount, currency, about, email, token, link, status, live, created_by, created_name, created_at)
         VALUES (?, ?, ?, 'USD', ?, ?, ?, ?, 'OPEN', ?, ?, ?, NOW())`,
        [c.id, kind, amount, about, email || null, token, link, s.live ? 1 : 0, u.id, nameOf(u)]);
    await excuteQuery("INSERT INTO pipeline_events (candidate_id, event, to_stage, note, user_id, user_name) VALUES (?, 'PAY_LINK', NULL, ?, ?, ?)",
        [c.id, `Payment link for ${money(amount)} made (${about})`, u.id, nameOf(u)]).catch(() => { });

    let emailed = false, emailError = "";
    if (d.send_email) {
        const transport = require("../Office/MailTransport");
        if (!transport.canSend()) emailError = "Outside email is not set up on the server, so copy the link and send it yourself.";
        else {
            const first = esc(String(c.name || "").split(/\s+/)[0] || "there");
            const html = `<p>Hi ${first},</p>
<p>Here is your secure payment link for <b>${esc(about)}</b>: <b>${money(amount)}</b>.</p>
<p><a href="${esc(link)}" style="display:inline-block;padding:11px 20px;background:#4a154b;color:#fff;border-radius:6px;text-decoration:none;font-weight:bold">Pay ${money(amount)}</a></p>
<p>You can pay from your bank account (ACH) or by card. The payment is handled by Stripe; Genius Bridge Technologies never sees your card or bank login.</p>
<p>Or copy this address into your browser:<br>${esc(link)}</p>
<p>Thank you,<br>${esc(nameOf(u))}<br>Genius Bridge Technologies, LLC</p>`;
            const text = `Hi ${String(c.name || "").split(/\s+/)[0] || "there"},\n\nHere is your secure payment link for ${about}: ${money(amount)}.\n${link}\n\nYou can pay from your bank account (ACH) or by card. The payment is handled by Stripe.\n\nThank you,\n${nameOf(u)}\nGenius Bridge Technologies, LLC`;
            const domain = String(process.env.MAIL_DOMAIN || "geniusbridgetech.com").toLowerCase();
            try {
                await transport.send({
                    from: { name: `${nameOf(u)} · Genius Bridge Technologies`, address: `${String(u.username || "office").toLowerCase()}@${domain}` },
                    to: [{ address: email }], cc: [], bcc: [], headerTo: [{ address: email, name: c.name }],
                    subject: `Your payment link: ${about} (${money(amount)})`, html, text,
                });
                emailed = true;
                await excuteQuery("UPDATE pipeline_pay_links SET emailed_at = NOW() WHERE id = ?", [ins.insertId]);
            } catch (e) { emailError = "The email could not be sent. Copy the link and send it yourself."; req.log.error({ err: e.message }, "payLinkCreate email"); }
        }
    }
    return ok(reply, { id: ins.insertId, link, emailed, email_error: emailError }, emailed ? `Payment link emailed to ${email}.` : "Payment link made. Copy it and send it to the candidate.");
};

/** Stops a link that has not been paid. */
const PayLinkCancel = async (req, reply) => {
    const u = req.userdata;
    if (!canSend(u)) return fail(reply, "Only Compliance, Managers, HR and Admin can cancel payment links.", 403);
    await ensureTables();
    const id = parseInt(body(req).id, 10) || 0;
    const [l] = await excuteQuery("SELECT * FROM pipeline_pay_links WHERE id = ?", [id]);
    if (!l) return fail(reply, "Link not found.");
    if (l.status === "PAID") return fail(reply, "This link is already paid.");
    if (l.status === "PROCESSING") return fail(reply, "The candidate has already paid from their bank and it is clearing. It cannot be cancelled here; refund it in Stripe if needed.");
    const s = await settings();
    if (l.session_id && s.keyFor(l)) await stripe(s.keyFor(l), "post", `checkout/sessions/${encodeURIComponent(l.session_id)}/expire`).catch(() => { });
    await excuteQuery("UPDATE pipeline_pay_links SET status = 'CANCELLED', session_id = NULL, session_url = NULL WHERE id = ?", [id]);
    await excuteQuery("INSERT INTO pipeline_events (candidate_id, event, to_stage, note, user_id, user_name) VALUES (?, 'PAY_LINK', NULL, ?, ?, ?)",
        [l.candidate_id, `Payment link for ${money(l.amount)} cancelled`, u.id, nameOf(u)]).catch(() => { });
    return ok(reply, {}, "Link cancelled. It no longer works.");
};

/** Admin: Stripe settings (the key is never sent back, only whether it is set). */
const PaySettings = async (req, reply) => {
    const u = req.userdata;
    if (Number(u.type) !== 1) return fail(reply, "Only an Admin can see the Stripe settings.", 403);
    const s = await settings();
    return ok(reply, { ready: !!s.key, live: s.live, mode: s.mode, methods: s.methods, account: s.account, key_end: s.key ? s.key.slice(-4) : "", has: s.has, ends: s.ends, accounts: s.accounts });
};
const PaySettingsSave = async (req, reply) => {
    const u = req.userdata;
    if (Number(u.type) !== 1) return fail(reply, "Only an Admin can change the Stripe settings.", 403);
    await ensureTables();
    const d = body(req);
    if (METHODS[d.methods]) await setVal("methods", d.methods);
    const before = await settings();
    if (d.remove) {
        const slot = d.remove === "live" || (d.remove === true && before.live) ? "live" : "test";
        await setVal(`key_${slot}`, ""); await setVal(`account_${slot}`, "");
        const other = slot === "live" ? "test" : "live";
        if (before.has[other]) await setVal("mode", other);
        return ok(reply, {}, `${slot === "live" ? "Real" : "Test"} key removed.${before.has[other] ? ` Now in ${other === "live" ? "Real" : "Test"} mode.` : " Payment links stop working until a key is added."}`);
    }
    if (d.mode === "test" || d.mode === "live") {
        if (!before.has[d.mode]) return fail(reply, d.mode === "live" ? "Add the real key (sk_live_…) first, then switch to Real mode." : "Add the test key (sk_test_…) first, then switch to Test mode.");
        await setVal("mode", d.mode);
        return ok(reply, {}, d.mode === "live" ? "Real mode is on: new payment links take real money." : "Test mode is on: new payment links use no real money.");
    }
    const key = clean(d.key, 300);
    if (key) {
        if (/^pk_/.test(key)) return fail(reply, "That is the publishable key (pk_…). Paste the secret key: it starts with sk_live_ (or sk_test_ to try it out).");
        if (!/^(sk|rk)_(live|test)_[A-Za-z0-9]{10,}$/.test(key)) return fail(reply, "That does not look like a Stripe secret key. It starts with sk_live_ or sk_test_.");
        let name = "";
        try {
            await stripe(key, "get", "checkout/sessions?limit=1");
            const acct = await stripe(key, "get", "account").catch(() => null);
            name = clean(acct?.settings?.dashboard?.display_name || acct?.business_profile?.name || "", 120);
        } catch (e) { return fail(reply, stripeWhy(e)); }
        const slot = /_live_/.test(key) ? "live" : "test";
        await setVal(`key_${slot}`, seal(key)); await setVal(`account_${slot}`, name);
        if (!before.has[slot === "live" ? "test" : "live"] || slot === "test" && !before.has.live) await setVal("mode", slot);
        const on = (await settings()).mode;
        return ok(reply, {}, `${slot === "live" ? "Real" : "Test"} key saved${name ? ` (${name})` : ""}. ${on === "live" ? "Real mode is on." : "Test mode is on."}${on !== slot ? ` Switch to ${slot === "live" ? "Real" : "Test"} mode when you are ready.` : ""}`);
    }
    return ok(reply, {}, "Saved.");
};

/* ───────────────────────── the candidate's page (no login; the link is the pass) ───────────────────────── */

const GONE = "This payment link does not work. Ask Genius Bridge Technologies for a new one.";
const findLink = async (token) => {
    const t = String(token || "");
    const m = /^(\d+)\.[a-f0-9]{48}$/.exec(t);
    if (!m) return { message: GONE };
    const ws = await workspaces.byId(parseInt(m[1], 10)).catch(() => null);
    if (!ws || ws.status !== 1) return { message: GONE };
    return tenant.run(ws, async () => {
        await ensureTables();
        const [l] = await excuteQuery("SELECT * FROM pipeline_pay_links WHERE token = ?", [t]);
        if (!l) return { message: GONE };
        if (l.status === "CANCELLED") return { message: "This payment link was cancelled. Ask Genius Bridge Technologies for a new one if you still need to pay." };
        return { l, ws };
    });
};
const publicView = async (l) => {
    const [c] = await excuteQuery("SELECT name FROM pipeline_candidates WHERE id = ?", [l.candidate_id]).catch(() => []);
    return {
        name: String(c?.name || "").split(/\s+/)[0] || "", about: l.about || "Payment", amount: Number(l.amount), currency: "USD",
        status: l.status, problem: l.status === "FAILED" ? (l.problem || "The last payment did not go through.") : "", method: l.method || "", test: !Number(l.live),
        paid_at: l.paid_at || null,
    };
};

const PayInfo = async (req, reply) => {
    const f = await findLink(body(req).token);
    if (f.message) return fail(reply, f.message);
    return tenant.run(f.ws, async () => {
        const s = await settings();
        let l = f.l;
        if (!l.opened_at) await excuteQuery("UPDATE pipeline_pay_links SET opened_at = NOW() WHERE id = ?", [l.id]);
        l = await refresh(l, s.keyFor(l)).catch(() => l);
        return ok(reply, await publicView(l));
    });
};

/** Opens a Stripe Checkout page for the link and returns its address. */
const PayStart = async (req, reply) => {
    const d = body(req);
    const f = await findLink(d.token);
    if (f.message) return fail(reply, f.message);
    return tenant.run(f.ws, async () => {
        const s = await settings();
        const key = s.keyFor(f.l); // the link's own mode: a test link stays a test, whatever mode is on now
        let l = await refresh(f.l, key).catch(() => f.l);
        if (l.status === "PAID") return fail(reply, "This is already paid. Thank you!");
        if (l.status === "PROCESSING") return fail(reply, "Your bank payment is already on its way. It can take up to 4 business days to clear.");
        if (!key) return fail(reply, "Online payment is not available right now. Please contact Genius Bridge Technologies.");
        // a Checkout page made in the last 20 hours is used again, so the candidate cannot open two at once
        if (l.session_id && l.session_url && l.session_expires && new Date(l.session_expires).getTime() > Date.now() + 3600 * 1000) {
            return ok(reply, { url: l.session_url });
        }
        if (l.session_id) await stripe(key, "post", `checkout/sessions/${encodeURIComponent(l.session_id)}/expire`).catch(() => { });
        const back = l.link || `${linkBase("")}#/Pay/${l.token}`;
        const expires = Math.floor(Date.now() / 1000) + 23 * 3600;
        const name = clean(l.about || "Payment", 120);
        try {
            const sess = await stripe(key, "post", "checkout/sessions", {
                mode: "payment",
                payment_method_types: METHODS[s.methods],
                line_items: [{ quantity: 1, price_data: { currency: "usd", unit_amount: Math.round(Number(l.amount) * 100), product_data: { name: `${name} · Genius Bridge Technologies` } } }],
                customer_email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(l.email || "") ? l.email : undefined,
                client_reference_id: `ppl_${f.ws.id}_${l.id}`,
                metadata: { pay_link: String(l.id), workspace: String(f.ws.id), candidate: String(l.candidate_id), kind: l.kind },
                payment_intent_data: { description: `${name} (link ${l.id})`, metadata: { pay_link: String(l.id), workspace: String(f.ws.id) } },
                success_url: `${back}?done=1`,
                cancel_url: back,
                expires_at: expires,
            }, `ppl-${f.ws.id}-${l.id}-${Math.floor(Date.now() / 60000)}`);
            await excuteQuery("UPDATE pipeline_pay_links SET session_id = ?, session_url = ?, session_expires = NOW() + INTERVAL ? SECOND, status = IF(status = 'FAILED', 'OPEN', status) WHERE id = ?",
                [sess.id, sess.url, Math.max(0, expires - Math.floor(Date.now() / 1000)), l.id]);
            return ok(reply, { url: sess.url });
        } catch (e) {
            req.log.error({ err: e.message, status: e.response?.status, stripe: e.response?.data?.error?.message }, "payStart");
            return fail(reply, "Online payment could not be opened right now. Please try again in a few minutes, or contact Genius Bridge Technologies.");
        }
    });
};

/* ───────────────────────── every 5 minutes: check links waiting for Stripe ───────────────────────── */

const work = async () => {
    await ensureTables();
    const waiting = await excuteQuery("SELECT * FROM pipeline_pay_links WHERE session_id IS NOT NULL AND status IN ('OPEN', 'PROCESSING') ORDER BY id LIMIT 50");
    if (!waiting?.length) return;
    const s = await settings();
    for (const l of waiting) if (s.keyFor(l)) await refresh(l, s.keyFor(l)).catch(() => { });
};
let started = false;
const start = () => {
    if (started || process.env.PAY_JOBS === "off") return;
    started = true;
    const tick = async () => {
        try {
            await tenant.run(tenant.main(), work).catch((e) => console.error("[Pay]", e.message));
            for (const ws of await workspaces.all().catch(() => [])) {
                if (Number(ws.id) === tenant.MAIN_ID || !ws.db) continue;
                await tenant.run(ws, work).catch(() => { /* a workspace without the Pipeline */ });
            }
        } catch { /* the database may be restarting */ }
    };
    setInterval(tick, 5 * 60 * 1000).unref?.();
    setTimeout(tick, 60 * 1000).unref?.();
};

module.exports = { PayLinks, PayLinksRecent, PayCandidates, PayLinkCreate, PayLinkCancel, PaySettings, PaySettingsSave, PayInfo, PayStart, start };
