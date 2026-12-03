const { excuteQuery } = require("../../../Database/db");
const CT = require("../../../Utils/CompanyTime");
const once = require("../../../Utils/once");

/**
 * Ensure `resume_marketing_history` table exists in database
 */
const ensureMarketingTableRaw = async () => {
    try {
        await excuteQuery(`
            CREATE TABLE IF NOT EXISTS resume_marketing_history (
                id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
                candidate_id INT NULL,
                cand_code VARCHAR(50) NULL,
                candidate_name VARCHAR(255) NOT NULL,
                candidate_role VARCHAR(255) NULL,
                candidate_email VARCHAR(255) NULL,
                candidate_phone VARCHAR(100) NULL,
                platform VARCHAR(100) NOT NULL,
                client_name VARCHAR(255) NULL,
                job_title VARCHAR(255) NULL,
                job_url TEXT NULL,
                rate VARCHAR(100) NULL,
                marketed_by VARCHAR(100) NULL,
                submission_date VARCHAR(50) NULL,
                status VARCHAR(50) DEFAULT 'SUBMITTED',
                feedback TEXT NULL,
                notes TEXT NULL,
                resume_url LONGTEXT NULL,
                created_by INT NULL,
                date_created DATETIME DEFAULT CURRENT_TIMESTAMP,
                date_updated DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                INDEX idx_candidate_id (candidate_id),
                INDEX idx_cand_code (cand_code),
                INDEX idx_platform (platform),
                INDEX idx_status (status),
                INDEX idx_marketed_by (marketed_by),
                INDEX idx_submission_date (submission_date)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        `);

    } catch (err) {
        console.error("ensureMarketingTable error:", err);
    }
};
const ensureMarketingTable = once(ensureMarketingTableRaw); // runs once per server start, not on every request

// Initialize table on load
ensureMarketingTable();

/**
 * Format DB row to Frontend Marketing Object
 */
const formatMarketingRow = (row) => {
    return {
        id: row.id,
        candidateId: row.candidate_id,
        candCode: row.cand_code || `CAN-${row.candidate_id || row.id}`,
        candidateName: row.candidate_name || '',
        candidateRole: row.candidate_role || '',
        candidateEmail: row.candidate_email || '',
        candidatePhone: row.candidate_phone || '',
        platform: row.platform || 'LinkedIn',
        clientName: row.client_name || '',
        jobTitle: row.job_title || '',
        jobUrl: row.job_url || '',
        rate: row.rate || '',
        marketedBy: row.marketed_by || 'Staff',
        submissionDate: row.submission_date || (row.date_created ? new Date(row.date_created).toISOString().split('T')[0] : ''),
        status: (row.status || 'SUBMITTED').toUpperCase(),
        feedback: row.feedback || '',
        notes: row.notes || '',
        resumeUrl: row.resume_url || '',
        createdBy: row.created_by,
        dateCreated: row.date_created,
        dateUpdated: row.date_updated,
    };
};

/**
 * Get / Load Marketing History
 */
exports.GetMarketingHistory = async (req, reply) => {
    try {
        await ensureMarketingTable();
        await require("../Pipeline/Pipeline").ensurePipelineTables(); // links records to the pipeline
        const payload = req.body?.data || req.body || {};
        const { search = '', platform = '', status = '', candidateId = null } = payload;

        let query = `SELECT * FROM resume_marketing_history WHERE 1=1`;
        const params = [];

        if (candidateId) {
            query += ` AND candidate_id = ?`;
            params.push(candidateId);
        }

        if (platform && platform !== 'ALL') {
            query += ` AND platform = ?`;
            params.push(platform);
        }

        if (status && status !== 'ALL') {
            query += ` AND status = ?`;
            params.push(status);
        }

        if (search && search.trim()) {
            const s = `%${search.trim()}%`;
            query += ` AND (candidate_name LIKE ? OR cand_code LIKE ? OR candidate_role LIKE ? OR client_name LIKE ? OR job_title LIKE ? OR marketed_by LIKE ? OR platform LIKE ?)`;
            params.push(s, s, s, s, s, s, s);
        }

        query += ` ORDER BY id DESC`;

        const rows = await excuteQuery(query, params);
        const history = (rows || []).map(formatMarketingRow);

        // Compute summary metrics
        const allRecords = await excuteQuery(`SELECT status, platform FROM resume_marketing_history`);
        const stats = {
            totalSubmissions: allRecords.length,
            submittedCount: allRecords.filter(r => (r.status || '').toUpperCase() === 'SUBMITTED' || (r.status || '').toUpperCase() === 'CLIENT_REVIEW').length,
            interviewCount: allRecords.filter(r => (r.status || '').toUpperCase() === 'INTERVIEW_SCHEDULED').length,
            placedCount: allRecords.filter(r => (r.status || '').toUpperCase() === 'PLACED' || (r.status || '').toUpperCase() === 'OFFER_EXTENDED').length,
            rejectedCount: allRecords.filter(r => (r.status || '').toUpperCase() === 'REJECTED').length,
        };

        return reply.send({
            error: "False",
            message: "Marketing history loaded successfully",
            data: history,
            stats: stats,
            count: history.length
        });
    } catch (err) {
        console.error("GetMarketingHistory error:", err);
        return reply.status(500).send({
            error: "True",
            message: "Failed to load marketing history"
        });
    }
};

/**
 * Create / Add Marketing Submission Entry (Market Candidate Resume)
 */
exports.CreateMarketingEntry = async (req, reply) => {
    try {
        await ensureMarketingTable();
        const payload = req.body?.data || req.body || {};
        const {
            candidateId,
            candCode,
            candidateName,
            candidateRole = '',
            candidateEmail = '',
            candidatePhone = '',
            platform = 'LinkedIn',
            clientName = '',
            jobTitle = '',
            jobUrl = '',
            rate = '',
            marketedBy,
            submissionDate,
            status = 'SUBMITTED',
            feedback = '',
            notes = '',
            resumeUrl = '',
        } = payload;

        if (!candidateName || !candidateName.trim()) {
            return reply.send({
                error: "True",
                message: "Candidate Name is required to log marketing submission."
            });
        }

        if (!platform || !platform.trim()) {
            return reply.send({
                error: "True",
                message: "Platform is required."
            });
        }

        const marketerName = marketedBy || req.headers?.username || 'Staff';
        const submissionDateFormatted = submissionDate || await CT.companyToday();

        const insertRes = await excuteQuery(`
            INSERT INTO resume_marketing_history 
            (candidate_id, cand_code, candidate_name, candidate_role, candidate_email, candidate_phone, platform, client_name, job_title, job_url, rate, marketed_by, submission_date, status, feedback, notes, resume_url, created_by)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `, [
            candidateId || null,
            candCode || `CAN-${candidateId || 'GEN'}`,
            candidateName.trim(),
            candidateRole.trim(),
            candidateEmail.trim(),
            candidatePhone.trim(),
            platform.trim(),
            clientName.trim(),
            jobTitle.trim(),
            jobUrl.trim(),
            rate.trim(),
            marketerName.trim(),
            submissionDateFormatted,
            status.toUpperCase(),
            feedback.trim(),
            notes.trim(),
            resumeUrl,
            req.headers?.id || null
        ]);

        const insertedId = insertRes.insertId;
        // Linked to the person's pipeline (shows in the Pipeline drawer)
        await require("../Pipeline/Pipeline").ensurePipelineTables();
        await require("../Pipeline/Link").linkMarketing(insertedId).catch((e) => console.error("pipeline link:", e.message));
        const [newRow] = await excuteQuery(`SELECT * FROM resume_marketing_history WHERE id = ?`, [insertedId]);

        return reply.send({
            error: "False",
            message: `Resume for ${candidateName} successfully marketed on ${platform}!`,
            data: formatMarketingRow(newRow)
        });
    } catch (err) {
        console.error("CreateMarketingEntry error:", err);
        return reply.status(500).send({
            error: "True",
            message: "Failed to create marketing entry"
        });
    }
};

/**
 * Edit / Update Marketing Submission Entry
 */
exports.EditMarketingEntry = async (req, reply) => {
    try {
        await ensureMarketingTable();
        const payload = req.body?.data || req.body || {};
        const {
            id,
            platform,
            clientName,
            jobTitle,
            jobUrl,
            rate,
            marketedBy,
            submissionDate,
            status,
            feedback,
            notes,
        } = payload;

        if (!id) {
            return reply.send({
                error: "True",
                message: "Marketing record ID is required for update."
            });
        }

        const [existing] = await excuteQuery(`SELECT * FROM resume_marketing_history WHERE id = ?`, [id]);
        if (!existing) {
            return reply.send({
                error: "True",
                message: "Marketing record not found."
            });
        }

        const updatedPlatform = platform !== undefined ? platform.trim() : existing.platform;
        const updatedClient = clientName !== undefined ? clientName.trim() : existing.client_name;
        const updatedJobTitle = jobTitle !== undefined ? jobTitle.trim() : existing.job_title;
        const updatedJobUrl = jobUrl !== undefined ? jobUrl.trim() : existing.job_url;
        const updatedRate = rate !== undefined ? rate.trim() : existing.rate;
        const updatedMarketedBy = marketedBy !== undefined ? marketedBy.trim() : existing.marketed_by;
        const updatedSubmissionDate = submissionDate !== undefined ? submissionDate : existing.submission_date;
        const updatedStatus = status !== undefined ? status.toUpperCase() : existing.status;
        const updatedFeedback = feedback !== undefined ? feedback.trim() : existing.feedback;
        const updatedNotes = notes !== undefined ? notes.trim() : existing.notes;

        await excuteQuery(`
            UPDATE resume_marketing_history 
            SET platform = ?, client_name = ?, job_title = ?, job_url = ?, rate = ?, 
                marketed_by = ?, submission_date = ?, status = ?, feedback = ?, notes = ?
            WHERE id = ?
        `, [
            updatedPlatform,
            updatedClient,
            updatedJobTitle,
            updatedJobUrl,
            updatedRate,
            updatedMarketedBy,
            updatedSubmissionDate,
            updatedStatus,
            updatedFeedback,
            updatedNotes,
            id
        ]);

        const [updatedRow] = await excuteQuery(`SELECT * FROM resume_marketing_history WHERE id = ?`, [id]);

        return reply.send({
            error: "False",
            message: "Marketing record updated successfully!",
            data: formatMarketingRow(updatedRow)
        });
    } catch (err) {
        console.error("EditMarketingEntry error:", err);
        return reply.status(500).send({
            error: "True",
            message: "Failed to update marketing record"
        });
    }
};

/**
 * Delete Marketing Entry
 */
exports.DeleteMarketingEntry = async (req, reply) => {
    try {
        await ensureMarketingTable();
        const payload = req.body?.data || req.body || {};
        const { id } = payload;

        if (!id) {
            return reply.send({
                error: "True",
                message: "Marketing record ID is required for deletion."
            });
        }

        await excuteQuery(`DELETE FROM resume_marketing_history WHERE id = ?`, [id]);

        return reply.send({
            error: "False",
            message: "Marketing record removed successfully."
        });
    } catch (err) {
        console.error("DeleteMarketingEntry error:", err);
        return reply.status(500).send({
            error: "True",
            message: "Failed to delete marketing entry"
        });
    }
};
exports.ensureMarketingTable = ensureMarketingTable;
