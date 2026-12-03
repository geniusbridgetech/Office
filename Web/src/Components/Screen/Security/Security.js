// Admin only: suspicious activity. The desktop app reports when someone forces its developer tools open (that
// device is signed out); an Admin can also mark a person by hand. A flagged person sees a notice in their profile
// menu until an Admin clears it after reviewing.
import React, { useCallback, useEffect, useState } from 'react';
import { ShieldAlert, ShieldCheck, Plus, Loader2, RefreshCw } from 'lucide-react';
import { api, Btn, Modal } from '../Office/officeCommon';
import { useToast } from '../../context/ToastContext';

const when = (iso) => (iso ? new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');

function FlagDialog({ onClose, onDone }) {
  const [people, setPeople] = useState(null);
  const [userId, setUserId] = useState('');
  const [note, setNote] = useState('');
  const [signOut, setSignOut] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => { api('getSecurityPeople', {}).then((r) => setPeople(Array.isArray(r?.data) ? r.data : [])); }, []);
  const save = async () => {
    if (!userId) return setErr('Pick a person');
    setBusy(true); setErr('');
    const r = await api('flagUser', { user_id: userId, note, sign_out: signOut });
    setBusy(false);
    if (r?.error !== 'False') return setErr(r?.message || 'Could not mark this person');
    onDone(r.message);
  };
  const myId = Number(localStorage.getItem('id') || 0);
  return (
    <Modal title="Mark as suspicious" onClose={onClose}
      footer={<><Btn onClick={onClose}>Cancel</Btn><Btn danger onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Mark as suspicious'}</Btn></>}>
      <div className="space-y-3">
        <label className="block text-[13px] font-bold text-slate-700 dark:text-slate-200">Person
          <select value={userId} onChange={(e) => setUserId(e.target.value)} className="mt-1 w-full h-10 px-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-[14px] font-normal">
            <option value="">{people ? 'Pick a person' : 'Loading…'}</option>
            {(people || []).filter((p) => p.id !== myId).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        <label className="block text-[13px] font-bold text-slate-700 dark:text-slate-200">Why (only Admins see this)
          <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={500} className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-[14px] font-normal" />
        </label>
        <label className="flex items-center gap-2 text-[14px] text-slate-700 dark:text-slate-200">
          <input type="checkbox" checked={signOut} onChange={(e) => setSignOut(e.target.checked)} /> Sign them out of every device now
        </label>
        <p className="text-[13px] text-slate-500">They will see in their profile menu: “Suspicious activity detected. We're reviewing your information to protect your account.”</p>
        {err && <p role="alert" className="text-[13px] font-bold text-rose-600">{err}</p>}
      </div>
    </Modal>
  );
}

export default function Security({ embedded = false }) {
  const toast = useToast();
  const [status, setStatus] = useState('OPEN');
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(null);

  const load = useCallback(async () => {
    const r = await api('getSecurityFlags', { status });
    if (r?.error !== 'False') { setErr(r?.message || 'Could not load'); setData({ flags: [] }); return; }
    setErr(''); setData(r.data);
  }, [status]);
  useEffect(() => { setData(null); load(); }, [load]);

  const clear = async (f, allOfPerson) => {
    setBusy(f.id);
    const r = await api('clearSecurityFlag', allOfPerson ? { user_id: f.user_id } : { id: f.id });
    setBusy(null);
    if (r?.error !== 'False') return toast.error?.(r?.message || 'Could not clear');
    toast.success?.(allOfPerson ? `${f.user_name || 'This person'} is cleared` : 'Cleared');
    load();
  };

  const flags = data?.flags || [];
  return (
    <div className={embedded ? '' : 'p-3 sm:p-5 h-full overflow-y-auto'}>
      <div className="flex flex-wrap items-center gap-2 mb-4">
        {!embedded && <ShieldAlert size={22} className="text-rose-600" />}
        {embedded
          ? <h3 className="text-[17px] font-black text-slate-900 dark:text-white mr-auto">Suspicious activity</h3>
          : <h1 className="text-[20px] font-black text-slate-900 dark:text-white mr-auto">Suspicious activity</h1>}
        <select aria-label="Show" value={status} onChange={(e) => setStatus(e.target.value)} className="h-9 px-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-[14px]">
          <option value="OPEN">Needs review</option>
          <option value="ALL">Everything</option>
        </select>
        <Btn onClick={load}><RefreshCw size={14} /> Refresh</Btn>
        <Btn primary onClick={() => setAdding(true)}><Plus size={14} /> Mark a person</Btn>
      </div>
      <p className="text-[13px] text-slate-600 dark:text-slate-300 mb-3 max-w-3xl">
        When someone forces the developer tools open in the desktop app, that device is signed out and shows here.
        Flagged people see a notice in their profile menu until you clear it.
      </p>
      {data && status === 'OPEN' && <p className="text-[14px] font-bold text-slate-800 dark:text-slate-100 mb-2">{data.open_people || 0} {data.open_people === 1 ? 'person needs' : 'people need'} review</p>}
      {!data ? (
        <p className="text-[14px] text-slate-500 flex items-center gap-2"><Loader2 size={16} className="animate-spin" /> Loading…</p>
      ) : flags.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-6 text-center text-slate-600 dark:text-slate-300">
          <ShieldCheck size={28} className="mx-auto mb-2 text-ok-600" /> Nothing to review.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700">
          <table className="w-full min-w-[820px] text-[14px]">
            <thead className="bg-slate-50 dark:bg-white/5 text-left text-[12px] uppercase tracking-wider text-slate-500">
              <tr><th className="px-3 py-2">Person</th><th className="px-3 py-2">What happened</th><th className="px-3 py-2">Device</th><th className="px-3 py-2">When</th><th className="px-3 py-2">Status</th><th className="px-3 py-2" /></tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {flags.map((f) => (
                <tr key={f.id} className="align-top">
                  <td className="px-3 py-2 font-bold text-slate-900 dark:text-white">{f.user_name || `#${f.user_id}`}</td>
                  <td className="px-3 py-2">{f.what}{f.kind === 'MANUAL' && f.created_by ? ` (${f.created_by})` : ''}{f.kind === 'MANUAL' && f.detail ? <div className="text-[12px] text-slate-500">{f.detail}</div> : null}</td>
                  <td className="px-3 py-2 text-slate-600 dark:text-slate-300">{f.device_name || '—'}{f.ip ? <div className="text-[12px] text-slate-500">{f.ip}</div> : null}</td>
                  <td className="px-3 py-2 whitespace-nowrap">{when(f.created_at)}</td>
                  <td className="px-3 py-2">{f.status === 'OPEN'
                    ? <span className="px-2 py-0.5 rounded bg-rose-50 text-rose-700 text-[12px] font-black">Needs review</span>
                    : <span className="text-[12px] text-slate-500">Cleared{f.cleared_by ? ` by ${f.cleared_by}` : ''}</span>}</td>
                  <td className="px-3 py-2 whitespace-nowrap text-right">{f.status === 'OPEN' && (<>
                    <Btn onClick={() => clear(f, false)} disabled={busy === f.id}>Clear</Btn>{' '}
                    <Btn onClick={() => clear(f, true)} disabled={busy === f.id}>Clear person</Btn>
                  </>)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {err && <p role="alert" className="mt-2 text-[13px] font-bold text-rose-600">{err}</p>}
      {adding && <FlagDialog onClose={() => setAdding(false)} onDone={(m) => { setAdding(false); toast.success?.(m || 'Marked'); load(); }} />}
    </div>
  );
}
