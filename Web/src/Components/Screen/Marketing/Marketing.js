import React, { useState, useEffect, useCallback } from 'react';
import { Megaphone, Send, Search, RefreshCw, Users, History, FileText, Filter, Globe, Plus, Sparkles, X } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import Backend from '../../Backend/Backend';
import MarketingStatsCards from './MarketingStatsCards';
import MarketResumeModal from './MarketResumeModal';
import EditMarketingModal from './EditMarketingModal';
import CandidateMarketingHistoryModal from './CandidateMarketingHistoryModal';
import MarketingRow from './MarketingRow';
import CandidateMarketingRow from './CandidateMarketingRow';

export default function Marketing() {
  const toast = useToast();

  const [backend, setBackend] = useState(null);
  const backendRef = React.useRef(null);
  const [isLoading, setIsLoading] = useState(true);

  // Active Tab View: 'CANDIDATES' | 'HISTORY'
  const [activeTab, setActiveTab] = useState('CANDIDATES');

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [platformFilter, setPlatformFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [deptFilter, setDeptFilter] = useState('ALL');

  // Modals state
  const [isMarketModalOpen, setIsMarketModalOpen] = useState(false);
  const [selectedCandidateForMarket, setSelectedCandidateForMarket] = useState(null);
  const [editingMarketingEntry, setEditingMarketingEntry] = useState(null);
  const [historyCandidate, setHistoryCandidate] = useState(null);
  const [viewingResume, setViewingResume] = useState(null);

  // Data lists
  const [candidatesList, setCandidatesList] = useState([]);
  const [marketingEntries, setMarketingEntries] = useState([]);

  // Load all candidates and marketing submissions (Stable callback with NO dependency on backend state)
  const loadData = useCallback(async (backendInstance) => {
    const b = backendInstance || backendRef.current;
    if (!b) return;

    setIsLoading(true);
    try {
      // 1. Fetch candidates
      if (typeof b.getCandidates === 'function') {
        const cRes = await b.getCandidates().catch(() => null);
        if (cRes && cRes.error === 'False' && Array.isArray(cRes.data)) {
          setCandidatesList(cRes.data);
        }
      }

      // 2. Fetch marketing history
      if (typeof b.getMarketingHistory === 'function') {
        const mRes = await b.getMarketingHistory().catch(() => null);
        if (mRes && mRes.error === 'False' && Array.isArray(mRes.data)) {
          setMarketingEntries(mRes.data);
        }
      }
    } catch (err) {
      console.warn("Could not fetch marketing data from backend:", err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Init Backend once on mount
  useEffect(() => {
    let isMounted = true;
    (async () => {
      try {
        const b = await new Backend().init();
        if (isMounted) {
          backendRef.current = b;
          setBackend(b);
          await loadData(b);
        }
      } catch (err) {
        console.warn("Backend init error:", err);
        if (isMounted) setIsLoading(false);
      }
    })();
    return () => { isMounted = false; };
  }, [loadData]);

  // Handle Market Resume (Add Submission)
  const handleMarketResume = async (payload) => {
    if (backend && typeof backend.createMarketingEntry === 'function') {
      try {
        const res = await backend.createMarketingEntry(payload);
        if (res && res.error === 'False' && res.data) {
          setMarketingEntries(prev => [res.data, ...prev]);
          toast.success(`Resume for ${payload.candidateName} marketed on ${payload.platform}!`);
          return;
        }
      } catch (err) {
        console.warn("Backend market submission failed, updating local state:", err);
      }
    }

    const newEntry = {
      id: Date.now(),
      ...payload,
    };
    setMarketingEntries(prev => [newEntry, ...prev]);
    toast.success(`Resume for ${payload.candidateName} marketed on ${payload.platform}!`);
  };

  // Handle Update Marketing Submission
  const handleUpdateMarketing = async (updatedEntry) => {
    if (backend && typeof backend.editMarketingEntry === 'function') {
      try {
        const res = await backend.editMarketingEntry(updatedEntry);
        if (res && res.error === 'False' && res.data) {
          setMarketingEntries(prev => prev.map(m => (m.id === updatedEntry.id ? res.data : m)));
          toast.success('Marketing submission updated successfully!');
          return;
        }
      } catch (err) {
        console.warn("Backend update marketing failed, updating local state:", err);
      }
    }
    setMarketingEntries(prev => prev.map(m => (m.id === updatedEntry.id ? updatedEntry : m)));
    toast.success('Marketing submission updated successfully!');
  };

  // Handle Delete Marketing Submission
  const handleDeleteMarketing = async (entryId) => {
    if (backend && typeof backend.deleteMarketingEntry === 'function') {
      try {
        await backend.deleteMarketingEntry({ id: entryId });
      } catch (err) {
        console.warn("Backend delete marketing failed:", err);
      }
    }
    setMarketingEntries(prev => prev.filter(m => m.id !== entryId));
    toast.success('Marketing submission removed');
  };

  // Quick Cycle Status Handler
  const handleCycleStatus = async (id) => {
    const sequence = ['SUBMITTED', 'CLIENT_REVIEW', 'INTERVIEW_SCHEDULED', 'OFFER_EXTENDED', 'PLACED', 'REJECTED'];
    const target = marketingEntries.find(m => m.id === id);
    if (!target) return;

    const currentIndex = sequence.indexOf(target.status);
    const nextStatus = sequence[(currentIndex + 1) % sequence.length];

    const updated = { ...target, status: nextStatus };
    setMarketingEntries(prev => prev.map(m => (m.id === id ? updated : m)));
    toast.info(`Submission status updated to ${nextStatus}`);

    if (backend && typeof backend.editMarketingEntry === 'function') {
      try {
        await backend.editMarketingEntry({ id, status: nextStatus });
      } catch (err) {
        console.warn("Failed to sync status update to backend:", err);
      }
    }
  };

  // Filtered candidates
  const filteredCandidates = candidatesList.filter(cand => {
    const query = searchQuery.toLowerCase();
    const matchesSearch = (cand.name || '').toLowerCase().includes(query) ||
      (cand.candCode || '').toLowerCase().includes(query) ||
      (cand.role || '').toLowerCase().includes(query) ||
      (cand.skills || '').toLowerCase().includes(query);

    const matchesDept = deptFilter === 'ALL' || cand.dept === deptFilter;
    return matchesSearch && matchesDept;
  });

  // Filtered marketing history entries
  const filteredHistory = marketingEntries.filter(entry => {
    const query = searchQuery.toLowerCase();
    const matchesSearch = (entry.candidateName || '').toLowerCase().includes(query) ||
      (entry.candCode || '').toLowerCase().includes(query) ||
      (entry.clientName || '').toLowerCase().includes(query) ||
      (entry.jobTitle || '').toLowerCase().includes(query) ||
      (entry.marketedBy || '').toLowerCase().includes(query) ||
      (entry.platform || '').toLowerCase().includes(query);

    const matchesPlatform = platformFilter === 'ALL' || entry.platform === platformFilter;
    const matchesStatus = statusFilter === 'ALL' || entry.status === statusFilter;

    return matchesSearch && matchesPlatform && matchesStatus;
  });

  return (
    <div className="flex flex-col gap-4 animate-in fade-in duration-200">
      
      {/* ─── Top Header & Summary ───────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-purple-600 to-pink-600 text-white flex items-center justify-center shadow-md shrink-0">
            <Megaphone size={20} />
          </div>
          <div>
            <h1 className="text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
              <span>Resume Marketing & Submission Pipeline</span>
              <span className="text-xs px-2 py-0.5 rounded-full bg-purple-50 dark:bg-purple-950/60 text-purple-600 dark:text-purple-300 font-bold border border-purple-200 dark:border-purple-800">
                {marketingEntries.length} Submissions Logged
              </span>
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Market candidate resumes across job portals, vendor VMS channels, and track platform submission histories.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => loadData()}
            className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-purple-600 dark:hover:text-purple-400 hover:bg-slate-100 transition cursor-pointer"
            title="Refresh Marketing Records"
          >
            <RefreshCw size={15} className={isLoading ? 'animate-spin' : ''} />
          </button>

          <button
            onClick={() => {
              setSelectedCandidateForMarket(null);
              setIsMarketModalOpen(true);
            }}
            className="flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-700 hover:to-pink-700 text-white font-bold text-xs shadow-md shadow-purple-500/25 transition-all cursor-pointer"
          >
            <Send size={14} />
            <span>Market Candidate Resume</span>
          </button>
        </div>
      </div>

      {/* ─── Metric Cards ───────────────────────────────────────────── */}
      <MarketingStatsCards marketingEntries={marketingEntries} candidates={candidatesList} />

      {/* ─── Tab View Switcher & Search Bar ─────────────────────────── */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 bg-white dark:bg-slate-900 p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs">
        
        {/* Tab Buttons */}
        <div className="flex items-center gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('CANDIDATES')}
            className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
              activeTab === 'CANDIDATES'
                ? 'bg-white dark:bg-slate-900 text-purple-600 dark:text-purple-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Users size={14} />
            <span>Candidates to Market</span>
            <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-purple-100 dark:bg-purple-950 font-mono">
              {candidatesList.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('HISTORY')}
            className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
              activeTab === 'HISTORY'
                ? 'bg-white dark:bg-slate-900 text-purple-600 dark:text-purple-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <History size={14} />
            <span>Marketing History & Logs</span>
            <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-purple-100 dark:bg-purple-950 font-mono">
              {marketingEntries.length}
            </span>
          </button>
        </div>

        {/* Search Field */}
        <div className="relative flex-1">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder={
              activeTab === 'CANDIDATES'
                ? 'Search candidate pool by name, role, code, or key skills...'
                : 'Search marketing history by candidate, client, role, platform, or marketer...'
            }
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-900 dark:text-white focus:outline-hidden focus:ring-1 focus:ring-purple-500"
          />
        </div>

        {/* Filters according to active tab */}
        {activeTab === 'CANDIDATES' ? (
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
            {['ALL', 'Engineering & Tech', 'Design & UI/UX', 'Marketing', 'Sales & Growth', 'Human Resources'].map((dept) => (
              <button
                key={dept}
                onClick={() => setDeptFilter(dept)}
                className={`px-2.5 py-1 rounded-lg text-[10px] font-bold transition shrink-0 cursor-pointer ${
                  deptFilter === dept
                    ? 'bg-purple-600 text-white shadow-xs'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {dept === 'ALL' ? 'All Depts' : dept.split(' ')[0]}
              </button>
            ))}
          </div>
        ) : (
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
            {['ALL', 'LinkedIn', 'Dice', 'Indeed', 'Monster', 'ZipRecruiter', 'Client Direct'].map((plat) => (
              <button
                key={plat}
                onClick={() => setPlatformFilter(plat)}
                className={`px-2.5 py-1 rounded-lg text-[10px] font-bold transition shrink-0 cursor-pointer ${
                  platformFilter === plat
                    ? 'bg-purple-600 text-white shadow-xs'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {plat === 'ALL' ? 'All Channels' : plat}
              </button>
            ))}
          </div>
        )}

      </div>

      {/* ─── Main Tab Content ────────────────────────────────────────── */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          {activeTab === 'CANDIDATES' ? (
            /* TAB 1: Candidates to Market Table */
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 text-slate-400 uppercase font-semibold text-[10px]">
                  <th className="py-2.5 px-3">Candidate & Code</th>
                  <th className="py-2.5 px-3">Applied Role</th>
                  <th className="py-2.5 px-3">Skills</th>
                  <th className="py-2.5 px-3">Marketed Platforms</th>
                  <th className="py-2.5 px-3">Resume</th>
                  <th className="py-2.5 px-3 text-right">Marketing Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 font-medium text-[11px]">
                {isLoading ? (
                  <tr>
                    <td colSpan="6" className="py-12 text-center text-slate-400">
                      <div className="flex flex-col items-center justify-center gap-2">
                        <div className="w-6 h-6 rounded-full border-2 border-purple-600 border-t-transparent animate-spin" />
                        <span>Loading candidate pool...</span>
                      </div>
                    </td>
                  </tr>
                ) : filteredCandidates.length === 0 ? (
                  <tr>
                    <td colSpan="6" className="py-12 text-center text-slate-400 font-medium">
                      <Users size={24} className="mx-auto mb-2 text-slate-300 dark:text-slate-600" />
                      <p>No candidates found matching filter criteria.</p>
                    </td>
                  </tr>
                ) : (
                  filteredCandidates.map((candidate) => (
                    <CandidateMarketingRow
                      key={candidate.id}
                      candidate={candidate}
                      submissions={marketingEntries}
                      onMarketCandidate={(cand) => {
                        setSelectedCandidateForMarket(cand);
                        setIsMarketModalOpen(true);
                      }}
                      onViewHistory={(cand) => setHistoryCandidate(cand)}
                      onViewResume={(cand) => setViewingResume(cand)}
                    />
                  ))
                )}
              </tbody>
            </table>
          ) : (
            /* TAB 2: Master Marketing History Table */
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 text-slate-400 uppercase font-semibold text-[10px]">
                  <th className="py-2.5 px-3">Candidate</th>
                  <th className="py-2.5 px-3">Platform</th>
                  <th className="py-2.5 px-3">Client & Target Role</th>
                  <th className="py-2.5 px-3">Rate</th>
                  <th className="py-2.5 px-3">Marketed By / Date</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 font-medium text-[11px]">
                {isLoading ? (
                  <tr>
                    <td colSpan="7" className="py-12 text-center text-slate-400">
                      <div className="flex flex-col items-center justify-center gap-2">
                        <div className="w-6 h-6 rounded-full border-2 border-purple-600 border-t-transparent animate-spin" />
                        <span>Loading marketing history...</span>
                      </div>
                    </td>
                  </tr>
                ) : filteredHistory.length === 0 ? (
                  <tr>
                    <td colSpan="7" className="py-12 text-center text-slate-400 font-medium">
                      <History size={24} className="mx-auto mb-2 text-slate-300 dark:text-slate-600" />
                      <p>No marketing submissions recorded yet.</p>
                      <button
                        onClick={() => setIsMarketModalOpen(true)}
                        className="text-xs text-purple-600 dark:text-purple-400 font-bold hover:underline cursor-pointer mt-1"
                      >
                        + Market a candidate resume now
                      </button>
                    </td>
                  </tr>
                ) : (
                  filteredHistory.map((entry) => (
                    <MarketingRow
                      key={entry.id}
                      entry={entry}
                      onEditEntry={(item) => setEditingMarketingEntry(item)}
                      onCycleStatus={handleCycleStatus}
                    />
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* ─── Market Resume Modal ─────────────────────────────────────── */}
      <MarketResumeModal
        isOpen={isMarketModalOpen}
        onClose={() => {
          setIsMarketModalOpen(false);
          setSelectedCandidateForMarket(null);
        }}
        candidates={candidatesList}
        initialCandidate={selectedCandidateForMarket}
        onSubmitMarketing={handleMarketResume}
      />

      {/* ─── Edit Marketing Submission Modal ─────────────────────────── */}
      <EditMarketingModal
        isOpen={!!editingMarketingEntry}
        entry={editingMarketingEntry}
        onClose={() => setEditingMarketingEntry(null)}
        onUpdateMarketing={handleUpdateMarketing}
        onDeleteMarketing={handleDeleteMarketing}
      />

      {/* ─── Candidate Marketing History Modal ───────────────────────── */}
      <CandidateMarketingHistoryModal
        isOpen={!!historyCandidate}
        candidate={historyCandidate}
        marketingHistory={marketingEntries}
        onClose={() => setHistoryCandidate(null)}
        onEditEntry={(entry) => setEditingMarketingEntry(entry)}
      />

      {/* ─── Resume Preview Lightbox Modal ───────────────────────────── */}
      {viewingResume && (
        <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/80 backdrop-blur-xs p-4 animate-in fade-in duration-150">
          <div className="relative max-w-2xl w-full max-h-[90vh] bg-white dark:bg-slate-900 rounded-2xl overflow-hidden shadow-2xl flex flex-col border border-slate-200 dark:border-slate-800">
            <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-800">
              <h4 className="text-xs font-bold text-slate-900 dark:text-white">
                Resume: {viewingResume.name} ({viewingResume.role})
              </h4>
              <button
                onClick={() => setViewingResume(null)}
                className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
            <div className="p-4 overflow-auto flex items-center justify-center bg-slate-950/20 max-h-[75vh]">
              {viewingResume.resumeUrl ? (
                viewingResume.resumeUrl.startsWith('data:application/pdf') ? (
                  <iframe src={viewingResume.resumeUrl} className="w-full h-[65vh] rounded-lg" title="Resume" />
                ) : (
                  <img
                    src={viewingResume.resumeUrl}
                    alt="Resume"
                    className="max-h-[70vh] w-auto object-contain rounded-lg shadow-sm"
                  />
                )
              ) : (
                <p className="text-slate-400 text-xs">No resume attachment available.</p>
              )}
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
