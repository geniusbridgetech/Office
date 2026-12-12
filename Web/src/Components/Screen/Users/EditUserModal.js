import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { UserCog, X, Eye, EyeOff } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { TEAMS } from '../../Utils/roles';
import { api } from '../Office/officeCommon';
import CallingNumberField from './CallingNumberField';

export default function EditUserModal({ isOpen, onClose, user, onEditUser, currentUserType }) {
  const toast = useToast();

  const effectiveUserType = currentUserType !== undefined ? Number(currentUserType) : Number(localStorage.getItem('userType') || 1);
  const isManager = effectiveUserType === 3;

  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formData, setFormData] = useState({
    id: '',
    name: '',
    username: '',
    email: '',
    mobile: '',
    userType: '4',
    status: 1,
    password: '',
    team: '',
  });

  useEffect(() => {
    if (user) {
      setFormData({
        id: user.id || '',
        name: user.name || '',
        username: user.username || '',
        email: user.email || '',
        google_email: user.google_email || '',
        dob: user.dob ? String(user.dob).slice(0, 10) : '',
        mobile: user.mobile || '',
        userType: String(user.type || 4),
        status: user.status !== undefined ? user.status : 1,
        password: '',
        team: user.team || '',
        calling_number: user.calling_number || '',
      });
    }
  }, [user, isOpen]);

  if (!isOpen || !user) return null;

  // Admin can move a person between Recruiter (Sales = Recruiter + Sales department), HR and Manager. Not candidates or Admins.
  const canChangeRole = effectiveUserType === 1 && [2, 3, 4].includes(Number(user.type));
  const roleChanged = canChangeRole && (Number(formData.userType) !== Number(user.type)
    || (formData.userType === '4' && String(formData.team || '') !== String(user.team || '')));

  const getRoleLabel = (type) => {
    switch (parseInt(type)) {
      case 1: return 'Admin (Type 1)';
      case 2: return 'HR (Type 2)';
      case 3: return 'Manager (Type 3)';
      case 5: return 'Candidate (Type 5)';
      case 6: return 'Calling (Type 6)';
      default: return 'Recruiter (Type 4)';
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.name) {
      toast.warning('Please enter Full Name');
      return;
    }

    if (formData.password && formData.password.length < 4) {
      toast.warning('New Password must be at least 4 characters long');
      return;
    }

    const updatedData = {
      id: user.id,
      name: formData.name.trim(),
      email: formData.email.trim(),
      google_email: (formData.google_email || '').trim(),
      dob: formData.dob || '',
      mobile: formData.mobile.trim(),
      status: parseInt(formData.status),
    };
    if (String(formData.userType) === '4' && !roleChanged) updatedData.team = formData.team || null;
    // A Calling user's number: only an Admin changes it (the server checks nobody else has it)
    const isCalling = Number(user.type) === 6;
    if (isCalling && effectiveUserType === 1) {
      if (!formData.calling_number) { toast.warning('Choose the phone number for this Calling user'); return; }
      if (formData.calling_number !== (user.calling_number || '')) updatedData.calling_number = formData.calling_number;
    }

    if (formData.password && formData.password.trim() !== '') {
      updatedData.password = formData.password.trim();
    }

    setIsSubmitting(true);
    try {
      if (roleChanged) {
        const r = await api('changeUserRole', { user_id: user.id, type: Number(formData.userType), team: formData.userType === '4' ? (formData.team || null) : null });
        if (r?.error !== 'False') { toast.error(r?.message || 'Could not change the role'); return; }
        if (r.data?.changed) toast.success(r.message);
      }
      const ok = await onEditUser(updatedData);
      if (ok) {
        onClose();
      }
    } catch (err) {
      console.error('Error updating user:', err);
    } finally {
      setIsSubmitting(false);
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[99999] flex items-center justify-center bg-slate-950/55 backdrop-blur-[2px] p-3 sm:p-4 animate-in fade-in duration-150">
      <div className="relative w-full max-w-lg rounded-2xl bg-white dark:bg-[#1e1c26] shadow-2xl overflow-hidden max-h-[92vh] flex flex-col">

        {/* Modal Header */}
        <div className="px-5 py-4 flex items-center justify-between gap-3 bg-brand-800 text-white shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-white/15 text-white flex items-center justify-center shrink-0">
              <UserCog size={21} />
            </div>
            <div>
              <h3 className="text-[17px] font-black text-white truncate">
                Edit user · @{user.username}
              </h3>
              <p className="text-[12.5px] text-white/80">Update credentials, contact info & account status</p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="w-9 h-9 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer shrink-0"
          >
            <X size={18} />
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
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-purple-500 outline-none font-medium"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                Username (Immutable)
              </label>
              <input
                type="text"
                disabled
                value={formData.username}
                className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-slate-500 font-mono font-bold cursor-not-allowed uppercase"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                Phone / Mobile Number
              </label>
              <input
                type="text"
                value={formData.mobile}
                onChange={(e) => setFormData({ ...formData, mobile: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-purple-500 outline-none font-mono"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                Official Email
              </label>
              <input
                type="email"
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-purple-500 outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                Google sign-in email <span className="font-normal text-slate-500">(optional)</span>
              </label>
              <input
                type="email"
                placeholder="their.name@gmail.com"
                value={formData.google_email || ''}
                onChange={(e) => setFormData({ ...formData, google_email: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-purple-500 outline-none"
              />
            </div>
            <div>
              <label htmlFor="edit-dob" className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                Date of birth <span className="font-normal text-slate-500">(optional)</span>
              </label>
              <input
                id="edit-dob"
                type="date"
                min="1920-01-01"
                max={new Date().toISOString().slice(0, 10)}
                value={formData.dob || ''}
                onChange={(e) => setFormData({ ...formData, dob: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-purple-500 outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="edit-user-role" className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                {canChangeRole ? 'Role' : 'Role (cannot be changed)'}
              </label>
              {canChangeRole ? (
                <select
                  id="edit-user-role"
                  value={formData.userType === '4' ? (String(formData.team).toUpperCase() === 'SALES' ? 'SALES' : '4') : formData.userType}
                  onChange={(e) => {
                    const v = e.target.value;
                    // Sales = the Sales team; Recruiter keeps its pipeline step (never Sales); HR / Manager have no team
                    if (v === 'SALES') setFormData({ ...formData, userType: '4', team: 'SALES' });
                    else if (v === '4') setFormData({ ...formData, userType: '4', team: String(formData.team).toUpperCase() === 'SALES' ? '' : formData.team });
                    else setFormData({ ...formData, userType: v, team: '' });
                  }}
                  className="w-full px-3 py-2 rounded-md bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-bold focus:ring-1 focus:ring-brand-500 outline-none cursor-pointer"
                >
                  <option value="4">Recruiter</option>
                  <option value="SALES">Sales</option>
                  <option value="2">HR</option>
                  <option value="3">Manager</option>
                </select>
              ) : (
              <div className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-bold flex items-center justify-between">
                <span>{getRoleLabel(formData.userType)}</span>
                <span className="text-[10px] text-slate-400 font-medium">Locked</span>
              </div>
              )}
              {roleChanged && <p className="mt-1 text-[11px] font-semibold text-amber-700 dark:text-amber-300">They will be signed out once so their app shows the new role.</p>}
            </div>

            {Number(user.type) === 6 && effectiveUserType === 1 && (
              <CallingNumberField value={formData.calling_number} userId={user.id} onChange={(v) => setFormData((f) => ({ ...f, calling_number: v }))} id="edit-calling-number" />
            )}
            {String(formData.userType) === '4' && !(canChangeRole && String(formData.team).toUpperCase() === 'SALES') && (
              <div>
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Department
                </label>
                <select
                  value={formData.team}
                  onChange={(e) => setFormData({ ...formData, team: e.target.value })}
                  className="w-full px-3 py-2 rounded-md bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-1 focus:ring-brand-500 outline-none"
                >
                  <option value="">No department</option>
                  {TEAMS.filter((t) => !canChangeRole || t.id !== 'SALES').map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                </select>
              </div>
            )}

            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                Account Status
              </label>
              <select
                value={formData.status}
                onChange={(e) => setFormData({ ...formData, status: parseInt(e.target.value) })}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-purple-500 outline-none font-semibold cursor-pointer"
              >
                <option value="1">Active Account</option>
                <option value="0">Disabled / Suspended</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
              Change Password (Leave blank to keep current)
            </label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                placeholder="Enter new password"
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

          {/* Form Actions */}
          <div className="flex gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="flex-1 h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 whitespace-nowrap text-slate-600 dark:text-slate-300 font-bold hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="flex-1 h-11 px-3 rounded-xl bg-brand-800 hover:bg-brand-700 text-white font-bold whitespace-nowrap shadow-md transition-all cursor-pointer disabled:opacity-60"
            >
              {isSubmitting ? 'Saving Changes...' : 'Save User Details'}
            </button>
          </div>
        </form>

      </div>
    </div>,
    document.body
  );
}
