/**
 * Web-address boxes: people type "linkedin.com/in/name" or "www.site.com" without "https://".
 * A browser's strict URL box (type="url") refuses that with "Please enter a URL", so the app's address
 * boxes are plain text boxes and call this when the box is left and on save:
 *   "linkedin.com/in/name"  → "https://linkedin.com/in/name"
 *   "//site.com/x"          → "https://site.com/x"
 *   "https://…", "http://…" → unchanged
 *   "Ref #123", ""          → unchanged (not an address: a reference note stays as typed)
 */
export function fixUrl(value) {
  const s = String(value ?? '').trim();
  if (!s || /^[a-z][a-z0-9+.-]*:\/\//i.test(s) || /^mailto:/i.test(s)) return s;
  if (s.startsWith('//')) return `https:${s}`;
  // looks like a web address: no spaces, a dot in the first part, ends in a real-looking ending (.com, .in/…)
  if (!/\s/.test(s) && /^[^/?#]+\.[a-z]{2,}(?:[:/?#]|$)/i.test(s)) return `https://${s}`;
  return s;
}

/** Props for a web-address box: a text box with the web keyboard on phones, fixed when the box is left. */
export const urlBoxProps = (onFix) => ({
  type: 'text',
  inputMode: 'url',
  autoCapitalize: 'none',
  autoCorrect: 'off',
  spellCheck: false,
  onBlur: (e) => { const v = fixUrl(e.target.value); if (v !== e.target.value) onFix(v); },
});
