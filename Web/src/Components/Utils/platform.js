import { Capacitor } from '@capacitor/core';

/** Running inside the installed app (desktop app or iPhone / Android app), not in a web browser. */
export const isDesktopApp = () => typeof window !== 'undefined' && (!!window.electronAPI?.isElectron || /Electron/i.test(navigator.userAgent || ''));
export const isPhoneApp = () => { try { return Capacitor.isNativePlatform(); } catch { return false; } };
export const isInstalledApp = () => isDesktopApp() || isPhoneApp();
