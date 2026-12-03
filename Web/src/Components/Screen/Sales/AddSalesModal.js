import { companyYmd } from '../../Utils/companyTime';
import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { TrendingUp, X, User, Phone, Mail, Globe, DollarSign, Calendar, FileText, CheckCircle2, Share2, Sparkles, Edit3, AlertTriangle } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import Backend from '../../Backend/Backend';
import { ProofPicker } from './PaymentProof';
import { isDealClosed } from './NewCandidate';
import { currentSheetMonth, todaySalesDate } from './salesMonths';
import { getCurrentUserType, getCurrentUserTeam, isManagementType } from '../../Utils/roles';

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
      linkedInUrl: formData.linkedInUrl.trim(),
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
    'Follow-up Scheduled'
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

  return createPortal(
    <div className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/65 p-3 sm:p-4 animate-in fade-in duration-150">
      <div className="relative w-full max-w-2xl bg-white dark:bg-slate-900 rounded-lg shadow-xl border border-slate-200 dark:border-slate-800 overflow-hidden max-h-[92vh] flex flex-col">
        
        {/* Modal Header */}
        <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-slate-50/80 dark:bg-slate-800/40 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-purple-600 text-white shadow-md ">
              <TrendingUp size={18} />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">{editing ? `Edit ${sale.candidateName || 'Sales Record'}` : 'Add New Sales Record'}</h3>
              <p className="text-[11px] text-slate-400">{editing ? 'Change any detail and save' : 'Record outreach details matching company sales roster'}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X size={16} />
          </button>
        </div>

        {/* Modal Form */}
        <form onSubmit={handleSubmit} className="p-5 space-y-3.5 overflow-y-auto custom-scrollbar flex-1 text-xs">
          
          {/* Row 1: Date & Month */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1 flex items-center gap-1">
                <Calendar size={12} className="text-purple-500" />
                <span>Sales Date (M/D/YYYY) *</span>
              </label>
              <input
                type="text"
                readOnly
                aria-readonly="true"
                value={formData.date}
                title={editing ? 'The date the entry was added' : 'Always today'}
                className="w-full px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-semibold cursor-not-allowed"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                Month Sheet Tab *
              </label>
              <input
                type="text"
                readOnly
                aria-readonly="true"
                value={formData.month}
                title={editing ? 'The month sheet the entry is in' : 'Always this month'}
                className="w-full px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-semibold cursor-not-allowed"
              />
            </div>
          </div>

          {/* Row 2: Sales Rep / Lead By, Call By, LinkedIn ID (Linked outreach account) */}
          <div className="p-3 rounded-xl bg-purple-50/40 dark:bg-purple-950/20 border border-purple-200/60 dark:border-purple-800/40 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-purple-900 dark:text-purple-300 uppercase tracking-wider">
                Sales Rep & Outreach Account Mapping
              </span>
              <span className="text-[10px] text-purple-600 dark:text-purple-400 font-medium">
                {availableUsers.length} Sales staff
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {/* Sales Rep / Lead By */}
              <div>
                <label className="block text-[10px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Sales Rep (Staff) *
                </label>
                {availableUsers.length > 0 ? (
                  <select
                    value={formData.leadBy}
                    onChange={(e) => setFormData({ ...formData, leadBy: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-bold outline-none text-xs cursor-pointer focus:ring-1 focus:ring-purple-500"
                  >
                    {formData.leadBy && !availableUsers.some(u => (u.name || u.username) === formData.leadBy) && (
                      <option value={formData.leadBy}>{formData.leadBy} (not in Sales team)</option>
                    )}
                    {availableUsers.map(u => (
                      <option key={u.id} value={u.name || u.username}>
                        {u.name} (@{u.username})
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    required
                    placeholder="Enter Staff Name"
                    value={formData.leadBy}
                    onChange={(e) => setFormData({ ...formData, leadBy: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-bold outline-none text-xs"
                  />
                )}
              </div>

              {/* Call By */}
              <div>
                <label className="block text-[10px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Call By (Caller) *
                </label>
                {availableUsers.length > 0 ? (
                  <select
                    value={formData.callBy}
                    onChange={(e) => setFormData({ ...formData, callBy: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-bold outline-none text-xs cursor-pointer focus:ring-1 focus:ring-purple-500"
                  >
                    {formData.callBy && !availableUsers.some(u => (u.name || u.username) === formData.callBy) && (
                      <option value={formData.callBy}>{formData.callBy} (not in Sales team)</option>
                    )}
                    {availableUsers.map(u => (
                      <option key={u.id} value={u.name || u.username}>
                        {u.name} (@{u.username})
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    required
                    placeholder="Enter Caller Name"
                    value={formData.callBy}
                    onChange={(e) => setFormData({ ...formData, callBy: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-bold outline-none text-xs"
                  />
                )}
              </div>

              {/* LinkedIn ID / Outreach Account */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[10px] font-bold text-slate-700 dark:text-slate-300">
                    LinkedIn ID / Handle *
                  </label>
                  <button
                    type="button"
                    onClick={() => setIsCustomHandle(!isCustomHandle)}
                    className="text-[9px] text-purple-600 dark:text-purple-400 hover:underline font-semibold flex items-center gap-0.5"
                  >
                    {isCustomHandle ? 'Choose from list' : '+ Custom'}
                  </button>
                </div>

                {isCustomHandle ? (
                  <input
                    type="text"
                    required
                    placeholder="e.g. outreach_handle"
                    value={formData.linkedInId}
                    onChange={(e) => setFormData({ ...formData, linkedInId: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-purple-400 dark:border-purple-600 text-purple-700 dark:text-purple-300 font-mono font-bold outline-none text-xs"
                  />
                ) : (
                  <select
                    value={formData.linkedInId}
                    onChange={(e) => {
                      if (e.target.value === '__custom__') {
                        setIsCustomHandle(true);
                      } else {
                        setFormData({ ...formData, linkedInId: e.target.value });
                      }
                    }}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-purple-600 dark:text-purple-400 font-mono font-bold outline-none text-xs cursor-pointer focus:ring-1 focus:ring-purple-500"
                  >
                    {selectedUserLinkedAccounts.length > 0 && (
                      <optgroup label={`${formData.leadBy || 'Staff'}'s Linked Accounts`}>
                        {selectedUserLinkedAccounts.map((acc, i) => (
                          <option key={`staff-${i}`} value={acc.handle}>
                            [{acc.platform}] {acc.handle}
                          </option>
                        ))}
                      </optgroup>
                    )}

                    {availableUsers.length > 0 && (
                      <optgroup label="User Handles & Outreaches">
                        {availableUsers.map(u => (
                          <option key={`user-${u.id}`} value={u.username || u.name}>
                            @{u.username} ({u.name})
                          </option>
                        ))}
                      </optgroup>
                    )}

                    {allUserLinkedAccounts.length > 0 && (
                      <optgroup label="All Company Social Accounts">
                        {allUserLinkedAccounts.map((acc, i) => (
                          <option key={`all-${i}`} value={acc.handle}>
                            [{acc.platform}] {acc.handle} ({acc.userName})
                          </option>
                        ))}
                      </optgroup>
                    )}

                    <option value="__custom__">+ Enter Custom Handle...</option>
                  </select>
                )}
              </div>
            </div>
          </div>

          {/* Row 3: Candidate Name & Job Role */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                Candidate Name *
              </label>
              <input
                type="text"
                required
                placeholder="e.g. HOULTON O LOSAH"
                value={formData.candidateName}
                onChange={(e) => setFormData({ ...formData, candidateName: e.target.value })}
                className="w-full px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-1 focus:ring-purple-500 outline-none font-bold uppercase"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="sale-job-role" className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                  Job Role / Domain *
                </label>
                <button
                  type="button"
                  onClick={() => {
                    if (isCustomRole) { setIsCustomRole(false); if (!formData.jobRole.trim()) setFormData({ ...formData, jobRole: 'Scrum Master' }); }
                    else { setIsCustomRole(true); setFormData({ ...formData, jobRole: '' }); }
                  }}
                  className="text-[10px] text-purple-600 dark:text-purple-400 hover:underline font-semibold"
                >
                  {isCustomRole ? 'Choose from list' : '+ Custom'}
                </button>
              </div>
              {isCustomRole ? (
                <input
                  id="sale-job-role"
                  type="text"
                  required
                  autoFocus
                  maxLength={80}
                  placeholder="Type the job role, e.g. Salesforce Admin"
                  value={formData.jobRole}
                  onChange={(e) => setFormData({ ...formData, jobRole: e.target.value })}
                  className="w-full px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-purple-400 dark:border-purple-600 text-slate-900 dark:text-white focus:ring-1 focus:ring-purple-500 outline-none font-bold"
                />
              ) : (
                <select
                  id="sale-job-role"
                  value={formData.jobRole}
                  onChange={(e) => {
                    if (e.target.value === '__custom__') { setIsCustomRole(true); setFormData({ ...formData, jobRole: '' }); }
                    else setFormData({ ...formData, jobRole: e.target.value });
                  }}
                  className="w-full px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-1 focus:ring-purple-500 outline-none font-bold cursor-pointer"
                >
                  {otherRole && <option value={otherRole}>{otherRole}</option>}
                  <optgroup label="Job roles">
                    {jobRoles.map(r => <option key={r} value={r}>{r}</option>)}
                  </optgroup>
                  {customRoleList.length > 0 && (
                    <optgroup label="Custom roles you added">
                      {customRoleList.map(r => <option key={r} value={r}>{r}</option>)}
                    </optgroup>
                  )}
                  <option value="__custom__">+ Add custom role…</option>
                </select>
              )}
            </div>
          </div>

          {/* Row 4: Visa Status & Contact Number */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                Visa Status *
              </label>
              <select
                value={formData.visa}
                onChange={(e) => setFormData({ ...formData, visa: e.target.value })}
                className="w-full px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-1 focus:ring-purple-500 outline-none font-bold cursor-pointer"
              >
                {visaOptions.map(v => (
                  <option key={v} value={v}>{v}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1 flex items-center gap-1">
                <Phone size={12} className="text-emerald-500" />
                <span>Contact Number *</span>
              </label>
              <input
                type="text"
                required
                placeholder="e.g. 843-862-7182"
                value={formData.contactNumber}
                onChange={(e) => setFormData({ ...formData, contactNumber: e.target.value })}
                className="w-full px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-1 focus:ring-purple-500 outline-none font-mono font-semibold"
              />
            </div>
          </div>

          {/* Row 5: Feedback / Status Stage & Quoted Amount */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="sale-stage" className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                  Feedback / Pipeline Stage *
                </label>
                <button
                  type="button"
                  onClick={() => {
                    if (isCustomStage) { setIsCustomStage(false); if (!formData.feedback.trim()) setFormData({ ...formData, feedback: 'Voice Mail> Call Reschedule' }); }
                    else { setIsCustomStage(true); setFormData({ ...formData, feedback: '' }); }
                  }}
                  className="text-[10px] text-purple-600 dark:text-purple-400 hover:underline font-semibold"
                >
                  {isCustomStage ? 'Choose from list' : '+ Custom'}
                </button>
              </div>
              {isCustomStage ? (
                <input
                  id="sale-stage"
                  type="text"
                  required
                  autoFocus
                  maxLength={120}
                  placeholder="Type the feedback, e.g. Asked to call after 5 pm"
                  value={formData.feedback}
                  onChange={(e) => setFormData({ ...formData, feedback: e.target.value })}
                  className="w-full px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-purple-400 dark:border-purple-600 text-slate-900 dark:text-white focus:ring-1 focus:ring-purple-500 outline-none font-bold"
                />
              ) : (
                <select
                  id="sale-stage"
                  value={formData.feedback}
                  onChange={(e) => {
                    if (e.target.value === '__custom__') { setIsCustomStage(true); setFormData({ ...formData, feedback: '' }); }
                    else setFormData({ ...formData, feedback: e.target.value });
                  }}
                  className="w-full px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-1 focus:ring-purple-500 outline-none font-bold cursor-pointer"
                >
                  {otherStage && <option value={otherStage}>{otherStage}</option>}
                  <optgroup label="Stages">
                    {feedbackOptions.map(f => <option key={f} value={f}>{f}</option>)}
                  </optgroup>
                  {customStageList.length > 0 && (
                    <optgroup label="Custom feedback you added">
                      {customStageList.map(f => <option key={f} value={f}>{f}</option>)}
                    </optgroup>
                  )}
                  <option value="__custom__">+ Add custom feedback…</option>
                </select>
              )}
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1 flex items-center gap-1">
                <DollarSign size={12} className="text-emerald-500" />
                <span>Quoted Amount / Budget</span>
              </label>
              <input
                type="text"
                placeholder="e.g. $200, $300/$500"
                value={formData.amount}
                onChange={(e) => setFormData({ ...formData, amount: e.target.value })}
                className="w-full px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-1 focus:ring-purple-500 outline-none font-mono font-bold"
              />
            </div>
          </div>

          {/* Row 6: LinkedIn Profile URL & Email */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1 flex items-center gap-1">
                <Globe size={12} className="text-blue-500" />
                <span>LinkedIn Profile URL</span>
              </label>
              <input
                type="text"
                placeholder="https://www.linkedin.com/in/candidate-profile"
                value={formData.linkedInUrl}
                onChange={(e) => setFormData({ ...formData, linkedInUrl: e.target.value })}
                className="w-full px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-1 focus:ring-purple-500 outline-none font-medium"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1 flex items-center gap-1">
                <Mail size={12} className="text-pink-500" />
                <span>Candidate Email Address</span>
              </label>
              <input
                type="email"
                placeholder="candidate@gmail.com"
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                className="w-full px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-1 focus:ring-purple-500 outline-none font-medium"
              />
            </div>
          </div>

          {/* Next follow-up date: from 3 days before it, the entry goes to the top of Sales and shows on Home (not for a closed deal) */}
          {!isDealClosed(formData.feedback) && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="sale-follow-up" className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1 flex items-center gap-1">
                <Calendar size={12} className="text-amber-500" />
                <span>Next Follow-up Date</span>
              </label>
              <input
                id="sale-follow-up"
                type="date"
                value={formData.followUpDate}
                onChange={(e) => setFormData({ ...formData, followUpDate: e.target.value })}
                className="w-full px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-1 focus:ring-purple-500 outline-none font-medium"
              />
            </div>
            <p className="self-end text-[11px] text-slate-500 dark:text-slate-400 pb-1.5">
              3 days before this date the entry moves to the top of Sales and a reminder shows on your dashboard.
            </p>
          </div>
          )}

          {/* Payment: nothing yet, pending (promised amount and date) or received */}
          <fieldset className={`rounded-xl border p-3 ${formData.paymentStatus === 'PENDING' ? 'border-orange-300 bg-orange-50 dark:border-orange-700 dark:bg-orange-950/30' : formData.paymentStatus === 'RECEIVED' ? 'border-emerald-300 bg-emerald-50 dark:border-emerald-800 dark:bg-emerald-950/30' : 'border-slate-200 dark:border-slate-700'}`}>
            <legend className="px-1 text-[11px] font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1">
              <DollarSign size={12} className="text-orange-500" /> Payment
            </legend>
            <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Payment">
              {[['', 'No payment yet'], ['PENDING', 'Payment pending'], ['RECEIVED', 'Payment received']].map(([v, label]) => {
                const on = formData.paymentStatus === v;
                const tone = v === 'PENDING' ? 'bg-orange-500 border-orange-500' : v === 'RECEIVED' ? 'bg-emerald-600 border-emerald-600' : 'bg-slate-700 border-slate-700';
                return (
                  <button key={v || 'none'} type="button" role="radio" aria-checked={on}
                    onClick={() => setFormData({
                      ...formData,
                      paymentStatus: v,
                      paymentAmount: v && !formData.paymentAmount ? (formData.amount || '') : formData.paymentAmount,
                      paymentDate: v === 'RECEIVED' && !formData.paymentDate ? companyYmd() : formData.paymentDate,
                    })}
                    className={`px-3 py-1.5 rounded-lg border text-[12px] font-bold cursor-pointer transition-colors ${on ? `${tone} text-white` : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-slate-400'}`}>
                    {label}
                  </button>
                );
              })}
            </div>
            {formData.paymentStatus && (
              <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="sale-pay-amount" className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                    {formData.paymentStatus === 'PENDING' ? 'Amount they will pay *' : 'Amount received *'}
                  </label>
                  <input id="sale-pay-amount" type="text" placeholder="$300" value={formData.paymentAmount}
                    onChange={(e) => setFormData({ ...formData, paymentAmount: e.target.value })}
                    className="w-full px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-1 focus:ring-purple-500 outline-none font-mono font-bold" />
                </div>
                <div>
                  <label htmlFor="sale-pay-date" className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                    {formData.paymentStatus === 'PENDING' ? 'They will pay on *' : 'Received on'}
                  </label>
                  <input id="sale-pay-date" type="date" value={formData.paymentDate}
                    onChange={(e) => setFormData({ ...formData, paymentDate: e.target.value })}
                    className="w-full px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-1 focus:ring-purple-500 outline-none font-medium" />
                </div>
                {formData.paymentStatus === 'PENDING' && (
                  <p className="sm:col-span-2 text-[11px] text-orange-800 dark:text-orange-200">3 days before this date a payment reminder shows on Sales and your dashboard.</p>
                )}
                {formData.paymentStatus === 'RECEIVED' && (
                  <div className="sm:col-span-2">
                    <p className="text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">Proof of payment</p>
                    <ProofPicker file={proofFile} onChange={setProofFile} existing={!!sale?.hasPaymentProof} />
                  </div>
                )}
              </div>
            )}
          </fieldset>

          {/* Row 7: Additional Notes */}
          <div>
            <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
              Call Feedback & Discussion Notes
            </label>
            <textarea
              rows="2"
              placeholder="Candidate background, meeting outcome, next follow up details..."
              value={formData.notes}
              onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
              className="w-full px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-1 focus:ring-purple-500 outline-none"
            ></textarea>
          </div>

          {duplicates.length > 0 && (
            <div role="alert" className="rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 p-3 text-[12px] text-amber-900 dark:text-amber-100">
              <p className="flex items-center gap-1.5 font-bold text-[13px]">
                <AlertTriangle size={15} aria-hidden="true" /> This person is already in Sales
              </p>
              <ul className="mt-1.5 space-y-1">
                {duplicates.map((d) => (
                  <li key={d.id}>
                    <b>{d.candidateName}</b> · same {d.samePhone && d.sameEmail ? 'phone and email' : d.samePhone ? 'phone number' : 'email'}
                    {' · '}<b>{d.month || '—'}</b> sheet · {d.date || 'no date'} · added by {d.leadBy || 'staff'}
                    {d.feedback ? <> · <span className="opacity-80">{d.feedback}</span></> : null}
                  </li>
                ))}
              </ul>
              <p className="mt-1.5 opacity-80">{editing ? 'Check this is not the same person before saving.' : 'Open that entry instead, or press “Add anyway” if this really is a different person.'}</p>
            </div>
          )}

          {/* Actions */}
          <div className="flex gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className={`flex-1 py-2 rounded-xl text-white font-bold shadow-md cursor-pointer transition-all flex items-center justify-center gap-1.5 disabled:opacity-60 ${duplicates.length && !editing ? 'bg-amber-600 hover:bg-amber-700' : 'bg-purple-600 hover:bg-purple-700'}`}
            >
              {duplicates.length && !editing ? <AlertTriangle size={15} /> : <CheckCircle2 size={15} />}
              <span>{saving ? 'Saving…' : editing ? 'Save Changes' : duplicates.length ? 'Add anyway' : 'Save Sales Record'}</span>
            </button>
          </div>
        </form>

      </div>
    </div>,
    document.body
  );
}
