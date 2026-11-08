const bcrypt = require("bcryptjs");
const crypto = require("crypto");
const md5 = require("md5");

const BCRYPT_ROUNDS = 10;

// User types used across the app
const ROLES = { ADMIN: 1, SUPER: 2, MANAGER: 3, USER: 4, CANDIDATE: 5 };

const isBcryptHash = (hash) => typeof hash === "string" && /^\$2[aby]\$\d{2}\$/.test(hash);

const hashPassword = (plain) => bcrypt.hash(String(plain), BCRYPT_ROUNDS);

/**
 * Checks a password against the stored hash.
 * Supports legacy unsalted MD5 hashes; `needsRehash` tells the caller to upgrade them to bcrypt.
 */
const verifyPassword = async (plain, storedHash) => {
    if (!storedHash || plain === undefined || plain === null) return { ok: false, needsRehash: false };
    if (isBcryptHash(storedHash)) {
        return { ok: await bcrypt.compare(String(plain), storedHash), needsRehash: false };
    }
    const legacy = md5(String(plain));
    const ok = legacy.length === storedHash.length &&
        crypto.timingSafeEqual(Buffer.from(legacy), Buffer.from(storedHash));
    return { ok, needsRehash: ok };
};

/** Cryptographically secure 6-digit OTP. */
const generateOtp = () => crypto.randomInt(100000, 1000000).toString();

/** Columns that must never be sent to a client. */
const SENSITIVE_USER_FIELDS = ["password", "cpassword", "token", "fcm_token"];

const publicUser = (user) => {
    if (!user) return user;
    const copy = { ...user };
    for (const f of SENSITIVE_USER_FIELDS) delete copy[f];
    return copy;
};

/** Fastify preHandler factory: only allow the listed user types. */
const requireRole = (...allowed) => async (req, reply) => {
    const type = Number(req.userdata?.type);
    if (!allowed.includes(type)) {
        return reply.code(403).send({
            error: "True",
            message: "You do not have permission to perform this action.",
        });
    }
};

/** Admin manages everyone; HR manages managers/staff/candidates; Manager manages staff/candidates. */
const canManageUserType = (actorType, targetType) => {
    const a = Number(actorType), t = Number(targetType);
    if (a === ROLES.ADMIN) return true;
    if (a === ROLES.SUPER) return [3, 4, 5].includes(t);
    if (a === ROLES.MANAGER) return [4, 5].includes(t);
    return false;
};

module.exports = {
    ROLES,
    canManageUserType,
    hashPassword,
    verifyPassword,
    generateOtp,
    publicUser,
    requireRole,
    SENSITIVE_USER_FIELDS,
};
