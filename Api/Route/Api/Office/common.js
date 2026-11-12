const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

/** The signed-in user, as loaded by the Token middleware (never from headers or body). */
const getAuthUser = (req) => {
    const u = req.userdata || {};
    return {
        id: u.id ? parseInt(u.id, 10) : null,
        username: u.username || "User",
        name: u.name || u.username || "User",
        type: parseInt(u.type, 10) || 0,
    };
};

const body = (req) => req.body?.data || req.body || {};
const ok = (reply, data, message = "OK", extra = {}) => reply.status(200).send({ error: "False", status: 1, message, data, ...extra });
const fail = (reply, message, extra = {}) => reply.status(200).send({ error: "True", status: 0, message, ...extra });

const emitTo = (room, event, payload) => { if (global.io) global.io.to(room).emit(event, payload); };
const emitUser = (userId, event, payload) => emitTo(`user_id_${userId}`, event, payload);

const parseJSON = (s, fallback) => {
    if (s == null || s === "") return fallback;
    if (typeof s === "object") return s;
    try { return JSON.parse(s); } catch { return fallback; }
};

// Files people may attach to mail or put in documents
const UPLOAD_TYPES = new Set([
    ".jpg", ".jpeg", ".png", ".gif", ".webp", ".svg", ".bmp",
    ".pdf", ".doc", ".docx", ".xls", ".xlsx", ".csv", ".ppt", ".pptx", ".txt", ".rtf", ".zip", ".odt", ".ods", ".odp", ".json", ".md",
    ".mp3", ".m4a", ".wav", ".ogg", ".mp4", ".mov", ".webm", ".eml", ".ics",
]);
const MAX_UPLOAD = 20 * 1024 * 1024; // sent as base64 (+33%), so this fits the 30 MB request limit
const UPLOAD_DIR = path.join(__dirname, "../../../public/office_uploads");

const formatSize = (n) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/** Saves a file under public/office_uploads with a random name. Returns { url, name, size, bytes } or throws. */
const saveUpload = (buffer, filename) => {
    let ext = path.extname(String(filename || "")).toLowerCase();
    if (ext === ".svg") ext = ".svg.txt"; // never serve uploaded SVG as an image (it can carry scripts)
    if (!UPLOAD_TYPES.has(path.extname(String(filename || "")).toLowerCase())) throw new Error("This file type is not allowed");
    if (!buffer?.length) throw new Error("The file is empty");
    if (buffer.length > MAX_UPLOAD) throw new Error("File is larger than 20 MB");
    if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });
    const safe = `f_${Date.now()}_${crypto.randomBytes(8).toString("hex")}${ext}`;
    fs.writeFileSync(path.join(UPLOAD_DIR, safe), buffer);
    return { url: `/public/office_uploads/${safe}`, name: path.basename(String(filename)).slice(0, 255), size: formatSize(buffer.length), bytes: buffer.length };
};

/** Maps a /public/... URL we issued back to a file on disk, or null (blocks ../ tricks). */
const publicFilePath = (url) => {
    const m = String(url || "").match(/^\/public\/(office_uploads|chat_uploads)\/([A-Za-z0-9_.-]+)$/);
    if (!m) return null;
    const p = path.join(__dirname, "../../../public", m[1], m[2]);
    return fs.existsSync(p) ? p : null;
};

const UploadOfficeFile = async (req, reply) => {
    try {
        const { base64, filename } = body(req);
        if (!base64 || !filename) return fail(reply, "base64 and filename are required");
        const m = String(base64).match(/^data:[^;,]*;base64,(.+)$/);
        const buf = Buffer.from(m ? m[1] : String(base64), "base64");
        return ok(reply, saveUpload(buf, filename), "File uploaded");
    } catch (e) {
        return fail(reply, e.message || "Upload failed");
    }
};

module.exports = { getAuthUser, body, ok, fail, emitTo, emitUser, parseJSON, saveUpload, publicFilePath, formatSize, UploadOfficeFile };
