// Apply Assistant — mirrors Api/Route/Api/Apply/applyRules.js (the server keeps only these fields)
import { VISAS } from '../Pipeline/pipelineConfig';

const YES_NO = ['', 'Yes', 'No'];

// The candidate credential form, grouped like the paper form. No passwords here — ever.
export const PROFILE_SECTIONS = [
  {
    title: 'Personal', fields: [
      ['first_name', 'First name'], ['last_name', 'Last name'], ['preferred_name', 'Preferred name'],
      ['email', 'Marketing email', { type: 'email', hint: 'The email used to sign up on job sites' }], ['phone', 'Phone', { type: 'tel' }],
      ['date_of_birth', 'Date of birth', { type: 'date' }],
    ],
  },
  {
    title: 'Address', fields: [
      ['address_line', 'Street address', { wide: true }], ['city', 'City'], ['county', 'County'], ['state', 'State'], ['zip', 'ZIP code'], ['country', 'Country'],
    ],
  },
  {
    title: 'Work authorization', fields: [
      ['visa_status', 'Visa status', { options: ['', ...VISAS] }],
      ['sponsorship_override', 'Needs sponsorship?', { options: ['', 'Yes', 'No'], hint: 'Leave empty to work it out from the visa' }],
      ['first_us_entry', 'First US entry', { type: 'date' }],
    ],
  },
  {
    title: 'Job & experience', fields: [
      ['job_title', 'Target job title'], ['years_experience', 'Years of experience', { type: 'number' }],
      ['current_employer', 'Current / last employer'], ['current_title', 'Current / last title'],
      ['currently_employed', 'Currently employed?', { options: YES_NO }], ['notice_period', 'Notice period'],
      ['reason_for_change', 'Reason for job change', { wide: true, textarea: true }],
    ],
  },
  {
    title: "Education — Master's", fields: [
      ['masters_degree', 'Degree'], ['masters_field', 'Field of study'], ['masters_university', 'University', { wide: true }],
      ['masters_start', 'Start', { type: 'month' }], ['masters_end', 'End', { type: 'month' }], ['masters_university_zip', 'University ZIP'],
    ],
  },
  {
    title: "Education — Bachelor's", fields: [
      ['bachelors_degree', 'Degree'], ['bachelors_field', 'Field of study'], ['bachelors_university', 'University', { wide: true }],
      ['bachelors_start', 'Start', { type: 'month' }], ['bachelors_end', 'End', { type: 'month' }], ['bachelors_university_zip', 'University ZIP'],
      ['other_courses', 'Other courses / certifications', { wide: true, textarea: true }],
    ],
  },
  {
    title: 'Preferences', fields: [
      ['work_mode', 'Work mode', { options: ['', 'Remote', 'Hybrid', 'Onsite', 'Remote, Hybrid', 'Remote, Hybrid, Onsite', 'Hybrid, Onsite'] }],
      ['willing_to_relocate', 'Willing to relocate?', { options: YES_NO }], ['availability', 'Availability / start date'],
      ['willing_to_travel', 'Willing to travel?', { options: YES_NO }], ['travel_percent', 'Travel %'],
      ['drivers_license', "Driver's license?", { options: YES_NO }],
    ],
  },
  {
    title: 'Salary', fields: [
      ['previous_salary', 'Previous salary'], ['expected_salary_annual', 'Expected salary (yearly)', { type: 'number' }],
      ['expected_salary_hourly', 'Expected rate (hourly)', { type: 'number' }],
    ],
  },
  {
    title: 'Self-identification', note: "Only what the candidate chose. Empty = \"I decline to answer\".", fields: [
      ['gender', 'Gender', { options: ['', 'Male', 'Female', 'Non-binary', 'I decline to answer'] }],
      ['race', 'Race / ethnicity', { options: ['', 'Asian', 'White', 'Black or African American', 'Hispanic or Latino', 'Two or more races', 'I decline to answer'] }],
      ['veteran_status', 'Veteran status', { options: ['', 'I am not a protected veteran', 'I identify as a protected veteran', 'I decline to answer'] }],
      ['disability_status', 'Disability', { options: ['', 'No, I do not have a disability', 'Yes, I have a disability', 'I do not want to answer'] }],
    ],
  },
  {
    title: 'Automation',
    note: 'Turn this on only when the candidate has agreed in writing (for example in the GBT agreement) that GBT may submit job applications and accept application terms for them. Auto Apply submits only for these candidates.',
    fields: [
      ['auto_submit_consent', 'Candidate authorized auto-submit?', { options: ['No', 'Yes'] }],
      ['auto_submit_consent_date', 'Authorized on', { readOnly: true, hint: 'Filled in automatically when you save' }],
    ],
  },
  {
    title: 'Links & notes', fields: [
      ['linkedin_url', 'LinkedIn URL', { type: 'url', wide: true }], ['portfolio_url', 'Portfolio / GitHub', { type: 'url', wide: true }],
      ['career_advisor', 'Career advisor'], ['notes', 'Notes for the recruiter', { wide: true, textarea: true }],
    ],
  },
];

export const APPLICATION_STATUSES = {
  SUBMITTED: { label: 'Submitted', tone: 'green' },
  FILLED: { label: 'Draft', tone: 'blue' },
  NEEDS_ATTENTION: { label: 'Needs attention', tone: 'amber' },
  FAILED: { label: 'Failed', tone: 'red' },
};

export const PORTALS = ['LinkedIn', 'Indeed', 'Glassdoor', 'ZipRecruiter', 'Monster', 'Jobright', 'Hiring Cafe', 'Workday', 'Greenhouse', 'Lever',
  'Ashby', 'SmartRecruiters', 'iCIMS', 'Workable', 'ADP', 'Rippling', 'Dayforce', 'UKG', 'ClearCompany', 'ApplyToJob', 'iSolved Hire'];

export const formatDateTime = (v) => {
  if (!v) return '—';
  const d = new Date(v);
  if (isNaN(d.getTime())) return String(v);
  return d.toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
};
