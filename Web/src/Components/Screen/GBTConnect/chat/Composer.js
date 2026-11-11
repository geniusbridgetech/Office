import React, { useState, useRef, useEffect, useMemo } from 'react';
import { Smile, Send, Mic, X, Trash2, Pencil, Reply as ReplyIcon, FileText, Lock, Image as ImageIcon, Camera, MapPin, Radio, Plus, Bold, Italic, Strikethrough, Link2, List, ListOrdered, Code, SquareCode, AtSign } from 'lucide-react';
import LocationDialog from './LocationDialog';
import { EMOJI_SET, ALLOWED_EXT, MAX_FILE_BYTES, IMAGE_EXT, previewText } from './format';

const fmtSecs = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/**
 * Message composer: text, emoji, attachments (button / paste / drop via `pendingFile`), voice notes,
 * reply and edit modes. Calls onSend({ text, file, voice }) and onSaveEdit(text).
 */
export default function Composer({
  disabled, disabledReason, replyTo, editing, onCancelReply, onCancelEdit, onSend, onSaveEdit, onTyping,
  pendingFile, setPendingFile, onError, currentUserId, onSendLocation, placeholder = 'Message',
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
    // scrollHeight leaves out the border, so add it back; only scroll once the box is at its tallest
    el.style.height = 'auto';
    const border = el.offsetHeight - el.clientHeight;
    const want = el.scrollHeight + border;
    el.style.height = `${Math.min(want, 220)}px`;
    el.style.overflowY = want > 220 ? 'auto' : 'hidden';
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

  // Wrap the selection (or insert a pair) with Slack-style markers: *bold* _italic_ ~strike~ `code`
  const wrap = (before, after = before, fallback = 'text') => {
    const el = inputRef.current;
    if (!el) return;
    const { selectionStart: a, selectionEnd: b } = el;
    const sel = text.slice(a, b) || fallback;
    const next = text.slice(0, a) + before + sel + after + text.slice(b);
    setText(next);
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(a + before.length, a + before.length + sel.length); });
  };
  const prefixLines = (mk) => {
    const el = inputRef.current;
    if (!el) return;
    const { selectionStart: a, selectionEnd: b } = el;
    const start = text.lastIndexOf('\n', a - 1) + 1;
    const block = text.slice(start, b) || '';
    const lines = (block || '').split('\n').map((l, i) => `${typeof mk === 'function' ? mk(i) : mk}${l}`).join('\n');
    setText(text.slice(0, start) + lines + text.slice(b));
    requestAnimationFrame(() => el.focus());
  };
  const insert = (str) => {
    const el = inputRef.current;
    const a = el ? el.selectionStart : text.length;
    setText(text.slice(0, a) + str + text.slice(a));
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(a + str.length, a + str.length); });
  };
  const addLink = () => {
    const url = window.prompt('Link address', 'https://');
    if (url && /^https?:\/\/\S+$/i.test(url.trim())) insert(url.trim() + ' ');
  };

  const onFormatKey = (e) => {
    if (!(e.metaKey || e.ctrlKey)) return false;
    const k = e.key.toLowerCase();
    if (k === 'b') { e.preventDefault(); wrap('*'); return true; }
    if (k === 'i') { e.preventDefault(); wrap('_'); return true; }
    if (e.shiftKey && k === 'x') { e.preventDefault(); wrap('~'); return true; }
    return false;
  };

  const replyLabel = replyTo && (Number(replyTo.sender_id) === Number(currentUserId) ? 'You' : replyTo.sender_name);
  const canSend = !!(text.trim() || pendingFile || editing);
  const tool = 'w-7 h-7 flex items-center justify-center rounded text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:hover:bg-slate-700 dark:hover:text-white cursor-pointer';
  const fmtButtons = [
    { label: 'Bold (Ctrl B)', icon: Bold, on: () => wrap('*') },
    { label: 'Italic (Ctrl I)', icon: Italic, on: () => wrap('_') },
    { label: 'Strikethrough', icon: Strikethrough, on: () => wrap('~') },
    'sep',
    { label: 'Link', icon: Link2, on: addLink },
    'sep',
    { label: 'Numbered list', icon: ListOrdered, on: () => prefixLines((i) => `${i + 1}. `) },
    { label: 'Bulleted list', icon: List, on: () => prefixLines('• ') },
    'sep',
    { label: 'Code', icon: Code, on: () => wrap('`', '`', 'code') },
    { label: 'Code block', icon: SquareCode, on: () => wrap('```\n', '\n```', 'code') },
  ];

  return (
    <div className="shrink-0 px-3 sm:px-5 pb-3 sm:pb-5 pt-1 bg-white dark:bg-[#1a1d21]">
      {locationOpen && (
        <LocationDialog mode={locationOpen} onClose={() => setLocationOpen(false)} onError={onError}
          onSend={async (loc) => { setLocationOpen(false); await onSendLocation?.(loc); }} />
      )}

      <div className="relative rounded-lg border border-slate-300 dark:border-slate-600 focus-within:border-slate-500 dark:focus-within:border-slate-400 focus-within:shadow-md bg-white dark:bg-[#222529] transition-shadow">
        {(replyTo || editing) && (
          <div className="flex items-center gap-3 mx-2 mt-2 px-3 py-1.5 rounded-md bg-slate-50 dark:bg-slate-800 border-l-4 border-brand-500">
            {editing ? <Pencil size={15} className="text-brand-600 shrink-0" aria-hidden="true" /> : <ReplyIcon size={15} className="text-brand-600 shrink-0" aria-hidden="true" />}
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold text-brand-700 dark:text-brand-300">{editing ? 'Editing message' : `Replying to ${replyLabel}`}</p>
              <p className="text-[13px] text-slate-600 dark:text-slate-300 truncate">{previewText(editing || replyTo)}</p>
            </div>
            <button type="button" onClick={() => { if (editing) { onCancelEdit(); setText(''); } else onCancelReply(); }}
              className="p-1 rounded text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer" aria-label="Cancel">
              <X size={15} />
            </button>
          </div>
        )}

        {pendingFile && !editing && (
          <div className="flex items-center gap-3 mx-2 mt-2 px-2 py-2 rounded-lg border border-slate-200 dark:border-slate-700 max-w-sm">
            {previewUrl && pendingIsVideo
              ? <video src={previewUrl} muted className="w-12 h-12 rounded-md object-cover bg-black" />
              : previewUrl
                ? <img src={previewUrl} alt="" className="w-12 h-12 rounded-md object-cover" />
                : <span className="w-12 h-12 rounded-md bg-slate-100 dark:bg-slate-800 flex items-center justify-center"><FileText size={24} className="text-slate-500" aria-hidden="true" /></span>}
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold text-slate-800 dark:text-slate-100 truncate">{pendingFile.name}</p>
              <p className="text-xs text-slate-500">{Math.max(1, Math.round(pendingFile.size / 1024))} KB</p>
            </div>
            <button type="button" onClick={() => setPendingFile(null)} className="p-1 rounded text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer" aria-label="Remove attachment">
              <X size={15} />
            </button>
          </div>
        )}

        {/* Formatting bar */}
        {!recording && (
          <div className="hidden sm:flex items-center gap-0.5 px-1.5 pt-1.5" role="toolbar" aria-label="Formatting">
            {fmtButtons.map((b, i) => (b === 'sep'
              ? <span key={`s${i}`} className="w-px h-4 bg-slate-200 dark:bg-slate-700 mx-1" aria-hidden="true" />
              : <button key={b.label} type="button" onMouseDown={(e) => e.preventDefault()} onClick={b.on} className={tool} aria-label={b.label} title={b.label}><b.icon size={15} /></button>))}
          </div>
        )}

        {recording ? (
          <div className="flex items-center gap-3 h-12 px-3">
            <button type="button" onClick={() => stopRecording(false)} className="p-1.5 rounded text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer" aria-label="Cancel recording">
              <Trash2 size={18} />
            </button>
            <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse" aria-hidden="true" />
            <span className="text-sm tabular-nums font-bold text-slate-700 dark:text-slate-200">{fmtSecs(secs)}</span>
            <span className="text-sm text-slate-500">Recording a voice message…</span>
          </div>
        ) : (
          <textarea
            ref={inputRef}
            rows={1}
            value={text}
            onChange={(e) => { setText(e.target.value); onTyping?.(); }}
            onKeyDown={(e) => { if (!onFormatKey(e)) onKeyDown(e); }}
            onPaste={onPaste}
            placeholder={pendingFile ? 'Add a message about this file (optional)' : placeholder}
            aria-label="Message"
            className="block w-full resize-none overflow-hidden px-3 py-2 text-[15px] leading-[22px] bg-transparent text-slate-900 dark:text-slate-100 placeholder:text-slate-500 outline-none border-0"
          />
        )}

        {/* Bottom bar: attach, emoji, mention, voice | send */}
        <div className="flex items-center gap-0.5 px-1.5 pb-1.5">
          {!recording && (
            <>
              {!editing && (
                <div className="relative">
                  <button type="button" onClick={() => setAttachOpen((v) => !v)} aria-label="Attach" aria-expanded={attachOpen} title="Attach"
                    className={`w-7 h-7 rounded-full flex items-center justify-center cursor-pointer ${attachOpen ? 'bg-slate-700 text-white dark:bg-white dark:text-slate-900' : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-700 dark:text-slate-200'}`}>
                    <Plus size={16} className={`transition-transform ${attachOpen ? 'rotate-45' : ''}`} />
                  </button>
                  {attachOpen && (
                    <div className="absolute bottom-10 left-0 z-30 w-64 py-1.5 rounded-xl bg-white dark:bg-slate-800 shadow-xl border border-slate-200 dark:border-slate-700" role="menu">
                      {[
                        { label: 'Photos & videos', icon: ImageIcon, on: () => mediaRef.current?.click() },
                        { label: 'Document (PDF, Word, Excel…)', icon: FileText, on: () => docRef.current?.click() },
                        { label: 'Take a photo', icon: Camera, on: () => camRef.current?.click() },
                        { label: 'Location', icon: MapPin, on: () => setLocationOpen('once') },
                        { label: 'Live location', icon: Radio, on: () => setLocationOpen('live') },
                      ].map((it) => (
                        <button key={it.label} type="button" role="menuitem" onClick={() => { setAttachOpen(false); it.on(); }}
                          className="w-full flex items-center gap-3 px-3 py-2 text-[15px] text-left text-slate-800 dark:text-slate-200 hover:bg-brand-700 hover:text-white cursor-pointer">
                          <it.icon size={17} aria-hidden="true" /> {it.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
              <button type="button" onClick={() => setShowEmoji((v) => !v)} aria-label="Emoji" aria-pressed={showEmoji} title="Emoji" className={`${tool} ml-1 ${showEmoji ? 'text-slate-900 dark:text-white bg-slate-100 dark:bg-slate-700' : ''}`}>
                <Smile size={17} />
              </button>
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => insert('@')} aria-label="Mention someone" title="Mention someone" className={tool}>
                <AtSign size={17} />
              </button>
              {!editing && (
                <button type="button" onClick={startRecording} aria-label="Record voice message" title="Record a voice message" className={tool}>
                  <Mic size={17} />
                </button>
              )}
            </>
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

          <div className="ml-auto flex items-center gap-2">
            {editing && (
              <button type="button" onClick={() => { onCancelEdit(); setText(''); }} className="h-7 px-3 rounded-md border border-slate-300 dark:border-slate-600 text-[13px] font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer">Cancel</button>
            )}
            {recording ? (
              <button type="button" onClick={() => stopRecording(true)} aria-label="Send voice message"
                className="h-7 px-2.5 rounded-md bg-ok-600 hover:bg-[#148567] text-white flex items-center gap-1.5 text-[13px] font-bold cursor-pointer">
                <Send size={14} /> Send
              </button>
            ) : editing ? (
              <button type="button" onClick={submit} aria-label="Save edit"
                className="h-7 px-3 rounded-md bg-ok-600 hover:bg-[#148567] text-white text-[13px] font-bold cursor-pointer">Save</button>
            ) : (
              <button type="button" onClick={submit} aria-label="Send" disabled={!canSend} title="Send (Enter)"
                className={`w-9 h-7 rounded-md flex items-center justify-center transition-colors ${canSend ? 'bg-ok-600 hover:bg-[#148567] text-white cursor-pointer' : 'text-slate-400 dark:text-slate-500 cursor-default'}`}>
                <Send size={15} />
              </button>
            )}
          </div>
        </div>

        {showEmoji && (
          <div className="absolute bottom-full mb-2 left-0 z-30 w-[340px] max-w-[calc(100vw-2rem)] p-2 grid grid-cols-9 gap-0.5 rounded-xl bg-white dark:bg-slate-800 shadow-xl border border-slate-200 dark:border-slate-700 max-h-60 overflow-y-auto">
            {EMOJI_SET.map((e) => (
              <button key={e} type="button" className="h-9 rounded text-xl hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
                onClick={() => { insert(e); }} aria-label={`Insert ${e}`}>
                {e}
              </button>
            ))}
          </div>
        )}
      </div>
      <p className="hidden sm:block mt-1 px-1 text-[11px] text-slate-500 text-right"><b>Enter</b> to send · <b>Shift + Enter</b> for a new line</p>
    </div>
  );
}
