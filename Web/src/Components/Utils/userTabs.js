/**
 * The Users page tabs by name, for links: /Users?tab=sales opens the Sales tab.
 * The sidebar's Users submenu lists these; the numbers are the Users page's tab ids
 * (account type, or 41–46 for the Sales / IT / Support / Social Media / BGC / Compliance teams, 47 for Placement
 * (candidates at the PLACED pipeline step), 0 for All).
 */
export const USER_TAB_KEYS = { all: 0, candidates: 5, placement: 47, sales: 41, compliance: 46, recruiters: 4, it: 42, support: 43, social: 44, bgc: 45, calling: 6, hr: 2, managers: 3, subadmins: 7, admins: 1 };
