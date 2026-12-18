import { FestivalCardDecor } from '../../Utils/Festival/Festival';
import React, { useState, useEffect, useCallback, useLayoutEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { USER_TAB_KEYS } from '../../Utils/userTabs';
import PageHero, { heroMainBtn, heroIconBtn, heroQuietBtn } from '../../Utils/PageHero';
import { Users as UsersIcon, FileCheck2, BriefcaseBusiness, UserPlus, Search, RefreshCw, Loader2, GraduationCap, UserCheck, Briefcase, ShieldCheck, Crown, X, TrendingUp, PhoneCall, Laptop, Headset, Share2, Send, History } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import Backend from '../../Backend/Backend';
import AddUserModal from './AddUserModal';
import { useResumeUnsaved } from '../../Utils/keepUnsaved';
import EditUserModal from './EditUserModal';
import UserVerificationModal from './UserVerificationModal';
import UserSalaryModal from './UserSalaryModal';
import UserLinkedAccountsModal from './UserLinkedAccountsModal';
import UserRow from './UserRow';
import CandidateAssignModal from './CandidateAssignModal';
import ClosePasswordButton from '../../Utils/AppCloseGuard/ClosePasswordButton';
import { ROLES, manageableTypes, roleLabel, getCurrentUserType, isManagementType, isSalesUser } from '../../Utils/roles';
import SalesCandidates from './SalesCandidates';
import SendMessageModal from './SendMessageModal';
import MoveToPlacementModal, { canMoveToPlacement } from './MoveToPlacementModal';

/** The Sales team sees only the candidate list (name and LinkedIn); everyone else gets the full Users screen. */
export default function Users(props) {
  return isSalesUser() ? <SalesCandidates /> : <FullUsers {...props} />;
}

function FullUsers({ initialRoleFilter }) {
  const toast = useToast();

  const currentUserType = getCurrentUserType();
  // Admin → HR/Manager/User, HR → Manager/User, Manager → User (see Utils/roles.js)
  const editableTypes = manageableTypes(currentUserType);
  const visibleTypes = editableTypes;
  const canEditUsers = editableTypes.length > 0;
  const canCreateUsers = editableTypes.length > 0;

  const [searchQuery, setSearchQuery] = useState('');
  // One tab per kind of account, shown separately: Candidates, Staff, HR, Managers (and Admins for an Admin)
  // 41 = the Sales team (recruiter accounts in the SALES team), shown apart from the other recruiters
  const SALES_TAB = 41;
  // 42 to 45 = the office departments (IT, Support, Social Media, BGC), also shown apart; 46 = the Compliance team
  const TEAM_TAB = { SALES: SALES_TAB, IT: 42, SUPPORT: 43, SOCIAL: 44, BGC: 45, COMPLIANCE: 46 };
  const TAB_TEAM = { 41: 'SALES', 42: 'IT', 43: 'SUPPORT', 44: 'SOCIAL', 45: 'BGC', 46: 'COMPLIANCE' };
  // 47 = Placement: candidates moved to the PLACED pipeline step (finished, job offer); they leave the Candidates tab
  const PLACEMENT_TAB = 47;
  // the account type behind a tab, for who may see it
  const baseType = (t) => (TAB_TEAM[t] ? 4 : t === PLACEMENT_TAB ? 5 : t);
  // 0 = All: everyone you manage, on one list (with a Role column)
  const ALL_TAB = 0;
  const GROUP_ORDER = [ALL_TAB, 5, PLACEMENT_TAB, SALES_TAB, 46, 4, 42, 43, 44, 45, 6, 2, 3, 7, 1];
  const GROUP = {
    [ALL_TAB]: { label: 'All', icon: UsersIcon, tone: 'text-slate-600 dark:text-slate-300' },
    5: { label: 'Candidates', icon: GraduationCap, tone: 'text-amber-600 dark:text-amber-400' },
    [PLACEMENT_TAB]: { label: 'Placement', icon: BriefcaseBusiness, tone: 'text-emerald-700 dark:text-emerald-400' },
    [SALES_TAB]: { label: 'Sales', icon: TrendingUp, tone: 'text-sky-600 dark:text-sky-400' },
    46: { label: 'Compliance', icon: FileCheck2, tone: 'text-lime-700 dark:text-lime-400' },
    4: { label: 'Recruiters', icon: UserCheck, tone: 'text-emerald-600 dark:text-emerald-400' },
    42: { label: 'IT', icon: Laptop, tone: 'text-indigo-600 dark:text-indigo-400' },
    43: { label: 'Support', icon: Headset, tone: 'text-orange-600 dark:text-orange-400' },
    44: { label: 'Social Media', icon: Share2, tone: 'text-pink-600 dark:text-pink-400' },
    45: { label: 'BGC', icon: ShieldCheck, tone: 'text-cyan-600 dark:text-cyan-400' },
    6: { label: 'Calling', icon: PhoneCall, tone: 'text-teal-600 dark:text-teal-400' },
    2: { label: 'HR', icon: Briefcase, tone: 'text-purple-600 dark:text-purple-400' },
    3: { label: 'Managers', icon: ShieldCheck, tone: 'text-blue-600 dark:text-blue-400' },
    1: { label: 'Admins', icon: Crown, tone: 'text-rose-600 dark:text-rose-400' },
    7: { label: 'Sub Admins', icon: Crown, tone: 'text-fuchsia-600 dark:text-fuchsia-400' },
  };
  const kindOf = (u) => {
    const type = parseInt(u.type, 10);
    if (type === 5 && String(u.pipeline_stage || '').toUpperCase() === 'PLACED') return PLACEMENT_TAB;
    return (type === 4 && TEAM_TAB[String(u.team || '').toUpperCase()]) || type;
  };
  const tabTypes = GROUP_ORDER.filter((t) => (t === ALL_TAB ? visibleTypes.length > 1 : visibleTypes.includes(baseType(t))));
  const inTab = (u, t) => t === ALL_TAB || kindOf(u) === t;
  // The tab can come from the link (?tab=sales): the sidebar's Users submenu opens the page on one tab
  const [params, setParams] = useSearchParams();
  const urlTab = USER_TAB_KEYS[String(params.get('tab') || '').toLowerCase()];
  const firstTab = tabTypes.find((t) => t !== ALL_TAB) ?? tabTypes[0] ?? 4;
  const [roleFilter, setRoleFilterState] = useState(() => {
    const wanted = urlTab ?? parseInt(initialRoleFilter, 10);
    return String(tabTypes.includes(wanted) ? wanted : firstTab);
  });
  // A sidebar link changes ?tab= while the page is open: follow it (set during render, not in an effect)
  const [seenUrlTab, setSeenUrlTab] = useState(urlTab);
  if (urlTab !== seenUrlTab) {
    setSeenUrlTab(urlTab);
    if (urlTab !== undefined && tabTypes.includes(urlTab)) setRoleFilterState(String(urlTab));
  }
  // Picking a tab here puts it in the link too, so the sidebar shows which one is open
  const setRoleFilter = (v) => {
    setRoleFilterState(v);
    const key = Object.keys(USER_TAB_KEYS).find((k) => USER_TAB_KEYS[k] === Number(v));
    if (key) setParams((p) => { const n = new URLSearchParams(p); n.set('tab', key); return n; }, { replace: true });
  };
  const [statusFilter, setStatusFilter] = useState('ACTIVE'); // ALL | ACTIVE | OFF — opens on active people only
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  useResumeUnsaved('user-new', () => setIsAddModalOpen(true));
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isVerifyModalOpen, setIsVerifyModalOpen] = useState(false);
  const [isSalaryModalOpen, setIsSalaryModalOpen] = useState(false);
  const [isLinkedAccountsModalOpen, setIsLinkedAccountsModalOpen] = useState(false);

  const [editingUser, setEditingUser] = useState(null);
  const [verifyingUser, setVerifyingUser] = useState(null);
  const [salaryUser, setSalaryUser] = useState(null);
  const [linkedAccountsUser, setLinkedAccountsUser] = useState(null);
  const [assignCandidate, setAssignCandidate] = useState(null); // candidate login to assign staff to
  const [placingUser, setPlacingUser] = useState(null); // candidate login being moved to Placement
  // Admin, Sub Admin and Managers move candidates here; the Sales team does it from the Sales page
  const placementAction = canMoveToPlacement() && [1, 3].includes(getCurrentUserType()) ? setPlacingUser : undefined;
  const [isLoading, setIsLoading] = useState(false);
  // Send message: rows ticked in the list, and the message window (people, the words for who they are, which tab opens)
  const [selected, setSelected] = useState(() => new Set());
  const [messageTo, setMessageTo] = useState(null);

  // Pure Server-Loaded Users Dataset (Zero Static/Mock Data)
  const [usersList, setUsersList] = useState([]);

  // Load Users directly from Server Database API
  const loadUsersFromApi = useCallback(async () => {
    setIsLoading(true);
    try {
      const backend = await new Backend().init();
      const res = await backend.getUsers();
      if (res && res.error === 'False') {
        setUsersList(Array.isArray(res.data) ? res.data : []);
      } else {
        toast.warning(res?.message || 'Failed to fetch users from server');
      }
    } catch (err) {
      console.error('Error fetching users from server:', err);
      toast.error('Unable to connect to database server. Please check your network or server status.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadUsersFromApi();
  }, [loadUsersFromApi]);

  // Create User on Server Database and auto-reload list
  const handleAddUser = async (newUserData) => {
    try {
      setIsLoading(true);
      const backend = await new Backend().init();
      const res = await backend.createUser(newUserData);
      if (res && res.error === 'False') {
        toast.success(res.message || `User @${newUserData.username} created successfully!`);
        if (newUserData.cloud_voice && res.data?.id) {
          const cv = await backend.call('setCloudVoice', { user_id: res.data.id, on: true }).catch(() => null);
          if (cv?.error !== 'False') toast.error(cv?.message || 'The account was created, but Cloud Voice could not be switched on. Use "Voice off" in the list.');
        }
        if (res.data) {
          setUsersList(prev => [res.data, ...prev.filter(u => u.username !== res.data.username && u.id !== res.data.id)]);
        }
        // Immediately fetch fresh list from server database
        const freshRes = await backend.getUsers();
        if (freshRes && freshRes.error === 'False' && Array.isArray(freshRes.data)) {
          setUsersList(freshRes.data);
        }
        return true;
      } else {
        toast.error(res?.message || 'Server rejected user creation');
        return false;
      }
    } catch (err) {
      console.error('Create User Error:', err);
      toast.error('Failed to create user on server');
      return false;
    } finally {
      setIsLoading(false);
    }
  };

  // Edit User Trigger
  const handleOpenEdit = (user) => {
    setEditingUser(user);
    setIsEditModalOpen(true);
  };

  // Update User on Server Database and auto-reload
  const handleSaveEdit = async (updatedData) => {
    try {
      setIsLoading(true);
      const backend = await new Backend().init();
      const res = await backend.editUser(updatedData);
      if (res && res.error === 'False') {
        toast.success(res.message || `User details updated in database!`);
        // Immediately fetch fresh list from server database
        const freshRes = await backend.getUsers();
        if (freshRes && freshRes.error === 'False' && Array.isArray(freshRes.data)) {
          setUsersList(freshRes.data);
        }
        return true;
      } else {
        toast.error(res?.message || 'Failed to update user on server');
        return false;
      }
    } catch (err) {
      console.error('Edit User Error:', err);
      toast.error('Server error updating user details');
      return false;
    } finally {
      setIsLoading(false);
    }
  };

  // Open Dedicated Linked Accounts Modal
  const handleOpenLinkedAccounts = (user) => {
    setLinkedAccountsUser(user);
    setIsLinkedAccountsModalOpen(true);
  };

  // Save Linked Accounts (LinkedIn, WhatsApp, Instagram, etc.) to Server Database
  const handleSaveLinkedAccounts = async (userId, accounts) => {
    try {
      setIsLoading(true);
      const backend = await new Backend().init();
      const res = await backend.editUser({
        id: userId,
        linked_accounts: accounts
      });
      if (res && res.error === 'False') {
        // Optimistic local state update
        setUsersList(prev => prev.map(u => u.id === userId ? { ...u, linked_accounts: accounts } : u));
        // Fresh reload from server
        const freshRes = await backend.getUsers();
        if (freshRes && freshRes.error === 'False' && Array.isArray(freshRes.data)) {
          setUsersList(freshRes.data);
        }
        return true;
      } else {
        toast.error(res?.message || 'Failed to update linked accounts on server');
        return false;
      }
    } catch (err) {
      console.error('Error saving linked accounts:', err);
      toast.error('Server error updating linked accounts');
      return false;
    } finally {
      setIsLoading(false);
    }
  };

  // Toggle User Active / Disabled Status on Server and auto-reload
  const handleToggleStatus = async (id, currentStatus) => {
    const nextStatus = Number(currentStatus) === 1 ? 0 : 1;
    // Optimistic UI update
    setUsersList(prev => prev.map(u => u.id === id ? { ...u, status: nextStatus } : u));
    try {
      const backend = await new Backend().init();
      const res = await backend.toggleUserStatus({ id, status: nextStatus });
      if (res && res.error === 'False') {
        toast.success(`${usersList.find((u) => u.id === id)?.name || 'The account'} is ${nextStatus === 1 ? 'active again' : 'deactivated'}`);
        const freshRes = await backend.getUsers();
        if (freshRes && freshRes.error === 'False' && Array.isArray(freshRes.data)) {
          setUsersList(freshRes.data);
        }
      } else {
        toast.warning(res?.message || 'Failed to update status on server');
      }
    } catch (err) {
      console.error('Toggle Status Error:', err);
    }
  };

  // Trigger User Verification Modal
  const handleOpenVerify = (user) => {
    if (parseInt(user?.type) === 5) return; // no KYC verification for candidates
    setVerifyingUser(user);
    setIsVerifyModalOpen(true);
  };

  // Save Verification Details (Aadhar, PAN, Leaving Certificate, Offer Letter) and auto-reload
  const handleSaveVerification = async (verificationData) => {
    try {
      setIsLoading(true);
      const backend = await new Backend().init();
      const res = await backend.updateUserVerification(verificationData);
      if (res && res.error === 'False') {
        toast.success(res.message || 'User KYC & verification documents saved!');
        // Update local list
        setUsersList(prev => prev.map(u => u.id === verificationData.id ? { ...u, ...verificationData } : u));
        // Immediately fetch fresh list from server database
        const freshRes = await backend.getUsers();
        if (freshRes && freshRes.error === 'False' && Array.isArray(freshRes.data)) {
          setUsersList(freshRes.data);
        }
        return true;
      } else {
        toast.error(res?.message || 'Failed to save verification documents');
        return false;
      }
    } catch (err) {
      console.error('Verification Save Error:', err);
      toast.error('Server error saving verification details');
      return false;
    } finally {
      setIsLoading(false);
    }
  };

  // Show only the roles this user manages (the server applies the same rule)
  const managedUsers = usersList.filter(u =>
    parseInt(u.status) !== 2 && visibleTypes.includes(parseInt(u.type))
  );

  // Filtering Logic
  const filteredUsers = managedUsers.filter(u => {
    const query = searchQuery.toLowerCase();
    const matchesSearch = (u.name || '').toLowerCase().includes(query) ||
      (u.username || '').toLowerCase().includes(query) ||
      (u.email || '').toLowerCase().includes(query) ||
      (u.mobile || '').includes(query);

    const matchesRole = inTab(u, parseInt(roleFilter, 10));
    const active = parseInt(u.status) === 1;
    const matchesStatus = statusFilter === 'ALL' || (statusFilter === 'ACTIVE' ? active : !active);

    return matchesSearch && matchesRole && matchesStatus;
  });
  const countOf = (t) => managedUsers.filter((u) => inTab(u, t)).length;
  const tabType = parseInt(roleFilter, 10);
  const isCandidateTab = tabType === 5 || tabType === PLACEMENT_TAB;
  const isAllTab = tabType === ALL_TAB;
  const group = GROUP[tabType] || GROUP[4];
  const activeInTab = managedUsers.filter((u) => inTab(u, tabType) && parseInt(u.status) === 1).length;

  // Computer: the list box ends just above the bottom of the window, so only the list scrolls
  // (toolbar and role tabs stay in view). Phones keep the normal page scroll.
  const tableBox = useRef(null);
  const [boxH, setBoxH] = useState(null);
  useLayoutEffect(() => {
    const fit = () => {
      const el = tableBox.current;
      if (!el) return;
      if (window.innerWidth < 768) { setBoxH((old) => (old === null ? old : null)); return; }
      const main = el.closest('main');
      const bottom = main ? main.getBoundingClientRect().bottom : window.innerHeight;
      const h = Math.max(260, Math.floor(bottom - el.getBoundingClientRect().top - 16));
      setBoxH((old) => (old === h ? old : h));
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  });

  // Phones (under 768px) get cards with labelled buttons; larger screens keep the table
  const [phone, setPhone] = useState(() => typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches);
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)');
    const on = () => setPhone(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  const [shown, setShown] = useState(30);
  useEffect(() => { setShown(30); }, [roleFilter, searchQuery, statusFilter]);
  useEffect(() => { setSelected(new Set()); }, [roleFilter]);

  // Send message (roles that manage users; the server checks each person again)
  const canMessage = canEditUsers;
  const pick = (u) => ({ id: u.id, name: u.name || u.username, username: u.username });
  const selectedInView = filteredUsers.filter((u) => selected.has(u.id));
  const toggleSelect = (u) => setSelected((s) => { const n = new Set(s); n.has(u.id) ? n.delete(u.id) : n.add(u.id); return n; });
  const allTicked = filteredUsers.length > 0 && selectedInView.length === filteredUsers.length;
  const toggleAll = () => setSelected(allTicked ? new Set() : new Set(filteredUsers.map((u) => u.id)));
  const messageOne = (u) => setMessageTo({ people: [pick(u)], audience: u.name || u.username });
  const messageSelected = () => setMessageTo({ people: selectedInView.map(pick), audience: selectedInView.length === 1 ? (selectedInView[0].name || selectedInView[0].username) : `${selectedInView.length} selected ${group.label.toLowerCase()}` });
  // the whole tab: the active people in it (and the search, when there is one)
  const tabPeople = filteredUsers.filter((u) => parseInt(u.status, 10) === 1);
  const messageTab = () => {
    if (!tabPeople.length) { toast.info(`No active ${group.label.toLowerCase()} to message`); return; }
    setMessageTo({ people: tabPeople.map(pick), audience: searchQuery.trim() ? `${tabPeople.length} ${group.label.toLowerCase()} matching “${searchQuery.trim()}”` : `all ${tabPeople.length} active ${group.label.toLowerCase()}` });
  };
  const openMessages = () => (selectedInView.length ? messageSelected() : messageTab());
  const messageLabel = selectedInView.length ? `Message ${selectedInView.length} selected` : `Message all ${group.label.toLowerCase()}`;

  return (
    <div className="flex flex-col gap-4 animate-in fade-in duration-200">

      {/* ─── Phones: purple card with the counts, then search, filter and the account kinds ─── */}
      {phone && (
        <>
          <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-brand-800 via-brand-plum to-brand-900 text-white px-5 py-5 shadow-lg shadow-brand-800/20">
<FestivalCardDecor />
            <span aria-hidden="true" className="pointer-events-none absolute -top-32 -right-16 w-[300px] h-[300px] rounded-full bg-white/[0.08]" />
            <div className="relative flex items-center gap-3">
              <span className="w-12 h-12 rounded-xl bg-white/[0.14] flex items-center justify-center shrink-0"><UsersIcon size={24} aria-hidden="true" /></span>
              <div className="flex-1 min-w-0">
                <p className="text-[13px] font-bold uppercase tracking-wide text-white/70 truncate">Users · {managedUsers.length} in all</p>
                <h1 className="text-[24px] leading-tight font-black truncate">{countOf(tabType)} {group.label.toLowerCase()}</h1>
              </div>
              <button type="button" onClick={loadUsersFromApi} disabled={isLoading} aria-label="Refresh"
                className="w-10 h-10 rounded-xl bg-white/10 text-white flex items-center justify-center shrink-0 cursor-pointer"><RefreshCw size={18} className={isLoading ? 'animate-spin' : ''} /></button>
            </div>
            <div className="relative mt-4 grid grid-cols-2 gap-2">
              <div className="rounded-2xl bg-white/10 px-3.5 py-2.5"><p className="text-[22px] font-black tabular-nums leading-tight">{activeInTab}</p><p className="text-[12.5px] font-bold text-white/75">Active</p></div>
              <div className="rounded-2xl bg-white/10 px-3.5 py-2.5"><p className="text-[22px] font-black tabular-nums leading-tight">{countOf(tabType) - activeInTab}</p><p className="text-[12.5px] font-bold text-white/75">Deactivated</p></div>
            </div>
            {canCreateUsers && (
              <button type="button" onClick={() => setIsAddModalOpen(true)}
                className="relative mt-3 w-full h-12 rounded-xl bg-white text-brand-800 text-[16px] font-black inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"><UserPlus size={19} /> New user</button>
            )}
          </section>

          <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Kind of account">
            {tabTypes.map((t) => {
              const g = GROUP[t];
              const Icon = g.icon;
              const on = tabType === t;
              return (
                <button key={t} type="button" role="tab" aria-selected={on} onClick={() => setRoleFilter(String(t))}
                  className={`h-9 px-3 rounded-full text-[13px] font-bold whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${on ? 'bg-brand-800 text-white' : 'bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-200'}`}>
                  <Icon size={14} aria-hidden="true" /> {g.label}
                  <span className={`text-[11px] px-1.5 rounded-full tabular-nums ${on ? 'bg-white/25' : 'bg-white dark:bg-white/10'}`}>{countOf(t)}</span>
                </button>
              );
            })}
          </div>

          <div className="relative">
            <Search size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input type="text" placeholder={`Search ${group.label.toLowerCase()}…`} value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} aria-label="Search users"
              className="keep-size w-full h-12 pl-11 pr-10 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#1e1c26] text-[16px] text-slate-900 dark:text-white placeholder-slate-400 outline-none focus:border-brand-800 focus:ring-2 focus:ring-brand-800/20" />
            {searchQuery && <button type="button" onClick={() => setSearchQuery('')} aria-label="Clear search" className="absolute right-1.5 top-1/2 -translate-y-1/2 w-9 h-9 flex items-center justify-center text-slate-400 cursor-pointer"><X size={17} /></button>}
          </div>
          <div className="flex items-center gap-2">
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="Filter by status"
              className="keep-size flex-1 min-w-0 h-11 px-3 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#1e1c26] text-[15px] font-bold text-slate-800 dark:text-slate-100 outline-none cursor-pointer">
              <option value="ALL">Active and deactivated</option>
              <option value="ACTIVE">Active only</option>
              <option value="OFF">Deactivated only</option>
            </select>
            <ClosePasswordButton />
          </div>
          {canMessage && (
            <div className="flex items-center gap-2">
              <button type="button" onClick={messageTab} className="flex-1 min-w-0 h-11 rounded-xl bg-brand-800 text-white text-[15px] font-black inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"><Send size={17} /> Message all {group.label.toLowerCase()}</button>
              <button type="button" onClick={() => setMessageTo({ people: [], startTab: 'HISTORY' })} aria-label="Sent and scheduled messages"
                className="w-11 h-11 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#1e1c26] text-brand-800 dark:text-white flex items-center justify-center shrink-0 cursor-pointer"><History size={18} /></button>
            </div>
          )}

          <div className="space-y-3">
            {isLoading && usersList.length === 0 ? (
              <p className="py-10 flex items-center justify-center gap-2 text-[15px] text-slate-500"><Loader2 size={18} className="animate-spin text-brand-800" /> Loading users…</p>
            ) : filteredUsers.length === 0 ? (
              <div className="rounded-2xl border border-slate-200/80 dark:border-slate-700/70 bg-white dark:bg-[#1e1c26] px-5 py-10 text-center">
                <span className="mx-auto w-12 h-12 rounded-2xl bg-brand-800/10 text-brand-800 dark:bg-white/10 dark:text-white flex items-center justify-center"><UsersIcon size={24} /></span>
                <p className="mt-3 text-[17px] font-black text-slate-900 dark:text-white">No {group.label.toLowerCase()} {searchQuery || statusFilter === 'OFF' ? 'match your search' : 'yet'}</p>
                {canCreateUsers && <p className="mt-1 text-[14px] text-slate-500">Tap "New user" to add one.</p>}
              </div>
            ) : (
              <>
                {filteredUsers.slice(0, shown).map((user) => (
                  <UserRow card key={user.id} user={user} onMessage={canMessage ? messageOne : undefined}
                    canEdit={canEditUsers && editableTypes.includes(parseInt(user.type, 10))}
                    showRole={false} showShift={!isCandidateTab}
                    onAgreementsChanged={loadUsersFromApi} onToggleStatus={handleToggleStatus} onEdit={handleOpenEdit} onVerify={handleOpenVerify}
                    onOpenSalary={(u) => { if (parseInt(u?.type) === 5) return; setSalaryUser(u); setIsSalaryModalOpen(true); }}
                    onOpenLinkedAccounts={handleOpenLinkedAccounts}
                    onAssignStaff={isManagementType(currentUserType) ? setAssignCandidate : undefined} onMoveToPlacement={placementAction} />
                ))}
                {filteredUsers.length > shown && (
                  <button type="button" onClick={() => setShown((n) => n + 30)}
                    className="w-full h-12 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#1e1c26] text-[15px] font-black text-brand-800 dark:text-white whitespace-nowrap cursor-pointer">
                    Show more ({filteredUsers.length - shown} left)
                  </button>
                )}
                <p className="text-center text-[13px] text-slate-500">Showing {Math.min(shown, filteredUsers.length)} of {filteredUsers.length}</p>
              </>
            )}
          </div>
        </>
      )}

      {/* ─── The purple card: title, search and actions; under it one tab per kind of account ─── */}
      <div className="hidden md:block space-y-3">
        <PageHero icon={UsersIcon} eyebrow={`${managedUsers.length} accounts you manage`} title="Users"
          text={`${group.label}: ${activeInTab} active · ${countOf(tabType) - activeInTab} deactivated`}
          actions={(
            <>
              <button onClick={loadUsersFromApi} disabled={isLoading} title="Refresh" aria-label="Refresh" className={heroIconBtn}>
                <RefreshCw size={17} className={isLoading ? 'animate-spin' : ''} />
              </button>
              {canMessage && (
                <>
                  <button onClick={() => setMessageTo({ people: [], startTab: 'HISTORY' })} title="Sent and scheduled messages" aria-label="Sent and scheduled messages" className={heroIconBtn}><History size={17} /></button>
                  <button onClick={openMessages} className={heroQuietBtn}><Send size={16} /> {messageLabel}</button>
                </>
              )}
              {canCreateUsers && <button onClick={() => setIsAddModalOpen(true)} className={heroMainBtn}><UserPlus size={17} /> New user</button>}
            </>
          )}>
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[220px] max-w-xl">
              <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-white/60" aria-hidden="true" />
              <input
                type="text"
                placeholder={`Search ${group.label.toLowerCase()} by name, @username, email or mobile…`}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Search users"
                className="keep-size w-full h-11 pl-10 pr-9 rounded-xl bg-white/10 border border-white/15 text-[15px] text-white placeholder:text-white/60 outline-none focus:bg-white/15 focus:border-white/40"
              />
              {searchQuery && (
                <button onClick={() => setSearchQuery('')} aria-label="Clear search" className="absolute right-3 top-1/2 -translate-y-1/2 text-white/70 hover:text-white cursor-pointer"><X size={15} /></button>
              )}
            </div>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="Filter by status"
              className="keep-size h-11 px-3 rounded-xl bg-white/10 border border-white/15 text-white text-[14px] font-bold outline-none cursor-pointer [color-scheme:dark]">
              <option value="ALL">Active and deactivated</option>
              <option value="ACTIVE">Active only</option>
              <option value="OFF">Deactivated only</option>
            </select>
            <span className="ml-auto"><ClosePasswordButton /></span>
          </div>
        </PageHero>

        <div className="flex flex-wrap items-center gap-0.5 p-1 rounded-2xl border border-slate-200/80 dark:border-slate-700/70 bg-white dark:bg-[#1e1c26] shadow-[0_1px_2px_rgba(0,0,0,0.04)]" role="tablist" aria-label="Kind of account">
          {tabTypes.map((t) => {
            const g = GROUP[t];
            const Icon = g.icon;
            const on = tabType === t;
            return (
              <button key={t} type="button" role="tab" aria-selected={on} onClick={() => setRoleFilter(String(t))}
                className={`h-8 px-1.5 rounded-lg inline-flex items-center gap-1 text-[12px] font-bold whitespace-nowrap cursor-pointer ${on ? 'bg-brand-800 text-white' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10'}`}>
                <Icon size={14} className={on ? '' : g.tone} aria-hidden="true" />
                {g.label}
                <span className={`min-w-[17px] h-[17px] px-1 rounded-full text-[10.5px] inline-flex items-center justify-center tabular-nums ${on ? 'bg-white/20' : 'bg-slate-100 dark:bg-white/10'}`}>{countOf(t)}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* ─── Ticked rows: send them a message ─── */}
      {canMessage && selectedInView.length > 0 && (
        <div className="hidden md:flex items-center gap-3 px-4 py-2.5 rounded-2xl border border-brand-200 dark:border-white/10 bg-brand-50 dark:bg-white/5">
          <span className="text-[14px] font-black text-brand-800 dark:text-white">{selectedInView.length} selected</span>
          <button type="button" onClick={() => setSelected(new Set())} className="text-[13px] font-bold text-slate-600 dark:text-slate-300 hover:underline cursor-pointer">Clear</button>
          <button type="button" onClick={messageSelected} className="ml-auto h-9 px-4 rounded-xl bg-brand-800 text-white text-[13.5px] font-black inline-flex items-center gap-2 whitespace-nowrap cursor-pointer hover:bg-brand-900"><Send size={15} /> Send message</button>
        </div>
      )}

      {/* ─── Users Table (Live Database Data) ───────────────────────── */}
      <div className="bg-white dark:bg-[#1e1c26] rounded-2xl border border-slate-200/80 dark:border-slate-700/70 shadow-[0_1px_2px_rgba(0,0,0,0.04)] overflow-hidden hidden md:block">
        <div ref={tableBox} className="overflow-x-auto md:overflow-y-auto overscroll-contain" style={boxH ? { maxHeight: boxH } : undefined}>
          <table className="mobile-cards w-full text-left text-xs">
            <thead className="md:sticky md:top-0 md:z-10 bg-slate-50 dark:bg-slate-800">
              <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 text-slate-400 uppercase font-semibold text-[10px]">
                {canMessage && (
                  <th className="py-2 pl-3 pr-0 w-8">
                    <input type="checkbox" checked={allTicked} onChange={toggleAll} disabled={!filteredUsers.length} aria-label={`Select all ${group.label.toLowerCase()} shown`}
                      className="w-4 h-4 rounded accent-brand-800 cursor-pointer align-middle" />
                  </th>
                )}
                <th className="py-2 px-3">{isCandidateTab ? 'Candidate' : 'Name'}</th>
                {isAllTab && <th className="py-2 px-3">Role</th>}
                <th className="py-2 px-3">Contact</th>
                <th className="py-2 px-3">{isCandidateTab ? 'Assigned to' : 'Department'}</th>
                {!isCandidateTab && <th className="py-2 px-3">Shift</th>}
                <th className="py-2 px-3">Status</th>
                <th className="py-2 px-3">Reach</th>
                <th className="py-2 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 font-medium text-[11px]">
              {isLoading && usersList.length === 0 ? (
                <tr>
                  <td colSpan={(isCandidateTab ? 6 : 7) + (isAllTab ? 1 : 0) + (canMessage ? 1 : 0)} className="py-12 text-center text-slate-400 font-medium">
                    <div className="flex flex-col items-center justify-center gap-2">
                      <Loader2 size={24} className="animate-spin text-purple-600" />
                      <span>Loading user records from database...</span>
                    </div>
                  </td>
                </tr>
              ) : filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={(isCandidateTab ? 6 : 7) + (isAllTab ? 1 : 0) + (canMessage ? 1 : 0)} className="py-12 text-center text-slate-400 font-medium">
                    <div className="flex flex-col items-center justify-center gap-1.5">
                      <UsersIcon size={24} className="text-slate-300 dark:text-slate-600" />
                      <p>No {group.label.toLowerCase()} {searchQuery || statusFilter === 'OFF' ? 'match your search' : 'yet'}.</p>
                      <button
                        onClick={() => setIsAddModalOpen(true)}
                        className="text-xs text-purple-600 dark:text-purple-400 font-bold hover:underline cursor-pointer mt-1"
                      >
                        + Create a new user
                      </button>
                    </div>
                  </td>
                </tr>
              ) : (
                filteredUsers.map((user) => (
                  <UserRow
                    key={user.id}
                    user={user}
                    canEdit={canEditUsers && editableTypes.includes(parseInt(user.type, 10))}
                    showRole={isAllTab}
                    showShift={!isCandidateTab}
                    onMessage={canMessage ? messageOne : undefined}
                    selected={selected.has(user.id)}
                    onSelect={canMessage ? toggleSelect : undefined}
                    onAgreementsChanged={loadUsersFromApi}
                    onToggleStatus={handleToggleStatus}
                    onEdit={handleOpenEdit}
                    onVerify={handleOpenVerify}
                    onOpenSalary={(u) => {
                      if (parseInt(u?.type) === 5) return; // no salary for candidates
                      setSalaryUser(u);
                      setIsSalaryModalOpen(true);
                    }}
                    onOpenLinkedAccounts={handleOpenLinkedAccounts}
                    // Recruiters, HR and Managers have no Assign button: candidates are assigned from the candidate's own row
                    onAssignStaff={isManagementType(currentUserType) ? setAssignCandidate : undefined}
                    onMoveToPlacement={placementAction}
                  />
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {messageTo && (
        <SendMessageModal people={messageTo.people} audience={messageTo.audience} startTab={messageTo.startTab || 'NEW'} onClose={() => setMessageTo(null)} />
      )}

      {/* ─── Assign pipeline candidates to a staff member ───────────── */}
      {placingUser && (
        <MoveToPlacementModal name={placingUser.name || placingUser.username} target={{ candidate_user_id: placingUser.id }}
          onClose={() => setPlacingUser(null)} onMoved={loadUsersFromApi} />
      )}
      {assignCandidate && (
        <CandidateAssignModal candidate={assignCandidate} staff={usersList} onClose={() => setAssignCandidate(null)} onSaved={loadUsersFromApi} />
      )}

      {/* ─── Create User Modal ──────────────────────────────────────── */}
      <AddUserModal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        onAddUser={handleAddUser}
        currentUserType={currentUserType}
        preferredType={isAllTab ? undefined : baseType(tabType)}
        preferredTeam={TAB_TEAM[tabType] || ''}
      />

      {/* ─── Edit User Modal ────────────────────────────────────────── */}
      <EditUserModal
        isOpen={isEditModalOpen}
        onClose={() => {
          setIsEditModalOpen(false);
          setEditingUser(null);
        }}
        user={editingUser}
        onEditUser={handleSaveEdit}
        currentUserType={currentUserType}
      />

      {/* ─── Linked Outreach & Social Accounts Modal ────────────────── */}
      <UserLinkedAccountsModal
        isOpen={isLinkedAccountsModalOpen}
        onClose={() => {
          setIsLinkedAccountsModalOpen(false);
          setLinkedAccountsUser(null);
        }}
        user={linkedAccountsUser}
        onSaveAccounts={handleSaveLinkedAccounts}
      />

      {/* ─── KYC Documents & Verification Modal ─────────────────────── */}
      <UserVerificationModal
        isOpen={isVerifyModalOpen}
        onClose={() => {
          setIsVerifyModalOpen(false);
          setVerifyingUser(null);
        }}
        user={verifyingUser}
        onSaveVerification={handleSaveVerification}
      />

      {/* ─── Salary & Punch Attendance Modal ────────────────────────── */}
      <UserSalaryModal
        isOpen={isSalaryModalOpen}
        onClose={() => {
          setIsSalaryModalOpen(false);
          setSalaryUser(null);
        }}
        user={salaryUser}
        onSalaryUpdated={loadUsersFromApi}
      />

    </div>
  );
}
