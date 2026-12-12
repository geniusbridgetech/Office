import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { X, Send, MessageSquare, Smartphone, Mail, History, Clock, Loader2, CheckCircle2, AlertTriangle, XCircle, Ban, ChevronDown, CalendarClock, RefreshCw } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { api } from '../Office/officeCommon';

/*
 * Users → Send message: to one person (row ⋮ menu), the rows ticked in the list, or everyone in a department tab.
 * Instant (GBT Connect chat + notification), SMS and Email; now or at a time. A scheduled message is kept and
 * sent by the server, so it goes out even when this app is closed (it also shows in My reminders until then).
 * The server checks who may send to whom (/getUserMessageSetup, /sendUserMessage, /getUserMessages, /cancelUserMessage).
 */
const CHANNELS = [
  { id: 'chat', label: 'Instant', hint: 'GBT Connect chat and a notification', Icon: MessageSquare },
  { id: 'sms', label: 'SMS', hint: 'Text message to their mobile', Icon: Smartphone },
  { id: 'email', label: 'Email', hint: 'To their email address', Icon: Mail },
];
const CH_LABEL = { chat: 'Instant', sms: 'SMS', email: 'Email' };
const CH_ICON = { chat: MessageSquare, sms: Smartphone, email: Mail };

const pad = (n) => String(n).padStart(2, '0');
const localInput = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
const fmt = (v) => {
  if (!v) return '';
  const d = new Date(String(v).replace(' ', 'T'));
  return Number.isNaN(d.getTime()) ? String(v) : d.toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
};
const STATUS = {
  scheduled: { label: 'Scheduled', Icon: Clock, tone: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-200 dark:border-amber-900' },
  sending: { label: 'Sending', Icon: Loader2, tone: 'bg-sky-50 text-sky-800 border-sky-200 dark:bg-sky-950/40 dark:text-sky-200 dark:border-sky-900' },
  sent: { label: 'Sent', Icon: CheckCircle2, tone: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900' },
  partial: { label: 'Partly sent', Icon: AlertTriangle, tone: 'bg-orange-50 text-orange-800 border-orange-200 dark:bg-orange-950/40 dark:text-orange-200 dark:border-orange-900' },
  failed: { label: 'Not sent', Icon: XCircle, tone: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-900' },
  cancelled: { label: 'Cancelled', Icon: Ban, tone: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-white/5 dark:text-slate-300 dark:border-white/10' },
};

/** people: [{ id, name, username }] · audience: words for who they are ("All 81 candidates") · startTab: 'NEW' | 'HISTORY' */
export default function SendMessageModal({ people = [], audience = '', startTab = 'NEW', onClose }) {
  const toast = useToast();
  const [tab, setTab] = useState(people.length ? startTab : 'HISTORY');
  const [setup, setSetup] = useState(null);
  const [channels, setChannels] = useState(['chat']);
  const [subject, setSubject] = useState('');
  const [text, setText] = useState('');
  const [later, setLater] = useState(false);
  const [at, setAt] = useState(() => localInput(new Date(Date.now() + 60 * 60000)));
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState(null);
  const [open, setOpen] = useState(null); // history row with details shown
  const [cancelling, setCancelling] = useState(null);
  const [showAll, setShowAll] = useState(false);

  const ids = useMemo(() => people.map((p) => Number(p.id)), [people]);
  useEffect(() => {
    if (!ids.length) return;
    api('getUserMessageSetup', { user_ids: ids }).then((r) => {
      if (r?.error === 'False') setSetup(r.data); else { toast.error(r?.message || 'Could not load the message options'); setSetup({ channels: {}, people: [] }); }
    }).catch(() => setSetup({ channels: {}, people: [] }));
  }, [ids]); // eslint-disable-line react-hooks/exhaustive-deps

  const loadHistory = useCallback(() => {
    api('getUserMessages', { limit: 100 }).then((r) => setHistory(r?.error === 'False' ? r.data || [] : [])).catch(() => setHistory([]));
  }, []);
  useEffect(() => { loadHistory(); }, [loadHistory]);
  // a scheduled one going out while this is open
  useEffect(() => {
    if (tab !== 'HISTORY' || !(history || []).some((h) => h.status === 'scheduled' || h.status === 'sending')) return undefined;
    const t = setInterval(loadHistory, 15000);
    return () => clearInterval(t);
  }, [tab, history, loadHistory]);
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const reach = useMemo(() => {
    const list = setup?.people || [];
    return {
      mobile: list.filter((p) => p.has_mobile).length,
      email: list.filter((p) => p.has_email).length,
      gbt: list.filter((p) => p.email_gbt).length,
    };
  }, [setup]);
  const ready = (c) => (c === 'sms' ? !!setup?.channels?.sms?.ready : !!setup);
  const toggle = (c) => { if (!ready(c)) return; setChannels((s) => (s.includes(c) ? s.filter((x) => x !== c) : [...s, c])); };
  const smsParts = Math.max(1, Math.ceil(text.length / 160));
  const n = people.length;
  const who = audience || (n === 1 ? (people[0].name || people[0].username) : `${n} people`);

  const send = async () => {
    if (!channels.length) { toast.warning('Pick how to send it: Instant, SMS or Email'); return; }
    if (!text.trim()) { toast.warning('Write the message'); return; }
    let secs = null;
    if (later) {
      const when = new Date(at);
      if (Number.isNaN(when.getTime())) { toast.warning('Pick the date and time'); return; }
      secs = Math.round((when.getTime() - Date.now()) / 1000);
      if (secs < 60) { toast.warning('Pick a time at least a minute from now, or use Send now'); return; }
    }
    setBusy(true);
    const r = await api('sendUserMessage', { user_ids: ids, channels, subject, text, audience: who, send_in_seconds: secs }).catch(() => null);
    setBusy(false);
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not send the message'); return; }
    if (later || r.data?.status === 'sent') toast.success(r.message); else if (r.data?.status === 'partial') toast.warning(r.message); else toast.error(r.message);
    if (!later && r.data?.status === 'failed') { loadHistory(); setOpen(r.data.id); setTab('HISTORY'); return; }
    setText(''); setSubject('');
    loadHistory();
    setTab('HISTORY');
    window.dispatchEvent(new Event('gbt-reminders')); // My reminders shows the scheduled one
  };

  const cancel = async (h) => {
    setCancelling(h.id);
    const r = await api('cancelUserMessage', { id: h.id }).catch(() => null);
    setCancelling(null);
    if (r?.error === 'False') { toast.success(r.message); window.dispatchEvent(new Event('gbt-reminders')); } else toast.error(r?.message || 'Could not cancel');
    loadHistory();
  };

  const scheduledCount = (history || []).filter((h) => h.status === 'scheduled').length;
  const label = 'text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400';
  const field = 'keep-size w-full rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c] text-[14px] text-slate-900 dark:text-white placeholder-slate-400 outline-none focus:border-brand-800 focus:ring-2 focus:ring-brand-800/20';

  return (
    <div className="pop fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-950/55 backdrop-blur-[2px]" onMouseDown={onClose}>
      <div className="pop-panel w-full max-w-[720px] max-h-[90vh] flex flex-col bg-white dark:bg-[#1e1c26] rounded-2xl shadow-2xl overflow-hidden"
        onMouseDown={(e) => e.stopPropagation()} role="dialog" aria-label="Send message">
        <div className="bg-brand-800 text-white px-5 pt-4 pb-4">
          <div className="flex items-start gap-3">
            <span className="w-11 h-11 rounded-xl bg-white/15 flex items-center justify-center shrink-0"><Send size={21} /></span>
            <div className="min-w-0 flex-1">
              <h2 className="text-[17px] font-black leading-tight truncate">Send message</h2>
              <p className="text-[13px] text-white/80 truncate">{n ? `To ${who}` : 'Messages you sent and scheduled'}</p>
            </div>
            <button type="button" onClick={onClose} className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer shrink-0" aria-label="Close"><X size={16} /></button>
          </div>
          <div className="mt-4 inline-flex p-1 rounded-xl bg-white/10" role="tablist">
            {[
              ...(n ? [{ id: 'NEW', label: 'New message', icon: Send }] : []),
              { id: 'HISTORY', label: `Sent and scheduled${scheduledCount ? ` · ${scheduledCount} waiting` : ''}`, icon: History },
            ].map((t) => (
              <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
                className={`flex items-center gap-1.5 h-8 px-3.5 rounded-lg text-[12.5px] font-bold whitespace-nowrap cursor-pointer ${tab === t.id ? 'bg-white text-brand-800' : 'text-white/85 hover:bg-white/10'}`}>
                <t.icon size={14} /> {t.label}
              </button>
            ))}
          </div>
        </div>

        {tab === 'NEW' && n > 0 && (
          <>
            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
              {/* To */}
              <div>
                <div className={`${label} mb-2`}>To · {n}</div>
                <div className="flex flex-wrap gap-1.5">
                  {(showAll ? people : people.slice(0, 8)).map((p) => (
                    <span key={p.id} className="inline-flex items-center h-7 px-2.5 rounded-full border border-brand-200 bg-brand-50 text-brand-800 dark:bg-white/5 dark:border-white/10 dark:text-white text-[12.5px] font-bold">{p.name || p.username}</span>
                  ))}
                  {n > 8 && (
                    <button type="button" onClick={() => setShowAll((v) => !v)} className="inline-flex items-center h-7 px-2.5 rounded-full text-[12.5px] font-bold text-brand-800 dark:text-brand-200 hover:bg-brand-50 dark:hover:bg-white/10 cursor-pointer">
                      {showAll ? 'Show fewer' : `+${n - 8} more`}
                    </button>
                  )}
                </div>
                {setup && (
                  <p className="mt-2 text-[12.5px] text-slate-500 dark:text-slate-400">
                    {reach.mobile} of {n} have a mobile number · {reach.email} have an email ({reach.gbt} reach a GBT inbox{reach.email - reach.gbt ? `, ${reach.email - reach.gbt} are outside addresses` : ''})
                  </p>
                )}
              </div>

              {/* How */}
              <div>
                <div className={`${label} mb-2`}>Send by</div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {CHANNELS.map((c) => {
                    const on = channels.includes(c.id);
                    const can = ready(c.id);
                    return (
                      <button key={c.id} type="button" onClick={() => toggle(c.id)} disabled={!can} aria-pressed={on} aria-label={`${c.label}: ${c.hint}`}
                        className={`text-left rounded-xl border px-3 py-2.5 flex items-start gap-2.5 cursor-pointer disabled:cursor-not-allowed ${on ? 'border-brand-800 bg-brand-800/[0.06] dark:bg-white/10 ring-1 ring-brand-800' : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-500'} ${!can ? 'opacity-60' : ''}`}>
                        <span className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${on ? 'bg-brand-800 text-white' : 'bg-slate-100 dark:bg-white/10 text-slate-600 dark:text-slate-300'}`}><c.Icon size={16} /></span>
                        <span className="min-w-0">
                          <span className="block text-[14px] font-black text-slate-900 dark:text-white">{c.label}</span>
                          <span className="block text-[12px] text-slate-500 dark:text-slate-400 leading-snug">{c.id === 'sms' && setup && !can ? 'Not set up yet' : c.hint}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
                {setup && !setup.channels?.sms?.ready && (
                  <p className="mt-2 text-[12.5px] text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 rounded-lg px-3 py-2">
                    SMS: {setup.channels?.sms?.why || 'not set up on the server.'}
                  </p>
                )}
                {channels.includes('email') && setup && !setup.channels?.email?.outside && reach.email > reach.gbt && (
                  <p className="mt-2 text-[12.5px] text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 rounded-lg px-3 py-2">
                    Outside email isn't set up on the server, so the {reach.email - reach.gbt} outside address{reach.email - reach.gbt === 1 ? '' : 'es'} won't get it.
                  </p>
                )}
              </div>

              {/* What */}
              <div className="space-y-2">
                <div className={label}>Message</div>
                <input type="text" value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={200} aria-label="Title"
                  placeholder="Title (the email subject and the notification heading; optional)" className={`${field} h-11 px-3`} />
                <textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} rows={5} aria-label="Message"
                  placeholder="Write your message…" className={`${field} px-3 py-2.5 resize-y min-h-[110px]`} />
                <p className="text-[12px] text-slate-500 dark:text-slate-400 text-right tabular-nums">
                  {text.length} / 2000{channels.includes('sms') ? ` · ${smsParts} SMS part${smsParts === 1 ? '' : 's'} per person` : ''}
                </p>
              </div>

              {/* When */}
              <div>
                <div className={`${label} mb-2`}>When</div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-white/10" role="radiogroup" aria-label="When">
                    {[{ v: false, t: 'Send now', I: Send }, { v: true, t: 'Schedule', I: CalendarClock }].map((o) => (
                      <button key={o.t} type="button" role="radio" aria-checked={later === o.v} onClick={() => setLater(o.v)}
                        className={`h-9 px-3.5 rounded-lg text-[13px] font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${later === o.v ? 'bg-white dark:bg-[#1e1c26] text-brand-800 dark:text-white shadow-sm' : 'text-slate-600 dark:text-slate-300'}`}>
                        <o.I size={14} /> {o.t}
                      </button>
                    ))}
                  </div>
                  {later && (
                    <input type="datetime-local" value={at} min={localInput(new Date(Date.now() + 2 * 60000))} onChange={(e) => setAt(e.target.value)} aria-label="Send at"
                      className={`${field} h-11 px-3 w-auto`} />
                  )}
                </div>
                {later && <p className="mt-2 text-[12.5px] text-slate-500 dark:text-slate-400">The server sends it at this time, even if this app is closed. It shows in My reminders until then, and you can cancel it under Sent and scheduled.</p>}
              </div>
            </div>

            <div className="px-5 py-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-2">
              <button type="button" onClick={onClose} className="h-10 px-4 rounded-xl text-[14px] font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer">Close</button>
              <button type="button" onClick={send} disabled={busy || !setup}
                className="h-10 px-5 rounded-xl bg-brand-800 text-white text-[14px] font-black inline-flex items-center gap-2 whitespace-nowrap cursor-pointer hover:bg-brand-900 disabled:opacity-60">
                {busy ? <Loader2 size={16} className="animate-spin" /> : later ? <CalendarClock size={16} /> : <Send size={16} />}
                {later ? 'Schedule' : 'Send now'}
              </button>
            </div>
          </>
        )}

        {tab === 'HISTORY' && (
          <div className="flex-1 overflow-y-auto px-5 py-4">
            <div className="flex items-center justify-between mb-3">
              <div className={label}>Sent and scheduled · {(history || []).length}</div>
              <button type="button" onClick={loadHistory} aria-label="Refresh" title="Refresh" className="w-8 h-8 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10 flex items-center justify-center cursor-pointer"><RefreshCw size={15} /></button>
            </div>
            {!history ? (
              <p className="py-10 flex items-center justify-center gap-2 text-[14px] text-slate-500"><Loader2 size={17} className="animate-spin text-brand-800" /> Loading…</p>
            ) : history.length === 0 ? (
              <p className="py-10 text-center text-[14px] text-slate-500">Nothing sent yet.</p>
            ) : (
              <ul className="space-y-2.5">
                {history.map((h) => {
                  const st = STATUS[h.status] || STATUS.sent;
                  const expanded = open === h.id;
                  return (
                    <li key={h.id} className="rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
                      <div className="px-3.5 py-3">
                        <div className="flex items-start gap-2.5">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className={`inline-flex items-center gap-1 h-6 px-2 rounded-full border text-[11.5px] font-black ${st.tone}`}><st.Icon size={12} className={h.status === 'sending' ? 'animate-spin' : ''} /> {st.label}</span>
                              {h.channels.map((c) => { const I = CH_ICON[c] || Send; return <span key={c} className="inline-flex items-center gap-1 h-6 px-2 rounded-full bg-slate-100 dark:bg-white/10 text-slate-600 dark:text-slate-300 text-[11.5px] font-bold"><I size={12} /> {CH_LABEL[c] || c}</span>; })}
                            </div>
                            <p className="mt-1.5 text-[14px] font-black text-slate-900 dark:text-white truncate">To {h.audience || `${h.recipient_count} people`}{h.subject ? ` · ${h.subject}` : ''}</p>
                            <p className="text-[13px] text-slate-600 dark:text-slate-300 line-clamp-2 whitespace-pre-wrap">{h.body}</p>
                            <p className="mt-1 text-[12px] text-slate-500 dark:text-slate-400">
                              {h.status === 'scheduled' ? `Goes out ${fmt(h.scheduled_at)}` : h.status === 'cancelled' ? `Was set for ${fmt(h.scheduled_at)}` : `Sent ${fmt(h.sent_at || h.date_created)}`}
                              {!h.mine && h.sender_name ? ` · by ${h.sender_name}` : ''}
                              {h.summary ? ` · ${h.summary}` : ''}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {h.status === 'scheduled' && (
                              <button type="button" onClick={() => cancel(h)} disabled={cancelling === h.id}
                                className="h-8 px-3 rounded-lg border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300 text-[12.5px] font-bold inline-flex items-center gap-1.5 whitespace-nowrap hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer disabled:opacity-60">
                                {cancelling === h.id ? <Loader2 size={13} className="animate-spin" /> : <Ban size={13} />} Cancel
                              </button>
                            )}
                            {(h.results || []).length > 0 && (
                              <button type="button" onClick={() => setOpen(expanded ? null : h.id)} aria-expanded={expanded}
                                className="h-8 px-2.5 rounded-lg text-slate-600 dark:text-slate-300 text-[12.5px] font-bold inline-flex items-center gap-1 whitespace-nowrap hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer">
                                Details <ChevronDown size={14} className={expanded ? 'rotate-180' : ''} />
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                      {expanded && (
                        <div className="border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-white/[0.03] px-3.5 py-2 max-h-[260px] overflow-y-auto">
                          <table className="w-full text-[12.5px]">
                            <thead><tr className="text-left text-slate-500"><th className="py-1 font-bold">Person</th>{h.channels.map((c) => <th key={c} className="py-1 font-bold">{CH_LABEL[c]}</th>)}</tr></thead>
                            <tbody>
                              {h.results.map((r) => (
                                <tr key={r.id} className="border-t border-slate-100 dark:border-slate-800 align-top">
                                  <td className="py-1.5 pr-2 font-bold text-slate-800 dark:text-slate-100">{r.name}</td>
                                  {h.channels.map((c) => {
                                    const x = r[c];
                                    return (
                                      <td key={c} className="py-1.5 pr-2">
                                        {!x ? '—' : x.ok
                                          ? <span className="text-emerald-700 dark:text-emerald-300 font-bold inline-flex items-center gap-1"><CheckCircle2 size={12} /> {x.note || 'Sent'}</span>
                                          : <span className="text-rose-700 dark:text-rose-300 font-bold inline-flex items-center gap-1"><XCircle size={12} /> {x.error || 'Not sent'}</span>}
                                      </td>
                                    );
                                  })}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
