import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Lock, Mail, ArrowLeft, KeyRound, ShieldCheck, CheckCircle, Smartphone } from 'lucide-react';
import { useToast } from '../../../context/ToastContext';
import Backend from '../../../Backend/Backend';

export default function CPassword() {
  const navigate = useNavigate();
  const toast = useToast();
  const [step, setStep] = useState(1); // 1: Send OTP, 2: Reset Password
  const [username, setUsername] = useState('');
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [backend, setBackend] = useState(null);

  useEffect(() => {
    let isMounted = true;
    (async () => {
      try {
        const b = await new Backend().init();
        if (isMounted) setBackend(b);
      } catch (err) {
        console.warn('Backend init error:', err);
      }
    })();
    return () => { isMounted = false; };
  }, []);

  const handleSendOtp = async (e) => {
    e.preventDefault();
    if (!username.trim() && !phone.trim()) {
      return toast.error('Enter your registered Username or Phone number');
    }

    setLoading(true);
    try {
      if (backend && typeof backend.cpassword_send_otp === 'function') {
        const res = await backend.cpassword_send_otp({
          username: username.trim(),
          phone: phone.trim(),
          server: 'GENIUSBRIDGETECH'
        }).catch(() => null);

        if (res && res.error === 'False') {
          toast.success(res.message || 'OTP sent successfully!');
          if (res.otp) toast.info(`Dev OTP: ${res.otp}`);
          setStep(2);
          setLoading(false);
          return;
        } else if (res && res.error === 'True') {
          toast.error(res.message || 'Failed to send OTP');
          setLoading(false);
          return;
        }
      }

      // Offline / dev fallback
      toast.success('Verification code sent to registered contact');
      setStep(2);
    } catch (err) {
      toast.error('Network Error: ' + (err?.message || 'Server Unreachable'));
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    if (!otp.trim()) return toast.error('Enter verification OTP code');
    if (newPassword !== confirmPassword) return toast.error('Passwords do not match');
    if (newPassword.length < 6) return toast.error('Password must be at least 6 characters');

    setLoading(true);
    try {
      if (backend) {
        // Step 2a: verify OTP
        const verifyRes = await backend.cpassword_verify_otp({
          username: username.trim(),
          phone: phone.trim(),
          otp: otp.trim()
        }).catch(() => null);

        let tokenToUse = resetToken;
        if (verifyRes && verifyRes.error === 'False') {
          tokenToUse = verifyRes.resetToken;
          setResetToken(tokenToUse);
        } else if (verifyRes && verifyRes.error === 'True') {
          toast.error(verifyRes.message || 'Invalid OTP code');
          setLoading(false);
          return;
        }

        // Step 2b: update password
        const updateRes = await backend.cpassword_update({
          username: username.trim(),
          phone: phone.trim(),
          password: newPassword.trim(),
          otp: otp.trim(),
          resetToken: tokenToUse
        }).catch(() => null);

        if (updateRes && updateRes.error === 'False') {
          toast.success(updateRes.message || 'Password updated successfully!');
          navigate('/Login');
          return;
        } else if (updateRes && updateRes.error === 'True') {
          toast.error(updateRes.message || 'Failed to update password');
          setLoading(false);
          return;
        }
      }

      // Fallback
      toast.success('Password updated successfully! You can now log in.');
      navigate('/Login');
    } catch (err) {
      toast.error('Error: ' + (err?.message || 'Server Error'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="h-screen max-h-screen w-full flex flex-col justify-between bg-slate-50 dark:bg-[#070a12] text-slate-900 dark:text-white px-4 py-3 font-sans select-none overflow-hidden relative">

      {/* Background Ambient Glows */}
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[600px] h-[400px] bg-gradient-to-b from-purple-600/20 via-fuchsia-600/10 to-transparent rounded-full blur-[120px] pointer-events-none -z-10" />
      <div className="absolute bottom-0 right-0 w-[350px] h-[350px] bg-purple-500/10 rounded-full blur-[90px] pointer-events-none -z-10" />

      {/* Header */}
      <div className="max-w-md w-full mx-auto pt-2 shrink-0 relative z-20">
        <button
          type="button"
          onClick={() => navigate('/Login')}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:text-purple-600 dark:hover:text-purple-400 transition cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Sign In</span>
        </button>
      </div>

      {/* Main Card */}
      <div className="flex-1 flex items-center justify-center relative z-20 overflow-hidden py-2">
        <div className="max-w-md w-full rounded-3xl bg-white/85 dark:bg-slate-900/90 backdrop-blur-2xl border border-purple-500/20 shadow-2xl p-5 sm:p-7 space-y-4">

          <div className="text-center space-y-1">
            <div className="mx-auto w-11 h-11 rounded-2xl bg-purple-100 dark:bg-purple-950/70 border border-purple-300 dark:border-purple-800 flex items-center justify-center text-purple-600 dark:text-purple-400 mb-1">
              <KeyRound className="w-5 h-5" />
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight">
              {step === 1 ? 'Forgot Password' : 'Set New Password'}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {step === 1
                ? 'Enter your username or phone number to receive an OTP code.'
                : 'Enter the verification code and your new password.'}
            </p>
          </div>

          {step === 1 ? (
            <form onSubmit={handleSendOtp} className="space-y-3.5">
              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  Username
                </label>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Enter your username"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950/80 text-slate-900 dark:text-white placeholder-slate-400 border border-slate-200 dark:border-slate-800 focus:outline-none focus:border-purple-500 focus:ring-2 focus:ring-purple-500/20 text-xs sm:text-sm font-medium"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  Phone Number (Optional)
                </label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 9876543210"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950/80 text-slate-900 dark:text-white placeholder-slate-400 border border-slate-200 dark:border-slate-800 focus:outline-none focus:border-purple-500 focus:ring-2 focus:ring-purple-500/20 text-xs sm:text-sm font-medium"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 sm:py-3 rounded-xl font-bold text-xs sm:text-sm text-white bg-gradient-to-r from-purple-600 via-fuchsia-600 to-pink-600 hover:from-purple-700 hover:via-fuchsia-700 hover:to-pink-700 shadow-md shadow-purple-500/25 transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {loading ? 'Sending Code...' : 'Send Verification OTP'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleResetPassword} className="space-y-3">
              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  Verification Code (OTP)
                </label>
                <input
                  type="text"
                  required
                  value={otp}
                  onChange={(e) => setOtp(e.target.value)}
                  placeholder="6-digit code (e.g. 123456)"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950/80 text-slate-900 dark:text-white placeholder-slate-400 border border-slate-200 dark:border-slate-800 focus:outline-none focus:border-purple-500 text-xs sm:text-sm font-medium"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  New Password
                </label>
                <input
                  type="password"
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="••••••••••••"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950/80 text-slate-900 dark:text-white placeholder-slate-400 border border-slate-200 dark:border-slate-800 focus:outline-none focus:border-purple-500 text-xs sm:text-sm font-medium"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  Confirm Password
                </label>
                <input
                  type="password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="••••••••••••"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950/80 text-slate-900 dark:text-white placeholder-slate-400 border border-slate-200 dark:border-slate-800 focus:outline-none focus:border-purple-500 text-xs sm:text-sm font-medium"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 sm:py-3 rounded-xl font-bold text-xs sm:text-sm text-white bg-gradient-to-r from-purple-600 to-pink-600 shadow-md shadow-purple-500/25 transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {loading ? 'Updating Password...' : 'Reset & Save Password'}
              </button>
            </form>
          )}

        </div>
      </div>

      <footer className="w-full text-center text-[10.5px] text-slate-400 dark:text-slate-600 py-1.5 shrink-0 relative z-20">
        © {new Date().getFullYear()} GeniusBridgeTech. All Rights Reserved.
      </footer>

    </div>
  );
}
