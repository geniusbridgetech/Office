import React, { useState } from 'react';
import { ShieldCheck, Plus, Search, FileSearch } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import BGCStatsCards from './BGCStatsCards';
import AddBGCModal from './AddBGCModal';
import BGCRow from './BGCRow';

export default function BGC() {
  const toast = useToast();

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);

  const [bgcList, setBgcList] = useState([
    {
      id: 1,
      caseId: 'BGC-8801',
      candidateName: 'Aditya Sharma',
      role: 'Full Stack React Engineer',
      clientCompany: 'GeniusBridgeTech',
      email: 'aditya.sharma.dev@gmail.com',
      phone: '+91 98450 11223',
      previousCompany: 'Wipro Technologies',
      addressCheck: 'VERIFIED',
      employmentCheck: 'VERIFIED',
      criminalCheck: 'VERIFIED',
      educationCheck: 'VERIFIED',
      status: 'CLEARED',
      initiatedDate: '2026-09-01',
      notes: 'All 4 verification checks cleared.'
    },
    {
      id: 2,
      caseId: 'BGC-8802',
      candidateName: 'Ananya Verma',
      role: 'UI/UX Designer',
      clientCompany: 'Apex Global',
      email: 'ananya.v.design@outlook.com',
      phone: '+91 97123 99881',
      previousCompany: 'Zomato Design Studio',
      addressCheck: 'VERIFIED',
      employmentCheck: 'IN_PROGRESS',
      criminalCheck: 'VERIFIED',
      educationCheck: 'VERIFIED',
      status: 'IN_PROGRESS',
      initiatedDate: '2026-09-03',
      notes: 'Awaiting past manager reference reply.'
    },
    {
      id: 3,
      caseId: 'BGC-8803',
      candidateName: 'Rohit Deshmukh',
      role: 'Marketing Lead',
      clientCompany: 'GBT Media Hub',
      email: 'rohit.deshmukh@gmail.com',
      phone: '+91 94280 55443',
      previousCompany: 'Dentsu Digital',
      addressCheck: 'VERIFIED',
      employmentCheck: 'VERIFIED',
      criminalCheck: 'VERIFIED',
      educationCheck: 'VERIFIED',
      status: 'CLEARED',
      initiatedDate: '2026-08-26',
      notes: 'Clean record verified.'
    },
    {
      id: 4,
      caseId: 'BGC-8804',
      candidateName: 'Pooja Nair',
      role: 'HR Specialist',
      clientCompany: 'GeniusBridgeTech',
      email: 'pooja.nair.hr@gmail.com',
      phone: '+91 88490 12345',
      previousCompany: 'Accenture India',
      addressCheck: 'VERIFIED',
      employmentCheck: 'IN_PROGRESS',
      criminalCheck: 'VERIFIED',
      educationCheck: 'VERIFIED',
      status: 'IN_PROGRESS',
      initiatedDate: '2026-08-29',
      notes: 'Relieving letter verified.'
    },
    {
      id: 5,
      caseId: 'BGC-8805',
      candidateName: 'Ramesh Patel',
      role: 'Sales Associate',
      clientCompany: 'Direct Retail',
      email: 'ramesh.p@yahoo.com',
      phone: '+91 98110 44332',
      previousCompany: 'Global Star Ltd',
      addressCheck: 'DISCREPANCY',
      employmentCheck: 'VERIFIED',
      criminalCheck: 'VERIFIED',
      educationCheck: 'VERIFIED',
      status: 'FLAGGED',
      initiatedDate: '2026-08-15',
      notes: 'Permanent address mismatch on utility bill.'
    }
  ]);

  const handleAddBGC = (newCase) => {
    setBgcList([newCase, ...bgcList]);
    toast.success(`BGC case for ${newCase.candidateName} initiated!`);
  };

  const handleToggleStatus = (id) => {
    const sequence = ['IN_PROGRESS', 'CLEARED', 'FLAGGED'];
    setBgcList(prev => prev.map(c => {
      if (c.id === id) {
        const next = sequence[(sequence.indexOf(c.status) + 1) % sequence.length];
        toast.info(`BGC Case ${c.caseId} updated to ${next.replace('_', ' ')}`);
        return { ...c, status: next };
      }
      return c;
    }));
  };

  const filteredCases = bgcList.filter(c => {
    const query = searchQuery.toLowerCase();
    const matchesSearch = c.candidateName.toLowerCase().includes(query) ||
      c.caseId.toLowerCase().includes(query) ||
      c.role.toLowerCase().includes(query) ||
      c.clientCompany.toLowerCase().includes(query) ||
      c.phone.includes(query);

    let matchesStatus = true;
    if (statusFilter !== 'ALL') {
      matchesStatus = c.status === statusFilter;
    }

    return matchesSearch && matchesStatus;
  });

  return (
    <div className="flex flex-col gap-4 animate-in fade-in duration-200">
      
      {/* ─── Header & Summary ───────────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-purple-600 to-indigo-600 text-white flex items-center justify-center shadow-md">
            <ShieldCheck size={20} />
          </div>
          <div>
            <h1 className="text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
              <span>BGC (Background Check) Department</span>
              <span className="text-xs px-2 py-0.5 rounded-full bg-purple-50 dark:bg-purple-950/60 text-purple-600 dark:text-purple-300 font-bold border border-purple-200 dark:border-purple-800">
                {bgcList.length} Cases
              </span>
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Employment verification, address checks, criminal background & academic credentials audit.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setIsAddModalOpen(true)}
            className="flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-700 hover:to-pink-700 text-white font-bold text-xs shadow-md shadow-purple-500/25 transition-all cursor-pointer"
          >
            <Plus size={15} />
            <span>Initiate BGC Case</span>
          </button>
        </div>
      </div>

      {/* ─── Metric Cards ───────────────────────────────────────────── */}
      <BGCStatsCards cases={bgcList} />

      {/* ─── Search & Status Filters ─────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 bg-white dark:bg-slate-900 p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs">
        <div className="relative flex-1">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Search BGC cases by candidate name, case ID, role, or company..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-900 dark:text-white focus:outline-hidden focus:ring-1 focus:ring-purple-500"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {[
            { id: 'ALL', label: 'All Cases' },
            { id: 'CLEARED', label: '✅ Cleared' },
            { id: 'IN_PROGRESS', label: '⏳ In Progress' },
            { id: 'FLAGGED', label: '⚠️ Flagged' }
          ].map((st) => (
            <button
              key={st.id}
              onClick={() => setStatusFilter(st.id)}
              className={`px-2.5 py-1 rounded-lg text-[10px] font-bold transition-all shrink-0 cursor-pointer ${
                statusFilter === st.id
                  ? 'bg-purple-600 text-white shadow-xs'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              {st.label}
            </button>
          ))}
        </div>
      </div>

      {/* ─── BGC Table ──────────────────────────────────────────────── */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 text-slate-400 uppercase font-semibold text-[10px]">
                <th className="py-2.5 px-3">Candidate & Case</th>
                <th className="py-2.5 px-3">Designation & Prev Employer</th>
                <th className="py-2.5 px-3">Verification Matrix</th>
                <th className="py-2.5 px-3">Contact</th>
                <th className="py-2.5 px-3">BGC Status</th>
                <th className="py-2.5 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 font-medium text-[11px]">
              {filteredCases.length === 0 ? (
                <tr>
                  <td colSpan="6" className="py-12 text-center text-slate-400 font-medium">
                    <div className="flex flex-col items-center justify-center gap-1.5">
                      <FileSearch size={24} className="text-slate-300 dark:text-slate-600" />
                      <p>No background check cases found matching your filter.</p>
                      <button
                        onClick={() => setIsAddModalOpen(true)}
                        className="text-xs text-purple-600 dark:text-purple-400 font-bold hover:underline cursor-pointer mt-1"
                      >
                        + Initiate a BGC case
                      </button>
                    </div>
                  </td>
                </tr>
              ) : (
                filteredCases.map((c) => (
                  <BGCRow
                    key={c.id}
                    bgcCase={c}
                    onToggleStatus={handleToggleStatus}
                  />
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ─── Add BGC Modal ──────────────────────────────────────────── */}
      <AddBGCModal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        onAddBGC={handleAddBGC}
      />

    </div>
  );
}
