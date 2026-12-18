import React, { useState } from 'react';
import { Video, Phone, MapPin, Building2, Clock, User, ExternalLink, StickyNote, Copy, Check, KeyRound, Hash } from 'lucide-react';

/** Shared bits for job interviews: labels, and one interview shown as a card (candidate and staff). */
export const MODES = { VIDEO: 'Video call', PHONE: 'Phone call', IN_PERSON: 'In person' };
export const MODE_ICON = { VIDEO: Video, PHONE: Phone, IN_PERSON: MapPin };
export const STATUS = {
  SCHEDULED: { label: 'Scheduled', tone: 'bg-sky-100 text-sky-800 dark:bg-sky-950/50 dark:text-sky-200' },
  RESCHEDULED: { label: 'Rescheduled', tone: 'bg-amber-100 text-amber-900 dark:bg-amber-950/50 dark:text-amber-200' },
  DONE: { label: 'Done', tone: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200' },
  CANCELLED: { label: 'Cancelled', tone: 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400' },
};
export const TZ = { ET: 'Eastern (ET)', CT: 'Central (CT)', MT: 'Mountain (MT)', PT: 'Pacific (PT)', IST: 'India (IST)', GMT: 'GMT' };

const asDate = (s) => new Date(`${s}T00:00:00`);
export const niceDate = (s) => (s ? asDate(s).toLocaleDateString('en-US', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : '');
export const niceTime = (t) => {
  const m = /^(\d{2}):(\d{2})$/.exec(String(t || ''));
  if (!m) return t || '';
  const h = +m[1];
  return `${((h + 11) % 12) + 1}:${m[2]} ${h < 12 ? 'AM' : 'PM'}`;
};
export const whenLabel = (date, today) => {
  if (!date || !today) return '';
  const n = Math.round((asDate(date) - asDate(today)) / 86400000);
  return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n === -1 ? 'Yesterday' : n > 1 ? `In ${n} days` : `${-n} days ago`;
};

/** "Passcode  AbC123  [Copy]" */
function CopyLine({ icon: Icon, label, value }) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(value); setDone(true); setTimeout(() => setDone(false), 1500); } catch { /* not allowed */ }
  };
  return (
    <div className="h-10 pl-3 pr-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-white/5 inline-flex items-center gap-2 text-[14px]">
      <Icon size={14} className="text-slate-400 shrink-0" aria-hidden="true" />
      <span className="text-slate-500">{label}</span>
      <b className="font-mono text-slate-900 dark:text-white select-all">{value}</b>
      <button type="button" onClick={copy} aria-label={`Copy ${label.toLowerCase()}`} title={`Copy ${label.toLowerCase()}`}
        className="h-8 px-2 rounded-md text-[12.5px] font-bold inline-flex items-center gap-1 text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-white/10 cursor-pointer">
        {done ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />} {done ? 'Copied' : 'Copy'}
      </button>
    </div>
  );
}

/** One interview. `actions` (staff) goes on the right of the title row. */
export function InterviewCard({ iv, today, actions, big = false }) {
  const M = MODE_ICON[iv.mode] || Video;
  const st = STATUS[iv.status] || STATUS.SCHEDULED;
  const upcoming = ['SCHEDULED', 'RESCHEDULED'].includes(iv.status) && iv.date >= today;
  const soon = upcoming && (iv.date === today);
  return (
    <article className={`rounded-xl border bg-white dark:bg-[#1e1c26] p-4 ${soon ? 'border-emerald-400 ring-2 ring-emerald-300/40' : 'border-slate-200 dark:border-slate-700'}`}>
      <div className="flex items-start gap-3">
        <div className={`shrink-0 rounded-xl text-center px-3 py-2 ${upcoming ? 'bg-brand-800 text-white' : 'bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-200'}`}>
          <p className="text-[11px] font-bold uppercase opacity-80">{asDate(iv.date).toLocaleDateString('en-US', { month: 'short' })}</p>
          <p className="text-[22px] leading-none font-black">{asDate(iv.date).getDate()}</p>
          <p className="text-[11px] font-bold opacity-80">{asDate(iv.date).toLocaleDateString('en-US', { weekday: 'short' })}</p>
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className={`${big ? 'text-[18px]' : 'text-[16px]'} font-black text-slate-900 dark:text-white`}>{iv.company}</h3>
            <span className={`h-6 px-2 rounded-full text-[11.5px] font-bold inline-flex items-center ${st.tone}`}>{st.label}</span>
            {upcoming && <span className="text-[12.5px] font-bold text-emerald-700 dark:text-emerald-300">{whenLabel(iv.date, today)}</span>}
            {actions && <span className="ml-auto flex items-center gap-1">{actions}</span>}
          </div>
          {(iv.job_title || iv.round) && <p className="text-[14px] text-slate-700 dark:text-slate-200">{[iv.job_title, iv.round].filter(Boolean).join(' · ')}</p>}
          <dl className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 text-[13.5px] text-slate-700 dark:text-slate-200">
            <div className="flex items-center gap-2"><Clock size={14} className="text-slate-400 shrink-0" /><span><b>{niceTime(iv.time)}</b> {TZ[iv.tz] || iv.tz}{iv.duration_mins ? ` · ${iv.duration_mins} min` : ''}</span></div>
            <div className="flex items-center gap-2"><M size={14} className="text-slate-400 shrink-0" /><span>{MODES[iv.mode] || iv.mode}</span></div>
            {iv.interviewer && <div className="flex items-center gap-2"><User size={14} className="text-slate-400 shrink-0" /><span>With {iv.interviewer}</span></div>}
            {iv.location && <div className="flex items-center gap-2"><Building2 size={14} className="text-slate-400 shrink-0" /><span className="break-words">{iv.location}</span></div>}
          </dl>
          {iv.notes && <p className="mt-2 rounded-lg bg-amber-50 dark:bg-amber-950/30 px-3 py-2 text-[13.5px] text-amber-950 dark:text-amber-100 flex gap-2 whitespace-pre-wrap"><StickyNote size={14} className="mt-0.5 shrink-0" />{iv.notes}</p>}
          {iv.mode === 'VIDEO' && iv.meeting_link && iv.status !== 'CANCELLED' && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <a href={iv.meeting_link} target="_blank" rel="noopener noreferrer"
                className="h-10 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[14px] font-bold inline-flex items-center gap-2">
                <Video size={16} /> View meeting link <ExternalLink size={14} />
              </a>
              {iv.meeting_id && <CopyLine icon={Hash} label="Meeting ID" value={iv.meeting_id} />}
              {iv.meeting_password && <CopyLine icon={KeyRound} label="Passcode" value={iv.meeting_password} />}
            </div>
          )}
        </div>
      </div>
    </article>
  );
}
