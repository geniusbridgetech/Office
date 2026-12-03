import React from 'react';
import { apiBase } from '../Office/officeCommon';
import appConfig from '../../config/appConfig';

/** Shared bits of the Hiring screens: steps, labels, colours, form styles and the CV upload / open calls. */
const headers = () => ({ token: localStorage.getItem('token') || '', id: localStorage.getItem('id') || '', username: localStorage.getItem('username') || '', EntryKey: appConfig.ENTRYKEY });
export const CV_ACCEPT = '.pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document';

/** Send a job card as a form (fields first, the CV last). endpoint: createHiringCard | updateHiringCard */
export async function sendCard(endpoint, fields, file) {
  if (file && file.size > 10 * 1024 * 1024) return { error: 'True', message: 'The CV is larger than 10 MB' };
  const form = new FormData();
  Object.entries(fields).forEach(([k, v]) => { if (v !== undefined && v !== null) form.append(k, String(v)); });
  if (file) form.append('cv', file, file.name);
  try {
    const r = await fetch(`${apiBase()}/${endpoint}`, { method: 'POST', headers: headers(), body: form });
    return await r.json();
  } catch { return { error: 'True', message: 'Could not reach the server' }; }
}
/** The card's CV as a Blob, or null. */
export async function fetchCardCv(id) {
  try {
    const r = await fetch(`${apiBase()}/hiringCvFile`, { method: 'POST', headers: { ...headers(), 'Content-Type': 'application/json' }, body: JSON.stringify({ data: { id } }) });
    return r.ok ? await r.blob() : null;
  } catch { return null; }
}

export const STATUS = {
  NEW: { label: 'New', tone: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200' },
  INTERVIEW: { label: 'Interview', tone: 'bg-sky-100 text-sky-800 dark:bg-sky-950/50 dark:text-sky-200' },
  WAITING: { label: 'Waiting approval', tone: 'bg-amber-100 text-amber-900 dark:bg-amber-950/50 dark:text-amber-200' },
  APPROVED: { label: 'Approved', tone: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200' },
  HIRING: { label: 'Approved', tone: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200' },
  HIRED: { label: 'Hired', tone: 'bg-[#3c267e] text-white' },
  REJECTED: { label: 'Rejected', tone: 'bg-rose-100 text-rose-800 dark:bg-rose-950/50 dark:text-rose-200' },
  CLOSED: { label: 'Not selected', tone: 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400' },
};
export const COLUMNS = [
  { id: 'new', label: 'New', statuses: ['NEW'] },
  { id: 'interview', label: 'Interview', statuses: ['INTERVIEW'] },
  { id: 'waiting', label: 'Waiting approval', statuses: ['WAITING'] },
  { id: 'approved', label: 'Approved · make login', statuses: ['APPROVED', 'HIRING'] },
  { id: 'hired', label: 'Hired', statuses: ['HIRED'] },
  { id: 'closed', label: 'Rejected / not selected', statuses: ['REJECTED', 'CLOSED'] },
];
export const JOB_LIST = [
  { id: 'SALES', label: 'Sales', hint: 'Sales team login' },
  { id: 'RECRUITER', label: 'Recruiter', hint: 'Recruiter login' },
  { id: 'MANAGER', label: 'Manager', hint: 'Needs an Admin to approve' },
  { id: 'HR', label: 'HR', hint: 'Needs an Admin to approve' },
];
export const jobLabel = (id) => JOB_LIST.find((j) => j.id === id)?.label || id || '—';
export const MODES = { IN_PERSON: 'In person', PHONE: 'Phone call', VIDEO: 'Video call' };
export const RESULTS = { STRONG_YES: 'Strong yes', YES: 'Yes', MAYBE: 'Maybe', NO: 'No' };
export const SCORES = [
  ['communication', 'Communication'], ['experience', 'Experience & skills'], ['attitude', 'Attitude'], ['english', 'English'], ['fit', 'Fit for the job'],
];
export const IV_STATUS = {
  SCHEDULED: { label: 'Scheduled', tone: 'bg-sky-100 text-sky-800 dark:bg-sky-950/50 dark:text-sky-200' },
  DONE: { label: 'Done', tone: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200' },
  NO_SHOW: { label: 'Did not come', tone: 'bg-rose-100 text-rose-800 dark:bg-rose-950/50 dark:text-rose-200' },
  CANCELLED: { label: 'Cancelled', tone: 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400' },
};

/** The server keeps times as typed, in the office's time; show them the same way. */
export const parseWhen = (v) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(String(v || ''));
  if (m) return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  const d = new Date(v);
  return isNaN(d) ? null : d;
};
export const fmtWhen = (v) => {
  const d = parseWhen(v);
  return d ? d.toLocaleString('en-US', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '';
};
export const fmtDate = (v) => { const d = parseWhen(`${String(v || '').slice(0, 10)}T00:00`); return d ? d.toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' }) : ''; };
export const relDay = (v) => {
  const d = parseWhen(v);
  if (!d) return '';
  const a = new Date(); a.setHours(0, 0, 0, 0);
  const b = new Date(d); b.setHours(0, 0, 0, 0);
  const n = Math.round((b - a) / 86400000);
  return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n === -1 ? 'Yesterday' : n < 0 ? `${-n} days ago` : `In ${n} days`;
};
/** A "YYYY-MM-DDTHH:MM" value for <input type="datetime-local">, in local time. */
export const localInput = (d) => {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};

export const field = 'w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c] text-[14px] text-slate-900 dark:text-white outline-none focus:border-[#2563c9] focus:ring-2 focus:ring-[#2563c9]/25';
export const area = 'w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c] text-[14px] text-slate-900 dark:text-white outline-none focus:border-[#2563c9] focus:ring-2 focus:ring-[#2563c9]/25';
export const label = 'block text-[12px] font-bold text-slate-600 dark:text-slate-300 mb-1';

export function Pill({ status, map = STATUS, className = '' }) {
  const s = map[status] || { label: status, tone: 'bg-slate-100 text-slate-700' };
  return <span className={`inline-flex items-center h-6 px-2 rounded-full text-[11.5px] font-bold whitespace-nowrap ${s.tone} ${className}`}>{s.label}</span>;
}
