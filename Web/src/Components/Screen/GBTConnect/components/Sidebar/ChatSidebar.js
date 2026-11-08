import React from 'react';
import {
  Radio,
  Search,
  UserPlus,
  Users,
  Megaphone,
  RefreshCw,
  X
} from 'lucide-react';
import ConversationItem from './ConversationItem';

export default function ChatSidebar({
  conversations = [],
  activeConvId,
  onSelectConversation,
  activeTab,
  setActiveTab,
  searchQuery,
  setSearchQuery,
  loadingConvs,
  canCreateGroup,
  canBroadcast,
  onOpenDirectModal,
  onOpenGroupModal,
  onOpenBroadcastModal,
  onRefresh
}) {
  return (
    <div className={`w-full md:w-80 flex flex-col border-r border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 shrink-0 h-full select-none ${
      activeConvId ? 'hidden md:flex' : 'flex'
    }`}>
      {/* ─── Header & Action Buttons ─── */}
      <div className="p-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-1.5 bg-white dark:bg-slate-900">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-blue-600 to-indigo-600 flex items-center justify-center text-white shadow-sm shrink-0">
            <Radio className="w-4 h-4 animate-pulse" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white truncate flex items-center gap-1.5">
              GBT<span className="text-blue-500">Connect</span>
            </h2>
          </div>
        </div>

        <div className="flex items-center gap-1">
          {/* New Direct Chat */}
          <button
            type="button"
            onClick={onOpenDirectModal}
            title="Start Direct Chat"
            className="p-1.5 rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-950/50 dark:text-blue-400 hover:bg-blue-100 dark:hover:bg-blue-900/70 transition cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
          </button>

          {/* New Group Chat */}
          {canCreateGroup && (
            <button
              type="button"
              onClick={onOpenGroupModal}
              title="Create Group Chat"
              className="p-1.5 rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950/50 dark:text-indigo-400 hover:bg-indigo-100 dark:hover:bg-indigo-900/70 transition cursor-pointer"
            >
              <Users className="w-4 h-4" />
            </button>
          )}

          {/* New Broadcast */}
          {canBroadcast && (
            <button
              type="button"
              onClick={onOpenBroadcastModal}
              title="New Broadcast Announcement"
              className="p-1.5 rounded-xl bg-amber-50 text-amber-600 dark:bg-amber-950/50 dark:text-amber-400 hover:bg-amber-100 dark:hover:bg-amber-900/70 transition cursor-pointer"
            >
              <Megaphone className="w-4 h-4" />
            </button>
          )}

          {/* Refresh */}
          <button
            type="button"
            onClick={onRefresh}
            title="Refresh Conversations"
            className="p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* ─── Search Bar ─── */}
      <div className="p-2.5 pb-1.5">
        <div className="relative">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search chats or colleagues..."
            className="w-full pl-8 pr-7 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700/80 text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30 select-text"
          />
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 absolute right-1.5 top-1.5 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* ─── Tabs Filter ─── */}
      <div className="px-2.5 py-1 flex items-center gap-1 border-b border-slate-200/80 dark:border-slate-800/80 text-[11px] font-semibold text-slate-500">
        {[
          { id: 'all', label: 'All' },
          { id: 'direct', label: 'Direct' },
          { id: 'group', label: 'Groups' },
          { id: 'broadcast', label: 'Broadcasts' }
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`flex-1 py-1.5 rounded-xl transition cursor-pointer text-center ${
              activeTab === tab.id
                ? 'bg-blue-600 text-white shadow-xs'
                : 'hover:bg-slate-200/60 dark:hover:bg-slate-800 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* ─── Conversation List ─── */}
      <div className="flex-1 overflow-y-auto py-2 space-y-0.5">
        {loadingConvs ? (
          <div className="flex flex-col items-center justify-center p-8 text-slate-400 gap-2">
            <div className="w-6 h-6 border-2 border-blue-500/30 border-t-blue-500 rounded-full animate-spin" />
            <span className="text-xs">Loading chats...</span>
          </div>
        ) : conversations.length === 0 ? (
          <div className="p-6 text-center text-slate-400">
            <p className="text-xs font-semibold text-slate-600 dark:text-slate-400">No conversations found</p>
            <p className="text-[11px] text-slate-400 mt-1">
              Start a new chat using the buttons on the top right.
            </p>
          </div>
        ) : (
          conversations.map((conv) => (
            <ConversationItem
              key={conv.id}
              conversation={conv}
              isActive={conv.id === activeConvId}
              onClick={() => onSelectConversation(conv.id)}
            />
          ))
        )}
      </div>
    </div>
  );
}
