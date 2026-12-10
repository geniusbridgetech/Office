import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  X, Minus, Maximize2, Minimize2, Paperclip, Trash2, ChevronDown, Bold, Italic, Underline, Baseline, List, ListOrdered, Quote, Link2,
  RemoveFormatting, Type, Loader2, Clock, Send, Image as ImageIcon, Strikethrough, AlignLeft, AlignCenter, AlignRight, Undo2, Redo2, FileText, PenLine, Check, Settings,
} from 'lucide-react';
import DOMPurify from 'dompurify';
import { uploadFile, fileUrl, cx, iconBtn, Menu, Modal, Btn } from '../officeCommon';
import { api } from './mailAs';
import { ColorPalette } from '../Sheets/SheetEditor';
import Avatar from '../../GBTConnect/chat/Avatar';
import askText from '../../../Utils/askText';
import { spellingOn } from '../../../Utils/Spelling/spelling';

const EMAIL = /^[^\s@<>(),;:"\\[\]]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/;
export const addrText = (a) => (a.name ? `${a.name} <${a.address}>` : a.address);
const esc = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/* ------------------------------------------------------------------ recipients */
/** Adds the addresses typed in `raw` (comma, semicolon or space separated) to a recipient list. */
const addTyped = (value, raw, contacts) => {
  const parts = String(raw).split(/[,;\s]+(?=[^>]*(?:<|$))/).map((x) => x.trim()).filter(Boolean);
  const next = [...value];
  for (const p of parts) {
    const m = p.match(/^"?([^"<]*?)"?\s*<([^>]+)>$/);
    const address = (m ? m[2] : p).trim().toLowerCase();
    if (!address || next.some((v) => v.address === address)) continue;
    const known = contacts.find((c) => c.address === address);
    next.push({ address, name: m?.[1]?.trim() || known?.name || '', invalid: !EMAIL.test(address) });
  }
  return next;
};

function RecipientInput({ label, value, onChange, contacts, autoFocus, right }) {
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const inputRef = useRef(null);
  const q = text.trim().toLowerCase();
  const sugg = q ? contacts.filter((c) => !value.some((v) => v.address === c.address) && (`${c.name} ${c.address} ${c.department || ''}`.toLowerCase().includes(q))).slice(0, 7) : [];

  const add = (raw) => { onChange(addTyped(value, raw, contacts)); setText(''); };
  const pick = (c) => { onChange([...value, { address: c.address, name: c.name }]); setText(''); setOpen(false); inputRef.current?.focus(); };

  return (
    <div className="relative flex items-start gap-2 px-3 py-1 border-b border-slate-200 dark:border-slate-700 min-h-[38px]" onClick={() => inputRef.current?.focus()}>
      <span className="text-[14px] text-slate-500 pt-[7px] w-7 shrink-0">{label}</span>
      <div className="flex-1 min-w-0 flex flex-wrap items-center gap-1 py-0.5">
        {value.map((v) => (
          <span key={v.address} title={v.address}
            className={cx('inline-flex items-center gap-1 h-7 pl-1 pr-1.5 rounded-full text-[13px] border', v.invalid ? 'border-red-400 bg-red-50 text-red-700 dark:bg-red-950/40' : 'border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-white/5')}>
            <Avatar name={v.name || v.address} size="xs" />
            <span className="max-w-[200px] truncate">{v.name || v.address}</span>
            <button type="button" onClick={(e) => { e.stopPropagation(); onChange(value.filter((x) => x.address !== v.address)); }} aria-label={`Remove ${v.address}`} className="ml-0.5 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"><X size={13} /></button>
          </span>
        ))}
        <input ref={inputRef} value={text} autoFocus={autoFocus} data-recipients={label} aria-label={label === 'To' ? 'To recipients' : `${label} recipients`}
          onChange={(e) => { setText(e.target.value); setOpen(true); setHi(0); if (/[,;]$/.test(e.target.value)) add(e.target.value.slice(0, -1)); }}
          onKeyDown={(e) => {
            if (open && sugg.length && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); setHi((h) => (h + (e.key === 'ArrowDown' ? 1 : -1) + sugg.length) % sugg.length); return; }
            if ((e.key === 'Enter' || e.key === 'Tab') && open && sugg[hi] && q) { e.preventDefault(); pick(sugg[hi]); return; }
            if ((e.key === 'Enter' || e.key === ' ') && text.trim()) { e.preventDefault(); add(text); return; }
            if (e.key === 'Backspace' && !text && value.length) onChange(value.slice(0, -1));
            if (e.key === 'Escape') setOpen(false);
          }}
          onPaste={(e) => { const t = e.clipboardData.getData('text'); if (/[,;\n]/.test(t) || /@/.test(t)) { e.preventDefault(); add(t.replace(/\n/g, ',')); } }}
          onBlur={() => setTimeout(() => { setOpen(false); if (text.trim()) add(text); }, 150)}
          className="flex-1 min-w-[120px] h-7 bg-transparent outline-none text-[14px]" />
      </div>
      {right}
      {open && sugg.length > 0 && (
        <ul className="absolute z-[60] left-10 right-3 top-full mt-0.5 rounded-lg bg-white dark:bg-[#1e1c26] shadow-xl border border-slate-200 dark:border-slate-700 py-1 max-h-72 overflow-y-auto">
          {sugg.map((c, i) => (
            <li key={c.address}>
              <button type="button" onMouseDown={(e) => { e.preventDefault(); pick(c); }} onMouseEnter={() => setHi(i)}
                className={cx('w-full flex items-center gap-2.5 px-3 py-1.5 text-left cursor-pointer', i === hi ? 'bg-slate-100 dark:bg-white/10' : '')}>
                <Avatar name={c.name || c.address} size="sm" />
                <span className="min-w-0">
                  <span className="block text-[14px] font-bold truncate">{c.name || c.address}{c.internal ? <span className="ml-1.5 text-[11px] font-normal px-1 rounded bg-brand-50 dark:bg-brand-950 text-brand-700 dark:text-brand-300">GBT</span> : null}</span>
                  <span className="block text-[12px] text-slate-500 truncate">{c.address}{c.department ? ` · ${c.department}` : ''}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ editor */
export function MailEditor({ initialHtml, onChange, editorRef, onFiles, minHeight = 160, autoFocus, showBar = true }) {
  const ref = useRef(null);
  const [pop, setPop] = useState(null);
  const [state, setState] = useState({});
  useEffect(() => {
    if (ref.current) {
      ref.current.innerHTML = DOMPurify.sanitize(initialHtml || '<p><br></p>');
      if (editorRef) editorRef.current = ref.current;
      if (autoFocus) { ref.current.focus(); const r = document.createRange(); r.setStart(ref.current, 0); r.collapse(true); const s = window.getSelection(); s.removeAllRanges(); s.addRange(r); }
      try { document.execCommand('styleWithCSS', false, true); } catch { /* ignore */ }
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const q = (c) => { try { return document.queryCommandState(c); } catch { return false; } };
  const read = () => setState({ b: q('bold'), i: q('italic'), u: q('underline'), s: q('strikeThrough'), ul: q('insertUnorderedList'), ol: q('insertOrderedList') });
  const run = (cmd, val = null) => { ref.current.focus(); document.execCommand(cmd, false, val); onChange?.(); read(); };
  const link = async () => {
    const url = (await askText({ title: 'Add a link', label: 'Link', placeholder: 'https://…', okLabel: 'Add link' }) || '').trim();
    if (!url) return;
    const u = /^(https?:|mailto:)/i.test(url) ? url : `https://${url}`;
    ref.current.focus();
    if (window.getSelection().toString()) document.execCommand('createLink', false, u);
    else document.execCommand('insertHTML', false, `<a href="${u.replace(/"/g, '')}">${esc(url)}</a>&nbsp;`);
    onChange?.();
  };
  const b = (on) => cx(iconBtn, 'w-7 h-7', on && 'bg-slate-200 dark:bg-white/15');
  return (
    <div className="flex flex-col min-h-0 flex-1">
      <div ref={ref} contentEditable suppressContentEditableWarning role="textbox" aria-multiline="true" aria-label="Message body" spellCheck={spellingOn()}
        onInput={() => onChange?.()} onKeyUp={read} onMouseUp={read}
        onPaste={(e) => {
          const files = [...(e.clipboardData?.files || [])];
          if (files.length && onFiles) { e.preventDefault(); onFiles(files, true); return; }
          const html = e.clipboardData.getData('text/html');
          if (html) { e.preventDefault(); document.execCommand('insertHTML', false, DOMPurify.sanitize(html, { FORBID_TAGS: ['style', 'meta', 'link'], FORBID_ATTR: ['class', 'id'] })); onChange?.(); }
        }}
        onDrop={(e) => { const files = [...(e.dataTransfer?.files || [])]; if (files.length && onFiles) { e.preventDefault(); onFiles(files, false); } }}
        onKeyDown={(e) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); link(); } }}
        className="mail-compose doc-content flex-1 overflow-y-auto px-3 py-2 outline-none text-[14px] leading-[1.5] text-slate-900 dark:text-slate-100"
        style={{ minHeight }} />
      {showBar && (
        <div onMouseDown={(e) => e.preventDefault()} className="flex items-center gap-0.5 px-2 py-1 mx-2 mb-1 rounded-md bg-slate-100 dark:bg-white/5 overflow-x-auto" role="toolbar" aria-label="Text formatting">
          <button type="button" className={b()} onClick={() => run('undo')} aria-label="Undo"><Undo2 size={15} /></button>
          <button type="button" className={b()} onClick={() => run('redo')} aria-label="Redo"><Redo2 size={15} /></button>
          <span className="w-px h-4 bg-slate-300 dark:bg-slate-600 mx-1" />
          <select onChange={(e) => { run('fontName', e.target.value); }} defaultValue="" aria-label="Font" className="h-7 w-[92px] text-[12px] bg-transparent rounded cursor-pointer">
            <option value="" disabled>Sans Serif</option>{['Arial', 'Georgia', 'Times New Roman', 'Courier New', 'Verdana', 'Lato'].map((f) => <option key={f} value={f}>{f}</option>)}
          </select>
          <span className="relative">
            <button type="button" className={b()} onClick={() => setPop(pop === 'size' ? null : 'size')} aria-label="Text size"><Type size={15} /></button>
            {pop === 'size' && <Menu onClose={() => setPop(null)} className="left-0 bottom-8" items={[[2, 'Small'], [3, 'Normal'], [5, 'Large'], [6, 'Huge']].map(([v, l]) => ({ label: l, onClick: () => run('fontSize', String(v)) }))} />}
          </span>
          <button type="button" className={b(state.b)} onClick={() => run('bold')} aria-label="Bold"><Bold size={15} /></button>
          <button type="button" className={b(state.i)} onClick={() => run('italic')} aria-label="Italic"><Italic size={15} /></button>
          <button type="button" className={b(state.u)} onClick={() => run('underline')} aria-label="Underline"><Underline size={15} /></button>
          <button type="button" className={b(state.s)} onClick={() => run('strikeThrough')} aria-label="Strikethrough"><Strikethrough size={15} /></button>
          <span className="relative">
            <button type="button" className={b()} onClick={() => setPop(pop === 'color' ? null : 'color')} aria-label="Text color"><Baseline size={15} /></button>
            {pop === 'color' && <ColorPalette className="left-0 bottom-8" onPick={(c) => { run('foreColor', c || '#000000'); setPop(null); }} onClose={() => setPop(null)} />}
          </span>
          <span className="w-px h-4 bg-slate-300 dark:bg-slate-600 mx-1" />
          <button type="button" className={b()} onClick={() => run('justifyLeft')} aria-label="Align left"><AlignLeft size={15} /></button>
          <button type="button" className={b()} onClick={() => run('justifyCenter')} aria-label="Align center"><AlignCenter size={15} /></button>
          <button type="button" className={b()} onClick={() => run('justifyRight')} aria-label="Align right"><AlignRight size={15} /></button>
          <button type="button" className={b(state.ol)} onClick={() => run('insertOrderedList')} aria-label="Numbered list"><ListOrdered size={15} /></button>
          <button type="button" className={b(state.ul)} onClick={() => run('insertUnorderedList')} aria-label="Bulleted list"><List size={15} /></button>
          <button type="button" className={b()} onClick={() => run('formatBlock', '<blockquote>')} aria-label="Quote"><Quote size={15} /></button>
          <button type="button" className={b()} onClick={link} aria-label="Insert link"><Link2 size={15} /></button>
          <button type="button" className={b()} onClick={() => run('removeFormat')} aria-label="Remove formatting"><RemoveFormatting size={15} /></button>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ helpers for reply / forward */
const fmtDate = (d) => new Date(d).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
/** The signature as it sits in a message. dash: the "--" line Gmail puts above a signature. */
const sigInner = (sig, dash = true) => `${dash ? '-- <br>' : ''}${sig}`;
const sigBlock = (sig, dash = true) => (sig ? `<p><br></p><div class="gbt-signature">${sigInner(sig, dash)}</div>` : '');
/** The signature this mailbox uses for a new mail ('new') or for a reply / forward ('reply'): { id, html } or null. */
export const signatureFor = (settings, kind) => {
  const id = kind === 'new' ? settings?.sig_new : settings?.sig_reply;
  return (settings?.signatures || []).find((x) => x.id === id) || null;
};

export function buildCompose(mode, msg, { me, signature, beforeQuote = true }) {
  // Gmail: the signature goes under the quoted text, unless "before quoted text" is on (then without the "--" line)
  const top = beforeQuote ? sigBlock(signature, false) : '';
  const end = beforeQuote ? '' : sigBlock(signature, true);
  if (mode === 'new' || !msg) return { to: [], cc: [], bcc: [], subject: '', html: `<p><br></p>${sigBlock(signature)}` };
  const subj = msg.subject || '';
  const quote = `<p><br></p>${top}<p><br></p><div class="gmail_quote"><p>On ${esc(fmtDate(msg.date))}, ${esc(msg.from.name || msg.from.address)} &lt;${esc(msg.from.address)}&gt; wrote:</p><blockquote>${msg.html}</blockquote></div>${end}`;
  if (mode === 'forward') {
    return {
      to: [], cc: [], bcc: [], attachments: msg.attachments || [],
      subject: /^fwd?:/i.test(subj) ? subj : `Fwd: ${subj}`,
      html: `<p><br></p>${top}<p><br></p><div class="gmail_quote"><p>---------- Forwarded message ---------<br>From: <b>${esc(msg.from.name)}</b> &lt;${esc(msg.from.address)}&gt;<br>Date: ${esc(fmtDate(msg.date))}<br>Subject: ${esc(subj)}<br>To: ${esc(msg.to.map(addrText).join(', '))}${msg.cc?.length ? `<br>Cc: ${esc(msg.cc.map(addrText).join(', '))}` : ''}</p><p><br></p>${msg.html}</div>${end}`,
    };
  }
  const subject = /^re:/i.test(subj) ? subj : `Re: ${subj}`;
  const others = (list) => list.filter((a) => a.address !== me);
  let to = msg.mine ? msg.to : [msg.from];
  let cc = [];
  if (mode === 'replyAll') {
    to = msg.mine ? msg.to : [msg.from, ...others(msg.to)];
    cc = others(msg.cc || []);
  }
  const uniq = (l) => l.filter((a, i) => l.findIndex((b) => b.address === a.address) === i);
  return { to: uniq(to), cc: uniq(cc).filter((c) => !to.some((t) => t.address === c.address)), bcc: [], subject, html: quote, reply_to_message_id: msg.id };
}

const nextAt = (h, addDays = 0, weekday = null) => {
  const d = new Date();
  if (weekday != null) { const diff = (weekday - d.getDay() + 7) % 7 || 7; d.setDate(d.getDate() + diff); } else d.setDate(d.getDate() + addDays);
  d.setHours(h, 0, 0, 0);
  return d;
};
export const scheduleChoices = () => [
  { label: `Tomorrow morning`, at: nextAt(8, 1) },
  { label: `Tomorrow afternoon`, at: nextAt(13, 1) },
  { label: `Monday morning`, at: nextAt(8, 0, 1) },
];
const toLocalInput = (d) => { const p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };

/* ------------------------------------------------------------------ compose */
/**
 * variant 'floating' (bottom-right window) or 'inline' (reply under a conversation).
 * onSend(payload, { scheduled }) → the parent sends (with Undo).
 */
export default function Compose({ init, contacts, settings, onClose, onSend, variant = 'floating', toast }) {
  const [to, setTo] = useState(init.to || []);
  const [cc, setCc] = useState(init.cc || []);
  const [bcc, setBcc] = useState(init.bcc || []);
  const [showCc, setShowCc] = useState(!!(init.cc?.length || init.bcc?.length));
  const [subject, setSubject] = useState(init.subject || '');
  const [atts, setAtts] = useState(init.attachments || []);
  const [uploading, setUploading] = useState(0);
  const [draftId, setDraftId] = useState(init.draft_id || null);
  const [saved, setSaved] = useState('');
  const [min, setMin] = useState(false);
  const [max, setMax] = useState(false);
  const [bar, setBar] = useState(true);
  const [schedOpen, setSchedOpen] = useState(false);
  const [pickTime, setPickTime] = useState(null);
  const [busy, setBusy] = useState(false);
  const [sigOpen, setSigOpen] = useState(false);
  const [sigId, setSigId] = useState(init.signature_id ?? null);
  const editorRef = useRef(null);
  const fileRef = useRef(null);
  const dirty = useRef(false);
  const draftRef = useRef(init.draft_id || null);
  draftRef.current = draftId;

  // Signature menu: swap the signature in the message (above the quoted text in a reply, else at the end)
  const useSignature = (x) => {
    const ed = editorRef.current;
    if (!ed) return;
    let box = ed.querySelector('.gbt-signature');
    if (!x) { if (box) box.remove(); setSigId(''); touch(); return; }
    const quote = ed.querySelector('.gmail_quote');
    const before = !!quote && settings?.sig_before_quote !== false;
    if (!box) {
      box = document.createElement('div'); box.className = 'gbt-signature';
      if (before) ed.insertBefore(box, quote); else ed.appendChild(box);
    }
    box.innerHTML = DOMPurify.sanitize(sigInner(x.html, !before));
    setSigId(x.id); touch();
  };

  // An address still being typed (not yet a chip) counts too: pressing Send or closing right after typing must not lose it
  const sectionRef = useRef(null);
  const withTyped = useCallback(() => {
    const typed = (label) => sectionRef.current?.querySelector(`input[data-recipients="${label}"]`)?.value || '';
    return { to: addTyped(to, typed('To'), contacts), cc: addTyped(cc, typed('Cc'), contacts), bcc: addTyped(bcc, typed('Bcc'), contacts) };
  }, [to, cc, bcc, contacts]);

  const payload = useCallback((r = withTyped()) => ({
    to: r.to.map(addrText), cc: r.cc.map(addrText), bcc: r.bcc.map(addrText), subject,
    html: editorRef.current?.innerHTML || '', attachments: atts, reply_to_message_id: init.reply_to_message_id || null, draft_id: draftRef.current,
  }), [withTyped, subject, atts, init.reply_to_message_id]);

  const saveDraft = useCallback(async () => {
    if (!dirty.current) return;
    dirty.current = false;
    setSaved('Saving…');
    // a half-typed address is left out of the saved draft until it is a real address
    const w = withTyped();
    const valid = (l) => l.filter((x) => !x.invalid);
    const r = await api('saveMailDraft', payload({ to: valid(w.to), cc: valid(w.cc), bcc: valid(w.bcc) }));
    if (r?.error === 'False') { setDraftId(r.data.draft_id); draftRef.current = r.data.draft_id; setSaved('Draft saved'); } else setSaved('');
  }, [payload, withTyped]);

  const touch = () => { dirty.current = true; setSaved(''); clearTimeout(touch.t); touch.t = setTimeout(saveDraft, 2500); };
  const first = useRef(true);
  useEffect(() => { if (first.current) { first.current = false; return; } touch(); }, [to, cc, bcc, subject, atts]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => clearTimeout(touch.t), []); // eslint-disable-line react-hooks/exhaustive-deps

  const addFiles = async (files, inline) => {
    for (const f of files) {
      setUploading((n) => n + 1);
      try {
        const up = await uploadFile(f);
        if (inline && /^image\//.test(f.type)) {
          editorRef.current?.focus();
          document.execCommand('insertHTML', false, `<img src="${fileUrl(up.url)}" alt="${esc(f.name)}" style="max-width:100%">`);
        } else setAtts((a) => [...a, { ...up, type: f.type }]);
        touch();
      } catch (e) { toast.error(e.message || `Could not attach ${f.name}`); }
      setUploading((n) => n - 1);
    }
  };

  const send = async (scheduledAt) => {
    if (uploading) { toast.info('Wait for the attachments to finish uploading'); return; }
    const r = withTyped();
    const bad = [...r.to, ...r.cc, ...r.bcc].filter((a) => a.invalid);
    if (bad.length) { toast.error(`“${bad[0].address}” isn't a valid email address`); return; }
    if (!r.to.length && !r.cc.length && !r.bcc.length) { toast.error('Add at least one recipient'); return; }
    const text = editorRef.current?.innerText.trim() || '';
    if (!subject.trim() && !text && !window.confirm('Send this message without a subject or text?')) return;
    if (!subject.trim() && text && !window.confirm('Send this message without a subject?')) return;
    clearTimeout(touch.t);
    setBusy(true);
    const ok = await onSend({ ...payload(r), scheduled_at: scheduledAt ? scheduledAt.toISOString() : undefined }, { scheduled: !!scheduledAt });
    setBusy(false);
    if (ok !== false) onClose({ sent: true });
  };
  const discard = async () => {
    clearTimeout(touch.t);
    if (draftRef.current) await api('deleteMailDraft', { draft_id: draftRef.current });
    onClose({ discarded: true });
  };
  const close = async () => { clearTimeout(touch.t); await saveDraft(); onClose({ saved: !!draftRef.current }); };

  const title = subject || (init.reply_to_message_id ? 'Reply' : 'New message');
  const floating = variant === 'floating';
  const frame = floating
    ? cx('fixed z-[700] bg-white dark:bg-[#1e1c26] shadow-2xl border border-slate-300 dark:border-slate-600 flex flex-col',
      max ? 'inset-4 sm:inset-10 rounded-xl' : min ? 'right-4 bottom-0 w-[300px] rounded-t-xl' : 'inset-0 sm:inset-auto sm:right-4 sm:bottom-0 sm:w-[560px] sm:h-[min(620px,calc(100vh-80px))] sm:rounded-t-xl')
    : 'mt-3 rounded-xl border border-slate-300 dark:border-slate-600 shadow-sm bg-white dark:bg-[#1e1c26] flex flex-col min-h-[300px]';

  return (
    <section ref={sectionRef} className={frame} aria-label={title} onKeyDown={(e) => { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); send(); } if (e.key === 'Escape' && floating && !max) { e.stopPropagation(); close(); } }}>
      {floating && (
        <header className="flex items-center gap-1 h-10 pl-4 pr-1 rounded-t-xl bg-[#f2f6fc] dark:bg-[#2a2d31] cursor-pointer shrink-0" onClick={() => min && setMin(false)}>
          <h2 className="flex-1 min-w-0 truncate text-[14px] font-bold">{title}</h2>
          <button type="button" className={iconBtn} onClick={(e) => { e.stopPropagation(); setMin((m) => !m); setMax(false); }} aria-label={min ? 'Restore' : 'Minimize'}><Minus size={16} /></button>
          <button type="button" className={cx(iconBtn, 'hidden sm:inline-flex')} onClick={(e) => { e.stopPropagation(); setMax((m) => !m); setMin(false); }} aria-label={max ? 'Exit full screen' : 'Full screen'}>{max ? <Minimize2 size={15} /> : <Maximize2 size={15} />}</button>
          <button type="button" className={iconBtn} onClick={(e) => { e.stopPropagation(); close(); }} aria-label="Save and close"><X size={17} /></button>
        </header>
      )}
      {!min && (
        <>
          <RecipientInput label="To" value={to} onChange={setTo} contacts={contacts} autoFocus={!init.reply_to_message_id && !to.length}
            right={!showCc && <button type="button" onClick={() => setShowCc(true)} className="text-[13px] text-slate-600 dark:text-slate-300 hover:underline pt-[7px] cursor-pointer">Cc Bcc</button>} />
          {showCc && <RecipientInput label="Cc" value={cc} onChange={setCc} contacts={contacts} />}
          {showCc && <RecipientInput label="Bcc" value={bcc} onChange={setBcc} contacts={contacts} />}
          <input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Subject" aria-label="Subject"
            className="h-10 px-3 border-b border-slate-200 dark:border-slate-700 bg-transparent outline-none text-[14px]" />
          <div className="flex-1 min-h-0 flex flex-col" onDragOver={(e) => e.preventDefault()}>
            <MailEditor initialHtml={init.html} editorRef={editorRef} onChange={touch} onFiles={addFiles} showBar={bar} autoFocus={!!init.reply_to_message_id || to.length > 0} minHeight={floating ? 120 : 140} />
            {(atts.length > 0 || uploading > 0) && (
              <ul className="px-3 pb-2 flex flex-wrap gap-2">
                {atts.map((a, i) => (
                  <li key={a.url} className="flex items-center gap-2 h-9 pl-2 pr-1 rounded-lg bg-slate-100 dark:bg-white/5 text-[13px] max-w-[260px]">
                    <FileText size={15} className="text-slate-500 shrink-0" />
                    <a href={fileUrl(a.url)} target="_blank" rel="noreferrer" className="font-bold truncate text-[#2563c9] dark:text-[#0891b2]">{a.name}</a>
                    <span className="text-slate-500 shrink-0">({a.size})</span>
                    <button type="button" className={cx(iconBtn, 'w-6 h-6')} onClick={() => { setAtts((x) => x.filter((_, j) => j !== i)); }} aria-label={`Remove ${a.name}`}><X size={13} /></button>
                  </li>
                ))}
                {uploading > 0 && <li className="flex items-center gap-2 h-9 px-3 rounded-lg bg-slate-100 dark:bg-white/5 text-[13px]"><Loader2 size={14} className="animate-spin" /> Uploading…</li>}
              </ul>
            )}
          </div>
          <footer className="flex items-center gap-1 px-3 py-2 shrink-0">
            <div className="relative inline-flex rounded-full overflow-visible">
              <button type="button" onClick={() => send()} disabled={busy}
                className="h-9 pl-5 pr-4 rounded-l-full bg-[#0b57d0] hover:bg-[#0a4dbb] text-white text-[14px] font-bold cursor-pointer disabled:opacity-60 inline-flex items-center gap-2">
                {busy ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />} Send
              </button>
              <button type="button" onClick={() => setSchedOpen((o) => !o)} aria-label="Schedule send" title="Schedule send"
                className="h-9 w-8 rounded-r-full bg-[#0b57d0] hover:bg-[#0a4dbb] text-white border-l border-white/30 cursor-pointer inline-flex items-center justify-center"><ChevronDown size={15} /></button>
              {schedOpen && (
                <Menu onClose={() => setSchedOpen(false)} className="left-0 bottom-11" items={[
                  { header: 'Schedule send' },
                  ...scheduleChoices().map((c) => ({ label: `${c.label} · ${c.at.toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}`, icon: Clock, onClick: () => send(c.at) })),
                  { label: 'Pick date & time', icon: Clock, onClick: () => setPickTime(toLocalInput(nextAt(9, 1))) },
                ]} />
              )}
            </div>
            <button type="button" className={cx(iconBtn, bar && 'bg-slate-100 dark:bg-white/10')} onClick={() => setBar((b) => !b)} aria-label="Formatting options" title="Formatting options"><Type size={17} /></button>
            <button type="button" className={iconBtn} onClick={() => fileRef.current?.click()} aria-label="Attach files" title="Attach files"><Paperclip size={17} /></button>
            <button type="button" className={iconBtn} onClick={() => { const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*'; i.onchange = () => addFiles([...i.files], true); i.click(); }} aria-label="Insert photo" title="Insert photo"><ImageIcon size={17} /></button>
            {(settings?.signatures || []).length > 0 && (
              <span className="relative">
                <button type="button" className={cx(iconBtn, sigOpen && 'bg-slate-100 dark:bg-white/10')} onClick={() => setSigOpen((o) => !o)} aria-haspopup="menu" aria-label="Insert signature" title="Insert signature"><PenLine size={17} /></button>
                {sigOpen && (
                  <Menu onClose={() => setSigOpen(false)} className="left-0 bottom-9" items={[
                    { header: 'Signature' },
                    ...settings.signatures.map((x) => ({ label: x.name, icon: sigId === x.id ? Check : undefined, onClick: () => useSignature(x) })),
                    { label: 'No signature', icon: sigId === '' ? Check : undefined, onClick: () => useSignature(null) },
                    { label: 'Manage signatures', icon: Settings, onClick: () => window.dispatchEvent(new Event('gbt_mail_settings')) },
                  ]} />
                )}
              </span>
            )}
            <input ref={fileRef} type="file" multiple className="hidden" onChange={(e) => { addFiles([...e.target.files], false); e.target.value = ''; }} />
            <span className="flex-1 text-right text-[12px] text-slate-500 pr-1">{saved}</span>
            <button type="button" className={iconBtn} onClick={discard} aria-label="Discard draft" title="Discard draft"><Trash2 size={17} /></button>
            {!floating && <button type="button" className={iconBtn} onClick={close} aria-label="Close reply" title="Close"><X size={17} /></button>}
          </footer>
        </>
      )}
      {pickTime && (
        <Modal title="Pick date & time" onClose={() => setPickTime(null)} footer={<><Btn onClick={() => setPickTime(null)}>Cancel</Btn><Btn primary onClick={() => { const d = new Date(pickTime); if (Number.isNaN(d.getTime()) || d < new Date()) { toast.error('Choose a time in the future'); return; } setPickTime(null); send(d); }}>Schedule send</Btn></>}>
          <input type="datetime-local" value={pickTime} min={toLocalInput(new Date())} onChange={(e) => setPickTime(e.target.value)}
            className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c]" />
          {settings?.address && <p className="mt-2 text-[13px] text-slate-500">Sent from {settings.address}</p>}
        </Modal>
      )}
    </section>
  );
}
