import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Edit3, X, Globe, Building2, Briefcase, DollarSign, Calendar, Trash2, Save, CheckCircle2 } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { fixUrl, urlBoxProps } from '../../Utils/fixUrl';

export default function EditMarketingModal({
  isOpen,
  onClose,
  entry,
  onUpdateMarketing,
  onDeleteMarketing
}) {
  const toast = useToast();

  const [formData, setFormData] = useState({
    id: '',
    candidateId: '',
    candCode: '',
    candidateName: '',
    candidateRole: '',
    platform: 'LinkedIn',
    clientName: '',
    jobTitle: '',
    jobUrl: '',
    rate: '',
    marketedBy: '',
    submissionDate: '',
    status: 'SUBMITTED',
    feedback: '',
    notes: '',
  });

  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (entry) {
      setFormData({
        id: entry.id || '',
        candidateId: entry.candidateId || '',
        candCode: entry.candCode || '',
        candidateName: entry.candidateName || '',
        candidateRole: entry.candidateRole || '',
        platform: entry.platform || 'LinkedIn',
        clientName: entry.clientName || '',
        jobTitle: entry.jobTitle || '',
        jobUrl: entry.jobUrl || '',
        rate: entry.rate || '',
        marketedBy: entry.marketedBy || '',
        submissionDate: entry.submissionDate || '',
        status: entry.status || 'SUBMITTED',
        feedback: entry.feedback || '',
        notes: entry.notes || '',
      });
    }
  }, [entry]);

  if (!isOpen || !entry) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      await onUpdateMarketing({
        ...formData,
        platform: formData.platform.trim(),
        clientName: formData.clientName.trim(),
        jobTitle: formData.jobTitle.trim(),
        jobUrl: fixUrl(formData.jobUrl),
        rate: formData.rate.trim(),
        marketedBy: formData.marketedBy.trim(),
        notes: formData.notes.trim(),
        feedback: formData.feedback.trim(),
      });
      onClose();
    } catch (err) {
      toast.error('Failed to update marketing record: ' + (err?.message || 'Error'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = () => {
    if (window.confirm(`Are you sure you want to remove this marketing entry for "${formData.candidateName}" on ${formData.platform}?`)) {
      if (onDeleteMarketing) {
        onDeleteMarketing(formData.id);
      }
      onClose();
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/65 p-4 animate-in fade-in duration-150">
      <div className="relative w-full max-w-xl bg-white dark:bg-slate-900 rounded-lg shadow-xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col max-h-[92vh]">
        
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between shrink-0 bg-slate-50/60 dark:bg-slate-900">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-purple-500/10 text-purple-600 dark:text-purple-400 flex items-center justify-center font-bold">
              <Edit3 size={16} />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <span>Edit Marketing Submission</span>
                <span className="text-[11px] font-mono font-semibold px-2 py-0.5 rounded-full bg-purple-100 dark:bg-purple-950 text-purple-700 dark:text-purple-300">
                  {formData.candidateName}
                </span>
              </h3>
              <p className="text-[10px] text-slate-500 dark:text-slate-400">
                Update client response, interview progress, rate card, and marketer notes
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
          
          {/* Candidate Profile Info (Display Only) */}
          <div className="p-3 rounded-xl bg-purple-50/50 dark:bg-purple-950/20 border border-purple-200/50 dark:border-purple-800/40 flex items-center justify-between">
            <div>
              <div className="font-bold text-slate-900 dark:text-white text-xs">{formData.candidateName}</div>
              <div className="text-[10px] text-purple-600 dark:text-purple-400 font-semibold">{formData.candidateRole}</div>
            </div>
            <div className="text-right">
              <div className="text-[10px] font-mono font-bold text-slate-500 dark:text-slate-400">{formData.candCode}</div>
              <div className="text-[10px] text-slate-400">ID #{formData.candidateId}</div>
            </div>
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
                placeholder="e.g. Lead React Developer"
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
                {...urlBoxProps((v) => setFormData((f) => ({ ...f, jobUrl: v })))}
                placeholder="linkedin.com/jobs/view/... or a reference"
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
                Marketed By
              </label>
              <input
                type="text"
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

          {/* Client Feedback */}
          <div>
            <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
              Client Feedback / Interview Round Updates
            </label>
            <textarea
              rows={2}
              placeholder="e.g. Passed technical screen; Round 2 scheduled with VP..."
              value={formData.feedback}
              onChange={(e) => setFormData({ ...formData, feedback: e.target.value })}
              className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 focus:outline-hidden"
            />
          </div>

          {/* Internal Notes */}
          <div>
            <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
              Internal Marketer Notes
            </label>
            <textarea
              rows={2}
              placeholder="Internal notes, rate negotiation notes, follow up dates..."
              value={formData.notes}
              onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
              className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 focus:outline-hidden"
            />
          </div>

          {/* Footer Actions */}
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={handleDelete}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-xs font-bold transition cursor-pointer"
            >
              <Trash2 size={14} />
              <span>Delete Entry</span>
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
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold shadow-md transition cursor-pointer disabled:opacity-60"
              >
                <Save size={14} />
                <span>{isSubmitting ? 'Saving...' : 'Update Submission'}</span>
              </button>
            </div>
          </div>

        </form>

      </div>
    </div>,
    document.body
  );
}
