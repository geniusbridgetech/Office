import React from 'react';
import { X, Mail, Phone, Calendar, ShieldCheck, MessageSquare, Copy } from 'lucide-react';
import { getRoleBadge, getInitials, copyToClipboard } from '../../utils/chatHelpers';

export default function MemberProfileModal({
  isOpen,
  member,
  onClose,
  onStartDirectChat,
  onCopySuccess
}) {
  if (!isOpen || !member) return null;

  const role = getRoleBadge(member.user_type || member.type || 4);

  const handleCopy = (text, label) => {
    copyToClipboard(text);
    if (onCopySuccess) onCopySuccess(label);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150 select-none">
      <div className="w-full max-w-sm rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden animate-in zoom-in-95 duration-150">
        {/* Header Cover */}
        <div className="h-24 bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 relative p-3">
          <button
            type="button"
            onClick={onClose}
            className="absolute top-3 right-3 p-1.5 rounded-full bg-black/20 hover:bg-black/40 text-white transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Profile Card Body */}
        <div className="px-5 pb-5 pt-0 -mt-10 flex flex-col items-center text-center">
          <div className="w-20 h-20 rounded-3xl bg-white dark:bg-slate-900 p-1 shadow-xl mb-2">
            <div className="w-full h-full rounded-2xl bg-gradient-to-tr from-indigo-500 to-purple-600 flex items-center justify-center text-white text-xl font-bold">
              {getInitials(member.name || member.username)}
            </div>
          </div>

          <h3 className="font-bold text-base text-slate-900 dark:text-white">
            {member.name || member.username}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">@{member.username}</p>

          <div className="flex items-center gap-1.5 mt-2">
            <span className={`text-[10px] px-2.5 py-0.5 rounded-full border font-semibold ${role.color}`}>
              {role.label}
            </span>
            <span className="text-[10px] px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-semibold border border-slate-200 dark:border-slate-700">
              {member.department || 'General'}
            </span>
          </div>

          {/* Contact details list */}
          <div className="w-full mt-4 space-y-2 text-left">
            {member.email && (
              <div
                onClick={() => handleCopy(member.email, 'Email')}
                className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-700/60 flex items-center justify-between gap-2 text-xs cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800 transition"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Mail className="w-4 h-4 text-blue-500 shrink-0" />
                  <span className="truncate text-slate-700 dark:text-slate-200">{member.email}</span>
                </div>
                <Copy className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              </div>
            )}

            {member.mobile && (
              <div
                onClick={() => handleCopy(member.mobile, 'Phone')}
                className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-700/60 flex items-center justify-between gap-2 text-xs cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800 transition"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Phone className="w-4 h-4 text-emerald-500 shrink-0" />
                  <span className="truncate text-slate-700 dark:text-slate-200">{member.mobile}</span>
                </div>
                <Copy className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              </div>
            )}
          </div>

          {/* Quick Chat Action */}
          {onStartDirectChat && (
            <button
              type="button"
              onClick={() => {
                onStartDirectChat(member.user_id || member.id);
                onClose();
              }}
              className="w-full mt-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs flex items-center justify-center gap-2 shadow-md shadow-blue-500/20 transition cursor-pointer"
            >
              <MessageSquare className="w-4 h-4" /> Start Direct Chat
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
