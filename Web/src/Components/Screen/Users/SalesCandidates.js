import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Users as UsersIcon, Search, RefreshCw, Loader2, GraduationCap, ExternalLink } from 'lucide-react';
import { api } from '../Office/officeCommon';

/**
 * Users for the Sales team: only the candidates, each with their name and LinkedIn link (from their sale).
 * Nothing can be added, edited or opened from here; the server sends nothing else.
 */
export default function SalesCandidates() {
  const [list, setList] = useState(null);
  const [q, setQ] = useState('');
  const load = useCallback(async () => {
    setList(null);
    const r = await api('getUsers', { type: 5 });
    setList(r?.error === 'False' ? (r.data || []).filter((u) => Number(u.type) === 5) : []);
  }, []);
  useEffect(() => { load(); }, [load]);
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (list || []).filter((u) => !t || String(u.name || '').toLowerCase().includes(t));
  }, [list, q]);

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 flex flex-wrap items-center gap-3">
        <span className="w-9 h-9 rounded-lg bg-[#3c267e] text-white flex items-center justify-center"><UsersIcon size={18} /></span>
        <h1 className="text-[20px] font-black text-slate-900 dark:text-white">Users</h1>
        <span className="h-6 min-w-[24px] px-2 rounded-full bg-slate-100 dark:bg-slate-800 text-[12px] font-bold flex items-center justify-center">{list ? list.length : '…'}</span>
        <label className="relative flex-1 min-w-[200px]">
          <span className="sr-only">Search candidates by name</span>
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search candidates by name…"
            className="w-full h-10 pl-9 pr-3 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c] text-[14px] text-slate-900 dark:text-white outline-none focus:border-[#2563c9] focus:ring-2 focus:ring-[#2563c9]/25" />
        </label>
        <button type="button" onClick={load} aria-label="Refresh" title="Refresh" className="w-10 h-10 rounded-lg border border-slate-300 dark:border-slate-600 text-slate-600 dark:text-slate-300 flex items-center justify-center hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer"><RefreshCw size={16} /></button>
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-4 h-11 flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 text-[14px] font-black text-slate-800 dark:text-slate-100">
          <GraduationCap size={17} className="text-amber-600" /> Candidates
        </div>
        {!list ? (
          <div className="py-10 flex justify-center text-slate-500"><Loader2 className="animate-spin" /></div>
        ) : !shown.length ? (
          <p className="py-10 text-center text-[14px] text-slate-500">{list.length ? 'No candidate with that name' : 'No candidates yet'}</p>
        ) : (
          <table className="w-full text-[14px]">
            <thead>
              <tr className="text-left text-[12px] uppercase tracking-wide text-slate-500 border-b border-slate-100 dark:border-slate-800">
                <th scope="col" className="px-4 py-2 font-bold">Candidate</th>
                <th scope="col" className="px-4 py-2 font-bold">LinkedIn</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((u) => (
                <tr key={u.id} className="border-b last:border-0 border-slate-100 dark:border-slate-800">
                  <td className="px-4 py-3">
                    <span className="flex items-center gap-3">
                      <span className="w-9 h-9 rounded-lg bg-[#3c267e] text-white font-black flex items-center justify-center shrink-0">{String(u.name || '?').charAt(0).toUpperCase()}</span>
                      <span className="font-bold text-slate-900 dark:text-white">{u.name}</span>
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    {u.linkedin_url ? (
                      <a href={u.linkedin_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 font-bold text-[#0a66c2] hover:underline break-all">
                        <ExternalLink size={14} className="shrink-0" /> {u.linkedin_url.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '')}
                      </a>
                    ) : <span className="text-slate-400">Not added</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
