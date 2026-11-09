import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import Backend from '../../Backend/Backend';
import { useToast } from '../../context/ToastContext';
import { Button, Field, inputClass } from '../../Utils/ui';
import { VISAS } from './pipelineConfig';

/** Create a candidate in the Sales step. */
export default function NewCandidateModal({ onClose, onCreated }) {
  const toast = useToast();
  const [form, setForm] = useState({ name: '', phone: '', email: '', job_role: '', visa: '', linkedin_url: '', location: '', notes: '' });
  const [saving, setSaving] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) return toast.warning('Enter the candidate name');
    if (!form.phone.trim() && !form.email.trim()) return toast.warning('Enter a phone number or email');
    setSaving(true);
    const backend = await new Backend().init();
    const res = await backend.createPipelineCandidate(form);
    setSaving(false);
    if (res?.error === 'False') {
      toast.success(res.message || 'Candidate added');
      onCreated(res.data.id);
    } else {
      toast.error(res?.message || 'Could not add candidate');
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="new-cand-title">
      <div className="absolute inset-0 bg-slate-900/40" onClick={onClose} />
      <form onSubmit={submit} className="relative w-full max-w-lg bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800 shadow-xl">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <h2 id="new-cand-title" className="text-base font-semibold text-slate-900 dark:text-white">New candidate</h2>
          <button type="button" onClick={onClose} className="p-1 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer" aria-label="Close">
            <X size={18} />
          </button>
        </div>
        <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="Full name *" className="sm:col-span-2"><input className={inputClass} value={form.name} onChange={set('name')} autoFocus /></Field>
          <Field label="Phone"><input className={inputClass} value={form.phone} onChange={set('phone')} /></Field>
          <Field label="Email"><input className={inputClass} type="email" value={form.email} onChange={set('email')} /></Field>
          <Field label="Job role"><input className={inputClass} value={form.job_role} onChange={set('job_role')} placeholder="e.g. Data Engineer" /></Field>
          <Field label="Visa">
            <select className={inputClass} value={form.visa} onChange={set('visa')}>
              <option value="">—</option>
              {VISAS.map((v) => <option key={v}>{v}</option>)}
            </select>
          </Field>
          <Field label="LinkedIn profile" className="sm:col-span-2"><input className={inputClass} value={form.linkedin_url} onChange={set('linkedin_url')} placeholder="https://linkedin.com/in/…" /></Field>
          <Field label="Notes" className="sm:col-span-2"><textarea className={inputClass} rows={2} value={form.notes} onChange={set('notes')} /></Field>
        </div>
        <div className="flex justify-end gap-2 px-5 py-3 border-t border-slate-200 dark:border-slate-800">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" type="submit" disabled={saving}>{saving ? 'Adding…' : 'Add to Sales'}</Button>
        </div>
      </form>
    </div>,
    document.body
  );
}
