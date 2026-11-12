/** The signed-in person's workspace (saved at sign-in). GBT is workspace 1. */
export const workspaceId = () => Number(localStorage.getItem('workspaceId') || 1);
export const workspaceName = () => localStorage.getItem('workspaceName') || 'GeniusBridgeTech';
/** Personal spaces are just for one person: Docs, Sheets and Mail, no chat or company pages. */
export const isPersonal = () => localStorage.getItem('accountKind') === 'personal';
export const PERSONAL_PATHS = ['/', '/Home', '/Profile', '/Mail', '/Docs', '/Sheets'];
export const personalAllows = (path) => PERSONAL_PATHS.some((p) => p === '/' ? path === '/' : path === p || path.startsWith(`${p}/`));
