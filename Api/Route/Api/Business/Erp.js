const { excuteQuery } = require("../../../Database/db");
const once = require("../../../Utils/once");
const { ok, bad, clean, num, int, handler } = require("./common");

/**
 * ERP: stock, purchase orders and vendors.
 *   erp_vendors         who the business buys from
 *   erp_items           stock items: quantity on hand and the level to reorder at
 *   erp_purchases       a purchase order to a vendor: ordered → received (or cancelled)
 *   erp_purchase_lines  the items and quantities on a purchase order
 *   erp_stock_moves     every change to stock (received, adjusted by hand), newest first
 * Receiving a purchase order adds its quantities to stock.
 */
const ensure = once(async () => {
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS erp_vendors (
            id INT AUTO_INCREMENT PRIMARY KEY,
            name VARCHAR(100) NOT NULL,
            contact VARCHAR(100) NULL,
            phone VARCHAR(30) NULL,
            email VARCHAR(150) NULL,
            gstin VARCHAR(20) NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS erp_items (
            id INT AUTO_INCREMENT PRIMARY KEY,
            sku VARCHAR(40) NULL,
            name VARCHAR(100) NOT NULL,
            unit VARCHAR(20) NOT NULL DEFAULT 'pcs',
            qty DECIMAL(12,2) NOT NULL DEFAULT 0,
            reorder_level DECIMAL(12,2) NOT NULL DEFAULT 0,
            cost DECIMAL(12,2) NOT NULL DEFAULT 0,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS erp_purchases (
            id INT AUTO_INCREMENT PRIMARY KEY,
            vendor_id INT NOT NULL,
            status ENUM('ordered','received','cancelled') NOT NULL DEFAULT 'ordered',
            total DECIMAL(12,2) NOT NULL DEFAULT 0,
            note VARCHAR(255) NULL,
            created_by INT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            received_at DATETIME NULL,
            KEY idx_status (status)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS erp_purchase_lines (
            id INT AUTO_INCREMENT PRIMARY KEY,
            purchase_id INT NOT NULL,
            item_id INT NOT NULL,
            qty DECIMAL(12,2) NOT NULL,
            cost DECIMAL(12,2) NOT NULL DEFAULT 0,
            KEY idx_purchase (purchase_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS erp_stock_moves (
            id INT AUTO_INCREMENT PRIMARY KEY,
            item_id INT NOT NULL,
            change_qty DECIMAL(12,2) NOT NULL,
            reason VARCHAR(120) NOT NULL,
            created_by INT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            KEY idx_item (item_id, created_at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
});

const GetErp = handler("erp", "GetErp", async (req, reply) => {
    await ensure();
    const vendors = await excuteQuery("SELECT id, name, contact, phone, email, gstin FROM erp_vendors ORDER BY name");
    const items = await excuteQuery("SELECT id, sku, name, unit, qty, reorder_level, cost FROM erp_items ORDER BY name");
    const purchases = await excuteQuery(
        `SELECT p.id, p.vendor_id, v.name AS vendor_name, p.status, p.total, p.note, p.created_at, p.received_at
         FROM erp_purchases p LEFT JOIN erp_vendors v ON v.id = p.vendor_id ORDER BY FIELD(p.status, 'ordered', 'received', 'cancelled'), p.id DESC LIMIT 200`);
    const lines = purchases.length ? await excuteQuery(
        `SELECT l.id, l.purchase_id, l.item_id, i.name AS item_name, i.unit, l.qty, l.cost FROM erp_purchase_lines l LEFT JOIN erp_items i ON i.id = l.item_id
         WHERE l.purchase_id IN (${purchases.map(() => "?").join(",")}) ORDER BY l.id`, purchases.map((p) => p.id)) : [];
    const byP = new Map(purchases.map((p) => [p.id, { ...p, lines: [] }]));
    lines.forEach((l) => byP.get(l.purchase_id)?.lines.push(l));
    const moves = await excuteQuery(
        `SELECT m.id, m.item_id, i.name AS item_name, i.unit, m.change_qty, m.reason, m.created_at FROM erp_stock_moves m LEFT JOIN erp_items i ON i.id = m.item_id
         ORDER BY m.id DESC LIMIT 30`);
    return ok(reply, { vendors, items, purchases: [...byP.values()], moves });
});

const SaveErpVendor = handler("erp", "SaveErpVendor", async (req, reply, me, d) => {
    await ensure();
    const name = clean(d.name, 100);
    if (!name) return bad(reply, "Enter the vendor’s name");
    const email = clean(d.email, 150);
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return bad(reply, "Enter a valid email address");
    const vals = [name, clean(d.contact, 100) || null, clean(d.phone, 30) || null, email || null, clean(d.gstin, 20).toUpperCase() || null];
    const id = int(d.id);
    if (id) await excuteQuery("UPDATE erp_vendors SET name = ?, contact = ?, phone = ?, email = ?, gstin = ? WHERE id = ?", [...vals, id]);
    else await excuteQuery("INSERT INTO erp_vendors (name, contact, phone, email, gstin) VALUES (?, ?, ?, ?, ?)", vals);
    return ok(reply, null, id ? "Vendor saved" : "Vendor added");
});

const DeleteErpVendor = handler("erp", "DeleteErpVendor", async (req, reply, me, d) => {
    await ensure();
    if (!me.canDelete) return bad(reply, "Only an Admin or a Manager can remove a vendor");
    const [used] = await excuteQuery("SELECT id FROM erp_purchases WHERE vendor_id = ? LIMIT 1", [int(d.id)]);
    if (used) return bad(reply, "This vendor has purchase orders, so they stay on the list");
    await excuteQuery("DELETE FROM erp_vendors WHERE id = ?", [int(d.id)]);
    return ok(reply, null, "Vendor removed");
});

/** New stock item (its opening quantity is recorded as a stock move) or edit of name, unit, reorder level and cost. */
const SaveErpItem = handler("erp", "SaveErpItem", async (req, reply, me, d) => {
    await ensure();
    const name = clean(d.name, 100);
    if (!name) return bad(reply, "Enter the item’s name");
    const vals = [clean(d.sku, 40) || null, name, clean(d.unit, 20) || "pcs", num(d.reorder_level, 0, 1e9), num(d.cost, 0, 1e9)];
    const id = int(d.id);
    if (id) {
        await excuteQuery("UPDATE erp_items SET sku = ?, name = ?, unit = ?, reorder_level = ?, cost = ? WHERE id = ?", [...vals, id]);
        return ok(reply, null, "Item saved");
    }
    const opening = num(d.qty, 0, 1e9);
    const r = await excuteQuery("INSERT INTO erp_items (sku, name, unit, reorder_level, cost, qty) VALUES (?, ?, ?, ?, ?, ?)", [...vals, opening]);
    if (opening) await excuteQuery("INSERT INTO erp_stock_moves (item_id, change_qty, reason, created_by) VALUES (?, ?, 'Opening stock', ?)", [r.insertId, opening, me.id]);
    return ok(reply, null, "Item added");
});

const DeleteErpItem = handler("erp", "DeleteErpItem", async (req, reply, me, d) => {
    await ensure();
    if (!me.canDelete) return bad(reply, "Only an Admin or a Manager can remove an item");
    const [used] = await excuteQuery("SELECT id FROM erp_purchase_lines WHERE item_id = ? LIMIT 1", [int(d.id)]);
    if (used) return bad(reply, "This item is on a purchase order, so it stays on the list");
    await excuteQuery("DELETE FROM erp_stock_moves WHERE item_id = ?", [int(d.id)]);
    await excuteQuery("DELETE FROM erp_items WHERE id = ?", [int(d.id)]);
    return ok(reply, null, "Item removed");
});

/** Stock in or out by hand (used, damaged, counted): change is + or −; stock can't go below zero. */
const AdjustErpStock = handler("erp", "AdjustErpStock", async (req, reply, me, d) => {
    await ensure();
    const id = int(d.item_id);
    const change = num(d.change, -1e9, 1e9);
    if (!change) return bad(reply, "Enter how much to add or take away");
    const [it] = await excuteQuery("SELECT qty FROM erp_items WHERE id = ?", [id]);
    if (!it) return bad(reply, "Item not found");
    if (Number(it.qty) + change < 0) return bad(reply, `Only ${Number(it.qty)} in stock`);
    await excuteQuery("UPDATE erp_items SET qty = qty + ? WHERE id = ?", [change, id]);
    await excuteQuery("INSERT INTO erp_stock_moves (item_id, change_qty, reason, created_by) VALUES (?, ?, ?, ?)", [id, change, clean(d.reason, 120) || (change > 0 ? "Added by hand" : "Taken out by hand"), me.id]);
    return ok(reply, null, "Stock updated");
});

/** New purchase order: vendor_id and lines [{ item_id, qty, cost }]. */
const SaveErpPurchase = handler("erp", "SaveErpPurchase", async (req, reply, me, d) => {
    await ensure();
    const vendorId = int(d.vendor_id);
    const [v] = await excuteQuery("SELECT id FROM erp_vendors WHERE id = ?", [vendorId]);
    if (!v) return bad(reply, "Choose a vendor");
    const lines = (Array.isArray(d.lines) ? d.lines : []).slice(0, 100)
        .map((l) => ({ item_id: int(l.item_id), qty: num(l.qty, 0, 1e9), cost: num(l.cost, 0, 1e9) })).filter((l) => l.item_id && l.qty > 0);
    if (!lines.length) return bad(reply, "Add at least one item with a quantity");
    const known = await excuteQuery(`SELECT id FROM erp_items WHERE id IN (${lines.map(() => "?").join(",")})`, lines.map((l) => l.item_id));
    if (known.length !== new Set(lines.map((l) => l.item_id)).size) return bad(reply, "An item on this order is no longer in stock items");
    const total = lines.reduce((s, l) => s + l.qty * l.cost, 0);
    const r = await excuteQuery("INSERT INTO erp_purchases (vendor_id, total, note, created_by) VALUES (?, ?, ?, ?)", [vendorId, total, clean(d.note, 255) || null, me.id]);
    for (const l of lines) await excuteQuery("INSERT INTO erp_purchase_lines (purchase_id, item_id, qty, cost) VALUES (?, ?, ?, ?)", [r.insertId, l.item_id, l.qty, l.cost]);
    return ok(reply, { id: r.insertId }, `Purchase order PO-${r.insertId} created`);
});

/** received: adds every line to stock; cancelled: nothing changes in stock. */
const SetErpPurchaseStatus = handler("erp", "SetErpPurchaseStatus", async (req, reply, me, d) => {
    await ensure();
    const id = int(d.id);
    const status = d.status === "received" ? "received" : d.status === "cancelled" ? "cancelled" : null;
    if (!status) return bad(reply, "Unknown status");
    const r = await excuteQuery(`UPDATE erp_purchases SET status = ?, received_at = ${status === "received" ? "NOW()" : "NULL"} WHERE id = ? AND status = 'ordered'`, [status, id]);
    if (!r.affectedRows) return bad(reply, "This purchase order is already closed");
    if (status === "received") {
        const lines = await excuteQuery("SELECT item_id, qty, cost FROM erp_purchase_lines WHERE purchase_id = ?", [id]);
        for (const l of lines) {
            await excuteQuery("UPDATE erp_items SET qty = qty + ?, cost = IF(? > 0, ?, cost) WHERE id = ?", [l.qty, l.cost, l.cost, l.item_id]);
            await excuteQuery("INSERT INTO erp_stock_moves (item_id, change_qty, reason, created_by) VALUES (?, ?, ?, ?)", [l.item_id, l.qty, `Received on PO-${id}`, me.id]);
        }
    }
    return ok(reply, null, status === "received" ? "Received. Stock is updated." : "Purchase order cancelled");
});

module.exports = { GetErp, SaveErpVendor, DeleteErpVendor, SaveErpItem, DeleteErpItem, AdjustErpStock, SaveErpPurchase, SetErpPurchaseStatus };
