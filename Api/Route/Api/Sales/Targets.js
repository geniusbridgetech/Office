const CT = require("../../../Utils/CompanyTime");
const { excuteQuery } = require("../../../Database/db");
const once = require("../../../Utils/once");
const { notify } = require("../../../Utils/Notify");
const { isManagement } = require("../../../Utils/Security");

/**
 * Sales targets: a Manager or Admin sets levels for the month
 *   (reach $10,000 → $2,000 incentive, reach $20,000 → $3,000 + Domestic trip, ...).
 * A sales person's amount is the value of the deals they closed this month, the same number
 * as "Deal value" on the dashboard. A plan stays in force in later months until it is changed.
 *
 *   sales_target_plans  month + user_id (0 = everyone in Sales, else one person's own plan)
 *   sales_target_hits   a level a person reached in a month (seen_at: the celebration was shown)
 */
const ensure = once(async () => {
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS sales_target_plans (
            id INT AUTO_INCREMENT PRIMARY KEY,
            month CHAR(7) NOT NULL,
            user_id INT NOT NULL DEFAULT 0,
            tiers TEXT NOT NULL,
            updated_by INT NULL,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            UNIQUE KEY uq_plan (month, user_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS sales_target_hits (
            id INT AUTO_INCREMENT PRIMARY KEY,
            user_id INT NOT NULL,
            month CHAR(7) NOT NULL,
            amount INT NOT NULL,
            incentive INT NOT NULL DEFAULT 0,
            reward VARCHAR(255) NULL,
            seen_at DATETIME NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            UNIQUE KEY uq_hit (user_id, month, amount)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
});

const ok = (reply, data, message = "OK") => reply.send({ error: "False", status: 1, message, data });
const bad = (reply, message) => reply.send({ error: "True", status: 0, message });
const body = (req) => req.body?.data || req.body || {};
const money = (v) => Number(String(v == null ? "" : v).replace(/[^\d.]/g, "")) || 0;
const usd = (n) => `$${Math.round(Number(n) || 0).toLocaleString("en-US")}`;
/** The reward money: in dollars or rupees, called "incentive" or "bonus" (the Manager picks). */
const curOf = (v) => (String(v || "").toUpperCase() === "INR" ? "INR" : "USD");
const wordOf = (v) => (String(v || "").toLowerCase() === "bonus" ? "bonus" : "incentive");
const pay = (n, cur) => (cur === "INR" ? `₹${Math.round(Number(n) || 0).toLocaleString("en-IN")}` : usd(n));
const CLOSED = ["deal closed / signed", "signed"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** Keep only good levels: amount above 0, sorted, no doubles, at most 8. */
const cleanTiers = (list) => {
    const seen = new Set();
    return (Array.isArray(list) ? list : [])
        .map((t) => ({ amount: Math.round(money(t?.amount)), incentive: Math.round(money(t?.incentive)), reward: String(t?.reward || "").trim().slice(0, 120), cur: curOf(t?.cur), word: wordOf(t?.word), tcur: curOf(t?.tcur) }))
        .filter((t) => t.amount > 0 && t.amount <= 100000000 && !seen.has(t.amount) && seen.add(t.amount))
        .sort((a, b) => a.amount - b.amount).slice(0, 8);
};
const parseTiers = (s) => { try { return cleanTiers(JSON.parse(s)); } catch { return []; } };

const thisMonth = async () => {
    const p = CT.partsIn(await CT.companyTz());
    const two = (n) => String(n).padStart(2, "0");
    const last = new Date(p.year, p.month, 0).getDate();
    return { month: `${p.year}-${two(p.month)}`, from: `${p.year}-${two(p.month)}-01`, to: `${p.year}-${two(p.month)}-${two(last)} 23:59:59`, label: `${MONTHS[p.month - 1]} ${p.year}` };
};

/** The plans in force this month: the newest one up to this month, for everyone (0) and per person. */
const plansFor = async (month) => {
    const rows = await excuteQuery("SELECT user_id, month, tiers FROM sales_target_plans WHERE month <= ? ORDER BY month DESC", [month]);
    const by = new Map();
    for (const r of rows || []) if (!by.has(Number(r.user_id))) by.set(Number(r.user_id), parseTiers(r.tiers));
    return by;
};
const tiersOf = (plans, userId) => { const own = plans.get(Number(userId)); return own && own.length ? own : plans.get(0) || []; };

const salesPeople = () => excuteQuery("SELECT id, name, username FROM user WHERE status = 1 AND type = 4 AND UPPER(COALESCE(team, '')) = 'SALES' ORDER BY name");

/** Each sales person's closed deal value this month (the dashboard's rule: they made, lead or called the sale). */
const achievedBy = async (people, m) => {
    const rows = await excuteQuery(
        "SELECT created_by, lead_by, call_by, feedback, amount FROM sales_lead WHERE (status IS NULL OR status <> 'DELETED') AND date_created BETWEEN ? AND ?", [m.from, m.to]);
    const closed = (rows || []).filter((r) => CLOSED.includes(String(r.feedback || "").trim().toLowerCase()));
    const out = new Map();
    for (const u of people) {
        const names = [u.name, u.username].filter(Boolean).map((n) => String(n).trim());
        let sum = 0, deals = 0;
        for (const r of closed) {
            if (Number(r.created_by) === Number(u.id) || names.includes(String(r.lead_by || "").trim()) || names.includes(String(r.call_by || "").trim())) { sum += money(r.amount); deals++; }
        }
        out.set(Number(u.id), { amount: sum, deals });
    }
    return out;
};

const rewardText = (t) => [t.incentive ? `${pay(t.incentive, t.cur)} ${t.word || "incentive"}` : "", t.reward].filter(Boolean).join(" + ");

/**
 * Write down newly reached levels (and tell the person and the managers), and take back levels
 * that are no longer reached (a deal was reopened or the plan changed). Never throws.
 */
const check = async () => {
    try {
        await ensure();
        const m = await thisMonth();
        const people = await salesPeople();
        if (!people || !people.length) return;
        const plans = await plansFor(m.month);
        if (!plans.size) return;
        const got = await achievedBy(people, m);
        const hits = await excuteQuery("SELECT id, user_id, amount FROM sales_target_hits WHERE month = ?", [m.month]);
        let managers = null;
        for (const u of people) {
            const reached = tiersOf(plans, u.id).filter((t) => t.amount <= (got.get(Number(u.id))?.amount || 0));
            const mine = (hits || []).filter((h) => Number(h.user_id) === Number(u.id));
            for (const h of mine) if (!reached.some((t) => t.amount === Number(h.amount))) await excuteQuery("DELETE FROM sales_target_hits WHERE id = ?", [h.id]);
            for (const t of reached) {
                if (mine.some((h) => Number(h.amount) === t.amount)) continue;
                const r = await excuteQuery("INSERT IGNORE INTO sales_target_hits (user_id, month, amount, incentive, reward) VALUES (?, ?, ?, ?, ?)", [u.id, m.month, t.amount, t.incentive, t.reward || null]);
                if (!r || !r.affectedRows) continue;
                const who = u.name || u.username;
                await notify(u.id, { title: `Target reached: ${pay(t.amount, t.tcur)}`, message: `You earned ${rewardText(t) || "this level"}. Well done!`, link: "/Dashboard", kind: "sales_target", type: "success" });
                if (!managers) managers = (await excuteQuery("SELECT id FROM user WHERE status = 1 AND type IN (1, 3)")) || [];
                await notify(managers.map((x) => x.id).filter((id) => Number(id) !== Number(u.id)),
                    { title: `${who} reached the ${pay(t.amount, t.tcur)} sales target`, message: `${m.label}. Reward: ${rewardText(t) || "none set"}.`, link: "/Dashboard", kind: "sales_target", type: "success", sender: who });
            }
        }
    } catch (e) {
        console.error("SalesTargets.check:", e.message);
    }
};

const personView = (u, tiers, a) => {
    const amount = a?.amount || 0;
    const reached = tiers.filter((t) => t.amount <= amount).length;
    return { id: u.id, name: u.name || u.username, amount, deals: a?.deals || 0, tiers, reached, next: tiers[reached] || null };
};

/** POST /getSalesTargets → Sales: { mine, celebrate }.  Manager / Admin: { plan, team, people }. */
const GetSalesTargets = async (req, reply) => {
    try {
        await ensure();
        await check();
        const me = req.userdata || {};
        const m = await thisMonth();
        const plans = await plansFor(m.month);
        const people = (await salesPeople()) || [];
        const got = await achievedBy(people, m);
        const data = { month: m.month, month_label: m.label, can_edit: isManagement(me.type) };
        if (data.can_edit) {
            data.plan = plans.get(0) || [];
            data.team = people.map((u) => ({ ...personView(u, tiersOf(plans, u.id), got.get(Number(u.id))), own_plan: !!(plans.get(Number(u.id)) || []).length }))
                .sort((a, b) => b.amount - a.amount || String(a.name).localeCompare(String(b.name)));
        } else {
            const u = people.find((x) => Number(x.id) === Number(me.id));
            if (!u) return ok(reply, { ...data, mine: null });
            data.mine = personView(u, tiersOf(plans, u.id), got.get(Number(u.id)));
            const fresh = await excuteQuery("SELECT amount, incentive, reward FROM sales_target_hits WHERE user_id = ? AND month = ? AND seen_at IS NULL ORDER BY amount", [me.id, m.month]);
            data.celebrate = (fresh || []).map((h) => {
                const t = data.mine.tiers.find((x) => x.amount === Number(h.amount));
                return { amount: Number(h.amount), incentive: Number(h.incentive), reward: h.reward || "", cur: curOf(t?.cur), word: wordOf(t?.word), tcur: curOf(t?.tcur) };
            });
        }
        return ok(reply, data);
    } catch (e) {
        console.error("GetSalesTargets:", e.message);
        return bad(reply, "Could not load the sales targets");
    }
};

/** POST /saveSalesTargets { user_id (0 = everyone in Sales), tiers: [{ amount, incentive, reward }] } — Manager / Admin. */
const SaveSalesTargets = async (req, reply) => {
    try {
        const me = req.userdata || {};
        if (!isManagement(me.type)) return bad(reply, "Only a Manager or Admin can set sales targets");
        await ensure();
        const p = body(req);
        const userId = Math.max(0, parseInt(p.user_id, 10) || 0);
        const tiers = cleanTiers((Array.isArray(p.tiers) ? p.tiers : []).map((t) => ({ ...t, cur: p.cur || t?.cur, word: p.word || t?.word, tcur: p.tcur || t?.tcur })));
        const m = await thisMonth();
        if (userId) {
            const [u] = await excuteQuery("SELECT id FROM user WHERE id = ? AND status = 1 AND type = 4 AND UPPER(COALESCE(team, '')) = 'SALES' LIMIT 1", [userId]);
            if (!u) return bad(reply, "This person is not in the Sales team");
        }
        if (userId && !tiers.length) {
            // no levels for one person: they go back to the plan for everyone
            await excuteQuery("DELETE FROM sales_target_plans WHERE user_id = ?", [userId]);
        } else {
            await excuteQuery(
                "INSERT INTO sales_target_plans (month, user_id, tiers, updated_by) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE tiers = VALUES(tiers), updated_by = VALUES(updated_by)",
                [m.month, userId, JSON.stringify(tiers), me.id || null]);
        }
        const people = (await salesPeople()) || [];
        const to = (userId ? people.filter((u) => Number(u.id) === userId) : people).map((u) => u.id);
        if (tiers.length) {
            await notify(to, { title: `Sales targets for ${m.label}`, message: `Top level: reach ${pay(tiers[tiers.length - 1].amount, tiers[tiers.length - 1].tcur)} for ${rewardText(tiers[tiers.length - 1]) || "a reward"}. See your dashboard.`,
                link: "/Dashboard", kind: "sales_target", type: "info", sender: me.name || me.username });
        }
        await check();
        return ok(reply, { month: m.month, user_id: userId, tiers }, "Targets saved");
    } catch (e) {
        console.error("SaveSalesTargets:", e.message);
        return bad(reply, "Could not save the targets");
    }
};

/** POST /seenSalesTarget — the celebration was shown; do not show it again. */
const SeenSalesTarget = async (req, reply) => {
    try {
        await ensure();
        await excuteQuery("UPDATE sales_target_hits SET seen_at = NOW() WHERE user_id = ? AND seen_at IS NULL", [req.userdata.id]);
        return ok(reply, null);
    } catch (e) {
        console.error("SeenSalesTarget:", e.message);
        return ok(reply, null);
    }
};

module.exports = { GetSalesTargets, SaveSalesTargets, SeenSalesTarget, check };
