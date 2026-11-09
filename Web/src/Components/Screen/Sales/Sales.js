import React, { useState, useEffect, useCallback } from 'react';
import { TrendingUp, Plus, Search, Download, RefreshCw, Layers, Loader2, Calendar, Filter, X } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import Backend from '../../Backend/Backend';
import AddSalesModal from './AddSalesModal';
import SalesStatsCards from './SalesStatsCards';
import SalesRow from './SalesRow';
import { getCurrentUserTeam, isManagementType } from '../../Utils/roles';

export default function Sales() {
  const toast = useToast();

  const currentUserType = parseInt(localStorage.getItem('userType') || '0', 10);
  // Admin, HR, Managers and the Sales department work sales leads
  const canEditSales = isManagementType(currentUserType) || getCurrentUserTeam() === 'SALES';
  const [pipelineByLead, setPipelineByLead] = useState({});

  // Which leads are already in the candidate pipeline (and at which step)
  const loadPipelineLinks = useCallback(async () => {
    const backend = await new Backend().init();
    const res = await backend.getPipeline();
    if (res && res.error === 'False') {
      const map = {};
      (res.data.candidates || []).forEach((c) => { if (c.sales_lead_id) map[c.sales_lead_id] = c.stage; });
      setPipelineByLead(map);
    }
  }, []);

  const handleSendToPipeline = async (sale) => {
    const backend = await new Backend().init();
    const res = await backend.createPipelineCandidate({ sales_lead_id: sale.id });
    if (res && res.error === 'False') {
      toast.success(`${sale.candidateName} added to the pipeline — open Pipeline to send them to Compliance`);
      loadPipelineLinks();
    } else {
      toast.error(res?.message || 'Could not add to pipeline');
    }
  };

  const [activeMonth, setActiveMonth] = useState('September');
  const [searchQuery, setSearchQuery] = useState('');
  const [feedbackFilter, setFeedbackFilter] = useState('ALL');
  const [visaFilter, setVisaFilter] = useState('ALL');
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [usersList, setUsersList] = useState([]);
  const [salesList, setSalesList] = useState([]);
  const [isLoadingSales, setIsLoadingSales] = useState(false);

  const monthTabs = [
    'September', 'August', 'July', 'June', 'May', 'April', 
    'March', 'Feb', 'Jan', 'Dec', 'Nov', 'Oct', 'Signed'
  ];

  // Load registered users & their linked accounts for sales rep mapping
  const loadUsersFromApi = useCallback(async () => {
    try {
      const backend = await new Backend().init();
      const res = await backend.getUsers();
      if (res && res.error === 'False' && Array.isArray(res.data)) {
        setUsersList(res.data);
      }
    } catch (e) {
      console.warn('Could not fetch users in Sales:', e);
    }
  }, []);

  // Load Sales Records from Database API
  const loadSalesFromApi = useCallback(async () => {
    setIsLoadingSales(true);
    try {
      const backend = await new Backend().init();
      const res = await backend.getSales();
      if (res && res.error === 'False' && Array.isArray(res.data)) {
        setSalesList(res.data);
      } else {
        setSalesList([]);
      }
    } catch (e) {
      console.error('Error fetching sales:', e);
      toast.error('Unable to connect to database for sales records');
    } finally {
      setIsLoadingSales(false);
    }
  }, []);

  useEffect(() => {
    loadUsersFromApi();
    loadSalesFromApi();
    loadPipelineLinks();
  }, [loadUsersFromApi, loadSalesFromApi, loadPipelineLinks]);

  // Create New Sale in Database
  const handleAddSale = async (newSale) => {
    try {
      setIsLoadingSales(true);
      const backend = await new Backend().init();
      const res = await backend.createSale(newSale);
      if (res && res.error === 'False') {
        toast.success(res.message || `Sale record for ${newSale.candidateName} added successfully!`);
        if (res.data) {
          setSalesList(prev => [res.data, ...prev]);
        }
        const fresh = await backend.getSales();
        if (fresh && fresh.error === 'False' && Array.isArray(fresh.data)) {
          setSalesList(fresh.data);
        }
        return true;
      } else {
        toast.error(res?.message || 'Failed to save sales record to database');
        return false;
      }
    } catch (e) {
      console.error('Create Sale Error:', e);
      toast.error('Server error creating sales record');
      return false;
    } finally {
      setIsLoadingSales(false);
    }
  };

  // Update Sale Status / Feedback in Database
  const handleStatusChange = async (saleId, newFeedback) => {
    setSalesList(prev => prev.map(s => s.id === saleId ? { ...s, feedback: newFeedback } : s));
    try {
      const backend = await new Backend().init();
      const res = await backend.editSale({ id: saleId, feedback: newFeedback });
      if (res && res.error === 'False') {
        toast.info(`Stage updated to "${newFeedback}"`);
      } else {
        toast.warning(res?.message || 'Failed to update stage on server');
      }
    } catch (e) {
      console.error('Update status error:', e);
    }
  };

  // Export Sales to CSV
  const handleExportCSV = () => {
    const headers = ['Date', 'Sales Rep', 'Call By', 'LinkedIn ID', 'Candidate Name', 'Job Role', 'Visa', 'Contact Number', 'Feedback', 'LinkedIn Profile URL', 'Email', 'Amount', 'Notes'];
    const rows = filteredSales.map(s => [
      `"${s.date || ''}"`,
      `"${s.leadBy || ''}"`,
      `"${s.callBy || ''}"`,
      `"${s.linkedInId || ''}"`,
      `"${s.candidateName || s.name || ''}"`,
      `"${s.jobRole || s.service || ''}"`,
      `"${s.visa || ''}"`,
      `"${s.contactNumber || s.phone || ''}"`,
      `"${s.feedback || ''}"`,
      `"${s.linkedInUrl || ''}"`,
      `"${s.email || ''}"`,
      `"${s.amount || ''}"`,
      `"${(s.notes || '').replace(/"/g, '""')}"`
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map(e => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `Sales_Records_${activeMonth}_2026.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast.success(`Exported ${filteredSales.length} records to CSV!`);
  };

  // Filter logic
  const filteredSales = salesList.filter(sale => {
    const query = searchQuery.toLowerCase();
    const matchesSearch = 
      (sale.candidateName || sale.name || '').toLowerCase().includes(query) ||
      (sale.jobRole || sale.service || '').toLowerCase().includes(query) ||
      (sale.leadBy || '').toLowerCase().includes(query) ||
      (sale.callBy || '').toLowerCase().includes(query) ||
      (sale.linkedInId || '').toLowerCase().includes(query) ||
      (sale.contactNumber || sale.phone || '').includes(query) ||
      (sale.email || '').toLowerCase().includes(query);

    const matchesMonth = activeMonth === 'Signed' 
      ? (sale.feedback || '').toLowerCase().includes('signed') || (sale.feedback || '').toLowerCase().includes('closed')
      : (!sale.month || sale.month === activeMonth);

    const matchesFeedback = feedbackFilter === 'ALL' || (sale.feedback || '') === feedbackFilter;
    const matchesVisa = visaFilter === 'ALL' || (sale.visa || '') === visaFilter;

    return matchesSearch && matchesMonth && matchesFeedback && matchesVisa;
  });

  const getMonthCount = (m) => {
    if (m === 'Signed') {
      return salesList.filter(s => (s.feedback || '').toLowerCase().includes('signed') || (s.feedback || '').toLowerCase().includes('closed')).length;
    }
    return salesList.filter(s => s.month === m || (!s.month && m === 'September')).length;
  };

  const hasActiveFilters = searchQuery || feedbackFilter !== 'ALL' || visaFilter !== 'ALL';

  return (
    <div className="space-y-4 animate-in fade-in duration-150">
      
      {/* ─── Top Header Section ─────────────── */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800/80 shadow-xs">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-gradient-to-tr from-purple-600 via-indigo-600 to-pink-500 text-white shadow-md shadow-purple-500/20 shrink-0">
            <TrendingUp size={24} />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold text-slate-900 dark:text-white tracking-tight">
                Sales Management
              </h1>
              <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-purple-500/10 dark:bg-purple-500/20 text-purple-600 dark:text-purple-400 border border-purple-500/20">
                {salesList.length} Total Records
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Live candidate outreach, caller roster, and sales pipeline tracker
            </p>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
          <button
            onClick={loadSalesFromApi}
            disabled={isLoadingSales}
            title="Refresh from Database"
            className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-semibold text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <RefreshCw size={14} className={isLoadingSales ? 'animate-spin text-purple-600' : ''} />
            <span className="hidden sm:inline">Refresh</span>
          </button>

          <button
            onClick={handleExportCSV}
            title="Export CSV"
            className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-semibold text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Download size={14} />
            <span>Export CSV</span>
          </button>

          {canEditSales && (
            <button
              onClick={() => setIsAddModalOpen(true)}
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-purple-600 via-indigo-600 to-pink-600 hover:from-purple-700 hover:to-pink-700 text-white font-bold text-xs shadow-md shadow-purple-500/25 flex items-center gap-1.5 transition-all cursor-pointer"
            >
              <Plus size={16} />
              <span>Add New Sale</span>
            </button>
          )}
        </div>
      </div>

      {/* ─── Metric Cards ─────────────── */}
      <SalesStatsCards sales={filteredSales} activeMonth={activeMonth} />

      {/* ─── Month Navigation Tabs (Clean Attendance Segmented Pill Style) ─────────────── */}
      <div className="bg-white dark:bg-slate-900 p-2 rounded-2xl border border-slate-200/80 dark:border-slate-800/80 shadow-xs">
        <div className="flex items-center gap-1 overflow-x-auto custom-scrollbar pb-1 sm:pb-0">
          {monthTabs.map(tab => {
            const count = getMonthCount(tab);
            const isActive = activeMonth === tab;
            return (
              <button
                key={tab}
                onClick={() => setActiveMonth(tab)}
                className={`px-3.5 py-1.5 rounded-xl font-bold text-xs whitespace-nowrap transition-all flex items-center gap-1.5 cursor-pointer ${
                  isActive
                    ? 'bg-purple-600 text-white shadow-md shadow-purple-500/25'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <span>{tab}</span>
                <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-black ${
                  isActive 
                    ? 'bg-white/20 text-white' 
                    : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                }`}>
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* ─── Filter & Search Bar ─────────────── */}
      <div className="bg-white dark:bg-slate-900 p-3 sm:p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800/80 shadow-xs flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
        <div className="relative w-full sm:w-80">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Search candidate, role, staff, phone..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white placeholder-slate-400 outline-none focus:ring-1 focus:ring-purple-500 font-medium"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
            >
              <X size={12} />
            </button>
          )}
        </div>

        {/* Filters */}
        <div className="flex items-center gap-2 w-full sm:w-auto flex-wrap sm:flex-nowrap justify-end">
          {/* Feedback Filter */}
          <div className="flex items-center gap-1">
            <span className="text-slate-400 font-semibold text-[11px]">Stage:</span>
            <select
              value={feedbackFilter}
              onChange={(e) => setFeedbackFilter(e.target.value)}
              className="px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-semibold outline-none cursor-pointer"
            >
              <option value="ALL">All Stages</option>
              <option value="Deal Closed / Signed">Deal Closed / Signed</option>
              <option value="Had call on Google meet/ $300-1000">Google Meet Consultation</option>
              <option value="Company detail sent, $200">Quote Sent ($200)</option>
              <option value="Company detail sent, $300/$500">Quote Sent ($300/$500)</option>
              <option value="Voice Mail> Call Reschedule">Voicemail / Reschedule</option>
              <option value="Not ready to pay anything/ do not call">Not Ready / Do Not Call</option>
            </select>
          </div>

          {/* Visa Filter */}
          <div className="flex items-center gap-1">
            <span className="text-slate-400 font-semibold text-[11px]">Visa:</span>
            <select
              value={visaFilter}
              onChange={(e) => setVisaFilter(e.target.value)}
              className="px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-semibold outline-none cursor-pointer"
            >
              <option value="ALL">All Visas</option>
              <option value="USC">USC</option>
              <option value="GC">GC</option>
              <option value="H1B">H1B</option>
              <option value="OPT">OPT</option>
              <option value="CPT">CPT</option>
              <option value="TN">TN</option>
            </select>
          </div>

          {hasActiveFilters && (
            <button
              onClick={() => {
                setSearchQuery('');
                setFeedbackFilter('ALL');
                setVisaFilter('ALL');
              }}
              className="px-2.5 py-1.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 font-bold hover:bg-rose-100 transition-colors"
            >
              Reset
            </button>
          )}
        </div>
      </div>

      {/* ─── Sales Table ─────────────── */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800/80 shadow-xs overflow-hidden">
        <div className="w-full overflow-hidden">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                <th className="py-2.5 px-3">Candidate & Role</th>
                <th className="py-2.5 px-3">Sales Rep & Date</th>
                <th className="py-2.5 px-3">Contact & Channels</th>
                <th className="py-2.5 px-3 w-[220px]">Pipeline Stage</th>
                <th className="py-2.5 px-3 text-right">Amount</th>
                <th className="py-2.5 px-3 text-right">Pipeline</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 font-medium text-[11px]">
              {isLoadingSales ? (
                <tr>
                  <td colSpan="6" className="py-12 text-center text-slate-400">
                    <div className="flex flex-col items-center justify-center gap-2">
                      <Loader2 size={24} className="animate-spin text-purple-600" />
                      <span className="text-xs font-semibold">Loading sales records from database...</span>
                    </div>
                  </td>
                </tr>
              ) : filteredSales.length > 0 ? (
                filteredSales.map(sale => (
                  <SalesRow
                    key={sale.id}
                    sale={sale}
                    canEdit={canEditSales}
                    onStatusChange={handleStatusChange}
                    pipelineStage={pipelineByLead[sale.id]}
                    onSendToPipeline={canEditSales ? handleSendToPipeline : null}
                  />
                ))
              ) : (
                <tr>
                  <td colSpan="6" className="py-12 text-center text-slate-400">
                    <div className="flex flex-col items-center justify-center gap-2">
                      <div className="p-3 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-400">
                        <TrendingUp size={24} />
                      </div>
                      <p className="text-sm font-bold text-slate-700 dark:text-slate-300">
                        No sales records found for {activeMonth}
                      </p>
                      <p className="text-xs text-slate-400">
                        {hasActiveFilters ? 'Try changing your search query or filters' : 'Click "Add New Sale" above to record candidate outreach'}
                      </p>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Table Footer */}
        <div className="px-4 py-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 bg-slate-50/50 dark:bg-slate-800/20">
          <span>
            Showing <strong className="text-slate-900 dark:text-white font-bold">{filteredSales.length}</strong> of{' '}
            <strong className="text-slate-900 dark:text-white font-bold">{salesList.length}</strong> records
          </span>
          <span className="font-medium text-slate-400">
            Sheet Tab: <span className="text-purple-600 dark:text-purple-400 font-bold">{activeMonth}</span>
          </span>
        </div>
      </div>

      {/* ─── Add Sales Record Modal ─────────────── */}
      <AddSalesModal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        onAddSale={handleAddSale}
        usersList={usersList}
      />

    </div>
  );
}
