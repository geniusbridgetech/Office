/** The signed-in person's workspace (saved at sign-in). GBT is workspace 1. */
export const workspaceId = () => Number(localStorage.getItem('workspaceId') || 1);
export const workspaceName = () => localStorage.getItem('workspaceName') || 'GeniusBridgeTech';
/** Personal spaces are just for one person: Docs, Sheets and Mail, no chat or company pages. */
export const isPersonal = () => localStorage.getItem('accountKind') === 'personal';
export const PERSONAL_PATHS = ['/', '/Home', '/Profile', '/Mail', '/Docs', '/Sheets'];
export const personalAllows = (path) => PERSONAL_PATHS.some((p) => p === '/' ? path === '/' : path === p || path.startsWith(`${p}/`));

/**
 * Saves a sign-in answer (Login or switchWorkspace) the same way the sign-in screen does, then opens the app fresh
 * in that workspace.
 */
export const openSignedIn = (r) => {
  const ws = r.workspace || { id: 1, name: 'GeniusBridgeTech', kind: 'business', categories: [] };
  const storage = {
    userdata: r.userdata || {}, id: r.id, server: 'GBT', username: r.username, token: r.token,
    userType: r.type ?? 4, user_type: r.type ?? 4, IsLoggedIn: '1', tpassword: r.tpassword || 0,
    name: r.userdata?.name || r.username, workspaceId: ws.id, workspaceName: ws.name, accountKind: ws.kind || 'business',
    workspaceCategories: Array.isArray(ws.categories) ? ws.categories : [],
  };
  Object.entries(storage).forEach(([k, v]) => localStorage.setItem(k, typeof v === 'object' && v !== null ? JSON.stringify(v) : String(v)));
  try { localStorage.setItem('railMode', 'home'); } catch { /* ignore */ }
  window.location.hash = '#/';
  window.location.reload();
};
