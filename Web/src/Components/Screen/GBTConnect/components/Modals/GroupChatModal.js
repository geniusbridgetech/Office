import React, { useState } from 'react';
import { Users, X, Search, Check } from 'lucide-react';
import { getRoleBadge, getInitials } from '../../utils/chatHelpers';

export default function GroupChatModal({
  isOpen,
  onClose,
  users = [],
  onCreateGroup
}) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [search, setSearch] = useState('');
  const [selectedUserIds, setSelectedUserIds] = useState([]);
  const [loading, setLoading] = useState(false);

  if (!isOpen) return null;

  const filteredUsers = users.filter((u) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      (u.name || '').toLowerCase().includes(q) ||
      (u.username || '').toLowerCase().includes(q) ||
      (u.department || '').toLowerCase().includes(q)
    );
  });

  const toggleUser = (id) => {
    if (selectedUserIds.includes(id)) {
      setSelectedUserIds(selectedUserIds.filter((uid) => uid !== id));
    } else {
      setSelectedUserIds([...selectedUserIds, id]);
    }
  };

  const handleCreate = async () => {
    if (!title.trim() || selectedUserIds.length === 0) return;
    setLoading(true);
    try {
      await onCreateGroup({
        title: title.trim(),
        description: description.trim(),
        participant_ids: selectedUserIds
      });
      setTitle('');
      setDescription('');
      setSelectedUserIds([]);
      onClose();
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150 select-none">
      <div className="w-full max-w-lg rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden animate-in zoom-in-95 duration-150 flex flex-col max-h-[88vh]">
        {/* Header */}
        <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2 text-indigo-600 dark:text-indigo-400 font-bold text-sm">
            <div className="w-8 h-8 rounded-xl bg-indigo-500/10 flex items-center justify-center">
              <Users className="w-4 h-4" />
            </div>
            <span>Create Group Chat</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Inputs */}
        <div className="p-4 space-y-3 border-b border-slate-100 dark:border-slate-800 shrink-0">
          <div>
            <label className="text-[11px] font-semibold text-slate-500 block mb-1">
              Group Title *
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Sales Team Alpha, Project Mercury"
              className="w-full px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-indigo-500 select-text"
            />
          </div>

          <div>
            <label className="text-[11px] font-semibold text-slate-500 block mb-1">
              Description (Optional)
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Purpose of this group..."
              className="w-full px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-indigo-500 select-text"
            />
          </div>
        </div>

        {/* Participant Selection */}
        <div className="p-3 border-b border-slate-100 dark:border-slate-800 shrink-0 flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
            Select Participants ({selectedUserIds.length})
          </span>
          <div className="relative w-48">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter..."
              className="w-full pl-7 pr-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-[11px] text-slate-800 dark:text-slate-200 focus:outline-none select-text"
            />
            <Search className="w-3 h-3 text-slate-400 absolute left-2 top-2" />
          </div>
        </div>

        {/* Users List */}
        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {filteredUsers.map((u) => {
            const isSelected = selectedUserIds.includes(u.id);
            const role = getRoleBadge(u.user_type || u.type || 4);

            return (
              <div
                key={u.id}
                onClick={() => toggleUser(u.id)}
                className={`p-2.5 rounded-2xl flex items-center justify-between gap-3 cursor-pointer transition ${
                  isSelected
                    ? 'bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800/80'
                    : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-indigo-500 to-purple-600 flex items-center justify-center font-bold text-xs text-white shrink-0">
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

                <div className="flex items-center gap-2">
                  <span className={`text-[9px] px-1.5 py-0.2 rounded-full border ${role.color}`}>
                    {role.label}
                  </span>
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
              </div>
            );
          })}
        </div>

        {/* Footer */}
        <div className="p-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-2 rounded-xl text-xs font-medium text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleCreate}
            disabled={!title.trim() || selectedUserIds.length === 0 || loading}
            className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-semibold text-xs flex items-center gap-1.5 shadow-md shadow-indigo-500/20 transition cursor-pointer"
          >
            {loading ? (
              <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
            ) : (
              'Create Group'
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
