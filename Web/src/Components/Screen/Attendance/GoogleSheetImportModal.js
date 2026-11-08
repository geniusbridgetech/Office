import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { X, FileSpreadsheet, Upload, CheckCircle2, AlertCircle, Loader2, Sparkles, HelpCircle } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import Backend from '../../Backend/Backend';

export default function GoogleSheetImportModal({
  isOpen,
  onClose,
  onSuccess,
  users = []
}) {
  const toast = useToast();
  const [pasteText, setPasteText] = useState('');
  const [parsedRows, setParsedRows] = useState([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isImporting, setIsImporting] = useState(false);

  if (!isOpen) return null;

  // Helper to parse pasted Google Sheets text in real-time
  const handleParseText = () => {
    if (!pasteText.trim()) {
      toast.error('Please paste your Google Sheet data first');
      return;
    }

    setIsProcessing(true);
    try {
      const lines = pasteText.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
      const userMap = new Map();
      users.forEach(u => {
        if (u.name) userMap.set(u.name.trim().toLowerCase(), u);
        if (u.username) userMap.set(u.username.trim().toLowerCase(), u);
        const firstName = u.name ? u.name.trim().split(' ')[0].toLowerCase() : '';
        if (firstName && !userMap.has(firstName)) {
          userMap.set(firstName, u);
        }
      });

      let currentDate = '';
      const rows = [];

      for (const line of lines) {
        const cols = line.split(/\t|,| {2,}/).map(c => c.trim());
        if (cols.length < 2) continue;

        // Skip header lines
        if (/^(date|name|employee|log in|login)/i.test(cols[0]) || /^(name|employee)/i.test(cols[1])) {
          continue;
        }

        let colDate = '';
        let colName = '';
        let colLogIn = '';
        let colB1Out = '';
        let colB1In = '';
        let colB2Out = '';
        let colB2In = '';
        let colB3Out = '';
        let colB3In = '';
        let colLogOut = '';

        const dateMatch = cols[0].match(/(\d{2}[-/.]\d{2}[-/.]\d{4}|\d{4}[-/.]\d{2}[-/.]\d{2})/);
        if (dateMatch) {
          currentDate = dateMatch[0];
          colDate = currentDate;
          colName = cols[1];
          colLogIn = cols[2];
          colB1Out = cols[3];
          colB1In = cols[4];
          colB2Out = cols[6]; // Skip break duration column if pasted with formula columns
          colB2In = cols[7];
          colB3Out = cols[9];
          colB3In = cols[10];
          colLogOut = cols[12] || cols[cols.length - 1];
        } else if (currentDate) {
          colDate = currentDate;
          colName = cols[0];
          colLogIn = cols[1];
          colB1Out = cols[2];
          colB1In = cols[3];
          colB2Out = cols[5];
          colB2In = cols[6];
          colB3Out = cols[8];
          colB3In = cols[9];
          colLogOut = cols[11] || cols[cols.length - 1];
        } else {
          continue;
        }

        if (!colName) continue;

        const cleanName = colName.toLowerCase();
        const matchedUser = userMap.get(cleanName) || userMap.get(cleanName.split(' ')[0]);

        rows.push({
          user_id: matchedUser?.id || null,
          matchedName: matchedUser?.name || 'Unknown / Unmatched',
          matchedUsername: matchedUser?.username || '',
          rawName: colName,
          attendance_date: colDate,
          punch_in: colLogIn,
          break1_out: colB1Out,
          break1_in: colB1In,
          break2_out: colB2Out,
          break2_in: colB2In,
          break3_out: colB3Out,
          break3_in: colB3In,
          punch_out: colLogOut
        });
      }

      setParsedRows(rows);
      if (rows.length > 0) {
        toast.success(`Parsed ${rows.length} rows from pasted sheet!`);
      } else {
        toast.warning('No matching rows detected. Check copy-paste format.');
      }
    } catch (e) {
      console.error('Parse error:', e);
      toast.error('Failed to parse sheet text');
    } finally {
      setIsProcessing(false);
    }
  };

  // Submit parsed data to Backend
  const handleImportSubmit = async () => {
    if (parsedRows.length === 0) {
      toast.error('Please parse the Google Sheet data first');
      return;
    }

    setIsImporting(true);
    try {
      const backend = await new Backend().init();
      const res = await backend.importAttendanceSheet({
        raw_text: pasteText,
        rows: parsedRows.filter(r => r.user_id)
      });

      if (res && res.error === 'False') {
        toast.success(`Successfully imported ${res.data?.importedCount || parsedRows.length} attendance records into database!`);
        if (onSuccess) onSuccess();
        onClose();
      } else {
        toast.error(res?.message || 'Import failed');
      }
    } catch (e) {
      console.error('Import error:', e);
      toast.error('Failed to save imported attendance');
    } finally {
      setIsImporting(false);
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[99999] flex items-center justify-center p-3 sm:p-4 bg-black/65 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="w-full max-w-4xl bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-gradient-to-r from-emerald-500/10 via-teal-500/5 to-transparent">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-emerald-600 text-white shadow-md shadow-emerald-600/20">
              <FileSpreadsheet size={18} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-black text-slate-900 dark:text-white">
                  Import Google Sheet / Excel In-Out Data
                </h2>
                <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                  SMART PARSER
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Copy rows from your "In - Out Time" Google Sheet and paste below to import directly into MySQL
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X size={16} />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-5 space-y-4 overflow-y-auto custom-scrollbar flex-1">
          {/* Instructions Box */}
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 text-xs text-slate-600 dark:text-slate-300 space-y-1.5">
            <div className="flex items-center gap-1.5 font-bold text-slate-900 dark:text-white">
              <Sparkles size={14} className="text-emerald-500" />
              <span>How to copy from your Google Sheet:</span>
            </div>
            <p className="text-[11.5px] leading-relaxed text-slate-500 dark:text-slate-400">
              1. Open your Google Sheet, select the rows (e.g. from <strong>Date</strong>, <strong>Name</strong> through <strong>Log Out</strong> or the entire table).<br />
              2. Press <kbd className="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-700 text-slate-900 dark:text-white font-mono text-[10px]">Cmd+C</kbd> or <kbd className="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-700 text-slate-900 dark:text-white font-mono text-[10px]">Ctrl+C</kbd>.<br />
              3. Paste directly into the box below and click <strong>"Parse Sheet Data"</strong>. All breaks, net times, due times, and statuses will be calculated automatically!
            </p>
          </div>

          {/* Paste Input Area */}
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              Paste Copied Google Sheet Content Here:
            </label>
            <textarea
              rows={5}
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              placeholder="Paste rows here (e.g. 20-08-2026  Sahil  08:58  11:00  11:15  15.00  01:00  01:45  45.00  04:00  04:15  15.00  06:00 ...)"
              className="w-full p-3 font-mono text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-emerald-500 custom-scrollbar"
            />
          </div>

          {/* Parse Button */}
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-400">
              {parsedRows.length > 0 ? `${parsedRows.length} rows parsed and ready` : 'No data parsed yet'}
            </span>
            <button
              onClick={handleParseText}
              disabled={isProcessing || !pasteText.trim()}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-800 dark:bg-slate-700 hover:bg-slate-900 dark:hover:bg-slate-600 text-white text-xs font-bold transition-all cursor-pointer disabled:opacity-50"
            >
              {isProcessing ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} className="text-emerald-400" />}
              <span>Parse Sheet Data</span>
            </button>
          </div>

          {/* Live Preview Table */}
          {parsedRows.length > 0 && (
            <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="px-3.5 py-2 bg-slate-100 dark:bg-slate-800 text-[11px] font-bold text-slate-700 dark:text-slate-200 flex items-center justify-between">
                <span>Parsed Preview ({parsedRows.length} employees)</span>
                <span className="text-[10px] text-emerald-600 font-bold">
                  {parsedRows.filter(r => r.user_id).length} matched with registered staff
                </span>
              </div>
              <div className="max-h-60 overflow-y-auto custom-scrollbar">
                <table className="w-full text-left text-[10.5px] border-collapse">
                  <thead className="bg-slate-50 dark:bg-slate-800/80 sticky top-0 text-slate-500 font-bold">
                    <tr>
                      <th className="py-2 px-2.5">Date</th>
                      <th className="py-2 px-2.5">Pasted Name</th>
                      <th className="py-2 px-2.5">Matched Account</th>
                      <th className="py-2 px-2 text-center">Log In</th>
                      <th className="py-2 px-2 text-center">1st Break</th>
                      <th className="py-2 px-2 text-center">2nd Break</th>
                      <th className="py-2 px-2 text-center">3rd Break</th>
                      <th className="py-2 px-2 text-center">Log Out</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono">
                    {parsedRows.map((r, i) => (
                      <tr key={i} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40">
                        <td className="py-1.5 px-2.5 font-bold">{r.attendance_date}</td>
                        <td className="py-1.5 px-2.5 font-sans font-bold">{r.rawName}</td>
                        <td className="py-1.5 px-2.5 font-sans">
                          {r.user_id ? (
                            <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                              ✓ {r.matchedName} (@{r.matchedUsername})
                            </span>
                          ) : (
                            <span className="text-rose-500 font-bold">
                              ✗ No user match found
                            </span>
                          )}
                        </td>
                        <td className="py-1.5 px-2 text-center">{r.punch_in || '-'}</td>
                        <td className="py-1.5 px-2 text-center">{r.break1_out && r.break1_in ? `${r.break1_out}-${r.break1_in}` : '-'}</td>
                        <td className="py-1.5 px-2 text-center">{r.break2_out && r.break2_in ? `${r.break2_out}-${r.break2_in}` : '-'}</td>
                        <td className="py-1.5 px-2 text-center">{r.break3_out && r.break3_in ? `${r.break3_out}-${r.break3_in}` : '-'}</td>
                        <td className="py-1.5 px-2 text-center font-bold">{r.punch_out || '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/50 flex items-center justify-between">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-bold text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-xl transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleImportSubmit}
            disabled={isImporting || parsedRows.length === 0}
            className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white text-xs font-bold shadow-lg shadow-emerald-500/25 transition-all cursor-pointer disabled:opacity-50"
          >
            {isImporting ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
            <span>Save & Import {parsedRows.filter(r => r.user_id).length} Records to MySQL</span>
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
