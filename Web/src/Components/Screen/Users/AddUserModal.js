import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Users, X, Eye, EyeOff } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { cloudVoiceReady } from '../../Voice/voiceApi';
import { ROLES, TEAMS, manageableTypes, getCurrentUserType } from '../../Utils/roles';
import CallingNumberField from './CallingNumberField';
import { useKeepUnsaved, UnsavedNote } from '../../Utils/keepUnsaved';

export default function AddUserModal({ isOpen, onClose, onAddUser, currentUserType, preferredType, preferredTeam = '' }) {
  const toast = useToast();

  const effectiveUserType = currentUserType !== undefined ? Number(currentUserType) : getCurrentUserType();
  // Roles this user may create (Admin → HR/Manager/User, HR → Manager/User, Manager → User)
  const creatableTypes = manageableTypes(effectiveUserType);
  // The tab the person is on (Candidates, Staff, …) decides the starting role when it is one they can create
  const defaultType = String(creatableTypes.includes(Number(preferredType)) ? Number(preferredType) : creatableTypes.includes(4) ? 4 : (creatableTypes[0] || 4));

  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formData, setFormData] = useState({
    name: '',
    username: '',
    password: '',
    email: '',
    mobile: '',
    userType: defaultType,
    status: 1,
    team: '',
    google_email: '',
    dob: '',
    cloud_voice: false,
    calling_number: '',
  });

  // When modal opens or role changes, set appropriate default role
  React.useEffect(() => {
    if (isOpen) {
      setFormData(prev => ({
        ...prev,
        userType: defaultType,
        team: preferredTeam, // the department tab the person is on
      }));
    }
  }, [isOpen, defaultType, preferredTeam]); // eslint-disable-line react-hooks/exhaustive-deps

  // Unsaved work is kept on this device until it is saved: never the password
  const keptValue = useMemo(() => { const { password, ...rest } = formData; return rest; }, [formData]); // eslint-disable-line no-unused-vars
  const keep = useKeepUnsaved({
    id: 'user-new', label: 'New user', path: '/Users', value: keptValue, active: !!isOpen,
    setValue: (v) => setFormData((cur) => ({ ...(typeof v === 'function' ? v(cur) : v), password: typeof v === 'function' ? cur.password : '' })),
    summary: formData.name || formData.username, ignore: ['userType', 'team', 'status'],
  });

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

    const isCalling = String(formData.userType) === '6';
    if (isCalling && !formData.calling_number) {
      toast.warning('Choose the phone number for this Calling user');
      return;
    }

    if (!creatableTypes.includes(parseInt(formData.userType))) {
      toast.warning('You are not allowed to create this type of account');
      return;
    }

    const newUser = {
      name: formData.name.trim(),
      username: formData.username.trim().toUpperCase(),
      email: formData.email.trim() || `${formData.username.toLowerCase()}@geniusbridgetech.com`,
      mobile: formData.mobile.trim(),
      type: parseInt(formData.userType),
      team: String(formData.userType) === '4' ? (formData.team || null) : null,
      google_email: formData.google_email.trim() || undefined,
      dob: formData.dob || undefined,
      // Only an Admin gives the company phone, and never to a candidate (Users.js switches it on after the account exists)
      // A Calling user has the phone through their own number, not through this switch
      cloud_voice: effectiveUserType === 1 && !['5', '6'].includes(String(formData.userType)) && !!formData.cloud_voice,
      calling_number: isCalling ? formData.calling_number : undefined,
      status: parseInt(formData.status),
      password: formData.password.trim(),
      linked_accounts: []
    };

    setIsSubmitting(true);
    try {
      const ok = await onAddUser(newUser);
      if (ok) {
        keep.clear();
        onClose();
        setFormData({
          name: '',
          username: '',
          password: '',
          email: '',
          mobile: '',
          userType: defaultType,
          status: 1,
          team: '',
          google_email: '',
          dob: '',
          cloud_voice: false,
          calling_number: '',
        });
      }
    } catch (err) {
      console.error('Error submitting new user:', err);
    } finally {
      setIsSubmitting(false);
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/65 p-3 sm:p-4 animate-in fade-in duration-150">
      <div role="dialog" aria-modal="true" aria-label="Add user" className="relative w-full max-w-lg bg-white dark:bg-slate-900 rounded-lg shadow-xl border border-slate-200 dark:border-slate-800 overflow-hidden max-h-[92vh] flex flex-col">

        {/* Modal Header */}
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-slate-50/80 dark:bg-slate-800/40 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-purple-600 text-white shadow-md ">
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
          <UnsavedNote keep={keep} what="user" />
          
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
                User role *
              </label>
              <select
                value={formData.userType}
                onChange={(e) => setFormData({ ...formData, userType: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-purple-500 outline-none font-medium cursor-pointer"
              >
                {creatableTypes.map((t) => (
                  <option key={t} value={String(t)}>
                    {ROLES[t].label} — {ROLES[t].desc}
                  </option>
                ))}
              </select>
            </div>

            {String(formData.userType) === '4' && (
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
                  {TEAMS.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                </select>
              </div>
            )}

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

            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                Google sign-in email <span className="font-normal text-slate-500">(optional)</span>
              </label>
              <input
                type="email"
                placeholder="their.name@gmail.com"
                value={formData.google_email}
                onChange={(e) => setFormData({ ...formData, google_email: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-purple-500 outline-none"
              />
              <p className="mt-1 text-[11px] text-slate-500">Lets them use “Continue with Google” with this Gmail or Google account.</p>
            </div>
            <div>
              <label htmlFor="add-dob" className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                Date of birth <span className="font-normal text-slate-500">(optional)</span>
              </label>
              <input
                id="add-dob"
                type="date"
                min="1920-01-01"
                max={new Date().toISOString().slice(0, 10)}
                value={formData.dob || ''}
                onChange={(e) => setFormData({ ...formData, dob: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-purple-500 outline-none"
              />
            </div>
            {String(formData.userType) === '6' && (
              <CallingNumberField value={formData.calling_number} onChange={(v) => setFormData((f) => ({ ...f, calling_number: v }))} id="add-calling-number" />
            )}
            {effectiveUserType === 1 && !['5', '6'].includes(String(formData.userType)) && cloudVoiceReady() && (
              <label className="sm:col-span-2 flex items-start gap-2.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 cursor-pointer">
                <input type="checkbox" className="mt-0.5 w-4 h-4 accent-purple-600" checked={!!formData.cloud_voice}
                  onChange={(e) => setFormData({ ...formData, cloud_voice: e.target.checked })} />
                <span>
                  <span className="block text-[12px] font-bold text-slate-800 dark:text-slate-100">GBT Cloud Voice (company phone)</span>
                  <span className="block text-[11px] text-slate-500 dark:text-slate-400">Gives this person the Phone screen: call from the company number and answer calls. You can change it later in the list (Voice on / off).</span>
                </span>
              </label>
            )}
            {String(formData.userType) === '6' && (
              <p className="sm:col-span-2 text-[12px] text-slate-600 dark:text-slate-400 rounded-lg bg-slate-50 dark:bg-slate-800 px-3 py-2">
                A Calling user signs in to a simple phone app: Home with their missed and recent calls, and a Dialer. They call and answer only on the number above.
              </p>
            )}
            {String(formData.userType) === '5' && (
              <p className="sm:col-span-2 text-[12px] text-slate-600 dark:text-slate-400 rounded-lg bg-slate-50 dark:bg-slate-800 px-3 py-2">
                A Candidate only sees their own application, documents, and chat with the staff working on it. Use the same email as their Pipeline record to link them.
              </p>
            )}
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
              className="flex-1 py-2 px-3 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold shadow-md transition-all cursor-pointer disabled:opacity-60"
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
