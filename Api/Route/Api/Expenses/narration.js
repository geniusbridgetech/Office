/**
 * Expense details in accounting style ("narration"): bank text and run-together words become clear entries.
 *   "Teaexpenses"                         → "Tea Expenses"
 *   "Salary Aug 2026"                     → "Salary – August 2026"
 *   "BLKIFT/OnscreenPayment/Salary Aug 2026" → "Salary – August 2026 (bulk transfer)"
 *   "POS-VISA/RAZ*IDFC FIRST Bank/625006672505/Mumbai MH/06:30:04"
 *                                         → "Card payment (Visa) – Razorpay, IDFC First Bank, Mumbai · Ref 625006672505"
 * Reference numbers are always kept. Text that is already clear is left as it is (only spacing and capitals).
 */
const MONTHS = { jan: "January", feb: "February", mar: "March", apr: "April", may: "May", jun: "June", jul: "July", aug: "August", sep: "September", sept: "September", oct: "October", nov: "November", dec: "December" };
const ACRONYMS = new Set(["TDS", "GST", "CA", "DSC", "PC", "RO", "INC", "IDFC", "AI", "HP", "LTD", "PVT", "UPI", "NEFT", "RTGS", "IMPS", "POS", "ATM", "CRM", "HDFC", "ICICI", "SBI", "IT", "HR", "USD", "INR", "MH", "GJ", "DL"]);
/** Words that are written together in the sheet. */
const GLUED = [
    [/tea\s*expenses?/i, "Tea Expenses"], [/tea\s*expense\b/i, "Tea Expenses"],
    [/water\s*expenses?/i, "Water Expenses"],
    [/pc\s*expenses?/i, "PC Expenses"],
    [/office\s*rent/i, "Office Rent"],
    [/office\s*supply\s*mobile/i, "Office Supplies – Mobile Phones"],
    [/office\s*supply|office\s*supplies/i, "Office Supplies"],
    [/c(?:o|u)nsult(?:a|e)nt\s*fees?/i, "Consultant Fees"],
    [/^ca\s*fees?$/i, "CA Fees"],
    [/^cafees$/i, "CA Fees"],
    [/diwali\s*gifts?\s*for\s*employees?/i, "Diwali Gifts for Employees"],
    [/ro\s*repair/i, "RO Repair"],
    [/laptop\s*repair/i, "Laptop Repair"],
    [/^fix(?:ed)?\s*assets?$/i, "Fixed Assets Purchase"],
    [/internet\s*recharge\s*expense/i, "Internet Recharge"],
    [/internet\s*(?:expense|bill)/i, "Internet Expenses"],
    [/airtel\s*broadband\s*bill/i, "Internet Expenses (Airtel Broadband)"],
    [/(?:office\s*)?electricity\s*bill/i, "Electricity Bill"],
    [/utho\s*server\s*bill/i, "Server Hosting – Utho"],
    [/hostinger\s*bil+/i, "Web Hosting – Hostinger"],
    [/google\s*workspace(?:\s*cybs)?/i, "Google Workspace Subscription"],
    [/google\s*play(?:\s*service)?/i, "Google Play Services"],
    [/^claude\s*sub$/i, "Claude – Software Subscription"],
    [/billing\s*app\s*subscription/i, "Billing Software Subscription"],
    [/linkedin\s*job\s*post/i, "LinkedIn Job Posting"],
    [/form\s*inc\s*20a\s*fees/i, "ROC Filing Fees – Form INC-20A"],
    [/^dsc\s*(\d+)?\s*fees$/i, "DSC Fees"],
    [/^dsc\s*expenses$/i, "DSC Charges"],
    [/^crm\s*fees$/i, "CRM Development Fees"],
    [/fuel\s*expense\s*car\s*(\d)/i, "Fuel – Car $1"],
    [/^car\s*fuel$/i, "Fuel – Car"],
    [/food\s*expenses?/i, "Food Expenses"],
    [/office\s*food\s*expense/i, "Office Food Expenses"],
    [/mobile\s*expense/i, "Mobile Phones Purchase"],
    [/incentives?\s*to\s*employees?/i, "Employee Incentives"],
    [/^fun\s*friday$/i, "Staff Welfare – Fun Friday"],
    [/^box\s*cricket$/i, "Staff Welfare – Box Cricket"],
    [/^amazon\s*in$/i, "Amazon India"],
];
const SMALL = new Set(["and", "of", "for", "in", "to", "on", "the", "via"]);

const titleWord = (w) => {
    const core = w.replace(/[^A-Za-z]/g, "");
    if (!core) return w;
    if (ACRONYMS.has(core.toUpperCase())) return w.toUpperCase();
    if (core === core.toUpperCase() && core.length > 1) return w.charAt(0) + w.slice(1).toLowerCase();
    return w.charAt(0).toUpperCase() + w.slice(1);
};
const tidyCase = (s) => String(s || "").split(/(\s+)/).map((p, i) => (/\s/.test(p) ? p : i > 0 && SMALL.has(p.toLowerCase()) ? p.toLowerCase() : titleWord(p)))
    .join("").replace(/-([a-z])/g, (x, c) => `-${c.toUpperCase()}`);
const monthOf = (w) => MONTHS[String(w || "").toLowerCase().slice(0, 4)] || MONTHS[String(w || "").toLowerCase().slice(0, 3)] || null;

/** "Salary March 2026", "Salary OCT 2026", "Salary pending Sep 2026", "Multiple Salaries in Single Payment May" */
const salary = (t) => {
    let m = /salary\s+(pending\s+)?([a-z]{3,9})\.?\s*(\d{4})?/i.exec(t);
    if (m && monthOf(m[2])) return `Salary${m[1] ? " (balance)" : ""} – ${monthOf(m[2])}${m[3] ? ` ${m[3]}` : ""}`;
    m = /multiple\s+salaries\s+in\s+single\s+payment\s*([a-z]{3,9})?\s*(\d{4})?/i.exec(t);
    if (m) return `Salaries – ${m[1] && monthOf(m[1]) ? `${monthOf(m[1])}${m[2] ? ` ${m[2]}` : ""} ` : ""}(bulk payment)`.replace(" – (", " (");
    if (/final\s+salary\s+(settlement|statement)/i.test(t)) return "Full & Final Settlement";
    return null;
};

/** The narration for an expense. `name` helps for rows such as "Rent TDS". */
function toNarration(details, name) {
    let t = String(details || "").replace(/\s+/g, " ").trim();
    const who = String(name || "").trim();
    if (!t) return t;

    // Card payment (bank statement text)
    let m = /^POS-(VISA|MASTER(?:CARD)?|RUPAY)\/(.+?)\/(\d{6,})\/([^/]*)\/[\d:]+$/i.exec(t);
    if (m) {
        const card = m[1].toUpperCase().startsWith("MASTER") ? "Mastercard" : m[1].toUpperCase() === "RUPAY" ? "RuPay" : "Visa";
        const city = m[4].replace(/\s+[A-Z]{2}$/, "").trim();
        let merchant = m[2].replace(/\s+/g, " ").trim();
        // the bank glues or repeats the city at the end of the shop name ("SONSBHADOHI", "AIRTEL LIMITED NOIDA")
        if (city && merchant.toUpperCase().endsWith(city.toUpperCase())) merchant = merchant.slice(0, -city.length).trim();
        const raz = /^RAZ\*/i.test(merchant);
        merchant = tidyCase(merchant.replace(/^RAZ\*/i, "").replace(/\*/g, " ").trim());
        const shop = raz ? `Razorpay (${merchant})` : merchant;
        const place = city && !raz ? `, ${tidyCase(city)}` : "";
        if (/rent\s*tds/i.test(who)) return `TDS on Office Rent – ${card} card via ${shop} · Ref ${m[3]}`;
        return `Card payment (${card}) – ${shop}${place} · Ref ${m[3]}`;
    }
    // Bulk transfer from the bank screen
    m = /^BLKIFT\/OnscreenPayment\/(.+)$/i.exec(t);
    if (m) {
        const inner = salary(m[1]) || tidyCase(m[1]);
        return `${inner} (bulk transfer)`.replace(" (bulk payment) (bulk transfer)", " (bulk transfer)");
    }
    const s = salary(t);
    if (s) return s;
    for (const [re, out] of GLUED) if (re.test(t)) return t.replace(re, out).replace(/\s+/g, " ").trim();
    // Shop names written in capitals ("AMAZON IN", "SAINIK SEVA SERVICES")
    if (t === t.toUpperCase() && /[A-Z]{3}/.test(t)) return tidyCase(t);
    return t.charAt(0).toUpperCase() + t.slice(1);
}

module.exports = { toNarration };
