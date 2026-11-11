import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { 
  User, 
  Lock, 
  Eye, 
  EyeOff, 
  LogIn, 

  Sun, 
  Moon, 
  ArrowRight,
  MessagesSquare,
  GitBranch,
  Video,
} from 'lucide-react';
import { v4 as uuid } from 'uuid';
import Backend from '../../../Backend/Backend';
import { playLogin, playError } from '../../../Sound/SoundManager';
import { useToast } from '../../../context/ToastContext';
import { useTheme } from '../../../context/ThemeContext';

export default function Login() {
  const toast = useToast();
  const navigate = useNavigate();
  const { themeName, toggleTheme } = useTheme();
  const isDark = themeName === 'dark';

  // --- State ---
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [backend, setBackend] = useState(null);
  const [ip, setIp] = useState('');
  const [location, setLocation] = useState({ latitude: '', longitude: '', city: '', country: '' });

  // Active Server Resolution
  const [activeServer, setActiveServer] = useState(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const fromUrl = params.get('theme') || params.get('server');
      if (fromUrl) return fromUrl.toUpperCase().trim();
    } catch (e) {}

    return String(
      (typeof window !== 'undefined' && (window.SERVER || window.Server || window.APP_NAME)) ||
      localStorage.getItem('server') ||
      localStorage.getItem('active_server') ||
      'GENIUSBRIDGETECH'
    ).toUpperCase().trim();
  });

  // Fetch IP & Geolocation
  const fetchLocation = useCallback(async () => {
    try {
      if (navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            const { latitude, longitude } = pos.coords;
            const coords = { latitude, longitude, timestamp: new Date().toISOString() };
            try {
              localStorage.setItem('user_location', JSON.stringify(coords));
            } catch (e) {}
            setLocation(prev => ({ ...prev, latitude: String(latitude), longitude: String(longitude) }));
          },
          async () => {
            try {
              const res = await fetch('https://geolocation-db.com/json/').then(r => r.json());
              setIp(res.IPv4 || '');
              setLocation({ latitude: res.latitude || '', longitude: res.longitude || '', city: res.city || 'Detected', country: res.country_name || 'India' });
            } catch (e) {}
          },
          { timeout: 3000, enableHighAccuracy: false }
        );
      }
    } catch (err) {
      console.warn('Location detection:', err);
    }
  }, []);

  // Initialize Backend instance
  useEffect(() => {
    let isMounted = true;
    (async () => {
      try {
        const b = await new Backend().init();
        if (isMounted) {
          setBackend(b);
          fetchLocation();
        }
      } catch (err) {
        console.warn('Backend init error:', err);
      }
    })();

    return () => {
      isMounted = false;
    };
  }, [fetchLocation]);

  const saveLoginData = (r) => {
    const storage = {
      userdata: r.userdata || {},
      id: r.id || '1',
      server: r.server || activeServer,
      username: r.username || username,
      token: r.token || 'token_' + uuid(),
      userType: r.type !== undefined ? r.type : 4,
      user_type: r.type !== undefined ? r.type : 4,
      IsLoggedIn: '1',
      sound: 'true',
      tpassword: r.tpassword || 0,
    };

    Object.entries(storage).forEach(([key, val]) => {
      if (typeof val === 'object' && val !== null) {
        localStorage.setItem(key, JSON.stringify(val));
      } else {
        localStorage.setItem(key, String(val));
      }
    });

  };

  // Main login handler
  const performLogin = async (authPayload) => {
    try {
      let r;
      if (backend && typeof backend.login === 'function') {
        r = await backend.login(authPayload).catch(() => null);
      }

      // If backend returns success or is in standalone demo mode
      if (r && r.error === 'False') {
        saveLoginData(r);
        toast.success(r.message || 'Login Successful!');
        playLogin();
        window.dispatchEvent(new Event('auth_state_changed'));
        navigate('/');
        return true;
      } else if (r && r.error === 'True') {
        toast.error(r.message || 'Invalid Credentials');
        playError();
        return false;
      } else {
        // Never log in without a real server response
        toast.error('Cannot reach the server. Please check your connection and try again.');
        playError();
        return false;
      }
    } catch (err) {
      toast.error('Authentication Error: ' + (err?.message || 'Server Unreachable'));
      playError();
      return false;
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!username.trim()) {
      toast.error('Please enter your username');
      return;
    }
    if (!password.trim()) {
      toast.error('Please enter your password');
      return;
    }

    setIsLoading(true);

    const authPayload = {
      server: activeServer,
      username: username.trim(),
      password: password.trim(),
      device: 'Web Client',
      devicename: navigator.userAgent.substring(0, 30),
      devicetype: 'Desktop Web',
      deviceid: uuid(),
      deviceip: ip,
      ...location,
    };

    // Ensure any legacy remembered credentials are removed
    localStorage.removeItem('rememberMe');
    localStorage.removeItem('savedUsername');

    await performLogin(authPayload);
    setIsLoading(false);
  };


  return (
    <div className="h-screen max-h-screen w-full flex bg-white dark:bg-[#1a1d21] text-slate-900 dark:text-white overflow-hidden font-sans">

      {/* Left: aubergine welcome panel (large screens) */}
      <aside className="hidden lg:flex w-[46%] max-w-[640px] flex-col justify-between bg-aub-side dark:bg-aub-darkSide text-white p-12 relative overflow-hidden">
        <div className="flex items-center gap-3 relative">
          <img src="/logo.png" alt="" className="w-10 h-10 rounded-xl bg-white p-1 object-contain" />
          <div>
            <p className="text-xl font-black leading-tight">GBT Office</p>
            <p className="text-sm text-white/60">GeniusBridgeTech</p>
          </div>
        </div>
        <div className="relative">
          <h2 className="text-[52px] leading-[1.05] font-black tracking-tight">Your whole office,<br />working together.</h2>
          <p className="mt-5 text-lg text-white/75 max-w-md">Candidates, chat, meetings and attendance, all in one place for the GeniusBridgeTech team.</p>
          <ul className="mt-10 space-y-4">
            {[[GitBranch, 'Pipeline', 'Sales to placement, one record per candidate'], [MessagesSquare, 'Chat', 'Direct messages, groups and announcements'], [Video, 'Meet', 'Voice, video and screen sharing']].map(([Icon, t, d]) => (
              <li key={t} className="flex items-start gap-4">
                <span className="w-11 h-11 rounded-xl bg-white/10 flex items-center justify-center shrink-0"><Icon size={20} aria-hidden="true" /></span>
                <span><span className="block font-bold text-[17px]">{t}</span><span className="block text-white/65 text-[15px]">{d}</span></span>
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-sm text-white/50">© {new Date().getFullYear()} GeniusBridgeTech</p>
        <span className="absolute -right-24 -bottom-24 w-96 h-96 rounded-full bg-white/[0.04]" aria-hidden="true" />
        <span className="absolute right-24 bottom-40 w-40 h-40 rounded-full bg-white/[0.04]" aria-hidden="true" />
      </aside>

      {/* Right: the sign-in form */}
      <div className="flex-1 flex flex-col min-w-0 overflow-y-auto">
        <header className="flex items-center justify-between px-5 sm:px-8 h-16 shrink-0">
          <div className="flex items-center gap-2.5 lg:invisible">
            <img src="/logo.png" alt="" className="w-9 h-9 rounded-lg object-contain" />
            <span className="text-lg font-black">GBT Office</span>
          </div>
          <button onClick={toggleTheme} aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            className="w-10 h-10 flex items-center justify-center rounded-full text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
            {isDark ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
          </button>
        </header>

        <main className="flex-1 flex items-center justify-center px-5 py-6">
          <div className="w-full max-w-[420px]">
            <h1 className="text-[40px] sm:text-[46px] leading-[1.1] font-black tracking-tight text-center">Sign in to GBT Office</h1>
            <p className="mt-3 text-center text-[17px] text-slate-600 dark:text-slate-400">Use your office username and password.</p>

            <form onSubmit={handleSubmit} className="mt-9 space-y-4" autoComplete="off">
              <div>
                <label htmlFor="gbt-login-user" className="block text-[15px] font-bold mb-1.5">Username</label>
                <input
                  id="gbt-login-user"
                  type="text"
                  name="gbt_login_user"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="name or user ID"
                  autoComplete="off"
                  data-lpignore="true"
                  data-form-type="other"
                  className="w-full h-11 px-3 rounded-lg bg-white dark:bg-slate-900 text-[17px] text-slate-900 dark:text-white placeholder-slate-400 border border-slate-400/70 dark:border-slate-600 focus:outline-none focus:border-[#1264a3] focus:ring-4 focus:ring-[#1d9bd1]/30 transition-shadow"
                />
              </div>
              <div>
                <label htmlFor="gbt-login-pass" className="block text-[15px] font-bold mb-1.5">Password</label>
                <div className="relative">
                  <input
                    id="gbt-login-pass"
                    type="text"
                    name="gbt_login_pass"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Your password"
                    autoComplete="off"
                    data-lpignore="true"
                    data-form-type="other"
                    style={{ WebkitTextSecurity: showPassword ? 'none' : 'disc' }}
                    className="w-full h-11 px-3 rounded-lg bg-white dark:bg-slate-900 text-[17px] text-slate-900 dark:text-white placeholder-slate-400 border border-slate-400/70 dark:border-slate-600 focus:outline-none focus:border-[#1264a3] focus:ring-4 focus:ring-[#1d9bd1]/30 transition-shadow pr-12"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute inset-y-0 right-0 w-12 flex items-center justify-center text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className="w-full h-12 rounded-lg font-bold text-[15px] uppercase tracking-wide text-white bg-brand-700 hover:bg-brand-800 disabled:opacity-60 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2 cursor-pointer shadow-sm"
              >
                {isLoading ? (
                  <>
                    <span className="w-4 h-4 rounded-full border-2 border-white border-t-transparent animate-spin" aria-hidden="true" />
                    Signing in…
                  </>
                ) : (
                  <>Sign in <ArrowRight className="w-4 h-4" aria-hidden="true" /></>
                )}
              </button>
            </form>

            <div className="mt-8 rounded-lg bg-slate-100 dark:bg-slate-800/70 px-4 py-3 text-center text-[15px] text-slate-700 dark:text-slate-300">
              New to GBT Office?{' '}
              <button type="button" onClick={() => navigate('/SignUp')} className="font-bold text-[#1264a3] dark:text-sky-400 hover:underline cursor-pointer">
                Create an account
              </button>
            </div>
          </div>
        </main>

        <footer className="flex flex-wrap items-center justify-center gap-x-6 gap-y-1 px-5 py-5 text-[13px] text-slate-500 shrink-0">
          <button type="button" onClick={() => navigate('/Terms')} className="hover:text-slate-800 dark:hover:text-slate-300 hover:underline cursor-pointer">Terms of use</button>
          <button type="button" onClick={() => navigate('/Privacy')} className="hover:text-slate-800 dark:hover:text-slate-300 hover:underline cursor-pointer">Privacy policy</button>
          <button type="button" onClick={() => navigate('/Download')} className="hover:text-slate-800 dark:hover:text-slate-300 hover:underline cursor-pointer">Download the app</button>
          <span className="lg:hidden">© {new Date().getFullYear()} GeniusBridgeTech</span>
        </footer>
      </div>
    </div>
  );
}
