import React, { useCallback, useEffect, useState } from 'react';
import { WandSparkles, Loader2, AlertTriangle, CheckCircle2, KeyRound, RefreshCw, X } from 'lucide-react';
import PageHero, { softCard } from '../../Utils/PageHero';
import { api } from '../Office/officeCommon';
import AiSettings from '../Applications/AiSettings';
import CandidateHunt from './CandidateHunt';
import { canUseAutoApply } from '../../Utils/roles';

/**
 * Auto Apply: being built again from scratch. Step 1: Claude must be connected before anything else.
 * The previous page (CV upload, Chrome profile, Find jobs and the AI Job Hunter) is kept in AutoApplyOld.js.
 */
const WHY = {
  no_key: 'No Claude key is connected yet.',
  off: 'A Claude key is saved, but AI is turned off.',
  bad_key: 'The saved Claude key does not work. It may be wrong or expired.',
  unreachable: 'Claude could not be reached. Check the internet connection and try again.',
};

export default function AutoApply() {
  if (!canUseAutoApply()) return <p className="p-6 text-sm text-slate-500">Auto Apply is for Admin and Sub Admin only.</p>;
  return <AutoApplyPage />;
}

function AutoApplyPage() {
  const [ai, setAi] = useState(null); // null = checking
  const [checking, setChecking] = useState(false);
  const [settings, setSettings] = useState(false);

  const check = useCallback(async (fresh = false) => {
    setChecking(true);
    const r = await api('autoApplyAiStatus', { fresh });
    setChecking(false);
    setAi(r?.error === 'False' ? r.data : { connected: false, why: 'unreachable', admin: false });
  }, []);
  useEffect(() => { check(); }, [check]);
  const closeSettings = () => { setSettings(false); check(true); };

  return (
    <div className="w-full min-w-0 space-y-4">
      <PageHero icon={WandSparkles} eyebrow="Candidates" title="Auto Apply" actions={(
        <>
          {!ai && <span className="h-9 px-3 rounded-lg bg-white/15 text-white text-[13px] font-bold inline-flex items-center gap-1.5"><Loader2 size={14} className="animate-spin" /> Checking Claude…</span>}
          {ai?.connected && <span className="h-9 px-3 rounded-lg bg-white/15 text-white text-[13px] font-bold inline-flex items-center gap-1.5"><CheckCircle2 size={15} className="text-emerald-300" /> Claude connected</span>}
          {ai?.connected && ai.admin && (
            <button type="button" onClick={() => setSettings(true)} className="h-9 px-3 rounded-lg bg-white/15 hover:bg-white/25 text-white text-[13px] font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer">
              <KeyRound size={14} /> AI settings
            </button>
          )}
        </>
      )} />

      {ai && !ai.connected && (
        <div role="alert" className="rounded-2xl border-2 border-amber-300 bg-amber-50 dark:border-amber-500/40 dark:bg-amber-500/10 p-5 flex flex-wrap items-center gap-4">
          <span className="w-11 h-11 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0"><AlertTriangle size={22} /></span>
          <div className="flex-1 min-w-[240px]">
            <p className="text-[16px] font-black text-slate-900 dark:text-white">Connect your Claude key first</p>
            <p className="text-[13.5px] text-slate-700 dark:text-slate-200">
              {WHY[ai.why] || WHY.no_key} {ai.admin ? 'Add the key in AI Hub → Claude, then press Check again.' : 'Ask your Admin to add it in AI Hub → Claude; Auto Apply needs Claude to work.'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => check(true)} disabled={checking}
              className="h-10 px-3.5 rounded-xl border border-amber-300 dark:border-amber-500/40 bg-white dark:bg-slate-900 text-[13.5px] font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-2 whitespace-nowrap cursor-pointer disabled:opacity-60">
              {checking ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />} Check again
            </button>
          </div>
        </div>
      )}

      {ai?.connected && <CandidateHunt />}

      {settings && (
        <div className="fixed inset-0 z-[80] bg-slate-900/50 flex items-center justify-center p-4" onMouseDown={(e) => e.target === e.currentTarget && closeSettings()}>
          <div role="dialog" aria-modal="true" aria-label="Claude key" className="w-full max-w-[720px] max-h-[90vh] overflow-y-auto rounded-2xl bg-white dark:bg-slate-900 shadow-2xl p-5">
            <div className="flex items-center gap-2 mb-3">
              <h2 className="flex-1 text-[17px] font-black text-slate-900 dark:text-white">Connect Claude</h2>
              <button type="button" onClick={closeSettings} aria-label="Close" className="w-8 h-8 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10 flex items-center justify-center cursor-pointer"><X size={18} /></button>
            </div>
            <AiSettings plans={false} />
          </div>
        </div>
      )}
    </div>
  );
}
