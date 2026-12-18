import { FestivalCardDecor } from '../../Utils/Festival/Festival';
import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  HeartHandshake, Plus, Loader2, CheckCircle2, XCircle, Clock, Video, PenLine, Copy, ExternalLink, RefreshCw, Pencil, Trash2,
  MapPin, CalendarDays, Users, Undo2, Search, AlertTriangle, Send, X,
} from 'lucide-react';
import { createPortal } from 'react-dom';
import { api, apiBase, Btn, Modal, cx } from '../Office/officeCommon';
import appConfig from '../../config/appConfig';
import SocketContext from '../../context/SocketContext';
import { useToast } from '../../context/ToastContext';
import { meetBase } from '../../Utils/appMode';
import { roleLabel, teamLabel } from '../../Utils/roles';

/**
 * Parents: consent from a parent or guardian before a trip or other planned event.
 *   Admin, HR and Managers: create a plan, pick the people, and see who is allowed to go.
 *   Everyone: their own requests, with the private link to send to their parent.
 * A person is "allowed to go" only when the parent has sent BOTH the consent video and the signature.
 */
const input = 'w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c] text-[15px] text-slate-900 dark:text-white outline-none focus:border-[#2563c9] focus:ring-2 focus:ring-[#2563c9]/25';
const area = input.replace('h-10', 'py-2 min-h-[84px]');
const label = 'block text-[13px] font-bold text-slate-700 dark:text-slate-300 mb-1';
const card = 'rounded-xl max-sm:rounded-2xl border border-slate-200 max-sm:border-slate-200/80 dark:border-slate-700 bg-white dark:bg-[#1e1c26] max-sm:shadow-[0_1px_2px_rgba(0,0,0,0.04)]';
/* phones: full-width, one-line buttons */
const wideBtn = 'max-sm:h-11 max-sm:rounded-xl max-sm:whitespace-nowrap';
const day = (s) => new Date(`${s}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
const dates = (p) => (p.start_date === p.end_date ? day(p.start_date) : `${day(p.start_date)} to ${day(p.end_date)}`);
const when = (s) => (s ? new Date(s).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '');
export const consentLink = (token) => `${meetBase()}#/Consent/${token}`;

/** What is still missing, in words. */
const missing = (c) => (c.has_video && !c.has_signature ? 'the video is in, the signature is still needed'
  : !c.has_video && c.has_signature ? 'the signature is in, the video is still needed'
    : 'waiting for the consent video and the signature');

const TONE = {
  ALLOWED: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200',
  DECLINED: 'bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-200',
  WAITING: 'bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-100',
};
function StatePill({ c }) {
  const Icon = c.state === 'ALLOWED' ? CheckCircle2 : c.state === 'DECLINED' ? XCircle : Clock;
  return (
    <span className={cx('inline-flex items-center gap-1 text-[13px] font-black px-2 py-0.5 rounded-full whitespace-nowrap', TONE[c.state])}>
      <Icon size={14} /> {c.state === 'ALLOWED' ? 'Allowed to go' : c.state === 'DECLINED' ? 'Not allowed: parent declined' : 'Not allowed yet'}
    </span>
  );
}
const Tick = ({ on, icon: Icon, children }) => (
  <span className={cx('inline-flex items-center gap-1.5 text-[14px] font-bold', on ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400')}>
    {on ? <CheckCircle2 size={16} /> : <Icon size={16} />} {children}: {on ? 'received' : 'not yet'}
  </span>
);

/** The private video / signature: fetched with the login, never a public address. */
const openPrivateFile = async (id, kind) => {
  const r = await fetch(`${apiBase()}/parentConsentFile`, {
    method: 'POST',
    headers: { token: localStorage.getItem('token') || '', id: localStorage.getItem('id') || '', username: localStorage.getItem('username') || '', EntryKey: appConfig.ENTRYKEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ data: { id, kind } }),
  });
  if (!r.ok) throw new Error('This file is not available any more');
  return URL.createObjectURL(await r.blob());
};

function FileViewer({ item, onClose }) {
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    let made = '';
    openPrivateFile(item.id, item.kind).then((u) => { made = u; setUrl(u); }).catch((e) => setError(e.message));
    return () => { if (made) URL.revokeObjectURL(made); };
  }, [item.id, item.kind]);
  const video = item.kind === 'video';
  return (
    <Modal wide title={`${video ? 'Consent video' : 'Signature'}: ${item.name}`} onClose={onClose} footer={<Btn onClick={onClose}>Close</Btn>}>
      {error ? <p className="text-[15px] text-red-700 dark:text-red-300">{error}</p>
        : !url ? <p className="text-sm text-slate-500 flex items-center gap-2"><Loader2 size={14} className="animate-spin" /> Opening…</p>
          : video ? <video src={url} controls autoPlay playsInline className="w-full max-h-[60vh] rounded-lg bg-black" aria-label="Consent video" />
            : <img src={url} alt={`Signature of ${item.parent || 'the parent'}`} className="w-full rounded-lg border border-slate-200 bg-white" />}
      {item.parent && <p className="mt-3 text-[14px] text-slate-600 dark:text-slate-300">{video ? 'Sent' : 'Signed'} by <b>{item.parent}</b>{item.relationship ? ` (${item.relationship})` : ''}{item.at ? ` on ${when(item.at)}` : ''}.</p>}
      <p className="mt-1 text-[13px] text-slate-500">Private: only Admin, HR, Managers and the person concerned can open this.</p>
    </Modal>
  );
}

/** "Video" and "Signature" buttons for one consent. */
function FileButtons({ c, onView, wide }) {
  const cls = wide ? wideBtn : undefined;
  if (!c.has_video && !c.has_signature) return null;
  return (
    <>
      {c.has_video && <Btn className={cls} onClick={() => onView({ id: c.id, kind: 'video', name: c.user_name, parent: c.parent_name, relationship: c.relationship, at: c.video_at })}><Video size={15} /> Watch video</Btn>}
      {c.has_signature && <Btn className={cls} onClick={() => onView({ id: c.id, kind: 'signature', name: c.user_name, parent: c.parent_name, relationship: c.relationship, at: c.signed_at })}><PenLine size={15} /> View signature</Btn>}
    </>
  );
}

const copyLink = (token, toast) => navigator.clipboard?.writeText(consentLink(token))
  .then(() => toast.success('Link copied. Send it to the parent on WhatsApp, SMS or email.'))
  .catch(() => toast.error('Could not copy. Press “Open” and copy the address instead.'));

/** Phones: the share sheet (WhatsApp, Messages…); where there is none, the link is copied. */
const sendLink = (c, toast) => {
  const url = consentLink(c.token);
  if (typeof navigator.share !== 'function') return copyLink(c.token, toast);
  return navigator.share({ title: c.plan.title, text: `Please give your consent for "${c.plan.title}". Open this link, record a short video and sign:`, url })
    .catch((e) => { if (e?.name !== 'AbortError') copyLink(c.token, toast); });
};

/* ------------------------------------------------------------------ my requests */
function MyRequest({ c, onView, reload }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const renew = async () => {
    setBusy(true);
    const r = await api('renewParentLink', { id: c.id });
    setBusy(false);
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not make a new link'); return; }
    toast.success(r.message); reload();
  };
  const p = c.plan;
  return (
    <article className={cx(card, 'p-4 sm:p-5')}>
      <header className="flex flex-wrap items-center gap-2">
        <h3 className="text-[16px] sm:text-[18px] font-black text-slate-900 dark:text-white">{p.title}</h3>
        <span className="text-[12px] font-black px-2 py-0.5 rounded bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200">{p.kind_label}</span>
        <span className="flex-1" />
        <StatePill c={c} />
      </header>
      <p className="mt-1 max-sm:mt-2 text-[14px] max-sm:text-[13px] text-slate-600 dark:text-slate-300 flex flex-wrap gap-x-4 gap-y-1">
        <span className="inline-flex items-center gap-1"><CalendarDays size={14} /> {dates(p)}</span>
        {p.place && <span className="inline-flex items-center gap-1"><MapPin size={14} /> {p.place}</span>}
        {p.created_by_name && <span>Planned by {p.created_by_name}</span>}
      </p>
      {p.details && <p className="mt-2 text-[15px] max-sm:text-[14px] text-slate-800 dark:text-slate-200 whitespace-pre-wrap">{p.details}</p>}

      {c.state === 'ALLOWED' && (
        <p className="mt-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 px-3 py-2 text-[15px] font-bold flex items-start gap-2">
          <CheckCircle2 size={18} className="shrink-0 mt-0.5" /> <span>You are allowed to go. {c.parent_name} ({c.relationship}) sent the video and signed on {when(c.signed_at)}.</span>
        </p>
      )}
      {c.state === 'DECLINED' && (
        <p className="mt-3 rounded-lg bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-200 px-3 py-2 text-[15px] font-bold flex items-start gap-2">
          <XCircle size={18} className="shrink-0 mt-0.5" /> <span>You are not allowed to go. {c.parent_name} ({c.relationship}) did not give permission{c.decline_reason ? `: “${c.decline_reason}”` : '.'} If this was a mistake, ask your manager or HR to open the request again.</span>
        </p>
      )}
      {c.state === 'WAITING' && (
        <>
          {c.reject_reason && (
            <p className="mt-3 rounded-lg bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-200 px-3 py-2 text-[15px] flex items-start gap-2">
              <AlertTriangle size={18} className="shrink-0 mt-0.5" /> <span><b>{c.rejected_by_name || 'A manager'} asked for it again:</b> {c.reject_reason}</span>
            </p>
          )}
          {/* phones: two status rows, one main button, two quiet ones */}
          <div className="sm:hidden mt-3">
            <div className="rounded-2xl border border-slate-200/80 dark:border-slate-700/70 overflow-hidden">
              {[[Video, 'Consent video', c.has_video], [PenLine, 'Signature', c.has_signature]].map(([Icon, t, on], i) => (
                <div key={t} className={cx('flex items-center gap-3 px-3 py-2.5', i > 0 && 'border-t border-slate-100 dark:border-slate-700/60')}>
                  <span className={cx('w-9 h-9 rounded-xl flex items-center justify-center shrink-0', on ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-900/40 dark:text-emerald-300' : 'bg-brand-800/[0.07] text-brand-800 dark:bg-white/10 dark:text-white')}>{on ? <CheckCircle2 size={17} /> : <Icon size={17} />}</span>
                  <span className="flex-1 min-w-0 text-[14px] font-bold text-slate-900 dark:text-white">{t}</span>
                  <span className={cx('text-[12px] font-black px-2 py-0.5 rounded-full whitespace-nowrap', on ? TONE.ALLOWED : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300')}>{on ? 'Received' : 'Not yet'}</span>
                </div>
              ))}
            </div>
            <p className="mt-3 text-[13px] leading-snug text-slate-600 dark:text-slate-300">{c.link_expired
              ? <b className="text-red-700 dark:text-red-300">The link has expired. Make a new one and send it again.</b>
              : 'Send the private link to your parent or guardian. They record a short video and sign on their phone. No account is needed.'}</p>
            {c.link_expired ? (
              <button type="button" onClick={renew} disabled={busy} className="mt-3 w-full h-12 rounded-xl bg-brand-800 text-white text-[15px] font-black inline-flex items-center justify-center gap-2 whitespace-nowrap disabled:opacity-60 active:scale-[0.99]">
                {busy ? <Loader2 size={18} className="animate-spin" /> : <RefreshCw size={18} />} Make a new link
              </button>
            ) : (
              <>
                <button type="button" onClick={() => sendLink(c, toast)} className="mt-3 w-full h-12 rounded-xl bg-brand-800 text-white text-[15px] font-black inline-flex items-center justify-center gap-2 whitespace-nowrap active:scale-[0.99]">
                  <Send size={18} /> Send link to my parent
                </button>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => copyLink(c.token, toast)} className="h-11 rounded-xl bg-brand-800/[0.07] dark:bg-white/10 text-brand-800 dark:text-white text-[14px] font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap"><Copy size={16} /> Copy link</button>
                  <button type="button" onClick={renew} disabled={busy} className="h-11 rounded-xl bg-brand-800/[0.07] dark:bg-white/10 text-brand-800 dark:text-white text-[14px] font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap disabled:opacity-60">{busy ? <Loader2 size={16} className="animate-spin" /> : <RefreshCw size={16} />} New link</button>
                </div>
                <p className="mt-2.5 text-center text-[12px] text-slate-500 dark:text-slate-400">Link works until {when(c.link_expires)}</p>
              </>
            )}
          </div>
          <div className="hidden sm:block mt-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 px-3 py-3">
            <p className="text-[15px] font-bold text-amber-900 dark:text-amber-100">You are not allowed to go yet: {missing(c)}.</p>
            <p className="mt-1 text-[14px] text-slate-700 dark:text-slate-300">Send this private link to your parent or guardian. They open it on their phone, record a short video saying they give permission, and sign. No account is needed.</p>
            <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1"><Tick on={c.has_video} icon={Video}>Consent video</Tick><Tick on={c.has_signature} icon={PenLine}>Signature</Tick></div>
            {c.link_expired
              ? <p className="mt-3 text-[14px] font-bold text-red-700 dark:text-red-300">This link has expired. Make a new one and send it again.</p>
              : <input readOnly aria-label="Link for your parent" value={consentLink(c.token)} onFocus={(e) => e.target.select()} className={cx(input, 'mt-3 text-[13px]')} />}
            <div className="mt-2 flex flex-wrap gap-2 max-sm:grid max-sm:grid-cols-2">
              {!c.link_expired && <Btn primary className={cx(wideBtn, 'max-sm:col-span-2')} onClick={() => copyLink(c.token, toast)}><Copy size={15} /> Copy link for my parent</Btn>}
              {!c.link_expired && <Btn className={wideBtn} onClick={() => window.open(consentLink(c.token), '_blank', 'noopener')}><ExternalLink size={15} /> Open</Btn>}
              <Btn primary={c.link_expired} className={cx(wideBtn, c.link_expired && 'max-sm:col-span-2')} onClick={renew} disabled={busy}>{busy ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />} Make a new link</Btn>
            </div>
            {!c.link_expired && <p className="mt-2 text-[13px] text-slate-500">The link works until {when(c.link_expires)}. Only give it to your parent or guardian.</p>}
          </div>
        </>
      )}
      {(c.has_video || c.has_signature) && <div className="mt-3 flex flex-wrap gap-2 max-sm:grid max-sm:grid-cols-2"><FileButtons c={c} onView={onView} wide /></div>}
    </article>
  );
}

/* ------------------------------------------------------------------ plan form (Admin, HR, Managers) */
function PlanForm({ plan, picked, people, kinds, onClose, onSaved }) {
  const toast = useToast();
  const [f, setF] = useState(() => ({ title: plan?.title || '', kind: plan?.kind || 'TRIP', place: plan?.place || '', start_date: plan?.start_date || '', end_date: plan?.end_date || '', details: plan?.details || '' }));
  const [ids, setIds] = useState(() => new Set(picked || []));
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const shown = useMemo(() => people.filter((u) => u.name.toLowerCase().includes(q.trim().toLowerCase())), [people, q]);
  const toggle = (id) => setIds((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const removed = (picked || []).filter((id) => !ids.has(id)).length;

  const save = async () => {
    if (f.title.trim().length < 3) { toast.error('Give the plan a name'); return; }
    if (!f.start_date) { toast.error('Pick the start date'); return; }
    if (!ids.size) { toast.error('Pick at least one person'); return; }
    if (removed && !window.confirm(`${removed} ${removed === 1 ? 'person is' : 'people are'} being taken off this plan. Anything their parent sent will be deleted. Continue?`)) return;
    setBusy(true);
    const r = await api('saveParentPlan', { ...f, id: plan?.id, end_date: f.end_date || f.start_date, user_ids: [...ids] });
    setBusy(false);
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not save'); return; }
    toast.success(r.message); onSaved(r.data.id);
  };

  return (
    <Modal wide title={plan ? 'Change plan' : 'New plan'} onClose={onClose}
      footer={<><Btn onClick={onClose}>Cancel</Btn><Btn primary onClick={save} disabled={busy}>{busy && <Loader2 size={15} className="animate-spin" />} {plan ? 'Save plan' : 'Create plan and ask for consent'}</Btn></>}>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="sm:col-span-2">
          <label className={label} htmlFor="pp-title">Name of the trip or event</label>
          <input id="pp-title" className={input} value={f.title} maxLength={150} onChange={set('title')} placeholder="e.g. Goa team trip" autoFocus />
        </div>
        <div>
          <label className={label} htmlFor="pp-kind">Type</label>
          <select id="pp-kind" className={input} value={f.kind} onChange={set('kind')}>{Object.entries(kinds).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        </div>
        <div>
          <label className={label} htmlFor="pp-start">Starts</label>
          <input id="pp-start" type="date" className={input} value={f.start_date} onChange={set('start_date')} />
        </div>
        <div>
          <label className={label} htmlFor="pp-end">Ends</label>
          <input id="pp-end" type="date" className={input} value={f.end_date} min={f.start_date} onChange={set('end_date')} />
        </div>
        <div>
          <label className={label} htmlFor="pp-place">Place</label>
          <input id="pp-place" className={input} value={f.place} maxLength={200} onChange={set('place')} placeholder="e.g. Goa" />
        </div>
        <div className="sm:col-span-3">
          <label className={label} htmlFor="pp-details">Details for the parents <span className="font-normal text-slate-500">(they read this before they sign)</span></label>
          <textarea id="pp-details" className={area} value={f.details} maxLength={3000} onChange={set('details')} placeholder="Travel, stay, who is in charge, a phone number to call…" />
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <p className="text-[14px] font-black text-slate-900 dark:text-white flex-1">Who needs a parent’s consent? <span className="font-bold text-slate-500">{ids.size} picked</span></p>
        <Btn onClick={() => setIds(new Set([...ids, ...shown.map((u) => u.id)]))}>Pick all{q ? ' shown' : ''}</Btn>
        <Btn onClick={() => setIds(new Set())}>Clear</Btn>
      </div>
      <div className="mt-2 relative">
        <Search size={15} className="absolute left-3 top-3 text-slate-400" />
        <input aria-label="Find a person" className={cx(input, 'pl-9')} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a person" />
      </div>
      <ul className="mt-2 max-h-56 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-700 divide-y divide-slate-100 dark:divide-slate-800">
        {shown.map((u) => (
          <li key={u.id}>
            <label className="flex items-center gap-3 px-3 py-2 cursor-pointer hover:bg-slate-50 dark:hover:bg-white/5">
              <input type="checkbox" className="w-4 h-4 accent-[#007a5a]" checked={ids.has(u.id)} onChange={() => toggle(u.id)} />
              <span className="flex-1 text-[15px] font-semibold text-slate-900 dark:text-white">{u.name}</span>
              <span className="text-[13px] text-slate-500">{u.type === 4 ? teamLabel(u.team) : roleLabel(u.type)}</span>
            </label>
          </li>
        ))}
        {!shown.length && <li className="px-3 py-3 text-[14px] text-slate-500">No one matches.</li>}
      </ul>
    </Modal>
  );
}

/* ------------------------------------------------------------------ one plan, everyone's status */
function PlanDetail({ id, onClose, onEdit, onView, onChanged, tick }) {
  const toast = useToast();
  const [data, setData] = useState(null);
  const [reject, setReject] = useState(null); // the consent being rejected
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const closeRef = useRef(onClose); closeRef.current = onClose;
  const load = useCallback(async () => {
    const r = await api('getParentPlan', { id });
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not load the plan'); closeRef.current(); return; }
    setData(r.data);
  }, [id, toast]);
  useEffect(() => { load(); }, [load, tick]);

  const doReject = async () => {
    setBusy(true);
    const r = await api('resetParentConsent', { id: reject.id, reason });
    setBusy(false);
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not reject'); return; }
    toast.success(r.message); setReject(null); setReason(''); load(); onChanged();
  };
  const remove = async () => {
    if (!window.confirm(`Delete “${data.plan.title}”? Every video and signature sent for it is deleted too. This cannot be undone.`)) return;
    const r = await api('deleteParentPlan', { id });
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not delete'); return; }
    toast.success(r.message); onChanged(); onClose();
  };

  if (!data) return <Modal wide title="Plan" onClose={onClose}><p className="text-sm text-slate-500 flex items-center gap-2"><Loader2 size={14} className="animate-spin" /> Loading…</p></Modal>;
  const { plan, people } = data;
  const allowed = people.filter((c) => c.allowed).length;

  if (reject) {
    const declined = reject.state === 'DECLINED';
    return (
      <Modal title={declined ? `Ask ${reject.user_name}’s parent again` : `Reject ${reject.user_name}’s consent`} onClose={() => setReject(null)}
        footer={<><Btn onClick={() => setReject(null)}>Back</Btn><Btn danger onClick={doReject} disabled={busy || reason.trim().length < 5}>{busy && <Loader2 size={15} className="animate-spin" />} {declined ? 'Open the request again' : 'Reject and ask again'}</Btn></>}>
        <p className="text-[15px] text-slate-700 dark:text-slate-300">{declined
          ? `${reject.user_name} stays not allowed until the parent sends a video and signs. A new link is made for them to send.`
          : `The video and signature are deleted and ${reject.user_name} goes back to “not allowed”. A new link is made for them to send to their parent.`}</p>
        <label className={cx(label, 'mt-3')} htmlFor="pp-reason">Reason (the parent and {reject.user_name} see this)</label>
        <textarea id="pp-reason" className={area} value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} autoFocus
          placeholder={declined ? 'e.g. The dates changed, please look again' : 'e.g. The video has no sound, please record it again'} />
      </Modal>
    );
  }

  const pct = people.length ? Math.round((allowed / people.length) * 100) : 0;
  const rowBtn = 'max-sm:flex-1 max-sm:h-11 max-sm:rounded-xl whitespace-nowrap justify-center';
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 sm:p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={plan.title} onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-xl max-h-[92dvh] flex flex-col bg-slate-50 dark:bg-[#16151c] rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden animate-in fade-in slide-in-from-bottom-4 duration-200">
        <div className="flex-1 overflow-y-auto overscroll-contain">
          {/* what, when, where, and how many may go */}
          <div className="relative overflow-hidden bg-gradient-to-br from-brand-800 via-brand-plum to-brand-900 text-white px-4 pt-4 pb-5 rounded-b-3xl">
<FestivalCardDecor bigIcon="right-3 -bottom-4" iconSize={86} />
            <div className="pointer-events-none absolute -top-16 -right-12 h-44 w-44 rounded-full bg-white/[0.06]" />
            <div className="relative flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <span className="inline-block rounded-full bg-[#f4c145] text-[#3b2a00] text-[11px] font-black px-2.5 py-0.5 whitespace-nowrap">{plan.kind_label}</span>
                <h2 className="mt-1.5 text-[22px] leading-7 font-black tracking-tight break-words">{plan.title}</h2>
              </div>
              <button type="button" onClick={onClose} aria-label="Close" className="h-10 w-10 shrink-0 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"><X size={20} /></button>
            </div>
            <div className="relative mt-3 space-y-1.5 text-[14px] text-white/85">
              <p className="flex items-center gap-2"><CalendarDays size={16} className="shrink-0 text-white/60" /> <span>{dates(plan)}</span></p>
              {plan.place && <p className="flex items-center gap-2"><MapPin size={16} className="shrink-0 text-white/60" /> <span className="break-words min-w-0">{plan.place}</span></p>}
              <p className="flex items-center gap-2"><Users size={16} className="shrink-0 text-white/60" /> <span>Planned by {plan.created_by_name}</span></p>
            </div>
            <div className="relative mt-4 rounded-2xl bg-white/10 p-3.5">
              <div className="flex items-end justify-between gap-3">
                <p className="text-[15px] font-black">{allowed} of {people.length} allowed to go</p>
                <p className="text-[13px] font-bold text-white/70 whitespace-nowrap">{people.length - allowed} waiting</p>
              </div>
              <div className="mt-2 h-2 rounded-full bg-white/15 overflow-hidden"><div className="h-full rounded-full bg-emerald-400" style={{ width: `${pct}%` }} /></div>
            </div>
          </div>

          <div className="p-4 space-y-3">
            {plan.details && (
              <div className={cx(card, 'p-4 !rounded-2xl')}>
                <p className="text-[12px] font-bold uppercase tracking-wider text-slate-400">Note for everyone</p>
                <p className="mt-1 text-[15px] text-slate-800 dark:text-slate-200 whitespace-pre-wrap">{plan.details}</p>
              </div>
            )}

            <p className="px-1 text-[15px] font-black text-slate-900 dark:text-white">People ({people.length})</p>
            <ul className="space-y-3">
              {people.map((c) => (
                <li key={c.id} className={cx(card, 'p-4 !rounded-2xl')}>
                  <div className="flex items-center gap-3">
                    <span className="h-10 w-10 shrink-0 rounded-xl bg-brand-800/10 text-brand-800 dark:bg-white/10 dark:text-white flex items-center justify-center text-[14px] font-black">
                      {String(c.user_name || '?').split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase()}
                    </span>
                    <span className="min-w-0 flex-1 text-[16px] font-black text-slate-900 dark:text-white truncate">{c.user_name}</span>
                    <StatePill c={c} />
                  </div>
                  <p className="mt-2.5 text-[14px] leading-5 text-slate-600 dark:text-slate-300">
                    {c.state === 'ALLOWED' && <>Video and signature from <b>{c.parent_name}</b> ({c.relationship}){c.parent_phone ? `, ${c.parent_phone}` : ''}, signed {when(c.signed_at)}.</>}
                    {c.state === 'DECLINED' && <><b>{c.parent_name}</b> ({c.relationship}) declined on {when(c.declined_at)}{c.decline_reason ? `: “${c.decline_reason}”` : '.'}</>}
                    {c.state === 'WAITING' && <>{missing(c).replace(/^./, (x) => x.toUpperCase())}.{c.link_expired ? ' Their link has expired.' : ''}{c.reject_reason ? ` Asked again by ${c.rejected_by_name}: “${c.reject_reason}”` : ''}</>}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <FileButtons c={c} onView={onView} />
                    {c.state === 'WAITING' && c.token && !c.link_expired && <Btn className={rowBtn} onClick={() => copyLink(c.token, toast)}><Copy size={15} /> Copy parent link</Btn>}
                    {(c.state !== 'WAITING' || c.has_video || c.has_signature) && (
                      <Btn className={rowBtn} onClick={() => { setReason(''); setReject(c); }}><Undo2 size={15} /> {c.state === 'DECLINED' ? 'Ask again' : 'Reject and ask again'}</Btn>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* one main action; delete is small and to the side */}
        <div className="shrink-0 border-t border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1e1c26] px-4 pt-3 flex gap-2" style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 12px)' }}>
          <button type="button" onClick={remove} className="h-12 px-4 shrink-0 rounded-xl bg-rose-50 hover:bg-rose-100 dark:bg-rose-500/10 text-rose-600 dark:text-rose-400 font-black text-[15px] whitespace-nowrap flex items-center justify-center gap-2 cursor-pointer">
            <Trash2 size={17} /> Delete
          </button>
          <button type="button" onClick={() => onEdit(plan, people.map((c) => c.user_id))} className="flex-1 min-w-0 h-12 rounded-xl bg-brand-800 hover:bg-[#33206c] text-white font-black text-[15px] whitespace-nowrap flex items-center justify-center gap-2 cursor-pointer">
            <Pencil size={17} /> Change plan
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

/* ------------------------------------------------------------------ page */
export default function Parents() {
  const toast = useToast();
  const socket = useContext(SocketContext);
  const [data, setData] = useState(null);
  const [tab, setTab] = useState('');
  const [open, setOpen] = useState(null);     // plan id shown in detail
  const [form, setForm] = useState(null);     // { plan, picked } or {} for a new plan
  const [view, setView] = useState(null);     // file being viewed
  const [tick, setTick] = useState(0);

  const load = useCallback(async () => {
    const r = await api('getParentPlans');
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not load'); setData((d) => d || { can_manage: false, mine: [] }); return; }
    setData(r.data);
    setTab((t) => t || (r.data.can_manage ? 'plans' : 'mine'));
    setTick((n) => n + 1);
  }, [toast]);
  useEffect(() => { load(); }, [load]);
  // Live: the page updates when a parent sends something or a manager changes a plan
  useEffect(() => {
    if (!socket?.on) return undefined;
    socket.on('parents_changed', load);
    return () => socket.off('parents_changed', load);
  }, [socket, load]);

  const manage = !!data?.can_manage;
  const count = (st) => (data?.mine || []).filter((c) => c.state === st).length;
  const sum = (k) => (data?.plans || []).reduce((n, p) => n + (Number(p[k]) || 0), 0);
  const heroStats = manage && tab !== 'mine'
    ? [[(data?.plans || []).length, 'Plans'], [sum('allowed'), 'Allowed'], [sum('waiting'), 'Waiting']]
    : [[count('WAITING'), 'Waiting'], [count('ALLOWED'), 'Allowed'], [count('DECLINED'), 'Declined']];
  return (
    <div className="w-full">
      {/* phones: the same hero card as Home */}
      <section className="sm:hidden relative overflow-hidden rounded-3xl bg-gradient-to-br from-brand-800 via-brand-plum to-brand-900 text-white p-5 shadow-lg shadow-brand-800/20">
<FestivalCardDecor />
        <span aria-hidden className="absolute -top-12 -right-10 w-40 h-40 rounded-full bg-white/10" />
        <span aria-hidden className="absolute -bottom-16 -left-10 w-36 h-36 rounded-full bg-white/5" />
        <div className="relative flex items-center gap-3">
          <span className="w-11 h-11 rounded-2xl bg-white/15 flex items-center justify-center shrink-0"><HeartHandshake size={22} /></span>
          <div className="min-w-0">
            <p className="text-[12px] font-bold uppercase tracking-wide text-white/70">Parents</p>
            <h1 className="text-[20px] leading-tight font-black">{manage ? 'Consent for trips' : 'Consent to go'}</h1>
          </div>
        </div>
        <p className="relative mt-3 text-[14px] leading-snug text-white/85">{manage
          ? 'A person is allowed to go only after their parent sends a consent video and signs.'
          : 'Before a trip or event, your parent or guardian sends a short consent video and signs. After that you are allowed to go.'}</p>
        {data && (
          <div className="relative mt-4 grid grid-cols-3 gap-2">
            {heroStats.map(([n, t]) => (
              <div key={t} className="rounded-2xl bg-white/10 px-3 py-2.5">
                <p className="text-[19px] leading-none font-black tabular-nums">{n}</p>
                <p className="mt-1 text-[12px] font-bold text-white/75 truncate">{t}</p>
              </div>
            ))}
          </div>
        )}
        {manage && (
          <button type="button" onClick={() => setForm({})} className="relative mt-4 w-full h-12 rounded-xl bg-white text-brand-800 text-[15px] font-black inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer active:scale-[0.99]">
            <Plus size={18} /> New plan
          </button>
        )}
      </section>

      <div className="hidden sm:flex flex-wrap items-center gap-3">
        <span className="w-11 h-11 rounded-xl bg-brand-800 text-white flex items-center justify-center shrink-0"><HeartHandshake size={22} /></span>
        <div className="flex-1 min-w-[200px]">
          <h1 className="text-[26px] leading-tight font-black text-slate-900 dark:text-white">Parents</h1>
          <p className="text-[14px] text-slate-600 dark:text-slate-400">{manage
            ? 'Consent from parents before a trip or event. A person is allowed to go only after their parent sends a consent video and signs.'
            : 'Before a trip or event, your parent or guardian sends a short consent video and signs. After that you are allowed to go.'}</p>
        </div>
        {manage && <Btn primary onClick={() => setForm({})}><Plus size={16} /> New plan</Btn>}
      </div>

      {!data && <p className="mt-6 text-sm text-slate-500 flex items-center gap-2"><Loader2 size={14} className="animate-spin" /> Loading…</p>}

      {data && manage && data.mine.length > 0 && (
        <div className="mt-4 inline-flex max-sm:flex p-1 rounded-xl bg-slate-100 dark:bg-slate-800" role="tablist">
          {[['plans', 'All plans'], ['mine', `My requests (${data.mine.length})`]].map(([k, t]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
              className={cx('h-9 max-sm:h-10 max-sm:flex-1 px-3.5 rounded-lg text-[14px] font-bold whitespace-nowrap cursor-pointer', tab === k ? 'bg-white dark:bg-[#1e1c26] text-slate-900 dark:text-white shadow-sm' : 'text-slate-600 dark:text-slate-300')}>{t}</button>
          ))}
        </div>
      )}

      {data && manage && tab === 'plans' && (
        <div className="mt-4 space-y-3">
          {!data.plans.length && (
            <div className={cx(card, 'p-6 text-center')}>
              <span className="sm:hidden mx-auto mb-3 w-12 h-12 rounded-2xl bg-brand-800/[0.07] text-brand-800 dark:bg-white/10 dark:text-white flex items-center justify-center"><CalendarDays size={22} /></span>
              <p className="text-[17px] font-black text-slate-900 dark:text-white">No plans yet</p>
              <p className="mt-1 text-[15px] text-slate-600 dark:text-slate-300">Press “New plan”, describe the trip or event and pick the people. Each of them gets a private link for their parent.</p>
            </div>
          )}
          {data.plans.map((p) => (
            <button key={p.id} type="button" onClick={() => setOpen(p.id)} className={cx(card, 'w-full text-left p-4 cursor-pointer hover:border-[#2563c9] focus:outline-none focus:ring-2 focus:ring-[#2563c9]/40')}>
              <span className="flex flex-wrap items-center gap-2">
                <span className="text-[17px] font-black text-slate-900 dark:text-white">{p.title}</span>
                <span className="text-[12px] font-black px-2 py-0.5 rounded bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200">{p.kind_label}</span>
                <span className="flex-1" />
                <span className={cx('text-[13px] font-black px-2 py-0.5 rounded-full', p.total > 0 && p.allowed === p.total ? TONE.ALLOWED : TONE.WAITING)}>{p.allowed} of {p.total} allowed to go</span>
              </span>
              <span className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[14px] text-slate-600 dark:text-slate-300">
                <span className="inline-flex items-center gap-1"><CalendarDays size={14} /> {dates(p)}</span>
                {p.place && <span className="inline-flex items-center gap-1"><MapPin size={14} /> {p.place}</span>}
                <span className="inline-flex items-center gap-1"><Users size={14} /> {p.waiting} waiting{p.declined ? ` · ${p.declined} declined` : ''}</span>
              </span>
            </button>
          ))}
        </div>
      )}

      {data && tab === 'mine' && (
        <div className="mt-4 space-y-3">
          {!data.mine.length && (
            <div className={cx(card, 'p-6 text-center')}>
              <span className="sm:hidden mx-auto mb-3 w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 dark:bg-emerald-900/40 dark:text-emerald-300 flex items-center justify-center"><CheckCircle2 size={24} /></span>
              <p className="text-[17px] max-sm:text-[16px] font-black text-slate-900 dark:text-white"><span className="hidden sm:inline">Nothing needs a parent’s consent right now</span><span className="sm:hidden">No consent needed right now</span></p>
              <p className="mt-1 text-[15px] max-sm:text-[14px] text-slate-600 dark:text-slate-300">When a trip or event is planned for you, it appears here with a link to send to your parent or guardian.</p>
            </div>
          )}
          {data.mine.map((c) => <MyRequest key={c.id} c={c} onView={setView} reload={load} />)}
          {!manage && (
            <section className={cx(card, 'sm:hidden overflow-hidden')}>
              <h2 className="px-4 pt-3.5 pb-2.5 text-[15px] font-black text-slate-900 dark:text-white">How it works</h2>
              {[[Copy, 'You get a private link', 'Send it to your parent on WhatsApp or SMS.'],
                [Video, 'They record a short video', 'They say they give permission. No account.'],
                [PenLine, 'They sign on their phone', 'After that you are allowed to go.']].map(([Icon, t, d], i) => (
                <div key={t} className="flex items-center gap-3 px-4 py-2.5 border-t border-slate-100 dark:border-slate-700/60">
                  <span className="w-9 h-9 rounded-xl bg-brand-800/[0.07] text-brand-800 dark:bg-white/10 dark:text-white flex items-center justify-center shrink-0"><Icon size={17} /></span>
                  <span className="min-w-0">
                    <span className="block text-[14px] font-bold text-slate-900 dark:text-white">{i + 1}. {t}</span>
                    <span className="block text-[13px] text-slate-500 dark:text-slate-400">{d}</span>
                  </span>
                </div>
              ))}
            </section>
          )}
        </div>
      )}

      {open && !form && !view && <PlanDetail id={open} tick={tick} onClose={() => setOpen(null)} onChanged={load} onView={setView} onEdit={(plan, picked) => setForm({ plan, picked })} />}
      {form && <PlanForm plan={form.plan} picked={form.picked} people={data.people || []} kinds={data.kinds} onClose={() => setForm(null)} onSaved={(id) => { setForm(null); setOpen(id); load(); }} />}
      {view && <FileViewer item={view} onClose={() => setView(null)} />}
    </div>
  );
}
