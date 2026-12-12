const crypto = require("crypto");
const { excuteQuery } = require("../../../Database/db");
const once = require("../../../Utils/once");
const tenant = require("../../../Database/tenant");
const { ok, bad, clean, num, int, day } = require("./common");

/**
 * More of the restaurant point of sale (the screens beside Billing):
 *   restaurant_payment_methods  how guests can pay (Cash, UPI… and the outlet's own); a code never changes once used
 *   restaurant_stations         kitchen stations (Tandoor, Bar…); a menu category sends its dishes to one
 *   restaurant_captains         staff who take orders on the floor but cannot bill, cancel or see the money
 *   restaurant_wallet           money a customer keeps with the outlet (signed: + added, − used on a bill)
 *   restaurant_expenses         the outlet's daily spends
 *   restaurant_day_ends         the day closed: cash counted against what the system expected
 *   restaurant_purchases        a supplier's bill for stock received; restaurant_purchase_payments pays it off
 *   restaurant_qr_orders        orders guests place from the QR menu, until the staff accept or reject them
 * Restaurant.js calls ensureMore() from its own ensure, so every screen finds these tables.
 */
const T = (sql) => excuteQuery(`${sql} ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
const add = (sql) => excuteQuery(sql).catch((e) => { if (!["ER_DUP_FIELDNAME", "ER_DUP_KEYNAME"].includes(e.code)) throw e; });

const DEFAULT_PAYMENTS = [["cash", "Cash"], ["upi", "UPI"], ["card", "Card"], ["zomato", "Zomato"], ["swiggy", "Swiggy"], ["other", "Other"]];

const ensureMore = once(async () => {
    await T(`CREATE TABLE IF NOT EXISTS restaurant_payment_methods (
        id INT AUTO_INCREMENT PRIMARY KEY, code VARCHAR(20) NOT NULL, name VARCHAR(30) NOT NULL,
        active TINYINT(1) NOT NULL DEFAULT 1, sort INT NOT NULL DEFAULT 0, UNIQUE KEY uq_pm_code (code))`);
    const [{ n }] = await excuteQuery("SELECT COUNT(*) AS n FROM restaurant_payment_methods");
    if (!Number(n)) for (const [i, [code, name]] of DEFAULT_PAYMENTS.entries()) await excuteQuery("INSERT IGNORE INTO restaurant_payment_methods (code, name, sort) VALUES (?, ?, ?)", [code, name, i]);
    await T(`CREATE TABLE IF NOT EXISTS restaurant_stations (
        id INT AUTO_INCREMENT PRIMARY KEY, name VARCHAR(40) NOT NULL, sort INT NOT NULL DEFAULT 0, UNIQUE KEY uq_station (name))`);
    await T(`CREATE TABLE IF NOT EXISTS restaurant_captains (user_id INT PRIMARY KEY, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`);
    await T(`CREATE TABLE IF NOT EXISTS restaurant_wallet (
        id INT AUTO_INCREMENT PRIMARY KEY, phone VARCHAR(20) NOT NULL, name VARCHAR(80) NULL, amount DECIMAL(10,2) NOT NULL,
        method VARCHAR(20) NULL, order_id INT NULL, note VARCHAR(200) NULL, created_by INT NULL, created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        KEY idx_wallet_phone (phone), KEY idx_wallet_day (created_at))`);
    await T(`CREATE TABLE IF NOT EXISTS restaurant_expenses (
        id INT AUTO_INCREMENT PRIMARY KEY, day DATE NOT NULL, category VARCHAR(40) NOT NULL, amount DECIMAL(10,2) NOT NULL,
        method VARCHAR(20) NOT NULL DEFAULT 'cash', paid_to VARCHAR(80) NULL, note VARCHAR(200) NULL, created_by INT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP, KEY idx_exp_day (day))`);
    await T(`CREATE TABLE IF NOT EXISTS restaurant_day_ends (
        id INT AUTO_INCREMENT PRIMARY KEY, day DATE NOT NULL, opening_cash DECIMAL(10,2) NOT NULL DEFAULT 0,
        cash_in DECIMAL(10,2) NOT NULL DEFAULT 0, cash_out DECIMAL(10,2) NOT NULL DEFAULT 0, expected DECIMAL(10,2) NOT NULL DEFAULT 0,
        counted DECIMAL(10,2) NOT NULL DEFAULT 0, difference DECIMAL(10,2) NOT NULL DEFAULT 0, sales DECIMAL(12,2) NOT NULL DEFAULT 0,
        summary TEXT NULL, note VARCHAR(200) NULL, closed_by INT NULL, closed_at DATETIME DEFAULT CURRENT_TIMESTAMP, UNIQUE KEY uq_day_end (day))`);
    await T(`CREATE TABLE IF NOT EXISTS restaurant_purchases (
        id INT AUTO_INCREMENT PRIMARY KEY, bill_no VARCHAR(40) NULL, supplier VARCHAR(80) NULL, day DATE NOT NULL,
        total DECIMAL(12,2) NOT NULL DEFAULT 0, paid DECIMAL(12,2) NOT NULL DEFAULT 0, note VARCHAR(200) NULL, created_by INT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP, KEY idx_pur_day (day), KEY idx_pur_supplier (supplier))`);
    await T(`CREATE TABLE IF NOT EXISTS restaurant_purchase_payments (
        id INT AUTO_INCREMENT PRIMARY KEY, purchase_id INT NOT NULL, amount DECIMAL(12,2) NOT NULL, method VARCHAR(20) NOT NULL DEFAULT 'cash',
        day DATE NOT NULL, created_by INT NULL, created_at DATETIME DEFAULT CURRENT_TIMESTAMP, KEY idx_pp_purchase (purchase_id), KEY idx_pp_day (day))`);
    await T(`CREATE TABLE IF NOT EXISTS restaurant_qr_orders (
        id INT AUTO_INCREMENT PRIMARY KEY, guest_key VARCHAR(16) NOT NULL, table_id INT NULL, type VARCHAR(10) NOT NULL DEFAULT 'dine_in',
        customer_name VARCHAR(80) NULL, customer_phone VARCHAR(20) NULL, items TEXT NOT NULL, note VARCHAR(200) NULL,
        total DECIMAL(10,2) NOT NULL DEFAULT 0, status ENUM('new','accepted','rejected') NOT NULL DEFAULT 'new', order_id INT NULL,
        reason VARCHAR(120) NULL, created_at DATETIME DEFAULT CURRENT_TIMESTAMP, decided_at DATETIME NULL,
        UNIQUE KEY uq_qr_key (guest_key), KEY idx_qr_status (status, created_at))`);
    // columns on the point of sale's own tables
    await add("ALTER TABLE restaurant_menu ADD COLUMN variants TEXT NULL");
    await add("ALTER TABLE restaurant_menu ADD COLUMN combo TEXT NULL");
    await add("ALTER TABLE restaurant_order_items ADD COLUMN variant VARCHAR(30) NULL");
    await add("ALTER TABLE restaurant_order_items ADD COLUMN includes VARCHAR(250) NULL");
    await add("ALTER TABLE restaurant_order_items ADD COLUMN ready_at DATETIME NULL");
    await add("ALTER TABLE restaurant_orders ADD COLUMN token INT NULL");
    await add("ALTER TABLE restaurant_orders ADD COLUMN source VARCHAR(10) NULL");
    await add("ALTER TABLE restaurant_orders ADD COLUMN waiter_id INT NULL");
    await add("ALTER TABLE restaurant_categories ADD COLUMN station_id INT NULL");
    await add("ALTER TABLE restaurant_settings ADD COLUMN qr_on TINYINT(1) NOT NULL DEFAULT 0");
    await add("ALTER TABLE restaurant_settings ADD COLUMN qr_key VARCHAR(16) NULL");
    await add("ALTER TABLE restaurant_settings ADD COLUMN qr_takeaway TINYINT(1) NOT NULL DEFAULT 1");
    await add("ALTER TABLE restaurant_stock_moves ADD COLUMN purchase_id INT NULL");
});

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const range = (d) => {
    const from = day(d.from) || today();
    const to = day(d.to) || from;
    return from <= to ? [from, to] : [to, from];
};
const json = (s, dflt) => { try { const v = JSON.parse(s || "null"); return v ?? dflt; } catch { return dflt; } };

/* ---------------------------------------------------------------- who is a captain */

const isCaptain = async (me) => {
    if (!me || me.canDelete) return false;
    const [c] = await excuteQuery("SELECT user_id FROM restaurant_captains WHERE user_id = ?", [me.id]);
    return !!c;
};
const NOT_CAPTAIN = "Captains take orders but cannot do this. Ask a Manager.";

/* ---------------------------------------------------------------- payment methods */

/** Codes a bill can be paid with now: the active methods, and the customer's wallet. */
const payCodes = async () => {
    const rows = await excuteQuery("SELECT code FROM restaurant_payment_methods WHERE active = 1");
    return [...rows.map((r) => r.code), "wallet"];
};
const paymentList = () => excuteQuery("SELECT id, code, name, active, sort FROM restaurant_payment_methods ORDER BY sort, id");

const SaveRestaurantPaymentMethod = async (req, reply, me, d) => {
    if (!me.canDelete) return bad(reply, "Only an Admin or a Manager can change payment methods");
    const name = clean(d.name, 30);
    if (!name) return bad(reply, "Enter the method’s name");
    const id = int(d.id);
    const active = d.active === false || d.active === 0 ? 0 : 1;
    if (id) {
        if (!active) {
            const [{ n }] = await excuteQuery("SELECT COUNT(*) AS n FROM restaurant_payment_methods WHERE active = 1 AND id <> ?", [id]);
            if (!Number(n)) return bad(reply, "Keep at least one payment method on");
        }
        await excuteQuery("UPDATE restaurant_payment_methods SET name = ?, active = ?, sort = ? WHERE id = ?", [name, active, Math.round(num(d.sort, 0, 9999)), id]);
        return ok(reply, null, "Payment method saved");
    }
    const base = name.toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 14) || "pay";
    if (["part", "complimentary", "due", "wallet"].includes(base)) return bad(reply, `${name} is already a way to settle a bill`);
    const [{ next }] = await excuteQuery("SELECT IFNULL(MAX(sort), 0) + 1 AS next FROM restaurant_payment_methods");
    for (let i = 0; i < 20; i++) {
        const code = i ? `${base}${i + 1}` : base;
        const r = await excuteQuery("INSERT IGNORE INTO restaurant_payment_methods (code, name, sort) VALUES (?, ?, ?)", [code, name, next]);
        if (r.affectedRows) return ok(reply, { code }, "Payment method added");
    }
    return bad(reply, "Choose another name");
};

/* ---------------------------------------------------------------- kitchen stations */

const SaveRestaurantStation = async (req, reply, me, d) => {
    if (!me.canDelete) return bad(reply, "Only an Admin or a Manager can change kitchen stations");
    const name = clean(d.name, 40);
    if (!name) return bad(reply, "Enter the station’s name");
    const id = int(d.id);
    try {
        if (id) await excuteQuery("UPDATE restaurant_stations SET name = ? WHERE id = ?", [name, id]);
        else await excuteQuery("INSERT INTO restaurant_stations (name, sort) SELECT ?, IFNULL(MAX(sort), 0) + 1 FROM restaurant_stations", [name]);
    } catch (e) {
        if (e.code === "ER_DUP_ENTRY") return bad(reply, `There is already a station called ${name}`);
        throw e;
    }
    if (Array.isArray(d.categories)) {
        const sid = id || (await excuteQuery("SELECT id FROM restaurant_stations WHERE name = ?", [name]))[0]?.id;
        const cats = d.categories.slice(0, 200).map((c) => int(c)).filter(Boolean);
        await excuteQuery("UPDATE restaurant_categories SET station_id = NULL WHERE station_id = ?", [sid]);
        if (cats.length) await excuteQuery(`UPDATE restaurant_categories SET station_id = ? WHERE id IN (${cats.map(() => "?").join(",")})`, [sid, ...cats]);
    }
    return ok(reply, null, id ? "Station saved" : "Station added");
};

const DeleteRestaurantStation = async (req, reply, me, d) => {
    if (!me.canDelete) return bad(reply, "Only an Admin or a Manager can remove a station");
    await excuteQuery("UPDATE restaurant_categories SET station_id = NULL WHERE station_id = ?", [int(d.id)]);
    await excuteQuery("DELETE FROM restaurant_stations WHERE id = ?", [int(d.id)]);
    return ok(reply, null, "Station removed");
};

/* ---------------------------------------------------------------- captains */

/** Staff of the workspace who could be captains (Admins and Managers already can do everything). */
const GetRestaurantStaff = async (req, reply, me) => {
    if (!me.canDelete) return bad(reply, "Only an Admin or a Manager can manage captains");
    const rows = await excuteQuery(
        `SELECT u.id, u.name, u.username, u.type, (c.user_id IS NOT NULL) AS captain
         FROM user u LEFT JOIN restaurant_captains c ON c.user_id = u.id
         WHERE (u.status <> 2 OR u.status IS NULL) AND u.type IN (2, 4) ORDER BY u.name LIMIT 500`);
    return ok(reply, rows.map((r) => ({ ...r, captain: !!Number(r.captain) })));
};

const SetRestaurantCaptain = async (req, reply, me, d) => {
    if (!me.canDelete) return bad(reply, "Only an Admin or a Manager can manage captains");
    const uid = int(d.user_id);
    const [u] = await excuteQuery("SELECT id, name, type FROM user WHERE id = ? AND (status <> 2 OR status IS NULL)", [uid]);
    if (!u || ![2, 4].includes(int(u.type))) return bad(reply, "Choose a staff member");
    if (d.on) await excuteQuery("INSERT IGNORE INTO restaurant_captains (user_id) VALUES (?)", [uid]);
    else await excuteQuery("DELETE FROM restaurant_captains WHERE user_id = ?", [uid]);
    return ok(reply, null, d.on ? `${u.name} is now a captain` : `${u.name} is no longer a captain`);
};

/* ---------------------------------------------------------------- customer wallet */

const walletBalance = async (phone) => {
    const [r] = await excuteQuery("SELECT IFNULL(SUM(amount), 0) AS bal FROM restaurant_wallet WHERE phone = ?", [phone]);
    return r2(r.bal);
};
/** Takes a bill's wallet part off the customer's balance (called after the bill is saved). */
const useWallet = (phone, amount, orderId, billNo, by) =>
    excuteQuery("INSERT INTO restaurant_wallet (phone, amount, order_id, note, created_by) VALUES (?, ?, ?, ?, ?)", [phone, -r2(amount), orderId, `Bill #${billNo}`, by]);

/** Money a customer leaves with the outlet: { phone, name, amount, method, note }. A negative amount gives money back. */
const AddRestaurantWallet = async (req, reply, me, d, codes) => {
    const phone = clean(d.phone, 20);
    if (phone.replace(/\D/g, "").length < 6) return bad(reply, "Enter the customer’s mobile number");
    const amount = r2(num(d.amount, -1e6, 1e6));
    if (!amount) return bad(reply, "Enter the amount");
    const method = clean(d.method, 20);
    if (!codes.includes(method) || method === "wallet") return bad(reply, "Choose how the money was paid");
    if (amount < 0) {
        if (!me.canDelete) return bad(reply, "Only an Admin or a Manager can give wallet money back");
        if (await walletBalance(phone) + amount < -0.001) return bad(reply, "That is more than the customer’s balance");
    }
    await excuteQuery("INSERT INTO restaurant_wallet (phone, name, amount, method, note, created_by) VALUES (?, ?, ?, ?, ?, ?)",
        [phone, clean(d.name, 80) || null, amount, method, clean(d.note, 200) || (amount > 0 ? "Money added" : "Money given back"), me.id]);
    return ok(reply, { balance: await walletBalance(phone) }, amount > 0 ? `₹${amount} added to the wallet` : `₹${-amount} given back`);
};

const GetRestaurantWallet = async (req, reply, me, d) => {
    const phone = clean(d.phone, 20);
    if (!phone) return bad(reply, "Enter the customer’s mobile number");
    const rows = await excuteQuery(
        `SELECT w.id, w.amount, w.method, w.order_id, w.note, w.created_at, o.bill_no FROM restaurant_wallet w
         LEFT JOIN restaurant_orders o ON o.id = w.order_id WHERE w.phone = ? ORDER BY w.id DESC LIMIT 300`, [phone]);
    return ok(reply, { phone, balance: await walletBalance(phone), rows });
};

/** Wallet balances by phone (for the Customers list). */
const walletBalances = async () => {
    const rows = await excuteQuery(
        `SELECT phone, SUM(amount) AS balance, SUBSTRING_INDEX(GROUP_CONCAT(NULLIF(name, '') ORDER BY id DESC SEPARATOR '\u0001'), '\u0001', 1) AS name, MAX(created_at) AS last
         FROM restaurant_wallet GROUP BY phone`);
    return new Map(rows.map((r) => [r.phone, { balance: r2(r.balance), name: r.name, last: r.last }]));
};

/* ---------------------------------------------------------------- expenses */

const GetRestaurantExpenses = async (req, reply, me, d) => {
    const [from, to] = range(d);
    const rows = await excuteQuery(
        `SELECT e.id, DATE_FORMAT(e.day, '%Y-%m-%d') AS day, e.category, e.amount, e.method, e.paid_to, e.note, e.created_at, u.name AS by_name
         FROM restaurant_expenses e LEFT JOIN user u ON u.id = e.created_by WHERE e.day BETWEEN ? AND ? ORDER BY e.day DESC, e.id DESC LIMIT 2000`, [from, to])
        .catch((e) => { if (e.code !== "ER_NO_SUCH_TABLE") throw e; return excuteQuery("SELECT id, DATE_FORMAT(day, '%Y-%m-%d') AS day, category, amount, method, paid_to, note, created_at, NULL AS by_name FROM restaurant_expenses WHERE day BETWEEN ? AND ? ORDER BY day DESC, id DESC LIMIT 2000", [from, to]); });
    const cats = (await excuteQuery("SELECT DISTINCT category FROM restaurant_expenses ORDER BY category LIMIT 100")).map((r) => r.category);
    return ok(reply, { from, to, rows, categories: cats });
};

const SaveRestaurantExpense = async (req, reply, me, d, codes) => {
    const category = clean(d.category, 40);
    if (!category) return bad(reply, "Choose what the money was spent on");
    const amount = r2(num(d.amount, 0, 1e7));
    if (!amount) return bad(reply, "Enter the amount");
    const method = codes.includes(d.method) && d.method !== "wallet" ? d.method : "cash";
    const dd = day(d.day) || today();
    const vals = [dd, category, amount, method, clean(d.paid_to, 80) || null, clean(d.note, 200) || null];
    const id = int(d.id);
    if (id) {
        const [old] = await excuteQuery("SELECT created_by FROM restaurant_expenses WHERE id = ?", [id]);
        if (!old) return bad(reply, "That expense was removed");
        if (!me.canDelete && int(old.created_by) !== me.id) return bad(reply, "Only an Admin or a Manager can change someone else’s expense");
        await excuteQuery("UPDATE restaurant_expenses SET day = ?, category = ?, amount = ?, method = ?, paid_to = ?, note = ? WHERE id = ?", [...vals, id]);
    } else await excuteQuery("INSERT INTO restaurant_expenses (day, category, amount, method, paid_to, note, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)", [...vals, me.id]);
    return ok(reply, null, id ? "Expense saved" : `Expense of ₹${amount} added`);
};

const DeleteRestaurantExpense = async (req, reply, me, d) => {
    if (!me.canDelete) return bad(reply, "Only an Admin or a Manager can remove an expense");
    await excuteQuery("DELETE FROM restaurant_expenses WHERE id = ?", [int(d.id)]);
    return ok(reply, null, "Expense removed");
};

/* ---------------------------------------------------------------- day end */

/** Spreads paid bills (and split payments) over methods: Map(method → amount). */
const byMethod = (rows) => {
    const m = new Map();
    const put = (k, v) => m.set(k, r2((m.get(k) || 0) + Number(v)));
    rows.forEach((o) => {
        const parts = o.payment === "part" ? json(o.payment_split, null) : null;
        if (Array.isArray(parts)) parts.forEach((p) => put(p.method, p.amount)); else put(o.payment, o.total);
    });
    return m;
};

/** Everything that happened on one day, worked out from the bills, expenses, wallet and supplier payments. */
const daySummary = async (dd) => {
    const next = "DATE_ADD(?, INTERVAL 1 DAY)";
    const [sales] = await excuteQuery(
        `SELECT COUNT(*) AS bills, IFNULL(SUM(total), 0) AS total, IFNULL(SUM(discount), 0) AS discount, IFNULL(SUM(cgst + sgst), 0) AS tax,
                IFNULL(SUM(CASE WHEN status = 'due' THEN total END), 0) AS unpaid, IFNULL(SUM(CASE WHEN payment = 'complimentary' THEN subtotal END), 0) AS complimentary,
                IFNULL(SUM(guests), 0) AS guests
         FROM restaurant_orders WHERE status IN ('paid','due') AND billed_at >= ? AND billed_at < ${next}`, [dd, dd]);
    // money received today, by when it was paid (a bill from an earlier day paid today counts today)
    const paid = await excuteQuery(`SELECT payment, payment_split, total, billed_at < ? AS earlier FROM restaurant_orders WHERE status = 'paid' AND paid_at >= ? AND paid_at < ${next}`, [dd, dd, dd]);
    const received = byMethod(paid.filter((p) => p.payment !== "complimentary"));
    const duesReceived = r2(paid.filter((p) => Number(p.earlier)).reduce((s, p) => s + Number(p.total), 0));
    const wallet = await excuteQuery(`SELECT method, SUM(amount) AS amount FROM restaurant_wallet WHERE method IS NOT NULL AND created_at >= ? AND created_at < ${next} GROUP BY method`, [dd, dd]);
    const expenses = await excuteQuery("SELECT method, category, SUM(amount) AS amount FROM restaurant_expenses WHERE day = ? GROUP BY method, category", [dd]);
    const supplier = await excuteQuery("SELECT method, SUM(amount) AS amount FROM restaurant_purchase_payments WHERE day = ? GROUP BY method", [dd]);
    const [cancelled] = await excuteQuery(`SELECT COUNT(*) AS n, IFNULL(SUM(subtotal), 0) AS amount FROM restaurant_orders WHERE status = 'cancelled' AND closed_at >= ? AND closed_at < ${next}`, [dd, dd]);
    const [running] = await excuteQuery("SELECT COUNT(*) AS n, IFNULL(SUM(subtotal), 0) AS amount FROM restaurant_orders WHERE status = 'open'");
    const cashOf = (rows) => r2(rows.filter((r) => r.method === "cash").reduce((s, r) => s + Number(r.amount), 0));
    const cashIn = r2((received.get("cash") || 0) + cashOf(wallet));
    const cashOut = r2(cashOf(expenses) + cashOf(supplier));
    return {
        day: dd,
        bills: Number(sales.bills), sales: r2(sales.total), discount: r2(sales.discount), tax: r2(sales.tax), unpaid: r2(sales.unpaid),
        complimentary: r2(sales.complimentary), guests: Number(sales.guests),
        received: [...received.entries()].map(([method, amount]) => ({ method, amount })).sort((a, b) => b.amount - a.amount),
        duesReceived,
        wallet: wallet.map((w) => ({ method: w.method, amount: r2(w.amount) })),
        expenses: expenses.map((e) => ({ method: e.method, category: e.category, amount: r2(e.amount) })),
        supplierPaid: supplier.map((s) => ({ method: s.method, amount: r2(s.amount) })),
        cancelled: { n: Number(cancelled.n), amount: r2(cancelled.amount) },
        running: { n: Number(running.n), amount: r2(running.amount) },
        cashIn, cashOut,
    };
};

const GetRestaurantDayEnd = async (req, reply, me, d) => {
    const dd = day(d.day) || today();
    const summary = await daySummary(dd);
    const [closed] = await excuteQuery(
        `SELECT e.*, DATE_FORMAT(e.day, '%Y-%m-%d') AS day, u.name AS by_name FROM restaurant_day_ends e LEFT JOIN user u ON u.id = e.closed_by WHERE e.day = ?`, [dd]);
    const [prev] = await excuteQuery("SELECT counted FROM restaurant_day_ends WHERE day < ? ORDER BY day DESC LIMIT 1", [dd]);
    const past = await excuteQuery(
        `SELECT id, DATE_FORMAT(day, '%Y-%m-%d') AS day, sales, opening_cash, expected, counted, difference, closed_at FROM restaurant_day_ends ORDER BY day DESC LIMIT 60`);
    return ok(reply, { summary, closed: closed ? { ...closed, summary: json(closed.summary, null) } : null, openingSuggested: prev ? r2(prev.counted) : 0, past });
};

const SaveRestaurantDayEnd = async (req, reply, me, d) => {
    const dd = day(d.day) || today();
    const [old] = await excuteQuery("SELECT id FROM restaurant_day_ends WHERE day = ?", [dd]);
    if (old && !me.canDelete) return bad(reply, "This day is already closed. Ask a Manager to close it again.");
    const s = await daySummary(dd);
    const opening = r2(num(d.opening_cash, 0, 1e8));
    const counted = r2(num(d.counted, 0, 1e8));
    const expected = r2(opening + s.cashIn - s.cashOut);
    const vals = [opening, s.cashIn, s.cashOut, expected, counted, r2(counted - expected), s.sales, JSON.stringify(s), clean(d.note, 200) || null, me.id];
    if (old) await excuteQuery("UPDATE restaurant_day_ends SET opening_cash = ?, cash_in = ?, cash_out = ?, expected = ?, counted = ?, difference = ?, sales = ?, summary = ?, note = ?, closed_by = ?, closed_at = NOW() WHERE id = ?", [...vals, old.id]);
    else await excuteQuery("INSERT INTO restaurant_day_ends (opening_cash, cash_in, cash_out, expected, counted, difference, sales, summary, note, closed_by, day) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", [...vals, dd]);
    const diff = r2(counted - expected);
    return ok(reply, { expected, difference: diff }, diff === 0 ? "Day closed. Cash matches." : `Day closed. Cash is ${diff > 0 ? "over" : "short"} by ₹${Math.abs(diff)}`);
};

/* ---------------------------------------------------------------- purchases (suppliers' bills) */

/** Writes the supplier's bill for a stock purchase; called by SaveRestaurantStockEntry. Returns the purchase id or null. */
const recordPurchase = async (d, total, me, codes) => {
    await ensureMore();
    const supplier = clean(d.supplier, 80) || null;
    const billNo = clean(d.bill_no, 40) || null;
    const dd = day(d.bill_day) || today();
    const paid = Math.min(r2(num(d.paid, 0, 1e9)), r2(total));
    const r = await excuteQuery("INSERT INTO restaurant_purchases (bill_no, supplier, day, total, paid, note, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)",
        [billNo, supplier, dd, r2(total), paid, clean(d.note, 200) || null, me.id]);
    if (paid > 0) await excuteQuery("INSERT INTO restaurant_purchase_payments (purchase_id, amount, method, day, created_by) VALUES (?, ?, ?, ?, ?)",
        [r.insertId, paid, codes.includes(d.paid_method) && d.paid_method !== "wallet" ? d.paid_method : "cash", dd, me.id]);
    return r.insertId;
};

const GetRestaurantPurchases = async (req, reply, me, d) => {
    const [from, to] = range(d);
    const where = ["p.day BETWEEN ? AND ?"], args = [from, to];
    const supplier = clean(d.supplier, 80);
    if (supplier) { where.push("p.supplier = ?"); args.push(supplier); }
    if (d.unpaid) where.push("p.paid < p.total");
    const bills = await excuteQuery(
        `SELECT p.id, p.bill_no, p.supplier, DATE_FORMAT(p.day, '%Y-%m-%d') AS day, p.total, p.paid, p.note,
                (SELECT COUNT(*) FROM restaurant_stock_moves m WHERE m.purchase_id = p.id) AS line_count
         FROM restaurant_purchases p WHERE ${where.join(" AND ")} ORDER BY p.day DESC, p.id DESC LIMIT 1000`, args);
    const suppliers = await excuteQuery(
        `SELECT IFNULL(supplier, '') AS supplier, COUNT(*) AS bills, SUM(total) AS total, SUM(paid) AS paid, SUM(total - paid) AS balance, MAX(day) AS last
         FROM restaurant_purchases GROUP BY IFNULL(supplier, '') ORDER BY balance DESC, total DESC LIMIT 300`);
    return ok(reply, { from, to, bills, suppliers });
};

const GetRestaurantPurchase = async (req, reply, me, d) => {
    const [p] = await excuteQuery("SELECT p.*, DATE_FORMAT(p.day, '%Y-%m-%d') AS day FROM restaurant_purchases p WHERE id = ?", [int(d.id)]);
    if (!p) return bad(reply, "That bill was not found");
    const lines = await excuteQuery("SELECT m.qty, m.cost, s.name, s.unit FROM restaurant_stock_moves m JOIN restaurant_stock_items s ON s.id = m.stock_id WHERE m.purchase_id = ? ORDER BY m.id", [p.id]);
    const payments = await excuteQuery("SELECT id, amount, method, DATE_FORMAT(day, '%Y-%m-%d') AS day FROM restaurant_purchase_payments WHERE purchase_id = ? ORDER BY id", [p.id]);
    return ok(reply, { ...p, lines, payments });
};

const PayRestaurantPurchase = async (req, reply, me, d, codes) => {
    const [p] = await excuteQuery("SELECT id, total, paid, supplier FROM restaurant_purchases WHERE id = ?", [int(d.id)]);
    if (!p) return bad(reply, "That bill was not found");
    const left = r2(Number(p.total) - Number(p.paid));
    const amount = r2(num(d.amount, 0, 1e9));
    if (!amount) return bad(reply, "Enter the amount paid");
    if (amount > left + 0.001) return bad(reply, `Only ₹${left} is left to pay on this bill`);
    const method = codes.includes(d.method) && d.method !== "wallet" ? d.method : "cash";
    await excuteQuery("INSERT INTO restaurant_purchase_payments (purchase_id, amount, method, day, created_by) VALUES (?, ?, ?, ?, ?)", [p.id, amount, method, day(d.day) || today(), me.id]);
    await excuteQuery("UPDATE restaurant_purchases SET paid = paid + ? WHERE id = ?", [amount, p.id]);
    return ok(reply, null, `₹${amount} paid${p.supplier ? ` to ${p.supplier}` : ""}`);
};

/* ---------------------------------------------------------------- reports */

const KINDS = ["items", "categories", "tables", "guests", "gst", "credit", "cooktime", "cancelled", "waiters", "recipecost"];

/** One report: { kind, from, to }. Every report returns { columns, rows } so the screen can show and export it the same way. */
const GetRestaurantReports = async (req, reply, me, d) => {
    const kind = KINDS.includes(d.kind) ? d.kind : "items";
    const [from, to] = range(d);
    const w = "o.status IN ('paid','due') AND o.billed_at >= ? AND o.billed_at < DATE_ADD(?, INTERVAL 1 DAY)";
    const a = [from, to];
    let columns, rows;
    if (kind === "items" || kind === "categories") {
        const list = await excuteQuery(
            `SELECT i.name, IFNULL(i.category, 'Other') AS category, SUM(i.qty) AS qty, SUM(i.qty * i.price) AS amount, COUNT(DISTINCT o.id) AS bills
             FROM restaurant_order_items i JOIN restaurant_orders o ON o.id = i.order_id WHERE ${w} GROUP BY i.name, IFNULL(i.category, 'Other') ORDER BY amount DESC`, a);
        if (kind === "items") {
            columns = [["name", "Item"], ["category", "Category"], ["qty", "Qty", "n"], ["bills", "Bills", "n"], ["avg", "Avg price", "r"], ["amount", "Sales", "r"]];
            rows = list.map((x) => ({ ...x, qty: Number(x.qty), avg: r2(x.amount / Math.max(1, x.qty)), amount: r2(x.amount) }));
        } else {
            const m = new Map();
            list.forEach((x) => { const c = m.get(x.category) || { category: x.category, items: 0, qty: 0, amount: 0 }; c.items++; c.qty += Number(x.qty); c.amount = r2(c.amount + Number(x.amount)); m.set(x.category, c); });
            columns = [["category", "Category"], ["items", "Dishes", "n"], ["qty", "Qty", "n"], ["amount", "Sales", "r"]];
            rows = [...m.values()].sort((x, y) => y.amount - x.amount);
        }
    } else if (kind === "tables") {
        columns = [["table", "Table"], ["bills", "Bills", "n"], ["guests", "Guests", "n"], ["amount", "Sales", "r"], ["avg", "Avg bill", "r"]];
        rows = (await excuteQuery(
            `SELECT CASE WHEN o.type = 'dine_in' THEN IFNULL(t.name, 'Table removed') WHEN o.type = 'delivery' THEN 'Delivery' ELSE 'Pick up' END AS \`table\`,
                    COUNT(*) AS bills, IFNULL(SUM(o.guests), 0) AS guests, SUM(o.total) AS amount
             FROM restaurant_orders o LEFT JOIN restaurant_tables t ON t.id = o.table_id WHERE ${w} GROUP BY 1 ORDER BY amount DESC`, a))
            .map((x) => ({ ...x, bills: Number(x.bills), guests: Number(x.guests), amount: r2(x.amount), avg: r2(x.amount / Math.max(1, x.bills)) }));
    } else if (kind === "guests") {
        columns = [["day", "Day", "d"], ["bills", "Dine-in bills", "n"], ["guests", "Guests served", "n"], ["amount", "Dine-in sales", "r"], ["per", "Per guest", "r"]];
        rows = (await excuteQuery(
            `SELECT DATE_FORMAT(o.billed_at, '%Y-%m-%d') AS day, COUNT(*) AS bills, IFNULL(SUM(o.guests), 0) AS guests, SUM(o.total) AS amount
             FROM restaurant_orders o WHERE ${w} AND o.type = 'dine_in' GROUP BY 1 ORDER BY 1`, a))
            .map((x) => ({ ...x, bills: Number(x.bills), guests: Number(x.guests), amount: r2(x.amount), per: x.guests ? r2(x.amount / x.guests) : 0 }));
    } else if (kind === "gst") {
        // each dish's share of the bill after the discount, by its GST rate (only on bills that carried GST)
        const lines = await excuteQuery(
            `SELECT DATE_FORMAT(o.billed_at, '%Y-%m-%d') AS day, i.gst, SUM(i.price * i.qty * (o.subtotal - o.discount) / NULLIF(o.subtotal, 0)) AS taxable
             FROM restaurant_order_items i JOIN restaurant_orders o ON o.id = i.order_id WHERE ${w} AND (o.cgst + o.sgst) > 0 GROUP BY 1, i.gst ORDER BY 1, i.gst`, a);
        columns = [["day", "Day", "d"], ["rate", "GST %", "n"], ["taxable", "Taxable", "r"], ["cgst", "CGST", "r"], ["sgst", "SGST", "r"], ["total", "Total GST", "r"]];
        rows = lines.map((x) => { const t = r2(x.taxable), g = r2(t * Number(x.gst) / 100); return { day: x.day, rate: Number(x.gst), taxable: t, cgst: r2(g / 2), sgst: r2(g / 2), total: g }; });
        const [nogst] = await excuteQuery(`SELECT IFNULL(SUM(o.subtotal - o.discount), 0) AS amount FROM restaurant_orders o WHERE ${w} AND (o.cgst + o.sgst) = 0`, a);
        if (Number(nogst.amount)) rows.push({ day: "", rate: "Bills without GST", taxable: r2(nogst.amount), cgst: 0, sgst: 0, total: 0 });
    } else if (kind === "credit") {
        const due = await excuteQuery(
            `SELECT customer_phone AS phone, SUBSTRING_INDEX(GROUP_CONCAT(NULLIF(customer_name, '') ORDER BY id DESC SEPARATOR '\u0001'), '\u0001', 1) AS name,
                    COUNT(*) AS bills, SUM(total) AS due, MIN(billed_at) AS oldest
             FROM restaurant_orders WHERE status = 'due' GROUP BY customer_phone ORDER BY due DESC`);
        const wallets = await walletBalances();
        const m = new Map(due.map((x) => [x.phone || "", { phone: x.phone || "—", name: x.name || "", bills: Number(x.bills), due: r2(x.due), oldest: x.oldest ? String(x.oldest).slice(0, 10) : "", wallet: 0 }]));
        for (const [phone, wl] of wallets) { if (!wl.balance) continue; const x = m.get(phone) || { phone, name: wl.name || "", bills: 0, due: 0, oldest: "", wallet: 0 }; x.wallet = wl.balance; m.set(phone, x); }
        columns = [["name", "Customer"], ["phone", "Mobile"], ["bills", "Unpaid bills", "n"], ["due", "To collect", "r"], ["oldest", "Oldest bill", "d"], ["wallet", "Wallet balance", "r"]];
        rows = [...m.values()].sort((x, y) => y.due - x.due || y.wallet - x.wallet);
    } else if (kind === "cooktime") {
        columns = [["name", "Dish"], ["plates", "Times cooked", "n"], ["avg", "Avg minutes", "n"], ["max", "Slowest (min)", "n"]];
        rows = (await excuteQuery(
            `SELECT i.name, COUNT(*) AS plates, AVG(TIMESTAMPDIFF(SECOND, k.created_at, i.ready_at)) / 60 AS avg, MAX(TIMESTAMPDIFF(SECOND, k.created_at, i.ready_at)) / 60 AS max
             FROM restaurant_order_items i JOIN restaurant_kots k ON k.id = i.kot_id
             WHERE i.ready_at IS NOT NULL AND k.created_at >= ? AND k.created_at < DATE_ADD(?, INTERVAL 1 DAY) GROUP BY i.name ORDER BY avg DESC`, a))
            .map((x) => ({ name: x.name, plates: Number(x.plates), avg: Math.round(Number(x.avg) * 10) / 10, max: Math.round(Number(x.max) * 10) / 10 }));
    } else if (kind === "cancelled") {
        columns = [["when", "Cancelled"], ["order", "Order"], ["place", "Where"], ["items", "Items", "n"], ["amount", "Value", "r"], ["reason", "Reason / notes"], ["by", "Taken by"]];
        rows = (await excuteQuery(
            `SELECT o.id, o.type, o.closed_at, o.subtotal, o.notes, o.customer_name, t.name AS table_name, u.name AS by_name,
                    (SELECT IFNULL(SUM(qty), 0) FROM restaurant_order_items WHERE order_id = o.id) AS items
             FROM restaurant_orders o LEFT JOIN restaurant_tables t ON t.id = o.table_id LEFT JOIN user u ON u.id = o.created_by
             WHERE o.status = 'cancelled' AND o.closed_at >= ? AND o.closed_at < DATE_ADD(?, INTERVAL 1 DAY) ORDER BY o.closed_at DESC`, a))
            .map((x) => ({ when: x.closed_at, order: `#${x.id}`, place: x.type === "dine_in" ? `Table ${x.table_name || "?"}` : `${x.type === "delivery" ? "Delivery" : "Pick up"}${x.customer_name ? ` · ${x.customer_name}` : ""}`,
                items: Number(x.items), amount: r2(x.subtotal), reason: x.notes || "", by: x.by_name || "" }));
    } else if (kind === "waiters") {
        columns = [["waiter", "Waiter / captain"], ["orders", "Orders", "n"], ["guests", "Guests", "n"], ["amount", "Sales", "r"], ["avg", "Avg bill", "r"]];
        rows = (await excuteQuery(
            `SELECT IFNULL(NULLIF(o.waiter, ''), 'Not set') AS waiter, COUNT(*) AS orders, IFNULL(SUM(o.guests), 0) AS guests, SUM(o.total) AS amount
             FROM restaurant_orders o WHERE ${w} GROUP BY 1 ORDER BY amount DESC`, a))
            .map((x) => ({ ...x, orders: Number(x.orders), guests: Number(x.guests), amount: r2(x.amount), avg: r2(x.amount / Math.max(1, x.orders)) }));
    } else {
        // recipe cost: what one plate costs in raw materials, against its price
        const dishes = await excuteQuery("SELECT id, name, category, price, variants FROM restaurant_menu ORDER BY category, name");
        const lines = await excuteQuery("SELECT r.menu_id, SUM(r.qty * s.cost) AS cost, COUNT(*) AS n FROM restaurant_recipes r JOIN restaurant_stock_items s ON s.id = r.stock_id GROUP BY r.menu_id").catch(() => []);
        const cost = new Map(lines.map((l) => [l.menu_id, { cost: Number(l.cost), n: Number(l.n) }]));
        columns = [["name", "Dish"], ["category", "Category"], ["price", "Price", "r"], ["cost", "Raw material cost", "r"], ["margin", "Margin", "r"], ["pct", "Cost %", "n"]];
        rows = dishes.filter((x) => cost.has(x.id)).map((x) => {
            const c = r2(cost.get(x.id).cost), p = Number(x.price);
            return { name: x.name, category: x.category, price: p, cost: c, margin: r2(p - c), pct: p ? Math.round((c / p) * 1000) / 10 : 0 };
        }).sort((x, y) => y.pct - x.pct);
    }
    return ok(reply, { kind, from, to, columns: columns.map(([key, label, type]) => ({ key, label, type: type || "t" })), rows });
};

/* ---------------------------------------------------------------- QR menu and orders */

const newKey = () => crypto.randomBytes(8).toString("hex");

const SaveRestaurantQr = async (req, reply, me, d) => {
    if (!me.canDelete) return bad(reply, "Only an Admin or a Manager can change the QR menu");
    const [s] = await excuteQuery("SELECT qr_key FROM restaurant_settings WHERE id = 1");
    const key = !s?.qr_key || d.new_link ? newKey() : s.qr_key;
    await excuteQuery("UPDATE restaurant_settings SET qr_on = ?, qr_takeaway = ?, qr_key = ? WHERE id = 1",
        [d.on ? 1 : 0, d.takeaway === false || d.takeaway === 0 ? 0 : 1, key]);
    return ok(reply, { qr_key: key }, d.new_link ? "New QR codes made. Print them again; the old ones stop working." : d.on ? "QR menu is on" : "QR menu is off");
};

/** QR orders waiting for the staff (and the last few decided, so the screen can show what happened). */
const qrOrders = async () => {
    const rows = await excuteQuery(
        `SELECT q.id, q.table_id, t.name AS table_name, q.type, q.customer_name, q.customer_phone, q.items, q.note, q.total, q.status, q.order_id, q.reason, q.created_at, q.decided_at
         FROM restaurant_qr_orders q LEFT JOIN restaurant_tables t ON t.id = q.table_id
         WHERE q.status = 'new' OR q.created_at >= NOW() - INTERVAL 1 DAY ORDER BY q.status = 'new' DESC, q.id DESC LIMIT 100`);
    return rows.map((r) => ({ ...r, items: json(r.items, []) }));
};

const AcceptRestaurantQrOrder = async (req, reply, me, d) => {
    const [q] = await excuteQuery("SELECT * FROM restaurant_qr_orders WHERE id = ? AND status = 'new'", [int(d.id)]);
    if (!q) return bad(reply, "That QR order was already handled");
    const items = json(q.items, []);
    const body = q.type === "dine_in"
        ? { type: "dine_in", table_id: q.table_id, items, notes: [q.note, "QR order"].filter(Boolean).join(" · ") }
        : { type: "takeaway", customer_name: q.customer_name, customer_phone: q.customer_phone, items, notes: [q.note, "QR order"].filter(Boolean).join(" · ") };
    const r = await require("./Restaurant").placeItems(me, body);
    if (r.error) return bad(reply, r.error);
    const upd = await excuteQuery("UPDATE restaurant_qr_orders SET status = 'accepted', order_id = ?, decided_at = NOW() WHERE id = ? AND status = 'new'", [r.order_id, q.id]);
    if (!upd.affectedRows) return bad(reply, "That QR order was already handled");
    await excuteQuery("UPDATE restaurant_orders SET source = 'qr', customer_name = COALESCE(customer_name, ?), customer_phone = COALESCE(customer_phone, ?) WHERE id = ?",
        [q.customer_name || null, q.customer_phone || null, r.order_id]);
    return ok(reply, r, `QR order accepted. KOT #${r.kot_id} sent to the kitchen`);
};

const RejectRestaurantQrOrder = async (req, reply, me, d) => {
    const r = await excuteQuery("UPDATE restaurant_qr_orders SET status = 'rejected', reason = ?, decided_at = NOW() WHERE id = ? AND status = 'new'", [clean(d.reason, 120) || null, int(d.id)]);
    if (!r.affectedRows) return bad(reply, "That QR order was already handled");
    return ok(reply, null, "QR order rejected");
};

/* public: the guest's phone, no login. The link is <workspace id>.<qr key>; a wrong or old key finds nothing. */

const fail = (reply, message) => reply.status(200).send({ error: "True", status: 0, message });
const GONE = "This menu is not available. Please ask the staff.";

/** Runs fn inside the restaurant's workspace named by the QR link, or answers that the menu is not available. */
const inOutlet = async (reply, token, fn) => {
    const m = /^(\d{1,9})\.([a-f0-9]{16})$/.exec(String(token || ""));
    if (!m) return fail(reply, GONE);
    const ws = await require("../../../Database/workspaces").byId(parseInt(m[1], 10)).catch(() => null);
    if (!ws || ws.status !== 1 || !(ws.categories || []).includes("restaurant")) return fail(reply, GONE);
    return tenant.run(ws, async () => {
        await require("./Restaurant").ensureAll();
        const [s] = await excuteQuery("SELECT name, address, phone, qr_on, qr_key, qr_takeaway FROM restaurant_settings WHERE id = 1");
        if (!s || !s.qr_on || s.qr_key !== m[2]) return fail(reply, GONE);
        return fn(s);
    });
};
const publicBody = (req) => req.body?.data || req.body || {};

/** The guest's menu: dishes on sale with their sizes; the table if the QR is a table's. */
const PublicRestaurantMenu = async (req, reply) => {
    const d = publicBody(req);
    try {
        return await inOutlet(reply, d.token, async (s) => {
            let table = null;
            if (int(d.table)) {
                [table] = await excuteQuery("SELECT id, name FROM restaurant_tables WHERE id = ? AND active = 1", [int(d.table)]);
                if (!table) return fail(reply, "This table’s QR code is no longer in use. Please ask the staff.");
            } else if (!s.qr_takeaway) return fail(reply, "Scan the QR code on your table to order.");
            const categories = await excuteQuery("SELECT name FROM restaurant_categories ORDER BY sort, name");
            const menu = (await excuteQuery("SELECT id, name, category, price, veg, favourite, variants, combo FROM restaurant_menu WHERE available = 1 ORDER BY name"))
                .map(({ combo, variants, ...m }) => ({ ...m, variants: json(variants, []), includes: comboText(json(combo, [])) }));
            const names = await excuteQuery("SELECT id, name FROM restaurant_menu");
            const byId = new Map(names.map((x) => [x.id, x.name]));
            menu.forEach((m) => { m.includes = m.includes.map(([id, n]) => `${n} × ${byId.get(id) || "?"}`).join(", "); });
            return ok(reply, { outlet: { name: s.name || "Menu", address: s.address || "", phone: s.phone || "" }, table, categories: categories.map((c) => c.name), menu });
        });
    } catch (e) {
        console.error("[restaurant] PublicRestaurantMenu:", e);
        return fail(reply, "Could not open the menu. Please try again.");
    }
};
const comboText = (combo) => (Array.isArray(combo) ? combo.map((c) => [int(c.menu_id), Math.max(1, int(c.qty))]) : []);

/** A guest's order: { token, table, items: [{ menu_id, variant, qty, note }], customer_name, customer_phone, note }. Waits for the staff. */
const PublicRestaurantOrder = async (req, reply) => {
    const d = publicBody(req);
    try {
        return await inOutlet(reply, d.token, async (s) => {
            const tableId = int(d.table);
            if (tableId) {
                const [t] = await excuteQuery("SELECT id FROM restaurant_tables WHERE id = ? AND active = 1", [tableId]);
                if (!t) return fail(reply, "This table’s QR code is no longer in use. Please ask the staff.");
            } else if (!s.qr_takeaway) return fail(reply, "Scan the QR code on your table to order.");
            const name = clean(d.customer_name, 80), phone = clean(d.customer_phone, 20);
            if (!tableId && (!name || phone.replace(/\D/g, "").length < 10)) return fail(reply, "Enter your name and 10-digit mobile number so we can call you when it is ready.");
            const want = (Array.isArray(d.items) ? d.items : []).slice(0, 30).map((x) => ({ menu_id: int(x.menu_id), variant: clean(x.variant, 30) || null, qty: Math.max(1, Math.min(20, int(x.qty) || 1)), note: clean(x.note, 120) || null }));
            if (!want.length) return fail(reply, "Add at least one dish");
            const ids = [...new Set(want.map((w) => w.menu_id))];
            const menu = await excuteQuery(`SELECT id, price, variants FROM restaurant_menu WHERE available = 1 AND id IN (${ids.map(() => "?").join(",")})`, ids);
            const byId = new Map(menu.map((m) => [m.id, m]));
            let total = 0;
            for (const w of want) {
                const m = byId.get(w.menu_id);
                if (!m) return fail(reply, "A dish in your order just sold out. Please check your order.");
                const vs = json(m.variants, []);
                if (vs.length) {
                    const v = vs.find((x) => x.name === w.variant);
                    if (!v) return fail(reply, "Choose a size for each dish");
                    total += Number(v.price) * w.qty;
                } else { w.variant = null; total += Number(m.price) * w.qty; }
            }
            // one guest phone cannot flood the kitchen: at most 5 waiting orders per table / per outlet without a table
            const [{ waiting }] = await excuteQuery(`SELECT COUNT(*) AS waiting FROM restaurant_qr_orders WHERE status = 'new' AND ${tableId ? "table_id = ?" : "table_id IS NULL"}`, tableId ? [tableId] : []);
            if (Number(waiting) >= (tableId ? 5 : 20)) return fail(reply, "There are already orders waiting here. Please wait for the staff.");
            const key = newKey();
            await excuteQuery("INSERT INTO restaurant_qr_orders (guest_key, table_id, type, customer_name, customer_phone, items, note, total) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                [key, tableId || null, tableId ? "dine_in" : "takeaway", name || null, phone || null, JSON.stringify(want), clean(d.note, 200) || null, r2(total)]);
            return ok(reply, { key, total: r2(total) }, "Order sent");
        });
    } catch (e) {
        console.error("[restaurant] PublicRestaurantOrder:", e);
        return fail(reply, "Could not send your order. Please try again.");
    }
};

/** What happened to a guest's order: waiting, accepted (with the kitchen's progress and token), or rejected. */
const PublicRestaurantOrderStatus = async (req, reply) => {
    const d = publicBody(req);
    try {
        return await inOutlet(reply, d.token, async () => {
            const [q] = await excuteQuery("SELECT status, order_id, reason, total FROM restaurant_qr_orders WHERE guest_key = ?", [clean(d.key, 16)]);
            if (!q) return fail(reply, "That order was not found");
            let kitchen = null, token = null;
            if (q.order_id) {
                const [o] = await excuteQuery("SELECT token, status FROM restaurant_orders WHERE id = ?", [q.order_id]);
                const its = await excuteQuery("SELECT kitchen_status FROM restaurant_order_items WHERE order_id = ?", [q.order_id]);
                token = o?.token || null;
                kitchen = !its.length ? null : its.every((i) => i.kitchen_status === "served") ? "served" : its.every((i) => ["ready", "served"].includes(i.kitchen_status)) ? "ready" : its.some((i) => i.kitchen_status !== "new") ? "cooking" : "new";
            }
            return ok(reply, { status: q.status, reason: q.reason, total: r2(q.total), token, kitchen });
        });
    } catch (e) {
        console.error("[restaurant] PublicRestaurantOrderStatus:", e);
        return fail(reply, "Could not check your order. Please try again.");
    }
};

module.exports = {
    ensureMore, isCaptain, NOT_CAPTAIN, payCodes, paymentList, walletBalance, walletBalances, useWallet, recordPurchase, qrOrders,
    SaveRestaurantPaymentMethod, SaveRestaurantStation, DeleteRestaurantStation, GetRestaurantStaff, SetRestaurantCaptain,
    AddRestaurantWallet, GetRestaurantWallet, GetRestaurantExpenses, SaveRestaurantExpense, DeleteRestaurantExpense,
    GetRestaurantDayEnd, SaveRestaurantDayEnd, GetRestaurantPurchases, GetRestaurantPurchase, PayRestaurantPurchase, GetRestaurantReports,
    SaveRestaurantQr, AcceptRestaurantQrOrder, RejectRestaurantQrOrder,
    PublicRestaurantMenu, PublicRestaurantOrder, PublicRestaurantOrderStatus,
};
