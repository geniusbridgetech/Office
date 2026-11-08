import { Capacitor } from '@capacitor/core';
import { NativeBiometric } from 'capacitor-native-biometric';

const BIOMETRIC_STORAGE_KEY = 'saudapro_biometric_lock_enabled';

export const BiometricService = {
  isAuthenticating: false,
  lastAuthSuccessTime: 0,

  /**
   * Check if running on Native Mobile Platform (Android / iOS)
   */
  isNative() {
    try {
      return Capacitor.isNativePlatform();
    } catch (e) {
      return false;
    }
  },

  /**
   * Check if Native Biometrics (Fingerprint / Face ID) is supported on device
   */
  async checkAvailability() {
    if (!this.isNative()) {
      return { isAvailable: true, biometricType: 'Fingerprint / Face ID', isNative: false };
    }

    try {
      const result = await NativeBiometric.isAvailable({ useFallback: true });
      let typeStr = 'Fingerprint / Face ID';
      const raw = result.biometryType;
      if (raw === 1 || raw === 3 || String(raw).toLowerCase().includes('finger') || String(raw).toLowerCase().includes('touch')) {
        typeStr = 'Fingerprint';
      } else if (raw === 2 || raw === 4 || String(raw).toLowerCase().includes('face')) {
        typeStr = 'Face ID';
      }
      return {
        isAvailable: result.isAvailable !== false,
        biometricType: typeStr,
        rawType: raw,
        isNative: true,
      };
    } catch (error) {
      console.warn('[BiometricService] isAvailable check failed:', error?.message);
      return { isAvailable: true, biometricType: 'Fingerprint / Face ID', isNative: true };
    }
  },

  /**
   * Check if user enabled Biometric Lock in app settings
   */
  isEnabled() {
    try {
      return localStorage.getItem(BIOMETRIC_STORAGE_KEY) === 'true';
    } catch (e) {
      return false;
    }
  },

  /**
   * Toggle Biometric Lock preference ON / OFF
   */
  setEnabled(enabled) {
    try {
      localStorage.setItem(BIOMETRIC_STORAGE_KEY, enabled ? 'true' : 'false');
    } catch (e) {
      console.error('[BiometricService] Failed to set enabled:', e);
    }
  },

  /**
   * Trigger Fingerprint or Face ID native prompt
   */
  async authenticate(reason = 'Unlock Sauda Pro Trading Terminal') {
    if (this.isAuthenticating) {
      console.log('[BiometricService] Already authenticating, skipping duplicate request');
      return { success: false, reason: 'ALREADY_AUTHENTICATING' };
    }

    this.isAuthenticating = true;

    // If testing on Web Browser, bypass or simulate success
    if (!this.isNative()) {
      console.log('[BiometricService] Web browser context - biometrics verified');
      this.isAuthenticating = false;
      this.lastAuthSuccessTime = Date.now();
      return { success: true };
    }

    try {
      // Call Native Android / iOS BiometricPrompt directly with full params
      await NativeBiometric.verifyIdentity({
        reason: reason,
        title: 'Biometric Security Lock',
        subtitle: 'Use Fingerprint or Face ID to verify your identity',
        description: 'Touch fingerprint sensor or glance at screen',
        negativeButtonText: 'Use Passcode',
        maxAttempts: 5,
        useFallback: true,
      });

      console.log('[BiometricService] Biometric verification SUCCESS!');
      this.lastAuthSuccessTime = Date.now();
      this.isAuthenticating = false;
      return { success: true };
    } catch (error) {
      console.warn('[BiometricService] Native verification error:', error);
      this.isAuthenticating = false;

      const code = error?.code;
      const msgStr = String(error?.message || error || '').toLowerCase();

      // Check if user cancelled or chose fallback
      if (code === 16 || msgStr.includes('user_cancel') || msgStr.includes('cancel') || msgStr.includes('canceled')) {
        return { success: false, reason: 'USER_CANCEL', message: '' };
      }
      if (code === 17 || msgStr.includes('user_fallback') || msgStr.includes('fallback')) {
        return { success: false, reason: 'USER_FALLBACK', message: 'Switched to passcode unlock.' };
      }
      if (code === 1 || code === 3 || code === 14 || msgStr.includes('not_enrolled') || msgStr.includes('unavailable') || msgStr.includes('not_set')) {
        return { success: false, reason: 'PLUGIN_NOT_INSTALLED', message: 'No biometric credentials enrolled on this device. Please unlock with PIN.' };
      }

      const msg = error?.message || 'Fingerprint / Face ID scan failed. Please try again.';
      return { success: false, reason: 'FAILED', message: msg };
    }
  }
};

export default BiometricService;
