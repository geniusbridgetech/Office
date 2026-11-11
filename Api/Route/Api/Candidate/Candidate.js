const { excuteQuery } = require("../../../Database/db");
const once = require("../../../Utils/once");
const { isManagement } = require("../../../Utils/Security");

const HIRING_STATUSES = ["NEW", "SHORTLISTED", "INTERVIEW", "OFFERED", "HIRED", "REJECTED"];
const EDITABLE_FIELDS = ["name", "role", "dept", "email", "phone", "experience", "skills", "education", "rating", "appliedDate", "resumeUrl", "notes"];
const denied = (reply, message) => reply.code(403).send({ error: "True", message });

/**
 * Ensure `candidate_resumes` table exists in database and is seeded if empty
 */
const ensureCandidateTableRaw = async () => {
    try {
        await excuteQuery(`
            CREATE TABLE IF NOT EXISTS candidate_resumes (
                id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
                cand_code VARCHAR(50) NULL,
                name VARCHAR(255) NOT NULL,
                role VARCHAR(255) NULL,
                dept VARCHAR(100) NULL,
                email VARCHAR(255) NULL,
                phone VARCHAR(100) NULL,
                experience VARCHAR(100) NULL,
                skills TEXT NULL,
                education VARCHAR(255) NULL,
                status VARCHAR(50) DEFAULT 'NEW',
                rating INT DEFAULT 4,
                applied_date VARCHAR(50) NULL,
                resume_url LONGTEXT NULL,
                notes TEXT NULL,
                created_by INT NULL,
                date_created DATETIME DEFAULT CURRENT_TIMESTAMP,
                date_updated DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                INDEX idx_cand_code (cand_code),
                INDEX idx_name (name),
                INDEX idx_status (status),
                INDEX idx_dept (dept),
                INDEX idx_role (role)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        `);

        // Check if table has data; if empty, seed with initial candidate records
        const countRes = await excuteQuery("SELECT COUNT(*) AS total FROM candidate_resumes").catch(() => [{ total: 0 }]);
        // Demo records only when SEED_DEMO_DATA=true (never on a real office database)
        if (process.env.SEED_DEMO_DATA === "true" && countRes && countRes[0] && countRes[0].total === 0) {
            console.log("Seeding candidate_resumes table with initial candidate records...");
            const initialSeeds = [
                {
                    cand_code: 'CAN-3011',
                    name: 'Aditya Sharma',
                    role: 'Full Stack React & Node Engineer',
                    dept: 'Engineering & Tech',
                    email: 'aditya.sharma.dev@gmail.com',
                    phone: '+91 98450 11223',
                    experience: '4.5 Years',
                    skills: 'React, Node.js, Fastify, MySQL, AWS',
                    education: 'B.Tech CSE (NIT)',
                    status: 'INTERVIEW',
                    rating: 5,
                    applied_date: '2026-09-02',
                    resume_url: '',
                    notes: 'Strong backend & database fundamentals.'
                },
                {
                    cand_code: 'CAN-3012',
                    name: 'Ananya Verma',
                    role: 'UI/UX & Product Designer',
                    dept: 'Design & UI/UX',
                    email: 'ananya.v.design@outlook.com',
                    phone: '+91 97123 99881',
                    experience: '3 Years',
                    skills: 'Figma, Design Systems, Tailwind, Prototyping',
                    education: 'B.Des (NID)',
                    status: 'SHORTLISTED',
                    rating: 4,
                    applied_date: '2026-09-03',
                    resume_url: '',
                    notes: 'Exceptional visual design portfolio.'
                },
                {
                    cand_code: 'CAN-3013',
                    name: 'Rohit Deshmukh',
                    role: 'Performance Marketing Lead',
                    dept: 'Marketing',
                    email: 'rohit.deshmukh@gmail.com',
                    phone: '+91 94280 55443',
                    experience: '5 Years',
                    skills: 'Meta Ads, Google Ads, SEO, Analytics',
                    education: 'MBA Marketing',
                    status: 'HIRED',
                    rating: 5,
                    applied_date: '2026-08-25',
                    resume_url: '',
                    notes: 'Joined office this month.'
                },
                {
                    cand_code: 'CAN-3014',
                    name: 'Pooja Nair',
                    role: 'HR & Talent Acquisition Specialist',
                    dept: 'Human Resources',
                    email: 'pooja.nair.hr@gmail.com',
                    phone: '+91 88490 12345',
                    experience: '2.5 Years',
                    skills: 'Tech Hiring, Payroll, Talent Sourcing',
                    education: 'MBA HR',
                    status: 'OFFERED',
                    rating: 4,
                    applied_date: '2026-08-28',
                    resume_url: '',
                    notes: 'Offer letter extended, joining next week.'
                },
                {
                    cand_code: 'CAN-3015',
                    name: 'Manish Joshi',
                    role: 'Enterprise Sales Executive',
                    dept: 'Sales & Growth',
                    email: 'manish.joshi.sales@gmail.com',
                    phone: '+91 98250 77665',
                    experience: '3 Years',
                    skills: 'B2B Sales, CRM, Cold Outreach, Lead Conversion',
                    education: 'B.Com / MBA',
                    status: 'NEW',
                    rating: 4,
                    applied_date: '2026-09-05',
                    resume_url: '',
                    notes: 'New application received via website.'
                }
            ];

            for (const s of initialSeeds) {
                await excuteQuery(`
                    INSERT INTO candidate_resumes 
                    (cand_code, name, role, dept, email, phone, experience, skills, education, status, rating, applied_date, resume_url, notes)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                `, [
                    s.cand_code, s.name, s.role, s.dept, s.email, s.phone,
                    s.experience, s.skills, s.education, s.status, s.rating,
                    s.applied_date, s.resume_url, s.notes
                ]);
            }
        }
    } catch (err) {
        console.error("ensureCandidateTable error:", err);
    }
};
const ensureCandidateTable = once(ensureCandidateTableRaw); // runs once per server start, not on every request

// Initialize table on load
ensureCandidateTable();

/**
 * Format DB row to Frontend Object
 */
const formatCandidateRow = (row) => {
    return {
        id: row.id,
        candCode: row.cand_code || `CAN-${row.id}`,
        name: row.name || '',
        role: row.role || '',
        dept: row.dept || 'Engineering & Tech',
        email: row.email || '',
        phone: row.phone || '',
        experience: row.experience || '0 Years',
        skills: row.skills || '',
        education: row.education || '',
        status: (row.status || 'NEW').toUpperCase(),
        rating: Number(row.rating) || 4,
        appliedDate: row.applied_date || (row.date_created ? new Date(row.date_created).toISOString().split('T')[0] : ''),
        resumeUrl: row.resume_url || '',
        notes: row.notes || '',
        createdBy: row.created_by,
        dateCreated: row.date_created,
        dateUpdated: row.date_updated,
    };
};

/**
 * Get / Load all Candidates
 */
exports.GetCandidates = async (req, reply) => {
    try {
        await ensureCandidateTable();
        await require("../Pipeline/Pipeline").ensurePipelineTables(); // links records and removes the old sample data
        const payload = req.body?.data || req.body || {};
        const { search = '', dept = '', status = '' } = payload;

        let query = `SELECT * FROM candidate_resumes WHERE 1=1`;
        const params = [];

        if (dept && dept !== 'ALL') {
            query += ` AND dept = ?`;
            params.push(dept);
        }

        if (status && status !== 'ALL') {
            query += ` AND status = ?`;
            params.push(status);
        }

        if (search && search.trim()) {
            const s = `%${search.trim()}%`;
            query += ` AND (name LIKE ? OR cand_code LIKE ? OR role LIKE ? OR skills LIKE ? OR email LIKE ? OR phone LIKE ?)`;
            params.push(s, s, s, s, s, s);
        }

        query += ` ORDER BY id DESC`;

        const rows = await excuteQuery(query, params);
        const candidates = (rows || []).map(formatCandidateRow);

        // Compute summary statistics
        const allCandidates = await excuteQuery(`SELECT status FROM candidate_resumes`);
        const stats = {
            total: allCandidates.length,
            newCount: allCandidates.filter(c => (c.status || '').toUpperCase() === 'NEW' || (c.status || '').toUpperCase() === 'APPLIED').length,
            shortlistedCount: allCandidates.filter(c => (c.status || '').toUpperCase() === 'SHORTLISTED' || (c.status || '').toUpperCase() === 'SCREENING').length,
            interviewCount: allCandidates.filter(c => (c.status || '').toUpperCase() === 'INTERVIEW').length,
            hiredCount: allCandidates.filter(c => (c.status || '').toUpperCase() === 'HIRED' || (c.status || '').toUpperCase() === 'OFFERED').length,
            rejectedCount: allCandidates.filter(c => (c.status || '').toUpperCase() === 'REJECTED').length,
        };

        return reply.send({
            error: "False",
            message: "Candidates loaded successfully",
            data: candidates,
            stats: stats,
            count: candidates.length
        });
    } catch (err) {
        console.error("GetCandidates error:", err);
        return reply.status(500).send({
            error: "True",
            message: "Failed to load candidates"
        });
    }
};

/**
 * Create / Add Candidate
 */
exports.CreateCandidate = async (req, reply) => {
    try {
        if (!isManagement(req.userdata?.type)) {
            return denied(reply, "Only Admin, HR and Managers can add candidates.");
        }

        await ensureCandidateTable();
        const payload = req.body?.data || req.body || {};
        const {
            name,
            role = 'Full Stack Developer',
            dept = 'Engineering & Tech',
            email = '',
            phone = '',
            experience = '1+ Years',
            skills = '',
            education = '',
            status = 'NEW',
            rating = 4,
            appliedDate,
            resumeUrl = '',
            notes = '',
        } = payload;

        if (!name || !name.trim()) {
            return reply.send({
                error: "True",
                message: "Candidate Name is required."
            });
        }

        const candCode = payload.candCode || `CAN-${Math.floor(1000 + Math.random() * 9000)}`;
        const appliedDateFormatted = appliedDate || new Date().toISOString().split('T')[0];

        const insertRes = await excuteQuery(`
            INSERT INTO candidate_resumes 
            (cand_code, name, role, dept, email, phone, experience, skills, education, status, rating, applied_date, resume_url, notes, created_by)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `, [
            candCode,
            name.trim(),
            role.trim(),
            dept,
            email.trim(),
            phone.trim(),
            experience.trim(),
            skills.trim(),
            education.trim(),
            status.toUpperCase(),
            parseInt(rating) || 4,
            appliedDateFormatted,
            resumeUrl,
            notes.trim(),
            req.headers?.id || null
        ]);

        const insertedId = insertRes.insertId;
        // A person added here appears in the Pipeline at the Resume step
        await require("../Pipeline/Pipeline").ensurePipelineTables();
        await require("../Pipeline/Link").createForResume(insertedId, req.userdata).catch((e) => console.error("pipeline link:", e.message));
        const [newRow] = await excuteQuery(`SELECT * FROM candidate_resumes WHERE id = ?`, [insertedId]);

        return reply.send({
            error: "False",
            message: `Candidate ${name} added successfully!`,
            data: formatCandidateRow(newRow)
        });
    } catch (err) {
        console.error("CreateCandidate error:", err);
        return reply.status(500).send({
            error: "True",
            message: "Failed to create candidate"
        });
    }
};

/**
 * Edit / Update Candidate
 */
exports.EditCandidate = async (req, reply) => {
    try {
        await ensureCandidateTable();
        const payload = req.body?.data || req.body || {};
        const {
            id,
            name,
            role,
            dept,
            email,
            phone,
            experience,
            skills,
            education,
            status,
            rating,
            appliedDate,
            resumeUrl,
            notes,
        } = payload;

        if (!id) {
            return reply.send({
                error: "True",
                message: "Candidate ID is required for update."
            });
        }

        if (status !== undefined && !HIRING_STATUSES.includes(String(status).toUpperCase())) {
            return reply.send({ error: "True", message: "Choose a valid hiring status." });
        }
        // Staff can view resumes and change only the hiring status
        if (!isManagement(req.userdata?.type)) {
            if (EDITABLE_FIELDS.some((f) => payload[f] !== undefined)) {
                return denied(reply, "You can only change the hiring status. Ask a Manager or HR to edit candidate details.");
            }
            if (status === undefined) {
                return reply.send({ error: "True", message: "Choose a hiring status." });
            }
        }

        // Fetch existing candidate
        const [existing] = await excuteQuery(`SELECT * FROM candidate_resumes WHERE id = ?`, [id]);
        if (!existing) {
            return reply.send({
                error: "True",
                message: "Candidate record not found."
            });
        }

        const updatedName = name !== undefined ? name.trim() : existing.name;
        const updatedRole = role !== undefined ? role.trim() : existing.role;
        const updatedDept = dept !== undefined ? dept : existing.dept;
        const updatedEmail = email !== undefined ? email.trim() : existing.email;
        const updatedPhone = phone !== undefined ? phone.trim() : existing.phone;
        const updatedExp = experience !== undefined ? experience.trim() : existing.experience;
        const updatedSkills = skills !== undefined ? skills.trim() : existing.skills;
        const updatedEdu = education !== undefined ? education.trim() : existing.education;
        const updatedStatus = status !== undefined ? status.toUpperCase() : existing.status;
        const updatedRating = rating !== undefined ? parseInt(rating) || 4 : existing.rating;
        const updatedAppliedDate = appliedDate !== undefined ? appliedDate : existing.applied_date;
        const updatedResumeUrl = resumeUrl !== undefined ? resumeUrl : existing.resume_url;
        const updatedNotes = notes !== undefined ? notes.trim() : existing.notes;

        await excuteQuery(`
            UPDATE candidate_resumes 
            SET name = ?, role = ?, dept = ?, email = ?, phone = ?, experience = ?, 
                skills = ?, education = ?, status = ?, rating = ?, applied_date = ?, 
                resume_url = ?, notes = ?
            WHERE id = ?
        `, [
            updatedName,
            updatedRole,
            updatedDept,
            updatedEmail,
            updatedPhone,
            updatedExp,
            updatedSkills,
            updatedEdu,
            updatedStatus,
            updatedRating,
            updatedAppliedDate,
            updatedResumeUrl,
            updatedNotes,
            id
        ]);

        // Same person in Pipeline, Sales and Marketing
        await require("../Pipeline/Pipeline").ensurePipelineTables();
        await require("../Pipeline/Link").syncFromResume(parseInt(id)).catch((e) => console.error("pipeline sync:", e.message));
        const [updatedRow] = await excuteQuery(`SELECT * FROM candidate_resumes WHERE id = ?`, [id]);

        return reply.send({
            error: "False",
            message: `Candidate ${updatedName} updated successfully!`,
            data: formatCandidateRow(updatedRow)
        });
    } catch (err) {
        console.error("EditCandidate error:", err);
        return reply.status(500).send({
            error: "True",
            message: "Failed to update candidate"
        });
    }
};

/**
 * Delete Candidate
 */
exports.DeleteCandidate = async (req, reply) => {
    try {
        await ensureCandidateTable();
        const payload = req.body?.data || req.body || {};
        const { id } = payload;

        if (!id) {
            return reply.send({
                error: "True",
                message: "Candidate ID is required for deletion."
            });
        }

        if (!isManagement(req.userdata?.type)) {
            return denied(reply, "Only Admin, HR and Managers can delete candidates.");
        }

        await excuteQuery(`DELETE FROM candidate_resumes WHERE id = ?`, [id]);

        return reply.send({
            error: "False",
            message: "Candidate record removed successfully."
        });
    } catch (err) {
        console.error("DeleteCandidate error:", err);
        return reply.status(500).send({
            error: "True",
            message: "Failed to delete candidate"
        });
    }
};

exports.ensureCandidateTable = ensureCandidateTable;
