import React, { useState, useEffect, useCallback } from 'react';
import { Users as UsersIcon, UserPlus, Search, RefreshCw, Loader2 } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import Backend from '../../Backend/Backend';
import AddUserModal from './AddUserModal';
import EditUserModal from './EditUserModal';
import UserVerificationModal from './UserVerificationModal';
import UserSalaryModal from './UserSalaryModal';
import UserLinkedAccountsModal from './UserLinkedAccountsModal';
import UserStatsCards from './UserStatsCards';
import UserRow from './UserRow';
import AssignCandidatesModal from './AssignCandidatesModal';
import CandidateAssignModal from './CandidateAssignModal';
import { ROLES, manageableTypes, roleLabel, getCurrentUserType, isManagementType } from '../../Utils/roles';

export default function Users({ initialRoleFilter }) {
  const toast = useToast();

  const currentUserType = getCurrentUserType();
  // Admin → HR/Manager/User, HR → Manager/User, Manager → User (see Utils/roles.js)
  const visibleTypes = manageableTypes(currentUserType);
  const canEditUsers = visibleTypes.length > 0;
  const canCreateUsers = visibleTypes.length > 0;

  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState(initialRoleFilter || 'ALL');
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isVerifyModalOpen, setIsVerifyModalOpen] = useState(false);
  const [isSalaryModalOpen, setIsSalaryModalOpen] = useState(false);
  const [isLinkedAccountsModalOpen, setIsLinkedAccountsModalOpen] = useState(false);

  const [editingUser, setEditingUser] = useState(null);
  const [verifyingUser, setVerifyingUser] = useState(null);
  const [salaryUser, setSalaryUser] = useState(null);
  const [linkedAccountsUser, setLinkedAccountsUser] = useState(null);
  const [assignUser, setAssignUser] = useState(null); // staff member to assign pipeline candidates to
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

    let matchesRole = true;
    if (roleFilter !== 'ALL') {
      matchesRole = parseInt(u.type) === parseInt(roleFilter);
    }

    return matchesSearch && matchesRole;
  });

  return (
    <div className="flex flex-col gap-4 animate-in fade-in duration-200">

      {/* ─── Header & Summary ───────────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-purple-600 text-white flex items-center justify-center shadow-md">
            <UsersIcon size={20} />
          </div>
          <div>
            <h1 className="text-lg font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <span>Users Directory</span>
              <span className="text-xs px-2 py-0.5 rounded-full bg-purple-50 dark:bg-purple-950/60 text-purple-600 dark:text-purple-300 font-bold border border-purple-200 dark:border-purple-800">
                {managedUsers.length} Users
              </span>
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {`Manage office accounts: ${visibleTypes.map(roleLabel).join(', ')}.`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={loadUsersFromApi}
            disabled={isLoading}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer text-xs font-semibold"
            title="Reload from Server"
          >
            <RefreshCw size={14} className={isLoading ? 'animate-spin text-purple-600' : ''} />
            <span>{isLoading ? 'Loading...' : 'Refresh'}</span>
          </button>

          {canCreateUsers && (
            <button
              onClick={() => setIsAddModalOpen(true)}
              className="flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs shadow-md transition-all cursor-pointer"
            >
              <UserPlus size={15} />
              <span>Create New User</span>
            </button>
          )}
        </div>
      </div>

      {/* ─── User Metric Cards (Calculated from Live Server Data) ───── */}
      <UserStatsCards usersList={usersList} />

      {/* ─── Search & Role Filters ──────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 bg-white dark:bg-slate-900 p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs">
        <div className="relative flex-1">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Search database users by name, username (@ID), email, or mobile..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-900 dark:text-white focus:outline-hidden focus:ring-1 focus:ring-purple-500"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {[
            { id: 'ALL', label: 'All Users' },
            ...visibleTypes.map((t) => ({ id: String(t), label: ROLES[t].label }))
          ].map((role) => (
            <button
              key={role.id}
              onClick={() => setRoleFilter(role.id)}
              className={`px-2.5 py-1 rounded-lg text-[10px] font-bold transition-all shrink-0 cursor-pointer ${roleFilter === role.id
                ? 'bg-purple-600 text-white shadow-xs'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
            >
              {role.label}
            </button>
          ))}
        </div>
      </div>

      {/* ─── Users Table (Live Database Data) ───────────────────────── */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="mobile-cards w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 text-slate-400 uppercase font-semibold text-[10px]">
                <th className="py-2.5 px-3">User & ID</th>
                <th className="py-2.5 px-3">Role Type</th>
                <th className="py-2.5 px-3">Contact Details</th>
                <th className="py-2.5 px-3">Department</th>
                <th className="py-2.5 px-3">Shift</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3">Direct Contact</th>
                <th className="py-2.5 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 font-medium text-[11px]">
              {isLoading && usersList.length === 0 ? (
                <tr>
                  <td colSpan="8" className="py-12 text-center text-slate-400 font-medium">
                    <div className="flex flex-col items-center justify-center gap-2">
                      <Loader2 size={24} className="animate-spin text-purple-600" />
                      <span>Loading user records from database...</span>
                    </div>
                  </td>
                </tr>
              ) : filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan="8" className="py-12 text-center text-slate-400 font-medium">
                    <div className="flex flex-col items-center justify-center gap-1.5">
                      <UsersIcon size={24} className="text-slate-300 dark:text-slate-600" />
                      <p>No user records found in database matching your filter.</p>
                      <button
                        onClick={() => setIsAddModalOpen(true)}
                        className="text-xs text-purple-600 dark:text-purple-400 font-bold hover:underline cursor-pointer mt-1"
                      >
                        + Create the first user now
                      </button>
                    </div>
                  </td>
                </tr>
              ) : (
                filteredUsers.map((user) => (
                  <UserRow
                    key={user.id}
                    user={user}
                    canEdit={canEditUsers}
                    onToggleStatus={handleToggleStatus}
                    onEdit={handleOpenEdit}
                    onVerify={handleOpenVerify}
                    onOpenSalary={(u) => {
                      setSalaryUser(u);
                      setIsSalaryModalOpen(true);
                    }}
                    onOpenLinkedAccounts={handleOpenLinkedAccounts}
                    onAssignCandidates={isManagementType(currentUserType) ? setAssignUser : undefined}
                    onAssignStaff={isManagementType(currentUserType) ? setAssignCandidate : undefined}
                  />
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ─── Assign pipeline candidates to a staff member ───────────── */}
      {assignUser && <AssignCandidatesModal user={assignUser} onClose={() => setAssignUser(null)} onSaved={loadUsersFromApi} />}
      {assignCandidate && (
        <CandidateAssignModal candidate={assignCandidate} staff={usersList} onClose={() => setAssignCandidate(null)} onSaved={loadUsersFromApi} />
      )}

      {/* ─── Create User Modal ──────────────────────────────────────── */}
      <AddUserModal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        onAddUser={handleAddUser}
        currentUserType={currentUserType}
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
