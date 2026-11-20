// Candidate pipeline — mirrors Api/Route/Api/Pipeline/Pipeline.js (the server enforces every rule)

export const STAGES = [
  { id: 'SALES', label: 'Sales', team: 'SALES', desc: 'New candidate from a sales call' },
  { id: 'COMPLIANCE', label: 'Compliance', team: 'COMPLIANCE', desc: 'Finalise deal, collect fee, sign agreement' },
  { id: 'RESUME', label: 'Resume', team: 'RESUME', desc: 'Resume being prepared' },
  { id: 'MARKETING', label: 'Marketing', team: 'MARKETING', desc: 'Recruiter marketing on job portals' },
  { id: 'PLACED', label: 'Placed', team: 'COMPLIANCE', desc: 'Got a job — placement agreement & fee' },
  { id: 'COMPLETED', label: 'Completed', team: null, desc: 'Journey finished' },
  { id: 'DROPPED', label: 'Dropped', team: null, desc: 'No longer in process' },
];

export const FLOW = ['SALES', 'COMPLIANCE', 'RESUME', 'MARKETING', 'PLACED', 'COMPLETED'];
export const ACTIVE_STAGES = ['SALES', 'COMPLIANCE', 'RESUME', 'MARKETING', 'PLACED'];

export const stageById = (id) => STAGES.find((s) => s.id === id) || { id, label: id };
export const nextStage = (id) => FLOW[FLOW.indexOf(id) + 1] || null;
export const prevStage = (id) => (FLOW.indexOf(id) > 0 ? FLOW[FLOW.indexOf(id) - 1] : null);

// Which fields each stage's department may edit (management may edit all)
export const FIELD_GROUPS = {
  SALES: ['name', 'email', 'phone', 'job_role', 'visa', 'linkedin_url', 'location', 'skills', 'notes'],
  COMPLIANCE: ['deal_amount', 'currency', 'agreement_signed', 'agreement_signed_on', 'notes'],
  RESUME: ['resume_url', 'resume_name', 'notes'],
  MARKETING: ['marketing_email', 'portals', 'linkedin_url', 'placement_client', 'placement_job_title',
    'placement_start_date', 'placement_salary', 'placement_salary_basis', 'notes'],
  PLACED: ['placement_client', 'placement_job_title', 'placement_start_date', 'placement_salary',
    'placement_salary_basis', 'placement_percent', 'placement_agreement_signed', 'placement_agreement_signed_on', 'notes'],
};

// What the "Send to next step" button needs before it will work (shown as a checklist)
export const stageChecklist = (c) => {
  switch (c?.stage) {
    case 'SALES':
      return [{ ok: !!(c.phone || c.email), label: 'Phone or email added' }];
    case 'COMPLIANCE':
      return [
        { ok: Number(c.deal_amount) > 0, label: 'Deal amount agreed' },
        { ok: Number(c.agreement_signed) === 1, label: 'Agreement signed' },
      ];
    case 'RESUME':
      return [{ ok: !!(c.has_resume || c.resume_url), label: 'Resume uploaded' }];
    case 'MARKETING':
      return [
        { ok: !!c.recruiter_id, label: 'Recruiter assigned' },
        { ok: !!c.placement_client && !!c.placement_start_date, label: 'Placement client and start date entered' },
      ];
    case 'PLACED':
      return [
        { ok: Number(c.placement_salary) > 0 && Number(c.placement_percent) > 0, label: 'Salary and fee % entered' },
        { ok: Number(c.placement_agreement_signed) === 1, label: 'Placement agreement signed' },
      ];
    default:
      return [];
  }
};

export const VISAS = ['USC', 'GC', 'H1B', 'H4 EAD', 'L2 EAD', 'OPT', 'CPT', 'STEM OPT', 'TN', 'Other'];
export const PAYMENT_METHODS = ['Zelle', 'Bank transfer', 'UPI', 'Card', 'Cash', 'PayPal', 'Other'];
export const SUBMISSION_STATUSES = ['SUBMITTED', 'INTERVIEW', 'REJECTED', 'OFFER', 'ON_HOLD'];
export const BGC_STATUSES = ['PENDING', 'IN_PROGRESS', 'CLEARED', 'FAILED', 'NOT_REQUIRED'];

export const formatMoney = (amount, currency = 'USD') => {
  if (amount === null || amount === undefined || amount === '' || isNaN(Number(amount))) return '—';
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: currency || 'USD', maximumFractionDigits: 2 }).format(Number(amount));
  } catch (e) {
    return `${Number(amount).toLocaleString()} ${currency || ''}`.trim();
  }
};

export const formatDate = (v) => {
  if (!v) return '—';
  const d = new Date(v);
  if (isNaN(d.getTime())) return String(v);
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
};

export const formatDateTime = (v) => {
  if (!v) return '—';
  const d = new Date(v);
  if (isNaN(d.getTime())) return String(v);
  return d.toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
};

export const toInputDate = (v) => (v ? String(v).slice(0, 10) : '');
