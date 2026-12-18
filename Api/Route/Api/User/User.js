const { hashPassword, canManageUserType, manageableTypes, roleName, TEAMS, SUB_ADMIN, kindOf } = require("../../../Utils/Security");

// Department (team) only applies to Users (type 4); anything else is stored as NULL
const cleanTeam = (team, userType) => {
    const t = String(team || "").toUpperCase();
    return Number(userType) === 4 && TEAMS.includes(t) ? t : null;
};
const { excuteQuery } = require("../../../Database/db");
/** Sales team staff: the Users screen is only a list of candidates (name and LinkedIn); they change nothing there. */
const isSalesStaff = (u) => Number(u?.type) === 4 && String(u?.team || "").toUpperCase() === "SALES";
const salesReadOnly = (reply) => reply.code(403).send({ error: "True", message: "The Sales team can only see the candidate list here." });
const { getShiftsForUsers } = require("../Shift/Shift");
const tenant = require("../../../Database/tenant");
const workspaces = require("../../../Database/workspaces");
const once = require("../../../Utils/once");
const SalaryApi = require("../Salary/Salary");
const AttendanceApi = require("../Attendance/Attendance");
const Calling = require("../CloudVoice/CallingNumber");

/**
 * Helper to determine the authenticated/logged-in user type
 * 1: Admin, 2: HR, 3: Manager, 4: User/Staff, 5: Candidate
 */
const getLoggedInUserType = (req) => {
    // Only trust the user loaded by the Token middleware (never headers/body)
    return parseInt(req.userdata?.type) || 0;
};

/**
 * Helper to ensure `user_document_records` audit/log table exists
 */
const ensureDocumentRecordsTableRaw = async () => {
    try {
        await excuteQuery(`
            CREATE TABLE IF NOT EXISTS user_document_records (
                id INT AUTO_INCREMENT PRIMARY KEY,
                user_id INT NOT NULL,
                username VARCHAR(100) NULL,
                aadhar_number VARCHAR(50) NULL,
                aadhar_image LONGTEXT NULL,
                pan_number VARCHAR(50) NULL,
                pan_image LONGTEXT NULL,
                leaving_certificate LONGTEXT NULL,
                offer_letter LONGTEXT NULL,
                other_certificate LONGTEXT NULL,
                is_verified INT DEFAULT 0,
                updated_by VARCHAR(100) NULL,
                action_type VARCHAR(50) DEFAULT 'DOCUMENT_UPDATE',
                remarks VARCHAR(255) NULL,
                date_created DATETIME DEFAULT CURRENT_TIMESTAMP,
                INDEX idx_doc_user (user_id),
                INDEX idx_doc_date (date_created)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        `);
        // Experience letter (added later)
        const col = await excuteQuery("SHOW COLUMNS FROM user_document_records LIKE 'experience_letter'");
        if (!col?.length) await excuteQuery("ALTER TABLE user_document_records ADD COLUMN experience_letter LONGTEXT NULL");
    } catch (e) {
        console.warn("user_document_records table creation notice:", e.message);
    }
};
/** A date of birth as YYYY-MM-DD: a real date from 1900 up to today, else null. */
const cleanDob = (v) => {
    const s = String(v || "").trim().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
    const d = new Date(`${s}T00:00:00Z`);
    if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) return null;
    if (s < "1900-01-01" || d.getTime() > Date.now()) return null;
    return s;
};
// Auto-add linked_accounts column if not present (checked once per server start)
const ensureUserColumns = once(async () => {
    await excuteQuery("SELECT linked_accounts FROM user LIMIT 1").catch(async () => {
        await excuteQuery("ALTER TABLE user ADD COLUMN linked_accounts TEXT NULL").catch(() => { });
    });
    await excuteQuery("SELECT google_email FROM user LIMIT 1").catch(async () => {
        await excuteQuery("ALTER TABLE user ADD COLUMN google_email VARCHAR(320) NULL").catch(() => { });
    });
    // Date of birth (optional, set on the Users page)
    await excuteQuery("ALTER TABLE user ADD COLUMN IF NOT EXISTS dob DATE NULL").catch(() => { });
    await excuteQuery("SELECT team FROM user LIMIT 1").catch(async () => {
        await excuteQuery("ALTER TABLE user ADD COLUMN team VARCHAR(30) NULL").catch(() => { });
    });
    // Sub Admin: an Admin account that cannot manage Admin accounts (Utils/Security.js)
    await excuteQuery("ALTER TABLE user ADD COLUMN IF NOT EXISTS sub_admin TINYINT NOT NULL DEFAULT 0").catch(() => { });
});
const ensureDocumentRecordsTable = once(ensureDocumentRecordsTableRaw); // runs once per server start, not on every request

/**
 * 1. Get / Load Users API
 * Fetches users list from the database
 * - Manager (Type 3): ONLY loads User (4) and Candidate (5) records
 * - Admin (Type 1): Loads all non-deleted office user accounts
 */
const GetUsers = async (req, reply) => {
    try {
        await require("./AppAccess").ensureAppAccess(); // the phone_chat column the list reads
        const { type, search, status } = req.body?.data || req.body || {};
        const loggedInUserType = getLoggedInUserType(req);

        await ensureUserColumns();
        await ensureDocumentRecordsTable();

        let query = `
            SELECT 
                u.id, u.username, u.name, u.mobile, u.email, u.google_email, DATE_FORMAT(u.dob, '%Y-%m-%d') AS dob, u.address, 
                COALESCE(doc.pan_number, '') AS pan_number, 
                COALESCE(doc.pan_image, '') AS pan_image, 
                COALESCE(doc.aadhar_number, '') AS aadhar_number, 
                COALESCE(doc.aadhar_image, '') AS aadhar_image,
                COALESCE(doc.leaving_certificate, '') AS leaving_certificate, 
                COALESCE(doc.offer_letter, '') AS offer_letter, 
                COALESCE(doc.other_certificate, '') AS other_certificate,
                COALESCE(doc.experience_letter, '') AS experience_letter,
                COALESCE(doc.is_verified, 0) AS is_verified, 
                u.type, COALESCE(u.sub_admin, 0) AS sub_admin, u.status, u.department, u.team, COALESCE(u.phone_chat, 0) AS phone_chat, COALESCE(u.cloud_voice, 0) AS cloud_voice, u.calling_number,
                u.date_created, u.date_updated, u.last_login_date,
                u.esi_number, u.bank_account, u.bank_ifsc, u.linked_accounts
            FROM user u
            LEFT JOIN (
                SELECT user_id, MAX(id) AS max_id
                FROM user_document_records
                GROUP BY user_id
            ) latest_doc ON latest_doc.user_id = u.id
            LEFT JOIN user_document_records doc ON doc.id = latest_doc.max_id
            WHERE (u.status != 2 OR u.status IS NULL)
        `;
        const params = [];

        // Role-based visibility: you see the roles you manage (Users only see themselves)
        const visibleTypes = manageableTypes(req.userdata);
        if (visibleTypes.length === 0) {
            query += ` AND u.id = ?`;
            params.push(req.userdata.id);
        } else {
            const requested = parseInt(type);
            const types = visibleTypes.includes(requested) ? [requested] : visibleTypes;
            // a Sub Admin (7) is stored as an Admin (1) with the sub_admin mark
            const plain = types.filter((t) => t !== SUB_ADMIN);
            const parts = [];
            if (plain.length) { parts.push(`(u.type IN (${plain.map(() => '?').join(',')}) AND COALESCE(u.sub_admin, 0) = 0)`); params.push(...plain); }
            if (types.includes(SUB_ADMIN)) parts.push(`(u.type = 1 AND COALESCE(u.sub_admin, 0) = 1)`);
            query += ` AND (${parts.join(' OR ')})`;
        }

        // Status filter (1: Active, 0: Disabled)
        if (status !== undefined && status !== null && status !== '' && status !== 'ALL') {
            query += ` AND u.status = ?`;
            params.push(parseInt(status));
        }

        // Search filter (username, name, email, mobile)
        if (search && search.trim() !== '') {
            query += ` AND (u.username LIKE ? OR u.name LIKE ? OR u.email LIKE ? OR u.mobile LIKE ?)`;
            const searchPattern = `%${search.trim()}%`;
            params.push(searchPattern, searchPattern, searchPattern, searchPattern);
        }

        query += ` ORDER BY u.id DESC`;

        const users = await excuteQuery(query, params).catch((err) => {
            console.error("GetUsers Query Error:", err);
            return [];
        });
        for (const u of users || []) if (Number(u.sub_admin) === 1 && Number(u.type) === 1) u.type = SUB_ADMIN; // shown as Sub Admin

        // Each person's assigned shift (shown in the Users screen); candidates have none
        if (users && users.length) {
            const shiftMap = await getShiftsForUsers(users.filter((u) => Number(u.type) !== 5).map((u) => u.id)).catch(() => new Map());
            for (const u of users) {
                const sh = shiftMap.get(Number(u.id));
                u.shift_id = sh ? sh.id : null;
                u.shift_name = sh ? sh.name : null;
                u.shift_time = sh ? `${sh.start_time} – ${sh.end_time}` : null;
            }
        }

        // Candidate logins: the staff assigned to their application (Users screen "Assign")
        const candIds = (users || []).filter((u) => Number(u.type) === 5).map((u) => Number(u.id));
        if (candIds.length) {
            const rows = await excuteQuery(
                `SELECT cp.user_id AS cand_id, cp.pipeline_id, s.id, COALESCE(NULLIF(s.name, ''), s.username) AS name
                 FROM candidate_portal cp
                 LEFT JOIN pipeline_assignees pa ON pa.candidate_id = cp.pipeline_id
                 LEFT JOIN user s ON s.id = pa.user_id
                 WHERE cp.user_id IN (${candIds.map(() => "?").join(",")})
                 ORDER BY pa.assigned_on, pa.user_id`, candIds
            ).catch(() => []);
            const byCand = new Map();
            for (const r of rows || []) {
                if (!byCand.has(Number(r.cand_id))) byCand.set(Number(r.cand_id), { pipeline_id: r.pipeline_id, list: [] });
                if (r.id) byCand.get(Number(r.cand_id)).list.push({ id: r.id, name: r.name });
            }
            // Their Joining and Final agreements: DRAFT / SENT / SIGNED (the Users screen colours the buttons by it)
            const pipeIds = [...new Set([...byCand.values()].map((v) => v.pipeline_id).filter(Boolean))];
            const agByPipe = new Map();
            if (pipeIds.length) {
                await require("../Agreements/Agreements").ensureTables().catch(() => { });
                const ags = await excuteQuery(
                    `SELECT pipeline_id, kind, status FROM candidate_agreements WHERE status <> 'CANCELLED' AND pipeline_id IN (${pipeIds.map(() => "?").join(",")}) ORDER BY id`,
                    pipeIds).catch(() => []);
                for (const g of ags || []) {
                    const k = Number(g.pipeline_id);
                    if (!agByPipe.has(k)) agByPipe.set(k, {});
                    agByPipe.get(k)[g.kind === "FINAL" ? "final" : "joining"] = g.status; // newest wins
                }
            }
            // Their CVs: original saved?, and how many company CV versions
            const cvByPipe = new Map();
            if (pipeIds.length) {
                await require("../Cvs/Cvs").ensureTables().catch(() => { });
                const cvs = await excuteQuery(
                    `SELECT pipeline_id, SUM(kind = 'ORIGINAL') AS orig, MAX(CASE WHEN kind = 'COMPANY' THEN version ELSE 0 END) AS v
                     FROM candidate_cvs WHERE pipeline_id IN (${pipeIds.map(() => "?").join(",")}) GROUP BY pipeline_id`, pipeIds).catch(() => []);
                for (const c of cvs || []) cvByPipe.set(Number(c.pipeline_id), { orig: Number(c.orig) > 0, v: Number(c.v) || 0 });
            }
            // Their pipeline step (the Users screen's Placement tab lists the PLACED ones)
            const stageByPipe = new Map();
            if (pipeIds.length) {
                const st = await excuteQuery(`SELECT id, stage FROM pipeline_candidates WHERE id IN (${pipeIds.map(() => "?").join(",")})`, pipeIds).catch(() => []);
                for (const r of st || []) stageByPipe.set(Number(r.id), r.stage);
            }
            for (const u of users) {
                if (Number(u.type) !== 5) continue;
                const info = byCand.get(Number(u.id));
                u.pipeline_id = info?.pipeline_id || null;
                u.assignees = info?.list || [];
                u.pipeline_stage = stageByPipe.get(Number(u.pipeline_id)) || null;
                const cv = cvByPipe.get(Number(u.pipeline_id)) || {};
                u.has_original_cv = Number(req.userdata?.type) === 1 && !!cv.orig; // the original: Admin / Sub Admin only
                u.cv_versions = cv.v || 0;
                const ag = agByPipe.get(Number(u.pipeline_id)) || {};
                u.joining_agreement_status = ag.joining || "";
                u.final_agreement_status = ag.final || "";
            }
        }

        // Sales team: candidates only, with just the name and the LinkedIn link from their sale
        if (isSalesStaff(req.userdata)) {
            const cands = (users || []).filter((u) => Number(u.type) === 5);
            const links = new Map();
            if (cands.length) {
                const rows = await excuteQuery(
                    `SELECT cp.user_id, sl.linkedin_url FROM candidate_portal cp
                     JOIN pipeline_candidates pc ON pc.id = cp.pipeline_id
                     JOIN sales_lead sl ON sl.id = pc.sales_lead_id
                     WHERE cp.user_id IN (${cands.map(() => "?").join(",")})`, cands.map((u) => u.id)).catch(() => []);
                for (const r of rows || []) if (/^https?:\/\//i.test(String(r.linkedin_url || "").trim())) links.set(Number(r.user_id), String(r.linkedin_url).trim());
            }
            return reply.status(200).send({
                error: "False", message: "Candidates loaded",
                data: cands.map((u) => ({ id: u.id, name: u.name || u.username, type: 5, status: u.status, linkedin_url: links.get(Number(u.id)) || "" })),
            });
        }

        return reply.status(200).send({
            error: "False",
            message: "Users loaded successfully",
            data: users || []
        });
    } catch (err) {
        console.error("GetUsers API Error:", err);
        return reply.status(500).send({
            error: "True",
            message: "Failed to load users",
        });
    }
};

/**
 * 2. Create / Add New User API
 * Inserts directly into `user` table matching exact DB columns
 * - Only Type 1 (Admin), Type 2 (HR), and Type 3 (Manager) can create accounts
 * - HR (Type 2) can ONLY create Manager (3)
 * - Manager (Type 3) can ONLY create User (4) and Candidate (5)
 * - Admin (Type 1) can create any user type (1, 2, 3, 4, 5)
 */
const CreateUser = async (req, reply) => {
    try {
        if (isSalesStaff(req.userdata)) return salesReadOnly(reply);
        await require("./AppAccess").ensureAppAccess(); // the calling_number column the insert writes
        const loggedInUserType = getLoggedInUserType(req);

        if (manageableTypes(req.userdata).length === 0) {
            return reply.code(403).send({
                error: "True",
                message: "Permission denied: your role cannot create users.",
            });
        }

        const {
            name,
            username,
            password,
            email,
            mobile,
            type = 4,
            status = 1,
            linked_accounts,
            team
        } = req.body?.data || req.body || {};


        if (!username || !password || !name) {
            return reply.send({
                error: "True",
                message: "Full Name, Username, and Password are required.",
            });
        }

        await ensureUserColumns();
        const userType = parseInt(type) || 4; // 1: Admin, 2: HR, 3: Manager, 4: User, 5: Candidate, 7: Sub Admin

        // Company hierarchy: Admin → HR/Manager/User, HR → Manager/User, Manager → User
        if (!canManageUserType(req.userdata, userType)) {
            const allowed = manageableTypes(req.userdata).map(roleName).join(", ");
            return reply.code(403).send({
                error: "True",
                message: `Permission denied: as ${roleName(kindOf(req.userdata))} you can only create: ${allowed}.`,
            });
        }

        const cleanUsername = String(username).trim().toUpperCase();
        const cleanName = String(name).trim();
        const cleanMobile = mobile ? String(mobile).replace(/\D/g, '').slice(-10) : '';
        const cleanEmail = email ? String(email).trim().toLowerCase() : `${cleanUsername.toLowerCase()}@geniusbridgetech.com`;
        const userStatus = status !== undefined ? parseInt(status) : 1;
        const linkedAccountsStr = linked_accounts ? (typeof linked_accounts === 'object' ? JSON.stringify(linked_accounts) : linked_accounts) : null;

        // Check if username or email already exists in database (excluding deleted accounts)
        const existingUsers = await excuteQuery(
            "SELECT id, username, email FROM user WHERE (username = ? OR (email = ? AND email != '')) AND (status != 2 OR status IS NULL) LIMIT 1",
            [cleanUsername, cleanEmail]
        ).catch(() => []);

        if (existingUsers && existingUsers.length > 0) {
            const matched = existingUsers[0];
            const isUsernameMatch = matched.username && matched.username.toUpperCase() === cleanUsername;
            return reply.send({
                error: "True",
                message: isUsernameMatch
                    ? `Username @${cleanUsername} is already registered. Please choose another username.`
                    : `Email ${cleanEmail} is already registered. Please use a different email.`,
            });
        }

        // Usernames are shared by every workspace (they are also mail addresses)
        if (!(await workspaces.usernameFree(cleanUsername))) {
            return reply.send({ error: "True", message: `Username @${cleanUsername} is already taken. Please choose another username.` });
        }

        // A Calling user gets one company number of their own, which nobody else may have
        let callingNumber = null;
        if (userType === Calling.CALLING) {
            try { callingNumber = await Calling.checkNumber((req.body?.data || req.body || {}).calling_number, null); }
            catch (e) { return reply.send({ error: "True", message: e.message }); }
        }

        const encryptedPass = await hashPassword(password);

        // Map department based on role type
        let deptName = 'Recruiter';
        if (userType === 1 || userType === SUB_ADMIN) deptName = 'Administration';
        else if (userType === 2) deptName = 'Human Resources';
        else if (userType === 3) deptName = 'Management';
        else if (userType === 5) deptName = 'Candidate';
        else if (userType === Calling.CALLING) deptName = 'Calling';

        const insertQuery = `
            INSERT INTO user SET 
                name = ?,
                username = ?,
                mobile = ?,
                email = ?,
                password = ?,
                cpassword = '',
                type = ?,
                status = ?,
                department = ?,
                team = ?,
                linked_accounts = ?,
                calling_number = ?,
                sub_admin = ?,
                date_created = NOW()
        `;

        const queryParams = [
            cleanName,
            cleanUsername,
            cleanMobile,
            cleanEmail,
            encryptedPass,
            userType === SUB_ADMIN ? 1 : userType,
            userStatus,
            deptName,
            cleanTeam(team, userType === SUB_ADMIN ? 1 : userType),
            linkedAccountsStr,
            callingNumber,
            userType === SUB_ADMIN ? 1 : 0
        ];

        let result;
        try { result = await excuteQuery(insertQuery, queryParams); }
        catch (e) {
            if (e.code === "ER_DUP_ENTRY" && callingNumber && /calling_number/.test(e.message)) return reply.send({ error: "True", message: "This number was just given to someone else. Choose another number." });
            throw e;
        }
        if (callingNumber) await Calling.tellCloudVoice(result.insertId);
        // Optional Google account (Gmail or Google Workspace address) this person signs in with
        const gmail = String((req.body?.data || {}).google_email || "").trim().toLowerCase();
        if (gmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(gmail)) await excuteQuery("UPDATE user SET google_email = ? WHERE id = ?", [gmail, result.insertId]).catch(() => { });
        const dob = cleanDob((req.body?.data || {}).dob);
        if (dob) await excuteQuery("UPDATE user SET dob = ? WHERE id = ?", [dob, result.insertId]).catch(() => { });
        // A Candidate login is linked to their pipeline record (the one picked, or the one with the same email)
        let linkedPipeline = null;
        if (userType === 5) {
            linkedPipeline = await require("../Portal/Portal").linkLogin({
                userId: result.insertId, email: cleanEmail, pipelineId: (req.body?.data || {}).pipeline_candidate_id, createdBy: req.userdata.id,
            }).catch(() => null);
        }
        // Accounts outside GBT are found at sign-in through the workspace directory
        if (!tenant.isMain()) await workspaces.register(tenant.current(), { id: result.insertId, username: cleanUsername, email: cleanEmail, name: cleanName, google_email: gmail || null }, { verified: true });

        return reply.status(200).send({
            error: "False",
            message: userType === 5
                ? `Candidate login @${cleanUsername} created${linkedPipeline ? " and linked to their pipeline record" : ". No pipeline record has this email yet"}.`
                : `User @${cleanUsername} created successfully in database.`,
            data: {
                id: result.insertId,
                name: cleanName,
                username: cleanUsername,
                email: cleanEmail,
                mobile: cleanMobile,
                type: userType,
                status: userStatus,
                department: deptName,
                team: cleanTeam(team, userType),
                calling_number: callingNumber,
                linked_accounts: linkedAccountsStr,
                pipeline_id: linkedPipeline,
                date_created: new Date().toISOString()
            }
        });
    } catch (err) {
        console.error("CreateUser API Error:", err);
        return reply.status(500).send({
            error: "True",
            message: "Failed to create user in database",
        });
    }
};

/**
 * 3. Edit / Update User API
 * Updates user fields in `user` table
 * - Only Type 1 and Type 3 can edit users
 * - Manager (Type 3) cannot edit Admin/HR/Manager accounts or assign roles other than 4 or 5
 */
const EditUser = async (req, reply) => {
    try {
        if (isSalesStaff(req.userdata)) return salesReadOnly(reply);
        const loggedInUserType = getLoggedInUserType(req);


        const {
            id,
            name,
            email,
            mobile,
            type,
            status,
            password,
            linked_accounts,
            team
        } = req.body?.data || req.body || {};

        if (!id) {
            return reply.send({
                error: "True",
                message: "User ID is required to update details.",
            });
        }

        // Check if target user exists
        const userRows = await excuteQuery(
            "SELECT id, username, type, COALESCE(sub_admin, 0) AS sub_admin FROM user WHERE id = ? LIMIT 1",
            [id]
        );

        if (!userRows || userRows.length === 0) {
            return reply.send({
                error: "True",
                message: "User account not found.",
            });
        }

        const targetUser = userRows[0];

        // Anyone may edit their own profile; otherwise the target must be below you in the hierarchy
        const isSelf = Number(targetUser.id) === Number(req.userdata.id);
        if (!isSelf && !canManageUserType(req.userdata, kindOf(targetUser))) {
            return reply.code(403).send({
                error: "True",
                message: `Permission denied: as ${roleName(loggedInUserType)} you cannot edit ${roleName(targetUser.type)} accounts.`,
            });
        }
        // HR cannot change their own profile details (an Admin does it for them)
        if (isSelf && loggedInUserType === 2) {
            return reply.code(403).send({ error: "True", message: "HR accounts cannot change their profile details. Please ask an Admin." });
        }
        if (isSelf && status !== undefined && status !== null && status !== '' && parseInt(status) !== 1) {
            return reply.send({
                error: "True",
                message: "You cannot deactivate your own account.",
            });
        }

        let updateFields = [];
        let params = [];

        if (name) {
            updateFields.push("name = ?");
            params.push(String(name).trim());
        }

        if (email !== undefined && String(email).trim() !== '') {
            const cleanEmail = String(email).trim().toLowerCase();
            const dupEmail = await excuteQuery(
                "SELECT id FROM user WHERE email = ? AND id != ? LIMIT 1",
                [cleanEmail, id]
            ).catch(() => []);
            if (dupEmail && dupEmail.length > 0) {
                return reply.send({
                    error: "True",
                    message: `Email ${cleanEmail} is already registered with another account.`,
                });
            }
            updateFields.push("email = ?");
            params.push(cleanEmail);
        }

        if (mobile !== undefined) {
            const cleanMobile = mobile ? String(mobile).replace(/\D/g, '').slice(-10) : '';
            updateFields.push("mobile = ?");
            params.push(cleanMobile);
        }

        // User Role / Type is strictly immutable once created - reject any attempt to modify type
        if (type !== undefined && type !== null && type !== '' && parseInt(type) !== parseInt(targetUser.type) && parseInt(type) !== kindOf(targetUser)) {
            return reply.send({
                error: "True",
                message: "User Role / Type cannot be changed once created.",
            });
        }

        if (status !== undefined && status !== null && status !== '') {
            updateFields.push("status = ?");
            params.push(parseInt(status));
        }

        // If a new password is provided
        if (password && String(password).trim() !== '') {
            const passStr = String(password).trim();
            updateFields.push("password = ?");
            params.push(await hashPassword(passStr));
            updateFields.push("cpassword = ''");
            // Changing the password logs the user out everywhere
            updateFields.push("token = ''");
        }

        // Department can be changed by whoever manages this user (not by the user themself)
        if (team !== undefined && !isSelf) {
            updateFields.push("team = ?");
            params.push(cleanTeam(team, targetUser.type));
        }

        const dobEdit = (req.body?.data || req.body || {}).dob;
        if (dobEdit !== undefined) {
            const d = cleanDob(dobEdit);
            if (dobEdit && !d) return reply.send({ error: "True", message: "The date of birth is not a valid date." });
            updateFields.push("dob = ?");
            params.push(d);
        }

        const gEdit = (req.body?.data || req.body || {}).google_email;
        if (gEdit !== undefined) {
            const g = String(gEdit || "").trim().toLowerCase();
            if (g && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(g)) return reply.send({ error: "True", message: "The Google email is not a valid address." });
            updateFields.push("google_email = ?");
            params.push(g || null);
        }

        // A Calling user's number: only an Admin changes it, and only to a number nobody else has
        const cnEdit = (req.body?.data || req.body || {}).calling_number;
        let numberChanged = false;
        if (cnEdit !== undefined && Number(targetUser.type) === Calling.CALLING) {
            if (loggedInUserType !== 1) return reply.code(403).send({ error: "True", message: "Only an Admin can change a Calling user's number." });
            let number;
            try { number = await Calling.checkNumber(cnEdit, targetUser.id); }
            catch (e) { return reply.send({ error: "True", message: e.message }); }
            updateFields.push("calling_number = ?");
            params.push(number);
            numberChanged = true;
        }

        if (linked_accounts !== undefined) {
            const linkedAccountsStr = typeof linked_accounts === 'object' ? JSON.stringify(linked_accounts) : linked_accounts;
            updateFields.push("linked_accounts = ?");
            params.push(linkedAccountsStr);
        }

        if (updateFields.length === 0) {
            return reply.send({
                error: "True",
                message: "No fields provided to update.",
            });
        }

        updateFields.push("date_updated = NOW()");
        params.push(id);

        const updateQuery = `UPDATE user SET ${updateFields.join(", ")} WHERE id = ?`;
        try { await excuteQuery(updateQuery, params); }
        catch (e) {
            if (e.code === "ER_DUP_ENTRY" && /calling_number/.test(e.message)) return reply.send({ error: "True", message: "This number was just given to someone else. Choose another number." });
            throw e;
        }
        if (numberChanged) await Calling.tellCloudVoice(id);
        if (!tenant.isMain()) {
            const [u] = await excuteQuery("SELECT id, username, email, google_email, name FROM user WHERE id = ?", [id]);
            if (u) await workspaces.register(tenant.current(), u, { verified: true });
        }

        return reply.status(200).send({
            error: "False",
            message: `User details updated successfully.`,
            data: { id }
        });
    } catch (err) {
        console.error("EditUser API Error:", err);
        return reply.status(500).send({
            error: "True",
            message: "Failed to update user",
        });
    }
};

/**
 * 4. Toggle User Status API
 */
const ToggleUserStatus = async (req, reply) => {
    try {
        if (isSalesStaff(req.userdata)) return salesReadOnly(reply);
        const { id, status } = req.body?.data || req.body || {};

        if (!id) {
            return reply.send({
                error: "True",
                message: "User ID is required",
            });
        }

        await ensureUserColumns();
        const targetRows = await excuteQuery("SELECT id, type, COALESCE(sub_admin, 0) AS sub_admin FROM user WHERE id = ? LIMIT 1", [id]);
        if (!targetRows.length) {
            return reply.send({ error: "True", message: "User not found" });
        }
        if (Number(targetRows[0].id) === Number(req.userdata.id) ||
            !canManageUserType(req.userdata, kindOf(targetRows[0]))) {
            return reply.code(403).send({
                error: "True",
                message: "You do not have permission to modify this user.",
            });
        }

        let newStatus = status;
        if (newStatus === undefined || newStatus === null) {
            const current = await excuteQuery("SELECT status FROM user WHERE id = ? LIMIT 1", [id]);
            if (!current || current.length === 0) {
                return reply.send({ error: "True", message: "User not found" });
            }
            newStatus = current[0].status === 1 ? 0 : 1;
        }

        await excuteQuery(
            "UPDATE user SET status = ?, date_updated = NOW() WHERE id = ?",
            [newStatus, id]
        );

        return reply.status(200).send({
            error: "False",
            message: `User status set to ${newStatus === 1 ? 'ACTIVE' : 'DISABLED'}`,
            data: { id, status: newStatus }
        });
    } catch (err) {
        console.error("ToggleUserStatus API Error:", err);
        return reply.status(500).send({
            error: "True",
            message: "Failed to update status",
        });
    }
};

/**
 * 5. Delete User API (Soft Delete: Sets status = 2)
 */
const DeleteUser = async (req, reply) => {
    try {
        if (isSalesStaff(req.userdata)) return salesReadOnly(reply);
        const { id } = req.body?.data || req.body || {};

        if (!id) {
            return reply.send({
                error: "True",
                message: "User ID is required for deletion.",
            });
        }

        await ensureUserColumns();
        const targetRows = await excuteQuery("SELECT id, type, COALESCE(sub_admin, 0) AS sub_admin FROM user WHERE id = ? LIMIT 1", [id]);
        if (!targetRows.length) {
            return reply.send({ error: "True", message: "User not found" });
        }
        if (Number(targetRows[0].id) === Number(req.userdata.id) ||
            !canManageUserType(req.userdata, kindOf(targetRows[0]))) {
            return reply.code(403).send({
                error: "True",
                message: "You do not have permission to modify this user.",
            });
        }

        await excuteQuery(
            "UPDATE user SET status = 2, date_updated = NOW() WHERE id = ?",
            [id]
        );
        // A deleted Calling user's number is free again
        if (Number(targetRows[0].type) === Calling.CALLING) await Calling.releaseNumber(id).catch(() => { });
        await workspaces.unregister(tenant.current(), id).catch(() => { });

        return reply.status(200).send({
            error: "False",
            message: "User account deleted successfully.",
            data: { id, status: 2 }
        });
    } catch (err) {
        console.error("DeleteUser API Error:", err);
        return reply.status(500).send({
            error: "True",
            message: "Failed to delete user",
        });
    }
};

/**
 * 6. Update User Verification / Documents API
 * Updates user table and records full document revision into user_document_records
 */
/**
 * The signed-in person's own documents (offer letter, Aadhaar, PAN, experience and leaving letters) for their profile.
 * HR / Admin add them on the Users screen (Verify KYC Documents); here they are only shown. Missing ones come back empty.
 */
const GetMyStaffDocuments = async (req, reply) => {
    try {
        await ensureDocumentRecordsTable();
        const me = req.userdata || {};
        if (!me.id || Number(me.type) === 5) return reply.send({ error: "True", message: "Not available" });
        const [d] = await excuteQuery(
            `SELECT aadhar_number, aadhar_image, pan_number, pan_image, offer_letter, experience_letter, leaving_certificate, is_verified, date_created
             FROM user_document_records WHERE user_id = ? ORDER BY id DESC LIMIT 1`, [me.id]);
        const mask = (v, show) => { const t = String(v || "").replace(/\s+/g, ""); return t ? `${"•".repeat(Math.max(t.length - show, 0))}${t.slice(-show)}` : ""; };
        return reply.header("Cache-Control", "private, no-store").send({
            error: "False", message: "OK",
            data: {
                verified: Number(d?.is_verified) === 1, updated_at: d?.date_created || null,
                documents: [
                    { key: "offer_letter", label: "Offer letter", file: d?.offer_letter || "" },
                    { key: "aadhar", label: "Aadhaar card", number: mask(d?.aadhar_number, 4), file: d?.aadhar_image || "" },
                    { key: "pan", label: "PAN card", number: mask(d?.pan_number, 4), file: d?.pan_image || "" },
                    { key: "experience_letter", label: "Experience letter", file: d?.experience_letter || "" },
                    { key: "leaving_certificate", label: "Leaving letter", file: d?.leaving_certificate || "" },
                ],
            },
        });
    } catch (err) {
        console.error("GetMyStaffDocuments Error:", err);
        return reply.send({ error: "True", message: "Could not load your documents" });
    }
};

const UpdateUserVerification = async (req, reply) => {
    try {
        const {
            id,
            aadhar_number,
            aadhar_image,
            pan_number,
            pan_image,
            leaving_certificate,
            offer_letter,
            other_certificate,
            experience_letter,
            is_verified,
            remarks,
            updated_by
        } = req.body?.data || req.body || {};

        if (!id) {
            return reply.send({
                error: "True",
                message: "User ID is required for verification update.",
            });
        }

        await ensureDocumentRecordsTable();

        const userRows = await excuteQuery(
            "SELECT id, username FROM user WHERE id = ? LIMIT 1",
            [id]
        );

        if (!userRows || userRows.length === 0) {
            return reply.send({
                error: "True",
                message: "User account not found.",
            });
        }

        const existingUser = userRows[0];

        // Fetch latest document record from user_document_records for fallback
        const docRows = await excuteQuery(
            `SELECT aadhar_number, aadhar_image, pan_number, pan_image, 
                    leaving_certificate, offer_letter, other_certificate, experience_letter, is_verified 
             FROM user_document_records 
             WHERE user_id = ? 
             ORDER BY id DESC LIMIT 1`,
            [id]
        ).catch(() => []);

        const existingDoc = (docRows && docRows.length > 0) ? docRows[0] : {};

        const nextAadharNum = aadhar_number !== undefined ? String(aadhar_number).trim() : (existingDoc.aadhar_number || '');
        const nextAadharImg = aadhar_image !== undefined ? aadhar_image : (existingDoc.aadhar_image || '');
        const nextPanNum = pan_number !== undefined ? String(pan_number).trim().toUpperCase() : (existingDoc.pan_number || '');
        const nextPanImg = pan_image !== undefined ? pan_image : (existingDoc.pan_image || '');
        const nextLeavingCert = leaving_certificate !== undefined ? leaving_certificate : (existingDoc.leaving_certificate || '');
        const nextOfferLetter = offer_letter !== undefined ? offer_letter : (existingDoc.offer_letter || '');
        const nextOtherCert = other_certificate !== undefined ? other_certificate : (existingDoc.other_certificate || '');
        const nextExperience = experience_letter !== undefined ? experience_letter : (existingDoc.experience_letter || '');
        const nextIsVerified = is_verified !== undefined ? (parseInt(is_verified) === 1 ? 1 : 0) : (existingDoc.is_verified ? 1 : 0);

        if (
            aadhar_number === undefined &&
            aadhar_image === undefined &&
            pan_number === undefined &&
            pan_image === undefined &&
            leaving_certificate === undefined &&
            offer_letter === undefined &&
            other_certificate === undefined &&
            experience_letter === undefined &&
            is_verified === undefined
        ) {
            return reply.send({
                error: "True",
                message: "No verification fields provided.",
            });
        }

        // Update timestamp on user
        await excuteQuery("UPDATE user SET date_updated = NOW() WHERE id = ?", [id]).catch(() => {});

        // Store Document Revision Record in user_document_records audit table
        const editorUser = updated_by || req.headers?.username || req.headers?.['user-name'] || 'Admin';
        let actionType = 'DOCUMENT_EDIT';
        if (is_verified !== undefined) {
            actionType = parseInt(is_verified) === 1 ? 'ACCOUNT_VERIFIED' : 'ACCOUNT_UNVERIFIED';
        }

        await excuteQuery(
            `INSERT INTO user_document_records 
             (user_id, username, aadhar_number, aadhar_image, pan_number, pan_image, leaving_certificate, offer_letter, other_certificate, experience_letter, is_verified, updated_by, action_type, remarks, date_created)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
            [
                id,
                existingUser.username,
                nextAadharNum,
                nextAadharImg,
                nextPanNum,
                nextPanImg,
                nextLeavingCert,
                nextOfferLetter,
                nextOtherCert,
                nextExperience,
                nextIsVerified,
                editorUser,
                actionType,
                remarks || 'Document details updated'
            ]
        ).catch(e => console.error("Document record log insertion notice:", e.message));

        return reply.status(200).send({
            error: "False",
            message: "User verification details & document revision saved successfully.",
            data: { id, is_verified: nextIsVerified }
        });
    } catch (err) {
        console.error("UpdateUserVerification API Error:", err);
        return reply.status(500).send({
            error: "True",
            message: "Failed to update verification details",
        });
    }
};

/**
 * 6.1 Get User Document Edit Logs / History API
 */
const GetUserDocumentLogs = async (req, reply) => {
    try {
        const { user_id } = req.body?.data || req.body || {};

        if (!user_id) {
            return reply.send({
                error: "True",
                message: "User ID is required to fetch document logs.",
            });
        }

        await ensureDocumentRecordsTable();

        const logs = await excuteQuery(
            `SELECT id, user_id, username, aadhar_number, 
                    CASE WHEN aadhar_image IS NOT NULL AND aadhar_image != '' THEN 1 ELSE 0 END AS has_aadhar,
                    pan_number, 
                    CASE WHEN pan_image IS NOT NULL AND pan_image != '' THEN 1 ELSE 0 END AS has_pan,
                    CASE WHEN leaving_certificate IS NOT NULL AND leaving_certificate != '' THEN 1 ELSE 0 END AS has_leaving_cert,
                    CASE WHEN offer_letter IS NOT NULL AND offer_letter != '' THEN 1 ELSE 0 END AS has_offer_letter,
                    CASE WHEN other_certificate IS NOT NULL AND other_certificate != '' THEN 1 ELSE 0 END AS has_other_cert,
                    is_verified, updated_by, action_type, remarks, date_created 
             FROM user_document_records 
             WHERE user_id = ? 
             ORDER BY id DESC LIMIT 50`,
            [user_id]
        ).catch(() => []);

        return reply.status(200).send({
            error: "False",
            message: "Document records loaded successfully",
            data: logs || []
        });
    } catch (err) {
        console.error("GetUserDocumentLogs API Error:", err);
        return reply.status(500).send({
            error: "True",
            message: "Failed to fetch document records",
        });
    }
};

module.exports = {
    GetMyStaffDocuments,
    GetUsers,
    CreateUser,
    EditUser,
    ToggleUserStatus,
    DeleteUser,
    UpdateUserVerification,
    GetUserDocumentLogs,
    // Re-exports for backward compatibility:
    GetUserSalary: SalaryApi.GetUserSalary,
    SaveUserSalary: SalaryApi.SaveUserSalary,
    GetUserAttendance: AttendanceApi.GetUserAttendance,
    SaveUserAttendance: AttendanceApi.SaveUserAttendance,
    ImportAttendanceSheet: AttendanceApi.ImportAttendanceSheet,
    DeleteAttendanceRecord: AttendanceApi.DeleteAttendanceRecord,
    ParsePunchPdf: AttendanceApi.ParsePunchPdf,
    RecalculateAttendance: AttendanceApi.RecalculateAttendance,
    GetAttendanceStats: AttendanceApi.GetAttendanceStats
};
