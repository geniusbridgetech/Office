import React from 'react';
import { Users, Radio } from 'lucide-react';
import { formatMessageTime, getInitials } from '../../utils/chatHelpers';

export default function ConversationItem({
  conversation,
  isActive,
  onClick
}) {
  const isBroadcast = conversation.type === 'broadcast';
  const isGroup = conversation.type === 'group';
  const isDirect = conversation.type === 'direct';

  const title = conversation.display_title || conversation.title || 'Conversation';
  const unread = parseInt(conversation.unread_count || 0, 10);

  return (
    <div
      onClick={onClick}
      className={`group px-3 py-2.5 mx-1.5 rounded-2xl flex items-center gap-3 cursor-pointer transition-all duration-150 select-none ${
        isActive
          ? 'bg-blue-600 text-white shadow-md shadow-blue-500/20'
          : 'hover:bg-slate-100 dark:hover:bg-slate-800/70 text-slate-700 dark:text-slate-200'
      }`}
    >
      {/* Avatar */}
      <div className="relative shrink-0">
        <div
          className={`w-11 h-11 rounded-2xl flex items-center justify-center font-bold text-sm shadow-xs transition duration-200 ${
            isActive
              ? 'bg-white/20 text-white'
              : isBroadcast
              ? 'bg-gradient-to-tr from-amber-500 to-rose-500 text-white'
              : isGroup
              ? 'bg-gradient-to-tr from-indigo-500 to-purple-600 text-white'
              : 'bg-gradient-to-tr from-blue-500 to-cyan-500 text-white'
          }`}
        >
          {isBroadcast ? (
            <Radio className="w-5 h-5" />
          ) : isGroup ? (
            <Users className="w-5 h-5" />
          ) : (
            getInitials(title)
          )}
        </div>
        {isDirect && (
          <span
            className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full ring-2 ${
              isActive
                ? 'bg-emerald-400 ring-blue-600'
                : 'bg-emerald-500 ring-white dark:ring-slate-900'
            }`}
          />
        )}
      </div>

      {/* Content */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center justify-between gap-1 mb-0.5">
          <h4
            className={`text-xs font-bold truncate ${
              isActive ? 'text-white' : 'text-slate-900 dark:text-white'
            }`}
          >
            {title}
          </h4>
          {conversation.last_message_time && (
            <span
              className={`text-[10px] shrink-0 ${
                isActive ? 'text-blue-100' : 'text-slate-400 dark:text-slate-400'
              }`}
            >
              {formatMessageTime(conversation.last_message_time)}
            </span>
          )}
        </div>

        <div className="flex items-center justify-between gap-1">
          <p
            className={`text-[11px] truncate ${
              isActive
                ? 'text-blue-100'
                : unread > 0
                ? 'font-semibold text-slate-900 dark:text-white'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            {conversation.last_message || (isBroadcast ? 'Broadcast channel' : 'No messages yet')}
          </p>

          {unread > 0 && (
            <span
              className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold shrink-0 ${
                isActive
                  ? 'bg-white text-blue-600'
                  : 'bg-blue-600 text-white'
              }`}
            >
              {unread > 99 ? '99+' : unread}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
