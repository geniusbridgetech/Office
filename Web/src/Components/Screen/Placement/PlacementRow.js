import React from 'react';
import { Award, CheckCircle2, Clock, Phone, Mail, Building2, DollarSign } from 'lucide-react';
import { useToast } from '../../context/ToastContext';

export default function PlacementRow({ placement, onToggleStatus }) {
  const toast = useToast();

  const getStatusBadge = (status) => {
    switch (status) {
      case 'JOINED':
      case 'COMPLETED':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
            <CheckCircle2 size={10} />
            <span>Joined</span>
          </span>
        );
      case 'OFFER_ACCEPTED':
      case 'ONBOARDING':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/30">
            <Clock size={10} />
            <span>Onboarding</span>
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/30">
            <Clock size={10} />
            <span>Offer Extended</span>
          </span>
        );
    }
  };

  return (
    <tr className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
      {/* Candidate Name & Code */}
      <td className="py-2.5 px-3">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-lg bg-gradient-to-tr from-purple-600 to-indigo-600 text-white flex items-center justify-center font-bold text-[10px] uppercase shrink-0">
            <Award size={13} />
          </div>
          <div>
            <div className="font-bold text-slate-900 dark:text-white">
              {placement.candidateName}
            </div>
            <div className="text-[10px] text-purple-600 dark:text-purple-400 font-mono font-semibold">
              {placement.placementCode}
            </div>
          </div>
        </div>
      </td>

      {/* Placed Company & Role */}
      <td className="py-2.5 px-3">
        <div className="font-bold text-slate-800 dark:text-slate-200 text-[11px] flex items-center gap-1">
          <Building2 size={12} className="text-purple-600" />
          <span>{placement.clientCompany}</span>
        </div>
        <div className="text-[10px] text-slate-400">{placement.role}</div>
      </td>

      {/* Offered Package CTC */}
      <td className="py-2.5 px-3">
        <div className="font-bold text-emerald-600 dark:text-emerald-400 font-mono text-[11px]">
          {placement.ctc}
        </div>
        <div className="text-[10px] text-slate-400">{placement.workMode || 'HYBRID'}</div>
      </td>

      {/* Joining Date */}
      <td className="py-2.5 px-3">
        <div className="font-mono text-[11px] text-slate-700 dark:text-slate-300">
          {placement.joiningDate}
        </div>
      </td>

      {/* Status */}
      <td className="py-2.5 px-3">
        <button
          onClick={() => onToggleStatus(placement.id)}
          className="cursor-pointer"
          title="Click to update status"
        >
          {getStatusBadge(placement.status)}
        </button>
      </td>

      {/* Direct Contact */}
      <td className="py-2.5 px-3">
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => toast.info(`Calling ${placement.candidateName} (${placement.phone})`)}
            className="p-1 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-emerald-500 hover:text-white transition-colors cursor-pointer"
            title="Call"
          >
            <Phone size={11} />
          </button>
          <button
            onClick={() => toast.info(`Email sent to ${placement.email}`)}
            className="p-1 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-blue-500 hover:text-white transition-colors cursor-pointer"
            title="Email"
          >
            <Mail size={11} />
          </button>
        </div>
      </td>

      {/* Actions */}
      <td className="py-2.5 px-3 text-right">
        <div className="flex items-center justify-end gap-1">
          <button
            onClick={() => onToggleStatus(placement.id)}
            className="p-1 rounded text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition-colors cursor-pointer"
            title="Update Placement Status"
          >
            <CheckCircle2 size={13} />
          </button>
        </div>
      </td>
    </tr>
  );
}
