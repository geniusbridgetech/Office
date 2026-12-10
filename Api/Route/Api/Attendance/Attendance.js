const { hashPassword } = require("../../../Utils/Security");
const { excuteQuery } = require("../../../Database/db");
const {
    ensureAttendanceTable,
    calculateAttendanceRowMetrics
} = require("./PunchParser");
const { getShiftsForUsers, getCustomDefaultShift, DEFAULT_SHIFT } = require("../Shift/Shift");
const Checkin = require("./Checkin");

/**
 * Each user's shift: their assigned one, else the admin-edited default plan. Users missing from
 * the map get the original built-in rules. Never fails the attendance request.
 */
const loadShifts = async (userIds) => {
    try {
        const map = await getShiftsForUsers(userIds);
        const def = await getCustomDefaultShift();
        if (def) {
            for (const id of userIds || []) {
                const n = Number(id);
                if (Number.isInteger(n) && n > 0 && !map.has(n)) map.set(n, def);
            }
        }
        return map;
    } catch (e) {
        console.warn("Shift lookup failed, using the default plan:", e.message);
        return new Map();
    }
};

/**
 * Helper to determine the authenticated/logged-in user type
 * 1: Admin, 2: HR, 3: Manager, 4: User/Staff, 5: Candidate
 */
const getLoggedInUserType = (req) => {
    // Only trust the user loaded by the Token middleware (never headers/body)
    return parseInt(req.userdata?.type) || 0;
};

/**
 * Who may only see and punch their OWN attendance: recruiters/staff (4+) and HR (2).
 * Only Admin (1) and Managers (3) see everyone's attendance and add, edit, import or delete it.
 */
const ownOnly = (type) => !type || type >= 4 || type === 2;
/**
 * Managers (3): see their own attendance (they punch like everyone else) and the recruiters' (type 4),
 * and add / edit / delete the recruiters' attendance only. Sheet and biometric imports are for Admin.
 */
const isManager = (type) => Number(type) === 3;
const recruiterIds = async (ids) => {
    const list = [...new Set((ids || []).map((x) => parseInt(x, 10)).filter(Boolean))];
    if (!list.length) return new Set();
    const rows = await excuteQuery(`SELECT id FROM user WHERE type = 4 AND id IN (${list.map(() => "?").join(",")})`, list).catch(() => []);
    return new Set((rows || []).map((r) => Number(r.id)));
};
const MANAGER_SCOPE_SQL = "(u.type = 4 OR ua.user_id = ?)";

/**
 * Helper to determine the authenticated/logged-in user id
 */
const getLoggedInUserId = (req) => {
    return req.userdata?.id ? parseInt(req.userdata.id) : null;
};

/** Insert or update one day's attendance row (values already computed by calculateAttendanceRowMetrics). */
const upsertAttendanceRow = async (targetUserId, standardizedDate, computed, punchRecords) => {
    const upsertQuery = `
        INSERT INTO user_attendance (
            user_id, attendance_date, punch_in, punch_out, total_hours, status,
            break1_out, break1_in, break1_mins,
            break2_out, break2_in, break2_mins,
            break3_out, break3_in, break3_mins,
            break4_out, break4_in, break4_mins,
            break5_out, break5_in, break5_mins,
            total_break_mins, shift_hours_mins, total_work_mins, actual_work_mins, due_mins,
            punch_records, device_id, source, notes, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())
        ON DUPLICATE KEY UPDATE
            punch_in = VALUES(punch_in),
            punch_out = VALUES(punch_out),
            total_hours = VALUES(total_hours),
            status = VALUES(status),
            break1_out = VALUES(break1_out),
            break1_in = VALUES(break1_in),
            break1_mins = VALUES(break1_mins),
            break2_out = VALUES(break2_out),
            break2_in = VALUES(break2_in),
            break2_mins = VALUES(break2_mins),
            break3_out = VALUES(break3_out),
            break3_in = VALUES(break3_in),
            break3_mins = VALUES(break3_mins),
            break4_out = VALUES(break4_out),
            break4_in = VALUES(break4_in),
            break4_mins = VALUES(break4_mins),
            break5_out = VALUES(break5_out),
            break5_in = VALUES(break5_in),
            break5_mins = VALUES(break5_mins),
            total_break_mins = VALUES(total_break_mins),
            shift_hours_mins = VALUES(shift_hours_mins),
            total_work_mins = VALUES(total_work_mins),
            actual_work_mins = VALUES(actual_work_mins),
            due_mins = VALUES(due_mins),
            punch_records = VALUES(punch_records),
            device_id = VALUES(device_id),
            source = VALUES(source),
            notes = VALUES(notes),
            updated_at = NOW()
    `;

    await excuteQuery(upsertQuery, [
        targetUserId,
        standardizedDate,
        computed.punch_in,
        computed.punch_out,
        computed.total_hours,
        computed.status,
        computed.break1_out,
        computed.break1_in,
        computed.break1_mins,
        computed.break2_out,
        computed.break2_in,
        computed.break2_mins,
        computed.break3_out,
        computed.break3_in,
        computed.break3_mins,
        computed.break4_out,
        computed.break4_in,
        computed.break4_mins,
        computed.break5_out,
        computed.break5_in,
        computed.break5_mins,
        computed.total_break_mins,
        computed.shift_hours_mins,
        computed.total_work_mins,
        computed.actual_work_mins,
        computed.due_mins,
        punchRecords,
        computed.device_id,
        computed.source,
        computed.notes
    ]);
};

/**
 * 1. Get User Attendance History API
 */
const GetUserAttendance = async (req, reply) => {
    try {
        const { user_id, month, year, start_date, end_date, date, attendance_date, status, search } = req.body?.data || req.body || {};
        const loggedInUserType = getLoggedInUserType(req);
        const loggedInUserId = getLoggedInUserId(req);
        await Checkin.ensureCheckinTable();

        // Auto-create and ensure table and columns
        await ensureAttendanceTable();

        let query = `
            SELECT ua.id, ua.user_id, DATE_FORMAT(ua.attendance_date, '%Y-%m-%d') as attendance_date,
                   ua.punch_in, ua.punch_out, ua.total_hours, ua.status, ua.punch_records, ua.device_id, ua.source,
                   ua.break1_out, ua.break1_in, ua.break1_mins,
                   ua.break2_out, ua.break2_in, ua.break2_mins,
                   ua.break3_out, ua.break3_in, ua.break3_mins,
                   ua.break4_out, ua.break4_in, ua.break4_mins,
                   ua.break5_out, ua.break5_in, ua.break5_mins,
                   ua.total_break_mins, ua.shift_hours_mins, ua.total_work_mins, ua.actual_work_mins, ua.due_mins,
                   ua.notes, ua.created_at, ua.updated_at,
                   u.name, u.username, u.email, u.mobile, u.department, u.type as user_type, u.status as user_status,
                   (SELECT COUNT(*) FROM attendance_checkins ci WHERE ci.user_id = ua.user_id AND ci.attendance_date = ua.attendance_date) AS checkins
            FROM user_attendance ua
            LEFT JOIN user u ON u.id = ua.user_id
            WHERE (u.status != 2 OR u.status IS NULL)
        `;
        const params = [];

        // Role-based visibility scoping: Type 4 users can ONLY see their own attendance records
        if (ownOnly(loggedInUserType)) {
            if (loggedInUserId) {
                query += ` AND ua.user_id = ?`;
                params.push(loggedInUserId);
            }
        } else {
            if (isManager(loggedInUserType)) {
                query += ` AND ${MANAGER_SCOPE_SQL}`;
                params.push(loggedInUserId);
            }
            if (user_id && user_id !== 'ALL' && user_id !== '') {
                query += ` AND ua.user_id = ?`;
                params.push(parseInt(user_id));
            }
        }

        const targetDate = date || attendance_date;
        if (targetDate) {
            query += ` AND ua.attendance_date = ?`;
            params.push(targetDate);
        } else if (start_date && end_date) {
            query += ` AND ua.attendance_date BETWEEN ? AND ?`;
            params.push(start_date, end_date);
        } else if (month && year) {
            query += ` AND MONTH(ua.attendance_date) = ? AND YEAR(ua.attendance_date) = ?`;
            params.push(parseInt(month), parseInt(year));
        } else if (year) {
            query += ` AND YEAR(ua.attendance_date) = ?`;
            params.push(parseInt(year));
        }

        if (status && status !== 'ALL') {
            query += ` AND ua.status = ?`;
            params.push(status);
        }

        if (search && search.trim() !== '') {
            query += ` AND (u.name LIKE ? OR u.username LIKE ? OR u.email LIKE ?)`;
            const searchPattern = `%${search.trim()}%`;
            params.push(searchPattern, searchPattern, searchPattern);
        }

        query += ` ORDER BY ua.attendance_date DESC, u.name ASC`;

        const records = await excuteQuery(query, params).catch((err) => {
            console.error("GetUserAttendance excuteQuery error:", err);
            return [];
        });

        return reply.status(200).send({
            error: "False",
            message: "Attendance records loaded successfully",
            data: records || []
        });
    } catch (err) {
        console.error("GetUserAttendance API Error:", err);
        return reply.status(500).send({
            error: "True",
            message: "Failed to load attendance records",
        });
    }
};

/**
 * 2. Save User Attendance (Bulk / Single Day By Day) API
 */
const SaveUserAttendance = async (req, reply) => {
    try {
        const payload = req.body?.data || req.body || {};
        const loggedInUserType = getLoggedInUserType(req);
        const loggedInUserId = getLoggedInUserId(req);
        const { user_id } = payload;
        let records = payload.records;

        // Staff and candidates can't send their own times (a changed computer clock would be trusted).
        // They punch with /punchAttendance, where the server stamps the time.
        if (ownOnly(loggedInUserType) || !loggedInUserType) {
            return reply.status(403).send({
                error: "True",
                message: "Only an Admin or a Manager can enter attendance times. Use Punch In / Punch Out instead.",
            });
        }

        // If single record passed directly
        if (!records && (payload.attendance_date || payload.date)) {
            records = [payload];
        }

        if (!records || !Array.isArray(records) || records.length === 0) {
            return reply.send({
                error: "True",
                message: "Attendance records array or single record is required."
            });
        }

        await ensureAttendanceTable();

        // Managers: recruiters' attendance only (not their own, HR's, other Managers' or Admins')
        if (isManager(loggedInUserType)) {
            const allowed = await recruiterIds(records.map((r) => r?.user_id || user_id));
            const blocked = records.filter((r) => !allowed.has(Number(r?.user_id || user_id)));
            if (blocked.length) {
                return reply.status(403).send({ error: "True", message: "A Manager can edit recruiters' attendance only. Your own day is recorded with Start my day." });
            }
        }

        let savedCount = 0;
        const shiftMap = await loadShifts(
            ownOnly(loggedInUserType) ? [loggedInUserId] : records.map((r) => r?.user_id || user_id)
        );

        for (const item of records) {
            let targetUserId = item.user_id || user_id;
            // Type 4 staff users can strictly only submit/mark their OWN attendance
            if (ownOnly(loggedInUserType) && loggedInUserId) {
                targetUserId = loggedInUserId;
            }
            const attDate = item.attendance_date || item.date;
            if (!targetUserId || !attDate) continue;

            // Format date if passed as DD-MM-YYYY
            let standardizedDate = String(attDate).trim();
            if (/^\d{2}-\d{2}-\d{4}$/.test(standardizedDate)) {
                const [d, m, y] = standardizedDate.split('-');
                standardizedDate = `${y}-${m}-${d}`;
            }

            const computed = calculateAttendanceRowMetrics(item, shiftMap.get(Number(targetUserId)) || null);
            const punchRecords = typeof item.punch_records === 'object' ? JSON.stringify(item.punch_records) : (item.punch_records || '');

            await upsertAttendanceRow(targetUserId, standardizedDate, computed, punchRecords);
            savedCount++;
        }

        return reply.status(200).send({
            error: "False",
            message: `Successfully saved ${savedCount} attendance records to database.`,
            data: { savedCount }
        });
    } catch (err) {
        console.error("SaveUserAttendance API Error:", err);
        return reply.status(500).send({
            error: "True",
            message: "Failed to save attendance records",
        });
    }
};

/**
 * 3. Import Attendance Sheet (Direct from Google Sheets / Excel / TSV / CSV) API
 */
const ImportAttendanceSheet = async (req, reply) => {
    try {
        const loggedInUserType = getLoggedInUserType(req);
        if (isManager(loggedInUserType)) return reply.status(403).send({ error: "True", message: "Only an Admin can import attendance sheets." });
        if (ownOnly(loggedInUserType)) {
            return reply.send({
                error: "True",
                message: "Permission Denied: Staff members cannot import attendance sheets."
            });
        }

        const { raw_text, rows, default_month, default_year } = req.body?.data || req.body || {};

        await ensureAttendanceTable();

        // Fetch all active users from database for fast name/username matching
        const allUsers = await excuteQuery("SELECT id, name, username FROM user WHERE (status != 2 OR status IS NULL)");
        const userMap = new Map();
        allUsers.forEach(u => {
            if (u.name) userMap.set(u.name.trim().toLowerCase(), u.id);
            if (u.username) userMap.set(u.username.trim().toLowerCase(), u.id);
            const firstName = u.name ? u.name.trim().split(' ')[0].toLowerCase() : '';
            if (firstName && !userMap.has(firstName)) {
                userMap.set(firstName, u.id);
            }
        });

        let parsedItems = [];

        if (Array.isArray(rows) && rows.length > 0) {
            parsedItems = rows;
        } else if (raw_text && typeof raw_text === 'string') {
            const lines = raw_text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
            let currentDate = '';

            for (const line of lines) {
                // When copied from Google Sheets, it is tab-separated (\t)
                let cols;
                if (line.includes('\t')) {
                    cols = line.split('\t').map(c => c.trim());
                } else if (line.includes(',')) {
                    cols = line.split(',').map(c => c.trim());
                } else {
                    cols = line.split(/ {2,}/).map(c => c.trim());
                }

                if (cols.length < 2) continue;

                // Skip pure header rows
                if (/^(date|name|employee|log in|login|in - out|in-out)/i.test(cols[0]) || /^(name|employee)/i.test(cols[1])) {
                    continue;
                }

                let colDate = '';
                let colName = '';
                let colLogIn = '';
                let colB1Out = '';
                let colB1In = '';
                let colB2Out = '';
                let colB2In = '';
                let colB3Out = '';
                let colB3In = '';
                let colLogOut = '';

                // Helper to find logout time reliably even if column count varies slightly
                const getLogOut = (cList, offset = 0) => {
                    const idx = 12 + offset;
                    if (cList[idx] && (cList[idx].includes(':') || /^(ab|absent)$/i.test(cList[idx]))) {
                        return cList[idx];
                    }
                    for (let i = Math.min(cList.length - 1, 13 + offset); i >= 5 + offset; i--) {
                        const val = cList[i];
                        if (val && (/^([01]?\d|2[0-3])[:.][0-5]\d/i.test(val) || /^(ab|absent)$/i.test(val))) {
                            return val;
                        }
                    }
                    return cList[idx] || '';
                };

                const dateMatch = cols[0].match(/(\d{2}[-/.]\d{2}[-/.]\d{4}|\d{4}[-/.]\d{2}[-/.]\d{2})/);
                if (dateMatch) {
                    currentDate = dateMatch[0];
                    colDate = currentDate;
                    colName = cols[1];
                    colLogIn = cols[2];
                    colB1Out = cols[3];
                    colB1In = cols[4];
                    colB2Out = cols[6];
                    colB2In = cols[7];
                    colB3Out = cols[9];
                    colB3In = cols[10];
                    colLogOut = getLogOut(cols, 0);
                } else if (currentDate) {
                    colDate = currentDate;
                    colName = cols[0];
                    colLogIn = cols[1];
                    colB1Out = cols[2];
                    colB1In = cols[3];
                    colB2Out = cols[5];
                    colB2In = cols[6];
                    colB3Out = cols[8];
                    colB3In = cols[9];
                    colLogOut = getLogOut(cols, -1);
                } else {
                    continue;
                }

                if (!colName || /^(date|name)$/i.test(colName)) continue;

                const cleanName = colName.toLowerCase();
                let matchedUserId = userMap.get(cleanName) || userMap.get(cleanName.split(' ')[0]);

                // Auto-create user if not found in database!
                if (!matchedUserId) {
                    try {
                        const newUsername = colName.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
                        const insertUserRes = await excuteQuery(
                            `INSERT INTO user (name, username, password, cpassword, email, type, status, department, date_created)
                             VALUES (?, ?, ?, ?, ?, 4, 1, 'Recruiter', NOW())`,
                            [colName, newUsername, await hashPassword('123456'), '', `${newUsername.toLowerCase()}@geniusbridgetech.com`]
                        );
                        matchedUserId = insertUserRes.insertId;
                        userMap.set(cleanName, matchedUserId);
                        userMap.set(cleanName.split(' ')[0], matchedUserId);
                    } catch (userCreateErr) {
                        console.warn("Auto user create notice:", userCreateErr.message);
                    }
                }

                if (matchedUserId) {
                    parsedItems.push({
                        user_id: matchedUserId,
                        name: colName,
                        attendance_date: colDate,
                        punch_in: colLogIn,
                        break1_out: colB1Out,
                        break1_in: colB1In,
                        break2_out: colB2Out,
                        break2_in: colB2In,
                        break3_out: colB3Out,
                        break3_in: colB3In,
                        punch_out: colLogOut,
                        source: 'SHEET_IMPORT'
                    });
                }
            }
        }

        if (parsedItems.length === 0) {
            return reply.send({
                error: "True",
                message: "No recognizable employee rows found to import."
            });
        }

        // Save into user_attendance
        let importedCount = 0;
        const importShifts = new Map(); // user id → assigned shift (or null)
        for (const item of parsedItems) {
            let targetUserId = item.user_id;

            // If user_id wasn't in parsed item, find or auto-create
            if (!targetUserId && item.name) {
                const cleanName = item.name.toLowerCase();
                targetUserId = userMap.get(cleanName) || userMap.get(cleanName.split(' ')[0]);
                if (!targetUserId) {
                    const newUsername = item.name.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
                    const insertRes = await excuteQuery(
                        `INSERT INTO user (name, username, password, cpassword, email, type, status, department, date_created)
                         VALUES (?, ?, ?, ?, ?, 4, 1, 'Recruiter', NOW())`,
                        [item.name, newUsername, await hashPassword('123456'), '', `${newUsername.toLowerCase()}@geniusbridgetech.com`]
                    ).catch(() => null);
                    if (insertRes) {
                        targetUserId = insertRes.insertId;
                        userMap.set(cleanName, targetUserId);
                    }
                }
            }

            if (!targetUserId) continue;

            let standardizedDate = String(item.attendance_date).trim();
            if (/^\d{2}[-/.]\d{2}[-/.]\d{4}$/.test(standardizedDate)) {
                const parts = standardizedDate.split(/[-/.]/);
                standardizedDate = `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
            }

            if (!importShifts.has(Number(targetUserId))) {
                const m = await loadShifts([targetUserId]);
                importShifts.set(Number(targetUserId), m.get(Number(targetUserId)) || null);
            }
            const computed = calculateAttendanceRowMetrics(item, importShifts.get(Number(targetUserId)));
            const upsertQuery = `
                INSERT INTO user_attendance (
                    user_id, attendance_date, punch_in, punch_out, total_hours, status,
                    break1_out, break1_in, break1_mins,
                    break2_out, break2_in, break2_mins,
                    break3_out, break3_in, break3_mins,
                    total_break_mins, shift_hours_mins, total_work_mins, actual_work_mins, due_mins,
                    punch_records, device_id, source, notes, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())
                ON DUPLICATE KEY UPDATE
                    punch_in = VALUES(punch_in),
                    punch_out = VALUES(punch_out),
                    total_hours = VALUES(total_hours),
                    status = VALUES(status),
                    break1_out = VALUES(break1_out),
                    break1_in = VALUES(break1_in),
                    break1_mins = VALUES(break1_mins),
                    break2_out = VALUES(break2_out),
                    break2_in = VALUES(break2_in),
                    break2_mins = VALUES(break2_mins),
                    break3_out = VALUES(break3_out),
                    break3_in = VALUES(break3_in),
                    break3_mins = VALUES(break3_mins),
                    total_break_mins = VALUES(total_break_mins),
                    shift_hours_mins = VALUES(shift_hours_mins),
                    total_work_mins = VALUES(total_work_mins),
                    actual_work_mins = VALUES(actual_work_mins),
                    due_mins = VALUES(due_mins),
                    source = VALUES(source),
                    notes = VALUES(notes),
                    updated_at = NOW()
            `;

            await excuteQuery(upsertQuery, [
                targetUserId,
                standardizedDate,
                computed.punch_in,
                computed.punch_out,
                computed.total_hours,
                computed.status,
                computed.break1_out,
                computed.break1_in,
                computed.break1_mins,
                computed.break2_out,
                computed.break2_in,
                computed.break2_mins,
                computed.break3_out,
                computed.break3_in,
                computed.break3_mins,
                computed.total_break_mins,
                computed.shift_hours_mins,
                computed.total_work_mins,
                computed.actual_work_mins,
                computed.due_mins,
                JSON.stringify({ raw: item }),
                'GOOGLE_SHEET_IMPORT',
                'SHEET_IMPORT',
                computed.notes
            ]);
            importedCount++;
        }

        return reply.status(200).send({
            error: "False",
            message: `Successfully imported ${importedCount} attendance rows from Google Sheet.`,
            data: { importedCount, records: parsedItems }
        });
    } catch (err) {
        console.error("ImportAttendanceSheet API Error:", err);
        return reply.status(500).send({
            error: "True",
            message: "Failed to import attendance sheet",
        });
    }
};

/**
 * 4. Delete Attendance Record API
 */
const DeleteAttendanceRecord = async (req, reply) => {
    try {
        const loggedInUserType = getLoggedInUserType(req);
        if (ownOnly(loggedInUserType)) {
            return reply.send({
                error: "True",
                message: "Permission Denied: Staff members cannot delete attendance records."
            });
        }

        const { id, user_id, attendance_date } = req.body?.data || req.body || {};

        if (!id && (!user_id || !attendance_date)) {
            return reply.send({
                error: "True",
                message: "Record ID or (user_id and attendance_date) is required."
            });
        }

        if (isManager(loggedInUserType)) {
            const owner = id
                ? (await excuteQuery("SELECT user_id FROM user_attendance WHERE id = ?", [id]))?.[0]?.user_id
                : user_id;
            if (!(await recruiterIds([owner])).has(Number(owner))) {
                return reply.status(403).send({ error: "True", message: "A Manager can delete recruiters' attendance only." });
            }
        }

        if (id) {
            await excuteQuery("DELETE FROM user_attendance WHERE id = ?", [id]);
        } else {
            await excuteQuery("DELETE FROM user_attendance WHERE user_id = ? AND attendance_date = ?", [user_id, attendance_date]);
        }

        return reply.status(200).send({
            error: "False",
            message: "Attendance record deleted successfully."
        });
    } catch (err) {
        console.error("DeleteAttendanceRecord API Error:", err);
        return reply.status(500).send({
            error: "True",
            message: "Failed to delete attendance record",
        });
    }
};

/**
 * 5. Parse Punch Machine PDF / Raw Text Attendance Report API
 */
const ParsePunchPdf = async (req, reply) => {
    try {
        const loggedInUserType = getLoggedInUserType(req);
        if (isManager(loggedInUserType)) return reply.status(403).send({ error: "True", message: "Only an Admin can import punch machine files." });
        if (ownOnly(loggedInUserType)) {
            return reply.send({
                error: "True",
                message: "Permission Denied: Staff members cannot import biometric punch reports."
            });
        }

        const { pdf_base64, raw_text, user_id, target_month, target_year } = req.body?.data || req.body || {};

        let textContent = raw_text || '';

        if (pdf_base64) {
            try {
                const pdfParse = require("pdf-parse");
                const cleanBase64 = pdf_base64.replace(/^data:application\/pdf;base64,/, '');
                const buffer = Buffer.from(cleanBase64, 'base64');
                const parsed = await pdfParse(buffer);
                textContent += '\n' + (parsed.text || '');
            } catch (pdfErr) {
                console.warn("PDF parse error:", pdfErr);
            }
        }

        if (!textContent.trim()) {
            return reply.send({
                error: "True",
                message: "No readable attendance text or PDF data found."
            });
        }

        const lines = textContent.split(/\r?\n/);
        const parsedRows = [];
        const seenDates = new Set();

        for (const line of lines) {
            const cleanLine = line.trim();
            if (!cleanLine) continue;

            const dateMatch = cleanLine.match(/(\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[-/.]\d{1,2}[-/.]\d{4})/);
            if (!dateMatch) continue;

            const rawDateStr = dateMatch[0];
            let formattedDate = '';

            if (rawDateStr.includes('-') && rawDateStr.split('-')[0].length === 4) {
                formattedDate = rawDateStr;
            } else {
                const separator = rawDateStr.includes('/') ? '/' : rawDateStr.includes('-') ? '-' : '.';
                const parts = rawDateStr.split(separator);
                if (parts.length === 3) {
                    if (parts[2].length === 4) {
                        formattedDate = `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
                    } else if (parts[0].length === 4) {
                        formattedDate = `${parts[0]}-${parts[1].padStart(2, '0')}-${parts[2].padStart(2, '0')}`;
                    }
                }
            }

            if (!formattedDate || seenDates.has(formattedDate)) continue;

            const timeMatches = cleanLine.match(/\b([01]?\d|2[0-3]):[0-5]\d(?::[0-5]\d)?(?:\s*[AaPp][Mm])?\b/g) || [];

            let punchIn = null;
            let punchOut = null;
            let totalHours = '08:00';
            let status = 'Present';

            if (timeMatches.length >= 2) {
                punchIn = timeMatches[0];
                punchOut = timeMatches[timeMatches.length - 1];

                try {
                    const [h1, m1] = punchIn.split(':').map(Number);
                    const [h2, m2] = punchOut.split(':').map(Number);
                    let diffMins = (h2 * 60 + m2) - (h1 * 60 + m1);
                    if (diffMins < 0) diffMins += 24 * 60;
                    const hours = Math.floor(diffMins / 60);
                    const mins = diffMins % 60;
                    totalHours = `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;

                    if (diffMins >= 480) {
                        status = 'Present';
                    } else if (diffMins >= 240) {
                        status = 'Half Day';
                    } else if (diffMins > 0) {
                        status = 'Late';
                    } else {
                        status = 'Absent';
                    }
                } catch (e) { }
            } else if (timeMatches.length === 1) {
                punchIn = timeMatches[0];
                punchOut = '--:--';
                totalHours = '04:00';
                status = 'Half Day';
            } else {
                if (/absent|leave|ab\b/i.test(cleanLine)) {
                    status = 'Absent';
                    totalHours = '00:00';
                } else if (/holiday|wo|weekoff/i.test(cleanLine)) {
                    status = 'Holiday';
                    totalHours = '00:00';
                } else {
                    punchIn = '09:00';
                    punchOut = '18:00';
                    totalHours = '09:00';
                    status = 'Present';
                }
            }

            seenDates.add(formattedDate);
            parsedRows.push({
                attendance_date: formattedDate,
                punch_in: punchIn || '09:00',
                punch_out: punchOut || '18:00',
                total_hours: totalHours,
                status: status,
                source: 'PDF_IMPORT',
                raw_line: cleanLine
            });
        }

        parsedRows.sort((a, b) => a.attendance_date.localeCompare(b.attendance_date));

        return reply.status(200).send({
            error: "False",
            message: `Parsed ${parsedRows.length} attendance records from punch report.`,
            data: {
                total_records: parsedRows.length,
                records: parsedRows
            }
        });
    } catch (err) {
        console.error("ParsePunchPdf API Error:", err);
        return reply.status(500).send({
            error: "True",
            message: "Failed to parse punch machine report",
        });
    }
};

/**
 * 6. Bulk Recalculate Attendance Formulas API
 */
const RecalculateAttendance = async (req, reply) => {
    try {
        const loggedInUserType = getLoggedInUserType(req);
        if (ownOnly(loggedInUserType)) {
            return reply.send({
                error: "True",
                message: "Permission Denied: Staff members cannot recalculate attendance."
            });
        }

        const { user_id, month, year, date } = req.body?.data || req.body || {};
        await ensureAttendanceTable();

        let whereClauses = ["1=1"];
        let params = [];

        if (isManager(loggedInUserType)) whereClauses.push("user_id IN (SELECT id FROM user WHERE type = 4)");
        if (user_id && user_id !== 'ALL') {
            whereClauses.push("user_id = ?");
            params.push(user_id);
        }
        if (date) {
            whereClauses.push("attendance_date = ?");
            params.push(date);
        } else {
            if (month) {
                whereClauses.push("MONTH(attendance_date) = ?");
                params.push(month);
            }
            if (year) {
                whereClauses.push("YEAR(attendance_date) = ?");
                params.push(year);
            }
        }

        const query = `SELECT * FROM user_attendance WHERE ${whereClauses.join(" AND ")}`;
        const rows = await excuteQuery(query, params);

        let updatedCount = 0;
        const shiftMap = await loadShifts(rows.map((r) => r.user_id));
        for (const r of rows) {
            const computed = calculateAttendanceRowMetrics(r, shiftMap.get(Number(r.user_id)) || null);
            await excuteQuery(
                `UPDATE user_attendance SET
                    break1_mins = ?,
                    break2_mins = ?,
                    break3_mins = ?,
                    break4_mins = ?,
                    break5_mins = ?,
                    total_break_mins = ?,
                    shift_hours_mins = ?,
                    total_work_mins = ?,
                    actual_work_mins = ?,
                    due_mins = ?,
                    total_hours = ?,
                    status = ?,
                    updated_at = NOW()
                 WHERE id = ?`,
                [
                    computed.break1_mins,
                    computed.break2_mins,
                    computed.break3_mins,
                    computed.break4_mins,
                    computed.break5_mins,
                    computed.total_break_mins,
                    computed.shift_hours_mins,
                    computed.total_work_mins,
                    computed.actual_work_mins,
                    computed.due_mins,
                    computed.total_hours,
                    computed.status,
                    r.id
                ]
            );
            updatedCount++;
        }

        return reply.status(200).send({
            error: "False",
            message: `Successfully recalculated metrics for ${updatedCount} attendance records.`,
            data: { updatedCount }
        });
    } catch (err) {
        console.error("RecalculateAttendance API Error:", err);
        return reply.status(500).send({
            error: "True",
            message: "Failed to recalculate attendance",
        });
    }
};

/**
 * 7. Get Attendance Stats API
 */
const GetAttendanceStats = async (req, reply) => {
    try {
        const { date, month, year, user_id } = req.body?.data || req.body || {};
        const loggedInUserType = getLoggedInUserType(req);
        const loggedInUserId = getLoggedInUserId(req);
        await ensureAttendanceTable();

        const activeUsers = await excuteQuery("SELECT COUNT(*) as total FROM user WHERE (status != 2 OR status IS NULL)");
        let totalEmployees = activeUsers[0]?.total || 0;

        let whereClauses = ["1=1"];
        let params = [];

        if (ownOnly(loggedInUserType) && loggedInUserId) {
            whereClauses.push("user_id = ?");
            params.push(loggedInUserId);
            totalEmployees = 1;
        } else {
            if (isManager(loggedInUserType)) {
                whereClauses.push("(user_id = ? OR user_id IN (SELECT id FROM user WHERE type = 4))");
                params.push(loggedInUserId);
                const [n] = await excuteQuery("SELECT COUNT(*) AS total FROM user WHERE type = 4 AND (status != 2 OR status IS NULL)");
                totalEmployees = (Number(n?.total) || 0) + 1;
            }
            if (user_id && user_id !== 'ALL') {
                whereClauses.push("user_id = ?");
                params.push(user_id);
            }
        }
        if (date) {
            whereClauses.push("attendance_date = ?");
            params.push(date);
        } else {
            if (month) {
                whereClauses.push("MONTH(attendance_date) = ?");
                params.push(month);
            }
            if (year) {
                whereClauses.push("YEAR(attendance_date) = ?");
                params.push(year);
            }
        }

        const records = await excuteQuery(
            `SELECT status, punch_in, punch_out, actual_work_mins, due_mins, total_hours
             FROM user_attendance WHERE ${whereClauses.join(" AND ")}`,
            params
        );

        let presentCount = 0;
        let lateCount = 0;
        let halfDayCount = 0;
        let absentCount = 0;
        let onLeaveCount = 0;
        let holidayCount = 0;
        let totalMinutes = 0;

        records.forEach(r => {
            if (r.status === 'Present') presentCount++;
            else if (r.status === 'Late') lateCount++;
            else if (r.status === 'Half Day') halfDayCount++;
            else if (r.status === 'On Leave') onLeaveCount++;
            else if (r.status === 'Holiday') holidayCount++;
            else absentCount++;

            totalMinutes += parseFloat(r.actual_work_mins || 0);
        });

        const activeCount = date ? totalEmployees : records.length;
        const attendedCount = presentCount + lateCount + halfDayCount;
        const attendanceRate = activeCount > 0 ? Math.round((attendedCount / activeCount) * 100) : 0;
        const hours = Math.floor(totalMinutes / 60);
        const mins = Math.round(totalMinutes % 60);
        const totalLoggedHours = `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;

        return reply.status(200).send({
            error: "False",
            data: {
                totalEmployees,
                totalRecords: records.length,
                presentCount,
                lateCount,
                halfDayCount,
                absentCount,
                onLeaveCount,
                holidayCount,
                attendanceRate,
                totalMinutes,
                totalLoggedHours
            }
        });
    } catch (err) {
        console.error("GetAttendanceStats API Error:", err);
        return reply.status(500).send({
            error: "True",
            message: "Failed to get attendance statistics",
        });
    }
};

// ---------------------------------------------------------------------------------------------
// Punching with the SERVER's clock. The app only says what to record (punch in, break out, …);
// the time comes from here, so changing the computer/phone clock has no effect.
// ---------------------------------------------------------------------------------------------
const CompanyTime = require("../../../Utils/CompanyTime");

/** Server "now": HH:MM and the attendance date, both in the company time zone the Admin picked. */
const serverClock = async () => {
    const now = new Date();
    const tz = await CompanyTime.companyTz();
    const p = CompanyTime.partsIn(tz, now);
    const pad = (n) => String(n).padStart(2, "0");
    return { now, tz, hhmm: `${pad(p.hour)}:${pad(p.minute)}`, hhmmss: `${pad(p.hour)}:${pad(p.minute)}:${pad(p.second)}`, date: CompanyTime.ymdIn(tz, now) };
};

const PUNCH_ACTIONS = ["punch_in", "punch_out"];
for (let n = 1; n <= 5; n++) PUNCH_ACTIONS.push(`break${n}_out`, `break${n}_in`);
const isSet = (v) => v !== null && v !== undefined && String(v).trim() !== "" && String(v).trim() !== "--:--";

/** Why this punch isn't allowed right now, or null when it is. Punches go in order and are never overwritten. */
const punchBlockedReason = (rec, action) => {
    const r = rec || {};
    if (action === "punch_in") return isSet(r.punch_in) ? "You have already punched in today." : null;
    if (!isSet(r.punch_in)) return "Punch in first.";
    if (isSet(r.punch_out)) return "You have already punched out today.";
    const openBreak = [1, 2, 3, 4, 5].find((n) => isSet(r[`break${n}_out`]) && !isSet(r[`break${n}_in`]));
    if (action === "punch_out") return openBreak ? "End your break before punching out." : null;
    const n = Number(action.match(/^break(\d)_/)[1]);
    if (action.endsWith("_out")) {
        if (openBreak) return "End your current break first.";
        if (isSet(r[`break${n}_out`])) return "This break has already started.";
        for (let k = 1; k < n; k++) if (!isSet(r[`break${k}_out`])) return "Take your breaks in order.";
        return null;
    }
    if (!isSet(r[`break${n}_out`])) return "This break hasn't started.";
    if (isSet(r[`break${n}_in`])) return "This break has already ended.";
    return null;
};

const toMinsOfDay = (v) => {
    const m = String(v || "").match(/^(\d{1,2}):(\d{2})/);
    return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};
const spanMins = (a, b) => (a == null || b == null ? 0 : ((b - a) % 1440 + 1440) % 1440);
const fmtMins = (m) => (m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`);

/**
 * The day a punch belongs to: the day the person's shift STARTED. A night shift (e.g. 7:30 PM – 4:30 AM) stays one
 * day after midnight, until halfway between the shift's end and its next start (8:00 AM … here noon-ish). A day shift
 * that runs past midnight (still punched in, not out) also stays on the day it started, until noon.
 */
const attendanceDay = async (userId, clock) => {
    const shift = (await loadShifts([userId])).get(Number(userId)) || DEFAULT_SHIFT;
    const start = toMinsOfDay(shift?.start_time);
    const end = toMinsOfDay(shift?.end_time);
    const nowM = toMinsOfDay(clock.hhmm);
    const yesterday = CompanyTime.ymdIn(clock.tz, new Date(clock.now.getTime() - 24 * 3600 * 1000));
    if (start != null && end != null && end < start) {
        const cutoff = end + Math.floor((start - end) / 2);
        return nowM < cutoff ? yesterday : clock.date;
    }
    if (nowM < 12 * 60) {
        const [y] = await excuteQuery("SELECT punch_in, punch_out FROM user_attendance WHERE user_id = ? AND attendance_date = ? LIMIT 1", [userId, yesterday]).catch(() => []);
        if (y && isSet(y.punch_in) && !isSet(y.punch_out)) return yesterday;
    }
    return clock.date;
};

/** Minutes of work still needed today: target − (time since punch-in − breaks). */
const pendingWorkMins = (rec, nowHHMM, targetMins) => {
    const now = toMinsOfDay(nowHHMM);
    const tIn = toMinsOfDay(rec && rec.punch_in);
    if (tIn == null || !targetMins) return 0;
    let breaks = 0;
    for (let n = 1; n <= 5; n++) {
        const o = toMinsOfDay(rec[`break${n}_out`]);
        if (o == null) continue;
        const i = toMinsOfDay(rec[`break${n}_in`]);
        breaks += spanMins(o, i == null ? now : i);
    }
    const worked = Math.max(0, spanMins(tIn, now) - breaks);
    return Math.max(0, Math.ceil(targetMins - worked));
};

/** POST /punchAttendance  { action: "punch_in" | "break1_out" | "break1_in" | … | "punch_out" } — for the signed-in user only. */
const PunchAttendance = async (req, reply) => {
    try {
        const userId = getLoggedInUserId(req);
        if (!userId) return reply.status(401).send({ error: "True", message: "Please sign in again." });
        const punchBody = req.body?.data || req.body || {};
        const { action } = punchBody;
        if (!PUNCH_ACTIONS.includes(action)) return reply.status(400).send({ error: "True", message: "Unknown punch action." });
        // "Start my day" in the phone app needs a live photo and the phone's location (recruiters, Sales, HR, Managers)
        let checkin = null;
        if (Checkin.needsCheckin(getLoggedInUserType(req), action, punchBody.platform)) {
            checkin = Checkin.readCheckin(punchBody);
            if (checkin.error) return reply.status(400).send({ error: "True", message: checkin.error, data: { need_checkin: true } });
        }

        await ensureAttendanceTable();
        const clock = await serverClock();
        clock.date = await attendanceDay(userId, clock); // a night shift keeps the day it started on
        const rows = await excuteQuery("SELECT * FROM user_attendance WHERE user_id = ? AND attendance_date = ? LIMIT 1", [userId, clock.date]);
        const rec = rows && rows[0] ? rows[0] : null;

        const blocked = punchBlockedReason(rec, action);
        if (blocked) return reply.status(409).send({ error: "True", message: blocked });

        const shiftMap = await loadShifts([userId]);
        const item = {
            ...(rec || {}),
            user_id: userId,
            attendance_date: clock.date,
            status: rec?.status && rec.status !== "Absent" ? rec.status : "Present",
            source: "PUNCH_SERVER_TIME",
            device_id: rec?.device_id || "PORTAL_WIDGET",
            [action]: clock.hhmm,
        };
        const computed = calculateAttendanceRowMetrics(item, shiftMap.get(Number(userId)) || null);

        // End Day only once the day's minimum work (shift length minus planned breaks) is done
        if (action === "punch_out") {
            const pending = pendingWorkMins(rec, clock.hhmm, Number(computed.shift_hours_mins) || 0);
            if (pending > 0) {
                return reply.status(409).send({
                    error: "True",
                    message: `Your ${fmtMins(pending)} of work is still pending. Complete it before ending your day.`,
                    data: { pending_mins: pending, target_mins: Number(computed.shift_hours_mins) || 0 },
                });
            }
        }

        const punchRecords = rec && rec.punch_records
            ? (typeof rec.punch_records === "object" ? JSON.stringify(rec.punch_records) : rec.punch_records)
            : "";
        await upsertAttendanceRow(userId, clock.date, computed, punchRecords);
        if (checkin) await Checkin.saveCheckin(userId, clock.date, action, clock.hhmm, checkin);

        // live sync: a "start day" punch lights up the 3D Workspace board for everyone watching, with no refresh
        if (action === "punch_in" && global.io) {
            try {
                let who = req.userdata?.name || req.userdata?.username || null;
                if (!who) { const [u] = await excuteQuery("SELECT name, username FROM user WHERE id = ? LIMIT 1", [userId]).catch(() => []); who = u?.name || u?.username || null; }
                global.io.emit('attendance_live', { userId, name: who, status: computed.status || 'Present' });
            } catch (e) { /* non-fatal */ }
        }

        // my other devices (desktop and phone) refresh their "My day" at once
        try { global.io?.to(`user_id_${userId}`).emit("attendance_updated", { user_id: userId, date: clock.date, action }); } catch { /* live update is optional */ }

        const saved = await excuteQuery("SELECT * FROM user_attendance WHERE user_id = ? AND attendance_date = ? LIMIT 1", [userId, clock.date]);
        return reply.status(200).send({
            error: "False",
            message: "Punch saved",
            data: { action, time: clock.hhmm, date: clock.date, server_time: clock.now.toISOString(), record: saved && saved[0] ? saved[0] : null },
        });
    } catch (err) {
        console.error("PunchAttendance API Error:", err);
        return reply.status(500).send({ error: "True", message: "Could not save the punch. Please try again." });
    }
};

/** POST /getServerTime — the app shows this clock instead of the device's. */
const GetServerTime = async (req, reply) => {
    const clock = await serverClock();
    // date: the signed-in person's attendance day (a night shift keeps the day it started on)
    let day = clock.date;
    try { if (req.userdata?.id) day = await attendanceDay(req.userdata.id, clock); } catch { /* calendar day */ }
    return reply.status(200).send({ error: "False", data: { now: clock.now.toISOString(), time: clock.hhmmss, date: day, calendar_date: clock.date, time_zone: clock.tz } });
};

module.exports = {
    // used by EarlyEnd.js
    _day: { serverClock, attendanceDay, pendingWorkMins, loadShifts, upsertAttendanceRow, isSet, fmtMins, calculateAttendanceRowMetrics, ensureAttendanceTable },
    PunchAttendance,
    GetServerTime,
    GetUserAttendance,
    SaveUserAttendance,
    ImportAttendanceSheet,
    DeleteAttendanceRecord,
    ParsePunchPdf,
    RecalculateAttendance,
    GetAttendanceStats
};
