// Run: npm run test:security   (needs nothing running on port 2100; no real DB needed)
// Boots the real API (Api/index.js) with an in-memory fake DB and stubbed SMS/WhatsApp,
// then runs security checks over HTTP + Socket.io.
const Module = require("module");
const path = require("path");
const crypto = require("crypto");
const API = path.resolve(__dirname, "..");
const md5 = (s) => crypto.createHash("md5").update(s).digest("hex");

const users = [
    { id: 1, username: "ADMIN", name: "Admin", password: md5("admin123"), cpassword: "admin123", type: 1, status: 1, mobile: "9000000001", token: null, server: "GBT" },
    { id: 2, username: "STAFF", name: "Staff", password: md5("staff123"), cpassword: "staff123", type: 4, status: 1, mobile: "9000000002", token: null, server: "GBT" },
    { id: 3, username: "HRUSER", name: "HR", password: md5("hr123"), cpassword: "", type: 2, status: 1, mobile: "9000000003", token: null, server: "GBT" },
    { id: 4, username: "MANAGER", name: "Manager", password: md5("mgr123"), cpassword: "", type: 3, status: 1, mobile: "9000000004", token: null, server: "GBT" },
];
const sentMessages = [];

// In-memory chat: conv 10 = STAFF+ADMIN direct, conv 11 = ADMIN + someone else, conv 12 = broadcast
const convs = { 10: { type: "direct", members: [1, 2] }, 11: { type: "direct", members: [1, 3] }, 12: { type: "broadcast", members: [] } };
const msgs = [
    { id: 100, conversation_id: 10, sender_id: 2, message: "hi from staff", is_pinned: 0, is_deleted: 0, is_edited: 0 },
    { id: 101, conversation_id: 10, sender_id: 1, message: "hi from admin", is_pinned: 0, is_deleted: 0, is_edited: 0 },
    { id: 102, conversation_id: 11, sender_id: 1, message: "private", is_pinned: 0, is_deleted: 0, is_edited: 0 },
    { id: 103, conversation_id: 12, sender_id: 1, message: "announcement", is_pinned: 0, is_deleted: 0, is_edited: 0 },
];
const stars = new Set(); // "userId:msgId"
const norm = (q) => q.replace(/\s+/g, " ").trim();

const fakeDb = {
    excuteQuery: async (q, p = []) => {
        const s = norm(q);
        const byName = (n) => users.filter((u) => u.username === String(n));
        if (s.startsWith("SELECT * FROM user WHERE username = ? LIMIT 1")) return byName(p[0]).map((u) => ({ ...u }));
        if (s.startsWith("SELECT id, username, mobile, server, status FROM user WHERE username = ?")) return byName(p[0]).map((u) => ({ ...u }));
        if (s.startsWith("SELECT id FROM user WHERE username = ?")) return byName(p[0]).map((u) => ({ id: u.id }));
        if (s.startsWith("SELECT id, username, name, email, status, password FROM user WHERE username = ?")) return byName(p[0]).map((u) => ({ ...u }));
        if (s.startsWith("SELECT id, username, mobile, server, status FROM user WHERE mobile = ?")) return users.filter((u) => u.mobile === p[0]);
        if (s.startsWith("SELECT * FROM user WHERE id = ? AND token = ?")) {
            return users.filter((u) => String(u.id) === String(p[0]) && u.token && u.token === p[1] && (p[2] === undefined || u.username === p[2])).map((u) => ({ ...u }));
        }
        if (s.startsWith("SELECT id, type FROM user WHERE id = ?")) return users.filter((u) => String(u.id) === String(p[0]));
        if (s.startsWith("SELECT id, username, type FROM user WHERE id = ?")) return users.filter((u) => String(u.id) === String(p[0]));
        if (s.startsWith("SELECT type FROM user WHERE id = ?")) return users.filter((u) => String(u.id) === String(p[0]));
        if (s.startsWith("UPDATE user SET password = ?, cpassword = '' WHERE id = ?")) { const u = users.find((x) => x.id === p[1]); u.password = p[0]; u.cpassword = ""; return {}; }
        if (s.startsWith("UPDATE user SET password = ?, cpassword = '', token = '' WHERE id = ?")) { const u = users.find((x) => x.id === p[1]); u.password = p[0]; u.cpassword = ""; u.token = ""; return {}; }
        if (s.startsWith("UPDATE user SET token = ?")) { const u = users.find((x) => x.id === p[4]); u.token = p[0]; return {}; }
        if (s.startsWith("SELECT c.type, p.user_id FROM chat_conversations")) {
            const c = convs[p[1]];
            return c ? [{ type: c.type, user_id: c.members.includes(Number(p[0])) ? Number(p[0]) : null }] : [];
        }
        if (s.startsWith("SELECT m.*, c.type AS conversation_type FROM chat_messages")) {
            const m = msgs.find((x) => x.id === Number(p[0]));
            return m ? [{ ...m, conversation_type: convs[m.conversation_id].type }] : [];
        }
        if (s.startsWith("SELECT m.id, m.conversation_id")) {
            return msgs.filter((m) => m.conversation_id === Number(p[1]) && !m.is_deleted)
                .map((m) => ({ ...m, is_starred: stars.has(`${p[0]}:${m.id}`) ? 1 : 0 }));
        }
        if (s.startsWith("UPDATE chat_messages SET message = ?, is_edited = 1")) { const m = msgs.find((x) => x.id === p[p.length - 1]); m.message = p[0]; m.is_edited = 1; return {}; }
        if (s.startsWith("UPDATE chat_messages SET is_pinned = ?")) { msgs.find((x) => x.id === p[1]).is_pinned = p[0]; return {}; }
        if (s.startsWith("INSERT IGNORE INTO chat_starred")) { stars.add(`${p[0]}:${p[1]}`); return {}; }
        if (s.startsWith("DELETE FROM chat_starred")) { stars.delete(`${p[0]}:${p[1]}`); return {}; }
        if (s.startsWith("SELECT id FROM chat_starred")) return stars.has(`${p[0]}:${p[1]}`) ? [{ id: 1 }] : [];
        if (s.startsWith("UPDATE user SET") && s.includes("WHERE id = ?")) return { affectedRows: 1 };
        if (s.startsWith("INSERT")) return { insertId: 1 };
        if (s.includes("COUNT(")) return [{ count: 0, total: 0 }];
        return [];
    },
};
const fakeAxios = {
    get: async (url) => { sentMessages.push(decodeURIComponent(url)); return { data: {} }; },
    post: async (url, body) => { sentMessages.push(JSON.stringify(body || {})); return { data: {} }; },
};
fakeAxios.default = fakeAxios;

const origLoad = Module._load;
fakeDb.mainQuery = (...a) => fakeDb.excuteQuery(...a);
fakeDb.serverQuery = async () => [];
fakeDb.MAIN_DB = "fake_db";
Module._load = function (request, parent, isMain) {
    if (/Database\/db$/.test(request) || (request === "./db" && /Database/.test(parent?.filename || ""))) return fakeDb;
    if (request === "axios") return fakeAxios;
    return origLoad.apply(this, arguments);
};

process.chdir(API);
require(path.join(API, "node_modules/dotenv")).config({ path: path.join(API, ".env") });
process.env.CALLMEBOT_API_KEY = ""; process.env.WHATSAPP_API_KEY = "";
const ENTRY = "bc21e6484530fc9d0313cb816b733396";
process.env.PORT = process.env.TEST_PORT || "2199"; // never clash with a running API on 2100
const BASE = `http://127.0.0.1:${process.env.PORT}`;

let pass = 0, fail = 0;
const check = (name, cond, extra = "") => { cond ? pass++ : fail++; console.log(`${cond ? "PASS" : "FAIL"}  ${name}${extra && !cond ? "  -> " + extra : ""}`); };
const post = async (url, data, headers = {}) => {
    const r = await fetch(BASE + url, { method: "POST", headers: { "Content-Type": "application/json", EntryKey: ENTRY, ...headers }, body: JSON.stringify({ data }) });
    let body = {}; try { body = await r.json(); } catch (e) { }
    return { status: r.status, body, headers: r.headers };
};
const lastOtp = () => { const m = sentMessages.join(" ").match(/(\d{6})\. Valid/g); return m ? m[m.length - 1].slice(0, 6) : null; };

(async () => {
    require(path.join(API, "index.js"));
    await new Promise((r) => setTimeout(r, 1500));
    // silence fastify request logging noise
    console.log("\n==== Security checks ====");

    // --- Login & passwords
    let r = await post("/login", { server: "GBT", username: "STAFF", password: "wrong" });
    check("wrong password rejected", r.body.error === "True" && r.status === 401, JSON.stringify(r.body));
    r = await post("/login", { server: "GBT", username: "STAFF", password: "staff123" });
    check("legacy MD5 user can log in", r.body.error === "False", JSON.stringify(r.body));
    check("login response has no password", r.body.password === undefined);
    check("userdata has no password/cpassword/token", r.body.userdata && !("password" in r.body.userdata) && !("cpassword" in r.body.userdata) && !("token" in r.body.userdata));
    check("MD5 hash upgraded to bcrypt", users[1].password.startsWith("$2"), users[1].password);
    check("plain-text cpassword wiped", users[1].cpassword === "");
    const staffToken = r.body.token;
    const payload = JSON.parse(Buffer.from(staffToken.split(".")[1], "base64").toString());
    check("JWT has expiry", !!payload.exp);
    r = await post("/login", { server: "GBT", username: "STAFF", password: "staff123" });
    check("bcrypt login works and reuses valid token", r.body.error === "False" && r.body.token === staffToken);
    const staffH = { id: "2", token: staffToken, username: "STAFF" };

    r = await post("/login", { server: "GBT", username: "ADMIN", password: "admin123" });
    const adminH = { id: "1", token: r.body.token, username: "ADMIN" };

    // --- Token middleware
    r = await post("/home", {}, staffH);
    check("valid token accepted", r.body.error === "False", JSON.stringify(r.body));
    check("/home user has no password/token", r.body.data?.user && !("password" in r.body.data.user) && !("token" in r.body.data.user));
    check("/home hides login history from staff", Array.isArray(r.body.data?.recentLogs) && r.body.data.recentLogs.length === 0);
    const jwt = require(path.join(API, "node_modules/jsonwebtoken"));
    const legacy = jwt.sign({ id: 2, userId: 2 }, process.env.JWT_KEY);
    users[1].token = legacy;
    r = await post("/home", {}, { id: "2", token: legacy, username: "STAFF" });
    check("non-expiring legacy token rejected with logout", r.status === 401 && r.body.logout === 1, JSON.stringify(r.body));
    users[1].token = staffToken;
    r = await post("/home", {}, { id: "1", token: staffToken, username: "ADMIN" });
    check("token cannot be used for another user id", r.status === 401);

    // --- Role guards
    r = await post("/getSales", {}, staffH);
    check("staff blocked from sales", r.status === 403, JSON.stringify(r.body));
    r = await post("/getUserSalary", { user_id: 1 }, staffH);
    check("staff blocked from salary", r.status === 403);
    r = await post("/system_logs", {}, staffH);
    check("staff blocked from system logs", r.status === 403);
    r = await post("/deleteUser", { id: 1 }, staffH);
    check("staff cannot delete admin", r.status === 403, JSON.stringify(r.body));
    r = await post("/getSales", {}, { ...adminH, usertype: "1" });
    check("admin passes sales guard", r.status !== 403, String(r.status));
    r = await post("/getSales", {}, { ...staffH, usertype: "1" });
    check("spoofed usertype header ignored", r.status === 403);

    // --- Password reset
    sentMessages.length = 0;
    r = await post("/cpassword_send_otp", { username: "ADMIN", phone: "9888888888" });
    check("reset OTP cannot be redirected to attacker phone", r.body.error === "True" && !lastOtp(), JSON.stringify(r.body));
    r = await post("/cpassword_send_otp", { username: "ADMIN" });
    check("reset OTP not in response", r.body.error === "False" && r.body.otp === undefined && !JSON.stringify(r.body).includes(lastOtp()), JSON.stringify(r.body));
    check("reset OTP sent to registered number", sentMessages.some((m) => m.includes("919000000001")));
    const otp = lastOtp();
    r = await post("/cpassword_update", { username: "ADMIN", password: "hacked1" });
    check("password update without reset token rejected", r.body.error === "True");
    r = await post("/cpassword_verify_otp", { username: "ADMIN", otp: otp === "111111" ? "222222" : "111111" });
    check("wrong OTP rejected", r.body.error === "True");
    r = await post("/cpassword_verify_otp", { username: "ADMIN", otp });
    check("correct OTP gives reset token", r.body.error === "False" && !!r.body.resetToken, JSON.stringify(r.body));
    r = await post("/cpassword_update", { username: "ADMIN", password: "newpass1", resetToken: r.body.resetToken });
    check("password reset succeeds with token", r.body.error === "False", JSON.stringify(r.body));
    check("reset stores bcrypt + logs out sessions", users[0].password.startsWith("$2") && users[0].token === "");
    r = await post("/login", { server: "GBT", username: "ADMIN", password: "newpass1" });
    check("login with new password", r.body.error === "False", JSON.stringify(r.body));

    // --- Open sign-up was removed (new people use Google/Apple, or an Admin adds them)
    r = await post("/signup_register", { name: "X", username: "EVIL", password: "secret12", mobile: "9777777777", otp: "123456" });
    check("open sign-up route is gone", r.status === 404, JSON.stringify(r.body));
    r = await post("/signup_send_otp", { username: "NEWGUY", mobile: "9666666666" });
    check("sign-up OTP route is gone", r.status === 404, JSON.stringify(r.body));

    // --- Logs scrub OTP
    // (system_logs inserts go to fake DB; check the sanitizer via a request body)

    // --- CORS
    let c = await fetch(BASE + "/", { headers: { Origin: "https://evil.example" } });
    check("CORS blocks unknown origin", !c.headers.get("access-control-allow-origin"));
    c = await fetch(BASE + "/", { headers: { Origin: "https://office.geniusbridgetech.com" } });
    check("CORS allows office domain", c.headers.get("access-control-allow-origin") === "https://office.geniusbridgetech.com");
    c = await fetch(BASE + "/", { headers: { Origin: "capacitor://localhost" } });
    check("CORS allows Capacitor app", !!c.headers.get("access-control-allow-origin"));

    // --- Socket.io
    const { io } = require(path.join(API, "node_modules/socket.io-client"));
    const sock = (o) => io(BASE, { transports: ["websocket"], forceNew: true, extraHeaders: { Origin: o || "http://localhost:5173" } });
    const s1 = sock();
    const authErr = await new Promise((res) => { s1.on("connect", () => s1.emit("active", { id: 2, type: 1, username: "STAFF" })); s1.on("auth_error", () => res(true)); setTimeout(() => res(false), 1500); });
    check("socket without token gets auth_error", authErr);
    const staffLive = sock();
    let gotLog = false;
    staffLive.on("system_log_live", () => { gotLog = true; });
    const ok = await new Promise((res) => { staffLive.on("connect", () => staffLive.emit("active", { id: 2, token: staffToken, type: 1 })); staffLive.on("auth_error", () => res(false)); setTimeout(() => res(true), 1000); });
    check("socket with valid token authenticates", ok);
    staffLive.emit("logs_watch"); // asking for the live log stream must not work for staff
    await new Promise((r) => setTimeout(r, 200));
    await post("/home", {}, staffH);
    await new Promise((r) => setTimeout(r, 500));
    check("staff socket (claiming type 1) gets no admin log stream", !gotLog);
    s1.close(); staffLive.close();

    // --- Chat edit / pin / star
    r = await post("/login", { server: "GBT", username: "ADMIN", password: "newpass1" });
    const adminH2 = { id: "1", token: r.body.token, username: "ADMIN" };
    const adminSock = sock();
    const live = [];
    adminSock.onAny((ev, data) => live.push({ ev, data }));
    await new Promise((res) => { adminSock.on("connect", () => { adminSock.emit("active", { id: 1, token: r.body.token }); setTimeout(res, 400); }); });
    adminSock.emit("chat_join_room", { conversation_id: 10 });
    await new Promise((res) => setTimeout(res, 300));

    r = await post("/editChatMessage", { message_id: 100, message: "edited by staff" }, staffH);
    check("sender can edit own message", r.body.error === "False" && msgs[0].message === "edited by staff" && msgs[0].is_edited === 1, JSON.stringify(r.body));
    r = await post("/editChatMessage", { message_id: 101, message: "hacked" }, staffH);
    check("cannot edit someone else's message", r.status === 403 && msgs[1].message === "hi from admin", JSON.stringify(r.body));
    r = await post("/editChatMessage", { message_id: 102, message: "hacked" }, staffH);
    check("cannot edit in a chat you're not in", r.body.error === "True" && msgs[2].message === "private");
    r = await post("/editChatMessage", { message_id: 100, message: "   " }, staffH);
    check("empty edit rejected", r.body.error === "True");

    r = await post("/pinChatMessage", { message_id: 101, is_pinned: true }, staffH);
    check("member can pin in their chat", r.body.error === "False" && msgs[1].is_pinned === 1, JSON.stringify(r.body));
    r = await post("/pinChatMessage", { message_id: 102, is_pinned: true }, staffH);
    check("cannot pin in a chat you're not in", r.body.error === "True" && msgs[2].is_pinned === 0);
    r = await post("/pinChatMessage", { message_id: 103, is_pinned: true }, staffH);
    check("staff cannot pin in broadcast", r.status === 403 && msgs[3].is_pinned === 0);
    r = await post("/pinChatMessage", { message_id: 103, is_pinned: true }, adminH2);
    check("admin can pin in broadcast", r.body.error === "False" && msgs[3].is_pinned === 1);

    r = await post("/starChatMessage", { message_id: 101, is_starred: true }, staffH);
    check("member can star a message", r.body.error === "False", JSON.stringify(r.body));
    r = await post("/starChatMessage", { message_id: 102, is_starred: true }, staffH);
    check("cannot star a message you can't see", r.body.error === "True");
    r = await post("/getChatMessages", { conversation_id: 10 }, staffH);
    const m101 = (r.body.data || []).find((m) => m.id === 101);
    check("stars and pins come back with messages", m101 && m101.is_starred === 1 && m101.is_pinned === 1, JSON.stringify(m101));
    r = await post("/getChatMessages", { conversation_id: 10 }, adminH2);
    check("stars are personal", (r.body.data || []).find((m) => m.id === 101)?.is_starred === 0);
    r = await post("/starChatMessage", { message_id: 101, is_starred: false }, staffH);
    check("unstar works", r.body.error === "False" && !stars.has("2:101"));

    await new Promise((res) => setTimeout(res, 300));
    check("other member gets live edit", live.some((e) => e.ev === "chat_message_edited" && e.data.message_id === 100 && e.data.message === "edited by staff"));
    check("other member gets live pin", live.some((e) => e.ev === "chat_message_pinned" && e.data.message_id === 101 && e.data.is_pinned === true));
    adminSock.close();

    // --- Role hierarchy: Admin → HR/Manager/User, HR → Manager/User, Manager → User
    const loginAs = async (u, pw) => { const x = await post("/login", { server: "GBT", username: u, password: pw }); return { id: String(x.body.id), token: x.body.token, username: u }; };
    const actors = { Admin: adminH2, HR: await loginAs("HRUSER", "hr123"), Manager: await loginAs("MANAGER", "mgr123"), User: staffH };
    const may = { Admin: [2, 3, 4], HR: [3, 4], Manager: [4], User: [] };
    let n = 0;
    for (const [actor, h] of Object.entries(actors)) {
        for (const t of [1, 2, 3, 4]) {
            r = await post("/createUser", { name: "T", username: `T${actor}${t}${n++}`, password: "secret12", mobile: "9111111111", type: t }, h);
            const allowed = may[actor].includes(t);
            check(`${actor} ${allowed ? "can" : "cannot"} create type ${t}`, allowed ? r.body.error === "False" : r.status === 403, `${r.status} ${JSON.stringify(r.body)}`);
        }
    }
    r = await post("/editUser", { id: 4, name: "Mgr renamed" }, actors.HR);
    check("HR can edit a Manager", r.body.error === "False", JSON.stringify(r.body));
    r = await post("/editUser", { id: 3, name: "x" }, actors.Manager);
    check("Manager cannot edit HR", r.status === 403);
    r = await post("/editUser", { id: 2, name: "Staff renamed" }, actors.Manager);
    check("Manager can edit a User", r.body.error === "False", JSON.stringify(r.body));
    r = await post("/editUser", { id: 1, name: "x" }, actors.HR);
    check("HR cannot edit Admin", r.status === 403);
    r = await post("/editUser", { id: 2, name: "My new name" }, staffH);
    check("User can edit own profile", r.body.error === "False", JSON.stringify(r.body));
    r = await post("/editUser", { id: 2, status: 0 }, staffH);
    check("User cannot deactivate self", r.body.error === "True");
    r = await post("/editUser", { id: 1, name: "x" }, staffH);
    check("User cannot edit others", r.status === 403);
    r = await post("/getUserSalary", { user_id: 3 }, actors.Manager);
    check("Manager cannot see HR salary", r.status === 403);
    r = await post("/getUserSalary", { user_id: 2 }, actors.HR);
    check("HR can see a User's salary", r.status !== 403, String(r.status));
    r = await post("/toggleUserStatus", { id: 4 }, actors.Manager);
    check("Manager cannot deactivate another Manager", r.status === 403);

    // --- Rate limit
    let last;
    for (let i = 0; i < 11; i++) last = await post("/login", { server: "GBT", username: "STAFF", password: "bad" + i });
    check("login brute force rate-limited", last.status === 429 && last.body.error === "True", `${last.status} ${JSON.stringify(last.body)}`);
    r = await post("/login", { server: "GBT", username: "ADMIN", password: "newpass1" });
    check("other users on same IP not locked out", r.body.error === "False", JSON.stringify(r.body));

    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
