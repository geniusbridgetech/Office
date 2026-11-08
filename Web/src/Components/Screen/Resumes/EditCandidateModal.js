import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { UserCheck, X, UploadCloud, Briefcase, Mail, Phone, GraduationCap, Star, Trash2, Save, FileText } from 'lucide-react';
import { useToast } from '../../context/ToastContext';

export default function EditCandidateModal({ isOpen, onClose, candidate, onUpdateCandidate, onDeleteCandidate }) {
  const toast = useToast();

  const [formData, setFormData] = useState({
    id: '',
    candCode: '',
    name: '',
    role: '',
    dept: 'Engineering & Tech',
    email: '',
    phone: '',
    experience: '',
    skills: '',
    education: '',
    status: 'NEW',
    rating: 4,
    appliedDate: '',
    resumeUrl: '',
    notes: '',
  });

  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (candidate) {
      setFormData({
        id: candidate.id || '',
        candCode: candidate.candCode || '',
        name: candidate.name || '',
        role: candidate.role || '',
        dept: candidate.dept || 'Engineering & Tech',
        email: candidate.email || '',
        phone: candidate.phone || '',
        experience: candidate.experience || '',
        skills: candidate.skills || '',
        education: candidate.education || '',
        status: candidate.status || 'NEW',
        rating: candidate.rating || 4,
        appliedDate: candidate.appliedDate || '',
        resumeUrl: candidate.resumeUrl || '',
        notes: candidate.notes || '',
      });
    }
  }, [candidate]);

  if (!isOpen || !candidate) return null;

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

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.name.trim() || !formData.email.trim() || !formData.phone.trim()) {
      toast.warning('Please enter Candidate Name, Email, and Phone Number');
      return;
    }

    setIsSubmitting(true);
    try {
      await onUpdateCandidate({
        ...formData,
        name: formData.name.trim(),
        role: formData.role.trim(),
        email: formData.email.trim(),
        phone: formData.phone.trim(),
        experience: formData.experience.trim(),
        skills: formData.skills.trim(),
        education: formData.education.trim(),
        notes: formData.notes.trim(),
        rating: parseInt(formData.rating) || 4,
      });
      onClose();
    } catch (err) {
      toast.error('Failed to update candidate: ' + (err?.message || 'Unknown error'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = () => {
    if (window.confirm(`Are you sure you want to remove candidate "${formData.name}"?`)) {
      if (onDeleteCandidate) {
        onDeleteCandidate(formData.id);
      }
      onClose();
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/65 backdrop-blur-xs p-4 animate-in fade-in duration-150">
      <div className="relative w-full max-w-xl bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col max-h-[90vh]">
        
        {/* Modal Header */}
        <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between shrink-0 bg-slate-50/50 dark:bg-slate-900/50">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-purple-500/10 text-purple-600 dark:text-purple-400 flex items-center justify-center font-bold">
              <UserCheck size={18} />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <span>Edit Candidate Details</span>
                <span className="text-[11px] font-mono font-semibold px-2 py-0.5 rounded-full bg-purple-100 dark:bg-purple-950/70 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800">
                  {formData.candCode || `CAN-${formData.id}`}
                </span>
              </h3>
              <p className="text-[10px] text-slate-500 dark:text-slate-400">
                Update recruitment pipeline, rating, profile info, and candidate status
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        {/* Modal Form */}
        <form onSubmit={handleSubmit} className="p-5 space-y-3.5 text-xs overflow-y-auto flex-1 custom-scrollbar">
          
          {/* Row 1: Name & Role */}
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
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 focus:outline-hidden font-medium"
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
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 focus:outline-hidden font-medium"
              />
            </div>
          </div>

          {/* Row 2: Department & Status */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                Department
              </label>
              <select
                value={formData.dept}
                onChange={(e) => setFormData({ ...formData, dept: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 focus:outline-hidden font-medium"
              >
                <option value="Engineering & Tech">Engineering & Tech</option>
                <option value="Design & UI/UX">Design & UI/UX</option>
                <option value="Marketing">Marketing</option>
                <option value="Sales & Growth">Sales & Growth</option>
                <option value="Human Resources">Human Resources</option>
                <option value="Operations">Operations</option>
                <option value="Finance">Finance</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                Pipeline Status
              </label>
              <select
                value={formData.status}
                onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 focus:outline-hidden font-bold"
              >
                <option value="NEW">New Applied</option>
                <option value="SHORTLISTED">Shortlisted / Screening</option>
                <option value="INTERVIEW">In Interview</option>
                <option value="OFFERED">Offer Extended</option>
                <option value="HIRED">Hired / Selected</option>
                <option value="REJECTED">Rejected</option>
              </select>
            </div>
          </div>

          {/* Row 3: Email & Phone */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                Email Address *
              </label>
              <input
                type="email"
                required
                placeholder="candidate@gmail.com"
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 focus:outline-hidden"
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
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 focus:outline-hidden font-mono"
              />
            </div>
          </div>

          {/* Row 4: Experience & Education */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                Experience
              </label>
              <input
                type="text"
                placeholder="e.g. 4 Years"
                value={formData.experience}
                onChange={(e) => setFormData({ ...formData, experience: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 focus:outline-hidden"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                Education / Degree
              </label>
              <input
                type="text"
                placeholder="e.g. B.Tech CSE / MBA"
                value={formData.education}
                onChange={(e) => setFormData({ ...formData, education: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 focus:outline-hidden"
              />
            </div>
          </div>

          {/* Row 5: Skills */}
          <div>
            <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
              Key Skills & Technologies (Comma Separated)
            </label>
            <input
              type="text"
              placeholder="e.g. React, TypeScript, Node.js, Fastify, MySQL, AWS"
              value={formData.skills}
              onChange={(e) => setFormData({ ...formData, skills: e.target.value })}
              className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 focus:outline-hidden"
            />
          </div>

          {/* Row 6: Rating & Resume Attachment */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                Candidate Rating (1-5 Stars)
              </label>
              <div className="flex items-center gap-1 mt-1">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setFormData({ ...formData, rating: star })}
                    className="p-1 rounded text-amber-400 hover:scale-110 transition-transform cursor-pointer"
                  >
                    <Star
                      size={20}
                      fill={star <= formData.rating ? 'currentColor' : 'none'}
                      className={star <= formData.rating ? 'text-amber-400' : 'text-slate-300 dark:text-slate-600'}
                    />
                  </button>
                ))}
                <span className="text-xs font-bold text-slate-600 dark:text-slate-400 ml-2 font-mono">
                  {formData.rating} / 5
                </span>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                Resume / CV Document
              </label>
              <div className="flex items-center gap-2">
                <label className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 hover:border-purple-500 bg-slate-50 dark:bg-slate-800/90 text-slate-600 dark:text-slate-300 hover:text-purple-600 dark:hover:text-purple-400 cursor-pointer transition text-[11px] font-semibold w-full justify-center">
                  <UploadCloud size={14} />
                  <span>{formData.resumeUrl ? 'Replace Resume File' : 'Upload Resume File'}</span>
                  <input
                    type="file"
                    accept=".pdf,.doc,.docx,image/*"
                    onChange={handleResumeUpload}
                    className="hidden"
                  />
                </label>
                {formData.resumeUrl && (
                  <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold shrink-0 flex items-center gap-1">
                    <FileText size={12} />
                    <span>Attached</span>
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Row 7: Notes */}
          <div>
            <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
              Recruiter / Interview Notes
            </label>
            <textarea
              rows={2}
              placeholder="Candidate interview feedback, salary expectation, notice period..."
              value={formData.notes}
              onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
              className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 focus:outline-hidden"
            />
          </div>

          {/* Modal Footer Actions */}
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={handleDelete}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-xs font-bold transition cursor-pointer"
            >
              <Trash2 size={14} />
              <span>Delete Candidate</span>
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 font-semibold cursor-pointer transition"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white font-bold shadow-md shadow-purple-500/25 transition cursor-pointer disabled:opacity-60"
              >
                <Save size={14} />
                <span>{isSubmitting ? 'Saving...' : 'Update Candidate'}</span>
              </button>
            </div>
          </div>

        </form>

      </div>
    </div>,
    document.body
  );
}
