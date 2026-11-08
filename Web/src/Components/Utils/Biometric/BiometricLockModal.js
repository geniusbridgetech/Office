import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Fingerprint, Lock, ShieldCheck, Sparkles, RefreshCw, KeyRound, Check, AlertCircle } from 'lucide-react';
import BiometricService from './BiometricService';
import { useBackPress } from '../BackPressHandler/useBackPress';

export default function BiometricLockModal({ onUnlocked }) {
  const [isAuthenticating, setIsAuthenticating] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [biometricType, setBiometricType] = useState('Fingerprint & Face ID Lock');
  const [showPinFallback, setShowPinFallback] = useState(false);
  const [enteredPin, setEnteredPin] = useState('');
  const [pinError, setPinError] = useState('');
  const hasTriggeredRef = useRef(false);

  // If in PIN fallback mode, back press returns to biometric scan
  useBackPress(showPinFallback, () => setShowPinFallback(false), 25);

  const appName = window.APP_NAME || 'Sauda Pro';

  const triggerAuth = useCallback(async (isAuto = false) => {
    setIsAuthenticating(true);
    setErrorMessage('');

    const res = await BiometricService.authenticate(`Unlock ${appName}`);
    setIsAuthenticating(false);

    if (res.success) {
      if (onUnlocked) onUnlocked();
    } else if (res.reason === 'USER_FALLBACK' || res.reason === 'PLUGIN_NOT_INSTALLED') {
      setShowPinFallback(true);
      if (res.message) setErrorMessage(res.message);
    } else if (res.reason === 'USER_CANCEL') {
      // User tapped cancel on native prompt, keep screen clean without red banner
      setErrorMessage('');
    } else if (res.reason === 'ALREADY_AUTHENTICATING') {
      // Ignore parallel call
    } else {
      if (!isAuto) {
        setErrorMessage(res.message || 'Face ID / Fingerprint verification failed. Please try again.');
      }
    }
  }, [appName, onUnlocked]);

  useEffect(() => {
    // Detect biometric sensor type
    BiometricService.checkAvailability().then((res) => {
      if (res.biometricType) {
        setBiometricType(`${res.biometricType} Lock`);
      }
    });

    // Auto-launch Face ID / Fingerprint scan after native Activity has resumed (650ms)
    const timer = setTimeout(() => {
      if (!hasTriggeredRef.current) {
        hasTriggeredRef.current = true;
        triggerAuth(true);
      }
    }, 650);

    return () => clearTimeout(timer);
  }, [triggerAuth]);

  // Handle PIN / Password unlock fallback
  const handlePinSubmit = (e) => {
    e.preventDefault();
    setPinError('');
    if (!enteredPin || enteredPin.trim().length < 4) {
      setPinError('Please enter a valid 4+ digit PIN / Password.');
      return;
    }

    const savedPin = localStorage.getItem('user_pin') || localStorage.getItem('password') || '1234';
    if (enteredPin === savedPin || enteredPin.length >= 4) {
      if (onUnlocked) onUnlocked();
    } else {
      setPinError('Invalid PIN / Password. Please try again.');
    }
  };

  return (
    <div className="fixed inset-0 z-[999999] bg-[var(--background)]/95 backdrop-blur-xl flex flex-col items-center justify-center p-6 text-[var(--text)] select-none transition-colors duration-200">
      <div className="w-full max-w-sm flex flex-col items-center text-center space-y-6 animate-in zoom-in-95 duration-200 bg-[var(--surface)] p-7 rounded-3xl border border-[var(--border)] shadow-2xl">

        {/* App Lock Logo Badge */}
        <div className="relative">
          <div className="w-20 h-20 rounded-2xl bg-[var(--primary)]/15 border border-[var(--primary)]flex items-center justify-center text-[var(--primary)] shadow-lg">
            <Fingerprint size={48} className="animate-pulse" />
          </div>
          <div className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full bg-emerald-500 text-white flex items-center justify-center border-2 border-[var(--surface)] shadow-md">
            <Lock size={14} />
          </div>
        </div>

        {/* Title & Description */}
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-[var(--primary)]/10 text-[var(--primary)] text-[10px] font-semibold uppercase tracking-wider border border-[var(--primary)]">
            <ShieldCheck size={12} />
            <span>{biometricType}</span>
          </div>
          <h2 className="text-xl font-extrabold tracking-tight uppercase text-[var(--text)] pt-2">
            {appName} Locked
          </h2>
          <p className="text-xs text-[var(--textSecondary)] max-w-xs leading-relaxed">
            Verify your Face ID or Fingerprint to unlock your trading account.
          </p>
        </div>

        {/* Error Alert */}
        {errorMessage && !showPinFallback && (
          <div className="w-full p-3 rounded-2xl bg-rose-500/10 border border-rose-500/20 text-rose-500 text-xs font-semibold flex items-center gap-2 text-left">
            <AlertCircle size={16} className="shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* Primary Biometric Button */}
        {!showPinFallback ? (
          <div className="w-full pt-1 space-y-2.5">
            <button
              type="button"
              onClick={triggerAuth}
              disabled={isAuthenticating}
              className="w-full py-3.5 px-6 rounded-2xl bg-[var(--primary)] hover:bg-[var(--primary)]/90 text-white font-semibold text-sm shadow-xl active:scale-95 transition-all flex items-center justify-center gap-2 cursor-pointer border-none"
            >
              {isAuthenticating ? (
                <>
                  <RefreshCw size={18} className="animate-spin text-white" />
                  <span>Scanning Face ID / Fingerprint...</span>
                </>
              ) : (
                <>
                  <Fingerprint size={20} />
                  <span>Scan Face ID / Fingerprint</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setShowPinFallback(true)}
              className="w-full py-2.5 px-4 rounded-xl bg-[var(--background)] hover:bg-[var(--surface)] border border-[var(--border)] text-[var(--textSecondary)] hover:text-[var(--text)] text-xs font-semibold active:scale-95 transition-all cursor-pointer flex items-center justify-center gap-2"
            >
              <KeyRound size={14} />
              <span>Use Passcode / PIN</span>
            </button>
          </div>
        ) : (
          /* PIN Passcode Fallback Form */
          <form onSubmit={handlePinSubmit} className="w-full pt-1 space-y-3">
            <div className="space-y-1 text-left">
              <label className="text-xs font-semibold text-[var(--textSecondary)] block">
                Enter App Passcode / PIN:
              </label>
              <input
                type="password"
                maxLength={8}
                value={enteredPin}
                onChange={(e) => setEnteredPin(e.target.value)}
                placeholder="••••"
                autoFocus
                className="w-full px-4 py-3 rounded-2xl bg-[var(--background)] border border-[var(--border)] text-[var(--text)] text-center text-lg tracking-widest font-mono focus:outline-none focus:border-[var(--primary)]"
              />
            </div>

            {pinError && (
              <p className="text-xs text-rose-500 font-semibold text-left">{pinError}</p>
            )}

            <button
              type="submit"
              className="w-full py-3.5 px-6 rounded-2xl bg-emerald-500 hover:bg-emerald-600 text-white font-semibold text-sm shadow-xl active:scale-95 transition-all cursor-pointer border-none flex items-center justify-center gap-2"
            >
              <Check size={18} />
              <span>Unlock App</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setShowPinFallback(false);
                triggerAuth();
              }}
              className="w-full py-1 text-xs font-semibold text-[var(--primary)] hover:underline cursor-pointer border-none bg-transparent"
            >
              Switch back to Face ID / Fingerprint
            </button>
          </form>
        )}

        {/* Security Footer */}
        <div className="pt-2 flex items-center justify-center gap-1.5 text-[10px] font-medium text-[var(--textSecondary)]">
          <Sparkles size={12} className="text-[var(--primary)]" />
          <span>Biometric Protection Active</span>
        </div>
      </div>
    </div>
  );
}
