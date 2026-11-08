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
const calculateAttendanceRowMetrics = (item) => {
    const rawIn = item.punch_in || item.in_time || item.login || item.log_in;
    const rawOut = item.punch_out || item.out_time || item.logout || item.log_out;
    const rawB1Out = item.break1_out || item['1st_break_out'] || item['1st break out'];
    const rawB1In = item.break1_in || item['1st_break_in'] || item['1st break in'];
    const rawB2Out = item.break2_out || item['2nd_break_out'] || item['2nd break out'];
    const rawB2In = item.break2_in || item['2nd_break_in'] || item['2nd break in'];
    const rawB3Out = item.break3_out || item['3rd_break_out'] || item['3rd break out'];
    const rawB3In = item.break3_in || item['3rd_break_in'] || item['3rd Break in'] || item['3rd break in'];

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
    const tOut = parseTimeStrToMins(rawOut, true);
    const tB1Out = parseTimeStrToMins(rawB1Out, false);
    const tB1In = parseTimeStrToMins(rawB1In, false);
    const tB2Out = parseTimeStrToMins(rawB2Out, true);
    const tB2In = parseTimeStrToMins(rawB2In, true);
    const tB3Out = parseTimeStrToMins(rawB3Out, true);
    const tB3In = parseTimeStrToMins(rawB3In, true);

    const b1Mins = diffTimeMins(rawB1Out, rawB1In, false, false);
    const b2Mins = diffTimeMins(rawB2Out, rawB2In, true, true);
    const b3Mins = diffTimeMins(rawB3Out, rawB3In, true, true);
    const totalBreakMins = b1Mins + b2Mins + b3Mins;

    let grossMins = 0;
    if (tIn && tOut) {
        grossMins = tOut.minutes - tIn.minutes;
        if (grossMins < 0) grossMins += 24 * 60;
    }

    const actualWorkMins = Math.max(0, grossMins - totalBreakMins);

    // Standard Shift Target: Night shift 18:30 - 03:30 (Gross 540m / 9h, Net Target 465m / 7h 45m with 75m break)
    let shiftTargetMins = parseFloat(item.shift_hours_mins || item.working_hours) || 465;
    let totalWorkMins = parseFloat(item.total_work_mins || item.total_work_time) || 540;

    // Due / Deficit time: shiftTarget - actualWorkMins (e.g. 465 - 465 = 0.00, 465 - 455 = +10.00 due, 465 - 475 = -10.00 overtime)
    let dueMins = 0;
    if (actualWorkMins > 0) {
        dueMins = Math.round((shiftTargetMins - actualWorkMins) * 100) / 100;
    }

    const hrs = Math.floor(actualWorkMins / 60);
    const mins = actualWorkMins % 60;
    const totalHoursFormatted = `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;

    // Determine status: Standard Night shift start is 18:30 (1110m) with 5m grace (18:35 / 1115m)
    let derivedStatus = item.status || 'Present';
    const isNightShiftLate = tIn && tIn.minutes > (18 * 60 + 35) && tIn.minutes <= (22 * 60);
    const isDayShiftLate = tIn && tIn.minutes > (9 * 60 + 15) && tIn.minutes < (18 * 60);

    if (isHalfDay || (tOut && actualWorkMins > 0 && actualWorkMins < 300)) {
        derivedStatus = 'Half Day';
    } else if (item.status && !['Present', 'Late', 'Half Day', 'Absent'].includes(item.status)) {
        derivedStatus = item.status;
    } else if (isNightShiftLate || isDayShiftLate) {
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
    calculateAttendanceRowMetrics
};
