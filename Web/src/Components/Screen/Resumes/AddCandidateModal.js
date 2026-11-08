import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { UserPlus, X, UploadCloud, Briefcase, Mail, Phone, GraduationCap } from 'lucide-react';
import { useToast } from '../../context/ToastContext';

export default function AddCandidateModal({ isOpen, onClose, onAddCandidate }) {
  const toast = useToast();

  const [formData, setFormData] = useState({
    name: '',
    role: 'Full Stack Developer',
    dept: 'Engineering & Tech',
    email: '',
    phone: '',
    experience: '3+ Years',
    skills: 'React, Node.js, MySQL',
    education: 'B.Tech / MCA',
    status: 'NEW',
    rating: 4,
    resumeUrl: '',
    notes: '',
  });

  if (!isOpen) return null;

  const handleResumeUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onloadend = () => {
      setFormData(prev => ({ ...prev, resumeUrl: reader.result }));
      toast.success(`Resume "${file.name}" uploaded successfully!`);
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!formData.name.trim() || !formData.email.trim() || !formData.phone.trim()) {
      toast.warning('Please enter Candidate Name, Email, and Phone Number');
      return;
    }

    const newCandidate = {
      id: Date.now(),
      candCode: `CAN-${Math.floor(1000 + Math.random() * 9000)}`,
      name: formData.name.trim(),
      role: formData.role.trim(),
      dept: formData.dept,
      email: formData.email.trim(),
      phone: formData.phone.trim(),
      experience: formData.experience.trim(),
      skills: formData.skills.trim(),
      education: formData.education.trim(),
      status: formData.status,
      rating: parseInt(formData.rating) || 4,
      appliedDate: new Date().toISOString().split('T')[0],
      resumeUrl: formData.resumeUrl || '',
      notes: formData.notes.trim(),
    };

    onAddCandidate(newCandidate);
    onClose();
    setFormData({
      name: '',
      role: 'Full Stack Developer',
      dept: 'Engineering & Tech',
      email: '',
      phone: '',
      experience: '3+ Years',
      skills: 'React, Node.js, MySQL',
      education: 'B.Tech / MCA',
      status: 'NEW',
      rating: 4,
      resumeUrl: '',
      notes: '',
    });
  };

  return createPortal(
    <div className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/65 backdrop-blur-xs p-4 animate-in fade-in duration-150">
      <div className="relative w-full max-w-lg bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        
        {/* Modal Header */}
        <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <UserPlus size={18} className="text-purple-600 dark:text-purple-400" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Add Candidate Resume Profile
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
                placeholder="e.g. Siddharth Sharma"
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                className="w-full px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-1 focus:ring-purple-500 focus:outline-hidden font-medium"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                Applied Role / Position *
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
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                Email Address *
              </label>
              <input
                type="email"
                required
                placeholder="siddharth.dev@gmail.com"
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                className="w-full px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-1 focus:ring-purple-500 focus:outline-hidden"
              />
            </div>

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
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                Department
              </label>
              <select
                value={formData.dept}
                onChange={(e) => setFormData({ ...formData, dept: e.target.value })}
                className="w-full px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-1 focus:ring-purple-500 focus:outline-hidden font-medium cursor-pointer"
              >
                <option value="Engineering & Tech">💻 Engineering & Tech</option>
                <option value="Sales & Growth">📈 Sales & Growth</option>
                <option value="Marketing">📢 Marketing</option>
                <option value="Human Resources">👥 HR</option>
                <option value="Design & UI/UX">🎨 Design & UI/UX</option>
                <option value="Operations">👔 Operations</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                Experience
              </label>
              <input
                type="text"
                placeholder="e.g. 4 Years"
                value={formData.experience}
                onChange={(e) => setFormData({ ...formData, experience: e.target.value })}
                className="w-full px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-1 focus:ring-purple-500 focus:outline-hidden font-medium"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                Hiring Status
              </label>
              <select
                value={formData.status}
                onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                className="w-full px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-1 focus:ring-purple-500 focus:outline-hidden font-medium cursor-pointer"
              >
                <option value="NEW">📥 New Applied</option>
                <option value="SHORTLISTED">📋 Shortlisted</option>
                <option value="INTERVIEW">🎙️ In Interview</option>
                <option value="OFFERED">💼 Offer Extended</option>
                <option value="HIRED">🎉 Hired</option>
                <option value="REJECTED">❌ Rejected</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
              Key Skills (Comma separated)
            </label>
            <input
              type="text"
              placeholder="e.g. React.js, Next.js, TailwindCSS, TypeScript"
              value={formData.skills}
              onChange={(e) => setFormData({ ...formData, skills: e.target.value })}
              className="w-full px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-1 focus:ring-purple-500 focus:outline-hidden"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
              Resume / CV File
            </label>
            {formData.resumeUrl ? (
              <div className="flex items-center justify-between p-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-purple-600 font-bold">
                <span>✓ Resume File Attached</span>
                <button
                  type="button"
                  onClick={() => setFormData({ ...formData, resumeUrl: '' })}
                  className="text-rose-500 hover:text-rose-700 text-xs"
                >
                  Remove
                </button>
              </div>
            ) : (
              <label className="flex items-center justify-center gap-2 p-3 rounded-lg border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-purple-500 hover:bg-purple-50/40 text-slate-500 cursor-pointer transition-colors text-xs font-medium">
                <UploadCloud size={16} />
                <span>Upload PDF or Image Resume</span>
                <input
                  type="file"
                  accept=".pdf,image/*,.doc,.docx"
                  onChange={handleResumeUpload}
                  className="hidden"
                />
              </label>
            )}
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
              Add Candidate
            </button>
          </div>
        </form>

      </div>
    </div>,
    document.body
  );
}
