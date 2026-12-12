import { FestivalCardDecor } from '../../Utils/Festival/Festival';
import { companyYmd } from '../../Utils/companyTime';
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { X, Clock, Save, Loader2, Coffee, Utensils, Moon, Zap, CheckCircle2, ArrowRight, LogIn, LogOut } from 'lucide-react';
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

  const dayOff = formData.status === 'Absent' || formData.status === 'On Leave' || formData.status === 'Holiday';
  const done = !currentStep.nextField;
  const dateLabel = (() => {
    try { return new Date(`${formData.attendance_date}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }); } catch { return formData.attendance_date; }
  })();
  const personName = isStaffUser
    ? (localStorage.getItem('name') || localStorage.getItem('username') || 'Me')
    : ((users.find((u) => String(u.id) === String(formData.user_id)) || {}).name || '');
  const cellProps = { formData, setFormData, locked: isStaffUser, onNow: stampCurrentTime, nextField: dayOff ? null : currentStep.nextField };
  const balance = !formData.punch_out ? '—' : formData.due_mins > 0 ? `${fmtDur(formData.due_mins)} short` : formData.due_mins < 0 ? `${fmtDur(-formData.due_mins)} extra` : 'Full day';

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/70 sm:p-4">
      <form
        onSubmit={handleSubmit}
        className="relative w-full sm:max-w-lg h-[100dvh] sm:h-auto sm:max-h-[92vh] flex flex-col bg-slate-50 dark:bg-slate-950 sm:rounded-3xl shadow-2xl overflow-hidden animate-in fade-in slide-in-from-bottom-4 duration-200"
      >
        <div className="flex-1 overflow-y-auto overscroll-contain">
          {/* ─── Top: what is happening now, and the one button that matters ─── */}
          <div className="relative overflow-hidden bg-gradient-to-br from-brand-800 via-brand-plum to-brand-900 text-white px-4 pb-5 sm:rounded-b-3xl rounded-b-3xl" style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 16px)' }}>
<FestivalCardDecor bigIcon="right-3 -bottom-4" iconSize={86} />
            <div className="pointer-events-none absolute -top-16 -right-12 h-48 w-48 rounded-full bg-white/[0.06]" />
            <div className="relative flex items-center gap-3">
              <div className="min-w-0 flex-1">
                <h2 className="text-xl font-black tracking-tight truncate">
                  {isStaffUser ? 'My punches today' : initialData ? 'Edit punches' : 'Add punches'}
                </h2>
                <p className="text-[13px] text-white/70 truncate">
                  {dateLabel}{personName ? ` · ${personName}` : ''}
                </p>
              </div>
              <button type="button" onClick={onClose} aria-label="Close" className="h-10 w-10 shrink-0 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer">
                <X size={20} />
              </button>
            </div>

            <div className="relative mt-4 rounded-2xl bg-white/10 p-4">
              <div className="flex items-end justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-white/60">Time now</p>
                  <p className="text-[28px] leading-8 font-black tabular-nums whitespace-nowrap">{liveFormattedClock}</p>
                </div>
                {shiftInsight.isLate && !dayOff && (
                  <span className="shrink-0 whitespace-nowrap rounded-full bg-[#f4c145] text-[#3b2a00] text-[11px] font-black px-2.5 py-1">
                    Late {fmtDur(shiftInsight.lateMins)}
                  </span>
                )}
              </div>

              {dayOff ? (
                <p className="mt-3 text-sm font-bold text-white/80">Marked as {formData.status}. No punches for this day.</p>
              ) : done ? (
                <div className="mt-3 flex items-center gap-2 rounded-xl bg-emerald-400/20 px-3 h-12">
                  <CheckCircle2 size={20} className="text-emerald-300 shrink-0" />
                  <span className="text-sm font-black whitespace-nowrap">Day complete · all punches saved</span>
                </div>
              ) : (
                <>
                  <p className="mt-3 text-[13px] text-white/75">
                    Next: <span className="font-black text-white">{NEXT_LABEL[currentStep.nextField]}</span>
                  </p>
                  <button
                    type="button"
                    onClick={handleStampAndSave}
                    disabled={isSaving}
                    className="mt-2 w-full h-12 rounded-xl bg-white text-brand-800 font-black text-[15px] whitespace-nowrap flex items-center justify-center gap-2 active:scale-[0.98] transition-transform cursor-pointer disabled:opacity-60"
                  >
                    {isSaving ? <Loader2 size={18} className="animate-spin" /> : <Zap size={18} />}
                    <span>{NEXT_LABEL[currentStep.nextField]} now</span>
                  </button>
                </>
              )}
            </div>

            {!dayOff && (
              <div className="relative mt-3 grid grid-cols-3 gap-2">
                {[
                  ['Worked', formData.actual_work_mins ? fmtDur(formData.actual_work_mins) : formData.punch_in ? 'Running' : '—'],
                  ['Breaks', `${formData.total_break_mins || 0} / 75 min`],
                  [formData.punch_out ? 'Left at' : 'Leave by', fmt12(formData.punch_out || shiftInsight.expectedLogoutTime)],
                ].map(([k, v]) => (
                  <div key={k} className="rounded-xl bg-white/10 px-2 py-2.5 text-center min-w-0">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-white/60 whitespace-nowrap">{k}</p>
                    <p className="text-[14px] font-black whitespace-nowrap tabular-nums">{v}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="p-4 space-y-3">
            {/* ─── Admin / manager only: whose day, which date, what status ─── */}
            {!isStaffUser && (
              <div className={CARD}>
                <p className={HEAD}>Who and when</p>
                <div className="mt-3 space-y-3">
                  <label className="block">
                    <span className={LABEL}>Person</span>
                    <select value={formData.user_id} onChange={(e) => setFormData({ ...formData, user_id: e.target.value })} className={FIELD} required>
                      <option value="">Choose a person</option>
                      {users.map((u) => (
                        <option key={u.id} value={u.id}>{u.name || u.username} ({u.department || 'Staff'})</option>
                      ))}
                    </select>
                  </label>
                  <div className="grid grid-cols-2 gap-3">
                    <label className="block min-w-0">
                      <span className={LABEL}>Date</span>
                      <input type="date" value={formData.attendance_date} onChange={(e) => setFormData({ ...formData, attendance_date: e.target.value })} className={FIELD} required />
                    </label>
                    <label className="block min-w-0">
                      <span className={LABEL}>Status</span>
                      <select value={formData.status} onChange={(e) => setFormData({ ...formData, status: e.target.value })} className={FIELD}>
                        {['Present', 'Late', 'Half Day', 'Absent', 'On Leave', 'Holiday'].map((s) => <option key={s} value={s}>{s}</option>)}
                      </select>
                    </label>
                  </div>
                </div>
              </div>
            )}

            {/* ─── The day, top to bottom ─── */}
            {!dayOff && (
              <div className={CARD}>
                <div className="flex items-center justify-between gap-2">
                  <p className={HEAD}>Today’s punches</p>
                  <span className="text-[11px] font-bold text-slate-400 whitespace-nowrap">Shift 6:30 PM – 3:30 AM</span>
                </div>

                <div className="mt-3 space-y-2.5">
                  <PunchRow icon={LogIn} tone="emerald" title="Start day" hint="Late after 6:35 PM">
                    <TimeCell field="punch_in" {...cellProps} />
                  </PunchRow>

                  {BREAKS.map((b) => (
                    <PunchRow key={b.n} icon={b.icon} tone="amber" title={b.name} hint={b.hint}
                      right={formData[`break${b.n}_mins`] ? `${formData[`break${b.n}_mins`]} min` : ''}>
                      <div className="grid grid-cols-2 gap-2">
                        <TimeCell field={`break${b.n}_out`} label="Went out" {...cellProps} />
                        <TimeCell field={`break${b.n}_in`} label="Came back" {...cellProps} />
                      </div>
                    </PunchRow>
                  ))}

                  <PunchRow icon={LogOut} tone="rose" title="End day" hint={`Leave by ${fmt12(shiftInsight.expectedLogoutTime)}`}>
                    <TimeCell field="punch_out" {...cellProps} />
                  </PunchRow>
                </div>
              </div>
            )}

            {/* ─── Totals ─── */}
            {!dayOff && (
              <div className={CARD}>
                <p className={HEAD}>Day total</p>
                <div className="mt-2 divide-y divide-slate-100 dark:divide-slate-800">
                  {[
                    ['Work needed', '7h 45m'],
                    ['Work done', formData.actual_work_mins ? fmtDur(formData.actual_work_mins) : 'Still running'],
                    ['Breaks taken', `${formData.total_break_mins || 0} min (75 min allowed)`],
                    ['Balance', balance],
                  ].map(([k, v]) => (
                    <div key={k} className="flex items-center justify-between gap-3 py-2.5">
                      <span className="text-[13px] text-slate-500 dark:text-slate-400">{k}</span>
                      <span className={`text-[13px] font-black tabular-nums text-right ${k === 'Balance' && formData.punch_out ? (formData.due_mins > 0 ? 'text-amber-600' : 'text-emerald-600') : 'text-slate-900 dark:text-white'}`}>{v}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {isStaffUser ? (
              <p className="px-1 text-[12px] leading-5 text-slate-500 dark:text-slate-400">
                Times are taken from the office clock and cannot be typed. If a time is wrong, ask {effectiveUserType === 2 ? 'an Admin' : 'HR'} to correct it.
              </p>
            ) : (
              <div className={CARD}>
                <label className="block">
                  <span className={HEAD}>Note (optional)</span>
                  <input
                    type="text"
                    value={formData.notes}
                    onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                    className={`${FIELD} mt-2`}
                    placeholder="Why this entry was changed"
                  />
                </label>
              </div>
            )}
          </div>
        </div>

        {/* ─── Bottom bar ─── */}
        <div className="shrink-0 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 pt-3 flex gap-2" style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 12px)' }}>
          {isStaffUser ? (
            <button type="button" onClick={onClose} className="flex-1 h-12 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 font-black text-[15px] whitespace-nowrap cursor-pointer">
              Close
            </button>
          ) : (
            <>
              <button type="button" onClick={onClose} className="h-12 px-5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 font-black text-[15px] whitespace-nowrap cursor-pointer">
                Cancel
              </button>
              <button type="submit" disabled={isSaving} className="flex-1 h-12 rounded-xl bg-brand-800 hover:bg-[#33206c] text-white font-black text-[15px] whitespace-nowrap flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60">
                {isSaving ? <Loader2 size={18} className="animate-spin" /> : <Save size={18} />}
                <span>Save punches</span>
              </button>
            </>
          )}
        </div>
      </form>
    </div>,
    document.body
  );
}

/* ───────────────────────── small pieces for the screen above ───────────────────────── */
const CARD = 'rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-[0_1px_2px_rgba(0,0,0,0.04)]';
const HEAD = 'text-[15px] font-black text-slate-900 dark:text-white';
const LABEL = 'block text-[12px] font-bold text-slate-500 dark:text-slate-400 mb-1';
const FIELD = 'w-full h-11 px-3 text-[14px] font-semibold rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-brand-800/40';

/** Same names as the Quick Punch card on the Attendance screen. */
const BREAKS = [
  { n: 1, name: 'Tea break', hint: '8:30 – 8:45 PM · 15 min', icon: Coffee },
  { n: 2, name: 'Dinner break', hint: '10:30 – 11:15 PM · 45 min', icon: Utensils },
  { n: 3, name: 'Night tea', hint: '1:30 – 1:45 AM · 15 min', icon: Moon },
];
const NEXT_LABEL = {
  punch_in: 'Start day',
  break1_out: 'Start tea break', break1_in: 'Back from tea break',
  break2_out: 'Start dinner break', break2_in: 'Back from dinner',
  break3_out: 'Start night tea', break3_in: 'Back from night tea',
  punch_out: 'End day',
};

/** "18:05" → "6:05 PM" */
const fmt12 = (t) => {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(t || ''));
  if (!m) return '—';
  const h = Number(m[1]);
  return `${h % 12 || 12}:${m[2]} ${h < 12 ? 'AM' : 'PM'}`;
};
/** 465 → "7h 45m", 20 → "20m" */
const fmtDur = (mins) => {
  const n = Math.max(0, Math.round(Number(mins) || 0));
  const h = Math.floor(n / 60), m = n % 60;
  return h ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m`;
};

const TONES = {
  emerald: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-400',
  amber: 'bg-amber-50 text-amber-600 dark:bg-amber-500/10 dark:text-amber-400',
  rose: 'bg-rose-50 text-rose-600 dark:bg-rose-500/10 dark:text-rose-400',
};

function PunchRow({ icon: Icon, tone, title, hint, right, children }) {
  return (
    <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3">
      <div className="flex items-center gap-2.5">
        <span className={`h-9 w-9 shrink-0 rounded-xl flex items-center justify-center ${TONES[tone]}`}><Icon size={18} /></span>
        <div className="min-w-0 flex-1">
          <p className="text-[14px] font-black text-slate-900 dark:text-white truncate">{title}</p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{hint}</p>
        </div>
        {right ? <span className="shrink-0 whitespace-nowrap rounded-full bg-slate-200/70 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-black px-2 py-0.5">{right}</span> : null}
      </div>
      <div className="mt-2.5">{children}</div>
    </div>
  );
}

/** One time. Staff see it as plain text (the office clock sets it); Admin and Managers can type it or tap Now. */
function TimeCell({ field, label, formData, setFormData, locked, onNow, nextField }) {
  const value = formData[field] || '';
  const isNext = nextField === field;
  if (locked) {
    return (
      <div className={`h-12 rounded-xl px-3 flex items-center justify-between gap-2 bg-white dark:bg-slate-900 border ${isNext ? 'border-brand-800 ring-2 ring-brand-800/15' : 'border-slate-200 dark:border-slate-700'}`}>
        <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 whitespace-nowrap">{label || 'Time'}</span>
        {value
          ? <span className="text-[15px] font-black tabular-nums text-slate-900 dark:text-white whitespace-nowrap">{fmt12(value)}</span>
          : <span className={`text-[11px] font-black whitespace-nowrap ${isNext ? 'text-brand-800 dark:text-purple-300' : 'text-slate-300 dark:text-slate-600'}`}>{isNext ? 'Next' : 'Not yet'}</span>}
      </div>
    );
  }
  return (
    <div>
      <div className="flex items-center justify-between mb-1">
        <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">{label || 'Time'}</span>
        <button type="button" onClick={() => onNow(field)} className="text-[11px] font-black text-brand-800 dark:text-purple-300 px-1 cursor-pointer">Now</button>
      </div>
      <input
        type="time"
        value={value}
        onChange={(e) => setFormData({ ...formData, [field]: e.target.value })}
        className={`w-full h-11 px-2 text-[14px] font-bold tabular-nums rounded-xl border bg-white dark:bg-slate-900 text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-brand-800/40 ${isNext ? 'border-brand-800' : 'border-slate-200 dark:border-slate-700'}`}
      />
    </div>
  );
}
