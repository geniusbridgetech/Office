import React from 'react';
import { linkParts } from './format';
import { getPrefs, shortLink, linkRisk } from '../../../Utils/Prefs/prefs';

/** Preferences → Advanced → warn before opening a link that looks risky. */
const onLinkClick = (e, href) => {
  if (!getPrefs().warnLinks) return;
  const why = linkRisk(href);
  if (why && !window.confirm(`${why}\n\n${href}\n\nOpen it anyway?`)) e.preventDefault();
};

/**
 * Slack-style formatting, rendered as React elements (never as HTML):
 *   ```code block```   `code`   *bold*   _italic_   ~strike~   @mention   links
 */
// Markers only count at word edges, so file_name_v2 or 2*3*4 stay plain
const INLINE = /(`[^`\n]+`|(?<![\p{L}\p{N}])\*[^*\n]+\*(?![\p{L}\p{N}])|(?<![\p{L}\p{N}])_[^_\n]+_(?![\p{L}\p{N}])|(?<![\p{L}\p{N}])~[^~\n]+~(?![\p{L}\p{N}])|(?<![\p{L}\p{N}])@[\p{L}\p{N}_.]+(?: [\p{Lu}][\p{L}]+)?)/u;

function inline(text, key, mentionNames) {
  const out = [];
  let rest = String(text);
  let i = 0;
  while (rest) {
    const m = rest.match(INLINE);
    if (!m) { out.push(rest); break; }
    if (m.index > 0) out.push(rest.slice(0, m.index));
    const tok = m[0];
    const k = `${key}-${i++}`;
    const body = tok.slice(1, -1);
    if (tok.startsWith('`')) out.push(<code key={k} className="px-1 py-px rounded border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-[13px] font-mono text-[#c01343] dark:text-[#e8912d]">{body}</code>);
    else if (tok.startsWith('*')) out.push(<strong key={k} className="font-black">{inline(body, k, mentionNames)}</strong>);
    else if (tok.startsWith('_')) out.push(<em key={k}>{inline(body, k, mentionNames)}</em>);
    else if (tok.startsWith('~')) out.push(<s key={k}>{inline(body, k, mentionNames)}</s>);
    else {
      // @mention: highlight only real names in this chat (or @here / @channel / @everyone)
      const full = tok.slice(1).toLowerCase();
      const [first] = full.split(' ');
      const chip = (t) => <span key={k} className="px-0.5 rounded bg-[#0891b2]/15 text-[#2563c9] dark:text-[#0891b2] font-bold">{t}</span>;
      if (['here', 'channel', 'everyone'].includes(first)) out.push(chip(`@${tok.slice(1).split(' ')[0]}`), tok.slice(1 + first.length));
      else if (mentionNames.includes(full)) out.push(chip(tok));
      else if (mentionNames.some((n) => n === first || n.split(' ')[0] === first)) out.push(chip(tok.slice(0, 1 + first.length)), tok.slice(1 + first.length));
      else out.push(tok);
    }
    rest = rest.slice(m.index + tok.length);
  }
  return out;
}

function withLinks(text, key, mentionNames) {
  return linkParts(text).map((p, i) => (p.href
    ? <a key={`${key}-l${i}`} href={p.href} target="_blank" rel="noreferrer noopener" title={p.href} onClick={(e) => onLinkClick(e, p.href)}
      className="text-[#2563c9] dark:text-[#0891b2] hover:underline break-all">{getPrefs().shortenLinks && p.text === p.href ? shortLink(p.href) : p.text}</a>
    : <React.Fragment key={`${key}-t${i}`}>{inline(p.text, `${key}-t${i}`, mentionNames)}</React.Fragment>));
}

export default function RichText({ text, mentionNames = [] }) {
  const names = mentionNames.map((n) => String(n || '').toLowerCase());
  const parts = String(text || '').split(/```\n?([\s\S]*?)\n?```/);
  return parts.map((part, i) => (i % 2 === 1
    ? <pre key={`b${i}`} className="my-1 p-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[13px] font-mono whitespace-pre-wrap break-words">{part}</pre>
    : <React.Fragment key={`p${i}`}>{withLinks(part, `p${i}`, names)}</React.Fragment>));
}
