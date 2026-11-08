import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Send, X, Globe, Building2, Briefcase, DollarSign, Calendar, User, FileText, CheckCircle2 } from 'lucide-react';
import { useToast } from '../../context/ToastContext';

export default function MarketResumeModal({
  isOpen,
  onClose,
  candidates = [],
  initialCandidate = null,
  onSubmitMarketing
}) {
  const toast = useToast();

  const loggedInUser = localStorage.getItem('name') || localStorage.getItem('username') || 'Staff';

  const [formData, setFormData] = useState({
    candidateId: '',
    candCode: '',
    candidateName: '',
    candidateRole: '',
    candidateEmail: '',
    candidatePhone: '',
    platform: 'LinkedIn',
    clientName: '',
    jobTitle: '',
    jobUrl: '',
    rate: '',
    marketedBy: loggedInUser,
    submissionDate: new Date().toISOString().split('T')[0],
    status: 'SUBMITTED',
    feedback: '',
    notes: '',
    resumeUrl: '',
  });

  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;

    if (initialCandidate) {
      setFormData(prev => ({
        ...prev,
        candidateId: initialCandidate.id,
        candCode: initialCandidate.candCode || `CAN-${initialCandidate.id}`,
        candidateName: initialCandidate.name || '',
        candidateRole: initialCandidate.role || '',
        candidateEmail: initialCandidate.email || '',
        candidatePhone: initialCandidate.phone || '',
        resumeUrl: initialCandidate.resumeUrl || '',
        marketedBy: loggedInUser,
        submissionDate: new Date().toISOString().split('T')[0],
      }));
    } else if (candidates.length > 0 && !formData.candidateId) {
      const first = candidates[0];
      setFormData(prev => ({
        ...prev,
        candidateId: first.id,
        candCode: first.candCode || `CAN-${first.id}`,
        candidateName: first.name || '',
        candidateRole: first.role || '',
        candidateEmail: first.email || '',
        candidatePhone: first.phone || '',
        resumeUrl: first.resumeUrl || '',
        marketedBy: loggedInUser,
        submissionDate: new Date().toISOString().split('T')[0],
      }));
    }
  }, [initialCandidate, candidates, isOpen, loggedInUser]);

  if (!isOpen) return null;

  const handleCandidateChange = (candId) => {
    const selected = candidates.find(c => String(c.id) === String(candId));
    if (selected) {
      setFormData(prev => ({
        ...prev,
        candidateId: selected.id,
        candCode: selected.candCode || `CAN-${selected.id}`,
        candidateName: selected.name,
        candidateRole: selected.role,
        candidateEmail: selected.email,
        candidatePhone: selected.phone,
        resumeUrl: selected.resumeUrl || '',
      }));
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.candidateName.trim()) {
      toast.warning('Please select or specify Candidate Name');
      return;
    }
    if (!formData.platform.trim()) {
      toast.warning('Please select a marketing platform');
      return;
    }

    setIsSubmitting(true);
    try {
      await onSubmitMarketing({
        ...formData,
        candidateName: formData.candidateName.trim(),
        platform: formData.platform.trim(),
        clientName: formData.clientName.trim(),
        jobTitle: formData.jobTitle.trim(),
        jobUrl: formData.jobUrl.trim(),
        rate: formData.rate.trim(),
        marketedBy: formData.marketedBy.trim(),
        notes: formData.notes.trim(),
        feedback: formData.feedback.trim(),
      });
      onClose();
    } catch (err) {
      toast.error('Failed to log marketing submission: ' + (err?.message || 'Error'));
    } finally {
      setIsSubmitting(false);
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/65 backdrop-blur-xs p-4 animate-in fade-in duration-150">
      <div className="relative w-full max-w-xl bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col max-h-[92vh]">
        
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between shrink-0 bg-slate-50/60 dark:bg-slate-900/60">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-purple-600 to-pink-600 text-white flex items-center justify-center font-bold shadow-xs">
              <Send size={16} />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Market Candidate Resume
              </h3>
              <p className="text-[10px] text-slate-500 dark:text-slate-400">
                Log candidate submission across job boards, vendor portals, and client channels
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

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-5 space-y-3.5 text-xs overflow-y-auto flex-1 custom-scrollbar">
          
          {/* Candidate Selector */}
          <div>
            <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
              Select Candidate *
            </label>
            {candidates.length > 0 ? (
              <select
                value={formData.candidateId}
                onChange={(e) => handleCandidateChange(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 focus:outline-hidden font-bold"
              >
                {candidates.map((cand) => (
                  <option key={cand.id} value={cand.id}>
                    {cand.name} — {cand.role} ({cand.candCode || `CAN-${cand.id}`})
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="text"
                required
                placeholder="Candidate Full Name"
                value={formData.candidateName}
                onChange={(e) => setFormData({ ...formData, candidateName: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 focus:outline-hidden font-medium"
              />
            )}
          </div>

          {/* Platform & Target Client */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                Marketing Platform / Portal *
              </label>
              <select
                value={formData.platform}
                onChange={(e) => setFormData({ ...formData, platform: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 focus:outline-hidden font-bold"
              >
                <option value="LinkedIn">LinkedIn Recruiter / InMail</option>
                <option value="Dice">Dice Portal</option>
                <option value="Indeed">Indeed Prime / Search</option>
                <option value="Monster">Monster Portal</option>
                <option value="ZipRecruiter">ZipRecruiter</option>
                <option value="CareerBuilder">CareerBuilder</option>
                <option value="TechFetch">TechFetch</option>
                <option value="Vendor Portal">Vendor Management (VMS)</option>
                <option value="Client Direct">Client Direct Outreach</option>
                <option value="Email Campaign">Email Blast / Campaign</option>
                <option value="Other Channel">Other Platform</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                Client / Company Name
              </label>
              <input
                type="text"
                placeholder="e.g. Amazon Web Services / Deloitte"
                value={formData.clientName}
                onChange={(e) => setFormData({ ...formData, clientName: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 focus:outline-hidden font-medium"
              />
            </div>
          </div>

          {/* Job Title & Job URL */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                Target Role / Job Title
              </label>
              <input
                type="text"
                placeholder="e.g. Lead React Developer (Req #402)"
                value={formData.jobTitle}
                onChange={(e) => setFormData({ ...formData, jobTitle: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 focus:outline-hidden font-medium"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                Job Posting URL / Reference
              </label>
              <input
                type="url"
                placeholder="https://linkedin.com/jobs/view/..."
                value={formData.jobUrl}
                onChange={(e) => setFormData({ ...formData, jobUrl: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 focus:outline-hidden font-mono text-[11px]"
              />
            </div>
          </div>

          {/* Rate & Submission Date */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                Proposed Bill Rate / Salary
              </label>
              <input
                type="text"
                placeholder="e.g. $75/hr or ₹24 LPA"
                value={formData.rate}
                onChange={(e) => setFormData({ ...formData, rate: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 focus:outline-hidden font-mono"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                Marketed By (User)
              </label>
              <input
                type="text"
                required
                value={formData.marketedBy}
                onChange={(e) => setFormData({ ...formData, marketedBy: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 focus:outline-hidden font-medium"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                Submission Date
              </label>
              <input
                type="date"
                required
                value={formData.submissionDate}
                onChange={(e) => setFormData({ ...formData, submissionDate: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 focus:outline-hidden"
              />
            </div>
          </div>

          {/* Pipeline Status */}
          <div>
            <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
              Submission Pipeline Status
            </label>
            <select
              value={formData.status}
              onChange={(e) => setFormData({ ...formData, status: e.target.value })}
              className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 focus:outline-hidden font-bold"
            >
              <option value="SUBMITTED">Submitted to Client / Portal</option>
              <option value="CLIENT_REVIEW">In Client Review</option>
              <option value="INTERVIEW_SCHEDULED">Interview Scheduled</option>
              <option value="OFFER_EXTENDED">Offer Extended</option>
              <option value="PLACED">Placed / Joined</option>
              <option value="REJECTED">Rejected by Client</option>
            </select>
          </div>

          {/* Notes & Feedback */}
          <div>
            <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
              Submission Feedback / Recruiter Notes
            </label>
            <textarea
              rows={2}
              placeholder="Enter submission notes, hiring manager feedback, interview round details..."
              value={formData.notes}
              onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
              className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 focus:outline-hidden"
            />
          </div>

          {/* Footer Actions */}
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-2">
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
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-700 hover:to-pink-700 text-white font-bold shadow-md shadow-purple-500/25 transition cursor-pointer disabled:opacity-60"
            >
              <Send size={14} />
              <span>{isSubmitting ? 'Logging...' : 'Save & Log Marketing'}</span>
            </button>
          </div>

        </form>

      </div>
    </div>,
    document.body
  );
}
