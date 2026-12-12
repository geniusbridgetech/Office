const { excuteQuery } = require("../../../Database/db");
const once = require("../../../Utils/once");
const { ok, bad, clean, num, int, day, handler } = require("./common");

/**
 * Restaurant stock: raw materials, a recipe for each dish, and every movement of stock.
 *   restaurant_stock_items   a raw material (Paneer, Milk, Rice…): unit, stock in hand, low-stock level, cost per unit
 *   restaurant_recipes       how much of each raw material one plate of a dish uses
 *   restaurant_stock_moves   every change to stock, signed: opening, purchase (+), sale (− by recipe when a bill is saved),
 *                            wastage (−), count (a physical count: the difference to what the system had)
 * Stock may go below zero (a sale is never refused for stock); the screen shows it in red.
 */
const ensure = once(async () => {
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS restaurant_stock_items (
            id INT AUTO_INCREMENT PRIMARY KEY,
            name VARCHAR(60) NOT NULL,
            unit VARCHAR(10) NOT NULL DEFAULT 'kg',
            category VARCHAR(40) NULL,
            stock DECIMAL(14,3) NOT NULL DEFAULT 0,
            min_stock DECIMAL(14,3) NOT NULL DEFAULT 0,
            cost DECIMAL(12,2) NOT NULL DEFAULT 0,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            UNIQUE KEY uq_stock_name (name)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS restaurant_recipes (
            id INT AUTO_INCREMENT PRIMARY KEY,
            menu_id INT NOT NULL,
            stock_id INT NOT NULL,
            qty DECIMAL(14,4) NOT NULL DEFAULT 0,
            UNIQUE KEY uq_recipe (menu_id, stock_id),
            KEY idx_recipe_stock (stock_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS restaurant_stock_moves (
            id INT AUTO_INCREMENT PRIMARY KEY,
            stock_id INT NOT NULL,
            kind ENUM('opening','purchase','sale','wastage','count') NOT NULL,
            qty DECIMAL(14,3) NOT NULL,
            balance DECIMAL(14,3) NOT NULL DEFAULT 0,
            cost DECIMAL(12,2) NOT NULL DEFAULT 0,
            order_id INT NULL,
            supplier VARCHAR(80) NULL,
            note VARCHAR(200) NULL,
            created_by INT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            KEY idx_move_stock (stock_id, created_at),
            KEY idx_move_day (created_at),
            KEY idx_move_order (order_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
});

const UNITS = ["kg", "g", "l", "ml", "pcs", "dozen", "packet", "box", "bottle", "can"];
const q3 = (n) => Math.round((Number(n) || 0) * 1000) / 1000;
const marks = (a) => a.map(() => "?").join(",");

/** Changes one item's stock by qty (signed) and writes the movement with the balance after it. */
const move = async (stockId, kind, qty, { cost = 0, order_id = null, supplier = null, note = null, by = null } = {}) => {
    await excuteQuery("UPDATE restaurant_stock_items SET stock = stock + ? WHERE id = ?", [qty, stockId]);
    const [s] = await excuteQuery("SELECT stock FROM restaurant_stock_items WHERE id = ?", [stockId]);
    await excuteQuery(
        "INSERT INTO restaurant_stock_moves (stock_id, kind, qty, balance, cost, order_id, supplier, note, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        [stockId, kind, qty, s ? s.stock : 0, cost, order_id, supplier, note, by]);
};

/**
 * Takes a billed order's raw materials out of stock, by each dish's recipe × plates sold.
 * Called by BillRestaurantOrder; runs once per order (a second call finds the sale already written and does nothing).
 */
const useStockForOrder = async (orderId, billNo, by) => {
    await ensure();
    const [done] = await excuteQuery("SELECT id FROM restaurant_stock_moves WHERE order_id = ? AND kind = 'sale' LIMIT 1", [orderId]);
    if (done) return;
    const rows = await excuteQuery(
        `SELECT r.stock_id, SUM(r.qty * i.qty) AS used, MAX(s.cost) AS cost
         FROM restaurant_order_items i JOIN restaurant_recipes r ON r.menu_id = i.menu_id JOIN restaurant_stock_items s ON s.id = r.stock_id
         WHERE i.order_id = ? GROUP BY r.stock_id`, [orderId]);
    for (const r of rows) {
        const used = q3(r.used);
        if (used > 0) await move(r.stock_id, "sale", -used, { cost: r.cost, order_id: orderId, note: `Bill #${billNo}`, by });
    }
};

/** How many raw materials are at or below their low-stock level (for the tab's badge). */
const lowStockCount = async () => {
    await ensure();
    const [{ n }] = await excuteQuery("SELECT COUNT(*) AS n FROM restaurant_stock_items WHERE stock <= min_stock AND (min_stock > 0 OR stock < 0)");
    return Number(n);
};

/** Raw materials, every recipe line and the suppliers used before. */
const GetRestaurantStock = handler("restaurant", "GetRestaurantStock", async (req, reply) => {
    await ensure();
    const items = await excuteQuery(
        `SELECT s.id, s.name, s.unit, s.category, s.stock, s.min_stock, s.cost,
                (SELECT COUNT(*) FROM restaurant_recipes r WHERE r.stock_id = s.id) AS dishes
         FROM restaurant_stock_items s ORDER BY s.name`);
    const recipes = await excuteQuery("SELECT menu_id, stock_id, qty FROM restaurant_recipes ORDER BY id");
    const suppliers = (await excuteQuery("SELECT DISTINCT supplier FROM restaurant_stock_moves WHERE supplier IS NOT NULL ORDER BY supplier LIMIT 200")).map((r) => r.supplier);
    return ok(reply, { items, recipes, suppliers, units: UNITS });
});

/** Adds or edits a raw material. A new one may start with an opening stock; after that stock changes only by entries. */
const SaveRestaurantStockItem = handler("restaurant", "SaveRestaurantStockItem", async (req, reply, me, d) => {
    await ensure();
    const name = clean(d.name, 60);
    if (!name) return bad(reply, "Enter the item’s name");
    const unit = UNITS.includes(d.unit) ? d.unit : "kg";
    const vals = [name, unit, clean(d.category, 40) || null, q3(num(d.min_stock, 0, 1e9)), num(d.cost, 0, 1e7)];
    const id = int(d.id);
    try {
        if (id) {
            await excuteQuery("UPDATE restaurant_stock_items SET name = ?, unit = ?, category = ?, min_stock = ?, cost = ? WHERE id = ?", [...vals, id]);
            return ok(reply, null, "Item saved");
        }
        const r = await excuteQuery("INSERT INTO restaurant_stock_items (name, unit, category, min_stock, cost) VALUES (?, ?, ?, ?, ?)", vals);
        const opening = q3(num(d.stock, 0, 1e9));
        if (opening) await move(r.insertId, "opening", opening, { cost: vals[4], note: "Opening stock", by: me.id });
        return ok(reply, { id: r.insertId }, "Item added");
    } catch (e) {
        if (e.code === "ER_DUP_ENTRY") return bad(reply, `${name} is already in your stock list`);
        throw e;
    }
});

/** Removes a raw material, its recipe lines and its history (Managers only). */
const DeleteRestaurantStockItem = handler("restaurant", "DeleteRestaurantStockItem", async (req, reply, me, d) => {
    await ensure();
    if (!me.canDelete) return bad(reply, "Only an Admin or a Manager can remove a stock item");
    const id = int(d.id);
    await excuteQuery("DELETE FROM restaurant_recipes WHERE stock_id = ?", [id]);
    await excuteQuery("DELETE FROM restaurant_stock_moves WHERE stock_id = ?", [id]);
    await excuteQuery("DELETE FROM restaurant_stock_items WHERE id = ?", [id]);
    return ok(reply, null, "Item removed");
});

/** Replaces a dish's recipe: { menu_id, lines: [{ stock_id, qty }] } (qty used by one plate, in the item's unit). */
const SaveRestaurantRecipe = handler("restaurant", "SaveRestaurantRecipe", async (req, reply, me, d) => {
    await ensure();
    const menuId = int(d.menu_id);
    const [dish] = await excuteQuery("SELECT id, name FROM restaurant_menu WHERE id = ?", [menuId]);
    if (!dish) return bad(reply, "That dish was not found");
    const seen = new Map();
    for (const l of Array.isArray(d.lines) ? d.lines.slice(0, 40) : []) {
        const sid = int(l.stock_id), qty = Math.round(num(l.qty, 0, 1e6) * 10000) / 10000;
        if (sid && qty > 0) seen.set(sid, (seen.get(sid) || 0) + qty);
    }
    const ids = [...seen.keys()];
    if (ids.length) {
        const found = await excuteQuery(`SELECT id FROM restaurant_stock_items WHERE id IN (${marks(ids)})`, ids);
        if (found.length !== ids.length) return bad(reply, "One of those items is no longer in stock. Reload and try again.");
    }
    await excuteQuery("DELETE FROM restaurant_recipes WHERE menu_id = ?", [menuId]);
    for (const [sid, qty] of seen) await excuteQuery("INSERT INTO restaurant_recipes (menu_id, stock_id, qty) VALUES (?, ?, ?)", [menuId, sid, qty]);
    return ok(reply, null, ids.length ? `Recipe saved for ${dish.name}` : `Recipe cleared for ${dish.name}`);
});

/**
 * A stock entry over one or more items: { kind, lines: [{ stock_id, qty, cost }], supplier, note }
 *   purchase  stock received (+qty); a cost per unit updates the item's cost
 *   wastage   spoilt or spilt (−qty)
 *   count     a physical count: qty is what is on the shelf; the difference is written (Managers only)
 */
const SaveRestaurantStockEntry = handler("restaurant", "SaveRestaurantStockEntry", async (req, reply, me, d) => {
    await ensure();
    const kind = ["purchase", "wastage", "count"].includes(d.kind) ? d.kind : null;
    if (!kind) return bad(reply, "Choose the kind of entry");
    if (kind === "count" && !me.canDelete) return bad(reply, "Only an Admin or a Manager can correct stock by a count");
    const lines = (Array.isArray(d.lines) ? d.lines.slice(0, 100) : [])
        .map((l) => ({ stock_id: int(l.stock_id), qty: q3(num(l.qty, 0, 1e9)), cost: num(l.cost, 0, 1e7), filled: l.qty !== "" && l.qty !== null && l.qty !== undefined }))
        .filter((l) => l.stock_id && (kind === "count" ? l.filled : l.qty > 0));
    if (!lines.length) return bad(reply, kind === "count" ? "Enter the count for at least one item" : "Enter a quantity for at least one item");
    const ids = lines.map((l) => l.stock_id);
    const items = await excuteQuery(`SELECT id, stock, cost FROM restaurant_stock_items WHERE id IN (${marks(ids)})`, ids);
    const byId = new Map(items.map((i) => [i.id, i]));
    if (lines.some((l) => !byId.has(l.stock_id))) return bad(reply, "One of those items is no longer in stock. Reload and try again.");
    const supplier = kind === "purchase" ? clean(d.supplier, 80) || null : null;
    const note = clean(d.note, 200) || null;
    let n = 0, value = 0;
    for (const l of lines) {
        const it = byId.get(l.stock_id);
        if (kind === "purchase") {
            const cost = l.cost || Number(it.cost);
            if (l.cost) await excuteQuery("UPDATE restaurant_stock_items SET cost = ? WHERE id = ?", [l.cost, l.stock_id]);
            await move(l.stock_id, "purchase", l.qty, { cost, supplier, note, by: me.id });
            value += cost * l.qty;
        } else if (kind === "wastage") {
            await move(l.stock_id, "wastage", -l.qty, { cost: it.cost, note, by: me.id });
            value += Number(it.cost) * l.qty;
        } else {
            const diff = q3(l.qty - Number(it.stock));
            if (!diff) continue;
            await move(l.stock_id, "count", diff, { cost: it.cost, note: note || "Physical count", by: me.id });
        }
        n++;
    }
    const msg = kind === "purchase" ? `Stock received: ${n} item${n === 1 ? "" : "s"}, ₹${Math.round(value).toLocaleString("en-IN")}`
        : kind === "wastage" ? `Wastage written: ${n} item${n === 1 ? "" : "s"}`
            : n ? `Stock corrected for ${n} item${n === 1 ? "" : "s"}` : "The count matches the stock";
    return ok(reply, null, msg);
});

/**
 * Stock movements between two days, with a summary per item: { from, to, stock_id, kind }.
 *   summary: opening balance, purchased, used in sales, wasted, count corrections, closing balance and the value used
 */
const GetRestaurantStockMoves = handler("restaurant", "GetRestaurantStockMoves", async (req, reply, me, d) => {
    await ensure();
    const today = new Date().toISOString().slice(0, 10);
    let from = day(d.from) || today, to = day(d.to) || from;
    if (from > to) [from, to] = [to, from];
    const where = ["m.created_at >= ? AND m.created_at < DATE_ADD(?, INTERVAL 1 DAY)"], args = [from, to];
    if (int(d.stock_id)) { where.push("m.stock_id = ?"); args.push(int(d.stock_id)); }
    if (["opening", "purchase", "sale", "wastage", "count"].includes(d.kind)) { where.push("m.kind = ?"); args.push(d.kind); }
    const moves = await excuteQuery(
        `SELECT m.id, m.stock_id, s.name, s.unit, m.kind, m.qty, m.balance, m.cost, m.order_id, m.supplier, m.note, m.created_at, u.name AS by_name
         FROM restaurant_stock_moves m JOIN restaurant_stock_items s ON s.id = m.stock_id LEFT JOIN user u ON u.id = m.created_by
         WHERE ${where.join(" AND ")} ORDER BY m.id DESC LIMIT 1000`, args).catch(async (e) => {
        if (e.code !== "ER_NO_SUCH_TABLE" && e.code !== "ER_BAD_FIELD_ERROR") throw e;
        return excuteQuery(`SELECT m.id, m.stock_id, s.name, s.unit, m.kind, m.qty, m.balance, m.cost, m.order_id, m.supplier, m.note, m.created_at, NULL AS by_name
             FROM restaurant_stock_moves m JOIN restaurant_stock_items s ON s.id = m.stock_id WHERE ${where.join(" AND ")} ORDER BY m.id DESC LIMIT 1000`, args);
    });
    const summary = await excuteQuery(
        `SELECT s.id, s.name, s.unit, s.stock, s.cost,
                IFNULL(SUM(CASE WHEN m.created_at < ? THEN m.qty END), 0) AS opening,
                IFNULL(SUM(CASE WHEN m.created_at >= ? AND m.created_at < DATE_ADD(?, INTERVAL 1 DAY) AND m.kind IN ('purchase','opening') THEN m.qty END), 0) AS purchased,
                IFNULL(SUM(CASE WHEN m.created_at >= ? AND m.created_at < DATE_ADD(?, INTERVAL 1 DAY) AND m.kind = 'sale' THEN -m.qty END), 0) AS used,
                IFNULL(SUM(CASE WHEN m.created_at >= ? AND m.created_at < DATE_ADD(?, INTERVAL 1 DAY) AND m.kind = 'sale' THEN -m.qty * m.cost END), 0) AS used_value,
                IFNULL(SUM(CASE WHEN m.created_at >= ? AND m.created_at < DATE_ADD(?, INTERVAL 1 DAY) AND m.kind = 'wastage' THEN -m.qty END), 0) AS wasted,
                IFNULL(SUM(CASE WHEN m.created_at >= ? AND m.created_at < DATE_ADD(?, INTERVAL 1 DAY) AND m.kind = 'count' THEN m.qty END), 0) AS counted,
                IFNULL(SUM(CASE WHEN m.created_at < DATE_ADD(?, INTERVAL 1 DAY) THEN m.qty END), 0) AS closing
         FROM restaurant_stock_items s LEFT JOIN restaurant_stock_moves m ON m.stock_id = s.id
         ${int(d.stock_id) ? "WHERE s.id = ?" : ""}
         GROUP BY s.id ORDER BY s.name`,
        [from, from, to, from, to, from, to, from, to, from, to, to, ...(int(d.stock_id) ? [int(d.stock_id)] : [])]);
    return ok(reply, { from, to, moves, summary });
});

module.exports = {
    useStockForOrder, lowStockCount,
    GetRestaurantStock, SaveRestaurantStockItem, DeleteRestaurantStockItem, SaveRestaurantRecipe, SaveRestaurantStockEntry, GetRestaurantStockMoves,
};
