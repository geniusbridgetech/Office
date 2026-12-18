import { BedDouble, Utensils, Handshake, Boxes, Users, Briefcase, ReceiptIndianRupee, MessagesSquare } from 'lucide-react';

/**
 * What a workspace is for. Chosen when the workspace is created (Add a workspace); saved on the server with it
 * (workspaces.categories) and kept here as `workspaceCategories` (set at sign-in, refreshed by getMyAppAccess).
 * Each category turns on its screens:
 *   paths / rail   screens that already exist, shown only when a chosen category has them
 *   adds / addRail screens made for the category (Hotel, Restaurant, ERP), added to the app for it
 *   open           where its card on the Home screen goes
 *   hides          office screens, rail tabs and sidebar sections the category does not use (kept when another chosen
 *                  category needs them: Team chat keeps Channels and Direct messages, Hiring keeps Candidates)
 * A workspace with no categories (GBT and older workspaces) shows everything, as before.
 */
export const WORKSPACE_CATEGORIES = [
  { id: 'hotel', title: 'Hotel', sub: 'Rooms, bookings, check-in', icon: BedDouble, tone: 'text-teal-700 bg-teal-50 border-teal-100 dark:text-teal-300 dark:bg-teal-950/40 dark:border-teal-900',
    paths: [], rail: [], adds: ['/Hotel'], addRail: ['hotel'], open: '/Hotel' },
  { id: 'restaurant', title: 'Restaurant', sub: 'Tables, orders, kitchen', icon: Utensils, tone: 'text-orange-700 bg-orange-50 border-orange-100 dark:text-orange-300 dark:bg-orange-950/40 dark:border-orange-900',
    paths: [], rail: [], adds: ['/Restaurant'], addRail: ['restaurant'], open: '/Restaurant',
    // office tools a restaurant does not use: gone from the sidebar and the rail
    hides: { paths: ['/GBTDesk', '/Workspace3D', '/Reports', '/Website'],
      rail: ['reports', 'candidates'], sections: ['Candidates', 'Channels', 'Direct messages'] } },
  { id: 'crm', title: 'CRM', sub: 'Leads, deals, follow-ups', icon: Handshake, tone: 'text-indigo-700 bg-indigo-50 border-indigo-100 dark:text-indigo-300 dark:bg-indigo-950/40 dark:border-indigo-900',
    paths: ['/Sales', '/SalesCrew', '/LinkedInLeads', '/LinkedInBot', '/Leads', '/Calling', '/Phone'], rail: ['sales'], adds: [], addRail: [], open: '/Sales' },
  { id: 'erp', title: 'ERP', sub: 'Stock, purchase, vendors', icon: Boxes, tone: 'text-amber-700 bg-amber-50 border-amber-100 dark:text-amber-300 dark:bg-amber-950/40 dark:border-amber-900',
    paths: [], rail: [], adds: ['/ERP'], addRail: ['erp'], open: '/ERP' },
  { id: 'hr', title: 'HR & Payroll', sub: 'Attendance, leave, salary', icon: Users, tone: 'text-rose-700 bg-rose-50 border-rose-100 dark:text-rose-300 dark:bg-rose-950/40 dark:border-rose-900',
    paths: ['/Attendance', '/Calendar', '/Payroll', '/Shifts', '/HR', '/IdCards'], rail: ['attendance', 'payroll'], adds: [], addRail: [], open: '/Attendance' },
  { id: 'hiring', title: 'Hiring', sub: 'Candidates to placement', icon: Briefcase, tone: 'text-red-800 bg-red-50 border-red-100 dark:text-red-300 dark:bg-red-950/40 dark:border-red-900',
    paths: ['/Hiring', '/Board', '/MyCandidates', '/AutoApply', '/ResumeMaker', '/BGC', '/Resumes', '/Applications', '/Placement', '/CandidateUpdates'], rail: ['hiring', 'board', 'candidates', 'autoapply', 'resume'], adds: [], addRail: [], open: '/Hiring' },
  { id: 'billing', title: 'Billing', sub: 'Invoices, GST, payments', icon: ReceiptIndianRupee, tone: 'text-emerald-700 bg-emerald-50 border-emerald-100 dark:text-emerald-300 dark:bg-emerald-950/40 dark:border-emerald-900',
    paths: ['/Billing', '/Payments', '/Expenses'], rail: ['billing', 'expenses'], adds: [], addRail: [], open: '/Billing' },
  { id: 'chat', title: 'Team chat', sub: 'Chat, calls, mail, docs', icon: MessagesSquare, tone: 'text-sky-700 bg-sky-50 border-sky-100 dark:text-sky-300 dark:bg-sky-950/40 dark:border-sky-900',
    paths: ['/GBTConnect', '/Activity', '/Mail', '/Meet', '/Docs', '/Sheets'], rail: ['chat', 'mail', 'meet', 'docs', 'sheets'], adds: [], addRail: [], open: '/GBTConnect' },
];

const IDS = WORKSPACE_CATEGORIES.map((c) => c.id);
/** The signed-in workspace's categories ([] = not set: everything shows). */
export const workspaceCategories = () => {
  try {
    const v = JSON.parse(localStorage.getItem('workspaceCategories') || '[]');
    return Array.isArray(v) ? v.filter((c) => IDS.includes(c)) : [];
  } catch { return []; }
};
export const hasCategory = (id) => workspaceCategories().includes(id);
/** Saves the categories; returns true when they changed. */
export const saveWorkspaceCategories = (list) => {
  const v = JSON.stringify((Array.isArray(list) ? list : []).filter((c) => IDS.includes(c)));
  let old = null;
  try { old = localStorage.getItem('workspaceCategories'); localStorage.setItem('workspaceCategories', v); } catch { /* storage blocked */ }
  return old !== v;
};

/** What the chosen categories hide: { paths, rail, sections } as Sets (empty when nothing is hidden). */
export const categoryHides = () => {
  const cats = workspaceCategories();
  const on = WORKSPACE_CATEGORIES.filter((c) => cats.includes(c.id));
  const keepPath = new Set(on.flatMap((c) => c.paths));
  const keepRail = new Set(on.flatMap((c) => c.rail));
  const keepSection = new Set([...(cats.includes('chat') ? ['Channels', 'Direct messages'] : []), ...(cats.includes('hiring') ? ['Candidates'] : [])]);
  const h = on.map((c) => c.hides).filter(Boolean);
  return {
    paths: new Set(h.flatMap((x) => x.paths || []).filter((p) => !keepPath.has(p))),
    rail: new Set(h.flatMap((x) => x.rail || []).filter((r) => !keepRail.has(r))),
    sections: new Set(h.flatMap((x) => x.sections || []).filter((t) => !keepSection.has(t))),
  };
};

/**
 * An app (paths + rail ids) narrowed to the workspace's categories: screens of categories not chosen go,
 * screens made for the chosen ones come in. Unchanged when the workspace has no categories.
 */
export const narrowToCategories = (app) => {
  const cats = workspaceCategories();
  if (!app || !cats.length) return app;
  const on = WORKSPACE_CATEGORIES.filter((c) => cats.includes(c.id));
  const off = WORKSPACE_CATEGORIES.filter((c) => !cats.includes(c.id));
  const keepPath = new Set(on.flatMap((c) => c.paths));
  const keepRail = new Set(on.flatMap((c) => c.rail));
  const dropPath = new Set(off.flatMap((c) => c.paths).filter((p) => !keepPath.has(p)));
  const dropRail = new Set(off.flatMap((c) => c.rail).filter((r) => !keepRail.has(r)));
  const hides = categoryHides();
  return {
    ...app,
    paths: [...new Set([...app.paths.filter((p) => !dropPath.has(p) && !hides.paths.has(p)), ...on.flatMap((c) => c.adds)])],
    rail: [...new Set([...app.rail.filter((r) => !dropRail.has(r) && !hides.rail.has(r)), ...on.flatMap((c) => c.addRail)])],
  };
};
