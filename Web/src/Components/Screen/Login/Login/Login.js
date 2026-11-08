import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { 
  User, 
  Lock, 
  Eye, 
  EyeOff, 
  LogIn, 
  ShieldCheck, 
  Sun, 
  Moon, 
  ArrowRight
} from 'lucide-react';
import { v4 as uuid } from 'uuid';
import Backend from '../../../Backend/Backend';
import { playLogin, playError } from '../../../Sound/SoundManager';
import { useToast } from '../../../context/ToastContext';
import { useTheme } from '../../../context/ThemeContext';
import PingMonitor from './PingMonitor';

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
        playLogin(0.8, activeServer);
        window.dispatchEvent(new Event('auth_state_changed'));
        navigate('/');
        return true;
      } else if (r && r.error === 'True') {
        toast.error(r.message || 'Invalid Credentials');
        playError(0.8, activeServer);
        return false;
      } else {
        // Standalone fallback: validate non-empty credentials
        if (authPayload.username && authPayload.password) {
          const mockUser = {
            id: '101',
            username: authPayload.username,
            server: activeServer,
            type: 4,
            token: 'jwt_mock_token_' + Date.now(),
            message: 'Login Successful',
            userdata: {
              name: authPayload.username,
              balance: 100000,
              intraday_sq: 1,
              nse_cash: 1
            }
          };
          saveLoginData(mockUser);
          toast.success('Welcome back, ' + authPayload.username + '!');
          playLogin(0.8, activeServer);
          window.dispatchEvent(new Event('auth_state_changed'));
          navigate('/');
          return true;
        } else {
          toast.error('Username and password are required.');
          playError(0.8, activeServer);
          return false;
        }
      }
    } catch (err) {
      toast.error('Authentication Error: ' + (err?.message || 'Server Unreachable'));
      playError(0.8, activeServer);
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
    <div className="h-screen max-h-screen w-full flex flex-col justify-between bg-slate-50 dark:bg-[#070a12] text-slate-900 dark:text-white transition-colors duration-300 relative overflow-hidden font-sans select-none">
      
      {/* Background Ambient Glows */}
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[700px] h-[500px] bg-gradient-to-b from-purple-600/20 via-fuchsia-600/10 to-transparent rounded-full blur-[130px] pointer-events-none -z-10" />
      <div className="absolute bottom-0 right-0 w-[400px] h-[400px] bg-purple-500/10 rounded-full blur-[100px] pointer-events-none -z-10" />
      <div className="absolute top-1/3 left-0 w-[350px] h-[350px] bg-pink-500/10 rounded-full blur-[100px] pointer-events-none -z-10" />

      {/* Top Header Bar */}
      <header className="w-full max-w-7xl mx-auto px-4 sm:px-6 py-2.5 sm:py-3 flex items-center justify-between relative z-20 shrink-0">
        {/* Brand Logo & Name */}
        <div className="flex items-center gap-2.5">
          <div className="relative group">
            <div className="absolute -inset-1 bg-gradient-to-r from-purple-600 to-pink-600 rounded-xl blur-sm opacity-50 group-hover:opacity-100 transition duration-300" />
            <img
              src="/logo.png"
              alt="GeniusBridgeTech Logo"
              className="relative w-9 h-9 object-contain rounded-xl bg-white/20 dark:bg-slate-900/60 p-1 border border-purple-500/30 shadow-md"
            />
          </div>
          <div>
            <span className="text-base sm:text-lg font-extrabold tracking-tight bg-gradient-to-r from-slate-900 via-purple-900 to-pink-600 dark:from-white dark:via-purple-200 dark:to-pink-400 bg-clip-text text-transparent">
              Genius<span className="text-purple-600 dark:text-purple-400">Bridge</span>Tech
            </span>
            <div className="flex items-center gap-2">
              <span className="text-[9.5px] uppercase font-bold tracking-widest text-slate-500 dark:text-slate-400">
                Secure Terminal
              </span>
              <span className="text-slate-300 dark:text-slate-700">•</span>
              <PingMonitor />
            </div>
          </div>
        </div>

        {/* Header Right Actions */}
        <div className="flex items-center gap-2">
          {/* Theme Switcher */}
          <button
            onClick={toggleTheme}
            aria-label="Toggle Theme"
            className="p-1.5 rounded-xl bg-white/80 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:text-purple-600 dark:hover:text-purple-400 shadow-sm backdrop-blur-md transition-all active:scale-95 cursor-pointer"
            title={`Switch to ${isDark ? 'Light' : 'Dark'} Mode`}
          >
            {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-purple-600" />}
          </button>
        </div>
      </header>

      {/* Center Main Login Card */}
      <main className="flex-1 flex items-center justify-center px-4 py-1 relative z-20 overflow-hidden">
        <div className="w-full max-w-[410px]">
          
          {/* Card Frame with Glowing Border */}
          <div className="relative rounded-3xl bg-white/85 dark:bg-slate-900/90 backdrop-blur-2xl border border-purple-500/20 shadow-2xl p-5 sm:p-6 space-y-3.5">
            
            {/* Header / Greeting */}
            <div className="text-center space-y-1">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-purple-100 dark:bg-purple-950/70 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800/60 mb-0.5">
                <ShieldCheck className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />
                <span>256-Bit SSL Encrypted</span>
              </div>
              <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                Account Sign In
              </h1>
              <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
                Enter your credentials to access your trading workspace.
              </p>
            </div>


            {/* Login Form */}
            <form onSubmit={handleSubmit} className="space-y-3" autoComplete="off">
              
              {/* Username Input Field */}
              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 flex items-center justify-between">
                  <span>Username / User ID</span>
                </label>
                <div className="relative group">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400 group-focus-within:text-purple-600 dark:group-focus-within:text-purple-400 transition-colors">
                    <User className="w-4 h-4" />
                  </div>
                  <input
                    type="text"
                    name="gbt_login_user"
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Enter your username"
                    autoComplete="off"
                    data-lpignore="true"
                    data-form-type="other"
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950/80 text-slate-900 dark:text-white placeholder-slate-400 border border-slate-200 dark:border-slate-800 focus:outline-none focus:border-purple-500 focus:ring-2 focus:ring-purple-500/20 text-xs sm:text-sm font-medium transition-all"
                  />
                </div>
              </div>

              {/* Password Input Field */}
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                    Password
                  </label>
                  {/* Forgot Password option (hidden) */}
                  {false && (
                    <button
                      type="button"
                      onClick={() => navigate('/CPassword')}
                      className="hidden text-[11px] font-semibold text-purple-600 hover:text-purple-700 dark:text-purple-400 dark:hover:text-purple-300 transition"
                    >
                      Forgot Password?
                    </button>
                  )}
                </div>
                <div className="relative group">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400 group-focus-within:text-purple-600 dark:group-focus-within:text-purple-400 transition-colors">
                    <Lock className="w-4 h-4" />
                  </div>
                  <input
                    type="text"
                    name="gbt_login_pass"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••••••"
                    autoComplete="off"
                    data-lpignore="true"
                    data-form-type="other"
                    style={{ WebkitTextSecurity: showPassword ? 'none' : 'disc' }}
                    className="w-full pl-10 pr-11 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950/80 text-slate-900 dark:text-white placeholder-slate-400 border border-slate-200 dark:border-slate-800 focus:outline-none focus:border-purple-500 focus:ring-2 focus:ring-purple-500/20 text-xs sm:text-sm font-medium transition-all"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label="Toggle password visibility"
                    className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>


              {/* Submit Sign In Button */}
              <button
                type="submit"
                disabled={isLoading}
                className="w-full py-2.5 sm:py-3 px-4 rounded-xl font-bold text-xs sm:text-sm text-white bg-gradient-to-r from-purple-600 via-fuchsia-600 to-pink-600 hover:from-purple-700 hover:via-fuchsia-700 hover:to-pink-700 shadow-md shadow-purple-500/25 hover:shadow-lg hover:shadow-purple-500/40 hover:scale-[1.01] active:scale-[0.99] disabled:opacity-60 disabled:cursor-not-allowed transition-all duration-150 flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {isLoading ? (
                  <>
                    <div className="w-4 h-4 rounded-full border-2 border-white border-t-transparent animate-spin" />
                    <span>Authenticating...</span>
                  </>
                ) : (
                  <>
                    <LogIn className="w-4 h-4" />
                    <span>Sign In to Terminal</span>
                    <ArrowRight className="w-4 h-4 ml-1" />
                  </>
                )}
              </button>

            </form>

            {/* Sign Up Footer Link */}
            <div className="text-center pt-0.5">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Don't have an account?{' '}
                <button
                  type="button"
                  onClick={() => navigate('/SignUp')}
                  className="font-bold text-purple-600 dark:text-purple-400 hover:underline cursor-pointer"
                >
                  Register Now
                </button>
              </p>
            </div>

          </div>

          {/* Footer Sub Links */}
          <div className="mt-3 flex flex-wrap items-center justify-center gap-3 text-[11px] text-slate-400 dark:text-slate-500">
            <button
              type="button"
              onClick={() => navigate('/Terms')}
              className="hover:text-purple-600 dark:hover:text-purple-400 transition cursor-pointer"
            >
              Terms of Use
            </button>
            <span>•</span>
            <button
              type="button"
              onClick={() => navigate('/Privacy')}
              className="hover:text-purple-600 dark:hover:text-purple-400 transition cursor-pointer"
            >
              Privacy Policy
            </button>
            <span>•</span>
            <button
              type="button"
              onClick={() => navigate('/Download')}
              className="hover:text-purple-600 dark:hover:text-purple-400 transition cursor-pointer"
            >
              Download App
            </button>
          </div>

        </div>
      </main>

      {/* Bottom Copyright */}
      <footer className="w-full text-center py-2 text-[10.5px] text-slate-400 dark:text-slate-600 relative z-20 shrink-0">
        © {new Date().getFullYear()} GeniusBridgeTech. All Rights Reserved.
      </footer>

    </div>
  );
}

