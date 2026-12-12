const { excuteQuery } = require("../../../Database/db");
const once = require("../../../Utils/once");

/**
 * Profile photos: the picture a person uploads on their Profile page, kept on the server so everyone sees it
 * (it used to be kept only in that person's own browser).
 *
 *   user_photos   one row per person: a small JPEG as a data URL (the browser shrinks it before sending)
 */
const body = (req) => req.body?.data || req.body || {};
const ok = (reply, data, message = "OK") => reply.send({ error: "False", status: 1, message, data });
const fail = (reply, message, code = 200) => reply.code(code).send({ error: "True", status: 0, message });

const MAX_PHOTO = 120 * 1024; // characters of the data URL (the browser sends about 15 KB)
const MAX_GIF = 2.8 * 1024 * 1024; // a moving GIF is kept as it is: up to a 2 MB file
const PHOTO_RE = /^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/;

const ensureTable = once(async () => {
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS user_photos (
            user_id INT NOT NULL PRIMARY KEY,
            photo MEDIUMTEXT NULL,
            updated_on DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
});

/** POST /getUserPhotos → { photos: { [user_id]: dataUrl }, people: [{ id, name, username }] } for everyone with a photo. */
const GetUserPhotos = async (req, reply) => {
    try {
        await ensureTable();
        const rows = await excuteQuery(`
            SELECT p.user_id, p.photo, u.name, u.username
            FROM user_photos p JOIN user u ON u.id = p.user_id
            WHERE p.photo IS NOT NULL AND p.photo <> '' AND (u.status <> 2 OR u.status IS NULL)`);
        const photos = {};
        const people = [];
        for (const r of rows || []) {
            photos[r.user_id] = r.photo;
            people.push({ id: r.user_id, name: r.name || "", username: r.username || "" });
        }
        return ok(reply, { photos, people });
    } catch (err) {
        console.error("GetUserPhotos error:", err);
        return fail(reply, "Could not load the profile photos.", 500);
    }
};

/** POST /saveMyPhoto { photo } — your own picture; an empty photo removes it. */
const SaveMyPhoto = async (req, reply) => {
    try {
        await ensureTable();
        const me = Number(req.userdata?.id);
        if (!me) return fail(reply, "Sign in again.", 401);
        const photo = body(req).photo ? String(body(req).photo) : "";
        const limit = photo.startsWith("data:image/gif;") ? MAX_GIF : MAX_PHOTO;
        if (photo && (photo.length > limit || !PHOTO_RE.test(photo))) return fail(reply, "That photo could not be used. Choose a JPG, PNG or GIF (a GIF under 2 MB).");
        await excuteQuery("INSERT INTO user_photos (user_id, photo) VALUES (?, ?) ON DUPLICATE KEY UPDATE photo = VALUES(photo)", [me, photo || null]);
        // tell open apps to load the photos again (no picture is sent here, only that something changed)
        if (global.io) global.io.emit("user_photo_changed", { user_id: me });
        return ok(reply, { user_id: me }, "Saved");
    } catch (err) {
        console.error("SaveMyPhoto error:", err);
        return fail(reply, "Could not save the photo.", 500);
    }
};

module.exports = { GetUserPhotos, SaveMyPhoto };
