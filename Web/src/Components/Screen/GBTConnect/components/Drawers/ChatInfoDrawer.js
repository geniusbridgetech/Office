import React, { useState } from 'react';
import {
  X,
  Users,
  Search,
  UserPlus,
  UserMinus,
  FileText,
  Download
} from 'lucide-react';
import { getRoleBadge, getInitials, formatMessageTime } from '../../utils/chatHelpers';

export default function ChatInfoDrawer({
  isOpen,
  onClose,
  activeConversation,
  currentUserId,
  canManageActiveGroup,
  onOpenAddMemberModal,
  onRemoveMember,
  onOpenMemberProfile,
  onImageClick,
  sharedMediaFiles = []
}) {
  const [activeDrawerTab, setActiveDrawerTab] = useState('members'); // 'members' | 'media'
  const [memberSearch, setMemberSearch] = useState('');

  if (!isOpen || !activeConversation) return null;

  const isGroup = activeConversation.type === 'group';
  const isBroadcast = activeConversation.type === 'broadcast';

  const participants = activeConversation.participants || [];
  const filteredParticipants = participants.filter((p) => {
    if (!memberSearch.trim()) return true;
    const q = memberSearch.toLowerCase();
    return (
      (p.name || '').toLowerCase().includes(q) ||
      (p.username || '').toLowerCase().includes(q) ||
      (p.department || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="w-80 border-l border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col h-full shrink-0 shadow-lg z-20 animate-in slide-in-from-right-4 duration-200 select-none">
      {/* Drawer Header */}
      <div className="p-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
        <h3 className="text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
          <Users className="w-4 h-4 text-blue-500" />
          <span>{isGroup ? 'Group Information' : isBroadcast ? 'Broadcast Details' : 'Contact Information'}</span>
        </h3>
        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Profile Overview */}
      <div className="p-4 flex flex-col items-center text-center border-b border-slate-200/80 dark:border-slate-800/80 bg-slate-50/50 dark:bg-slate-900/50">
        <div className="w-16 h-16 rounded-3xl bg-gradient-to-tr from-blue-600 to-indigo-600 flex items-center justify-center text-white text-xl font-bold mb-2.5 shadow-md">
          {getInitials(activeConversation.display_title || activeConversation.title)}
        </div>
        <h4 className="font-bold text-sm text-slate-900 dark:text-white">
          {activeConversation.display_title || activeConversation.title}
        </h4>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          {isGroup
            ? `${participants.length} Participants`
            : isBroadcast
            ? 'All Company Employees'
            : activeConversation.other_user?.department || 'Direct Contact'}
        </p>
        {activeConversation.description && (
          <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 px-2 italic bg-white dark:bg-slate-800 p-2 rounded-xl border border-slate-200/60 dark:border-slate-700/60 w-full text-left">
            {activeConversation.description}
          </p>
        )}
      </div>

      {/* Tabs: Members & Media */}
      <div className="flex items-center border-b border-slate-200 dark:border-slate-800 text-xs font-semibold">
        {isGroup && (
          <button
            type="button"
            onClick={() => setActiveDrawerTab('members')}
            className={`flex-1 py-2.5 text-center border-b-2 transition cursor-pointer ${
              activeDrawerTab === 'members'
                ? 'border-blue-600 text-blue-600 dark:text-blue-400'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            Members ({participants.length})
          </button>
        )}
        <button
          type="button"
          onClick={() => setActiveDrawerTab('media')}
          className={`flex-1 py-2.5 text-center border-b-2 transition cursor-pointer ${
            activeDrawerTab === 'media' || !isGroup
              ? 'border-blue-600 text-blue-600 dark:text-blue-400'
              : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
          }`}
        >
          Shared Media ({sharedMediaFiles.length})
        </button>
      </div>

      {/* Drawer Body */}
      <div className="flex-1 overflow-y-auto p-3 space-y-3">
        {/* Members List View (Group Only) */}
        {isGroup && activeDrawerTab === 'members' && (
          <div className="space-y-2">
            {/* Add Member Button if admin */}
            {canManageActiveGroup && (
              <button
                type="button"
                onClick={onOpenAddMemberModal}
                className="w-full py-2 px-3 rounded-xl bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/40 dark:hover:bg-blue-900/50 text-blue-600 dark:text-blue-400 font-semibold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer border border-blue-200/80 dark:border-blue-800/80"
              >
                <UserPlus className="w-4 h-4" /> Add Participants
              </button>
            )}

            {/* Member Search */}
            <div className="relative">
              <input
                type="text"
                value={memberSearch}
                onChange={(e) => setMemberSearch(e.target.value)}
                placeholder="Filter members..."
                className="w-full pl-7 pr-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-blue-500 select-text"
              />
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2 top-2" />
            </div>

            {/* List */}
            <div className="space-y-1 pt-1">
              {filteredParticipants.map((member) => {
                const isMemberSelf = member.user_id === currentUserId;
                return (
                  <div
                    key={member.user_id}
                    className="p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800/80 flex items-center justify-between gap-2 group transition"
                  >
                    <div
                      onClick={() => onOpenMemberProfile(member)}
                      className="flex items-center gap-2 min-w-0 cursor-pointer flex-1"
                    >
                      <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-indigo-500 to-purple-600 flex items-center justify-center text-white text-xs font-bold shrink-0">
                        {getInitials(member.name || member.username)}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-slate-800 dark:text-slate-200 truncate flex items-center gap-1">
                          <span>{member.name || member.username}</span>
                          {isMemberSelf && <span className="text-[10px] text-blue-500">(You)</span>}
                        </p>
                        <span className="text-[10px] text-slate-400 truncate block">
                          {member.department || 'Staff'}
                        </span>
                      </div>
                    </div>

                    {/* Remove Member Button (if authorized & not self) */}
                    {canManageActiveGroup && !isMemberSelf && (
                      <button
                        type="button"
                        onClick={() => onRemoveMember(member.user_id)}
                        title="Remove from group"
                        className="p-1 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 opacity-0 group-hover:opacity-100 transition cursor-pointer"
                      >
                        <UserMinus className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Media List View */}
        {(activeDrawerTab === 'media' || !isGroup) && (
          <div className="space-y-2">
            {sharedMediaFiles.length === 0 ? (
              <div className="p-6 text-center text-slate-400 text-xs">
                No shared files or photos in this chat.
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-1.5">
                {sharedMediaFiles.map((m) => {
                  const isImg =
                    m.attachment_type?.startsWith('image/') ||
                    m.attachment_url?.match(/\.(jpeg|jpg|gif|png|webp|svg|bmp)($|\?)/i) ||
                    m.attachment_url?.startsWith('data:image/');
                  return isImg ? (
                    <div
                      key={m.id}
                      onClick={() => onImageClick(m.attachment_url)}
                      className="aspect-square rounded-xl overflow-hidden bg-slate-100 dark:bg-slate-800 cursor-pointer relative group border border-slate-200/60 dark:border-slate-700/60"
                    >
                      <img
                        src={m.attachment_url}
                        alt="attachment"
                        className="w-full h-full object-cover group-hover:scale-105 transition"
                      />
                    </div>
                  ) : (
                    <a
                      key={m.id}
                      href={m.attachment_url}
                      download
                      target="_blank"
                      rel="noopener noreferrer"
                      className="col-span-3 p-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 flex items-center justify-between text-xs transition"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <FileText className="w-4 h-4 text-blue-500 shrink-0" />
                        <span className="truncate font-semibold text-slate-700 dark:text-slate-200">
                          {m.attachment_name || 'Document'}
                        </span>
                      </div>
                      <Download className="w-3.5 h-3.5 text-slate-400" />
                    </a>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
