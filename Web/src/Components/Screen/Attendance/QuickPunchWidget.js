import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Timer,
  CalendarCheck,
  Zap,
  Clock,
  Coffee,
  Utensils,
  Moon,
  CheckCircle2,
  ArrowRight,
  Loader2,
  ExternalLink,
  Sparkles
} from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import Backend from '../../Backend/Backend';

export default function QuickPunchWidget({
  onOpenFullModal,
  onPunchSuccess,
  className = ''
}) {
  const toast = useToast();
  const [liveDate, setLiveDate] = useState(new Date());
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [todayRecord, setTodayRecord] = useState(null);

  const currentUserType = parseInt(localStorage.getItem('userType') || localStorage.getItem('user_type') || '4', 10);
  const currentUserId = localStorage.getItem('id');
  const currentUsername = localStorage.getItem('username');

  // Real-time ticking clock (1s interval)
  useEffect(() => {
    const timer = setInterval(() => {
      setLiveDate(new Date());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const liveHHMM = useMemo(() => {
    const h = String(liveDate.getHours()).padStart(2, '0');
    const m = String(liveDate.getMinutes()).padStart(2, '0');
    return `${h}:${m}`;
  }, [liveDate]);

  const liveFormattedClock = useMemo(() => {
    return liveDate.toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true
    });
  }, [liveDate]);

  const todayStr = useMemo(() => new Date().toISOString().split('T')[0], []);

  // Fetch today's attendance record for current user
  const fetchTodayAttendance = useCallback(async () => {
    if (!currentUserId) return;
    try {
      const backend = await new Backend().init();
      const res = await backend.getUserAttendance({
        user_id: currentUserId,
        date: todayStr
      });
      if (res && res.error === 'False' && Array.isArray(res.data)) {
        const found = res.data.find(r => 
          (String(r.user_id) === String(currentUserId) || (currentUsername && r.username === currentUsername)) &&
          r.attendance_date === todayStr
        );
        setTodayRecord(found || null);
      } else {
        setTodayRecord(null);
      }
    } catch (e) {
      console.error('Failed to fetch today punch for widget:', e);
    } finally {
      setIsLoading(false);
    }
  }, [currentUserId, currentUsername, todayStr]);

  useEffect(() => {
    fetchTodayAttendance();
  }, [fetchTodayAttendance]);

  // Determine current step in night shift
  const currentStep = useMemo(() => {
    const rec = todayRecord || {};

    if (!rec.punch_in) {
      return {
        stepNumber: 1,
        title: 'STEP 1: LOG IN (PUNCH IN)',
        desc: 'Office arrival • Standard start 18:30 (Evening)',
        nextField: 'punch_in',
        buttonLabel: `⚡ Quick Punch In (${liveHHMM})`,
        badgeColor: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
        btnGradient: 'from-emerald-600 via-teal-600 to-emerald-600 hover:from-emerald-500 hover:to-teal-500 shadow-emerald-600/25',
        icon: Clock
      };
    }
    if (!rec.break1_out) {
      return {
        stepNumber: 2,
        title: 'STEP 2: 1ST BREAK OUT (EVENING TEA)',
        desc: 'Standard Break 1: 20:30 – 20:45 (15 mins)',
        nextField: 'break1_out',
        buttonLabel: `☕ 1st Break Out (${liveHHMM})`,
        badgeColor: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
        btnGradient: 'from-amber-600 via-orange-600 to-amber-600 hover:from-amber-500 hover:to-orange-500 shadow-amber-600/25',
        icon: Coffee
      };
    }
    if (!rec.break1_in) {
      return {
        stepNumber: 2,
        title: 'STEP 2: 1ST BREAK IN (BACK TO WORK)',
        desc: 'Return from Evening Tea break',
        nextField: 'break1_in',
        buttonLabel: `☕ 1st Break In (${liveHHMM})`,
        badgeColor: 'bg-teal-500/15 text-teal-700 dark:text-teal-300 border-teal-500/30',
        btnGradient: 'from-teal-600 via-emerald-600 to-teal-600 hover:from-teal-500 hover:to-emerald-500 shadow-teal-600/25',
        icon: ArrowRight
      };
    }
    if (!rec.break2_out) {
      return {
        stepNumber: 3,
        title: 'STEP 3: 2ND BREAK OUT (DINNER / LUNCH)',
        desc: 'Standard Break 2: 22:30 – 23:15 (45 mins)',
        nextField: 'break2_out',
        buttonLabel: `🍱 2nd Break Out (${liveHHMM})`,
        badgeColor: 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30',
        btnGradient: 'from-blue-600 via-indigo-600 to-blue-600 hover:from-blue-500 hover:to-indigo-500 shadow-blue-600/25',
        icon: Utensils
      };
    }
    if (!rec.break2_in) {
      return {
        stepNumber: 3,
        title: 'STEP 3: 2ND BREAK IN (BACK TO WORK)',
        desc: 'Return from Dinner / Lunch break',
        nextField: 'break2_in',
        buttonLabel: `🍱 2nd Break In (${liveHHMM})`,
        badgeColor: 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/30',
        btnGradient: 'from-indigo-600 via-purple-600 to-indigo-600 hover:from-indigo-500 hover:to-purple-500 shadow-indigo-600/25',
        icon: ArrowRight
      };
    }
    if (!rec.break3_out) {
      return {
        stepNumber: 4,
        title: 'STEP 4: 3RD BREAK OUT (NIGHT TEA)',
        desc: 'Standard Break 3: 01:30 – 01:45 (15 mins)',
        nextField: 'break3_out',
        buttonLabel: `🌙 3rd Break Out (${liveHHMM})`,
        badgeColor: 'bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-500/30',
        btnGradient: 'from-purple-600 via-fuchsia-600 to-purple-600 hover:from-purple-500 hover:to-fuchsia-500 shadow-purple-600/25',
        icon: Moon
      };
    }
    if (!rec.break3_in) {
      return {
        stepNumber: 4,
        title: 'STEP 4: 3RD BREAK IN (BACK TO WORK)',
        desc: 'Return from Night Tea break',
        nextField: 'break3_in',
        buttonLabel: `🌙 3rd Break In (${liveHHMM})`,
        badgeColor: 'bg-fuchsia-500/15 text-fuchsia-700 dark:text-fuchsia-300 border-fuchsia-500/30',
        btnGradient: 'from-fuchsia-600 via-pink-600 to-fuchsia-600 hover:from-fuchsia-500 hover:to-pink-500 shadow-fuchsia-600/25',
        icon: ArrowRight
      };
    }
    if (!rec.punch_out) {
      return {
        stepNumber: 5,
        title: 'STEP 5: LOG OUT (PUNCH OUT)',
        desc: 'Night shift departure • Standard target 03:30',
        nextField: 'punch_out',
        buttonLabel: `🔴 Quick Log Out (${liveHHMM})`,
        badgeColor: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30',
        btnGradient: 'from-rose-600 via-pink-600 to-rose-600 hover:from-rose-500 hover:to-pink-500 shadow-rose-600/25',
        icon: CheckCircle2
      };
    }
    return {
      stepNumber: 6,
      title: 'SHIFT COMPLETED',
      desc: `Total work: ${rec.total_hours || 'Complete'} • All punches recorded for today`,
      nextField: null,
      buttonLabel: '✅ Shift Fully Recorded',
      badgeColor: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
      btnGradient: 'from-emerald-600 to-teal-600',
      icon: Sparkles
    };
  }, [todayRecord, liveHHMM]);

  // Execute 1-Click Quick Punch
  const handleExecuteQuickPunch = async () => {
    if (!currentStep.nextField || isSaving) return;

    const nextField = currentStep.nextField;
    const nowTime = liveHHMM;
    const baseRecord = todayRecord || {
      user_id: currentUserId,
      attendance_date: todayStr,
      status: 'Present',
      source: 'MANUAL_QUICK_WIDGET',
      device_id: 'PORTAL_WIDGET',
      shift_hours_mins: 465,
      total_work_mins: 540
    };

    const updated = {
      ...baseRecord,
      user_id: currentUserId,
      attendance_date: todayStr,
      [nextField]: nowTime
    };

    // Auto set status if punching in
    if (nextField === 'punch_in') {
      const parts = nowTime.split(':').map(Number);
      const mins = parts[0] * 60 + parts[1];
      if (mins > (18 * 60 + 35) && mins <= (22 * 60)) {
        updated.status = 'Late';
      } else {
        updated.status = 'Present';
      }
    }

    setIsSaving(true);
    try {
      const backend = await new Backend().init();
      const res = await backend.saveUserAttendance({ records: [updated] });
      if (res && res.error === 'False') {
        toast.success(`⚡ Quick Punch stamped ${nowTime} for ${currentStep.title}!`);
        await fetchTodayAttendance();
        if (onPunchSuccess) onPunchSuccess(updated);
      } else {
        toast.error(res?.message || 'Failed to record quick punch');
      }
    } catch (e) {
      toast.error('Server communication error');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className={`p-3.5 sm:p-4 rounded-2xl bg-gradient-to-r from-purple-50/90 via-indigo-50/70 to-pink-50/80 dark:from-slate-900 dark:via-purple-950/40 dark:to-slate-900 border border-purple-200/90 dark:border-purple-800/60 shadow-xs space-y-3 ${className}`}>
      
      {/* Top Header: Clock + Date */}
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div className="flex items-center gap-2">
          <Timer size={17} className="text-purple-600 dark:text-purple-400 animate-pulse shrink-0" />
          <span className="text-xs font-bold text-slate-700 dark:text-slate-200">Live System Time:</span>
          <span className="text-xs sm:text-sm font-mono font-black text-purple-700 dark:text-amber-300 tracking-wider bg-white dark:bg-slate-950/80 px-2.5 py-1 rounded-lg border border-purple-200 dark:border-purple-800/80 shadow-xs">
            {liveFormattedClock}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 text-[11px] font-bold text-purple-700 dark:text-purple-300 bg-white dark:bg-slate-800/90 border border-purple-200/80 dark:border-purple-700/50 px-2.5 py-1 rounded-lg shadow-xs">
            <CalendarCheck size={13} className="text-purple-600 dark:text-purple-400" />
            <span>{todayStr}</span>
          </div>

          {onOpenFullModal && (
            <button
              onClick={onOpenFullModal}
              className="flex items-center gap-1 text-[11px] font-bold text-slate-600 dark:text-slate-300 hover:text-purple-600 dark:hover:text-purple-400 bg-white dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 px-2.5 py-1 rounded-lg shadow-xs hover:scale-[1.02] active:scale-[0.98] transition-all cursor-pointer"
              title="Open full attendance punch sheet"
            >
              <ExternalLink size={12} />
              <span className="hidden sm:inline">Details</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Step Card & Quick Punch Action */}
      <div className="bg-white/95 dark:bg-slate-950/75 p-3 sm:p-3.5 rounded-xl border border-purple-100 dark:border-slate-800/80 shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className={`text-[10px] font-black uppercase px-2.5 py-0.5 rounded-md border shadow-xs ${currentStep.badgeColor}`}>
              {currentStep.title}
            </span>
            {todayRecord?.punch_in && (
              <span className="text-[10px] font-mono font-bold text-slate-500 dark:text-slate-400">
                In: {todayRecord.punch_in}
              </span>
            )}
            {todayRecord?.total_break_mins > 0 && (
              <span className="text-[10px] font-mono font-bold text-amber-600 dark:text-amber-400">
                Break: {todayRecord.total_break_mins}m
              </span>
            )}
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-300 font-medium truncate">
            {currentStep.desc}
          </p>
        </div>

        {currentStep.nextField ? (
          <button
            type="button"
            onClick={handleExecuteQuickPunch}
            disabled={isSaving || isLoading}
            className={`w-full sm:w-auto flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r ${currentStep.btnGradient} text-white text-xs font-black shadow-md hover:scale-[1.02] active:scale-[0.98] transition-all cursor-pointer disabled:opacity-50 shrink-0`}
          >
            {isSaving ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <Zap size={14} className="text-amber-300 animate-bounce" />
            )}
            <span>{currentStep.buttonLabel}</span>
          </button>
        ) : (
          <div className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 text-xs font-bold">
            <CheckCircle2 size={14} className="text-emerald-600" />
            <span>Shift Completed ({todayRecord?.total_hours || 'Recorded'})</span>
          </div>
        )}
      </div>

    </div>
  );
}
