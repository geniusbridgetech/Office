import React from 'react';
import { createPortal } from 'react-dom';
import { History, X, Globe, Building2, Calendar, User, ExternalLink, CheckCircle2, Clock, XCircle, Award } from 'lucide-react';

export default function CandidateMarketingHistoryModal({
  isOpen,
  onClose,
  candidate,
  marketingHistory = [],
  onEditEntry
}) {
  if (!isOpen || !candidate) return null;

  const candidateSubmissions = marketingHistory.filter(
    m => String(m.candidateId) === String(candidate.id) || m.candCode === candidate.candCode
  );

  const getStatusBadge = (status) => {
    switch (status) {
      case 'PLACED':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
            <CheckCircle2 size={10} />
            <span>Placed</span>
          </span>
        );
      case 'OFFER_EXTENDED':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-teal-500/10 text-teal-600 dark:text-teal-400 border border-teal-500/30">
            <Award size={10} />
            <span>Offer Extended</span>
          </span>
        );
      case 'INTERVIEW_SCHEDULED':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/30">
            <Clock size={10} />
            <span>Interview Scheduled</span>
          </span>
        );
      case 'CLIENT_REVIEW':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/30">
            <Clock size={10} />
            <span>Client Review</span>
          </span>
        );
      case 'REJECTED':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/30">
            <XCircle size={10} />
            <span>Rejected</span>
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/30">
            <Clock size={10} />
            <span>Submitted</span>
          </span>
        );
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/65 backdrop-blur-xs p-4 animate-in fade-in duration-150">
      <div className="relative w-full max-w-2xl bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col max-h-[88vh]">
        
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between shrink-0 bg-slate-50/60 dark:bg-slate-900/60">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center font-bold">
              <History size={16} />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <span>Marketing History: {candidate.name}</span>
                <span className="text-[11px] font-mono font-semibold px-2 py-0.5 rounded-full bg-purple-100 dark:bg-purple-950 text-purple-700 dark:text-purple-300">
                  {candidate.candCode || `CAN-${candidate.id}`}
                </span>
              </h3>
              <p className="text-[10px] text-slate-500 dark:text-slate-400">
                {candidateSubmissions.length} submissions logged across platforms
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

        {/* Content List */}
        <div className="p-4 overflow-y-auto flex-1 space-y-3 custom-scrollbar">
          {candidateSubmissions.length === 0 ? (
            <div className="py-12 text-center text-slate-400 text-xs">
              <History size={24} className="mx-auto mb-2 text-slate-300 dark:text-slate-600" />
              <p>No marketing submissions recorded yet for this candidate resume.</p>
            </div>
          ) : (
            candidateSubmissions.map((sub) => (
              <div
                key={sub.id}
                className="p-3.5 rounded-xl bg-slate-50/80 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/80 hover:border-purple-500/40 transition flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
              >
                <div className="space-y-1 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-slate-900 dark:text-white text-[13px]">
                      {sub.clientName || 'Direct Client'}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-purple-100 dark:bg-purple-950/70 text-purple-700 dark:text-purple-300 text-[10px] font-bold">
                      {sub.platform}
                    </span>
                    {getStatusBadge(sub.status)}
                  </div>

                  <div className="text-[11px] text-slate-600 dark:text-slate-300 font-medium">
                    {sub.jobTitle || 'General Profile Submission'}
                  </div>

                  {sub.feedback && (
                    <div className="text-[11px] text-purple-700 dark:text-purple-300 bg-purple-50 dark:bg-purple-950/40 px-2.5 py-1 rounded-lg border border-purple-200/40">
                      💡 {sub.feedback}
                    </div>
                  )}

                  <div className="flex items-center gap-3 text-[10px] text-slate-400 pt-0.5">
                    <span>📅 {sub.submissionDate}</span>
                    <span>👤 Marketed by {sub.marketedBy}</span>
                    {sub.rate && <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">💵 {sub.rate}</span>}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {sub.jobUrl && (
                    <a
                      href={sub.jobUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-1.5 rounded-lg bg-white dark:bg-slate-700 text-slate-600 dark:text-slate-300 hover:text-purple-600 hover:bg-purple-50 transition"
                      title="Open Job Link"
                    >
                      <ExternalLink size={13} />
                    </a>
                  )}
                  {onEditEntry && (
                    <button
                      onClick={() => {
                        onClose();
                        onEditEntry(sub);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-purple-600 hover:bg-purple-700 text-white font-bold text-[10px] transition cursor-pointer"
                    >
                      Update
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-100 dark:border-slate-800 flex justify-end shrink-0">
          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold cursor-pointer"
          >
            Close
          </button>
        </div>

      </div>
    </div>,
    document.body
  );
}
