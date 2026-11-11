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

// --- Found on real job sites (GitLab/Greenhouse, Palantir/Lever)
check('"Preferred" does not trigger the "referred" rule', ans('Preferred Name | What would you like us to call you?', h1b) !== 'No', true);
check('Preferred name → name', ans("What's the name you'd prefer us to use throughout the interview process?", h1b), 'Asha Patel');
check('Previously worked at / consulted', ans('Have you previously worked at or consulted for GitLab?*', h1b), 'No');
check('Country of residence', ans('What is your current country of residence?*', h1b), 'United States');
check('Heard about this opportunity', ans('Please tell us how you heard about this opportunity.✱', h1b), 'LinkedIn');
check('Lever sponsorship radio (H1B)', ans('Will you now or in the future require sponsorship for employment visa status (e.g., H-1B, etc.)?✱', h1b), 'Yes');
check('Authorized in the country applying', ans('Are you legally authorized to work in the country for which you are applying?✱', gc), 'Yes');
check('Upload button labelled "Attach" with id resume', kind('Attach', h1b, { type: 'file', id: 'resume' }), 'resume');
check('"Attach" with id cover_letter is skipped', kind('Attach', h1b, { type: 'file', id: 'cover_letter' }), 'skip');
check('Singapore citizen is not answered by US rules', kind('Are you a Singapore citizen?✱', h1b), 'none');
check('AI notetaker consent left to the recruiter', ['consent', 'none'].includes(kind('As part of our interview process, we may use AI notetakers. Please see our candidate privacy policy. Do you consent?', h1b, { type: 'radio' })), true);

// --- Options read by meaning (real Lyft / Dropbox / Airbnb / GitLab wording)
const ctxH = (q) => ({ question: q, ...h1b }), ctxG = (q) => ({ question: q, ...gc });
const lyft = ['I am authorized to work for any employer in the country in which this position is based.', "I require/will require Lyft's sponsorship to obtain work authorization in the country in which this position is based (e.g. H-1B, TN, etc.)", 'My status to work in the country in which this position is based is unknown.'];
check('Lyft work authorization (H1B) → requires sponsorship', M.chooseOption(ans('Work Authorization', h1b) || 'Yes', lyft, ctxH('Work Authorization')), 1);
check('Lyft work authorization (GC) → any employer', M.chooseOption(ans('Work Authorization', gc) || 'Yes', lyft, ctxG('Work Authorization')), 0);
const dbx = ['No, I can work for any employer in the offer location without sponsorship', 'Yes, I require sponsorship for work authorization in the offer location'];
const dbxQ = 'Are you currently authorized to work for any employer in the country outlined for this role?';
check('Dropbox backwards wording (GC) → no sponsorship option', M.chooseOption(ans(dbxQ, gc), dbx, ctxG(dbxQ)), 0);
check('Dropbox backwards wording (H1B) → sponsorship option', M.chooseOption(ans(dbxQ, h1b), dbx, ctxH(dbxQ)), 1);
const abnb = ['Yes, I will require immigration sponsorship now to legally work in the country where the job is located.', 'Yes, I will require immigration sponsorship in the future to legally work in the country where the job is located.', 'No, I do not and will not require immigration sponsorship to legally work in the country where the job is located.'];
const abnbQ = 'Will you now or in the future require company sponsorship to retain or extend your work authorization?';
check('Airbnb now/future (H1B) → now', M.chooseOption(ans(abnbQ, h1b), abnb, ctxH(abnbQ)), 0);
check('Airbnb now/future (GC) → no', M.chooseOption(ans(abnbQ, gc), abnb, ctxG(abnbQ)), 2);
const opt = makeValues({ ...base, visa_status: 'OPT' });
check('Airbnb now/future (OPT) → future', M.chooseOption(ans(abnbQ, opt), abnb, { question: abnbQ, ...opt }), 1);
const glab = ['No', 'Yes, Netherlands Highly Skilled Migrant Visa', 'Yes, EU Blue Card', 'Yes, USMCA Professional (TN) Visa (USA)', 'Yes, F-1 Visa OPT (USA)'];
const glabQ = 'Will you now or in the future require sponsorship for a visa to remain in your current location?';
check('GitLab visa list, H1B not listed → recruiter picks', M.chooseOption(ans(glabQ, h1b), glab, ctxH(glabQ)), -1);
check('GitLab visa list, OPT listed → that one', M.chooseOption(ans(glabQ, opt), glab, { question: glabQ, ...opt }), 4);
check('Sponsorship type (H1B)', ans('If you do require employee sponsorship or assistance for work authorization, please list the type', h1b), 'H1B');
check('Sponsorship type (GC)', ans('If you do require employee sponsorship or assistance for work authorization, please list the type', gc), 'Not applicable');

// --- Places
check('City and state', ans('If located in the US, in what city and state do you reside?', h1b), 'Dallas, TX');
check('State question → state', ans('What U.S State do you currently reside in?', h1b), 'TX');
check('"United States." does not trigger the state rule', ans('This position is based in the United States. Do you currently reside in commutable proximity to the office?', h1b) !== 'TX', true);
check('TX → "(US) Texas"', M.chooseOption('TX', ['(US) Illinois', '(US) Texas']), 1);
check('Dallas, TX → "US - Texas"', M.chooseOption('Dallas, TX', ['Canada - Ontario', 'US - Texas']), 1);
check('United States → "USA"', M.chooseOption('United States', ['United Kingdom', 'USA', 'Not Listed']), 1);
check('Country where you reside', ans('Please select the country where you currently reside.', h1b), 'United States');
check('Export list → None of the above', M.chooseOption('No', ['Citizen or permanent resident of Cuba, Iran, North Korea, or Syria', 'None of the above']), 1);

// --- Guards
check('"Do you live near SF?" is not answered with the city', ans('Do you currently reside near the city of San Francisco, CA?', h1b) !== 'Dallas, TX', true);
check('"May we contact your employer?" is not answered with the employer', ans('May we contact your current employer?', h1b) !== 'Acme Corp', true);
check('Disability yes/no wording still declines', ans('Do you live with a disability (as outlined by the ADA)?', h1b), 'I do not want to answer');
check('"I certify… true" select is left to the recruiter', kind('I certify that the information provided in this application is true and correct to the best of my knowledge.', h1b, { type: 'select' }), 'consent');
check('Never worked here', M.chooseOption('No', ['I currently work at Robinhood', 'I have previously worked at Robinhood', 'I have never worked at Robinhood']), 2);
check('"…in which you reside" yes/no is not answered with the country', ans('Do you plan to move out of the state/country in which you currently reside within the next 6 months?', h1b) !== 'United States', true);
check('Preferred first name falls back to first name', ans('Preferred First Name', h1b), 'Asha');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
