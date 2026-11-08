import React from 'react';
import { ExternalLink, Edit3, CheckCircle2, Clock, XCircle, Award, Globe, Building2, User } from 'lucide-react';
import { useToast } from '../../context/ToastContext';

export default function MarketingRow({
  entry,
  onEditEntry,
  onCycleStatus
}) {
  const toast = useToast();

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
            <span>In Interview</span>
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

  const getPlatformIconColor = (platform) => {
    switch (platform) {
      case 'LinkedIn':
        return 'bg-blue-600 text-white';
      case 'Dice':
        return 'bg-rose-600 text-white';
      case 'Indeed':
        return 'bg-indigo-600 text-white';
      case 'Monster':
        return 'bg-purple-700 text-white';
      case 'ZipRecruiter':
        return 'bg-emerald-600 text-white';
      case 'Client Direct':
        return 'bg-amber-600 text-white';
      default:
        return 'bg-slate-700 text-white';
    }
  };

  return (
    <tr className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors text-xs">
      {/* Candidate Name & Code */}
      <td className="py-2.5 px-3">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-lg bg-gradient-to-tr from-purple-600 to-indigo-600 text-white flex items-center justify-center font-bold text-[10px] uppercase shrink-0 shadow-xs">
            {entry.candidateName.charAt(0)}
          </div>
          <div>
            <div className="font-bold text-slate-900 dark:text-white">
              {entry.candidateName}
            </div>
            <div className="text-[10px] text-purple-600 dark:text-purple-400 font-mono font-semibold flex items-center gap-1.5">
              <span>{entry.candCode}</span>
              <span className="text-slate-400">•</span>
              <span className="text-slate-500 dark:text-slate-400 font-sans">{entry.candidateRole}</span>
            </div>
          </div>
        </div>
      </td>

      {/* Platform */}
      <td className="py-2.5 px-3">
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10.5px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
          <span className={`w-2 h-2 rounded-full ${getPlatformIconColor(entry.platform)}`} />
          <span>{entry.platform}</span>
        </span>
      </td>

      {/* Client & Target Role */}
      <td className="py-2.5 px-3">
        <div className="font-bold text-slate-800 dark:text-slate-200 text-[11px] flex items-center gap-1.5">
          <span>{entry.clientName || 'Direct Client'}</span>
          {entry.jobUrl && (
            <a
              href={entry.jobUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-purple-600 dark:text-purple-400 hover:text-purple-700"
              title="Open Job Link"
            >
              <ExternalLink size={10} />
            </a>
          )}
        </div>
        <div className="text-[10px] text-slate-400 truncate max-w-[180px]">
          {entry.jobTitle || 'General Submission'}
        </div>
      </td>

      {/* Bill Rate / Salary */}
      <td className="py-2.5 px-3 font-mono font-bold text-[11px] text-slate-700 dark:text-slate-300">
        {entry.rate ? (
          <span className="text-emerald-600 dark:text-emerald-400">{entry.rate}</span>
        ) : (
          <span className="text-slate-400 font-normal">—</span>
        )}
      </td>

      {/* Marketed By & Date */}
      <td className="py-2.5 px-3">
        <div className="font-semibold text-slate-800 dark:text-slate-200 text-[11px]">
          {entry.marketedBy}
        </div>
        <div className="text-[10px] text-slate-400 font-mono">
          {entry.submissionDate}
        </div>
      </td>

      {/* Status & Quick Cycle */}
      <td className="py-2.5 px-3">
        <button
          onClick={() => onCycleStatus(entry.id)}
          className="cursor-pointer hover:scale-105 transition-transform"
          title="Click to cycle status"
        >
          {getStatusBadge(entry.status)}
        </button>
      </td>

      {/* Actions */}
      <td className="py-2.5 px-3 text-right">
        <button
          onClick={() => onEditEntry(entry)}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-purple-50 hover:bg-purple-100 dark:bg-purple-950/60 dark:hover:bg-purple-900/60 text-purple-700 dark:text-purple-300 text-[11px] font-bold border border-purple-200 dark:border-purple-800/60 transition cursor-pointer"
        >
          <Edit3 size={11} />
          <span>Update</span>
        </button>
      </td>
    </tr>
  );
}
