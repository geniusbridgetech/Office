const { excuteQuery } = require("../../../Database/db");
const once = require("../../../Utils/once");

/**
 * Helper to ensure `user_attendance` table and its columns exist
 */
const ensureAttendanceTableRaw = async () => {
    try {
        await excuteQuery(`
            CREATE TABLE IF NOT EXISTS user_attendance (
                id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
                user_id INT NOT NULL,
                attendance_date DATE NOT NULL,
                punch_in VARCHAR(20) NULL,
                punch_out VARCHAR(20) NULL,
                total_hours VARCHAR(20) DEFAULT '00:00',
                status VARCHAR(50) DEFAULT 'Present',
                punch_records TEXT NULL,
                device_id VARCHAR(100) DEFAULT 'PUNCH_MACHINE',
                source VARCHAR(100) DEFAULT 'MANUAL',
                break1_out VARCHAR(20) NULL,
                break1_in VARCHAR(20) NULL,
                break1_mins DECIMAL(6,2) DEFAULT 0,
                break2_out VARCHAR(20) NULL,
                break2_in VARCHAR(20) NULL,
                break2_mins DECIMAL(6,2) DEFAULT 0,
                break3_out VARCHAR(20) NULL,
                break3_in VARCHAR(20) NULL,
                break3_mins DECIMAL(6,2) DEFAULT 0,
                total_break_mins DECIMAL(6,2) DEFAULT 0,
                shift_hours_mins DECIMAL(6,2) DEFAULT 465,
                total_work_mins DECIMAL(6,2) DEFAULT 540,
                actual_work_mins DECIMAL(6,2) DEFAULT 0,
                due_mins DECIMAL(6,2) DEFAULT 0,
                notes TEXT NULL,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                UNIQUE KEY uk_user_date (user_id, attendance_date),
                INDEX idx_att_date (attendance_date),
                INDEX idx_user_att (user_id)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        `).catch(() => { });

        const alterCols = [
            "ADD COLUMN IF NOT EXISTS break1_out VARCHAR(20) NULL",
            "ADD COLUMN IF NOT EXISTS break1_in VARCHAR(20) NULL",
            "ADD COLUMN IF NOT EXISTS break1_mins DECIMAL(6,2) DEFAULT 0",
            "ADD COLUMN IF NOT EXISTS break2_out VARCHAR(20) NULL",
            "ADD COLUMN IF NOT EXISTS break2_in VARCHAR(20) NULL",
            "ADD COLUMN IF NOT EXISTS break2_mins DECIMAL(6,2) DEFAULT 0",
            "ADD COLUMN IF NOT EXISTS break3_out VARCHAR(20) NULL",
            "ADD COLUMN IF NOT EXISTS break3_in VARCHAR(20) NULL",
            "ADD COLUMN IF NOT EXISTS break3_mins DECIMAL(6,2) DEFAULT 0",
            // Shifts can plan up to 5 breaks
            "ADD COLUMN IF NOT EXISTS break4_out VARCHAR(20) NULL",
            "ADD COLUMN IF NOT EXISTS break4_in VARCHAR(20) NULL",
            "ADD COLUMN IF NOT EXISTS break4_mins DECIMAL(6,2) DEFAULT 0",
            "ADD COLUMN IF NOT EXISTS break5_out VARCHAR(20) NULL",
            "ADD COLUMN IF NOT EXISTS break5_in VARCHAR(20) NULL",
            "ADD COLUMN IF NOT EXISTS break5_mins DECIMAL(6,2) DEFAULT 0",
            "ADD COLUMN IF NOT EXISTS total_break_mins DECIMAL(6,2) DEFAULT 0",
            "ADD COLUMN IF NOT EXISTS shift_hours_mins DECIMAL(6,2) DEFAULT 465",
            "ADD COLUMN IF NOT EXISTS total_work_mins DECIMAL(6,2) DEFAULT 540",
            "ADD COLUMN IF NOT EXISTS actual_work_mins DECIMAL(6,2) DEFAULT 0",
            "ADD COLUMN IF NOT EXISTS due_mins DECIMAL(6,2) DEFAULT 0",
            "ADD COLUMN IF NOT EXISTS notes TEXT NULL"
        ];

        for (const col of alterCols) {
            await excuteQuery(`ALTER TABLE user_attendance ${col}`).catch(async () => {
                const simpleCol = col.replace("IF NOT EXISTS ", "");
                await excuteQuery(`ALTER TABLE user_attendance ${simpleCol}`).catch(() => { });
            });
        }
    } catch (e) {
        console.warn("user_attendance table notice:", e.message);
    }
};
const ensureAttendanceTable = once(ensureAttendanceTableRaw); // runs once per server start, not on every request

/**
 * Universal Time Parser: converts 12h/24h or decimal (e.g. 8.59, 08:58, 01:00, 13:00, 04:30) to minutes and HH:MM
 */
const parseTimeStrToMins = (timeStr, isAfternoonHint = false) => {
    if (!timeStr) return null;
    const str = String(timeStr).trim();
    if (!str || str === '--:--' || str === '-' || /^(ab|absent|halfday|half day|na|null)$/i.test(str)) {
        return null;
    }

    let raw = str;
    let isPM = false;
    let isAM = false;

    if (/\bpm\b/i.test(raw)) {
        isPM = true;
        raw = raw.replace(/\bpm\b/i, '').trim();
    } else if (/\bam\b/i.test(raw)) {
        isAM = true;
        raw = raw.replace(/\bam\b/i, '').trim();
    }

    // Replace dot format: 8.59 -> 8:59
    if (raw.includes('.') && !raw.includes(':')) {
        raw = raw.replace('.', ':');
    }

    const parts = raw.split(':');
    if (parts.length < 2) return null;

    let h = parseInt(parts[0], 10);
    let m = parseInt(parts[1], 10);
    if (isNaN(h) || isNaN(m)) return null;

    if (isPM && h < 12) h += 12;
    if (isAM && h === 12) h = 0;

    // Afternoon hint: for breaks 2, 3, or logout times between 1:00 and 7:59 without explicit AM/PM
    if (!isAM && !isPM && isAfternoonHint && h >= 1 && h <= 7) {
        h += 12;
    }

    const totalMins = h * 60 + m;
    const formatted = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    return { minutes: totalMins, formatted, hours: h, mins: m };
};

/**
 * Helper to compute difference in minutes between two time strings
 */
const diffTimeMins = (timeStartStr, timeEndStr, isStartAfternoon = false, isEndAfternoon = false) => {
    const t1 = parseTimeStrToMins(timeStartStr, isStartAfternoon);
    const t2 = parseTimeStrToMins(timeEndStr, isEndAfternoon);
    if (!t1 || !t2) return 0;
    let diff = t2.minutes - t1.minutes;
    if (diff < 0) diff += 24 * 60;
    return diff;
};

/**
 * Standardize and calculate complete row metrics (breaks, gross time, net time, due time, status)
 */
/**
 * Is a start time late? The office runs a night shift from 18:30 with 5 minutes' grace,
 * and morning starts are treated as a day shift from 09:00 with 15 minutes' grace.
 *   06:00 – 11:59  day shift:   late after 09:15
 *   12:00 – 18:35  on time (an early arrival for the night shift is not late)
 *   18:36 – 05:59  night shift: late (includes starts after midnight)
 */
const isLateStart = (tIn, shift = null) => {
    if (!tIn) return false;
    // With an assigned shift: late when more than `grace_mins` after its start. Arriving early
    // (up to 12 hours before, wrapping past midnight) is not late.
    const sStart = shift ? parseTimeStrToMins(shift.start_time) : null;
    if (sStart) {
        const after = (tIn.minutes - sStart.minutes + 1440) % 1440;
        return after > (Number(shift.grace_mins) || 0) && after < 12 * 60;
    }
    const m = tIn.minutes;
    if (m >= 6 * 60 && m < 12 * 60) return m > 9 * 60 + 15;
    if (m >= 12 * 60 && m <= 18 * 60 + 35) return false;
    return true;
};

/**
 * `shift` (optional) is the user's assigned shift ({ start_time, end_time, grace_mins, breaks }).
 * When given, it sets the targets and the late rule; otherwise the default night shift applies.
 */
const calculateAttendanceRowMetrics = (item, shift = null) => {
    const rawIn = item.punch_in || item.in_time || item.login || item.log_in;
    const rawOut = item.punch_out || item.out_time || item.logout || item.log_out;
    const rawB1Out = item.break1_out || item['1st_break_out'] || item['1st break out'];
    const rawB1In = item.break1_in || item['1st_break_in'] || item['1st break in'];
    const rawB2Out = item.break2_out || item['2nd_break_out'] || item['2nd break out'];
    const rawB2In = item.break2_in || item['2nd_break_in'] || item['2nd break in'];
    const rawB3Out = item.break3_out || item['3rd_break_out'] || item['3rd break out'];
    const rawB3In = item.break3_in || item['3rd_break_in'] || item['3rd Break in'] || item['3rd break in'];
    const rawB4Out = item.break4_out || item['4th_break_out'];
    const rawB4In = item.break4_in || item['4th_break_in'];
    const rawB5Out = item.break5_out || item['5th_break_out'];
    const rawB5In = item.break5_in || item['5th_break_in'];

    const isAb = /^(ab|absent)$/i.test(String(rawIn).trim()) ||
                 /^(ab|absent)$/i.test(String(item.status).trim()) ||
                 /^(ab|absent)$/i.test(String(rawOut).trim());

    const isHalfDay = /^(halfday|half day)$/i.test(String(rawB1Out).trim()) ||
                      /^(halfday|half day)$/i.test(String(rawB2Out).trim()) ||
                      /^(halfday|half day)$/i.test(String(rawB3Out).trim()) ||
                      /^(halfday|half day)$/i.test(String(item.status).trim());

    if (isAb) {
        return {
            punch_in: null,
            punch_out: null,
            break1_out: null,
            break1_in: null,
            break1_mins: 0,
            break2_out: null,
            break2_in: null,
            break2_mins: 0,
            break3_out: null,
            break3_in: null,
            break3_mins: 0,
            break4_out: null,
            break4_in: null,
            break4_mins: 0,
            break5_out: null,
            break5_in: null,
            break5_mins: 0,
            total_break_mins: 0,
            total_hours: '00:00',
            shift_hours_mins: 0,
            total_work_mins: 0,
            actual_work_mins: 0,
            due_mins: 0,
            status: 'Absent',
            device_id: item.device_id || 'PUNCH_MACHINE',
            source: item.source || 'MANUAL',
            notes: item.notes || 'Absent'
        };
    }

    const tIn = parseTimeStrToMins(rawIn, false);
    // A day that starts at noon or later is a night shift: a later time such as 3:30 is 3:30 AM,
    // not 3:30 PM. Only day shifts read 1:00 – 7:59 (no AM/PM) as afternoon.
    const pm = !(tIn && tIn.minutes >= 12 * 60);
    // Repairs night-shift records saved before this fix, where 03:30 was stored as 15:30:
    // on a night shift a time from 13:00 to 19:59 that is earlier than the start is really AM.
    const night = (t) => {
        if (pm || !t || t.minutes < 13 * 60 || t.minutes >= 20 * 60 || t.minutes >= tIn.minutes) return t;
        const h = t.hours - 12;
        return { minutes: t.minutes - 720, formatted: `${String(h).padStart(2, '0')}:${String(t.mins).padStart(2, '0')}`, hours: h, mins: t.mins };
    };
    const tOut = night(parseTimeStrToMins(rawOut, pm));
    const tB1Out = parseTimeStrToMins(rawB1Out, false);
    const tB1In = parseTimeStrToMins(rawB1In, false);
    const tB2Out = night(parseTimeStrToMins(rawB2Out, pm));
    const tB2In = night(parseTimeStrToMins(rawB2In, pm));
    const tB3Out = night(parseTimeStrToMins(rawB3Out, pm));
    const tB3In = night(parseTimeStrToMins(rawB3In, pm));
    const tB4Out = night(parseTimeStrToMins(rawB4Out, pm));
    const tB4In = night(parseTimeStrToMins(rawB4In, pm));
    const tB5Out = night(parseTimeStrToMins(rawB5Out, pm));
    const tB5In = night(parseTimeStrToMins(rawB5In, pm));

    const gap = (a, b) => (a && b ? (b.minutes - a.minutes + 1440) % 1440 : 0);
    const b1Mins = gap(tB1Out, tB1In);
    const b2Mins = gap(tB2Out, tB2In);
    const b3Mins = gap(tB3Out, tB3In);
    const b4Mins = gap(tB4Out, tB4In);
    const b5Mins = gap(tB5Out, tB5In);
    const totalBreakMins = b1Mins + b2Mins + b3Mins + b4Mins + b5Mins;

    let grossMins = 0;
    if (tIn && tOut) {
        grossMins = tOut.minutes - tIn.minutes;
        if (grossMins < 0) grossMins += 24 * 60;
    }

    const actualWorkMins = Math.max(0, grossMins - totalBreakMins);

    // Standard Shift Target: Night shift 18:30 - 03:30 (Gross 540m / 9h, Net Target 465m / 7h 45m with 75m break)
    let shiftTargetMins = parseFloat(item.shift_hours_mins || item.working_hours) || 465;
    let totalWorkMins = parseFloat(item.total_work_mins || item.total_work_time) || 540;
    // An assigned shift decides the targets: gross = start → end, net = gross minus planned breaks
    const sIn = shift ? parseTimeStrToMins(shift.start_time) : null;
    const sOut = shift ? parseTimeStrToMins(shift.end_time) : null;
    if (sIn && sOut) {
        totalWorkMins = ((sOut.minutes - sIn.minutes) % 1440 + 1440) % 1440;
        const planned = (Array.isArray(shift.breaks) ? shift.breaks : []).reduce((sum, b) => {
            const a = parseTimeStrToMins(b.start); const z = parseTimeStrToMins(b.end);
            return sum + (a && z ? (z.minutes - a.minutes + 1440) % 1440 : 0);
        }, 0);
        shiftTargetMins = Math.max(0, totalWorkMins - planned);
    }

    // Due / Deficit time: shiftTarget - actualWorkMins (e.g. 465 - 465 = 0.00, 465 - 455 = +10.00 due, 465 - 475 = -10.00 overtime)
    let dueMins = 0;
    if (actualWorkMins > 0) {
        dueMins = Math.round((shiftTargetMins - actualWorkMins) * 100) / 100;
    }

    const hrs = Math.floor(actualWorkMins / 60);
    const mins = actualWorkMins % 60;
    const totalHoursFormatted = `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;

    // Determine status
    let derivedStatus = item.status || 'Present';
    const isLate = isLateStart(tIn, shift);

    if (isHalfDay || (tOut && actualWorkMins > 0 && actualWorkMins < 300)) {
        derivedStatus = 'Half Day';
    } else if (item.status && !['Present', 'Late', 'Half Day', 'Absent'].includes(item.status)) {
        derivedStatus = item.status;
    } else if (isLate) {
        derivedStatus = 'Late';
    } else if (tIn || actualWorkMins >= 420) {
        derivedStatus = 'Present';
    } else if (!tIn && !tOut) {
        derivedStatus = 'Absent';
    }

    return {
        punch_in: tIn ? tIn.formatted : (rawIn || null),
        punch_out: tOut ? tOut.formatted : (rawOut || null),
        break1_out: tB1Out ? tB1Out.formatted : (rawB1Out || null),
        break1_in: tB1In ? tB1In.formatted : (rawB1In || null),
        break1_mins: b1Mins,
        break2_out: tB2Out ? tB2Out.formatted : (rawB2Out || null),
        break2_in: tB2In ? tB2In.formatted : (rawB2In || null),
        break2_mins: b2Mins,
        break3_out: tB3Out ? tB3Out.formatted : (rawB3Out || null),
        break3_in: tB3In ? tB3In.formatted : (rawB3In || null),
        break3_mins: b3Mins,
        break4_out: tB4Out ? tB4Out.formatted : (rawB4Out || null),
        break4_in: tB4In ? tB4In.formatted : (rawB4In || null),
        break4_mins: b4Mins,
        break5_out: tB5Out ? tB5Out.formatted : (rawB5Out || null),
        break5_in: tB5In ? tB5In.formatted : (rawB5In || null),
        break5_mins: b5Mins,
        total_break_mins: totalBreakMins,
        total_hours: totalHoursFormatted,
        shift_hours_mins: shiftTargetMins,
        total_work_mins: totalWorkMins,
        actual_work_mins: actualWorkMins,
        due_mins: dueMins,
        status: derivedStatus,
        device_id: item.device_id || 'PUNCH_MACHINE',
        source: item.source || 'MANUAL',
        notes: item.notes || ''
    };
};

module.exports = {
    ensureAttendanceTable,
    parseTimeStrToMins,
    diffTimeMins,
    calculateAttendanceRowMetrics,
    isLateStart
};
