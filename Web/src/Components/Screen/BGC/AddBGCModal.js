import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { ShieldCheck, X, Building2, User, Phone, Mail, CheckSquare } from 'lucide-react';
import { useToast } from '../../context/ToastContext';

export default function AddBGCModal({ isOpen, onClose, onAddBGC }) {
  const toast = useToast();

  const [formData, setFormData] = useState({
    candidateName: '',
    role: 'Full Stack Engineer',
    clientCompany: 'GeniusBridgeTech Internal',
    email: '',
    phone: '',
    bgcType: 'FULL_SUITE',
    status: 'IN_PROGRESS',
    previousCompany: '',
    addressCheck: 'VERIFIED',
    employmentCheck: 'IN_PROGRESS',
    criminalCheck: 'VERIFIED',
    educationCheck: 'VERIFIED',
    notes: '',
  });

  if (!isOpen) return null;

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!formData.candidateName.trim() || !formData.phone.trim()) {
      toast.warning('Please enter Candidate Name and Phone');
      return;
    }

    const newCase = {
      id: Date.now(),
      caseId: `BGC-${Math.floor(1000 + Math.random() * 9000)}`,
      candidateName: formData.candidateName.trim(),
      role: formData.role.trim(),
      clientCompany: formData.clientCompany.trim(),
      email: formData.email.trim(),
      phone: formData.phone.trim(),
      bgcType: formData.bgcType,
      status: formData.status,
      previousCompany: formData.previousCompany.trim() || 'N/A',
      addressCheck: formData.addressCheck,
      employmentCheck: formData.employmentCheck,
      criminalCheck: formData.criminalCheck,
      educationCheck: formData.educationCheck,
      initiatedDate: new Date().toISOString().split('T')[0],
      notes: formData.notes.trim(),
    };

    onAddBGC(newCase);
    onClose();
    setFormData({
      candidateName: '',
      role: 'Full Stack Engineer',
      clientCompany: 'GeniusBridgeTech Internal',
      email: '',
      phone: '',
      bgcType: 'FULL_SUITE',
      status: 'IN_PROGRESS',
      previousCompany: '',
      addressCheck: 'VERIFIED',
      employmentCheck: 'IN_PROGRESS',
      criminalCheck: 'VERIFIED',
      educationCheck: 'VERIFIED',
      notes: '',
    });
  };

  return createPortal(
    <div className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/65 backdrop-blur-xs p-4 animate-in fade-in duration-150">
      <div className="relative w-full max-w-lg bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        
        {/* Modal Header */}
        <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldCheck size={18} className="text-purple-600 dark:text-purple-400" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Initiate New Background Check (BGC) Case
            </h3>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        {/* Modal Form */}
        <form onSubmit={handleSubmit} className="p-5 space-y-3.5 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                Candidate Full Name *
              </label>
              <input
                type="text"
                required
                placeholder="e.g. Rahul Patil"
                value={formData.candidateName}
                onChange={(e) => setFormData({ ...formData, candidateName: e.target.value })}
                className="w-full px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-1 focus:ring-purple-500 focus:outline-hidden font-medium"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                Role / Designation *
              </label>
              <input
                type="text"
                required
                placeholder="e.g. Lead React Developer"
                value={formData.role}
                onChange={(e) => setFormData({ ...formData, role: e.target.value })}
                className="w-full px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-1 focus:ring-purple-500 focus:outline-hidden font-medium"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                Client / Hiring Entity
              </label>
              <input
                type="text"
                placeholder="e.g. Apex Global Systems"
                value={formData.clientCompany}
                onChange={(e) => setFormData({ ...formData, clientCompany: e.target.value })}
                className="w-full px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-1 focus:ring-purple-500 focus:outline-hidden font-medium"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                Previous Employer
              </label>
              <input
                type="text"
                placeholder="e.g. Infosys / TCS"
                value={formData.previousCompany}
                onChange={(e) => setFormData({ ...formData, previousCompany: e.target.value })}
                className="w-full px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-1 focus:ring-purple-500 focus:outline-hidden font-medium"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                Phone Number *
              </label>
              <input
                type="text"
                required
                placeholder="+91 98765 43210"
                value={formData.phone}
                onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                className="w-full px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-1 focus:ring-purple-500 focus:outline-hidden font-mono"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                Official Email
              </label>
              <input
                type="email"
                placeholder="rahul.p@gmail.com"
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                className="w-full px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-1 focus:ring-purple-500 focus:outline-hidden"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
            <div>
              <label className="block text-[10px] font-bold text-slate-500 mb-1">Address Check</label>
              <select
                value={formData.addressCheck}
                onChange={(e) => setFormData({ ...formData, addressCheck: e.target.value })}
                className="w-full p-1 rounded bg-white dark:bg-slate-900 border text-[11px] font-semibold"
              >
                <option value="VERIFIED">✅ Verified</option>
                <option value="IN_PROGRESS">⏳ In Progress</option>
                <option value="DISCREPANCY">❌ Discrepancy</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-bold text-slate-500 mb-1">Past Experience</label>
              <select
                value={formData.employmentCheck}
                onChange={(e) => setFormData({ ...formData, employmentCheck: e.target.value })}
                className="w-full p-1 rounded bg-white dark:bg-slate-900 border text-[11px] font-semibold"
              >
                <option value="VERIFIED">✅ Verified</option>
                <option value="IN_PROGRESS">⏳ In Progress</option>
                <option value="DISCREPANCY">❌ Discrepancy</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-bold text-slate-500 mb-1">Criminal / Police</label>
              <select
                value={formData.criminalCheck}
                onChange={(e) => setFormData({ ...formData, criminalCheck: e.target.value })}
                className="w-full p-1 rounded bg-white dark:bg-slate-900 border text-[11px] font-semibold"
              >
                <option value="VERIFIED">✅ Cleared</option>
                <option value="IN_PROGRESS">⏳ Pending</option>
                <option value="DISCREPANCY">❌ Flagged</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-bold text-slate-500 mb-1">Education Degree</label>
              <select
                value={formData.educationCheck}
                onChange={(e) => setFormData({ ...formData, educationCheck: e.target.value })}
                className="w-full p-1 rounded bg-white dark:bg-slate-900 border text-[11px] font-semibold"
              >
                <option value="VERIFIED">✅ Verified</option>
                <option value="IN_PROGRESS">⏳ In Progress</option>
                <option value="DISCREPANCY">❌ Discrepancy</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
              Overall BGC Status
            </label>
            <select
              value={formData.status}
              onChange={(e) => setFormData({ ...formData, status: e.target.value })}
              className="w-full px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-1 focus:ring-purple-500 focus:outline-hidden font-medium cursor-pointer"
            >
              <option value="IN_PROGRESS">⏳ IN PROGRESS (Under Verification)</option>
              <option value="CLEARED">✅ CLEARED (All Checks Passed)</option>
              <option value="FLAGGED">⚠️ FLAGGED (Discrepancy Found)</option>
            </select>
          </div>

          <div className="flex gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-1.5 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-bold hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="flex-1 py-1.5 px-3 rounded-lg bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-700 hover:to-pink-700 text-white font-bold shadow-md shadow-purple-500/25 transition-all cursor-pointer"
            >
              Initiate BGC Case
            </button>
          </div>
        </form>

      </div>
    </div>,
    document.body
  );
}
