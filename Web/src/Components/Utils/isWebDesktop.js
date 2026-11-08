import { Capacitor } from '@capacitor/core';

/**
 * Returns true ONLY when accessing from a Web Desktop Browser (PC/Mac browser).
 * Returns false on Mobile Native Capacitor App, Electron Desktop App, and Mobile Web Browser.
 */
export const isWebDesktop = () => {
  try {
    // 1. Native Capacitor Mobile App (Android / iOS)
    if (Capacitor.isNativePlatform()) return false;

    // 2. Electron Desktop App
    if (
      window.electron ||
      (window.process && window.process.type === 'renderer') ||
      navigator.userAgent.toLowerCase().includes('electron')
    ) {
      return false;
    }

    // 3. Mobile Web Browser (Phone / Tablet userAgent)
    const isMobileWeb = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(
      navigator.userAgent
    );
    if (isMobileWeb) return false;

    // 4. Small mobile screen viewport (< 768px)
    if (window.innerWidth < 768) return false;

    return true;
  } catch (e) {
    return true;
  }
};

export default isWebDesktop;
