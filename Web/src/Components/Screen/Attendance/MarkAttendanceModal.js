import { companyYmd } from '../../Utils/companyTime';
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  UserCheck,
  Calendar,
  Clock,
  Laptop,
  Save,
  Loader2,
  User,
  Coffee,
  Utensils,
  Moon,
  Sparkles,
  Zap,
  Lock,
  AlertCircle,
  CheckCircle2,
  ArrowRight,
  Info,
  Timer,
  CalendarCheck
} from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import Backend from '../../Backend/Backend';
import { useServerNow, serverNow, hhmmOf, officeTimeZone } from './serverClock';

export default function MarkAttendanceModal({
  isOpen,
  onClose,
  onSuccess,
  users = [],
  initialData = null,
  defaultDate = '',
  currentUserType,
  currentUserId
}) {
  const toast = useToast();
  const [isSaving, setIsSaving] = useState(false);
  // Server time, not the device's (changing the computer clock has no effect)
  const liveDate = useServerNow();
  const liveHHMM = useMemo(() => hhmmOf(liveDate), [liveDate]);

  const liveFormattedClock = useMemo(() => {
    return liveDate.toLocaleTimeString('en-US', {
      timeZone: officeTimeZone(),
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true
    });
  }, [liveDate]);

  const effectiveUserType = currentUserType !== undefined
    ? parseInt(currentUserType, 10)
    : parseInt(localStorage.getItem('userType') || localStorage.getItem('user_type') || '4', 10);
  const effectiveUserId = currentUserId || localStorage.getItem('id');
  // HR works like a recruiter here: only their own attendance, punch in / out, no editing
  const isStaffUser = effectiveUserType === 4 || effectiveUserType === 2;

  const todayStr = useMemo(() => companyYmd(serverNow()), []);

  // Helper: Convert "HH:MM" string to minutes from 00:00
  const parseTimeToMins = (tStr) => {
    if (!tStr || tStr === '--:--' || tStr === '-') return null;
    try {
      const clean = String(tStr).trim();
      const parts = clean.split(':');
      if (parts.length < 2) return null;
      const h = parseInt(parts[0], 10);
      const m = parseInt(parts[1], 10);
      if (isNaN(h) || isNaN(m)) return null;
      return h * 60 + m;
    } catch (e) {
      return null;
    }
  };

  // Helper: Calculate difference in minutes handling cross-midnight overnight shifts (18:30 -> 03:30)
  const calcDiffMins = (t1Str, t2Str) => {
    const m1 = parseTimeToMins(t1Str);
    const m2 = parseTimeToMins(t2Str);
    if (m1 === null || m2 === null) return 0;
    let diff = m2 - m1;
    if (diff < 0) diff += 24 * 60;
    return diff;
  };

  // Helper: Format minutes into HH:MM (24h)
  const formatMinsToHHMM = (totalMins) => {
    const normalized = ((totalMins % 1440) + 1440) % 1440;
    const h = Math.floor(normalized / 60);
    const m = Math.round(normalized % 60);
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  };

  const [formData, setFormData] = useState({
    user_id: isStaffUser ? effectiveUserId : '',
    attendance_date: isStaffUser ? todayStr : (defaultDate || todayStr),
    punch_in: '',
    break1_out: '',
    break1_in: '',
    break1_mins: 0,
    break2_out: '',
    break2_in: '',
    break2_mins: 0,
    break3_out: '',
    break3_in: '',
    break3_mins: 0,
    punch_out: '',
    total_break_mins: 0,
    shift_hours_mins: 465,
    total_work_mins: 540,
    actual_work_mins: 0,
    due_mins: 0,
    total_hours: '00:00',
    status: 'Present',
    device_id: 'MANUAL_PORTAL',
    source: 'MANUAL',
    notes: ''
  });

  // Load Initial or Default Data
  useEffect(() => {
    if (initialData) {
      const b1Mins = calcDiffMins(initialData.break1_out, initialData.break1_in);
      const b2Mins = calcDiffMins(initialData.break2_out, initialData.break2_in);
      const b3Mins = calcDiffMins(initialData.break3_out, initialData.break3_in);
      const totBreak = b1Mins + b2Mins + b3Mins;
      const gross = calcDiffMins(initialData.punch_in, initialData.punch_out);
      const actual = Math.max(0, gross - totBreak);
      const target = initialData.shift_hours_mins || 465;
      const due = actual > 0 ? Math.round((target - actual) * 100) / 100 : 0;

      setFormData({
        user_id: isStaffUser ? effectiveUserId : (initialData.user_id || initialData.id || ''),
        attendance_date: isStaffUser ? todayStr : (initialData.attendance_date || defaultDate || todayStr),
        punch_in: initialData.punch_in || '',
        break1_out: initialData.break1_out || '',
        break1_in: initialData.break1_in || '',
        break1_mins: initialData.break1_mins !== undefined ? initialData.break1_mins : b1Mins,
        break2_out: initialData.break2_out || '',
        break2_in: initialData.break2_in || '',
        break2_mins: initialData.break2_mins !== undefined ? initialData.break2_mins : b2Mins,
        break3_out: initialData.break3_out || '',
        break3_in: initialData.break3_in || '',
        break3_mins: initialData.break3_mins !== undefined ? initialData.break3_mins : b3Mins,
        punch_out: initialData.punch_out || '',
        total_break_mins: initialData.total_break_mins !== undefined ? initialData.total_break_mins : totBreak,
        shift_hours_mins: target,
        total_work_mins: initialData.total_work_mins || 540,
        actual_work_mins: initialData.actual_work_mins !== undefined ? initialData.actual_work_mins : actual,
        due_mins: initialData.due_mins !== undefined ? initialData.due_mins : due,
        total_hours: initialData.total_hours || (actual > 0 ? `${String(Math.floor(actual / 60)).padStart(2, '0')}:${String(actual % 60).padStart(2, '0')}` : '00:00'),
        status: initialData.status || 'Present',
        device_id: initialData.device_id || 'MANUAL_PORTAL',
        source: initialData.source || 'MANUAL',
        notes: initialData.notes || ''
      });
    } else {
      // First punch of the day: Auto-pick current live time for punch_in; breaks & punch_out start completely empty!
      const currentNow = liveHHMM;
      const nowMins = parseTimeToMins(currentNow) || (18 * 60 + 30);
      const isLateStart = nowMins > (18 * 60 + 35) && nowMins <= (22 * 60);

      setFormData({
        user_id: isStaffUser ? effectiveUserId : (users[0]?.id || ''),
        attendance_date: isStaffUser ? todayStr : (defaultDate || todayStr),
        punch_in: currentNow,
        break1_out: '',
        break1_in: '',
        break1_mins: 0,
        break2_out: '',
        break2_in: '',
        break2_mins: 0,
        break3_out: '',
        break3_in: '',
        break3_mins: 0,
        punch_out: '',
        total_break_mins: 0,
        shift_hours_mins: 465,
        total_work_mins: 540,
        actual_work_mins: 0,
        due_mins: 0,
        total_hours: '00:00',
        status: isLateStart ? 'Late' : 'Present',
        device_id: 'MANUAL_PORTAL',
        source: 'MANUAL',
        notes: ''
      });
    }
  }, [initialData, defaultDate, isStaffUser, effectiveUserId, todayStr, users]);

  // Recalculate metrics whenever time inputs change
  useEffect(() => {
    const b1 = calcDiffMins(formData.break1_out, formData.break1_in);
    const b2 = calcDiffMins(formData.break2_out, formData.break2_in);
    const b3 = calcDiffMins(formData.break3_out, formData.break3_in);
    const totalBreak = b1 + b2 + b3;

    let gross = 0;
    let actual = 0;
    let due = 0;
    let totalHrs = '00:00';

    if (formData.punch_in && formData.punch_out) {
      gross = calcDiffMins(formData.punch_in, formData.punch_out);
      actual = Math.max(0, gross - totalBreak);
      const target = formData.shift_hours_mins || 465;
      due = Math.round((target - actual) * 100) / 100;
      const h = Math.floor(actual / 60);
      const m = actual % 60;
      totalHrs = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    }

    setFormData(prev => ({
      ...prev,
      break1_mins: b1,
      break2_mins: b2,
      break3_mins: b3,
      total_break_mins: totalBreak,
      actual_work_mins: actual,
      due_mins: due,
      total_hours: totalHrs
    }));
  }, [
    formData.punch_in,
    formData.punch_out,
    formData.break1_out,
    formData.break1_in,
    formData.break2_out,
    formData.break2_in,
    formData.break3_out,
    formData.break3_in,
    formData.shift_hours_mins
  ]);

  // Stamp current live time into any field
  const stampCurrentTime = useCallback((field) => {
    const nowTime = liveHHMM;
    setFormData(prev => {
      const updated = { ...prev, [field]: nowTime };
      // Auto-set status if punching in
      if (field === 'punch_in') {
        const inMins = parseTimeToMins(nowTime);
        if (inMins && inMins > (18 * 60 + 35) && inMins <= (22 * 60)) {
          updated.status = 'Late';
        } else if (prev.status === 'Absent' || !prev.status) {
          updated.status = 'Present';
        }
      }
      return updated;
    });
    toast.info(`Stamped live time ${nowTime} for ${field.replace('_', ' ')}`);
  }, [liveHHMM, toast]);

  // Compute late arrival info and expected departure time (Overnight 18:30 -> 03:30)
  const shiftInsight = useMemo(() => {
    const standardStartMins = 18 * 60 + 30; // 18:30 (1110 mins)
    const inMins = parseTimeToMins(formData.punch_in);
    
    if (inMins === null) {
      return {
        isLate: false,
        lateMins: 0,
        expectedLogoutTime: '03:30',
        message: 'Enter Log In punch time to compute expected shift departure.'
      };
    }

    // Check if employee started after standard 18:30
    let lateMins = 0;
    if (inMins > standardStartMins && inMins <= (22 * 60)) {
      lateMins = inMins - standardStartMins;
    }

    // Standard Shift: 465 mins net work + 75 mins standard break = 540 mins gross
    // If break taken exceeds standard 75m, add extra break deficit
    const totalBreak = (formData.break1_mins || 0) + (formData.break2_mins || 0) + (formData.break3_mins || 0);
    const extraBreakMins = Math.max(0, totalBreak - 75);

    // Dynamic required logout time
    const requiredGrossMins = 465 + Math.max(75, totalBreak);
    const expectedLogoutMins = (inMins + requiredGrossMins) % 1440;
    const expectedLogoutTime = formatMinsToHHMM(expectedLogoutMins);

    return {
      isLate: lateMins > 0,
      lateMins,
      extraBreakMins,
      expectedLogoutTime,
      message: lateMins > 0
        ? `Late arrival by ${lateMins} min${lateMins > 1 ? 's' : ''}. Shift end is compensated to ${expectedLogoutTime} (03:30 + ${lateMins}m).`
        : `On-time arrival! Shift completes at ${expectedLogoutTime} (7h 45m work + 75m break).`
    };
  }, [formData.punch_in, formData.break1_mins, formData.break2_mins, formData.break3_mins]);

  // Determine Current Step & Next Available Action in Progressive Punch Flow
  const currentStep = useMemo(() => {
    if (!formData.punch_in) {
      return {
        stepNumber: 1,
        title: 'Step 1: Punch In (Log In)',
        desc: 'Office arrival (Standard: 18:30)',
        nextField: 'punch_in',
        actionLabel: 'Stamp Log In Now',
        icon: Clock,
        badgeColor: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
      };
    }
    if (!formData.break1_out) {
      return {
        stepNumber: 2,
        title: 'Step 2: 1st Break Out (Evening Tea)',
        desc: 'Standard Break 1: 20:30 – 20:45 (15 mins)',
        nextField: 'break1_out',
        actionLabel: 'Start 1st Break Out',
        icon: Coffee,
        badgeColor: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30'
      };
    }
    if (!formData.break1_in) {
      return {
        stepNumber: 2,
        title: 'Step 2: 1st Break In (Back to Work)',
        desc: 'Return from Evening Tea break',
        nextField: 'break1_in',
        actionLabel: 'End 1st Break (Back In)',
        icon: ArrowRight,
        badgeColor: 'bg-teal-500/10 text-teal-600 dark:text-teal-400 border-teal-500/30'
      };
    }
    if (!formData.break2_out) {
      return {
        stepNumber: 3,
        title: 'Step 3: 2nd Break Out (Dinner / Lunch)',
        desc: 'Standard Break 2: 22:30 – 23:15 (45 mins)',
        nextField: 'break2_out',
        actionLabel: 'Start 2nd Break Out',
        icon: Utensils,
        badgeColor: 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/30'
      };
    }
    if (!formData.break2_in) {
      return {
        stepNumber: 3,
        title: 'Step 3: 2nd Break In (Back to Work)',
        desc: 'Return from Dinner / Lunch break',
        nextField: 'break2_in',
        actionLabel: 'End 2nd Break (Back In)',
        icon: ArrowRight,
        badgeColor: 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border-indigo-500/30'
      };
    }
    if (!formData.break3_out) {
      return {
        stepNumber: 4,
        title: 'Step 4: 3rd Break Out (Night Tea)',
        desc: 'Standard Break 3: 01:30 – 01:45 (15 mins)',
        nextField: 'break3_out',
        actionLabel: 'Start 3rd Break Out',
        icon: Moon,
        badgeColor: 'bg-purple-500/10 text-purple-600 dark:text-purple-400 border-purple-500/30'
      };
    }
    if (!formData.break3_in) {
      return {
        stepNumber: 4,
        title: 'Step 4: 3rd Break In (Back to Work)',
        desc: 'Return from Night Tea break',
        nextField: 'break3_in',
        actionLabel: 'End 3rd Break (Back In)',
        icon: ArrowRight,
        badgeColor: 'bg-fuchsia-500/10 text-fuchsia-600 dark:text-fuchsia-400 border-fuchsia-500/30'
      };
    }
    if (!formData.punch_out) {
      return {
        stepNumber: 5,
        title: 'Step 5: Punch Out (Log Out)',
        desc: `Target Departure: ${shiftInsight.expectedLogoutTime}`,
        nextField: 'punch_out',
        actionLabel: 'Stamp Log Out Now',
        icon: CheckCircle2,
        badgeColor: 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/30'
      };
    }
    return {
      stepNumber: 6,
      title: 'Shift Complete',
      desc: 'All punches recorded for today',
      nextField: null,
      actionLabel: 'Shift Fully Recorded',
      icon: CheckCircle2,
      badgeColor: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
    };
  }, [formData, shiftInsight]);

  // Execute Quick Stamp for the Next Progressive Step
  const handleQuickNextPunch = () => {
    if (!currentStep.nextField) return;
    stampCurrentTime(currentStep.nextField);
  };

  // Submit Handler
  const handleSubmit = async (e) => {
    if (e) e.preventDefault();

    // Staff can't send their own times; the server stamps punches (see handleStampAndSave)
    if (isStaffUser) {
      toast.error('Use Quick Punch — the time is taken from the server. Ask HR to correct a past entry.');
      return;
    }

    if (!formData.user_id) {
      toast.error('Please select an employee');
      return;
    }
    if (!formData.attendance_date) {
      toast.error('Please select an attendance date');
      return;
    }

    setIsSaving(true);
    try {
      const backend = await new Backend().init();
      const payload = {
        records: [formData]
      };

      const res = await backend.saveUserAttendance(payload);
      if (res && res.error === 'False') {
        toast.success('Punch entry saved successfully!');
        if (onSuccess) onSuccess();
        onClose();
      } else {
        toast.error(res?.message || 'Failed to save punch entry');
      }
    } catch (err) {
      console.error('Error saving punch attendance:', err);
      toast.error('Server communication error');
    } finally {
      setIsSaving(false);
    }
  };

  // Quick 1-Click: Stamp live time into current step and save immediately
  const handleStampAndSave = async () => {
    if (!currentStep.nextField) {
      handleSubmit();
      return;
    }

    const nowTime = liveHHMM;
    const nextField = currentStep.nextField;

    // Staff: the server records the time and checks the order; nothing from this device is trusted
    if (isStaffUser) {
      setIsSaving(true);
      try {
        const backend = await new Backend().init();
        const res = await backend.punchAttendance({ action: nextField });
        if (res && res.error === 'False') {
          toast.success(`Punched at ${res.data?.time || nowTime}`);
          if (onSuccess) onSuccess();
          onClose();
        } else {
          toast.error(res?.message || 'Failed to save punch');
        }
      } catch (err) {
        toast.error('Server communication error');
      } finally {
        setIsSaving(false);
      }
      return;
    }

    const updatedData = { ...formData, [nextField]: nowTime };

    if (nextField === 'punch_in') {
      const inMins = parseTimeToMins(nowTime);
      if (inMins && inMins > (18 * 60 + 35) && inMins <= (22 * 60)) {
        updatedData.status = 'Late';
      } else if (updatedData.status === 'Absent' || !updatedData.status) {
        updatedData.status = 'Present';
      }
    }

    setFormData(updatedData);
    setIsSaving(true);

    try {
      const backend = await new Backend().init();
      const res = await backend.saveUserAttendance({ records: [updatedData] });
      if (res && res.error === 'False') {
        toast.success(`Stamped ${nowTime} & saved successfully!`);
        if (onSuccess) onSuccess();
        onClose();
      } else {
        toast.error(res?.message || 'Failed to save punch');
      }
    } catch (err) {
      toast.error('Server communication error');
    } finally {
      setIsSaving(false);
    }
  };

  if (!isOpen) return null;

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/70 overflow-y-auto">
      <div className="relative w-full max-w-2xl bg-white dark:bg-slate-900 rounded-lg shadow-xl border border-slate-200 dark:border-slate-800 overflow-hidden my-auto animate-in fade-in zoom-in-95 duration-200">
        
        {/* ─── Header ──────────────────────────────────────────────────────── */}
        <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-slate-50/50 dark:bg-slate-900">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-purple-600 text-white shadow-md ">
              <UserCheck size={20} />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-white tracking-tight">
                  {initialData ? 'Update Punch Entry' : 'Add Live Punch Entry'}
                </h2>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20">
                  Night Shift (18:30 - 03:30)
                </span>
              </div>
              <p className="text-xs text-slate-400">
                1-by-1 progressive punch tracking with live digital timestamp
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* ─── Body Form ───────────────────────────────────────────────────── */}
        <form onSubmit={handleSubmit} className="p-4 sm:p-5 space-y-4 max-h-[82vh] overflow-y-auto">
          
          {/* 1. Live Clock & Next Progressive Punch Card (High-Contrast for Light & Dark Theme) */}
          <div className="p-3.5 sm:p-4 rounded-lg bg-purple-50/90 dark:bg-slate-900 border border-purple-200/90 dark:border-purple-800/60 shadow-xs space-y-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <Timer size={17} className="text-purple-600 dark:text-purple-400 animate-pulse" />
                <span className="text-xs font-bold text-slate-700 dark:text-slate-200">Live System Time:</span>
                <span className="text-xs sm:text-sm font-mono font-semibold text-purple-700 dark:text-amber-300 tracking-wider bg-white dark:bg-slate-950 px-2.5 py-1 rounded-lg border border-purple-200 dark:border-purple-800/80 shadow-xs">
                  {liveFormattedClock}
                </span>
              </div>
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-purple-700 dark:text-purple-300 bg-white dark:bg-slate-800/90 border border-purple-200/80 dark:border-purple-700/50 px-2.5 py-1 rounded-lg shadow-xs">
                <CalendarCheck size={13} className="text-purple-600 dark:text-purple-400" />
                <span>{formData.attendance_date}</span>
              </div>
            </div>

            {/* Current Step Banner & Next Punch Action Button */}
            <div className="bg-white dark:bg-slate-950 p-3 sm:p-3.5 rounded-xl border border-purple-100 dark:border-slate-800/80 shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className={`text-[10px] font-semibold uppercase px-2 py-0.5 rounded-md border shadow-xs ${currentStep.badgeColor}`}>
                    {currentStep.title}
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 font-medium">{currentStep.desc}</p>
              </div>

              {currentStep.nextField && (
                <div className="flex items-center gap-2 w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={handleStampAndSave}
                    disabled={isSaving}
                    className="flex-1 sm:flex-initial flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-md hover:scale-[1.02] active:scale-[0.98] transition-all cursor-pointer disabled:opacity-50"
                  >
                    {isSaving ? <Loader2 size={13} className="animate-spin" /> : <Zap size={13} />}
                    <span>Quick Punch ({liveHHMM})</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleQuickNextPunch}
                    className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold border border-slate-200 dark:border-slate-700 transition-all cursor-pointer shadow-xs"
                    title="Stamp time to input without saving yet"
                  >
                    Stamp
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* 2. Employee & Date Header Info */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Employee Selection */}
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Employee {isStaffUser && <span className="text-[10px] text-purple-600 dark:text-purple-400 font-normal">(Logged In User)</span>}
              </label>
              {isStaffUser ? (
                <div className="flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200">
                  <User size={14} className="text-purple-600" />
                  <span>{localStorage.getItem('name') || localStorage.getItem('username') || 'My Profile'}</span>
                  <Lock size={12} className="ml-auto text-slate-400" />
                </div>
              ) : (
                <div className="relative">
                  <select
                    value={formData.user_id}
                    onChange={(e) => setFormData({ ...formData, user_id: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-purple-500 outline-none cursor-pointer"
                    required
                  >
                    <option value="">-- Select Employee --</option>
                    {users.map(u => (
                      <option key={u.id} value={u.id}>
                        {u.name || u.username} ({u.department || 'Staff'})
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {/* Attendance Date */}
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Attendance Date {isStaffUser && <span className="text-[10px] text-purple-600 dark:text-purple-400 font-normal">(Today Locked)</span>}
              </label>
              <div className="relative">
                <input
                  type="date"
                  value={formData.attendance_date}
                  onChange={(e) => !isStaffUser && setFormData({ ...formData, attendance_date: e.target.value })}
                  readOnly={isStaffUser}
                  disabled={isStaffUser}
                  className={`w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-purple-500 outline-none ${
                    isStaffUser ? 'opacity-80 bg-slate-100 dark:bg-slate-800/80 cursor-not-allowed' : 'cursor-pointer'
                  }`}
                  required
                />
                {isStaffUser && (
                  <Lock size={12} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                )}
              </div>
            </div>
          </div>

          {/* 3. Attendance Status & Source */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Attendance Status {isStaffUser && <span className="text-[10px] text-purple-600 dark:text-purple-400 font-normal">(Auto Derived)</span>} <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <select
                  value={formData.status}
                  onChange={(e) => !isStaffUser && setFormData({ ...formData, status: e.target.value })}
                  disabled={isStaffUser}
                  className={`w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-purple-500 outline-none font-bold ${
                    isStaffUser ? 'opacity-80 bg-slate-100 dark:bg-slate-800/80 cursor-not-allowed' : 'cursor-pointer'
                  }`}
                >
                  <option value="Present">Present</option>
                  <option value="Late">Late</option>
                  <option value="Half Day">Half Day</option>
                  <option value="Absent">Absent</option>
                  <option value="On Leave">On Leave</option>
                  <option value="Holiday">Holiday</option>
                </select>
                {isStaffUser && (
                  <Lock size={12} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                )}
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Device / Punch Source
              </label>
              <div className="flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono text-slate-600 dark:text-slate-300">
                <Laptop size={13} className="text-purple-500" />
                <span>{formData.source || 'MANUAL'} ({formData.device_id || 'PORTAL'})</span>
              </div>
            </div>
          </div>

          {/* 4. Shift & Late Arrival Compensation Banner */}
          {formData.status !== 'Absent' && formData.status !== 'On Leave' && formData.status !== 'Holiday' && (
            <div className={`p-3 rounded-xl border flex items-start gap-2.5 transition-all ${
              shiftInsight.isLate
                ? 'bg-amber-500/10 border-amber-500/30 text-amber-900 dark:text-amber-200'
                : 'bg-indigo-500/10 border-indigo-500/30 text-indigo-900 dark:text-indigo-200'
            }`}>
              <Info size={16} className={`shrink-0 mt-0.5 ${shiftInsight.isLate ? 'text-amber-600 dark:text-amber-400' : 'text-indigo-600 dark:text-indigo-400'}`} />
              <div className="text-xs space-y-0.5">
                <div className="flex items-center gap-2 flex-wrap font-bold">
                  <span>Shift Window: 18:30 – 03:30 (Target: 7h 45m work)</span>
                  {shiftInsight.isLate && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-700 dark:text-amber-300 font-semibold">
                      +{shiftInsight.lateMins}m Late
                    </span>
                  )}
                </div>
                <p className="text-[11px] opacity-90">{shiftInsight.message}</p>
                <div className="pt-1 flex items-center gap-3 text-[11px] font-mono">
                  <span>Required Departure: <strong className="text-purple-700 dark:text-purple-300 font-semibold">{shiftInsight.expectedLogoutTime}</strong></span>
                  <span>Total Break Taken: <strong>{formData.total_break_mins} mins</strong></span>
                </div>
              </div>
            </div>
          )}

          {/* 5. Progressive Punch Timings (1-by-1 Flow) */}
          {formData.status !== 'Absent' && formData.status !== 'On Leave' && formData.status !== 'Holiday' && (
            <div className="space-y-3 pt-1">
              
              {/* Main Log In & Log Out Card */}
              <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                    <Clock size={14} className="text-purple-600" />
                    Main Punch Timings (Night Shift)
                  </span>
                  <span className="text-[10px] font-mono text-slate-400">
                    Evening 18:30 → Night 03:30
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {/* Punch In */}
                  <div className={`p-2.5 rounded-xl border transition-all ${
                    formData.punch_in ? 'bg-emerald-50/50 dark:bg-emerald-950/20 border-emerald-500/40' : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700'
                  }`}>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1">
                        <span>Log In (Punch In)</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => stampCurrentTime('punch_in')}
                        className="text-[10px] font-bold text-purple-600 dark:text-purple-400 hover:underline flex items-center gap-0.5 cursor-pointer"
                      >
                        <Zap size={10} />
                        <span>Stamp Now ({liveHHMM})</span>
                      </button>
                    </div>
                    <div className="relative">
                      <input
                        type="time"
                        value={formData.punch_in}
                        onChange={(e) => !isStaffUser && setFormData({ ...formData, punch_in: e.target.value })}
                        readOnly={isStaffUser}
                        className={`w-full px-3 py-1.5 text-xs font-mono font-bold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-purple-500 ${
                          isStaffUser ? 'bg-slate-100 dark:bg-slate-800/80 cursor-not-allowed select-none' : ''
                        }`}
                        placeholder="18:30"
                      />
                      {isStaffUser && (
                        <Lock size={12} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                      )}
                    </div>
                    <span className="text-[10px] text-slate-400 mt-1 block">
                      Standard start: 18:30 (Late if after 18:35)
                    </span>
                  </div>

                  {/* Punch Out */}
                  <div className={`p-2.5 rounded-xl border transition-all ${
                    formData.punch_out ? 'bg-rose-50/50 dark:bg-rose-950/20 border-rose-500/40' : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700'
                  }`}>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1">
                        <span>Log Out (Punch Out)</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => stampCurrentTime('punch_out')}
                        className="text-[10px] font-bold text-purple-600 dark:text-purple-400 hover:underline flex items-center gap-0.5 cursor-pointer"
                      >
                        <Zap size={10} />
                        <span>Stamp Now ({liveHHMM})</span>
                      </button>
                    </div>
                    <div className="relative">
                      <input
                        type="time"
                        value={formData.punch_out}
                        onChange={(e) => !isStaffUser && setFormData({ ...formData, punch_out: e.target.value })}
                        readOnly={isStaffUser}
                        className={`w-full px-3 py-1.5 text-xs font-mono font-bold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-purple-500 ${
                          isStaffUser ? 'bg-slate-100 dark:bg-slate-800/80 cursor-not-allowed select-none' : ''
                        }`}
                        placeholder="03:30"
                      />
                      {isStaffUser && (
                        <Lock size={12} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                      )}
                    </div>
                    <span className="text-[10px] text-slate-400 mt-1 block">
                      Target departure: {shiftInsight.expectedLogoutTime}
                    </span>
                  </div>
                </div>
              </div>

              {/* Progressive Break Timings: 3 Night Shift Breaks */}
              <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                    <Coffee size={14} className="text-amber-500" />
                    Night Shift Breaks (15m + 45m + 15m = 75m Allowance)
                  </span>
                  <span className="text-[10px] font-mono font-bold text-purple-600 dark:text-purple-400">
                    Total: {formData.total_break_mins} mins
                  </span>
                </div>

                {/* Break 1: 20:30 to 20:45 (15 mins Evening Tea) */}
                <div className={`p-2.5 rounded-xl border transition-all ${
                  formData.break1_out || formData.break1_in ? 'bg-amber-50/40 dark:bg-amber-950/20 border-amber-400/40' : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                } space-y-1.5`}>
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                      1st Break (Evening Tea • 20:30 - 20:45)
                    </span>
                    <span className="text-[10px] font-mono font-bold text-amber-600 dark:text-amber-400">
                      {formData.break1_mins || 0} mins taken
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <div className="flex items-center justify-between mb-0.5">
                        <label className="text-[10px] text-slate-400 font-semibold">Break 1 Out</label>
                        <button
                          type="button"
                          onClick={() => stampCurrentTime('break1_out')}
                          className="text-[9px] font-bold text-purple-600 dark:text-purple-400 hover:underline cursor-pointer"
                        >
                          Now ({liveHHMM})
                        </button>
                      </div>
                      <div className="relative">
                        <input
                          type="time"
                          value={formData.break1_out}
                          onChange={(e) => !isStaffUser && setFormData({ ...formData, break1_out: e.target.value })}
                          readOnly={isStaffUser}
                          className={`w-full px-2 py-1 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white outline-none ${
                            isStaffUser ? 'bg-slate-100 dark:bg-slate-800/80 cursor-not-allowed' : ''
                          }`}
                        />
                        {isStaffUser && (
                          <Lock size={10} className="absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                        )}
                      </div>
                    </div>
                    <div>
                      <div className="flex items-center justify-between mb-0.5">
                        <label className="text-[10px] text-slate-400 font-semibold">Break 1 In</label>
                        <button
                          type="button"
                          onClick={() => stampCurrentTime('break1_in')}
                          className="text-[9px] font-bold text-purple-600 dark:text-purple-400 hover:underline cursor-pointer"
                        >
                          Now ({liveHHMM})
                        </button>
                      </div>
                      <div className="relative">
                        <input
                          type="time"
                          value={formData.break1_in}
                          onChange={(e) => !isStaffUser && setFormData({ ...formData, break1_in: e.target.value })}
                          readOnly={isStaffUser}
                          className={`w-full px-2 py-1 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white outline-none ${
                            isStaffUser ? 'bg-slate-100 dark:bg-slate-800/80 cursor-not-allowed' : ''
                          }`}
                        />
                        {isStaffUser && (
                          <Lock size={10} className="absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Break 2: 22:30 to 23:15 (45 mins Dinner / Lunch) */}
                <div className={`p-2.5 rounded-xl border transition-all ${
                  formData.break2_out || formData.break2_in ? 'bg-blue-50/40 dark:bg-blue-950/20 border-blue-400/40' : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                } space-y-1.5`}>
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                      2nd Break (Dinner / Lunch • 22:30 - 23:15)
                    </span>
                    <span className="text-[10px] font-mono font-bold text-blue-600 dark:text-blue-400">
                      {formData.break2_mins || 0} mins taken
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <div className="flex items-center justify-between mb-0.5">
                        <label className="text-[10px] text-slate-400 font-semibold">Break 2 Out</label>
                        <button
                          type="button"
                          onClick={() => stampCurrentTime('break2_out')}
                          className="text-[9px] font-bold text-purple-600 dark:text-purple-400 hover:underline cursor-pointer"
                        >
                          Now ({liveHHMM})
                        </button>
                      </div>
                      <div className="relative">
                        <input
                          type="time"
                          value={formData.break2_out}
                          onChange={(e) => !isStaffUser && setFormData({ ...formData, break2_out: e.target.value })}
                          readOnly={isStaffUser}
                          className={`w-full px-2 py-1 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white outline-none ${
                            isStaffUser ? 'bg-slate-100 dark:bg-slate-800/80 cursor-not-allowed' : ''
                          }`}
                        />
                        {isStaffUser && (
                          <Lock size={10} className="absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                        )}
                      </div>
                    </div>
                    <div>
                      <div className="flex items-center justify-between mb-0.5">
                        <label className="text-[10px] text-slate-400 font-semibold">Break 2 In</label>
                        <button
                          type="button"
                          onClick={() => stampCurrentTime('break2_in')}
                          className="text-[9px] font-bold text-purple-600 dark:text-purple-400 hover:underline cursor-pointer"
                        >
                          Now ({liveHHMM})
                        </button>
                      </div>
                      <div className="relative">
                        <input
                          type="time"
                          value={formData.break2_in}
                          onChange={(e) => !isStaffUser && setFormData({ ...formData, break2_in: e.target.value })}
                          readOnly={isStaffUser}
                          className={`w-full px-2 py-1 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white outline-none ${
                            isStaffUser ? 'bg-slate-100 dark:bg-slate-800/80 cursor-not-allowed' : ''
                          }`}
                        />
                        {isStaffUser && (
                          <Lock size={10} className="absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Break 3: 01:30 to 01:45 (15 mins Night Tea) */}
                <div className={`p-2.5 rounded-xl border transition-all ${
                  formData.break3_out || formData.break3_in ? 'bg-purple-50/40 dark:bg-purple-950/20 border-purple-400/40' : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                } space-y-1.5`}>
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                      3rd Break (Night Tea • 01:30 - 01:45)
                    </span>
                    <span className="text-[10px] font-mono font-bold text-purple-600 dark:text-purple-400">
                      {formData.break3_mins || 0} mins taken
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <div className="flex items-center justify-between mb-0.5">
                        <label className="text-[10px] text-slate-400 font-semibold">Break 3 Out</label>
                        <button
                          type="button"
                          onClick={() => stampCurrentTime('break3_out')}
                          className="text-[9px] font-bold text-purple-600 dark:text-purple-400 hover:underline cursor-pointer"
                        >
                          Now ({liveHHMM})
                        </button>
                      </div>
                      <div className="relative">
                        <input
                          type="time"
                          value={formData.break3_out}
                          onChange={(e) => !isStaffUser && setFormData({ ...formData, break3_out: e.target.value })}
                          readOnly={isStaffUser}
                          className={`w-full px-2 py-1 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white outline-none ${
                            isStaffUser ? 'bg-slate-100 dark:bg-slate-800/80 cursor-not-allowed' : ''
                          }`}
                        />
                        {isStaffUser && (
                          <Lock size={10} className="absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                        )}
                      </div>
                    </div>
                    <div>
                      <div className="flex items-center justify-between mb-0.5">
                        <label className="text-[10px] text-slate-400 font-semibold">Break 3 In</label>
                        <button
                          type="button"
                          onClick={() => stampCurrentTime('break3_in')}
                          className="text-[9px] font-bold text-purple-600 dark:text-purple-400 hover:underline cursor-pointer"
                        >
                          Now ({liveHHMM})
                        </button>
                      </div>
                      <div className="relative">
                        <input
                          type="time"
                          value={formData.break3_in}
                          onChange={(e) => !isStaffUser && setFormData({ ...formData, break3_in: e.target.value })}
                          readOnly={isStaffUser}
                          className={`w-full px-2 py-1 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white outline-none ${
                            isStaffUser ? 'bg-slate-100 dark:bg-slate-800/80 cursor-not-allowed' : ''
                          }`}
                        />
                        {isStaffUser && (
                          <Lock size={10} className="absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                        )}
                      </div>
                    </div>
                  </div>
                </div>

              </div>

              {/* Calculated Metrics Summary Box */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-3 rounded-xl bg-purple-50/70 dark:bg-purple-950/30 border border-purple-200 dark:border-purple-800/60 text-center font-mono">
                <div>
                  <span className="text-[10px] font-bold text-slate-500 block">Net Target</span>
                  <span className="text-xs font-semibold text-purple-700 dark:text-purple-300">465m (7h 45m)</span>
                </div>
                <div>
                  <span className="text-[10px] font-bold text-slate-500 block">Total Break</span>
                  <span className="text-xs font-semibold text-sky-600 dark:text-sky-400">{formData.total_break_mins} mins</span>
                </div>
                <div>
                  <span className="text-[10px] font-bold text-slate-500 block">Net Work Done</span>
                  <span className="text-xs font-semibold text-indigo-700 dark:text-indigo-300">
                    {formData.actual_work_mins ? `${formData.actual_work_mins}m (${formData.total_hours})` : 'In Progress'}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] font-bold text-slate-500 block">Due / Balance</span>
                  <span className={`text-xs font-black px-1.5 py-0.5 rounded-md inline-block ${
                    formData.due_mins <= 0 ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300' : 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                  }`}>
                    {formData.due_mins <= 0 ? `${formData.due_mins} m` : `+${formData.due_mins} m Due`}
                  </span>
                </div>
              </div>

            </div>
          )}

          {/* Remarks / Shift Notes */}
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              Remarks / Shift Notes (Optional)
            </label>
            <input
              type="text"
              value={formData.notes}
              onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-purple-500 outline-none"
              placeholder="e.g. Punch in, Break 1 completed, Compensated late start"
            />
          </div>

          {/* Action Buttons */}
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-bold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold shadow-lg hover:scale-[1.01] active:scale-[0.99] transition-all cursor-pointer disabled:opacity-50"
            >
              {isSaving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
              <span>Save Punch Entry</span>
            </button>
          </div>

        </form>
      </div>
    </div>,
    document.body
  );
}
