// ─── Spelling helper: "Did you mean …" under the box you are typing in ─────────
// Works in every text box, message box and editor of the app (desktop, web and phone), with GBT Office's own
// dictionary (engine.js), so it does not depend on what the computer's spell checker accepts. When the word you just
// finished (or the word you click into) is misspelled, a small bar shows the suggested spellings: one click fixes the
// word. "Add to dictionary" stops it being flagged again. Boxes with spelling turned off (passwords, emails, codes,
// or Preferences → Check spelling off) are left alone.
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, BookPlus } from 'lucide-react';
import { isTextBox } from './spelling';
import { loadSpelling, spellingReady, isCorrect, suggestions, addWord } from './engine';

const LETTER = /[A-Za-z'’-]/;

// The word around position `pos` of `text`: [start, end]
function wordAt(text, pos) {
  let s = pos;
  let e = pos;
  while (s > 0 && LETTER.test(text[s - 1])) s -= 1;
  while (e < text.length && LETTER.test(text[e])) e += 1;
  // trim quotes / hyphens at the edges
  while (s < e && /['’-]/.test(text[s])) s += 1;
  while (e > s && /['’-]/.test(text[e - 1])) e -= 1;
  return [s, e];
}

// Words that are not ordinary words: part of an address, @name, #tag or code
function insideToken(text, s, e) {
  const before = text.slice(Math.max(0, s - 1), s);
  const after = text.slice(e, e + 1);
  if (/[@#/\\_.:0-9]/.test(before) || /[@/\\_:0-9]/.test(after)) return true;
  if (after === '.' && /^[a-z]/i.test(text.slice(e + 1, e + 2))) return true; // name.com
  return false;
}

const isField = (el) => el.tagName === 'INPUT' || el.tagName === 'TEXTAREA';

/** Where the caret is: { node, text, pos } (node is the text node in an editor, or the field itself) */
function caretOf(el) {
  if (isField(el)) {
    if (el.selectionStart == null || el.selectionStart !== el.selectionEnd) return null;
    return { node: el, text: el.value, pos: el.selectionStart };
  }
  const sel = window.getSelection();
  if (!sel || !sel.rangeCount || !sel.isCollapsed) return null;
  let node = sel.anchorNode;
  let pos = sel.anchorOffset;
  if (!node || !el.contains(node)) return null;
  if (node.nodeType !== 3) {
    // the caret sits between elements: the end of the text before it, or the start of the text after it
    const before = node.childNodes[pos - 1];
    const after = node.childNodes[pos];
    if (before && before.nodeType === 3) { node = before; pos = before.textContent.length; }
    else if (after && after.nodeType === 3) { node = after; pos = 0; }
    else return null;
  }
  return { node, text: node.textContent || '', pos };
}

// Capital letter in a one-line box (a name, a title) or mid-sentence: a name, not judged
function looksLikeName(el, text, s, word) {
  if (!/^[A-Z]/.test(word)) return false;
  if (el.tagName === 'INPUT') return true;
  const before = text.slice(0, s).trimEnd();
  return !(before === '' || /[.!?\n]$/.test(before));
}

export default function SpellingHelper() {
  const [hint, setHint] = useState(null); // { el, node, start, end, word, tips, box }
  const timer = useRef(0);
  const ignored = useRef(new Set());
  const hintRef = useRef(null);
  hintRef.current = hint;

  const place = (el, node, start, end) => {
    let r = el.getBoundingClientRect();
    if (!isField(el)) {
      try {
        const range = document.createRange();
        range.setStart(node, start);
        range.setEnd(node, end);
        const rr = range.getBoundingClientRect();
        if (rr.width || rr.height) r = { left: rr.left, top: rr.top, bottom: rr.bottom, width: rr.width };
      } catch { /* the editor changed */ }
    }
    return { left: Math.max(8, Math.min(r.left, window.innerWidth - 360)), top: r.top, bottom: r.bottom };
  };

  /** Look at the word at the caret (`finishedOnly`: only the word just before the caret, after a space or mark) */
  const check = useCallback((el, finishedOnly) => {
    if (!el || !isTextBox(el) || el.spellcheck === false || el.readOnly) { setHint(null); return; }
    if (!spellingReady()) { loadSpelling().then((ok) => { if (ok && document.activeElement === el) check(el, finishedOnly); }); return; }
    const c = caretOf(el);
    if (!c) { setHint(null); return; }
    let pos = c.pos;
    if (finishedOnly) {
      // the character just typed is a space or punctuation: the word before it
      if (pos === 0 || LETTER.test(c.text[pos - 1])) { setHint((h) => (h && h.el === el ? h : null)); return; }
      while (pos > 0 && !LETTER.test(c.text[pos - 1])) pos -= 1;
    }
    const [s, e] = wordAt(c.text, pos);
    const word = c.text.slice(s, e);
    if (!word || insideToken(c.text, s, e) || looksLikeName(el, c.text, s, word) || ignored.current.has(word.toLowerCase()) || isCorrect(word)) {
      setHint(null);
      return;
    }
    const tips = suggestions(word);
    setHint({ el, node: c.node, start: s, end: e, word, tips, box: place(el, c.node, s, e) });
  }, []);

  useEffect(() => {
    const onInput = (ev) => {
      const el = ev.target;
      if (!isTextBox(el)) return;
      clearTimeout(timer.current);
      const data = ev.data || '';
      if (ev.inputType === 'insertText' && data && !LETTER.test(data)) check(el, true);
      else if (ev.inputType === 'insertParagraph' || ev.inputType === 'insertLineBreak') check(el, true);
      else {
        // hide while a word is being typed; look at it once typing stops
        setHint((h) => (h && h.el === el ? null : h));
        timer.current = setTimeout(() => { if (document.activeElement === el || el.contains?.(document.activeElement)) check(el, false); }, 900);
      }
    };
    const onCaret = (ev) => {
      const el = ev.target?.closest?.('input, textarea, [contenteditable=""], [contenteditable="true"]') || ev.target;
      if (!isTextBox(el)) return;
      if (ev.type === 'keyup' && !/^(Arrow|Home|End|Page)/.test(ev.key)) return;
      clearTimeout(timer.current);
      setTimeout(() => check(el, false), 0);
    };
    const onFocusIn = (ev) => { if (isTextBox(ev.target)) loadSpelling(); };
    const onFocusOut = () => setTimeout(() => {
      const h = hintRef.current;
      if (h && document.activeElement !== h.el && !h.el.contains?.(document.activeElement)) setHint(null);
    }, 120);
    const onMove = () => setHint((h) => (h && h.el.isConnected ? { ...h, box: place(h.el, h.node, h.start, h.end) } : null));
    const onKey = (ev) => { if (ev.key === 'Escape' && hintRef.current) setHint(null); };
    document.addEventListener('input', onInput, true);
    document.addEventListener('mouseup', onCaret, true);
    document.addEventListener('keyup', onCaret, true);
    document.addEventListener('focusin', onFocusIn, true);
    document.addEventListener('focusout', onFocusOut, true);
    document.addEventListener('keydown', onKey, true);
    window.addEventListener('scroll', onMove, true);
    window.addEventListener('resize', onMove);
    // the desktop app's right-click menu asks here when the computer's own checker found nothing
    window.__gbtSpelling = (word) => (spellingReady() && !isCorrect(String(word || '')) ? suggestions(String(word)) : null);
    window.__gbtSpellingAdd = (word) => addWord(word);
    return () => {
      document.removeEventListener('input', onInput, true);
      document.removeEventListener('mouseup', onCaret, true);
      document.removeEventListener('keyup', onCaret, true);
      document.removeEventListener('focusin', onFocusIn, true);
      document.removeEventListener('focusout', onFocusOut, true);
      document.removeEventListener('keydown', onKey, true);
      window.removeEventListener('scroll', onMove, true);
      window.removeEventListener('resize', onMove);
      clearTimeout(timer.current);
    };
  }, [check]);

  if (!hint) return null;

  const replace = (tip) => {
    const { el, node, start, end, word } = hint;
    setHint(null);
    el.focus();
    if (isField(el)) {
      if (el.value.slice(start, end) !== word) return;
      el.setSelectionRange(start, end);
      // like typing it: the box's own handlers hear it, and Undo works
      if (!document.execCommand('insertText', false, tip)) {
        const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, el.value.slice(0, start) + tip + el.value.slice(end));
        el.setSelectionRange(start + tip.length, start + tip.length);
        el.dispatchEvent(new Event('input', { bubbles: true }));
      }
      return;
    }
    if (!node.isConnected || node.textContent.slice(start, end) !== word) return;
    const range = document.createRange();
    range.setStart(node, start);
    range.setEnd(node, end);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    document.execCommand('insertText', false, tip);
  };
  const add = () => { addWord(hint.word); setHint(null); };
  const ignore = () => { ignored.current.add(hint.word.toLowerCase()); setHint(null); };

  // below the word, or above it near the bottom of the window (the chat box)
  const below = hint.box.bottom + 56 < window.innerHeight;
  const style = below ? { left: hint.box.left, top: hint.box.bottom + 6 } : { left: hint.box.left, bottom: window.innerHeight - hint.box.top + 6 };
  const keep = (e) => e.preventDefault(); // keep the cursor in the box

  return createPortal(
    <div role="dialog" aria-label={`Spelling: ${hint.word}`} onMouseDown={keep} style={style}
      className="fixed z-[170000] max-w-[360px] flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg px-2 py-1.5 text-[13px]">
      <span className="text-slate-500 dark:text-slate-400 mr-0.5">
        <span className="line-through decoration-red-500 decoration-wavy">{hint.word}</span>
        {hint.tips.length ? ' → ' : ' — no suggestions'}
      </span>
      {hint.tips.map((t) => (
        <button key={t} type="button" onMouseDown={keep} onClick={() => replace(t)}
          className="px-2 py-0.5 rounded-lg bg-brand-50 dark:bg-brand-600/20 text-brand-700 dark:text-brand-200 font-semibold hover:bg-brand-600 hover:text-white">
          {t}
        </button>
      ))}
      <button type="button" onMouseDown={keep} onClick={add} title="Add to dictionary" aria-label="Add to dictionary"
        className="ml-1 p-1 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-800 dark:hover:text-slate-100">
        <BookPlus size={14} />
      </button>
      <button type="button" onMouseDown={keep} onClick={ignore} title="Ignore" aria-label="Ignore this word"
        className="p-1 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-800 dark:hover:text-slate-100">
        <X size={14} />
      </button>
    </div>,
    document.body,
  );
}
