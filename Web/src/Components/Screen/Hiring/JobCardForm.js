import React, { useRef, useState } from 'react';
import { Paperclip, Loader2, FileText } from 'lucide-react';
import { Modal, Btn } from '../Office/officeCommon';
import { useToast } from '../../context/ToastContext';
import { sendCard, CV_ACCEPT, field, label } from './hiringCommon';
import { useKeepUnsaved, UnsavedNote } from '../../Utils/keepUnsaved';

/** New job card (name, email, phone, job, CV) or change one (`card` given: the CV is then optional). */
export default function JobCardForm({ card, onClose, onSaved }) {
  const toast = useToast();
  const [f, setF] = useState({ name: card?.name || '', email: card?.email || '', phone: card?.phone || '', position: card?.position || '' });
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const pick = useRef(null);
  // the typed fields are kept until saved (the CV file itself cannot be kept)
  const keep = useKeepUnsaved({ id: 'jobcard-new', label: 'Job card', path: '/Hiring', value: f, setValue: setF, active: !card, summary: f.name });
  const set = (k) => (e) => { setF({ ...f, [k]: e.target.value }); setErr(''); };

  const save = async (e) => {
    e?.preventDefault();
    if (f.name.trim().length < 2) return setErr('Write the full name');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(f.email.trim())) return setErr('Write a correct email address');
    if (f.phone.replace(/\D/g, '').length < 7) return setErr('Write a correct phone number');
    if (!card && !file) return setErr('Add the CV (PDF or Word)');
    setBusy(true);
    const r = await sendCard(card ? 'updateHiringCard' : 'createHiringCard', { ...(card ? { id: card.id } : {}), ...f }, file);
    setBusy(false);
    if (r?.error !== 'False') return setErr(r?.message || 'Could not save');
    toast.success(r.message);
    keep.clear();
    onSaved(r.data?.id || card?.id);
  };

  return (
    <Modal title={card ? 'Edit job card' : 'New job card'} onClose={() => !busy && onClose()}
      footer={<>
        <Btn onClick={onClose} disabled={busy}>Cancel</Btn>
        <Btn primary onClick={save} disabled={busy}>{busy && <Loader2 size={15} className="animate-spin" />} {card ? 'Save' : 'Add job card'}</Btn>
      </>}>
      <form onSubmit={save} className="space-y-3">
        <UnsavedNote keep={keep} what="job card" />
        <div>
          <label htmlFor="jc-name" className={label}>Full name</label>
          <input id="jc-name" autoFocus className={field} value={f.name} onChange={set('name')} maxLength={150} autoComplete="off" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="jc-email" className={label}>Email</label>
            <input id="jc-email" type="email" className={field} value={f.email} onChange={set('email')} maxLength={190} autoComplete="off" />
          </div>
          <div>
            <label htmlFor="jc-phone" className={label}>Phone</label>
            <input id="jc-phone" type="tel" className={field} value={f.phone} onChange={set('phone')} maxLength={30} autoComplete="off" />
          </div>
        </div>
        <div>
          <label htmlFor="jc-pos" className={label}>Applying for <span className="font-normal text-slate-500">(optional)</span></label>
          <input id="jc-pos" className={field} value={f.position} onChange={set('position')} maxLength={150} placeholder="e.g. Sales executive" />
        </div>
        <div>
          <span className={label}>CV {card && <span className="font-normal text-slate-500">(choose a file only to replace it)</span>}</span>
          <input ref={pick} type="file" accept={CV_ACCEPT} className="sr-only" id="jc-cv" onChange={(e) => { setFile(e.target.files?.[0] || null); setErr(''); }} />
          <label htmlFor="jc-cv" className="flex items-center gap-3 rounded-lg border-2 border-dashed border-slate-300 dark:border-slate-600 px-3 py-3 cursor-pointer hover:border-[#2563c9] hover:bg-sky-50/50 dark:hover:bg-white/5">
            <span className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-white/10 flex items-center justify-center text-slate-600 dark:text-slate-300">{file ? <FileText size={17} /> : <Paperclip size={17} />}</span>
            <span className="flex-1 min-w-0">
              <span className="block text-[14px] font-bold text-slate-900 dark:text-white truncate">{file ? file.name : card?.cv ? `Current: ${card.cv.name}` : 'Choose the CV'}</span>
              <span className="block text-[12px] text-slate-500">PDF or Word, up to 10 MB</span>
            </span>
          </label>
        </div>
        {err && <p role="alert" className="text-[13px] font-bold text-rose-600">{err}</p>}
        <button type="submit" className="hidden" aria-hidden="true" tabIndex={-1} />
      </form>
    </Modal>
  );
}
