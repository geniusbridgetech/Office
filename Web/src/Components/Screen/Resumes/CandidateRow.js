import React from 'react';
import { Mail, Phone, FileText, CheckCircle2, Clock, XCircle, Star, Edit3, Trash2 } from 'lucide-react';
import { useToast } from '../../context/ToastContext';

export default function CandidateRow({ candidate, onCycleStatus, onViewResume, onEditCandidate }) {
  const toast = useToast();

  const getStatusBadge = (status) => {
    switch (status) {
      case 'HIRED':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
            <CheckCircle2 size={10} />
            <span>Hired</span>
          </span>
        );
      case 'OFFERED':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-teal-500/10 text-teal-600 dark:text-teal-400 border border-teal-500/30">
            <CheckCircle2 size={10} />
            <span>Offer Extended</span>
          </span>
        );
      case 'INTERVIEW':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/30">
            <Clock size={10} />
            <span>In Interview</span>
          </span>
        );
      case 'SHORTLISTED':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/30">
            <Clock size={10} />
            <span>Shortlisted</span>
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
            <span>New Applied</span>
          </span>
        );
    }
  };

  return (
    <tr className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
      {/* Candidate Name & Code */}
      <td className="py-2.5 px-3">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-lg bg-gradient-to-tr from-purple-600 to-indigo-600 text-white flex items-center justify-center font-bold text-[10px] uppercase shrink-0 shadow-xs">
            {candidate.name.charAt(0)}
          </div>
          <div>
            <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <span>{candidate.name}</span>
              {candidate.rating && (
                <span className="inline-flex items-center gap-0.5 text-[10px] text-amber-500 font-bold">
                  <Star size={10} fill="currentColor" />
                  <span>{candidate.rating}</span>
                </span>
              )}
            </div>
            <div className="text-[10px] text-purple-600 dark:text-purple-400 font-mono font-semibold flex items-center gap-1.5">
              <span>{candidate.candCode}</span>
              <span className="text-slate-400">•</span>
              <span className="text-slate-500 dark:text-slate-400 font-sans">{candidate.dept}</span>
            </div>
          </div>
        </div>
      </td>

      {/* Applied Position */}
      <td className="py-2.5 px-3">
        <div className="font-bold text-slate-800 dark:text-slate-200 text-[11px]">{candidate.role}</div>
        <div className="text-[10px] text-slate-400 font-medium">Exp: {candidate.experience || 'N/A'}</div>
      </td>

      {/* Skills */}
      <td className="py-2.5 px-3 max-w-[160px]">
        <div className="text-[11px] text-slate-700 dark:text-slate-300 truncate" title={candidate.skills}>
          {candidate.skills || '—'}
        </div>
      </td>

      {/* Contact */}
      <td className="py-2.5 px-3">
        <div className="text-slate-800 dark:text-slate-200 font-mono text-[11px]">{candidate.phone || '—'}</div>
        <div className="text-[10px] text-slate-400 truncate max-w-[140px]">{candidate.email || '—'}</div>
      </td>

      {/* Status & Quick Cycle */}
      <td className="py-2.5 px-3">
        <button
          onClick={() => onCycleStatus(candidate.id)}
          className="cursor-pointer hover:scale-105 transition-transform"
          title="Click to cycle candidate status"
        >
          {getStatusBadge(candidate.status)}
        </button>
      </td>

      {/* Action Buttons: Edit, Call, Mail, Resume */}
      <td className="py-2.5 px-3">
        <div className="flex items-center gap-1.5">
          {/* Edit Candidate Button */}
          <button
            onClick={() => onEditCandidate(candidate)}
            className="flex items-center gap-1 px-2 py-1 rounded-lg bg-purple-50 hover:bg-purple-100 dark:bg-purple-950/60 dark:hover:bg-purple-900/60 text-purple-700 dark:text-purple-300 text-[11px] font-bold border border-purple-200 dark:border-purple-800/60 transition cursor-pointer"
            title="Edit Candidate Details"
          >
            <Edit3 size={12} />
            <span>Edit</span>
          </button>

          <button
            onClick={() => toast.info(`Calling candidate ${candidate.name} (${candidate.phone})`)}
            className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-emerald-500 hover:text-white transition-colors cursor-pointer"
            title="Call Candidate"
          >
            <Phone size={11} />
          </button>

          <button
            onClick={() => toast.info(`Email sent to ${candidate.email}`)}
            className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-blue-500 hover:text-white transition-colors cursor-pointer"
            title="Email Candidate"
          >
            <Mail size={11} />
          </button>

          {candidate.resumeUrl && (
            <button
              onClick={() => onViewResume(candidate)}
              className="p-1.5 rounded-lg bg-purple-100 dark:bg-purple-950 text-purple-700 dark:text-purple-300 hover:bg-purple-600 hover:text-white transition-colors cursor-pointer"
              title="View Resume / CV"
            >
              <FileText size={11} />
            </button>
          )}
        </div>
      </td>
    </tr>
  );
}

