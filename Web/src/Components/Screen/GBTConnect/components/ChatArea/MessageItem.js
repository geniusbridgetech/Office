import React, { useState, useRef } from 'react';
import {
  Check,
  CheckCheck,
  FileText,
  Download,
  MoreVertical,
  Pin,
  Star,
  Globe,
  Reply,
  Sparkles,
  ShieldAlert,
  Trash2,
  Music
} from 'lucide-react';
import { formatMessageTime, getRoleBadge, getInitials } from '../../utils/chatHelpers';

export default function MessageItem({
  message,
  currentUserId,
  currentUserType,
  isGroup,
  isPinned,
  isStarred,
  translatedText,
  onContextMenu,
  onImageClick,
  onReaction,
  onJumpToQuotedMessage
}) {
  const isOwn = String(message.sender_id) === String(currentUserId);
  const isDeleted = message.is_deleted === 1 || message.is_deleted === true;
  const isAdmin = Number(currentUserType) === 1;
  const isSystem = message.is_system === 1;
  const [showOriginal, setShowOriginal] = useState(false);

  const longPressTimerRef = useRef(null);
  const isLongPressRef = useRef(false);
  const bubbleRef = useRef(null);
  const clickPosRef = useRef({ x: 0, y: 0, rect: null });

  const getBubbleDetails = () => {
    const rect = bubbleRef.current?.getBoundingClientRect();
    return rect
      ? {
          top: rect.top,
          bottom: rect.bottom,
          left: rect.left,
          right: rect.right,
          width: rect.width,
          height: rect.height,
          isOwn
        }
      : null;
  };

  // Long-press detection for touch / mouse
  const handleTouchStart = (e) => {
    isLongPressRef.current = false;
    const touch = e.touches ? e.touches[0] : e;
    clickPosRef.current = {
      x: touch.clientX,
      y: touch.clientY,
      rect: getBubbleDetails()
    };

    longPressTimerRef.current = setTimeout(() => {
      isLongPressRef.current = true;
      onContextMenu(clickPosRef.current, message);
    }, 450);
  };

  const handleTouchEnd = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
    }
  };

  const handleMouseDown = (e) => {
    if (e.button !== 0) return; // only left click
    isLongPressRef.current = false;
    clickPosRef.current = {
      x: e.clientX,
      y: e.clientY,
      rect: getBubbleDetails()
    };

    longPressTimerRef.current = setTimeout(() => {
      isLongPressRef.current = true;
      onContextMenu(clickPosRef.current, message);
    }, 450);
  };

  const handleMouseUp = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
    }
  };

  const handleRightClick = (e) => {
    e.preventDefault();
    e.stopPropagation();
    onContextMenu(
      {
        x: e.clientX,
        y: e.clientY,
        rect: getBubbleDetails()
      },
      message
    );
  };

  // Render System Announcement
  if (isSystem) {
    return (
      <div className="flex justify-center my-3">
        <div className="px-3.5 py-1.5 rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700/80 text-[11px] text-slate-600 dark:text-slate-400 max-w-md text-center shadow-xs flex items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5 text-blue-500 shrink-0" />
          <span>{message.message}</span>
        </div>
      </div>
    );
  }

  // Parse URLs in text
  const renderMessageContent = (text) => {
    if (!text) return null;
    const urlRegex = /(https?:\/\/[^\s]+)/g;
    const parts = text.split(urlRegex);

    return parts.map((part, i) => {
      if (part.match(urlRegex)) {
        return (
          <a
            key={i}
            href={part}
            target="_blank"
            rel="noopener noreferrer"
            className="underline text-blue-200 hover:text-white dark:text-blue-400 break-all"
            onClick={(e) => e.stopPropagation()}
          >
            {part}
          </a>
        );
      }
      return part;
    });
  };

  const displayText = translatedText && !showOriginal ? translatedText : message.message;

  return (
    <div
      id={`msg-${message.id}`}
      onContextMenu={handleRightClick}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      onMouseDown={handleMouseDown}
      onMouseUp={handleMouseUp}
      onMouseEnter={() => setMenuHover(true)}
      onMouseLeave={() => setMenuHover(false)}
      className={`group relative flex gap-2.5 my-1.5 px-3 select-text transition-all ${
        isOwn ? 'justify-end' : 'justify-start'
      }`}
    >
      {/* Incoming Avatar (for groups) */}
      {!isOwn && isGroup && (
        <div className="w-7 h-7 rounded-full bg-gradient-to-tr from-indigo-500 to-purple-600 flex items-center justify-center text-white text-[11px] font-bold shrink-0 self-end mb-1 shadow-sm">
          {getInitials(message.sender_name)}
        </div>
      )}

      {/* Bubble Container */}
      <div className={`relative max-w-[78%] md:max-w-[65%] flex flex-col ${isOwn ? 'items-end' : 'items-start'}`}>
        {/* Pinned & Starred Badges on top of bubble */}
        {(isPinned || isStarred) && (
          <div className="flex items-center gap-1 mb-0.5 px-1">
            {isPinned && (
              <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-amber-600 dark:text-amber-400 bg-amber-500/10 px-1.5 py-0.5 rounded-md border border-amber-500/20">
                <Pin className="w-2.5 h-2.5" /> Pinned
              </span>
            )}
            {isStarred && (
              <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-amber-500 bg-amber-500/10 px-1.5 py-0.5 rounded-md border border-amber-500/20">
                <Star className="w-2.5 h-2.5 fill-amber-400" /> Starred
              </span>
            )}
          </div>
        )}

        {/* Sender Name & Role (Group Only) */}
        {!isOwn && isGroup && (
          <div className="flex items-center gap-1.5 mb-1 px-1">
            <span className="text-[11px] font-bold text-slate-800 dark:text-slate-200">
              {message.sender_name || 'User'}
            </span>
            {message.sender_type && (
              <span
                className={`text-[9px] px-1.5 py-0.2 rounded-full border font-semibold ${
                  getRoleBadge(message.sender_type).color
                }`}
              >
                {getRoleBadge(message.sender_type).label}
              </span>
            )}
          </div>
        )}

        {/* Main Message Card */}
        <div
          ref={bubbleRef}
          className={`relative rounded-2xl px-3.5 py-2.5 shadow-sm transition-all ${
            isDeleted
              ? isAdmin
                ? isOwn
                  ? 'bg-gradient-to-r from-blue-700/90 to-indigo-700/90 text-white border-2 border-dashed border-rose-400/70 rounded-br-xs'
                  : 'bg-rose-50/50 dark:bg-rose-950/20 text-slate-800 dark:text-slate-100 border-2 border-dashed border-rose-400/60 rounded-bl-xs'
                : 'bg-slate-100 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/80 text-slate-400 italic text-xs'
              : isOwn
              ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white rounded-br-xs'
              : 'bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 border border-slate-200/70 dark:border-slate-700/70 rounded-bl-xs'
          }`}
        >
          {/* Quoted Message Preview if replying */}
          {message.reply_to_text && (!isDeleted || isAdmin) && (
            <div
              onClick={(e) => {
                e.stopPropagation();
                if (onJumpToQuotedMessage && message.reply_to_id) {
                  onJumpToQuotedMessage(message.reply_to_id);
                }
              }}
              className={`mb-2 p-2 rounded-xl border-l-3 text-xs cursor-pointer transition ${
                isOwn
                  ? 'bg-white/15 border-white text-white/90 hover:bg-white/20'
                  : 'bg-slate-100 dark:bg-slate-700/50 border-blue-500 text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-700'
              }`}
            >
              <div className="flex items-center gap-1 font-semibold text-[11px] opacity-90 mb-0.5">
                <Reply className="w-3 h-3" />
                <span>{message.reply_to_sender || 'Replying to message'}</span>
              </div>
              <p className="truncate text-[11px] opacity-80">{message.reply_to_text}</p>
            </div>
          )}

          {/* Deleted State for Non-Admin */}
          {isDeleted && !isAdmin ? (
            <div className="flex items-center gap-1.5 py-0.5 text-slate-400 dark:text-slate-500 italic text-xs">
              <Trash2 className="w-3.5 h-3.5 opacity-75 shrink-0" />
              <span>This message was deleted</span>
            </div>
          ) : (
            <>
              {/* Admin Deleted Message Notice Banner */}
              {isDeleted && isAdmin && (
                <div className="flex items-center gap-1.5 mb-2 px-2 py-1 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-600 dark:text-rose-400 text-[10px] font-bold shadow-xs">
                  <ShieldAlert className="w-3.5 h-3.5 shrink-0 text-rose-500" />
                  <span>Deleted Message (Admin View)</span>
                  {message.deleted_by && (
                    <span className="font-normal opacity-85">• deleted by {message.deleted_by}</span>
                  )}
                </div>
              )}

              {/* Attachment Previews */}
              {message.attachment_url && (() => {
                const isImageAttachment =
                  message.attachment_type?.startsWith('image/') ||
                  message.attachment_url?.match(/\.(jpeg|jpg|gif|png|webp|svg|bmp)($|\?)/i) ||
                  message.attachment_url?.startsWith('data:image/');

                const isVideoAttachment =
                  message.attachment_type?.startsWith('video/') ||
                  message.attachment_url?.match(/\.(mp4|webm|mov|mkv|avi|m4v)($|\?)/i) ||
                  message.attachment_url?.startsWith('data:video/');

                const isAudioAttachment =
                  message.attachment_type?.startsWith('audio/') ||
                  message.attachment_url?.match(/\.(mp3|wav|ogg|m4a|aac|flac)($|\?)/i) ||
                  message.attachment_url?.startsWith('data:audio/');

                return (
                  <div className="mb-2">
                    {isImageAttachment ? (
                      <div
                        onClick={(e) => {
                          e.stopPropagation();
                          onImageClick(message.attachment_url);
                        }}
                        className="rounded-xl overflow-hidden cursor-pointer max-w-xs max-h-60 bg-black/10 relative group/img"
                      >
                        <img
                          src={message.attachment_url}
                          alt={message.attachment_name || 'attachment'}
                          className="object-cover w-full h-full rounded-xl transition duration-200 group-hover/img:scale-102"
                        />
                      </div>
                    ) : isVideoAttachment ? (
                      <div
                        className="rounded-xl overflow-hidden max-w-xs max-h-64 bg-black/80 relative"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <video
                          src={message.attachment_url}
                          controls
                          playsInline
                          preload="metadata"
                          className="w-full h-full rounded-xl object-contain max-h-60"
                        />
                      </div>
                    ) : isAudioAttachment ? (
                      <div
                        className={`p-2.5 rounded-xl border max-w-xs ${
                          isOwn
                            ? 'bg-white/10 border-white/20 text-white'
                            : 'bg-slate-50 dark:bg-slate-700/60 border-slate-200 dark:border-slate-600 text-slate-800 dark:text-slate-200'
                        }`}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="flex items-center gap-2 mb-1.5 text-[11px] font-semibold opacity-90">
                          <Music className="w-3.5 h-3.5 text-emerald-500" />
                          <span className="truncate">{message.attachment_name || 'Audio Clip'}</span>
                        </div>
                        <audio src={message.attachment_url} controls className="w-full h-8" />
                      </div>
                    ) : (
                      <a
                        href={message.attachment_url}
                        download={message.attachment_name || 'download'}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className={`flex items-center gap-2.5 p-2.5 rounded-xl border transition ${
                          isOwn
                            ? 'bg-white/10 border-white/20 hover:bg-white/20 text-white'
                            : 'bg-slate-50 dark:bg-slate-700/60 border-slate-200 dark:border-slate-600 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200'
                        }`}
                      >
                        <div className="w-8 h-8 rounded-lg bg-blue-500/20 text-blue-400 flex items-center justify-center shrink-0">
                          <FileText className="w-4 h-4" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-semibold truncate">{message.attachment_name || 'Document'}</p>
                          <span className="text-[10px] opacity-75">{message.attachment_size || 'Download file'}</span>
                        </div>
                        <Download className="w-4 h-4 opacity-80" />
                      </a>
                    )}
                  </div>
                );
              })()}

              {/* Text Message Content */}
              {message.message && (
                <div className="text-xs md:text-[13px] leading-relaxed break-words whitespace-pre-wrap">
                  {renderMessageContent(displayText)}
                </div>
              )}

              {/* Translation bar if translated */}
              {translatedText && (
                <div className="mt-1.5 pt-1 border-t border-white/20 dark:border-slate-700 flex items-center justify-between text-[10px] opacity-85">
                  <span className="flex items-center gap-1">
                    <Globe className="w-2.5 h-2.5" /> Translated
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setShowOriginal(!showOriginal);
                    }}
                    className="underline hover:opacity-100 cursor-pointer"
                  >
                    {showOriginal ? 'Show translation' : 'Show original'}
                  </button>
                </div>
              )}
            </>
          )}

          {/* Footer: Time, Edited status & Status Checks */}
          <div
            className={`flex items-center justify-end gap-1.5 mt-1 text-[10px] select-none ${
              isOwn ? 'text-blue-100' : 'text-slate-400 dark:text-slate-400'
            }`}
          >
            {isDeleted && <span className="text-[9px] font-semibold text-rose-500 dark:text-rose-400">(deleted)</span>}
            {message.is_edited === 1 && !isDeleted && <span className="text-[9px] italic opacity-85">(edited)</span>}
            <span>{formatMessageTime(message.created_at || message.timestamp)}</span>
            {isOwn && (!isDeleted || isAdmin) && (
              <span>
                {message.status === 'read' ? (
                  <CheckCheck className="w-3.5 h-3.5 text-blue-200" />
                ) : message.status === 'delivered' ? (
                  <CheckCheck className="w-3.5 h-3.5 opacity-80" />
                ) : (
                  <Check className="w-3.5 h-3.5 opacity-80" />
                )}
              </span>
            )}
          </div>
        </div>

        {/* Emoji Reactions display */}
        {message.reactions && Object.keys(message.reactions).length > 0 && (
          <div className="flex flex-wrap gap-1 mt-1 px-1">
            {Object.entries(message.reactions).map(([emoji, count]) => (
              <button
                key={emoji}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onReaction(message, emoji);
                }}
                className="px-1.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] hover:scale-110 transition flex items-center gap-1 shadow-xs cursor-pointer"
              >
                <span>{emoji}</span>
                <span className="text-[10px] font-bold text-slate-600 dark:text-slate-300">{count}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Floating 3-Dot Context Trigger on Hover */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onContextMenu(
            {
              x: e.clientX,
              y: e.clientY,
              rect: getBubbleDetails()
            },
            message
          );
        }}
        className={`self-center p-1 rounded-full hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition opacity-0 group-hover:opacity-100 cursor-pointer ${
          isOwn ? 'order-first' : 'order-last'
        }`}
        title="Message options (Right click or Long press)"
      >
        <MoreVertical className="w-4 h-4" />
      </button>
    </div>
  );
}
