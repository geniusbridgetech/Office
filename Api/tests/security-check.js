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
];
const sentMessages = [];
const norm = (q) => q.replace(/\s+/g, " ").trim();

const fakeDb = {
    excuteQuery: async (q, p = []) => {
        const s = norm(q);
        const byName = (n) => users.filter((u) => u.username === String(n));
        if (s.startsWith("SELECT * FROM user WHERE username = ? LIMIT 1")) return byName(p[0]).map((u) => ({ ...u }));
        if (s.startsWith("SELECT id, username, mobile, server, status FROM user WHERE username = ?")) return byName(p[0]).map((u) => ({ ...u }));
        if (s.startsWith("SELECT id, username, mobile, server, status FROM user WHERE mobile = ?")) return users.filter((u) => u.mobile === p[0]);
        if (s.startsWith("SELECT * FROM user WHERE id = ? AND token = ?")) {
            return users.filter((u) => String(u.id) === String(p[0]) && u.token && u.token === p[1] && (p[2] === undefined || u.username === p[2])).map((u) => ({ ...u }));
        }
        if (s.startsWith("SELECT id, type FROM user WHERE id = ?")) return users.filter((u) => String(u.id) === String(p[0]));
        if (s.startsWith("UPDATE user SET password = ?, cpassword = '' WHERE id = ?")) { const u = users.find((x) => x.id === p[1]); u.password = p[0]; u.cpassword = ""; return {}; }
        if (s.startsWith("UPDATE user SET password = ?, cpassword = '', token = '' WHERE id = ?")) { const u = users.find((x) => x.id === p[1]); u.password = p[0]; u.cpassword = ""; u.token = ""; return {}; }
        if (s.startsWith("UPDATE user SET token = ?")) { const u = users.find((x) => x.id === p[4]); u.token = p[0]; return {}; }
        if (s.startsWith("SELECT c.type, p.user_id FROM chat_conversations")) return [{ type: "direct", user_id: null }];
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
Module._load = function (request, parent, isMain) {
    if (/Database\/db$/.test(request)) return fakeDb;
    if (request === "axios") return fakeAxios;
    return origLoad.apply(this, arguments);
};

process.chdir(API);
require(path.join(API, "node_modules/dotenv")).config({ path: path.join(API, ".env") });
process.env.CALLMEBOT_API_KEY = ""; process.env.WHATSAPP_API_KEY = "";
const ENTRY = "bc21e6484530fc9d0313cb816b733396";
const BASE = "http://127.0.0.1:2100";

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
    check("login with new password", r.body.error === "False");

    // --- Sign-up master OTP
    r = await post("/signup_register", { name: "X", username: "EVIL", password: "secret12", mobile: "9777777777", otp: "123456" });
    check("master OTP 123456 no longer works", r.body.error === "True", JSON.stringify(r.body));
    r = await post("/signup_send_otp", { username: "NEWGUY", mobile: "9666666666" });
    check("sign-up OTP not in response", r.body.error === "False" && r.body.otp === undefined, JSON.stringify(r.body));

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
    await post("/home", {}, staffH);
    await new Promise((r) => setTimeout(r, 500));
    check("staff socket (claiming type 1) gets no admin log stream", !gotLog);
    s1.close(); staffLive.close();

    // --- Rate limit
    let last;
    for (let i = 0; i < 11; i++) last = await post("/login", { server: "GBT", username: "STAFF", password: "bad" + i });
    check("login brute force rate-limited", last.status === 429 && last.body.error === "True", `${last.status} ${JSON.stringify(last.body)}`);
    r = await post("/login", { server: "GBT", username: "ADMIN", password: "newpass1" });
    check("other users on same IP not locked out", r.body.error === "False", JSON.stringify(r.body));

    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
