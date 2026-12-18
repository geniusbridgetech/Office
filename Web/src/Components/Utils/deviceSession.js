// Older sign-ins share one token per account. On start the app asks the server for a token of its own
// (one session per device), so it shows in Profile menu → Devices and can be signed out on its own.
import { api } from '../Screen/Office/officeCommon';

const payload = (t) => {
  try { return JSON.parse(atob(String(t).split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))); } catch { return null; }
};

let running = false;
export async function upgradeDeviceSession() {
  if (running) return;
  const token = localStorage.getItem('token');
  if (!token || localStorage.getItem('IsLoggedIn') !== '1') return;
  const p = payload(token);
  if (!p || p.sid || p.guest) return; // already a device token
  running = true;
  try {
    // which app this is (desktop app, iPhone / Android app or a browser), for Users → Login History
    const platform = window.electronAPI?.isElectron ? 'desktop' : window.Capacitor?.isNativePlatform?.() ? window.Capacitor.getPlatform() : 'web';
    const r = await api('upgradeSession', { platform });
    if (r?.error === 'False' && r.data?.token && localStorage.getItem('token') === token) localStorage.setItem('token', r.data.token);
  } catch { /* try again next start */ } finally { running = false; }
}
