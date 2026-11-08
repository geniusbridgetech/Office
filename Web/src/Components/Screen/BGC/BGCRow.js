import React from 'react';
import { ShieldCheck, CheckCircle2, Clock, AlertTriangle, Phone, Mail, Building2 } from 'lucide-react';
import { useToast } from '../../context/ToastContext';

export default function BGCRow({ bgcCase, onToggleStatus }) {
  const toast = useToast();

  const getStatusBadge = (status) => {
    switch (status) {
      case 'CLEARED':
      case 'VERIFIED':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
            <CheckCircle2 size={10} />
            <span>Cleared</span>
          </span>
        );
      case 'IN_PROGRESS':
      case 'PENDING':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/30">
            <Clock size={10} />
            <span>In Progress</span>
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/30">
            <AlertTriangle size={10} />
            <span>Discrepancy</span>
          </span>
        );
    }
  };

  const getPill = (val) => {
    if (val === 'VERIFIED') return <span className="text-[10px] text-emerald-600 font-bold">✓ Cleared</span>;
    if (val === 'IN_PROGRESS') return <span className="text-[10px] text-blue-500 font-bold">⏳ Pending</span>;
    return <span className="text-[10px] text-rose-500 font-bold">⚠ Flagged</span>;
  };

  return (
    <tr className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
      {/* Candidate Name & Code */}
      <td className="py-2.5 px-3">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-lg bg-gradient-to-tr from-purple-600 to-indigo-600 text-white flex items-center justify-center font-bold text-[10px] uppercase shrink-0">
            {bgcCase.candidateName.charAt(0)}
          </div>
          <div>
            <div className="font-bold text-slate-900 dark:text-white">
              {bgcCase.candidateName}
            </div>
            <div className="text-[10px] text-purple-600 dark:text-purple-400 font-mono font-semibold flex items-center gap-1.5">
              <span>{bgcCase.caseId}</span>
              <span className="text-slate-400">•</span>
              <span className="text-slate-500 dark:text-slate-400 font-sans">{bgcCase.clientCompany}</span>
            </div>
          </div>
        </div>
      </td>

      {/* Role */}
      <td className="py-2.5 px-3">
        <div className="font-bold text-slate-800 dark:text-slate-200 text-[11px]">{bgcCase.role}</div>
        <div className="text-[10px] text-slate-400 font-medium">Prev: {bgcCase.previousCompany || 'N/A'}</div>
      </td>

      {/* Verification Matrix (Address / Employment / Criminal / Education) */}
      <td className="py-2.5 px-3">
        <div className="flex items-center gap-2 text-[10px]">
          <div><span className="text-slate-400">Addr:</span> {getPill(bgcCase.addressCheck)}</div>
          <div><span className="text-slate-400">Exp:</span> {getPill(bgcCase.employmentCheck)}</div>
          <div><span className="text-slate-400">Crim:</span> {getPill(bgcCase.criminalCheck)}</div>
          <div><span className="text-slate-400">Edu:</span> {getPill(bgcCase.educationCheck)}</div>
        </div>
      </td>

      {/* Contact */}
      <td className="py-2.5 px-3">
        <div className="text-slate-800 dark:text-slate-200 font-mono text-[11px]">{bgcCase.phone}</div>
        <div className="text-[10px] text-slate-400 truncate max-w-[130px]">{bgcCase.email || 'N/A'}</div>
      </td>

      {/* Status */}
      <td className="py-2.5 px-3">
        <button
          onClick={() => onToggleStatus(bgcCase.id)}
          className="cursor-pointer"
          title="Click to cycle status"
        >
          {getStatusBadge(bgcCase.status)}
        </button>
      </td>

      {/* Actions */}
      <td className="py-2.5 px-3 text-right">
        <div className="flex items-center justify-end gap-1">
          <button
            onClick={() => onToggleStatus(bgcCase.id)}
            className="p-1 rounded text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition-colors cursor-pointer"
            title="Cycle BGC Status"
          >
            <ShieldCheck size={14} />
          </button>
        </div>
      </td>
    </tr>
  );
}
