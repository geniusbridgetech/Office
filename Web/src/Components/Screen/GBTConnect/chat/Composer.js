import Avatar from './Avatar';
import React, { useState, useRef, useEffect, useMemo } from 'react';
import { Type, Clapperboard, Smile, Send, Mic, X, Trash2, Pencil, Reply as ReplyIcon, FileText, Lock, Image as ImageIcon, Camera, MapPin, Radio, Plus, Bold, Italic, Strikethrough, Link2, List, ListOrdered, Code, SquareCode, AtSign } from 'lucide-react';
import LocationDialog from './LocationDialog';
import EmojiPicker from './EmojiPicker';
import GifPicker from './GifPicker';
import VideoClip from './VideoClip';
import { ALLOWED_EXT, MAX_FILE_BYTES, MAX_FILES_AT_ONCE, IMAGE_EXT, previewText } from './format';
import askText from '../../../Utils/askText';
import { getPrefs, usePrefs } from '../../../Utils/Prefs/prefs';
import { isPhoneApp } from '../../../Utils/platform';

/** Inside an open ``` block (or `code` on this line)? Then Enter and smart punctuation leave the text alone. */
const inCode = (before) => (before.match(/```/g) || []).length % 2 === 1 || ((before.split('\n').pop().match(/`/g) || []).length % 2 === 1);

/** Preferences → Advanced → smart punctuation: “curly quotes”, – dashes, … and →, as you type one character. */
// Preferences → Messages: emoticons become emoji once you type a space after them
const EMOTICONS = { ':)': '🙂', ':-)': '🙂', ':D': '😄', ':-D': '😄', ';)': '😉', ';-)': '😉', ':(': '🙁', ':-(': '🙁', ':P': '😛', ':p': '😛', ':o': '😮', ':O': '😮', '<3': '❤️', ":'(": '😢', ':|': '😐', 'B)': '😎', ':*': '😘' };
function emojify(prev, next, caret) {
  if (next.length !== prev.length + 1 || caret < 3) return null;
  const before = next.slice(0, caret);
  if (!/\s$/.test(before) || inCode(before)) return null;
  const m = /(^|\s)(\S{2,3})\s$/.exec(before);
  if (!m || !EMOTICONS[m[2]]) return null;
  const start = caret - 1 - m[2].length;
  const rep = EMOTICONS[m[2]];
  return { value: next.slice(0, start) + rep + next.slice(caret - 1), caret: start + rep.length + 1 };
}

function smarten(prev, next, caret) {
  if (next.length !== prev.length + 1 || caret < 1) return null;
  const before = next.slice(0, caret);
  const ch = before[caret - 1];
  const prevCh = before[caret - 2] || '';
  if (inCode(before.slice(0, -1))) return null;
  const opening = !prevCh || /[\s([{“‘—–-]/.test(prevCh);
  let rep = null; let drop = 1;
  if (ch === '"') rep = opening ? '“' : '”';
  else if (ch === "'") rep = opening ? '‘' : '’';
  else if (ch === '-' && prevCh === '-') { rep = '–'; drop = 2; }
  else if (ch === '.' && before.endsWith('...')) { rep = '…'; drop = 3; }
  else if (ch === '>' && prevCh === '-') { rep = '→'; drop = 2; }
  if (!rep) return null;
  const value = before.slice(0, caret - drop) + rep + next.slice(caret);
  return { value, caret: caret - drop + rep.length };
}

const fmtSecs = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/**
 * Message composer: text, emoji, attachments (button / paste / drop via `pendingFile`), voice notes,
 * reply and edit modes. Calls onSend({ text, file, voice }) and onSaveEdit(text).
 */
export default function Composer({
  disabled, disabledReason, replyTo, editing, onCancelReply, onCancelEdit, onSend, onSaveEdit, onTyping, onMarkRead, onEditLast,
  pendingFile, setPendingFile, onError, currentUserId, onSendLocation, placeholder = 'Message', mentionPeople = [],
}) {
  const prefs = usePrefs();
  const [mention, setMention] = useState(null); // { start, query, index } while typing @name
  const [attachOpen, setAttachOpen] = useState(false);
  const [locationOpen, setLocationOpen] = useState(false);
  const mediaRef = useRef(null);
  const docRef = useRef(null);
  const camRef = useRef(null);
  const [text, setText] = useState('');
  const [showEmoji, setShowEmoji] = useState(false);
  const [showGif, setShowGif] = useState(false);
  const [clipOpen, setClipOpen] = useState(false);
  // Aa: the formatting bar shows or hides (remembered on this device)
  const [showFmt, setShowFmt] = useState(() => { try { return localStorage.getItem('chatFormatBar') !== 'off'; } catch { return true; } });
  const toggleFmt = () => setShowFmt((v) => { try { localStorage.setItem('chatFormatBar', v ? 'off' : 'on'); } catch { /* ignore */ } return !v; });
  const [recording, setRecording] = useState(null); // { recorder, chunks, started, secs }
  const [secs, setSecs] = useState(0);
  const inputRef = useRef(null);
  const fileRef = useRef(null);
  const timerRef = useRef(null);

  // Opening a chat (or switching to another one) puts the cursor in the message box, ready to type.
  // Not on touch screens, where it would pop the keyboard up over the messages.
  useEffect(() => {
    if (disabled) return undefined;
    if (window.matchMedia?.('(pointer: coarse)').matches) return undefined;
    const t = setTimeout(() => {
      const el = inputRef.current;
      const busy = document.activeElement && document.activeElement !== document.body && document.activeElement.closest?.('[role="dialog"], input[type="search"]');
      if (el && !busy) el.focus({ preventScroll: true });
    }, 50);
    return () => clearTimeout(t);
  }, [disabled]);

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

  // the files waiting to be sent (one or many): each goes as its own message
  const files = useMemo(() => (pendingFile ? (Array.isArray(pendingFile) ? pendingFile : [pendingFile]) : []), [pendingFile]);
  const previews = useMemo(() => files.map((f) => ((IMAGE_EXT.test(f.name) || /\.(mp4|mov|m4v)$/i.test(f.name)) ? URL.createObjectURL(f) : null)), [files]);
  useEffect(() => () => previews.forEach((u) => u && URL.revokeObjectURL(u)), [previews]);

  // phone app: a GIF, sticker or picture picked on the keyboard arrives from the app (see android GifWebView)
  const pickRef = useRef(null);
  useEffect(() => {
    const onKeyboardImage = (e) => {
      const { data, mime } = e.detail || {};
      if (!data) return;
      try {
        const bin = atob(data); const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        const type = mime || 'image/gif';
        pickRef.current?.([new File([bytes], `keyboard.${(type.split('/')[1] || 'gif').replace('jpeg', 'jpg')}`, { type })]);
      } catch { onError('Could not add that picture'); }
    };
    window.addEventListener('gbt-keyboard-image', onKeyboardImage);
    return () => window.removeEventListener('gbt-keyboard-image', onKeyboardImage);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (disabled) {
    return (
      <div className="shrink-0 px-4 py-3 bg-slate-100 dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
        <Lock size={14} aria-hidden="true" /> {disabledReason}
      </div>
    );
  }

  // add one or many files (button, paste or drop); too-big ones are left out with a note
  const pickFile = (list) => {
    const incoming = [...(list && list.length !== undefined ? list : [list])].filter(Boolean);
    if (!incoming.length) return;
    const ok = incoming.filter((f) => ALLOWED_EXT.test(f.name || 'file') && f.size > 0 && f.size <= MAX_FILE_BYTES);
    const big = incoming.filter((f) => f.size > MAX_FILE_BYTES);
    if (big.length) onError(big.length === 1 ? `${big[0].name} is larger than 20 MB` : `${big.length} files are larger than 20 MB and were left out`);
    if (!ok.length) return;
    const cur = files;
    const next = [...cur, ...ok].slice(0, MAX_FILES_AT_ONCE);
    if (cur.length + ok.length > MAX_FILES_AT_ONCE) onError(`You can send up to ${MAX_FILES_AT_ONCE} files at once`);
    setPendingFile(next.length === 1 ? next[0] : next);
  };
  const removeFile = (i) => {
    const next = files.filter((_, k) => k !== i);
    setPendingFile(next.length === 0 ? null : next.length === 1 ? next[0] : next);
  };

  const submit = async () => {
    const t = text.trim();
    if (editing) {
      if (!t) return;
      await onSaveEdit(t);
      setText('');
      return;
    }
    if (!t && !files.length) return;
    let ok = true;
    if (!files.length) ok = await onSend({ text: t, file: null });
    else {
      // the message goes with the first file; the others follow one by one, in order
      for (let i = 0; i < files.length; i += 1) {
        const r = await onSend({ text: i === 0 ? t : '', file: files[i] });
        if (r === false) { ok = false; setPendingFile(files.slice(i).length === 1 ? files[i] : files.slice(i)); break; }
      }
      if (!ok) return;
    }
    if (ok !== false) {
      setText('');
      setPendingFile(null);
      setShowEmoji(false);
    }
  };

  // Shift+Enter inside a list continues it: "2." after "1.", a new "•" after a bullet; on an empty item it ends the list
  const continueList = (e) => {
    const el = inputRef.current;
    if (!el || el.selectionStart !== el.selectionEnd) return false;
    const a = el.selectionStart;
    const start = text.lastIndexOf('\n', a - 1) + 1;
    const line = text.slice(start, a);
    const m = /^(\s*)(?:(\d+)\. |(• |- ))(.*)$/.exec(line);
    if (!m) return false;
    e.preventDefault();
    let next; let caret;
    if (!m[4].trim()) { // empty item: remove the marker instead of adding another
      next = text.slice(0, start) + text.slice(a);
      caret = start;
    } else {
      const marker = `\n${m[1]}${m[2] ? `${Number(m[2]) + 1}. ` : m[3]}`;
      next = text.slice(0, a) + marker + text.slice(a);
      caret = a + marker.length;
    }
    setText(next);
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(caret, caret); });
    return true;
  };

  // @mentions: typing "@" (at the start of a word) opens a list of people in this chat
  const mentionMatches = mention
    ? mentionPeople.filter((p) => `${p.name} ${p.username || ''}`.toLowerCase().includes(mention.query.toLowerCase())).slice(0, 8)
    : [];
  const updateMention = (value, caret) => {
    const before = value.slice(0, caret);
    const m = /(^|[\s(])@([\p{L}\p{N}_. ]{0,30})$/u.exec(before);
    // stop once the text after @ no longer matches anyone (so "@ asha said…" doesn't keep the list open)
    if (m && (!m[2] || mentionPeople.some((p) => `${p.name} ${p.username || ''}`.toLowerCase().includes(m[2].toLowerCase())))) {
      setMention((cur) => ({ start: caret - m[2].length - 1, query: m[2], index: cur && cur.query === m[2] ? cur.index : 0 }));
    } else setMention(null);
  };
  const pickMention = (p) => {
    const el = inputRef.current;
    if (!mention || !p) return;
    const caret = el ? el.selectionStart : text.length;
    const insertText = `@${p.name} `;
    const next = text.slice(0, mention.start) + insertText + text.slice(caret);
    setText(next);
    setMention(null);
    const pos = mention.start + insertText.length;
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(pos, pos); });
  };
  const onMentionKey = (e) => {
    if (!mention || !mentionMatches.length) return false;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setMention((m) => ({ ...m, index: (m.index + (e.key === 'ArrowDown' ? 1 : -1) + mentionMatches.length) % mentionMatches.length }));
      return true;
    }
    if ((e.key === 'Enter' && !e.nativeEvent.isComposing) || e.key === 'Tab') { e.preventDefault(); pickMention(mentionMatches[Math.min(mention.index, mentionMatches.length - 1)]); return true; }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setMention(null); return true; }
    return false;
  };

  // The @ button types an "@" and opens the list
  const mentionButton = () => {
    const el = inputRef.current;
    const a = el ? el.selectionStart : text.length;
    const add = (a > 0 && !/[\s(]/.test(text[a - 1]) ? ' @' : '@');
    const next = text.slice(0, a) + add + text.slice(a);
    setText(next);
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(a + add.length, a + add.length); updateMention(next, a + add.length); });
  };

  const onKeyDown = (e) => {
    if (onMentionKey(e)) return;
    if (e.key === 'Enter' && e.shiftKey && !e.nativeEvent.isComposing && continueList(e)) return;
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      // Preferences → Advanced: Enter sends (or makes a new line, Ctrl/⌘+Enter sends); inside ``` Enter can make a new line
      const p = getPrefs();
      const mod = e.metaKey || e.ctrlKey;
      const code = p.codeEnter && inCode(e.currentTarget.value.slice(0, e.currentTarget.selectionStart));
      // phone app: the keyboard's Enter always makes a new line; only the Send button sends
      if (isPhoneApp()) return;
      if (mod || (p.enterSends && !code)) {
        e.preventDefault();
        submit();
      }
    } else if (e.key === 'Escape' && !e.shiftKey) {
      if (editing) { onCancelEdit(); setText(''); } else if (replyTo) onCancelReply();
      else onMarkRead?.(); // Esc: mark this chat read
    } else if (e.key === 'ArrowUp' && !e.shiftKey && !e.altKey && !text && !editing) {
      // Preferences → Accessibility: Up in an empty message box
      const p = getPrefs();
      const mod = e.metaKey || e.ctrlKey;
      if (mod || p.upArrow === 'edit') { if (onEditLast?.()) e.preventDefault(); }
      else if (p.upArrow === 'list') {
        const rows = document.querySelectorAll('.msg-row[id^="msg-"]');
        const last = rows[rows.length - 1];
        if (last) { e.preventDefault(); if (!last.hasAttribute('tabindex')) last.setAttribute('tabindex', '-1'); last.focus(); }
      }
    }
  };

  const onPaste = (e) => {
    let pasted = [...(e.clipboardData?.files || [])];
    // some phones give a pasted picture or GIF only as an item, not as a file
    if (!pasted.length) pasted = [...(e.clipboardData?.items || [])].filter((it) => it.kind === 'file').map((it) => it.getAsFile()).filter(Boolean);
    if (pasted.length) { e.preventDefault(); pickFile(pasted.map((f) => (f.name ? f : new File([f], `image.${(f.type.split('/')[1] || 'png').replace('jpeg', 'jpg')}`, { type: f.type })))); }
  };
  pickRef.current = pickFile;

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
    const endNl = text.indexOf('\n', b);
    const end = endNl < 0 ? text.length : endNl; // whole lines, so markers are never added mid-line
    const block = text.slice(start, end);
    const MARK = /^(\s*)(?:\d+\. |• |- )/;
    const numbered = typeof mk === 'function';
    const rows = block.split('\n');
    // Clicking the same list button again removes the markers
    const same = rows.every((l) => (numbered ? /^\s*\d+\. /.test(l) : /^\s*(• |- )/.test(l)));
    // A numbered list carries on from the line above ("1." → "2.")
    const prev = /^\s*(\d+)\. /.exec(text.slice(text.lastIndexOf('\n', start - 2) + 1, Math.max(0, start - 1)));
    const from = numbered && prev && start > 0 ? Number(prev[1]) : 0;
    const lines = rows.map((l, i) => {
      const bare = l.replace(MARK, '$1');
      return same ? bare : `${numbered ? mk(from + i) : mk}${bare}`;
    }).join('\n');
    const next = text.slice(0, start) + lines + text.slice(end);
    setText(next);
    const caret = start + lines.length;
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(caret, caret); });
  };
  const insert = (str) => {
    const el = inputRef.current;
    const a = el ? el.selectionStart : text.length;
    setText(text.slice(0, a) + str + text.slice(a));
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(a + str.length, a + str.length); });
  };
  const addLink = async () => {
    const url = await askText({ title: 'Add a link', label: 'Link address', initial: 'https://', okLabel: 'Add link' });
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
  const canSend = !!(text.trim() || files.length || editing);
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
    <div className="shrink-0 px-3 sm:px-5 pb-3 sm:pb-5 pt-1 bg-white dark:bg-[#16151c]">
      {locationOpen && (
        <LocationDialog mode={locationOpen} onClose={() => setLocationOpen(false)} onError={onError}
          onSend={async (loc) => { setLocationOpen(false); await onSendLocation?.(loc); }} />
      )}

      <div className="relative rounded-lg max-sm:rounded-2xl border border-slate-300 max-sm:border-slate-200/80 dark:border-slate-600 max-sm:shadow-[0_1px_2px_rgba(0,0,0,0.04)] focus-within:border-slate-500 max-sm:focus-within:border-brand-800 dark:focus-within:border-slate-400 focus-within:shadow-md bg-white dark:bg-[#1e1c26] transition-shadow">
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

        {files.length > 0 && !editing && (
          <div className="mx-2 mt-2 flex flex-wrap gap-2 max-h-40 overflow-y-auto">
            {files.map((f, i) => (
              <div key={`${f.name}-${f.size}-${i}`} className="flex items-center gap-2.5 px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 w-[230px] max-w-full">
                {previews[i] && /\.(mp4|mov|m4v)$/i.test(f.name)
                  ? <video src={previews[i]} muted className="w-10 h-10 rounded-md object-cover bg-black shrink-0" />
                  : previews[i]
                    ? <img src={previews[i]} alt="" className="w-10 h-10 rounded-md object-cover shrink-0" />
                    : <span className="w-10 h-10 rounded-md bg-slate-100 dark:bg-slate-800 flex flex-col items-center justify-center shrink-0"><FileText size={18} className="text-slate-500" aria-hidden="true" /><span className="text-[8.5px] font-black text-slate-500 uppercase leading-none mt-0.5">{(/\.([a-z0-9]{1,5})$/i.exec(f.name) || [])[1] || 'file'}</span></span>}
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-bold text-slate-800 dark:text-slate-100 truncate">{f.name}</p>
                  <p className="text-[11.5px] text-slate-500">{f.size >= 1048576 ? `${(f.size / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(f.size / 1024))} KB`}</p>
                </div>
                <button type="button" onClick={() => removeFile(i)} className="p-1 rounded text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer shrink-0" aria-label={`Remove ${f.name}`}>
                  <X size={15} />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Formatting bar (Aa shows or hides it) */}
        {!recording && showFmt && (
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
          <div className="relative">
            {mention && mentionMatches.length > 0 && (
              <ul role="listbox" aria-label="People to mention"
                className="absolute z-30 left-2 bottom-full mb-1 w-72 max-w-[calc(100vw-48px)] max-h-64 overflow-y-auto py-1 rounded-lg bg-white dark:bg-[#1e1c26] shadow-xl border border-slate-200 dark:border-slate-700">
                {mentionMatches.map((p, i) => (
                  <li key={p.id} role="option" aria-selected={i === mention.index}>
                    <button type="button" onMouseDown={(e) => { e.preventDefault(); pickMention(p); }} onMouseEnter={() => setMention((m) => (m ? { ...m, index: i } : m))}
                      className={`w-full flex items-center gap-2.5 px-3 py-1.5 text-left cursor-pointer ${i === mention.index ? 'bg-[#2563c9] text-white' : 'text-slate-800 dark:text-slate-100'}`}>
                      {p.hint ? <span className="w-6 h-6 rounded bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-[13px] font-black flex items-center justify-center shrink-0">@</span> : <Avatar name={p.name} size="xs" square />}
                      <span className="min-w-0 flex-1 truncate text-[14px]"><b>{p.hint ? `@${p.name}` : p.name}</b>{p.hint ? <span className="ml-2 opacity-70">{p.hint}</span> : p.username ? <span className="ml-2 opacity-70">{p.username}</span> : null}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <textarea
              ref={inputRef}
              rows={1}
              enterKeyHint={isPhoneApp() ? 'enter' : undefined}
              value={text}
              onChange={(e) => {
                const el = e.target;
                const smart = (prefs.smartQuotes ? smarten(text, el.value, el.selectionStart) : null)
                  || (prefs.emojiConvert ? emojify(text, el.value, el.selectionStart) : null);
                const v = smart ? smart.value : el.value;
                setText(v);
                if (smart) requestAnimationFrame(() => { try { el.setSelectionRange(smart.caret, smart.caret); } catch { /* gone */ } });
                onTyping?.();
                updateMention(v, smart ? smart.caret : el.selectionStart);
              }}
              onClick={(e) => updateMention(e.currentTarget.value, e.currentTarget.selectionStart)}
              onBlur={() => setTimeout(() => setMention(null), 150)}
              aria-autocomplete="list" aria-expanded={!!mention && mentionMatches.length > 0}
              onKeyDown={(e) => { if (!onFormatKey(e)) onKeyDown(e); }}
              onPaste={onPaste}
              placeholder={files.length > 1 ? `Add a message about these ${files.length} files (optional)` : files.length ? 'Add a message about this file (optional)' : placeholder}
              aria-label="Message"
              spellCheck={prefs.spellcheck !== false}
              className="block w-full resize-none overflow-hidden px-3 py-2 text-[15px] leading-[22px] bg-transparent text-slate-900 dark:text-slate-100 placeholder:text-slate-500 outline-none border-0"
            />
          </div>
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
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={toggleFmt} aria-label={showFmt ? 'Hide formatting' : 'Show formatting'} aria-pressed={showFmt} title={showFmt ? 'Hide formatting' : 'Show formatting'}
                className={`${tool} ml-1 hidden sm:flex ${showFmt ? 'text-slate-900 dark:text-white underline underline-offset-4' : ''}`}>
                <Type size={17} />
              </button>
              <button type="button" data-emoji-button onClick={() => { setShowGif(false); setShowEmoji((v) => !v); }} aria-label="Emoji" aria-pressed={showEmoji} title="Emoji" className={`${tool} ml-1 ${showEmoji ? 'text-slate-900 dark:text-white bg-slate-100 dark:bg-slate-700' : ''}`}>
                <Smile size={17} />
              </button>
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={mentionButton} aria-label="Mention someone" title="Mention someone" className={tool}>
                <AtSign size={17} />
              </button>
              {!editing && (
                <>
                  <button type="button" data-gif-button onClick={() => { setShowEmoji(false); setShowGif((v) => !v); }} aria-label="GIF" aria-pressed={showGif} title="Send a GIF"
                    className={`${tool} w-auto px-1 text-[11px] font-black tracking-wide ${showGif ? 'text-slate-900 dark:text-white' : ''}`}>
                    <span className="px-1 py-px rounded border-[1.5px] border-current leading-none">GIF</span>
                  </button>
                  <span className="w-px h-4 bg-slate-200 dark:bg-slate-700 mx-1" aria-hidden="true" />
                  <button type="button" onClick={() => setClipOpen(true)} aria-label="Record video clip" title="Record a video clip" className={tool}>
                    <Clapperboard size={17} />
                  </button>
                  <button type="button" onClick={startRecording} aria-label="Record voice message" title="Record a voice message" className={tool}>
                    <Mic size={17} />
                  </button>
                </>
              )}
            </>
          )}
          <input ref={fileRef} type="file" className="hidden" multiple
            onChange={(e) => { pickFile(e.target.files); e.target.value = ''; }} />
          <input ref={mediaRef} type="file" className="hidden" multiple accept="image/*,video/*"
            onChange={(e) => { pickFile(e.target.files); e.target.value = ''; }} />
          <input ref={docRef} type="file" className="hidden" multiple
            onChange={(e) => { pickFile(e.target.files); e.target.value = ''; }} />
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
                className={`w-9 h-7 max-sm:w-10 max-sm:h-9 rounded-md max-sm:rounded-xl flex items-center justify-center transition-colors ${canSend ? 'bg-ok-600 hover:bg-[#148567] max-sm:bg-brand-800 text-white cursor-pointer' : 'text-slate-400 dark:text-slate-500 max-sm:bg-slate-100 max-sm:dark:bg-slate-800 cursor-default'}`}>
                <Send size={15} />
              </button>
            )}
          </div>
        </div>

        {showEmoji && <EmojiPicker onPick={(e) => insert(e)} onClose={() => setShowEmoji(false)} />}
        {/* a picked GIF goes into the box like any attachment: add a message to it if you like, then send */}
        {showGif && <GifPicker onError={onError} onClose={() => setShowGif(false)} onPick={(file) => { pickFile([file]); requestAnimationFrame(() => inputRef.current?.focus()); }} />}
        {clipOpen && <VideoClip onError={onError} onClose={() => setClipOpen(false)} onSend={(file) => onSend({ text: '', file })} />}
      </div>
      <p className="hidden sm:block mt-1 px-1 text-[11px] text-slate-500 text-right">{prefs.enterSends
        ? <><b>Enter</b> to send · <b>Shift + Enter</b> for a new line</>
        : <><b>{/Mac|iPhone|iPad/.test(navigator.platform || '') ? '⌘' : 'Ctrl'} + Enter</b> to send · <b>Enter</b> for a new line</>}</p>
    </div>
  );
}
