// ─── GBT Office's own English dictionary ──────────────────────────────────────
// British and American English (a word is right if either has it), plus the words you added ("Add to dictionary").
// Does not depend on the computer: macOS, for example, accepts words like "waring" or words from other languages
// the Mac is set up for, so its red underline misses them. Loaded the first time a text box is used.

const WORDS_KEY = 'spelling:words';
let loading = null;
let gb = null;
let us = null;
let mine = new Set();
// How common each word is (0 = most common): the 20,000 most used English words, from film and TV subtitles
// (SUBTLEX, via the subtlex-word-frequencies package, ISC licence). Puts "warning" before "warring".
const rank = new Map();
try { mine = new Set(JSON.parse(localStorage.getItem(WORDS_KEY) || '[]')); } catch { mine = new Set(); }

/** Load the dictionaries (once). Resolves when ready. */
export function loadSpelling() {
  if (!loading) {
    loading = Promise.all([
      import('nspell'),
      import('../../../../node_modules/dictionary-en-gb/index.aff?raw'),
      import('../../../../node_modules/dictionary-en-gb/index.dic?raw'),
      import('../../../../node_modules/dictionary-en/index.aff?raw'),
      import('../../../../node_modules/dictionary-en/index.dic?raw'),
      import('./common-words.txt?raw'),
    ]).then(([n, gbAff, gbDic, usAff, usDic, common]) => {
      common.default.split('\n').forEach((w, i) => { if (w) rank.set(w, i); });
      const nspell = n.default || n;
      gb = nspell(gbAff.default, gbDic.default);
      us = nspell(usAff.default, usDic.default);
      return true;
    }).catch(() => { loading = null; return false; });
  }
  return loading;
}

export const spellingReady = () => !!gb;

const lower = (w) => w.toLowerCase();

/** Is this a word we should judge at all? (no numbers, addresses, @names, codes, very short words) */
export function judgeable(word) {
  if (!word || word.length < 3 || word.length > 40) return false;
  if (/[0-9_@#/\\:.]/.test(word)) return false;
  if (word.length > 1 && word === word.toUpperCase()) return false; // GBT, HR, ACRONYMS
  if (/[a-z][A-Z]/.test(word)) return false;                         // camelCase / brand names
  return /^[A-Za-z][A-Za-z'’-]*[A-Za-z]$/.test(word);
}

/** Spelled right? (true while the dictionaries are still loading) */
export function isCorrect(word) {
  if (!gb || !judgeable(word)) return true;
  const w = word.replace(/’/g, "'");
  if (mine.has(lower(w))) return true;
  if (gb.correct(w) || us.correct(w)) return true;
  // hyphenated words: each part
  if (w.includes('-')) return w.split('-').every((p) => !p || p.length < 3 || gb.correct(p) || us.correct(p) || mine.has(lower(p)));
  return false;
}

/** Up to `max` suggested spellings, keeping the word's capital letter. */
export function suggestions(word, max = 5) {
  if (!gb) return [];
  const w = word.replace(/’/g, "'");
  const seen = new Set();
  const out = [];
  const keepCase = (s) => (/^[A-Z]/.test(word) && /^[a-z]/.test(s) ? s[0].toUpperCase() + s.slice(1) : s);
  for (const s of [...gb.suggest(w), ...us.suggest(w)]) {
    const k = lower(s);
    if (seen.has(k) || k === lower(w) || s.length < 2 || (s.length > 1 && s === s.toUpperCase())) continue;
    seen.add(k);
    out.push(keepCase(s));
  }
  // best first: fewest letters changed, then the more common word; a changed first letter is a less likely typo
  const lw = lower(w);
  const score = (s) => {
    const k = lower(s);
    const r = rank.has(k) ? Math.log10(rank.get(k) + 10) / 4 : 1.3;
    return distance(lw, k) + r + (k[0] !== lw[0] ? 0.4 : 0) + (/^[A-Z]/.test(s) && !/^[A-Z]/.test(word) ? 0.5 : 0);
  };
  return out.map((s) => ({ s, v: score(s) })).sort((a, b) => a.v - b.v).slice(0, max).map((x) => x.s);
}

/** "Add to dictionary": never flagged again on this device. */
export function addWord(word) {
  const w = lower(String(word || '').trim());
  if (!w) return;
  mine.add(w);
  try { localStorage.setItem(WORDS_KEY, JSON.stringify([...mine].slice(-2000))); } catch { /* storage full */ }
  try { window.electronAPI?.addSpellingWord?.(w); } catch { /* not the desktop app */ }
}

// Damerau–Levenshtein distance (swapped letters count as one change)
function distance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j += 1) d[0][j] = j;
  for (let i = 1; i <= a.length; i += 1) {
    for (let j = 1; j <= b.length; j += 1) {
      const c = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + c);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}
