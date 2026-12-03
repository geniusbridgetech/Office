// ─── Spelling in text boxes ───────────────────────────────────────────────────
// Every text box, message box and editable page is spell-checked (red underline; right-click shows the suggested
// spellings: the desktop app's own menu, or the browser's on the web and phones). Off for boxes where words are not
// words: passwords, emails, web addresses, numbers, one-time codes, keys. Preferences → "Check spelling" turns it off
// everywhere (the page's <html spellcheck> is what every box without its own setting follows).
import { getPrefs } from '../Prefs/prefs';

const TEXT_INPUTS = new Set(['', 'text', 'search']);

/** A box you type in (where right-click should show the spelling and Cut / Copy / Paste menu)? */
export function isTextBox(el) {
  if (!el || el.nodeType !== 1) return false;
  if (el.isContentEditable) return true;
  const tag = el.tagName;
  if (tag === 'TEXTAREA') return !el.disabled;
  if (tag === 'INPUT') return !el.disabled && !['button', 'submit', 'reset', 'checkbox', 'radio', 'file', 'image', 'range', 'color', 'hidden'].includes((el.type || '').toLowerCase());
  return false;
}

// Boxes that never hold ordinary words: passwords, emails, web addresses, numbers, one-time codes, API keys.
// Every other text box is checked (search boxes too: email addresses, @names and numbers in them are skipped word by
// word, see SpellingHelper). Developers can still turn a box off with spellCheck={false}.
const NOT_WORDS = /(^|[^a-z])(otp|pin|passcode|password|token|secret|api ?key|url|email|e-?mail|phone|mobile|tel|ifsc|iban|swift|username|login)([^a-z]|$)/i;

function notWords(el) {
  if (el.tagName !== 'INPUT') return false;
  const type = (el.type || '').toLowerCase();
  if (!TEXT_INPUTS.has(type)) return true; // email, url, password, number, tel… (browsers skip them anyway)
  const mode = (el.getAttribute('inputmode') || '').toLowerCase();
  if (['numeric', 'decimal', 'tel', 'email', 'url'].includes(mode)) return true;
  const auto = (el.getAttribute('autocomplete') || '').toLowerCase();
  if (/one-time-code|username|email|tel|url|cc-|postal-code|password/.test(auto)) return true;
  // a box only for a code or link ("Enter a code or link"); a search box is always checked, whatever its hint says
  const hint = [el.placeholder, el.getAttribute('aria-label')].filter(Boolean).join(' ');
  if (!/search|find/i.test(hint) && /\b(code|link|url|web address|password|otp|pin)\b/i.test(hint)) return true;
  // the box's own name or id (not its hint text: "Search by name, email or phone" is still a search for words)
  return NOT_WORDS.test([el.name, el.id].filter(Boolean).join(' ').replace(/([a-z])([A-Z])/g, '$1 $2'));
}

// A box gets its own spellcheck="false" the first time it is focused, before anything is typed
function onFocus(e) {
  const el = e.target;
  if (!el || el.tagName !== 'INPUT' || el.hasAttribute('spellcheck')) return;
  if (notWords(el)) el.setAttribute('spellcheck', 'false');
}

function applyPref() {
  const on = getPrefs().spellcheck !== false;
  document.documentElement.setAttribute('spellcheck', on ? 'true' : 'false');
}

let started = false;
/** Start once: follows the "Check spelling" preference and keeps code-like boxes unchecked. */
export function startSpelling() {
  if (started || typeof document === 'undefined') return;
  started = true;
  applyPref();
  window.addEventListener('gbt_prefs', applyPref);
  window.addEventListener('auth_state_changed', () => setTimeout(applyPref, 0)); // another person's preferences
  document.addEventListener('focusin', onFocus, true);
}

/** For boxes that set spellCheck themselves: on unless the preference is off. */
export const spellingOn = () => getPrefs().spellcheck !== false;
