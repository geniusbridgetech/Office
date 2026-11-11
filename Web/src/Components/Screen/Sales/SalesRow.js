import React from 'react';
import { Phone, MessageSquare, Mail, ExternalLink, Calendar, Copy, Check } from 'lucide-react';
import { useToast } from '../../context/ToastContext';

const STEP_LABEL = { SALES: 'Sales', COMPLIANCE: 'Compliance', RESUME: 'Resume', MARKETING: 'Marketing', PLACED: 'Placed', COMPLETED: 'Completed', DROPPED: 'Dropped' };

export default function SalesRow({ sale, onStatusChange, canEdit = true, pipelineStage }) {
  const toast = useToast();

  const getStatusBadge = (feedback) => {
    const fb = (feedback || '').toLowerCase();
    if (fb.includes('closed') || fb.includes('signed') || fb.includes('won')) {
      return {
        bg: 'bg-emerald-500/10 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border-emerald-500/20',
        dot: 'bg-emerald-500'
      };
    }
    if (fb.includes('google meet') || fb.includes('call on')) {
      return {
        bg: 'bg-purple-500/10 dark:bg-purple-500/20 text-purple-600 dark:text-purple-400 border-purple-500/20',
        dot: 'bg-purple-500'
      };
    }
    if (fb.includes('company detail') || fb.includes('$200') || fb.includes('$300') || fb.includes('$500')) {
      return {
        bg: 'bg-blue-500/10 dark:bg-blue-500/20 text-blue-600 dark:text-blue-400 border-blue-500/20',
        dot: 'bg-blue-500'
      };
    }
    if (fb.includes('reschedule') || fb.includes('voice mail')) {
      return {
        bg: 'bg-amber-500/10 dark:bg-amber-500/20 text-amber-600 dark:text-amber-400 border-amber-500/20',
        dot: 'bg-amber-500'
      };
    }
    if (fb.includes('not ready') || fb.includes('do not call')) {
      return {
        bg: 'bg-rose-500/10 dark:bg-rose-500/20 text-rose-600 dark:text-rose-400 border-rose-500/20',
        dot: 'bg-rose-500'
      };
    }
    return {
      bg: 'bg-slate-500/10 dark:bg-slate-500/20 text-slate-600 dark:text-slate-400 border-slate-500/20',
      dot: 'bg-slate-400'
    };
  };

  const getVisaBadge = (visa) => {
    switch (visa?.toUpperCase()) {
      case 'USC':
        return 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800';
      case 'GC':
        return 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800';
      case 'H1B':
        return 'bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-800';
      case 'OPT':
      case 'CPT':
        return 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800';
      default:
        return 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700';
    }
  };

  const statusStyle = getStatusBadge(sale.feedback);
  const candidateName = sale.candidateName || sale.candidate_name || sale.name || 'CANDIDATE';

  const feedbackOptions = [
    'Voice Mail> Call Reschedule',
    'Company detail sent, $200',
    'Company detail sent, $300/$500',
    'Had call on Google meet/ $300-1000',
    'Not ready to pay anything/ do not call',
    'Deal Closed / Signed',
    'Follow-up Scheduled'
  ];

  return (
    <tr className="border-b border-slate-100 dark:border-slate-800/80 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors text-xs">
      
      {/* 1. Candidate Details & Role & Visa */}
      <td className="py-2.5 px-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-purple-600 text-white flex items-center justify-center font-bold text-xs shadow-xs shrink-0 uppercase">
            {candidateName.charAt(0)}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="font-bold text-slate-900 dark:text-white uppercase truncate max-w-[140px] sm:max-w-[170px]">
                {candidateName}
              </span>
              <span className={`px-1.5 py-0.2 rounded text-[9.5px] font-bold border ${getVisaBadge(sale.visa)}`}>
                {sale.visa || 'USC'}
              </span>
            </div>
            <div className="text-[10px] text-slate-400 truncate">
              {sale.jobRole || sale.service || 'Candidate'}
            </div>
          </div>
        </div>
      </td>

      {/* 2. Sales Rep, Call By & Date */}
      <td className="py-2.5 px-3">
        <div className="flex flex-col gap-0.5">
          <div className="text-[11px] font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1">
            <span className="text-slate-400 font-normal text-[10px]">Rep:</span>
            <span className="truncate">{sale.leadBy || sale.lead_by || '-'}</span>
          </div>
          <div className="text-[10px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
            <span>Call: <strong className="font-semibold text-slate-700 dark:text-slate-300">{sale.callBy || sale.call_by || '-'}</strong></span>
            <span className="text-slate-300 dark:text-slate-600">•</span>
            <span className="font-mono">{sale.date || sale.lead_date || '9/1/2026'}</span>
          </div>
        </div>
      </td>

      {/* 3. Direct Contact, Phone Quick Actions & Links */}
      <td className="py-2.5 px-3">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-1.5 font-mono">
            <span className="font-semibold text-slate-800 dark:text-slate-200 text-[11px]">
              {sale.contactNumber || sale.phone || 'N/A'}
            </span>
            {sale.contactNumber && (
              <div className="flex items-center gap-0.5 ml-0.5">
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(sale.contactNumber);
                    toast.success(`Copied phone: ${sale.contactNumber}`);
                  }}
                  title="Copy Phone"
                  className="p-1 rounded text-slate-400 hover:text-purple-600 hover:bg-purple-50 dark:hover:bg-purple-950/40 transition-colors cursor-pointer"
                >
                  <Copy size={11} />
                </button>
                <a
                  href={`tel:${sale.contactNumber}`}
                  title="Call Candidate"
                  className="p-1 rounded text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition-colors"
                >
                  <Phone size={11} />
                </a>
                <a
                  href={`https://wa.me/${sale.contactNumber.replace(/[^0-9]/g, '')}`}
                  target="_blank"
                  rel="noreferrer"
                  title="WhatsApp"
                  className="p-1 rounded text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition-colors"
                >
                  <MessageSquare size={11} />
                </a>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 text-[10px]">
            {(sale.linkedInId || sale.linkedin_id || sale.linkedInUrl) && (
              <a
                href={sale.linkedInUrl || `https://linkedin.com/in/${sale.linkedInId || sale.linkedin_id}`}
                target="_blank"
                rel="noreferrer"
                title="Open LinkedIn Profile"
                className="inline-flex items-center gap-0.5 font-semibold text-purple-600 dark:text-purple-400 hover:underline"
              >
                <span>@{sale.linkedInId || sale.linkedin_id || 'LinkedIn'}</span>
                <ExternalLink size={9} />
              </a>
            )}
            {sale.email && (
              <a
                href={`mailto:${sale.email}`}
                title={`Email: ${sale.email}`}
                className="inline-flex items-center gap-0.5 text-pink-600 dark:text-pink-400 hover:underline"
              >
                <Mail size={10} />
                <span className="truncate max-w-[120px]">{sale.email}</span>
              </a>
            )}
          </div>
        </div>
      </td>

      {/* 4. Feedback / Pipeline Stage Selector */}
      <td className="py-2.5 px-3">
        {canEdit ? (
          <div className="relative">
            <select
              value={sale.feedback || 'Voice Mail> Call Reschedule'}
              onChange={(e) => onStatusChange(sale.id, e.target.value)}
              className={`w-full text-[11px] font-semibold px-2.5 py-1 rounded-lg border outline-none cursor-pointer transition-all ${statusStyle.bg}`}
            >
              {feedbackOptions.map((opt, i) => (
                <option key={i} value={opt} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-normal">
                  {opt}
                </option>
              ))}
            </select>
          </div>
        ) : (
          <div className="flex items-center">
            <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[10.5px] font-semibold border ${statusStyle.bg}`}>
              <span className={`w-1.5 h-1.5 rounded-full ${statusStyle.dot}`} />
              <span className="truncate">{sale.feedback || 'Voice Mail> Call Reschedule'}</span>
            </span>
          </div>
        )}
      </td>

      {/* 5. Quoted Amount */}
      <td className="py-2.5 px-3 text-right font-mono">
        <span className="font-bold text-slate-900 dark:text-slate-100 text-xs px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800/80 border border-slate-200/50 dark:border-slate-700/50">
          {sale.amount || '$200'}
        </span>
      </td>

      {/* 6. Candidate pipeline */}
      <td className="py-2.5 px-3 text-right whitespace-nowrap">
        {pipelineStage ? (
          <a href="#/Pipeline" title="Open the Pipeline" className={`inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-md ${pipelineStage === 'DROPPED' ? 'bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-400' : pipelineStage === 'SALES' ? 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300' : 'bg-brand-50 text-brand-700 dark:bg-brand-950 dark:text-brand-300'}`}>
            Step: {STEP_LABEL[pipelineStage] || pipelineStage}
          </a>
        ) : (
          <span className="text-[11px] text-slate-400">—</span>
        )}
      </td>

    </tr>
  );
}
