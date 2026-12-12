const { excuteQuery } = require("../../../Database/db");
const once = require("../../../Utils/once");
const { ok, bad, clean, num, int, day, handler } = require("./common");
const { useStockForOrder, lowStockCount, ensureStock } = require("./RestaurantStock");
const More = require("./RestaurantMore");

/**
 * Restaurant point of sale: the floor, the menu, KOTs, the kitchen, GST bills and reports.
 *   restaurant_settings     one row: the outlet's name, address, GSTIN and default tax rates (printed on bills)
 *   restaurant_categories   menu categories, in the order they show on the menu
 *   restaurant_menu         dishes: short code, category, price, GST %, veg, available, favourite
 *   restaurant_tables       dining tables; an inactive table is hidden from the floor
 *   restaurant_orders       a dine-in (on a table) or takeaway order:
 *                             open → (billed) paid  |  open → (billed) due → paid  |  open → cancelled
 *   restaurant_kots         one KOT (kitchen ticket) for every batch of dishes sent to the kitchen
 *   restaurant_order_items  the dishes on an order; the kitchen moves each one new → cooking → ready → served
 */
const ensure = once(async () => {
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS restaurant_settings (
            id INT PRIMARY KEY,
            name VARCHAR(80) NULL,
            address VARCHAR(250) NULL,
            phone VARCHAR(30) NULL,
            gstin VARCHAR(20) NULL,
            fssai VARCHAR(20) NULL,
            cgst DECIMAL(5,2) NOT NULL DEFAULT 2.5,
            sgst DECIMAL(5,2) NOT NULL DEFAULT 2.5,
            gst_on TINYINT(1) NOT NULL DEFAULT 1,
            footer VARCHAR(200) NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS restaurant_categories (
            id INT AUTO_INCREMENT PRIMARY KEY,
            name VARCHAR(40) NOT NULL,
            sort INT NOT NULL DEFAULT 0,
            UNIQUE KEY uq_cat (name)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS restaurant_tables (
            id INT AUTO_INCREMENT PRIMARY KEY,
            name VARCHAR(30) NOT NULL,
            seats INT NOT NULL DEFAULT 4,
            area VARCHAR(40) NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            UNIQUE KEY uq_table (name)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS restaurant_menu (
            id INT AUTO_INCREMENT PRIMARY KEY,
            name VARCHAR(80) NOT NULL,
            category VARCHAR(40) NOT NULL DEFAULT 'Main course',
            price DECIMAL(10,2) NOT NULL DEFAULT 0,
            veg TINYINT(1) NOT NULL DEFAULT 1,
            available TINYINT(1) NOT NULL DEFAULT 1,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS restaurant_orders (
            id INT AUTO_INCREMENT PRIMARY KEY,
            table_id INT NOT NULL,
            status ENUM('open','paid','cancelled') NOT NULL DEFAULT 'open',
            total DECIMAL(10,2) NOT NULL DEFAULT 0,
            created_by INT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            closed_at DATETIME NULL,
            KEY idx_table (table_id, status)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS restaurant_kots (
            id INT AUTO_INCREMENT PRIMARY KEY,
            order_id INT NOT NULL,
            note VARCHAR(200) NULL,
            created_by INT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            KEY idx_kot_order (order_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS restaurant_order_items (
            id INT AUTO_INCREMENT PRIMARY KEY,
            order_id INT NOT NULL,
            menu_id INT NULL,
            name VARCHAR(80) NOT NULL,
            price DECIMAL(10,2) NOT NULL DEFAULT 0,
            qty INT NOT NULL DEFAULT 1,
            note VARCHAR(120) NULL,
            kitchen_status ENUM('new','cooking','ready','served') NOT NULL DEFAULT 'new',
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            KEY idx_order (order_id),
            KEY idx_kitchen (kitchen_status, created_at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    // Added for the full point of sale (older workspaces get them on first use)
    const add = (sql) => excuteQuery(sql).catch((e) => { if (!["ER_DUP_FIELDNAME", "ER_DUP_KEYNAME"].includes(e.code)) throw e; });
    await add("ALTER TABLE restaurant_tables ADD COLUMN active TINYINT(1) NOT NULL DEFAULT 1");
    await add("ALTER TABLE restaurant_menu ADD COLUMN short_code VARCHAR(12) NULL");
    await add("ALTER TABLE restaurant_menu ADD COLUMN gst DECIMAL(5,2) NOT NULL DEFAULT 5");
    await add("ALTER TABLE restaurant_menu ADD COLUMN favourite TINYINT(1) NOT NULL DEFAULT 0");
    await add("ALTER TABLE restaurant_order_items ADD COLUMN kot_id INT NULL");
    await add("ALTER TABLE restaurant_order_items ADD COLUMN gst DECIMAL(5,2) NOT NULL DEFAULT 0");
    await add("ALTER TABLE restaurant_order_items ADD COLUMN category VARCHAR(40) NULL");
    await excuteQuery("ALTER TABLE restaurant_orders MODIFY COLUMN table_id INT NULL");
    await excuteQuery("ALTER TABLE restaurant_orders MODIFY COLUMN status ENUM('open','due','paid','cancelled') NOT NULL DEFAULT 'open'");
    for (const col of [
        "type ENUM('dine_in','takeaway','delivery') NOT NULL DEFAULT 'dine_in'",
        "customer_name VARCHAR(80) NULL", "customer_phone VARCHAR(20) NULL", "guests INT NULL", "waiter VARCHAR(60) NULL", "notes VARCHAR(200) NULL",
        "bill_no INT NULL", "subtotal DECIMAL(10,2) NOT NULL DEFAULT 0", "discount_type ENUM('pct','amt') NULL", "discount_value DECIMAL(10,2) NOT NULL DEFAULT 0",
        "discount DECIMAL(10,2) NOT NULL DEFAULT 0", "charges TEXT NULL", "charges_total DECIMAL(10,2) NOT NULL DEFAULT 0",
        "cgst DECIMAL(10,2) NOT NULL DEFAULT 0", "sgst DECIMAL(10,2) NOT NULL DEFAULT 0", "round_off DECIMAL(6,2) NOT NULL DEFAULT 0",
        "payment VARCHAR(20) NULL", "billed_at DATETIME NULL", "paid_at DATETIME NULL",
        "customer_address VARCHAR(250) NULL", "payment_split TEXT NULL", "printed_at DATETIME NULL",
    ]) await add(`ALTER TABLE restaurant_orders ADD COLUMN ${col}`);
    await add("ALTER TABLE restaurant_orders ADD UNIQUE KEY uq_bill_no (bill_no)");
    await add("ALTER TABLE restaurant_orders ADD KEY idx_status_billed (status, billed_at)");
    // categories used by dishes from before categories had their own table
    await excuteQuery("INSERT IGNORE INTO restaurant_categories (name) SELECT DISTINCT category FROM restaurant_menu");
    await excuteQuery("INSERT IGNORE INTO restaurant_settings (id) VALUES (1)");
    // stock, payment methods, stations, captains, wallet, expenses, day end, purchases, QR orders (RestaurantMore.js)
    await ensureStock();
    await More.ensureMore();
});

const KITCHEN = ["new", "cooking", "ready", "served"];
/** How a bill can be closed: one active payment method (or the wallet), "part" (split over several), "complimentary" (on the house) or "due" (unpaid). */
const settleCodes = (codes) => [...codes, "part", "complimentary"];
const TYPES = ["dine_in", "takeaway", "delivery"];
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const marks = (a) => a.map(() => "?").join(",");
const json = (s, dflt) => { try { const v = JSON.parse(s || "null"); return v ?? dflt; } catch { return dflt; } };

/**
 * A restaurant handler: the module's gate, the tables, and who is asking. A captain (RestaurantMore) takes orders
 * but is refused anything marked { captain: false }. With { codes: true } the fifth argument is the payment codes in use.
 */
const H = (label, opts, fn) => handler("restaurant", label, async (req, reply, me, d) => {
    await ensure();
    me.captain = await More.isCaptain(me);
    if (me.captain && opts.captain === false) return bad(reply, More.NOT_CAPTAIN);
    if (me.captain) {
        const [u] = await excuteQuery("SELECT name FROM user WHERE id = ?", [me.id]).catch(() => []);
        me.name = u?.name || "";
    }
    return fn(req, reply, me, d, opts.codes ? await More.payCodes() : undefined);
});

/** Wraps a plain (req, reply) handler so a captain is refused it (stock and other back-office writes). */
const noCaptain = (fn) => H("noCaptain", { captain: false }, (req, reply) => fn(req, reply));

const retotal = async (orderId) => {
    await excuteQuery("UPDATE restaurant_orders o SET subtotal = (SELECT IFNULL(SUM(price * qty), 0) FROM restaurant_order_items WHERE order_id = o.id), total = subtotal WHERE id = ? AND status = 'open'", [orderId]);
};

/** Open orders with their dishes and KOTs. */
const openOrders = async () => {
    const orders = await excuteQuery(
        `SELECT id, table_id, type, status, customer_name, customer_phone, customer_address, guests, waiter, notes, subtotal, total, printed_at, created_at, token, source
         FROM restaurant_orders WHERE status = 'open' ORDER BY id`);
    return withItems(orders);
};
/** Pick-up and delivery orders billed (paid first) in the last hours whose dishes the kitchen has not finished: the kitchen and token screens still show them. */
const cookingOrders = async () => {
    const orders = await excuteQuery(
        `SELECT o.id, o.table_id, o.type, o.status, o.customer_name, o.customer_phone, o.customer_address, o.guests, o.waiter, o.notes, o.subtotal, o.total, o.created_at, o.token, o.source, o.bill_no
         FROM restaurant_orders o WHERE o.status IN ('paid','due') AND o.type <> 'dine_in' AND o.billed_at >= NOW() - INTERVAL 12 HOUR
           AND EXISTS (SELECT 1 FROM restaurant_order_items i WHERE i.order_id = o.id AND i.kitchen_status <> 'served') ORDER BY o.id`);
    return withItems(orders);
};
const withItems = async (orders) => {
    if (!orders.length) return orders;
    const ids = orders.map((o) => o.id);
    const items = await excuteQuery(`SELECT id, order_id, kot_id, menu_id, name, category, variant, includes, price, gst, qty, note, kitchen_status, ready_at, created_at FROM restaurant_order_items WHERE order_id IN (${marks(ids)}) ORDER BY id`, ids);
    const kots = await excuteQuery(`SELECT id, order_id, note, created_at FROM restaurant_kots WHERE order_id IN (${marks(ids)}) ORDER BY id`, ids);
    const by = new Map(orders.map((o) => [o.id, Object.assign(o, { items: [], kots: [] })]));
    items.forEach((it) => by.get(it.order_id)?.items.push(it));
    kots.forEach((k) => by.get(k.order_id)?.kots.push(k));
    return orders;
};

/**
 * The bill for an order: subtotal, discount (% or ₹), extra charges, CGST + SGST on each dish's GST rate
 * (after its share of the discount), rounded to the rupee. The screen shows the same sums before saving.
 */
const billFor = (items, { discount_type, discount_value, charges, gst_on }) => {
    const subtotal = r2(items.reduce((s, i) => s + Number(i.price) * Number(i.qty), 0));
    const dv = num(discount_value, 0, 1e7);
    const discount = r2(Math.min(subtotal, discount_type === "pct" ? subtotal * Math.min(dv, 100) / 100 : dv));
    const share = subtotal ? (subtotal - discount) / subtotal : 0;
    const tax = gst_on ? items.reduce((s, i) => s + Number(i.price) * Number(i.qty) * share * Number(i.gst || 0) / 100, 0) : 0;
    const cgst = r2(tax / 2), sgst = r2(tax / 2);
    const list = (Array.isArray(charges) ? charges : []).slice(0, 6)
        .map((c) => ({ name: clean(c.name, 40), type: c.type === "pct" ? "pct" : "amt", value: num(c.value, 0, 1e6) }))
        .filter((c) => c.name && c.value)
        .map((c) => ({ ...c, amount: r2(c.type === "pct" ? (subtotal - discount) * Math.min(c.value, 100) / 100 : c.value) }));
    const charges_total = r2(list.reduce((s, c) => s + c.amount, 0));
    const exact = subtotal - discount + charges_total + cgst + sgst;
    const total = Math.round(exact);
    return { subtotal, discount_type: dv ? (discount_type === "pct" ? "pct" : "amt") : null, discount_value: dv, discount, charges: list, charges_total, cgst, sgst, round_off: r2(total - exact), total };
};

/** Everything the point of sale needs: settings, floor, menu, open orders, pending bills and today's takings. */
const GetRestaurant = H("GetRestaurant", {}, async (req, reply, me) => {
    const [settings] = await excuteQuery("SELECT name, address, phone, gstin, fssai, cgst, sgst, gst_on, footer, qr_on, qr_key, qr_takeaway FROM restaurant_settings WHERE id = 1");
    if (!me.canDelete) delete settings.qr_key;
    const tables = await excuteQuery("SELECT id, name, seats, area, active FROM restaurant_tables ORDER BY LENGTH(name), name");
    const categories = await excuteQuery("SELECT id, name, sort, station_id FROM restaurant_categories ORDER BY sort, name");
    const menu = (await excuteQuery("SELECT id, short_code, name, category, price, gst, veg, available, favourite, variants, combo FROM restaurant_menu ORDER BY name"))
        .map((m) => ({ ...m, variants: json(m.variants, []), combo: json(m.combo, []) }));
    const orders = await openOrders();
    const cooking = await cookingOrders();
    const stations = await excuteQuery("SELECT id, name, sort FROM restaurant_stations ORDER BY sort, name");
    const payments = await More.paymentList();
    const qrOrders = await More.qrOrders();
    const [due] = await excuteQuery("SELECT COUNT(*) AS bills, IFNULL(SUM(total), 0) AS total FROM restaurant_orders WHERE status = 'due'");
    const [today] = await excuteQuery("SELECT COUNT(*) AS bills, IFNULL(SUM(total), 0) AS total FROM restaurant_orders WHERE status IN ('paid','due') AND billed_at >= CURDATE()");
    const lowStock = me.captain ? 0 : await lowStockCount().catch(() => 0);
    const who = { id: me.id, captain: me.captain, canDelete: me.canDelete, name: me.name || "", workspace: req.workspace?.id || 0 };
    // a captain sees the floor, not the takings
    if (me.captain) { due.total = 0; today.total = 0; }
    return ok(reply, { settings, tables, categories, menu, orders, cooking, stations, payments, qrOrders, due, today, lowStock, me: who });
});

const SaveRestaurantSettings = H("SaveRestaurantSettings", { captain: false }, async (req, reply, me, d) => {
    if (!me.canDelete) return bad(reply, "Only an Admin or a Manager can change the outlet’s details");
    await excuteQuery(
        "UPDATE restaurant_settings SET name = ?, address = ?, phone = ?, gstin = ?, fssai = ?, cgst = ?, sgst = ?, gst_on = ?, footer = ? WHERE id = 1",
        [clean(d.name, 80) || null, clean(d.address, 250) || null, clean(d.phone, 30) || null, clean(d.gstin, 20).toUpperCase() || null, clean(d.fssai, 20) || null,
            num(d.cgst, 0, 14), num(d.sgst, 0, 14), d.gst_on === false || d.gst_on === 0 ? 0 : 1, clean(d.footer, 200) || null]);
    return ok(reply, null, "Outlet details saved");
});

/* ---------------------------------------------------------------- floor */

const SaveRestaurantTable = H("SaveRestaurantTable", { captain: false }, async (req, reply, me, d) => {
    const name = clean(d.name, 30);
    if (!name) return bad(reply, "Enter the table’s name or number");
    const id = int(d.id);
    const active = d.active === false || d.active === 0 ? 0 : 1;
    if (id && !active) {
        const [open] = await excuteQuery("SELECT id FROM restaurant_orders WHERE table_id = ? AND status = 'open' LIMIT 1", [id]);
        if (open) return bad(reply, "This table has a running order. Bill it first.");
    }
    const vals = [name, Math.round(num(d.seats, 1, 40)) || 1, clean(d.area, 40) || null, active];
    try {
        if (id) await excuteQuery("UPDATE restaurant_tables SET name = ?, seats = ?, area = ?, active = ? WHERE id = ?", [...vals, id]);
        else await excuteQuery("INSERT INTO restaurant_tables (name, seats, area, active) VALUES (?, ?, ?, ?)", vals);
    } catch (e) {
        if (e.code === "ER_DUP_ENTRY") return bad(reply, `There is already a table called ${name}`);
        throw e;
    }
    return ok(reply, null, id ? "Table saved" : "Table added");
});

const DeleteRestaurantTable = H("DeleteRestaurantTable", { captain: false }, async (req, reply, me, d) => {
    if (!me.canDelete) return bad(reply, "Only an Admin or a Manager can remove a table");
    const id = int(d.id);
    const [open] = await excuteQuery("SELECT id FROM restaurant_orders WHERE table_id = ? AND status = 'open' LIMIT 1", [id]);
    if (open) return bad(reply, "This table has a running order. Bill it first.");
    await excuteQuery("DELETE FROM restaurant_tables WHERE id = ?", [id]);
    return ok(reply, null, "Table removed");
});

/** Moves a running order to another (free) table. */
const MoveRestaurantOrder = H("MoveRestaurantOrder", {}, async (req, reply, me, d) => {
    const to = int(d.table_id);
    const [t] = await excuteQuery("SELECT id, name, active FROM restaurant_tables WHERE id = ?", [to]);
    if (!t || !t.active) return bad(reply, "Choose a table");
    const [busy] = await excuteQuery("SELECT id FROM restaurant_orders WHERE table_id = ? AND status = 'open' LIMIT 1", [to]);
    if (busy) return bad(reply, `Table ${t.name} already has an order`);
    const r = await excuteQuery("UPDATE restaurant_orders SET table_id = ?, type = 'dine_in' WHERE id = ? AND status = 'open'", [to, int(d.id)]);
    if (!r.affectedRows) return bad(reply, "That order is already closed");
    return ok(reply, null, `Moved to table ${t.name}`);
});

/** Merges one running dine-in order into another (two tables joined): dishes and KOTs move; the first table is freed. */
const MergeRestaurantOrders = H("MergeRestaurantOrders", {}, async (req, reply, me, d) => {
    const from = int(d.id), into = int(d.into_id);
    if (!from || !into || from === into) return bad(reply, "Choose the table to merge into");
    const rows = await excuteQuery("SELECT o.id, o.guests, t.name FROM restaurant_orders o LEFT JOIN restaurant_tables t ON t.id = o.table_id WHERE o.id IN (?, ?) AND o.status = 'open'", [from, into]);
    if (rows.length !== 2) return bad(reply, "One of these orders is already billed");
    const a = rows.find((r) => r.id === from), b = rows.find((r) => r.id === into);
    await excuteQuery("UPDATE restaurant_order_items SET order_id = ? WHERE order_id = ?", [into, from]);
    await excuteQuery("UPDATE restaurant_kots SET order_id = ? WHERE order_id = ?", [into, from]);
    await excuteQuery("UPDATE restaurant_orders SET guests = NULLIF(IFNULL(guests, 0) + ?, 0), notes = CONCAT_WS(' · ', notes, ?) WHERE id = ?",
        [Number(a.guests) || 0, `Merged from table ${a.name || "?"}`, into]);
    await excuteQuery("DELETE FROM restaurant_orders WHERE id = ? AND status = 'open'", [from]);
    await retotal(into);
    return ok(reply, { id: into }, `Table ${a.name} merged into table ${b.name}`);
});

/** Customers from their bills (by mobile number): visits, spend, last visit. With phone, the one customer (to fill in a new order). */
const GetRestaurantCustomers = H("GetRestaurantCustomers", {}, async (req, reply, me, d) => {
    const phone = clean(d.phone, 20);
    const q = clean(d.q, 60);
    // a captain may look up one guest by phone (to fill in an order), not the customer list
    if (me.captain && !phone) return bad(reply, More.NOT_CAPTAIN);
    const where = ["customer_phone IS NOT NULL", "customer_phone <> ''", "status IN ('paid','due')"], args = [];
    if (phone) { where.push("customer_phone = ?"); args.push(phone); }
    else if (q) { where.push("(customer_phone LIKE ? OR customer_name LIKE ?)"); args.push(`%${q}%`, `%${q}%`); }
    const rows = await excuteQuery(
        `SELECT customer_phone AS phone,
                SUBSTRING_INDEX(GROUP_CONCAT(NULLIF(customer_name, '') ORDER BY id DESC SEPARATOR '\u0001'), '\u0001', 1) AS name,
                SUBSTRING_INDEX(GROUP_CONCAT(IFNULL(customer_address, '') ORDER BY id DESC SEPARATOR '\u0001'), '\u0001', 1) AS address,
                COUNT(*) AS visits, SUM(total) AS spent, SUM(CASE WHEN status = 'due' THEN total ELSE 0 END) AS due,
                MAX(billed_at) AS last_visit, MIN(billed_at) AS first_visit
         FROM restaurant_orders WHERE ${where.join(" AND ")} GROUP BY customer_phone ORDER BY last_visit DESC LIMIT 500`, args);
    rows.forEach((r) => { r.name = r.name || ""; });
    if (phone) {
        const c = rows[0] || null;
        // a captain only needs who the guest is, not what they spend
        if (me.captain) return ok(reply, c ? { phone: c.phone, name: c.name, address: c.address } : null);
        const wallet = await More.walletBalance(phone);
        return ok(reply, c ? { ...c, wallet } : wallet ? { phone, name: "", address: "", visits: 0, spent: 0, due: 0, wallet } : null);
    }
    // wallet balances, and customers who only have a wallet so far
    const wallets = await More.walletBalances();
    const seen = new Set(rows.map((r) => r.phone));
    rows.forEach((r) => { r.wallet = wallets.get(r.phone)?.balance || 0; });
    for (const [p, w] of wallets) {
        if (seen.has(p) || (q && !p.includes(q) && !String(w.name || "").toLowerCase().includes(q.toLowerCase()))) continue;
        rows.push({ phone: p, name: w.name || "", address: "", visits: 0, spent: 0, due: 0, last_visit: w.last, first_visit: w.last, wallet: w.balance });
    }
    return ok(reply, rows);
});

/* ---------------------------------------------------------------- menu */

const SaveRestaurantCategory = H("SaveRestaurantCategory", { captain: false }, async (req, reply, me, d) => {
    const name = clean(d.name, 40);
    if (!name) return bad(reply, "Enter the category’s name");
    const id = int(d.id);
    const station = int(d.station_id) || null;
    try {
        if (id) {
            const [old] = await excuteQuery("SELECT name FROM restaurant_categories WHERE id = ?", [id]);
            if (!old) return bad(reply, "That category was removed");
            await excuteQuery("UPDATE restaurant_categories SET name = ?, sort = ?, station_id = ? WHERE id = ?", [name, Math.round(num(d.sort, 0, 9999)), station, id]);
            if (old.name !== name) await excuteQuery("UPDATE restaurant_menu SET category = ? WHERE category = ?", [name, old.name]);
        } else {
            const [{ next }] = await excuteQuery("SELECT IFNULL(MAX(sort), 0) + 1 AS next FROM restaurant_categories");
            await excuteQuery("INSERT INTO restaurant_categories (name, sort, station_id) VALUES (?, ?, ?)", [name, next, station]);
        }
    } catch (e) {
        if (e.code === "ER_DUP_ENTRY") return bad(reply, `There is already a category called ${name}`);
        throw e;
    }
    return ok(reply, null, id ? "Category saved" : "Category added");
});

const DeleteRestaurantCategory = H("DeleteRestaurantCategory", { captain: false }, async (req, reply, me, d) => {
    if (!me.canDelete) return bad(reply, "Only an Admin or a Manager can remove a category");
    const [c] = await excuteQuery("SELECT name FROM restaurant_categories WHERE id = ?", [int(d.id)]);
    if (!c) return ok(reply, null, "Category removed");
    const [{ n }] = await excuteQuery("SELECT COUNT(*) AS n FROM restaurant_menu WHERE category = ?", [c.name]);
    if (n) return bad(reply, `${n} dish${n === 1 ? " is" : "es are"} in ${c.name}. Move or remove ${n === 1 ? "it" : "them"} first.`);
    await excuteQuery("DELETE FROM restaurant_categories WHERE id = ?", [int(d.id)]);
    return ok(reply, null, "Category removed");
});

/**
 * Adds or edits a dish. Optional:
 *   variants  sizes with their own price: [{ name: "Half", price: 120 }, { name: "Full", price: 200 }] (the dish's price is the first one's)
 *   combo     a meal deal made of other dishes: [{ menu_id, qty }]; the kitchen sees what is in it
 */
const SaveRestaurantMenuItem = H("SaveRestaurantMenuItem", { captain: false }, async (req, reply, me, d) => {
    const name = clean(d.name, 80);
    if (!name) return bad(reply, "Enter the dish’s name");
    const category = clean(d.category, 40) || "Main course";
    const id = int(d.id);
    const seen = new Set();
    const variants = (Array.isArray(d.variants) ? d.variants : []).slice(0, 8)
        .map((v) => ({ name: clean(v.name, 30), price: r2(num(v.price, 0, 1e6)) }))
        .filter((v) => v.name && !seen.has(v.name.toLowerCase()) && seen.add(v.name.toLowerCase()));
    if (variants.length === 1) return bad(reply, "Add at least two sizes, or none");
    const comboIn = (Array.isArray(d.combo) ? d.combo : []).slice(0, 12).map((c) => ({ menu_id: int(c.menu_id), qty: Math.max(1, Math.min(20, int(c.qty) || 1)) })).filter((c) => c.menu_id && c.menu_id !== id);
    if (comboIn.length) {
        const ids = [...new Set(comboIn.map((c) => c.menu_id))];
        const found = await excuteQuery(`SELECT id, combo FROM restaurant_menu WHERE id IN (${marks(ids)})`, ids);
        if (found.length !== ids.length) return bad(reply, "A dish in this combo is no longer on the menu");
        if (found.some((f) => json(f.combo, []).length)) return bad(reply, "A combo cannot hold another combo");
    }
    if (comboIn.length && variants.length) return bad(reply, "A combo has one price; remove its sizes");
    await excuteQuery("INSERT IGNORE INTO restaurant_categories (name, sort) SELECT ?, IFNULL(MAX(sort), 0) + 1 FROM restaurant_categories", [category]);
    const flag = (v, dflt) => (v === undefined ? dflt : v === false || v === 0 || v === "0" ? 0 : 1);
    const price = variants.length ? variants[0].price : num(d.price, 0, 1e6);
    const vals = [clean(d.short_code, 12) || null, name, category, price, num(d.gst ?? 5, 0, 28),
        flag(d.veg, 1), flag(d.available, 1), flag(d.favourite, 0), variants.length ? JSON.stringify(variants) : null, comboIn.length ? JSON.stringify(comboIn) : null];
    if (id) await excuteQuery("UPDATE restaurant_menu SET short_code = ?, name = ?, category = ?, price = ?, gst = ?, veg = ?, available = ?, favourite = ?, variants = ?, combo = ? WHERE id = ?", [...vals, id]);
    else await excuteQuery("INSERT INTO restaurant_menu (short_code, name, category, price, gst, veg, available, favourite, variants, combo) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", vals);
    return ok(reply, null, id ? "Dish saved" : comboIn.length ? "Combo added" : "Dish added");
});

const DeleteRestaurantMenuItem = H("DeleteRestaurantMenuItem", { captain: false }, async (req, reply, me, d) => {
    if (!me.canDelete) return bad(reply, "Only an Admin or a Manager can remove a dish");
    const inCombo = (await excuteQuery("SELECT name, combo FROM restaurant_menu WHERE combo IS NOT NULL")).find((c) => json(c.combo, []).some((x) => int(x.menu_id) === int(d.id)));
    if (inCombo) return bad(reply, `This dish is part of the combo ${inCombo.name}. Take it out of the combo first.`);
    await excuteQuery("DELETE FROM restaurant_menu WHERE id = ?", [int(d.id)]);
    await excuteQuery("DELETE FROM restaurant_recipes WHERE menu_id = ?", [int(d.id)]).catch(() => {});
    return ok(reply, null, "Dish removed");
});

/* ---------------------------------------------------------------- orders */

/**
 * Sends dishes to the kitchen as one KOT. A dine-in order goes on a table's running order (opening one when the
 * table is free); a takeaway is a new order unless order_id names a running one.
 *   { type, table_id | order_id, customer_name, customer_phone, guests, notes,
 *     items: [{ menu_id, qty, note } | { custom: true, name, price, gst, qty }] }
 */
const placeItems = async (me, d) => {
    await ensure();
    const want = (Array.isArray(d.items) ? d.items : []).slice(0, 60).map((x) => ({
        menu_id: int(x.menu_id), custom: !!x.custom, name: clean(x.name, 80), price: num(x.price, 0, 1e6), gst: num(x.gst, 0, 28),
        qty: Math.round(num(x.qty, 1, 99)) || 1, note: clean(x.note, 120) || null, variant: clean(x.variant, 30) || null,
    }));
    if (!want.length) return { error: "Add at least one dish" };
    if (want.some((w) => w.custom && !w.name)) return { error: "Give the custom item a name" };
    const ids = want.filter((w) => !w.custom).map((w) => w.menu_id);
    const menu = ids.length ? await excuteQuery(`SELECT id, name, category, price, gst, variants, combo FROM restaurant_menu WHERE available = 1 AND id IN (${marks(ids)})`, ids) : [];
    const byId = new Map(menu.map((m) => [m.id, { ...m, variants: json(m.variants, []), combo: json(m.combo, []) }]));
    if (want.some((w) => !w.custom && !byId.has(w.menu_id))) return { error: "A dish on this order is sold out or no longer on the menu" };
    // sizes take their own price; a combo lists what is in it for the kitchen
    const names = new Map((await excuteQuery("SELECT id, name FROM restaurant_menu")).map((m) => [m.id, m.name]));
    for (const w of want) {
        if (w.custom) continue;
        const m = byId.get(w.menu_id);
        if (m.variants.length) {
            const v = m.variants.find((x) => x.name === w.variant);
            if (!v) return { error: `Choose a size for ${m.name}` };
            w.line = { name: `${m.name} (${v.name})`, price: v.price, variant: v.name };
        } else w.line = { name: m.name, price: m.price, variant: null };
        w.line.includes = m.combo.length ? m.combo.map((c) => `${c.qty} × ${names.get(int(c.menu_id)) || "?"}`).join(", ").slice(0, 250) : null;
    }

    let order = null;
    const orderId = int(d.order_id);
    if (orderId) {
        [order] = await excuteQuery("SELECT id FROM restaurant_orders WHERE id = ? AND status = 'open'", [orderId]);
        if (!order) return { error: "That order is already billed" };
    } else if ((d.type || "dine_in") === "dine_in") {
        const tableId = int(d.table_id);
        const [table] = await excuteQuery("SELECT id, active FROM restaurant_tables WHERE id = ?", [tableId]);
        if (!table) return { error: "Choose a table" };
        if (!table.active) return { error: "This table is switched off" };
        [order] = await excuteQuery("SELECT id FROM restaurant_orders WHERE table_id = ? AND status = 'open' LIMIT 1", [tableId]);
        if (!order) {
            const r = await excuteQuery("INSERT INTO restaurant_orders (table_id, type, guests, waiter, waiter_id, created_by) VALUES (?, 'dine_in', ?, ?, ?, ?)",
                [tableId, Math.round(num(d.guests, 0, 99)) || null, me.captain ? me.name || null : null, me.captain ? me.id : null, me.id]);
            order = { id: r.insertId };
        }
    } else {
        const type = TYPES.includes(d.type) ? d.type : "takeaway";
        if (type === "delivery" && !clean(d.customer_address, 250)) return { error: "Add the delivery address" };
        // a token number for the day, called out (and shown on the token screen) when the order is ready
        const [{ token }] = await excuteQuery("SELECT IFNULL(MAX(token), 0) + 1 AS token FROM restaurant_orders WHERE created_at >= CURDATE()");
        const r = await excuteQuery("INSERT INTO restaurant_orders (table_id, type, customer_name, customer_phone, customer_address, token, waiter, waiter_id, created_by) VALUES (NULL, ?, ?, ?, ?, ?, ?, ?, ?)",
            [type, clean(d.customer_name, 80) || null, clean(d.customer_phone, 20) || null, clean(d.customer_address, 250) || null, token,
                me.captain ? me.name || null : null, me.captain ? me.id : null, me.id]);
        order = { id: r.insertId };
    }
    const kot = await excuteQuery("INSERT INTO restaurant_kots (order_id, note, created_by) VALUES (?, ?, ?)", [order.id, clean(d.notes, 200) || null, me.id]);
    for (const w of want) {
        const m = w.custom ? { id: null, category: "Custom", gst: w.gst } : byId.get(w.menu_id);
        const line = w.custom ? { name: w.name, price: w.price, variant: null, includes: null } : w.line;
        await excuteQuery("INSERT INTO restaurant_order_items (order_id, kot_id, menu_id, name, category, variant, includes, price, gst, qty, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            [order.id, kot.insertId, m.id, line.name, m.category, line.variant, line.includes, line.price, m.gst, w.qty, w.note]);
    }
    await retotal(order.id);
    return { order_id: order.id, kot_id: kot.insertId };
};

const AddRestaurantOrderItems = H("AddRestaurantOrderItems", {}, async (req, reply, me, d) => {
    const r = await placeItems(me, d);
    if (r.error) return bad(reply, r.error);
    return ok(reply, r, `KOT #${r.kot_id} sent to the kitchen`);
});

/** Guest details on a running order: name, phone, number of guests, waiter, notes. */
const SaveRestaurantOrderDetails = H("SaveRestaurantOrderDetails", {}, async (req, reply, me, d) => {
    const r = await excuteQuery(
        "UPDATE restaurant_orders SET customer_name = ?, customer_phone = ?, customer_address = ?, guests = ?, waiter = ?, notes = ? WHERE id = ? AND status IN ('open','due')",
        [clean(d.customer_name, 80) || null, clean(d.customer_phone, 20) || null, clean(d.customer_address, 250) || null, Math.round(num(d.guests, 0, 99)) || null, clean(d.waiter, 60) || null, clean(d.notes, 200) || null, int(d.id)]);
    if (!r.affectedRows) return bad(reply, "That order is already closed");
    return ok(reply, null, "Details saved");
});

/** The kitchen moves a dish along: new → cooking → ready → served. With kot_id, every dish on that KOT moves. */
const SetRestaurantItemStatus = H("SetRestaurantItemStatus", {}, async (req, reply, me, d) => {
    if (!KITCHEN.includes(d.status)) return bad(reply, "Unknown status");
    // a running order, or a pick-up / delivery billed first whose dishes are still being made
    const live = "(o.status = 'open' OR (o.type <> 'dine_in' AND o.status IN ('paid','due') AND o.billed_at >= NOW() - INTERVAL 12 HOUR))";
    const ready = "i.ready_at = IF(? IN ('ready','served') AND i.ready_at IS NULL, NOW(), IF(? IN ('new','cooking'), NULL, i.ready_at))";
    const r = int(d.kot_id)
        ? await excuteQuery(
            `UPDATE restaurant_order_items i JOIN restaurant_orders o ON o.id = i.order_id AND ${live}
             SET i.kitchen_status = ?, ${ready} WHERE i.kot_id = ? AND FIELD(i.kitchen_status, 'new','cooking','ready','served') < FIELD(?, 'new','cooking','ready','served')`,
            [d.status, d.status, d.status, int(d.kot_id), d.status])
        : await excuteQuery(
            `UPDATE restaurant_order_items i JOIN restaurant_orders o ON o.id = i.order_id AND ${live} SET i.kitchen_status = ?, ${ready} WHERE i.id = ?`,
            [d.status, d.status, d.status, int(d.id)]);
    if (!r.affectedRows && !int(d.kot_id)) return bad(reply, "That dish is no longer on a running order");
    return ok(reply, null, "Updated");
});

/** Changes how many of a dish are on a running order (0 removes it). Fewer of a dish the kitchen started needs a Manager. */
const SetRestaurantItemQty = H("SetRestaurantItemQty", {}, async (req, reply, me, d) => {
    const [it] = await excuteQuery(
        "SELECT i.id, i.order_id, i.qty, i.kitchen_status FROM restaurant_order_items i JOIN restaurant_orders o ON o.id = i.order_id AND o.status = 'open' WHERE i.id = ?", [int(d.id)]);
    if (!it) return bad(reply, "That dish is no longer on a running order");
    const q = Math.round(num(d.qty, 0, 99));
    if (q < it.qty && it.kitchen_status !== "new" && !me.canDelete) return bad(reply, "The kitchen has started this dish. Ask a Manager to change it.");
    if (q) await excuteQuery("UPDATE restaurant_order_items SET qty = ? WHERE id = ?", [q, it.id]);
    else await excuteQuery("DELETE FROM restaurant_order_items WHERE id = ?", [it.id]);
    await retotal(it.order_id);
    return ok(reply, null, q ? "Quantity changed" : "Dish removed from the order");
});
const RemoveRestaurantOrderItem = (req, reply) => { req.body = { data: { ...(req.body?.data || req.body || {}), qty: 0 } }; return SetRestaurantItemQty(req, reply); };

/**
 * Bills an order: { id, discount_type, discount_value, gst_on, charges: [{ name, type, value }], payment }.
 * payment "due" leaves the bill unpaid (it shows under Pending payments); any other method settles it.
 * A billed order frees its table.
 */
/** A part payment: [{ method, amount }] that adds up to the bill, or a message saying what is wrong. */
const splitOf = (list, total, codes) => {
    const parts = (Array.isArray(list) ? list : []).map((p) => ({ method: p.method, amount: r2(num(p.amount, 0, 1e7)) })).filter((p) => p.amount > 0);
    if (parts.length < 2) return "Split the payment over at least two methods";
    if (parts.some((p) => !codes.includes(p.method))) return "Choose a method for each part";
    const sum = r2(parts.reduce((s, p) => s + p.amount, 0));
    if (Math.abs(sum - total) > 0.01) return `The parts add up to ₹${sum}, the bill is ₹${total}`;
    return parts;
};

/** The wallet's share of a payment, or a message when the customer has none or too little. */
const walletPart = async (payment, split, total, phone) => {
    const amount = payment === "wallet" ? total : Array.isArray(split) ? r2(split.filter((p) => p.method === "wallet").reduce((s, p) => s + p.amount, 0)) : 0;
    if (!amount) return { amount: 0 };
    if (!phone) return { error: "Add the customer’s mobile to pay from their wallet" };
    const bal = await More.walletBalance(phone);
    if (bal + 0.001 < amount) return { error: `The wallet has only ₹${bal}` };
    return { amount };
};

/** Marks a running order's bill as printed (the table shows "Bill printed" until it is settled). */
const MarkRestaurantPrinted = H("MarkRestaurantPrinted", {}, async (req, reply, me, d) => {
    await excuteQuery("UPDATE restaurant_orders SET printed_at = NOW() WHERE id = ? AND status = 'open'", [int(d.id)]);
    return ok(reply, null, "OK");
});

const BillRestaurantOrder = H("BillRestaurantOrder", { captain: false, codes: true }, async (req, reply, me, d, codes) => {
    const id = int(d.id);
    const [o] = await excuteQuery("SELECT id, status, type, customer_phone FROM restaurant_orders WHERE id = ?", [id]);
    if (!o || o.status !== "open") return bad(reply, "That order is already billed");
    const items = await excuteQuery("SELECT price, qty, gst FROM restaurant_order_items WHERE order_id = ?", [id]);
    if (!items.length) return bad(reply, "There is nothing on this order to bill");
    const due = d.payment === "due";
    if (!due && !settleCodes(codes).includes(d.payment)) return bad(reply, "Choose how the guest paid");
    if (due && !me.canDelete && !clean(d.customer_name, 80)) return bad(reply, "Add the guest’s name to leave the bill unpaid");
    const comp = d.payment === "complimentary";
    if (comp && !me.canDelete) return bad(reply, "Only an Admin or a Manager can give a bill on the house");
    const b = comp
        ? { ...billFor(items, { gst_on: false }), discount_type: "pct", discount_value: 100, cgst: 0, sgst: 0, charges: [], charges_total: 0, round_off: 0, total: 0 }
        : billFor(items, { discount_type: d.discount_type, discount_value: d.discount_value, charges: d.charges, gst_on: d.gst_on !== false && d.gst_on !== 0 });
    if (comp) b.discount = b.subtotal;
    if (!comp && b.discount && b.subtotal && b.discount / b.subtotal > 0.5 && !me.canDelete) return bad(reply, "A discount over half the bill needs a Manager");
    const split = d.payment === "part" ? splitOf(d.split, b.total, codes) : null;
    if (d.payment === "part" && typeof split === "string") return bad(reply, split);
    const phone = clean(d.customer_phone, 20) || o.customer_phone || "";
    const wallet = due || comp ? { amount: 0 } : await walletPart(d.payment, split, b.total, phone);
    if (wallet.error) return bad(reply, wallet.error);
    for (let tries = 0; ; tries++) {
        const [{ next }] = await excuteQuery("SELECT IFNULL(MAX(bill_no), 0) + 1 AS next FROM restaurant_orders");
        try {
            const r = await excuteQuery(
                `UPDATE restaurant_orders SET status = ?, bill_no = ?, subtotal = ?, discount_type = ?, discount_value = ?, discount = ?, charges = ?, charges_total = ?,
                   cgst = ?, sgst = ?, round_off = ?, total = ?, payment = ?, payment_split = ?, billed_at = NOW(), paid_at = ?, closed_at = NOW(),
                   customer_name = COALESCE(?, customer_name), customer_phone = COALESCE(?, customer_phone)
                 WHERE id = ? AND status = 'open'`,
                [due ? "due" : "paid", next, b.subtotal, b.discount_type, b.discount_value, b.discount, JSON.stringify(b.charges), b.charges_total,
                    b.cgst, b.sgst, b.round_off, b.total, due ? null : d.payment, split ? JSON.stringify(split) : null, due ? null : new Date(),
                    clean(d.customer_name, 80) || null, clean(d.customer_phone, 20) || null, id]);
            if (!r.affectedRows) return bad(reply, "That order is already billed");
            if (wallet.amount) await More.useWallet(phone, wallet.amount, id, next, me.id);
            // a table is done when it is billed; a pick-up paid first stays on the kitchen and token screens until it is made
            if (o.type === "dine_in") await excuteQuery("UPDATE restaurant_order_items SET kitchen_status = 'served', ready_at = IFNULL(ready_at, NOW()) WHERE order_id = ?", [id]);
            // raw materials used, by each dish's recipe (a stock problem never blocks the bill)
            await useStockForOrder(id, next, me.id).catch((e) => console.error("[restaurant] stock for order", id, e));
            return ok(reply, { id, bill_no: next, total: b.total }, due ? `Bill #${next} saved as unpaid` : `Bill #${next} paid`);
        } catch (e) {
            if (e.code !== "ER_DUP_ENTRY" || tries > 4) throw e;
        }
    }
});

/** Settles an unpaid bill from Pending payments. */
const SettleRestaurantBill = H("SettleRestaurantBill", { captain: false, codes: true }, async (req, reply, me, d, codes) => {
    if (!codes.includes(d.payment) && d.payment !== "part") return bad(reply, "Choose how the guest paid");
    const [o] = await excuteQuery("SELECT total, bill_no, customer_phone FROM restaurant_orders WHERE id = ? AND status = 'due'", [int(d.id)]);
    if (!o) return bad(reply, "That bill is already paid");
    const split = d.payment === "part" ? splitOf(d.split, Number(o.total), codes) : null;
    if (typeof split === "string") return bad(reply, split);
    const wallet = await walletPart(d.payment, split, Number(o.total), o.customer_phone || "");
    if (wallet.error) return bad(reply, wallet.error);
    const r = await excuteQuery("UPDATE restaurant_orders SET status = 'paid', payment = ?, payment_split = ?, paid_at = NOW() WHERE id = ? AND status = 'due'",
        [d.payment, split ? JSON.stringify(split) : null, int(d.id)]);
    if (!r.affectedRows) return bad(reply, "That bill is already paid");
    if (wallet.amount) await More.useWallet(o.customer_phone, wallet.amount, int(d.id), o.bill_no, me.id);
    return ok(reply, null, "Payment received");
});

/** Cancels a running order (Managers only). */
const CloseRestaurantOrder = H("CloseRestaurantOrder", { captain: false, codes: true }, async (req, reply, me, d, codes) => {
    if (d.status === "paid") return BillRestaurantOrder(req, reply);
    if (!me.canDelete) return bad(reply, "Only an Admin or a Manager can cancel an order");
    const r = await excuteQuery("UPDATE restaurant_orders SET status = 'cancelled', closed_at = NOW(), notes = CONCAT_WS(' · ', notes, ?) WHERE id = ? AND status = 'open'",
        [clean(d.reason, 120) || null, int(d.id)]);
    if (!r.affectedRows) return bad(reply, "That order is already closed");
    return ok(reply, null, "Order cancelled");
});

/* ---------------------------------------------------------------- history and reports */

const range = (d) => {
    const from = day(d.from) || new Date().toISOString().slice(0, 10);
    const to = day(d.to) || from;
    return from <= to ? [from, to] : [to, from];
};

/** One order with its dishes and KOTs (to view or print a bill). */
const GetRestaurantOrder = H("GetRestaurantOrder", {}, async (req, reply, me, d) => {
    const rows = await excuteQuery(`SELECT o.*, t.name AS table_name FROM restaurant_orders o LEFT JOIN restaurant_tables t ON t.id = o.table_id WHERE o.id = ?`, [int(d.id)]);
    if (!rows.length) return bad(reply, "That order was not found");
    const [o] = await withItems(rows);
    try { o.charges = JSON.parse(o.charges || "[]"); } catch { o.charges = []; }
    try { o.payment_split = JSON.parse(o.payment_split || "null"); } catch { o.payment_split = null; }
    return ok(reply, o);
});

/** Orders between two days (by when they were opened): { from, to, type, status, payment, q }. Also pending bills of any day with status "due". */
const GetRestaurantHistory = H("GetRestaurantHistory", { captain: false }, async (req, reply, me, d) => {
    const where = [], args = [];
    if (d.status !== "due") {
        const [from, to] = range(d);
        where.push("o.created_at >= ? AND o.created_at < DATE_ADD(?, INTERVAL 1 DAY)"); args.push(from, to);
    }
    if (TYPES.includes(d.type)) { where.push("o.type = ?"); args.push(d.type); }
    if (["open", "due", "paid", "cancelled"].includes(d.status)) { where.push("o.status = ?"); args.push(d.status); }
    if (/^[a-z0-9]{2,20}$/.test(String(d.payment || ""))) { where.push("o.payment = ?"); args.push(d.payment); }
    const q = clean(d.q, 60);
    if (q) { where.push("(o.bill_no = ? OR o.customer_name LIKE ? OR o.customer_phone LIKE ? OR t.name = ?)"); args.push(int(q), `%${q}%`, `%${q}%`, q); }
    const rows = await excuteQuery(
        `SELECT o.id, o.bill_no, o.token, o.source, o.waiter, o.type, o.status, o.table_id, t.name AS table_name, o.customer_name, o.customer_phone, o.subtotal, o.discount, o.cgst, o.sgst, o.total,
                o.payment, o.created_at, o.billed_at, o.paid_at, (SELECT IFNULL(SUM(qty), 0) FROM restaurant_order_items WHERE order_id = o.id) AS items
         FROM restaurant_orders o LEFT JOIN restaurant_tables t ON t.id = o.table_id
         ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY o.id DESC LIMIT 1000`, args);
    return ok(reply, rows);
});

/** Sales report for a range of days (by bill date): totals, by type, payment, hour, dish and category. */
const GetRestaurantReport = H("GetRestaurantReport", { captain: false }, async (req, reply, me, d) => {
    const [from, to] = range(d);
    const w = "o.status IN ('paid','due') AND o.billed_at >= ? AND o.billed_at < DATE_ADD(?, INTERVAL 1 DAY)";
    const a = [from, to];
    const [sum] = await excuteQuery(
        `SELECT COUNT(*) AS bills, IFNULL(SUM(total), 0) AS total, IFNULL(SUM(subtotal), 0) AS subtotal, IFNULL(SUM(discount), 0) AS discount,
                IFNULL(SUM(cgst + sgst), 0) AS tax, IFNULL(SUM(charges_total), 0) AS charges,
                IFNULL(SUM(CASE WHEN status = 'due' THEN total END), 0) AS due
         FROM restaurant_orders o WHERE ${w}`, a);
    const byType = await excuteQuery(`SELECT type, COUNT(*) AS bills, SUM(total) AS total FROM restaurant_orders o WHERE ${w} GROUP BY type`, a);
    const pays = await excuteQuery(`SELECT IFNULL(payment, 'due') AS payment, payment_split, total FROM restaurant_orders o WHERE ${w}`, a);
    const pm = new Map();
    const addPay = (k, amt, bill) => { const x = pm.get(k) || { payment: k, bills: 0, total: 0 }; x.total = r2(x.total + Number(amt)); x.bills += bill; pm.set(k, x); };
    pays.forEach((p) => {
        let parts = null;
        try { parts = p.payment === "part" ? JSON.parse(p.payment_split || "null") : null; } catch { parts = null; }
        if (parts) parts.forEach((x) => addPay(x.method, x.amount, 1)); else addPay(p.payment, p.total, 1);
    });
    const byPayment = [...pm.values()].sort((x, y) => y.total - x.total);
    const byHour = await excuteQuery(`SELECT HOUR(billed_at) AS hour, COUNT(*) AS bills, SUM(total) AS total FROM restaurant_orders o WHERE ${w} GROUP BY HOUR(billed_at) ORDER BY hour`, a);
    const byDay = await excuteQuery(`SELECT DATE_FORMAT(billed_at, '%Y-%m-%d') AS day, COUNT(*) AS bills, SUM(total) AS total FROM restaurant_orders o WHERE ${w} GROUP BY DATE_FORMAT(billed_at, '%Y-%m-%d') ORDER BY day`, a);
    const items = await excuteQuery(
        `SELECT i.name, IFNULL(i.category, '') AS category, SUM(i.qty) AS qty, SUM(i.qty * i.price) AS amount
         FROM restaurant_order_items i JOIN restaurant_orders o ON o.id = i.order_id WHERE ${w} GROUP BY i.name, IFNULL(i.category, '') ORDER BY qty DESC`, a);
    const byCategory = [...items.reduce((m, i) => { const k = i.category || "Other"; const c = m.get(k) || { category: k, qty: 0, amount: 0 }; c.qty += Number(i.qty); c.amount += Number(i.amount); return m.set(k, c); }, new Map()).values()]
        .sort((x, y) => y.amount - x.amount);
    const [cancelled] = await excuteQuery("SELECT COUNT(*) AS n FROM restaurant_orders WHERE status = 'cancelled' AND closed_at >= ? AND closed_at < DATE_ADD(?, INTERVAL 1 DAY)", a);
    return ok(reply, { from, to, sum, byType, byPayment, byHour, byDay, items, byCategory, cancelled: Number(cancelled.n) });
});

/* The screens beside Billing (RestaurantMore.js), behind the same gate. Captains get the QR orders only. */
const back = { captain: false, codes: true };
const more = {
    SaveRestaurantPaymentMethod: H("SaveRestaurantPaymentMethod", back, More.SaveRestaurantPaymentMethod),
    SaveRestaurantStation: H("SaveRestaurantStation", back, More.SaveRestaurantStation),
    DeleteRestaurantStation: H("DeleteRestaurantStation", back, More.DeleteRestaurantStation),
    GetRestaurantStaff: H("GetRestaurantStaff", back, More.GetRestaurantStaff),
    SetRestaurantCaptain: H("SetRestaurantCaptain", back, More.SetRestaurantCaptain),
    AddRestaurantWallet: H("AddRestaurantWallet", back, More.AddRestaurantWallet),
    GetRestaurantWallet: H("GetRestaurantWallet", back, More.GetRestaurantWallet),
    GetRestaurantExpenses: H("GetRestaurantExpenses", back, More.GetRestaurantExpenses),
    SaveRestaurantExpense: H("SaveRestaurantExpense", back, More.SaveRestaurantExpense),
    DeleteRestaurantExpense: H("DeleteRestaurantExpense", back, More.DeleteRestaurantExpense),
    GetRestaurantDayEnd: H("GetRestaurantDayEnd", back, More.GetRestaurantDayEnd),
    SaveRestaurantDayEnd: H("SaveRestaurantDayEnd", back, More.SaveRestaurantDayEnd),
    GetRestaurantPurchases: H("GetRestaurantPurchases", back, More.GetRestaurantPurchases),
    GetRestaurantPurchase: H("GetRestaurantPurchase", back, More.GetRestaurantPurchase),
    PayRestaurantPurchase: H("PayRestaurantPurchase", back, More.PayRestaurantPurchase),
    GetRestaurantReports: H("GetRestaurantReports", back, More.GetRestaurantReports),
    SaveRestaurantQr: H("SaveRestaurantQr", back, More.SaveRestaurantQr),
    AcceptRestaurantQrOrder: H("AcceptRestaurantQrOrder", {}, More.AcceptRestaurantQrOrder),
    RejectRestaurantQrOrder: H("RejectRestaurantQrOrder", {}, More.RejectRestaurantQrOrder),
};

module.exports = {
    ...more, placeItems, ensureAll: ensure, noCaptain,
    billFor,
    GetRestaurant, SaveRestaurantSettings, SaveRestaurantTable, DeleteRestaurantTable, MoveRestaurantOrder,
    SaveRestaurantCategory, DeleteRestaurantCategory, SaveRestaurantMenuItem, DeleteRestaurantMenuItem,
    AddRestaurantOrderItems, SaveRestaurantOrderDetails, SetRestaurantItemStatus, SetRestaurantItemQty, RemoveRestaurantOrderItem,
    BillRestaurantOrder, SettleRestaurantBill, MarkRestaurantPrinted, MergeRestaurantOrders, GetRestaurantCustomers, CloseRestaurantOrder, GetRestaurantOrder, GetRestaurantHistory, GetRestaurantReport,
};
