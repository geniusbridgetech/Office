import React from 'react';
import { Info, X, Clock, CheckCheck, User } from 'lucide-react';
import { formatFullDateTime, getRoleBadge } from '../../utils/chatHelpers';

export default function MessageInfoModal({
  isOpen,
  message,
  onClose
}) {
  if (!isOpen || !message) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150 select-none">
      <div className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden animate-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2 text-slate-800 dark:text-slate-100 font-bold text-sm">
            <div className="w-8 h-8 rounded-xl bg-blue-500/10 text-blue-500 flex items-center justify-center">
              <Info className="w-4 h-4" />
            </div>
            <span>Message Information</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content */}
        <div className="p-4 space-y-4">
          {/* Message Preview */}
          <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-700/60">
            <p className="text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-pre-wrap select-text">
              {message.message || (message.attachment_name ? `Attachment: ${message.attachment_name}` : 'Message')}
            </p>
          </div>

          {/* Details List */}
          <div className="space-y-3 text-xs">
            {/* Sender */}
            <div className="flex items-center justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
              <span className="text-slate-500 flex items-center gap-1.5">
                <User className="w-4 h-4" /> Sender
              </span>
              <div className="flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-200">
                <span>{message.sender_name || 'User'}</span>
                {message.sender_type && (
                  <span
                    className={`text-[9px] px-1.5 py-0.2 rounded-full border ${
                      getRoleBadge(message.sender_type).color
                    }`}
                  >
                    {getRoleBadge(message.sender_type).label}
                  </span>
                )}
              </div>
            </div>

            {/* Sent Time */}
            <div className="flex items-center justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
              <span className="text-slate-500 flex items-center gap-1.5">
                <Clock className="w-4 h-4" /> Sent
              </span>
              <span className="font-semibold text-slate-800 dark:text-slate-200">
                {formatFullDateTime(message.created_at || message.timestamp)}
              </span>
            </div>

            {/* Status */}
            <div className="flex items-center justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
              <span className="text-slate-500 flex items-center gap-1.5">
                <CheckCheck className="w-4 h-4" /> Delivery Status
              </span>
              <span className="font-semibold capitalize text-blue-600 dark:text-blue-400">
                {message.status || 'Sent'}
              </span>
            </div>

            {/* Edited Info */}
            {message.is_edited === 1 && (
              <div className="flex items-center justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                <span className="text-slate-500">Edited</span>
                <span className="font-semibold text-amber-500">Yes (Modified)</span>
              </div>
            )}

            {/* Message ID */}
            <div className="flex items-center justify-between py-1.5">
              <span className="text-slate-500">Message ID</span>
              <span className="font-mono text-[10px] text-slate-400 select-text">
                #{message.id || message.temp_id || 'N/A'}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-full py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-semibold text-xs transition cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
