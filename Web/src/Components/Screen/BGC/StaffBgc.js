import React, { useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { ShieldCheck, ShieldAlert, Send, Search, Loader2, Hourglass, CheckCircle2, XCircle, UserCheck, Undo2, Save, Plus, Trash2, Phone, Mail, Building2, PhoneOff } from 'lucide-react';
import { api, cx, Modal } from '../Office/officeCommon';
import { useToast } from '../../context/ToastContext';
import SocketContext from '../../context/SocketContext';

/**
 * Staff background checks.
 *   HR, a Manager or an Admin: send a staff profile (Recruiter, Sales, Manager...) to BGC and see the result come back.
 *   HR adds the person's old companies (phone, email), often two or three. BGC calls each one and writes what they said.
 *   BGC department: take a profile, mark each check, then pass or fail it.
 */
const card = 'rounded-2xl border border-slate-200/80 dark:border-slate-700/70 bg-white dark:bg-[#1e1c26] shadow-[0_1px_2px_rgba(0,0,0,0.04)]';
const input = 'keep-size w-full px-3.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c] text-[15px] text-slate-900 dark:text-white outline-none placeholder:text-slate-400 focus:border-brand-800';
const btn = 'h-11 px-4 rounded-xl text-[14.5px] font-black whitespace-nowrap cursor-pointer inline-flex items-center justify-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed';
const primary = 'bg-brand-800 hover:bg-[#2f1d66] text-white';
const plain = 'border border-slate-300 dark:border-slate-600 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-white/5';
const pill = 'text-[12px] font-black px-2.5 py-0.5 rounded-full whitespace-nowrap inline-flex items-center gap-1';
const sub = 'text-[13.5px] text-slate-500 dark:text-slate-400';

const STATUS = {
  NONE: ['Not sent', 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300', null],
  PENDING: ['Waiting for BGC', 'bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300', Hourglass],
  IN_PROGRESS: ['BGC is checking', 'bg-sky-100 text-sky-800 dark:bg-sky-950/40 dark:text-sky-300', UserCheck],
  PASSED: ['BGC passed', 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300', CheckCircle2],
  FAILED: ['BGC failed', 'bg-rose-100 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300', XCircle],
};
export const BgcPill = ({ status }) => {
  const [text, tone, Icon] = STATUS[status] || STATUS.NONE;
  return <span className={cx(pill, tone)}>{Icon && <Icon size={12} aria-hidden="true" />}{text}</span>;
};
const MARK = { PENDING: 'Not checked', CLEARED: 'Cleared', FAILED: 'Failed', NOT_NEEDED: 'Not needed' };
const MARK_TONE = { PENDING: 'text-slate-500', CLEARED: 'text-emerald-700 dark:text-emerald-300', FAILED: 'text-rose-700 dark:text-rose-300', NOT_NEEDED: 'text-slate-500' };
const when = (iso) => (iso ? new Date(iso).toLocaleString('en-US', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '');
const initials = (n) => String(n || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
/* what an old company said: [label, colours, icon] */
const RESULT = {
  PENDING: ['Not called yet', 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300', null],
  VERIFIED: ['Verified', 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300', CheckCircle2],
  NOT_VERIFIED: ['Not verified', 'bg-rose-100 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300', XCircle],
  NO_ANSWER: ['No answer', 'bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300', PhoneOff],
};
const MAX_COMPANIES = 8;
const blankCompany = () => ({ name: '', contact: '', phone: '', email: '' });
const filled = (c) => c.name.trim() || c.phone.trim() || c.email.trim();
const lbl = 'block mb-1 text-[13px] font-bold text-slate-600 dark:text-slate-300';
const FILTERS = [['OPEN', 'With BGC'], ['PASSED', 'Passed'], ['FAILED', 'Failed'], ['ALL', 'All']];

/* ---------------------------------------------------------------- HR: send a profile */
function SendProfile({ people, onClose, onDone }) {
  const toast = useToast();
  const [q, setQ] = useState('');
  const [who, setWho] = useState(null);
  const [note, setNote] = useState('');
  const [companies, setCompanies] = useState([blankCompany()]);
  const [busy, setBusy] = useState(false);
  const setCompany = (i, k, v) => setCompanies((l) => l.map((c, n) => (n === i ? { ...c, [k]: v } : c)));
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return people.filter((p) => !['PENDING', 'IN_PROGRESS'].includes(p.status) && (!s || `${p.name} ${p.username} ${p.role}`.toLowerCase().includes(s)));
  }, [people, q]);
  const send = async () => {
    setBusy(true);
    const r = await api('sendStaffBgc', { user_id: who.id, note, companies: companies.filter(filled) });
    setBusy(false);
    if (r?.error === 'False') { toast.success(r.message); onDone(); } else toast.error(r?.message || 'Could not send the profile');
  };
  return (
    <Modal title="Send a profile to BGC" onClose={onClose} wide
      footer={(
        <>
          <button type="button" onClick={onClose} className={cx(btn, plain)}>Cancel</button>
          <button type="button" onClick={send} disabled={busy || !who} className={cx(btn, primary)}>{busy ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}Send to BGC</button>
        </>
      )}>
      <div className="space-y-3">
        <div className="relative">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input autoFocus type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a recruiter, sales person, manager..." aria-label="Search a person" className={cx(input, 'h-11 pl-9')} />
        </div>
        <ul className="max-h-[260px] overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-700 divide-y divide-slate-100 dark:divide-slate-800">
          {!list.length && <li className={cx(sub, 'p-4')}>No one found. People who are already with BGC are not listed.</li>}
          {list.map((p) => (
            <li key={p.id}>
              <button type="button" onClick={() => setWho(p)} aria-pressed={who?.id === p.id}
                className={cx('w-full text-left flex items-center gap-3 px-3 py-2.5 cursor-pointer', who?.id === p.id ? 'bg-brand-800/[0.08] dark:bg-white/10' : 'hover:bg-slate-50 dark:hover:bg-white/5')}>
                <span className="w-9 h-9 rounded-full bg-brand-800 text-white text-[12.5px] font-black flex items-center justify-center shrink-0" aria-hidden="true">{initials(p.name)}</span>
                <span className="flex-1 min-w-0"><b className="block text-[14.5px] text-slate-900 dark:text-white truncate">{p.name}</b><span className={cx(sub, 'block truncate !text-[12.5px]')}>{p.role}</span></span>
                <BgcPill status={p.status} />
              </button>
            </li>
          ))}
        </ul>
        <div>
          <h3 className="text-[15px] font-black text-slate-900 dark:text-white">Old companies</h3>
          <p className={sub}>Add each company the person worked at before, with a phone number or email. BGC will call them.</p>
          <ul className="mt-2 space-y-2">
            {companies.map((c, i) => (
              <li key={i} className="rounded-xl border border-slate-200 dark:border-slate-700 p-3">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <b className="text-[13.5px] text-slate-800 dark:text-slate-100">Company {i + 1}</b>
                  {companies.length > 1 && <button type="button" onClick={() => setCompanies((l) => l.filter((_, n) => n !== i))} aria-label={`Remove company ${i + 1}`} title="Remove"
                    className="w-8 h-8 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 inline-flex items-center justify-center cursor-pointer"><Trash2 size={15} aria-hidden="true" /></button>}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <label className="block"><span className={lbl}>Company name</span><input value={c.name} maxLength={150} onChange={(e) => setCompany(i, 'name', e.target.value)} placeholder="Example: Infosys" className={cx(input, 'h-10')} /></label>
                  <label className="block"><span className={lbl}>Person to ask (HR or manager)</span><input value={c.contact} maxLength={120} onChange={(e) => setCompany(i, 'contact', e.target.value)} placeholder="Example: Priya, HR" className={cx(input, 'h-10')} /></label>
                  <label className="block"><span className={lbl}>Phone number</span><input type="tel" value={c.phone} maxLength={40} onChange={(e) => setCompany(i, 'phone', e.target.value)} placeholder="Example: +91 98765 43210" className={cx(input, 'h-10')} /></label>
                  <label className="block"><span className={lbl}>Email</span><input type="email" value={c.email} maxLength={150} onChange={(e) => setCompany(i, 'email', e.target.value)} placeholder="Example: hr@company.com" className={cx(input, 'h-10')} /></label>
                </div>
              </li>
            ))}
          </ul>
          {companies.length < MAX_COMPANIES && <button type="button" onClick={() => setCompanies((l) => [...l, blankCompany()])} className="mt-2 text-[13.5px] font-black text-brand-800 dark:text-purple-300 cursor-pointer inline-flex items-center gap-1"><Plus size={15} aria-hidden="true" />Add another company</button>}
        </div>
        <label className="block"><span className="block mb-1 text-[13.5px] font-bold text-slate-600 dark:text-slate-300">Note for BGC (optional)</span>
          <textarea value={note} maxLength={2000} onChange={(e) => setNote(e.target.value)} rows={3} placeholder="Example: New joiner from 15 December. ID proof and degree are in HR documents." className={cx(input, 'py-2.5')} /></label>
      </div>
    </Modal>
  );
}

/* ---------------------------------------------------------------- one request */
function Request({ r, data, onChanged, onClose }) {
  const toast = useToast();
  const [checks, setChecks] = useState(r.checks);
  const [note, setNote] = useState(r.bgc_note);
  const [companies, setCompanies] = useState(r.companies || []);
  const setCompany = (i, k, v) => setCompanies((l) => l.map((c, n) => (n === i ? { ...c, [k]: v } : c)));
  const [busy, setBusy] = useState('');
  const open = ['PENDING', 'IN_PROGRESS'].includes(r.status);
  const work = data.can_decide && open;
  const act = async (action) => {
    setBusy(action);
    const res = await api('updateStaffBgc', { id: r.id, action, checks, companies, note });
    setBusy('');
    if (res?.error !== 'False') { toast.error(res?.message || 'Could not save'); return; }
    toast.success(res.message);
    onChanged();
    if (['pass', 'fail', 'cancel'].includes(action)) onClose();
  };
  const row = 'flex items-center justify-between gap-3 py-2';
  return (
    <Modal title={`Background check · ${r.person.name}`} onClose={onClose} wide
      footer={(
        <div className="flex flex-wrap items-center gap-2 w-full">
          {data.can_send && r.status === 'PENDING' && <button type="button" disabled={!!busy} onClick={() => act('cancel')} className={cx(btn, plain)}><Undo2 size={15} />Take back</button>}
          <span className="flex-1" />
          {work && r.status === 'PENDING' && <button type="button" disabled={!!busy} onClick={() => act('take')} className={cx(btn, plain)}><UserCheck size={15} />Take it</button>}
          {work && r.status === 'IN_PROGRESS' && <button type="button" disabled={!!busy} onClick={() => act('save')} className={cx(btn, plain)}><Save size={15} />Save</button>}
          {work && <button type="button" disabled={!!busy} onClick={() => act('fail')} className={cx(btn, 'bg-rose-600 hover:bg-rose-700 text-white')}><XCircle size={15} />Fail BGC</button>}
          {work && <button type="button" disabled={!!busy} onClick={() => act('pass')} className={cx(btn, 'bg-emerald-600 hover:bg-emerald-700 text-white')}>{busy === 'pass' ? <Loader2 size={15} className="animate-spin" /> : <CheckCircle2 size={15} />}Pass BGC</button>}
          {!work && <button type="button" onClick={onClose} className={cx(btn, plain)}>Close</button>}
        </div>
      )}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <span className="w-12 h-12 rounded-2xl bg-brand-800 text-white text-[15px] font-black flex items-center justify-center shrink-0" aria-hidden="true">{initials(r.person.name)}</span>
          <div className="flex-1 min-w-[180px]">
            <p className="text-[17px] font-black text-slate-900 dark:text-white">{r.person.name}</p>
            <p className={sub}>{[r.person.role, r.person.username && `@${r.person.username}`].filter(Boolean).join(' · ')}</p>
          </div>
          <BgcPill status={r.status} />
        </div>
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1 text-[14px]">
          {[['Phone', r.person.mobile], ['Email', r.person.email], ['Joined', when(r.person.joined_at)], ['Sent by', `${r.requested_name || '—'} · ${when(r.created_at)}`],
            ['Checked by', r.taken_name], ['Result', r.decided_at ? `${r.decided_name} · ${when(r.decided_at)}` : '']].filter(([, v]) => v).map(([k, v]) => (
            <div key={k} className="flex gap-2 py-0.5 min-w-0"><dt className="w-[86px] shrink-0 text-slate-500 dark:text-slate-400">{k}</dt><dd className="min-w-0 font-bold text-slate-900 dark:text-white break-words">{v}</dd></div>
          ))}
        </dl>
        {r.note && <p className="rounded-xl bg-slate-50 dark:bg-white/5 px-3.5 py-2.5 text-[14px] text-slate-700 dark:text-slate-200"><b>Note from {r.requested_name || 'HR'}:</b> {r.note}</p>}

        {companies.length > 0 && (
          <div>
            <h3 className="text-[15px] font-black text-slate-900 dark:text-white">Old companies</h3>
            {work && <p className={sub}>Call or mail each company, then write what they said.</p>}
            <ul className="mt-2 space-y-2">
              {companies.map((c, i) => {
                const [text, tone, Icon] = RESULT[c.result] || RESULT.PENDING;
                return (
                  <li key={i} className="rounded-xl border border-slate-200 dark:border-slate-700 p-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <Building2 size={16} className="text-slate-400 shrink-0" aria-hidden="true" />
                      <b className="flex-1 min-w-[140px] text-[14.5px] text-slate-900 dark:text-white break-words">{c.name || `Company ${i + 1}`}{c.contact && <span className="font-bold text-slate-500 dark:text-slate-400"> · {c.contact}</span>}</b>
                      {!work && <span className={cx(pill, tone)}>{Icon && <Icon size={12} aria-hidden="true" />}{text}</span>}
                    </div>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {c.phone && <a href={`tel:${c.phone.replace(/[^0-9+]/g, '')}`} className={cx(btn, plain, '!h-9 !px-3 !text-[13.5px]')}><Phone size={14} aria-hidden="true" />{c.phone}</a>}
                      {c.email && <a href={`mailto:${c.email}`} className={cx(btn, plain, '!h-9 !px-3 !text-[13.5px] max-w-full')}><Mail size={14} className="shrink-0" aria-hidden="true" /><span className="truncate">{c.email}</span></a>}
                      {!c.phone && !c.email && <span className={sub}>No phone or email was given.</span>}
                    </div>
                    {work ? (
                      <div className="mt-2 grid grid-cols-1 sm:grid-cols-[170px_1fr] gap-2">
                        <select value={c.result} onChange={(e) => setCompany(i, 'result', e.target.value)} aria-label={`Result for ${c.name || `company ${i + 1}`}`} className={cx(input, 'h-10')}>
                          {Object.entries(RESULT).map(([k, v]) => <option key={k} value={k}>{v[0]}</option>)}
                        </select>
                        <textarea value={c.answer} maxLength={2000} onChange={(e) => setCompany(i, 'answer', e.target.value)} rows={2} placeholder="What the company said: dates worked, job title, why they left." aria-label={`What ${c.name || `company ${i + 1}`} said`} className={cx(input, 'py-2')} />
                      </div>
                    ) : c.answer && <p className="mt-2 rounded-lg bg-slate-50 dark:bg-white/5 px-3 py-2 text-[14px] text-slate-700 dark:text-slate-200 whitespace-pre-wrap break-words">{c.answer}</p>}
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        <div>
          <h3 className="text-[15px] font-black text-slate-900 dark:text-white">Checks</h3>
          <ul className="mt-1 divide-y divide-slate-100 dark:divide-slate-800">
            {data.checks.map((c) => (
              <li key={c.key} className={row}>
                <span className="text-[14.5px] font-bold text-slate-800 dark:text-slate-100">{c.label}</span>
                {work ? (
                  <select value={checks[c.key]} onChange={(e) => setChecks({ ...checks, [c.key]: e.target.value })} aria-label={c.label} className={cx(input, 'h-10 !w-[160px]')}>
                    {Object.entries(MARK).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                ) : <span className={cx('text-[14px] font-black', MARK_TONE[checks[c.key]])}>{MARK[checks[c.key]]}</span>}
              </li>
            ))}
          </ul>
          {work && <button type="button" onClick={() => setChecks(Object.fromEntries(data.checks.map((c) => [c.key, checks[c.key] === 'NOT_NEEDED' ? 'NOT_NEEDED' : 'CLEARED'])))} className="mt-1 text-[13.5px] font-black text-brand-800 dark:text-purple-300 cursor-pointer">Mark all as cleared</button>}
        </div>

        {work ? (
          <label className="block"><span className="block mb-1 text-[13.5px] font-bold text-slate-600 dark:text-slate-300">BGC note (needed when it fails)</span>
            <textarea value={note} maxLength={4000} onChange={(e) => setNote(e.target.value)} rows={3} placeholder="What was checked, with whom, and what was found." className={cx(input, 'py-2.5')} /></label>
        ) : r.bgc_note && <p className="rounded-xl bg-slate-50 dark:bg-white/5 px-3.5 py-2.5 text-[14px] text-slate-700 dark:text-slate-200"><b>BGC note:</b> {r.bgc_note}</p>}
      </div>
    </Modal>
  );
}

/* ---------------------------------------------------------------- the list */
export default function StaffBgc({ onData }) {
  const toast = useToast();
  const socket = useContext(SocketContext);
  const [data, setData] = useState(null);
  const [filter, setFilter] = useState('OPEN');
  const [q, setQ] = useState('');
  const [openId, setOpenId] = useState(0);
  const [sending, setSending] = useState(false);

  const load = useCallback(async () => {
    const r = await api('getStaffBgc', {});
    if (r?.error === 'False') { setData(r.data); onData?.(r.data); } else toast.error(r?.message || 'Could not load the background checks');
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const s = socket?.current || socket;
    if (!s?.on) return undefined;
    s.on('staff_bgc_changed', load);
    return () => s.off('staff_bgc_changed', load);
  }, [socket, load]);

  if (!data) return <p className={cx(sub, 'flex items-center gap-2 p-2')}><Loader2 size={14} className="animate-spin" /> Loading…</p>;
  if (!data.can_send && !data.can_decide) {
    return (
      <section className={cx(card, 'p-6 text-center')}>
        <ShieldCheck size={34} className="mx-auto text-slate-300 dark:text-slate-600" aria-hidden="true" />
        <p className="mt-2 text-[15px] font-bold text-slate-800 dark:text-slate-100">Your background check</p>
        <p className="mt-2"><BgcPill status={data.mine?.status || 'NONE'} /></p>
      </section>
    );
  }
  const requests = data.requests || [];
  const count = { OPEN: requests.filter((r) => ['PENDING', 'IN_PROGRESS'].includes(r.status)).length, PASSED: requests.filter((r) => r.status === 'PASSED').length, FAILED: requests.filter((r) => r.status === 'FAILED').length, ALL: requests.length };
  const s = q.trim().toLowerCase();
  const shown = requests.filter((r) => (filter === 'ALL' || (filter === 'OPEN' ? ['PENDING', 'IN_PROGRESS'].includes(r.status) : r.status === filter))
    && (!s || `${r.person.name} ${r.person.role} ${r.requested_name}`.toLowerCase().includes(s)));
  const opened = requests.find((r) => r.id === openId);
  const notSent = (data.people || []).filter((p) => p.status === 'NONE').length;

  return (
    <div className="space-y-3">
      <section className={cx(card, 'p-3 sm:p-4')}>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex gap-1.5 overflow-x-auto" role="tablist" aria-label="Show">
            {FILTERS.map(([k, t]) => (
              <button key={k} type="button" role="tab" aria-selected={filter === k} onClick={() => setFilter(k)}
                className={cx('h-9 px-3.5 rounded-full text-[13.5px] font-black whitespace-nowrap cursor-pointer shrink-0', filter === k ? 'bg-brand-800 text-white' : 'bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-200')}>{t} {count[k]}</button>
            ))}
          </div>
          <div className="relative flex-1 min-w-[180px]">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a person" aria-label="Search a person" className={cx(input, 'h-10 pl-9')} />
          </div>
          {data.can_send && <button type="button" onClick={() => setSending(true)} className={cx(btn, primary)}><Send size={15} />Send profile to BGC</button>}
        </div>
        {data.can_send && notSent > 0 && <p className={cx(sub, 'mt-2')}>{notSent} staff {notSent === 1 ? 'profile has' : 'profiles have'} not been sent to BGC yet.</p>}
      </section>

      {!shown.length ? (
        <section className={cx(card, 'p-8 text-center')}>
          <ShieldAlert size={34} className="mx-auto text-slate-300 dark:text-slate-600" aria-hidden="true" />
          <p className="mt-2 text-[15px] font-bold text-slate-800 dark:text-slate-100">{filter === 'OPEN' ? 'Nothing is waiting' : 'Nothing here'}</p>
          <p className={cx(sub, 'mt-1')}>{data.can_send ? 'Send a new staff profile to BGC. The result comes back here.' : 'Profiles sent by HR show here.'}</p>
        </section>
      ) : (
        <ul className={cx(card, 'divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden')}>
          {shown.map((r) => {
            const done = data.checks.filter((c) => ['CLEARED', 'NOT_NEEDED'].includes(r.checks[c.key])).length;
            return (
              <li key={r.id}>
                <button type="button" onClick={() => setOpenId(r.id)} className="w-full text-left flex flex-wrap items-center gap-3 px-4 py-3 cursor-pointer hover:bg-slate-50 dark:hover:bg-white/5">
                  <span className="w-10 h-10 rounded-full bg-brand-800 text-white text-[13px] font-black flex items-center justify-center shrink-0" aria-hidden="true">{initials(r.person.name)}</span>
                  <span className="flex-1 min-w-[180px]">
                    <b className="block text-[15px] text-slate-900 dark:text-white truncate">{r.person.name}</b>
                    <span className={cx(sub, 'block truncate')}>{r.person.role} · sent by {r.requested_name || '—'} · {when(r.created_at)}{r.taken_name ? ` · with ${r.taken_name}` : ''}{r.companies?.length ? ` · ${r.companies.length} old ${r.companies.length === 1 ? 'company' : 'companies'}` : ''}</span>
                  </span>
                  <span className={cx(sub, 'whitespace-nowrap')}>{done} of {data.checks.length} checks</span>
                  <BgcPill status={r.status} />
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {sending && <SendProfile people={data.people || []} onClose={() => setSending(false)} onDone={() => { setSending(false); setFilter('OPEN'); load(); }} />}
      {opened && <Request key={opened.id} r={opened} data={data} onChanged={load} onClose={() => setOpenId(0)} />}
    </div>
  );
}
