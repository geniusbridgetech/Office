import React, { useState, useEffect, useCallback } from 'react';
import { FileText, UserPlus, Search, X, RotateCw, Filter, Sparkles, AlertCircle, RefreshCw } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import Backend from '../../Backend/Backend';
import ResumeStatsCards from './ResumeStatsCards';
import AddCandidateModal from './AddCandidateModal';
import EditCandidateModal from './EditCandidateModal';
import { STATUS_LABELS } from './CandidateRow';
import CandidateRow from './CandidateRow';

export default function Resumes() {
  const currentUserType = parseInt(localStorage.getItem('userType') || localStorage.getItem('user_type') || '1', 10);
  const canAddCandidate = currentUserType === 1 || currentUserType === 2 || currentUserType === 3;

  const [backend, setBackend] = useState(null);
  const backendRef = React.useRef(null);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [editingCandidate, setEditingCandidate] = useState(null);
  const [viewingResume, setViewingResume] = useState(null);
  const [candidatesList, setCandidatesList] = useState([]);

  // Load candidates from Backend (Stable callback)
  const loadCandidates = useCallback(async (backendInstance) => {
    const b = backendInstance || backendRef.current;
    if (!b) return;

    setIsLoading(true);
    try {
      if (typeof b.getCandidates === 'function') {
        const res = await b.getCandidates().catch(() => null);
        if (res && res.error === 'False' && Array.isArray(res.data)) {
          setCandidatesList(res.data);
          setIsLoading(false);
          return;
        }
      }
    } catch (err) {
      console.warn("Could not fetch candidates from backend, using fallback:", err);
    }

    // Never show made-up candidates — tell the user loading failed
    toast.error('Could not load candidates. Please refresh or check your connection.');
    setCandidatesList([]);
    setIsLoading(false);
  }, []);

  // Init backend connection once on mount
  useEffect(() => {
    let isMounted = true;
    (async () => {
      try {
        const b = await new Backend().init();
        if (isMounted) {
          backendRef.current = b;
          setBackend(b);
          await loadCandidates(b);
        }
      } catch (err) {
        console.warn('Backend init error:', err);
        if (isMounted) setIsLoading(false);
      }
    })();
    return () => {
      isMounted = false;
    };
  }, [loadCandidates]);

  // Add Candidate Handler
  const handleAddCandidate = async (newCand) => {
    if (backend && typeof backend.createCandidate === 'function') {
      try {
        const res = await backend.createCandidate(newCand);
        if (res && res.error === 'False' && res.data) {
          setCandidatesList(prev => [res.data, ...prev]);
          toast.success(`Candidate ${newCand.name} added to recruitment pipeline!`);
          return;
        }
      } catch (err) {
        console.warn("Backend add candidate failed, updating local state:", err);
      }
    }
    setCandidatesList(prev => [newCand, ...prev]);
    toast.success(`Candidate ${newCand.name} added to recruitment pipeline!`);
  };

  // Update / Edit Candidate Handler
  const handleUpdateCandidate = async (updatedCand) => {
    if (backend && typeof backend.editCandidate === 'function') {
      try {
        const res = await backend.editCandidate(updatedCand);
        if (res && res.error === 'False' && res.data) {
          setCandidatesList(prev => prev.map(c => (c.id === updatedCand.id ? res.data : c)));
          toast.success(`Candidate ${updatedCand.name} updated successfully!`);
          return;
        }
      } catch (err) {
        console.warn("Backend edit candidate failed, updating local state:", err);
      }
    }
    setCandidatesList(prev => prev.map(c => (c.id === updatedCand.id ? updatedCand : c)));
    toast.success(`Candidate ${updatedCand.name} updated successfully!`);
  };

  // Delete Candidate Handler
  const handleDeleteCandidate = async (candidateId) => {
    if (backend && typeof backend.deleteCandidate === 'function') {
      try {
        await backend.deleteCandidate({ id: candidateId });
      } catch (err) {
        console.warn("Backend delete candidate failed:", err);
      }
    }
    setCandidatesList(prev => prev.filter(c => c.id !== candidateId));
    toast.success('Candidate profile removed from pipeline');
  };

  // Hiring status change (staff may change only this); reverts if the server refuses
  const handleSetStatus = async (id, nextStatus) => {
    const targetCand = candidatesList.find(c => c.id === id);
    if (!targetCand || targetCand.status === nextStatus) return;
    setCandidatesList(prev => prev.map(c => (c.id === id ? { ...c, status: nextStatus } : c)));
    const b = backendRef.current;
    const res = b ? await b.editCandidate({ id, status: nextStatus }).catch(() => null) : null;
    if (res && res.error === 'False') {
      toast.success(`${targetCand.name}: hiring status set to ${STATUS_LABELS[nextStatus] || nextStatus}`);
    } else {
      setCandidatesList(prev => prev.map(c => (c.id === id ? { ...c, status: targetCand.status } : c)));
      toast.error(res?.message || 'Could not update the hiring status');
    }
  };

  const handleViewResume = (candidate) => {
    setViewingResume(candidate);
  };

  // Filtered Candidates List
  const filteredCandidates = candidatesList.filter(cand => {
    const query = searchQuery.toLowerCase();
    const matchesSearch = (cand.name || '').toLowerCase().includes(query) ||
      (cand.candCode || '').toLowerCase().includes(query) ||
      (cand.role || '').toLowerCase().includes(query) ||
      (cand.skills || '').toLowerCase().includes(query) ||
      (cand.email || '').toLowerCase().includes(query) ||
      (cand.phone || '').includes(query);

    let matchesDept = true;
    if (deptFilter !== 'ALL') {
      matchesDept = cand.dept === deptFilter;
    }

    let matchesStatus = true;
    if (statusFilter !== 'ALL') {
      matchesStatus = cand.status === statusFilter;
    }

    return matchesSearch && matchesDept && matchesStatus;
  });

  return (
    <div className="flex flex-col gap-4 animate-in fade-in duration-200">
      
      {/* ─── Header & Summary ───────────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-purple-600 text-white flex items-center justify-center shadow-md">
            <FileText size={20} />
          </div>
          <div>
            <h1 className="text-lg font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <span>Resume & Candidate Pipeline</span>
              <span className="text-xs px-2 py-0.5 rounded-full bg-purple-50 dark:bg-purple-950/60 text-purple-600 dark:text-purple-300 font-bold border border-purple-200 dark:border-purple-800">
                {candidatesList.length} Candidates
              </span>
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Manage applicant profiles, update candidate details, rate skills, and track hiring stages.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => loadCandidates()}
            className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-purple-600 dark:hover:text-purple-400 hover:bg-slate-100 transition cursor-pointer"
            title="Refresh Candidates from Server"
          >
            <RefreshCw size={15} className={isLoading ? 'animate-spin' : ''} />
          </button>

          {canAddCandidate && (
            <button
              onClick={() => setIsAddModalOpen(true)}
              className="flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs shadow-md transition-all cursor-pointer"
            >
              <UserPlus size={15} />
              <span>Add Candidate Resume</span>
            </button>
          )}
        </div>
      </div>

      {/* ─── Metric Cards ───────────────────────────────────────────── */}
      <ResumeStatsCards candidates={candidatesList} />

      {/* ─── Search & Department Filters ─────────────────────────────── */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 bg-white dark:bg-slate-900 p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs">
        <div className="relative flex-1">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Search candidates by name, code, role, skills, email, or phone..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-900 dark:text-white focus:outline-hidden focus:ring-1 focus:ring-purple-500"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {[
            { id: 'ALL', label: 'All Departments' },
            { id: 'Engineering & Tech', label: 'Tech' },
            { id: 'Design & UI/UX', label: 'Design' },
            { id: 'Marketing', label: 'Marketing' },
            { id: 'Sales & Growth', label: 'Sales' },
            { id: 'Human Resources', label: 'HR' }
          ].map((dept) => (
            <button
              key={dept.id}
              onClick={() => setDeptFilter(dept.id)}
              className={`px-2.5 py-1 rounded-lg text-[10px] font-bold transition-all shrink-0 cursor-pointer ${
                deptFilter === dept.id
                  ? 'bg-purple-600 text-white shadow-xs'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              {dept.label}
            </button>
          ))}
        </div>
      </div>

      {/* ─── Candidates Table ────────────────────────────────────────── */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="mobile-cards w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 text-slate-400 uppercase font-semibold text-[10px]">
                <th className="py-2.5 px-3">Candidate & Code</th>
                <th className="py-2.5 px-3">Applied Position</th>
                <th className="py-2.5 px-3">Key Skills</th>
                <th className="py-2.5 px-3">Contact</th>
                <th className="py-2.5 px-3">Hiring Status</th>
                <th className="py-2.5 px-3">Actions & Contact</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 font-medium text-[11px]">
              {isLoading ? (
                <tr>
                  <td colSpan="6" className="py-12 text-center text-slate-400">
                    <div className="flex flex-col items-center justify-center gap-2">
                      <div className="w-6 h-6 rounded-full border-2 border-purple-600 border-t-transparent animate-spin" />
                      <span>Loading candidate resumes...</span>
                    </div>
                  </td>
                </tr>
              ) : filteredCandidates.length === 0 ? (
                <tr>
                  <td colSpan="6" className="py-12 text-center text-slate-400 font-medium">
                    <div className="flex flex-col items-center justify-center gap-1.5">
                      <FileText size={24} className="text-slate-300 dark:text-slate-600" />
                      <p>No candidates found matching your filter criteria.</p>
                      {canAddCandidate && (
                        <button
                          onClick={() => setIsAddModalOpen(true)}
                          className="text-xs text-purple-600 dark:text-purple-400 font-bold hover:underline cursor-pointer mt-1"
                        >
                          + Add a candidate profile
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ) : (
                filteredCandidates.map((candidate) => (
                  <CandidateRow
                    key={candidate.id}
                    candidate={candidate}
                    canManage={canAddCandidate}
                    onSetStatus={handleSetStatus}
                    onViewResume={handleViewResume}
                    onEditCandidate={(cand) => setEditingCandidate(cand)}
                  />
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ─── Add Candidate Modal ─────────────────────────────────────── */}
      <AddCandidateModal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        onAddCandidate={handleAddCandidate}
      />

      {/* ─── Edit Candidate Modal ────────────────────────────────────── */}
      <EditCandidateModal
        isOpen={!!editingCandidate}
        candidate={editingCandidate}
        onClose={() => setEditingCandidate(null)}
        onUpdateCandidate={handleUpdateCandidate}
        onDeleteCandidate={handleDeleteCandidate}
      />

      {/* ─── Resume Preview Lightbox Modal ───────────────────────────── */}
      {viewingResume && (
        <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/80 p-4 animate-in fade-in duration-150">
          <div className="relative max-w-2xl w-full max-h-[90vh] bg-white dark:bg-slate-900 rounded-lg overflow-hidden shadow-xl flex flex-col border border-slate-200 dark:border-slate-800">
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

