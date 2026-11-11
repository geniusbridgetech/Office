import React, { useState, useRef, useEffect, useMemo } from 'react';
import { Smile, Paperclip, Send, Mic, X, Trash2, Pencil, Reply as ReplyIcon, FileText, Lock, Image as ImageIcon, Camera, MapPin, Radio, Film } from 'lucide-react';
import LocationDialog from './LocationDialog';
import { EMOJI_SET, ALLOWED_EXT, MAX_FILE_BYTES, IMAGE_EXT, previewText } from './format';

const fmtSecs = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/**
 * Message composer: text, emoji, attachments (button / paste / drop via `pendingFile`), voice notes,
 * reply and edit modes. Calls onSend({ text, file, voice }) and onSaveEdit(text).
 */
export default function Composer({
  disabled, disabledReason, replyTo, editing, onCancelReply, onCancelEdit, onSend, onSaveEdit, onTyping,
  pendingFile, setPendingFile, onError, currentUserId, onSendLocation,
}) {
  const [attachOpen, setAttachOpen] = useState(false);
  const [locationOpen, setLocationOpen] = useState(false);
  const mediaRef = useRef(null);
  const docRef = useRef(null);
  const camRef = useRef(null);
  const [text, setText] = useState('');
  const [showEmoji, setShowEmoji] = useState(false);
  const [recording, setRecording] = useState(null); // { recorder, chunks, started, secs }
  const [secs, setSecs] = useState(0);
  const inputRef = useRef(null);
  const fileRef = useRef(null);
  const timerRef = useRef(null);

  // Editing loads the message text; replying focuses the box
  useEffect(() => {
    if (editing) setText(editing.message || '');
    if (editing || replyTo) inputRef.current?.focus();
  }, [editing, replyTo]);

  // Auto-grow textarea up to ~6 lines
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
  }, [text]);

  useEffect(() => () => clearInterval(timerRef.current), []);

  const previewUrl = useMemo(() => (pendingFile && (IMAGE_EXT.test(pendingFile.name) || /\.(mp4|mov|m4v)$/i.test(pendingFile.name)) ? URL.createObjectURL(pendingFile) : null), [pendingFile]);
  const pendingIsVideo = pendingFile && /\.(mp4|mov|m4v)$/i.test(pendingFile.name);
  useEffect(() => () => { if (previewUrl) URL.revokeObjectURL(previewUrl); }, [previewUrl]);

  if (disabled) {
    return (
      <div className="shrink-0 px-4 py-3 bg-slate-100 dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
        <Lock size={14} aria-hidden="true" /> {disabledReason}
      </div>
    );
  }

  const pickFile = (file) => {
    if (!file) return;
    if (!ALLOWED_EXT.test(file.name)) return onError('This file type is not allowed');
    if (file.size > MAX_FILE_BYTES) return onError('File is larger than 20 MB');
    setPendingFile(file);
  };

  const submit = async () => {
    const t = text.trim();
    if (editing) {
      if (!t) return;
      await onSaveEdit(t);
      setText('');
      return;
    }
    if (!t && !pendingFile) return;
    const ok = await onSend({ text: t, file: pendingFile });
    if (ok !== false) {
      setText('');
      setPendingFile(null);
      setShowEmoji(false);
    }
  };

  const onKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit();
    } else if (e.key === 'Escape') {
      if (editing) { onCancelEdit(); setText(''); } else if (replyTo) onCancelReply();
    }
  };

  const onPaste = (e) => {
    const file = [...(e.clipboardData?.files || [])][0];
    if (file) { e.preventDefault(); pickFile(file); }
  };

  const startRecording = async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      return onError('Voice messages are not supported on this device');
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'].find((t) => MediaRecorder.isTypeSupported?.(t)) || '';
      const recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      const chunks = [];
      recorder.ondataavailable = (ev) => ev.data.size && chunks.push(ev.data);
      recorder.start();
      setSecs(0);
      timerRef.current = setInterval(() => setSecs((s) => s + 1), 1000);
      setRecording({ recorder, chunks, stream, mime: recorder.mimeType || mime || 'audio/webm' });
    } catch (err) {
      onError('Microphone permission is needed to record voice messages');
    }
  };

  const stopRecording = (send) => {
    const r = recording;
    if (!r) return;
    clearInterval(timerRef.current);
    r.recorder.onstop = async () => {
      r.stream.getTracks().forEach((t) => t.stop());
      if (!send || !r.chunks.length) return;
      const ext = r.mime.includes('mp4') ? 'm4a' : r.mime.includes('ogg') ? 'ogg' : 'webm';
      const file = new File(r.chunks, `voice-${Date.now()}.${ext}`, { type: r.mime.split(';')[0] });
      await onSend({ text: '', file, voice: true });
    };
    r.recorder.stop();
    setRecording(null);
  };

  const replyLabel = replyTo && (Number(replyTo.sender_id) === Number(currentUserId) ? 'You' : replyTo.sender_name);

  return (
    <div className="shrink-0 bg-slate-100 dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800">
      {(replyTo || editing) && (
        <div className="flex items-center gap-3 mx-3 mt-2 px-3 py-2 rounded-lg bg-white dark:bg-slate-800 border-l-4 border-brand-500">
          {editing ? <Pencil size={16} className="text-brand-600 shrink-0" aria-hidden="true" /> : <ReplyIcon size={16} className="text-brand-600 shrink-0" aria-hidden="true" />}
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-brand-700 dark:text-brand-300">{editing ? 'Edit message' : `Replying to ${replyLabel}`}</p>
            <p className="text-sm text-slate-600 dark:text-slate-300 truncate">{previewText(editing || replyTo)}</p>
          </div>
          <button type="button" onClick={() => { if (editing) { onCancelEdit(); setText(''); } else onCancelReply(); }}
            className="p-1 rounded-full text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer" aria-label="Cancel">
            <X size={16} />
          </button>
        </div>
      )}

      {pendingFile && !editing && (
        <div className="flex items-center gap-3 mx-3 mt-2 px-3 py-2 rounded-lg bg-white dark:bg-slate-800">
          {previewUrl && pendingIsVideo
            ? <video src={previewUrl} muted className="w-12 h-12 rounded object-cover bg-black" />
            : previewUrl
              ? <img src={previewUrl} alt="" className="w-12 h-12 rounded object-cover" />
              : <FileText size={28} className="text-slate-500" aria-hidden="true" />}
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-slate-800 dark:text-slate-100 truncate">{pendingFile.name}</p>
            <p className="text-xs text-slate-500">{Math.max(1, Math.round(pendingFile.size / 1024))} KB · add a caption below (optional)</p>
          </div>
          <button type="button" onClick={() => setPendingFile(null)} className="p-1 rounded-full text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer" aria-label="Remove attachment">
            <X size={16} />
          </button>
        </div>
      )}

      {locationOpen && (
        <LocationDialog mode={locationOpen} onClose={() => setLocationOpen(false)} onError={onError}
          onSend={async (loc) => { setLocationOpen(false); await onSendLocation?.(loc); }} />
      )}

      {showEmoji && (
        <div className="mx-3 mt-2 p-2 grid grid-cols-10 sm:grid-cols-[repeat(17,minmax(0,1fr))] gap-0.5 rounded-lg bg-white dark:bg-slate-800 max-h-40 overflow-y-auto">
          {EMOJI_SET.map((e) => (
            <button key={e} type="button" className="h-8 rounded text-xl hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
              onClick={() => { setText((t) => t + e); inputRef.current?.focus(); }} aria-label={`Insert ${e}`}>
              {e}
            </button>
          ))}
        </div>
      )}

      <div className="flex items-end gap-1.5 px-2 sm:px-3 py-2">
        {recording ? (
          <div className="flex-1 flex items-center gap-3 h-11 px-3 rounded-full bg-white dark:bg-slate-800">
            <button type="button" onClick={() => stopRecording(false)} className="p-1.5 rounded-full text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer" aria-label="Cancel recording">
              <Trash2 size={18} />
            </button>
            <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse" aria-hidden="true" />
            <span className="text-sm tabular-nums text-slate-700 dark:text-slate-200">{fmtSecs(secs)}</span>
            <span className="text-sm text-slate-500">Recording…</span>
          </div>
        ) : (
          <>
            <button type="button" onClick={() => setShowEmoji((v) => !v)} aria-label="Emoji" aria-pressed={showEmoji}
              className={`p-2.5 rounded-full cursor-pointer ${showEmoji ? 'text-brand-600' : 'text-slate-500'} hover:bg-slate-200 dark:hover:bg-slate-800`}>
              <Smile size={22} />
            </button>
            {!editing && (
              <div className="relative">
                <button type="button" onClick={() => setAttachOpen((v) => !v)} aria-label="Attach" aria-expanded={attachOpen}
                  className={`p-2.5 rounded-full cursor-pointer ${attachOpen ? 'text-brand-600' : 'text-slate-500'} hover:bg-slate-200 dark:hover:bg-slate-800`}>
                  <Paperclip size={22} />
                </button>
                {attachOpen && (
                  <div className="absolute bottom-12 left-0 z-30 w-56 py-1.5 rounded-xl bg-white dark:bg-slate-800 shadow-xl border border-slate-200 dark:border-slate-700" role="menu">
                    {[
                      { label: 'Photos & videos', icon: ImageIcon, color: 'text-sky-600', on: () => mediaRef.current?.click() },
                      { label: 'Document (PDF, Word, Excel…)', icon: FileText, color: 'text-violet-600', on: () => docRef.current?.click() },
                      { label: 'Camera', icon: Camera, color: 'text-rose-600', on: () => camRef.current?.click() },
                      { label: 'Location', icon: MapPin, color: 'text-emerald-600', on: () => setLocationOpen('once') },
                      { label: 'Live location', icon: Radio, color: 'text-emerald-600', on: () => setLocationOpen('live') },
                    ].map((it) => (
                      <button key={it.label} type="button" role="menuitem" onClick={() => { setAttachOpen(false); it.on(); }}
                        className="w-full flex items-center gap-3 px-3 py-2 text-sm text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer">
                        <it.icon size={18} className={it.color} aria-hidden="true" /> {it.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
            <input ref={fileRef} type="file" className="hidden"
              accept="image/*,audio/*,video/mp4,video/quicktime,.pdf,.doc,.docx,.xls,.xlsx,.csv,.ppt,.pptx,.txt,.rtf,.zip,.odt,.ods,.odp,.mp4,.mov,.m4v"
              onChange={(e) => { pickFile(e.target.files?.[0]); e.target.value = ''; }} />
            <input ref={mediaRef} type="file" className="hidden" accept="image/*,video/mp4,video/quicktime,.mp4,.mov,.m4v"
              onChange={(e) => { pickFile(e.target.files?.[0]); e.target.value = ''; }} />
            <input ref={docRef} type="file" className="hidden" accept=".pdf,.doc,.docx,.xls,.xlsx,.csv,.ppt,.pptx,.txt,.rtf,.zip,.odt,.ods,.odp"
              onChange={(e) => { pickFile(e.target.files?.[0]); e.target.value = ''; }} />
            <input ref={camRef} type="file" className="hidden" accept="image/*" capture="environment"
              onChange={(e) => { pickFile(e.target.files?.[0]); e.target.value = ''; }} />
            <textarea
              ref={inputRef}
              rows={1}
              value={text}
              onChange={(e) => { setText(e.target.value); onTyping?.(); }}
              onKeyDown={onKeyDown}
              onPaste={onPaste}
              placeholder={pendingFile ? 'Add a caption' : 'Type a message'}
              aria-label="Message"
              className="flex-1 resize-none px-4 py-2.5 text-sm rounded-3xl bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-500 outline-none border border-transparent focus:border-brand-300 dark:focus:border-brand-700 leading-6 max-h-36"
            />
          </>
        )}

        {recording ? (
          <button type="button" onClick={() => stopRecording(true)} aria-label="Send voice message"
            className="w-11 h-11 rounded-full bg-brand-600 hover:bg-brand-700 text-white flex items-center justify-center cursor-pointer shrink-0">
            <Send size={20} />
          </button>
        ) : text.trim() || pendingFile || editing ? (
          <button type="button" onClick={submit} aria-label={editing ? 'Save edit' : 'Send'}
            className="w-11 h-11 rounded-full bg-brand-600 hover:bg-brand-700 text-white flex items-center justify-center cursor-pointer shrink-0">
            <Send size={20} />
          </button>
        ) : (
          <button type="button" onClick={startRecording} aria-label="Record voice message"
            className="w-11 h-11 rounded-full bg-brand-600 hover:bg-brand-700 text-white flex items-center justify-center cursor-pointer shrink-0">
            <Mic size={20} />
          </button>
        )}
      </div>
    </div>
  );
}
