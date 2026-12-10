const bcrypt = require("bcryptjs");
const crypto = require("crypto");
const md5 = require("md5");

const BCRYPT_ROUNDS = 10;

// User types used across the app
// CALLING: a phone-only login with one company number of their own (Route/Api/CloudVoice/CallingNumber.js)
const ROLES = { ADMIN: 1, SUPER: 2, MANAGER: 3, USER: 4, CANDIDATE: 5, CALLING: 6 };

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

const ROLE_NAMES = { 1: "Admin", 2: "HR", 3: "Manager", 4: "Recruiter", 5: "Candidate", 6: "Calling", 7: "Sub Admin" };

/**
 * Company hierarchy — which user types each role can create, view, edit, activate and delete.
 *   Admin   → HR, Manager, User, Candidate, Calling (only an Admin gives out company numbers)
 *   HR      → Manager, User
 *   Manager → HR, User
 * To add a new role later: add it to ROLE_NAMES and list it here (and in Web/src/Components/Utils/roles.js).
 */
const MANAGES = {
    [ROLES.ADMIN]: [ROLES.SUPER, ROLES.MANAGER, ROLES.USER, ROLES.CANDIDATE, ROLES.CALLING],
    [ROLES.SUPER]: [ROLES.MANAGER, ROLES.USER, ROLES.CANDIDATE],
    [ROLES.MANAGER]: [ROLES.SUPER, ROLES.USER, ROLES.CANDIDATE],
};

/**
 * Types the actor can create / manage. Pass the signed-in user (or just their type).
 * Staff in the Sales department (type 4, team SALES) bring candidates in, so they can create Candidate logins.
 */
/**
 * Sub Admin: an Admin account (type 1) with the `sub_admin` mark. They can do everything an Admin does,
 * except add, change or remove Admin accounts. Only the main Admin creates and manages Sub Admins.
 * On the wire (user lists, create user) a Sub Admin is shown as type 7; in the database it is type 1 + sub_admin 1.
 */
const SUB_ADMIN = 7;
const isSubAdmin = (u) => Number(u?.type) === ROLES.ADMIN && Number(u?.sub_admin) === 1;
const isMainAdmin = (u) => Number(u?.type) === ROLES.ADMIN && !isSubAdmin(u);
/** The role as lists and checks see it: 7 for a Sub Admin, else the stored type. */
const kindOf = (u) => (isSubAdmin(u) ? SUB_ADMIN : Number(u?.type) || 0);

const manageableTypes = (actor) => {
    const type = Number(typeof actor === "object" && actor ? actor.type : actor);
    if (typeof actor === "object" && isMainAdmin(actor)) return [SUB_ADMIN, ...MANAGES[ROLES.ADMIN]];
    if (type === ROLES.USER && typeof actor === "object" && String(actor?.team || "").toUpperCase() === "SALES") return [ROLES.CANDIDATE];
    return MANAGES[type] || [];
};
const canManageUserType = (actor, targetType) => manageableTypes(actor).includes(Number(targetType));
const isCandidate = (user) => Number(user?.type) === ROLES.CANDIDATE;
const roleName = (type) => ROLE_NAMES[Number(type)] || `Type ${type}`;

/**
 * Departments a User (type 4) can belong to. Each owns one step of the candidate pipeline:
 * Sales → Compliance → Resume → Marketing → Placed → (Compliance) → Completed.
 */
// IT, SUPPORT, SOCIAL and BGC (background checks) are office departments: they work no step of the candidate pipeline
const TEAMS = ["SALES", "COMPLIANCE", "RESUME", "MARKETING", "IT", "SUPPORT", "SOCIAL", "BGC"];
const isManagement = (type) => [ROLES.ADMIN, ROLES.SUPER, ROLES.MANAGER].includes(Number(type));
const userTeam = (user) => {
    const t = String(user?.team || "").toUpperCase();
    return TEAMS.includes(t) ? t : null;
};
/**
 * Management, or a User whose department is one of `teams`.
 * Pass { allowUnassigned: true } as the last argument to also let Users with no department in
 * (existing staff keep Resumes/Marketing access until an admin assigns their department).
 */
const hasTeamAccess = (user, ...args) => {
    const opts = typeof args[args.length - 1] === "object" ? args.pop() : {};
    if (isManagement(user?.type)) return true;
    const team = userTeam(user);
    if (team) return args.includes(team);
    return !!opts.allowUnassigned && Number(user?.type) === ROLES.USER;
};

/** Fastify preHandler: management roles or members of the given departments. */
const requireTeam = (...args) => async (req, reply) => {
    if (!hasTeamAccess(req.userdata, ...args)) {
        return reply.code(403).send({
            error: "True",
            message: "You do not have permission to perform this action.",
        });
    }
};

module.exports = {
    SUB_ADMIN,
    isSubAdmin,
    isMainAdmin,
    kindOf,
    TEAMS,
    isManagement,
    userTeam,
    hasTeamAccess,
    requireTeam,
    ROLES,
    ROLE_NAMES,
    MANAGES,
    manageableTypes,
    canManageUserType,
    isCandidate,
    roleName,
    hashPassword,
    verifyPassword,
    generateOtp,
    publicUser,
    requireRole,
    SENSITIVE_USER_FIELDS,
};
