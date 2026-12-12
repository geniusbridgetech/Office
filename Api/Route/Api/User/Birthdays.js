const { excuteQuery } = require("../../../Database/db");
const CT = require("../../../Utils/CompanyTime");

/*
 * Birthdays coming up (the app shows a full-screen wish for them at a random time of the day).
 * Staff only (Admin, HR, Manager, Recruiter, Calling): candidates neither see these nor are shown.
 * Sends name, id and how many days are left: never the birth year or age.
 */
const STAFF = [1, 2, 3, 4, 6];
const AHEAD = 5;   // from 5 days before the birthday up to the day itself

const pad = (n) => String(n).padStart(2, "0");
const isLeap = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
/** Days from `today` (YYYY-MM-DD) to the next time this month-day comes round (0 = today). 29 Feb is kept on 28 Feb in other years. */
const daysUntil = (today, month, day) => {
    const [y] = today.split("-").map(Number);
    const t0 = Date.parse(`${today}T00:00:00Z`);
    for (const year of [y, y + 1]) {
        const d = month === 2 && day === 29 && !isLeap(year) ? 28 : day;
        const at = Date.parse(`${year}-${pad(month)}-${pad(d)}T00:00:00Z`);
        if (at >= t0) return Math.round((at - t0) / 86400000);
    }
    return 999;
};

const GetUpcomingBirthdays = async (req, reply) => {
    try {
        if (!STAFF.includes(Number(req.userdata?.type))) return reply.send({ error: "False", data: { today: null, birthdays: [] } });
        const today = await CT.companyToday();
        let rows = [];
        try {
            rows = await excuteQuery(
                `SELECT id, name, MONTH(dob) AS m, DAY(dob) AS d FROM user
                  WHERE dob IS NOT NULL AND status = 1 AND type IN (${STAFF.join(",")})`, []);
        } catch { rows = []; }   // no date of birth column yet: nobody has one
        const birthdays = (rows || [])
            .map((r) => ({ id: r.id, name: r.name, days: daysUntil(today, Number(r.m), Number(r.d)), me: Number(r.id) === Number(req.userdata.id) }))
            .filter((b) => b.days <= AHEAD)
            .sort((a, b) => a.days - b.days || String(a.name).localeCompare(String(b.name)));
        return reply.send({ error: "False", data: { today, birthdays } });
    } catch (err) {
        console.error("GetUpcomingBirthdays:", err.message);
        return reply.code(500).send({ error: "True", message: "Could not load birthdays." });
    }
};

module.exports = { GetUpcomingBirthdays, daysUntil };
