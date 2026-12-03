/**
 * Sales month sheets carry their year ("Dec 2026", "Oct 2025"), so the same month in two years never mixes.
 * Older entries without a year (e.g. "Dec") are still read: they are treated as the most recent such month.
 */
const SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// old names that were used before months had a year
const OLD = { jan: 0, feb: 1, fab: 1, march: 2, mar: 2, april: 3, apr: 3, may: 4, june: 5, jun: 5, july: 6, jul: 6, august: 7, aug: 7, september: 8, sep: 8, sept: 8, oct: 9, october: 9, nov: 10, november: 10, dec: 11, december: 11 };

/** "Dec 2026" for a date. */
export const sheetMonthOf = (d = new Date()) => `${SHORT[d.getMonth()]} ${d.getFullYear()}`;
/** Today's sheet, e.g. "Dec 2026" in December 2026. */
export const currentSheetMonth = (d = new Date()) => sheetMonthOf(d);
/** Today as the Sales date is written, e.g. "12/1/2026". */
export const todaySalesDate = (d = new Date()) => d.toLocaleDateString('en-US');

/** A month label → a sortable number (year * 12 + month); null when it can't be read. */
export const monthKey = (label, now = new Date()) => {
  const m = /^([A-Za-z]+)\.?\s*(\d{4})?$/.exec(String(label || '').trim());
  if (!m) return null;
  const mi = OLD[m[1].toLowerCase()];
  if (mi === undefined) return null;
  if (m[2]) return Number(m[2]) * 12 + mi;
  // no year: the latest such month that is not in the future
  const cur = now.getFullYear() * 12 + now.getMonth();
  let y = now.getFullYear(); if (y * 12 + mi > cur) y -= 1;
  return y * 12 + mi;
};
export const labelOfKey = (k) => `${SHORT[k % 12]} ${Math.floor(k / 12)}`;
/** Same sheet? ("Dec" from before and "Dec 2026" can be the same month) */
export const sameSheet = (a, b) => { const x = monthKey(a); return x !== null && x === monthKey(b); };

/** Tabs: this month back to the oldest month that has entries (at least 12 months). */
export const sheetTabs = (labels = [], now = new Date()) => {
  const cur = now.getFullYear() * 12 + now.getMonth();
  const keys = labels.map((l) => monthKey(l, now)).filter((k) => k !== null && k <= cur);
  const oldest = Math.min(cur - 11, ...keys);
  const out = [];
  for (let k = cur; k >= oldest; k--) out.push(labelOfKey(k));
  return out;
};
