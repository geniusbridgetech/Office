import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Award, X, Building2, User, Calendar, DollarSign } from 'lucide-react';
import { useToast } from '../../context/ToastContext';

export default function AddPlacementModal({ isOpen, onClose, onAddPlacement }) {
  const toast = useToast();

  const [formData, setFormData] = useState({
    candidateName: '',
    clientCompany: '',
    role: 'Full Stack Engineer',
    ctc: '8.5',
    joiningDate: new Date(Date.now() + 14 * 86400000).toISOString().split('T')[0],
    email: '',
    phone: '',
    status: 'OFFER_ACCEPTED',
    workMode: 'HYBRID',
    notes: '',
  });

  if (!isOpen) return null;

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!formData.candidateName.trim() || !formData.clientCompany.trim() || !formData.phone.trim()) {
      toast.warning('Please enter Candidate Name, Company, and Contact info');
      return;
    }

    const newPlacement = {
      id: Date.now(),
      placementCode: `PLC-${Math.floor(1000 + Math.random() * 9000)}`,
      candidateName: formData.candidateName.trim(),
      clientCompany: formData.clientCompany.trim(),
      role: formData.role.trim(),
      ctc: `${formData.ctc} LPA`,
      joiningDate: formData.joiningDate,
      email: formData.email.trim(),
      phone: formData.phone.trim(),
      status: formData.status,
      workMode: formData.workMode,
      notes: formData.notes.trim(),
    };

    onAddPlacement(newPlacement);
    onClose();
    setFormData({
      candidateName: '',
      clientCompany: '',
      role: 'Full Stack Engineer',
      ctc: '8.5',
      joiningDate: new Date(Date.now() + 14 * 86400000).toISOString().split('T')[0],
      email: '',
      phone: '',
      status: 'OFFER_ACCEPTED',
      workMode: 'HYBRID',
      notes: '',
    });
  };

  return createPortal(
    <div className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/65 backdrop-blur-xs p-4 animate-in fade-in duration-150">
      <div className="relative w-full max-w-lg bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        
        {/* Modal Header */}
        <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Award size={18} className="text-purple-600 dark:text-purple-400" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Create New Placement Record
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
                placeholder="e.g. Aditya Sharma"
                value={formData.candidateName}
                onChange={(e) => setFormData({ ...formData, candidateName: e.target.value })}
                className="w-full px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-1 focus:ring-purple-500 focus:outline-hidden font-medium"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                Placed Client Company *
              </label>
              <input
                type="text"
                required
                placeholder="e.g. Apex Tech Global"
                value={formData.clientCompany}
                onChange={(e) => setFormData({ ...formData, clientCompany: e.target.value })}
                className="w-full px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-1 focus:ring-purple-500 focus:outline-hidden font-medium"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                Job Designation / Role *
              </label>
              <input
                type="text"
                required
                placeholder="e.g. Senior Frontend Engineer"
                value={formData.role}
                onChange={(e) => setFormData({ ...formData, role: e.target.value })}
                className="w-full px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-1 focus:ring-purple-500 focus:outline-hidden font-medium"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                Offered Package CTC (LPA in ₹) *
              </label>
              <input
                type="number"
                step="0.1"
                required
                placeholder="8.5"
                value={formData.ctc}
                onChange={(e) => setFormData({ ...formData, ctc: e.target.value })}
                className="w-full px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-1 focus:ring-purple-500 focus:outline-hidden font-mono font-bold"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                Expected Joining Date
              </label>
              <input
                type="date"
                value={formData.joiningDate}
                onChange={(e) => setFormData({ ...formData, joiningDate: e.target.value })}
                className="w-full px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-1 focus:ring-purple-500 focus:outline-hidden font-medium"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                Work Mode
              </label>
              <select
                value={formData.workMode}
                onChange={(e) => setFormData({ ...formData, workMode: e.target.value })}
                className="w-full px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-1 focus:ring-purple-500 focus:outline-hidden font-medium cursor-pointer"
              >
                <option value="ONSITE">🏢 Onsite (Office)</option>
                <option value="HYBRID">🔄 Hybrid (2-3 days office)</option>
                <option value="REMOTE">🌐 100% Remote</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                Candidate Phone *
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
                Candidate Email
              </label>
              <input
                type="email"
                placeholder="aditya.s@gmail.com"
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                className="w-full px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-1 focus:ring-purple-500 focus:outline-hidden"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
              Placement Status
            </label>
            <select
              value={formData.status}
              onChange={(e) => setFormData({ ...formData, status: e.target.value })}
              className="w-full px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-1 focus:ring-purple-500 focus:outline-hidden font-medium cursor-pointer"
            >
              <option value="OFFER_ACCEPTED">📋 Offer Accepted (Onboarding)</option>
              <option value="JOINED">🎉 Joined & Active</option>
              <option value="OFFER_EXTENDED">⏳ Offer Extended (Pending Signature)</option>
              <option value="ON_HOLD">⏸️ On Hold</option>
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
              Add Placement
            </button>
          </div>
        </form>

      </div>
    </div>,
    document.body
  );
}
