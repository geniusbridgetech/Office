import DOMPurify from 'dompurify';
import { downloadBlob, safeName, fileUrl } from '../officeCommon';

/** Opening and downloading documents: .docx (Word), .html, .txt, .md */

const PURIFY = {
  ALLOWED_TAGS: ['p', 'br', 'b', 'strong', 'i', 'em', 'u', 's', 'strike', 'del', 'sub', 'sup', 'span', 'font', 'a', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
    'ul', 'ol', 'li', 'blockquote', 'pre', 'code', 'hr', 'img', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'td', 'th', 'colgroup', 'col', 'div', 'mark', 'figure', 'figcaption', 'caption'],
  ALLOWED_ATTR: ['href', 'target', 'rel', 'src', 'alt', 'title', 'width', 'height', 'style', 'class', 'colspan', 'rowspan', 'align', 'color', 'face', 'size', 'start', 'type', 'data-page-break'],
  ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto|tel|data):|\/public\/|[^a-z]|[a-z+.-]+(?:[^a-z+.\-:]|$))/i,
};
export const cleanHtml = (html) => {
  const out = DOMPurify.sanitize(String(html || ''), PURIFY);
  return out.trim() ? out : '<p><br></p>';
};

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Very small Markdown → HTML (headings, lists, bold/italic/code, links, quotes, rules). */
const markdown = (md) => {
  const lines = md.replace(/\r/g, '').split('\n');
  const out = []; let list = null; let para = [];
  const inline = (t) => esc(t).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/\*([^*]+)\*/g, '<i>$1</i>')
    .replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, '<a href="$2">$1</a>');
  const flush = () => { if (para.length) { out.push(`<p>${inline(para.join(' '))}</p>`); para = []; } if (list) { out.push(`</${list}>`); list = null; } };
  for (const l of lines) {
    let m;
    if ((m = /^(#{1,6})\s+(.*)$/.exec(l))) { flush(); out.push(`<h${m[1].length}>${inline(m[2])}</h${m[1].length}>`); }
    else if ((m = /^\s*[-*+]\s+(.*)$/.exec(l))) { if (para.length) flush(); if (list !== 'ul') { flush(); out.push('<ul>'); list = 'ul'; } out.push(`<li>${inline(m[1])}</li>`); }
    else if ((m = /^\s*\d+[.)]\s+(.*)$/.exec(l))) { if (para.length) flush(); if (list !== 'ol') { flush(); out.push('<ol>'); list = 'ol'; } out.push(`<li>${inline(m[1])}</li>`); }
    else if ((m = /^>\s?(.*)$/.exec(l))) { flush(); out.push(`<blockquote>${inline(m[1])}</blockquote>`); }
    else if (/^(-{3,}|\*{3,})$/.test(l.trim())) { flush(); out.push('<hr>'); }
    else if (!l.trim()) flush();
    else { if (list) flush(); para.push(l.trim()); }
  }
  flush();
  return out.join('');
};

export async function importDocFile(file) {
  const n = file.name.toLowerCase();
  let html;
  if (n.endsWith('.docx')) {
    const mammoth = (await import('mammoth')).default;
    const res = await mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() }, {
      styleMap: ["p[style-name='Title'] => h1:fresh", "p[style-name='Subtitle'] => h2:fresh", "p[style-name='Quote'] => blockquote:fresh", 'u => u', 'strike => s'],
    });
    html = res.value;
  } else if (n.endsWith('.html') || n.endsWith('.htm')) {
    const doc = new DOMParser().parseFromString(await file.text(), 'text/html');
    html = doc.body.innerHTML;
  } else if (n.endsWith('.md')) html = markdown(await file.text());
  else if (n.endsWith('.txt')) html = (await file.text()).replace(/\r/g, '').split(/\n{2,}/).map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
  else if (n.endsWith('.doc')) throw new Error('Old .doc files can’t be opened. In Word, save it as .docx first.');
  else throw new Error('Choose a .docx, .html, .txt or .md file');
  return { html: cleanHtml(html), page: { size: 'A4', margin: 72 } };
}

/* ------------------------------------------------------------------ .docx export */
const PX_TO_HALF_PT = (px) => Math.round(px * 0.75 * 2);
const cssSize = (v) => {
  const m = /^([\d.]+)(px|pt|em|rem)?$/.exec(String(v || '').trim());
  if (!m) return null;
  const n = parseFloat(m[1]);
  if (m[2] === 'pt') return Math.round(n * 2);
  if (m[2] === 'em' || m[2] === 'rem') return Math.round(n * 11 * 2);
  return PX_TO_HALF_PT(n);
};
const FONT_SIZE_TAG = { 1: 16, 2: 20, 3: 24, 4: 28, 5: 36, 6: 48, 7: 72 };
const toHex = (c) => {
  if (!c) return undefined;
  if (/^#[0-9a-f]{6}$/i.test(c)) return c.slice(1).toUpperCase();
  if (/^#[0-9a-f]{3}$/i.test(c)) return c.slice(1).split('').map((x) => x + x).join('').toUpperCase();
  const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/.exec(c);
  if (m) { if (m[4] !== undefined && Number(m[4]) === 0) return undefined; return [m[1], m[2], m[3]].map((x) => Number(x).toString(16).padStart(2, '0')).join('').toUpperCase(); }
  const named = { red: 'FF0000', blue: '0000FF', green: '008000', black: '000000', white: 'FFFFFF', yellow: 'FFFF00', gray: '808080', orange: 'FFA500', purple: '800080' };
  return named[String(c).toLowerCase()];
};

const imageData = async (src) => {
  const url = fileUrl(src);
  const res = await fetch(url);
  if (!res.ok) throw new Error('image');
  const buf = await res.arrayBuffer();
  const type = (res.headers.get('content-type') || '').includes('png') ? 'png' : (res.headers.get('content-type') || '').includes('gif') ? 'gif' : /\.png/i.test(src) || /^data:image\/png/.test(src) ? 'png' : 'jpg';
  const dims = await new Promise((ok) => { const im = new Image(); im.onload = () => ok({ w: im.naturalWidth, h: im.naturalHeight }); im.onerror = () => ok({ w: 400, h: 300 }); im.src = url; });
  return { buf, type, ...dims };
};

export async function exportDocx(content, title) {
  const D = await import('docx');
  const { Document, Packer, Paragraph, TextRun, HeadingLevel, AlignmentType, Table, TableRow, TableCell, WidthType, ImageRun, ExternalHyperlink, PageBreak, BorderStyle, LevelFormat, ShadingType } = D;
  const root = new DOMParser().parseFromString(`<div>${content.html || ''}</div>`, 'text/html').body.firstChild;
  let listInstance = 0;

  const runStyle = (el, base) => {
    const s = { ...base };
    const tag = el.tagName?.toLowerCase();
    if (tag === 'b' || tag === 'strong') s.bold = true;
    if (tag === 'i' || tag === 'em') s.italics = true;
    if (tag === 'u') s.underline = {};
    if (tag === 's' || tag === 'strike' || tag === 'del') s.strike = true;
    if (tag === 'sup') s.superScript = true;
    if (tag === 'sub') s.subScript = true;
    if (tag === 'code') s.font = 'Courier New';
    if (tag === 'mark') s.highlight = 'yellow';
    if (tag === 'font') { if (el.getAttribute('color')) s.color = toHex(el.getAttribute('color')); if (el.getAttribute('face')) s.font = el.getAttribute('face').split(',')[0].replace(/['"]/g, ''); if (el.getAttribute('size')) s.size = FONT_SIZE_TAG[el.getAttribute('size')]; }
    const st = el.style;
    if (st) {
      if (st.fontWeight === 'bold' || Number(st.fontWeight) >= 600) s.bold = true;
      if (st.fontStyle === 'italic') s.italics = true;
      if (/underline/.test(st.textDecoration)) s.underline = {};
      if (/line-through/.test(st.textDecoration)) s.strike = true;
      if (st.color) s.color = toHex(st.color) || s.color;
      if (st.backgroundColor) { const h = toHex(st.backgroundColor); if (h) s.shading = { type: ShadingType.CLEAR, fill: h, color: 'auto' }; }
      if (st.fontSize) s.size = cssSize(st.fontSize) || s.size;
      if (st.fontFamily) s.font = st.fontFamily.split(',')[0].replace(/['"]/g, '').trim();
    }
    return s;
  };

  const inlines = async (node, base, out) => {
    for (const ch of node.childNodes) {
      if (ch.nodeType === 3) { const t = ch.data.replace(/\s+/g, ' '); if (t) out.push(new TextRun({ text: t, ...base })); continue; }
      if (ch.nodeType !== 1) continue;
      const tag = ch.tagName.toLowerCase();
      if (tag === 'br') { out.push(new TextRun({ text: '', break: 1, ...base })); continue; }
      if (tag === 'img') {
        try {
          const im = await imageData(ch.getAttribute('src'));
          const want = parseFloat(ch.style.width) || parseFloat(ch.getAttribute('width')) || im.w;
          const w = Math.min(600, String(ch.style.width).endsWith('%') ? 600 * parseFloat(ch.style.width) / 100 : want);
          out.push(new ImageRun({ type: im.type, data: im.buf, transformation: { width: Math.round(w), height: Math.round(w * (im.h / im.w || 0.75)) } }));
        } catch { /* image not reachable: skipped */ }
        continue;
      }
      if (tag === 'a') {
        const kids = []; await inlines(ch, { ...runStyle(ch, base), style: 'Hyperlink' }, kids);
        out.push(new ExternalHyperlink({ link: ch.getAttribute('href') || '', children: kids.length ? kids : [new TextRun({ text: ch.textContent, style: 'Hyperlink' })] }));
        continue;
      }
      await inlines(ch, runStyle(ch, base), out);
    }
    return out;
  };

  const align = (el) => {
    const a = (el.style?.textAlign || el.getAttribute?.('align') || '').toLowerCase();
    return { center: AlignmentType.CENTER, right: AlignmentType.RIGHT, justify: AlignmentType.JUSTIFIED }[a];
  };
  const spacing = (el) => {
    const lh = parseFloat(el.style?.lineHeight);
    return lh && lh < 5 ? { line: Math.round(lh * 240) } : undefined;
  };
  const indent = (el) => { const m = parseFloat(el.style?.marginLeft) || parseFloat(el.style?.paddingLeft); return m ? { left: Math.round(m * 15) } : undefined; };

  const blocks = async (node, ctx = {}) => {
    const out = [];
    let pendingInline = [];
    const flushInline = async () => {
      if (!pendingInline.length) return;
      const tmp = document.createElement('p');
      pendingInline.forEach((n) => tmp.appendChild(n.cloneNode(true)));
      pendingInline = [];
      if (!tmp.textContent.trim() && !tmp.querySelector('img')) return;
      out.push(new Paragraph({ children: await inlines(tmp, {}, []) }));
    };
    for (const el of node.childNodes) {
      if (el.nodeType === 3) { if (el.data.trim()) pendingInline.push(el); continue; }
      if (el.nodeType !== 1) continue;
      const tag = el.tagName.toLowerCase();
      if (['b', 'strong', 'i', 'em', 'u', 's', 'span', 'font', 'a', 'img', 'br', 'sub', 'sup', 'code', 'mark', 'del', 'strike'].includes(tag)) { pendingInline.push(el); continue; }
      await flushInline();
      if (/^h[1-6]$/.test(tag)) {
        out.push(new Paragraph({ heading: [HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3, HeadingLevel.HEADING_4, HeadingLevel.HEADING_5, HeadingLevel.HEADING_6][+tag[1] - 1], alignment: align(el), children: await inlines(el, {}, []) }));
      } else if (tag === 'p' || tag === 'div' || tag === 'figure' || tag === 'figcaption' || tag === 'caption') {
        if (tag === 'div' && el.querySelector('p,div,h1,h2,h3,ul,ol,table')) { out.push(...await blocks(el, ctx)); continue; }
        out.push(new Paragraph({ alignment: align(el), spacing: spacing(el), indent: indent(el), children: await inlines(el, {}, []) }));
      } else if (tag === 'blockquote') {
        const inner = await blocks(el, ctx);
        if (inner.length) out.push(...inner.map((p) => p));
        else out.push(new Paragraph({ indent: { left: 720 }, children: await inlines(el, { italics: true }, []) }));
      } else if (tag === 'pre') {
        el.textContent.split('\n').forEach((line) => out.push(new Paragraph({ children: [new TextRun({ text: line, font: 'Courier New', size: 20 })] })));
      } else if (tag === 'ul' || tag === 'ol') {
        const level = ctx.level == null ? 0 : ctx.level + 1;
        const inst = tag === 'ol' ? ++listInstance : 0;
        const checklist = el.classList.contains('checklist');
        for (const li of el.children) {
          if (li.tagName.toLowerCase() !== 'li') continue;
          const own = document.createElement('p');
          [...li.childNodes].filter((n) => !(n.nodeType === 1 && /^(ul|ol)$/i.test(n.tagName))).forEach((n) => own.appendChild(n.cloneNode(true)));
          const prefix = checklist ? [new TextRun({ text: li.classList.contains('checked') ? '☑ ' : '☐ ' })] : [];
          out.push(new Paragraph({
            numbering: checklist ? undefined : { reference: tag === 'ol' ? 'numbers' : 'bullets', level: Math.min(level, 8), instance: tag === 'ol' ? inst : undefined },
            indent: checklist ? { left: 360 * (level + 1) } : undefined,
            children: [...prefix, ...await inlines(own, li.classList.contains('checked') ? { strike: true } : {}, [])],
          }));
          for (const sub of li.children) if (/^(ul|ol)$/i.test(sub.tagName)) out.push(...await blocks({ childNodes: [sub] }, { level }));
        }
      } else if (tag === 'table') {
        const rows = [];
        for (const tr of el.querySelectorAll(':scope > tr, :scope > tbody > tr, :scope > thead > tr, :scope > tfoot > tr')) {
          const cellsOut = [];
          for (const td of tr.children) {
            const kids = await blocks(td, {});
            const bg = toHex(td.style?.backgroundColor);
            cellsOut.push(new TableCell({
              children: kids.length ? kids : [new Paragraph('')],
              columnSpan: Number(td.getAttribute('colspan')) || undefined, rowSpan: Number(td.getAttribute('rowspan')) || undefined,
              shading: bg ? { type: ShadingType.CLEAR, fill: bg, color: 'auto' } : undefined,
            }));
          }
          if (cellsOut.length) rows.push(new TableRow({ children: cellsOut }));
        }
        if (rows.length) {
          const b = { style: BorderStyle.SINGLE, size: 4, color: '999999' };
          out.push(new Table({ rows, width: { size: 100, type: WidthType.PERCENTAGE }, borders: { top: b, bottom: b, left: b, right: b, insideHorizontal: b, insideVertical: b } }));
          out.push(new Paragraph(''));
        }
      } else if (tag === 'hr') {
        if (el.hasAttribute('data-page-break') || el.classList.contains('page-break')) out.push(new Paragraph({ children: [new PageBreak()] }));
        else out.push(new Paragraph({ border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: 'AAAAAA', space: 1 } }, children: [] }));
      } else if (tag === 'li') {
        out.push(new Paragraph({ bullet: { level: 0 }, children: await inlines(el, {}, []) }));
      } else {
        out.push(...await blocks(el, ctx));
      }
    }
    await flushInline();
    return out;
  };

  const children = await blocks(root);
  const page = content.page || {};
  const margin = Math.round((page.margin || 72) * 15);
  const letter = page.size === 'Letter';
  const levels = (fmt, texts) => Array.from({ length: 9 }, (_, i) => ({
    level: i, format: fmt, text: texts(i), alignment: AlignmentType.LEFT,
    style: { paragraph: { indent: { left: 720 * (i + 1), hanging: 360 } } },
  }));
  const doc = new Document({
    creator: 'GBT Office', title,
    styles: { default: { document: { run: { font: 'Arial', size: 22 } } } },
    numbering: {
      config: [
        { reference: 'bullets', levels: levels(LevelFormat.BULLET, (i) => ['●', '○', '■'][i % 3]) },
        { reference: 'numbers', levels: levels(LevelFormat.DECIMAL, (i) => `%${i + 1}.`) },
      ],
    },
    sections: [{
      properties: { page: { size: letter ? { width: 12240, height: 15840 } : { width: 11906, height: 16838 }, margin: { top: margin, bottom: margin, left: margin, right: margin } } },
      children: children.length ? children : [new Paragraph('')],
    }],
  });
  const blob = await Packer.toBlob(doc);
  downloadBlob(blob, `${safeName(title)}.docx`);
}

export const docToText = (html) => {
  const d = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html').body;
  d.querySelectorAll('br').forEach((b) => b.replaceWith('\n'));
  d.querySelectorAll('li > ul, li > ol').forEach((l) => l.before('\n'));
  d.querySelectorAll('p,div,h1,h2,h3,h4,h5,h6,li,tr,blockquote,pre').forEach((b) => b.append('\n'));
  d.querySelectorAll('li').forEach((li) => li.prepend(li.parentElement?.tagName === 'OL' ? `${[...li.parentElement.children].indexOf(li) + 1}. ` : '• '));
  d.querySelectorAll('td,th').forEach((c) => c.append('\t'));
  return d.textContent.replace(/\n{3,}/g, '\n\n').trim();
};

export const docPrintHtml = (title, content, autoprint = true) => {
  const page = content.page || {};
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title>
<link href="https://fonts.googleapis.com/css2?family=Lato:ital,wght@0,400;0,700;0,900;1,400&display=swap" rel="stylesheet">
<style>@page{size:${page.size === 'Letter' ? 'letter' : 'A4'};margin:${(page.margin || 72) / 96}in}
body{font:11pt Arial,Lato,sans-serif;color:#111;margin:0;line-height:1.5}${DOC_CSS}
hr[data-page-break],hr.page-break{page-break-after:always;border:0;margin:0;height:0}</style></head>
<body><div class="doc-content">${content.html || ''}</div>${autoprint ? '<script>onload=()=>{setTimeout(()=>{print();setTimeout(()=>close(),300)},300)}<\/script>' : ''}</body></html>`;
};

export const DOC_CSS = `
.doc-content h1{font-size:20pt;font-weight:400;margin:20pt 0 6pt}
.doc-content h2{font-size:16pt;font-weight:400;margin:18pt 0 6pt}
.doc-content h3{font-size:14pt;font-weight:400;color:#434343;margin:16pt 0 4pt}
.doc-content h4{font-size:12pt;color:#666;margin:14pt 0 4pt}
.doc-content p{margin:0 0 0}
.doc-content ul{list-style:disc;padding-left:2em;margin:0}
.doc-content ul ul{list-style:circle}.doc-content ul ul ul{list-style:square}
.doc-content ol{list-style:decimal;padding-left:2em;margin:0}
.doc-content ol ol{list-style:lower-alpha}.doc-content ol ol ol{list-style:lower-roman}
.doc-content blockquote{border-left:3px solid #ccc;margin:6pt 0;padding:2pt 0 2pt 12pt;color:#555}
.doc-content pre{font-family:'Courier New',monospace;font-size:10pt;background:#f6f8fa;padding:8pt;border-radius:4px;white-space:pre-wrap}
.doc-content code{font-family:'Courier New',monospace;background:#f1f3f4;padding:0 3px;border-radius:3px}
.doc-content table{border-collapse:collapse;width:100%;margin:6pt 0}
.doc-content td,.doc-content th{border:1px solid #999;padding:4pt 6pt;vertical-align:top;min-width:30px}
.doc-content th{background:#f3f3f3;font-weight:700}
.doc-content a{color:#1155cc;text-decoration:underline}
.doc-content img{max-width:100%;height:auto}
.doc-content hr{border:0;border-top:1px solid #bbb;margin:10pt 0}
.doc-content ul.checklist{list-style:none;padding-left:1.6em}
.doc-content ul.checklist>li{position:relative}
.doc-content ul.checklist>li::before{content:'';position:absolute;left:-1.5em;top:.25em;width:.95em;height:.95em;border:1.5px solid #5f6368;border-radius:3px;cursor:pointer}
.doc-content ul.checklist>li.checked{text-decoration:line-through;color:#80868b}
.doc-content ul.checklist>li.checked::before{background:#1264a3;border-color:#1264a3;background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' fill='none' stroke='white' stroke-width='2.5'%3E%3Cpath d='M3 8l3 3 7-7'/%3E%3C/svg%3E");background-size:contain}
`;

export const downloadDoc = async (file, fmt) => {
  const c = file.content || {};
  if (fmt === 'docx') return exportDocx(c, file.title);
  if (fmt === 'html') return downloadBlob(new Blob([docPrintHtml(file.title, c, false)], { type: 'text/html' }), `${safeName(file.title)}.html`);
  if (fmt === 'txt') return downloadBlob(new Blob([docToText(c.html || '')], { type: 'text/plain;charset=utf-8' }), `${safeName(file.title)}.txt`);
  return undefined;
};
