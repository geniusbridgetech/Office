import React, { useEffect, useRef } from 'react';
import {
  Reply,
  Copy,
  Forward,
  Edit2,
  Trash2,
  Info,
  Pin,
  PinOff,
  Star,
  StarOff,
  Globe
} from 'lucide-react';

const QUICK_REACTIONS = ['👍', '❤️', '🔥', '😂', '😮', '🙏'];

export default function MessageContextMenu({
  menuPosition,
  message,
  currentUserId,
  currentUserType,
  isPinned,
  isStarred,
  onClose,
  onReply,
  onCopy,
  onForward,
  onEdit,
  onDelete,
  onInfo,
  onTogglePin,
  onToggleStar,
  onTranslate,
  onReaction
}) {
  const menuRef = useRef(null);

  // Close when clicking outside
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        onClose();
      }
    };
    const handleScroll = () => onClose();
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };

    window.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('touchstart', handleClickOutside);
    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('touchstart', handleClickOutside);
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose]);

  if (!menuPosition || !message) return null;

  const isOwnMessage = String(message.sender_id) === String(currentUserId);
  const isAdmin = currentUserType === 1;
  const isDeleted = message.is_deleted === 1 || message.is_deleted === true;
  const canEdit = isOwnMessage && !isDeleted && !message.attachment_url;

  // Calculate smart positioning anchored to the clicked message bubble
  const menuWidth = 224;
  const menuHeight = 360;

  let x = 0;
  let y = 0;

  const rect = menuPosition?.rect;
  if (rect) {
    if (rect.isOwn) {
      // Own message on the right: open to the left of the bubble or aligned with right edge
      x = rect.left - menuWidth - 8;
      if (x < 320) { // if would overlap the sidebar, align with right side of the bubble
        x = rect.right - menuWidth;
      }
    } else {
      // Incoming message on the left: open to the right of the bubble or aligned with left edge
      x = rect.right + 8;
      if (x + menuWidth > window.innerWidth - 16) {
        x = rect.left;
      }
    }

    // Vertical alignment
    if (rect.top + menuHeight > window.innerHeight - 20) {
      y = Math.max(16, rect.bottom - menuHeight);
    } else {
      y = Math.max(16, rect.top);
    }
  } else {
    const rawX = typeof menuPosition?.x === 'number' && !isNaN(menuPosition.x) ? menuPosition.x : window.innerWidth / 2;
    const rawY = typeof menuPosition?.y === 'number' && !isNaN(menuPosition.y) ? menuPosition.y : window.innerHeight / 2;
    x = rawX > window.innerWidth / 2 ? rawX - menuWidth - 8 : rawX + 8;
    y = rawY + menuHeight > window.innerHeight - 20 ? window.innerHeight - menuHeight - 20 : rawY;
  }

  // Safety viewport clamp
  x = Math.min(Math.max(16, x), window.innerWidth - menuWidth - 16);
  y = Math.min(Math.max(16, y), window.innerHeight - menuHeight - 16);

  return (
    <div
      ref={menuRef}
      style={{ left: `${x}px`, top: `${y}px` }}
      className="fixed z-50 w-56 rounded-2xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200/80 dark:border-slate-800 shadow-2xl p-1.5 animate-in fade-in zoom-in-95 duration-150 text-slate-700 dark:text-slate-200 text-xs font-medium select-none"
    >
      {/* Quick Reaction Bar */}
      {(!isDeleted || isAdmin) && (
        <div className="flex items-center justify-between px-1.5 py-1 mb-1 border-b border-slate-100 dark:border-slate-800/80">
          {QUICK_REACTIONS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              onClick={() => {
                if (onReaction) onReaction(message, emoji);
                onClose();
              }}
              className="w-7 h-7 flex items-center justify-center rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition transform hover:scale-125 text-base cursor-pointer"
            >
              {emoji}
            </button>
          ))}
        </div>
      )}

      <div className="flex flex-col gap-0.5">
        {/* Reply */}
        {(!isDeleted || isAdmin) && (
          <button
            type="button"
            onClick={() => {
              onReply(message);
              onClose();
            }}
            className="flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-blue-50 dark:hover:bg-blue-950/40 hover:text-blue-600 dark:hover:text-blue-400 transition cursor-pointer"
          >
            <Reply className="w-4 h-4 text-blue-500" />
            <span>Reply</span>
          </button>
        )}

        {/* Copy */}
        {message.message && (!isDeleted || isAdmin) && (
          <button
            type="button"
            onClick={() => {
              onCopy(message.message);
              onClose();
            }}
            className="flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
          >
            <Copy className="w-4 h-4 text-slate-500" />
            <span>Copy Text</span>
          </button>
        )}

        {/* Forward */}
        {(!isDeleted || isAdmin) && (
          <button
            type="button"
            onClick={() => {
              onForward(message);
              onClose();
            }}
            className="flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
          >
            <Forward className="w-4 h-4 text-indigo-500" />
            <span>Forward</span>
          </button>
        )}

        {/* Edit Message (if sender) */}
        {canEdit && (
          <button
            type="button"
            onClick={() => {
              onEdit(message);
              onClose();
            }}
            className="flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-amber-50 dark:hover:bg-amber-950/40 hover:text-amber-600 dark:hover:text-amber-400 transition cursor-pointer"
          >
            <Edit2 className="w-4 h-4 text-amber-500" />
            <span>Edit Message</span>
          </button>
        )}

        {/* Pin / Unpin */}
        {(!isDeleted || isAdmin) && (
          <button
            type="button"
            onClick={() => {
              onTogglePin(message);
              onClose();
            }}
            className="flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
          >
            {isPinned ? (
              <>
                <PinOff className="w-4 h-4 text-amber-500" />
                <span>Unpin Message</span>
              </>
            ) : (
              <>
                <Pin className="w-4 h-4 text-slate-500" />
                <span>Pin Message</span>
              </>
            )}
          </button>
        )}

        {/* Star / Unstar */}
        {(!isDeleted || isAdmin) && (
          <button
            type="button"
            onClick={() => {
              onToggleStar(message);
              onClose();
            }}
            className="flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
          >
            {isStarred ? (
              <>
                <StarOff className="w-4 h-4 text-amber-400" />
                <span>Unstar Message</span>
              </>
            ) : (
              <>
                <Star className="w-4 h-4 text-amber-500" />
                <span>Star Message</span>
              </>
            )}
          </button>
        )}

        {/* Translate */}
        {message.message && (!isDeleted || isAdmin) && (
          <button
            type="button"
            onClick={() => {
              onTranslate(message);
              onClose();
            }}
            className="flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-purple-50 dark:hover:bg-purple-950/40 hover:text-purple-600 dark:hover:text-purple-400 transition cursor-pointer"
          >
            <Globe className="w-4 h-4 text-purple-500" />
            <span>Translate</span>
          </button>
        )}

        {/* Message Info */}
        <button
          type="button"
          onClick={() => {
            onInfo(message);
            onClose();
          }}
          className="flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
        >
          <Info className="w-4 h-4 text-slate-500" />
          <span>Message Info</span>
        </button>

        <div className="my-1 border-t border-slate-100 dark:border-slate-800" />

        {/* Delete */}
        <button
          type="button"
          onClick={() => {
            onDelete(message);
            onClose();
          }}
          className="flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-rose-50 dark:hover:bg-rose-950/40 text-rose-600 dark:text-rose-400 transition cursor-pointer"
        >
          <Trash2 className="w-4 h-4" />
          <span>Delete Message</span>
        </button>
      </div>
    </div>
  );
}
