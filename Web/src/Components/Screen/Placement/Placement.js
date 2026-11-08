import React, { useState } from 'react';
import { Award, Plus, Search } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import PlacementStatsCards from './PlacementStatsCards';
import AddPlacementModal from './AddPlacementModal';
import PlacementRow from './PlacementRow';

export default function Placement() {
  const toast = useToast();

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);

  const [placementsList, setPlacementsList] = useState([
    {
      id: 1,
      placementCode: 'PLC-5501',
      candidateName: 'Aditya Sharma',
      clientCompany: 'Apex Tech Solutions',
      role: 'Senior Full Stack Engineer',
      ctc: '14.5 LPA',
      joiningDate: '2026-09-15',
      email: 'aditya.sharma.dev@gmail.com',
      phone: '+91 98450 11223',
      status: 'OFFER_ACCEPTED',
      workMode: 'HYBRID',
      notes: 'Offer letter signed, joining next Monday.'
    },
    {
      id: 2,
      placementCode: 'PLC-5502',
      candidateName: 'Ananya Verma',
      clientCompany: 'GeniusBridgeTech Internal',
      role: 'Lead UI/UX Product Designer',
      ctc: '11.0 LPA',
      joiningDate: '2026-09-10',
      email: 'ananya.v.design@outlook.com',
      phone: '+91 97123 99881',
      status: 'JOINED',
      workMode: 'ONSITE',
      notes: 'Onboarding completed and workstation allocated.'
    },
    {
      id: 3,
      placementCode: 'PLC-5503',
      candidateName: 'Rohit Deshmukh',
      clientCompany: 'GBT Media Networks',
      role: 'Performance Marketing Head',
      ctc: '16.0 LPA',
      joiningDate: '2026-08-20',
      email: 'rohit.deshmukh@gmail.com',
      phone: '+91 94280 55443',
      status: 'JOINED',
      workMode: 'ONSITE',
      notes: 'Active in office.'
    },
    {
      id: 4,
      placementCode: 'PLC-5504',
      candidateName: 'Pooja Nair',
      clientCompany: 'GeniusBridgeTech',
      role: 'HR & Talent Acquisition Lead',
      ctc: '9.0 LPA',
      joiningDate: '2026-09-20',
      email: 'pooja.nair.hr@gmail.com',
      phone: '+91 88490 12345',
      status: 'OFFER_EXTENDED',
      workMode: 'HYBRID',
      notes: 'Awaiting signed offer duplicate.'
    }
  ]);

  const handleAddPlacement = (newPlacement) => {
    setPlacementsList([newPlacement, ...placementsList]);
    toast.success(`Placement record for ${newPlacement.candidateName} added!`);
  };

  const handleToggleStatus = (id) => {
    const sequence = ['OFFER_EXTENDED', 'OFFER_ACCEPTED', 'JOINED'];
    setPlacementsList(prev => prev.map(p => {
      if (p.id === id) {
        const next = sequence[(sequence.indexOf(p.status) + 1) % sequence.length];
        toast.info(`Placement ${p.placementCode} status updated to ${next.replace('_', ' ')}`);
        return { ...p, status: next };
      }
      return p;
    }));
  };

  const filteredPlacements = placementsList.filter(p => {
    const query = searchQuery.toLowerCase();
    const matchesSearch = p.candidateName.toLowerCase().includes(query) ||
      p.placementCode.toLowerCase().includes(query) ||
      p.clientCompany.toLowerCase().includes(query) ||
      p.role.toLowerCase().includes(query) ||
      p.phone.includes(query);

    let matchesStatus = true;
    if (statusFilter !== 'ALL') {
      matchesStatus = p.status === statusFilter;
    }

    return matchesSearch && matchesStatus;
  });

  return (
    <div className="flex flex-col gap-4 animate-in fade-in duration-200">
      
      {/* ─── Header & Summary ───────────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-purple-600 to-indigo-600 text-white flex items-center justify-center shadow-md">
            <Award size={20} />
          </div>
          <div>
            <h1 className="text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
              <span>Placement & Onboarding Department</span>
              <span className="text-xs px-2 py-0.5 rounded-full bg-purple-50 dark:bg-purple-950/60 text-purple-600 dark:text-purple-300 font-bold border border-purple-200 dark:border-purple-800">
                {placementsList.length} Placements
              </span>
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Candidate job placements, client allocations, package CTC & joining tracking.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setIsAddModalOpen(true)}
            className="flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-700 hover:to-pink-700 text-white font-bold text-xs shadow-md shadow-purple-500/25 transition-all cursor-pointer"
          >
            <Plus size={15} />
            <span>New Placement Record</span>
          </button>
        </div>
      </div>

      {/* ─── Metric Cards ───────────────────────────────────────────── */}
      <PlacementStatsCards placements={placementsList} />

      {/* ─── Search & Status Filters ─────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 bg-white dark:bg-slate-900 p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs">
        <div className="relative flex-1">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Search placements by candidate name, code, company, or role..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-900 dark:text-white focus:outline-hidden focus:ring-1 focus:ring-purple-500"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {[
            { id: 'ALL', label: 'All Placements' },
            { id: 'JOINED', label: '🎉 Joined' },
            { id: 'OFFER_ACCEPTED', label: '📋 Onboarding' },
            { id: 'OFFER_EXTENDED', label: '⏳ Offer Extended' }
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

      {/* ─── Placements Table ───────────────────────────────────────── */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 text-slate-400 uppercase font-semibold text-[10px]">
                <th className="py-2.5 px-3">Candidate & Placement ID</th>
                <th className="py-2.5 px-3">Company & Role</th>
                <th className="py-2.5 px-3">Package (CTC)</th>
                <th className="py-2.5 px-3">Joining Date</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3">Direct Contact</th>
                <th className="py-2.5 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 font-medium text-[11px]">
              {filteredPlacements.length === 0 ? (
                <tr>
                  <td colSpan="7" className="py-12 text-center text-slate-400 font-medium">
                    <div className="flex flex-col items-center justify-center gap-1.5">
                      <Award size={24} className="text-slate-300 dark:text-slate-600" />
                      <p>No placement records found matching your filter.</p>
                      <button
                        onClick={() => setIsAddModalOpen(true)}
                        className="text-xs text-purple-600 dark:text-purple-400 font-bold hover:underline cursor-pointer mt-1"
                      >
                        + Create a placement record
                      </button>
                    </div>
                  </td>
                </tr>
              ) : (
                filteredPlacements.map((p) => (
                  <PlacementRow
                    key={p.id}
                    placement={p}
                    onToggleStatus={handleToggleStatus}
                  />
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ─── Add Placement Modal ─────────────────────────────────────── */}
      <AddPlacementModal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        onAddPlacement={handleAddPlacement}
      />

    </div>
  );
}
