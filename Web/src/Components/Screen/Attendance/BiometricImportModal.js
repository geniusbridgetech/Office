import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { X, UploadCloud, FileText, CheckCircle2, AlertCircle, Save, Loader2, RefreshCw, Trash2, User } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import Backend from '../../Backend/Backend';

export default function BiometricImportModal({
  isOpen,
  onClose,
  onSuccess,
  users = []
}) {
  const toast = useToast();
  const [selectedUserId, setSelectedUserId] = useState('');
  const [targetMonth, setTargetMonth] = useState(new Date().getMonth() + 1);
  const [targetYear, setTargetYear] = useState(new Date().getFullYear());
  const [isParsing, setIsParsing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [parsedRecords, setParsedRecords] = useState([]);
  const [fileName, setFileName] = useState('');
  const [rawText, setRawText] = useState('');
  const [showRawTextInput, setShowRawTextInput] = useState(false);

  if (!isOpen) return null;

  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setFileName(file.name);
    setIsParsing(true);
    try {
      const reader = new FileReader();
      reader.onload = async (evt) => {
        try {
          const base64Data = evt.target.result;
          const backend = await new Backend().init();
          const res = await backend.parsePunchPdf({
            pdf_base64: base64Data,
            user_id: selectedUserId,
            target_month: targetMonth,
            target_year: targetYear
          });

          if (res && res.error === 'False' && res.data?.records) {
            setParsedRecords(res.data.records);
            toast.success(`Extracted ${res.data.records.length} punch records from ${file.name}`);
          } else {
            toast.error(res?.message || 'Could not parse attendance file');
          }
        } catch (err) {
          console.error('Parse PDF Error:', err);
          toast.error('Failed to parse biometric PDF report');
        } finally {
          setIsParsing(false);
        }
      };

      reader.onerror = () => {
        setIsParsing(false);
        toast.error('Error reading selected file');
      };

      reader.readAsDataURL(file);
    } catch (err) {
      setIsParsing(false);
      console.error(err);
      toast.error('File processing error');
    }
  };

  const handleParseRawText = async () => {
    if (!rawText.trim()) {
      toast.warning('Please paste punch machine text logs first');
      return;
    }

    setIsParsing(true);
    try {
      const backend = await new Backend().init();
      const res = await backend.parsePunchPdf({
        raw_text: rawText,
        user_id: selectedUserId,
        target_month: targetMonth,
        target_year: targetYear
      });

      if (res && res.error === 'False' && res.data?.records) {
        setParsedRecords(res.data.records);
        toast.success(`Extracted ${res.data.records.length} punch records from pasted text`);
      } else {
        toast.error(res?.message || 'Could not extract attendance records');
      }
    } catch (err) {
      console.error(err);
      toast.error('Error parsing raw text');
    } finally {
      setIsParsing(false);
    }
  };

  const handleUpdateRecord = (index, field, value) => {
    setParsedRecords(prev => {
      const updated = [...prev];
      updated[index] = { ...updated[index], [field]: value };
      
      // Auto recalculate duration if punches change
      if ((field === 'punch_in' || field === 'punch_out') && updated[index].punch_in && updated[index].punch_out) {
        try {
          const [h1, m1] = updated[index].punch_in.split(':').map(Number);
          const [h2, m2] = updated[index].punch_out.split(':').map(Number);
          if (!isNaN(h1) && !isNaN(m1) && !isNaN(h2) && !isNaN(m2)) {
            let diffMins = (h2 * 60 + m2) - (h1 * 60 + m1);
            if (diffMins < 0) diffMins += 24 * 60;
            const hours = Math.floor(diffMins / 60);
            const mins = diffMins % 60;
            updated[index].total_hours = `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
          }
        } catch (e) { }
      }
      return updated;
    });
  };

  const handleDeleteRecord = (index) => {
    setParsedRecords(prev => prev.filter((_, i) => i !== index));
  };

  const handleSaveToDatabase = async () => {
    if (!selectedUserId) {
      toast.warning('Please select the employee to assign these attendance records to');
      return;
    }

    if (parsedRecords.length === 0) {
      toast.warning('No punch records available to save');
      return;
    }

    setIsSaving(true);
    try {
      const backend = await new Backend().init();
      const recordsToSave = parsedRecords.map(r => ({
        user_id: selectedUserId,
        attendance_date: r.attendance_date,
        punch_in: r.punch_in,
        punch_out: r.punch_out,
        total_hours: r.total_hours || '08:00',
        status: r.status || 'Present',
        device_id: 'BIOMETRIC_PDF_IMPORT',
        source: 'PDF_IMPORT'
      }));

      const res = await backend.saveUserAttendance({
        user_id: selectedUserId,
        records: recordsToSave
      });

      if (res && res.error === 'False') {
        toast.success(`Successfully saved ${recordsToSave.length} attendance records to database!`);
        if (onSuccess) onSuccess();
        onClose();
      } else {
        toast.error(res?.message || 'Server failed to save attendance records');
      }
    } catch (err) {
      console.error('Batch Save Error:', err);
      toast.error('Server error saving batch attendance records');
    } finally {
      setIsSaving(false);
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[99999] flex items-center justify-center p-3 sm:p-4 bg-black/65 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="w-full max-w-4xl bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col max-h-[92vh]">
        
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-gradient-to-r from-purple-500/10 via-indigo-500/5 to-transparent">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-purple-600 text-white shadow-md shadow-purple-600/20">
              <UploadCloud size={20} />
            </div>
            <div>
              <h2 className="text-base font-black text-slate-900 dark:text-white">
                Biometric Punch Machine Importer
              </h2>
              <p className="text-xs text-slate-400">
                Import and parse eSSL, ZKTeco, Matrix or Realtime biometric machine reports (PDF / CSV)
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
        <div className="p-5 overflow-y-auto custom-scrollbar flex-1 space-y-4">
          
          {/* Target Mapping Settings */}
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Map To Employee *
              </label>
              <select
                value={selectedUserId}
                onChange={(e) => setSelectedUserId(e.target.value)}
                className="w-full px-3 py-2 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-purple-500 outline-none"
              >
                <option value="">-- Choose Employee --</option>
                {users.map(u => (
                  <option key={u.id} value={u.id}>
                    {u.name} (@{u.username})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Target Month
              </label>
              <select
                value={targetMonth}
                onChange={(e) => setTargetMonth(parseInt(e.target.value))}
                className="w-full px-3 py-2 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-purple-500 outline-none"
              >
                {Array.from({ length: 12 }, (_, i) => (
                  <option key={i + 1} value={i + 1}>
                    {new Date(2026, i, 1).toLocaleString('default', { month: 'long' })}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Target Year
              </label>
              <select
                value={targetYear}
                onChange={(e) => setTargetYear(parseInt(e.target.value))}
                className="w-full px-3 py-2 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-purple-500 outline-none"
              >
                <option value={2025}>2025</option>
                <option value={2026}>2026</option>
                <option value={2027}>2027</option>
              </select>
            </div>
          </div>

          {/* Upload Drop Area */}
          {!showRawTextInput ? (
            <div className="p-6 rounded-2xl bg-gradient-to-br from-purple-500/5 via-indigo-500/5 to-pink-500/5 border-2 border-dashed border-purple-500/30 dark:border-purple-500/20 text-center relative">
              <input
                id="biometric-modal-file-upload"
                type="file"
                accept=".pdf,.csv,.txt"
                onChange={handleFileUpload}
                disabled={isParsing}
                className="hidden"
              />

              <div className="flex flex-col items-center justify-center gap-2.5">
                <div className="w-12 h-12 rounded-2xl bg-purple-100 dark:bg-purple-950/60 text-purple-600 dark:text-purple-400 flex items-center justify-center shadow-inner">
                  {isParsing ? <Loader2 size={24} className="animate-spin" /> : <UploadCloud size={24} />}
                </div>

                <div>
                  <h3 className="text-sm font-black text-slate-900 dark:text-white">
                    {fileName ? `File Selected: ${fileName}` : 'Upload Biometric PDF or CSV Report'}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto mt-0.5">
                    Select the raw export file from your office biometric punch machine. Punch in & out timestamps will be automatically extracted.
                  </p>
                </div>

                <div className="flex items-center gap-2 mt-1">
                  <label
                    htmlFor="biometric-modal-file-upload"
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold shadow-md shadow-purple-600/25 transition-all cursor-pointer"
                  >
                    <FileText size={14} />
                    <span>{isParsing ? 'Parsing Document...' : 'Choose Biometric PDF'}</span>
                  </label>

                  <button
                    type="button"
                    onClick={() => setShowRawTextInput(true)}
                    className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-semibold transition-colors cursor-pointer"
                  >
                    Paste Text Logs
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  Paste Raw Punch Text Log
                </label>
                <button
                  type="button"
                  onClick={() => setShowRawTextInput(false)}
                  className="text-xs text-purple-600 dark:text-purple-400 font-bold hover:underline"
                >
                  Switch back to PDF Upload
                </button>
              </div>
              <textarea
                rows={4}
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                placeholder="e.g. 01/09/2026 09:32:00 In 18:31:00 Out..."
                className="w-full px-3 py-2 text-xs font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-purple-500"
              />
              <button
                type="button"
                onClick={handleParseRawText}
                disabled={isParsing || !rawText.trim()}
                className="flex items-center gap-2 px-4 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold shadow-md shadow-purple-600/25 transition-all cursor-pointer disabled:opacity-50"
              >
                {isParsing ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
                <span>Extract Punch Records</span>
              </button>
            </div>
          )}

          {/* Parsed Preview Table */}
          {parsedRecords.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <CheckCircle2 size={16} className="text-emerald-500" />
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                    Extracted Records Preview ({parsedRecords.length} Days)
                  </span>
                </div>
                <button
                  onClick={() => setParsedRecords([])}
                  className="text-xs text-rose-500 hover:text-rose-600 font-bold flex items-center gap-1"
                >
                  <Trash2 size={12} />
                  <span>Clear List</span>
                </button>
              </div>

              <div className="border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden max-h-60 overflow-y-auto custom-scrollbar">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-slate-100 dark:bg-slate-800/80 sticky top-0 border-b border-slate-200 dark:border-slate-700 text-[11px] font-bold text-slate-500">
                    <tr>
                      <th className="p-2.5">Date</th>
                      <th className="p-2.5">Punch In</th>
                      <th className="p-2.5">Punch Out</th>
                      <th className="p-2.5">Total Hours</th>
                      <th className="p-2.5">Status</th>
                      <th className="p-2.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {parsedRecords.map((rec, index) => (
                      <tr key={index} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/50">
                        <td className="p-2 font-mono font-bold text-slate-900 dark:text-white">
                          <input
                            type="date"
                            value={rec.attendance_date}
                            onChange={(e) => handleUpdateRecord(index, 'attendance_date', e.target.value)}
                            className="px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-mono"
                          />
                        </td>
                        <td className="p-2">
                          <input
                            type="time"
                            value={rec.punch_in || '09:00'}
                            onChange={(e) => handleUpdateRecord(index, 'punch_in', e.target.value)}
                            className="px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-mono"
                          />
                        </td>
                        <td className="p-2">
                          <input
                            type="time"
                            value={rec.punch_out || '18:00'}
                            onChange={(e) => handleUpdateRecord(index, 'punch_out', e.target.value)}
                            className="px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-mono"
                          />
                        </td>
                        <td className="p-2 font-mono text-purple-600 dark:text-purple-400 font-bold">
                          {rec.total_hours || '08:00'}
                        </td>
                        <td className="p-2">
                          <select
                            value={rec.status || 'Present'}
                            onChange={(e) => handleUpdateRecord(index, 'status', e.target.value)}
                            className="px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-bold"
                          >
                            <option value="Present">Present</option>
                            <option value="Half Day">Half Day</option>
                            <option value="Late">Late</option>
                            <option value="Absent">Absent</option>
                            <option value="Holiday">Holiday</option>
                          </select>
                        </td>
                        <td className="p-2 text-right">
                          <button
                            onClick={() => handleDeleteRecord(index)}
                            className="p-1 text-slate-400 hover:text-rose-600 transition-colors"
                          >
                            <X size={14} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-900/50">
          <div className="text-xs text-slate-500">
            {parsedRecords.length > 0 ? (
              <span>Ready to save <strong>{parsedRecords.length}</strong> records</span>
            ) : (
              <span>Select file above to start</span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-bold text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800 rounded-xl transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSaveToDatabase}
              disabled={isSaving || parsedRecords.length === 0 || !selectedUserId}
              className="flex items-center gap-2 px-5 py-2 rounded-xl bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-700 hover:to-pink-700 text-white text-xs font-bold shadow-lg shadow-purple-500/25 transition-all cursor-pointer disabled:opacity-50"
            >
              {isSaving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
              <span>Save All To Database ({parsedRecords.length})</span>
            </button>
          </div>
        </div>

      </div>
    </div>,
    document.body
  );
}
