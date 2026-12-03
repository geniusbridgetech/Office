import { companyYmd } from '../../Utils/companyTime';
import React, { useState, useEffect, useCallback, useRef, useContext } from 'react';
import {
  FileCode2,
  Terminal,
  Activity,
  Server,
  Touchpad,
  RefreshCw,
  Search,
  Filter,
  Trash2,
  Download,
  Play,
  Pause,
  Zap,
  Clock,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  Eye,
  SlidersHorizontal,
  Layers,
  Table as TableIcon,
  ChevronRight,
  Send,
  Radio
} from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import SocketContext from '../../context/SocketContext';
import Backend from '../../Backend/Backend';
import LogStatsCards from './LogStatsCards';
import LogDetailsModal from './LogDetailsModal';
import ConfirmationModal from '../../Utils/ConfirmationModal/ConfirmationModal';

export default function SystemLogs() {
  const toast = useToast();
  const socket = useContext(SocketContext);
  const backendRef = useRef(null);

  // User permission: Only Super Admin (userType === 1) can clear telemetry logs
  const currentUserType = parseInt(localStorage.getItem('userType') || localStorage.getItem('user_type') || '1', 10);
  const canClearLogs = currentUserType === 1;

  // Core logs state
  const [logs, setLogs] = useState([]);
  const [stats, setStats] = useState({
    totalLogs: 0,
    apiCalls: 0,
    touchLogs: 0,
    systemEvents: 0,
    errors: 0,
    avgExecutionTimeMs: 18,
  });
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Live streaming state
  const [isLiveStream, setIsLiveStream] = useState(true);
  const [unseenCount, setUnseenCount] = useState(0);

  // Filters & View Controls
  const [activeTab, setActiveTab] = useState('ALL'); // 'ALL' | 'API' | 'TOUCH' | 'SYSTEM' | 'ERROR'
  const [statusFilter, setStatusFilter] = useState('ALL'); // 'ALL' | 'SUCCESS' | 'ERROR' | 'WARN'
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState('TERMINAL'); // 'TERMINAL' | 'TABLE'

  // Modals
  const [selectedLog, setSelectedLog] = useState(null);
  const [isClearModalOpen, setIsClearModalOpen] = useState(false);
  const [isClearing, setIsClearing] = useState(false);

  // Initialize Backend instance
  useEffect(() => {
    const b = new Backend();
    b.init().then(() => {
      backendRef.current = b;
      loadLogs(b);
      loadStats(b);
    });
  }, []);

  // Fetch logs from backend
  const loadLogs = useCallback(async (backendInstance = null) => {
    const b = backendInstance || backendRef.current;
    if (!b) return;

    try {
      const res = await b.getSystemLogs({
        log_type: 'ALL',
        limit: 200,
        offset: 0,
      });

      if (res && res.error === 'False' && Array.isArray(res.data)) {
        setLogs(res.data);
      }
    } catch (err) {
      console.error('Failed to load system logs:', err);
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  // Fetch stats from backend
  const loadStats = useCallback(async (backendInstance = null) => {
    const b = backendInstance || backendRef.current;
    if (!b) return;

    try {
      const res = await b.getSystemLogStats();
      if (res && res.error === 'False' && res.data) {
        setStats(res.data);
      }
    } catch (err) {
      console.error('Failed to load stats:', err);
    }
  }, []);

  // Real-time Socket.io listener for live telemetry
  useEffect(() => {
    if (!socket) return;

    const handleLiveLog = (newLog) => {
      if (!newLog) return;
      if (isLiveStream) {
        setLogs((prev) => {
          // Avoid duplicate ID if already present
          if (newLog.id && prev.some((l) => l.id === newLog.id)) {
            return prev;
          }
          return [newLog, ...prev.slice(0, 250)];
        });

        // Optimistically update live stats
        setStats((prev) => ({
          ...prev,
          totalLogs: (prev.totalLogs || 0) + 1,
          apiCalls: newLog.log_type === 'API' ? (prev.apiCalls || 0) + 1 : prev.apiCalls,
          touchLogs: newLog.log_type === 'TOUCH' ? (prev.touchLogs || 0) + 1 : prev.touchLogs,
          systemEvents: newLog.log_type === 'SYSTEM' ? (prev.systemEvents || 0) + 1 : prev.systemEvents,
          errors: newLog.status === 'ERROR' ? (prev.errors || 0) + 1 : prev.errors,
        }));
      } else {
        setUnseenCount((c) => c + 1);
      }
    };

    const handleLogsCleared = () => {
      setLogs([]);
      setStats({
        totalLogs: 0,
        apiCalls: 0,
        touchLogs: 0,
        systemEvents: 0,
        errors: 0,
        avgExecutionTimeMs: 0,
      });
      toast.info('Telemetry log database was cleared');
    };

    // Ask the server for the live stream only while this page is open
    const watch = () => socket.emit('logs_watch');
    watch();
    socket.on('connect', watch);
    socket.on('system_log_live', handleLiveLog);
    socket.on('system_logs_cleared', handleLogsCleared);

    return () => {
      socket.emit('logs_unwatch');
      socket.off('connect', watch);
      socket.off('system_log_live', handleLiveLog);
      socket.off('system_logs_cleared', handleLogsCleared);
    };
  }, [socket, isLiveStream, toast]);

  // Zero-latency local touch events listener
  useEffect(() => {
    const handleLocalTouch = (e) => {
      const log = e.detail;
      if (!log) return;

      if (isLiveStream) {
        setLogs((prev) => {
          // Check if socket already added it or add at top
          return [log, ...prev.slice(0, 250)];
        });
      }
    };

    window.addEventListener('app_touch_logged', handleLocalTouch);
    return () => window.removeEventListener('app_touch_logged', handleLocalTouch);
  }, [isLiveStream]);

  // Handle manual refresh
  const handleRefresh = () => {
    setIsRefreshing(true);
    setUnseenCount(0);
    loadLogs();
    loadStats();
    toast.info('System logs refreshed');
  };

  // Simulate an API call trace on demand for testing live logging
  const handleSimulateApiCall = async () => {
    try {
      const b = backendRef.current;
      if (!b) return;

      toast.info('Simulating live API request trace...');
      const startTime = Date.now();
      await b.getUsers({ role: 'ALL' }).catch(() => {});
      const latency = Date.now() - startTime;

      // Also record explicit test trace
      await b.storeSystemLog({
        log_type: 'API',
        action: 'GET /simulated_api_trace',
        target: 'Telemetry Test Engine',
        status: 'SUCCESS',
        status_code: 200,
        execution_time_ms: latency || 14,
        payload: { simulated: true, timestamp: new Date().toISOString() },
        response_data: 'Simulated API endpoint executed cleanly'
      });
    } catch (e) {
      toast.error('Simulation failed: ' + e.message);
    }
  };

  // Simulate a Touch event on demand
  const handleSimulateTouch = async () => {
    try {
      const b = backendRef.current;
      if (!b) return;

      const randomX = Math.floor(Math.random() * 800) + 100;
      const randomY = Math.floor(Math.random() * 600) + 50;

      await b.storeSystemLog({
        log_type: 'TOUCH',
        action: 'TOUCH_CANVAS_BUTTON',
        target: 'Quick Action > Instant Punch',
        status: 'SUCCESS',
        status_code: 200,
        execution_time_ms: 1,
        payload: { x: randomX, y: randomY, element: 'button', route: window.location.pathname },
        response_data: `Touch coordinate registered at (${randomX}, ${randomY})`
      });

      toast.success('Touch event captured and logged!');
    } catch (e) {
      toast.error('Touch simulation failed: ' + e.message);
    }
  };

  // Clear all logs in DB (Restricted to Super Admin: userType === 1)
  const handleConfirmClearLogs = async () => {
    if (!canClearLogs) {
      toast.error('Only Admins can clear the system logs.');
      setIsClearModalOpen(false);
      return;
    }
    setIsClearing(true);
    try {
      const b = backendRef.current;
      if (b) {
        const res = await b.clearSystemLogs();
        if (res && res.error === 'False') {
          setLogs([]);
          setStats({
            totalLogs: 0,
            apiCalls: 0,
            touchLogs: 0,
            systemEvents: 0,
            errors: 0,
            avgExecutionTimeMs: 0,
          });
          toast.success('All system logs successfully cleared');
        } else {
          toast.error(res?.message || 'Failed to clear logs');
        }
      }
    } catch (err) {
      toast.error('Error clearing logs: ' + err.message);
    } finally {
      setIsClearing(false);
      setIsClearModalOpen(false);
    }
  };

  // Export logs to JSON file
  const handleExportJson = () => {
    try {
      const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(filteredLogs, null, 2));
      const downloadAnchor = document.createElement('a');
      downloadAnchor.setAttribute('href', dataStr);
      downloadAnchor.setAttribute('download', `system_logs_${companyYmd()}.json`);
      document.body.appendChild(downloadAnchor);
      downloadAnchor.click();
      downloadAnchor.remove();
      toast.success('Exported ' + filteredLogs.length + ' logs to JSON');
    } catch (e) {
      toast.error('Export failed: ' + e.message);
    }
  };

  // Filter logs by tab, status, and search query
  const filteredLogs = logs.filter((item) => {
    // 1. Tab filter
    if (activeTab === 'API' && item.log_type !== 'API') return false;
    if (activeTab === 'TOUCH' && item.log_type !== 'TOUCH') return false;
    if (activeTab === 'SYSTEM' && item.log_type !== 'SYSTEM') return false;
    if (activeTab === 'ERROR') {
      const isErr = item.status === 'ERROR' || (item.status_code && item.status_code >= 400);
      if (!isErr) return false;
    }

    // 2. Status filter
    if (statusFilter !== 'ALL' && item.status !== statusFilter) return false;

    // 3. Search query
    if (searchQuery.trim() !== '') {
      const q = searchQuery.toLowerCase();
      const actionMatch = item.action && item.action.toLowerCase().includes(q);
      const targetMatch = item.target && item.target.toLowerCase().includes(q);
      const userMatch = item.username && item.username.toLowerCase().includes(q);
      const payloadMatch = item.payload && String(item.payload).toLowerCase().includes(q);
      const responseMatch = item.response_data && String(item.response_data).toLowerCase().includes(q);
      if (!actionMatch && !targetMatch && !userMatch && !payloadMatch && !responseMatch) {
        return false;
      }
    }

    return true;
  });

  return (
    <div className="flex-1 flex flex-col min-h-0 w-full" id="system-logs-container">
      {/* ─── Top Header Bar ──────────────────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4 shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-purple-600 text-white flex items-center justify-center shadow-md shrink-0">
            <Terminal size={20} />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl sm:text-2xl font-semibold text-slate-900 dark:text-white tracking-tight leading-none">
                System Logs & Telemetry
              </h1>

              {/* Live Streaming Badge */}
              <button
                type="button"
                onClick={() => {
                  setIsLiveStream((prev) => !prev);
                  if (!isLiveStream) setUnseenCount(0);
                }}
                className={`flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-bold border transition-all cursor-pointer ${
                  isLiveStream
                    ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 border-emerald-500/30 shadow-xs'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-300 dark:border-slate-700'
                }`}
                title={isLiveStream ? 'Live streaming is active (click to pause)' : 'Stream is paused (click to resume)'}
              >
                <span className="relative flex h-2 w-2">
                  {isLiveStream && (
                    <span className=" absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                  )}
                  <span
                    className={`relative inline-flex rounded-full h-2 w-2 ${
                      isLiveStream ? 'bg-emerald-500' : 'bg-slate-400'
                    }`}
                  ></span>
                </span>
                <span>{isLiveStream ? 'LIVE STREAM' : 'STREAM PAUSED'}</span>
              </button>
            </div>

            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              Real-time audit trail of all API gateway calls, system events, and user touch interactions
            </p>
          </div>
        </div>

        {/* Global Action Buttons */}
        <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap shrink-0 system-logs-allow-trace">
          {/* Test API Button */}
          <button
            onClick={handleSimulateApiCall}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-blue-50 dark:bg-blue-950/50 hover:bg-blue-100 dark:hover:bg-blue-900/50 text-blue-600 dark:text-blue-400 border border-blue-500/20 text-xs font-semibold transition-all cursor-pointer shadow-xs active:scale-95"
            title="Simulate an API request trace"
          >
            <Server size={13} />
            <span className="hidden lg:inline">Trace API</span>
          </button>

          {/* Test Touch Button */}
          <button
            onClick={handleSimulateTouch}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 text-xs font-semibold transition-all cursor-pointer shadow-xs active:scale-95"
            title="Simulate a touch gesture log"
          >
            <Touchpad size={13} />
            <span className="hidden lg:inline">Trace Touch</span>
          </button>

          {/* Export JSON Button */}
          <button
            onClick={handleExportJson}
            disabled={filteredLogs.length === 0}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 text-xs font-semibold transition-all cursor-pointer shadow-xs disabled:opacity-50"
            title="Export logs as JSON"
          >
            <Download size={13} />
            <span className="hidden sm:inline">Export</span>
          </button>

          {/* Refresh Button */}
          <button
            onClick={handleRefresh}
            disabled={isRefreshing}
            className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 transition-colors cursor-pointer"
            title="Refresh logs from database"
          >
            <RefreshCw size={14} className={isRefreshing ? 'animate-spin text-purple-600' : ''} />
          </button>

          {/* Clear Logs Button - Only visible for Super Admin (userType === 1) */}
          {canClearLogs && (
            <button
              onClick={() => setIsClearModalOpen(true)}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/50 hover:bg-rose-100 dark:hover:bg-rose-900/50 text-rose-600 dark:text-rose-400 border border-rose-500/20 text-xs font-semibold transition-all cursor-pointer shadow-xs"
              title="Clear all stored logs (Admin only)"
            >
              <Trash2 size={13} />
              <span className="hidden sm:inline">Clear</span>
            </button>
          )}
        </div>
      </div>

      {/* ─── Metric & KPI Stat Cards ─────────────────────────────────────── */}
      <LogStatsCards stats={stats} isLive={isLiveStream} />

      {/* ─── Controls & Filter Bar ───────────────────────────────────────── */}
      <div className="p-2 sm:p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800/80 shadow-xs mb-3 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-2.5 shrink-0 system-logs-allow-trace">
        {/* Left: Tab Categories */}
        <div className="flex items-center gap-1 overflow-x-auto pb-1 md:pb-0 custom-scrollbar">
          {[
            { id: 'ALL', label: 'All Logs', icon: Layers, count: logs.length },
            { id: 'API', label: 'API Calls', icon: Server, count: logs.filter((l) => l.log_type === 'API').length },
            { id: 'TOUCH', label: 'Touch & Clicks', icon: Touchpad, count: logs.filter((l) => l.log_type === 'TOUCH').length },
            { id: 'SYSTEM', label: 'System Calls', icon: Activity, count: logs.filter((l) => l.log_type === 'SYSTEM').length },
            { id: 'ERROR', label: 'Faults & Errors', icon: AlertTriangle, count: logs.filter((l) => l.status === 'ERROR' || (l.status_code && l.status_code >= 400)).length },
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
                  isActive
                    ? ' bg-purple-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Icon size={12.5} />
                <span>{tab.label}</span>
                <span
                  className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono ${
                    isActive
                      ? 'bg-white text-white'
                      : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Right: Search, Status Filter & View Toggle */}
        <div className="flex items-center gap-2 shrink-0">
          {/* Search Input */}
          <div className="relative flex-1 sm:w-56">
            <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search action, target, user..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-8 pr-3 py-1 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-hidden focus:ring-1 focus:ring-purple-500"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs"
              >
                ×
              </button>
            )}
          </div>

          {/* Status Dropdown */}
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-2.5 py-1 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-300 focus:outline-hidden"
          >
            <option value="ALL">All Status</option>
            <option value="SUCCESS">Success</option>
            <option value="ERROR">Errors</option>
            <option value="WARN">Warnings</option>
          </select>

          {/* View Mode Toggle: Terminal vs Table */}
          <div className="flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
            <button
              onClick={() => setViewMode('TERMINAL')}
              className={`p-1 rounded-md transition-all cursor-pointer ${
                viewMode === 'TERMINAL'
                  ? 'bg-white dark:bg-slate-700 text-purple-600 dark:text-purple-400 shadow-xs'
                  : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
              }`}
              title="Terminal Stream View"
            >
              <Terminal size={14} />
            </button>
            <button
              onClick={() => setViewMode('TABLE')}
              className={`p-1 rounded-md transition-all cursor-pointer ${
                viewMode === 'TABLE'
                  ? 'bg-white dark:bg-slate-700 text-purple-600 dark:text-purple-400 shadow-xs'
                  : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
              }`}
              title="Tabular Data View"
            >
              <TableIcon size={14} />
            </button>
          </div>
        </div>
      </div>

      {/* Unseen Logs Notification Pill (when stream is paused) */}
      {!isLiveStream && unseenCount > 0 && (
        <div className="mb-2 flex items-center justify-center">
          <button
            onClick={() => {
              setIsLiveStream(true);
              setUnseenCount(0);
              loadLogs();
            }}
            className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold shadow-md transition-all cursor-pointer"
          >
            <Radio size={12} className="animate-pulse" />
            <span>{unseenCount} new telemetry events available • Click to resume stream</span>
          </button>
        </div>
      )}

      {/* ─── Main Viewport: Terminal Console OR Table ────────────────────── */}
      <div className="flex-1 min-h-0 rounded-lg bg-slate-900 border border-slate-800 shadow-xl overflow-hidden flex flex-col relative">
        {/* Terminal Header Bar */}
        <div className="px-4 py-2 bg-slate-950/90 border-b border-slate-800/90 flex items-center justify-between text-xs shrink-0 select-none">
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1.5">
              <div className="w-2.5 h-2.5 rounded-full bg-rose-500/80"></div>
              <div className="w-2.5 h-2.5 rounded-full bg-amber-500/80"></div>
              <div className="w-2.5 h-2.5 rounded-full bg-emerald-500/80"></div>
            </div>
            <span className="font-mono text-[11px] text-slate-400 ml-2">
              telemetry@geniusbridgetech:~# tail -f /var/log/office_telemetry.log
            </span>
          </div>

          <div className="flex items-center gap-3 font-mono text-[10.5px] text-slate-400">
            <span>Showing {filteredLogs.length} events</span>
            <span className="text-slate-600">|</span>
            <span className="text-emerald-400 font-semibold flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 "></span>
              Fastify Gateway :2100
            </span>
          </div>
        </div>

        {/* Content Container */}
        <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-3">
          {isLoading ? (
            <div className="h-64 flex flex-col items-center justify-center gap-2.5 text-slate-400 font-mono text-xs">
              <RefreshCw size={20} className="animate-spin text-purple-500" />
              <span>Attaching telemetry stream reader...</span>
            </div>
          ) : filteredLogs.length === 0 ? (
            <div className="h-64 flex flex-col items-center justify-center gap-2 text-slate-500 font-mono text-xs text-center p-6">
              <Terminal size={32} className="text-slate-600 mb-1" />
              <span className="font-bold text-slate-400">No telemetry log entries match the current filter</span>
              <p className="text-[11px] text-slate-500 max-w-sm">
                Interact with the app, click around, or tap "Trace API" or "Trace Touch" above to generate live logs.
              </p>
            </div>
          ) : viewMode === 'TERMINAL' ? (
            /* ── Terminal Stream View ── */
            <div className="space-y-1 font-mono text-[11px]">
              {filteredLogs.map((log, index) => {
                const isTouch = log.log_type === 'TOUCH';
                const isApi = log.log_type === 'API';
                const isError = log.status === 'ERROR' || (log.status_code && log.status_code >= 400);
                const isWarn = log.status === 'WARN';

                const timeStr = log.date_created
                  ? new Date(log.date_created).toLocaleTimeString('en-US', {
                      hour12: false,
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    })
                  : '--:--:--';

                return (
                  <div
                    key={log.id || `live-${index}`}
                    onClick={() => setSelectedLog(log)}
                    className="p-1.5 sm:px-2.5 rounded-lg hover:bg-slate-800/80 border border-transparent hover:border-slate-700/60 transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 sm:gap-3 cursor-pointer group animate-in fade-in duration-100"
                  >
                    {/* Left: Timestamp + Type Badge + Action + Target */}
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <span className="text-slate-500 shrink-0 text-[10px] select-none">
                        [{timeStr}]
                      </span>

                      {/* Type Badge */}
                      <span
                        className={`text-[9.5px] font-bold px-1.5 py-0.2 rounded shrink-0 ${
                          isTouch
                            ? 'bg-emerald-950/80 text-emerald-400 border border-emerald-800/50'
                            : isApi
                            ? 'bg-blue-950/80 text-blue-400 border border-blue-800/50'
                            : isError
                            ? 'bg-rose-950/80 text-rose-400 border border-rose-800/50'
                            : 'bg-purple-950/80 text-purple-400 border border-purple-800/50'
                        }`}
                      >
                        {log.log_type}
                      </span>

                      {/* Action Name */}
                      <span
                        className={`font-bold shrink-0 ${
                          isError
                            ? 'text-rose-400'
                            : isTouch
                            ? 'text-emerald-300'
                            : isApi
                            ? 'text-cyan-300'
                            : 'text-purple-300'
                        }`}
                      >
                        {log.action}
                      </span>

                      {/* Target Endpoint or Element */}
                      <span className="text-slate-400 truncate text-[10.5px]">
                        {log.target || ''}
                      </span>
                    </div>

                    {/* Right: Latency + Status Pill + User Info + Details trigger */}
                    <div className="flex items-center gap-2 shrink-0 text-[10px] pl-6 sm:pl-0">
                      {log.execution_time_ms !== null && log.execution_time_ms !== undefined && (
                        <span className="text-amber-400/90 font-mono">
                          {log.execution_time_ms}ms
                        </span>
                      )}

                      <span
                        className={`px-1.5 py-0.2 rounded font-bold uppercase text-[9px] ${
                          isError
                            ? 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                            : isWarn
                            ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                            : 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                        }`}
                      >
                        {log.status_code ? `HTTP ${log.status_code}` : log.status}
                      </span>

                      <span className="text-slate-500 truncate max-w-[80px]">
                        @{log.username || 'System'}
                      </span>

                      <ChevronRight
                        size={12}
                        className="text-slate-600 group-hover:text-purple-400 group-hover:translate-x-0.5 transition-all"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            /* ── Tabular Data View ── */
            <div className="overflow-x-auto">
              <table className="mobile-cards w-full text-left text-xs font-mono text-slate-300">
                <thead>
                  <tr className="border-b border-slate-800 text-[10px] uppercase font-bold text-slate-400 bg-slate-950/40">
                    <th className="py-2.5 px-3">Time</th>
                    <th className="py-2.5 px-3">Type</th>
                    <th className="py-2.5 px-3">Action</th>
                    <th className="py-2.5 px-3">Target</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3">Latency</th>
                    <th className="py-2.5 px-3">User</th>
                    <th className="py-2.5 px-3 text-right">Inspect</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {filteredLogs.map((log) => {
                    const isError = log.status === 'ERROR' || (log.status_code && log.status_code >= 400);
                    return (
                      <tr
                        key={log.id}
                        onClick={() => setSelectedLog(log)}
                        className="hover:bg-slate-800/60 transition-colors cursor-pointer"
                      >
                        <td className="py-2 px-3 text-slate-400 text-[10px] whitespace-nowrap">
                          {log.date_created ? new Date(log.date_created).toLocaleTimeString() : 'Live'}
                        </td>
                        <td className="py-2 px-3">
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                            {log.log_type}
                          </span>
                        </td>
                        <td className="py-2 px-3 font-bold text-white whitespace-nowrap">
                          {log.action}
                        </td>
                        <td className="py-2 px-3 text-slate-400 truncate max-w-xs">
                          {log.target || '-'}
                        </td>
                        <td className="py-2 px-3">
                          <span
                            className={`text-[9.5px] font-bold px-1.5 py-0.5 rounded ${
                              isError
                                ? 'bg-rose-950 text-rose-400 border border-rose-800'
                                : 'bg-emerald-950 text-emerald-400 border border-emerald-800'
                            }`}
                          >
                            {log.status_code || log.status}
                          </span>
                        </td>
                        <td className="py-2 px-3 text-amber-400 text-[11px]">
                          {log.execution_time_ms ? `${log.execution_time_ms}ms` : '1ms'}
                        </td>
                        <td className="py-2 px-3 text-purple-300 font-semibold">
                          @{log.username || 'System'}
                        </td>
                        <td className="py-2 px-3 text-right">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedLog(log);
                            }}
                            className="p-1 rounded bg-slate-800 hover:bg-purple-600 text-slate-300 hover:text-white transition-colors"
                          >
                            <Eye size={12} />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* ─── Log Inspection Detail Modal ─────────────────────────────────── */}
      <LogDetailsModal
        log={selectedLog}
        isOpen={!!selectedLog}
        onClose={() => setSelectedLog(null)}
      />

      {/* ─── Clear All Logs Confirmation Modal (Super Admin only) ───────── */}
      {canClearLogs && (
        <ConfirmationModal
          isOpen={isClearModalOpen}
          onClose={() => setIsClearModalOpen(false)}
          onConfirm={handleConfirmClearLogs}
          isLoading={isClearing}
          title="Clear All System Logs"
          message="Are you sure you want to purge all system telemetry logs from MySQL database? This action cannot be undone."
          confirmText="Yes, Clear All Logs"
          cancelText="Cancel"
          variant="danger"
          icon={Trash2}
        />
      )}
    </div>
  );
}
