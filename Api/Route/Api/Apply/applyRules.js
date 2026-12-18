/**
 * Apply Assistant rules with no database dependency (shared by the API and the tests):
 * profile fields, visa-based derived answers and the seed question bank.
 */
// Credential-form fields that make up a candidate's application profile
const PROFILE_FIELDS = [
    "first_name", "last_name", "preferred_name", "email", "phone",
    "address_line", "city", "county", "state", "zip", "country",
    "date_of_birth", "gender", "race", "veteran_status", "disability_status",
    "visa_status", "first_us_entry", "sponsorship_override",
    "job_title", "years_experience", "current_employer", "current_title", "currently_employed", "reason_for_change", "notice_period",
    "masters_degree", "masters_field", "masters_start", "masters_end", "masters_university", "masters_university_zip",
    "bachelors_degree", "bachelors_field", "bachelors_start", "bachelors_end", "bachelors_university", "bachelors_university_zip",
    "other_courses", "work_mode", "willing_to_relocate", "availability",
    "previous_salary", "expected_salary_annual", "expected_salary_hourly",
    "willing_to_travel", "travel_percent", "drivers_license",
    "linkedin_url", "portfolio_url", "career_advisor", "notes",
    // Automation: the candidate has authorized GBT to submit applications and accept application terms for them
    "auto_submit_consent", "auto_submit_consent_date",
    // Auto Apply: Claude writes a new CV / a cover letter for each job ("No" turns it off; blank = on)
    "tailor_cv", "cover_letter",
];

const NO_SPONSORSHIP = ["USC", "GC", "US CITIZEN", "GREEN CARD"];

/** Answers worked out from the profile (never blanket defaults). */
const deriveAnswers = (p) => {
    const visa = String(p.visa_status || "").toUpperCase().trim();
    const citizenOrGc = NO_SPONSORSHIP.includes(visa);
    const override = String(p.sponsorship_override || "").toUpperCase();
    const needsSponsorship = override === "YES" ? "Yes" : override === "NO" ? "No" : visa ? (citizenOrGc ? "No" : "Yes") : "";
    const modes = String(p.work_mode || "").toLowerCase();
    const yn = (b) => (b ? "Yes" : "No");
    const fullName = [p.first_name, p.last_name].filter(Boolean).join(" ");
    return {
        full_name: fullName,
        display_name: p.preferred_name || fullName,
        work_authorized: visa ? "Yes" : "",
        needs_sponsorship: needsSponsorship,
        authorized_without_sponsorship: needsSponsorship ? (needsSponsorship === "No" ? "Yes" : "No") : "",
        us_person: visa ? yn(citizenOrGc) : "",
        work_authorization_type: { USC: "U.S. Citizen", GC: "Green Card (Permanent Resident)" }[visa] || p.visa_status || "",
        // "If you need sponsorship, which type?" — the visa when sponsorship is needed, otherwise not applicable
        sponsorship_type: needsSponsorship === "Yes" ? (p.visa_status || "") : needsSponsorship === "No" ? "Not applicable" : "",
        highest_degree: p.masters_degree ? "Master's Degree" : p.bachelors_degree ? "Bachelor's Degree" : "",
        latest_university: p.masters_university || p.bachelors_university || "",
        has_bachelors: p.bachelors_degree || p.masters_degree ? "Yes" : "",
        remote_ok: modes ? yn(modes.includes("remote")) : "",
        hybrid_ok: modes ? yn(modes.includes("hybrid") || modes.includes("relocat") || modes.includes("on-site") || modes.includes("onsite")) : "",
        onsite_ok: modes ? yn(modes.includes("on-site") || modes.includes("onsite") || modes.includes("relocat")) : "",
        location: [p.city, p.state].filter(Boolean).join(", "),
        gender_answer: p.gender || "I decline to answer",
        race_answer: p.race || "I decline to answer",
        veteran_answer: p.veteran_status || "I am not a protected veteran",
        disability_answer: p.disability_status || "I do not want to answer",
    };
};

/**
 * Question bank seeded from the team's application question files.
 * keywords: phrases separated by "|" (matched case-insensitively; ".*" allowed).
 * answer: text with {placeholders} from the profile / derived answers. Higher priority wins.
 */
const SEED_ANSWERS = [
    // Work authorization & visa — always from the candidate's visa status
    ["Work authorization", 90, "without (employer )?sponsorship|without (the need for )?(visa )?sponsorship", "Are you authorized to work in the U.S. without employer sponsorship?", "{authorized_without_sponsorship}"],
    ["Work authorization", 85, "require.*sponsorship|need.*sponsorship|sponsorship now or|sponsorship.*future|h-?1b sponsorship|immigration support|transfer.*visa", "Will you now or in the future require visa sponsorship?", "{needs_sponsorship}"],
    ["Work authorization", 80, "u\\.?s\\.? person|export control", "Are you a U.S. person for export-control purposes?", "{us_person}"],
    ["Work authorization", 75, "type of .*work authorization|work authorization (status|type)|current (immigration|visa) status", "What type of U.S. work authorization do you hold?", "{work_authorization_type}"],
    ["Work authorization", 70, "legally authorized|authorized to work|eligible to work|work authorization|unrestricted authorization|eligib.* for any u\\.?s|proof.*(eligib|authoriz)|documentation.*eligib|citizen, permanent resident", "Are you legally authorized to work in the United States?", "{work_authorized}"],
    // Screening & background
    ["Background & screening", 60, "background (check|screening)|criminal background|employment verification|education verification|identity verification|pre-?employment screening|reference check|drug (test|screen)|contingent on screening|documents needed for onboarding", "Would you consent to a background check and verification?", "Yes"],
    // Relationships & history with the company
    ["Company history", 60, "relative|close friend|family member.*employ|referred|referral|employee refer", "Do you have relatives working for the company / were you referred?", "No"],
    ["Company history", 60, "previously applied|applied (to|with) (us|our company|the company) before|filled out an application", "Have you previously applied to our company?", "No"],
    ["Company history", 60, "(ever )?worked for (this|the|our) company|former employee|worked for .* affiliates", "Have you ever worked for this company before?", "No"],
    ["Company history", 60, "non-?compete|employment agreement|restrict.*performing", "Are you subject to a non-compete agreement?", "No"],
    ["Company history", 55, "owner or employee of any outside company|real estate agent|shareholder", "Are you an owner/employee of a related outside company?", "No"],
    ["Company history", 50, "how did you hear|where did you (hear|find|learn)|source of (this )?application", "How did you hear about this job?", "LinkedIn"],
    // Age & ability
    ["Eligibility", 55, "at least 1[68]|over (the age of )?1[68]|18 years|16 years", "Are you at least 18 years of age?", "Yes"],
    ["Eligibility", 50, "essential (duties|functions)|with or without reasonable accommodation", "Can you perform the essential duties with or without accommodation?", "Yes"],
    // Work history
    ["Work history", 50, "current(ly)? employ(er|ed by)|who is your (current )?employer|name of (your )?(current|most recent) employer", "Who is your current employer?", "{current_employer}"],
    ["Work history", 50, "are you currently employed|currently working", "Are you currently employed?", "{currently_employed}"],
    ["Work history", 50, "current (job )?title|most recent (position|title|role)", "What is your current job title?", "{current_title}"],
    ["Work history", 50, "why are you (looking|leaving)|why did you leave|reason for (leaving|change)|new opportunity", "Why are you looking for a new opportunity?", "{reason_for_change}"],
    ["Work history", 45, "contact your (current )?employer", "Can we contact your current employer?", "Yes"],
    ["Work history", 45, "years of (industry |relevant |professional |total )?experience|how many years", "How many years of industry experience do you have?", "{years_experience}"],
    ["Work history", 40, "notice period|when can you start|start date|earliest (start|available)", "When can you start?", "{notice_period}"],
    // Education
    ["Education", 45, "highest (level of )?(degree|education)", "What is the highest degree you have completed?", "{highest_degree}"],
    ["Education", 45, "4[- ]year (university|degree)|bachelor'?s degree", "Did you graduate from a 4-year university?", "{has_bachelors}"],
    ["Education", 40, "which (university|school|college)|name of (the )?(university|school|college)|university attended", "Which university did you graduate from?", "{latest_university}"],
    // Location, relocation, remote
    ["Location & remote", 50, "willing to relocate|open to relocat|relocate (for|anywhere)|relocation", "Are you willing to relocate for this role?", "{willing_to_relocate}"],
    ["Location & remote", 45, "fully remote|remote(ly)? full[- ]time|comfortable working remote|work remotely", "Are you comfortable working remotely full-time?", "{remote_ok}"],
    ["Location & remote", 45, "hybrid", "Are you willing to work in a hybrid arrangement?", "{hybrid_ok}"],
    ["Location & remote", 45, "onsite five days|on-?site.*(5|five) days|work (on-?site|in (the )?office)", "Can you work onsite five days per week?", "{onsite_ok}"],
    ["Location & remote", 40, "commut|able to work in the location|within commuting", "Can you commute to / work in the listed location?", "Yes"],
    ["Location & remote", 40, "where are you (currently )?located|city and state|current location|currently reside", "Where are you currently located?", "{location}"],
    ["Location & remote", 35, "time zone|home office|internet connection|quiet.*workspace|distributed team|onsite meetings|in-person (team )?meetings|client sites", "Remote-work readiness questions", "Yes"],
    // Travel
    ["Travel", 45, "percentage of travel|travel percentage|% (of )?travel", "What percentage of travel are you comfortable with?", "{travel_percent}"],
    ["Travel", 40, "driver'?s licen[cs]e", "Do you have a valid driver's license?", "{drivers_license}"],
    ["Travel", 35, "travel", "Are you willing to travel for this position?", "{willing_to_travel}"],
    // Compensation
    ["Compensation", 50, "hourly rate|per hour|hourly pay", "What hourly rate are you seeking?", "{expected_salary_hourly}"],
    ["Compensation", 45, "previous (annual )?salary|current (annual )?salary|current compensation", "What is your current / previous salary?", "{previous_salary}"],
    ["Compensation", 40, "salary|compensation|pay expectation|desired pay|base pay|minimum acceptable", "What are your salary expectations?", "{expected_salary_annual}"],
    ["Compensation", 35, "accept the (stated )?pay rate|within the posted range|comfortable with the compensation|discuss(ing)? compensation", "Are you comfortable with the posted compensation?", "Yes"],
    // References
    ["References", 40, "reference", "Can you provide professional references?", "After the offer or during BGC"],
    // Voluntary self-identification (candidate's own choice, otherwise decline)
    ["Self-identification", 60, "veteran", "Please confirm your veteran status", "{veteran_answer}"],
    ["Self-identification", 60, "disabilit", "Do you have a disability?", "{disability_answer}"],
    ["Self-identification", 55, "gender|\\bsex\\b", "Gender", "{gender_answer}"],
    ["Self-identification", 55, "race|ethnicity|hispanic|latino", "Race / ethnicity", "{race_answer}"],

    // --- v2/v3: found while testing real Greenhouse and Lever forms (added to existing question banks too)
    ["Company history", 62, "previously (worked|been employed|consulted)|(worked|consulted) (at|for) .{0,60}(before|previously|in the past)|ever (been )?(employed|worked) (by|at|for)|consulted for", "Have you previously worked at or consulted for this company?", "No", 2],
    ["Personal", 55, "name (you'?d|you would) (like|prefer)|preferred (first )?name|what should we call you|name you go by", "What name would you prefer us to use?", "{display_name}", 2],
    ["Company history", 52, "heard about|how (did|do) you (find|learn about|come across)|where did you (see|find|hear)", "Please tell us how you heard about this opportunity.", "LinkedIn", 3],
    ["Personal", 70, "preferred (first |full |last )?name|name (that )?you would like (to be|us to)", "Preferred full name (the name you would like to be referred to as)", "{display_name}", 4],
    ["Company history", 63, "ever,? (or are you currently )?(work(ed|ing)?|been employed) (at|for|by)|currently work (at|for) .{0,40} or (have you )?(ever|previously)", "Have you ever, or are you currently, working at this company?", "No", 4],
    ["Location & remote", 60, "country.{0,40}(reside|residence|live|located)|(reside|live|located).{0,25}\\bcountry", "Please select the country where you currently reside.", "{country}", 4],
    ["Location & remote", 60, "(which|what) (u\\.?s\\.? )?state|state (or|/) province (do|you)|(?<!city (and|&|/) )state do you (currently )?(reside|live)", "What U.S. state do you currently reside in?", "{state}", 4],
    ["Work authorization", 82, "cuba|iran|north korea|syria|crimea|sanctioned (country|countries)", "Do any of these (sanctioned country citizenship / residence) apply to you?", "None of the above", 4],
    ["Work authorization", 88, "(type|kind) of (visa|sponsorship|work authori[sz]ation)( support)? (you|do you|would you)? ?(require|need)|list the type|if (yes|you do require).{0,60}(type|kind|which)", "If you require sponsorship, what type?", "{sponsorship_type}", 4],
    ["Location & remote", 55, "country (of|you) (residence|reside|live)|current country|country do you (currently )?(live|reside)|which country", "What is your current country of residence?", "{country}", 2],
];


module.exports = { PROFILE_FIELDS, NO_SPONSORSHIP, deriveAnswers, SEED_ANSWERS };
