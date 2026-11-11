// Run: node Extension/test/matcher.test.js
// Uses real questions from the team's application question files.
const path = require('path');
const M = require('../lib/matcher');
const { deriveAnswers, SEED_ANSWERS } = require(path.join(__dirname, '../../Api/Route/Api/Apply/applyRules'));

const answers = SEED_ANSWERS
  .map(([category, priority, keywords, question, answer], i) => ({ id: i + 1, category, priority, keywords, question, answer }))
  .sort((a, b) => b.priority - a.priority);

const makeValues = (profile) => ({ profile, derived: deriveAnswers(profile), answers });
const base = {
  first_name: 'Asha', last_name: 'Patel', email: 'asha.mkt@gmail.com', phone: '(312) 555-0144', city: 'Dallas', state: 'TX', zip: '75201',
  country: 'United States', linkedin_url: 'https://linkedin.com/in/asha', years_experience: '8', expected_salary_annual: '120000',
  expected_salary_hourly: '60', work_mode: 'Remote, Hybrid', willing_to_relocate: 'Yes', willing_to_travel: 'Yes', travel_percent: '25%',
  drivers_license: 'Yes', current_employer: 'Acme Corp', current_title: 'Java Developer', currently_employed: 'Yes',
  reason_for_change: 'Looking for growth', bachelors_degree: 'B.Tech', bachelors_university: 'Gujarat University',
  masters_degree: 'MS Computer Science', masters_university: 'University of Texas at Dallas',
};
const h1b = makeValues({ ...base, visa_status: 'H1B' });
const gc = makeValues({ ...base, visa_status: 'GC' });

let pass = 0, fail = 0;
const check = (name, got, want) => {
  const ok = got === want;
  ok ? pass++ : fail++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `  -> got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`}`);
};
const ans = (label, values, extra = {}) => M.decide({ label, isLong: label.length > 45, ...extra }, values).answer;
const kind = (label, values, extra = {}) => M.decide({ label, isLong: label.length > 45, ...extra }, values).kind;

// --- Work authorization follows the visa (never a blanket Yes)
const sponsorQ = 'Will you now or in the future require sponsorship (e.g., H-1B visa) for employment in the United States?';
check('H1B → needs sponsorship = Yes', ans(sponsorQ, h1b), 'Yes');
check('GC → needs sponsorship = No', ans(sponsorQ, gc), 'No');
const withoutQ = 'Are you authorized to work in the U.S. without employer sponsorship?';
check('H1B → authorized without sponsorship = No', ans(withoutQ, h1b), 'No');
check('GC → authorized without sponsorship = Yes', ans(withoutQ, gc), 'Yes');
check('Legally authorized (any valid visa) = Yes', ans('Are you legally authorized to work in the United States for any employer?', h1b), 'Yes');
check('Workday sponsorship wording', ans('Will you now or in the future require sponsorship for an employment visa status? (e.g. H-1B, L-1, etc.)?', gc), 'No');
check('Export control U.S. person (H1B) = No', ans('To determine whether you qualify as a "U.S. Person" for export compliance laws, are you a US citizen, lawful U.S. permanent resident?', h1b), 'No');
check('Export control U.S. person (GC) = Yes', ans('To determine whether you qualify as a "U.S. Person" for export compliance laws, are you a US citizen, lawful U.S. permanent resident?', gc), 'Yes');
check('No visa entered → no guess', ans(sponsorQ, makeValues({ ...base, visa_status: '' })), '');

// --- Company / screening questions from the files
check('Background check', ans('Upon hire are you willing to complete and participate in a Background Check Process?', h1b), 'Yes');
check('Relative at company', ans('Are you a relative or close friend of a Parsons employee?', h1b), 'No');
check('Non-compete', ans('Are you currently subject to any non-compete, employment agreement, or other agreement that would prevent you from employment?', h1b), 'No');
check('Worked here before', ans('Have you ever worked for the company or any of its affiliates?', h1b), 'No');
check('Over 18', ans('Are you over 18 years of age?', h1b), 'Yes');
check('How did you hear', ans('How did you hear about this job?', h1b), 'LinkedIn');
check('References', ans('Can you provide professional references?', h1b), 'After the offer or during BGC');

// --- From the candidate profile
check('Salary', ans('What is your desired annualized salary?', h1b), '120000');
check('Hourly rate', ans('What hourly rate are you seeking?', h1b), '60');
check('Years of experience', ans('How many years of industry experience do you have?', h1b), '8');
check('Relocation', ans('Are you willing to relocate for this role?', h1b), 'Yes');
check('Hybrid (profile: Remote, Hybrid)', ans('Are you willing to work in a hybrid arrangement?', h1b), 'Yes');
check('Onsite 5 days (profile: Remote, Hybrid) = No', ans('Can you work onsite five days per week?', h1b), 'No');
check('Travel %', ans('What percentage of travel would you be comfortable with?', h1b), '25%');
check('Current employer', ans('Who is your current employer?', h1b), 'Acme Corp');
check('4-year university', ans('Did you graduate from a 4 year university?', h1b), 'Yes');
check('Highest degree', ans('What is the highest degree you are pursuing or have completed?', h1b), "Master's Degree");

// --- Basic fields
check('First name', ans('First Name *', h1b), 'Asha');
check('Last name', ans('Last Name', h1b), 'Patel');
check('Email', ans('Email', h1b), 'asha.mkt@gmail.com');
check('Phone', ans('Phone', h1b), '(312) 555-0144');
check('Phone type is not the phone number', kind('Phone Device Type', h1b) === 'profile' && ans('Phone Device Type', h1b) === '(312) 555-0144', false);
check('LinkedIn profile', ans('LinkedIn Profile', h1b), 'https://linkedin.com/in/asha');
check('City', ans('City', h1b), 'Dallas');
check('Zip', ans('Postal Code', h1b), '75201');
check('School', ans('School', h1b), 'University of Texas at Dallas');
check('Autocomplete given-name', M.decide({ label: '', autocomplete: 'given-name' }, h1b).answer, 'Asha');

// --- Self-identification: candidate's choice or decline
check('Gender not given → decline', ans('Gender', h1b), 'I decline to answer');
check('Veteran default', ans('Please confirm your Veteran Status', h1b), 'I am not a protected veteran');
check('Disability default', ans('Please check one of the boxes below: disability', h1b), 'I do not want to answer');

// --- Never auto-accept consents; resume upload
check('Terms consent is left to the recruiter', kind('Yes, I have read and consent to the terms and conditions.', h1b, { type: 'checkbox' }), 'consent');
check('Privacy policy checkbox', kind('I have read and accept the Website Privacy Policy.', h1b, { type: 'checkbox' }), 'consent');
check('Resume upload', kind('Resume/CV', h1b, { type: 'file' }), 'resume');
check('Cover letter upload skipped', kind('Cover Letter', h1b, { type: 'file' }), 'skip');
check('Unknown question → none', kind('Describe a time you led a migration project.', h1b), 'none');

// --- Picking options
const yesNo = ['Select...', 'Yes', 'No'];
check('Yes picks "Yes"', M.chooseOption('Yes', yesNo), 1);
check('No picks "No"', M.chooseOption('No', yesNo), 2);
check('No → "I am not a protected veteran"', M.chooseOption('I am not a protected veteran', ['I identify as one or more of the classifications of protected veteran', 'I am not a protected veteran', 'I don\'t wish to answer']), 1);
check('Decline → "I don\'t wish to answer"', M.chooseOption('I do not want to answer', ['Yes, I have a disability', 'No, I do not have a disability', "I don't wish to answer"]), 2);
check('Yes on long options', M.chooseOption('Yes', ['Yes, I am authorized to work in the US', 'No, I am not authorized']), 0);
check('No on long options', M.chooseOption('No', ['Yes, I will require sponsorship', 'No, I will not require sponsorship']), 1);
check("Master's degree option", M.chooseOption("Master's Degree", ["High School", "Bachelor's Degree", "Masters Degree", "PhD"]), 2);
check('8 years → "7-10 years"', M.chooseOption('8', ['0-2 years', '3-6 years', '7-10 years', '10+ years']), 2);
check('12 years → "10+ years"', M.chooseOption('12', ['0-2 years', '3-6 years', '7-9 years', '10+ years']), 3);
check('LinkedIn source option', M.chooseOption('LinkedIn', ['Company website', 'LinkedIn', 'Indeed', 'Referral']), 1);
check('Nothing sensible → -1', M.chooseOption('Purple', ['Yes', 'No']), -1);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
