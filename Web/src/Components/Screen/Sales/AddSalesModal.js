import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { TrendingUp, X, User, Phone, Mail, Globe, DollarSign, Calendar, FileText, CheckCircle2, Share2, Sparkles, Edit3 } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import Backend from '../../Backend/Backend';

export default function AddSalesModal({ isOpen, onClose, onAddSale, usersList = [] }) {
  const toast = useToast();

  const [availableUsers, setAvailableUsers] = useState(usersList);
  const [selectedUserLinkedAccounts, setSelectedUserLinkedAccounts] = useState([]);
  const [isCustomHandle, setIsCustomHandle] = useState(false);

  const [formData, setFormData] = useState({
    date: new Date().toLocaleDateString('en-US'),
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
    month: 'September'
  });

  // Load backend users if not supplied or empty
  useEffect(() => {
    if (usersList && usersList.length > 0) {
      setAvailableUsers(usersList);
    } else if (isOpen) {
      (async () => {
        try {
          const backend = await new Backend().init();
          const res = await backend.getUsers();
          if (res && res.error === 'False' && Array.isArray(res.data)) {
            setAvailableUsers(res.data);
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
        const defaultLeadBy = prev.leadBy || availableUsers[0]?.name || availableUsers[0]?.username || '';
        const defaultCallBy = prev.callBy || availableUsers[0]?.name || availableUsers[0]?.username || '';
        return {
          ...prev,
          leadBy: defaultLeadBy,
          callBy: defaultCallBy
        };
      });
    }
  }, [availableUsers, isOpen]);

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

  if (!isOpen) return null;

  const handleSubmit = (e) => {
    e.preventDefault();
    const userType = Number(localStorage.getItem('userType') || 1);
    if (userType !== 1 && userType !== 3) {
      toast.error('Only Admin (Type 1) and Manager (Type 3) are authorized to create sales records');
      return;
    }

    if (!formData.candidateName || !formData.contactNumber) {
      toast.warning('Please enter Candidate Name and Contact Number');
      return;
    }

    const defaultStaff = availableUsers[0]?.name || availableUsers[0]?.username || 'Staff';
    const newSale = {
      id: Date.now(),
      date: formData.date || new Date().toLocaleDateString('en-US'),
      leadBy: formData.leadBy.trim() || defaultStaff,
      callBy: formData.callBy.trim() || defaultStaff,
      linkedInId: formData.linkedInId.trim() || (availableUsers[0]?.username || 'Outreach'),
      candidateName: formData.candidateName.trim().toUpperCase(),
      jobRole: formData.jobRole.trim(),
      visa: formData.visa,
      contactNumber: formData.contactNumber.trim(),
      feedback: formData.feedback,
      linkedInUrl: formData.linkedInUrl.trim(),
      email: formData.email.trim(),
      amount: formData.amount.trim() || '$200',
      notes: formData.notes.trim(),
      month: formData.month || 'September',
      createdAt: new Date().toISOString()
    };

    onAddSale(newSale);
    onClose();
    setIsCustomHandle(false);
    setFormData({
      date: new Date().toLocaleDateString('en-US'),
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
      month: 'September'
    });
  };

  const feedbackOptions = [
    'Voice Mail> Call Reschedule',
    'Company detail sent, $200',
    'Company detail sent, $300/$500',
    'Had call on Google meet/ $300-1000',
    'Not ready to pay anything/ do not call',
    'Deal Closed / Signed',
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
    <div className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/65 backdrop-blur-xs p-3 sm:p-4 animate-in fade-in duration-150">
      <div className="relative w-full max-w-2xl bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden max-h-[92vh] flex flex-col">
        
        {/* Modal Header */}
        <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-slate-50/80 dark:bg-slate-800/40 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-gradient-to-tr from-purple-600 to-indigo-600 text-white shadow-md shadow-purple-500/20">
              <TrendingUp size={18} />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Add New Sales Record</h3>
              <p className="text-[11px] text-slate-400">Record outreach details matching company sales roster</p>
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
                required
                placeholder="e.g. 9/1/2026"
                value={formData.date}
                onChange={(e) => setFormData({ ...formData, date: e.target.value })}
                className="w-full px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-1 focus:ring-purple-500 outline-none font-medium"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                Month Sheet Tab *
              </label>
              <select
                value={formData.month}
                onChange={(e) => setFormData({ ...formData, month: e.target.value })}
                className="w-full px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-1 focus:ring-purple-500 outline-none font-medium cursor-pointer"
              >
                {['September', 'August', 'July', 'June', 'May', 'April', 'March', 'Feb', 'Jan', 'Dec', 'Nov', 'Oct', 'Signed'].map(m => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            </div>
          </div>

          {/* Row 2: Sales Rep / Lead By, Call By, LinkedIn ID (Linked outreach account) */}
          <div className="p-3 rounded-xl bg-purple-50/40 dark:bg-purple-950/20 border border-purple-200/60 dark:border-purple-800/40 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-purple-900 dark:text-purple-300 uppercase tracking-wider">
                Sales Rep & Outreach Account Mapping
              </span>
              <span className="text-[10px] text-purple-600 dark:text-purple-400 font-medium">
                {availableUsers.length} Loaded Users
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
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                Job Role / Domain *
              </label>
              <input
                type="text"
                required
                list="job-roles-list"
                placeholder="e.g. Scrum Master, Cloud Engineer"
                value={formData.jobRole}
                onChange={(e) => setFormData({ ...formData, jobRole: e.target.value })}
                className="w-full px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-1 focus:ring-purple-500 outline-none font-medium"
              />
              <datalist id="job-roles-list">
                {jobRoles.map(r => <option key={r} value={r} />)}
              </datalist>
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
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                Feedback / Pipeline Stage *
              </label>
              <select
                value={formData.feedback}
                onChange={(e) => setFormData({ ...formData, feedback: e.target.value })}
                className="w-full px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-1 focus:ring-purple-500 outline-none font-bold cursor-pointer"
              >
                {feedbackOptions.map(f => (
                  <option key={f} value={f}>{f}</option>
                ))}
              </select>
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
              className="flex-1 py-2 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white font-bold shadow-md shadow-purple-500/25 cursor-pointer transition-all flex items-center justify-center gap-1.5"
            >
              <CheckCircle2 size={15} />
              <span>Save Sales Record</span>
            </button>
          </div>
        </form>

      </div>
    </div>,
    document.body
  );
}
