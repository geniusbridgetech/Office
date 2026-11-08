import React from 'react';
import { Trash2, X, User, Users } from 'lucide-react';

export default function DeleteMessageModal({
  isOpen,
  message,
  currentUserId,
  currentUserType,
  onClose,
  onDeleteForMe,
  onDeleteForEveryone
}) {
  if (!isOpen || !message) return null;

  const isOwn = String(message.sender_id) === String(currentUserId);
  const canDeleteForEveryone =
    isOwn ||
    currentUserType === 1 ||
    currentUserType === 2 ||
    currentUserType === 3 ||
    currentUserType === 4 ||
    currentUserType === 5;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150 select-none">
      <div className="w-full max-w-sm rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden animate-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2 text-rose-500 font-bold text-sm">
            <div className="w-8 h-8 rounded-xl bg-rose-500/10 flex items-center justify-center">
              <Trash2 className="w-4 h-4" />
            </div>
            <span>Delete Message?</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content */}
        <div className="p-4 space-y-3">
          <p className="text-xs text-slate-600 dark:text-slate-300">
            Are you sure you want to delete this message? Choose how you want to delete it:
          </p>

          <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-700/60 text-xs italic text-slate-500 truncate">
            "{message.message || (message.attachment_url ? 'Attachment' : 'Message')}"
          </div>

          <div className="space-y-2 pt-2">
            {/* Delete for everyone */}
            {canDeleteForEveryone && (
              <button
                type="button"
                onClick={() => {
                  onDeleteForEveryone(message);
                  onClose();
                }}
                className="w-full py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-semibold text-xs flex items-center justify-center gap-2 shadow-md shadow-rose-500/20 transition cursor-pointer"
              >
                <Users className="w-4 h-4" />
                <span>Delete for Everyone</span>
              </button>
            )}

            {/* Delete for me */}
            <button
              type="button"
              onClick={() => {
                onDeleteForMe(message);
                onClose();
              }}
              className="w-full py-2.5 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-semibold text-xs flex items-center justify-center gap-2 transition cursor-pointer"
            >
              <User className="w-4 h-4" />
              <span>Delete for Me</span>
            </button>

            {/* Cancel */}
            <button
              type="button"
              onClick={onClose}
              className="w-full py-2 px-4 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-xs font-medium transition cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
