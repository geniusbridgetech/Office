import React, { useCallback, useEffect, useRef, useState } from 'react';
import { PhoneCall, Phone as PhoneIcon, PhoneIncoming, PhoneOutgoing, Loader2, Search, AlertTriangle, History, CheckCircle2 } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { Button, Card, PageHeader, EmptyState, Field, Badge, inputClass } from '../../Utils/ui';
import askText from '../../Utils/askText';
import { voice, hasCloudVoice } from '../../Voice/voiceApi';
import { api } from '../Office/officeCommon';
import { getCurrentUser } from '../../Utils/roles';
import { usePhone } from '../../Voice/VoiceProvider';
import { pretty, duration, when, callStatus } from '../../Voice/phone';

const FILTERS = [{ id: '', label: 'All' }, { id: 'out', label: 'Outgoing' }, { id: 'in', label: 'Incoming' }];

/**
 * Phone: GBT Cloud Voice inside GBT Office. Call a number from a company number, answer calls that come in
 * (the call box in the corner shows on every screen), and see the call log.
 * Only for people an Admin gave Cloud Voice to (Users → Voice on).
 */
/** An Admin is not in the Users list, so they switch their own company phone on here. */
function TurnOnForMe() {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const turnOn = async () => {
    setBusy(true);
    const r = await api('setCloudVoice', { user_id: getCurrentUser().id, on: true });
    setBusy(false);
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not switch it on'); return; }
    try { localStorage.setItem('cloudVoice', '1'); } catch { /* ignore */ }
    window.dispatchEvent(new Event('cloud_voice_changed'));
  };
  return (
    <div className="p-4 sm:p-6">
      <PageHeader title="Phone" subtitle="GBT Cloud Voice: the company phone inside GBT Office" />
      <EmptyState icon={PhoneCall} title="Your company phone is off">
        <span className="block mb-3">Switch it on to call from the company number and answer calls here. For other people, use Users → Voice on.</span>
        <Button variant="primary" onClick={turnOn} disabled={busy} icon={PhoneCall}>Switch on my phone</Button>
      </EmptyState>
    </div>
  );
}

export default function Phone() {
  const [on, setOn] = useState(hasCloudVoice());
  useEffect(() => { const f = () => setOn(hasCloudVoice()); window.addEventListener('cloud_voice_changed', f); return () => window.removeEventListener('cloud_voice_changed', f); }, []);
  return on ? <PhoneScreen /> : <TurnOnForMe />;
}

function PhoneScreen() {
  const toast = useToast();
  const phone = usePhone();
  const [d, setD] = useState(null);
  const [direction, setDirection] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [to, setTo] = useState('');
  const [toName, setToName] = useState('');
  const [from, setFrom] = useState('');
  const [note, setNote] = useState('');
  const [calling, setCalling] = useState(false);

  // Only the newest answer is shown, so fast typing in Search can't leave an older list on screen
  const latest = useRef(0);
  const load = useCallback(async () => {
    const mine = ++latest.current;
    const r = await voice('getCalls', { direction, q, page });
    if (mine !== latest.current) return;
    if (r?.error === 'False') { setD(r.data); setFrom((f) => f || r.data.numbers[0]?.number || ''); }
    else setD((old) => (old?.calls ? old : { error: r?.message || 'Could not load the calls' }));
  }, [direction, q, page]);

  // Typing in Search waits a moment before asking the server
  useEffect(() => { const t = setTimeout(load, q ? 300 : 0); return () => clearTimeout(t); }, [load, q]);
  // The list follows the call in progress, and is refreshed now and then for calls other people took
  const callState = phone?.call?.state || '';
  useEffect(() => { if (callState === 'active' || callState === 'ended' || callState === 'incoming') load(); }, [callState, load]);
  useEffect(() => {
    const t = setInterval(() => { if (document.visibilityState === 'visible') load(); }, 30000);
    return () => clearInterval(t);
  }, [load]);

  const call = async (e) => {
    e.preventDefault();
    if (calling) return;
    setCalling(true);
    const r = await voice('startCall', { to_number: to, to_name: toName, from_number: from, note });
    setCalling(false);
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not start the call'); return; }
    if (r.data?.mode === 'webrtc') {
      const dialled = await phone.dial({ ...r.data, toName });
      if (!dialled.ok) toast.error(dialled.message);
    } else if (r.data?.test_mode) toast.info(r.message); else toast.success(r.message);
    setTo(''); setToName(''); setNote('');
    if (page !== 1) setPage(1); else load();
  };

  const editNote = async (c) => {
    const text = await askText({ title: `Note for ${pretty(c.direction === 'in' ? c.from_number : c.to_number) || 'this call'}`, label: 'What was the call about?', initial: c.note || '', multiline: true, okLabel: 'Save note' });
    if (text === null) return;
    const r = await voice('saveCallNote', { id: c.id, note: text });
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not save the note'); return; }
    toast.success(r.message); load();
  };

  if (!d) return <div className="py-16 flex justify-center text-slate-400"><Loader2 className="animate-spin" aria-label="Loading" /></div>;
  if (d.error) return <EmptyState icon={AlertTriangle} title={d.error}><button type="button" onClick={load} className="text-brand-700 dark:text-brand-300 font-bold hover:underline cursor-pointer">Try again</button></EmptyState>;

  const noNumbers = d.numbers.length === 0;
  const th = 'py-2 px-3 font-bold';
  return (
    <div className="space-y-5 p-4 sm:p-6">
      <PageHeader title="Phone" subtitle="Call from the company number, answer calls and see the call log" />

      <Card className="p-4">
        <h2 className="flex items-center gap-2 text-[15px] font-black text-slate-900 dark:text-white"><PhoneIcon size={16} aria-hidden="true" /> Make a call</h2>
        {d.test_mode && (
          <p className="mt-2 flex items-start gap-2 rounded-md border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 text-[13px] text-amber-900 dark:text-amber-300">
            <AlertTriangle size={15} className="mt-0.5 shrink-0" aria-hidden="true" /> Test mode: no phone company is connected, so no phone will ring. The call is only written to the log below.
          </p>
        )}
        {!d.test_mode && (
          <p className="mt-2 flex flex-wrap items-center gap-2 text-[13px]" role="status">
            {phone.status === 'ready' && <span className="inline-flex items-center gap-1.5 font-bold text-emerald-700 dark:text-emerald-400"><CheckCircle2 size={15} aria-hidden="true" /> Phone ready. Use a headset for the best sound.</span>}
            {phone.status === 'connecting' && <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300"><Loader2 size={14} className="animate-spin" aria-hidden="true" /> Connecting the phone…</span>}
            {phone.status === 'error' && <>
              <span className="inline-flex items-center gap-1.5 font-bold text-red-700 dark:text-red-400"><AlertTriangle size={15} aria-hidden="true" /> {phone.error || 'The phone is not connected.'}</span>
              <Button size="sm" onClick={phone.connect}>Connect again</Button>
            </>}
          </p>
        )}
        {noNumbers ? (
          <p className="mt-3 text-[13px] text-slate-600 dark:text-slate-300">There is no company number for you to call from yet. Ask your Admin to add one in GBT Cloud Voice.</p>
        ) : (
          <form onSubmit={call} className="mt-3 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-[1.2fr_1fr_1.2fr_1.4fr_auto] gap-3 items-end">
            <Field label="Number to call">
              <input className={inputClass} type="tel" inputMode="tel" value={to} onChange={(e) => setTo(e.target.value)} placeholder="(214) 555-0199" maxLength={24} required />
            </Field>
            <Field label="Name (optional)">
              <input className={inputClass} value={toName} onChange={(e) => setToName(e.target.value)} maxLength={255} />
            </Field>
            <Field label="Call from">
              <select className={inputClass} value={from} onChange={(e) => setFrom(e.target.value)} required>
                {d.numbers.map((n) => <option key={n.id} value={n.number}>{pretty(n.number)}{n.label ? ` · ${n.label}` : ''}</option>)}
              </select>
            </Field>
            <Field label="Note (optional)">
              <input className={inputClass} value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
            </Field>
            <Button variant="primary" type="submit" disabled={calling || !!phone.call} icon={calling ? undefined : PhoneCall} className="h-[38px]">
              {calling && <Loader2 size={15} className="animate-spin" aria-hidden="true" />} Call
            </Button>
          </form>
        )}
      </Card>

      <Card>
        <div className="flex flex-wrap items-center gap-2 px-4 py-3 border-b border-slate-200 dark:border-slate-800">
          <History size={16} className="text-slate-500" aria-hidden="true" />
          <h2 className="flex-1 text-[15px] font-black text-slate-900 dark:text-white">Call log</h2>
          <div role="group" aria-label="Show" className="inline-flex rounded-md border border-slate-300 dark:border-slate-600 overflow-hidden">
            {FILTERS.map((f) => (
              <button key={f.id} type="button" aria-pressed={direction === f.id} onClick={() => { setDirection(f.id); setPage(1); }}
                className={`h-8 px-3 text-[12px] font-bold cursor-pointer ${direction === f.id ? 'bg-brand-700 text-white' : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'}`}>{f.label}</button>
            ))}
          </div>
          <label className="relative">
            <span className="sr-only">Search calls</span>
            <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input className={`${inputClass} h-8 pl-8 w-48`} value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder="Search" maxLength={60} />
          </label>
        </div>
        {d.calls.length ? (
          <div className="overflow-x-auto custom-scrollbar">
            <table className="w-full text-left text-[13px]">
              <thead>
                <tr className="text-[11px] uppercase tracking-wide text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                  <th scope="col" className={`${th} pl-4`}>Call</th>
                  <th scope="col" className={th}>Company number</th>
                  <th scope="col" className={th}>By</th>
                  <th scope="col" className={th}>When</th>
                  <th scope="col" className={`${th} text-right`}>Length</th>
                  <th scope="col" className={th}>Status</th>
                  <th scope="col" className={`${th} pr-4`}>Note</th>
                </tr>
              </thead>
              <tbody>
                {d.calls.map((c) => {
                  const incoming = c.direction === 'in';
                  const Icon = incoming ? PhoneIncoming : PhoneOutgoing;
                  const st = callStatus(c.status);
                  const cell = 'py-2.5 px-3 text-slate-700 dark:text-slate-300';
                  return (
                    <tr key={c.id} className="border-b border-slate-100 dark:border-slate-800 last:border-0 align-top">
                      <td className="py-2.5 pl-4 pr-3 whitespace-nowrap">
                        <span className="inline-flex items-center gap-2">
                          <Icon size={15} className={incoming ? 'text-sky-600 dark:text-sky-400' : 'text-brand-600 dark:text-brand-300'} aria-label={incoming ? 'Incoming' : 'Outgoing'} />
                          <span>
                            <span className="block font-bold text-slate-900 dark:text-white tabular-nums">{pretty(incoming ? c.from_number : c.to_number) || 'Unknown caller'}</span>
                            {c.to_name && <span className="block text-[12px] text-slate-500 dark:text-slate-400">{c.to_name}</span>}
                          </span>
                        </span>
                      </td>
                      <td className={`${cell} whitespace-nowrap tabular-nums`}>{pretty(incoming ? c.to_number : c.from_number)}</td>
                      <td className={cell}>{c.user_name || ''}</td>
                      <td className={`${cell} whitespace-nowrap`}>{when(c.date_created)}</td>
                      <td className={`${cell} text-right tabular-nums`}>{duration(c.duration_sec)}</td>
                      <td className="py-2.5 px-3"><Badge tone={st.tone}>{st.label}</Badge></td>
                      <td className={`${cell} pr-4 min-w-[160px] max-w-[280px]`}>
                        {c.note && <span className="break-words">{c.note} </span>}
                        <button type="button" onClick={() => editNote(c)} className="text-brand-700 dark:text-brand-300 font-bold hover:underline cursor-pointer">{c.note ? 'Edit' : 'Add note'}</button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : <EmptyState icon={PhoneCall} title={q || direction ? 'No calls match' : 'No calls yet'}>{q || direction ? 'Try another search or show all calls.' : 'Calls you make and answer will be listed here.'}</EmptyState>}
        {(page > 1 || d.more) && (
          <div className="flex items-center justify-between px-4 py-2.5 border-t border-slate-200 dark:border-slate-800 text-[13px]">
            <Button size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Newer</Button>
            <span className="text-slate-500">Page {page}</span>
            <Button size="sm" disabled={!d.more} onClick={() => setPage((p) => p + 1)}>Older</Button>
          </div>
        )}
      </Card>
    </div>
  );
}
