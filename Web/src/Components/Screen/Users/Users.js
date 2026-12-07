import React, { useState, useEffect, useCallback, useLayoutEffect, useRef } from 'react';
import { Users as UsersIcon, UserPlus, Search, RefreshCw, Loader2, GraduationCap, UserCheck, Briefcase, ShieldCheck, Crown, X, TrendingUp, PhoneCall } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import Backend from '../../Backend/Backend';
import AddUserModal from './AddUserModal';
import EditUserModal from './EditUserModal';
import UserVerificationModal from './UserVerificationModal';
import UserSalaryModal from './UserSalaryModal';
import UserLinkedAccountsModal from './UserLinkedAccountsModal';
import UserRow from './UserRow';
import CandidateAssignModal from './CandidateAssignModal';
import ClosePasswordButton from '../../Utils/AppCloseGuard/ClosePasswordButton';
import { ROLES, manageableTypes, roleLabel, getCurrentUserType, isManagementType, isSalesUser } from '../../Utils/roles';
import SalesCandidates from './SalesCandidates';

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
  const GROUP_ORDER = [5, SALES_TAB, 4, 6, 2, 3, 1];
  const GROUP = {
    5: { label: 'Candidates', icon: GraduationCap, tone: 'text-amber-600 dark:text-amber-400' },
    [SALES_TAB]: { label: 'Sales', icon: TrendingUp, tone: 'text-sky-600 dark:text-sky-400' },
    4: { label: 'Recruiters', icon: UserCheck, tone: 'text-emerald-600 dark:text-emerald-400' },
    6: { label: 'Calling', icon: PhoneCall, tone: 'text-teal-600 dark:text-teal-400' },
    2: { label: 'HR', icon: Briefcase, tone: 'text-purple-600 dark:text-purple-400' },
    3: { label: 'Managers', icon: ShieldCheck, tone: 'text-blue-600 dark:text-blue-400' },
    1: { label: 'Admins', icon: Crown, tone: 'text-rose-600 dark:text-rose-400' },
  };
  const kindOf = (u) => (parseInt(u.type, 10) === 4 && String(u.team || '').toUpperCase() === 'SALES' ? SALES_TAB : parseInt(u.type, 10));
  const tabTypes = GROUP_ORDER.filter((t) => visibleTypes.includes(t === SALES_TAB ? 4 : t));
  const [roleFilter, setRoleFilter] = useState(() => {
    const wanted = parseInt(initialRoleFilter, 10);
    return String(tabTypes.includes(wanted) ? wanted : (tabTypes[0] || 4));
  });
  const [statusFilter, setStatusFilter] = useState('ACTIVE'); // ALL | ACTIVE | OFF — opens on active people only
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isVerifyModalOpen, setIsVerifyModalOpen] = useState(false);
  const [isSalaryModalOpen, setIsSalaryModalOpen] = useState(false);
  const [isLinkedAccountsModalOpen, setIsLinkedAccountsModalOpen] = useState(false);

  const [editingUser, setEditingUser] = useState(null);
  const [verifyingUser, setVerifyingUser] = useState(null);
  const [salaryUser, setSalaryUser] = useState(null);
  const [linkedAccountsUser, setLinkedAccountsUser] = useState(null);
  const [assignCandidate, setAssignCandidate] = useState(null); // candidate login to assign staff to
  const [isLoading, setIsLoading] = useState(false);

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
    const nextStatus = currentStatus === 1 ? 0 : 1;
    // Optimistic UI update
    setUsersList(prev => prev.map(u => u.id === id ? { ...u, status: nextStatus } : u));
    try {
      const backend = await new Backend().init();
      const res = await backend.toggleUserStatus({ id, status: nextStatus });
      if (res && res.error === 'False') {
        toast.info(`Account status updated to ${nextStatus === 1 ? 'ACTIVE' : 'DISABLED'}`);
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

    const matchesRole = kindOf(u) === parseInt(roleFilter, 10);
    const active = parseInt(u.status) === 1;
    const matchesStatus = statusFilter === 'ALL' || (statusFilter === 'ACTIVE' ? active : !active);

    return matchesSearch && matchesRole && matchesStatus;
  });
  const countOf = (t) => managedUsers.filter((u) => kindOf(u) === t).length;
  const tabType = parseInt(roleFilter, 10);
  const isCandidateTab = tabType === 5;
  const group = GROUP[tabType] || GROUP[4];
  const activeInTab = managedUsers.filter((u) => kindOf(u) === tabType && parseInt(u.status) === 1).length;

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

  return (
    <div className="flex flex-col gap-4 animate-in fade-in duration-200">

      {/* ─── Toolbar: title, search and actions on one line, then one tab per kind of account ─── */}
      <div className="bg-white dark:bg-slate-900 rounded-lg border border-slate-200/80 dark:border-slate-800/80 shadow-xs">
        <div className="flex flex-wrap items-center gap-2 px-3 py-2">
          <div className="flex items-center gap-2 mr-1">
            <span className="w-8 h-8 rounded-lg bg-purple-600 text-white flex items-center justify-center shrink-0"><UsersIcon size={17} aria-hidden="true" /></span>
            <h1 className="text-[16px] font-bold text-slate-900 dark:text-white">Users</h1>
            <span className="px-1.5 py-0.5 rounded-full text-[11px] font-bold bg-purple-500/10 text-purple-700 dark:text-purple-300" title="All accounts you manage">{managedUsers.length}</span>
          </div>
          <div className="relative flex-1 min-w-[180px] max-w-md">
            <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input
              type="text"
              placeholder={`Search ${group.label.toLowerCase()} by name, @username, email or mobile…`}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              aria-label="Search users"
              className="w-full h-8 pl-8 pr-7 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[12px] text-slate-900 dark:text-white placeholder-slate-400 outline-none focus:ring-1 focus:ring-purple-500"
            />
            {searchQuery && (
              <button onClick={() => setSearchQuery('')} aria-label="Clear search" className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"><X size={13} /></button>
            )}
          </div>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="Filter by status"
            className="px-2 h-8 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-semibold outline-none cursor-pointer text-[12px]">
            <option value="ALL">Active and deactivated</option>
            <option value="ACTIVE">Active only</option>
            <option value="OFF">Deactivated only</option>
          </select>
          <div className="flex items-center gap-1.5 ml-auto">
            <ClosePasswordButton />
            <button onClick={loadUsersFromApi} disabled={isLoading} title="Refresh" aria-label="Refresh"
              className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center cursor-pointer">
              <RefreshCw size={14} className={isLoading ? 'animate-spin text-purple-600' : ''} />
            </button>
            {canCreateUsers && (
              <button onClick={() => setIsAddModalOpen(true)}
                className="h-8 px-3 rounded-lg bg-purple-600 hover:bg-purple-700 text-white font-bold text-[12px] flex items-center gap-1 cursor-pointer">
                <UserPlus size={15} /> New user
              </button>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1 px-2 border-t border-slate-100 dark:border-slate-800 overflow-x-auto no-scrollbar" role="tablist" aria-label="Kind of account">
          {tabTypes.map((t) => {
            const g = GROUP[t];
            const Icon = g.icon;
            const on = tabType === t;
            return (
              <button key={t} type="button" role="tab" aria-selected={on} onClick={() => setRoleFilter(String(t))}
                className={`relative h-10 px-3 inline-flex items-center gap-1.5 text-[13px] font-bold whitespace-nowrap cursor-pointer ${on ? 'text-slate-900 dark:text-white' : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'}`}>
                <Icon size={15} className={on ? g.tone : ''} aria-hidden="true" />
                {g.label}
                <span className={`text-[11px] px-1.5 rounded-full ${on ? 'bg-purple-600 text-white' : 'bg-slate-100 dark:bg-slate-800'}`}>{countOf(t)}</span>
                {on && <span className="absolute left-2 right-2 -bottom-px h-0.5 rounded bg-purple-600" aria-hidden="true" />}
              </button>
            );
          })}
          <span className="ml-auto pr-2 text-[12px] text-slate-500 whitespace-nowrap">{activeInTab} active · {countOf(tabType) - activeInTab} deactivated</span>
        </div>
      </div>

      {/* ─── Users Table (Live Database Data) ───────────────────────── */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
        <div ref={tableBox} className="overflow-x-auto md:overflow-y-auto overscroll-contain" style={boxH ? { maxHeight: boxH } : undefined}>
          <table className="mobile-cards w-full text-left text-xs">
            <thead className="md:sticky md:top-0 md:z-10 bg-slate-50 dark:bg-slate-800">
              <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 text-slate-400 uppercase font-semibold text-[10px]">
                <th className="py-2 px-3">{isCandidateTab ? 'Candidate' : 'Name'}</th>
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
                  <td colSpan={isCandidateTab ? 6 : 7} className="py-12 text-center text-slate-400 font-medium">
                    <div className="flex flex-col items-center justify-center gap-2">
                      <Loader2 size={24} className="animate-spin text-purple-600" />
                      <span>Loading user records from database...</span>
                    </div>
                  </td>
                </tr>
              ) : filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={isCandidateTab ? 6 : 7} className="py-12 text-center text-slate-400 font-medium">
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
                    showRole={false}
                    showShift={!isCandidateTab}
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
                  />
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ─── Assign pipeline candidates to a staff member ───────────── */}
      {assignCandidate && (
        <CandidateAssignModal candidate={assignCandidate} staff={usersList} onClose={() => setAssignCandidate(null)} onSaved={loadUsersFromApi} />
      )}

      {/* ─── Create User Modal ──────────────────────────────────────── */}
      <AddUserModal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        onAddUser={handleAddUser}
        currentUserType={currentUserType}
        preferredType={tabType === SALES_TAB ? 4 : tabType}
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
