import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import MessageBubble from './MessageBubble';
import Composer from './Composer';
import { convTitle } from './ChatList';

/** Right-hand thread: the first message, its replies, and a box to reply in the thread. */
export default function ThreadPanel({
  conversation: c, parent, replies, currentUserId, statusOf, starredIds, bubbleProps, canSend, onClose, onSend, onError, isMobile,
}) {
  const scrollRef = useRef(null);
  const [pendingFile, setPendingFile] = useState(null);
  const count = replies.length;

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [count, parent?.id]);

  useEffect(() => {
    const esc = (e) => e.key === 'Escape' && !e.defaultPrevented && onClose();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);

  const row = (m, showName) => {
    const mine = Number(m.sender_id) === Number(currentUserId);
    return (
      <MessageBubble key={m.id || m.temp_id} {...bubbleProps(m)} message={m} mine={mine} showName={showName} compact
        status={mine ? statusOf(m) : null} isPinned={Number(m.is_pinned) === 1} isStarred={starredIds.has(m.id)} onOpenThread={undefined} thread={null} />
    );
  };

  return (
    <aside className={`${isMobile ? 'absolute inset-0 z-30' : 'w-[400px] shrink-0 border-l border-slate-200 dark:border-slate-700'} flex flex-col min-h-0 bg-white dark:bg-[#1a1d21]`}
      aria-label="Thread">
      <header className="flex items-center gap-2 px-4 h-[49px] shrink-0 border-b border-slate-200 dark:border-slate-700">
        <div className="min-w-0 flex-1 flex items-baseline gap-2">
          <h2 className="text-[18px] font-black text-slate-900 dark:text-white">Thread</h2>
          <span className="text-[13px] text-slate-500 truncate">{c.type === 'direct' ? convTitle(c) : `# ${convTitle(c).replace(/^[^\p{L}\p{N}]+/u, '')}`}</span>
        </div>
        <button type="button" onClick={onClose} aria-label="Close thread"
          className="w-8 h-8 rounded-md flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
          <X size={18} />
        </button>
      </header>

      <div ref={scrollRef} className="flex-1 min-h-0 overflow-y-auto pt-2 pb-4" role="log" aria-live="polite">
        {row(parent, true)}
        <div className="relative flex items-center gap-3 px-4 my-3">
          <span className="text-[13px] text-slate-500 shrink-0">{count ? `${count} ${count === 1 ? 'reply' : 'replies'}` : 'No replies yet'}</span>
          <span className="flex-1 border-t border-slate-200 dark:border-slate-700" aria-hidden="true" />
        </div>
        {replies.map((m, i) => {
          const prev = replies[i - 1];
          const newRun = !prev || prev.sender_id !== m.sender_id || new Date(m.date_created) - new Date(prev.date_created) > 5 * 60000;
          return row(m, newRun);
        })}
      </div>

      <Composer
        disabled={!canSend}
        disabledReason="Only Admins can reply in announcements"
        placeholder="Reply…"
        currentUserId={currentUserId}
        replyTo={null}
        editing={null}
        pendingFile={pendingFile}
        setPendingFile={setPendingFile}
        onCancelReply={() => {}}
        onCancelEdit={() => {}}
        onSaveEdit={() => {}}
        onError={onError}
        onSend={(p) => onSend(parent, p)}
      />
    </aside>
  );
}
