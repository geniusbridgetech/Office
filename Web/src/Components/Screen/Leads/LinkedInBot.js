import React, { useCallback, useContext, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bot,
  Play,
  Pause,
  Square,
  LogIn,
  Save,
  Plus,
  X,
  MessageSquare,
  ExternalLink,
  CheckCircle2,
  Activity,
  Sparkles,
  RefreshCw,
} from 'lucide-react';
import { api, Btn, cx } from '../Office/officeCommon';
import { useToast } from '../../context/ToastContext';
import SocketContext from '../../context/SocketContext';
import { isSalesUser } from '../../Utils/roles';

const STATUS_BADGE = {
  RUNNING: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200',
  PAUSED: 'bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-100',
  STOPPED: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200',
  NEEDS_LOGIN: 'bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-200',
  LOGGING_IN: 'bg-sky-100 text-sky-800 dark:bg-sky-900/50 dark:text-sky-200',
  ERROR: 'bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-200',
  COMPLETED: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200',
};

const card = 'rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1e1c26]';
const inputCls =
  'h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c] text-[14px] text-slate-900 dark:text-white outline-none focus:border-[#2563c9]';

export default function LinkedInBot() {
  const toast = useToast();
  const socket = useContext(SocketContext);

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [seat, setSeat] = useState(null);
  const [presets, setPresets] = useState(['Data Science', 'Backend Developer', 'Full Stack Developer', 'Cybersecurity']);
  const [keywords, setKeywords] = useState([]);
  const [customKw, setCustomKw] = useState('');
  const [openOnly, setOpenOnly] = useState(true);
  const [dailyLimit, setDailyLimit] = useState(25);
  const [templates, setTemplates] = useState([]);
  const [runs, setRuns] = useState([]);
  const [logs, setLogs] = useState([]);
  const [replies, setReplies] = useState([]);
  const [editingTpl, setEditingTpl] = useState(null);

  const loadState = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const r = await api('/automation/getState');
      if (r?.status === 1 && r.data) {
        setSeat(r.data.seat);
        setPresets(r.data.preset_keywords || presets);
        if (!silent) {
          setKeywords(r.data.seat?.keywords || []);
          setOpenOnly(Boolean(r.data.seat?.open_to_work_only ?? 1));
          setDailyLimit(Number(r.data.seat?.daily_limit || 25));
        }
        setTemplates(r.data.templates || []);
        setRuns(r.data.runs || []);
        setLogs(r.data.logs || []);
        setReplies(r.data.replies || []);
      }
    } catch {
      if (!silent) toast.error('Could not load LinkedIn automation status.');
    } finally {
      if (!silent) setLoading(false);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    loadState(false);
  }, [loadState]);

  // Poll every 4 seconds while seat is active, plus real-time Socket.io updates
  useEffect(() => {
    const active = ['RUNNING', 'PAUSED', 'LOGGING_IN'].includes(seat?.status);
    if (!active) return undefined;
    const id = setInterval(() => loadState(true), 4000);
    return () => clearInterval(id);
  }, [seat?.status, loadState]);

  useEffect(() => {
    if (!socket) return undefined;
    const onUpdate = () => loadState(true);
    const onReply = (d) => {
      toast.success(`New LinkedIn reply from ${d?.name || 'candidate'}!`);
      loadState(true);
    };
    socket.on('linkedin_automation_update', onUpdate);
    socket.on('linkedin_candidate_reply', onReply);
    return () => {
      socket.off('linkedin_automation_update', onUpdate);
      socket.off('linkedin_candidate_reply', onReply);
    };
  }, [socket, loadState, toast]);

  if (!isSalesUser()) {
    return (
      <div className="p-8 text-center text-slate-600 dark:text-slate-300">
        This page is only available to Sales users.
      </div>
    );
  }

  const toggleKeyword = (kw) => {
    setKeywords((prev) => (prev.includes(kw) ? prev.filter((k) => k !== kw) : [...prev, kw]));
  };

  const addCustomKeyword = () => {
    const k = customKw.trim();
    if (!k) return;
    if (!keywords.includes(k)) setKeywords((prev) => [...prev, k]);
    setCustomKw('');
  };

  const saveSettings = async () => {
    if (keywords.length === 0) return toast.error('Select at least one role keyword.');
    setBusy(true);
    try {
      const r = await api('/automation/saveSettings', {
        keywords,
        open_to_work_only: openOnly,
        daily_limit: dailyLimit,
      });
      if (r?.status === 1) {
        toast.success('Targeting settings saved');
        loadState(true);
      } else toast.error(r?.message || 'Failed to save settings');
    } finally {
      setBusy(false);
    }
  };

  const saveTemplate = async (tpl) => {
    setBusy(true);
    try {
      const r = await api('/automation/saveSettings', { template: tpl });
      if (r?.status === 1) {
        toast.success('Template updated');
        setEditingTpl(null);
        loadState(true);
      } else toast.error(r?.message || 'Could not update template');
    } finally {
      setBusy(false);
    }
  };

  const runAction = async (endpoint, msg) => {
    setBusy(true);
    try {
      if (endpoint === '/automation/startSeat') {
        await api('/automation/saveSettings', {
          keywords,
          open_to_work_only: openOnly,
          daily_limit: dailyLimit,
        });
      }
      const r = await api(endpoint, {});
      if (r?.status === 1) {
        toast.success(r.message || msg);
        loadState(true);
      } else {
        toast.error(r?.message || 'Action failed');
        loadState(true);
      }
    } finally {
      setBusy(false);
    }
  };

  const markInterested = async (lead) => {
    const r = await api('/updateLead', { id: lead.id, status: 'INTERESTED' });
    if (r?.status === 1) {
      toast.success(`${lead.name} marked Interested`);
      loadState(true);
    }
  };

  const status = seat?.status || 'STOPPED';

  return (
    <div className="max-w-6xl mx-auto p-4 sm:p-6 space-y-6">
      {/* Header & Seat Controls */}
      <div className={cx(card, 'p-5')}>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-brand-800 text-white flex items-center justify-center">
              <Bot size={22} />
            </div>
            <div>
              <div className="flex items-center gap-2.5">
                <h1 className="text-xl font-black text-slate-900 dark:text-white">
                  LinkedIn Sales Automation
                </h1>
                <span className={cx('px-2.5 py-0.5 rounded-full text-xs font-bold', STATUS_BADGE[status] || STATUS_BADGE.STOPPED)}>
                  {status}
                </span>
              </div>
              <p className="text-[13px] text-slate-500 dark:text-slate-400 mt-0.5">
                {seat?.current_step || 'Ready to search Open-to-Work candidates and send outreach'}
              </p>
              {seat?.last_error && (
                <p className="text-[13px] text-red-600 dark:text-red-400 mt-1">{seat.last_error}</p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Btn variant="secondary" disabled={busy} onClick={() => runAction('/automation/loginSeat', 'Opening Chrome...')}>
              <LogIn size={16} /> Login LinkedIn Seat
            </Btn>
            {status !== 'RUNNING' && status !== 'PAUSED' && (
              <Btn disabled={busy} onClick={() => runAction('/automation/startSeat', 'Started')}>
                <Play size={16} /> Start Automation
              </Btn>
            )}
            {status === 'RUNNING' && (
              <Btn variant="secondary" disabled={busy} onClick={() => runAction('/automation/pauseSeat', 'Paused')}>
                <Pause size={16} /> Pause
              </Btn>
            )}
            {status === 'PAUSED' && (
              <Btn disabled={busy} onClick={() => runAction('/automation/resumeSeat', 'Resumed')}>
                <Play size={16} /> Resume
              </Btn>
            )}
            {(status === 'RUNNING' || status === 'PAUSED') && (
              <Btn variant="danger" disabled={busy} onClick={() => runAction('/automation/stopSeat', 'Stopped')}>
                <Square size={16} /> Stop
              </Btn>
            )}
            <Btn variant="secondary" onClick={() => loadState(false)} title="Refresh">
              <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
            </Btn>
          </div>
        </div>

        {/* Today's Seat Metrics */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-5 pt-4 border-t border-slate-200 dark:border-slate-700">
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-white/5">
            <div className="text-xs text-slate-500 font-semibold">Sent Today</div>
            <div className="text-xl font-black text-slate-900 dark:text-white mt-0.5">
              {seat?.sent_today || 0} <span className="text-sm font-normal text-slate-400">/ {seat?.daily_limit || 25}</span>
            </div>
          </div>
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-white/5">
            <div className="text-xs text-slate-500 font-semibold">Replies Today</div>
            <div className="text-xl font-black text-violet-600 dark:text-violet-300 mt-0.5">
              {seat?.replies_today || 0}
            </div>
          </div>
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-white/5">
            <div className="text-xs text-slate-500 font-semibold">Interested Today</div>
            <div className="text-xl font-black text-emerald-600 dark:text-emerald-300 mt-0.5">
              {seat?.interested_today || 0}
            </div>
          </div>
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-white/5">
            <div className="text-xs text-slate-500 font-semibold">Active Templates</div>
            <div className="text-xl font-black text-slate-900 dark:text-white mt-0.5">
              {templates.filter((t) => t.is_active).length} / {templates.length}
            </div>
          </div>
        </div>
      </div>

      {/* Target Roles & Settings */}
      <div className={cx(card, 'p-5 space-y-4')}>
        <div className="flex items-center justify-between">
          <h2 className="text-base font-black text-slate-900 dark:text-white">
            1. Target Roles &amp; Filters
          </h2>
          <Btn variant="secondary" disabled={busy} onClick={saveSettings}>
            <Save size={15} /> Save Settings
          </Btn>
        </div>

        <div className="flex flex-wrap gap-2">
          {Array.from(new Set([...presets, ...keywords])).map((kw) => {
            const active = keywords.includes(kw);
            return (
              <button
                key={kw}
                type="button"
                onClick={() => toggleKeyword(kw)}
                className={cx(
                  'px-3 py-1.5 rounded-full text-sm font-bold border transition cursor-pointer',
                  active
                    ? 'bg-brand-800 text-white border-brand-800'
                    : 'bg-white dark:bg-[#16151c] text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-600'
                )}
              >
                {kw}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={customKw}
              onChange={(e) => setCustomKw(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && addCustomKeyword()}
              placeholder="Add custom role (e.g. Data Engineer)"
              className={cx(inputCls, 'w-64')}
            />
            <Btn variant="secondary" onClick={addCustomKeyword}>
              <Plus size={15} /> Add
            </Btn>
          </div>

          <label className="flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={openOnly}
              onChange={(e) => setOpenOnly(e.target.checked)}
              className="w-4 h-4 accent-brand-800"
            />
            Open to Work profiles only
          </label>

          <label className="flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-300">
            Daily limit:
            <input
              type="number"
              min={1}
              max={60}
              value={dailyLimit}
              onChange={(e) => setDailyLimit(Number(e.target.value) || 25)}
              className={cx(inputCls, 'w-20')}
            />
          </label>
        </div>
      </div>

      {/* Candidate Replies (Close the Deal) */}
      <div className={cx(card, 'p-5 space-y-3')}>
        <div className="flex items-center justify-between">
          <h2 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
            <MessageSquare size={18} className="text-violet-600" />
            2. Candidate Replies ({replies.length})
          </h2>
          <Link to="/LinkedInLeads" className="text-sm font-bold text-[#2563c9] hover:underline">
            Open LinkedIn Leads to Close Deals →
          </Link>
        </div>

        {replies.length === 0 ? (
          <p className="text-sm text-slate-500 py-4 text-center">
            No candidate replies yet. When someone replies on LinkedIn, it will appear right here so you can connect and close the deal.
          </p>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-700">
            {replies.map((r) => (
              <div key={r.id} className="py-3 flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1 max-w-2xl">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-slate-900 dark:text-white">{r.name}</span>
                    <span className="text-xs px-2 py-0.5 rounded-full font-bold bg-violet-100 text-violet-800 dark:bg-violet-900/50 dark:text-violet-200">
                      {r.status}
                    </span>
                    {r.headline && <span className="text-xs text-slate-500">{r.headline}</span>}
                  </div>
                  {r.last_reply && (
                    <p className="text-sm text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-white/5 px-3 py-2 rounded-lg">
                      “{r.last_reply}”
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <a
                    href={r.profile_url}
                    target="_blank"
                    rel="noreferrer"
                    className="h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-600 text-sm font-bold inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5"
                  >
                    <ExternalLink size={14} /> LinkedIn
                  </a>
                  {r.status !== 'INTERESTED' && r.status !== 'JOINED' && (
                    <Btn variant="secondary" onClick={() => markInterested(r)}>
                      <CheckCircle2 size={14} /> Mark Interested
                    </Btn>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Live Process Logs & Run History */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className={cx(card, 'p-5 space-y-3')}>
          <h2 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
            <Activity size={18} className="text-emerald-600" />
            3. Live Process Log
          </h2>
          <div className="h-64 overflow-y-auto rounded-lg bg-slate-950 text-slate-200 p-3 font-mono text-xs space-y-1.5">
            {logs.length === 0 ? (
              <div className="text-slate-500">No process logs yet. Press Start Automation to begin.</div>
            ) : (
              logs.map((l) => (
                <div key={l.id} className="flex gap-2">
                  <span className="text-slate-500 shrink-0">
                    {new Date(l.created_at).toLocaleTimeString()}
                  </span>
                  <span
                    className={
                      l.level === 'SUCCESS'
                        ? 'text-emerald-400'
                        : l.level === 'REPLY'
                          ? 'text-violet-400 font-bold'
                          : l.level === 'WARN'
                            ? 'text-amber-400'
                            : 'text-slate-200'
                    }
                  >
                    {l.message}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        <div className={cx(card, 'p-5 space-y-3')}>
          <h2 className="text-base font-black text-slate-900 dark:text-white">
            4. Run History ({runs.length})
          </h2>
          <div className="h-64 overflow-y-auto divide-y divide-slate-200 dark:divide-slate-700 text-sm">
            {runs.length === 0 ? (
              <div className="text-slate-500 py-4 text-center">No runs recorded yet.</div>
            ) : (
              runs.map((run) => (
                <div key={run.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div>
                    <div className="font-bold text-slate-900 dark:text-white">
                      Run #{run.id}{' '}
                      <span className={cx('ml-1.5 px-2 py-0.5 rounded-full text-[11px]', STATUS_BADGE[run.status] || STATUS_BADGE.STOPPED)}>
                        {run.status}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {run.current_step || 'Finished'}
                    </div>
                  </div>
                  <div className="text-right text-xs text-slate-600 dark:text-slate-300 shrink-0">
                    <div>Sent: <b>{run.messages_sent}</b> · Replies: <b>{run.replies_found}</b></div>
                    <div className="text-slate-400">{new Date(run.started_at).toLocaleString()}</div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* 10 Pre-Designed Approach Message Templates */}
      <div className={cx(card, 'p-5 space-y-3')}>
        <h2 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
          <Sparkles size={18} className="text-amber-500" />
          5. Pre-Designed Work Approach Messages ({templates.length})
        </h2>
        <p className="text-xs text-slate-500">
          The bot automatically rotates through active templates and replaces <code>{'{firstName}'}</code> and <code>{'{role}'}</code> for each candidate.
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {templates.map((t) => {
            const isEditing = editingTpl?.id === t.id;
            return (
              <div key={t.id} className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-700 space-y-2">
                {isEditing ? (
                  <>
                    <input
                      type="text"
                      value={editingTpl.title}
                      onChange={(e) => setEditingTpl({ ...editingTpl, title: e.target.value })}
                      className={cx(inputCls, 'w-full')}
                    />
                    <textarea
                      rows={4}
                      value={editingTpl.body}
                      onChange={(e) => setEditingTpl({ ...editingTpl, body: e.target.value })}
                      className="w-full p-2.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c] text-sm text-slate-900 dark:text-white"
                    />
                    <div className="flex justify-end gap-2">
                      <Btn variant="secondary" onClick={() => setEditingTpl(null)}>
                        <X size={14} /> Cancel
                      </Btn>
                      <Btn disabled={busy} onClick={() => saveTemplate(editingTpl)}>
                        <Save size={14} /> Save
                      </Btn>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-sm text-slate-900 dark:text-white">{t.title}</span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => saveTemplate({ ...t, is_active: t.is_active ? 0 : 1 })}
                          className={cx(
                            'text-xs font-bold px-2 py-0.5 rounded cursor-pointer',
                            t.is_active
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200'
                              : 'bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300'
                          )}
                        >
                          {t.is_active ? 'Active' : 'Off'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingTpl(t)}
                          className="text-xs font-bold text-[#2563c9] hover:underline cursor-pointer"
                        >
                          Edit
                        </button>
                      </div>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{t.body}</p>
                  </>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
