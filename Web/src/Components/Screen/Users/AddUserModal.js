import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Users, X, Eye, EyeOff } from 'lucide-react';
import { useToast } from '../../context/ToastContext';

export default function AddUserModal({ isOpen, onClose, onAddUser, currentUserType }) {
  const toast = useToast();

  const effectiveUserType = currentUserType !== undefined ? Number(currentUserType) : Number(localStorage.getItem('userType') || 1);
  const isHR = effectiveUserType === 2;
  const isManager = effectiveUserType === 3;

  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formData, setFormData] = useState({
    name: '',
    username: '',
    password: '',
    email: '',
    mobile: '',
    userType: isHR ? '3' : '4', // 1: Admin, 2: HR, 3: Manager, 4: User, 5: Candidate
    status: 1,
  });

  // When modal opens or role changes, set appropriate default role
  React.useEffect(() => {
    if (isOpen) {
      setFormData(prev => ({
        ...prev,
        userType: isHR ? '3' : isManager ? '4' : (prev.userType || '4')
      }));
    }
  }, [isOpen, isHR, isManager]);

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.name || !formData.username || !formData.password || !formData.mobile) {
      toast.warning('Please enter Name, Username, Password, and Mobile Number');
      return;
    }

    if (formData.password.length < 4) {
      toast.warning('Password must be at least 4 characters long');
      return;
    }

    if (isHR && parseInt(formData.userType) !== 3) {
      toast.warning('HR accounts are only allowed to create Manager (Type 3) accounts');
      return;
    }

    if (isManager && ![4, 5].includes(parseInt(formData.userType))) {
      toast.warning('Managers are only allowed to create User (Type 4) or Candidate (Type 5) accounts');
      return;
    }

    const newUser = {
      name: formData.name.trim(),
      username: formData.username.trim().toUpperCase(),
      email: formData.email.trim() || `${formData.username.toLowerCase()}@geniusbridgetech.com`,
      mobile: formData.mobile.trim(),
      type: parseInt(formData.userType), // 1: Admin, 2: HR, 3: Manager, 4: User, 5: Candidate
      status: parseInt(formData.status),
      password: formData.password.trim(),
      cpassword: formData.password.trim(),
      linked_accounts: []
    };

    setIsSubmitting(true);
    try {
      const ok = await onAddUser(newUser);
      if (ok) {
        onClose();
        setFormData({
          name: '',
          username: '',
          password: '',
          email: '',
          mobile: '',
          userType: isHR ? '3' : '4',
          status: 1,
        });
      }
    } catch (err) {
      console.error('Error submitting new user:', err);
    } finally {
      setIsSubmitting(false);
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/65 backdrop-blur-xs p-3 sm:p-4 animate-in fade-in duration-150">
      <div className="relative w-full max-w-lg bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden max-h-[92vh] flex flex-col">

        {/* Modal Header */}
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-slate-50/80 dark:bg-slate-800/40 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-gradient-to-tr from-purple-600 to-indigo-600 text-white shadow-md shadow-purple-500/20">
              <Users size={18} />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Create New User Account</h3>
              <p className="text-[11px] text-slate-400">Configure role, credentials & contact details</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        {/* Modal Form */}
        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto custom-scrollbar flex-1 text-xs">
          
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                Full Name *
              </label>
              <input
                type="text"
                required
                placeholder="e.g. Ramesh Kumar"
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-purple-500 outline-none font-medium"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                Username (Client / Login ID) *
              </label>
              <input
                type="text"
                required
                placeholder="e.g. RAMESH01"
                value={formData.username}
                onChange={(e) => setFormData({ ...formData, username: e.target.value.toUpperCase() })}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-purple-500 outline-none uppercase font-mono font-bold"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                Password *
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  placeholder="Min. 4 characters"
                  value={formData.password}
                  onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                  className="w-full px-3 py-2 pr-9 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-purple-500 outline-none font-mono"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                Phone / Mobile Number *
              </label>
              <input
                type="text"
                required
                placeholder="9876543210"
                value={formData.mobile}
                onChange={(e) => setFormData({ ...formData, mobile: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-purple-500 outline-none font-mono font-semibold"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                User Role & Department *
              </label>
              <select
                value={formData.userType}
                onChange={(e) => setFormData({ ...formData, userType: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-purple-500 outline-none font-medium cursor-pointer"
              >
                {isHR ? (
                  <option value="3">👔 Manager (Type 3 - Operations Manager)</option>
                ) : isManager ? (
                  <>
                    <option value="4">👤 User / Staff (Type 4 - Sales / Lead Gen)</option>
                    <option value="5">🎓 Candidate (Type 5 - Candidate)</option>
                  </>
                ) : (
                  <>
                    <option value="2">💼 HR (Type 2 - Human Resources)</option>
                    <option value="3">👔 Manager (Type 3 - Operations Manager)</option>
                    <option value="4">👤 User / Staff (Type 4 - Sales / Lead Gen)</option>
                    <option value="5">🎓 Candidate (Type 5 - Candidate)</option>
                  </>
                )}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                Official Email
              </label>
              <input
                type="email"
                placeholder="user@geniusbridgetech.com"
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-purple-500 outline-none"
              />
            </div>
          </div>

          {/* Form Actions */}
          <div className="flex gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="flex-1 py-2 px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-bold hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="flex-1 py-2 px-3 rounded-xl bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-700 hover:to-pink-700 text-white font-bold shadow-md shadow-purple-500/25 transition-all cursor-pointer disabled:opacity-60"
            >
              {isSubmitting ? 'Creating User...' : 'Create Account'}
            </button>
          </div>
        </form>

      </div>
    </div>,
    document.body
  );
}
