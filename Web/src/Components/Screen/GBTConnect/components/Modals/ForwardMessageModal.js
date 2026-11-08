import React, { useState } from 'react';
import { Forward, X, Search, Users, Radio, Send, Check } from 'lucide-react';
import { getInitials } from '../../utils/chatHelpers';

export default function ForwardMessageModal({
  isOpen,
  message,
  conversations = [],
  users = [],
  onClose,
  onForward
}) {
  const [search, setSearch] = useState('');
  const [selectedItems, setSelectedItems] = useState([]); // [{ type: 'conv' | 'user', id }]
  const [forwarding, setForwarding] = useState(false);

  if (!isOpen || !message) return null;

  const userType = parseInt(localStorage.getItem('userType') || localStorage.getItem('user_type') || '4', 10);

  const filteredConversations = conversations.filter((c) => {
    if (c.type === 'broadcast' && userType !== 1) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      (c.display_title || c.title || '').toLowerCase().includes(q) ||
      (c.other_user?.username || '').toLowerCase().includes(q)
    );
  });

  const filteredUsers = users.filter((u) => {
    if (!search.trim()) return false;
    const q = search.toLowerCase();
    return (
      (u.name || '').toLowerCase().includes(q) ||
      (u.username || '').toLowerCase().includes(q) ||
      (u.department || '').toLowerCase().includes(q)
    );
  });

  const toggleSelectConv = (convId) => {
    const key = `conv_${convId}`;
    if (selectedItems.some((it) => it.key === key)) {
      setSelectedItems(selectedItems.filter((it) => it.key !== key));
    } else {
      setSelectedItems([...selectedItems, { key, type: 'conv', id: convId }]);
    }
  };

  const toggleSelectUser = (userId) => {
    const key = `user_${userId}`;
    if (selectedItems.some((it) => it.key === key)) {
      setSelectedItems(selectedItems.filter((it) => it.key !== key));
    } else {
      setSelectedItems([...selectedItems, { key, type: 'user', id: userId }]);
    }
  };

  const handleSendForward = async () => {
    if (selectedItems.length === 0) return;
    setForwarding(true);
    try {
      await onForward(message, selectedItems);
      onClose();
    } finally {
      setForwarding(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150 select-none">
      <div className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden animate-in zoom-in-95 duration-150 flex flex-col max-h-[85vh]">
        {/* Header */}
        <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2 text-indigo-500 font-bold text-sm">
            <div className="w-8 h-8 rounded-xl bg-indigo-500/10 flex items-center justify-center">
              <Forward className="w-4 h-4" />
            </div>
            <span>Forward Message</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Message snippet */}
        <div className="px-4 py-2 bg-slate-50 dark:bg-slate-800/50 border-b border-slate-100 dark:border-slate-800 shrink-0">
          <p className="text-xs text-slate-600 dark:text-slate-300 truncate italic">
            "{message.message || (message.attachment_url ? 'Attachment' : 'Message')}"
          </p>
        </div>

        {/* Search */}
        <div className="p-3 border-b border-slate-100 dark:border-slate-800 shrink-0">
          <div className="relative">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search chats or colleagues..."
              className="w-full pl-8 pr-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-indigo-500 select-text"
            />
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-3" />
          </div>
        </div>

        {/* List */}
        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {/* Active Conversations */}
          {filteredConversations.length > 0 && (
            <div className="mb-2">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider px-2 block mb-1">
                Recent Chats
              </span>
              {filteredConversations.map((conv) => {
                const isSelected = selectedItems.some((it) => it.key === `conv_${conv.id}`);
                const isGroup = conv.type === 'group';
                const isBroadcast = conv.type === 'broadcast';

                return (
                  <div
                    key={conv.id}
                    onClick={() => toggleSelectConv(conv.id)}
                    className={`p-2.5 rounded-2xl flex items-center justify-between gap-3 cursor-pointer transition ${
                      isSelected
                        ? 'bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800/80'
                        : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className={`w-9 h-9 rounded-xl flex items-center justify-center font-bold text-xs text-white shrink-0 ${
                          isBroadcast
                            ? 'bg-gradient-to-tr from-amber-500 to-rose-500'
                            : isGroup
                            ? 'bg-gradient-to-tr from-indigo-500 to-purple-600'
                            : 'bg-gradient-to-tr from-blue-500 to-cyan-500'
                        }`}
                      >
                        {isBroadcast ? (
                          <Radio className="w-4 h-4" />
                        ) : isGroup ? (
                          <Users className="w-4 h-4" />
                        ) : (
                          getInitials(conv.display_title || conv.title)
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-800 dark:text-slate-200 truncate">
                          {conv.display_title || conv.title}
                        </p>
                        <span className="text-[10px] text-slate-400 capitalize">{conv.type}</span>
                      </div>
                    </div>

                    <div
                      className={`w-5 h-5 rounded-lg flex items-center justify-center border transition ${
                        isSelected
                          ? 'bg-indigo-600 border-indigo-600 text-white'
                          : 'border-slate-300 dark:border-slate-600'
                      }`}
                    >
                      {isSelected && <Check className="w-3.5 h-3.5" />}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Directory Users Search Matches */}
          {filteredUsers.length > 0 && (
            <div>
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider px-2 block mb-1">
                Colleagues
              </span>
              {filteredUsers.map((u) => {
                const isSelected = selectedItems.some((it) => it.key === `user_${u.id}`);
                return (
                  <div
                    key={u.id}
                    onClick={() => toggleSelectUser(u.id)}
                    className={`p-2.5 rounded-2xl flex items-center justify-between gap-3 cursor-pointer transition ${
                      isSelected
                        ? 'bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800/80'
                        : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-blue-500 to-cyan-500 flex items-center justify-center font-bold text-xs text-white shrink-0">
                        {getInitials(u.name || u.username)}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-800 dark:text-slate-200 truncate">
                          {u.name || u.username}
                        </p>
                        <span className="text-[10px] text-slate-400 truncate block">
                          @{u.username} • {u.department || 'Staff'}
                        </span>
                      </div>
                    </div>

                    <div
                      className={`w-5 h-5 rounded-lg flex items-center justify-center border transition ${
                        isSelected
                          ? 'bg-indigo-600 border-indigo-600 text-white'
                          : 'border-slate-300 dark:border-slate-600'
                      }`}
                    >
                      {isSelected && <Check className="w-3.5 h-3.5" />}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {filteredConversations.length === 0 && filteredUsers.length === 0 && (
            <div className="p-8 text-center text-slate-400 text-xs">
              No conversations or colleagues found.
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between shrink-0">
          <span className="text-xs text-slate-500">
            {selectedItems.length} selected
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-2 rounded-xl text-xs font-medium text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSendForward}
              disabled={selectedItems.length === 0 || forwarding}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-semibold text-xs flex items-center gap-1.5 shadow-md shadow-indigo-500/20 transition cursor-pointer"
            >
              {forwarding ? (
                <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              ) : (
                <>
                  <Send className="w-3.5 h-3.5" /> Forward
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
