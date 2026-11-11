/**
 * Adds 4 demo candidates (Marketing step, full application profiles, PDF resumes) for trying the
 * GBT Apply Assistant Chrome extension. LOCAL TEST SERVER ONLY — it refuses to run against anything else.
 *
 *   DB_DATABASE=gbt_test PORT=2101 node index.js            (in another terminal)
 *   node tests/seed-demo-candidates.js                       (assigns them to DEVANG)
 *   DEMO_RECRUITER=PRITI node tests/seed-demo-candidates.js  (assign to someone else)
 *
 * Safe to run again: existing demo candidates are updated, not duplicated.
 */
const fs = require("fs");
const path = require("path");

const BASE = process.env.API_URL || "http://127.0.0.1:2101";
if (!/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(BASE)) {
    console.error(`Refusing to add demo data to ${BASE}. This script is for a local test server only.`);
    process.exit(1);
}
const ENTRY = "bc21e6484530fc9d0313cb816b733396";
const creds = JSON.parse(fs.readFileSync(path.join(__dirname, ".test-accounts.json"), "utf8"));
const RECRUITER = (process.env.DEMO_RECRUITER || "DEVANG").toUpperCase();

const post = async (url, data, h = {}) => {
    const r = await fetch(BASE + url, { method: "POST", headers: { "Content-Type": "application/json", EntryKey: ENTRY, ...h }, body: JSON.stringify({ data }) });
    let b = {}; try { b = await r.json(); } catch (e) { }
    return { status: r.status, body: b };
};

/** A small, valid one-page PDF resume (Helvetica text only). */
function resumePdf(lines) {
    const esc = (t) => String(t).replace(/[\\()]/g, (c) => "\\" + c);
    let y = 760;
    const ops = lines.map(([text, size = 11, gap = 16]) => {
        const op = `BT /F1 ${size} Tf 56 ${y} Td (${esc(text)}) Tj ET`;
        y -= gap;
        return op;
    }).join("\n");
    const objs = [
        "<< /Type /Catalog /Pages 2 0 R >>",
        "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
        `<< /Length ${Buffer.byteLength(ops)} >>\nstream\n${ops}\nendstream`,
        "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ];
    let pdf = "%PDF-1.4\n";
    const offsets = [];
    objs.forEach((o, i) => { offsets.push(Buffer.byteLength(pdf)); pdf += `${i + 1} 0 obj\n${o}\nendobj\n`; });
    const xref = Buffer.byteLength(pdf);
    pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => String(o).padStart(10, "0") + " 00000 n \n").join("")}`;
    pdf += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
    return "data:application/pdf;base64," + Buffer.from(pdf).toString("base64");
}

const DEMO = [
    {
        name: "Aarav Shah (Demo)", job_role: "Java Developer", visa: "H1B", phone: "(469) 555-0101", email: "aarav.demo@example.com",
        profile: {
            first_name: "Aarav", last_name: "Shah", email: "aarav.demo@example.com", phone: "(469) 555-0101",
            address_line: "1200 Main St Apt 410", city: "Dallas", county: "Dallas", state: "TX", zip: "75201", country: "United States",
            visa_status: "H1B", job_title: "Senior Java Developer", years_experience: "8", current_employer: "Northwind Tech", current_title: "Java Developer",
            currently_employed: "Yes", reason_for_change: "Looking for larger-scale microservices work", notice_period: "2 weeks",
            masters_degree: "MS Computer Science", masters_field: "Computer Science", masters_university: "University of Texas at Dallas", masters_start: "2014-08", masters_end: "2016-05",
            bachelors_degree: "B.Tech", bachelors_field: "Information Technology", bachelors_university: "Gujarat University", bachelors_start: "2010-07", bachelors_end: "2014-05",
            work_mode: "Remote, Hybrid", willing_to_relocate: "Yes", availability: "2 weeks after offer", willing_to_travel: "Yes", travel_percent: "25%", drivers_license: "Yes",
            expected_salary_annual: "135000", expected_salary_hourly: "65", linkedin_url: "https://www.linkedin.com/in/aarav-shah-demo",
        },
        resume: ["Aarav Shah", "Senior Java Developer  |  Dallas, TX  |  aarav.demo@example.com  |  (469) 555-0101", "",
            "SUMMARY", "8 years building Java / Spring Boot microservices on AWS for fintech and retail.", "",
            "EXPERIENCE", "Northwind Tech - Java Developer (2019 - present)", "  - Spring Boot services handling 40M requests/day; Kafka, PostgreSQL, Kubernetes",
            "Contoso Retail - Software Engineer (2016 - 2019)", "  - Order platform migration from monolith to microservices", "",
            "EDUCATION", "MS Computer Science - University of Texas at Dallas (2016)", "B.Tech Information Technology - Gujarat University (2014)", "",
            "SKILLS", "Java 17, Spring Boot, Kafka, AWS, Docker, Kubernetes, PostgreSQL, React"],
    },
    {
        name: "Meera Iyer (Demo)", job_role: "Data Engineer", visa: "GC", phone: "(512) 555-0102", email: "meera.demo@example.com",
        profile: {
            first_name: "Meera", last_name: "Iyer", email: "meera.demo@example.com", phone: "(512) 555-0102",
            address_line: "88 Congress Ave", city: "Austin", state: "TX", zip: "78701", country: "United States",
            visa_status: "GC", job_title: "Data Engineer", years_experience: "6", current_employer: "Fabrikam Analytics", current_title: "Data Engineer",
            currently_employed: "Yes", notice_period: "3 weeks",
            masters_degree: "MS Data Science", masters_field: "Data Science", masters_university: "Texas A&M University", masters_end: "2018-05",
            bachelors_degree: "B.E.", bachelors_field: "Computer Engineering", bachelors_university: "Anna University", bachelors_end: "2016-05",
            work_mode: "Remote", willing_to_relocate: "No", availability: "3 weeks", willing_to_travel: "No", drivers_license: "Yes",
            gender: "Female", expected_salary_annual: "140000", linkedin_url: "https://www.linkedin.com/in/meera-iyer-demo",
        },
        resume: ["Meera Iyer", "Data Engineer  |  Austin, TX  |  meera.demo@example.com  |  (512) 555-0102", "",
            "SUMMARY", "6 years designing batch and streaming data pipelines (Spark, Airflow, Snowflake).", "",
            "EXPERIENCE", "Fabrikam Analytics - Data Engineer (2020 - present)", "  - Airflow + Spark pipelines, 3 TB/day into Snowflake; dbt models",
            "Litware Health - Junior Data Engineer (2018 - 2020)", "", "EDUCATION", "MS Data Science - Texas A&M University (2018)", "",
            "SKILLS", "Python, SQL, Spark, Airflow, dbt, Snowflake, AWS Glue, Kafka"],
    },
    {
        name: "Rohan Desai (Demo)", job_role: "QA Automation Engineer", visa: "STEM OPT", phone: "(201) 555-0103", email: "rohan.demo@example.com",
        profile: {
            first_name: "Rohan", last_name: "Desai", email: "rohan.demo@example.com", phone: "(201) 555-0103",
            address_line: "30 Hudson St", city: "Jersey City", state: "NJ", zip: "07302", country: "United States",
            visa_status: "STEM OPT", job_title: "QA Automation Engineer", years_experience: "3", current_employer: "Tailspin Software", current_title: "QA Engineer",
            currently_employed: "Yes",
            masters_degree: "MS Information Systems", masters_field: "Information Systems", masters_university: "Stevens Institute of Technology", masters_end: "2023-05",
            work_mode: "Remote, Hybrid, Onsite", willing_to_relocate: "Yes", availability: "Immediately", willing_to_travel: "Yes", travel_percent: "50%",
            expected_salary_annual: "95000", expected_salary_hourly: "48", linkedin_url: "https://www.linkedin.com/in/rohan-desai-demo",
        },
        resume: ["Rohan Desai", "QA Automation Engineer  |  Jersey City, NJ  |  rohan.demo@example.com", "",
            "SUMMARY", "3 years of test automation with Selenium, Cypress and REST Assured in CI pipelines.", "",
            "EXPERIENCE", "Tailspin Software - QA Engineer (2023 - present)", "", "EDUCATION", "MS Information Systems - Stevens Institute of Technology (2023)", "",
            "SKILLS", "Selenium, Cypress, Playwright, Java, TestNG, REST Assured, Jenkins, JIRA"],
    },
    {
        name: "Emily Carter (Demo)", job_role: "Business Analyst", visa: "USC", phone: "(312) 555-0104", email: "emily.demo@example.com",
        profile: {
            first_name: "Emily", last_name: "Carter", preferred_name: "Em", email: "emily.demo@example.com", phone: "(312) 555-0104",
            address_line: "500 W Madison St", city: "Chicago", state: "IL", zip: "60661", country: "United States",
            visa_status: "USC", job_title: "Business Analyst", years_experience: "5", current_employer: "Adventure Works", current_title: "Business Analyst",
            currently_employed: "No", reason_for_change: "Contract ended",
            bachelors_degree: "BBA", bachelors_field: "Information Systems", bachelors_university: "University of Illinois Chicago", bachelors_end: "2019-05",
            work_mode: "Hybrid, Onsite", willing_to_relocate: "No", availability: "Immediately", drivers_license: "Yes",
            veteran_status: "I am not a protected veteran", expected_salary_annual: "98000", linkedin_url: "https://www.linkedin.com/in/emily-carter-demo",
        },
        resume: ["Emily Carter", "Business Analyst  |  Chicago, IL  |  emily.demo@example.com", "",
            "SUMMARY", "5 years gathering requirements and running UAT for ERP and CRM projects.", "",
            "EXPERIENCE", "Adventure Works - Business Analyst (2021 - 2026)", "Wide World Importers - Junior BA (2019 - 2021)", "",
            "EDUCATION", "BBA Information Systems - University of Illinois Chicago (2019)", "", "SKILLS", "SQL, Power BI, JIRA, Visio, Agile / Scrum, UAT"],
    },
];

(async () => {
    const login = await post("/login", { server: "GBT", username: "T_ADMIN", password: creds.password });
    if (login.body.error !== "False") throw new Error("Could not sign in as T_ADMIN: " + login.body.message);
    const A = { id: String(login.body.id), token: login.body.token, username: login.body.username };

    const users = (await post("/getUsers", {}, A)).body.data || [];
    const rec = users.find((u) => String(u.username).toUpperCase() === RECRUITER);
    if (!rec) throw new Error(`No user ${RECRUITER} in this database`);

    const existing = ((await post("/getPipeline", { search: "(Demo)" }, A)).body.data?.candidates) || [];
    for (const d of DEMO) {
        let id = existing.find((c) => c.name === d.name)?.id;
        if (!id) {
            const r = await post("/createPipelineCandidate", { name: d.name, phone: d.phone, email: d.email, job_role: d.job_role, visa: d.visa, notes: "Demo candidate for testing the Apply Assistant" }, A);
            if (r.body.error !== "False") throw new Error(`create ${d.name}: ${r.body.message}`);
            id = r.body.data.id;
        }
        const safeName = d.name.replace(/\s*\(Demo\)/, "").replace(/\s+/g, "_");
        await post("/updatePipelineCandidate", {
            id, deal_amount: 1500, currency: "USD", agreement_signed: 1, resume_url: resumePdf(d.resume.map((t, i) => (i === 0 ? [t, 18, 22] : /^[A-Z]{4,}$/.test(t) ? [t, 12, 18] : [t]))),
            resume_name: `${safeName}_Resume.pdf`, marketing_email: d.email, linkedin_url: d.profile.linkedin_url,
        }, A);
        for (const st of ["COMPLIANCE", "RESUME", "MARKETING"]) await post("/movePipelineCandidate", { id, to_stage: st }, A);
        await post("/assignRecruiter", { id, recruiter_id: rec.id }, A);
        const p = await post("/saveApplyProfile", { candidate_id: id, profile: d.profile }, A);
        console.log(`${p.body.error === "False" ? "OK " : "ERR"} ${d.name.padEnd(24)} ${d.visa.padEnd(9)} → ${rec.name || rec.username}  (profile ${p.body.data?.completeness ?? "?"}%)`);
    }
    console.log(`\nDone. Sign in to the extension as ${rec.username} with server ${BASE.replace("127.0.0.1", "localhost")}`);
})().catch((e) => { console.error(e.message); process.exit(1); });
