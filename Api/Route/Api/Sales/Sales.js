const { excuteQuery } = require("../../../Database/db");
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

        // Check if table has data; if empty, seed with initial records
        const countRes = await excuteQuery("SELECT COUNT(*) AS total FROM sales_lead").catch(() => [{ total: 0 }]);
        // Demo records only when SEED_DEMO_DATA=true (never on a real office database)
        if (process.env.SEED_DEMO_DATA === "true" && countRes && countRes[0] && countRes[0].total === 0) {
            console.log("Seeding sales_lead table with initial sales records...");
            const initialSeeds = [
                {
                    lead_date: '9/1/2026',
                    lead_by: 'Chitra',
                    call_by: 'Hem',
                    linkedin_id: 'Badal',
                    candidate_name: 'HOULTON O LOSAH',
                    job_role: 'Scrum Master',
                    visa: 'USC',
                    contact_number: '843-862-7182',
                    feedback: 'Voice Mail> Call Reschedule',
                    linkedin_url: 'https://www.linkedin.com/in/houlton-losah-6b4367161/',
                    email: 'wilromeo17@gmail.com',
                    amount: '$200',
                    month: 'September',
                    notes: 'Initial voicemail dropped, follow-up call requested.'
                },
                {
                    lead_date: '9/2/2026',
                    lead_by: 'Chitra',
                    call_by: 'Hem',
                    linkedin_id: 'Sahil',
                    candidate_name: 'Delano Jasper',
                    job_role: 'Cloud Engineer',
                    visa: 'USC',
                    contact_number: '909-568-5728',
                    feedback: 'Company detail sent, $200',
                    linkedin_url: 'https://www.linkedin.com/in/delanojasper/',
                    email: 'dnjasper@hotmail.com',
                    amount: '$200',
                    month: 'September',
                    notes: 'Sent company portfolio and pricing structure via email.'
                },
                {
                    lead_date: '9/2/2026',
                    lead_by: 'Chitra',
                    call_by: 'Hem',
                    linkedin_id: 'Badal',
                    candidate_name: 'Sunday Ogunbiyi',
                    job_role: 'Linux system administrator',
                    visa: 'GC',
                    contact_number: '3179399541',
                    feedback: 'Voice Mail> Call Reschedule',
                    linkedin_url: 'https://www.linkedin.com/in/sunday-ogunbiyi-6ba3a8236/',
                    email: 'sunnelpah@gmail.com',
                    amount: '$200',
                    month: 'September',
                    notes: 'Call scheduled for evening.'
                },
                {
                    lead_date: '9/3/2026',
                    lead_by: 'Chitra',
                    call_by: 'Hem',
                    linkedin_id: 'Khushbu',
                    candidate_name: 'OSAYANDE COLLINS IDIADO',
                    job_role: 'Cybersecurity Analyst',
                    visa: 'USC',
                    contact_number: '8623222507',
                    feedback: 'Had call on Google meet/ $300-1000',
                    linkedin_url: 'https://www.linkedin.com/in/osayande-idiado/',
                    email: 'osayande.idiado@uniben.edu',
                    amount: '$300-1000',
                    month: 'September',
                    notes: 'Positive 30-minute Google Meet consultation.'
                },
                {
                    lead_date: '9/4/2026',
                    lead_by: 'Chitra',
                    call_by: 'Hem',
                    linkedin_id: 'Devang',
                    candidate_name: 'Tamia McDaniels',
                    job_role: 'System Engineer',
                    visa: 'USC',
                    contact_number: '443-221-0124',
                    feedback: 'Company detail sent, $300/$500',
                    linkedin_url: 'https://www.linkedin.com/in/tamia-mcdaniels-974407248/',
                    email: 'amcdaniels@outlook.com',
                    amount: '$300/$500',
                    month: 'September',
                    notes: 'Company brochure and service details dispatched.'
                },
                {
                    lead_date: '9/8/2026',
                    lead_by: 'Chitra',
                    call_by: 'Hem',
                    linkedin_id: 'Khushbu',
                    candidate_name: 'Cynthia Messina',
                    job_role: 'Quality Assurance Auditor',
                    visa: 'USC',
                    contact_number: '6024343235',
                    feedback: 'Not ready to pay anything/ do not call',
                    linkedin_url: 'https://www.linkedin.com/in/cynthia-elom-607b1020a/',
                    email: 'Elomguen@gmail.com',
                    amount: '$0',
                    month: 'September',
                    notes: 'Candidate marked not interested at this time.'
                }
            ];

            for (const item of initialSeeds) {
                await excuteQuery(
                    `INSERT INTO sales_lead 
                     (lead_date, lead_by, call_by, linkedin_id, candidate_name, job_role, visa, contact_number, feedback, linkedin_url, email, amount, month, notes, date_created)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
                    [
                        item.lead_date,
                        item.lead_by,
                        item.call_by,
                        item.linkedin_id,
                        item.candidate_name,
                        item.job_role,
                        item.visa,
                        item.contact_number,
                        item.feedback,
                        item.linkedin_url,
                        item.email,
                        item.amount,
                        item.month,
                        item.notes
                    ]
                );
            }
        }
    } catch (e) {
        console.error("ensureSalesTable error:", e);
    }
};
const ensureSalesTable = once(ensureSalesTableRaw); // runs once per server start, not on every request

// Initialize table
ensureSalesTable();

/**
 * 1. Get Sales Records (with optional filtering by month, search, staff, feedback)
 */
const GetSales = async (req, reply) => {
    try {
        await ensureSalesTable();

        const payload = req.body?.data || req.body || {};
        const { month, search, feedback, visa, lead_by } = payload;

        let query = "SELECT * FROM sales_lead WHERE status != 'DELETED'";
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
            month: row.month || 'September',
            notes: row.notes || '',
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
            notes
        } = payload;

        const candName = (candidateName || candidate_name || '').trim().toUpperCase();
        if (!candName) {
            return reply.send({
                error: "True",
                message: "Candidate Name is required"
            });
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
        const finalMonth = month || 'September';
        const finalNotes = (notes || '').trim();
        const createdBy = req.headers?.id || null;

        const insertRes = await excuteQuery(
            `INSERT INTO sales_lead 
             (lead_date, lead_by, call_by, linkedin_id, candidate_name, job_role, visa, contact_number, feedback, linkedin_url, email, amount, month, notes, created_by, date_created)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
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
                createdBy
            ]
        );

        const newId = insertRes.insertId;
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
                notes: finalNotes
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
    EditSale,
    DeleteSale,
    // Backward compatibility aliases
    GetLeads: GetSales,
    CreateLead: CreateSale,
    EditLead: EditSale,
    DeleteLead: DeleteSale
};
