import React from 'react';
import {
  Users,
  Search,
  Info,
  Radio,
  X,
  ChevronLeft
} from 'lucide-react';
import { getInitials } from '../../utils/chatHelpers';

export default function ChatHeader({
  activeConversation,
  typingUsers = {},
  showSearch,
  setShowSearch,
  messageSearchQuery,
  setMessageSearchQuery,
  showInfoDrawer,
  setShowInfoDrawer,
  onBackMobile
}) {
  if (!activeConversation) return null;

  const isBroadcast = activeConversation.type === 'broadcast';
  const isGroup = activeConversation.type === 'group';
  const isDirect = activeConversation.type === 'direct';

  const typingNames = Object.values(typingUsers).filter(Boolean);

  return (
    <div className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-2.5 flex flex-col gap-2 shrink-0 select-none">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-3 min-w-0">
          {onBackMobile && (
            <button
              type="button"
              onClick={onBackMobile}
              className="md:hidden p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
          )}

          {/* Avatar */}
          <div className="relative shrink-0">
            <div
              className={`w-10 h-10 rounded-2xl flex items-center justify-center font-bold text-white text-sm shadow-sm ${
                isBroadcast
                  ? 'bg-gradient-to-tr from-amber-500 to-rose-500'
                  : isGroup
                  ? 'bg-gradient-to-tr from-indigo-500 to-purple-600'
                  : 'bg-gradient-to-tr from-blue-500 to-cyan-500'
              }`}
            >
              {isBroadcast ? (
                <Radio className="w-5 h-5" />
              ) : isGroup ? (
                <Users className="w-5 h-5" />
              ) : (
                getInitials(activeConversation.display_title || activeConversation.title)
              )}
            </div>
            {isDirect && (
              <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 bg-emerald-500 rounded-full ring-2 ring-white dark:ring-slate-900" />
            )}
          </div>

          {/* Title & Subtitle */}
          <div className="flex flex-col min-w-0">
            <h3 className="font-bold text-sm text-slate-900 dark:text-white truncate flex items-center gap-1.5">
              <span>{activeConversation.display_title || activeConversation.title || 'Chat'}</span>
              {isBroadcast && (
                <span className="px-1.5 py-0.5 rounded-md bg-amber-500/10 text-amber-500 border border-amber-500/20 text-[10px] font-semibold">
                  Broadcast
                </span>
              )}
            </h3>

            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {typingNames.length > 0 ? (
                <span className="text-blue-500 font-medium animate-pulse">
                  {typingNames.join(', ')} {typingNames.length === 1 ? 'is' : 'are'} typing...
                </span>
              ) : isGroup ? (
                `${activeConversation.participant_count || activeConversation.participants?.length || 0} members`
              ) : isBroadcast ? (
                'Company-wide Announcements'
              ) : (
                activeConversation.other_user?.department || 'Direct Message'
              )}
            </div>
          </div>
        </div>

        {/* Action buttons */}
        <div className="flex items-center gap-1">
          {/* Search Toggle */}
          <button
            type="button"
            onClick={() => {
              setShowSearch(!showSearch);
              if (showSearch) setMessageSearchQuery('');
            }}
            title="Search in messages"
            className={`p-2 rounded-xl transition cursor-pointer ${
              showSearch
                ? 'bg-blue-50 text-blue-600 dark:bg-blue-950 dark:text-blue-400'
                : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Search className="w-4 h-4" />
          </button>

          {/* Info Drawer Toggle */}
          <button
            type="button"
            onClick={() => setShowInfoDrawer(!showInfoDrawer)}
            title="Chat info & shared media"
            className={`p-2 rounded-xl transition cursor-pointer ${
              showInfoDrawer
                ? 'bg-blue-50 text-blue-600 dark:bg-blue-950 dark:text-blue-400'
                : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Info className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Embedded Search Input */}
      {showSearch && (
        <div className="relative animate-in fade-in duration-150">
          <input
            type="text"
            value={messageSearchQuery}
            onChange={(e) => setMessageSearchQuery(e.target.value)}
            placeholder="Search in this conversation..."
            autoFocus
            className="w-full pl-8 pr-8 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-blue-500 select-text"
          />
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
          {messageSearchQuery && (
            <button
              type="button"
              onClick={() => setMessageSearchQuery('')}
              className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 absolute right-2 top-1.5 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}
