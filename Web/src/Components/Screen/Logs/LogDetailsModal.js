import React, { useState } from 'react';
import {
  X,
  Copy,
  Check,
  Server,
  Touchpad,
  Cpu,
  AlertTriangle,
  Clock,
  User,
  Shield,
  Smartphone,
  Globe,
  Terminal,
  ExternalLink
} from 'lucide-react';

export default function LogDetailsModal({ log, isOpen, onClose }) {
  const [copiedSection, setCopiedSection] = useState('');

  if (!isOpen || !log) return null;

  const handleCopy = (text, sectionName) => {
    if (!text) return;
    navigator.clipboard.writeText(typeof text === 'object' ? JSON.stringify(text, null, 2) : String(text));
    setCopiedSection(sectionName);
    setTimeout(() => setCopiedSection(''), 1800);
  };

  const formattedDate = log.date_created
    ? new Date(log.date_created).toLocaleString('en-US', {
        dateStyle: 'medium',
        timeStyle: 'medium',
      })
    : 'Just now';

  // Format payload JSON safely
  let parsedPayload = log.payload;
  if (typeof log.payload === 'string') {
    try {
      parsedPayload = JSON.parse(log.payload);
    } catch (e) {
      parsedPayload = log.payload;
    }
  }

  // Format response data safely
  let parsedResponse = log.response_data;
  if (typeof log.response_data === 'string') {
    try {
      parsedResponse = JSON.parse(log.response_data);
    } catch (e) {
      parsedResponse = log.response_data;
    }
  }

  const isTouch = log.log_type === 'TOUCH';
  const isApi = log.log_type === 'API';
  const isError = log.status === 'ERROR' || (log.status_code && log.status_code >= 400);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/60 animate-in fade-in duration-150">
      <div
        className="w-full max-w-2xl bg-white dark:bg-slate-900 rounded-lg shadow-xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col max-h-[90vh] animate-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3 bg-slate-50/50 dark:bg-slate-800/40">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                isError
                  ? 'bg-rose-100 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400'
                  : isTouch
                  ? 'bg-emerald-100 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400'
                  : isApi
                  ? 'bg-blue-100 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400'
                  : 'bg-purple-100 dark:bg-purple-950/50 text-purple-600 dark:text-purple-400'
              }`}
            >
              {isTouch ? <Touchpad size={16} /> : isApi ? <Server size={16} /> : isError ? <AlertTriangle size={16} /> : <Cpu size={16} />}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-700/70 text-slate-700 dark:text-slate-300">
                  {log.log_type}
                </span>
                <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                  {log.action}
                </span>
              </div>
              <p className="text-[10px] text-slate-400 font-mono truncate mt-0.5">
                Log ID #{log.id || 'LIVE'} • {formattedDate}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span
              className={`text-[10.5px] font-bold px-2 py-0.5 rounded-full border ${
                isError
                  ? 'bg-rose-50 text-rose-600 dark:bg-rose-950/40 dark:text-rose-400 border-rose-500/20'
                  : log.status === 'WARN'
                  ? 'bg-amber-50 text-amber-600 dark:bg-amber-950/40 dark:text-amber-400 border-amber-500/20'
                  : 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-400 border-emerald-500/20'
              }`}
            >
              {log.status_code ? `HTTP ${log.status_code}` : log.status}
            </span>
            <button
              onClick={onClose}
              className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4 custom-scrollbar text-xs">
          {/* Key Attributes Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-1.5 text-slate-400 text-[10px] font-medium mb-1">
                <Clock size={11} />
                <span>Execution Time</span>
              </div>
              <div className="font-mono font-bold text-slate-900 dark:text-white text-xs">
                {log.execution_time_ms !== null && log.execution_time_ms !== undefined ? `${log.execution_time_ms} ms` : '1 ms'}
              </div>
            </div>

            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-1.5 text-slate-400 text-[10px] font-medium mb-1">
                <User size={11} />
                <span>Triggered By</span>
              </div>
              <div className="font-semibold text-slate-900 dark:text-white text-xs truncate">
                {log.username || 'System User'}
              </div>
            </div>

            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-1.5 text-slate-400 text-[10px] font-medium mb-1">
                <Globe size={11} />
                <span>Client IP</span>
              </div>
              <div className="font-mono font-semibold text-slate-900 dark:text-white text-xs truncate">
                {log.ip_address || '127.0.0.1'}
              </div>
            </div>

            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-1.5 text-slate-400 text-[10px] font-medium mb-1">
                <Smartphone size={11} />
                <span>Target Element</span>
              </div>
              <div className="font-mono font-semibold text-purple-600 dark:text-purple-400 text-xs truncate" title={log.target}>
                {log.target || 'General'}
              </div>
            </div>
          </div>

          {/* Device User Agent Info */}
          {log.device && (
            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800 text-[11px]">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-0.5">
                Device / Client Environment:
              </span>
              <span className="font-mono text-slate-700 dark:text-slate-300 break-all">
                {log.device}
              </span>
            </div>
          )}

          {/* Touch Coordinates Highlight (if TOUCH log) */}
          {isTouch && parsedPayload && parsedPayload.x !== undefined && (
            <div className="p-3 rounded-xl bg-emerald-50/60 dark:bg-emerald-950/30 border border-emerald-500/20 text-emerald-800 dark:text-emerald-300 flex items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2">
                <Touchpad size={16} className="text-emerald-500 shrink-0" />
                <div>
                  <span className="font-bold">Touch Gesture Screen Coordinates: </span>
                  <span className="font-mono font-bold bg-emerald-200/50 dark:bg-emerald-900/50 px-1.5 py-0.5 rounded text-[11px]">
                    X: {parsedPayload.x}px, Y: {parsedPayload.y}px
                  </span>
                </div>
              </div>
              <span className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400 shrink-0">
                Viewport: {parsedPayload.viewport || 'Full Display'}
              </span>
            </div>
          )}

          {/* Request / Action Payload */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-900 overflow-hidden text-slate-200">
            <div className="px-3 py-1.5 bg-slate-950/80 border-b border-slate-800 flex items-center justify-between text-[11px]">
              <span className="font-mono font-bold text-slate-400 flex items-center gap-1.5">
                <Terminal size={12} className="text-purple-400" />
                Payload / Telemetry Details
              </span>
              <button
                onClick={() => handleCopy(parsedPayload, 'payload')}
                className="flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors cursor-pointer text-[10px]"
              >
                {copiedSection === 'payload' ? <Check size={11} className="text-emerald-400" /> : <Copy size={11} />}
                <span>{copiedSection === 'payload' ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
            <pre className="p-3 text-[11px] font-mono overflow-x-auto max-h-48 custom-scrollbar text-purple-200/90 leading-relaxed">
              {parsedPayload ? (typeof parsedPayload === 'object' ? JSON.stringify(parsedPayload, null, 2) : String(parsedPayload)) : 'No payload recorded'}
            </pre>
          </div>

          {/* Response / Result Summary */}
          {parsedResponse && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-900 overflow-hidden text-slate-200">
              <div className="px-3 py-1.5 bg-slate-950/80 border-b border-slate-800 flex items-center justify-between text-[11px]">
                <span className="font-mono font-bold text-slate-400 flex items-center gap-1.5">
                  <ExternalLink size={12} className="text-emerald-400" />
                  Response / Outcome
                </span>
                <button
                  onClick={() => handleCopy(parsedResponse, 'response')}
                  className="flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors cursor-pointer text-[10px]"
                >
                  {copiedSection === 'response' ? <Check size={11} className="text-emerald-400" /> : <Copy size={11} />}
                  <span>{copiedSection === 'response' ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
              <pre className="p-3 text-[11px] font-mono overflow-x-auto max-h-40 custom-scrollbar text-emerald-200/90 leading-relaxed">
                {typeof parsedResponse === 'object' ? JSON.stringify(parsedResponse, null, 2) : String(parsedResponse)}
              </pre>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="px-5 py-3 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 flex items-center justify-between">
          <button
            onClick={() => handleCopy(log, 'all')}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-700/60 transition-colors text-xs font-semibold cursor-pointer"
          >
            {copiedSection === 'all' ? <Check size={12} className="text-emerald-500" /> : <Copy size={12} />}
            <span>{copiedSection === 'all' ? 'Copied Full Log JSON' : 'Copy Full Raw JSON'}</span>
          </button>

          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white font-semibold text-xs shadow-xs transition-all cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
