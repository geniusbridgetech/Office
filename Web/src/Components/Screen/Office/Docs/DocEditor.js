import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import DOMPurify from 'dompurify';
import {
  Undo2, Redo2, Printer, Bold, Italic, Underline, Strikethrough, Baseline, Highlighter, Link2, Image as ImageIcon, AlignLeft, AlignCenter,
  AlignRight, AlignJustify, List, ListOrdered, ListChecks, IndentDecrease, IndentIncrease, RemoveFormatting, Table as TableIcon, Minus, ChevronDown,
  Superscript, Subscript, Search, X, Loader2, ExternalLink, Pencil, Trash2, Plus, Copy, Download, Share2, FileText, PanelLeft, SeparatorHorizontal,
  Quote, Code, Calendar, Type, Upload,
} from 'lucide-react';
import { useToast } from '../../../context/ToastContext';
import {
  api, createOfficeFile, copyOfficeFile, useOfficeFile, Floating, TitleBar, MenuBarButton, Menu, ShareDialog, Modal, Btn, cx, iconBtn, uploadFile, fileUrl, kindInfo, SaveState,
} from '../officeCommon';
import { ColorPalette, FileError } from '../Sheets/SheetEditor';
import { cleanHtml, exportDocx, docPrintHtml, importDocFile, downloadDoc } from './docFiles';
import askText from '../../../Utils/askText';
import { spellingOn } from '../../../Utils/Spelling/spelling';

const FONTS = ['Arial', 'Lato', 'Calibri', 'Cambria', 'Georgia', 'Times New Roman', 'Garamond', 'Verdana', 'Trebuchet MS', 'Courier New', 'Comic Sans MS'];
const SIZES = [8, 9, 10, 11, 12, 14, 18, 24, 30, 36, 48, 60, 72];
const STYLES = [['p', 'Normal text'], ['h1', 'Heading 1'], ['h2', 'Heading 2'], ['h3', 'Heading 3'], ['h4', 'Heading 4'], ['blockquote', 'Quote'], ['pre', 'Code']];
const PAGE = { A4: { w: 794, h: 1123 }, Letter: { w: 816, h: 1056 } };

const exec = (cmd, val = null) => document.execCommand(cmd, false, val);
const BLOCKS = 'P,H1,H2,H3,H4,H5,H6,LI,BLOCKQUOTE,PRE,DIV,TD,TH';

export default function DocEditor({ id }) {
  const toast = useToast();
  const navigate = useNavigate();
  const ed = useRef(null);
  const [ready, setReady] = useState(false);
  const [fmt, setFmt] = useState({});
  const [pop, setPop] = useState(null);
  const [share, setShare] = useState(false);
  const [linkDlg, setLinkDlg] = useState(null);
  const [linkTip, setLinkTip] = useState(null);
  const [imgSel, setImgSel] = useState(null);
  const [tableTip, setTableTip] = useState(null);
  const [findOpen, setFindOpen] = useState(false);
  const [count, setCount] = useState(null);
  const [outline, setOutline] = useState(() => localStorage.getItem('docOutline') === '1');
  const [heads, setHeads] = useState([]);
  const [zoom, setZoom] = useState(1);
  const [pageDlg, setPageDlg] = useState(false);
  const [page, setPage] = useState({ size: 'A4', margin: 72 });
  const [conflict, setConflict] = useState(null);
  const [words, setWords] = useState(0);
  const lastLocal = useRef(0);
  const savedRange = useRef(null);
  const imgInput = useRef(null);
  const importRef = useRef(null);

  const live = useOfficeFile(id, {
    onRemote: (p) => {
      if (!p.content || !ed.current) return;
      if (Date.now() - lastLocal.current < 1500) { setConflict({ content: p.content, by: p.by_name }); return; }
      replaceKeepingCaret(p.content.html);
      if (p.content.page) setPage(p.content.page);
    },
  });
  const { file, canEdit } = live;
  live.onConflict((data) => { if (data?.content) setConflict({ content: data.content, by: 'Someone' }); });

  useEffect(() => {
    if (file?.content && !ready && ed.current) {
      ed.current.innerHTML = cleanHtml(file.content.html);
      setPage(file.content.page || { size: 'A4', margin: 72 });
      setReady(true);
      refreshMeta();
      try { exec('styleWithCSS', true); exec('defaultParagraphSeparator', 'p'); } catch { /* old browsers */ }
      if (canEdit) setTimeout(() => ed.current?.focus(), 50);
    }
  }); // eslint-disable-line react-hooks/exhaustive-deps

  const replaceKeepingCaret = (html) => {
    const el = ed.current;
    const offset = caretOffset(el);
    el.innerHTML = cleanHtml(html);
    if (offset != null && document.activeElement === el) setCaretOffset(el, offset);
    refreshMeta();
  };

  const contentNow = () => ({ html: ed.current.innerHTML, page });
  const changed = useCallback(() => {
    if (!canEdit || !ed.current) return;
    lastLocal.current = Date.now();
    live.saveFull({ html: ed.current.innerHTML, page }, 900);
    clearTimeout(changed.t);
    changed.t = setTimeout(refreshMeta, 400);
  }, [canEdit, live, page]); // eslint-disable-line react-hooks/exhaustive-deps

  const refreshMeta = () => {
    const el = ed.current;
    if (!el) return;
    setHeads([...el.querySelectorAll('h1,h2,h3')].map((h, i) => ({ i, level: +h.tagName[1], text: h.textContent.trim() || '(empty heading)', el: h })));
    setWords((el.innerText.match(/\S+/g) || []).length);
  };

  /* ------------------------------------------------ selection state for the toolbar */
  const readFormat = useCallback(() => {
    const sel = window.getSelection();
    if (!sel?.rangeCount || !ed.current?.contains(sel.anchorNode)) return;
    savedRange.current = sel.getRangeAt(0).cloneRange();
    const node = sel.anchorNode.nodeType === 3 ? sel.anchorNode.parentElement : sel.anchorNode;
    const cs = window.getComputedStyle(node);
    const block = node.closest(BLOCKS);
    const q = (c) => { try { return document.queryCommandState(c); } catch { return false; } };
    setFmt({
      bold: q('bold'), italic: q('italic'), underline: q('underline'), strike: q('strikeThrough'), sup: q('superscript'), sub: q('subscript'),
      ul: q('insertUnorderedList'), ol: q('insertOrderedList'), check: !!node.closest('ul.checklist'),
      align: cs.textAlign === 'start' ? 'left' : cs.textAlign,
      block: (node.closest('h1,h2,h3,h4,blockquote,pre')?.tagName || 'P').toLowerCase(),
      font: cs.fontFamily.split(',')[0].replace(/['"]/g, ''),
      size: Math.round(parseFloat(cs.fontSize) * 0.75),
      color: cs.color, line: block?.style.lineHeight || '',
    });
    const a = node.closest('a');
    setLinkTip(a && ed.current.contains(a) ? { a, href: a.getAttribute('href'), rect: a.getBoundingClientRect() } : null);
    const td = node.closest('td,th');
    setTableTip(td && ed.current.contains(td) ? { td, rect: td.closest('table').getBoundingClientRect() } : null);
  }, []);

  useEffect(() => {
    document.addEventListener('selectionchange', readFormat);
    return () => document.removeEventListener('selectionchange', readFormat);
  }, [readFormat]);

  const restore = () => {
    const el = ed.current;
    el.focus({ preventScroll: true });
    const r = savedRange.current;
    if (r && el.contains(r.startContainer)) { const s = window.getSelection(); s.removeAllRanges(); s.addRange(r); }
  };
  const run = (cmd, val) => { if (!canEdit) return; restore(); exec(cmd, val); changed(); readFormat(); };

  const setBlock = (tag) => {
    if (!canEdit) return;
    restore();
    exec('formatBlock', `<${tag}>`);
    changed(); readFormat();
  };
  const setFontSize = (pt) => {
    if (!canEdit) return;
    restore();
    exec('fontSize', '7');
    ed.current.querySelectorAll('font[size="7"], span[style*="xxx-large"]').forEach((n) => {
      if (n.tagName === 'FONT') { const s = document.createElement('span'); s.style.fontSize = `${pt}pt`; s.innerHTML = n.innerHTML; n.replaceWith(s); } else n.style.fontSize = `${pt}pt`;
    });
    changed(); readFormat();
  };
  const setFont = (name) => { if (!canEdit) return; restore(); exec('fontName', name); changed(); readFormat(); };
  const blocksInSelection = () => {
    const sel = window.getSelection();
    if (!sel.rangeCount) return [];
    const r = sel.getRangeAt(0);
    const all = [...ed.current.querySelectorAll('p,h1,h2,h3,h4,h5,h6,li,blockquote,pre')];
    const hit = all.filter((b) => r.intersectsNode(b));
    if (!hit.length) { const n = (sel.anchorNode.nodeType === 3 ? sel.anchorNode.parentElement : sel.anchorNode).closest(BLOCKS); if (n) hit.push(n); }
    return hit;
  };
  const setLineHeight = (v) => { if (!canEdit) return; restore(); blocksInSelection().forEach((b) => { b.style.lineHeight = v; }); changed(); readFormat(); };
  const toggleChecklist = () => {
    if (!canEdit) return;
    restore();
    const node = window.getSelection().anchorNode;
    const el = node?.nodeType === 3 ? node.parentElement : node;
    let ul = el?.closest('ul');
    if (ul && ul.classList.contains('checklist')) { ul.classList.remove('checklist'); exec('insertUnorderedList'); }
    else {
      if (!ul) { exec('insertUnorderedList'); const n2 = window.getSelection().anchorNode; ul = (n2?.nodeType === 3 ? n2.parentElement : n2)?.closest('ul'); }
      ul?.classList.add('checklist');
    }
    changed(); readFormat();
  };

  const insertHtml = (html) => { if (!canEdit) return; restore(); exec('insertHTML', html); changed(); };
  const insertTable = (rows, cols) => {
    const td = '<td><br></td>'.repeat(cols);
    insertHtml(`<table><tbody>${`<tr>${td}</tr>`.repeat(rows)}</tbody></table><p><br></p>`);
  };
  const tableOp = (op) => {
    const td = tableTip?.td;
    if (!td || !canEdit) return;
    const tr = td.parentElement; const table = td.closest('table');
    const idx = [...tr.children].indexOf(td);
    const blank = (tag = 'td') => { const c = document.createElement(tag); c.innerHTML = '<br>'; return c; };
    if (op === 'rowAbove' || op === 'rowBelow') { const n = document.createElement('tr'); [...tr.children].forEach((c) => n.appendChild(blank(c.tagName.toLowerCase()))); tr.parentElement.insertBefore(n, op === 'rowAbove' ? tr : tr.nextSibling); }
    if (op === 'colLeft' || op === 'colRight') table.querySelectorAll('tr').forEach((row) => { const ref = row.children[idx]; const c = blank(ref?.tagName.toLowerCase() || 'td'); row.insertBefore(c, op === 'colLeft' ? ref : ref?.nextSibling || null); });
    if (op === 'delRow') { if (table.querySelectorAll('tr').length <= 1) table.remove(); else tr.remove(); }
    if (op === 'delCol') { const rows = table.querySelectorAll('tr'); if (rows[0].children.length <= 1) table.remove(); else rows.forEach((row) => row.children[idx]?.remove()); }
    if (op === 'delTable') table.remove();
    if (op === 'header') { const first = table.querySelector('tr'); [...first.children].forEach((c) => { const n = document.createElement(c.tagName === 'TH' ? 'td' : 'th'); n.innerHTML = c.innerHTML; c.replaceWith(n); }); }
    setTableTip(null);
    changed();
  };

  const addImages = async (files) => {
    if (!canEdit) return;
    for (const f of files) {
      if (!/^image\//.test(f.type)) continue;
      try {
        const up = await uploadFile(f);
        restore();
        exec('insertHTML', `<img src="${fileUrl(up.url)}" alt="${f.name.replace(/"/g, '')}" style="width:${Math.min(100, 60)}%">`);
        changed();
      } catch (e) { toast.error(e.message); }
    }
  };

  /* ------------------------------------------------ events in the page */
  const onPaste = (e) => {
    if (!canEdit) return;
    const files = [...(e.clipboardData?.files || [])];
    if (files.some((f) => /^image\//.test(f.type))) { e.preventDefault(); addImages(files); return; }
    const html = e.clipboardData.getData('text/html');
    if (html) {
      e.preventDefault();
      const clean = DOMPurify.sanitize(html.replace(/<!--[\s\S]*?-->/g, ''), {
        ALLOWED_TAGS: ['p', 'br', 'b', 'strong', 'i', 'em', 'u', 's', 'sub', 'sup', 'span', 'a', 'h1', 'h2', 'h3', 'h4', 'ul', 'ol', 'li', 'blockquote', 'pre', 'code', 'table', 'thead', 'tbody', 'tr', 'td', 'th', 'img', 'hr'],
        ALLOWED_ATTR: ['href', 'src', 'alt', 'colspan', 'rowspan', 'style'],
      }).replace(/style="[^"]*"/g, (s) => {
        // keep only simple formatting from pasted styles
        const keep = (s.match(/(font-weight|font-style|text-decoration|color|text-align):[^;"]+/g) || []).join(';');
        return keep ? `style="${keep}"` : '';
      });
      exec('insertHTML', clean);
      changed();
    }
  };
  const onDrop = (e) => {
    const files = [...(e.dataTransfer?.files || [])];
    if (files.length) { e.preventDefault(); addImages(files); }
  };
  const onClick = (e) => {
    const t = e.target;
    if (t.tagName === 'IMG') { setImgSel({ img: t, rect: t.getBoundingClientRect() }); return; }
    setImgSel(null);
    const li = t.closest?.('ul.checklist > li');
    if (li && canEdit && e.clientX < li.getBoundingClientRect().left + 4) { li.classList.toggle('checked'); changed(); }
    if (t.closest?.('a') && (e.metaKey || e.ctrlKey)) window.open(t.closest('a').href, '_blank', 'noopener');
  };
  const onKeyDown = (e) => {
    const mod = e.metaKey || e.ctrlKey;
    const k = e.key.toLowerCase();
    if (mod && k === 'k') { e.preventDefault(); openLink(); return; }
    if (mod && (k === 'f' || k === 'h')) { e.preventDefault(); setFindOpen(true); return; }
    if (mod && k === 'p') { e.preventDefault(); print(); return; }
    if (mod && k === 's') { e.preventDefault(); live.flush(); return; }
    if (mod && k === 'enter') { e.preventDefault(); insertHtml('<hr data-page-break="1" class="page-break"><p><br></p>'); return; }
    if (mod && e.shiftKey && k === '7') { e.preventDefault(); run('insertOrderedList'); return; }
    if (mod && e.shiftKey && k === '8') { e.preventDefault(); run('insertUnorderedList'); return; }
    if (mod && e.shiftKey && k === '9') { e.preventDefault(); toggleChecklist(); return; }
    if (mod && e.altKey && /^[0-4]$/.test(k)) { e.preventDefault(); setBlock(k === '0' ? 'p' : `h${k}`); return; }
    if (mod && e.key === '\\') { e.preventDefault(); run('removeFormat'); return; }
    if (mod && e.shiftKey && (k === '.' || k === '>')) { e.preventDefault(); setFontSize(Math.min(96, (fmt.size || 11) + 1)); return; }
    if (mod && e.shiftKey && (k === ',' || k === '<')) { e.preventDefault(); setFontSize(Math.max(6, (fmt.size || 11) - 1)); return; }
    if (e.key === 'Tab') {
      e.preventDefault();
      const n = window.getSelection().anchorNode;
      const inList = (n?.nodeType === 3 ? n.parentElement : n)?.closest('li');
      const td = (n?.nodeType === 3 ? n.parentElement : n)?.closest('td,th');
      if (td) {
        const cellsAll = [...td.closest('table').querySelectorAll('td,th')];
        const next = cellsAll[cellsAll.indexOf(td) + (e.shiftKey ? -1 : 1)];
        if (next) { const r = document.createRange(); r.selectNodeContents(next); r.collapse(false); const s = window.getSelection(); s.removeAllRanges(); s.addRange(r); }
        return;
      }
      if (inList) exec(e.shiftKey ? 'outdent' : 'indent');
      else if (!e.shiftKey) exec('insertHTML', '&emsp;');
      changed();
    }
  };

  const openLink = () => {
    restore();
    const sel = window.getSelection();
    const node = sel.anchorNode?.nodeType === 3 ? sel.anchorNode.parentElement : sel.anchorNode;
    const a = node?.closest?.('a');
    setLinkDlg({ text: a ? a.textContent : sel.toString(), url: a?.getAttribute('href') || '', a });
  };
  const applyLink = () => {
    let url = linkDlg.url.trim();
    if (url && !/^(https?:|mailto:|tel:|#)/i.test(url)) url = /@/.test(url) && !url.includes('/') ? `mailto:${url}` : `https://${url}`;
    restore();
    if (linkDlg.a) {
      if (!url) linkDlg.a.replaceWith(...linkDlg.a.childNodes);
      else { linkDlg.a.setAttribute('href', url); if (linkDlg.text && linkDlg.text !== linkDlg.a.textContent) linkDlg.a.textContent = linkDlg.text; }
    } else if (url) {
      const sel = window.getSelection();
      if (sel.toString()) exec('createLink', url);
      else exec('insertHTML', `<a href="${url.replace(/"/g, '&quot;')}">${(linkDlg.text || url).replace(/</g, '&lt;')}</a>&nbsp;`);
      ed.current.querySelectorAll('a:not([target])').forEach((a) => { a.target = '_blank'; a.rel = 'noopener noreferrer'; });
    }
    setLinkDlg(null);
    changed();
  };

  const print = () => {
    const w = window.open('', '_blank');
    if (!w) { toast.error('Allow pop-ups to print'); return; }
    w.document.write(docPrintHtml(file.title, contentNow()));
    w.document.close();
  };
  const savePage = (p) => { setPage(p); if (canEdit) { lastLocal.current = Date.now(); live.saveFull({ html: ed.current.innerHTML, page: p }, 200); } };

  const importInto = async (f) => {
    try {
      const content = await importDocFile(f);
      const r = await createOfficeFile({ kind: 'doc', title: f.name.replace(/\.[^.]+$/, ''), content });
      if (r?.error !== 'False') throw new Error(r?.message);
      navigate(`/Docs/${r.data.id}`); window.location.reload();
    } catch (e) { toast.error(e.message || 'Could not open that file'); }
  };

  const K = kindInfo('doc');
  const menus = (
    <>
      <MenuBarButton label="File" items={[
        { label: 'New document', icon: Plus, onClick: async () => { const r = await api('createOfficeFile', { kind: 'doc' }); if (r?.data?.id) { navigate(`/Docs/${r.data.id}`); window.location.reload(); } } },
        { label: 'Open…', icon: FileText, onClick: () => navigate('/Docs') },
        { label: 'Import a file (.docx, .txt, .html, .md)…', icon: Upload, onClick: () => importRef.current?.click() },
        { label: 'Make a copy', icon: Copy, onClick: async () => { live.flush(); const r = await copyOfficeFile(id); if (r?.data?.id) { toast.success('Copy made'); navigate(`/Docs/${r.data.id}`); window.location.reload(); } } },
        { divider: true },
        { label: 'Share', icon: Share2, onClick: () => setShare(true) },
        { header: 'Download' },
        { label: 'Microsoft Word (.docx)', icon: Download, onClick: () => exportDocx(contentNow(), file.title).catch((e) => toast.error(e.message || 'Download failed')) },
        { label: 'PDF document (print to PDF)', icon: Printer, onClick: print },
        { label: 'Web page (.html)', icon: Download, onClick: () => downloadDoc({ title: file.title, content: contentNow() }, 'html') },
        { label: 'Plain text (.txt)', icon: Download, onClick: () => downloadDoc({ title: file.title, content: contentNow() }, 'txt') },
        { divider: true },
        { label: 'Page setup', icon: FileText, disabled: !canEdit, onClick: () => setPageDlg(true) },
        { label: 'Print', icon: Printer, shortcut: '⌘P', onClick: print },
        { divider: true },
        { label: file?.role === 'owner' ? 'Move to trash' : 'Remove from my files', icon: Trash2, danger: true, onClick: async () => { if (!window.confirm('Move this document to the trash?')) return; await api('trashOfficeFile', { id, trashed: true }); navigate('/Docs'); } },
      ]} />
      <MenuBarButton label="Edit" items={[
        { label: 'Undo', icon: Undo2, shortcut: '⌘Z', disabled: !canEdit, onClick: () => run('undo') },
        { label: 'Redo', icon: Redo2, shortcut: '⌘Y', disabled: !canEdit, onClick: () => run('redo') },
        { divider: true },
        { label: 'Select all', shortcut: '⌘A', onClick: () => { ed.current.focus(); exec('selectAll'); } },
        { label: 'Find and replace', icon: Search, shortcut: '⌘H', onClick: () => setFindOpen(true) },
      ]} />
      <MenuBarButton label="View" items={[
        { label: 'Show outline', icon: PanelLeft, checked: outline, onClick: () => { setOutline((o) => { try { localStorage.setItem('docOutline', o ? '0' : '1'); } catch { /* ignore */ } return !o; }); } },
        { divider: true },
        ...[0.75, 0.9, 1, 1.25, 1.5].map((z) => ({ label: `Zoom ${Math.round(z * 100)}%`, checked: zoom === z, onClick: () => setZoom(z) })),
      ]} />
      <MenuBarButton label="Insert" items={[
        { label: 'Image from your computer', icon: ImageIcon, disabled: !canEdit, onClick: () => imgInput.current?.click() },
        { label: 'Image from a link', icon: ImageIcon, disabled: !canEdit, onClick: async () => { const u = await askText({ title: 'Image from a link', label: 'Image link', placeholder: 'https://…', okLabel: 'Insert' }); if (u && /^https?:\/\//i.test(u.trim())) insertHtml(`<img src="${u.trim().replace(/"/g, '')}" style="width:60%">`); } },
        { label: 'Table (3 × 3)', icon: TableIcon, disabled: !canEdit, onClick: () => insertTable(3, 3) },
        { label: 'Link', icon: Link2, shortcut: '⌘K', disabled: !canEdit, onClick: openLink },
        { label: 'Horizontal line', icon: Minus, disabled: !canEdit, onClick: () => run('insertHorizontalRule') },
        { label: 'Page break', icon: SeparatorHorizontal, shortcut: '⌘↵', disabled: !canEdit, onClick: () => insertHtml('<hr data-page-break="1" class="page-break"><p><br></p>') },
        { label: 'Checklist', icon: ListChecks, disabled: !canEdit, onClick: toggleChecklist },
        { label: 'Today’s date', icon: Calendar, disabled: !canEdit, onClick: () => insertHtml(new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })) },
      ]} />
      <MenuBarButton label="Format" items={[
        { header: 'Text' },
        { label: 'Bold', icon: Bold, shortcut: '⌘B', disabled: !canEdit, onClick: () => run('bold') },
        { label: 'Italic', icon: Italic, shortcut: '⌘I', disabled: !canEdit, onClick: () => run('italic') },
        { label: 'Underline', icon: Underline, shortcut: '⌘U', disabled: !canEdit, onClick: () => run('underline') },
        { label: 'Strikethrough', icon: Strikethrough, disabled: !canEdit, onClick: () => run('strikeThrough') },
        { label: 'Superscript', icon: Superscript, disabled: !canEdit, onClick: () => run('superscript') },
        { label: 'Subscript', icon: Subscript, disabled: !canEdit, onClick: () => run('subscript') },
        { header: 'Paragraph style' },
        ...STYLES.map(([t, l]) => ({ label: l, checked: fmt.block === t, disabled: !canEdit, onClick: () => setBlock(t) })),
        { header: 'Line spacing' },
        ...[['1', 'Single'], ['1.15', '1.15'], ['1.5', '1.5'], ['2', 'Double']].map(([v, l]) => ({ label: l, checked: fmt.line === v, disabled: !canEdit, onClick: () => setLineHeight(v) })),
        { divider: true },
        { label: 'Clear formatting', icon: RemoveFormatting, shortcut: '⌘\\', disabled: !canEdit, onClick: () => run('removeFormat') },
      ]} />
      <MenuBarButton label="Tools" items={[
        { label: 'Word count', icon: Type, onClick: () => { const t = ed.current.innerText; setCount({ words: (t.match(/\S+/g) || []).length, chars: t.replace(/\n/g, '').length, noSpace: t.replace(/\s/g, '').length, paras: ed.current.querySelectorAll('p,li,h1,h2,h3,h4').length, pages: Math.max(1, Math.ceil(ed.current.scrollHeight / (PAGE[page.size]?.h || 1123))) }); } },
        { label: 'Find and replace', icon: Search, onClick: () => setFindOpen(true) },
      ]} />
    </>
  );

  if (live.error) return <FileError message={live.error} />;
  const dim = PAGE[page.size] || PAGE.A4;
  const tb = (on) => cx(iconBtn, 'w-7 h-7 shrink-0', on && 'bg-[#d3e3fd] dark:bg-[#1d3a5c] text-[#0b57d0] dark:text-white');
  const Sep = () => <span className="w-px h-5 bg-slate-300 dark:bg-slate-600 mx-1 shrink-0" />;
  const keep = (e) => e.preventDefault(); // toolbar clicks must not steal the text selection

  return (
    <div className="h-full min-h-0 flex flex-col bg-white dark:bg-[#16151c]">
      <TitleBar kind="doc" live={live} menus={menus} onShare={() => setShare(true)} />
      <input ref={imgInput} type="file" accept="image/*" multiple className="hidden" onChange={(e) => { addImages([...e.target.files]); e.target.value = ''; }} />
      <input ref={importRef} type="file" accept={K.accept} className="hidden" onChange={(e) => e.target.files?.[0] && importInto(e.target.files[0])} />

      <div onMouseDown={keep} className="mx-2 sm:mx-3 mb-1.5 px-2 py-1 rounded-full bg-[#f0f4f9] dark:bg-[#1e1c26] flex items-center gap-0.5 overflow-x-auto no-scrollbar" role="toolbar" aria-label="Formatting">
        <button type="button" className={tb()} onClick={() => run('undo')} disabled={!canEdit} aria-label="Undo" title="Undo (⌘Z)"><Undo2 size={16} /></button>
        <button type="button" className={tb()} onClick={() => run('redo')} disabled={!canEdit} aria-label="Redo" title="Redo (⌘Y)"><Redo2 size={16} /></button>
        <button type="button" className={tb()} onClick={print} aria-label="Print" title="Print (⌘P)"><Printer size={16} /></button>
        <select value={zoom} onChange={(e) => setZoom(Number(e.target.value))} aria-label="Zoom" className="h-7 px-1 rounded bg-transparent text-[13px] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer shrink-0">
          {[0.75, 0.9, 1, 1.25, 1.5].map((z) => <option key={z} value={z}>{Math.round(z * 100)}%</option>)}
        </select>
        <Sep />
        <select value={fmt.block || 'p'} onChange={(e) => setBlock(e.target.value)} disabled={!canEdit} aria-label="Paragraph style"
          className="h-7 w-[118px] px-1 rounded bg-transparent text-[13px] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer shrink-0">
          {STYLES.map(([t, l]) => <option key={t} value={t}>{l}</option>)}
        </select>
        <Sep />
        <select value={FONTS.find((f) => f.toLowerCase() === String(fmt.font || '').toLowerCase()) || ''} onChange={(e) => setFont(e.target.value)} disabled={!canEdit} aria-label="Font"
          className="h-7 w-[110px] px-1 rounded bg-transparent text-[13px] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer shrink-0">
          {!FONTS.some((f) => f.toLowerCase() === String(fmt.font || '').toLowerCase()) && <option value="">{fmt.font || 'Font'}</option>}
          {FONTS.map((f) => <option key={f} value={f} style={{ fontFamily: f }}>{f}</option>)}
        </select>
        <Sep />
        <button type="button" className={tb()} onClick={() => setFontSize(Math.max(6, (fmt.size || 11) - 1))} disabled={!canEdit} aria-label="Decrease font size">−</button>
        <select value={fmt.size || 11} onChange={(e) => setFontSize(Number(e.target.value))} disabled={!canEdit} aria-label="Font size"
          className="h-7 w-12 px-1 rounded border border-slate-300 dark:border-slate-600 bg-transparent text-[13px] text-center cursor-pointer shrink-0">
          {[...new Set([...SIZES, fmt.size || 11])].sort((a, b) => a - b).map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <button type="button" className={tb()} onClick={() => setFontSize(Math.min(96, (fmt.size || 11) + 1))} disabled={!canEdit} aria-label="Increase font size">+</button>
        <Sep />
        <button type="button" className={tb(fmt.bold)} onClick={() => run('bold')} disabled={!canEdit} aria-label="Bold" aria-pressed={!!fmt.bold} title="Bold (⌘B)"><Bold size={16} /></button>
        <button type="button" className={tb(fmt.italic)} onClick={() => run('italic')} disabled={!canEdit} aria-label="Italic" aria-pressed={!!fmt.italic} title="Italic (⌘I)"><Italic size={16} /></button>
        <button type="button" className={tb(fmt.underline)} onClick={() => run('underline')} disabled={!canEdit} aria-label="Underline" aria-pressed={!!fmt.underline} title="Underline (⌘U)"><Underline size={16} /></button>
        <span className="relative shrink-0">
          <button type="button" className={tb()} onClick={() => setPop(pop === 'color' ? null : 'color')} disabled={!canEdit} aria-label="Text color" title="Text color"><Baseline size={16} /></button>
          {pop === 'color' && <ColorPalette onPick={(c) => { run('foreColor', c || '#000000'); setPop(null); }} onClose={() => setPop(null)} />}
        </span>
        <span className="relative shrink-0">
          <button type="button" className={tb()} onClick={() => setPop(pop === 'hl' ? null : 'hl')} disabled={!canEdit} aria-label="Highlight color" title="Highlight color"><Highlighter size={16} /></button>
          {pop === 'hl' && <ColorPalette onPick={(c) => { run('hiliteColor', c || 'transparent'); setPop(null); }} onClose={() => setPop(null)} />}
        </span>
        <Sep />
        <button type="button" className={tb()} onClick={openLink} disabled={!canEdit} aria-label="Insert link" title="Insert link (⌘K)"><Link2 size={16} /></button>
        <button type="button" className={tb()} onClick={() => imgInput.current?.click()} disabled={!canEdit} aria-label="Insert image" title="Insert image"><ImageIcon size={16} /></button>
        <span className="relative shrink-0">
          <button type="button" className={tb()} onClick={() => setPop(pop === 'table' ? null : 'table')} disabled={!canEdit} aria-label="Insert table" title="Insert table"><TableIcon size={16} /></button>
          {pop === 'table' && <TablePicker onPick={(r, c) => { setPop(null); insertTable(r, c); }} onClose={() => setPop(null)} />}
        </span>
        <Sep />
        {[['left', AlignLeft, 'justifyLeft'], ['center', AlignCenter, 'justifyCenter'], ['right', AlignRight, 'justifyRight'], ['justify', AlignJustify, 'justifyFull']].map(([a, I, c]) => (
          <button key={a} type="button" className={tb(fmt.align === a)} onClick={() => run(c)} disabled={!canEdit} aria-label={`Align ${a}`} title={`Align ${a}`}><I size={16} /></button>
        ))}
        <span className="relative shrink-0">
          <button type="button" className={cx(tb(), 'w-auto px-1 gap-0.5 text-[12px]')} onClick={() => setPop(pop === 'line' ? null : 'line')} disabled={!canEdit} aria-label="Line spacing" title="Line spacing">↕ <ChevronDown size={12} /></button>
          {pop === 'line' && <Menu onClose={() => setPop(null)} className="left-0 top-8" items={[['1', 'Single'], ['1.15', '1.15'], ['1.5', '1.5'], ['2', 'Double']].map(([v, l]) => ({ label: l, checked: fmt.line === v, onClick: () => setLineHeight(v) }))} />}
        </span>
        <Sep />
        <button type="button" className={tb(fmt.check)} onClick={toggleChecklist} disabled={!canEdit} aria-label="Checklist" title="Checklist (⌘⇧9)"><ListChecks size={16} /></button>
        <button type="button" className={tb(fmt.ul && !fmt.check)} onClick={() => run('insertUnorderedList')} disabled={!canEdit} aria-label="Bulleted list" title="Bulleted list (⌘⇧8)"><List size={16} /></button>
        <button type="button" className={tb(fmt.ol)} onClick={() => run('insertOrderedList')} disabled={!canEdit} aria-label="Numbered list" title="Numbered list (⌘⇧7)"><ListOrdered size={16} /></button>
        <button type="button" className={tb()} onClick={() => run('outdent')} disabled={!canEdit} aria-label="Decrease indent"><IndentDecrease size={16} /></button>
        <button type="button" className={tb()} onClick={() => run('indent')} disabled={!canEdit} aria-label="Increase indent"><IndentIncrease size={16} /></button>
        <button type="button" className={tb(fmt.block === 'blockquote')} onClick={() => setBlock(fmt.block === 'blockquote' ? 'p' : 'blockquote')} disabled={!canEdit} aria-label="Quote" title="Quote"><Quote size={16} /></button>
        <button type="button" className={tb(fmt.block === 'pre')} onClick={() => setBlock(fmt.block === 'pre' ? 'p' : 'pre')} disabled={!canEdit} aria-label="Code block" title="Code block"><Code size={16} /></button>
        <button type="button" className={tb()} onClick={() => run('removeFormat')} disabled={!canEdit} aria-label="Clear formatting" title="Clear formatting (⌘\)"><RemoveFormatting size={16} /></button>
      </div>

      {conflict && (
        <div className="mx-3 mb-2 px-3 py-2 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 text-[14px] flex flex-wrap items-center gap-2" role="alert">
          <span className="flex-1 min-w-[200px]"><b>{conflict.by}</b> edited this document at the same time as you.</span>
          <Btn onClick={() => { setConflict(null); replaceKeepingCaret(conflict.content.html); }}>Show their version</Btn>
          <Btn primary onClick={() => { setConflict(null); lastLocal.current = Date.now(); live.saveFull(contentNow(), 0); }}>Keep mine</Btn>
        </div>
      )}

      <div className="flex-1 min-h-0 flex">
        {outline && (
          <aside className="hidden md:block w-56 shrink-0 overflow-y-auto px-3 py-4 border-r border-slate-200 dark:border-slate-700" aria-label="Document outline">
            <h2 className="text-[13px] font-bold text-slate-500 mb-2">Outline</h2>
            {!heads.length && <p className="text-[13px] text-slate-500">Headings you add appear here.</p>}
            <ul className="space-y-0.5">
              {heads.map((h) => (
                <li key={h.i}><button type="button" onClick={() => h.el.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                  className="w-full text-left truncate text-[13px] py-1 rounded hover:bg-slate-100 dark:hover:bg-white/5 cursor-pointer" style={{ paddingLeft: (h.level - 1) * 12 + 4 }}>{h.text}</button></li>
              ))}
            </ul>
          </aside>
        )}
        <div className="flex-1 min-w-0 overflow-auto bg-[#f0f2f4] dark:bg-[#121416] py-6 px-2" onScroll={() => { setImgSel(null); setLinkTip(null); }}>
          {!ready && <p className="flex items-center justify-center gap-2 text-slate-500 py-20"><Loader2 className="animate-spin" size={18} /> Opening document…</p>}
          <div className="mx-auto bg-white text-[#111] shadow-[0_1px_3px_rgba(0,0,0,.15)] origin-top overflow-hidden" style={{ width: dim.w, minHeight: dim.h, transform: zoom !== 1 ? `scale(${zoom})` : undefined, marginBottom: zoom > 1 ? `${(zoom - 1) * dim.h}px` : undefined, maxWidth: zoom === 1 ? '100%' : undefined }}>
            <div ref={ed} contentEditable={canEdit} suppressContentEditableWarning spellCheck={spellingOn()}
              role="textbox" aria-multiline="true" aria-label="Document"
              onInput={changed} onPaste={onPaste} onDrop={onDrop} onClick={onClick} onKeyDown={onKeyDown} onKeyUp={readFormat} onMouseUp={readFormat}
              className="doc-content doc-page outline-none text-[11pt] leading-[1.5]"
              style={{ padding: window.innerWidth < 640 ? '20px 16px' : `${page.margin}px ${Math.max(16, Math.min(page.margin, (dim.w - 300) / 2))}px`, /* phones: small margins */ minHeight: dim.h, fontFamily: 'Arial, Lato, sans-serif', caretColor: '#111' }} />
          </div>
          <p className="text-center text-[12px] text-slate-500 mt-3">{words} {words === 1 ? 'word' : 'words'}</p>
        </div>
      </div>

      {/* Link popover */}
      {linkTip && !linkDlg && (
        <div className="fixed z-[800] flex items-center gap-1 px-2 py-1 rounded-lg bg-white dark:bg-[#1e1c26] shadow-xl border border-slate-200 dark:border-slate-700 text-[13px]"
          style={{ left: Math.min(linkTip.rect.left, window.innerWidth - 340), top: linkTip.rect.bottom + 6 }} onMouseDown={keep}>
          <a href={linkTip.href} target="_blank" rel="noopener noreferrer" className="max-w-[220px] truncate text-[#1155cc] underline px-1">{linkTip.href}</a>
          <a href={linkTip.href} target="_blank" rel="noopener noreferrer" className={iconBtn} aria-label="Open link"><ExternalLink size={14} /></a>
          {canEdit && <button type="button" className={iconBtn} aria-label="Edit link" onClick={openLink}><Pencil size={14} /></button>}
          {canEdit && <button type="button" className={iconBtn} aria-label="Remove link" onClick={() => { linkTip.a.replaceWith(...linkTip.a.childNodes); setLinkTip(null); changed(); }}><X size={14} /></button>}
        </div>
      )}
      {/* Image tools */}
      {imgSel && canEdit && (
        <div className="fixed z-[800] flex items-center gap-1 px-2 py-1 rounded-lg bg-white dark:bg-[#1e1c26] shadow-xl border border-slate-200 dark:border-slate-700 text-[13px]"
          style={{ left: Math.max(8, imgSel.rect.left), top: Math.max(8, imgSel.rect.top - 44) }} onMouseDown={keep}>
          {['25%', '50%', '75%', '100%'].map((w) => <button key={w} type="button" className="px-2 h-7 rounded hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer" onClick={() => { imgSel.img.style.width = w; setImgSel({ ...imgSel, rect: imgSel.img.getBoundingClientRect() }); changed(); }}>{w}</button>)}
          <span className="w-px h-5 bg-slate-300 mx-1" />
          {[['left', AlignLeft], ['center', AlignCenter], ['right', AlignRight]].map(([a, I]) => (
            <button key={a} type="button" className={iconBtn} aria-label={`Image ${a}`} onClick={() => { const img = imgSel.img; img.style.display = 'block'; img.style.marginLeft = a === 'left' ? '0' : 'auto'; img.style.marginRight = a === 'right' ? '0' : 'auto'; setImgSel({ ...imgSel, rect: img.getBoundingClientRect() }); changed(); }}><I size={14} /></button>
          ))}
          <button type="button" className={iconBtn} aria-label="Delete image" onClick={() => { imgSel.img.remove(); setImgSel(null); changed(); }}><Trash2 size={14} /></button>
        </div>
      )}
      {/* Table tools */}
      {tableTip && canEdit && !imgSel && (
        <div className="fixed z-[790] flex flex-wrap items-center gap-0.5 px-1.5 py-1 rounded-lg bg-white dark:bg-[#1e1c26] shadow-xl border border-slate-200 dark:border-slate-700 text-[12px]"
          style={{ left: Math.max(8, tableTip.rect.left), top: Math.max(8, tableTip.rect.top - 40) }} onMouseDown={keep}>
          {[['rowAbove', 'Row above'], ['rowBelow', 'Row below'], ['colLeft', 'Column left'], ['colRight', 'Column right'], ['header', 'Header row'], ['delRow', 'Delete row'], ['delCol', 'Delete column'], ['delTable', 'Delete table']].map(([op, l]) => (
            <button key={op} type="button" onClick={() => tableOp(op)} className={cx('px-2 h-7 rounded cursor-pointer', op.startsWith('del') ? 'text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40' : 'hover:bg-slate-100 dark:hover:bg-white/10')}>{l}</button>
          ))}
        </div>
      )}

      {linkDlg && (
        <Modal title={linkDlg.a ? 'Edit link' : 'Insert link'} onClose={() => setLinkDlg(null)} footer={<><Btn onClick={() => setLinkDlg(null)}>Cancel</Btn><Btn primary onClick={applyLink}>Apply</Btn></>}>
          <label className="block text-[13px] font-bold mb-1">Text</label>
          <input value={linkDlg.text} onChange={(e) => setLinkDlg({ ...linkDlg, text: e.target.value })} className="w-full h-10 px-3 mb-3 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c]" />
          <label className="block text-[13px] font-bold mb-1">Link</label>
          <input autoFocus value={linkDlg.url} onChange={(e) => setLinkDlg({ ...linkDlg, url: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && applyLink()} placeholder="https://… or an email address"
            className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c]" />
        </Modal>
      )}
      {count && (
        <Modal title="Word count" onClose={() => setCount(null)} footer={<Btn primary onClick={() => setCount(null)}>OK</Btn>}>
          <table className="w-full text-[15px]"><tbody>
            {[['Pages', count.pages], ['Words', count.words], ['Characters', count.chars], ['Characters excluding spaces', count.noSpace], ['Paragraphs', count.paras]].map(([l, v]) => (
              <tr key={l} className="border-b border-slate-100 dark:border-slate-800"><td className="py-2">{l}</td><td className="py-2 text-right font-bold">{v.toLocaleString()}</td></tr>
            ))}
          </tbody></table>
        </Modal>
      )}
      {pageDlg && <PageSetup page={page} onClose={() => setPageDlg(false)} onSave={(p) => { savePage(p); setPageDlg(false); }} />}
      {findOpen && <DocFind root={ed.current} canEdit={canEdit} onClose={() => setFindOpen(false)} onChanged={changed} toast={toast} />}
      {share && <ShareDialog file={file} onClose={() => setShare(false)} />}
      <span className="sr-only" aria-live="polite"><SaveState state={live.state} /></span>
    </div>
  );
}

/* ------------------------------------------------------------------ caret helpers */
function caretOffset(root) {
  const sel = window.getSelection();
  if (!sel.rangeCount || !root.contains(sel.anchorNode)) return null;
  const r = sel.getRangeAt(0).cloneRange();
  r.selectNodeContents(root);
  r.setEnd(sel.anchorNode, sel.anchorOffset);
  return r.toString().length;
}
function setCaretOffset(root, offset) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let n; let left = offset;
  while ((n = walker.nextNode())) {
    if (left <= n.data.length) {
      const r = document.createRange(); r.setStart(n, left); r.collapse(true);
      const s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
      return;
    }
    left -= n.data.length;
  }
}

function TablePicker({ onPick, onClose }) {
  const [h, setH] = useState({ r: 0, c: 0 });
  const ref = useRef(null);
  useEffect(() => {
    const down = (e) => { if (ref.current && !ref.current.contains(e.target)) onClose(); };
    setTimeout(() => document.addEventListener('mousedown', down), 0);
    return () => document.removeEventListener('mousedown', down);
  }, [onClose]);
  return (
    <Floating ref={ref} className="absolute z-[900] left-0 top-8 p-2 rounded-lg bg-white dark:bg-[#1e1c26] shadow-xl border border-slate-200 dark:border-slate-700">
      <div className="grid grid-cols-8 gap-0.5" onMouseLeave={() => setH({ r: 0, c: 0 })}>
        {Array.from({ length: 64 }).map((_, i) => {
          const r = Math.floor(i / 8) + 1; const c = (i % 8) + 1;
          return <button key={i} type="button" aria-label={`${r} by ${c} table`} onMouseEnter={() => setH({ r, c })} onClick={() => onPick(r, c)}
            className={cx('w-4 h-4 border cursor-pointer', r <= h.r && c <= h.c ? 'bg-[#d3e3fd] border-[#2563c9]' : 'border-slate-300 dark:border-slate-600')} />;
        })}
      </div>
      <p className="text-center text-[12px] mt-1">{h.r ? `${h.r} × ${h.c}` : 'Choose a size'}</p>
    </Floating>
  );
}

function PageSetup({ page, onClose, onSave }) {
  const [p, setP] = useState(page);
  return (
    <Modal title="Page setup" onClose={onClose} footer={<><Btn onClick={onClose}>Cancel</Btn><Btn primary onClick={() => onSave(p)}>OK</Btn></>}>
      <label className="block text-[13px] font-bold mb-1">Paper size</label>
      <select value={p.size} onChange={(e) => setP({ ...p, size: e.target.value })} className="w-full h-10 px-2 mb-3 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c]">
        <option value="A4">A4 (21 cm × 29.7 cm)</option><option value="Letter">Letter (8.5" × 11")</option>
      </select>
      <label className="block text-[13px] font-bold mb-1">Margins</label>
      <select value={p.margin} onChange={(e) => setP({ ...p, margin: Number(e.target.value) })} className="w-full h-10 px-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c]">
        <option value={48}>Narrow (0.5")</option><option value={72}>Normal (0.75")</option><option value={96}>Wide (1")</option><option value={144}>Extra wide (1.5")</option>
      </select>
    </Modal>
  );
}

function DocFind({ root, canEdit, onClose, onChanged, toast }) {
  const [q, setQ] = useState('');
  const [rep, setRep] = useState('');
  const [mc, setMc] = useState(false);
  const [n, setN] = useState({ i: -1, total: 0 });
  const matches = () => {
    if (!q || !root) return [];
    const out = [];
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node;
    const needle = mc ? q : q.toLowerCase();
    while ((node = w.nextNode())) {
      const hay = mc ? node.data : node.data.toLowerCase();
      let i = hay.indexOf(needle);
      while (i >= 0) { out.push({ node, i }); i = hay.indexOf(needle, i + needle.length); }
    }
    return out;
  };
  useEffect(() => { setN({ i: -1, total: matches().length }); }, [q, mc]); // eslint-disable-line react-hooks/exhaustive-deps
  const go = (d) => {
    const m = matches();
    if (!m.length) { setN({ i: -1, total: 0 }); return; }
    const i = (n.i + d + m.length) % m.length;
    const r = document.createRange(); r.setStart(m[i].node, m[i].i); r.setEnd(m[i].node, m[i].i + q.length);
    const s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
    m[i].node.parentElement.scrollIntoView({ block: 'center', behavior: 'smooth' });
    setN({ i, total: m.length });
  };
  const replaceOne = () => {
    const s = window.getSelection();
    if (!s.rangeCount || (mc ? s.toString() : s.toString().toLowerCase()) !== (mc ? q : q.toLowerCase())) { go(1); return; }
    root.focus(); document.execCommand('insertText', false, rep);
    onChanged(); setN((x) => ({ ...x, i: x.i - 1 })); go(1);
  };
  const replaceAll = () => {
    const m = matches();
    // replace from the end so earlier positions stay valid
    for (let k = m.length - 1; k >= 0; k--) { const { node, i } = m[k]; node.data = node.data.slice(0, i) + rep + node.data.slice(i + q.length); }
    onChanged(); toast.success(`Replaced ${m.length} ${m.length === 1 ? 'time' : 'times'}`); setN({ i: -1, total: 0 });
  };
  return (
    <div className="fixed right-4 top-36 z-[950] w-[340px] rounded-xl bg-white dark:bg-[#1e1c26] shadow-2xl border border-slate-200 dark:border-slate-700 p-4" role="dialog" aria-label="Find and replace">
      <div className="flex items-center mb-2"><h2 className="flex-1 font-black text-[16px]">Find and replace</h2><button type="button" className={iconBtn} onClick={onClose} aria-label="Close"><X size={16} /></button></div>
      <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); go(e.shiftKey ? -1 : 1); } if (e.key === 'Escape') onClose(); }} placeholder="Find in document"
        className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c] text-[14px] mb-2" />
      {canEdit && <input value={rep} onChange={(e) => setRep(e.target.value)} placeholder="Replace with" className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c] text-[14px] mb-2" />}
      <label className="flex items-center gap-1.5 text-[13px] mb-2"><input type="checkbox" checked={mc} onChange={(e) => setMc(e.target.checked)} /> Match case</label>
      <p className="text-[12px] text-slate-500 mb-2" aria-live="polite">{q ? (n.total ? `${n.i + 1 > 0 ? n.i + 1 : 0} of ${n.total}` : 'No matches') : ' '}</p>
      <div className="flex flex-wrap gap-2">
        <Btn onClick={() => go(-1)} disabled={!n.total}>Previous</Btn>
        <Btn onClick={() => go(1)} disabled={!n.total}>Next</Btn>
        {canEdit && <Btn onClick={replaceOne} disabled={!n.total}>Replace</Btn>}
        {canEdit && <Btn primary onClick={replaceAll} disabled={!n.total}>Replace all</Btn>}
      </div>
    </div>
  );
}
