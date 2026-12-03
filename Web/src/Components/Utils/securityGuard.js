// Desktop app: when someone forces the developer tools open (or starts the app in debug mode), the account is
// flagged for an Admin to review and this device is signed out.
import { api } from '../Screen/Office/officeCommon';
import { localLogout } from '../Backend/Backend';

export const SUSPICIOUS_TEXT = "Suspicious activity detected. We're reviewing your information to protect your account.";

let started = false;
export function startSecurityGuard() {
  if (started || !window.electronAPI?.onSecurityAlert) return;
  started = true;
  window.electronAPI.onSecurityAlert(async (kind) => {
    if (localStorage.getItem('IsLoggedIn') !== '1') return;
    try { await api('reportSecurityEvent', { kind, detail: navigator.userAgent }); } catch { /* sign out anyway */ }
    localLogout(SUSPICIOUS_TEXT);
  });
}
