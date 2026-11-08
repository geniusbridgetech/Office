import React, { useRef, useEffect } from 'react';
import {
  Send,
  Paperclip,
  Smile,
  X,
  Reply,
  Edit2,
  Check,
  Megaphone
} from 'lucide-react';

const COMMON_EMOJIS = [
  '😀', '😂', '😍', '🔥', '👍', '🎉', '🙌', '🚀', '💯', '✨',
  '❤️', '👏', '🤝', '💼', '📊', '✅', '⚠️', '👀', '💡', '📌'
];

export default function MessageInput({
  inputText,
  setInputText,
  sendingMessage,
  onSendMessage,
  onTyping,
  // Reply state
  replyingTo,
  onCancelReply,
  // Edit state
  editingMessage,
  onCancelEdit,
  onSaveEdit,
  // Attachment state
  selectedAttachment,
  setSelectedAttachment,
  attachmentPreview,
  setAttachmentPreview,
  // Broadcast options
  isBroadcast,
  broadcastPriority,
  setBroadcastPriority,
  // Emoji Picker
  showEmojiPicker,
  setShowEmojiPicker,
  inputPlaceholder = 'Type a message...'
}) {
  const inputRef = useRef(null);
  const fileInputRef = useRef(null);

  // Focus input on reply/edit
  useEffect(() => {
    if (replyingTo || editingMessage) {
      inputRef.current?.focus();
    }
  }, [replyingTo, editingMessage]);

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (editingMessage) {
        onSaveEdit();
      } else {
        onSendMessage();
      }
    }
  };

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setSelectedAttachment(file);
    if (file.type.startsWith('image/')) {
      const reader = new FileReader();
      reader.onload = (ev) => setAttachmentPreview({ type: 'image', url: ev.target?.result });
      reader.readAsDataURL(file);
    } else if (file.type.startsWith('video/')) {
      const reader = new FileReader();
      reader.onload = (ev) => setAttachmentPreview({ type: 'video', url: ev.target?.result });
      reader.readAsDataURL(file);
    } else if (file.type.startsWith('audio/')) {
      setAttachmentPreview({ type: 'audio', url: null });
    } else {
      setAttachmentPreview({ type: 'doc', url: null });
    }
  };

  const handleClearAttachment = () => {
    setSelectedAttachment(null);
    setAttachmentPreview(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleEmojiClick = (emoji) => {
    setInputText((prev) => prev + emoji);
    inputRef.current?.focus();
  };

  return (
    <div className="border-t border-slate-200/80 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md p-3 relative select-none">
      {/* ─── Replying Banner ─── */}
      {replyingTo && (
        <div className="mb-2 px-3 py-2 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800/80 flex items-center justify-between text-xs animate-in slide-in-from-bottom-2 duration-150">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-6 h-6 rounded-lg bg-blue-500/20 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
              <Reply className="w-3.5 h-3.5" />
            </div>
            <div className="flex flex-col min-w-0">
              <span className="font-semibold text-blue-700 dark:text-blue-300 text-[11px] truncate">
                Replying to {replyingTo.sender_name || 'User'}
              </span>
              <p className="text-slate-600 dark:text-slate-300 truncate text-[11px]">
                {replyingTo.attachment_url ? '📎 Attachment' : replyingTo.message}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancelReply}
            className="p-1 rounded-lg hover:bg-blue-100 dark:hover:bg-blue-900/60 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* ─── Editing Banner ─── */}
      {editingMessage && (
        <div className="mb-2 px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/80 flex items-center justify-between text-xs animate-in slide-in-from-bottom-2 duration-150">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-6 h-6 rounded-lg bg-amber-500/20 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
              <Edit2 className="w-3.5 h-3.5" />
            </div>
            <div className="flex flex-col min-w-0">
              <span className="font-semibold text-amber-700 dark:text-amber-300 text-[11px]">
                Editing Message
              </span>
              <p className="text-slate-500 dark:text-slate-400 truncate text-[10px]">
                Press Enter to save or Esc to cancel
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onSaveEdit}
              className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-600 text-white font-medium text-[11px] flex items-center gap-1 shadow-sm transition cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" /> Save
            </button>
            <button
              type="button"
              onClick={onCancelEdit}
              className="p-1 rounded-lg hover:bg-amber-100 dark:hover:bg-amber-900/60 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* ─── Attachment Preview Strip ─── */}
      {selectedAttachment && (
        <div className="mb-2 p-2 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-between text-xs">
          <div className="flex items-center gap-2.5 min-w-0">
            {attachmentPreview?.type === 'image' && attachmentPreview?.url ? (
              <img
                src={attachmentPreview.url}
                alt="preview"
                className="w-10 h-10 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0"
              />
            ) : attachmentPreview?.type === 'video' ? (
              <div className="w-10 h-10 rounded-lg bg-purple-500/20 text-purple-600 dark:text-purple-400 flex items-center justify-center font-bold text-xs shrink-0">
                🎥
              </div>
            ) : attachmentPreview?.type === 'audio' ? (
              <div className="w-10 h-10 rounded-lg bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center font-bold text-xs shrink-0">
                🎵
              </div>
            ) : (
              <div className="w-10 h-10 rounded-lg bg-blue-500/20 text-blue-600 dark:text-blue-400 flex items-center justify-center font-bold text-xs shrink-0">
                📄
              </div>
            )}
            <div className="min-w-0">
              <p className="font-semibold truncate text-slate-800 dark:text-slate-200">
                {selectedAttachment.name}
              </p>
              <span className="text-[10px] text-slate-500">
                {(selectedAttachment.size / 1024).toFixed(1)} KB • {selectedAttachment.type || 'Document'}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClearAttachment}
            className="p-1 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-400 hover:text-rose-500 transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* ─── Broadcast Priority Selector ─── */}
      {isBroadcast && (
        <div className="mb-2 flex items-center gap-2 text-xs">
          <span className="text-slate-500 font-medium text-[11px] flex items-center gap-1">
            <Megaphone className="w-3.5 h-3.5 text-blue-500" /> Priority:
          </span>
          {['normal', 'important', 'urgent'].map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setBroadcastPriority(p)}
              className={`px-2.5 py-0.5 rounded-lg text-[11px] font-semibold capitalize border transition cursor-pointer ${
                broadcastPriority === p
                  ? p === 'urgent'
                    ? 'bg-rose-500/20 text-rose-600 border-rose-500/40'
                    : p === 'important'
                    ? 'bg-amber-500/20 text-amber-600 border-amber-500/40'
                    : 'bg-blue-500/20 text-blue-600 border-blue-500/40'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-500 border-transparent hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              {p}
            </button>
          ))}
        </div>
      )}

      {/* ─── Emoji Picker Popover ─── */}
      {showEmojiPicker && (
        <div className="absolute bottom-16 left-4 z-50 p-2.5 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-2xl w-64 animate-in fade-in zoom-in-95 duration-150">
          <div className="flex items-center justify-between pb-1.5 mb-1.5 border-b border-slate-100 dark:border-slate-700">
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Quick Emojis
            </span>
            <button
              type="button"
              onClick={() => setShowEmojiPicker(false)}
              className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-5 gap-1 text-xl">
            {COMMON_EMOJIS.map((em) => (
              <button
                key={em}
                type="button"
                onClick={() => handleEmojiClick(em)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 flex items-center justify-center transition hover:scale-120 cursor-pointer"
              >
                {em}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* ─── Main Input Bar ─── */}
      <div className="flex items-center gap-2">
        {/* Hidden File Input */}
        <input
          type="file"
          ref={fileInputRef}
          onChange={handleFileChange}
          className="hidden"
        />

        {/* Attachment Button */}
        {!editingMessage && (
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            title="Attach file or photo"
            className="p-2 rounded-xl text-slate-500 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
          >
            <Paperclip className="w-5 h-5" />
          </button>
        )}

        {/* Emoji Button */}
        <button
          type="button"
          onClick={() => setShowEmojiPicker(!showEmojiPicker)}
          title="Insert emoji"
          className="p-2 rounded-xl text-slate-500 hover:text-amber-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
        >
          <Smile className="w-5 h-5" />
        </button>

        {/* Text Area / Input */}
        <div className="flex-1 min-w-0 relative">
          <input
            ref={inputRef}
            type="text"
            value={inputText}
            onChange={(e) => {
              setInputText(e.target.value);
              if (onTyping) onTyping();
            }}
            onKeyDown={handleKeyDown}
            placeholder={
              editingMessage
                ? 'Edit message...'
                : replyingTo
                ? `Replying to ${replyingTo.sender_name}...`
                : inputPlaceholder
            }
            className="w-full px-4 py-2.5 rounded-xl bg-slate-100/90 dark:bg-slate-800/90 border border-slate-200/80 dark:border-slate-700/80 focus:outline-none focus:ring-2 focus:ring-blue-500/40 text-slate-800 dark:text-slate-100 text-xs md:text-sm placeholder:text-slate-400 select-text"
          />
        </div>

        {/* Send / Save Button */}
        {editingMessage ? (
          <button
            type="button"
            onClick={onSaveEdit}
            disabled={!inputText.trim()}
            className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-white font-semibold text-xs flex items-center gap-1.5 shadow-md shadow-amber-500/20 transition cursor-pointer"
          >
            <Check className="w-4 h-4" />
            <span className="hidden sm:inline">Save</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onSendMessage}
            disabled={(!inputText.trim() && !selectedAttachment) || sendingMessage}
            className="p-2.5 md:px-4 md:py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 disabled:opacity-50 text-white font-semibold text-xs flex items-center gap-1.5 shadow-md shadow-blue-500/20 transition cursor-pointer"
          >
            {sendingMessage ? (
              <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
            ) : (
              <>
                <Send className="w-4 h-4" />
                <span className="hidden sm:inline">Send</span>
              </>
            )}
          </button>
        )}
      </div>
    </div>
  );
}
