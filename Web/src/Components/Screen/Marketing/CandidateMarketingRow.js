import React from 'react';
import { Send, History, Star, FileText, Globe, Building2, CheckCircle2 } from 'lucide-react';
import { useToast } from '../../context/ToastContext';

export default function CandidateMarketingRow({
  candidate,
  submissions = [],
  onMarketCandidate,
  onViewHistory,
  onViewResume
}) {
  const toast = useToast();

  const candidateSubmissions = submissions.filter(
    s => String(s.candidateId) === String(candidate.id) || s.candCode === candidate.candCode
  );

  const uniquePlatforms = Array.from(new Set(candidateSubmissions.map(s => s.platform)));

  return (
    <tr className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors text-xs">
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

      {/* Role & Experience */}
      <td className="py-2.5 px-3">
        <div className="font-bold text-slate-800 dark:text-slate-200 text-[11px]">{candidate.role}</div>
        <div className="text-[10px] text-slate-400 font-medium">Exp: {candidate.experience || 'N/A'}</div>
      </td>

      {/* Skills */}
      <td className="py-2.5 px-3 max-w-[170px]">
        <div className="text-[11px] text-slate-700 dark:text-slate-300 truncate" title={candidate.skills}>
          {candidate.skills || '—'}
        </div>
      </td>

      {/* Marketed Platforms Badges */}
      <td className="py-2.5 px-3">
        {uniquePlatforms.length > 0 ? (
          <div className="flex items-center gap-1 flex-wrap">
            {uniquePlatforms.map((plat) => (
              <span
                key={plat}
                className="px-2 py-0.5 rounded-md bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 text-[10px] font-bold border border-purple-200/60 dark:border-purple-800/40"
              >
                {plat}
              </span>
            ))}
            <span className="text-[10px] font-mono text-slate-400 ml-1">
              ({candidateSubmissions.length} submissions)
            </span>
          </div>
        ) : (
          <span className="text-[10.5px] text-slate-400 italic">
            Not yet marketed
          </span>
        )}
      </td>

      {/* Resume File */}
      <td className="py-2.5 px-3">
        {candidate.resumeUrl ? (
          <button
            onClick={() => onViewResume(candidate)}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-purple-100 dark:bg-purple-950 text-purple-700 dark:text-purple-300 hover:bg-purple-600 hover:text-white transition-colors cursor-pointer text-[10.5px] font-bold"
          >
            <FileText size={11} />
            <span>View CV</span>
          </button>
        ) : (
          <span className="text-slate-400 text-[10.5px]">—</span>
        )}
      </td>

      {/* Action Buttons */}
      <td className="py-2.5 px-3 text-right">
        <div className="flex items-center justify-end gap-1.5">
          {/* View History Button */}
          {candidateSubmissions.length > 0 && (
            <button
              onClick={() => onViewHistory(candidate)}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-bold transition cursor-pointer"
              title="View all platforms marketed to"
            >
              <History size={12} />
              <span>History</span>
            </button>
          )}

          {/* Market Resume Button */}
          <button
            onClick={() => onMarketCandidate(candidate)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-700 hover:to-pink-700 text-white text-[11px] font-bold shadow-xs shadow-purple-500/20 transition cursor-pointer"
            title="Market this resume to a new platform/client"
          >
            <Send size={12} />
            <span>Market Resume</span>
          </button>
        </div>
      </td>
    </tr>
  );
}
