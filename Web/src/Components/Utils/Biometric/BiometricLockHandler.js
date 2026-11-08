import React, { useState, useEffect } from 'react';
import { App as CapApp } from '@capacitor/app';
import BiometricService from './BiometricService';
import BiometricLockModal from './BiometricLockModal';

export default function BiometricLockHandler() {
  const [isLocked, setIsLocked] = useState(() => BiometricService.isEnabled());

  useEffect(() => {
    // 1. Initial lock check on app load
    if (BiometricService.isEnabled()) {
      setIsLocked(true);
    }

    // 2. Listen to custom status change events (e.g. toggled in Profile settings)
    const handleStatusChange = () => {
      if (BiometricService.isEnabled()) {
        setIsLocked(true);
      } else {
        setIsLocked(false);
      }
    };
    window.addEventListener('biometric_status_changed', handleStatusChange);

    // Helper: Should app lock right now on app resume?
    const shouldLockApp = () => {
      if (!BiometricService.isEnabled()) return false;
      // Do NOT re-lock if native biometric dialog is currently open
      if (BiometricService.isAuthenticating) return false;
      // Do NOT re-lock if user successfully scanned within the last 10 seconds
      if (Date.now() - BiometricService.lastAuthSuccessTime < 10000) return false;
      return true;
    };

    // 3. Listen to Capacitor native app resume from background
    let capListener = null;
    try {
      capListener = CapApp.addListener('appStateChange', ({ isActive }) => {
        if (isActive && shouldLockApp()) {
          setIsLocked(true);
        }
      });
    } catch (e) {
      console.warn('[BiometricLockHandler] App listener error:', e);
    }

    // 4. Web visibility change fallback
    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && shouldLockApp()) {
        setIsLocked(true);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.removeEventListener('biometric_status_changed', handleStatusChange);
      if (capListener && typeof capListener.remove === 'function') {
        capListener.remove();
      }
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  const handleUnlockSuccess = () => {
    BiometricService.lastAuthSuccessTime = Date.now();
    setIsLocked(false);
  };

  if (!isLocked) return null;

  return (
    <BiometricLockModal
      onUnlocked={handleUnlockSuccess}
    />
  );
}
