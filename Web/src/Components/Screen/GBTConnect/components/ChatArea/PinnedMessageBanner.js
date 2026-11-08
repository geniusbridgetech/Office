import React from 'react';
import { Pin, X, ChevronRight } from 'lucide-react';

export default function PinnedMessageBanner({
  pinnedMessages = [],
  onJumpToMessage,
  onUnpin
}) {
  if (!pinnedMessages || pinnedMessages.length === 0) return null;

  const currentPin = pinnedMessages[pinnedMessages.length - 1]; // show latest pin

  return (
    <div className="mx-4 mt-2 px-3 py-2 rounded-xl bg-gradient-to-r from-amber-500/10 via-amber-500/5 to-transparent border border-amber-500/20 dark:border-amber-500/30 flex items-center justify-between gap-2 text-xs shadow-sm backdrop-blur-sm z-10 animate-in slide-in-from-top-2 duration-150">
      <div
        onClick={() => onJumpToMessage(currentPin.id)}
        className="flex items-center gap-2 flex-1 min-w-0 cursor-pointer hover:opacity-80 transition"
      >
        <div className="w-6 h-6 rounded-lg bg-amber-500/20 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
          <Pin className="w-3.5 h-3.5" />
        </div>
        <div className="flex flex-col min-w-0">
          <span className="font-semibold text-amber-700 dark:text-amber-300 text-[11px] truncate flex items-center gap-1">
            Pinned Message {pinnedMessages.length > 1 && `(${pinnedMessages.length})`}
            <span className="text-[10px] text-slate-500 dark:text-slate-400 font-normal">
              • from {currentPin.sender_name || 'User'}
            </span>
          </span>
          <p className="text-slate-700 dark:text-slate-300 truncate text-[11px]">
            {currentPin.attachment_url
              ? `📎 ${currentPin.attachment_name || 'Attachment'}`
              : currentPin.message || 'Pinned content'}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => onJumpToMessage(currentPin.id)}
          title="Jump to message"
          className="p-1 text-slate-400 hover:text-amber-600 dark:hover:text-amber-300 transition"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
        {onUnpin && (
          <button
            type="button"
            onClick={() => onUnpin(currentPin)}
            title="Unpin message"
            className="p-1 text-slate-400 hover:text-rose-500 transition"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}
