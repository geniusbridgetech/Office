import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FileText, Sheet, Mail, Plus, Pencil, Loader2, ArrowRight, Star, Inbox } from 'lucide-react';
import { api, kindInfo } from '../Office/officeCommon';
import { listTime } from '../GBTConnect/chat/format';
import MyReminders from './MyReminders';

const greeting = () => {
  const h = new Date().getHours();
  return h < 5 ? 'Good evening' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
};

/** Home for a Personal space: create something, pick up recent files, see new mail. */
export default function PersonalHome() {
  const navigate = useNavigate();
  const [files, setFiles] = useState(null);
  const [mail, setMail] = useState(null);
  const [unread, setUnread] = useState(0);
  const [busy, setBusy] = useState('');
  const name = (localStorage.getItem('name') || localStorage.getItem('username') || '').split(' ')[0];

  useEffect(() => {
    api('listOfficeFiles', { filter: 'recent' }).then((r) => setFiles((r?.data || []).slice(0, 8)));
    api('getMailbox', { folder: 'inbox' }).then((r) => setMail((r?.data?.threads || []).slice(0, 5)));
    api('getMailCounts', {}).then((r) => setUnread(r?.data?.inbox || 0));
  }, []);

  const create = async (kind) => {
    setBusy(kind);
    const r = await api('createOfficeFile', { kind });
    setBusy('');
    if (r?.error === 'False') navigate(`${kindInfo(kind).path}/${r.data.id}`);
  };

  const tile = 'flex items-center gap-4 p-4 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-[#2563c9] hover:shadow-sm bg-white dark:bg-[#1f2226] text-left cursor-pointer disabled:opacity-60';
  return (
    <div className="max-w-5xl w-full mx-auto">
      <h1 className="text-[28px] sm:text-[32px] font-black text-slate-900 dark:text-white">{greeting()}{name ? `, ${name}` : ''}</h1>
      <p className="mt-1 text-[16px] text-slate-600 dark:text-slate-400">Your personal space for documents, spreadsheets and mail.</p>
      <div className="mt-5"><MyReminders /></div>

      <section className="mt-6 grid gap-3 sm:grid-cols-3" aria-label="Create">
        <button type="button" className={tile} disabled={!!busy} onClick={() => create('doc')}>
          <span className="w-11 h-11 rounded-lg bg-[#2563c9] text-white flex items-center justify-center shrink-0">{busy === 'doc' ? <Loader2 className="animate-spin" size={20} /> : <FileText size={22} />}</span>
          <span><span className="block font-black text-[16px]">New document</span><span className="block text-[13px] text-slate-500">Write, then save as Word or PDF</span></span>
        </button>
        <button type="button" className={tile} disabled={!!busy} onClick={() => create('sheet')}>
          <span className="w-11 h-11 rounded-lg bg-ok-600 text-white flex items-center justify-center shrink-0">{busy === 'sheet' ? <Loader2 className="animate-spin" size={20} /> : <Sheet size={22} />}</span>
          <span><span className="block font-black text-[16px]">New spreadsheet</span><span className="block text-[13px] text-slate-500">Formulas, sorting, Excel files</span></span>
        </button>
        <button type="button" className={tile} onClick={() => navigate('/Mail')}>
          <span className="w-11 h-11 rounded-lg bg-[#e11d48] text-white flex items-center justify-center shrink-0"><Pencil size={20} /></span>
          <span><span className="block font-black text-[16px]">Write an email</span><span className="block text-[13px] text-slate-500">{unread ? `${unread} unread in your inbox` : 'Your inbox is up to date'}</span></span>
        </button>
      </section>

      <div className="mt-8 grid gap-6 lg:grid-cols-[1fr_360px]">
        <section aria-labelledby="recent-files">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 mb-2">
            <h2 id="recent-files" className="flex-1 min-w-[120px] text-[18px] font-black whitespace-nowrap">Recent files</h2>
            <button type="button" onClick={() => navigate('/Docs')} className="text-[14px] font-bold text-[#2563c9] dark:text-sky-400 hover:underline cursor-pointer whitespace-nowrap">Docs</button>
            <button type="button" onClick={() => navigate('/Sheets')} className="text-[14px] font-bold text-[#2563c9] dark:text-sky-400 hover:underline cursor-pointer whitespace-nowrap">Sheets</button>
          </div>
          {files === null && <p className="py-8 flex items-center gap-2 text-slate-500"><Loader2 size={16} className="animate-spin" /> Loading…</p>}
          {files && !files.length && (
            <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center">
              <Plus size={28} className="mx-auto text-slate-400" />
              <p className="mt-2 font-bold">Nothing here yet</p>
              <p className="text-[14px] text-slate-500">Create a document or spreadsheet above, or open a Word / Excel file from Docs or Sheets.</p>
            </div>
          )}
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {(files || []).map((f) => {
              const K = kindInfo(f.kind);
              return (
                <li key={f.id}>
                  <button type="button" onClick={() => navigate(`${K.path}/${f.id}`)} className="w-full flex items-center gap-3 px-2 py-2.5 rounded-lg hover:bg-slate-50 dark:hover:bg-white/[0.04] text-left cursor-pointer">
                    <K.icon size={20} className={`${K.color} shrink-0`} />
                    <span className="flex-1 min-w-0 truncate font-bold text-[15px]">{f.title}</span>
                    {f.is_starred && <Star size={14} className="fill-amber-400 text-amber-400 shrink-0" aria-label="starred" />}
                    <span className="text-[13px] text-slate-500 shrink-0">{listTime(f.date_updated)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>

        <section aria-labelledby="new-mail">
          <div className="flex items-center mb-2">
            <h2 id="new-mail" className="flex-1 text-[18px] font-black">Inbox</h2>
            <button type="button" onClick={() => navigate('/Mail')} className="text-[14px] font-bold text-[#2563c9] dark:text-sky-400 hover:underline cursor-pointer inline-flex items-center gap-1">Open Mail <ArrowRight size={14} /></button>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
            {mail === null && <p className="p-4 flex items-center gap-2 text-slate-500"><Loader2 size={16} className="animate-spin" /> Loading…</p>}
            {mail && !mail.length && <p className="p-6 text-center text-[14px] text-slate-500"><Inbox size={22} className="mx-auto mb-1 text-slate-400" />No mail yet. Your address is <b>{(localStorage.getItem('username') || '').toLowerCase()}@geniusbridgetech.com</b></p>}
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {(mail || []).map((t) => (
                <li key={t.thread_key}>
                  <button type="button" onClick={() => navigate(`/Mail/inbox/${t.thread_key}`)} className="w-full px-4 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-white/[0.04] cursor-pointer">
                    <span className="flex items-baseline gap-2">
                      <span className={`flex-1 min-w-0 truncate text-[14px] ${t.unread ? 'font-black' : ''}`}>{t.people.join(', ') || '(no sender)'}</span>
                      <span className="text-[12px] text-slate-500 shrink-0">{listTime(t.date)}</span>
                    </span>
                    <span className={`block truncate text-[14px] ${t.unread ? 'font-bold text-slate-900 dark:text-white' : 'text-slate-600 dark:text-slate-400'}`}>{t.subject || '(no subject)'}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
          <p className="mt-2 text-[12px] text-slate-500 flex items-center gap-1"><Mail size={12} /> Mail between GBT Office accounts works now; outside addresses once your admin sets up email.</p>
        </section>
      </div>
    </div>
  );
}
