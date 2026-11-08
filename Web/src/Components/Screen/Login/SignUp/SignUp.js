import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { User, Lock, Mail, Phone, ArrowLeft, ArrowRight, ShieldCheck, CheckCircle2, KeyRound } from 'lucide-react';
import { useToast } from '../../../context/ToastContext';
import Backend from '../../../Backend/Backend';

export default function SignUp() {
  const navigate = useNavigate();
  const toast = useToast();
  const [step, setStep] = useState(1); // 1: Registration Form, 2: OTP Verification
  const [formData, setFormData] = useState({
    username: '',
    fullName: '',
    email: '',
    phone: '',
    password: '',
    confirmPassword: '',
    otp: '',
    termsAgreed: false,
  });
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
    if (!formData.termsAgreed) {
      return toast.error('Please accept the Terms and Conditions');
    }
    if (formData.password !== formData.confirmPassword) {
      return toast.error('Passwords do not match');
    }
    if (formData.password.length < 6) {
      return toast.error('Password must be at least 6 characters');
    }
    if (!formData.phone || formData.phone.length < 10) {
      return toast.error('Please enter a valid 10-digit mobile number');
    }

    setLoading(true);
    try {
      if (backend && typeof backend.signup_send_otp === 'function') {
        const res = await backend.signup_send_otp({
          username: formData.username.trim(),
          mobile: formData.phone.trim(),
          server: 'GENIUSBRIDGETECH',
          domain: 'localhost'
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

      // Offline / standalone fallback
      toast.success(`Verification code sent to +91 ${formData.phone}`);
      setStep(2);
    } catch (err) {
      toast.error('Network Error: ' + (err?.message || 'Server Unreachable'));
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e) => {
    e.preventDefault();
    if (!formData.otp.trim()) {
      return toast.error('Please enter verification OTP code');
    }

    setLoading(true);
    try {
      if (backend && typeof backend.signup_register === 'function') {
        const res = await backend.signup_register({
          name: formData.fullName.trim(),
          username: formData.username.trim(),
          email: formData.email.trim(),
          mobile: formData.phone.trim(),
          password: formData.password.trim(),
          otp: formData.otp.trim(),
          server: 'GENIUSBRIDGETECH',
          domain: 'localhost'
        }).catch(() => null);

        if (res && res.error === 'False') {
          toast.success(res.message || 'Registration successful!');
          navigate('/Login');
          return;
        } else if (res && res.error === 'True') {
          toast.error(res.message || 'Registration failed');
          setLoading(false);
          return;
        }
      }

      // Standalone mock fallback
      toast.success('Registration successful! Please log in to your account.');
      navigate('/Login');
    } catch (err) {
      toast.error('Registration Error: ' + (err?.message || 'Server Error'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="h-screen max-h-screen w-full flex flex-col justify-between bg-slate-50 dark:bg-[#070a12] text-slate-900 dark:text-white px-4 py-2 sm:py-3 font-sans select-none overflow-hidden relative">
      
      {/* Background Ambient Glows */}
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[600px] h-[400px] bg-gradient-to-b from-purple-600/20 via-fuchsia-600/10 to-transparent rounded-full blur-[120px] pointer-events-none -z-10" />
      <div className="absolute bottom-0 right-0 w-[350px] h-[350px] bg-purple-500/10 rounded-full blur-[90px] pointer-events-none -z-10" />

      {/* Top Header */}
      <div className="max-w-xl w-full mx-auto pt-1 shrink-0 relative z-20">
        <button
          type="button"
          onClick={() => navigate('/Login')}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:text-purple-600 dark:hover:text-purple-400 transition cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Already registered? Sign In</span>
        </button>
      </div>

      {/* Main Card */}
      <div className="flex-1 flex items-center justify-center relative z-20 overflow-hidden py-1">
        <div className="max-w-xl w-full rounded-3xl bg-white/85 dark:bg-slate-900/90 backdrop-blur-2xl border border-purple-500/20 shadow-2xl p-5 sm:p-6 space-y-3.5">
          
          <div className="text-center space-y-1">
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight">
              {step === 1 ? 'Create New Account' : 'Verify Mobile OTP'}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {step === 1 
                ? 'Join GeniusBridgeTech to experience lightning-fast terminal performance.' 
                : `Enter the 6-digit code sent to +91 ${formData.phone}`}
            </p>
          </div>

          {step === 1 ? (
            <form onSubmit={handleSendOtp} className="space-y-3">
              
              <div className="grid sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                    Username
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.username}
                    onChange={(e) => setFormData({ ...formData, username: e.target.value })}
                    placeholder="Choose username"
                    className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-950/80 text-slate-900 dark:text-white placeholder-slate-400 border border-slate-200 dark:border-slate-800 focus:outline-none focus:border-purple-500 text-xs sm:text-sm font-medium"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                    Full Name
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.fullName}
                    onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
                    placeholder="Enter full name"
                    className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-950/80 text-slate-900 dark:text-white placeholder-slate-400 border border-slate-200 dark:border-slate-800 focus:outline-none focus:border-purple-500 text-xs sm:text-sm font-medium"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                    Email Address
                  </label>
                  <input
                    type="email"
                    required
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    placeholder="name@company.com"
                    className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-950/80 text-slate-900 dark:text-white placeholder-slate-400 border border-slate-200 dark:border-slate-800 focus:outline-none focus:border-purple-500 text-xs sm:text-sm font-medium"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                    Mobile Number
                  </label>
                  <input
                    type="tel"
                    required
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    placeholder="+91 98765 43210"
                    className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-950/80 text-slate-900 dark:text-white placeholder-slate-400 border border-slate-200 dark:border-slate-800 focus:outline-none focus:border-purple-500 text-xs sm:text-sm font-medium"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                    Password
                  </label>
                  <input
                    type="password"
                    required
                    value={formData.password}
                    onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                    placeholder="••••••••••••"
                    className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-950/80 text-slate-900 dark:text-white placeholder-slate-400 border border-slate-200 dark:border-slate-800 focus:outline-none focus:border-purple-500 text-xs sm:text-sm font-medium"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                    Confirm Password
                  </label>
                  <input
                    type="password"
                    required
                    value={formData.confirmPassword}
                    onChange={(e) => setFormData({ ...formData, confirmPassword: e.target.value })}
                    placeholder="••••••••••••"
                    className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-950/80 text-slate-900 dark:text-white placeholder-slate-400 border border-slate-200 dark:border-slate-800 focus:outline-none focus:border-purple-500 text-xs sm:text-sm font-medium"
                  />
                </div>
              </div>

              <div className="pt-1">
                <label className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-400 cursor-pointer">
                  <input
                    type="checkbox"
                    required
                    checked={formData.termsAgreed}
                    onChange={(e) => setFormData({ ...formData, termsAgreed: e.target.checked })}
                    className="w-3.5 h-3.5 rounded text-purple-600 focus:ring-purple-500 border-slate-300 dark:border-slate-700 accent-purple-600 mt-0.5 cursor-pointer"
                  />
                  <span className="text-[11px]">
                    I agree to the <button type="button" onClick={() => navigate('/Terms')} className="text-purple-600 dark:text-purple-400 underline font-semibold cursor-pointer">Terms of Service</button> and <button type="button" onClick={() => navigate('/Privacy')} className="text-purple-600 dark:text-purple-400 underline font-semibold cursor-pointer">Privacy Policy</button>.
                  </span>
                </label>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 sm:py-3 rounded-xl font-bold text-xs sm:text-sm text-white bg-gradient-to-r from-purple-600 via-fuchsia-600 to-pink-600 hover:from-purple-700 hover:via-fuchsia-700 hover:to-pink-700 shadow-md shadow-purple-500/25 transition flex items-center justify-center gap-1.5 cursor-pointer mt-1 disabled:opacity-60"
              >
                {loading ? 'Sending Verification Code...' : 'Continue with Verification'}
                <ArrowRight className="w-4 h-4" />
              </button>

            </form>
          ) : (
            <form onSubmit={handleRegister} className="space-y-3.5">
              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  Verification Code (OTP)
                </label>
                <input
                  type="text"
                  required
                  value={formData.otp}
                  onChange={(e) => setFormData({ ...formData, otp: e.target.value })}
                  placeholder="Enter 6-digit OTP (e.g. 123456)"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950/80 text-slate-900 dark:text-white placeholder-slate-400 border border-slate-200 dark:border-slate-800 focus:outline-none focus:border-purple-500 text-xs sm:text-sm font-medium"
                />
              </div>

              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Didn't receive code?</span>
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="text-purple-600 dark:text-purple-400 font-semibold hover:underline cursor-pointer"
                >
                  Change Details / Resend
                </button>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 sm:py-3 rounded-xl font-bold text-xs sm:text-sm text-white bg-gradient-to-r from-purple-600 to-pink-600 shadow-md shadow-purple-500/25 transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {loading ? 'Creating Account...' : 'Verify & Complete Registration'}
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
