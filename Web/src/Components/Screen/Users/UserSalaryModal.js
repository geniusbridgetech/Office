import React, { useState, useEffect, useCallback, useId } from 'react';
import { createPortal } from 'react-dom';
import { 
  X, 
  DollarSign, 
  CreditCard, 
  Calendar, 
  UploadCloud, 
  FileText, 
  CheckCircle2, 
  AlertCircle, 
  Clock, 
  Save, 
  Plus, 
  Trash2, 
  TrendingUp, 
  Building, 
  FileCheck,
  Check, 
  ArrowRight,
  ShieldCheck,
  Percent,
  Calculator,
  Printer,
  ChevronRight,
  Sparkles,
  Loader2
} from 'lucide-react';
import * as pdfjsLib from 'pdfjs-dist';
import { useToast } from '../../context/ToastContext';
import Backend from '../../Backend/Backend';

// Configure pdfjs worker if available
try {
  if (pdfjsLib && !pdfjsLib.GlobalWorkerOptions.workerSrc) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjsLib.version || '3.11.174'}/pdf.worker.min.js`;
  }
} catch (e) {
  // worker fallback handled inline
}

export default function UserSalaryModal({ isOpen, onClose, user, onSalaryUpdated }) {
  const toast = useToast();
  const fileInputId = useId();

  const [activeTab, setActiveTab] = useState('salary'); // 'salary' | 'attendance' | 'payslip'
  const [isLoading, setIsLoading] = useState(false);
  const [isParsingPdf, setIsParsingPdf] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  // Salary Form State
  const [salaryForm, setSalaryForm] = useState({
    base_salary: 0,
    hourly_rate: 0,
    hra: 0,
    da: 0,
    special_allowance: 0,
    bonus: 0,
    pf_deduction: 0,
    tax_deduction: 0,
    other_deductions: 0,
    net_salary: 0,
    payment_cycle: 'monthly',
    bank_name: '',
    bank_account: '',
    bank_ifsc: '',
    upi_id: '',
    pan_no: '',
    effective_date: new Date().toISOString().split('T')[0],
    notes: ''
  });

  // Attendance State
  const currentYear = new Date().getFullYear();
  const currentMonth = new Date().getMonth() + 1;
  const [selectedMonth, setSelectedMonth] = useState(currentMonth);
  const [selectedYear, setSelectedYear] = useState(currentYear);
  const [attendanceRecords, setAttendanceRecords] = useState([]);
  const [newAttendanceDate, setNewAttendanceDate] = useState(new Date().toISOString().split('T')[0]);
  const [newPunchIn, setNewPunchIn] = useState('09:30');
  const [newPunchOut, setNewPunchOut] = useState('18:30');
  const [newStatus, setNewStatus] = useState('Present');

  // Load User's saved Salary Details and Attendance
  const fetchUserSalaryAndAttendance = useCallback(async () => {
    if (!user || !user.id) return;
    setIsLoading(true);
    try {
      const backend = await new Backend().init();
      
      // Fetch Salary
      const salaryRes = await backend.getUserSalary({ user_id: user.id });
      if (salaryRes && salaryRes.error === 'False' && salaryRes.data) {
        setSalaryForm(prev => ({
          ...prev,
          ...salaryRes.data,
          base_salary: parseFloat(salaryRes.data.base_salary) || 0,
          hourly_rate: parseFloat(salaryRes.data.hourly_rate) || 0,
          hra: parseFloat(salaryRes.data.hra) || 0,
          da: parseFloat(salaryRes.data.da) || 0,
          special_allowance: parseFloat(salaryRes.data.special_allowance) || 0,
          bonus: parseFloat(salaryRes.data.bonus) || 0,
          pf_deduction: parseFloat(salaryRes.data.pf_deduction) || 0,
          tax_deduction: parseFloat(salaryRes.data.tax_deduction) || 0,
          other_deductions: parseFloat(salaryRes.data.other_deductions) || 0,
          net_salary: parseFloat(salaryRes.data.net_salary) || 0,
          effective_date: salaryRes.data.effective_date ? salaryRes.data.effective_date.split('T')[0] : prev.effective_date
        }));
      }

      // Fetch Attendance
      const attRes = await backend.getUserAttendance({
        user_id: user.id,
        month: selectedMonth,
        year: selectedYear
      });
      if (attRes && attRes.error === 'False' && Array.isArray(attRes.data)) {
        setAttendanceRecords(attRes.data);
      }
    } catch (err) {
      console.error('Error loading salary or attendance:', err);
    } finally {
      setIsLoading(false);
    }
  }, [user, selectedMonth, selectedYear]);

  useEffect(() => {
    if (isOpen && user) {
      fetchUserSalaryAndAttendance();
    }
  }, [isOpen, user, fetchUserSalaryAndAttendance]);

  // Recalculate Net Salary whenever salary components change
  useEffect(() => {
    const base = parseFloat(salaryForm.base_salary) || 0;
    const hra = parseFloat(salaryForm.hra) || 0;
    const da = parseFloat(salaryForm.da) || 0;
    const special = parseFloat(salaryForm.special_allowance) || 0;
    const bonus = parseFloat(salaryForm.bonus) || 0;
    
    const gross = base + hra + da + special + bonus;

    const pf = parseFloat(salaryForm.pf_deduction) || 0;
    const tax = parseFloat(salaryForm.tax_deduction) || 0;
    const other = parseFloat(salaryForm.other_deductions) || 0;
    const totalDeductions = pf + tax + other;

    const computedNet = Math.max(0, gross - totalDeductions);
    const hourly = base > 0 ? parseFloat((base / (26 * 8)).toFixed(2)) : 0;

    setSalaryForm(prev => ({
      ...prev,
      net_salary: computedNet,
      hourly_rate: prev.hourly_rate > 0 && prev.hourly_rate !== parseFloat((prev.base_salary / (26 * 8)).toFixed(2)) 
        ? prev.hourly_rate 
        : hourly
    }));
  }, [
    salaryForm.base_salary,
    salaryForm.hra,
    salaryForm.da,
    salaryForm.special_allowance,
    salaryForm.bonus,
    salaryForm.pf_deduction,
    salaryForm.tax_deduction,
    salaryForm.other_deductions
  ]);

  // Save Salary Configuration
  const handleSaveSalary = async (e) => {
    if (e) e.preventDefault();
    if (!user || !user.id) return;
    setIsSaving(true);
    try {
      const backend = await new Backend().init();
      const res = await backend.saveUserSalary({
        ...salaryForm,
        user_id: user.id
      });
      if (res && res.error === 'False') {
        toast.success(`Salary structure saved for @${user.username}!`);
        if (onSalaryUpdated) onSalaryUpdated();
      } else {
        toast.error(res?.message || 'Failed to save salary details');
      }
    } catch (err) {
      console.error('Save salary error:', err);
      toast.error('Network error saving salary');
    } finally {
      setIsSaving(false);
    }
  };

  // Helper to extract text from PDF using PDF.js client-side
  const extractTextFromPdf = async (file) => {
    const arrayBuffer = await file.arrayBuffer();
    const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
    let fullText = '';
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const textContent = await page.getTextContent();
      const pageText = textContent.items.map(item => item.str).join(' ');
      fullText += pageText + '\n';
    }
    return fullText;
  };

  // Handle PDF Upload from Biometric Punch Machine
  const handlePunchPdfUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsParsingPdf(true);
    toast.info(`Reading punch machine report "${file.name}"...`);

    try {
      let extractedText = '';
      let base64Data = '';

      // Try client-side extraction first
      try {
        extractedText = await extractTextFromPdf(file);
      } catch (clientErr) {
        console.warn('Client PDF extract failed, falling back to server parser:', clientErr);
      }

      // Convert to base64 for server parser
      const reader = new FileReader();
      const base64Promise = new Promise((resolve) => {
        reader.onload = () => resolve(reader.result);
        reader.readAsDataURL(file);
      });
      base64Data = await base64Promise;

      const backend = await new Backend().init();
      const parseRes = await backend.parsePunchPdf({
        user_id: user.id,
        raw_text: extractedText,
        pdf_base64: base64Data,
        target_month: selectedMonth,
        target_year: selectedYear
      });

      if (parseRes && parseRes.error === 'False' && parseRes.data?.records) {
        const newRecords = parseRes.data.records;
        toast.success(`Extracted ${newRecords.length} daily attendance logs from PDF!`);
        
        // Merge with existing records without duplicates
        setAttendanceRecords(prev => {
          const map = new Map();
          prev.forEach(r => map.set(r.attendance_date, r));
          newRecords.forEach(r => map.set(r.attendance_date, r));
          return Array.from(map.values()).sort((a, b) => b.attendance_date.localeCompare(a.attendance_date));
        });
      } else {
        toast.warning(parseRes?.message || 'Could not find attendance rows in PDF. Try manual entry.');
      }
    } catch (err) {
      console.error('PDF upload/parse error:', err);
      toast.error('Failed to parse punch machine PDF');
    } finally {
      setIsParsingPdf(false);
      if (e.target) e.target.value = '';
    }
  };

  // Save All Attendance Records to Database Table `user_attendance`
  const handleSaveAttendanceToDb = async () => {
    if (!user || !user.id || attendanceRecords.length === 0) {
      toast.warning('No attendance records to save.');
      return;
    }
    setIsSaving(true);
    try {
      const backend = await new Backend().init();
      const res = await backend.saveUserAttendance({
        user_id: user.id,
        records: attendanceRecords
      });
      if (res && res.error === 'False') {
        toast.success(`Saved ${attendanceRecords.length} day-by-day attendance logs to database!`);
        fetchUserSalaryAndAttendance();
      } else {
        toast.error(res?.message || 'Failed to save attendance records');
      }
    } catch (err) {
      console.error('Save attendance error:', err);
      toast.error('Error saving attendance records');
    } finally {
      setIsSaving(false);
    }
  };

  // Add Manual Single Day Attendance Row
  const handleAddManualDay = () => {
    if (!newAttendanceDate) {
      toast.warning('Please select a date.');
      return;
    }

    let diffHours = '09:00';
    if (newPunchIn && newPunchOut && newPunchOut !== '--:--') {
      try {
        const [h1, m1] = newPunchIn.split(':').map(Number);
        const [h2, m2] = newPunchOut.split(':').map(Number);
        let diffMins = (h2 * 60 + m2) - (h1 * 60 + m1);
        if (diffMins < 0) diffMins += 24 * 60;
        const hours = Math.floor(diffMins / 60);
        const mins = diffMins % 60;
        diffHours = `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
      } catch (e) { }
    }

    const newRecord = {
      attendance_date: newAttendanceDate,
      punch_in: newPunchIn,
      punch_out: newPunchOut,
      total_hours: diffHours,
      status: newStatus,
      source: 'MANUAL'
    };

    setAttendanceRecords(prev => {
      const filtered = prev.filter(r => r.attendance_date !== newAttendanceDate);
      return [newRecord, ...filtered].sort((a, b) => b.attendance_date.localeCompare(a.attendance_date));
    });

    toast.info(`Added attendance entry for ${newAttendanceDate}`);
  };

  // Delete an attendance entry
  const handleDeleteAttendanceRow = (dateToDelete) => {
    setAttendanceRecords(prev => prev.filter(r => r.attendance_date !== dateToDelete));
    toast.info(`Removed entry for ${dateToDelete}`);
  };

  // Change single row status
  const handleStatusChange = (date, newStat) => {
    setAttendanceRecords(prev => prev.map(r => r.attendance_date === date ? { ...r, status: newStat } : r));
  };

  // Attendance Calculations
  const totalDaysCount = attendanceRecords.length;
  const presentDays = attendanceRecords.filter(r => r.status === 'Present').length;
  const halfDays = attendanceRecords.filter(r => r.status === 'Half Day').length;
  const absentDays = attendanceRecords.filter(r => r.status === 'Absent').length;
  const lateDays = attendanceRecords.filter(r => r.status === 'Late').length;
  const holidayDays = attendanceRecords.filter(r => r.status === 'Holiday' || r.status === 'Leave').length;

  // Working days in month (standard 26 or total records)
  const totalWorkingDaysInMonth = 26;
  const effectivePresentDays = presentDays + (halfDays * 0.5) + holidayDays;
  const dailyWage = salaryForm.base_salary > 0 ? (salaryForm.base_salary / totalWorkingDaysInMonth) : 0;
  const calculatedPayableBase = dailyWage * effectivePresentDays;
  const estimatedGrossPayable = calculatedPayableBase + (parseFloat(salaryForm.hra) || 0) + (parseFloat(salaryForm.bonus) || 0);
  const totalDeductions = (parseFloat(salaryForm.pf_deduction) || 0) + (parseFloat(salaryForm.tax_deduction) || 0) + (parseFloat(salaryForm.other_deductions) || 0);
  const estimatedNetPayable = Math.max(0, estimatedGrossPayable - totalDeductions);

  if (!isOpen || !user) return null;

  return createPortal(
    <div className="fixed inset-0 z-[99999] flex items-center justify-center p-3 sm:p-4 bg-black/65 backdrop-blur-xs overflow-y-auto animate-in fade-in duration-150">
      <div className="bg-white dark:bg-slate-900 w-full max-w-4xl rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden my-auto max-h-[92vh]">
        
        {/* ─── Modal Header ────────────────────────────────────────── */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50/70 dark:bg-slate-800/50">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-emerald-600 to-teal-500 text-white flex items-center justify-center font-black text-sm shadow-md shadow-emerald-500/20">
              <DollarSign size={20} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white">
                  Salary & Punch Attendance
                </h2>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20">
                  {user.name || user.username}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Manage wage breakdown, bank payout info, and punch machine day-by-day attendance logs.
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* ─── Tabs Navigation ─────────────────────────────────────── */}
        <div className="flex items-center gap-2 px-5 pt-3 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <button
            onClick={() => setActiveTab('salary')}
            className={`flex items-center gap-2 pb-2.5 px-3 text-xs font-bold border-b-2 transition-all cursor-pointer ${
              activeTab === 'salary'
                ? 'border-emerald-600 text-emerald-600 dark:border-emerald-400 dark:text-emerald-400'
                : 'border-transparent text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <CreditCard size={14} />
            <span>1. Salary & Bank Structure</span>
          </button>

          <button
            onClick={() => setActiveTab('attendance')}
            className={`flex items-center gap-2 pb-2.5 px-3 text-xs font-bold border-b-2 transition-all cursor-pointer ${
              activeTab === 'attendance'
                ? 'border-emerald-600 text-emerald-600 dark:border-emerald-400 dark:text-emerald-400'
                : 'border-transparent text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <Clock size={14} />
            <span>2. Punch Machine PDF & Daily Logs</span>
            {attendanceRecords.length > 0 && (
              <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-emerald-500 text-white font-mono">
                {attendanceRecords.length}
              </span>
            )}
          </button>

          <button
            onClick={() => setActiveTab('payslip')}
            className={`flex items-center gap-2 pb-2.5 px-3 text-xs font-bold border-b-2 transition-all cursor-pointer ${
              activeTab === 'payslip'
                ? 'border-emerald-600 text-emerald-600 dark:border-emerald-400 dark:text-emerald-400'
                : 'border-transparent text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <Calculator size={14} />
            <span>3. Pay Slip & Calculated Payout</span>
          </button>
        </div>

        {/* ─── Tab 1: Salary Structure & Bank Form ──────────────────── */}
        {activeTab === 'salary' && (
          <form onSubmit={handleSaveSalary} className="p-5 overflow-y-auto space-y-5 flex-1">
            
            {/* Quick Summary Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="p-3.5 rounded-xl bg-gradient-to-tr from-emerald-500/10 to-teal-500/10 border border-emerald-500/20">
                <div className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 uppercase tracking-wider">
                  Net Monthly In-Hand
                </div>
                <div className="text-2xl font-black text-slate-900 dark:text-white mt-1">
                  ₹{Number(salaryForm.net_salary || 0).toLocaleString('en-IN')}
                </div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Calculated Gross minus Deductions
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                  Base CTC Salary
                </div>
                <div className="text-xl font-extrabold text-slate-900 dark:text-white mt-1">
                  ₹{Number(salaryForm.base_salary || 0).toLocaleString('en-IN')}
                </div>
                <div className="text-[10px] text-slate-400 mt-0.5">
                  Effective from {salaryForm.effective_date || 'N/A'}
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                  Estimated Hourly Rate
                </div>
                <div className="text-xl font-extrabold text-slate-900 dark:text-white mt-1">
                  ₹{Number(salaryForm.hourly_rate || 0).toLocaleString('en-IN')}/hr
                </div>
                <div className="text-[10px] text-slate-400 mt-0.5">
                  Based on standard 26 days × 8 hrs
                </div>
              </div>
            </div>

            {/* Earnings / Components */}
            <div>
              <h3 className="text-xs font-black uppercase tracking-wider text-slate-400 dark:text-slate-500 mb-2 flex items-center gap-1.5">
                <TrendingUp size={13} className="text-emerald-500" />
                <span>Earnings & Allowances</span>
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Monthly Base Salary (₹) *
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="100"
                    value={salaryForm.base_salary}
                    onChange={(e) => setSalaryForm({ ...salaryForm, base_salary: e.target.value })}
                    className="w-full px-3 py-2 text-xs font-bold rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-emerald-500 outline-none"
                    placeholder="e.g. 35000"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    HRA (House Rent) (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="50"
                    value={salaryForm.hra}
                    onChange={(e) => setSalaryForm({ ...salaryForm, hra: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-emerald-500 outline-none"
                    placeholder="e.g. 5000"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Dearness Allowance (DA) (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="50"
                    value={salaryForm.da}
                    onChange={(e) => setSalaryForm({ ...salaryForm, da: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-emerald-500 outline-none"
                    placeholder="e.g. 2000"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Special Allowance (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="50"
                    value={salaryForm.special_allowance}
                    onChange={(e) => setSalaryForm({ ...salaryForm, special_allowance: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-emerald-500 outline-none"
                    placeholder="e.g. 3000"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Bonus / Incentives (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="50"
                    value={salaryForm.bonus}
                    onChange={(e) => setSalaryForm({ ...salaryForm, bonus: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-emerald-500 outline-none"
                    placeholder="e.g. 2500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Payment Cycle
                  </label>
                  <select
                    value={salaryForm.payment_cycle}
                    onChange={(e) => setSalaryForm({ ...salaryForm, payment_cycle: e.target.value })}
                    className="w-full px-3 py-2 text-xs font-bold rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-emerald-500 outline-none"
                  >
                    <option value="monthly">Monthly Salary</option>
                    <option value="weekly">Weekly Payout</option>
                    <option value="hourly">Hourly Contract</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Deductions */}
            <div>
              <h3 className="text-xs font-black uppercase tracking-wider text-slate-400 dark:text-slate-500 mb-2 flex items-center gap-1.5">
                <Percent size={13} className="text-rose-500" />
                <span>Statutory & Other Deductions</span>
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    PF (Provident Fund) (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="50"
                    value={salaryForm.pf_deduction}
                    onChange={(e) => setSalaryForm({ ...salaryForm, pf_deduction: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-rose-500 outline-none"
                    placeholder="e.g. 1800"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    TDS / Professional Tax (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="50"
                    value={salaryForm.tax_deduction}
                    onChange={(e) => setSalaryForm({ ...salaryForm, tax_deduction: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-rose-500 outline-none"
                    placeholder="e.g. 200"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Other Deductions (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="50"
                    value={salaryForm.other_deductions}
                    onChange={(e) => setSalaryForm({ ...salaryForm, other_deductions: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-rose-500 outline-none"
                    placeholder="e.g. 0"
                  />
                </div>
              </div>
            </div>

            {/* Bank Details */}
            <div>
              <h3 className="text-xs font-black uppercase tracking-wider text-slate-400 dark:text-slate-500 mb-2 flex items-center gap-1.5">
                <Building size={13} className="text-blue-500" />
                <span>Bank Account & Payout Details</span>
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Bank Name
                  </label>
                  <input
                    type="text"
                    value={salaryForm.bank_name}
                    onChange={(e) => setSalaryForm({ ...salaryForm, bank_name: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none"
                    placeholder="e.g. HDFC Bank / SBI"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Account Number
                  </label>
                  <input
                    type="text"
                    value={salaryForm.bank_account}
                    onChange={(e) => setSalaryForm({ ...salaryForm, bank_account: e.target.value })}
                    className="w-full px-3 py-2 text-xs font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none"
                    placeholder="e.g. 50100492819401"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    IFSC Code
                  </label>
                  <input
                    type="text"
                    value={salaryForm.bank_ifsc}
                    onChange={(e) => setSalaryForm({ ...salaryForm, bank_ifsc: e.target.value.toUpperCase() })}
                    className="w-full px-3 py-2 text-xs font-mono uppercase rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none"
                    placeholder="e.g. HDFC0001234"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    UPI ID
                  </label>
                  <input
                    type="text"
                    value={salaryForm.upi_id}
                    onChange={(e) => setSalaryForm({ ...salaryForm, upi_id: e.target.value.toLowerCase() })}
                    className="w-full px-3 py-2 text-xs font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none"
                    placeholder="e.g. user@okhdfcbank"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    PAN Card Number
                  </label>
                  <input
                    type="text"
                    value={salaryForm.pan_no}
                    onChange={(e) => setSalaryForm({ ...salaryForm, pan_no: e.target.value.toUpperCase() })}
                    className="w-full px-3 py-2 text-xs font-mono uppercase rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none"
                    placeholder="e.g. ABCDE1234F"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Effective Start Date
                  </label>
                  <input
                    type="date"
                    value={salaryForm.effective_date}
                    onChange={(e) => setSalaryForm({ ...salaryForm, effective_date: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                </div>
              </div>
            </div>

            {/* Notes */}
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Appraisal / Special Remarks
              </label>
              <textarea
                rows={2}
                value={salaryForm.notes}
                onChange={(e) => setSalaryForm({ ...salaryForm, notes: e.target.value })}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-emerald-500 outline-none"
                placeholder="e.g. Annual hike 15% effective Q3, confirmed by Director."
              />
            </div>

            {/* Submit Action */}
            <div className="pt-2 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="flex items-center gap-2 px-5 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white text-xs font-bold shadow-lg shadow-emerald-500/25 transition-all cursor-pointer disabled:opacity-50"
              >
                {isSaving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                <span>Save Salary Configuration</span>
              </button>
            </div>
          </form>
        )}

        {/* ─── Tab 2: Punch Machine Attendance & PDF Parser ─────────── */}
        {activeTab === 'attendance' && (
          <div className="p-5 overflow-y-auto space-y-4 flex-1">
            
            {/* Upload PDF Box */}
            <div className="p-4 rounded-2xl bg-gradient-to-br from-purple-500/5 via-indigo-500/5 to-pink-500/5 border-2 border-dashed border-purple-500/30 dark:border-purple-500/20 text-center relative">
              <input
                id={fileInputId}
                type="file"
                accept=".pdf,.csv,.txt"
                onChange={handlePunchPdfUpload}
                disabled={isParsingPdf}
                className="hidden"
              />
              
              <div className="flex flex-col items-center justify-center gap-2">
                <div className="w-12 h-12 rounded-2xl bg-purple-100 dark:bg-purple-950/60 text-purple-600 dark:text-purple-400 flex items-center justify-center shadow-inner">
                  {isParsingPdf ? <Loader2 size={24} className="animate-spin" /> : <UploadCloud size={24} />}
                </div>

                <div>
                  <h3 className="text-sm font-black text-slate-900 dark:text-white">
                    Upload Biometric Punch Machine Attendance (PDF / CSV)
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto mt-0.5">
                    Select the exported monthly or weekly PDF from your office biometric machine (eSSL, Realtime, ZKTeco). All day-by-day punches will be extracted automatically.
                  </p>
                </div>

                <label
                  htmlFor={fileInputId}
                  className="mt-1 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold shadow-md shadow-purple-600/25 transition-all cursor-pointer"
                >
                  <FileText size={14} />
                  <span>Choose Punch Machine PDF</span>
                </label>
              </div>
            </div>

            {/* Attendance Overview Stats */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/60 text-center">
                <div className="text-[10px] font-bold text-slate-400 uppercase">Total Logged</div>
                <div className="text-lg font-black text-slate-900 dark:text-white mt-0.5">{totalDaysCount} Days</div>
              </div>
              <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-center">
                <div className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 uppercase">Present</div>
                <div className="text-lg font-black text-emerald-600 dark:text-emerald-400 mt-0.5">{presentDays}</div>
              </div>
              <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-center">
                <div className="text-[10px] font-bold text-amber-600 dark:text-amber-400 uppercase">Half Day</div>
                <div className="text-lg font-black text-amber-600 dark:text-amber-400 mt-0.5">{halfDays}</div>
              </div>
              <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-center">
                <div className="text-[10px] font-bold text-rose-600 dark:text-rose-400 uppercase">Absent</div>
                <div className="text-lg font-black text-rose-600 dark:text-rose-400 mt-0.5">{absentDays}</div>
              </div>
              <div className="p-2.5 rounded-xl bg-blue-500/10 border border-blue-500/20 text-center col-span-2 sm:col-span-1">
                <div className="text-[10px] font-bold text-blue-600 dark:text-blue-400 uppercase">Late / Short</div>
                <div className="text-lg font-black text-blue-600 dark:text-blue-400 mt-0.5">{lateDays}</div>
              </div>
            </div>

            {/* Quick Add Manual Day */}
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700 flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-slate-700 dark:text-slate-300">Quick Add:</span>
              <input
                type="date"
                value={newAttendanceDate}
                onChange={(e) => setNewAttendanceDate(e.target.value)}
                className="px-2 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white outline-none"
              />
              <div className="flex items-center gap-1">
                <span className="text-[11px] text-slate-400">In:</span>
                <input
                  type="time"
                  value={newPunchIn}
                  onChange={(e) => setNewPunchIn(e.target.value)}
                  className="px-2 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white outline-none"
                />
              </div>
              <div className="flex items-center gap-1">
                <span className="text-[11px] text-slate-400">Out:</span>
                <input
                  type="time"
                  value={newPunchOut}
                  onChange={(e) => setNewPunchOut(e.target.value)}
                  className="px-2 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white outline-none"
                />
              </div>
              <select
                value={newStatus}
                onChange={(e) => setNewStatus(e.target.value)}
                className="px-2 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-bold outline-none"
              >
                <option value="Present">Present</option>
                <option value="Half Day">Half Day</option>
                <option value="Absent">Absent</option>
                <option value="Late">Late</option>
                <option value="Holiday">Holiday</option>
                <option value="Leave">Leave</option>
              </select>
              <button
                type="button"
                onClick={handleAddManualDay}
                className="flex items-center gap-1 px-3 py-1 bg-slate-900 dark:bg-white text-white dark:text-slate-900 rounded-lg text-xs font-bold hover:opacity-90 transition-opacity cursor-pointer ml-auto"
              >
                <Plus size={13} />
                <span>Add Record</span>
              </button>
            </div>

            {/* Attendance Table */}
            <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="max-h-60 overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="sticky top-0 bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 text-[10px] uppercase font-bold tracking-wider z-10">
                    <tr>
                      <th className="py-2 px-3">Date</th>
                      <th className="py-2 px-3">Punch In</th>
                      <th className="py-2 px-3">Punch Out</th>
                      <th className="py-2 px-3">Total Duration</th>
                      <th className="py-2 px-3">Status</th>
                      <th className="py-2 px-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {attendanceRecords.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-6 text-center text-slate-400">
                          No attendance records found. Upload a punch machine PDF or add days manually above.
                        </td>
                      </tr>
                    ) : (
                      attendanceRecords.map((row) => (
                        <tr key={row.attendance_date} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                          <td className="py-2 px-3 font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                            <Calendar size={12} className="text-purple-500" />
                            <span>{row.attendance_date}</span>
                          </td>
                          <td className="py-2 px-3 font-mono text-slate-600 dark:text-slate-300">
                            {row.punch_in || '--:--'}
                          </td>
                          <td className="py-2 px-3 font-mono text-slate-600 dark:text-slate-300">
                            {row.punch_out || '--:--'}
                          </td>
                          <td className="py-2 px-3 font-mono font-bold text-slate-700 dark:text-slate-200">
                            {row.total_hours || '00:00'}
                          </td>
                          <td className="py-2 px-3">
                            <select
                              value={row.status}
                              onChange={(e) => handleStatusChange(row.attendance_date, e.target.value)}
                              className={`px-2 py-0.5 rounded-md text-[10.5px] font-bold border outline-none cursor-pointer ${
                                row.status === 'Present'
                                  ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 border-emerald-500/30'
                                  : row.status === 'Half Day'
                                  ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-600 border-amber-500/30'
                                  : row.status === 'Absent'
                                  ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-600 border-rose-500/30'
                                  : 'bg-blue-50 dark:bg-blue-950/40 text-blue-600 border-blue-500/30'
                              }`}
                            >
                              <option value="Present">Present</option>
                              <option value="Half Day">Half Day</option>
                              <option value="Absent">Absent</option>
                              <option value="Late">Late</option>
                              <option value="Holiday">Holiday</option>
                              <option value="Leave">Leave</option>
                            </select>
                          </td>
                          <td className="py-2 px-3 text-right">
                            <button
                              type="button"
                              onClick={() => handleDeleteAttendanceRow(row.attendance_date)}
                              className="p-1 text-slate-400 hover:text-rose-500 transition-colors cursor-pointer"
                              title="Delete Row"
                            >
                              <Trash2 size={13} />
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Save Attendance To Database Button */}
            <div className="pt-2 flex items-center justify-between">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {attendanceRecords.length} day-by-day records ready in memory
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={handleSaveAttendanceToDb}
                  disabled={isSaving || attendanceRecords.length === 0}
                  className="flex items-center gap-2 px-5 py-2 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white text-xs font-bold shadow-lg shadow-purple-500/25 transition-all cursor-pointer disabled:opacity-50"
                >
                  {isSaving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                  <span>Save Attendance To Database</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ─── Tab 3: Pay Slip & Calculated Payout ─────────────────── */}
        {activeTab === 'payslip' && (
          <div className="p-5 overflow-y-auto space-y-4 flex-1">
            <div className="p-5 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-sm space-y-4">
              
              {/* Slip Header */}
              <div className="flex items-start justify-between border-b border-slate-100 dark:border-slate-700 pb-4">
                <div>
                  <h3 className="text-base font-black text-slate-900 dark:text-white">
                    GeniusBridgeTech Office Management
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Monthly Salary & Attendance Pay Voucher
                  </p>
                </div>
                <div className="text-right">
                  <div className="text-xs font-bold text-purple-600 dark:text-purple-400">
                    Month: {new Date(selectedYear, selectedMonth - 1).toLocaleString('default', { month: 'long' })} {selectedYear}
                  </div>
                  <div className="text-[10px] text-slate-400 font-mono">
                    User ID: #{user.id}
                  </div>
                </div>
              </div>

              {/* Employee & Bank Meta Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div>
                  <span className="text-slate-400 text-[10px] uppercase font-bold block">Employee Name</span>
                  <span className="font-bold text-slate-800 dark:text-slate-200">{user.name || user.username}</span>
                </div>
                <div>
                  <span className="text-slate-400 text-[10px] uppercase font-bold block">Username / Role</span>
                  <span className="font-mono text-purple-600 font-bold">@{user.username}</span>
                </div>
                <div>
                  <span className="text-slate-400 text-[10px] uppercase font-bold block">Bank & Account</span>
                  <span className="font-mono text-slate-800 dark:text-slate-200">
                    {salaryForm.bank_name || 'N/A'} {salaryForm.bank_account ? `(${salaryForm.bank_account.slice(-4)})` : ''}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 text-[10px] uppercase font-bold block">Attendance Recorded</span>
                  <span className="font-bold text-emerald-600">{effectivePresentDays} Days / {totalWorkingDaysInMonth} Days</span>
                </div>
              </div>

              {/* Breakdown Table */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                {/* Gross Earnings */}
                <div className="p-3.5 rounded-xl bg-emerald-50/60 dark:bg-emerald-950/20 border border-emerald-500/20 space-y-2">
                  <div className="text-xs font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                    Earnings Breakdown
                  </div>
                  <div className="flex justify-between text-xs text-slate-600 dark:text-slate-300">
                    <span>Base Payable ({effectivePresentDays} Present Days)</span>
                    <span className="font-bold font-mono">₹{calculatedPayableBase.toFixed(2)}</span>
                  </div>
                  {salaryForm.hra > 0 && (
                    <div className="flex justify-between text-xs text-slate-600 dark:text-slate-300">
                      <span>House Rent Allowance (HRA)</span>
                      <span className="font-mono font-bold">₹{salaryForm.hra}</span>
                    </div>
                  )}
                  {salaryForm.bonus > 0 && (
                    <div className="flex justify-between text-xs text-slate-600 dark:text-slate-300">
                      <span>Bonus / Incentive</span>
                      <span className="font-mono font-bold">₹{salaryForm.bonus}</span>
                    </div>
                  )}
                  <div className="border-t border-emerald-200 dark:border-emerald-800/60 pt-2 flex justify-between text-xs font-black text-emerald-800 dark:text-emerald-200">
                    <span>Total Gross Earnings</span>
                    <span className="font-mono">₹{estimatedGrossPayable.toFixed(2)}</span>
                  </div>
                </div>

                {/* Deductions */}
                <div className="p-3.5 rounded-xl bg-rose-50/60 dark:bg-rose-950/20 border border-rose-500/20 space-y-2">
                  <div className="text-xs font-black uppercase tracking-wider text-rose-700 dark:text-rose-300">
                    Deductions Breakdown
                  </div>
                  <div className="flex justify-between text-xs text-slate-600 dark:text-slate-300">
                    <span>Provident Fund (PF)</span>
                    <span className="font-mono font-bold">₹{salaryForm.pf_deduction || 0}</span>
                  </div>
                  <div className="flex justify-between text-xs text-slate-600 dark:text-slate-300">
                    <span>TDS / Professional Tax</span>
                    <span className="font-mono font-bold">₹{salaryForm.tax_deduction || 0}</span>
                  </div>
                  <div className="flex justify-between text-xs text-slate-600 dark:text-slate-300">
                    <span>Other Deductions</span>
                    <span className="font-mono font-bold">₹{salaryForm.other_deductions || 0}</span>
                  </div>
                  <div className="border-t border-rose-200 dark:border-rose-800/60 pt-2 flex justify-between text-xs font-black text-rose-800 dark:text-rose-200">
                    <span>Total Deductions</span>
                    <span className="font-mono">₹{totalDeductions.toFixed(2)}</span>
                  </div>
                </div>
              </div>

              {/* Net Payout Banner */}
              <div className="p-4 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 text-white flex items-center justify-between shadow-lg shadow-purple-600/20">
                <div>
                  <div className="text-[11px] uppercase font-bold tracking-wider text-purple-200">
                    Net Salary Payable For This Month
                  </div>
                  <div className="text-2xl font-black mt-0.5">
                    ₹{estimatedNetPayable.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    toast.info('Pay slip ready for printing/export!');
                    window.print();
                  }}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-white/20 hover:bg-white/30 rounded-lg text-xs font-bold transition-colors cursor-pointer"
                >
                  <Printer size={14} />
                  <span>Print Slip</span>
                </button>
              </div>

            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        )}

      </div>
    </div>,
    document.body
  );
}
