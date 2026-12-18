import { FestivalCardDecor } from '../../Utils/Festival/Festival';
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { TrendingUp, Plus, Search, RefreshCw, Layers, Loader2, Calendar, Filter, X } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import Backend from '../../Backend/Backend';
import AddSalesModal from './AddSalesModal';
import SalesStatsCards from './SalesStatsCards';
import SalesRow from './SalesRow';
import FollowUpAlert, { daysUntil, ALERT_DAYS } from './FollowUps';
import { PaymentReceivedModal, uploadPaymentProof } from './PaymentProof';
import { currentSheetMonth, sheetTabs, sameSheet } from './salesMonths';
import NewCandidateModal, { isDealClosed } from './NewCandidate';
import { TargetWatcher } from '../Dashboard/SalesTargets';
import { useResumeUnsaved } from '../../Utils/keepUnsaved';
import { getCurrentUserTeam, isManagementType, isSalesUser } from '../../Utils/roles';
import MoveToPlacementModal, { canMoveToPlacement } from '../Users/MoveToPlacementModal';

export default function Sales() {
  const toast = useToast();

  const currentUserType = parseInt(localStorage.getItem('userType') || '0', 10);
  // Admin, HR, Managers and the Sales department work sales leads
  const canEditSales = isManagementType(currentUserType) || getCurrentUserTeam() === 'SALES';
  const salesStaff = isSalesUser(); // Sales department staff: no agreement or CV buttons
  const [activeMonth, setActiveMonth] = useState(currentSheetMonth); // opens on this month's sheet
  const [searchQuery, setSearchQuery] = useState('');
  const [feedbackFilter, setFeedbackFilter] = useState('ALL');
  const [visaFilter, setVisaFilter] = useState('ALL');
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  useResumeUnsaved('sale-new', () => setIsAddModalOpen(true));
  const [usersList, setUsersList] = useState([]);
  const [salesList, setSalesList] = useState([]);
  const [isLoadingSales, setIsLoadingSales] = useState(false);
  const [followKey, setFollowKey] = useState(0); // reloads the follow-up alert
  const [editingSale, setEditingSale] = useState(null); // entry open in the Edit form
  const [receivingSale, setReceivingSale] = useState(null); // entry open in the "Payment received" box
  const [placingSale, setPlacingSale] = useState(null); // entry being moved to Placement (Sales team, Managers, Admin)
  const placementAction = canMoveToPlacement() ? setPlacingSale : undefined;
  const [askCandidate, setAskCandidate] = useState(null); // entry that just became "Deal Closed / Signed"

  // Month sheets with their year: this month back to the oldest month that has entries, then Signed
  const monthTabs = useMemo(() => [...sheetTabs(salesList.map((s) => s.month)), 'Signed'], [salesList]);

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
  }, [loadUsersFromApi, loadSalesFromApi]);

  // Create New Sale in Database
  const handleAddSale = async (newSale) => {
    try {
      setIsLoadingSales(true);
      const backend = await new Backend().init();
      const res = await backend.createSale(newSale);
      if (res && res.error === 'False') {
        toast.success(res.message || `Sale record for ${newSale.candidateName} added successfully!`);
        setFollowKey((k) => k + 1);
        if (res.data) {
          setSalesList(prev => [res.data, ...prev]);
        }
        const fresh = await backend.getSales();
        if (fresh && fresh.error === 'False' && Array.isArray(fresh.data)) {
          setSalesList(fresh.data);
        }
        if (res.data?.id && isDealClosed(newSale.feedback)) setAskCandidate({ ...newSale, id: res.data.id });
        window.dispatchEvent(new Event('gbt-sales-changed'));
        return { id: res.data?.id || null };
      } else if (res?.duplicate) {
        // Same phone or email already in Sales: the form shows who and offers "Add anyway"
        toast.warning(res.message || 'This person is already in Sales');
        return { duplicates: Array.isArray(res.data) ? res.data : [] };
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
    const before = salesList.find(s => s.id === saleId);
    setSalesList(prev => prev.map(s => s.id === saleId ? { ...s, feedback: newFeedback } : s));
    try {
      const backend = await new Backend().init();
      const res = await backend.editSale({ id: saleId, feedback: newFeedback });
      if (res && res.error === 'False') {
        toast.info(`Stage updated to "${newFeedback}"`);
        window.dispatchEvent(new Event('gbt-sales-changed'));
        // Just signed: ask whether to add them as a new candidate
        if (before && isDealClosed(newFeedback) && !isDealClosed(before.feedback)) setAskCandidate({ ...before, feedback: newFeedback });
        // A closed deal needs no follow-up: clear an old date so it stops showing in reminders
        if (isDealClosed(newFeedback) && before?.followUpDate) {
          setSalesList(prev => prev.map(s => s.id === saleId ? { ...s, followUpDate: '' } : s));
          backend.editSale({ id: saleId, followUpDate: '' }).then(() => setFollowKey((k) => k + 1)).catch(() => { });
        }
      } else {
        toast.warning(res?.message || 'Failed to update stage on server');
      }
    } catch (e) {
      console.error('Update status error:', e);
    }
  };

  // Save the Edit form
  const handleSaveEdit = async (changes) => {
    const before = salesList.find(s => s.id === changes.id);
    try {
      const backend = await new Backend().init();
      const res = await backend.editSale(changes);
      if (res && res.error === 'False') {
        setSalesList(prev => prev.map(s => s.id === changes.id ? { ...s, ...changes } : s));
        toast.success(`${changes.candidateName || 'Sales record'} updated`);
        window.dispatchEvent(new Event('gbt-sales-changed'));
        if (isDealClosed(changes.feedback) && !isDealClosed(before?.feedback)) setAskCandidate({ ...before, ...changes });
        setFollowKey((k) => k + 1);
        const fresh = await backend.getSales();
        if (fresh && fresh.error === 'False' && Array.isArray(fresh.data)) setSalesList(fresh.data);
        return true;
      }
      toast.error(res?.message || 'Failed to save the changes');
      return false;
    } catch (e) {
      console.error('Edit sale error:', e);
      toast.error('Server error saving the changes');
      return false;
    }
  };

  // Upload proof of payment for an entry and show it on the row
  const saveProof = async (id, file) => {
    if (!file) return true;
    const r = await uploadPaymentProof(id, file);
    if (r?.error === 'False') {
      setSalesList(prev => prev.map(s => s.id === id ? { ...s, ...r.data } : s));
      return true;
    }
    toast.error(r?.message || 'Could not upload the payment proof');
    return false;
  };

  // "Payment received" box: amount, date and the proof
  const handlePaymentReceived = async (sale, { amount, date, file }) => {
    try {
      const backend = await new Backend().init();
      const res = await backend.editSale({ id: sale.id, paymentStatus: 'RECEIVED', paymentAmount: amount, paymentDate: date });
      if (!res || res.error !== 'False') { toast.error(res?.message || 'Failed to save the payment'); return false; }
      setSalesList(prev => prev.map(s => s.id === sale.id ? { ...s, paymentStatus: 'RECEIVED', paymentAmount: amount, paymentDate: date } : s));
      const proofOk = await saveProof(sale.id, file);
      toast.success(`Payment ${amount} received from ${sale.candidateName}${file && proofOk ? ' · proof saved' : ''}`);
      setFollowKey((k) => k + 1);
      return true;
    } catch (e) {
      console.error('Payment received error:', e);
      toast.error('Server error saving the payment');
      return false;
    }
  };

  // Next follow-up date of an entry (empty clears it)
  const handleFollowUpChange = async (saleId, date) => {
    setSalesList(prev => prev.map(s => s.id === saleId ? { ...s, followUpDate: date } : s));
    try {
      const backend = await new Backend().init();
      const res = await backend.editSale({ id: saleId, followUpDate: date || '' });
      if (res && res.error === 'False') {
        toast.info(date ? `Follow-up set for ${new Date(`${date}T00:00:00`).toLocaleDateString('en-US', { day: 'numeric', month: 'short' })}` : 'Follow-up date removed');
        setFollowKey((k) => k + 1);
      } else {
        toast.warning(res?.message || 'Failed to save the follow-up date');
      }
    } catch (e) {
      console.error('Update follow-up error:', e);
    }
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
      ? isDealClosed(sale.feedback)
      : (!sale.month ? activeMonth === currentSheetMonth() : sameSheet(sale.month, activeMonth));

    const matchesFeedback = feedbackFilter === 'ALL' || (feedbackFilter === 'PAYMENT_PENDING' ? sale.paymentStatus === 'PENDING' : (sale.feedback || '') === feedbackFilter);
    const matchesVisa = visaFilter === 'ALL' || (sale.visa || '') === visaFilter;

    return matchesSearch && matchesMonth && matchesFeedback && matchesVisa;
  })
    // Follow-ups due within 3 days (or late) go to the top, soonest first; the rest keep their order
    .map((sale, i) => {
      const f = daysUntil(sale.followUpDate);
      const p = sale.paymentStatus === 'PENDING' ? daysUntil(sale.paymentDate) : null;
      const both = [f, p].filter((x) => x !== null);
      return { sale, i, d: both.length ? Math.min(...both) : null };
    })
    .sort((a, b) => {
      const ad = a.d !== null && a.d <= ALERT_DAYS; const bd = b.d !== null && b.d <= ALERT_DAYS;
      if (ad !== bd) return ad ? -1 : 1;
      if (ad && bd && a.d !== b.d) return a.d - b.d;
      return a.i - b.i;
    })
    .map((x) => x.sale);

  const getMonthCount = (m) => {
    if (m === 'Signed') {
      return salesList.filter(s => isDealClosed(s.feedback)).length;
    }
    return salesList.filter(s => (s.month ? sameSheet(s.month, m) : m === currentSheetMonth())).length;
  };

  const hasActiveFilters = searchQuery || feedbackFilter !== 'ALL' || visaFilter !== 'ALL';

  // Phones (under 768px) get cards with big buttons; larger screens keep the table
  const [phone, setPhone] = useState(() => typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches);
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)');
    const on = () => setPhone(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  // cards are taller than table rows: show 30 at a time
  const [shown, setShown] = useState(30);
  useEffect(() => { setShown(30); }, [activeMonth, searchQuery, feedbackFilter, visaFilter]);

  return (
    // Desktop: the screen is exactly one window tall; the top card stays put and only the table rows scroll
    <div className="space-y-3 animate-in fade-in duration-150 md:h-full md:min-h-0 md:flex md:flex-col">
      
      {/* ─── Toolbar: title, search, filters and actions on one line ─────────────── */}
      {/* ─── Phones: purple card with the numbers, then search, filters and the month chips ─────────────── */}
      {phone && (
        <>
          <section className="relative overflow-hidden page-hero rounded-3xl sm:rounded-2xl bg-gradient-to-br from-brand-800 via-brand-plum to-brand-900 text-white px-5 py-5 sm:pt-5 sm:pb-3.5 shadow-lg shadow-brand-800/20">
<FestivalCardDecor />
            <span aria-hidden="true" className="pointer-events-none absolute -top-32 -right-16 w-[300px] h-[300px] rounded-full bg-white/[0.08]" />
            <div className="relative flex items-center gap-3">
              <div className="flex-1 min-w-0">
                <p className="text-[13px] font-bold uppercase tracking-wide text-white/70 truncate">Sales · {activeMonth}</p>
                <h1 className="text-[26px] leading-tight font-black truncate">{filteredSales.length} {filteredSales.length === 1 ? 'lead' : 'leads'}</h1>
              </div>
              <button type="button" onClick={loadSalesFromApi} disabled={isLoadingSales} aria-label="Refresh"
                className="w-10 h-10 rounded-xl bg-white/10 text-white flex items-center justify-center shrink-0 cursor-pointer"><RefreshCw size={18} className={isLoadingSales ? 'animate-spin' : ''} /></button>
            </div>
            <div className="relative mt-4"><SalesStatsCards hero sales={filteredSales} activeMonth={activeMonth} /></div>
            {canEditSales && (
              <button type="button" onClick={() => setIsAddModalOpen(true)}
                className="relative mt-3 w-full h-12 rounded-xl bg-white text-brand-800 text-[16px] font-black inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"><Plus size={19} /> Add sale</button>
            )}
          </section>

          <div className="relative">
            <Search size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input type="text" placeholder="Search name, phone, email, staff…" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} aria-label="Search sales records"
              className="keep-size w-full h-12 pl-11 pr-10 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#1e1c26] text-[16px] text-slate-900 dark:text-white placeholder-slate-400 outline-none focus:border-brand-800 focus:ring-2 focus:ring-brand-800/20" />
            {searchQuery && <button type="button" onClick={() => setSearchQuery('')} aria-label="Clear search" className="absolute right-1.5 top-1/2 -translate-y-1/2 w-9 h-9 flex items-center justify-center text-slate-400 cursor-pointer"><X size={17} /></button>}
          </div>
          <div className="flex gap-2">
            <select value={feedbackFilter} onChange={(e) => setFeedbackFilter(e.target.value)} aria-label="Filter by stage"
              className="keep-size flex-1 min-w-0 h-11 px-3 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#1e1c26] text-[15px] font-bold text-slate-800 dark:text-slate-100 outline-none cursor-pointer">
              <option value="ALL">All stages</option>
              <option value="PAYMENT_PENDING">Payment pending (unpaid)</option>
              <option value="Deal Closed / Signed">Deal Closed / Signed</option>
              <option value="Payment Pending">Stage: Payment Pending</option>
              <option value="Follow-up Scheduled">Follow-up Scheduled</option>
              <option value="Drop">Drop</option>
              <option value="Had call on Google meet/ $300-1000">Google Meet consultation</option>
              <option value="Company detail sent, $200">Quote sent ($200)</option>
              <option value="Company detail sent, $300/$500">Quote sent ($300/$500)</option>
              <option value="Voice Mail> Call Reschedule">Voicemail / reschedule</option>
              <option value="Not ready to pay anything/ do not call">Not ready / do not call</option>
            </select>
            <select value={visaFilter} onChange={(e) => setVisaFilter(e.target.value)} aria-label="Filter by visa"
              className="keep-size w-[116px] shrink-0 h-11 px-3 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#1e1c26] text-[15px] font-bold text-slate-800 dark:text-slate-100 outline-none cursor-pointer">
              <option value="ALL">All visas</option>
              {['USC', 'GC', 'H1B', 'OPT', 'CPT', 'TN'].map((v) => <option key={v} value={v}>{v}</option>)}
            </select>
            {hasActiveFilters && (
              <button type="button" onClick={() => { setSearchQuery(''); setFeedbackFilter('ALL'); setVisaFilter('ALL'); }}
                className="h-11 px-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 text-[14px] font-black whitespace-nowrap cursor-pointer">Reset</button>
            )}
          </div>
          <div className="-mx-3 px-3 flex items-center gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="tablist" aria-label="Month sheet">
            {monthTabs.map((tab) => {
              const count = getMonthCount(tab);
              const isActive = activeMonth === tab;
              return (
                <button key={tab} type="button" role="tab" aria-selected={isActive} onClick={() => setActiveMonth(tab)}
                  className={`h-9 px-3.5 rounded-full text-[14px] font-bold whitespace-nowrap flex items-center gap-1.5 shrink-0 cursor-pointer ${isActive ? 'bg-brand-800 text-white' : 'bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-200'}`}>
                  {tab}
                  {count > 0 && <span className={`text-[12px] px-1.5 rounded-full ${isActive ? 'bg-white/25' : 'bg-white dark:bg-white/10'}`}>{count}</span>}
                </button>
              );
            })}
          </div>
        </>
      )}

      <div className="bg-white dark:bg-slate-900 rounded-lg border border-slate-200/80 dark:border-slate-800/80 shadow-xs hidden md:block">
        <div className="flex flex-wrap items-center gap-2 px-3 py-2">
          <div className="flex items-center gap-2 mr-1">
            <span className="w-8 h-8 rounded-lg bg-purple-600 text-white hidden sm:flex items-center justify-center shrink-0"><TrendingUp size={17} aria-hidden="true" /></span>
            <h1 className="hidden sm:block text-[16px] font-bold text-slate-900 dark:text-white">Sales</h1>
            <span className="px-1.5 py-0.5 rounded-full text-[11px] font-bold bg-purple-500/10 text-purple-700 dark:text-purple-300" title="All records">{salesList.length}</span>
          </div>

          <div className="relative flex-1 min-w-[180px] max-w-sm">
            <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input
              type="text"
              placeholder="Search name, phone, email, staff…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              aria-label="Search sales records"
              className="w-full h-8 pl-8 pr-7 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[12px] text-slate-900 dark:text-white placeholder-slate-400 outline-none focus:ring-1 focus:ring-purple-500"
            />
            {searchQuery && (
              <button onClick={() => setSearchQuery('')} aria-label="Clear search" className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer">
                <X size={13} />
              </button>
            )}
          </div>

          <select value={feedbackFilter} onChange={(e) => setFeedbackFilter(e.target.value)} aria-label="Filter by stage" className="px-2 h-8 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-semibold outline-none cursor-pointer text-[12px]">
            <option value="ALL">All stages</option>
            <option value="PAYMENT_PENDING">Payment pending (unpaid)</option>
            <option value="Deal Closed / Signed">Deal Closed / Signed</option>
            <option value="Payment Pending">Stage: Payment Pending</option>
            <option value="Follow-up Scheduled">Follow-up Scheduled</option>
              <option value="Drop">Drop</option>
            <option value="Had call on Google meet/ $300-1000">Google Meet consultation</option>
            <option value="Company detail sent, $200">Quote sent ($200)</option>
            <option value="Company detail sent, $300/$500">Quote sent ($300/$500)</option>
            <option value="Voice Mail> Call Reschedule">Voicemail / reschedule</option>
            <option value="Not ready to pay anything/ do not call">Not ready / do not call</option>
          </select>
          <select value={visaFilter} onChange={(e) => setVisaFilter(e.target.value)} aria-label="Filter by visa" className="px-2 h-8 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-semibold outline-none cursor-pointer text-[12px]">
            <option value="ALL">All visas</option>
            {['USC', 'GC', 'H1B', 'OPT', 'CPT', 'TN'].map((v) => <option key={v} value={v}>{v}</option>)}
          </select>
          {hasActiveFilters && (
            <button onClick={() => { setSearchQuery(''); setFeedbackFilter('ALL'); setVisaFilter('ALL'); }}
              className="h-8 px-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 font-bold text-[12px] hover:bg-rose-100 cursor-pointer">
              Reset
            </button>
          )}

          <div className="flex items-center gap-1.5 ml-auto">
            <button onClick={loadSalesFromApi} disabled={isLoadingSales} title="Refresh" aria-label="Refresh"
              className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center cursor-pointer">
              <RefreshCw size={14} className={isLoadingSales ? 'animate-spin text-purple-600' : ''} />
            </button>
            {canEditSales && (
              <button onClick={() => setIsAddModalOpen(true)}
                className="h-8 px-3 rounded-lg bg-purple-600 hover:bg-purple-700 text-white font-bold text-[12px] flex items-center gap-1 cursor-pointer">
                <Plus size={15} /> Add sale
              </button>
            )}
          </div>
        </div>

        {/* Month sheets and the numbers for the open sheet */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-1.5 border-t border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-0.5 overflow-x-auto custom-scrollbar min-w-0" role="tablist" aria-label="Month sheet">
            {monthTabs.map(tab => {
              const count = getMonthCount(tab);
              const isActive = activeMonth === tab;
              return (
                <button key={tab} role="tab" aria-selected={isActive} onClick={() => setActiveMonth(tab)}
                  className={`h-7 px-2 rounded-md text-[12px] font-bold whitespace-nowrap flex items-center gap-1 cursor-pointer ${isActive ? 'bg-purple-600 text-white' : count ? 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800' : 'text-slate-400 dark:text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'}`}>
                  {tab}
                  {count > 0 && <span className={`text-[10px] px-1 rounded ${isActive ? 'bg-white/25' : 'bg-slate-200 dark:bg-slate-700'}`}>{count}</span>}
                </button>
              );
            })}
          </div>
          <div className="ml-auto">
            <SalesStatsCards sales={filteredSales} activeMonth={activeMonth} />
          </div>
        </div>
      </div>

      {/* ─── Follow-ups and payments due within 3 days ─────────────── */}
      <FollowUpAlert reloadKey={followKey} onOpen={(f) => { if (f.month) setActiveMonth(f.month); setFeedbackFilter('ALL'); setVisaFilter('ALL'); setSearchQuery(f.candidateName || ''); }} />

      {/* ─── Phones: one card per lead ─────────────── */}
      {phone && (
        <div className="space-y-3">
          {isLoadingSales ? (
            <p className="py-10 flex items-center justify-center gap-2 text-[15px] text-slate-500"><Loader2 size={18} className="animate-spin text-brand-800" /> Loading sales…</p>
          ) : filteredSales.length ? (
            <>
              {filteredSales.slice(0, shown).map((sale) => (
                <SalesRow card key={sale.id} sale={sale} canEdit={canEditSales} canEditClosed={[1, 3].includes(currentUserType)} showPaperwork={!salesStaff}
                  onStatusChange={handleStatusChange} onFollowUpChange={handleFollowUpChange} onEdit={setEditingSale} onPaymentReceived={setReceivingSale}
                  onAgreementChanged={(id, status, kind) => setSalesList(prev => prev.map(s => s.id === id ? { ...s, [kind === 'FINAL' ? 'finalAgreementStatus' : 'agreementStatus']: status } : s))}
                  pipelineStage={sale.pipelineStage} onPlacement={placementAction} />
              ))}
              {filteredSales.length > shown && (
                <button type="button" onClick={() => setShown((n) => n + 30)}
                  className="w-full h-12 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#1e1c26] text-[15px] font-black text-brand-800 dark:text-white whitespace-nowrap cursor-pointer">
                  Show more ({filteredSales.length - shown} left)
                </button>
              )}
              <p className="text-center text-[13px] text-slate-500">Showing {Math.min(shown, filteredSales.length)} of {filteredSales.length} in {activeMonth}</p>
            </>
          ) : (
            <div className="rounded-2xl border border-slate-200/80 dark:border-slate-700/70 bg-white dark:bg-[#1e1c26] px-5 py-10 text-center">
              <span className="mx-auto w-12 h-12 rounded-2xl bg-brand-800/10 text-brand-800 dark:bg-white/10 dark:text-white flex items-center justify-center"><TrendingUp size={24} /></span>
              <p className="mt-3 text-[17px] font-black text-slate-900 dark:text-white">No sales in {activeMonth}</p>
              <p className="mt-1 text-[14px] text-slate-500">{hasActiveFilters ? 'Try another search or filter.' : 'Tap "Add sale" to add the first one.'}</p>
            </div>
          )}
        </div>
      )}

      {/* ─── Sales Table ─────────────── */}
      <div className="bg-white dark:bg-slate-900 rounded-lg border border-slate-200/80 dark:border-slate-800/80 shadow-xs overflow-hidden hidden md:flex-1 md:min-h-[300px] md:flex md:flex-col">
        {/* The table scrolls inside its own box (window height, headings pinned), so the sideways scrollbar is
            always on screen instead of at the end of the page. Phones show cards and scroll with the page. */}
        <div className="w-full overflow-x-auto custom-scrollbar md:overflow-y-auto md:flex-1 md:min-h-0">
          <table className="mobile-cards sales-cards w-full text-left border-collapse">
            <thead className="md:sticky md:top-0 md:z-10">
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800 text-[10.5px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                {/* the name takes the spare width; the other columns keep to their content (no empty gap before the buttons) */}
                <th className="py-2 px-3 min-w-[200px]">Candidate</th>
                <th className="py-2 px-3 w-[1%] whitespace-nowrap">Rep / date</th>
                <th className="py-2 px-3 w-[1%] whitespace-nowrap">Contact</th>
                <th className="py-2 px-3 w-[1%] whitespace-nowrap">Stage</th>
                <th className="py-2 px-3 w-[1%] whitespace-nowrap">Follow-up</th>
                <th className="py-2 px-3 w-[1%] whitespace-nowrap text-right">Amount</th>
                <th className="py-2 pl-2 pr-4 w-[1%] text-right md:sticky md:right-0 bg-slate-50 dark:bg-slate-800"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 font-medium text-[11px]">
              {isLoadingSales ? (
                <tr>
                  <td colSpan="7" className="py-12 text-center text-slate-400">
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
                    canEditClosed={[1, 3].includes(currentUserType)} // Admin and Manager only
                    showPaperwork={!salesStaff}
                    onStatusChange={handleStatusChange}
                    onFollowUpChange={handleFollowUpChange}
                    onEdit={setEditingSale}
                    onPaymentReceived={setReceivingSale}
                    onAgreementChanged={(id, status, kind) => setSalesList(prev => prev.map(s => s.id === id ? { ...s, [kind === 'FINAL' ? 'finalAgreementStatus' : 'agreementStatus']: status } : s))}
                    pipelineStage={sale.pipelineStage}
                    onPlacement={placementAction}
                  />
                ))
              ) : (
                <tr>
                  <td colSpan="7" className="py-12 text-center text-slate-400">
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
      {/* a sales target level just reached: the celebration */}
      <TargetWatcher />
      {askCandidate && <NewCandidateModal sale={askCandidate} onClose={() => setAskCandidate(null)} onDone={() => setSalesList(prev => prev.map(s => s.id === askCandidate.id ? { ...s, agreementStatus: s.agreementStatus || 'DRAFT' } : s))} />}

      {placingSale && (
        <MoveToPlacementModal name={placingSale.candidateName || 'This candidate'} target={{ sale_id: placingSale.id }} onClose={() => setPlacingSale(null)}
          onMoved={() => setSalesList((prev) => prev.map((s) => (s.id === placingSale.id ? { ...s, pipelineStage: 'PLACED' } : s)))} />
      )}
      {receivingSale && (
        <PaymentReceivedModal sale={receivingSale} onClose={() => setReceivingSale(null)} onSave={(v) => handlePaymentReceived(receivingSale, v)} />
      )}

      <AddSalesModal
        isOpen={!!editingSale}
        sale={editingSale}
        onClose={() => setEditingSale(null)}
        onSaveEdit={handleSaveEdit}
        onSaveProof={saveProof}
        usersList={usersList}
      />

      <AddSalesModal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        onAddSale={handleAddSale}
        onSaveProof={saveProof}
        usersList={usersList}
      />

    </div>
  );
}
