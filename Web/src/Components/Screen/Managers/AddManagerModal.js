import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { UserCheck, X } from 'lucide-react';
import { useToast } from '../../context/ToastContext';

export default function AddManagerModal({ isOpen, onClose, onAddManager }) {
  const toast = useToast();

  const [formData, setFormData] = useState({
    name: '',
    managerId: '',
    email: '',
    phone: '',
    dept: 'Engineering & Tech',
    role: 'Engineering Lead Manager',
    teamSize: '12',
    activeProjects: '4',
    rating: '98%',
  });

  if (!isOpen) return null;

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!formData.name || !formData.phone || !formData.managerId) {
      toast.warning('Please enter manager name, ID, and phone number');
      return;
    }

    const newMgr = {
      id: Date.now(),
      managerId: formData.managerId.trim().toUpperCase(),
      name: formData.name.trim(),
      role: formData.role.trim(),
      dept: formData.dept,
      email: formData.email.trim() || `${formData.name.toLowerCase().replace(/\s+/g, '.')}@geniusbridgetech.com`,
      phone: formData.phone.trim(),
      teamSize: parseInt(formData.teamSize) || 8,
      activeProjects: parseInt(formData.activeProjects) || 3,
      rating: '98%',
      status: 'ACTIVE',
      experience: '5+ Years'
    };

    onAddManager(newMgr);
    onClose();
    setFormData({
      name: '',
      managerId: '',
      email: '',
      phone: '',
      dept: 'Engineering & Tech',
      role: 'Engineering Lead Manager',
      teamSize: '12',
      activeProjects: '4',
      rating: '98%',
    });
  };

  return createPortal(
    <div className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/65 backdrop-blur-xs p-4 animate-in fade-in duration-150">
      <div className="relative w-full max-w-lg bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        
        {/* Modal Header */}
        <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <UserCheck size={18} className="text-blue-600 dark:text-blue-400" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Register New Department Manager</h3>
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
                Manager Full Name *
              </label>
              <input
                type="text"
                required
                placeholder="e.g. Suresh Patel"
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                className="w-full px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-1 focus:ring-blue-500 focus:outline-hidden"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                Manager ID / Code *
              </label>
              <input
                type="text"
                required
                placeholder="e.g. MGR-TECH-05"
                value={formData.managerId}
                onChange={(e) => setFormData({ ...formData, managerId: e.target.value })}
                className="w-full px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-1 focus:ring-blue-500 focus:outline-hidden uppercase font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                Phone / WhatsApp *
              </label>
              <input
                type="text"
                required
                placeholder="+91 98251 00000"
                value={formData.phone}
                onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                className="w-full px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-1 focus:ring-blue-500 focus:outline-hidden"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                Official Email
              </label>
              <input
                type="email"
                placeholder="manager@geniusbridgetech.com"
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                className="w-full px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-1 focus:ring-blue-500 focus:outline-hidden"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                Department
              </label>
              <select
                value={formData.dept}
                onChange={(e) => setFormData({ ...formData, dept: e.target.value })}
                className="w-full px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-1 focus:ring-blue-500 focus:outline-hidden font-medium"
              >
                <option value="Engineering & Tech">Engineering & Tech</option>
                <option value="Sales & Growth">Sales & Growth</option>
                <option value="Operations & Infra">Operations & Infra</option>
                <option value="Human Resources">Human Resources (HR)</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                Manager Designation
              </label>
              <input
                type="text"
                required
                placeholder="e.g. VP of Product & Tech"
                value={formData.role}
                onChange={(e) => setFormData({ ...formData, role: e.target.value })}
                className="w-full px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-1 focus:ring-blue-500 focus:outline-hidden"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                Assigned Team Size (Headcount)
              </label>
              <input
                type="number"
                placeholder="e.g. 15"
                value={formData.teamSize}
                onChange={(e) => setFormData({ ...formData, teamSize: e.target.value })}
                className="w-full px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-1 focus:ring-blue-500 focus:outline-hidden font-mono"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                Active Projects / Sprints
              </label>
              <input
                type="number"
                placeholder="e.g. 5"
                value={formData.activeProjects}
                onChange={(e) => setFormData({ ...formData, activeProjects: e.target.value })}
                className="w-full px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-1 focus:ring-blue-500 focus:outline-hidden font-mono"
              />
            </div>
          </div>

          <div className="flex gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="flex-1 py-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-bold shadow-md cursor-pointer"
            >
              Save Manager
            </button>
          </div>
        </form>

      </div>
    </div>,
    document.body
  );
}
