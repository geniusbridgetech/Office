import React from 'react';
import { Mail, Phone, FileText, Edit3, Star } from 'lucide-react';

export const STATUS_LABELS = {
  NEW: 'New',
  SHORTLISTED: 'Shortlisted',
  INTERVIEW: 'In interview',
  OFFERED: 'Offer extended',
  HIRED: 'Hired',
  REJECTED: 'Rejected',
};
const STATUS_TONE = {
  NEW: 'bg-slate-50 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-600',
  SHORTLISTED: 'bg-sky-50 text-sky-700 border-sky-300 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800',
  INTERVIEW: 'bg-brand-50 text-brand-700 border-brand-300 dark:bg-brand-950/60 dark:text-brand-300 dark:border-brand-800',
  OFFERED: 'bg-teal-50 text-teal-700 border-teal-300 dark:bg-teal-950/50 dark:text-teal-300 dark:border-teal-800',
  HIRED: 'bg-emerald-50 text-emerald-700 border-emerald-300 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800',
  REJECTED: 'bg-red-50 text-red-700 border-red-300 dark:bg-red-950/50 dark:text-red-300 dark:border-red-800',
};

/**
 * Candidate row. Everyone can view the resume and change the hiring status;
 * only Admin / HR / Managers (canManage) can edit the candidate's details.
 */
export default function CandidateRow({ candidate, onSetStatus, onViewResume, onEditCandidate, canManage = false }) {
  return (
    <tr className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
      {/* Candidate Name & Code */}
      <td className="py-2.5 px-3">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-lg bg-purple-600 text-white flex items-center justify-center font-bold text-[10px] uppercase shrink-0 shadow-xs">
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

      {/* Hiring status */}
      <td className="py-2.5 px-3">
        <select
          value={candidate.status || 'NEW'}
          onChange={(e) => onSetStatus(candidate.id, e.target.value)}
          aria-label={`Hiring status for ${candidate.name}`}
          className={`text-xs font-medium pl-2.5 pr-7 py-1.5 rounded-md border cursor-pointer outline-none focus:ring-2 focus:ring-brand-500 ${STATUS_TONE[candidate.status] || STATUS_TONE.NEW}`}
        >
          {Object.entries(STATUS_LABELS).map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
      </td>

      {/* Actions: resume, call, email, edit (managers only) */}
      <td className="py-2.5 px-3">
        <div className="flex items-center gap-1.5 justify-end md:justify-start flex-wrap">
          {candidate.resumeUrl ? (
            <button
              type="button"
              onClick={() => onViewResume(candidate)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-brand-600 hover:bg-brand-700 text-white text-xs font-medium cursor-pointer"
              title="View resume"
            >
              <FileText size={14} />
              <span>Resume</span>
            </button>
          ) : (
            <span className="text-xs text-slate-400 px-1">No resume</span>
          )}

          {candidate.phone && (
            <a
              href={`tel:${String(candidate.phone).replace(/[^0-9+]/g, '')}`}
              className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              title={`Call ${candidate.phone}`}
              aria-label={`Call ${candidate.name}`}
            >
              <Phone size={14} />
            </a>
          )}

          {candidate.email && (
            <a
              href={`mailto:${candidate.email}`}
              className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              title={`Email ${candidate.email}`}
              aria-label={`Email ${candidate.name}`}
            >
              <Mail size={14} />
            </a>
          )}

          {canManage && (
            <button
              type="button"
              onClick={() => onEditCandidate(candidate)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium cursor-pointer"
              title="Edit candidate details"
            >
              <Edit3 size={13} />
              <span>Edit</span>
            </button>
          )}
        </div>
      </td>
    </tr>
  );
}

