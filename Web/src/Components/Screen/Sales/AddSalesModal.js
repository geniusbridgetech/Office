import { FestivalCardDecor } from '../../Utils/Festival/Festival';
import { companyYmd } from '../../Utils/companyTime';
import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { TrendingUp, X, User, Phone, Mail, Globe, DollarSign, Calendar, FileText, CheckCircle2, Share2, Sparkles, Edit3, AlertTriangle, Users, StickyNote } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import Backend from '../../Backend/Backend';
import { ProofPicker } from './PaymentProof';
import { isDealClosed } from './NewCandidate';
import { currentSheetMonth, todaySalesDate } from './salesMonths';
import { getCurrentUserType, getCurrentUserTeam, isManagementType } from '../../Utils/roles';
import { fixUrl, urlBoxProps } from '../../Utils/fixUrl';
import { useKeepUnsaved, UnsavedNote } from '../../Utils/keepUnsaved';

/** Only active Sales-team staff can be the rep or caller (no candidates, managers, HR or admins). */
const salesStaffOnly = (list) => (Array.isArray(list) ? list : []).filter((u) =>
  Number(u.type) === 4 && String(u.team || '').toUpperCase() === 'SALES' && (u.status === undefined || u.status === null || Number(u.status) === 1));

/** Add a Sales entry, or edit one (pass `sale` and `onSaveEdit`). */
export default function AddSalesModal({ isOpen, onClose, onAddSale, onSaveEdit, onSaveProof, sale = null, usersList = [] }) {
  const toast = useToast();
  const editing = !!sale;

  const [availableUsers, setAvailableUsers] = useState(() => salesStaffOnly(usersList));
  const [selectedUserLinkedAccounts, setSelectedUserLinkedAccounts] = useState([]);
  const [isCustomHandle, setIsCustomHandle] = useState(false);
  // Job role: picked from the list, or typed (typed roles are kept on this computer and offered next time)
  const [isCustomRole, setIsCustomRole] = useState(false);
  // Feedback / stage: picked from the list, or typed (typed stages are kept on this computer and offered next time)
  const [isCustomStage, setIsCustomStage] = useState(false);
  const [savedStages, setSavedStages] = useState(() => {
    try { const v = JSON.parse(localStorage.getItem('salesCustomStages') || '[]'); return Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x.trim()).slice(0, 30) : []; } catch { return []; }
  });
  const [savedRoles, setSavedRoles] = useState(() => {
    try { const v = JSON.parse(localStorage.getItem('salesCustomJobRoles') || '[]'); return Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x.trim()).slice(0, 30) : []; } catch { return []; }
  });
  // Sales entries that already have this phone number or email (checked while typing and again on save)
  const [duplicates, setDuplicates] = useState([]);
  const [saving, setSaving] = useState(false);
  const [proofFile, setProofFile] = useState(null); // proof of payment to upload after saving

  const [formData, setFormData] = useState({
    date: todaySalesDate(),
    leadBy: '',
    callBy: '',
    linkedInId: '',
    candidateName: '',
    jobRole: 'Scrum Master',
    visa: 'USC',
    contactNumber: '',
    feedback: 'Voice Mail> Call Reschedule',
    linkedInUrl: '',
    email: '',
    amount: '$200',
    notes: '',
    followUpDate: '',
    paymentStatus: '',
    paymentAmount: '',
    paymentDate: '',
    month: currentSheetMonth()
  });
  // a new sale being typed is kept until it is added (the bar at the bottom offers Continue)
  const keep = useKeepUnsaved({ id: 'sale-new', label: 'Sale', path: '/Sales', value: formData, setValue: setFormData,
    active: isOpen && !sale, summary: formData.candidateName, ignore: ['date', 'month', 'leadBy', 'callBy', 'linkedInId'] });

  // Adding: the date is always today and the sheet is this month (they cannot be changed)
  useEffect(() => {
    if (isOpen && !sale) setFormData(prev => ({ ...prev, date: todaySalesDate(), month: currentSheetMonth() }));
  }, [isOpen, sale]);

  // Editing: fill the form with the entry
  useEffect(() => {
    if (!isOpen || !sale) return;
    setIsCustomHandle(true); // keep the entry's own LinkedIn handle
    setIsCustomRole(false);  // the entry's own role is shown in the list
    setIsCustomStage(false); // and its own stage
    setDuplicates([]);
    setProofFile(null);
    setFormData({
      date: sale.date || '',
      leadBy: sale.leadBy || '',
      callBy: sale.callBy || '',
      linkedInId: sale.linkedInId || '',
      candidateName: sale.candidateName || '',
      jobRole: sale.jobRole || '',
      visa: sale.visa || 'USC',
      contactNumber: sale.contactNumber || '',
      feedback: sale.feedback || 'Voice Mail> Call Reschedule',
      linkedInUrl: sale.linkedInUrl || '',
      email: sale.email || '',
      amount: sale.amount || '',
      notes: sale.notes || '',
      followUpDate: sale.followUpDate || '',
      paymentStatus: sale.paymentStatus || '',
      paymentAmount: sale.paymentAmount || '',
      paymentDate: sale.paymentDate || '',
      month: sale.month || currentSheetMonth()
    });
  }, [isOpen, sale]);

  // Load backend users if not supplied or empty
  useEffect(() => {
    if (usersList && usersList.length > 0) {
      setAvailableUsers(salesStaffOnly(usersList));
    } else if (isOpen) {
      (async () => {
        try {
          const backend = await new Backend().init();
          const res = await backend.getUsers();
          if (res && res.error === 'False' && Array.isArray(res.data)) {
            setAvailableUsers(salesStaffOnly(res.data));
          }
        } catch (e) {
          console.warn('Failed to load users in AddSalesModal:', e);
        }
      })();
    }
  }, [usersList, isOpen]);

  // Set initial default selections when availableUsers loads
  useEffect(() => {
    if (availableUsers && availableUsers.length > 0) {
      setFormData(prev => {
        // A new entry starts with the first Sales staff member; a name that is not Sales staff is not kept
        const inList = (n) => availableUsers.some(u => (u.name || u.username) === n);
        const first = availableUsers[0]?.name || availableUsers[0]?.username || '';
        const defaultLeadBy = sale ? prev.leadBy : (inList(prev.leadBy) ? prev.leadBy : first);
        const defaultCallBy = sale ? prev.callBy : (inList(prev.callBy) ? prev.callBy : first);
        return {
          ...prev,
          leadBy: defaultLeadBy,
          callBy: defaultCallBy
        };
      });
    }
  }, [availableUsers, isOpen, sale]);

  // When Sales Rep / Lead By changes, update available LinkedIn / linked accounts
  useEffect(() => {
    if (!formData.leadBy && availableUsers.length > 0) return;

    const userObj = availableUsers.find(
      u => (u.name || '').toLowerCase() === (formData.leadBy || '').toLowerCase() ||
           (u.username || '').toLowerCase() === (formData.leadBy || '').toLowerCase()
    );

    if (userObj) {
      let accounts = [];
      if (userObj.linked_accounts) {
        try {
          accounts = typeof userObj.linked_accounts === 'string'
            ? JSON.parse(userObj.linked_accounts)
            : userObj.linked_accounts;
        } catch (e) {
          accounts = [];
        }
      }
      const validAccs = Array.isArray(accounts) ? accounts : [];
      setSelectedUserLinkedAccounts(validAccs);

      // Auto set handle if not custom
      if (!isCustomHandle) {
        if (validAccs.length > 0 && validAccs[0].handle) {
          setFormData(prev => ({ ...prev, linkedInId: validAccs[0].handle }));
        } else if (userObj.username) {
          setFormData(prev => ({ ...prev, linkedInId: userObj.username }));
        }
      }
    } else {
      setSelectedUserLinkedAccounts([]);
    }
  }, [formData.leadBy, availableUsers, isCustomHandle]);

  // Look for the same phone number or email in Sales a moment after typing stops
  useEffect(() => {
    if (!isOpen) return undefined;
    const phone = String(formData.contactNumber || '').replace(/\D/g, '');
    const email = String(formData.email || '').trim();
    if (phone.length < 7 && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { setDuplicates([]); return undefined; }
    let alive = true;
    const t = setTimeout(async () => {
      try {
        const backend = await new Backend().init();
        const res = await backend.checkSaleDuplicate({ phone: formData.contactNumber, email, excludeId: sale?.id || null });
        if (alive && res?.error === 'False') setDuplicates(Array.isArray(res.data) ? res.data : []);
      } catch { /* checked again on save */ }
    }, 500);
    return () => { alive = false; clearTimeout(t); };
  }, [isOpen, formData.contactNumber, formData.email, sale]);

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    // Same rule as the server: Admin, HR, Managers and the Sales department
    if (!isManagementType(getCurrentUserType()) && getCurrentUserTeam() !== 'SALES') {
      toast.error('Only Admin, HR, Managers and the Sales team can save sales records');
      return;
    }
    if (formData.paymentStatus && !formData.paymentAmount.trim()) {
      toast.warning('Please enter the payment amount');
      return;
    }
    if (formData.paymentStatus === 'PENDING' && !formData.paymentDate) {
      toast.warning('Please choose the date they will pay');
      return;
    }

    if (!formData.candidateName || !formData.contactNumber) {
      toast.warning('Please enter Candidate Name and Contact Number');
      return;
    }

    const defaultStaff = availableUsers[0]?.name || availableUsers[0]?.username || 'Staff';
    const newSale = {
      id: Date.now(),
      date: editing ? (formData.date || todaySalesDate()) : todaySalesDate(),
      leadBy: formData.leadBy.trim() || defaultStaff,
      callBy: formData.callBy.trim() || defaultStaff,
      linkedInId: formData.linkedInId.trim() || (availableUsers[0]?.username || 'Outreach'),
      candidateName: formData.candidateName.trim().toUpperCase(),
      jobRole: formData.jobRole.trim() || 'Scrum Master',
      visa: formData.visa,
      contactNumber: formData.contactNumber.trim(),
      feedback: formData.feedback.trim() || 'Voice Mail> Call Reschedule',
      linkedInUrl: fixUrl(formData.linkedInUrl),
      email: formData.email.trim(),
      amount: formData.amount.trim() || '$200',
      notes: formData.notes.trim(),
      followUpDate: isDealClosed(formData.feedback) ? '' : (formData.followUpDate || ''), // a closed deal has no follow-up
      paymentStatus: formData.paymentStatus || '',
      paymentAmount: formData.paymentStatus ? formData.paymentAmount.trim() : '',
      paymentDate: formData.paymentStatus ? (formData.paymentDate || '') : '',
      month: editing ? (formData.month || currentSheetMonth()) : currentSheetMonth(),
      createdAt: new Date().toISOString()
    };

    rememberRole(newSale.jobRole);
    rememberStage(newSale.feedback);
    if (editing) {
      setSaving(true);
      const ok = await onSaveEdit({ ...newSale, id: sale.id, createdAt: undefined });
      if (ok && proofFile && onSaveProof) await onSaveProof(sale.id, proofFile);
      setSaving(false);
      if (ok) { setDuplicates([]); setProofFile(null); onClose(); }
      return;
    }
    if (duplicates.length) newSale.allowDuplicate = true; // they saw the warning and chose "Add anyway"
    setSaving(true);
    const result = await onAddSale(newSale);
    if (result && result.id && proofFile && onSaveProof) await onSaveProof(result.id, proofFile);
    setSaving(false);
    setProofFile(null);
    if (result && result.duplicates) { setDuplicates(result.duplicates); return; } // keep the form open
    if (!result) return;
    keep.clear();
    setDuplicates([]);
    onClose();
    setIsCustomHandle(false);
    setIsCustomRole(false);
    setIsCustomStage(false);
    setFormData({
      date: todaySalesDate(),
      leadBy: availableUsers[0]?.name || availableUsers[0]?.username || '',
      callBy: availableUsers[0]?.name || availableUsers[0]?.username || '',
      linkedInId: '',
      candidateName: '',
      jobRole: 'Scrum Master',
      visa: 'USC',
      contactNumber: '',
      feedback: 'Voice Mail> Call Reschedule',
      linkedInUrl: '',
      email: '',
      amount: '$200',
      notes: '',
      followUpDate: '',
      paymentStatus: '',
      paymentAmount: '',
      paymentDate: '',
      month: currentSheetMonth()
    });
  };

  const feedbackOptions = [
    'Voice Mail> Call Reschedule',
    'Company detail sent, $200',
    'Company detail sent, $300/$500',
    'Had call on Google meet/ $300-1000',
    'Not ready to pay anything/ do not call',
    'Deal Closed / Signed',
    'Payment Pending',
    'Follow-up Scheduled',
    'Drop'
  ];

  const visaOptions = ['USC', 'GC', 'H1B', 'OPT', 'CPT', 'TN', 'EAD', 'Citizen', 'Other'];

  const jobRoles = [
    'Scrum Master',
    'Cloud Engineer',
    'Linux system administrator',
    'Cybersecurity Analyst',
    'System Engineer',
    'Quality Assurance Auditor',
    'Full Stack Developer',
    'DevOps Specialist',
    'Data Engineer',
    'Business Analyst',
    'Project Manager'
  ];

  const customStageList = savedStages.filter((x) => !feedbackOptions.includes(x));
  const stageOptions = [...feedbackOptions, ...customStageList];
  const rememberStage = (stage) => {
    const v = String(stage || '').trim().slice(0, 120);
    if (!v || stageOptions.some((x) => x.toLowerCase() === v.toLowerCase())) return;
    const next = [v, ...savedStages].slice(0, 30);
    setSavedStages(next);
    try { localStorage.setItem('salesCustomStages', JSON.stringify(next)); } catch { /* ignore */ }
  };
  const otherStage = formData.feedback && !stageOptions.includes(formData.feedback) ? formData.feedback : '';

  const customRoleList = savedRoles.filter((r) => !jobRoles.includes(r));
  const roleOptions = [...jobRoles, ...customRoleList];
  const rememberRole = (role) => {
    const r = String(role || '').trim().slice(0, 80);
    if (!r || roleOptions.some((x) => x.toLowerCase() === r.toLowerCase())) return;
    const next = [r, ...savedRoles].slice(0, 30);
    setSavedRoles(next);
    try { localStorage.setItem('salesCustomJobRoles', JSON.stringify(next)); } catch { /* ignore */ }
  };
  // an entry being edited may have a role that is not in the list
  const otherRole = formData.jobRole && !roleOptions.includes(formData.jobRole) ? formData.jobRole : '';

  // Aggregate all linked accounts across all users
  const allUserLinkedAccounts = [];
  availableUsers.forEach(u => {
    let accs = [];
    if (u.linked_accounts) {
      try {
        accs = typeof u.linked_accounts === 'string' ? JSON.parse(u.linked_accounts) : u.linked_accounts;
      } catch (e) {
        accs = [];
      }
    }
    if (Array.isArray(accs)) {
      accs.forEach(acc => {
        if (acc && acc.handle) {
          allUserLinkedAccounts.push({
            userName: u.name || u.username,
            platform: acc.platform || 'Account',
            handle: acc.handle
          });
        }
      });
    }
  });

  // One look for every field: tall enough to tap, 16px text so the iPhone does not zoom in
  const F = 'keep-size w-full h-12 px-3.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c] text-[16px] text-slate-900 dark:text-white placeholder:text-slate-400 outline-none focus:border-brand-800 focus:ring-2 focus:ring-brand-800/20';
  const L = 'block text-[14px] font-bold text-slate-800 dark:text-slate-200 mb-1.5';
  const CARD = 'rounded-2xl border border-slate-200/80 dark:border-slate-700/70 bg-white dark:bg-[#1e1c26] shadow-[0_1px_2px_rgba(0,0,0,0.04)] p-4';
  const HEAD = 'flex items-center gap-2 text-[16px] font-black text-slate-900 dark:text-white mb-3';
  const HEAD_ICON = 'w-8 h-8 rounded-lg bg-brand-800/10 text-brand-800 dark:bg-white/10 dark:text-white flex items-center justify-center shrink-0';
  const SWAP = 'text-[13px] font-bold text-brand-800 dark:text-brand-300 whitespace-nowrap cursor-pointer';
  const set = (k) => (e) => setFormData({ ...formData, [k]: e.target.value });
  const staffSelect = (k, emptyText) => (availableUsers.length > 0 ? (
    <select value={formData[k]} onChange={set(k)} className={`${F} cursor-pointer`}>
      {formData[k] && !availableUsers.some((u) => (u.name || u.username) === formData[k]) && <option value={formData[k]}>{formData[k]} (not in Sales team)</option>}
      {availableUsers.map((u) => <option key={u.id} value={u.name || u.username}>{u.name} (@{u.username})</option>)}
    </select>
  ) : (
    <input type="text" required placeholder={emptyText} value={formData[k]} onChange={set(k)} className={F} />
  ));

  return createPortal(
    <div className="fixed inset-0 z-[99999] flex items-end sm:items-center justify-center bg-black/60 sm:p-4 animate-in fade-in duration-150">
      <div role="dialog" aria-modal="true" aria-label={sale ? 'Change sale' : 'Add sale'} className="relative w-full sm:max-w-2xl h-full sm:h-auto sm:max-h-[92vh] bg-slate-50 dark:bg-[#16151c] sm:rounded-3xl shadow-2xl overflow-hidden flex flex-col">

        {/* Header */}
        <div className="relative overflow-hidden shrink-0 bg-gradient-to-br from-brand-800 via-brand-plum to-brand-900 text-white px-4 sm:px-5 py-4 flex items-center gap-3">
<FestivalCardDecor bigIcon="right-3 -bottom-4" iconSize={86} />
          <span aria-hidden="true" className="pointer-events-none absolute -top-24 -right-10 w-[220px] h-[220px] rounded-full bg-white/[0.08]" />
          <span className="relative w-11 h-11 rounded-xl bg-white/[0.14] flex items-center justify-center shrink-0"><TrendingUp size={22} aria-hidden="true" /></span>
          <div className="relative flex-1 min-w-0">
            <h3 className="text-[19px] leading-tight font-black truncate">{editing ? `Edit ${sale.candidateName || 'sale'}` : 'Add sale'}</h3>
            <p className="text-[13px] text-white/75 truncate" title={editing ? 'The date and month sheet of this entry' : 'A new sale is always saved for today, in this month’s sheet'}>{formData.date} · {formData.month} sheet</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="relative w-10 h-10 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center shrink-0 cursor-pointer"><X size={19} /></button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 min-h-0 flex flex-col">
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain custom-scrollbar p-3 sm:p-5 space-y-3">
            <UnsavedNote keep={keep} what="sale" />

            {/* Candidate */}
            <section className={CARD}>
              <h4 className={HEAD}><span className={HEAD_ICON}><User size={17} aria-hidden="true" /></span> Candidate</h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className={L} htmlFor="sale-name">Name *</label>
                  <input id="sale-name" type="text" required placeholder="Full name" value={formData.candidateName} onChange={set('candidateName')} className={`${F} font-bold uppercase placeholder:normal-case placeholder:font-normal`} />
                </div>
                <div>
                  <label className={L} htmlFor="sale-phone">Phone number *</label>
                  <input id="sale-phone" type="tel" inputMode="tel" required placeholder="843-862-7182" value={formData.contactNumber} onChange={set('contactNumber')} className={`${F} tabular-nums`} />
                </div>
                <div>
                  <label className={L} htmlFor="sale-email">Email <span className="font-normal text-slate-500">(optional)</span></label>
                  <input id="sale-email" type="email" inputMode="email" autoCapitalize="none" placeholder="candidate@gmail.com" value={formData.email} onChange={set('email')} className={F} />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label htmlFor="sale-job-role" className="text-[14px] font-bold text-slate-800 dark:text-slate-200">Job role *</label>
                    <button type="button" className={SWAP}
                      onClick={() => {
                        if (isCustomRole) { setIsCustomRole(false); if (!formData.jobRole.trim()) setFormData({ ...formData, jobRole: 'Scrum Master' }); }
                        else { setIsCustomRole(true); setFormData({ ...formData, jobRole: '' }); }
                      }}>{isCustomRole ? 'Pick from list' : '+ Type my own'}</button>
                  </div>
                  {isCustomRole ? (
                    <input id="sale-job-role" type="text" required autoFocus maxLength={80} placeholder="e.g. Salesforce Admin" value={formData.jobRole} onChange={set('jobRole')} className={F} />
                  ) : (
                    <select id="sale-job-role" value={formData.jobRole} className={`${F} cursor-pointer`}
                      onChange={(e) => {
                        if (e.target.value === '__custom__') { setIsCustomRole(true); setFormData({ ...formData, jobRole: '' }); }
                        else setFormData({ ...formData, jobRole: e.target.value });
                      }}>
                      {otherRole && <option value={otherRole}>{otherRole}</option>}
                      <optgroup label="Job roles">{jobRoles.map((r) => <option key={r} value={r}>{r}</option>)}</optgroup>
                      {customRoleList.length > 0 && <optgroup label="Roles you added">{customRoleList.map((r) => <option key={r} value={r}>{r}</option>)}</optgroup>}
                      <option value="__custom__">+ Add another role…</option>
                    </select>
                  )}
                </div>
                <div>
                  <label className={L} htmlFor="sale-visa">Visa *</label>
                  <select id="sale-visa" value={formData.visa} onChange={set('visa')} className={`${F} cursor-pointer`}>
                    {visaOptions.map((v) => <option key={v} value={v}>{v}</option>)}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className={L} htmlFor="sale-li-url">LinkedIn profile link <span className="font-normal text-slate-500">(optional)</span></label>
                  <input id="sale-li-url" {...urlBoxProps((v) => setFormData((f) => ({ ...f, linkedInUrl: v })))} placeholder="linkedin.com/in/…" value={formData.linkedInUrl} onChange={set('linkedInUrl')} className={F} />
                </div>
              </div>
            </section>

            {/* Deal */}
            <section className={CARD}>
              <h4 className={HEAD}><span className={HEAD_ICON}><TrendingUp size={17} aria-hidden="true" /></span> Deal</h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <div className="flex items-center justify-between mb-1.5">
                    <label htmlFor="sale-stage" className="text-[14px] font-bold text-slate-800 dark:text-slate-200">Stage *</label>
                    <button type="button" className={SWAP}
                      onClick={() => {
                        if (isCustomStage) { setIsCustomStage(false); if (!formData.feedback.trim()) setFormData({ ...formData, feedback: 'Voice Mail> Call Reschedule' }); }
                        else { setIsCustomStage(true); setFormData({ ...formData, feedback: '' }); }
                      }}>{isCustomStage ? 'Pick from list' : '+ Type my own'}</button>
                  </div>
                  {isCustomStage ? (
                    <input id="sale-stage" type="text" required autoFocus maxLength={120} placeholder="e.g. Asked to call after 5 pm" value={formData.feedback} onChange={set('feedback')} className={F} />
                  ) : (
                    <select id="sale-stage" value={formData.feedback} className={`${F} cursor-pointer`}
                      onChange={(e) => {
                        if (e.target.value === '__custom__') { setIsCustomStage(true); setFormData({ ...formData, feedback: '' }); }
                        else setFormData({ ...formData, feedback: e.target.value });
                      }}>
                      {otherStage && <option value={otherStage}>{otherStage}</option>}
                      <optgroup label="Stages">{feedbackOptions.map((f) => <option key={f} value={f}>{f}</option>)}</optgroup>
                      {customStageList.length > 0 && <optgroup label="Stages you added">{customStageList.map((f) => <option key={f} value={f}>{f}</option>)}</optgroup>}
                      <option value="__custom__">+ Add another stage…</option>
                    </select>
                  )}
                </div>
                <div>
                  <label className={L} htmlFor="sale-amount">Quoted amount</label>
                  <input id="sale-amount" type="text" placeholder="$200" value={formData.amount} onChange={set('amount')} className={`${F} font-bold tabular-nums`} />
                </div>
                {/* Follow-up date: from 3 days before it the entry goes to the top of Sales and shows on Home (not for a closed deal) */}
                {!isDealClosed(formData.feedback) && (
                  <div>
                    <label className={L} htmlFor="sale-follow-up">Next follow-up <span className="font-normal text-slate-500">(optional)</span></label>
                    <input id="sale-follow-up" type="date" value={formData.followUpDate} onChange={set('followUpDate')} className={F} />
                  </div>
                )}
                {!isDealClosed(formData.feedback) && (
                  <p className="sm:col-span-2 -mt-1 text-[13px] text-slate-500 dark:text-slate-400">You get a reminder 3 days before the follow-up date.</p>
                )}
              </div>
            </section>

            {/* Payment: nothing yet, pending (promised amount and date) or received */}
            <section className={`${CARD} ${formData.paymentStatus === 'PENDING' ? '!border-orange-300 dark:!border-orange-700' : formData.paymentStatus === 'RECEIVED' ? '!border-emerald-300 dark:!border-emerald-800' : ''}`}>
              <h4 className={HEAD}><span className={HEAD_ICON}><DollarSign size={17} aria-hidden="true" /></span> Payment</h4>
              <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-white/5" role="radiogroup" aria-label="Payment">
                {[['', 'Not yet'], ['PENDING', 'Pending'], ['RECEIVED', 'Received']].map(([v, label]) => {
                  const on = formData.paymentStatus === v;
                  const tone = v === 'PENDING' ? 'bg-orange-500 text-white' : v === 'RECEIVED' ? 'bg-emerald-600 text-white' : 'bg-white dark:bg-[#1e1c26] text-slate-900 dark:text-white shadow-sm';
                  return (
                    <button key={v || 'none'} type="button" role="radio" aria-checked={on}
                      onClick={() => setFormData({
                        ...formData,
                        paymentStatus: v,
                        paymentAmount: v && !formData.paymentAmount ? (formData.amount || '') : formData.paymentAmount,
                        paymentDate: v === 'RECEIVED' && !formData.paymentDate ? companyYmd() : formData.paymentDate,
                      })}
                      className={`h-11 rounded-lg text-[14.5px] font-black whitespace-nowrap cursor-pointer transition-colors ${on ? tone : 'text-slate-600 dark:text-slate-300'}`}>
                      {label}
                    </button>
                  );
                })}
              </div>
              {formData.paymentStatus && (
                <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="sale-pay-amount" className={L}>{formData.paymentStatus === 'PENDING' ? 'Amount they will pay *' : 'Amount received *'}</label>
                    <input id="sale-pay-amount" type="text" placeholder="$300" value={formData.paymentAmount} onChange={set('paymentAmount')} className={`${F} font-bold tabular-nums`} />
                  </div>
                  <div>
                    <label htmlFor="sale-pay-date" className={L}>{formData.paymentStatus === 'PENDING' ? 'They will pay on *' : 'Received on'}</label>
                    <input id="sale-pay-date" type="date" value={formData.paymentDate} onChange={set('paymentDate')} className={F} />
                  </div>
                  {formData.paymentStatus === 'PENDING' && (
                    <p className="sm:col-span-2 -mt-1 text-[13px] text-orange-800 dark:text-orange-200">You get a payment reminder 3 days before this date.</p>
                  )}
                  {formData.paymentStatus === 'RECEIVED' && (
                    <div className="sm:col-span-2">
                      <p className={L}>Proof of payment</p>
                      <ProofPicker file={proofFile} onChange={setProofFile} existing={!!sale?.hasPaymentProof} />
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* Who worked on it */}
            <section className={CARD}>
              <h4 className={HEAD}><span className={HEAD_ICON}><Users size={17} aria-hidden="true" /></span> Who worked on it</h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={L}>Sales rep *</label>
                  {staffSelect('leadBy', 'Staff name')}
                </div>
                <div>
                  <label className={L}>Called by *</label>
                  {staffSelect('callBy', 'Caller name')}
                </div>
                <div className="sm:col-span-2">
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-[14px] font-bold text-slate-800 dark:text-slate-200">LinkedIn account used *</label>
                    <button type="button" onClick={() => setIsCustomHandle(!isCustomHandle)} className={SWAP}>{isCustomHandle ? 'Pick from list' : '+ Type my own'}</button>
                  </div>
                  {isCustomHandle ? (
                    <input type="text" required autoCapitalize="none" placeholder="e.g. outreach_handle" value={formData.linkedInId} onChange={set('linkedInId')} className={F} />
                  ) : (
                    <select value={formData.linkedInId} className={`${F} cursor-pointer`}
                      onChange={(e) => {
                        if (e.target.value === '__custom__') setIsCustomHandle(true);
                        else setFormData({ ...formData, linkedInId: e.target.value });
                      }}>
                      {selectedUserLinkedAccounts.length > 0 && (
                        <optgroup label={`${formData.leadBy || 'Staff'}'s accounts`}>
                          {selectedUserLinkedAccounts.map((acc, i) => <option key={`staff-${i}`} value={acc.handle}>[{acc.platform}] {acc.handle}</option>)}
                        </optgroup>
                      )}
                      {availableUsers.length > 0 && (
                        <optgroup label="Staff">
                          {availableUsers.map((u) => <option key={`user-${u.id}`} value={u.username || u.name}>@{u.username} ({u.name})</option>)}
                        </optgroup>
                      )}
                      {allUserLinkedAccounts.length > 0 && (
                        <optgroup label="All company accounts">
                          {allUserLinkedAccounts.map((acc, i) => <option key={`all-${i}`} value={acc.handle}>[{acc.platform}] {acc.handle} ({acc.userName})</option>)}
                        </optgroup>
                      )}
                      <option value="__custom__">+ Type another account…</option>
                    </select>
                  )}
                </div>
              </div>
            </section>

            {/* Notes */}
            <section className={CARD}>
              <label className={HEAD} htmlFor="sale-notes"><span className={HEAD_ICON}><StickyNote size={17} aria-hidden="true" /></span> Notes <span className="text-[13px] font-normal text-slate-500">(optional)</span></label>
              <textarea id="sale-notes" rows="3" placeholder="What you talked about, what happens next…" value={formData.notes} onChange={set('notes')}
                className={`${F} h-auto min-h-[96px] py-3`} />
            </section>

            {duplicates.length > 0 && (
              <div role="alert" className="rounded-2xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 p-4 text-[14px] text-amber-900 dark:text-amber-100">
                <p className="flex items-center gap-2 font-black text-[15px]"><AlertTriangle size={18} aria-hidden="true" className="shrink-0" /> This person is already in Sales</p>
                <ul className="mt-2 space-y-1.5">
                  {duplicates.map((d) => (
                    <li key={d.id}>
                      <b>{d.candidateName}</b> · same {d.samePhone && d.sameEmail ? 'phone and email' : d.samePhone ? 'phone number' : 'email'}
                      {' · '}<b>{d.month || '—'}</b> sheet · {d.date || 'no date'} · added by {d.leadBy || 'staff'}
                      {d.feedback ? <> · <span className="opacity-80">{d.feedback}</span></> : null}
                    </li>
                  ))}
                </ul>
                <p className="mt-2 opacity-80">{editing ? 'Check this is not the same person before saving.' : 'Open that entry instead, or press “Add anyway” if this really is a different person.'}</p>
              </div>
            )}
          </div>

          {/* Actions: always on screen */}
          <div className="shrink-0 flex gap-2.5 px-3 sm:px-5 py-3 border-t border-slate-200 dark:border-slate-700/70 bg-white dark:bg-[#1e1c26]" style={{ paddingBottom: 'max(env(safe-area-inset-bottom, 0px), 12px)' }}>
            <button type="button" onClick={onClose}
              className="h-12 px-5 rounded-xl border border-slate-300 dark:border-slate-600 text-[15px] font-black text-slate-800 dark:text-white whitespace-nowrap cursor-pointer">Cancel</button>
            <button type="submit" disabled={saving}
              className={`flex-1 h-12 px-5 rounded-xl text-white text-[16px] font-black whitespace-nowrap cursor-pointer flex items-center justify-center gap-2 disabled:opacity-60 ${duplicates.length && !editing ? 'bg-amber-600' : 'bg-brand-800 hover:bg-[#4a2f9c]'}`}>
              {duplicates.length && !editing ? <AlertTriangle size={18} /> : <CheckCircle2 size={18} />}
              <span>{saving ? 'Saving…' : editing ? 'Save changes' : duplicates.length ? 'Add anyway' : 'Save sale'}</span>
            </button>
          </div>
        </form>

      </div>
    </div>,
    document.body
  );
}
