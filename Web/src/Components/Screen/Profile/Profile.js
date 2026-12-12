import { FestivalCardDecor } from '../../Utils/Festival/Festival';
import React, { useState, useEffect, useCallback } from 'react';
import { forgetPhonePush } from '../../Utils/PhonePush';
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
import { saveMyPhoto } from '../../Utils/userPhotos';
import PhotoCropper from './PhotoCropper';
import { playLogout, playSuccess, playSound } from '../../Sound/SoundManager';
import MyDocumentsCard from './MyDocumentsCard';
import MyIdCard from '../IdCards/MyIdCard';
import { isPersonal } from '../../Utils/workspace';
import Backend, { tellServerSignOut } from '../../Backend/Backend';
import ConfirmationModal from '../../Utils/ConfirmationModal/ConfirmationModal';

/* Phones: the same white cards and rows as the Home screen */
const wCard = 'rounded-2xl bg-white dark:bg-[#1e1c26] border border-slate-200/80 dark:border-slate-700/70 shadow-[0_1px_2px_rgba(0,0,0,0.04)] overflow-hidden'; // every size
const mCard = 'sm:hidden rounded-2xl bg-white dark:bg-[#1e1c26] border border-slate-200/80 dark:border-slate-700/70 shadow-[0_1px_2px_rgba(0,0,0,0.04)] overflow-hidden';
const mHead = 'text-[15px] font-black text-slate-900 dark:text-white';
const MRow = ({ icon: Icon, label, children }) => (
  <div className="flex items-center gap-3 px-4 py-2.5 border-t border-slate-100 dark:border-slate-700/60">
    <span className="w-9 h-9 rounded-xl bg-brand-800/[0.07] text-brand-800 dark:bg-white/10 dark:text-white flex items-center justify-center shrink-0"><Icon size={17} /></span>
    <span className="min-w-0 flex-1">
      <span className="block text-[12px] font-bold text-slate-500 dark:text-slate-400">{label}</span>
      <span className="block text-[14px] font-bold text-slate-900 dark:text-white break-words">{children || 'Not added'}</span>
    </span>
  </div>
);
const MSeg = ({ value, onChange, options }) => (
  <div className="flex p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
    {options.map(([k, t]) => (
      <button key={k} type="button" aria-pressed={value === k} onClick={() => onChange(k)}
        className={`flex-1 h-9 rounded-lg text-[14px] font-bold whitespace-nowrap ${value === k ? 'bg-white dark:bg-[#1e1c26] text-brand-800 dark:text-white shadow-sm' : 'text-slate-600 dark:text-slate-300'}`}>{t}</button>
    ))}
  </div>
);

// Avatar theme gradients
const AVATAR_GRADIENTS = {
  purple: {
    id: 'purple',
    name: 'Cosmic Violet',
    classes: 'bg-purple-600 ',
    ring: 'bg-purple-500 ',
    glow: '',
    accent: ' bg-purple-600 '
  },
  cyan: {
    id: 'cyan',
    name: 'Cyber Cyan',
    classes: 'bg-cyan-500 ',
    ring: 'bg-cyan-400 ',
    glow: '',
    accent: ' bg-cyan-500 '
  },
  sunset: {
    id: 'sunset',
    name: 'Sunset Blaze',
    classes: 'bg-amber-500 ',
    ring: 'bg-amber-400 ',
    glow: '',
    accent: ' bg-amber-500 '
  },
  emerald: {
    id: 'emerald',
    name: 'Emerald Luxe',
    classes: 'bg-emerald-500 ',
    ring: 'bg-emerald-400 ',
    glow: '',
    accent: ' bg-emerald-500 '
  },
  midnight: {
    id: 'midnight',
    name: 'Royal Midnight',
    classes: 'bg-slate-900 ',
    ring: 'bg-indigo-500 ',
    glow: '',
    accent: ' bg-slate-900 '
  }
};

// Preset personas
const PRESET_AVATARS = [
  { id: 'dev', label: 'Tech Pro', emoji: '', bg: 'bg-blue-600 ' },
  { id: 'leader', label: 'Executive', emoji: '', bg: 'bg-purple-600 ' },
  { id: 'rocket', label: 'Innovator', emoji: '', bg: 'bg-amber-500 ' },
  { id: 'cyber', label: 'Cyber Ninja', emoji: '', bg: 'bg-cyan-500 ' },
  { id: 'crown', label: 'Director', emoji: '', bg: 'bg-yellow-500 ' },
  { id: 'star', label: 'Star Lead', emoji: '', bg: 'bg-emerald-500 ' }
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
  const [cropSrc, setCropSrc] = useState('');   // the picked picture, while you place it

  const handleImageUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      toast.error('Please upload a picture (PNG, JPG, WebP or GIF)');
      return;
    }

    if (file.size > 8 * 1024 * 1024) {
      toast.error('Image size must be under 8MB');
      return;
    }

    // a GIF keeps moving: it is used as it is (placing it would freeze it on one frame), so it must be small
    const gif = file.type === 'image/gif';
    if (gif && file.size > 2 * 1024 * 1024) {
      toast.error('A GIF must be under 2 MB. Choose a smaller one.');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    // first you place the photo (move it up, down, sideways, zoom); it is saved from there
    const reader = new FileReader();
    reader.onload = (event) => (gif ? applyPhoto(event.target.result) : setCropSrc(event.target.result));
    reader.readAsDataURL(file);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  /** Save the placed photo: on this device, and on the server so everyone sees it. */
  const applyPhoto = (dataUrl) => {
    setCropSrc('');
    setUserAvatar(dataUrl);
    setAvatarPreset('');
    try { localStorage.setItem('userAvatar', dataUrl); } catch { /* too big for this device's store: the server keeps it */ }
    localStorage.removeItem('userAvatarPreset');
    window.dispatchEvent(new Event('user_avatar_updated'));
    window.dispatchEvent(new Event('storage'));
    saveMyPhoto(dataUrl).then((saved) => {
      if (saved) toast.success('Profile photo updated. Everyone can see it now.');
      else toast.error('The photo is saved on this device only. It could not be sent to the server, so others will not see it yet.');
    });
  };

  const handleSelectPreset = (preset) => {
    setAvatarPreset(preset.id);
    setUserAvatar('');
    localStorage.setItem('userAvatarPreset', preset.id);
    localStorage.removeItem('userAvatar');
    window.dispatchEvent(new Event('user_avatar_updated'));
    saveMyPhoto('');   // others go back to seeing initials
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
    saveMyPhoto('');   // others go back to seeing initials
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
    ? 'Admin' 
    : currentUserType === 2 
    ? 'HR Manager' 
    : currentUserType === 3 
    ? 'Operations Manager' 
    : currentUserType === 4 
    ? 'Recruiter' 
    : 'Candidate';

  // Permission: Only Super Admin (1), HR (2), and Manager (3) can edit official profile details
  // Only Admin and Managers change their own profile details; HR and staff ask an Admin
  const canEditProfile = currentUserType === 1 || currentUserType === 3;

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
            department: /^staff \/ user$/i.test(found.department || '') ? 'Recruiter' : (found.department || 'Office Staff'),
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
    if (nextVal) playSound('success', { force: true });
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
      toast.info(currentUserType === 2 ? 'HR accounts cannot change their profile details. Please ask an Admin.' : 'Staff accounts cannot modify official profile details. Please contact HR or Administration.');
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
        playSuccess();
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
      helpTourSeen: localStorage.getItem('helpTourSeen'),
      attendanceHelpSeen: localStorage.getItem('attendanceHelpSeen'),
    };

    forgetPhonePush(); // phone app: stop chat pushes to this phone
    tellServerSignOut(); // the sign-out time shows in Users → History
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
    <div className="w-full max-w-[1180px] mx-auto px-0 space-y-4 pb-16 animate-in fade-in duration-200">
      
      {/* ─── Page header (tablets and computers; phones get the card below) ─── */}
      <div className="hidden">
        <div className="min-w-0 hidden sm:block">
          <h1 className="text-xl font-semibold text-slate-900 dark:text-white">My profile</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5 hidden sm:block">
            Personal details, shift timings, appearance and linked accounts
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={loadUserDetails}
            disabled={isLoadingProfile}
            className="inline-flex items-center justify-center gap-1.5 h-10 sm:h-9 w-10 sm:w-auto sm:px-3 rounded-md bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 text-sm font-medium hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer disabled:opacity-50"
            title="Refresh profile details"
            aria-label="Refresh profile details"
          >
            <RotateCw size={16} className={isLoadingProfile ? 'animate-spin' : ''} />
            <span className="hidden sm:inline">Sync</span>
          </button>
          <button
            type="button"
            onClick={() => setIsLogoutModalOpen(true)}
            className="inline-flex items-center gap-1.5 h-10 sm:h-9 px-3 rounded-md bg-white dark:bg-slate-800 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-400 text-sm font-medium hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
          >
            <LogOut size={16} />
            <span>Sign out</span>
          </button>
        </div>
      </div>

      {/* ─── Phones: profile card with photo, name, role and the two actions ─── */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-brand-800 via-brand-plum to-brand-900 text-white p-5 sm:px-8 sm:py-7 shadow-lg shadow-brand-800/20 sm:flex sm:items-center sm:gap-6">
<FestivalCardDecor />
        <span className="pointer-events-none absolute -right-10 -top-12 w-40 h-40 rounded-full bg-white/10" aria-hidden="true" />
        <div className="relative flex flex-col items-center text-center sm:flex-row sm:text-left sm:gap-5 sm:flex-1 sm:min-w-0">
          <button type="button" onClick={() => setIsAvatarModalOpen(true)} aria-label="Change profile photo" className="relative shrink-0 cursor-pointer">
            <span className="w-24 h-24 rounded-3xl overflow-hidden bg-white/15 ring-4 ring-white/20 flex items-center justify-center text-[32px] font-black">
              {userAvatar ? <img src={userAvatar} alt="" className="w-full h-full object-cover" /> : avatarPreset ? <span className="text-5xl">{currentPresetObj?.emoji || ''}</span> : userInitials}
            </span>
            <span className="absolute -bottom-1 -right-1 w-8 h-8 rounded-full bg-white text-brand-800 flex items-center justify-center shadow"><Camera size={15} /></span>
          </button>
          <div className="min-w-0">
          <h1 className="mt-3 sm:mt-0 text-[22px] sm:text-[28px] leading-tight font-black truncate">{formData.name || name}</h1>
          <p className="text-[13px] sm:text-[14px] text-white/70 font-mono">@{username}</p>
          <div className="mt-2 flex items-center justify-center sm:justify-start gap-1.5">
            <span className="px-2.5 py-0.5 rounded-full text-[12px] font-bold bg-white/15">{userRole}</span>
            <span className="px-2.5 py-0.5 rounded-full text-[12px] font-bold bg-emerald-400/20 text-emerald-200 inline-flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-emerald-300" /> Active</span>
          </div>
          </div>
        </div>
        <div className="relative mt-4 sm:mt-0 grid grid-cols-2 gap-2 sm:flex sm:shrink-0 [&>button]:px-5 [&>button]:whitespace-nowrap [&>button]:cursor-pointer">
          <button type="button" onClick={loadUserDetails} disabled={isLoadingProfile} className="h-11 rounded-xl bg-white/10 active:bg-white/20 text-[14px] font-bold inline-flex items-center justify-center gap-2 disabled:opacity-60">
            <RotateCw size={16} className={isLoadingProfile ? 'animate-spin' : ''} /> Refresh
          </button>
          <button type="button" onClick={() => setIsLogoutModalOpen(true)} className="h-11 rounded-xl bg-white text-red-700 text-[14px] font-bold inline-flex items-center justify-center gap-2">
            <LogOut size={16} /> Sign out
          </button>
        </div>
      </section>

      {/* ─── Desktop Multi-Column Grid ───────────────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6 items-start">
        
        {/* ─── Left Sidebar / Identity Column (4 Cols on Desktop) ────────── */}
        <div className="lg:col-span-4 space-y-4 sm:space-y-5">
          {/* Your digital ID card (the design the Admin chose) */}
          {!isPersonal() && <MyIdCard />}
          
          {/* 1. Hero Identity Card (phones use the card above) */}
          <div className="hidden">
            <div className="relative flex flex-row sm:flex-col items-center gap-4 sm:gap-3 text-left sm:text-center">
              {/* Modern Avatar with Dynamic Glow Ring & Verified Badge */}
              <div className="relative group">

                {/* Outer Ring Border */}
                <div
                  className={`relative w-20 h-20 sm:w-28 sm:h-28 aspect-square rounded-xl p-0.5 ${currentGrad.ring} shadow-sm shrink-0`}
                >
                  {/* Inner Avatar Box */}
                  <div
                    className={`w-full h-full rounded-[10px] overflow-hidden relative flex items-center justify-center select-none shadow-inner ${
                      userAvatar
                        ? 'bg-slate-900'
                        : avatarPreset
                        ? ` ${currentPresetObj?.bg || currentGrad.classes}`
                        : ` ${currentGrad.classes}`
                    }`}
                  >
                    {userAvatar ? (
                      <img
                        src={userAvatar}
                        alt={formData.name || name}
                        className="w-full h-full object-cover rounded-[10px]"
                      />
                    ) : avatarPreset ? (
                      <span className="text-3xl sm:text-5xl select-none">
                        {currentPresetObj?.emoji || ''}
                      </span>
                    ) : (
                      <>
                        {/* Initials Text */}
                        <span className="relative z-10 font-semibold text-2xl sm:text-4xl text-white tracking-wide">
                          {userInitials}
                        </span>
                      </>
                    )}

                    {/* Hover Action Overlay */}
                    <button
                      type="button"
                      onClick={() => setIsAvatarModalOpen(true)}
                      className="absolute inset-0 bg-slate-950/65 opacity-0 group-hover:opacity-100 flex flex-col items-center justify-center text-white text-[11px] font-bold transition-opacity cursor-pointer z-10 gap-1 rounded-[10px]"
                      title="Customize avatar or upload photo"
                    >
                      <Camera size={20} className=" text-white" />
                      <span className="text-[10px] tracking-wider uppercase font-semibold">Customize</span>
                    </button>
                  </div>

                  {/* Verified / Active Status Badge */}
                  <div
                    className="absolute -bottom-1 -right-1 z-20 flex items-center justify-center pointer-events-none"
                    title="Account Verified & Online"
                  >
                    <span className="relative flex h-6 w-6 items-center justify-center">
                      <span className="relative inline-flex items-center justify-center rounded-full h-6 w-6 bg-emerald-500 text-white ring-2 ring-white dark:ring-slate-900">
                        <CheckCircle2 size={13} strokeWidth={2.8} />
                      </span>
                    </span>
                  </div>

                  {/* Quick Edit Camera Button */}
                  <button
                    type="button"
                    onClick={() => setIsAvatarModalOpen(true)}
                    className="absolute -top-2 -right-2 z-20 w-8 h-8 flex items-center justify-center rounded-full bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 shadow-sm border border-slate-200 dark:border-slate-700 hover:text-brand-600 cursor-pointer"
                    aria-label="Change profile photo"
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
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-brand-50 hover:bg-brand-100 dark:bg-brand-950/50 text-brand-700 dark:text-brand-300 border border-brand-200 dark:border-brand-800 cursor-pointer"
              >
                <Sparkles size={11} className="text-purple-500 transition-transform" />
                <span>Customize Avatar</span>
                <ChevronRight size={11} className="text-purple-400" />
              </button>

              {/* User Name & Role */}
              <div className="min-w-0 flex-1 sm:flex-none space-y-1.5 sm:pt-1">
                <h2 className="text-lg sm:text-2xl font-semibold text-slate-900 dark:text-white tracking-tight truncate">
                  {formData.name || name}
                </h2>
                <p className="sm:hidden text-sm text-slate-500 dark:text-slate-400 font-mono truncate">@{username}</p>
                <div className="flex items-center justify-start sm:justify-center gap-1.5 flex-wrap">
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
              <div className="hidden sm:flex items-center justify-center gap-1.5 bg-slate-100 dark:bg-slate-800 px-3 py-1 rounded-md">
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
          <section className={wCard}>
            <div className="flex items-center justify-between px-4 pt-3.5 pb-2.5">
              <h2 className={mHead}>My shift</h2>
              <button type="button" onClick={() => navigate('/Attendance')} className="text-[14px] font-bold text-[#2563c9] dark:text-blue-300 inline-flex items-center gap-0.5">Attendance <ChevronRight size={16} /></button>
            </div>
            <MRow icon={Clock} label="Shift time">6:30 PM to 3:30 AM</MRow>
            <MRow icon={Briefcase} label="Work target">7h 45m each day</MRow>
            <MRow icon={Coffee} label="Breaks">75 min in 3 breaks</MRow>
          </section>
          <div className="hidden rounded-xl bg-indigo-50/80 dark:bg-slate-900 border border-purple-200/80 dark:border-purple-800/50 shadow-xs p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-purple-100 dark:bg-purple-950/60 text-purple-600 dark:text-purple-400">
                  <Clock size={16} />
                </div>
                <div>
                  <h3 className="text-xs font-semibold text-slate-900 dark:text-white uppercase tracking-wider">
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
              <div className="flex items-center justify-between p-2 rounded-xl bg-white dark:bg-slate-800/60 border border-purple-100 dark:border-slate-800">
                <span className="text-slate-500 dark:text-slate-400">Shift Window</span>
                <span className="font-mono font-bold text-purple-700 dark:text-purple-300">18:30 → 03:30 (9h)</span>
              </div>

              <div className="flex items-center justify-between p-2 rounded-xl bg-white dark:bg-slate-800/60 border border-purple-100 dark:border-slate-800">
                <span className="text-slate-500 dark:text-slate-400">Target Net Work</span>
                <span className="font-mono font-bold text-indigo-700 dark:text-indigo-300">465m (7h 45m)</span>
              </div>

              <div className="flex items-center justify-between p-2 rounded-xl bg-white dark:bg-slate-800/60 border border-purple-100 dark:border-slate-800">
                <span className="text-slate-500 dark:text-slate-400">Total Breaks</span>
                <span className="font-mono font-bold text-amber-600 dark:text-amber-400">75 mins (3 Breaks)</span>
              </div>
            </div>
          </div>

          {/* 3. Account Profiles & Multi-Login Switching (phones: only when another account is saved) */}
          <div className={`${savedAccounts.length ? '' : 'max-sm:hidden '}rounded-xl max-sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-md max-sm:shadow-[0_1px_2px_rgba(0,0,0,0.04)] p-4 sm:p-5 space-y-3`}>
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
                        <div className="w-7 h-7 rounded-lg bg-purple-600 flex items-center justify-center text-white font-bold text-xs shrink-0">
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
        <div className="lg:col-span-8 space-y-4 sm:space-y-5">
          
          {/* 1. Personal & Contact Information Form (phones, read only: a plain list) */}
          {!canEditProfile && (
            <section className={wCard}>
              <div className="flex items-center justify-between gap-2 px-4 pt-3.5 pb-2.5">
                <h2 className={mHead}>My details</h2>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[12px] font-bold bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300 whitespace-nowrap"><Lock size={11} /> Managed by HR</span>
              </div>
              <MRow icon={Mail} label="Email">{formData.email}</MRow>
              <MRow icon={Phone} label="Mobile">{formData.mobile}</MRow>
              <MRow icon={Building2} label="Department">{formData.department}</MRow>
              <MRow icon={MapPin} label="Work location">{formData.address}</MRow>
              <p className="px-4 py-3 border-t border-slate-100 dark:border-slate-700/60 text-[13px] text-slate-500 dark:text-slate-400">Something wrong? Ask {currentUserType === 2 ? 'an Admin' : 'HR'} to change it.</p>
            </section>
          )}
          <div className={`${canEditProfile ? '' : 'hidden '}rounded-2xl bg-white dark:bg-[#1e1c26] border border-slate-200/80 dark:border-slate-700/70 shadow-[0_1px_2px_rgba(0,0,0,0.04)] p-5 sm:p-6 space-y-4`}>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-purple-100 dark:bg-purple-950/60 text-purple-600 dark:text-purple-400">
                  <Briefcase size={17} />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-white">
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
              <div className="flex items-start gap-3 p-3.5 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/50 text-amber-800 dark:text-amber-200 text-xs">
                <ShieldAlert size={17} className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <p className="font-bold text-amber-900 dark:text-amber-200">
                    Profile locked
                  </p>
                  <p className="text-[11px] text-amber-700 dark:text-amber-300 leading-relaxed">
                    As a {userRole}, your legal name, email, department, and contact information are centrally verified and managed. To request changes, please contact {currentUserType === 2 ? 'an Admin' : 'HR or your System Administrator'}.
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
                      className="flex items-center gap-2 px-6 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold shadow-md hover:scale-[1.01] active:scale-[0.99] transition-all cursor-pointer disabled:opacity-50"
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

          {/* My documents (offer letter, Aadhaar, PAN, experience and leaving letters) */}
          {currentUserType !== 5 && <MyDocumentsCard />}

          {/* 2. Appearance, Visual Theme & Workspace Preferences */}
          <section className={mCard}>
            <h2 className={`${mHead} px-4 pt-3.5 pb-2.5`}>Look and sound</h2>
            <div className="px-4 py-3 border-t border-slate-100 dark:border-slate-700/60">
              <p className="mb-1.5 text-[12px] font-bold text-slate-500 dark:text-slate-400">Theme</p>
              <MSeg value={themeName} onChange={setThemeName} options={[['light', 'Light'], ['dark', 'Dark']]} />
            </div>
            <div className="px-4 py-3 border-t border-slate-100 dark:border-slate-700/60">
              <p className="mb-1.5 text-[12px] font-bold text-slate-500 dark:text-slate-400">Text size</p>
              <MSeg value={fontSize} onChange={setFontSize} options={[['small', 'Small'], ['regular', 'Regular'], ['big', 'Big']]} />
            </div>
            <button type="button" role="switch" aria-checked={!!soundEnabled} onClick={handleToggleSound} className="w-full flex items-center gap-3 px-4 py-2.5 border-t border-slate-100 dark:border-slate-700/60 text-left">
              <span className="w-9 h-9 rounded-xl bg-brand-800/[0.07] text-brand-800 dark:bg-white/10 dark:text-white flex items-center justify-center shrink-0">{soundEnabled ? <Volume2 size={17} /> : <VolumeX size={17} />}</span>
              <span className="flex-1 min-w-0">
                <span className="block text-[14px] font-bold text-slate-900 dark:text-white">App sounds</span>
                <span className="block text-[13px] text-slate-500 dark:text-slate-400">{soundEnabled ? 'On' : 'Off'}</span>
              </span>
              <span className={`relative w-11 h-6 rounded-full shrink-0 transition-colors ${soundEnabled ? 'bg-brand-800' : 'bg-slate-300 dark:bg-slate-600'}`}>
                <span className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${soundEnabled ? 'translate-x-5' : ''}`} />
              </span>
            </button>
          </section>
          <div className="hidden sm:block rounded-2xl bg-white dark:bg-[#1e1c26] border border-slate-200/80 dark:border-slate-700/70 shadow-[0_1px_2px_rgba(0,0,0,0.04)] p-5 sm:p-6 space-y-4">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-amber-100 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400">
                <Sparkles size={17} />
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-white">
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
                    ? 'bg-purple-50/90 dark:bg-purple-950/40 border-purple-500 ring-2 ring-slate-200 shadow-xs'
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
                    ? 'bg-purple-50/90 dark:bg-purple-950/40 border-purple-500 ring-2 ring-slate-200 shadow-xs'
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
              <div className="flex items-center justify-between p-3 rounded-lg bg-slate-50/80 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800">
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
              <div className="flex items-center justify-between p-3 rounded-lg bg-slate-50/80 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800">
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

              {/* Hear each app sound */}
              <div className="p-3 rounded-lg bg-slate-50/80 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800">
                <span className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-2">Preview sounds</span>
                <div className="flex flex-wrap gap-1.5">
                  {[['login', 'Sign in'], ['message', 'Chat message'], ['notify', 'Announcement'], ['punch', 'Punch in/out'], ['success', 'Saved'], ['error', 'Error'], ['logout', 'Sign out']].map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => playSound(key, { force: true })}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
                    >
                      <Volume2 size={12} aria-hidden="true" /> {label}
                    </button>
                  ))}
                </div>
              </div>

            </div>
          </div>

          {/* 3. System Runtime Diagnostics & Cache Management (not on phones) */}
          <div className="hidden sm:block rounded-2xl bg-white dark:bg-[#1e1c26] border border-slate-200/80 dark:border-slate-700/70 shadow-[0_1px_2px_rgba(0,0,0,0.04)] p-5 sm:p-6 space-y-4">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400">
                <Smartphone size={17} />
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-white">
                  System Diagnostics & Application Runtime
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Build specifications, security layer, and active database cache status
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1 text-xs">
              <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800 space-y-0.5">
                <span className="text-[10px] text-slate-400 font-medium block">App Build</span>
                <span className="font-bold text-slate-800 dark:text-slate-200">v1.0.0 Enterprise</span>
              </div>

              <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800 space-y-0.5">
                <span className="text-[10px] text-slate-400 font-medium block">Runtime Engine</span>
                <span className="font-bold text-slate-800 dark:text-slate-200">Vite 6 + React</span>
              </div>

              <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800 space-y-0.5">
                <span className="text-[10px] text-slate-400 font-medium block">Security Layer</span>
                <span className="font-bold text-emerald-600 dark:text-emerald-400">TLS Protected</span>
              </div>

              <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800 space-y-0.5">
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
      {cropSrc && <PhotoCropper src={cropSrc} onCancel={() => setCropSrc('')} onSave={applyPhoto} />}
      {isAvatarModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 animate-in fade-in duration-200">
          <div 
            className="w-full max-w-lg bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xl p-6 space-y-5 animate-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-purple-100 dark:bg-purple-950 text-purple-600 dark:text-purple-400">
                  <Palette size={18} />
                </div>
                <div>
                  <h3 className="text-base font-semibold text-slate-900 dark:text-white">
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
            <div className="flex flex-col items-center justify-center p-4 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-800">
              <div className="relative">
                <div
                  className={`w-24 h-24 aspect-square rounded-lg p-1 ${currentGrad.ring} shadow-lg ${currentGrad.glow} ring-4 ring-white dark:ring-slate-900 shrink-0`}
                >
                  <div
                    className={`w-full h-full rounded-[14px] overflow-hidden relative flex items-center justify-center ${
                      userAvatar
                        ? 'bg-slate-900'
                        : avatarPreset
                        ? ` ${currentPresetObj?.bg || currentGrad.classes}`
                        : ` ${currentGrad.classes}`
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
                      <span className="font-semibold text-2xl text-white tracking-wider">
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
                  className="flex-1 flex items-center justify-center gap-2 h-10 px-4 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs shadow-md transition-all cursor-pointer"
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
                          ? 'border-purple-600 bg-purple-50 dark:bg-purple-950/40 ring-2 ring-slate-200 shadow-xs'
                          : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 bg-slate-50/50 dark:bg-slate-800/40'
                      }`}
                    >
                      <div className={`w-10 h-10 rounded-xl ${preset.bg} flex items-center justify-center shadow-xs text-xl transition-transform`}>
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
                          ? 'border-purple-600 bg-purple-50 dark:bg-purple-950/40 ring-2 ring-slate-200'
                          : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                      title={grad.name}
                    >
                      <div className={`w-8 h-8 rounded-lg ${grad.classes} shadow-xs flex items-center justify-center text-white font-bold text-xs`}>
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
                className="px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold shadow-md transition-all cursor-pointer"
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
