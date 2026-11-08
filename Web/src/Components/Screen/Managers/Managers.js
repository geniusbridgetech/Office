import React, { useState } from 'react';
import { UserCheck, Plus, Search } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import AddManagerModal from './AddManagerModal';
import ManagerStatsCards from './ManagerStatsCards';
import ManagerCard from './ManagerCard';

export default function Managers() {
  const toast = useToast();

  const [searchQuery, setSearchQuery] = useState('');
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);

  // Initial Managers Dataset
  const [managersList, setManagersList] = useState([
    {
      id: 1,
      managerId: 'MGR-TECH-01',
      name: 'Suresh Patel',
      role: 'VP of Engineering',
      dept: 'Engineering & Tech',
      email: 'suresh.p@geniusbridgetech.com',
      phone: '+91 98251 99001',
      teamSize: 24,
      activeProjects: 6,
      rating: '99%',
      status: 'ACTIVE',
      experience: '9 Years'
    },
    {
      id: 2,
      managerId: 'MGR-SALES-02',
      name: 'Ananya Roy',
      role: 'Head of Sales & CRM',
      dept: 'Sales & Growth',
      email: 'ananya.r@geniusbridgetech.com',
      phone: '+91 99042 33441',
      teamSize: 12,
      activeProjects: 8,
      rating: '97%',
      status: 'ACTIVE',
      experience: '7 Years'
    },
    {
      id: 3,
      managerId: 'MGR-OPS-03',
      name: 'Rohan Deshmukh',
      role: 'Head of IT & Operations',
      dept: 'Operations & Infra',
      email: 'rohan.d@geniusbridgetech.com',
      phone: '+91 97241 55662',
      teamSize: 8,
      activeProjects: 4,
      rating: '96%',
      status: 'ACTIVE',
      experience: '6 Years'
    },
    {
      id: 4,
      managerId: 'MGR-HR-04',
      name: 'Sneha Kulkarni',
      role: 'Chief HR Officer',
      dept: 'Human Resources',
      email: 'sneha.k@geniusbridgetech.com',
      phone: '+91 98765 11223',
      teamSize: 6,
      activeProjects: 3,
      rating: '98%',
      status: 'ACTIVE',
      experience: '8 Years'
    },
  ]);

  const handleAddManager = (newMgr) => {
    setManagersList([newMgr, ...managersList]);
    toast.success(`Manager ${newMgr.name} registered successfully!`);
  };

  const filteredManagers = managersList.filter(m => {
    const matchesSearch = m.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      m.managerId.toLowerCase().includes(searchQuery.toLowerCase()) ||
      m.role.toLowerCase().includes(searchQuery.toLowerCase()) ||
      m.dept.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesDept = deptFilter === 'ALL' || m.dept === deptFilter;
    return matchesSearch && matchesDept;
  });

  return (
    <div className="flex flex-col gap-4 animate-in fade-in duration-200">
      
      {/* ─── Header & Manager Stats ───────────────────────────────── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-blue-600 to-indigo-600 text-white flex items-center justify-center shadow-md">
            <UserCheck size={20} />
          </div>
          <div>
            <h1 className="text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
              <span>Department Managers</span>
              <span className="text-xs px-2 py-0.5 rounded-full bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-300 font-bold border border-blue-200 dark:border-blue-800">
                {managersList.length} Active Leads
              </span>
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Department leadership, team oversight, project assignments, and performance monitoring.
            </p>
          </div>
        </div>

        <button
          onClick={() => setIsAddModalOpen(true)}
          className="flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-bold text-xs shadow-md shadow-blue-500/25 transition-all cursor-pointer"
        >
          <Plus size={15} />
          <span>Add New Manager</span>
        </button>
      </div>

      {/* ─── Metric Pills (Separated Component) ───────────────────── */}
      <ManagerStatsCards managersList={managersList} />

      {/* ─── Search & Department Filters ──────────────────────────── */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 bg-white dark:bg-slate-900 p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs">
        <div className="relative flex-1">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Search managers by name, ID, role or department..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-900 dark:text-white focus:outline-hidden focus:ring-1 focus:ring-blue-500"
          />
        </div>

        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
          {['ALL', 'Engineering & Tech', 'Sales & Growth', 'Operations & Infra', 'Human Resources'].map((dept) => (
            <button
              key={dept}
              onClick={() => setDeptFilter(dept)}
              className={`px-2.5 py-1 rounded-lg text-[10px] font-bold transition-all shrink-0 cursor-pointer ${
                deptFilter === dept
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              {dept === 'ALL' ? 'All Departments' : dept}
            </button>
          ))}
        </div>
      </div>

      {/* ─── Managers Directory Cards Grid (Separated Cards) ──────── */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
        {filteredManagers.map((mgr) => (
          <ManagerCard
            key={mgr.id}
            manager={mgr}
          />
        ))}
      </div>

      {/* ─── Add Manager Modal (Separated Component) ───────────────── */}
      <AddManagerModal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        onAddManager={handleAddManager}
      />

    </div>
  );
}
