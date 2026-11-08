import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  User,
  Shield,
  Sun,
  Moon,
  LogOut,
  Users,
  CheckCircle2,
  Copy,
  Check,
  Server,
  Smartphone,
  RotateCw,
  ChevronRight,
  Sparkles,
  Layers,
  KeyRound,
  Type,
  BadgeCheck,
  AlertCircle,
  Mail,
  Phone,
  Building2,
  Calendar,
  Save,
  Loader2,
  Lock,
  Volume2,
  VolumeX,
  Clock,
  Coffee,
  Briefcase,
  MapPin,
  ExternalLink,
  Camera,
  Upload,
  Trash2,
  Palette,
  X,
  Image as ImageIcon,
  ShieldAlert
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { useToast } from '../../context/ToastContext';
import { playLogout, playNotif } from '../../Sound/SoundManager';
import Backend from '../../Backend/Backend';
import ConfirmationModal from '../../Utils/ConfirmationModal/ConfirmationModal';

// Avatar theme gradients
const AVATAR_GRADIENTS = {
  purple: {
    id: 'purple',
    name: 'Cosmic Violet',
    classes: 'from-purple-600 via-fuchsia-600 to-pink-500',
    ring: 'from-purple-500 via-fuchsia-500 to-pink-500',
    glow: 'shadow-purple-500/30',
    accent: 'bg-gradient-to-tr from-purple-600 via-fuchsia-600 to-pink-500'
  },
  cyan: {
    id: 'cyan',
    name: 'Cyber Cyan',
    classes: 'from-cyan-500 via-blue-600 to-indigo-600',
    ring: 'from-cyan-400 via-blue-500 to-indigo-500',
    glow: 'shadow-cyan-500/30',
    accent: 'bg-gradient-to-tr from-cyan-500 via-blue-600 to-indigo-600'
  },
  sunset: {
    id: 'sunset',
    name: 'Sunset Blaze',
    classes: 'from-amber-500 via-rose-500 to-purple-600',
    ring: 'from-amber-400 via-rose-500 to-purple-500',
    glow: 'shadow-rose-500/30',
    accent: 'bg-gradient-to-tr from-amber-500 via-rose-500 to-purple-600'
  },
  emerald: {
    id: 'emerald',
    name: 'Emerald Luxe',
    classes: 'from-emerald-500 via-teal-600 to-cyan-600',
    ring: 'from-emerald-400 via-teal-500 to-cyan-500',
    glow: 'shadow-emerald-500/30',
    accent: 'bg-gradient-to-tr from-emerald-500 via-teal-600 to-cyan-600'
  },
  midnight: {
    id: 'midnight',
    name: 'Royal Midnight',
    classes: 'from-slate-900 via-indigo-950 to-purple-950',
    ring: 'from-indigo-500 via-purple-500 to-pink-500',
    glow: 'shadow-indigo-500/30',
    accent: 'bg-gradient-to-tr from-slate-900 via-indigo-950 to-purple-950'
  }
};

// Preset personas
const PRESET_AVATARS = [
  { id: 'dev', label: 'Tech Pro', emoji: '👨‍💻', bg: 'from-blue-600 to-indigo-700' },
  { id: 'leader', label: 'Executive', emoji: '👩‍💼', bg: 'from-purple-600 to-pink-600' },
  { id: 'rocket', label: 'Innovator', emoji: '🚀', bg: 'from-amber-500 to-rose-600' },
  { id: 'cyber', label: 'Cyber Ninja', emoji: '⚡', bg: 'from-cyan-500 to-blue-600' },
  { id: 'crown', label: 'Director', emoji: '👑', bg: 'from-yellow-500 to-amber-600' },
  { id: 'star', label: 'Star Lead', emoji: '🌟', bg: 'from-emerald-500 to-teal-700' }
];

// Helper to generate initials (e.g. "Devang Ramani" -> "DR", "Devang" -> "D")
const getInitials = (str) => {
  if (!str) return 'U';
  const clean = str.trim();
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }
  return clean.charAt(0).toUpperCase();
};

export default function Profile() {
  const navigate = useNavigate();
  const { setIsLoggedIn } = useAuth();
  const { themeName, setThemeName, fontSize, setFontSize } = useTheme();
  const toast = useToast();

  const [copied, setCopied] = useState(false);
  const [isLogoutModalOpen, setIsLogoutModalOpen] = useState(false);
  const [savedAccounts, setSavedAccounts] = useState([]);
  const [isSwitching, setIsSwitching] = useState(false);
  const [isLoadingProfile, setIsLoadingProfile] = useState(false);
  const [isSavingProfile, setIsSavingProfile] = useState(false);

  // Avatar states
  const [userAvatar, setUserAvatar] = useState(() => localStorage.getItem('userAvatar') || '');
  const [avatarPreset, setAvatarPreset] = useState(() => localStorage.getItem('userAvatarPreset') || '');
  const [avatarGradient, setAvatarGradient] = useState(() => localStorage.getItem('userAvatarGradient') || 'purple');
  const [isAvatarModalOpen, setIsAvatarModalOpen] = useState(false);
  const fileInputRef = React.useRef(null);

  const handleImageUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      toast.error('Please upload an image file (PNG, JPG, WebP)');
      return;
    }

    if (file.size > 8 * 1024 * 1024) {
      toast.error('Image size must be under 8MB');
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const maxDim = 360;
        let width = img.width;
        let height = img.height;

        if (width > height) {
          if (width > maxDim) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          }
        } else {
          if (height > maxDim) {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }

        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.9);

        setUserAvatar(dataUrl);
        setAvatarPreset('');
        localStorage.setItem('userAvatar', dataUrl);
        localStorage.removeItem('userAvatarPreset');
        window.dispatchEvent(new Event('user_avatar_updated'));
        window.dispatchEvent(new Event('storage'));
        toast.success('Profile photo updated successfully!');
      };
      img.src = event.target.result;
    };
    reader.readAsDataURL(file);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleSelectPreset = (preset) => {
    setAvatarPreset(preset.id);
    setUserAvatar('');
    localStorage.setItem('userAvatarPreset', preset.id);
    localStorage.removeItem('userAvatar');
    window.dispatchEvent(new Event('user_avatar_updated'));
    window.dispatchEvent(new Event('storage'));
    toast.success(`Avatar set to ${preset.label} ${preset.emoji}`);
  };

  const handleSelectGradient = (key) => {
    setAvatarGradient(key);
    localStorage.setItem('userAvatarGradient', key);
    toast.success(`Avatar theme: ${AVATAR_GRADIENTS[key]?.name || key}`);
  };

  const handleResetAvatar = () => {
    setUserAvatar('');
    setAvatarPreset('');
    localStorage.removeItem('userAvatar');
    localStorage.removeItem('userAvatarPreset');
    window.dispatchEvent(new Event('user_avatar_updated'));
    window.dispatchEvent(new Event('storage'));
    toast.info('Reset to default initials');
  };

  // Sound preferences
  const [soundEnabled, setSoundEnabled] = useState(() => localStorage.getItem('sound') !== 'false');

  // User credentials from localStorage
  const username = localStorage.getItem('username') || localStorage.getItem('savedUsername') || 'Admin';
  const name = localStorage.getItem('name') || username;
  const server = localStorage.getItem('server') || 'GENIUSBRIDGETECH';
  const currentUserType = parseInt(localStorage.getItem('userType') || localStorage.getItem('user_type') || '1', 10);
  const userId = localStorage.getItem('id') || '001';

  const userRole = currentUserType === 1 
    ? 'Super Admin' 
    : currentUserType === 2 
    ? 'HR Manager' 
    : currentUserType === 3 
    ? 'Operations Manager' 
    : currentUserType === 4 
    ? 'Staff / Executive' 
    : 'Candidate';

  // Permission: Only Super Admin (1), HR (2), and Manager (3) can edit official profile details
  const canEditProfile = currentUserType === 1 || currentUserType === 2 || currentUserType === 3;

  // Profile Form state
  const [formData, setFormData] = useState({
    id: userId,
    name: name,
    username: username,
    email: localStorage.getItem('email') || `${username.toLowerCase()}@geniusbridgetech.com`,
    mobile: localStorage.getItem('mobile') || '+91 98765 43210',
    department: localStorage.getItem('department') || (currentUserType === 1 ? 'Executive Management' : currentUserType === 2 ? 'Human Resources' : currentUserType === 3 ? 'Operations' : 'Technical & Marketing'),
    address: localStorage.getItem('address') || 'Surat, Gujarat, India',
    notes: ''
  });

  const currentGrad = AVATAR_GRADIENTS[avatarGradient] || AVATAR_GRADIENTS.purple;
  const currentPresetObj = PRESET_AVATARS.find(p => p.id === avatarPreset);
  const userInitials = getInitials(formData?.name || name);

  // Load latest user details from server
  const loadUserDetails = useCallback(async () => {
    setIsLoadingProfile(true);
    try {
      const backend = await new Backend().init();
      const res = await backend.getUsers();
      if (res && res.error === 'False' && Array.isArray(res.data)) {
        const found = res.data.find(u => String(u.id) === String(userId) || (u.username && u.username.toUpperCase() === username.toUpperCase()));
        if (found) {
          setFormData({
            id: found.id || userId,
            name: found.name || name,
            username: found.username || username,
            email: found.email || `${username.toLowerCase()}@geniusbridgetech.com`,
            mobile: found.mobile || '+91 98765 43210',
            department: found.department || 'Office Staff',
            address: found.address || 'Surat, Gujarat, India',
            notes: found.notes || ''
          });
        }
      }
    } catch (err) {
      console.warn('Could not refresh profile from server:', err);
    } finally {
      setIsLoadingProfile(false);
    }
  }, [userId, username, name]);

  useEffect(() => {
    loadUserDetails();
  }, [loadUserDetails]);

  // Load saved accounts for quick switching
  useEffect(() => {
    try {
      const list = JSON.parse(localStorage.getItem('accountsList') || '[]');
      if (Array.isArray(list)) {
        setSavedAccounts(list);
      }
    } catch (e) {}
  }, []);

  const handleCopyUsername = () => {
    navigator.clipboard.writeText(username);
    setCopied(true);
    toast.success(`Copied @${username} to clipboard`);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleToggleSound = () => {
    const nextVal = !soundEnabled;
    setSoundEnabled(nextVal);
    localStorage.setItem('sound', nextVal ? 'true' : 'false');
    toast.info(nextVal ? 'Sound effects enabled' : 'Sound effects muted');
  };

  const handleSwitchAccount = (account) => {
    if (account.username === username) {
      toast.info('You are already logged into this account');
      return;
    }

    setIsSwitching(true);
    try {
      localStorage.setItem('username', account.username);
      localStorage.setItem('name', account.name || account.username);
      if (account.server) localStorage.setItem('server', account.server);
      if (account.userType) {
        localStorage.setItem('userType', account.userType);
        localStorage.setItem('user_type', account.userType);
      }
      if (account.id) localStorage.setItem('id', account.id);
      
      toast.success(`Switched account to @${account.username}`);
      setTimeout(() => {
        window.location.reload();
      }, 500);
    } catch (err) {
      toast.error('Failed to switch account');
      setIsSwitching(false);
    }
  };

  const handleSaveProfile = async (e) => {
    if (e) e.preventDefault();
    if (!canEditProfile) {
      toast.info('Staff accounts cannot modify official profile details. Please contact HR or Administration.');
      return;
    }
    setIsSavingProfile(true);
    try {
      const backend = await new Backend().init();
      const res = await backend.editUser({
        id: formData.id || userId,
        name: formData.name,
        email: formData.email,
        mobile: formData.mobile,
        address: formData.address,
        department: formData.department
      });

      if (res && res.error === 'False') {
        localStorage.setItem('name', formData.name);
        localStorage.setItem('email', formData.email);
        localStorage.setItem('mobile', formData.mobile);
        localStorage.setItem('department', formData.department);
        localStorage.setItem('address', formData.address);
        try { playNotif(); } catch (err) {}
        toast.success('Profile details updated successfully!');
      } else {
        toast.error(res?.message || 'Failed to update profile');
      }
    } catch (err) {
      console.error('Error saving profile:', err);
      toast.error('Server communication error');
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleConfirmLogout = () => {
    try {
      playLogout();
    } catch (e) {}

    const preserved = {
      savedUsername: localStorage.getItem('savedUsername'),
      savedPassword: localStorage.getItem('savedPassword'),
      rememberMe: localStorage.getItem('rememberMe'),
      server: localStorage.getItem('server'),
      themeType: localStorage.getItem('themeType'),
      fontSize: localStorage.getItem('fontSize'),
      accountsList: localStorage.getItem('accountsList'),
    };

    localStorage.clear();

    Object.entries(preserved).forEach(([k, v]) => {
      if (v !== null) localStorage.setItem(k, v);
    });

    localStorage.setItem('IsLoggedIn', '0');

    if (setIsLoggedIn) {
      setIsLoggedIn(false);
    }
    window.dispatchEvent(new Event('auth_state_changed'));
    window.dispatchEvent(new Event('storage'));

    toast.info('Logged out successfully');
    setIsLogoutModalOpen(false);
    navigate('/');
  };

  const handleReloadApp = () => {
    toast.info('Refreshing application cache...');
    setTimeout(() => {
      window.location.reload();
    }, 400);
  };

  return (
    <div className="w-full max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 space-y-6 pb-16 animate-in fade-in duration-200">
      
      {/* ─── Top Page Header ────────────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-gradient-to-tr from-purple-600 via-pink-600 to-rose-500 text-white shadow-md shadow-purple-500/20 shrink-0">
            <User size={22} />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white tracking-tight">
                My Profile & Account Settings
              </h1>
              <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-md bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20">
                {userRole.toUpperCase()}
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Manage personal details, shift configurations, theme appearance, and multi-login accounts
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={loadUserDetails}
            disabled={isLoadingProfile}
            className="flex items-center gap-1.5 h-8 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs border border-slate-200 dark:border-slate-700 transition-all cursor-pointer disabled:opacity-50"
            title="Refresh profile details"
          >
            <RotateCw size={13} className={isLoadingProfile ? 'animate-spin text-purple-600' : ''} />
            <span>Sync</span>
          </button>

          <button
            type="button"
            onClick={() => setIsLogoutModalOpen(true)}
            className="flex items-center gap-1.5 h-8 px-3 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-700 dark:text-rose-300 border border-rose-500/25 font-bold text-xs transition-all cursor-pointer"
          >
            <LogOut size={13} />
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      {/* ─── Desktop Multi-Column Grid ───────────────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        
        {/* ─── Left Sidebar / Identity Column (4 Cols on Desktop) ────────── */}
        <div className="lg:col-span-4 space-y-5">
          
          {/* 1. Hero Identity Card */}
          <div className="relative overflow-hidden rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-md p-5 sm:p-6 transition-all space-y-4">
            {/* Ambient Top Glow */}
            <div className="absolute top-0 left-0 right-0 h-28 bg-gradient-to-r from-purple-600/15 via-pink-500/15 to-indigo-500/15 dark:from-purple-600/25 dark:via-pink-500/25 dark:to-indigo-500/25 pointer-events-none" />

            <div className="relative flex flex-col items-center text-center space-y-3">
              {/* Modern Avatar with Dynamic Glow Ring & Verified Badge */}
              <div className="relative group">
                {/* Ambient Halo Glow */}
                <div
                  className={`absolute -inset-1.5 rounded-3xl bg-gradient-to-tr ${currentGrad.ring} opacity-40 blur-lg group-hover:opacity-75 transition-all duration-300 pointer-events-none`}
                />

                {/* Outer Ring Border */}
                <div
                  className={`relative w-28 h-28 sm:w-32 sm:h-32 aspect-square rounded-3xl p-1 bg-gradient-to-tr ${currentGrad.ring} shadow-xl ${currentGrad.glow} ring-4 ring-white dark:ring-slate-900 transition-all duration-300 transform group-hover:scale-[1.02] shrink-0`}
                >
                  {/* Inner Avatar Box */}
                  <div
                    className={`w-full h-full rounded-[22px] overflow-hidden relative flex items-center justify-center select-none shadow-inner ${
                      userAvatar
                        ? 'bg-slate-900'
                        : avatarPreset
                        ? `bg-gradient-to-br ${currentPresetObj?.bg || currentGrad.classes}`
                        : `bg-gradient-to-br ${currentGrad.classes}`
                    }`}
                  >
                    {userAvatar ? (
                      <img
                        src={userAvatar}
                        alt={formData.name || name}
                        className="w-full h-full object-cover rounded-[22px]"
                      />
                    ) : avatarPreset ? (
                      <span className="text-4xl sm:text-5xl filter drop-shadow-md select-none transform transition-transform duration-200 group-hover:scale-110">
                        {currentPresetObj?.emoji || '👤'}
                      </span>
                    ) : (
                      <>
                        {/* Top Glass Sheen */}
                        <div className="absolute inset-0 bg-gradient-to-b from-white/25 via-transparent to-black/20 pointer-events-none" />
                        <div className="absolute top-0 inset-x-0 h-1/2 bg-gradient-to-b from-white/25 to-transparent pointer-events-none" />

                        {/* Initials Text */}
                        <span className="relative z-10 font-black text-3xl sm:text-4xl text-white tracking-wider drop-shadow-[0_2px_10px_rgba(0,0,0,0.35)]">
                          {userInitials}
                        </span>
                      </>
                    )}

                    {/* Hover Action Overlay */}
                    <button
                      type="button"
                      onClick={() => setIsAvatarModalOpen(true)}
                      className="absolute inset-0 bg-slate-950/65 backdrop-blur-xs opacity-0 group-hover:opacity-100 flex flex-col items-center justify-center text-white text-[11px] font-bold transition-opacity cursor-pointer z-10 gap-1 rounded-[22px]"
                      title="Customize avatar or upload photo"
                    >
                      <Camera size={20} className="drop-shadow text-white" />
                      <span className="text-[10px] tracking-wider uppercase font-black">Customize</span>
                    </button>
                  </div>

                  {/* Verified / Active Status Badge */}
                  <div
                    className="absolute -bottom-1 -right-1 z-20 flex items-center justify-center pointer-events-none"
                    title="Account Verified & Online"
                  >
                    <span className="relative flex h-7 w-7 items-center justify-center">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-40"></span>
                      <span className="relative inline-flex items-center justify-center rounded-full h-7 w-7 bg-gradient-to-tr from-emerald-500 to-teal-500 text-white ring-4 ring-white dark:ring-slate-900 shadow-md">
                        <CheckCircle2 size={13} strokeWidth={2.8} />
                      </span>
                    </span>
                  </div>

                  {/* Quick Edit Camera Button */}
                  <button
                    type="button"
                    onClick={() => setIsAvatarModalOpen(true)}
                    className="absolute -top-1 -right-1 z-20 p-1.5 rounded-full bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 shadow-md ring-2 ring-purple-500/30 hover:scale-110 hover:text-purple-600 dark:hover:text-purple-400 transition-all cursor-pointer"
                    title="Customize Profile Avatar"
                  >
                    <Camera size={13} />
                  </button>
                </div>
              </div>

              {/* Quick Customize Pill */}
              <button
                type="button"
                onClick={() => setIsAvatarModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-purple-50 hover:bg-purple-100 dark:bg-purple-950/50 dark:hover:bg-purple-900/60 text-purple-700 dark:text-purple-300 border border-purple-200/80 dark:border-purple-800/80 transition-all cursor-pointer shadow-2xs hover:shadow-xs group"
              >
                <Sparkles size={11} className="text-purple-500 group-hover:rotate-12 transition-transform" />
                <span>Customize Avatar</span>
                <ChevronRight size={11} className="text-purple-400" />
              </button>

              {/* User Name & Role */}
              <div className="space-y-1 pt-1">
                <h2 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">
                  {formData.name || name}
                </h2>
                <div className="flex items-center justify-center gap-1.5 flex-wrap">
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-purple-100 dark:bg-purple-950/70 text-purple-700 dark:text-purple-300 border border-purple-200/60 dark:border-purple-800/60">
                    <Shield size={12} className="shrink-0" />
                    {userRole}
                  </span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-mono">
                    ID: #{userId}
                  </span>
                </div>
              </div>

              {/* Username with 1-click copy */}
              <div className="flex items-center justify-center gap-1.5 bg-slate-100/80 dark:bg-slate-800/80 px-3 py-1 rounded-xl">
                <span className="text-xs font-mono font-bold text-slate-600 dark:text-slate-300">
                  @{username}
                </span>
                <button
                  type="button"
                  onClick={handleCopyUsername}
                  className="p-1 rounded-md text-slate-400 hover:text-purple-600 dark:hover:text-purple-400 transition-colors cursor-pointer"
                  title="Copy username"
                >
                  {copied ? <Check size={13} className="text-emerald-500" /> : <Copy size={13} />}
                </button>
              </div>
            </div>

            {/* Quick Details List */}
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5 text-xs">
              <div className="flex items-center justify-between py-1 border-b border-slate-50 dark:border-slate-800/50">
                <span className="text-slate-400 flex items-center gap-1.5">
                  <Server size={13} className="text-purple-500" />
                  Server Node
                </span>
                <span className="font-bold text-slate-800 dark:text-slate-200">{server}</span>
              </div>

              <div className="flex items-center justify-between py-1 border-b border-slate-50 dark:border-slate-800/50">
                <span className="text-slate-400 flex items-center gap-1.5">
                  <Building2 size={13} className="text-indigo-500" />
                  Department
                </span>
                <span className="font-bold text-slate-800 dark:text-slate-200 truncate max-w-[150px]">
                  {formData.department}
                </span>
              </div>

              <div className="flex items-center justify-between py-1">
                <span className="text-slate-400 flex items-center gap-1.5">
                  <BadgeCheck size={13} className="text-emerald-500" />
                  Account Status
                </span>
                <span className="font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  Active & Verified
                </span>
              </div>
            </div>
          </div>

          {/* 2. Night Shift & Office Rules Summary */}
          <div className="rounded-3xl bg-gradient-to-br from-indigo-50/80 via-purple-50/60 to-slate-50/80 dark:from-slate-900 dark:via-purple-950/20 dark:to-slate-900 border border-purple-200/80 dark:border-purple-800/50 shadow-xs p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-purple-100 dark:bg-purple-950/60 text-purple-600 dark:text-purple-400">
                  <Clock size={16} />
                </div>
                <div>
                  <h3 className="text-xs font-black text-slate-900 dark:text-white uppercase tracking-wider">
                    Office Shift Rules
                  </h3>
                  <p className="text-[10px] text-slate-500">Night Shift Timings</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => navigate('/Attendance')}
                className="text-[10px] font-bold text-purple-600 dark:text-purple-400 hover:underline flex items-center gap-0.5 cursor-pointer"
              >
                <span>Live Punch</span>
                <ExternalLink size={10} />
              </button>
            </div>

            <div className="space-y-2 text-xs pt-1">
              <div className="flex items-center justify-between p-2 rounded-xl bg-white/80 dark:bg-slate-800/60 border border-purple-100 dark:border-slate-800">
                <span className="text-slate-500 dark:text-slate-400">Shift Window</span>
                <span className="font-mono font-bold text-purple-700 dark:text-purple-300">18:30 → 03:30 (9h)</span>
              </div>

              <div className="flex items-center justify-between p-2 rounded-xl bg-white/80 dark:bg-slate-800/60 border border-purple-100 dark:border-slate-800">
                <span className="text-slate-500 dark:text-slate-400">Target Net Work</span>
                <span className="font-mono font-bold text-indigo-700 dark:text-indigo-300">465m (7h 45m)</span>
              </div>

              <div className="flex items-center justify-between p-2 rounded-xl bg-white/80 dark:bg-slate-800/60 border border-purple-100 dark:border-slate-800">
                <span className="text-slate-500 dark:text-slate-400">Total Breaks</span>
                <span className="font-mono font-bold text-amber-600 dark:text-amber-400">75 mins (3 Breaks)</span>
              </div>
            </div>
          </div>

          {/* 3. Account Profiles & Multi-Login Switching */}
          <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-md p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-blue-100 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400">
                  <Users size={16} />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Saved Accounts
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Switch between enterprise logins
                  </p>
                </div>
              </div>
            </div>

            <div className="space-y-2 pt-1">
              {savedAccounts.length > 0 ? (
                savedAccounts.map((acc, index) => {
                  const isCurrent = acc.username === username;
                  return (
                    <div
                      key={index}
                      onClick={() => !isCurrent && handleSwitchAccount(acc)}
                      className={`flex items-center justify-between p-2.5 rounded-2xl border transition-all ${
                        isCurrent
                          ? 'bg-purple-50/70 dark:bg-purple-950/30 border-purple-300 dark:border-purple-800'
                          : 'bg-slate-50/60 dark:bg-slate-800/40 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-7 h-7 rounded-lg bg-gradient-to-tr from-purple-600 to-pink-500 flex items-center justify-center text-white font-bold text-xs shrink-0">
                          {(acc.name || acc.username || 'U').charAt(0).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <span className="text-xs font-bold block text-slate-900 dark:text-white truncate">
                            {acc.name || acc.username}
                          </span>
                          <span className="text-[10px] text-slate-500 font-mono block truncate">
                            @{acc.username}
                          </span>
                        </div>
                      </div>

                      {isCurrent ? (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-600 text-white shadow-2xs">
                          Active
                        </span>
                      ) : (
                        <span className="text-xs font-semibold text-purple-600 dark:text-purple-400 flex items-center gap-0.5 hover:underline">
                          Switch <ChevronRight size={12} />
                        </span>
                      )}
                    </div>
                  );
                })
              ) : (
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-dashed border-slate-200 dark:border-slate-800 text-center text-xs text-slate-400">
                  No additional accounts saved on this device.
                </div>
              )}
            </div>
          </div>

        </div>

        {/* ─── Right Main Content Column (8 Cols on Desktop) ─────────────── */}
        <div className="lg:col-span-8 space-y-5">
          
          {/* 1. Personal & Contact Information Form */}
          <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-md p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-purple-100 dark:bg-purple-950/60 text-purple-600 dark:text-purple-400">
                  <Briefcase size={17} />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
                    Personal & Enterprise Information
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {canEditProfile
                      ? 'Update your official staff profile and contact records'
                      : 'Verified official staff profile records (managed by Administration)'}
                  </p>
                </div>
              </div>

              {!canEditProfile && (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/20">
                  <Lock size={11} className="text-amber-500" />
                  <span>Read Only</span>
                </span>
              )}
            </div>

            {/* Read-Only Notice for User Type 4 / Staff */}
            {!canEditProfile && (
              <div className="flex items-start gap-3 p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/50 text-amber-800 dark:text-amber-200 text-xs">
                <ShieldAlert size={17} className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <p className="font-bold text-amber-900 dark:text-amber-200">
                    Staff Profile Locked
                  </p>
                  <p className="text-[11px] text-amber-700 dark:text-amber-300 leading-relaxed">
                    As a {userRole}, your legal name, email, department, and contact information are centrally verified and managed. To request changes, please contact HR or your System Administrator.
                  </p>
                </div>
              </div>
            )}

            <form onSubmit={handleSaveProfile} className="space-y-4 pt-1">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                
                {/* Full Name */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Full Legal Name {!canEditProfile ? <span className="text-[10px] text-slate-400 font-normal">(Locked)</span> : <span className="text-rose-500">*</span>}
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      value={formData.name}
                      onChange={(e) => canEditProfile && setFormData({ ...formData, name: e.target.value })}
                      readOnly={!canEditProfile}
                      disabled={!canEditProfile}
                      className={`w-full px-3.5 py-2 text-xs rounded-xl border ${
                        canEditProfile
                          ? 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-purple-500 outline-none'
                          : 'border-slate-200 dark:border-slate-700/80 bg-slate-100/80 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300 cursor-not-allowed select-none'
                      }`}
                      placeholder="e.g. Devang Ramani"
                      required
                    />
                    {!canEditProfile && (
                      <Lock size={12} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                    )}
                  </div>
                </div>

                {/* Username (Read Only) */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    System Username (Locked)
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      value={formData.username}
                      readOnly
                      disabled
                      className="w-full px-3.5 py-2 text-xs font-mono font-bold rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-400 cursor-not-allowed"
                    />
                    <Lock size={13} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                  </div>
                </div>

                {/* Email Address */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Email Address {!canEditProfile ? <span className="text-[10px] text-slate-400 font-normal">(Locked)</span> : <span className="text-rose-500">*</span>}
                  </label>
                  <div className="relative">
                    <input
                      type="email"
                      value={formData.email}
                      onChange={(e) => canEditProfile && setFormData({ ...formData, email: e.target.value })}
                      readOnly={!canEditProfile}
                      disabled={!canEditProfile}
                      className={`w-full pl-9 pr-3.5 py-2 text-xs rounded-xl border ${
                        canEditProfile
                          ? 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-purple-500 outline-none'
                          : 'border-slate-200 dark:border-slate-700/80 bg-slate-100/80 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300 cursor-not-allowed select-none'
                      }`}
                      placeholder="user@geniusbridgetech.com"
                      required
                    />
                    <Mail size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    {!canEditProfile && (
                      <Lock size={12} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                    )}
                  </div>
                </div>

                {/* Phone / Mobile */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Mobile Contact {!canEditProfile && <span className="text-[10px] text-slate-400 font-normal">(Locked)</span>}
                  </label>
                  <div className="relative">
                    <input
                      type="tel"
                      value={formData.mobile}
                      onChange={(e) => canEditProfile && setFormData({ ...formData, mobile: e.target.value })}
                      readOnly={!canEditProfile}
                      disabled={!canEditProfile}
                      className={`w-full pl-9 pr-3.5 py-2 text-xs rounded-xl border font-mono ${
                        canEditProfile
                          ? 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-purple-500 outline-none'
                          : 'border-slate-200 dark:border-slate-700/80 bg-slate-100/80 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300 cursor-not-allowed select-none'
                      }`}
                      placeholder="+91 98765 43210"
                    />
                    <Phone size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    {!canEditProfile && (
                      <Lock size={12} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                    )}
                  </div>
                </div>

                {/* Department */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Department {!canEditProfile && <span className="text-[10px] text-slate-400 font-normal">(Locked)</span>}
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      value={formData.department}
                      onChange={(e) => canEditProfile && setFormData({ ...formData, department: e.target.value })}
                      readOnly={!canEditProfile}
                      disabled={!canEditProfile}
                      className={`w-full px-3.5 py-2 text-xs rounded-xl border ${
                        canEditProfile
                          ? 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-purple-500 outline-none'
                          : 'border-slate-200 dark:border-slate-700/80 bg-slate-100/80 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300 cursor-not-allowed select-none'
                      }`}
                      placeholder="e.g. Engineering, Sales, HR"
                    />
                    {!canEditProfile && (
                      <Lock size={12} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                    )}
                  </div>
                </div>

                {/* Office Location / Address */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Work Location / City {!canEditProfile && <span className="text-[10px] text-slate-400 font-normal">(Locked)</span>}
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      value={formData.address}
                      onChange={(e) => canEditProfile && setFormData({ ...formData, address: e.target.value })}
                      readOnly={!canEditProfile}
                      disabled={!canEditProfile}
                      className={`w-full pl-9 pr-3.5 py-2 text-xs rounded-xl border ${
                        canEditProfile
                          ? 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-purple-500 outline-none'
                          : 'border-slate-200 dark:border-slate-700/80 bg-slate-100/80 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300 cursor-not-allowed select-none'
                      }`}
                      placeholder="Surat, Gujarat, India"
                    />
                    <MapPin size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    {!canEditProfile && (
                      <Lock size={12} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                    )}
                  </div>
                </div>

              </div>

              {/* Action Buttons */}
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between flex-wrap gap-2">
                {canEditProfile ? (
                  <>
                    <span className="text-xs text-slate-400">
                      Changes will be reflected across your enterprise profile
                    </span>
                    <button
                      type="submit"
                      disabled={isSavingProfile}
                      className="flex items-center gap-2 px-6 py-2.5 rounded-xl bg-gradient-to-r from-purple-600 via-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white text-xs font-bold shadow-md shadow-purple-500/25 hover:scale-[1.01] active:scale-[0.99] transition-all cursor-pointer disabled:opacity-50"
                    >
                      {isSavingProfile ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                      <span>Save Profile Changes</span>
                    </button>
                  </>
                ) : (
                  <div className="w-full flex items-center justify-between py-1">
                    <span className="text-xs text-slate-400 flex items-center gap-1.5">
                      <Lock size={12} className="text-amber-500" />
                      Editing restricted for {userRole} accounts
                    </span>
                    <span className="inline-flex items-center gap-1 px-3 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 text-xs font-bold border border-slate-200 dark:border-slate-700">
                      Managed by HR / Admin
                    </span>
                  </div>
                )}
              </div>
            </form>
          </div>

          {/* 2. Appearance, Visual Theme & Workspace Preferences */}
          <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-md p-5 sm:p-6 space-y-4">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-amber-100 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400">
                <Sparkles size={17} />
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
                  Appearance & Workspace Preferences
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Select your preferred interface color mode, typography scale, and sounds
                </p>
              </div>
            </div>

            {/* Theme Options Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-1">
              {/* Light Mode Card */}
              <button
                type="button"
                onClick={() => setThemeName('light')}
                className={`p-4 rounded-2xl border text-left transition-all cursor-pointer flex flex-col justify-between gap-3 ${
                  themeName === 'light'
                    ? 'bg-purple-50/90 dark:bg-purple-950/40 border-purple-500 ring-2 ring-purple-500/25 shadow-xs'
                    : 'bg-slate-50/80 dark:bg-slate-800/40 border-slate-200 dark:border-slate-800 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-600 flex items-center justify-center shadow-xs">
                    <Sun size={20} />
                  </div>
                  {themeName === 'light' && (
                    <div className="w-5 h-5 rounded-full bg-purple-600 text-white flex items-center justify-center">
                      <Check size={12} strokeWidth={3} />
                    </div>
                  )}
                </div>
                <div>
                  <span className="text-xs font-bold block text-slate-900 dark:text-white">
                    Light Mode
                  </span>
                  <span className="text-[11px] text-slate-500">
                    High-contrast daytime office aesthetic
                  </span>
                </div>
              </button>

              {/* Dark Mode Card */}
              <button
                type="button"
                onClick={() => setThemeName('dark')}
                className={`p-4 rounded-2xl border text-left transition-all cursor-pointer flex flex-col justify-between gap-3 ${
                  themeName === 'dark'
                    ? 'bg-purple-50/90 dark:bg-purple-950/40 border-purple-500 ring-2 ring-purple-500/25 shadow-xs'
                    : 'bg-slate-50/80 dark:bg-slate-800/40 border-slate-200 dark:border-slate-800 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="w-9 h-9 rounded-xl bg-indigo-950 text-indigo-400 flex items-center justify-center shadow-xs">
                    <Moon size={20} />
                  </div>
                  {themeName === 'dark' && (
                    <div className="w-5 h-5 rounded-full bg-purple-600 text-white flex items-center justify-center">
                      <Check size={12} strokeWidth={3} />
                    </div>
                  )}
                </div>
                <div>
                  <span className="text-xs font-bold block text-slate-900 dark:text-white">
                    Dark Mode
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Sleek nighttime glassmorphism theme
                  </span>
                </div>
              </button>
            </div>

            {/* Font Scale & Sound Toggles Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-slate-100 dark:border-slate-800">
              
              {/* Font Size Selector */}
              <div className="flex items-center justify-between p-3 rounded-2xl bg-slate-50/80 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800">
                <div className="flex items-center gap-2">
                  <Type size={16} className="text-purple-600 dark:text-purple-400" />
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Font Scale
                  </span>
                </div>
                <div className="flex items-center gap-1 bg-white dark:bg-slate-900 p-1 rounded-xl border border-slate-200 dark:border-slate-700">
                  {['small', 'regular', 'big'].map((size) => (
                    <button
                      key={size}
                      type="button"
                      onClick={() => setFontSize(size)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-bold capitalize transition-all cursor-pointer ${
                        fontSize === size
                          ? 'bg-purple-600 text-white shadow-xs'
                          : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {size}
                    </button>
                  ))}
                </div>
              </div>

              {/* Sound Effects Toggle */}
              <div className="flex items-center justify-between p-3 rounded-2xl bg-slate-50/80 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800">
                <div className="flex items-center gap-2">
                  {soundEnabled ? (
                    <Volume2 size={16} className="text-emerald-500" />
                  ) : (
                    <VolumeX size={16} className="text-slate-400" />
                  )}
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Audio Effects
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleToggleSound}
                  className={`px-3 py-1 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    soundEnabled
                      ? 'bg-emerald-500 text-white shadow-xs'
                      : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {soundEnabled ? 'Enabled' : 'Muted'}
                </button>
              </div>

            </div>
          </div>

          {/* 3. System Runtime Diagnostics & Cache Management */}
          <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-md p-5 sm:p-6 space-y-4">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400">
                <Smartphone size={17} />
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
                  System Diagnostics & Application Runtime
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Build specifications, security layer, and active database cache status
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1 text-xs">
              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800 space-y-0.5">
                <span className="text-[10px] text-slate-400 font-medium block">App Build</span>
                <span className="font-bold text-slate-800 dark:text-slate-200">v1.0.0 Enterprise</span>
              </div>

              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800 space-y-0.5">
                <span className="text-[10px] text-slate-400 font-medium block">Runtime Engine</span>
                <span className="font-bold text-slate-800 dark:text-slate-200">Vite 6 + React</span>
              </div>

              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800 space-y-0.5">
                <span className="text-[10px] text-slate-400 font-medium block">Security Layer</span>
                <span className="font-bold text-emerald-600 dark:text-emerald-400">TLS Protected</span>
              </div>

              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800 space-y-0.5">
                <span className="text-[10px] text-slate-400 font-medium block">DB State</span>
                <span className="font-bold text-purple-600 dark:text-purple-400">Synced Real-Time</span>
              </div>
            </div>

            <div className="pt-2 flex items-center justify-between flex-wrap gap-3">
              <button
                type="button"
                onClick={handleReloadApp}
                className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold transition-all cursor-pointer border border-slate-200 dark:border-slate-700"
              >
                <RotateCw size={13} />
                <span>Reload Application & Clear Local Cache</span>
              </button>
            </div>
          </div>

        </div>

      </div>

      {/* Hidden File Input for Avatar Photo Upload */}
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleImageUpload}
        accept="image/*"
        className="hidden"
      />

      {/* Avatar Customization Modal */}
      {isAvatarModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200">
          <div 
            className="w-full max-w-lg bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl p-6 space-y-5 animate-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-purple-100 dark:bg-purple-950 text-purple-600 dark:text-purple-400">
                  <Palette size={18} />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900 dark:text-white">
                    Customize Profile Avatar
                  </h3>
                  <p className="text-xs text-slate-500">
                    Choose an avatar photo, persona preset, or dynamic initial theme
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsAvatarModalOpen(false)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {/* Live Preview Box */}
            <div className="flex flex-col items-center justify-center p-4 rounded-2xl bg-gradient-to-b from-slate-50 to-purple-50/30 dark:from-slate-800/50 dark:to-purple-950/20 border border-slate-200/80 dark:border-slate-800">
              <div className="relative">
                <div
                  className={`w-24 h-24 aspect-square rounded-2xl p-1 bg-gradient-to-tr ${currentGrad.ring} shadow-lg ${currentGrad.glow} ring-4 ring-white dark:ring-slate-900 shrink-0`}
                >
                  <div
                    className={`w-full h-full rounded-[14px] overflow-hidden relative flex items-center justify-center ${
                      userAvatar
                        ? 'bg-slate-900'
                        : avatarPreset
                        ? `bg-gradient-to-br ${currentPresetObj?.bg || currentGrad.classes}`
                        : `bg-gradient-to-br ${currentGrad.classes}`
                    }`}
                  >
                    {userAvatar ? (
                      <img
                        src={userAvatar}
                        alt="Preview"
                        className="w-full h-full object-cover rounded-[14px]"
                      />
                    ) : avatarPreset ? (
                      <span className="text-3xl select-none">{currentPresetObj?.emoji}</span>
                    ) : (
                      <span className="font-black text-2xl text-white tracking-wider">
                        {userInitials}
                      </span>
                    )}
                  </div>
                </div>
                <div className="absolute -bottom-1 -right-1 flex items-center justify-center">
                  <span className="w-6 h-6 rounded-full bg-emerald-500 border-2 border-white dark:border-slate-900 flex items-center justify-center text-white shadow-xs">
                    <CheckCircle2 size={12} strokeWidth={2.8} />
                  </span>
                </div>
              </div>
              <span className="mt-2 text-xs font-bold text-slate-800 dark:text-slate-200">
                {formData.name || name}
              </span>
              <span className="text-[10px] text-purple-600 dark:text-purple-400 font-mono">
                @{username}
              </span>
            </div>

            {/* Section 1: Upload Custom Photo */}
            <div className="space-y-2">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <ImageIcon size={13} className="text-purple-500" />
                  Custom Profile Photo
                </span>
                {userAvatar && (
                  <button
                    type="button"
                    onClick={handleResetAvatar}
                    className="text-[11px] text-rose-600 hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 size={11} />
                    <span>Remove Photo</span>
                  </button>
                )}
              </label>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex-1 flex items-center justify-center gap-2 h-10 px-4 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs shadow-md shadow-purple-500/20 transition-all cursor-pointer"
                >
                  <Upload size={14} />
                  <span>{userAvatar ? 'Upload New Photo' : 'Upload Profile Photo'}</span>
                </button>

                {(userAvatar || avatarPreset) && (
                  <button
                    type="button"
                    onClick={handleResetAvatar}
                    className="h-10 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold transition-all cursor-pointer border border-slate-200 dark:border-slate-700"
                    title="Reset to Initials"
                  >
                    Revert to Initials
                  </button>
                )}
              </div>
            </div>

            {/* Section 2: Persona Presets */}
            <div className="space-y-2">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <Sparkles size={13} className="text-amber-500" />
                Character & Persona Avatars
              </label>
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                {PRESET_AVATARS.map((preset) => {
                  const isSelected = !userAvatar && avatarPreset === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleSelectPreset(preset)}
                      className={`flex flex-col items-center justify-center p-2 rounded-2xl border transition-all cursor-pointer group ${
                        isSelected
                          ? 'border-purple-600 bg-purple-50 dark:bg-purple-950/40 ring-2 ring-purple-500/20 shadow-xs'
                          : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 bg-slate-50/50 dark:bg-slate-800/40'
                      }`}
                    >
                      <div className={`w-10 h-10 rounded-xl bg-gradient-to-br ${preset.bg} flex items-center justify-center shadow-xs text-xl group-hover:scale-105 transition-transform`}>
                        {preset.emoji}
                      </div>
                      <span className="text-[10px] font-bold text-slate-700 dark:text-slate-300 mt-1 truncate max-w-full">
                        {preset.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Section 3: Color Themes for Initials */}
            <div className="space-y-2">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <Palette size={13} className="text-indigo-500" />
                Initials Theme Gradient
              </label>
              <div className="grid grid-cols-5 gap-2">
                {Object.values(AVATAR_GRADIENTS).map((grad) => {
                  const isSelected = avatarGradient === grad.id;
                  return (
                    <button
                      key={grad.id}
                      type="button"
                      onClick={() => handleSelectGradient(grad.id)}
                      className={`flex flex-col items-center gap-1.5 p-2 rounded-xl border transition-all cursor-pointer ${
                        isSelected
                          ? 'border-purple-600 bg-purple-50 dark:bg-purple-950/40 ring-2 ring-purple-500/20'
                          : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                      title={grad.name}
                    >
                      <div className={`w-8 h-8 rounded-lg bg-gradient-to-tr ${grad.preview} shadow-xs flex items-center justify-center text-white font-bold text-xs`}>
                        {userInitials}
                      </div>
                      <span className="text-[9px] font-bold text-slate-600 dark:text-slate-400 truncate max-w-[60px]">
                        {grad.name.split(' ')[0]}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Modal Actions */}
            <div className="pt-2 flex justify-end">
              <button
                type="button"
                onClick={() => setIsAvatarModalOpen(false)}
                className="px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-900 text-xs font-black shadow-md transition-all cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Modal */}
      <ConfirmationModal
        isOpen={isLogoutModalOpen}
        onClose={() => setIsLogoutModalOpen(false)}
        onConfirm={handleConfirmLogout}
        title="Sign Out Confirmation"
        message={`Are you sure you want to sign out of @${username}? You will need your credentials to log in again.`}
        confirmText="Yes, Log Out"
        cancelText="Cancel"
        type="danger"
      />
    </div>
  );
}
