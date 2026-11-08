import React, { useEffect, useRef, useMemo } from 'react';
import { ChevronDown, MessageSquare } from 'lucide-react';
import MessageItem from './MessageItem';
import { formatMessageDate } from '../../utils/chatHelpers';

export default function MessageList({
  messages = [],
  currentUserId,
  currentUserType,
  isGroup,
  loadingMessages,
  pinnedIds = new Set(),
  starredIds = new Set(),
  translations = {},
  typingUsers = {},
  showScrollBottom,
  onScrollToBottom,
  onContextMenu,
  onImageClick,
  onReaction,
  onJumpToQuotedMessage
}) {
  const messagesEndRef = useRef(null);
  const containerRef = useRef(null);

  // Group messages by date safely
  const dateGroupedMessages = useMemo(() => {
    const items = [];
    let prevDateStr = null;

    for (const msg of messages) {
      const rawDate =
        msg.created_at ||
        msg.timestamp ||
        msg.created_date ||
        msg.time ||
        msg.date ||
        msg.createdAt;
      const dateLabel = formatMessageDate(rawDate);
      const isNewDate = dateLabel !== prevDateStr;
      if (isNewDate) {
        prevDateStr = dateLabel;
      }
      items.push({
        message: msg,
        showDateSeparator: isNewDate,
        dateLabel
      });
    }
    return items;
  }, [messages]);

  // Auto-scroll to bottom on messages change
  useEffect(() => {
    if (!showScrollBottom) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, showScrollBottom]);

  if (loadingMessages) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-3 text-slate-400">
        <div className="w-7 h-7 border-2 border-blue-500/30 border-t-blue-500 rounded-full animate-spin" />
        <span className="text-xs">Loading conversation...</span>
      </div>
    );
  }

  if (messages.length === 0) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-6 text-center text-slate-400">
        <div className="w-14 h-14 rounded-2xl bg-slate-100 dark:bg-slate-800/60 flex items-center justify-center text-slate-400 dark:text-slate-500 mb-3 shadow-inner">
          <MessageSquare className="w-7 h-7" />
        </div>
        <p className="font-semibold text-sm text-slate-700 dark:text-slate-300">
          No messages yet
        </p>
        <p className="text-xs text-slate-400 mt-1 max-w-xs">
          Start the conversation by sending a message below.
        </p>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className="flex-1 overflow-y-auto px-2 py-3 space-y-1 relative scroll-smooth select-text"
    >
      {dateGroupedMessages.map(({ message, showDateSeparator, dateLabel }) => {
        const isPinned = pinnedIds.has(message.id);
        const isStarred = starredIds.has(message.id);
        const translatedText = translations[message.id];

        return (
          <React.Fragment key={message.id || message.temp_id}>
            {showDateSeparator && (
              <div className="flex justify-center my-4 sticky top-1 z-10 pointer-events-none">
                <span className="px-3 py-1 rounded-full bg-slate-200/80 dark:bg-slate-800/80 backdrop-blur-md text-[10px] font-semibold text-slate-600 dark:text-slate-400 shadow-xs border border-slate-300/40 dark:border-slate-700/40">
                  {dateLabel}
                </span>
              </div>
            )}

            <MessageItem
              message={message}
              currentUserId={currentUserId}
              currentUserType={currentUserType}
              isGroup={isGroup}
              isPinned={isPinned}
              isStarred={isStarred}
              translatedText={translatedText}
              onContextMenu={onContextMenu}
              onImageClick={onImageClick}
              onReaction={onReaction}
              onJumpToQuotedMessage={onJumpToQuotedMessage}
            />
          </React.Fragment>
        );
      })}

      {/* Typing Bubble */}
      {Object.keys(typingUsers).length > 0 && (
        <div className="flex items-center gap-2 px-4 py-2">
          <div className="px-3 py-2 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-500 rounded-bl-xs flex items-center gap-1.5 shadow-xs">
            <span className="w-1.5 h-1.5 bg-blue-500 rounded-full animate-bounce" />
            <span className="w-1.5 h-1.5 bg-blue-500 rounded-full animate-bounce [animation-delay:0.2s]" />
            <span className="w-1.5 h-1.5 bg-blue-500 rounded-full animate-bounce [animation-delay:0.4s]" />
          </div>
        </div>
      )}

      <div ref={messagesEndRef} />

      {/* Floating Scroll to Bottom Button */}
      {showScrollBottom && (
        <button
          type="button"
          onClick={onScrollToBottom}
          title="Scroll to bottom"
          className="fixed bottom-20 right-8 p-2 rounded-full bg-blue-600 hover:bg-blue-700 text-white shadow-lg transition duration-200 hover:scale-110 z-20 cursor-pointer"
        >
          <ChevronDown className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}
