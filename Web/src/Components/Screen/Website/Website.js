import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Globe, Mail, Phone, Download, Check, RotateCcw, Loader2, Star, RefreshCw, Sparkles, ThumbsUp, ThumbsDown } from 'lucide-react';
import { api, Btn, cx, downloadBlob, safeName } from '../Office/officeCommon';
import { useToast } from '../../context/ToastContext';
import { getCurrentUserType } from '../../Utils/roles';
import Design from './Design';

/**
 * Website: everything that comes in from geniusbridgetech.com.
 *   Leads           contact form and consultation requests (each one is also added to Sales as a lead from "Website")
 *   Job applications  from the Careers section, with the resume
 *   Reviews         written on the website; they appear there only after a manager approves them
 *   Subscribers     newsletter sign-ups
 * The list refreshes on its own every 30 seconds.
 */
const card = 'rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1e1c26]';
const KIND = {
  CONTACT: { label: 'Contact form', tone: 'bg-sky-100 text-sky-800 dark:bg-sky-900/50 dark:text-sky-200' },
  CONSULTATION: { label: 'Consultation request', tone: 'bg-violet-100 text-violet-800 dark:bg-violet-900/50 dark:text-violet-200' },
  APPLICATION: { label: 'Job application', tone: 'bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-200' },
};
const STATUS_TONE = {
  PENDING: 'bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-200',
  APPROVED: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200',
  REJECTED: 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200',
};
const STATUS_LABEL = { PENDING: 'Waiting for approval', APPROVED: 'On the website', REJECTED: 'Rejected' };
const when = (d) => new Date(d).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const link = 'font-bold text-[#2563c9] dark:text-[#0891b2] hover:underline';

function MessageCard({ m, onDone, onResume, busy }) {
  const k = KIND[m.kind] || KIND.CONTACT;
  return (
    <article className={cx(card, 'p-4', m.handled ? 'opacity-70' : '')}>
      <header className="flex flex-wrap items-center gap-2">
        <h3 className="text-[16px] font-black text-slate-900 dark:text-white">{m.name}</h3>
        <span className={cx('text-[12px] font-black px-2 py-0.5 rounded', k.tone)}>{k.label}</span>
        {m.subject && <span className="text-[13px] font-semibold text-slate-600 dark:text-slate-300">{m.subject}</span>}
        <span className="ml-auto text-[13px] text-slate-500">{when(m.date_created)}</span>
      </header>
      <p className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-[14px]">
        {m.email && <a className={cx(link, 'inline-flex items-center gap-1.5')} href={`mailto:${m.email}`}><Mail size={14} />{m.email}</a>}
        {m.mobile && <a className={cx(link, 'inline-flex items-center gap-1.5')} href={`tel:${m.mobile}`}><Phone size={14} />{m.mobile}</a>}
      </p>
      {m.message && <p className="mt-2 text-[15px] text-slate-800 dark:text-slate-200 whitespace-pre-wrap">{m.message}</p>}
      <footer className="mt-3 flex flex-wrap items-center gap-2">
        {m.resume_name && <Btn onClick={() => onResume(m)} disabled={busy === `r${m.id}`}><Download size={15} /> Resume</Btn>}
        {m.handled
          ? <Btn onClick={() => onDone(m, false)} disabled={busy === `d${m.id}`}><RotateCcw size={15} /> Reopen</Btn>
          : <Btn primary onClick={() => onDone(m, true)} disabled={busy === `d${m.id}`}><Check size={15} /> Mark as done</Btn>}
        {m.handled ? <span className="text-[13px] text-slate-500">Done{m.handled_by ? ` by ${m.handled_by}` : ''}</span> : null}
        {m.kind !== 'APPLICATION' && <span className="ml-auto text-[13px] text-slate-500">Also in <Link to="/Sales" className={link}>Sales</Link> as a lead from Website</span>}
      </footer>
    </article>
  );
}

function ReviewCard({ r, onModerate, busy }) {
  return (
    <article className={cx(card, 'p-4')}>
      <header className="flex flex-wrap items-center gap-2">
        <h3 className="text-[16px] font-black text-slate-900 dark:text-white">{r.name}</h3>
        {r.role && <span className="text-[13px] text-slate-600 dark:text-slate-300">{r.role}</span>}
        <span className="inline-flex items-center gap-0.5" role="img" aria-label={`${r.rating} out of 5 stars`}>
          {[1, 2, 3, 4, 5].map((i) => <Star key={i} size={15} className={i <= r.rating ? 'text-amber-500 fill-amber-500' : 'text-slate-300 dark:text-slate-600'} />)}
        </span>
        <span className={cx('text-[12px] font-black px-2 py-0.5 rounded', STATUS_TONE[r.status])}>{STATUS_LABEL[r.status] || r.status}</span>
        <span className="ml-auto text-[13px] text-slate-500">{when(r.date_created)}</span>
      </header>
      <p className="mt-1 flex flex-wrap gap-x-4 text-[13px] text-slate-500">
        {r.service && <span>Service: {r.service}</span>}
        {r.ai_assisted ? <span className="inline-flex items-center gap-1"><Sparkles size={12} /> Drafted with the AI writing helper, then submitted by the client</span> : null}
      </p>
      <p className="mt-2 text-[15px] text-slate-800 dark:text-slate-200 whitespace-pre-wrap">{r.text}</p>
      <footer className="mt-3 flex flex-wrap gap-2">
        {r.status !== 'APPROVED' && <Btn primary onClick={() => onModerate(r, 'APPROVED')} disabled={busy === `m${r.id}`}><ThumbsUp size={15} /> Approve and show on website</Btn>}
        {r.status !== 'REJECTED' && <Btn onClick={() => onModerate(r, 'REJECTED')} disabled={busy === `m${r.id}`}><ThumbsDown size={15} /> {r.status === 'APPROVED' ? 'Remove from website' : 'Reject'}</Btn>}
      </footer>
    </article>
  );
}

/**
 * The Website screen. Admin, HR and Managers see the inbox. An Admin also gets "Design", where the public
 * website is designed and made live (see Design.js); the API refuses the design calls for everyone else.
 */
export default function Website() {
  const [params, setParams] = useSearchParams();
  const admin = getCurrentUserType() === 1;
  const view = admin && params.get('view') === 'design' ? 'design' : 'inbox';
  if (!admin) return <WebsiteInbox />;
  return (
    <div className="w-full">
      <div className="mb-4 inline-flex p-1 rounded-xl bg-slate-100 dark:bg-slate-800" role="tablist" aria-label="Website">
        {[['inbox', 'Inbox'], ['design', 'Design']].map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={view === k} onClick={() => setParams(k === 'design' ? { view: 'design' } : {}, { replace: true })}
            className={cx('h-9 px-4 rounded-lg text-[14px] font-bold cursor-pointer', view === k ? 'bg-white dark:bg-[#1e1c26] text-slate-900 dark:text-white shadow-sm' : 'text-slate-600 dark:text-slate-300')}>{label}</button>
        ))}
      </div>
      {view === 'design' ? (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <span className="w-11 h-11 rounded-xl bg-[#3c267e] text-white flex items-center justify-center shrink-0"><Globe size={22} /></span>
            <div className="flex-1 min-w-[200px]">
              <h1 className="text-[26px] leading-tight font-black text-slate-900 dark:text-white">Website design</h1>
              <p className="text-[14px] text-slate-600 dark:text-slate-400">Choose a design, change anything on it by hand, and put it live when you are happy with it.</p>
            </div>
          </div>
          <Design />
        </>
      ) : <WebsiteInbox />}
    </div>
  );
}

function WebsiteInbox() {
  const toast = useToast();
  const [data, setData] = useState(null);
  const [problem, setProblem] = useState('');
  const [tab, setTab] = useState('leads');
  const [openOnly, setOpenOnly] = useState(true);
  const [busy, setBusy] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const seen = useRef(null); // newest message id already shown, to announce new ones

  const load = useCallback(async (quiet) => {
    if (!quiet) setRefreshing(true);
    const r = await api('siteInbox');
    setRefreshing(false);
    if (r?.error !== 'False') {
      // A permission refusal carries the server's message; anything else is a connection problem
      if (!quiet) setProblem(r?.message || 'Could not reach the server. Check your connection and try again.');
      return;
    }
    const newest = r.data.messages[0]?.id || 0;
    if (seen.current !== null && newest > seen.current) {
      const fresh = r.data.messages.filter((m) => m.id > seen.current);
      toast.success(fresh.length === 1 ? `New from the website: ${fresh[0].name}` : `${fresh.length} new messages from the website`);
    }
    seen.current = newest;
    setProblem('');
    setData(r.data);
  }, [toast]);

  useEffect(() => {
    load(false);
    const t = setInterval(() => { if (!document.hidden) load(true); }, 30000);
    return () => clearInterval(t);
  }, [load]);

  const markDone = async (m, handled) => {
    setBusy(`d${m.id}`);
    const r = await api('siteMessageHandled', { id: m.id, handled });
    setBusy('');
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not update'); return; }
    load(true);
  };
  const getResume = async (m) => {
    setBusy(`r${m.id}`);
    const r = await api('siteResume', { id: m.id });
    setBusy('');
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not download the resume'); return; }
    const bytes = Uint8Array.from(atob(r.data.data.replace(/\s/g, '')), (c) => c.charCodeAt(0));
    downloadBlob(new Blob([bytes]), safeName(r.data.name || `${m.name} resume`));
  };
  const moderate = async (rv, status) => {
    setBusy(`m${rv.id}`);
    const r = await api('siteReviewModerate', { id: rv.id, status });
    setBusy('');
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not update the review'); return; }
    toast.success(r.message);
    load(true);
  };

  const groups = useMemo(() => {
    const msgs = data?.messages || [];
    return {
      leads: msgs.filter((m) => m.kind !== 'APPLICATION'),
      applications: msgs.filter((m) => m.kind === 'APPLICATION'),
    };
  }, [data]);
  const openCount = (list) => list.filter((m) => !m.handled).length;
  const pendingReviews = (data?.reviews || []).filter((r) => r.status === 'PENDING').length;
  const tabs = [
    ['leads', 'Leads', openCount(groups.leads)],
    ['applications', 'Job applications', openCount(groups.applications)],
    ...(data?.can_moderate ? [['reviews', 'Reviews', pendingReviews]] : []),
    ['subscribers', 'Subscribers', 0],
  ];
  const list = tab === 'leads' || tab === 'applications' ? groups[tab].filter((m) => !openOnly || !m.handled) : [];

  return (
    <div className="w-full">
      <div className="flex flex-wrap items-center gap-3">
        <span className="w-11 h-11 rounded-xl bg-[#3c267e] text-white flex items-center justify-center shrink-0"><Globe size={22} /></span>
        <div className="flex-1 min-w-[200px]">
          <h1 className="text-[26px] leading-tight font-black text-slate-900 dark:text-white">Website</h1>
          <p className="text-[14px] text-slate-600 dark:text-slate-400">Leads, job applications and reviews from geniusbridgetech.com. New ones show up here on their own.</p>
        </div>
        {data && <Btn onClick={() => load(false)} disabled={refreshing}><RefreshCw size={15} className={refreshing ? 'animate-spin' : ''} /> Refresh</Btn>}
      </div>

      {!data && !problem && <p className="mt-6 text-sm text-slate-500 flex items-center gap-2"><Loader2 size={14} className="animate-spin" /> Loading…</p>}
      {!data && problem && (
        <div className={cx(card, 'mt-4 p-4 flex flex-wrap items-center gap-3')} role="alert">
          <p className="flex-1 text-[15px] text-slate-700 dark:text-slate-200">{problem} The Website screen is for Admin, HR and Managers.</p>
          <Btn onClick={() => load(false)} disabled={refreshing}><RefreshCw size={15} className={refreshing ? 'animate-spin' : ''} /> Try again</Btn>
        </div>
      )}

      {data && (
        <>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <div className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-slate-800" role="tablist">
              {tabs.map(([k, t, n]) => (
                <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
                  className={cx('h-9 px-3.5 rounded-lg text-[14px] font-bold cursor-pointer inline-flex items-center gap-2', tab === k ? 'bg-white dark:bg-[#1e1c26] text-slate-900 dark:text-white shadow-sm' : 'text-slate-600 dark:text-slate-300')}>
                  {t}{n > 0 && <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-red-600 text-white text-[12px] font-black inline-flex items-center justify-center" aria-label={`${n} to deal with`}>{n}</span>}
                </button>
              ))}
            </div>
            {(tab === 'leads' || tab === 'applications') && (
              <label className="inline-flex items-center gap-2 text-[14px] font-semibold text-slate-700 dark:text-slate-300 cursor-pointer">
                <input type="checkbox" checked={openOnly} onChange={(e) => setOpenOnly(e.target.checked)} className="w-4 h-4" /> Only show ones not done yet
              </label>
            )}
          </div>

          {(tab === 'leads' || tab === 'applications') && (
            <div className="mt-3 space-y-3">
              {!list.length && <p className={cx(card, 'p-4 text-[15px] text-slate-600 dark:text-slate-300')}>{openOnly && groups[tab].length ? 'Everything here is done.' : tab === 'leads' ? 'No messages from the website yet.' : 'No job applications from the website yet.'}</p>}
              {list.map((m) => <MessageCard key={m.id} m={m} onDone={markDone} onResume={getResume} busy={busy} />)}
            </div>
          )}

          {tab === 'reviews' && (
            <div className="mt-3 space-y-3">
              <p className="text-[14px] text-slate-600 dark:text-slate-400">Reviews written on the website. Approve only reviews from people who were really clients. Google reviews are shown on the website automatically and are not listed here.</p>
              {!data.reviews.length && <p className={cx(card, 'p-4 text-[15px] text-slate-600 dark:text-slate-300')}>No reviews have been written on the website yet.</p>}
              {data.reviews.map((r) => <ReviewCard key={r.id} r={r} onModerate={moderate} busy={busy} />)}
            </div>
          )}

          {tab === 'subscribers' && (
            <div className={cx(card, 'mt-3 p-4')}>
              <div className="flex flex-wrap items-center gap-3">
                <h2 className="flex-1 text-[15px] font-black text-slate-900 dark:text-white">{data.subscribers.length} newsletter {data.subscribers.length === 1 ? 'subscriber' : 'subscribers'}</h2>
                {data.subscribers.length > 0 && <Btn onClick={() => downloadBlob(new Blob([`email,subscribed\n${data.subscribers.map((s) => `${s.email},${new Date(s.date_created).toISOString()}`).join('\n')}\n`], { type: 'text/csv' }), 'website-subscribers.csv')}><Download size={15} /> Download list</Btn>}
              </div>
              {!data.subscribers.length ? <p className="mt-2 text-[15px] text-slate-600 dark:text-slate-300">Nobody has subscribed yet.</p> : (
                <ul className="mt-3 divide-y divide-slate-200 dark:divide-slate-700">
                  {data.subscribers.map((s) => <li key={s.email} className="py-2 flex flex-wrap justify-between gap-2 text-[15px]"><a className={link} href={`mailto:${s.email}`}>{s.email}</a><span className="text-[13px] text-slate-500">{when(s.date_created)}</span></li>)}
                </ul>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
