/**
 * Removes the sample people that came with the original code (Resumes + Marketing demo rows) and the
 * pipeline rows that were made for them. Only rows matching the samples exactly (code + name + email)
 * are deleted, so real records are never touched. Safe to run on every start.
 */
const { excuteQuery } = require("../../../Database/db");

const SAMPLE_PEOPLE = [
    ["CAN-3011", "Aditya Sharma", "aditya.sharma.dev@gmail.com"],
    ["CAN-3012", "Ananya Verma", "ananya.v.design@outlook.com"],
    ["CAN-3013", "Rohit Deshmukh", "rohit.deshmukh@gmail.com"],
    ["CAN-3014", "Pooja Nair", "pooja.nair.hr@gmail.com"],
    ["CAN-3015", "Manish Joshi", "manish.joshi.sales@gmail.com"],
];

const removeSampleData = async () => {
    let people = 0, marketing = 0, pipeline = 0;
    for (const [code, name, email] of SAMPLE_PEOPLE) {
        const rows = await excuteQuery("SELECT id FROM candidate_resumes WHERE cand_code = ? AND name = ? AND email = ?", [code, name, email]).catch(() => []);
        // Marketing sample rows for this person
        const mk = await excuteQuery("DELETE FROM resume_marketing_history WHERE cand_code = ? AND candidate_name = ? AND candidate_email = ?", [code, name, email]).catch(() => ({}));
        marketing += mk.affectedRows || 0;
        for (const r of rows || []) {
            // Pipeline rows created only for the sample (not from a Sales entry)
            const pr = await excuteQuery("SELECT id FROM pipeline_candidates WHERE resume_candidate_id = ? AND sales_lead_id IS NULL", [r.id]).catch(() => []);
            for (const p of pr || []) {
                for (const t of ["pipeline_events", "pipeline_payments", "pipeline_bgc"]) await excuteQuery(`DELETE FROM ${t} WHERE candidate_id = ?`, [p.id]).catch(() => { });
                await excuteQuery("DELETE FROM resume_marketing_history WHERE pipeline_id = ? AND cand_code = ?", [p.id, code]).catch(() => { });
                await excuteQuery("DELETE FROM pipeline_candidates WHERE id = ?", [p.id]);
                pipeline++;
            }
            await excuteQuery("DELETE FROM candidate_resumes WHERE id = ?", [r.id]);
            people++;
        }
    }
    return { people, marketing, pipeline };
};

module.exports = { removeSampleData, SAMPLE_PEOPLE };
