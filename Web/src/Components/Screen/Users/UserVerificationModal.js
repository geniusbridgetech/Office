import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  ShieldCheck,
  ShieldAlert,
  X,
  CreditCard,
  FileText,
  UploadCloud,
  CheckCircle2,
  AlertCircle,
  Eye,
  Trash2,
  FileCheck,
  Building2,
  Award,
  History,
  RefreshCw
} from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import Backend from '../../Backend/Backend';

export default function UserVerificationModal({ isOpen, onClose, user, onSaveVerification }) {
  const toast = useToast();
  const [isSaving, setIsSaving] = useState(false);
  const [previewDoc, setPreviewDoc] = useState(null);
  const [docLogs, setDocLogs] = useState([]);
  const [isLoadingLogs, setIsLoadingLogs] = useState(false);

  const [formData, setFormData] = useState({
    id: '',
    aadhar_number: '',
    aadhar_image: '',
    pan_number: '',
    pan_image: '',
    leaving_certificate: '',
    offer_letter: '',
    experience_letter: '',
    other_certificate: '',
    is_verified: 0,
    remarks: '',
  });

  const loadDocLogs = async (userId) => {
    if (!userId) return;
    setIsLoadingLogs(true);
    try {
      const backend = await new Backend().init();
      const res = await backend.getUserDocumentLogs({ user_id: userId });
      if (res && res.error === 'False' && Array.isArray(res.data)) {
        setDocLogs(res.data);
      }
    } catch (e) {
      console.warn('Failed to load document logs:', e);
    } finally {
      setIsLoadingLogs(false);
    }
  };

  useEffect(() => {
    if (user && isOpen) {
      setFormData({
        id: user.id || '',
        aadhar_number: user.aadhar_number || '',
        aadhar_image: user.aadhar_image || '',
        pan_number: user.pan_number || '',
        pan_image: user.pan_image || '',
        leaving_certificate: user.leaving_certificate || '',
        offer_letter: user.offer_letter || '',
        experience_letter: user.experience_letter || '',
        other_certificate: user.other_certificate || '',
        is_verified: user.is_verified === 1 || user.is_verified === true ? 1 : 0,
        remarks: '',
      });
      loadDocLogs(user.id);
    }
  }, [user, isOpen]);

  if (!isOpen || !user) return null;

  const handleFileUpload = (field, e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 5 * 1024 * 1024) {
      toast.warning('File size exceeds 5MB limit. Please upload a smaller image.');
      return;
    }

    const reader = new FileReader();
    reader.onloadend = () => {
      setFormData(prev => ({ ...prev, [field]: reader.result }));
      toast.success(`${field.replace('_', ' ').toUpperCase()} uploaded successfully!`);
    };
    reader.readAsDataURL(file);
  };

  const handleRemoveDoc = (field) => {
    setFormData(prev => ({ ...prev, [field]: '' }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      const payload = {
        id: user.id,
        aadhar_number: formData.aadhar_number.trim(),
        aadhar_image: formData.aadhar_image,
        pan_number: formData.pan_number.trim().toUpperCase(),
        pan_image: formData.pan_image,
        leaving_certificate: formData.leaving_certificate,
        offer_letter: formData.offer_letter,
        experience_letter: formData.experience_letter,
        other_certificate: formData.other_certificate,
        is_verified: parseInt(formData.is_verified) || 0,
        remarks: formData.remarks?.trim() || 'Document details updated',
        updated_by: localStorage.getItem('username') || 'Admin',
      };

      const ok = await onSaveVerification(payload);
      if (ok) {
        onClose();
      }
    } catch (err) {
      console.error('Error saving verification details:', err);
      toast.error('Failed to save verification documents');
    } finally {
      setIsSaving(false);
    }
  };

  return createPortal(
    <>
      <div className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/65 p-3 sm:p-4 animate-in fade-in duration-150">
        <div className="relative w-full max-w-2xl bg-white dark:bg-slate-900 rounded-lg shadow-xl border border-slate-200 dark:border-slate-800 overflow-hidden max-h-[92vh] flex flex-col">
          
          {/* Modal Header */}
          <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-slate-50/80 dark:bg-slate-800/40 shrink-0">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-purple-600 text-white flex items-center justify-center font-bold text-sm shadow-md">
                {user.name ? user.name.charAt(0) : user.username ? user.username.charAt(0) : 'U'}
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    {user.name || user.username}
                  </h3>
                  <span className="text-[10px] font-mono text-purple-600 dark:text-purple-400 font-bold px-1.5 py-0.5 rounded bg-purple-50 dark:bg-purple-950/60 border border-purple-200 dark:border-purple-800">
                    @{user.username}
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  User KYC Verification & Documents Management
                </p>
              </div>
            </div>

            <button
              onClick={onClose}
              disabled={isSaving}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <X size={18} />
            </button>
          </div>

          {/* Modal Form Scrollable Body */}
          <form onSubmit={handleSubmit} className="p-5 overflow-y-auto space-y-5 flex-1 text-xs">

            {/* Verification Status Banner & Toggle */}
            <div className={`p-4 rounded-xl border flex items-center justify-between gap-3 ${
              formData.is_verified === 1
                ? 'bg-emerald-50/80 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-800/60 text-emerald-800 dark:text-emerald-300'
                : 'bg-amber-50/80 dark:bg-amber-950/20 border-amber-200 dark:border-amber-800/60 text-amber-800 dark:text-amber-300'
            }`}>
              <div className="flex items-center gap-3">
                {formData.is_verified === 1 ? (
                  <ShieldCheck size={26} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                ) : (
                  <ShieldAlert size={26} className="text-amber-600 dark:text-amber-400 shrink-0" />
                )}
                <div>
                  <div className="font-bold text-sm">
                    {formData.is_verified === 1 ? 'Verified User Account' : 'Verification Pending'}
                  </div>
                  <div className="text-[11px] opacity-80">
                    {formData.is_verified === 1
                      ? 'All mandatory identity documents have been verified.'
                      : 'Review submitted identification documents and verify the account.'}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setFormData(prev => ({ ...prev, is_verified: prev.is_verified === 1 ? 0 : 1 }))}
                className={`px-3 py-1.5 rounded-xl font-bold text-xs transition-all cursor-pointer shrink-0 ${
                  formData.is_verified === 1
                    ? 'bg-emerald-600 text-white shadow-xs hover:bg-emerald-700'
                    : 'bg-amber-600 text-white shadow-xs hover:bg-amber-700'
                }`}
              >
                {formData.is_verified === 1 ? 'Mark as Unverified' : 'Mark as Verified'}
              </button>
            </div>

            {/* ─── 1. Identity Documents (Aadhar & PAN) ─────────────── */}
            <div className="space-y-3">
              <h4 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-1.5 border-b border-slate-100 dark:border-slate-800 pb-1.5">
                <CreditCard size={14} className="text-purple-600 dark:text-purple-400" />
                <span>Identity & Government IDs</span>
              </h4>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Aadhar Card */}
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                      <FileCheck size={14} className="text-indigo-600" />
                      <span>Aadhar Card</span>
                    </span>
                    {formData.aadhar_image && (
                      <span className="text-[10px] text-emerald-600 font-bold bg-emerald-50 dark:bg-emerald-950/60 px-1.5 py-0.5 rounded border border-emerald-200">
                        Uploaded
                      </span>
                    )}
                  </div>

                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">Aadhar Number (12 Digits)</label>
                    <input
                      type="text"
                      placeholder="1234 5678 9012"
                      maxLength={14}
                      value={formData.aadhar_number}
                      onChange={(e) => setFormData({ ...formData, aadhar_number: e.target.value })}
                      className="w-full px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono text-xs text-slate-900 dark:text-white focus:ring-1 focus:ring-purple-500 focus:outline-hidden font-semibold"
                    />
                  </div>

                  {/* Document Preview / Upload */}
                  {formData.aadhar_image ? (
                    <div className="flex items-center justify-between p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                      <button
                        type="button"
                        onClick={() => setPreviewDoc({ title: 'Aadhar Card', src: formData.aadhar_image })}
                        className="flex items-center gap-1.5 text-xs text-purple-600 dark:text-purple-400 font-bold hover:underline cursor-pointer truncate"
                      >
                        <Eye size={13} />
                        <span>View Aadhar Document</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveDoc('aadhar_image')}
                        className="text-rose-500 hover:text-rose-700 p-1 cursor-pointer"
                        title="Remove Document"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  ) : (
                    <label className="flex items-center justify-center gap-2 p-2.5 rounded-lg border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-purple-500 hover:bg-purple-50/50 dark:hover:bg-purple-950/20 text-slate-500 dark:text-slate-400 cursor-pointer transition-colors text-[11px] font-medium">
                      <UploadCloud size={14} />
                      <span>Upload Aadhar Card Image</span>
                      <input
                        type="file"
                        accept="image/*,.pdf"
                        onChange={(e) => handleFileUpload('aadhar_image', e)}
                        className="hidden"
                      />
                    </label>
                  )}
                </div>

                {/* PAN Card */}
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                      <CreditCard size={14} className="text-blue-600" />
                      <span>PAN Card</span>
                    </span>
                    {formData.pan_image && (
                      <span className="text-[10px] text-emerald-600 font-bold bg-emerald-50 dark:bg-emerald-950/60 px-1.5 py-0.5 rounded border border-emerald-200">
                        Uploaded
                      </span>
                    )}
                  </div>

                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">PAN Number (10 Alphanumeric)</label>
                    <input
                      type="text"
                      placeholder="ABCDE1234F"
                      maxLength={10}
                      value={formData.pan_number}
                      onChange={(e) => setFormData({ ...formData, pan_number: e.target.value.toUpperCase() })}
                      className="w-full px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono text-xs text-slate-900 dark:text-white focus:ring-1 focus:ring-purple-500 focus:outline-hidden uppercase font-bold"
                    />
                  </div>

                  {/* Document Preview / Upload */}
                  {formData.pan_image ? (
                    <div className="flex items-center justify-between p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                      <button
                        type="button"
                        onClick={() => setPreviewDoc({ title: 'PAN Card', src: formData.pan_image })}
                        className="flex items-center gap-1.5 text-xs text-purple-600 dark:text-purple-400 font-bold hover:underline cursor-pointer truncate"
                      >
                        <Eye size={13} />
                        <span>View PAN Document</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveDoc('pan_image')}
                        className="text-rose-500 hover:text-rose-700 p-1 cursor-pointer"
                        title="Remove Document"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  ) : (
                    <label className="flex items-center justify-center gap-2 p-2.5 rounded-lg border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-purple-500 hover:bg-purple-50/50 dark:hover:bg-purple-950/20 text-slate-500 dark:text-slate-400 cursor-pointer transition-colors text-[11px] font-medium">
                      <UploadCloud size={14} />
                      <span>Upload PAN Card Image</span>
                      <input
                        type="file"
                        accept="image/*,.pdf"
                        onChange={(e) => handleFileUpload('pan_image', e)}
                        className="hidden"
                      />
                    </label>
                  )}
                </div>
              </div>
            </div>

            {/* ─── 2. Office & Employment Certificates ───────────────── */}
            <div className="space-y-3">
              <h4 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-1.5 border-b border-slate-100 dark:border-slate-800 pb-1.5">
                <Building2 size={14} className="text-purple-600 dark:text-purple-400" />
                <span>Employment & Official Certificates</span>
              </h4>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {/* Leaving Certificate */}
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-800 dark:text-slate-200 text-[11px] flex items-center gap-1">
                      <FileText size={13} className="text-amber-600" />
                      <span>Leaving Certificate</span>
                    </span>
                  </div>
                  {formData.leaving_certificate ? (
                    <div className="flex items-center justify-between p-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                      <button
                        type="button"
                        onClick={() => setPreviewDoc({ title: 'Leaving Certificate', src: formData.leaving_certificate })}
                        className="flex items-center gap-1 text-[11px] text-purple-600 font-bold hover:underline cursor-pointer truncate"
                      >
                        <Eye size={12} />
                        <span>View File</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveDoc('leaving_certificate')}
                        className="text-rose-500 hover:text-rose-700 p-0.5 cursor-pointer"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  ) : (
                    <label className="flex flex-col items-center justify-center p-3 rounded-lg border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-purple-500 hover:bg-purple-50/40 text-slate-500 cursor-pointer transition-colors text-[10px] text-center font-medium">
                      <UploadCloud size={16} className="mb-1 text-slate-400" />
                      <span>Upload Certificate</span>
                      <input
                        type="file"
                        accept="image/*,.pdf"
                        onChange={(e) => handleFileUpload('leaving_certificate', e)}
                        className="hidden"
                      />
                    </label>
                  )}
                </div>

                {/* Offer Letter / Officer Letter */}
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-800 dark:text-slate-200 text-[11px] flex items-center gap-1">
                      <Building2 size={13} className="text-emerald-600" />
                      <span>Officer / Offer Letter</span>
                    </span>
                  </div>
                  {formData.offer_letter ? (
                    <div className="flex items-center justify-between p-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                      <button
                        type="button"
                        onClick={() => setPreviewDoc({ title: 'Officer / Offer Letter', src: formData.offer_letter })}
                        className="flex items-center gap-1 text-[11px] text-purple-600 font-bold hover:underline cursor-pointer truncate"
                      >
                        <Eye size={12} />
                        <span>View File</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveDoc('offer_letter')}
                        className="text-rose-500 hover:text-rose-700 p-0.5 cursor-pointer"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  ) : (
                    <label className="flex flex-col items-center justify-center p-3 rounded-lg border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-purple-500 hover:bg-purple-50/40 text-slate-500 cursor-pointer transition-colors text-[10px] text-center font-medium">
                      <UploadCloud size={16} className="mb-1 text-slate-400" />
                      <span>Upload Letter</span>
                      <input
                        type="file"
                        accept="image/*,.pdf"
                        onChange={(e) => handleFileUpload('offer_letter', e)}
                        className="hidden"
                      />
                    </label>
                  )}
                </div>

                {/* Experience Letter */}
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-800 dark:text-slate-200 text-[11px] flex items-center gap-1">
                      <Building2 size={13} className="text-emerald-600" />
                      <span>Experience Letter</span>
                    </span>
                  </div>
                  {formData.experience_letter ? (
                    <div className="flex items-center justify-between p-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                      <button
                        type="button"
                        onClick={() => setPreviewDoc({ title: 'Experience Letter', src: formData.experience_letter })}
                        className="flex items-center gap-1 text-[11px] text-purple-600 font-bold hover:underline cursor-pointer truncate"
                      >
                        <Eye size={12} />
                        <span>View File</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveDoc('experience_letter')}
                        className="text-rose-500 hover:text-rose-700 p-0.5 cursor-pointer"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  ) : (
                    <label className="flex flex-col items-center justify-center p-3 rounded-lg border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-purple-500 hover:bg-purple-50/40 text-slate-500 cursor-pointer transition-colors text-[10px] text-center font-medium">
                      <UploadCloud size={16} className="mb-1 text-slate-400" />
                      <span>Upload Letter</span>
                      <input
                        type="file"
                        accept="image/*,.pdf"
                        onChange={(e) => handleFileUpload('experience_letter', e)}
                        className="hidden"
                      />
                    </label>
                  )}
                </div>

                {/* Other Certificate */}
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-800 dark:text-slate-200 text-[11px] flex items-center gap-1">
                      <Award size={13} className="text-purple-600" />
                      <span>Other Certificate</span>
                    </span>
                  </div>
                  {formData.other_certificate ? (
                    <div className="flex items-center justify-between p-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                      <button
                        type="button"
                        onClick={() => setPreviewDoc({ title: 'Other Certificate', src: formData.other_certificate })}
                        className="flex items-center gap-1 text-[11px] text-purple-600 font-bold hover:underline cursor-pointer truncate"
                      >
                        <Eye size={12} />
                        <span>View File</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveDoc('other_certificate')}
                        className="text-rose-500 hover:text-rose-700 p-0.5 cursor-pointer"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  ) : (
                    <label className="flex flex-col items-center justify-center p-3 rounded-lg border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-purple-500 hover:bg-purple-50/40 text-slate-500 cursor-pointer transition-colors text-[10px] text-center font-medium">
                      <UploadCloud size={16} className="mb-1 text-slate-400" />
                      <span>Upload Other</span>
                      <input
                        type="file"
                        accept="image/*,.pdf"
                        onChange={(e) => handleFileUpload('other_certificate', e)}
                        className="hidden"
                      />
                    </label>
                  )}
                </div>
              </div>
            </div>

            {/* ─── 3. Verification & Edit Remarks ─────────────────────── */}
            <div className="space-y-1">
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300">
                Verification / Edit Notes (Saved in Audit Record)
              </label>
              <input
                type="text"
                placeholder="e.g. Aadhar & PAN verified with original physical copies"
                value={formData.remarks}
                onChange={(e) => setFormData({ ...formData, remarks: e.target.value })}
                className="w-full px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:ring-1 focus:ring-purple-500 focus:outline-hidden font-medium"
              />
            </div>

            {/* ─── 4. Document Edit & Audit Records History ─────────────── */}
            <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-1.5">
                  <History size={14} className="text-purple-600 dark:text-purple-400" />
                  <span>Document Revision Audit Records ({docLogs.length})</span>
                </h4>
                <button
                  type="button"
                  onClick={() => loadDocLogs(user.id)}
                  disabled={isLoadingLogs}
                  className="text-[10px] text-purple-600 dark:text-purple-400 font-bold hover:underline cursor-pointer flex items-center gap-1"
                >
                  <RefreshCw size={10} className={isLoadingLogs ? 'animate-spin' : ''} />
                  <span>Refresh</span>
                </button>
              </div>

              {docLogs.length === 0 ? (
                <div className="p-3 text-center rounded-xl bg-slate-50 dark:bg-slate-800/40 text-[11px] text-slate-400 border border-slate-200/60 dark:border-slate-700/60">
                  {isLoadingLogs ? 'Loading document revision records...' : 'No previous edit records logged yet. New edits will appear here.'}
                </div>
              ) : (
                <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                  {docLogs.map((log) => (
                    <div
                      key={log.id}
                      className="p-2 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-[11px] flex flex-col sm:flex-row sm:items-center justify-between gap-1.5"
                    >
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2">
                          <span className={`px-1.5 py-0.2 rounded text-[9px] font-bold ${
                            log.is_verified === 1
                              ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300'
                              : 'bg-amber-100 dark:bg-amber-950/70 text-amber-700 dark:text-amber-300'
                          }`}>
                            {log.is_verified === 1 ? 'VERIFIED' : 'UNVERIFIED'}
                          </span>
                          <span className="font-bold text-slate-800 dark:text-slate-200">
                            {log.action_type || 'DOCUMENT_EDIT'}
                          </span>
                          <span className="text-[10px] text-slate-400 font-mono">
                            by @{log.updated_by || 'Admin'}
                          </span>
                        </div>
                        <p className="text-[10.5px] text-slate-500 dark:text-slate-400 italic">
                          "{log.remarks || 'Document details saved'}"
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0 text-[10px] text-slate-400">
                        <div className="flex items-center gap-1 font-mono text-[9px]">
                          {log.has_aadhar === 1 && <span className="px-1 py-0.2 rounded bg-indigo-50 dark:bg-indigo-950 text-indigo-600 font-semibold">Aadhar</span>}
                          {log.has_pan === 1 && <span className="px-1 py-0.2 rounded bg-blue-50 dark:bg-blue-950 text-blue-600 font-semibold">PAN</span>}
                          {log.has_leaving_cert === 1 && <span className="px-1 py-0.2 rounded bg-amber-50 dark:bg-amber-950 text-amber-600 font-semibold">Leaving</span>}
                          {log.has_offer_letter === 1 && <span className="px-1 py-0.2 rounded bg-emerald-50 dark:bg-emerald-950 text-emerald-600 font-semibold">Offer</span>}
                          {log.has_other_cert === 1 && <span className="px-1 py-0.2 rounded bg-purple-50 dark:bg-purple-950 text-purple-600 font-semibold">Other</span>}
                        </div>
                        <span>
                          {log.date_created ? new Date(log.date_created).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' }) : ''}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Action Buttons */}
            <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={onClose}
                disabled={isSaving}
                className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="flex items-center gap-1.5 px-5 py-2 rounded-xl text-xs font-bold text-white bg-purple-600 hover:bg-purple-700 shadow-md transition-all cursor-pointer disabled:opacity-60"
              >
                <CheckCircle2 size={14} />
                <span>{isSaving ? 'Saving...' : 'Save Verification'}</span>
              </button>
            </div>

          </form>
        </div>
      </div>

      {/* ─── Document Image Preview Modal ─────────────────────────────── */}
      {previewDoc && (
        <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/80 p-4 animate-in fade-in duration-150">
          <div className="relative max-w-3xl w-full max-h-[90vh] bg-white dark:bg-slate-900 rounded-lg overflow-hidden shadow-xl flex flex-col border border-slate-200 dark:border-slate-800">
            <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-800">
              <h4 className="text-xs font-bold text-slate-900 dark:text-white">
                {previewDoc.title}
              </h4>
              <button
                onClick={() => setPreviewDoc(null)}
                className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
            <div className="p-4 overflow-auto flex items-center justify-center bg-slate-950/20 max-h-[75vh]">
              {previewDoc.src?.startsWith('data:application/pdf') ? (
                <iframe src={previewDoc.src} className="w-full h-[65vh] rounded-lg" title={previewDoc.title} />
              ) : (
                <img
                  src={previewDoc.src}
                  alt={previewDoc.title}
                  className="max-h-[70vh] w-auto object-contain rounded-lg shadow-sm"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </>,
    document.body
  );
}
