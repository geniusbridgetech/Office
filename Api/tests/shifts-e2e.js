/**
 * Shifts: Admin and HR create shifts and assign them; Managers and Users only see their own;
 * candidates never see shifts; attendance hours follow the assigned shift — against the LOCAL TEST API.
 *
 *   DB_DATABASE=gbt_test PORT=2101 MAIL_DOMAIN=gbt.test node index.js
 *   node tests/shifts-e2e.js            (or API_URL=http://127.0.0.1:2102 node tests/shifts-e2e.js)
 */
const fs = require("fs");
const path = require("path");

const BASE = process.env.API_URL || "http://127.0.0.1:2101";
if (/:2100\b/.test(BASE)) throw new Error("Refusing to run against the real API on port 2100");
const ENTRY = "bc21e6484530fc9d0313cb816b733396";
const creds = JSON.parse(fs.readFileSync(path.join(__dirname, ".test-accounts.json"), "utf8"));

let pass = 0, fail = 0;
const check = (name, cond, extra = "") => { cond ? pass++ : fail++; console.log(`${cond ? "PASS" : "FAIL"}  ${name}${!cond && extra ? "  -> " + extra : ""}`); };
const post = async (url, data, h = {}) => {
    const r = await fetch(BASE + url, { method: "POST", headers: { "Content-Type": "application/json", EntryKey: ENTRY, ...h }, body: JSON.stringify({ data }) });
    return { status: r.status, ...(await r.json().catch(() => ({}))) };
};
const login = async (username, password = creds.password) => {
    const r = await post("/login", { server: "GBT", username, password });
    if (r.error !== "False") throw new Error(`login ${username}: ${r.message}`);
    return { id: r.id, type: r.type, H: { id: String(r.id), token: r.token, username: r.username }, username: r.username };
};
const j = (x) => JSON.stringify(x).slice(0, 220);

(async () => {
    const tag = Date.now().toString(36);
    const admin = await login("T_ADMIN");
    const hr = await login("T_HR");
    const manager = await login("T_MANAGER");
    const sales = await login("T_SALES");
    const made = [];

    // A fresh staff user and a candidate login to work with
    const uname = `SHIFT_${tag}`.toUpperCase();
    const mk = await post("/createUser", { name: `Shift Staff ${tag}`, username: uname, password: "Staff-12345", mobile: "9000000002", type: 4 }, manager.H);
    check("Manager creates a staff user", mk.error === "False", j(mk));
    const staff = await login(uname, "Staff-12345");
    const cname = `SHCAND_${tag}`.toUpperCase();
    await post("/createUser", { name: `Shift Cand ${tag}`, username: cname, password: "Cand-12345", type: 5, email: `shcand_${tag}@example.com` }, manager.H);
    const cand = await login(cname, "Cand-12345");

    // 1. Before any shift: default plan
    let mine = await post("/getMyShift", {}, staff.H);
    check("No shift yet → default plan (18:30 – 03:30)", mine.error === "False" && mine.data.is_default && mine.data.start_time === "18:30" && mine.data.end_time === "03:30", j(mine));

    // 2. Validation
    const badCases = [
        [{ name: "", start_time: "09:00", end_time: "18:00" }, "empty name"],
        [{ name: "X", start_time: "9am", end_time: "18:00" }, "bad time"],
        [{ name: "X", start_time: "09:00", end_time: "09:00" }, "start = end"],
        [{ name: "X", start_time: "09:00", end_time: "18:00", breaks: [{ name: "Out", start: "19:00", end: "19:30" }] }, "break outside shift"],
        [{ name: "X", start_time: "09:00", end_time: "18:00", breaks: [{ name: "A", start: "12:00", end: "13:00" }, { name: "B", start: "12:30", end: "13:30" }] }, "overlapping breaks"],
        [{ name: "X", start_time: "09:00", end_time: "18:00", breaks: Array.from({ length: 6 }, (_, i) => ({ name: `B${i}`, start: `1${i}:00`, end: `1${i}:10` })) }, "too many breaks"],
        [{ name: "X", start_time: "09:00", end_time: "18:00", breaks: "nope" }, "breaks not a list"],
    ];
    for (const [d, why] of badCases) {
        const r = await post("/saveShift", d, admin.H);
        check(`Rejects ${why}`, r.error === "True", j(r));
    }

    // 3. Admin creates an overnight shift (crosses midnight) with 4 breaks
    const night = {
        name: `Night ${tag}`, start_time: "21:00", end_time: "06:00", grace_mins: 10,
        breaks: [
            { name: "Snack", start: "04:00", end: "04:15" }, // listed out of order on purpose
            { name: "Tea", start: "23:00", end: "23:15" },
            { name: "Dinner", start: "01:00", end: "01:45" },
            { name: "Stretch", start: "02:30", end: "02:40" },
        ],
    };
    const c1 = await post("/saveShift", night, admin.H);
    check("Admin creates an overnight shift", c1.error === "False" && c1.data?.id, j(c1));
    const nightId = c1.data?.id; made.push(nightId);
    check("…breaks are put in shift order", c1.data?.breaks?.map((b) => b.name).join(",") === "Tea,Dinner,Stretch,Snack", j(c1.data?.breaks));
    check("…targets: 9h gross, 85m breaks, 455m work", c1.data?.targets?.gross === 540 && c1.data.targets.breakMins === 85 && c1.data.targets.net === 455, j(c1.data?.targets));

    // 4. Managers, Users and candidates cannot create, edit, delete or assign
    for (const [who, u] of [["Manager", manager], ["User", sales], ["Candidate", cand]]) {
        const r = await post("/saveShift", { name: `Nope ${tag}`, start_time: "09:00", end_time: "17:00" }, u.H);
        check(`${who} cannot create a shift`, r.status === 403, j(r));
        check(`${who} cannot edit a shift`, (await post("/saveShift", { ...night, id: nightId, name: "Hacked" }, u.H)).status === 403);
        check(`${who} cannot delete a shift`, (await post("/deleteShift", { id: nightId }, u.H)).status === 403);
        check(`${who} cannot assign a shift`, (await post("/assignShift", { shift_id: nightId, user_ids: [staff.id] }, u.H)).status === 403);
    }
    check("Candidate cannot list shifts", (await post("/getShifts", {}, cand.H)).status === 403);
    check("Candidate has no shift", (await post("/getMyShift", {}, cand.H)).status === 403);

    // 5. Admin assigns the shift to HR, a Manager and the staff user
    const a1 = await post("/assignShift", { shift_id: nightId, user_ids: [staff.id, manager.id, hr.id] }, admin.H);
    check("Admin assigns to HR, Manager and User", a1.error === "False" && a1.data?.changed === 3, j(a1));
    check("Admin cannot assign to a candidate", (await post("/assignShift", { shift_id: nightId, user_ids: [cand.id] }, admin.H)).status === 403);
    check("Admin cannot assign to another admin", (await post("/assignShift", { shift_id: nightId, user_ids: [admin.id] }, admin.H)).status === 403);
    check("Unknown person is rejected", (await post("/assignShift", { shift_id: nightId, user_ids: [99999999] }, admin.H)).error === "True");
    check("Unknown shift is rejected", (await post("/assignShift", { shift_id: 99999999, user_ids: [staff.id] }, admin.H)).error === "True");
    check("Bad ids are rejected", (await post("/assignShift", { shift_id: nightId, user_ids: ["x", -1] }, admin.H)).error === "True");

    mine = await post("/getMyShift", {}, staff.H);
    check("Staff user now sees the new shift", mine.error === "False" && !mine.data.is_default && mine.data.name === night.name && mine.data.start_time === "21:00" && mine.data.breaks.length === 4, j(mine));
    const mgrList = await post("/getShifts", {}, manager.H);
    check("Manager lists only their own shift", mgrList.error === "False" && mgrList.data.can_edit === false && mgrList.data.shifts.length === 1 && mgrList.data.shifts[0].id === nightId, j(mgrList));
    const userList = await post("/getShifts", {}, sales.H);
    check("User with no shift lists nothing", userList.error === "False" && userList.data.shifts.length === 0 && !userList.data.shifts.some((s) => s.users), j(userList));

    const users = await post("/getUsers", {}, admin.H);
    const row = (users.data || []).find((u) => u.id === staff.id);
    check("Users list shows the person's shift", row?.shift_id === nightId && row?.shift_name === night.name && row?.shift_time === "21:00 – 06:00", j(row));

    // 6. HR creates a day shift and assigns it to Managers and Users — but not to HR or Admin
    const c2 = await post("/saveShift", { name: `Day ${tag}`, start_time: "09:00", end_time: "18:00", breaks: [{ name: "Lunch", start: "13:00", end: "14:00" }] }, hr.H);
    check("HR creates a shift", c2.error === "False" && c2.data?.id, j(c2));
    const dayId = c2.data?.id; made.push(dayId);
    const a2 = await post("/assignShift", { shift_id: dayId, user_ids: [staff.id, manager.id] }, hr.H);
    check("HR assigns it to a Manager and a User", a2.error === "False" && a2.data?.changed === 2, j(a2));
    check("HR cannot assign to HR (themselves)", (await post("/assignShift", { shift_id: dayId, user_ids: [hr.id] }, hr.H)).status === 403);
    check("HR cannot assign to Admin", (await post("/assignShift", { shift_id: dayId, user_ids: [admin.id] }, hr.H)).status === 403);
    check("HR can assign an Admin-made shift too", (await post("/assignShift", { shift_id: nightId, user_ids: [manager.id] }, hr.H)).error === "False");
    check("HR cannot edit the Admin's shift", (await post("/saveShift", { ...night, id: nightId, name: "HR edit" }, hr.H)).status === 403);
    check("HR cannot delete the Admin's shift", (await post("/deleteShift", { id: nightId }, hr.H)).status === 403);
    check("HR edits their own shift", (await post("/saveShift", { id: dayId, name: `Day ${tag}`, start_time: "09:00", end_time: "18:00", grace_mins: 15, breaks: [{ name: "Lunch", start: "13:00", end: "14:00" }] }, hr.H)).error === "False");
    check("Admin can edit HR's shift", (await post("/saveShift", { id: dayId, name: `Day ${tag}`, start_time: "09:00", end_time: "18:00", grace_mins: 15, breaks: [{ name: "Lunch", start: "13:00", end: "14:00" }] }, admin.H)).error === "False");
    const hrList = await post("/getShifts", {}, hr.H);
    const hrDay = hrList.data?.shifts?.find((s) => s.id === dayId);
    check("HR's list shows who is on the shift", hrDay && hrDay.users.some((u) => u.id === staff.id) && hrDay.can_modify === true, j(hrDay));
    check("…but never Admin/HR people", hrList.data?.shifts?.every((s) => s.users.every((u) => [3, 4].includes(Number(u.type)))));

    // 7. Attendance hours follow the shift (staff user is on the 09:00 – 18:00 day shift, 15 min grace)
    const save = async (rec) => post("/saveUserAttendance", { records: [{ user_id: staff.id, ...rec }] }, staff.H);
    const get = async (date) => (await post("/getUserAttendance", { date }, staff.H)).data?.find((r) => r.attendance_date === date);
    await save({ attendance_date: "2020-01-06", punch_in: "09:10", punch_out: "18:00", break1_out: "13:00", break1_in: "13:50", shift_hours_mins: 465, total_work_mins: 540 });
    let r1 = await get("2020-01-06");
    check("Day shift: target 480m (9h − 1h lunch), not the 465m default", Number(r1?.shift_hours_mins) === 480 && Number(r1?.total_work_mins) === 540, j(r1));
    check("…09:10 is on time (15 min grace)", r1?.status === "Present", r1?.status);
    check("…worked 480m, due 0", Number(r1?.actual_work_mins) === 480 && Number(r1?.due_mins) === 0, j(r1));
    await save({ attendance_date: "2020-01-07", punch_in: "09:20", punch_out: "18:00" });
    check("…09:20 is late", (await get("2020-01-07"))?.status === "Late");

    // Overnight: switch back to the night shift (21:00 – 06:00, 10 min grace, 4 breaks)
    await post("/assignShift", { shift_id: nightId, user_ids: [staff.id] }, admin.H);
    await save({
        attendance_date: "2020-01-08", punch_in: "21:05", punch_out: "06:00",
        break1_out: "23:00", break1_in: "23:15", break2_out: "01:00", break2_in: "01:45",
        break3_out: "02:30", break3_in: "02:40", break4_out: "04:00", break4_in: "04:15",
    });
    r1 = await get("2020-01-08");
    check("Overnight: 4th break is stored", r1?.break4_out === "04:00" && Number(r1?.break4_mins) === 15, j(r1));
    check("Overnight: breaks 85m, worked 450m, target 455m, due 5m", Number(r1?.total_break_mins) === 85 && Number(r1?.actual_work_mins) === 450 && Number(r1?.shift_hours_mins) === 455 && Number(r1?.due_mins) === 5, j(r1));
    check("Overnight: 21:05 is on time", r1?.status === "Present", r1?.status);
    await save({ attendance_date: "2020-01-09", punch_in: "00:30", punch_out: "06:00" });
    check("Overnight: a start after midnight is late", (await get("2020-01-09"))?.status === "Late");

    // People with no shift keep the old rules (18:30 night shift, 465m target)
    await post("/assignShift", { shift_id: null, user_ids: [staff.id] }, admin.H);
    mine = await post("/getMyShift", {}, staff.H);
    check("Removing the shift → back to the default plan", mine.data?.is_default === true);
    await save({ attendance_date: "2020-01-10", punch_in: "18:30", punch_out: "03:30" });
    r1 = await get("2020-01-10");
    check("Default plan: target 465m, on time at 18:30", Number(r1?.shift_hours_mins) === 465 && r1?.status === "Present", j(r1));

    // 7b. Admin can edit the default plan (people with no shift); nobody else can
    const def = { name: "Default night shift", start_time: "20:00", end_time: "05:00", grace_mins: 5, breaks: [{ name: "Midnight meal", start: "00:00", end: "00:30" }] };
    for (const [who, u] of [["HR", hr], ["Manager", manager], ["User", sales], ["Candidate", cand]]) {
        check(`${who} cannot change the default shift`, (await post("/saveDefaultShift", def, u.H)).status === 403);
    }
    check("Default shift: bad times rejected", (await post("/saveDefaultShift", { ...def, start_time: "25:00" }, admin.H)).error === "True");
    check("Default shift: break outside rejected", (await post("/saveDefaultShift", { ...def, breaks: [{ name: "x", start: "06:00", end: "06:10" }] }, admin.H)).error === "True");
    try {
        const sd = await post("/saveDefaultShift", def, admin.H);
        check("Admin edits the default shift", sd.error === "False" && sd.data?.customized === true && sd.data?.targets?.net === 510, j(sd));
        mine = await post("/getMyShift", {}, staff.H);
        check("…people with no shift now see the edited plan", mine.data?.is_default === true && mine.data?.start_time === "20:00" && mine.data?.breaks?.[0]?.name === "Midnight meal", j(mine));
        const al = await post("/getShifts", {}, admin.H);
        check("…getShifts returns it, and Admin may edit it", al.data?.default_shift?.start_time === "20:00" && al.data?.can_edit_default === true, j(al.data?.default_shift));
        check("…HR sees it but may not edit it", (await post("/getShifts", {}, hr.H)).data?.can_edit_default === false);
        await save({ attendance_date: "2020-01-11", punch_in: "20:03", punch_out: "05:00", break1_out: "00:00", break1_in: "00:30" });
        r1 = await get("2020-01-11");
        check("…attendance uses it: target 510m, on time at 20:03", Number(r1?.shift_hours_mins) === 510 && Number(r1?.total_work_mins) === 540 && r1?.status === "Present", j(r1));
        await save({ attendance_date: "2020-01-12", punch_in: "20:30", punch_out: "05:00" });
        check("…20:30 is late on the edited default", (await get("2020-01-12"))?.status === "Late");
    } finally {
        const rs = await post("/saveDefaultShift", { reset: true }, admin.H);
        check("Admin resets the default shift", rs.error === "False" && rs.data?.customized === false && rs.data?.start_time === "18:30", j(rs));
    }
    mine = await post("/getMyShift", {}, staff.H);
    check("…back to 6:30 PM – 3:30 AM", mine.data?.start_time === "18:30" && mine.data?.customized === false, j(mine));

    // 8. Deleting a shift sends its people back to the default plan
    await post("/assignShift", { shift_id: dayId, user_ids: [staff.id] }, admin.H);
    const del = await post("/deleteShift", { id: dayId }, hr.H);
    check("HR deletes their own shift; its people are unassigned", del.error === "False" && del.data?.unassigned >= 1, j(del));
    check("…and the staff user is on the default plan again", (await post("/getMyShift", {}, staff.H)).data?.is_default === true);
    const del2 = await post("/deleteShift", { id: nightId }, admin.H);
    check("Admin deletes a shift", del2.error === "False", j(del2));
    check("Deleting again → not found", (await post("/deleteShift", { id: nightId }, admin.H)).error === "True");

    // Clean up the test attendance rows
    for (const d of ["2020-01-06", "2020-01-07", "2020-01-08", "2020-01-09", "2020-01-10", "2020-01-11", "2020-01-12"]) {
        const rec = await get(d);
        if (rec?.id) await post("/deleteAttendanceRecord", { id: rec.id }, admin.H);
    }

    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
