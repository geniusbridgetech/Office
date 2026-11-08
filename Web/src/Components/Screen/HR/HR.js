import React, { useState } from 'react';
import { Briefcase, UserPlus, Search } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import AddStaffModal from './AddStaffModal';
import HRStatsCards from './HRStatsCards';
import StaffRow from './StaffRow';

export default function HR() {
  const toast = useToast();

  const [searchQuery, setSearchQuery] = useState('');
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);

  // Initial HR & Employee Dataset
  const [staffList, setStaffList] = useState([
    {
      id: 1,
      empCode: 'GBT-HR-01',
      name: 'Sneha Kulkarni',
      role: 'Lead HR Manager',
      dept: 'Human Resources',
      email: 'sneha.hr@geniusbridgetech.com',
      phone: '+91 98765 11223',
      joiningDate: '12 Jan 2024',
      status: 'ACTIVE',
      attendance: 'PRESENT',
      salary: '₹85,000 / mo'
    },
    {
      id: 2,
      empCode: 'GBT-HR-02',
      name: 'Vikrant Roy',
      role: 'Talent Acquisition Lead',
      dept: 'Human Resources',
      email: 'vikrant.roy@geniusbridgetech.com',
      phone: '+91 98250 88991',
      joiningDate: '15 Mar 2024',
      status: 'ACTIVE',
      attendance: 'PRESENT',
      salary: '₹70,000 / mo'
    },
    {
      id: 3,
      empCode: 'GBT-HR-03',
      name: 'Riya Trivedi',
      role: 'Payroll & Compliance Specialist',
      dept: 'Human Resources',
      email: 'riya.t@geniusbridgetech.com',
      phone: '+91 97123 44556',
      joiningDate: '01 Jun 2024',
      status: 'ACTIVE',
      attendance: 'PRESENT',
      salary: '₹60,000 / mo'
    },
    {
      id: 4,
      empCode: 'GBT-ENG-12',
      name: 'Aarav Patel',
      role: 'Senior Full Stack Engineer',
      dept: 'Engineering & Tech',
      email: 'aarav@geniusbridgetech.com',
      phone: '+91 94280 12345',
      joiningDate: '10 Feb 2023',
      status: 'ACTIVE',
      attendance: 'PRESENT',
      salary: '₹95,000 / mo'
    },
    {
      id: 5,
      empCode: 'GBT-OPS-04',
      name: 'Priyanka Sen',
      role: 'Office Operations Coordinator',
      dept: 'Operations & Admin',
      email: 'priyanka@geniusbridgetech.com',
      phone: '+91 88490 77665',
      joiningDate: '01 Aug 2024',
      status: 'ON_LEAVE',
      attendance: 'ON LEAVE',
      salary: '₹48,000 / mo'
    },
    {
      id: 6,
      empCode: 'GBT-MKT-02',
      name: 'Karan Mehra',
      role: 'Growth Marketing & Campaign Lead',
      dept: 'Marketing & Growth',
      email: 'karan.mktg@geniusbridgetech.com',
      phone: '+91 97654 32109',
      joiningDate: '01 Apr 2024',
      status: 'ACTIVE',
      attendance: 'PRESENT',
      salary: '₹75,000 / mo'
    },
  ]);

  const handleAddStaff = (newStaff) => {
    setStaffList([newStaff, ...staffList]);
    toast.success(`Staff member ${newStaff.name} added successfully!`);
  };

  const handleToggleAttendance = (id) => {
    setStaffList(prev => prev.map(s => {
      if (s.id === id) {
        const nextAtt = s.attendance === 'PRESENT' ? 'ON LEAVE' : 'PRESENT';
        toast.info(`${s.name} marked as ${nextAtt}`);
        return { ...s, attendance: nextAtt, status: nextAtt === 'PRESENT' ? 'ACTIVE' : 'ON_LEAVE' };
      }
      return s;
    }));
  };

  const filteredStaff = staffList.filter(s => {
    const matchesSearch = s.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      s.empCode.toLowerCase().includes(searchQuery.toLowerCase()) ||
      s.role.toLowerCase().includes(searchQuery.toLowerCase()) ||
      s.phone.includes(searchQuery);
    const matchesDept = deptFilter === 'ALL' || s.dept === deptFilter;
    return matchesSearch && matchesDept;
  });

  const hrOfficersCount = staffList.filter(s => s.dept === 'Human Resources').length;

  return (
    <div className="flex flex-col gap-4 animate-in fade-in duration-200">
      
      {/* ─── Header & HR Stats ────────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-purple-600 to-indigo-600 text-white flex items-center justify-center shadow-md">
            <Briefcase size={20} />
          </div>
          <div>
            <h1 className="text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
              <span>HR & Staff Management</span>
              <span className="text-xs px-2 py-0.5 rounded-full bg-purple-50 dark:bg-purple-950/60 text-purple-600 dark:text-purple-300 font-bold border border-purple-200 dark:border-purple-800">
                {hrOfficersCount} HR Officers
              </span>
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Manage office personnel, HR officers, employee directory, and daily attendance.
            </p>
          </div>
        </div>

        <button
          onClick={() => setIsAddModalOpen(true)}
          className="flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-700 hover:to-pink-700 text-white font-bold text-xs shadow-md shadow-purple-500/25 transition-all cursor-pointer"
        >
          <UserPlus size={15} />
          <span>Add HR / Employee</span>
        </button>
      </div>

      {/* ─── Metric Pills (Separated Component) ───────────────────── */}
      <HRStatsCards staffList={staffList} />

      {/* ─── Search & Department Filters ──────────────────────────── */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 bg-white dark:bg-slate-900 p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs">
        <div className="relative flex-1">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Search staff by name, employee code, role, or phone..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-900 dark:text-white focus:outline-hidden focus:ring-1 focus:ring-purple-500"
          />
        </div>

        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
          {['ALL', 'Human Resources', 'Marketing & Growth', 'Engineering & Tech', 'Operations & Admin'].map((dept) => (
            <button
              key={dept}
              onClick={() => setDeptFilter(dept)}
              className={`px-2.5 py-1 rounded-lg text-[10px] font-bold transition-all shrink-0 cursor-pointer ${
                deptFilter === dept
                  ? 'bg-purple-600 text-white shadow-xs'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              {dept === 'ALL' ? 'All Departments' : dept}
            </button>
          ))}
        </div>
      </div>

      {/* ─── HR & Staff Table (Separated Rows) ────────────────────── */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 text-slate-400 uppercase font-semibold text-[10px]">
                <th className="py-2.5 px-3">Employee & ID</th>
                <th className="py-2.5 px-3">Role & Department</th>
                <th className="py-2.5 px-3">Joining Date</th>
                <th className="py-2.5 px-3">Salary / Payout</th>
                <th className="py-2.5 px-3">Daily Attendance</th>
                <th className="py-2.5 px-3">Direct Contact</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 font-medium text-[11px]">
              {filteredStaff.length === 0 ? (
                <tr>
                  <td colSpan="6" className="py-8 text-center text-slate-400 font-medium">
                    No staff records found.
                  </td>
                </tr>
              ) : (
                filteredStaff.map((staff) => (
                  <StaffRow
                    key={staff.id}
                    staff={staff}
                    onToggleAttendance={handleToggleAttendance}
                  />
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ─── Add HR Modal (Separated Component) ───────────────────── */}
      <AddStaffModal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        onAddStaff={handleAddStaff}
      />

    </div>
  );
}
