/**
 * Calls and meetings end-to-end: two real Chrome browsers (Chrome for Testing, fake camera + mic),
 * signed in as two different test users, against the LOCAL test API and the web dev server.
 *
 *   DB_DATABASE=gbt_test PORT=2101 node index.js
 *   (in Web/) VITE_API_BASE_URL=http://127.0.0.1:2101 npx vite --port 5174
 *   node tests/calls-e2e.js            (WEB_URL=http://localhost:5174 by default)
 */
const fs = require("fs");
const path = require("path");
const os = require("os");
const { spawn } = require("child_process");

const API = "http://127.0.0.1:2101";
const WEB = process.env.WEB_URL || "http://localhost:5174";
const ENTRY = "bc21e6484530fc9d0313cb816b733396";
const creds = JSON.parse(fs.readFileSync(path.join(__dirname, ".test-accounts.json"), "utf8"));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const CHROME = process.env.CHROME_BIN || (() => {
    const base = path.join(os.homedir(), ".cache/puppeteer/chrome");
    for (const d of fs.readdirSync(base).filter((x) => x.startsWith("mac")).sort().reverse()) {
        const p = path.join(base, d, "chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing");
        if (fs.existsSync(p)) return p;
    }
    throw new Error("Chrome for Testing not found");
})();

let pass = 0, fail = 0;
const check = (name, cond, extra = "") => { cond ? pass++ : fail++; console.log(`${cond ? "PASS" : "FAIL"}  ${name}${!cond && extra ? "  -> " + extra : ""}`); };
const post = async (url, data, h = {}) => (await fetch(API + url, { method: "POST", headers: { "Content-Type": "application/json", EntryKey: ENTRY, ...h }, body: JSON.stringify({ data }) })).json();

async function cdp(wsUrl) {
    const ws = new WebSocket(wsUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waiting = new Map();
    ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && waiting.has(d.id)) { waiting.get(d.id)(d); waiting.delete(d.id); } };
    const call = (method, params = {}) => new Promise((res) => { const i = ++id; waiting.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
    const ev = async (expression) => {
        const r = await call("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, userGesture: true });
        if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || "evaluate failed");
        return r.result?.result?.value;
    };
    return { call, ev, close: () => ws.close() };
}

async function browser(port, user) {
    const profile = fs.mkdtempSync(path.join(os.tmpdir(), "gbt-call-"));
    const proc = spawn(CHROME, ["--headless=new", `--user-data-dir=${profile}`, `--remote-debugging-port=${port}`, "--use-fake-device-for-media-stream",
        "--use-fake-ui-for-media-stream", "--auto-accept-this-tab-capture", "--autoplay-policy=no-user-gesture-required", "--no-first-run", "about:blank"], { stdio: "ignore" });
    let target;
    for (let i = 0; i < 40 && !target; i++) {
        await sleep(400);
        try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === "page"); } catch (e) { /* starting */ }
    }
    const page = await cdp(target.webSocketDebuggerUrl);
    await page.call("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
    // macOS asks for system camera permission even for Chrome's fake camera, which a test browser cannot
    // answer. So the test uses synthetic devices: a moving canvas (camera / screen) and a tone (mic).
    // They are real media tracks and really travel between the two browsers.
    await page.call("Page.enable");
    await page.call("Page.addScriptToEvaluateOnNewDocument", { source: `(() => {
      const canvasTrack = (label, color) => { const c = document.createElement('canvas'); c.width = 320; c.height = 240; const g = c.getContext('2d'); let x = 0;
        setInterval(() => { g.fillStyle = color; g.fillRect(0, 0, 320, 240); g.fillStyle = '#fff'; g.fillRect(x = (x + 8) % 320, 100, 40, 40); g.fillText(label, 10, 20); }, 50);
        const t = c.captureStream(15).getVideoTracks()[0]; return t; };
      const toneTrack = () => { const ctx = new AudioContext(); const o = ctx.createOscillator(); const d = ctx.createMediaStreamDestination(); o.connect(d); o.start(); return d.stream.getAudioTracks()[0]; };
      const md = navigator.mediaDevices;
      md.getUserMedia = async (c = {}) => { const s = new MediaStream(); if (c.audio) s.addTrack(toneTrack()); if (c.video) s.addTrack(canvasTrack('camera', '#3b5bdb')); return s; };
      md.getDisplayMedia = async () => new MediaStream([canvasTrack('screen', '#2b8a3e')]);
      md.enumerateDevices = async () => [{ kind: 'audioinput', deviceId: 'tone', label: 'Test mic' }, { kind: 'videoinput', deviceId: 'canvas', label: 'Test camera' }];
    })();` });
    await page.call("Page.navigate", { url: WEB + "/" });
    await sleep(2500);
    const login = await post("/login", { server: "GBT", username: user, password: creds.password });
    await page.ev(`(() => { localStorage.clear(); const r = ${JSON.stringify(login)};
        Object.entries({ userdata: JSON.stringify(r.userdata), id: r.id, server: 'GBT', username: r.username, token: r.token, userType: r.type, user_type: r.type, IsLoggedIn: '1', name: r.userdata?.name || r.username, sound: 'true' })
          .forEach(([k, v]) => localStorage.setItem(k, String(v))); location.hash = '#/Home'; location.reload(); return true; })()`);
    await sleep(4000);
    return { page, proc, profile, login, H: { id: String(login.id), token: login.token, username: login.username } };
}
const SHOTS = process.env.SCREENSHOTS || "";
const shot = async (b, name) => {
    if (!SHOTS) return;
    const r = await b.page.call("Page.captureScreenshot", { format: "png" });
    fs.writeFileSync(path.join(SHOTS, name + ".png"), Buffer.from(r.result.data, "base64"));
};
const state = (b) => b.page.ev(`(() => { const c = window.__gbtCalls; if (!c) return null;
    return { call: c.call && { id: c.call.id, answered: c.call.answered, meeting_code: c.call.meeting_code }, incoming: c.incoming && { call_id: c.incoming.call_id, kind: c.incoming.kind },
      local: { muted: c.local.muted, camera: c.local.camera, screen: c.local.screen, hand: c.local.hand },
      people: Object.values(c.people).map((p) => ({ id: p.id, name: p.name, muted: !!p.muted, camera: !!p.camera, screen: !!p.screen, hand: !!p.hand, conn: p.conn || null,
        audio: p.stream ? p.stream.getAudioTracks().filter((t) => t.readyState === 'live').length : 0, video: p.stream ? p.stream.getVideoTracks().filter((t) => t.readyState === 'live' && !t.muted).length : 0 })),
      chat: c.chat.length }; })()`);
const waitFor = async (b, pred, ms = 15000) => { const t = Date.now(); let s; while (Date.now() - t < ms) { s = await state(b); if (s && pred(s)) return s; await sleep(400); } return s; };

(async () => {
    const A = await browser(9341, "T_HR");
    const B = await browser(9342, "T_MANAGER");
    try {
        check("Both browsers have the call engine", !!(await state(A)) && !!(await state(B)));
        const dc = await post("/createDirectChat", { target_user_id: B.login.id }, A.H);
        const conv = { id: dc.data?.id || dc.data?.conversation_id || dc.data?.conversation?.id, type: "direct" };
        check("Direct chat between the two users", !!conv.id, JSON.stringify(dc).slice(0, 200));

        console.log("\n==== 1:1 video call ====");
        await A.page.ev(`window.__gbtCalls.startCall(${JSON.stringify(conv)}, 'video').then(() => true)`);
        let sb = await waitFor(B, (s) => !!s.incoming);
        check("B is ringing (incoming video call)", sb?.incoming?.kind === "video", JSON.stringify(sb));
        await B.page.ev(`window.__gbtCalls.acceptIncoming(true).then(() => true)`);
        let sa = await waitFor(A, (s) => s.people[0]?.conn === "connected" && s.people[0]?.video > 0 && s.people[0]?.audio > 0, 20000);
        check("A receives B's video and audio (connected)", sa?.people[0]?.conn === "connected" && sa.people[0].video > 0 && sa.people[0].audio > 0, JSON.stringify(sa?.people));
        sb = await waitFor(B, (s) => s.people[0]?.conn === "connected" && s.people[0]?.video > 0, 20000);
        check("B receives A's video and audio", sb?.people[0]?.video > 0 && sb.people[0].audio > 0, JSON.stringify(sb?.people));
        await sleep(1500); await shot(B, "1-video-call");

        await A.page.ev(`window.__gbtCalls.toggleMic().then(() => true)`);
        sb = await waitFor(B, (s) => s.people[0]?.muted === true);
        check("A mutes → B sees A muted", sb?.people[0]?.muted === true);
        await A.page.ev(`window.__gbtCalls.toggleMic().then(() => true)`);
        sb = await waitFor(B, (s) => s.people[0]?.muted === false);
        check("A unmutes → B sees A unmuted", sb?.people[0]?.muted === false);

        await A.page.ev(`window.__gbtCalls.toggleCamera().then(() => true)`);
        sb = await waitFor(B, (s) => s.people[0]?.camera === false && s.people[0]?.video === 0, 8000);
        check("A turns camera off (face hidden) → B sees no video", sb?.people[0]?.camera === false, JSON.stringify(sb?.people));
        await A.page.ev(`window.__gbtCalls.toggleCamera().then(() => true)`);
        sb = await waitFor(B, (s) => s.people[0]?.camera === true && s.people[0]?.video > 0, 10000);
        check("A turns camera on again → B sees video again", sb?.people[0]?.camera === true && sb.people[0].video > 0, JSON.stringify(sb?.people));

        await A.page.ev(`window.__gbtCalls.toggleScreen().then(() => true)`);
        sa = await state(A);
        sb = await waitFor(B, (s) => s.people[0]?.screen === true, 8000);
        await sleep(1500); await shot(B, "2-screen-share");
        check("A shares screen → B sees A presenting", sa?.local?.screen === true && sb?.people[0]?.screen === true, JSON.stringify({ a: sa?.local, b: sb?.people }));
        await A.page.ev(`window.__gbtCalls.toggleScreen().then(() => true)`);
        sb = await waitFor(B, (s) => s.people[0]?.screen === false, 8000);
        check("A stops sharing", sb?.people[0]?.screen === false);

        await A.page.ev(`(window.__gbtCalls.leave(), true)`);
        sb = await waitFor(B, (s) => !s.call, 8000);
        check("A hangs up → call ends for B", !sb?.call);
        await sleep(800);
        const msgs = (await post("/getChatMessages", { conversation_id: conv.id }, A.H)).data;
        const list = Array.isArray(msgs) ? msgs : msgs?.messages || [];
        const last = list.filter((m) => m.message_type === "call").pop();
        check("Call summary posted in the chat", !!last && JSON.parse(last.message).status === "ended" && JSON.parse(last.message).kind === "video", JSON.stringify(last));

        console.log("\n==== Declined voice call ====");
        await A.page.ev(`window.__gbtCalls.startCall(${JSON.stringify(conv)}, 'audio').then(() => true)`);
        sb = await waitFor(B, (s) => !!s.incoming);
        check("B is ringing (voice call)", sb?.incoming?.kind === "audio");
        await B.page.ev(`(window.__gbtCalls.declineIncoming(), true)`);
        sa = await waitFor(A, (s) => !s.call, 8000);
        check("B declines → A's call ends", !sa?.call);
        await sleep(800);
        const m2 = (await post("/getChatMessages", { conversation_id: conv.id }, A.H)).data;
        const l2 = (Array.isArray(m2) ? m2 : m2?.messages || []).filter((m) => m.message_type === "call").pop();
        check("Missed voice call posted in the chat", !!l2 && JSON.parse(l2.message).status === "missed" && JSON.parse(l2.message).kind === "audio", JSON.stringify(l2));

        console.log("\n==== Meeting ====");
        const mt = await post("/createMeeting", { title: "Weekly sync" }, A.H);
        const code = mt.data?.code;
        check("A creates a meeting", /^[a-z]{3}-[a-z]{4}-[a-z]{3}$/.test(code || ""), JSON.stringify(mt));
        await A.page.ev(`window.__gbtCalls.joinMeeting('${code}', { mic: true, camera: true })`);
        await B.page.ev(`window.__gbtCalls.joinMeeting('${code}', { mic: true, camera: false })`);
        sa = await waitFor(A, (s) => s.people[0]?.conn === "connected" && s.people[0]?.audio > 0, 20000);
        sb = await waitFor(B, (s) => s.people[0]?.conn === "connected" && s.people[0]?.video > 0, 20000);
        check("Both in the meeting and connected", sa?.call?.meeting_code === code && sa.people[0]?.conn === "connected" && sb?.people[0]?.video > 0, JSON.stringify({ a: sa, b: sb }));
        check("B joined with camera off (A sees no video from B)", sa?.people[0]?.camera === false);
        await B.page.ev(`(window.__gbtCalls.toggleHand(), true)`);
        sa = await waitFor(A, (s) => s.people[0]?.hand === true);
        check("B raises hand → A sees it", sa?.people[0]?.hand === true);
        await B.page.ev(`(window.__gbtCalls.sendChat('Hello from B'), true)`);
        sa = await waitFor(A, (s) => s.chat > 0);
        check("In-meeting chat reaches A", sa?.chat > 0);
        await A.page.ev(`(document.querySelector('[aria-label="People"]')?.click(), true)`); await sleep(1200); await shot(A, "3-meeting-people");
        await A.page.ev(`window.__gbtCalls.hostAction('mute', ${B.login.id}).then(() => true)`);
        sb = await waitFor(B, (s) => s.local.muted === true);
        check("Host mutes B → B is muted", sb?.local?.muted === true);
        const notHost = await B.page.ev(`new Promise((r) => { const s = window.__gbtCalls; s.hostAction('mute', ${A.login.id}).then(() => r(true)); })`);
        sa = await state(A);
        check("B is not host → cannot mute A", sa?.local?.muted === false && notHost === true);
        await A.page.ev(`window.__gbtCalls.hostAction('end_all').then(() => true)`);
        sb = await waitFor(B, (s) => !s.call, 8000);
        sa = await waitFor(A, (s) => !s.call, 8000);
        check("Host ends the meeting for everyone", !sb?.call && !sa?.call);
        const my = await post("/getMyMeetings", {}, B.H);
        check("Meeting listed in B's meetings (joined)", (my.data || []).some((m) => m.code === code), JSON.stringify(my.data).slice(0, 200));

        console.log("\n==== Location ====");
        const loc = await post("/sendChatMessage", { conversation_id: conv.id, message_type: "location", message: JSON.stringify({ lat: 23.0225, lng: 72.5714, accuracy: 12 }) }, A.H);
        check("Location message saved", loc.error === "False" && JSON.parse(loc.data.message).lat === 23.0225, JSON.stringify(loc).slice(0, 200));
        const bad = await post("/sendChatMessage", { conversation_id: conv.id, message_type: "location", message: JSON.stringify({ lat: 999, lng: 1 }) }, A.H);
        check("Invalid location refused", bad.error === "True");
        const live = await post("/sendChatMessage", { conversation_id: conv.id, message_type: "live_location", message: JSON.stringify({ lat: 23.03, lng: 72.58, minutes: 15 }) }, A.H);
        const lv = JSON.parse(live.data?.message || "{}");
        check("Live location saved with an end time (~15 min)", live.error === "False" && Math.abs(new Date(lv.live_until) - Date.now() - 15 * 60000) < 60000, JSON.stringify(lv));
        // Moving: A's device sends a new position; B (in the chat) receives it live; C (not the sender) cannot move it
        const { io } = require(path.join(__dirname, "../../Web/node_modules/socket.io-client"));
        const sock = async (login) => { const s = io(API, { transports: ["websocket"] }); await new Promise((r) => s.on("connect", r)); s.emit("active", { id: login.id, token: login.token }); await sleep(400); return s; };
        const sa2 = await sock(A.login), sb2 = await sock(B.login);
        sb2.emit("chat_join_room", { conversation_id: conv.id });
        await sleep(400);
        const got = new Promise((r) => { sb2.on("chat_live_location", r); setTimeout(() => r(null), 5000); });
        sa2.emit("live_location_update", { message_id: live.data.id, lat: 23.0400, lng: 72.6000, accuracy: 8 });
        const upd = await got;
        check("Live location: B sees A's new position", upd?.location?.lat === 23.04 && upd?.location?.lng === 72.6, JSON.stringify(upd));
        const quiet = new Promise((r) => { sb2.once("chat_live_location", r); setTimeout(() => r(null), 2000); });
        sb2.emit("live_location_update", { message_id: live.data.id, lat: 10, lng: 10 });
        check("Live location: only the sender can move it", (await quiet) === null);
        const stopped = new Promise((r) => { sb2.once("chat_live_location", r); setTimeout(() => r(null), 5000); });
        sa2.emit("live_location_stop", { message_id: live.data.id });
        const st = await stopped;
        check("Live location: stop sharing ends it for everyone", st?.location?.stopped === true, JSON.stringify(st));
        sa2.close(); sb2.close();
        if (SHOTS) {
            await A.page.ev(`(location.hash = '#/GBTConnect', true)`); await sleep(2500);
            await A.page.ev(`(() => { const el = [...document.querySelectorAll('button, [role="button"], li')].find((x) => /Test Manager|T_MANAGER/i.test(x.textContent) && x.closest('aside, nav, ul, div')); el?.click(); return !!el; })()`);
            await sleep(2500); await shot(A, "4-chat");
            await A.page.ev(`(document.querySelector('[aria-label="Attach"]')?.click(), true)`); await sleep(600); await shot(A, "5-attach-menu");
        }
    } finally {
        for (const b of [A, B]) { try { b.page.close(); } catch (e) { /* ignore */ } b.proc.kill(); }
        await sleep(800);
        for (const b of [A, B]) { try { fs.rmSync(b.profile, { recursive: true, force: true }); } catch (e) { /* ignore */ } }
    }
    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
