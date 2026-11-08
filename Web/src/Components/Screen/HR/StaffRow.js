import React from 'react';
import { Phone, MessageSquare, Mail } from 'lucide-react';
import { useToast } from '../../context/ToastContext';

export default function StaffRow({ staff, onToggleAttendance }) {
  const toast = useToast();

  return (
    <tr className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
      {/* Employee Profile */}
      <td className="py-2.5 px-3">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-lg bg-gradient-to-tr from-purple-600 to-indigo-600 text-white flex items-center justify-center font-bold text-[10px]">
            {staff.name.charAt(0)}
          </div>
          <div>
            <div className="font-bold text-slate-900 dark:text-white">{staff.name}</div>
            <div className="text-[10px] text-slate-400 font-mono">{staff.empCode}</div>
          </div>
        </div>
      </td>

      {/* Role & Dept */}
      <td className="py-2.5 px-3">
        <div className="text-slate-800 dark:text-slate-200 font-semibold">{staff.role}</div>
        <div className="text-[10px] text-purple-600 dark:text-purple-400">{staff.dept}</div>
      </td>

      {/* Joining Date */}
      <td className="py-2.5 px-3 text-slate-500 dark:text-slate-400 text-[11px]">
        {staff.joiningDate}
      </td>

      {/* Salary */}
      <td className="py-2.5 px-3 font-mono font-bold text-slate-900 dark:text-white">
        {staff.salary}
      </td>

      {/* Attendance Toggle */}
      <td className="py-2.5 px-3">
        <button
          onClick={() => onToggleAttendance(staff.id)}
          className={`px-2 py-0.5 rounded-full text-[10px] font-bold border transition-all cursor-pointer ${
            staff.attendance === 'PRESENT'
              ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
              : 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30'
          }`}
        >
          {staff.attendance === 'PRESENT' ? '🟢 Present' : '🔴 On Leave'}
        </button>
      </td>

      {/* Direct Contact */}
      <td className="py-2.5 px-3">
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => toast.info(`Calling ${staff.name} (${staff.phone})`)}
            className="p-1 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-emerald-500 hover:text-white transition-colors cursor-pointer"
            title="Call Staff"
          >
            <Phone size={11} />
          </button>
          <button
            onClick={() => toast.info(`WhatsApp chat opened for ${staff.phone}`)}
            className="p-1 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-emerald-500 hover:text-white transition-colors cursor-pointer"
            title="WhatsApp"
          >
            <MessageSquare size={11} />
          </button>
          <button
            onClick={() => toast.info(`Opening email to ${staff.email}`)}
            className="p-1 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-blue-500 hover:text-white transition-colors cursor-pointer"
            title="Email"
          >
            <Mail size={11} />
          </button>
        </div>
      </td>
    </tr>
  );
}
