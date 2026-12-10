const fs = require("fs");
const CT = require("../../../Utils/CompanyTime");
const path = require("path");
const crypto = require("crypto");
const { excuteQuery } = require("../../../Database/db");
const tenant = require("../../../Database/tenant");
const once = require("../../../Utils/once");

/**
 * Ensure `sales_lead` table exists in database and has all required columns
 */
const ensureSalesTableRaw = async () => {
    try {
        await excuteQuery(`
            CREATE TABLE IF NOT EXISTS sales_lead (
                id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
                lead_date VARCHAR(50) NULL,
                lead_by VARCHAR(100) NULL,
                call_by VARCHAR(100) NULL,
                linkedin_id VARCHAR(100) NULL,
                candidate_name VARCHAR(255) NOT NULL,
                job_role VARCHAR(255) NULL,
                visa VARCHAR(50) NULL,
                contact_number VARCHAR(100) NULL,
                feedback VARCHAR(255) NULL,
                linkedin_url TEXT NULL,
                email VARCHAR(255) NULL,
                amount VARCHAR(100) NULL,
                month VARCHAR(50) NULL,
                notes TEXT NULL,
                status VARCHAR(50) DEFAULT 'ACTIVE',
                created_by INT NULL,
                date_created DATETIME DEFAULT CURRENT_TIMESTAMP,
                date_updated DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                INDEX idx_lead_date (lead_date),
                INDEX idx_lead_by (lead_by),
                INDEX idx_call_by (call_by),
                INDEX idx_month (month),
                INDEX idx_candidate (candidate_name)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        `);
        // Next follow-up date (added later; checked first so the server log stays clean)
        const col = await excuteQuery("SHOW COLUMNS FROM sales_lead LIKE 'follow_up_date'");
        if (!col?.length) {
            await excuteQuery("ALTER TABLE sales_lead ADD COLUMN follow_up_date DATE NULL, ADD INDEX idx_follow_up (follow_up_date)");
        }
        // Payment: PENDING (amount promised for payment_date) or RECEIVED (amount paid on payment_date)
        const pay = await excuteQuery("SHOW COLUMNS FROM sales_lead LIKE 'payment_status'");
        if (!pay?.length) {
            await excuteQuery(`ALTER TABLE sales_lead ADD COLUMN payment_status VARCHAR(20) NULL, ADD COLUMN payment_amount VARCHAR(50) NULL,
                ADD COLUMN payment_date DATE NULL, ADD INDEX idx_payment (payment_status, payment_date)`);
        }
        // Proof of payment (screenshot or PDF), kept in the private folder
        const proof = await excuteQuery("SHOW COLUMNS FROM sales_lead LIKE 'payment_proof'");
        if (!proof?.length) {
            await excuteQuery("ALTER TABLE sales_lead ADD COLUMN payment_proof VARCHAR(100) NULL, ADD COLUMN payment_proof_name VARCHAR(255) NULL, ADD COLUMN payment_proof_at DATETIME NULL");
        }
        // Every proof ever uploaded for an entry (a new one never replaces an old one)
        await excuteQuery(`
            CREATE TABLE IF NOT EXISTS sales_payment_proofs (
                id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
                sale_id INT NOT NULL,
                file VARCHAR(100) NOT NULL,
                original_name VARCHAR(255) NULL,
                size INT NULL,
                uploaded_by INT NULL,
                uploaded_by_name VARCHAR(255) NULL,
                date_created DATETIME DEFAULT CURRENT_TIMESTAMP,
                INDEX idx_spp_sale (sale_id)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
        // Proofs saved before the history existed become its first entries
        await excuteQuery(`
            INSERT INTO sales_payment_proofs (sale_id, file, original_name, date_created)
            SELECT s.id, s.payment_proof, s.payment_proof_name, COALESCE(s.payment_proof_at, NOW()) FROM sales_lead s
            WHERE s.payment_proof IS NOT NULL AND NOT EXISTS (SELECT 1 FROM sales_payment_proofs p WHERE p.file = s.payment_proof)`);

    } catch (e) {
        console.error("ensureSalesTable error:", e);
    }
};
const ensureSalesTable = once(ensureSalesTableRaw);

const PAY_STATUSES = ["PENDING", "RECEIVED"];
const cleanPayStatus = (v) => (PAY_STATUSES.includes(String(v || "").toUpperCase()) ? String(v).toUpperCase() : null);
const cleanMoney = (v) => (String(v ?? "").trim().slice(0, 50) || null);

/** "2026-12-10" → itself; anything else (empty, bad) → null. */
const cleanDate = (v) => {
    const t = String(v || "").trim().slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(t) && !Number.isNaN(Date.parse(`${t}T00:00:00Z`)) ? t : null;
}; // runs once per server start, not on every request

// Initialize table
ensureSalesTable();


/** Month sheet label with its year, e.g. "Dec 2026" (from a lead date like 12/1/2026 or 2026-12-01; else today). */
const SHEET_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const sheetMonthFor = (leadDate) => {
    let d = null;
    const s = String(leadDate || "").trim();
    let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
    if (m) d = new Date(+m[1], +m[2] - 1, +m[3]);
    else if ((m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s))) d = new Date(+m[3], +m[1] - 1, +m[2]);
    if (!d || isNaN(d)) d = new Date();
    return `${SHEET_SHORT[d.getMonth()]} ${d.getFullYear()}`;
};

/**
 * 1. Get Sales Records (with optional filtering by month, search, staff, feedback)
 */
const GetSales = async (req, reply) => {
    try {
        await ensureSalesTable();

        const payload = req.body?.data || req.body || {};
        const { month, search, feedback, visa, lead_by } = payload;

        let query = "SELECT *, DATE_FORMAT(follow_up_date, '%Y-%m-%d') AS follow_up, DATE_FORMAT(payment_date, '%Y-%m-%d') AS pay_date FROM sales_lead WHERE status != 'DELETED'";
        const params = [];

        if (month && month !== 'ALL') {
            query += " AND month = ?";
            params.push(month);
        }

        if (feedback && feedback !== 'ALL') {
            query += " AND feedback = ?";
            params.push(feedback);
        }

        if (visa && visa !== 'ALL') {
            query += " AND visa = ?";
            params.push(visa);
        }

        if (lead_by && lead_by !== 'ALL') {
            query += " AND lead_by = ?";
            params.push(lead_by);
        }

        if (search && search.trim() !== '') {
            const term = `%${search.trim()}%`;
            query += " AND (candidate_name LIKE ? OR contact_number LIKE ? OR email LIKE ? OR linkedin_id LIKE ? OR job_role LIKE ? OR lead_by LIKE ? OR call_by LIKE ?)";
            params.push(term, term, term, term, term, term, term);
        }

        query += " ORDER BY id DESC";

        const results = await excuteQuery(query, params);
        await require("../Pipeline/Pipeline").ensurePipelineTables();
        const steps = results.length ? await excuteQuery("SELECT id, sales_lead_id, stage FROM pipeline_candidates WHERE sales_lead_id IN (?)", [results.map((r) => r.id)]) : [];
        const stepByLead = Object.fromEntries((steps || []).map((s) => [s.sales_lead_id, s]));
        const proofCounts = results.length ? await excuteQuery("SELECT sale_id, COUNT(*) AS n FROM sales_payment_proofs WHERE sale_id IN (?) GROUP BY sale_id", [results.map((r) => r.id)]) : [];
        const proofsByLead = Object.fromEntries((proofCounts || []).map((p) => [p.sale_id, Number(p.n)]));
        // Each entry's agreement (Draft / Sent / Signed), by its pipeline record or Sales entry
        await require("../Agreements/Agreements").ensureTables();
        const pipeIds = (steps || []).map((x) => x.id);
        const ags = results.length ? await excuteQuery(
            `SELECT id, pipeline_id, sale_id, status, kind FROM candidate_agreements WHERE status <> 'CANCELLED' AND (sale_id IN (?)${pipeIds.length ? " OR pipeline_id IN (?)" : ""}) ORDER BY id`,
            pipeIds.length ? [results.map((r) => r.id), pipeIds] : [results.map((r) => r.id)]) : [];
        const leadOfPipe = Object.fromEntries((steps || []).map((x) => [x.id, x.sales_lead_id]));
        const agreementByLead = {};
        const finalByLead = {};
        for (const g of ags || []) (g.kind === "FINAL" ? finalByLead : agreementByLead)[g.sale_id || leadOfPipe[g.pipeline_id]] = g.status; // newest wins

        // Normalize data keys to match frontend naming
        const normalized = results.map(row => ({
            id: row.id,
            date: row.lead_date || '',
            leadBy: row.lead_by || '',
            callBy: row.call_by || '',
            linkedInId: row.linkedin_id || '',
            candidateName: row.candidate_name || '',
            jobRole: row.job_role || '',
            visa: row.visa || 'USC',
            contactNumber: row.contact_number || '',
            feedback: row.feedback || 'Voice Mail> Call Reschedule',
            linkedInUrl: row.linkedin_url || '',
            email: row.email || '',
            amount: row.amount || '$200',
            month: row.month || sheetMonthFor(row.lead_date),
            notes: row.notes || '',
            followUpDate: row.follow_up || '',
            paymentStatus: row.payment_status || '',
            paymentAmount: row.payment_amount || '',
            paymentDate: row.pay_date || '',
            hasPaymentProof: !!row.payment_proof,
            paymentProofCount: proofsByLead[row.id] || (row.payment_proof ? 1 : 0),
            agreementStatus: agreementByLead[row.id] || '',
            finalAgreementStatus: finalByLead[row.id] || '',
            paymentProofName: row.payment_proof_name || '',
            paymentProofType: row.payment_proof ? String(row.payment_proof).split(".").pop() : '',
            createdAt: row.date_created,
            pipelineId: stepByLead[row.id]?.id || null,
            pipelineStage: stepByLead[row.id]?.stage || null,
        }));

        return reply.send({
            error: "False",
            message: "Sales records fetched successfully",
            data: normalized,
            total: normalized.length
        });
    } catch (err) {
        console.error("GetSales Error:", err);
        return reply.send({
            error: "True",
            message: "Failed to fetch sales records",
            data: []
        });
    }
};

/**
 * Sales entries that already have this phone number or email (deleted ones are ignored).
 * Phone numbers are compared by their last 10 digits, so "+1 (843) 862-7182" matches "8438627182"
 * (plain REPLACE, not REGEXP_REPLACE, so it also works on MySQL 5.7 / MariaDB).
 */
const phoneKey = (v) => String(v || "").replace(/\D/g, "").slice(-10);
const findDuplicates = async ({ phone, email, excludeId = null }) => {
    const p = phoneKey(phone);
    const e = String(email || "").trim().toLowerCase();
    const where = [];
    const params = [];
    if (p.length >= 7) {
        where.push("RIGHT(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(IFNULL(contact_number, ''), ' ', ''), '-', ''), '(', ''), ')', ''), '+', ''), '.', ''), 10) = ?");
        params.push(p);
    }
    if (e && e.includes("@")) {
        where.push("LOWER(TRIM(email)) = ?");
        params.push(e);
    }
    if (!where.length) return [];
    const rows = await excuteQuery(
        `SELECT id, candidate_name, contact_number, email, month, lead_date, lead_by, call_by, feedback, date_created
         FROM sales_lead
         WHERE (status IS NULL OR status <> 'DELETED') AND (${where.join(" OR ")})${excludeId ? " AND id <> ?" : ""}
         ORDER BY id DESC LIMIT 5`,
        excludeId ? [...params, excludeId] : params
    );
    return (rows || []).map((r) => ({
        id: r.id, candidateName: r.candidate_name, contactNumber: r.contact_number, email: r.email, month: r.month,
        date: r.lead_date, leadBy: r.lead_by, callBy: r.call_by, feedback: r.feedback,
        samePhone: p.length >= 7 && phoneKey(r.contact_number) === p,
        sameEmail: !!e && String(r.email || "").trim().toLowerCase() === e,
    }));
};
const duplicateMessage = (d) => {
    const what = d.samePhone && d.sameEmail ? "phone number and email" : d.samePhone ? "phone number" : "email";
    return `Already added: ${d.candidateName} has this ${what}, in the ${d.month || "?"} sheet (${d.date || "no date"}, by ${d.leadBy || "staff"}).`;
};

/** Live check from the Add form: { phone, email } → the matching entries. */
const CheckSaleDuplicate = async (req, reply) => {
    try {
        await ensureSalesTable();
        const d = req.body?.data || req.body || {};
        const matches = await findDuplicates({ phone: d.phone || d.contactNumber, email: d.email, excludeId: parseInt(d.excludeId) || null });
        return reply.send({ error: "False", message: matches.length ? duplicateMessage(matches[0]) : "", data: matches });
    } catch (err) {
        console.error("CheckSaleDuplicate Error:", err);
        return reply.send({ error: "True", message: "Could not check for duplicates", data: [] });
    }
};

/**
 * 2. Create / Add Sale Record
 */
const CreateSale = async (req, reply) => {
    try {
        await ensureSalesTable();

        const payload = req.body?.data || req.body || {};
        const {
            date,
            leadBy,
            lead_by,
            callBy,
            call_by,
            linkedInId,
            linkedin_id,
            candidateName,
            candidate_name,
            jobRole,
            job_role,
            visa,
            contactNumber,
            contact_number,
            feedback,
            linkedInUrl,
            linkedin_url,
            email,
            amount,
            month,
            notes,
            followUpDate,
            paymentStatus,
            paymentAmount,
            paymentDate
        } = payload;

        const candName = (candidateName || candidate_name || '').trim().toUpperCase();
        if (!candName) {
            return reply.send({
                error: "True",
                message: "Candidate Name is required"
            });
        }

        // Same phone number or email already in Sales: stop, unless the person chose "Add anyway"
        if (!payload.allowDuplicate) {
            const dups = await findDuplicates({ phone: contactNumber || contact_number, email });
            if (dups.length) {
                return reply.send({ error: "True", duplicate: true, message: duplicateMessage(dups[0]), data: dups });
            }
        }

        const leadDate = date || new Date().toLocaleDateString('en-US');
        const finalLeadBy = (leadBy || lead_by || 'Staff').trim();
        const finalCallBy = (callBy || call_by || 'Staff').trim();
        const finalLinkedInId = (linkedInId || linkedin_id || 'Outreach').trim();
        const finalJobRole = (jobRole || job_role || 'General Candidate').trim();
        const finalVisa = visa || 'USC';
        const finalContact = (contactNumber || contact_number || '').trim();
        const finalFeedback = feedback || 'Voice Mail> Call Reschedule';
        const finalLinkedInUrl = (linkedInUrl || linkedin_url || '').trim();
        const finalEmail = (email || '').trim();
        const finalAmount = (amount || '$200').trim();
        const finalMonth = month || sheetMonthFor(leadDate);
        const finalNotes = (notes || '').trim();
        const createdBy = req.headers?.id || null;

        const insertRes = await excuteQuery(
            `INSERT INTO sales_lead 
             (lead_date, lead_by, call_by, linkedin_id, candidate_name, job_role, visa, contact_number, feedback, linkedin_url, email, amount, month, notes, follow_up_date, payment_status, payment_amount, payment_date, created_by, date_created)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
            [
                leadDate,
                finalLeadBy,
                finalCallBy,
                finalLinkedInId,
                candName,
                finalJobRole,
                finalVisa,
                finalContact,
                finalFeedback,
                finalLinkedInUrl,
                finalEmail,
                finalAmount,
                finalMonth,
                finalNotes,
                cleanDate(followUpDate),
                cleanPayStatus(paymentStatus),
                cleanPayStatus(paymentStatus) ? cleanMoney(paymentAmount) : null,
                cleanPayStatus(paymentStatus) ? cleanDate(paymentDate) : null,
                createdBy
            ]
        );

        const newId = insertRes.insertId;
        // live sync: let the 3D Workspace board pop a "new sale" toast for everyone watching
        try {
            if (global.io) global.io.emit('sales_live', {
                id: newId,
                userId: createdBy,
                name: req.userdata?.name || req.userdata?.username || finalLeadBy,
                client: candName,
                amount: finalAmount,
            });
        } catch (e) { /* non-fatal */ }
        require("./Targets").check();
        // Every Sales entry starts in the Pipeline automatically
        await require("../Pipeline/Pipeline").ensurePipelineTables();
        const pipelineId = await require("../Pipeline/Link").createForLead(newId, req.userdata).catch((e) => { console.error("pipeline link:", e.message); return null; });

        return reply.send({
            error: "False",
            message: "Sales record added successfully",
            data: {
                id: newId,
                date: leadDate,
                leadBy: finalLeadBy,
                callBy: finalCallBy,
                linkedInId: finalLinkedInId,
                candidateName: candName,
                jobRole: finalJobRole,
                visa: finalVisa,
                contactNumber: finalContact,
                feedback: finalFeedback,
                linkedInUrl: finalLinkedInUrl,
                email: finalEmail,
                amount: finalAmount,
                month: finalMonth,
                notes: finalNotes,
                followUpDate: cleanDate(followUpDate) || '',
                paymentStatus: cleanPayStatus(paymentStatus) || '',
                paymentAmount: cleanPayStatus(paymentStatus) ? (cleanMoney(paymentAmount) || '') : '',
                paymentDate: cleanPayStatus(paymentStatus) ? (cleanDate(paymentDate) || '') : ''
            }
        });
    } catch (err) {
        console.error("CreateSale Error:", err);
        return reply.send({
            error: "True",
            message: "Database error creating sale record. Please try again."
        });
    }
};

/**
 * 3. Edit / Update Sale Record
 */
const EditSale = async (req, reply) => {
    try {
        await ensureSalesTable();

        const payload = req.body?.data || req.body || {};
        const { id } = payload;

        if (!id) {
            return reply.send({
                error: "True",
                message: "Sale Record ID is required for editing"
            });
        }

        // A closed deal ("Deal Closed / Signed") can only be changed by Admin or a Manager. Others may still record
        // its payment (received / pending) and clear its old follow-up date, nothing else.
        const meType = Number((req.userdata || {}).type);
        if (![1, 3].includes(meType)) {
            const cur = await excuteQuery("SELECT feedback FROM sales_lead WHERE id = ? LIMIT 1", [id]);
            const closedNow = cur && cur[0] && ["deal closed / signed", "signed"].includes(String(cur[0].feedback || "").trim().toLowerCase());
            if (closedNow) {
                const okKeys = new Set(["id", "paymentStatus", "paymentAmount", "paymentDate", "followUpDate"]);
                const tries = Object.keys(payload).filter((k) => payload[k] !== undefined && !okKeys.has(k));
                if (tries.length || (payload.followUpDate !== undefined && payload.followUpDate)) {
                    return reply.send({ error: "True", message: "This deal is closed. Only Admin or a Manager can change it." });
                }
            }
        }

        const updates = [];
        const params = [];

        if (payload.date !== undefined || payload.lead_date !== undefined) {
            updates.push("lead_date = ?");
            params.push(payload.date || payload.lead_date);
        }
        if (payload.leadBy !== undefined || payload.lead_by !== undefined) {
            updates.push("lead_by = ?");
            params.push(payload.leadBy || payload.lead_by);
        }
        if (payload.callBy !== undefined || payload.call_by !== undefined) {
            updates.push("call_by = ?");
            params.push(payload.callBy || payload.call_by);
        }
        if (payload.linkedInId !== undefined || payload.linkedin_id !== undefined) {
            updates.push("linkedin_id = ?");
            params.push(payload.linkedInId || payload.linkedin_id);
        }
        if (payload.candidateName !== undefined || payload.candidate_name !== undefined) {
            updates.push("candidate_name = ?");
            params.push((payload.candidateName || payload.candidate_name).toUpperCase());
        }
        if (payload.jobRole !== undefined || payload.job_role !== undefined) {
            updates.push("job_role = ?");
            params.push(payload.jobRole || payload.job_role);
        }
        if (payload.visa !== undefined) {
            updates.push("visa = ?");
            params.push(payload.visa);
        }
        if (payload.contactNumber !== undefined || payload.contact_number !== undefined) {
            updates.push("contact_number = ?");
            params.push(payload.contactNumber || payload.contact_number);
        }
        if (payload.feedback !== undefined) {
            updates.push("feedback = ?");
            params.push(payload.feedback);
        }
        if (payload.linkedInUrl !== undefined || payload.linkedin_url !== undefined) {
            updates.push("linkedin_url = ?");
            params.push(payload.linkedInUrl || payload.linkedin_url);
        }
        if (payload.email !== undefined) {
            updates.push("email = ?");
            params.push(payload.email);
        }
        if (payload.amount !== undefined) {
            updates.push("amount = ?");
            params.push(payload.amount);
        }
        if (payload.month !== undefined) {
            updates.push("month = ?");
            params.push(payload.month);
        }
        if (payload.notes !== undefined) {
            updates.push("notes = ?");
            params.push(payload.notes);
        }
        if (payload.followUpDate !== undefined) {
            updates.push("follow_up_date = ?");
            params.push(cleanDate(payload.followUpDate)); // empty clears it
        }
        if (payload.paymentStatus !== undefined) {
            updates.push("payment_status = ?");
            params.push(cleanPayStatus(payload.paymentStatus)); // empty = no payment info
        }
        if (payload.paymentAmount !== undefined) {
            updates.push("payment_amount = ?");
            params.push(cleanMoney(payload.paymentAmount));
        }
        if (payload.paymentDate !== undefined) {
            updates.push("payment_date = ?");
            params.push(cleanDate(payload.paymentDate));
        }

        if (updates.length === 0) {
            return reply.send({
                error: "False",
                message: "No fields provided to update"
            });
        }

        params.push(id);
        await excuteQuery(
            `UPDATE sales_lead SET ${updates.join(", ")}, date_updated = NOW() WHERE id = ?`,
            params
        );
        // Same person in Pipeline, Resumes and Marketing
        await require("../Pipeline/Pipeline").ensurePipelineTables();
        await require("../Pipeline/Link").syncFromLead(parseInt(id)).catch((e) => console.error("pipeline sync:", e.message));
        // a closed deal may reach a sales target level
        require("./Targets").check();

        return reply.send({
            error: "False",
            message: "Sale record updated successfully"
        });
    } catch (err) {
        console.error("EditSale Error:", err);
        return reply.send({
            error: "True",
            message: "Database error updating sale record. Please try again."
        });
    }
};

/**
 * Follow-ups that are due: overdue, today, or within the next `days` (default 3) days.
 * `today` comes from the person's own computer, so "today" is their local day.
 * Managers see everyone's; Sales staff see the entries they added or are the rep / caller on.
 */
const GetSalesFollowUps = async (req, reply) => {
    try {
        await ensureSalesTable();
        const d = req.body?.data || req.body || {};
        const today = cleanDate(d.today) || await CT.companyToday();
        const days = Math.min(Math.max(parseInt(d.days, 10) || 3, 0), 30);
        const me = req.userdata || {};
        const params = [today, today, days];
        const payParams = [today, today, days];
        let mine = "";
        if (![1, 2, 3].includes(Number(me.type))) {
            const names = [me.name, me.username].filter(Boolean).map((n) => String(n).trim());
            mine = ` AND (created_by = ?${names.length ? ` OR lead_by IN (${names.map(() => "?").join(",")}) OR call_by IN (${names.map(() => "?").join(",")})` : ""})`;
            params.push(me.id || 0, ...names, ...names);
            payParams.push(me.id || 0, ...names, ...names);
        }
        const rows = await excuteQuery(
            `SELECT id, candidate_name, job_role, contact_number, email, feedback, lead_by, call_by, month,
                    DATE_FORMAT(follow_up_date, '%Y-%m-%d') AS follow_up, DATEDIFF(follow_up_date, ?) AS days_left
             FROM sales_lead
             WHERE (status IS NULL OR status <> 'DELETED') AND follow_up_date IS NOT NULL AND LOWER(TRIM(COALESCE(feedback, ''))) NOT IN ('deal closed / signed', 'signed', 'drop')
               AND DATEDIFF(follow_up_date, ?) <= ?${mine}
             ORDER BY follow_up_date ASC, id DESC LIMIT 100`,
            params
        );
        // Payments promised for a date that is near (or past) and not received yet
        const pays = await excuteQuery(
            `SELECT id, candidate_name, job_role, contact_number, email, feedback, lead_by, call_by, month, payment_amount,
                    DATE_FORMAT(payment_date, '%Y-%m-%d') AS pay_date, DATEDIFF(payment_date, ?) AS days_left
             FROM sales_lead
             WHERE (status IS NULL OR status <> 'DELETED') AND payment_status = 'PENDING' AND payment_date IS NOT NULL
               AND DATEDIFF(payment_date, ?) <= ?${mine}
             ORDER BY payment_date ASC, id DESC LIMIT 100`,
            payParams
        );
        const base = (r) => ({
            id: r.id, candidateName: r.candidate_name, jobRole: r.job_role, contactNumber: r.contact_number, email: r.email,
            feedback: r.feedback, leadBy: r.lead_by, callBy: r.call_by, month: r.month, daysLeft: Number(r.days_left),
        });
        const data = [
            ...(rows || []).map((r) => ({ ...base(r), kind: "FOLLOW_UP", key: `f${r.id}`, followUpDate: r.follow_up, date: r.follow_up })),
            ...(pays || []).map((r) => ({ ...base(r), kind: "PAYMENT", key: `p${r.id}`, paymentAmount: r.payment_amount || "", date: r.pay_date })),
        ].sort((a, b) => a.daysLeft - b.daysLeft);
        return reply.send({ error: "False", message: "Follow-ups fetched", data });
    } catch (err) {
        console.error("GetSalesFollowUps Error:", err);
        return reply.send({ error: "True", message: "Could not load follow-ups", data: [] });
    }
};

/* ------------------------------------------------------------------ payment proof */
const PRIVATE_ROOT = process.env.PRIVATE_DIR || path.join(__dirname, "..", "..", "..", "private");
const proofDir = () => path.join(PRIVATE_ROOT, "sales_payment", `w${parseInt(tenant.current().id, 10) || 1}`);
/** Stored names are made here only; anything else is refused so a path can never leave the folder. */
const proofPath = (name) => (/^s\d+-[a-f0-9]{24}\.(png|jpg|webp|pdf)$/.test(String(name || "")) ? path.join(proofDir(), name) : null);
const PROOF_TYPES = { png: "image/png", jpg: "image/jpeg", webp: "image/webp", pdf: "application/pdf" };
const MAX_PROOF = 10 * 1024 * 1024;
/** What the bytes really are (not what the sender says). */
const proofKind = (b) => {
    if (!b || b.length < 8) return null;
    if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "png";
    if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpg";
    if (b.slice(0, 4).toString() === "RIFF" && b.slice(8, 12).toString() === "WEBP") return "webp";
    if (b.slice(0, 5).toString() === "%PDF-") return "pdf";
    return null;
};

/** Upload proof of payment for an entry (multipart: field `id`, then the file). Replaces an earlier proof. */
const UploadSalePaymentProof = async (req, reply) => {
    try {
        await ensureSalesTable();
        if (!req.isMultipart || !req.isMultipart()) return reply.send({ error: "True", message: "Send the proof as a file" });
        const part = await req.file({ limits: { fileSize: MAX_PROOF, files: 1 } });
        if (!part) return reply.send({ error: "True", message: "No file was sent" });
        const id = parseInt(part.fields?.id?.value, 10);
        const [row] = id ? await excuteQuery("SELECT id, payment_proof FROM sales_lead WHERE id = ? AND (status IS NULL OR status <> 'DELETED')", [id]) : [];
        if (!row) { part.file.resume(); return reply.send({ error: "True", message: "Sales record not found" }); }
        let buffer;
        try { buffer = await part.toBuffer(); } catch { return reply.send({ error: "True", message: "The file is larger than 10 MB" }); }
        if (part.file?.truncated) return reply.send({ error: "True", message: "The file is larger than 10 MB" });
        const kind = proofKind(buffer);
        if (!kind) return reply.send({ error: "True", message: "Upload a screenshot (PNG, JPG, WebP) or a PDF" });
        await fs.promises.mkdir(proofDir(), { recursive: true, mode: 0o700 });
        const name = `s${row.id}-${crypto.randomBytes(12).toString("hex")}.${kind}`;
        await fs.promises.writeFile(path.join(proofDir(), name), buffer, { mode: 0o600 });
        const original = String(part.filename || `proof.${kind}`).replace(/[^\w .()-]+/g, "_").slice(0, 200);
        // The newest proof is shown first; every earlier one stays in the history (nothing is overwritten)
        const me = req.userdata || {};
        await excuteQuery("INSERT INTO sales_payment_proofs (sale_id, file, original_name, size, uploaded_by, uploaded_by_name) VALUES (?, ?, ?, ?, ?, ?)",
            [row.id, name, original, buffer.length, me.id || null, me.name || me.username || null]);
        await excuteQuery("UPDATE sales_lead SET payment_proof = ?, payment_proof_name = ?, payment_proof_at = NOW() WHERE id = ?", [name, original, row.id]);
        const [cnt] = await excuteQuery("SELECT COUNT(*) AS n FROM sales_payment_proofs WHERE sale_id = ?", [row.id]);
        return reply.send({ error: "False", message: "Payment proof saved", data: { id: row.id, hasPaymentProof: true, paymentProofName: original, paymentProofType: kind, paymentProofCount: Number(cnt?.n || 1) } });
    } catch (err) {
        console.error("UploadSalePaymentProof Error:", err);
        return reply.send({ error: "True", message: "Could not save the payment proof" });
    }
};

/**
 * "Deal Closed / Signed" → the person becomes a candidate: a Candidate login (Users list) made from the entry,
 * linked to their pipeline record. Asked for on the Sales screen ("Add as a new candidate?").
 * Returns { status: created | linked | exists | skipped, username, password (only when created), reason }.
 */
const CreateCandidateFromSale = async (req, reply) => {
    try {
        await ensureSalesTable();
        const d = req.body?.data || req.body || {};
        const id = parseInt(d.id, 10) || 0;
        const r = await require("./CandidateLogin").ensureForLead(id, req.userdata);
        // A new candidate gets their Services Agreement ready as a draft, with their name filled in
        if (r.status !== "skipped") {
            const ag = await require("../Agreements/Agreements").ensureDraft({ sale_id: id }, req.userdata).catch((e) => { console.error("[Sales] agreement draft", e.message); return null; });
            if (ag) r.agreement_id = ag.id;
        }
        const message = r.status === "created" ? `Candidate login @${r.username} made and added to Users`
            : r.status === "linked" ? `Linked to the existing candidate login @${r.username}`
                : r.status === "exists" ? `@${r.username} is already their candidate login`
                    : r.reason === "not closed" ? "Set the stage to Deal Closed / Signed first" : (r.reason || "No login was made");
        return reply.send({ error: r.status === "skipped" ? "True" : "False", message, data: r });
    } catch (err) {
        console.error("CreateCandidateFromSale Error:", err);
        return reply.send({ error: "True", message: "Could not make the candidate login" });
    }
};

/** Every proof uploaded for an entry, newest first. */
const GetSalePaymentProofs = async (req, reply) => {
    try {
        await ensureSalesTable();
        const d = req.body?.data || req.body || {};
        const rows = await excuteQuery(
            "SELECT id, file, original_name, size, uploaded_by_name, date_created FROM sales_payment_proofs WHERE sale_id = ? ORDER BY id DESC",
            [parseInt(d.id, 10) || 0]
        );
        return reply.send({
            error: "False", message: "Payment proofs", data: (rows || []).map((r) => ({
                id: r.id, name: r.original_name || "proof", type: String(r.file).split(".").pop(), size: r.size,
                uploadedBy: r.uploaded_by_name || "", uploadedAt: r.date_created,
            })),
        });
    } catch (err) {
        console.error("GetSalePaymentProofs Error:", err);
        return reply.send({ error: "True", message: "Could not load the payment proofs", data: [] });
    }
};

/** The proof file itself (only for people who can open Sales). */
const SalePaymentProof = async (req, reply) => {
    try {
        await ensureSalesTable();
        const d = req.body?.data || req.body || {};
        const saleId = parseInt(d.id, 10) || 0;
        const proofId = parseInt(d.proofId, 10) || 0;
        // A chosen proof from the history (it must belong to this entry), or the newest one
        const [row] = proofId
            ? await excuteQuery("SELECT file AS payment_proof FROM sales_payment_proofs WHERE id = ? AND sale_id = ?", [proofId, saleId])
            : await excuteQuery("SELECT payment_proof FROM sales_lead WHERE id = ?", [saleId]);
        const p = proofPath(row?.payment_proof);
        if (!p || !fs.existsSync(p)) return reply.code(404).send({ error: "True", message: "Not found" });
        const ext = row.payment_proof.split(".").pop();
        return reply
            .header("Content-Type", PROOF_TYPES[ext] || "application/octet-stream")
            .header("Cache-Control", "private, no-store")
            .header("X-Content-Type-Options", "nosniff")
            .send(fs.createReadStream(p));
    } catch (err) {
        console.error("SalePaymentProof Error:", err);
        return reply.code(500).send({ error: "True", message: "Could not open the file" });
    }
};

/**
 * 4. Delete Sale Record
 */
const DeleteSale = async (req, reply) => {
    try {
        await ensureSalesTable();

        const payload = req.body?.data || req.body || {};
        const { id } = payload;

        if (!id) {
            return reply.send({
                error: "True",
                message: "Sale Record ID is required for deletion"
            });
        }

        await excuteQuery(
            "UPDATE sales_lead SET status = 'DELETED', date_updated = NOW() WHERE id = ?",
            [id]
        );
        await require("../Pipeline/Link").leadDeleted(parseInt(id), req.userdata).catch(() => { });

        return reply.send({
            error: "False",
            message: "Sale record deleted successfully"
        });
    } catch (err) {
        console.error("DeleteSale Error:", err);
        return reply.send({
            error: "True",
            message: "Database error deleting sale record. Please try again."
        });
    }
};

module.exports = {
    ensureSalesTable,
    GetSales,
    CreateSale,
    CheckSaleDuplicate,
    GetSalesFollowUps,
    UploadSalePaymentProof,
    SalePaymentProof,
    GetSalePaymentProofs,
    CreateCandidateFromSale,
    EditSale,
    DeleteSale,
    // Backward compatibility aliases
    GetLeads: GetSales,
    CreateLead: CreateSale,
    EditLead: EditSale,
    DeleteLead: DeleteSale
};
