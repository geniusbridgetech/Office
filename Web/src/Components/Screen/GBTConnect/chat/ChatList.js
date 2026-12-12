import { FestivalCardDecor } from '../../../Utils/Festival/Festival';
import React from 'react';
import { Search, SquarePen, Users, Megaphone, Check, CheckCheck, BellOff, BellRing, MessagesSquare } from 'lucide-react';
import Avatar from './Avatar';
import { listTime } from './format';

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'unread', label: 'Unread' },
  { id: 'direct', label: 'Direct' },
  { id: 'group', label: 'Groups' },
  { id: 'broadcast', label: 'Announcements' },
];

export const convTitle = (c) => c?.display_title || c?.title || c?.other_user?.name || 'Chat';

/** Left pane: search, filter chips and the conversation list. */
export default function ChatList({
  conversations, activeId, onOpen, filter, onFilter, search, onSearch, typingByConv, presence, currentUserId,
  onNewChat, onNewGroup, onNewBroadcast, canCreateGroup, canBroadcast, loading, onStaffNotifications,
}) {
  const unreadChats = conversations.filter((c) => Number(c.unread_count) > 0).length;
  const heroBtn = 'w-10 h-10 rounded-xl bg-white/10 active:bg-white/20 text-white flex items-center justify-center shrink-0';
  return (
    <aside className="flex flex-col h-full min-h-0 bg-white dark:bg-slate-900">
      {/* phones: the same purple card as Home, with search inside it */}
      <div className="sm:hidden shrink-0 px-3 pt-3">
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-brand-800 via-brand-plum to-brand-900 text-white p-4 shadow-lg shadow-brand-800/20">
<FestivalCardDecor bigIcon="right-3 -bottom-4" iconSize={86} />
          <span aria-hidden="true" className="pointer-events-none absolute -top-12 -right-10 w-40 h-40 rounded-full bg-white/10" />
          <div className="relative flex items-center gap-2">
            <div className="flex-1 min-w-0">
              <h1 className="text-[20px] leading-tight font-black">Chats</h1>
              <p className="text-[13px] text-white/75 truncate">{loading && !conversations.length ? 'Loading…' : unreadChats ? `${unreadChats} unread` : 'All caught up'}</p>
            </div>
            {onStaffNotifications && <button type="button" aria-label="People's notifications" onClick={onStaffNotifications} className={heroBtn}><BellRing size={18} /></button>}
            {canBroadcast && <button type="button" aria-label="New announcement" onClick={onNewBroadcast} className={heroBtn}><Megaphone size={18} /></button>}
            {canCreateGroup && <button type="button" aria-label="New group" onClick={onNewGroup} className={heroBtn}><Users size={18} /></button>}
            <button type="button" onClick={onNewChat} className="h-10 px-3.5 rounded-xl bg-white text-brand-800 text-[14px] font-black inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 active:scale-[0.98]"><SquarePen size={16} /> New chat</button>
          </div>
          <div className="relative mt-3">
            <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-white/70" aria-hidden="true" />
            <input type="search" value={search} onChange={(e) => onSearch(e.target.value)} placeholder="Search chats and people" aria-label="Search chats"
              className="w-full h-11 pl-10 pr-3 rounded-xl bg-white/10 focus:bg-white/15 border border-transparent focus:border-white/30 outline-none text-[15px] text-white placeholder:text-white/60" />
          </div>
        </div>
      </div>

      <header className="hidden sm:flex items-center justify-between px-4 h-14 shrink-0 border-b border-slate-200 dark:border-slate-800">
        <h1 className="text-lg font-semibold text-slate-900 dark:text-white">Chats</h1>
        <div className="flex items-center gap-1">
          {onStaffNotifications && (
            <IconButton label="People's notifications (Admin)" onClick={onStaffNotifications}><BellRing size={18} /></IconButton>
          )}
          {canBroadcast && (
            <IconButton label="New announcement" onClick={onNewBroadcast}><Megaphone size={18} /></IconButton>
          )}
          {canCreateGroup && (
            <IconButton label="New group" onClick={onNewGroup}><Users size={18} /></IconButton>
          )}
          <IconButton label="New chat" onClick={onNewChat}><SquarePen size={18} /></IconButton>
        </div>
      </header>

      <div className="px-3 pt-3 pb-2 space-y-2 shrink-0">
        <div className="relative hidden sm:block">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input
            type="search"
            value={search}
            onChange={(e) => onSearch(e.target.value)}
            placeholder="Search or start a new chat"
            aria-label="Search chats"
            className="w-full pl-9 pr-3 py-2 text-sm rounded-lg bg-slate-100 dark:bg-slate-800 border border-transparent focus:border-brand-400 focus:bg-white dark:focus:bg-slate-950 outline-none text-slate-900 dark:text-slate-100 placeholder:text-slate-500"
          />
        </div>
        <div className="flex gap-1.5 overflow-x-auto no-scrollbar [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="tablist" aria-label="Filter chats">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              role="tab"
              aria-selected={filter === f.id}
              onClick={() => onFilter(f.id)}
              className={`shrink-0 px-3 max-sm:px-3.5 py-1 max-sm:h-9 rounded-full text-xs max-sm:text-[13px] font-medium max-sm:font-bold whitespace-nowrap transition-colors cursor-pointer ${filter === f.id
                ? 'bg-brand-100 text-brand-800 dark:bg-brand-900 dark:text-brand-100 max-sm:bg-brand-800 max-sm:text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      <ul className="flex-1 min-h-0 overflow-y-auto" aria-label="Conversations">
        {conversations.length === 0 && (
          <li className="px-6 py-10 text-center text-sm text-slate-500">
            <span className="sm:hidden mx-auto mb-3 w-12 h-12 rounded-2xl bg-brand-800/[0.07] text-brand-800 dark:bg-white/10 dark:text-white flex items-center justify-center"><MessagesSquare size={22} /></span>
            <span className="block max-sm:text-[16px] max-sm:font-black max-sm:text-slate-900 max-sm:dark:text-white">{loading ? 'Loading chats…' : search ? 'No chats match your search.' : 'No chats here yet.'}</span>
            {!loading && !search && (
              <>
                <span className="sm:hidden block mt-1 text-[14px] text-slate-500 dark:text-slate-400">Start a chat with someone in your team.</span>
                <button type="button" onClick={onNewChat} className="sm:hidden mt-4 h-11 px-5 rounded-xl bg-brand-800 text-white text-[14px] font-black inline-flex items-center justify-center gap-2 whitespace-nowrap"><SquarePen size={16} /> New chat</button>
              </>
            )}
          </li>
        )}
        {conversations.map((c) => {
          const typing = typingByConv[c.id];
          const unread = Number(c.unread_count) || 0;
          const otherId = c.other_user?.id;
          const online = c.type === 'direct' && otherId ? (presence[otherId]?.online ?? c.other_user?.online) : false;
          const mine = Number(c.last_message_sender_id) === Number(currentUserId);
          const read = mine && c.type === 'direct' && Number(c.other_last_read_message_id) >= Number(c.last_message_id);
          const active = String(c.id) === String(activeId);
          return (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => onOpen(c.id)}
                className={`w-full flex items-center gap-3 px-3 max-sm:px-4 py-2.5 max-sm:py-3 text-left transition-colors cursor-pointer ${active
                  ? 'bg-slate-100 dark:bg-slate-800'
                  : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                  }`}
                aria-current={active ? 'true' : undefined}
              >
                <Avatar name={convTitle(c)} type={c.type} online={online} size="lg" />
                <span className="flex-1 min-w-0 border-b border-slate-100 dark:border-slate-800 pb-2.5 -mb-2.5">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="font-medium max-sm:font-bold max-sm:text-[15px] text-slate-900 dark:text-white truncate">{convTitle(c)}</span>
                    <span className={`text-xs shrink-0 ${unread ? 'text-brand-700 dark:text-brand-300 font-semibold' : 'text-slate-500'}`}>
                      {listTime(c.last_message_time || c.date_created)}
                    </span>
                  </span>
                  <span className="flex items-center justify-between gap-2 mt-0.5">
                    <span className="text-sm truncate text-slate-500 dark:text-slate-400 flex items-center gap-1 min-w-0">
                      {typing ? (
                        <span className="text-emerald-600 dark:text-emerald-400">{c.type === 'direct' ? 'typing…' : `${typing} is typing…`}</span>
                      ) : (
                        <>
                          {mine && c.type !== 'broadcast' && (read
                            ? <CheckCheck size={15} className="shrink-0 text-sky-500" aria-label="Read" />
                            : <Check size={15} className="shrink-0 text-slate-400" aria-label="Sent" />)}
                          <span className="truncate">
                            {!mine && c.type !== 'direct' && c.last_message_sender ? `${c.last_message_sender}: ` : ''}
                            {c.last_message || ''}
                          </span>
                        </>
                      )}
                    </span>
                    <span className="flex items-center gap-1 shrink-0">
                      {Number(c.is_muted) === 1 && <BellOff size={13} className="text-slate-400" aria-label="Muted" />}
                      {unread > 0 && (
                        <span className="min-w-5 h-5 px-1.5 rounded-full bg-brand-600 max-sm:bg-brand-800 text-white text-[11px] font-semibold max-sm:font-black flex items-center justify-center tabular-nums">
                          {unread > 99 ? '99+' : unread}
                        </span>
                      )}
                    </span>
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </aside>
  );
}

export function IconButton({ label, onClick, children, active, className = '' }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      className={`p-2 rounded-full transition-colors cursor-pointer ${active
        ? 'bg-slate-200 text-slate-900 dark:bg-slate-700 dark:text-white'
        : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
        } ${className}`}
    >
      {children}
    </button>
  );
}
