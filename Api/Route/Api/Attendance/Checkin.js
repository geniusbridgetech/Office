const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { excuteQuery } = require("../../../Database/db");
const tenant = require("../../../Database/tenant");
const once = require("../../../Utils/once");

/**
 * Start-of-day check-in from the phone app: a live photo and the phone's location, required when a recruiter,
 * Sales person, HR or Manager presses "Start my day" in the iPhone / Android app (not on the computer, not Admin).
 * The photo is kept in the private folder (never served publicly); Admin and Managers can look at it.
 */
const PRIVATE_ROOT = process.env.PRIVATE_DIR || path.join(__dirname, "..", "..", "..", "private");
const dirFor = (date) => path.join(PRIVATE_ROOT, "attendance", `w${parseInt(tenant.current().id, 10) || 1}`, String(date).slice(0, 7));
const MAX_PHOTO = 1.5 * 1024 * 1024; // bytes after decoding
const APP_PLATFORMS = ["ios", "android"];
const CHECKIN_TYPES = [2, 3, 4]; // HR, Manager, Recruiter / Sales

const ensureCheckinTable = once(async () => {
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS attendance_checkins (
            id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
            user_id INT NOT NULL,
            attendance_date DATE NOT NULL,
            action VARCHAR(20) NOT NULL DEFAULT 'punch_in',
            punch_time VARCHAR(10) NULL,
            photo_file VARCHAR(255) NULL,
            latitude DECIMAL(10,7) NULL,
            longitude DECIMAL(10,7) NULL,
            accuracy_m INT NULL,
            platform VARCHAR(20) NULL,
            date_created DATETIME DEFAULT CURRENT_TIMESTAMP,
            INDEX idx_ci_user_date (user_id, attendance_date)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
});

/** Does this punch need a photo and location? Only "Start my day" from the phone app, for staff (not Admin). */
const needsCheckin = (userType, action, platform) =>
    action === "punch_in" && APP_PLATFORMS.includes(String(platform || "").toLowerCase()) && CHECKIN_TYPES.includes(Number(userType));

/** Checks the photo and location sent with the punch. Returns { error } or the cleaned values. */
const readCheckin = (body) => {
    const m = /^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(body?.photo || ""));
    if (!m) return { error: "Take a photo to start your day." };
    const bytes = Buffer.from(m[2], "base64");
    if (bytes.length < 2000) return { error: "The photo did not come through. Please take it again." };
    if (bytes.length > MAX_PHOTO) return { error: "The photo is too large. Please take it again." };
    // a real JPEG / PNG / WebP, not anything else renamed
    const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8;
    const isPng = bytes.slice(0, 4).toString("hex") === "89504e47";
    const isWebp = bytes.slice(0, 4).toString() === "RIFF" && bytes.slice(8, 12).toString() === "WEBP";
    if (!isJpeg && !isPng && !isWebp) return { error: "That is not a photo. Please take it again." };
    const lat = Number(body?.latitude), lng = Number(body?.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180 || (lat === 0 && lng === 0)) {
        return { error: "Turn on location for GBT Office so your start can be recorded." };
    }
    const accuracy = Math.max(0, Math.min(100000, Math.round(Number(body?.accuracy) || 0)));
    return { bytes, ext: isPng ? "png" : isWebp ? "webp" : "jpg", lat, lng, accuracy, platform: String(body.platform).toLowerCase() };
};

/** Saves the photo file and the check-in row (after the punch itself has been saved). */
const saveCheckin = async (userId, date, action, time, c) => {
    await ensureCheckinTable();
    const dir = dirFor(date);
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const name = `u${parseInt(userId, 10)}_${String(date).replace(/[^0-9-]/g, "")}_${crypto.randomBytes(6).toString("hex")}.${c.ext}`;
    fs.writeFileSync(path.join(dir, name), c.bytes, { mode: 0o600 });
    await excuteQuery(
        `INSERT INTO attendance_checkins (user_id, attendance_date, action, punch_time, photo_file, latitude, longitude, accuracy_m, platform)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [userId, date, action, time, `${String(date).slice(0, 7)}/${name}`, c.lat, c.lng, c.accuracy, c.platform]);
};

/** POST /getAttendanceCheckin { user_id, date } — the photo and location. Admin: anyone; Manager: recruiters and self; others: self. */
const GetAttendanceCheckin = async (req, reply) => {
    try {
        await ensureCheckinTable();
        const me = req.userdata || {};
        const d = req.body?.data || req.body || {};
        const userId = parseInt(d.user_id, 10);
        const date = /^\d{4}-\d{2}-\d{2}$/.test(String(d.date || "")) ? d.date : null;
        if (!userId || !date) return reply.send({ error: "True", message: "Choose a person and a day" });
        const myType = Number(me.type);
        if (myType !== 1 && Number(me.id) !== userId) {
            const [u] = await excuteQuery("SELECT type FROM user WHERE id = ? LIMIT 1", [userId]);
            if (!(myType === 3 && Number(u?.type) === 4)) return reply.code(403).send({ error: "True", message: "You can't see this check-in" });
        }
        const rows = await excuteQuery(
            "SELECT id, action, punch_time, photo_file, latitude, longitude, accuracy_m, platform, date_created FROM attendance_checkins WHERE user_id = ? AND attendance_date = ? ORDER BY id DESC LIMIT 5",
            [userId, date]);
        const base = path.resolve(path.join(PRIVATE_ROOT, "attendance", `w${parseInt(tenant.current().id, 10) || 1}`));
        const data = (rows || []).map((r) => {
            let photo = "";
            try {
                const file = path.resolve(base, String(r.photo_file || ""));
                if (file.startsWith(base + path.sep) && fs.existsSync(file)) {
                    const ext = path.extname(file).slice(1).replace("jpg", "jpeg");
                    photo = `data:image/${ext};base64,${fs.readFileSync(file).toString("base64")}`;
                }
            } catch { photo = ""; }
            return {
                id: r.id, action: r.action, time: r.punch_time, photo,
                latitude: r.latitude == null ? null : Number(r.latitude), longitude: r.longitude == null ? null : Number(r.longitude),
                accuracy: r.accuracy_m, platform: r.platform, at: r.date_created,
            };
        });
        return reply.send({ error: "False", data });
    } catch (e) {
        console.error("GetAttendanceCheckin:", e);
        return reply.code(500).send({ error: "True", message: "Could not load the check-in" });
    }
};

module.exports = { ensureCheckinTable, needsCheckin, readCheckin, saveCheckin, GetAttendanceCheckin };
