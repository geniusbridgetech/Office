import { companyYmd } from '../../Utils/companyTime';
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  UserCheck,
  Calendar,
  Clock,
  Search,
  Filter,
  RefreshCw,
  Plus,
  UploadCloud,
  Download,
  Users,
  ChevronLeft,
  ChevronRight,
  Layers,
  FileSpreadsheet,
  AlertTriangle,
  UserX,
  FileText,
  Loader2,
  CalendarDays,
  ListFilter,
  Sparkles,
  TableProperties
} from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import Backend from '../../Backend/Backend';
import AttendanceStatsCards from './AttendanceStatsCards';
import MarkAttendanceModal from './MarkAttendanceModal';
import QuickPunchWidget from './QuickPunchWidget';
import EarlyEndRequests from './EarlyEndRequests';
import { PhonePermissionGate, needsPhoneCheckin } from './CheckinCamera';
import { getCurrentUserType as gateUserType } from '../../Utils/roles';
// Phone app staff: Attendance only once camera and location are allowed
const gate = (page) => (needsPhoneCheckin(gateUserType()) ? <PhonePermissionGate>{page}</PhonePermissionGate> : page);
import BiometricImportModal from './BiometricImportModal';
import GoogleSheetImportModal from './GoogleSheetImportModal';
import InOutSheetTable from './InOutSheetTable';
import { api } from '../Office/officeCommon';
import AttendanceRow from './AttendanceRow';

export default function Attendance() {
  const toast = useToast();

  // Current Logged-in User Info & Role
  const currentUserType = parseInt(localStorage.getItem('userType') || localStorage.getItem('user_type') || '4', 10);
  const currentUserId = localStorage.getItem('id');
  const currentUsername = localStorage.getItem('username');
  // HR works like a recruiter here: only their own attendance, punch in / out, no editing
  const isStaffUser = currentUserType === 4 || currentUserType === 2;
  // Managers see themselves and the recruiters, and edit the recruiters' attendance only (imports are for Admin)
  const isManagerUser = currentUserType === 3;

  // Primary State
  const [usersList, setUsersList] = useState([]);
  const [attendanceRecords, setAttendanceRecords] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  // Mouse activity: can this person see it on the sheet, and (for Admin) is it shared with Managers & HR?
  const [activityAccess, setActivityAccess] = useState({ can_see: false, i_am_admin: false, show_activity: false });
  useEffect(() => {
    let alive = true;
    api('getActivityAccess').then((r) => { if (alive && r?.error === 'False') setActivityAccess(r.data); }).catch(() => { });
    return () => { alive = false; };
  }, []);
  const toggleActivityToManagers = useCallback(async (next) => {
    setActivityAccess((a) => ({ ...a, show_activity: next })); // optimistic
    const r = await api('saveRemoteSettings', { show_activity: next }).catch(() => null);
    if (r?.error === 'False') setActivityAccess((a) => ({ ...a, show_activity: !!r.data.show_activity }));
    else setActivityAccess((a) => ({ ...a, show_activity: !next })); // undo on failure
  }, []);

  // View Mode: 'sheet' (Google Sheet View) | 'daily' | 'monthly' | 'history'
  const [viewMode, setViewMode] = useState('sheet');

  // Filters
  const [selectedDate, setSelectedDate] = useState(companyYmd());
  const [selectedMonth, setSelectedMonth] = useState(new Date().getMonth() + 1);
  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear());
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [departmentFilter, setDepartmentFilter] = useState('ALL');
  const [selectedUserId, setSelectedUserId] = useState('ALL');

  // Modals
  const [isMarkModalOpen, setIsMarkModalOpen] = useState(false);
  const [isBiometricModalOpen, setIsBiometricModalOpen] = useState(false);
  const [isSheetImportModalOpen, setIsSheetImportModalOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState(null);
  const [punchRefreshKey, setPunchRefreshKey] = useState(0);

  // 1. Load Users from Server (Type 4 users only see their own profile)
  const loadUsers = useCallback(async () => {
    try {
      const backend = await new Backend().init();
      const res = await backend.getUsers();
      if (res && res.error === 'False' && Array.isArray(res.data)) {
        if (isStaffUser) {
          const selfList = res.data.filter(u => String(u.id) === String(currentUserId) || (currentUsername && u.username === currentUsername));
          if (selfList.length > 0) {
            setUsersList(selfList);
          } else {
            setUsersList([{
              id: currentUserId,
              name: localStorage.getItem('name') || currentUsername || 'My Profile',
              username: currentUsername || 'staff',
              department: 'Staff'
            }]);
          }
        } else if (isManagerUser) {
          const me = { id: currentUserId, name: localStorage.getItem('name') || currentUsername || 'Me', username: currentUsername || '', department: 'Management', type: 3 };
          setUsersList([me, ...res.data.filter((u) => Number(u.type) === 4)]);
        } else {
          setUsersList(res.data);
        }
      } else if (isStaffUser) {
        setUsersList([{
          id: currentUserId,
          name: localStorage.getItem('name') || currentUsername || 'My Profile',
          username: currentUsername || 'staff',
          department: 'Staff'
        }]);
      }
    } catch (err) {
      console.error('Error loading users for attendance:', err);
      if (isStaffUser) {
        setUsersList([{
          id: currentUserId,
          name: localStorage.getItem('name') || currentUsername || 'My Profile',
          username: currentUsername || 'staff',
          department: 'Staff'
        }]);
      }
    }
  }, [isStaffUser, currentUserId, currentUsername]);

  // 2. Load Attendance Records from Server based on active view and filters
  const loadAttendance = useCallback(async () => {
    setIsLoading(true);
    try {
      const backend = await new Backend().init();
      const payload = {
        user_id: isStaffUser ? currentUserId : (selectedUserId !== 'ALL' ? selectedUserId : undefined),
        status: statusFilter !== 'ALL' ? statusFilter : undefined,
        search: searchQuery.trim() || undefined
      };

      if (viewMode === 'daily') {
        payload.date = selectedDate;
      } else {
        payload.month = selectedMonth;
        payload.year = selectedYear;
      }

      const res = await backend.getUserAttendance(payload);
      if (res && res.error === 'False' && Array.isArray(res.data)) {
        if (isStaffUser) {
          setAttendanceRecords(res.data.filter(a => String(a.user_id) === String(currentUserId) || (currentUsername && a.username === currentUsername)));
        } else {
          setAttendanceRecords(res.data);
        }
      } else {
        setAttendanceRecords([]);
      }
    } catch (err) {
      console.error('Error fetching attendance:', err);
      toast.error('Failed to load attendance records from server');
    } finally {
      setIsLoading(false);
    }
  }, [viewMode, selectedDate, selectedMonth, selectedYear, selectedUserId, statusFilter, searchQuery, isStaffUser, currentUserId, currentUsername]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  useEffect(() => {
    loadAttendance();
  }, [loadAttendance]);

  // Extract unique departments from users list
  const departments = useMemo(() => {
    const set = new Set();
    usersList.forEach(u => {
      if (u.department) set.add(u.department);
    });
    return Array.from(set);
  }, [usersList]);

  // Build a complete merged dataset for Daily View (Users + their attendance record for the day)
  const dailyMergedData = useMemo(() => {
    return usersList
      .filter(user => {
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase();
          const matchName = user.name?.toLowerCase().includes(q);
          const matchUser = user.username?.toLowerCase().includes(q);
          const matchDept = user.department?.toLowerCase().includes(q);
          if (!matchName && !matchUser && !matchDept) return false;
        }
        if (departmentFilter !== 'ALL' && user.department !== departmentFilter) {
          return false;
        }
        return true;
      })
      .map(user => {
        const att = attendanceRecords.find(a => String(a.user_id) === String(user.id));
        return {
          id: att?.id || `virtual-${user.id}`,
          user_id: user.id,
          name: user.name,
          username: user.username,
          email: user.email,
          department: user.department || 'General',
          attendance_date: selectedDate,
          punch_in: att?.punch_in || '--:--',
          break1_out: att?.break1_out || '',
          break1_in: att?.break1_in || '',
          break1_mins: att?.break1_mins || 0,
          break2_out: att?.break2_out || '',
          break2_in: att?.break2_in || '',
          break2_mins: att?.break2_mins || 0,
          break3_out: att?.break3_out || '',
          break3_in: att?.break3_in || '',
          break3_mins: att?.break3_mins || 0,
          punch_out: att?.punch_out || '--:--',
          total_break_mins: att?.total_break_mins || 0,
          shift_hours_mins: att?.shift_hours_mins || 465,
          total_work_mins: att?.total_work_mins || 540,
          actual_work_mins: att?.actual_work_mins || 0,
          due_mins: att?.due_mins || 0,
          total_hours: att?.total_hours || '00:00',
          status: att?.status || 'Absent',
          source: att?.source || 'SYSTEM_DEFAULT',
          device_id: att?.device_id || 'NOT_PUNCHED',
          notes: att?.notes || '',
          hasRecorded: !!att
        };
      })
      .filter(item => {
        if (statusFilter !== 'ALL' && item.status !== statusFilter) {
          return false;
        }
        return true;
      });
  }, [usersList, attendanceRecords, selectedDate, searchQuery, departmentFilter, statusFilter]);

  // Compute Overview Statistics
  const computedStats = useMemo(() => {
    const dataset = viewMode === 'daily' ? dailyMergedData : attendanceRecords;
    const totalEmployees = usersList.length;
    let presentCount = 0;
    let lateCount = 0;
    let halfDayCount = 0;
    let absentCount = 0;
    let onLeaveCount = 0;
    let holidayCount = 0;
    let totalMinutes = 0;

    dataset.forEach(item => {
      if (item.status === 'Present') presentCount++;
      else if (item.status === 'Late') lateCount++;
      else if (item.status === 'Half Day') halfDayCount++;
      else if (item.status === 'On Leave') onLeaveCount++;
      else if (item.status === 'Holiday') holidayCount++;
      else absentCount++;

      const actualMins = parseFloat(item.actual_work_mins);
      if (!isNaN(actualMins) && actualMins > 0) {
        totalMinutes += actualMins;
      } else if (item.total_hours && item.total_hours !== '00:00') {
        try {
          const [h, m] = item.total_hours.split(':').map(Number);
          if (!isNaN(h) && !isNaN(m)) {
            totalMinutes += h * 60 + m;
          }
        } catch (e) { }
      }
    });

    const activeWorkforce = totalEmployees > 0 ? totalEmployees : 1;
    const attendanceRate = Math.round(((presentCount + lateCount + halfDayCount * 0.5) / activeWorkforce) * 100);

    const loggedHrs = Math.floor(totalMinutes / 60);
    const loggedMins = Math.round(totalMinutes % 60);
    const totalLoggedHours = `${String(loggedHrs).padStart(2, '0')}:${String(loggedMins).padStart(2, '0')}`;

    return {
      totalEmployees,
      presentCount,
      lateCount,
      halfDayCount,
      absentCount,
      onLeaveCount,
      holidayCount,
      attendanceRate,
      totalLoggedHours
    };
  }, [usersList, dailyMergedData, attendanceRecords, viewMode]);

  // Days in selected Month for Monthly Matrix
  const daysInMonthArray = useMemo(() => {
    const daysCount = new Date(selectedYear, selectedMonth, 0).getDate();
    return Array.from({ length: daysCount }, (_, i) => {
      const dayNum = i + 1;
      const dateStr = `${selectedYear}-${String(selectedMonth).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
      const d = new Date(selectedYear, selectedMonth - 1, dayNum);
      const isWeekend = d.getDay() === 0 || d.getDay() === 6;
      return { dayNum, dateStr, dayName: d.toLocaleDateString('en-US', { weekday: 'narrow' }), isWeekend };
    });
  }, [selectedYear, selectedMonth]);

  // Monthly Matrix Map: userId -> { dateStr -> record }
  const monthlyMatrixMap = useMemo(() => {
    const map = {};
    attendanceRecords.forEach(rec => {
      const uid = String(rec.user_id);
      if (!map[uid]) map[uid] = {};
      map[uid][rec.attendance_date] = rec;
    });
    return map;
  }, [attendanceRecords]);

  // Quick Open Edit Modal
  // A Manager's own day is recorded with Start my day / End day, not edited by hand
  const managerOwn = (uid) => isManagerUser && String(uid) === String(currentUserId);
  const handleOpenEdit = (record) => {
    if (managerOwn(record?.user_id)) { toast.info('Your own day is recorded with Start my day and End day. Ask an Admin to correct it.'); return; }
    setEditingRecord(record);
    setIsMarkModalOpen(true);
  };

  // Quick Open Add / Punch Modal
  const handleOpenAdd = () => {
    const todayStr = companyYmd();
    let targetUid = isStaffUser ? currentUserId : (selectedUserId !== 'ALL' ? selectedUserId : null);
    if (managerOwn(targetUid)) targetUid = null;
    
    if (targetUid) {
      const existing = attendanceRecords.find(r => 
        String(r.user_id) === String(targetUid) && 
        (r.attendance_date === (isStaffUser ? todayStr : selectedDate) || r.attendance_date === todayStr)
      );
      if (existing) {
        setEditingRecord(existing);
        setIsMarkModalOpen(true);
        return;
      }
    }
    setEditingRecord(null);
    setIsMarkModalOpen(true);
  };

  // Delete Attendance Record
  const handleDeleteRecord = async (record) => {
    if (managerOwn(record?.user_id)) { toast.info('Ask an Admin to change your own attendance.'); return; }
    if (!window.confirm(`Are you sure you want to delete attendance record for ${record.name} on ${record.attendance_date}?`)) {
      return;
    }
    try {
      const backend = await new Backend().init();
      const res = await backend.deleteAttendanceRecord({ id: record.id });
      if (res && res.error === 'False') {
        toast.success('Attendance record deleted');
        loadAttendance();
      } else {
        toast.error(res?.message || 'Failed to delete record');
      }
    } catch (e) {
      toast.error('Server communication error');
    }
  };

  // Auto-Fix All Formula Errors / Re-calculate all records via Server API
  const handleFixAllCalculations = async () => {
    setIsLoading(true);
    try {
      const backend = await new Backend().init();
      const payload = {
        month: viewMode !== 'daily' ? selectedMonth : undefined,
        year: viewMode !== 'daily' ? selectedYear : undefined,
        date: viewMode === 'daily' ? selectedDate : undefined,
        user_id: selectedUserId !== 'ALL' ? selectedUserId : undefined
      };
      const res = await backend.recalculateAttendance(payload);
      if (res && res.error === 'False') {
        toast.success(res.message || 'All attendance formula calculations and due times updated successfully!');
        loadAttendance();
      } else {
        toast.error(res?.message || 'Failed to update calculations');
      }
    } catch (e) {
      toast.error('Failed to recalculate attendance metrics');
    } finally {
      setIsLoading(false);
    }
  };

  // Export Table to CSV
  const handleExportCSV = () => {
    const dataset = viewMode === 'daily' ? dailyMergedData : attendanceRecords;
    const headers = [
      'Date',
      'Employee Name',
      'Username',
      'Log In',
      '1st Break Out',
      '1st Break In',
      '1st Break (mins)',
      '2nd Break Out',
      '2nd Break In',
      '2nd Break (mins)',
      '3rd Break Out',
      '3rd Break In',
      '3rd Break (mins)',
      'Log Out',
      'Total Break (mins)',
      'Working Hours Target (mins)',
      'Total Work Time Gross (mins)',
      'Net Remaining Time (mins)',
      'Due Time (mins)',
      'Status',
      'Notes'
    ];

    const rows = dataset.map(r => [
      `"${r.attendance_date}"`,
      `"${r.name || ''}"`,
      `"${r.username || ''}"`,
      `"${r.punch_in || ''}"`,
      `"${r.break1_out || ''}"`,
      `"${r.break1_in || ''}"`,
      `"${r.break1_mins || 0}"`,
      `"${r.break2_out || ''}"`,
      `"${r.break2_in || ''}"`,
      `"${r.break2_mins || 0}"`,
      `"${r.break3_out || ''}"`,
      `"${r.break3_in || ''}"`,
      `"${r.break3_mins || 0}"`,
      `"${r.punch_out || ''}"`,
      `"${r.total_break_mins || 0}"`,
      `"${r.shift_hours_mins || 465}"`,
      `"${r.total_work_mins || 540}"`,
      `"${r.actual_work_mins || 0}"`,
      `"${r.due_mins || 0}"`,
      `"${r.status || 'Present'}"`,
      `"${r.notes || ''}"`
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map(e => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `InOut_Attendance_${selectedMonth}_${selectedYear}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast.success('In-Out Attendance CSV exported successfully!');
  };

  // Month navigation helpers
  const handlePrevMonth = () => {
    if (selectedMonth === 1) {
      setSelectedMonth(12);
      setSelectedYear(prev => prev - 1);
    } else {
      setSelectedMonth(prev => prev - 1);
    }
  };

  const handleNextMonth = () => {
    if (selectedMonth === 12) {
      setSelectedMonth(1);
      setSelectedYear(prev => prev + 1);
    } else {
      setSelectedMonth(prev => prev + 1);
    }
  };

  return gate(
    <div className="space-y-4">

      {/* ─── Top Header Section ──────────────────────────────────────── */}
      {/* phones: no title here (the top bar already says Attendance); staff have nothing else in it, so it is hidden */}
      {/* staff: the purple My day card below is the header (it has the refresh button) */}
      {!isStaffUser && <div className={`hidden sm:flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 px-3 py-2.5 sm:p-5 rounded-xl sm:rounded-2xl border border-slate-200/80 dark:border-slate-800/80 shadow-xs`}>
        <div className="hidden sm:flex items-center gap-3">
          <div className="hidden sm:block p-2.5 rounded-xl bg-purple-600 text-white shadow-md shrink-0">
            <UserCheck size={24} />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-lg sm:text-xl font-semibold text-slate-900 dark:text-white tracking-tight">
                {isStaffUser ? 'My Attendance' : 'Attendance'}
              </h1>
            </div>
            <p className="hidden sm:block text-xs text-slate-400 mt-0.5">
              {isStaffUser
                ? 'Record your start, breaks and end of day, and see your monthly record.'
                : 'Team start and end times, breaks and monthly reports.'}
            </p>
          </div>
        </div>

        {/* Action Buttons Toolbar */}
        <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
          {!isStaffUser && (
            <button
              onClick={handleOpenAdd}
              className="flex items-center gap-1.5 h-8 px-3 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold shadow-xs hover:scale-[1.02] active:scale-[0.98] transition-all duration-150 cursor-pointer shrink-0"
            >
              <Plus size={13} strokeWidth={2.5} />
              <span>Add / edit attendance</span>
            </button>
          )}


          {!isStaffUser && (
            <>
              {!isManagerUser && <button
                onClick={() => setIsSheetImportModalOpen(true)}
                className="flex items-center gap-1.5 h-8 px-3 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25 text-xs font-bold hover:scale-[1.02] active:scale-[0.98] transition-all duration-150 cursor-pointer shrink-0"
              >
                <FileSpreadsheet size={13} />
                <span>Import Sheet</span>
              </button>}

              {!isManagerUser && <button
                onClick={() => setIsBiometricModalOpen(true)}
                className="flex items-center gap-1.5 h-8 px-3 rounded-xl bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 border border-indigo-500/25 text-xs font-bold hover:scale-[1.02] active:scale-[0.98] transition-all duration-150 cursor-pointer shrink-0"
              >
                <UploadCloud size={13} />
                <span>Biometric</span>
              </button>}

              <button
                onClick={handleFixAllCalculations}
                disabled={isLoading || attendanceRecords.length === 0}
                className="flex items-center gap-1.5 h-8 px-2.5 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/25 text-xs font-bold hover:scale-[1.02] active:scale-[0.98] transition-all duration-150 cursor-pointer disabled:opacity-40 disabled:hover:scale-100 shrink-0"
                title="Recalculate break durations and due times for the period shown"
              >
                <Sparkles size={12} />
                <span>Recalculate</span>
              </button>

              <button
                onClick={handleExportCSV}
                className="flex items-center gap-1.5 h-8 px-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 border border-slate-200/80 dark:border-slate-700/80 text-xs font-bold hover:scale-[1.02] active:scale-[0.98] transition-all duration-150 cursor-pointer shrink-0"
                title="Export CSV"
              >
                <Download size={12} />
                <span>Export</span>
              </button>
            </>
          )}

          <button
            onClick={() => {
              loadUsers();
              loadAttendance();
              toast.info('Attendance data refreshed from database');
            }}
            disabled={isLoading}
            className="flex items-center justify-center h-8 w-8 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-slate-700/80 hover:scale-[1.02] active:scale-[0.98] transition-all duration-150 cursor-pointer disabled:opacity-40 disabled:hover:scale-100 shrink-0"
            title="Refresh from Server"
          >
            <RefreshCw size={13} className={isLoading ? 'animate-spin text-purple-500' : ''} />
          </button>
        </div>
      </div>}

      {/* ─── Admins and Managers: requests to end the day early ─── */}
      {(currentUserType === 1 || currentUserType === 3) && <EarlyEndRequests onDecided={() => loadAttendance()} />}

      {/* ─── 1-Click Live Progressive Quick Punch Widget (not for Admin: Admin does not punch in) ─── */}
      {currentUserType !== 1 && <QuickPunchWidget
        onOpenFullModal={isStaffUser ? undefined : handleOpenAdd} /* staff can't type their own times (the server refuses); they punch */
        onPunchSuccess={() => loadAttendance()}
        refreshKey={punchRefreshKey}
        mobileHero
        onRefresh={() => { loadUsers(); loadAttendance(); toast.info('Attendance refreshed'); }}
      />}

      {/* ─── Phones: the team tools as one tidy row of tiles under the My day card (the wide toolbar above is for larger screens) ─── */}
      {!isStaffUser && (() => {
        const tools = [
          { label: 'Add / edit', icon: Plus, tone: 'bg-brand-800 text-white', onClick: handleOpenAdd },
          ...(!isManagerUser ? [
            { label: 'Import sheet', icon: FileSpreadsheet, tone: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300', onClick: () => setIsSheetImportModalOpen(true) },
            { label: 'Biometric', icon: UploadCloud, tone: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300', onClick: () => setIsBiometricModalOpen(true) },
          ] : []),
          { label: 'Recalculate', icon: Sparkles, tone: 'bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300', onClick: handleFixAllCalculations, disabled: isLoading || attendanceRecords.length === 0 },
          { label: 'Export', icon: Download, tone: 'bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-200', onClick: handleExportCSV },
          { label: 'Refresh', icon: RefreshCw, spin: isLoading, tone: 'bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-200', onClick: () => { loadUsers(); loadAttendance(); toast.info('Attendance refreshed'); }, disabled: isLoading },
        ];
        return (
          <section className="sm:hidden" aria-label="Team attendance tools">
            <h2 className="px-1 mb-2 text-[16px] font-black text-slate-900 dark:text-white">Team tools</h2>
            <div className={`grid ${tools.length > 4 ? 'grid-cols-3' : 'grid-cols-4'} gap-2`}>
              {tools.map((t) => (
                <button key={t.label} type="button" onClick={t.onClick} disabled={t.disabled}
                  className="flex flex-col items-center gap-1.5 py-3 px-1 rounded-2xl border border-slate-200/80 dark:border-slate-700/70 bg-white dark:bg-[#1e1c26] shadow-[0_1px_2px_rgba(0,0,0,0.04)] active:bg-slate-50 dark:active:bg-white/5 cursor-pointer disabled:opacity-40">
                  <span className={`w-11 h-11 rounded-xl flex items-center justify-center ${t.tone}`}><t.icon size={20} className={t.spin ? 'animate-spin' : ''} aria-hidden="true" /></span>
                  <span className="text-[12.5px] font-bold text-slate-800 dark:text-slate-200 whitespace-nowrap">{t.label}</span>
                </button>
              ))}
            </div>
          </section>
        );
      })()}

      {/* ─── Overview Stats Cards ───────────────────────────────────── */}
      <AttendanceStatsCards
        stats={computedStats}
        selectedDate={selectedDate}
        viewMode={viewMode}
        personal={isStaffUser}
        mobileGrid
      />

      {/* ─── View Mode Switcher & Filter Bar ────────────────────────── */}
      <div className="bg-white dark:bg-[#1e1c26] p-3 sm:p-4 rounded-2xl border border-slate-200/80 dark:border-slate-700/70 shadow-[0_1px_2px_rgba(0,0,0,0.04)] space-y-3">

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          {/* View Modes Tabs */}
          <div className="flex sm:flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shrink-0">
            <button
              onClick={() => setViewMode('sheet')}
              className={`flex flex-1 sm:flex-none items-center justify-center gap-1.5 px-1.5 sm:px-3 py-2 sm:py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${viewMode === 'sheet'
                ? 'bg-brand-800 text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
            >
              <TableProperties size={13} className="hidden sm:block" />
              <span>{isStaffUser ? 'My month' : 'Month sheet'}</span>
            </button>

            {!isStaffUser && <button
              onClick={() => setViewMode('daily')}
              className={`flex flex-1 sm:flex-none items-center justify-center gap-1.5 px-1.5 sm:px-3 py-2 sm:py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${viewMode === 'daily'
                ? 'bg-brand-800 text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
            >
              <CalendarDays size={13} className="hidden sm:block" />
              <span>One day</span>
            </button>}

            <button
              onClick={() => setViewMode('monthly')}
              className={`flex flex-1 sm:flex-none items-center justify-center gap-1.5 px-1.5 sm:px-3 py-2 sm:py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${viewMode === 'monthly'
                ? 'bg-brand-800 text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
            >
              <Layers size={13} className="hidden sm:block" />
              <span>Calendar</span>
            </button>

            <button
              onClick={() => setViewMode('history')}
              className={`flex flex-1 sm:flex-none items-center justify-center gap-1.5 px-1.5 sm:px-3 py-2 sm:py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${viewMode === 'history'
                ? 'bg-brand-800 text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
            >
              <FileSpreadsheet size={13} className="hidden sm:block" />
              <span>All records</span>
            </button>
          </div>

          {/* Date / Month Controls */}
          <div className="flex items-center gap-2">
            {viewMode === 'daily' ? (
              <div className="flex items-center gap-2 bg-slate-50 dark:bg-slate-800 px-3 h-9 rounded-xl border border-slate-200 dark:border-slate-700">
                <Calendar size={14} className="text-purple-500 shrink-0" />
                <span className="text-xs font-bold text-slate-500">Date:</span>
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className="bg-transparent text-xs font-bold text-slate-900 dark:text-white outline-none cursor-pointer"
                />
              </div>
            ) : (
              <div className="flex flex-1 sm:flex-none items-center justify-between gap-1 bg-slate-50 dark:bg-slate-800 px-1.5 h-11 sm:h-9 rounded-xl border border-slate-200 dark:border-slate-700">
                <button
                  onClick={handlePrevMonth}
                  className="p-2 sm:p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                  title="Previous Month"
                >
                  <ChevronLeft size={14} />
                </button>
                <span className="text-sm sm:text-xs font-semibold text-slate-800 dark:text-slate-200 px-2 sm:font-mono">
                  {new Date(selectedYear, selectedMonth - 1, 1).toLocaleString('default', { month: 'long' })} {selectedYear}
                </span>
                <button
                  onClick={handleNextMonth}
                  className="p-2 sm:p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                  title="Next Month"
                >
                  <ChevronRight size={14} />
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Filter Controls Row */}
        <div className={`grid grid-cols-2 ${isStaffUser ? 'sm:grid-cols-2' : 'sm:grid-cols-2 lg:grid-cols-4'} gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800`}>
          {/* Search Box */}
          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder={window.innerWidth < 640 ? "Search" : isStaffUser ? "Search date, notes, status..." : "Search employee, username, dept..."}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full h-9 pl-8 pr-3 text-xs rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-purple-500 transition-all"
            />
          </div>

          {/* Status Filter */}
          <div className="relative">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-full h-9 px-3 text-xs font-semibold rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-purple-500 cursor-pointer transition-all"
            >
              <option value="ALL">Any status</option>
              <option value="Present">Present</option>
              <option value="Late">Late</option>
              <option value="Half Day">Half Day</option>
              <option value="On Leave">On Leave</option>
              <option value="Absent">Absent</option>
              <option value="Holiday">Holiday</option>
            </select>
          </div>

          {!isStaffUser && (
            <>
              {/* Department Filter */}
              <div className="relative">
                <select
                  value={departmentFilter}
                  onChange={(e) => setDepartmentFilter(e.target.value)}
                  className="w-full h-9 px-3 text-xs font-semibold rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-purple-500 cursor-pointer transition-all"
                >
                  <option value="ALL">All Departments</option>
                  {departments.map(dept => (
                    <option key={dept} value={dept}>{dept}</option>
                  ))}
                </select>
              </div>

              {/* Employee Filter */}
              <div className="relative">
                <select
                  value={selectedUserId}
                  onChange={(e) => setSelectedUserId(e.target.value)}
                  className="w-full h-9 px-3 text-xs font-semibold rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-purple-500 cursor-pointer transition-all"
                >
                  <option value="ALL">All staff</option>
                  {usersList.map(u => (
                    <option key={u.id} value={u.id}>
                      {u.name} (@{u.username})
                    </option>
                  ))}
                </select>
              </div>
            </>
          )}
        </div>

      </div>

      {/* ─── View 0: In - Out Sheet (Google Sheet Mirror View) ───────── */}
      {viewMode === 'sheet' && (
        <InOutSheetTable
          records={attendanceRecords}
          isLoading={isLoading}
          selectedMonth={selectedMonth}
          selectedYear={selectedYear}
          onEdit={handleOpenEdit}
          personal={isStaffUser}
          canSeeActivity={activityAccess.can_see}
          isAdmin={activityAccess.i_am_admin}
          activityToManagers={activityAccess.show_activity}
          onToggleActivityToManagers={toggleActivityToManagers}
          emptyHint={isStaffUser ? 'Press “Start my day” above to record today. Missed a day? Ask your manager to add it.' : 'Use “Add / edit attendance” at the top, or import a sheet or biometric file.'}
        />
      )}

      {/* ─── View 1: Daily Roster Table ─────────────────────────────── */}
      {viewMode === 'daily' && (
        <div className="bg-white dark:bg-slate-900 rounded-lg border border-slate-200/80 dark:border-slate-800/80 shadow-xs overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Calendar size={15} className="text-purple-500" />
              <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                Team on {new Date(selectedDate + 'T00:00:00').toLocaleDateString('en-US', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
              </span>
              <span className="text-[10px] font-mono text-slate-400 font-bold bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-full">
                {dailyMergedData.length} Staff
              </span>
            </div>
          </div>

          <div className="overflow-x-auto custom-scrollbar">
            <table className="mobile-cards w-full text-left border-collapse">
              <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200/70 dark:border-slate-800/70 text-[10.5px] font-bold text-slate-500 uppercase tracking-wider">
                <tr>
                  <th className="py-2.5 px-3.5 sm:px-4">Employee</th>
                  <th className="py-2.5 px-3">Date</th>
                  <th className="py-2.5 px-3">Punch In</th>
                  <th className="py-2.5 px-3">Punch Out</th>
                  <th className="py-2.5 px-3">Duration</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3 hidden md:table-cell">Source / Device</th>
                  <th className="py-2.5 px-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {isLoading ? (
                  <tr>
                    <td colSpan={8} className="py-12 text-center text-slate-400">
                      <div className="flex flex-col items-center justify-center gap-2">
                        <Loader2 size={24} className="animate-spin text-purple-600" />
                        <span className="text-xs">Loading attendance records...</span>
                      </div>
                    </td>
                  </tr>
                ) : dailyMergedData.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-12 text-center text-slate-400">
                      <div className="flex flex-col items-center justify-center gap-2">
                        <UserX size={28} className="text-slate-300 dark:text-slate-600" />
                        <span className="text-xs font-semibold">No employees found matching selected filters.</span>
                      </div>
                    </td>
                  </tr>
                ) : (
                  dailyMergedData.map((record) => (
                    <AttendanceRow
                      key={record.id}
                      record={record}
                      onEdit={handleOpenEdit}
                    />
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ─── View 2: Monthly Attendance Matrix Grid ─────────────────── */}
      {viewMode === 'monthly' && (
        <div className="bg-white dark:bg-slate-900 rounded-lg border border-slate-200/80 dark:border-slate-800/80 shadow-xs overflow-hidden flex flex-col">
          <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Layers size={15} className="text-purple-500" />
              <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                Calendar ({new Date(selectedYear, selectedMonth - 1, 1).toLocaleString('default', { month: 'long' })} {selectedYear})
              </span>
            </div>
            <div className="flex items-center gap-x-2 gap-y-1 flex-wrap justify-end text-[10px] font-bold text-slate-400">
              <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-emerald-500" /> Present (P)</span>
              <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-amber-500" /> Late (L)</span>
              <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-indigo-500" /> Half Day (HD)</span>
              <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-rose-500" /> Absent (A)</span>
              <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-blue-500" /> Leave (OL)</span>
              <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-slate-300" /> Week off (WO)</span>
            </div>
          </div>

          <div className="overflow-x-auto custom-scrollbar max-h-[600px]">
            <table className="mobile-cards w-full text-left border-collapse text-xs">
              <thead className="bg-slate-100 dark:bg-slate-800/80 sticky top-0 border-b border-slate-200 dark:border-slate-700 z-10 text-[10px]">
                <tr>
                  <th className="p-2.5 font-bold text-slate-600 dark:text-slate-300 min-w-[160px] sticky left-0 bg-slate-100 dark:bg-slate-800 shadow-xs">
                    Employee Name
                  </th>
                  {daysInMonthArray.map((day) => (
                    <th
                      key={day.dayNum}
                      className={`p-1 text-center font-mono font-bold min-w-[28px] ${day.isWeekend ? 'bg-slate-200/60 dark:bg-slate-700/50 text-slate-400' : 'text-slate-600 dark:text-slate-300'
                        }`}
                    >
                      <div>{day.dayNum}</div>
                      <div className="text-[8px] font-normal text-slate-400">{day.dayName}</div>
                    </th>
                  ))}
                  <th className="p-2 text-center font-bold text-emerald-600">Pres</th>
                  <th className="p-2 text-center font-bold text-amber-600">Late</th>
                  <th className="p-2 text-center font-bold text-indigo-600">HD</th>
                  <th className="p-2 text-center font-bold text-rose-600">Abs</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {usersList.map((user) => {
                  const userRecords = monthlyMatrixMap[String(user.id)] || {};
                  let pCount = 0;
                  let lCount = 0;
                  let hdCount = 0;
                  let aCount = 0;

                  return (
                    <tr key={user.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                      <td className="p-2.5 sticky left-0 bg-white dark:bg-slate-900 border-r border-slate-100 dark:border-slate-800 z-5">
                        <div className="font-bold text-slate-900 dark:text-white truncate max-w-[150px]">
                          {user.name}
                        </div>
                        <div className="text-[9px] text-slate-400 font-mono truncate">
                          @{user.username}
                        </div>
                      </td>

                      {daysInMonthArray.map((day) => {
                        const rec = userRecords[day.dateStr];
                        const st = rec?.status;
                        let pill = '-';
                        let pillColor = 'text-slate-300 dark:text-slate-600';

                        if (st === 'Present') {
                          pill = 'P';
                          pillColor = 'bg-emerald-500 text-white';
                          pCount++;
                        } else if (st === 'Late') {
                          pill = 'L';
                          pillColor = 'bg-amber-500 text-white';
                          lCount++;
                        } else if (st === 'Half Day') {
                          pill = 'HD';
                          pillColor = 'bg-indigo-500 text-white';
                          hdCount++;
                        } else if (st === 'Holiday') {
                          pill = 'H';
                          pillColor = 'bg-purple-500 text-white';
                        } else if (st === 'On Leave') {
                          pill = 'OL';
                          pillColor = 'bg-blue-500 text-white';
                        } else if (day.isWeekend) {
                          pill = 'WO';
                          pillColor = 'bg-slate-200 dark:bg-slate-700 text-slate-500';
                        } else if (rec) {
                          pill = 'A';
                          pillColor = 'bg-rose-500 text-white';
                          aCount++;
                        }

                        return (
                          <td
                            key={day.dayNum}
                            onClick={() => {
                              handleOpenEdit({
                                user_id: user.id,
                                name: user.name,
                                username: user.username,
                                attendance_date: day.dateStr,
                                punch_in: rec?.punch_in || '09:00',
                                break1_out: rec?.break1_out || '11:00',
                                break1_in: rec?.break1_in || '11:15',
                                break2_out: rec?.break2_out || '13:00',
                                break2_in: rec?.break2_in || '13:45',
                                break3_out: rec?.break3_out || '16:00',
                                break3_in: rec?.break3_in || '16:15',
                                punch_out: rec?.punch_out || '18:00',
                                total_hours: rec?.total_hours || '07:45',
                                status: rec?.status || 'Present'
                              });
                            }}
                            className="p-1 text-center font-mono text-[9px] cursor-pointer hover:opacity-80"
                            title={`${user.name} • ${day.dateStr}: ${st || (day.isWeekend ? 'Week Off' : 'Not Logged')}`}
                          >
                            <span className={`inline-block w-5 h-5 leading-5 rounded-md font-bold text-[9px] ${pillColor}`}>
                              {pill}
                            </span>
                          </td>
                        );
                      })}

                      <td className="p-2 text-center font-bold text-emerald-600 font-mono">{pCount}</td>
                      <td className="p-2 text-center font-bold text-amber-600 font-mono">{lCount}</td>
                      <td className="p-2 text-center font-bold text-indigo-600 font-mono">{hdCount}</td>
                      <td className="p-2 text-center font-bold text-rose-600 font-mono">{aCount}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ─── View 3: Detailed Logs History ──────────────────────────── */}
      {viewMode === 'history' && (
        <div className="bg-white dark:bg-slate-900 rounded-lg border border-slate-200/80 dark:border-slate-800/80 shadow-xs overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <FileSpreadsheet size={15} className="text-purple-500" />
              <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                All records ({attendanceRecords.length})
              </span>
            </div>
          </div>

          <div className="overflow-x-auto custom-scrollbar">
            <table className="mobile-cards w-full text-left border-collapse">
              <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200/70 dark:border-slate-800/70 text-[10.5px] font-bold text-slate-500 uppercase tracking-wider">
                <tr>
                  <th className="py-2.5 px-3.5 sm:px-4">Employee</th>
                  <th className="py-2.5 px-3">Date</th>
                  <th className="py-2.5 px-3">Punch In</th>
                  <th className="py-2.5 px-3">Punch Out</th>
                  <th className="py-2.5 px-3">Duration</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3 hidden md:table-cell">Source / Device</th>
                  <th className="py-2.5 px-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {isLoading ? (
                  <tr>
                    <td colSpan={8} className="py-12 text-center text-slate-400">
                      <div className="flex flex-col items-center justify-center gap-2">
                        <Loader2 size={24} className="animate-spin text-purple-600" />
                        <span className="text-xs">Loading database records...</span>
                      </div>
                    </td>
                  </tr>
                ) : attendanceRecords.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-12 text-center text-slate-400">
                      <div className="flex flex-col items-center justify-center gap-2">
                        <UserX size={28} className="text-slate-300 dark:text-slate-600" />
                        <span className="text-xs font-semibold">No attendance records found for this period.</span>
                      </div>
                    </td>
                  </tr>
                ) : (
                  attendanceRecords.map((record) => (
                    <AttendanceRow
                      key={record.id}
                      record={record}
                      onEdit={handleOpenEdit}
                    />
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ─── Modals ─────────────────────────────────────────────────── */}
      <MarkAttendanceModal
        isOpen={isMarkModalOpen}
        onClose={() => setIsMarkModalOpen(false)}
        onSuccess={() => {
          loadAttendance();
          setPunchRefreshKey((k) => k + 1);
        }}
        users={isManagerUser ? usersList.filter((u) => Number(u.type) === 4) : usersList}
        initialData={editingRecord}
        defaultDate={selectedDate}
        currentUserType={currentUserType}
        currentUserId={currentUserId}
      />

      <GoogleSheetImportModal
        isOpen={isSheetImportModalOpen}
        onClose={() => setIsSheetImportModalOpen(false)}
        onSuccess={() => {
          loadAttendance();
        }}
        users={usersList}
      />

      <BiometricImportModal
        isOpen={isBiometricModalOpen}
        onClose={() => setIsBiometricModalOpen(false)}
        onSuccess={() => {
          loadAttendance();
        }}
        users={usersList}
      />

    </div>
  );
}
