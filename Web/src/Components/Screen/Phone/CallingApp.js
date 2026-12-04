import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Home, Grid3x3, UserRound, Moon, Sun, KeyRound, Mail, Smartphone, PhoneCall, PhoneIncoming, PhoneOutgoing, PhoneMissed, Delete, LogOut, Loader2, AlertTriangle, CheckCircle2, RefreshCw, ChevronLeft, Disc, Play, Sparkles, FileText } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import Backend from '../../Backend/Backend';
import { voice, voiceBlob } from '../../Voice/voiceApi';
import { usePhone } from '../../Voice/VoiceProvider';
import { pretty, duration, when, callStatus } from '../../Voice/phone';
import { getCurrentUser } from '../../Utils/roles';
import { forgetPhonePush } from '../../Utils/PhonePush';
import { tellServerSignOut } from '../../Backend/Backend';
import { requestNotificationPermission } from '../../Utils/NotificationService/NotificationService';

/**
 * The phone app for Calling users (user type 6): two tabs and nothing else.
 *   Home    missed calls on their number (count and list, newest first, with call back) and the recent calls
 *   Dialer  a keypad that calls out from their number (long press 0 for +, numbers formatted as typed)
 *   Profile who I am, my number, password, light / dark, sign out
 * Tapping a call opens its details: every call with that number, and the recordings to play.
 * Their number is the one an Admin gave them (Users → Calling). The Cloud Voice server only lets them call from it
 * and only shows its calls; calls to it ring here (Voice/VoiceProvider). The call itself shows in the call box
 * (Voice/VoiceBar), the same one the Phone screen uses.
 */
const KEYS = [
  ['1', ''], ['2', 'ABC'], ['3', 'DEF'],
  ['4', 'GHI'], ['5', 'JKL'], ['6', 'MNO'],
  ['7', 'PQRS'], ['8', 'TUV'], ['9', 'WXYZ'],
  ['*', ''], ['0', '+'], ['#', ''],
];

/** Sign out like the menu does: keep this device's settings, forget the rest. */
const signOut = (setIsLoggedIn) => {
  const keep = ['accountsList', 'recentAccounts', 'themeType', 'fontSize', 'sidebarClosedSections', 'sidebarWidth', 'railMode', 'helpTourSeen', 'attendanceHelpSeen'];
  Object.keys(localStorage).filter((k) => k.startsWith('prefs:')).forEach((k) => keep.push(k));
  const saved = {};
  keep.forEach((k) => { saved[k] = localStorage.getItem(k); });
  forgetPhonePush();
  tellServerSignOut();
  localStorage.clear();
  Object.entries(saved).forEach(([k, v]) => { if (v !== null) localStorage.setItem(k, v); });
  localStorage.setItem('IsLoggedIn', '0');
  if (setIsLoggedIn) setIsLoggedIn(false);
  window.dispatchEvent(new Event('auth_state_changed'));
  window.dispatchEvent(new Event('storage'));
  window.location.hash = '#/';
};

/** One call in a list: who, when, how long, and Call back. */
function CallRow({ c, onCall, busy, onOpen }) {
  const incoming = c.direction === 'in';
  const missed = c.status === 'missed';
  const Icon = missed ? PhoneMissed : incoming ? PhoneIncoming : PhoneOutgoing;
  const other = incoming ? c.from_number : c.to_number;
  const st = callStatus(c.status);
  return (
    <li className="flex items-center gap-3 px-4 py-3">
      <span className={`w-9 h-9 shrink-0 rounded-full flex items-center justify-center ${missed ? 'bg-red-50 text-red-600 dark:bg-red-950/50 dark:text-red-400' : incoming ? 'bg-sky-50 text-sky-600 dark:bg-sky-950/50 dark:text-sky-400' : 'bg-brand-50 text-brand-700 dark:bg-brand-950/50 dark:text-brand-300'}`}>
        <Icon size={17} aria-label={missed ? 'Missed' : incoming ? 'Incoming' : 'Outgoing'} />
      </span>
      <button type="button" onClick={() => onOpen?.(other, c.to_name)} disabled={!other || !onOpen} aria-label={`Calls with ${pretty(other) || 'unknown caller'}`}
        className="flex-1 min-w-0 text-left cursor-pointer disabled:cursor-default">
        <span className={`flex items-center gap-1.5 text-[15px] font-bold tabular-nums truncate ${missed ? 'text-red-700 dark:text-red-400' : 'text-slate-900 dark:text-white'}`}>{pretty(other) || 'Unknown caller'}{c.recording_url && <Disc size={13} className="shrink-0 text-red-500" aria-label="Recorded" />}</span>
        <span className="block text-[12px] text-slate-500 dark:text-slate-400 truncate">
          {c.to_name ? `${c.to_name} · ` : ''}{when(c.date_created)}{c.duration_sec > 0 ? ` · ${duration(c.duration_sec)}` : ''}
          {!missed && <> · <span className={st.tone === 'red' ? 'text-red-600 dark:text-red-400' : st.tone === 'amber' ? 'text-amber-700 dark:text-amber-400' : ''}>{st.label}</span></>}
        </span>
      </button>
      {other && (
        <button type="button" onClick={() => onCall(other)} disabled={busy} aria-label={`Call ${pretty(other)}`}
          className="w-10 h-10 shrink-0 rounded-full flex items-center justify-center bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400">
          <PhoneCall size={17} aria-hidden="true" />
        </button>
      )}
    </li>
  );
}

/** One recording: loads the file when asked (it is never fetched for calls nobody plays). */
function Recording({ id }) {
  const [url, setUrl] = useState('');
  const [state, setState] = useState('idle'); // idle | loading | error
  const [err, setErr] = useState('');
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  const load = async () => {
    setState('loading');
    const b = await voiceBlob('getCallRecording', { id });
    if (!(b instanceof Blob)) { setErr(b?.error || 'Could not open the recording'); setState('error'); return; }
    setUrl(URL.createObjectURL(b)); setState('idle');
  };
  if (url) return <audio src={url} controls autoPlay className="w-full h-10 mt-2" aria-label="Call recording" />;
  return (
    <span className="block mt-2">
      <button type="button" onClick={load} disabled={state === 'loading'}
        className="inline-flex items-center gap-1.5 h-9 px-3 rounded-full bg-brand-50 dark:bg-brand-950/50 text-brand-800 dark:text-brand-200 text-[13px] font-bold cursor-pointer disabled:opacity-60">
        {state === 'loading' ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : <Play size={14} aria-hidden="true" />} Play recording
      </button>
      {state === 'error' && <span className="ml-2 text-[12px] text-red-600 dark:text-red-400">{err}</span>}
    </span>
  );
}

/** The AI summary of a recorded call: shown when ready, "Writing summary…" while it is made, Make / Try again otherwise. */
function CallSummary({ call }) {
  const [s, setS] = useState({ status: call.summary_status, summary: call.summary, ready: call.summary_ready, error: '' });
  const [transcript, setTranscript] = useState(null);
  const [showText, setShowText] = useState(false);
  const [busy, setBusy] = useState(false);
  const fetchIt = useCallback(async () => {
    const r = await voice('getCallSummary', { id: call.id });
    if (r?.error === 'False') { setS({ status: r.data.status, summary: r.data.summary, ready: r.data.ready, error: r.data.error || '' }); setTranscript(r.data.transcript); }
    return r;
  }, [call.id]);
  // While it is being written, look again every few seconds
  useEffect(() => {
    if (s.status !== 'working') return undefined;
    const t = setInterval(fetchIt, 5000);
    return () => clearInterval(t);
  }, [s.status, fetchIt]);
  const start = async () => {
    setBusy(true);
    const r = await voice('summarizeCall', { id: call.id });
    setBusy(false);
    if (r?.error === 'False') setS((x) => ({ ...x, status: 'working', error: '' }));
    else setS((x) => ({ ...x, status: 'failed', error: r?.message || 'Could not start the summary' }));
  };
  const toggleText = async () => {
    if (!showText && transcript === null) { setBusy(true); await fetchIt(); setBusy(false); }
    setShowText((v) => !v);
  };

  if (s.status === 'done') {
    return (
      <div className="mt-2 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-3">
        <p className="flex items-center gap-1.5 text-[12px] font-black uppercase tracking-wide text-brand-700 dark:text-brand-300"><Sparkles size={13} aria-hidden="true" /> Call summary</p>
        <p className="mt-1.5 text-[14px] leading-relaxed text-slate-800 dark:text-slate-100 whitespace-pre-line">{s.summary}</p>
        <button type="button" onClick={toggleText} disabled={busy} aria-expanded={showText}
          className="mt-2 inline-flex items-center gap-1 text-[13px] font-bold text-brand-700 dark:text-brand-300 cursor-pointer disabled:opacity-60">
          {busy ? <Loader2 size={13} className="animate-spin" aria-hidden="true" /> : <FileText size={13} aria-hidden="true" />} {showText ? 'Hide what was said' : 'Show what was said'}
        </button>
        {showText && <p className="mt-2 max-h-60 overflow-y-auto text-[13px] leading-relaxed text-slate-600 dark:text-slate-300 whitespace-pre-line">{transcript || 'No words were picked up in this recording.'}</p>}
        <p className="mt-2 text-[11px] text-slate-400">Written by AI from the recording. It can get things wrong.</p>
      </div>
    );
  }
  if (s.status === 'working') {
    return <p className="mt-2 flex items-center gap-2 text-[13px] font-semibold text-slate-500 dark:text-slate-400" role="status"><Loader2 size={14} className="animate-spin" aria-hidden="true" /> Writing the call summary…</p>;
  }
  if (!s.ready) return null; // summaries are not set up on the server
  return (
    <span className="flex flex-wrap items-center gap-2 mt-2">
      <button type="button" onClick={start} disabled={busy}
        className="inline-flex items-center gap-1.5 h-9 px-3 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 text-[13px] font-bold cursor-pointer disabled:opacity-60">
        {busy ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : <Sparkles size={14} aria-hidden="true" />} {s.status === 'failed' ? 'Try the summary again' : 'Make call summary'}
      </button>
      {s.status === 'failed' && s.error && <span className="text-[12px] text-red-600 dark:text-red-400">{s.error}</span>}
    </span>
  );
}

/** Every call with one number (newest first), their recordings and summaries, with Call. */
function CallDetails({ number, name, onBack, onCall, busy }) {
  const [calls, setCalls] = useState(null);
  const [error, setError] = useState('');
  const digits = String(number || '').replace(/\D/g, '').slice(-10);
  const load = useCallback(async () => {
    const r = await voice('getCalls', { q: digits, page: 1 });
    if (r?.error === 'False') { setCalls(r.data.calls.filter((c) => String(c.direction === 'in' ? c.from_number : c.to_number).replace(/\D/g, '').endsWith(digits))); setError(''); }
    else setError(r?.message || 'Could not load the calls');
  }, [digits]);
  useEffect(() => { load(); }, [load]);
  const recorded = (calls || []).filter((c) => c.recording_url).length;
  return (
    <div className="p-4 space-y-4">
      <button type="button" onClick={onBack} className="inline-flex items-center gap-1 -ml-1 h-9 pr-3 rounded-full text-[14px] font-bold text-brand-700 dark:text-brand-300 cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800">
        <ChevronLeft size={18} aria-hidden="true" /> Back
      </button>
      <section className="flex flex-col items-center text-center">
        <span className="w-16 h-16 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center" aria-hidden="true"><UserRound size={30} className="text-slate-500" /></span>
        <h2 className="mt-2 text-[22px] font-black tabular-nums text-slate-900 dark:text-white">{pretty(number)}</h2>
        {name && <p className="text-[14px] text-slate-500 dark:text-slate-400">{name}</p>}
        <p className="mt-1 text-[13px] text-slate-500 dark:text-slate-400">{calls ? `${calls.length} ${calls.length === 1 ? 'call' : 'calls'}${recorded ? ` · ${recorded} recorded` : ''}` : ' '}</p>
        <button type="button" onClick={() => onCall(number)} disabled={busy}
          className="mt-3 h-11 px-6 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-40">
          <PhoneCall size={18} aria-hidden="true" /> Call
        </button>
      </section>
      <section aria-label="Call history" className="rounded-2xl border border-slate-200 dark:border-slate-700 overflow-hidden">
        <h3 className="px-4 pt-3 pb-1 text-[13px] font-black uppercase tracking-wide text-slate-500 dark:text-slate-400">History</h3>
        {error && <p className="px-4 pb-4 text-[14px] text-red-600 dark:text-red-400">{error}</p>}
        {!calls && !error && <div className="py-8 flex justify-center text-slate-400"><Loader2 className="animate-spin" aria-label="Loading" /></div>}
        {calls && (calls.length ? (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {calls.map((c) => {
              const incoming = c.direction === 'in';
              const missed = c.status === 'missed';
              const Icon = missed ? PhoneMissed : incoming ? PhoneIncoming : PhoneOutgoing;
              const st = callStatus(c.status);
              return (
                <li key={c.id} className="px-4 py-3">
                  <span className="flex items-center gap-3">
                    <Icon size={17} className={missed ? 'text-red-600' : incoming ? 'text-sky-600' : 'text-brand-700 dark:text-brand-300'} aria-hidden="true" />
                    <span className="flex-1 min-w-0">
                      <span className={`block text-[14px] font-bold ${missed ? 'text-red-700 dark:text-red-400' : 'text-slate-900 dark:text-white'}`}>{missed ? 'Missed call' : incoming ? 'Incoming call' : 'Outgoing call'}</span>
                      <span className="block text-[12px] text-slate-500 dark:text-slate-400">{when(c.date_created)}{c.duration_sec > 0 ? ` · ${duration(c.duration_sec)}` : ''}{!missed ? ` · ${st.label}` : ''}</span>
                    </span>
                  </span>
                  {c.recording_url && <Recording id={c.id} />}
                  {c.recording_url && <CallSummary call={c} />}
                </li>
              );
            })}
          </ul>
        ) : <p className="px-4 pb-4 pt-1 text-[14px] text-slate-500 dark:text-slate-400">No calls with this number yet.</p>)}
      </section>
    </div>
  );
}

function HomeTab({ data, missed, error, onRetry, onCall, busy, onOpen }) {
  if (error && !data) {
    return (
      <div className="px-6 py-16 text-center">
        <AlertTriangle className="mx-auto text-amber-500" size={28} aria-hidden="true" />
        <p className="mt-3 text-[15px] font-bold text-slate-800 dark:text-slate-100">{error}</p>
        <button type="button" onClick={onRetry} className="mt-3 text-brand-700 dark:text-brand-300 font-bold hover:underline cursor-pointer">Try again</button>
      </div>
    );
  }
  if (!data) return <div className="py-16 flex justify-center text-slate-400"><Loader2 className="animate-spin" aria-label="Loading" /></div>;
  const count = data.missed_count || 0;
  return (
    <div className="p-4 space-y-4">
      <section aria-label="Missed calls" className={`rounded-2xl p-4 flex items-center gap-4 ${count ? 'bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900' : 'bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700'}`}>
        <span className={`w-12 h-12 rounded-full flex items-center justify-center ${count ? 'bg-red-600 text-white' : 'bg-slate-200 dark:bg-slate-700 text-slate-500 dark:text-slate-300'}`}>
          <PhoneMissed size={22} aria-hidden="true" />
        </span>
        <span>
          <span className={`block text-[32px] leading-none font-black tabular-nums ${count ? 'text-red-700 dark:text-red-400' : 'text-slate-700 dark:text-slate-200'}`}>{count}</span>
          <span className="block mt-1 text-[13px] font-bold text-slate-600 dark:text-slate-300">{count === 1 ? 'Missed call' : 'Missed calls'}</span>
        </span>
      </section>

      {missed.length > 0 && (
        <section aria-labelledby="missed-h" className="rounded-2xl border border-slate-200 dark:border-slate-700 overflow-hidden">
          <h2 id="missed-h" className="px-4 pt-3 pb-1 text-[13px] font-black uppercase tracking-wide text-red-700 dark:text-red-400">Missed</h2>
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {missed.map((c) => <CallRow key={c.id} c={c} onCall={onCall} busy={busy} onOpen={onOpen} />)}
          </ul>
        </section>
      )}

      <section aria-labelledby="recent-h" className="rounded-2xl border border-slate-200 dark:border-slate-700 overflow-hidden">
        <h2 id="recent-h" className="px-4 pt-3 pb-1 text-[13px] font-black uppercase tracking-wide text-slate-500 dark:text-slate-400">Recent calls</h2>
        {data.calls.length ? (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {data.calls.map((c) => <CallRow key={c.id} c={c} onCall={onCall} busy={busy} onOpen={onOpen} />)}
          </ul>
        ) : <p className="px-4 pb-4 pt-1 text-[14px] text-slate-500 dark:text-slate-400">No calls yet. Calls you make and get will show here.</p>}
      </section>
    </div>
  );
}

/** What was typed ("12145550199", "+1214…", "*72") shown the way a phone shows it, growing as digits come in. */
export const formatTyped = (raw) => {
  const s = String(raw || '');
  if (/[*#]/.test(s)) return s;                       // service codes stay as typed
  const plus = s.startsWith('+');
  const d = s.replace(/\D/g, '');
  const us = (x) => {                                   // (214) 555-0199, built up digit by digit
    if (x.length <= 3) return x;
    if (x.length <= 6) return `(${x.slice(0, 3)}) ${x.slice(3)}`;
    return `(${x.slice(0, 3)}) ${x.slice(3, 6)}-${x.slice(6, 10)}${x.slice(10)}`;
  };
  if (plus && d.startsWith('1')) return `+1 ${us(d.slice(1))}`.trim();
  if (plus) return `+${d}`;
  if (d.length === 11 && d.startsWith('1')) return `1 ${us(d.slice(1))}`;
  return d.length <= 10 ? us(d) : d;
};

/** Pulls a phone number out of any text (a pasted message, "Call me at (214) 555-0199"). */
const catchNumber = (text) => {
  const m = String(text || '').match(/\+?\d[\d\s().-]{6,}\d/);
  if (!m) return '';
  const plus = m[0].trim().startsWith('+');
  return `${plus ? '+' : ''}${m[0].replace(/\D/g, '')}`.slice(0, 16);
};

function DialerTab({ number, setNumber, onCall, busy, myNumber, recent }) {
  const toast = useToast();
  const touch = typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches;
  const press = (k) => setNumber((n) => {
    if (k === '+' && n.includes('+')) return n;        // only one +, at the start
    if (k === '+') return `+${n}`.slice(0, 16);
    return (n + k).slice(0, 16);
  });
  const back = () => setNumber((n) => n.slice(0, -1));

  // Long press: 0 → "+"; the number box → paste a number from the clipboard
  const timer = useRef(null);
  const fired = useRef(false);
  const holdStart = (onLong) => { fired.current = false; clearTimeout(timer.current); timer.current = setTimeout(() => { fired.current = true; try { navigator.vibrate?.(15); } catch { /* no buzz */ } onLong(); }, 450); };
  const holdEnd = () => clearTimeout(timer.current);
  const paste = async () => {
    try {
      const n = catchNumber(await navigator.clipboard.readText());
      if (n) setNumber(n); else toast.info('No phone number was copied');
    } catch { toast.info('Paste is not allowed here. Type the number on the pad.'); }
  };

  // Typing or pasting on a computer works too
  useEffect(() => {
    const onKey = (e) => {
      if (e.target instanceof HTMLElement && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
      if (/^[0-9*#+]$/.test(e.key)) { press(e.key); e.preventDefault(); }
      else if (e.key === 'Backspace') { back(); e.preventDefault(); }
      else if (e.key === 'Enter' && number) { onCall(number); e.preventDefault(); }
    };
    const onPaste = (e) => {
      if (e.target instanceof HTMLElement && ['TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
      const n = catchNumber(e.clipboardData?.getData('text'));
      if (n) { setNumber(n); e.preventDefault(); }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('paste', onPaste);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('paste', onPaste); };
  });

  // Numbers from my recent calls that match what is typed (3 digits or more)
  const typedDigits = number.replace(/\D/g, '');
  const matches = [];
  if (typedDigits.length >= 3) {
    const seen = new Set();
    for (const c of recent || []) {
      const other = c.direction === 'in' ? c.from_number : c.to_number;
      const od = String(other || '').replace(/\D/g, '');
      if (!od || seen.has(od) || od === typedDigits || od === `1${typedDigits}`) continue;
      if (od.includes(typedDigits)) { seen.add(od); matches.push({ number: other, name: c.to_name || '', when: c.date_created }); }
      if (matches.length >= 3) break;
    }
  }

  return (
    <div className="flex-1 flex flex-col items-center justify-center px-6 py-4">
      <form className="w-full max-w-[320px]" onSubmit={(e) => { e.preventDefault(); if (number) onCall(number); }}>
        <label htmlFor="dial-number" className="sr-only">Number to call</label>
        <div className="flex items-center gap-1 border-b-2 border-slate-200 dark:border-slate-700 focus-within:border-brand-600">
          {/* The number pad below is the keyboard: on phones the system keyboard never opens here. Long press pastes. */}
          <input id="dial-number" type="tel" inputMode="none" readOnly={touch} autoComplete="off" value={formatTyped(number)}
            onChange={(e) => { const v = e.target.value; setNumber((v.trim().startsWith('+') ? '+' : '') + v.replace(/[^\d*#]/g, '')); }}
            onPointerDown={() => touch && holdStart(paste)} onPointerUp={holdEnd} onPointerLeave={holdEnd} onContextMenu={(e) => touch && e.preventDefault()}
            placeholder="Enter a number"
            className="flex-1 min-w-0 bg-transparent text-center text-[28px] font-bold tabular-nums tracking-wide text-slate-900 dark:text-white placeholder:text-slate-300 dark:placeholder:text-slate-600 placeholder:text-[20px] placeholder:font-medium py-2 outline-none select-none" />
          {number && (
            <button type="button" onClick={back} onPointerDown={() => holdStart(() => setNumber(''))} onPointerUp={holdEnd} onPointerLeave={holdEnd}
              aria-label="Delete last digit (hold to clear)"
              className="w-10 h-10 shrink-0 rounded-full flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
              <Delete size={20} aria-hidden="true" />
            </button>
          )}
        </div>
        <div className="mt-2 min-h-[40px] flex flex-col items-center gap-1">
          {matches.length ? matches.map((m) => (
            <button key={m.number} type="button" onClick={() => setNumber(m.number)}
              className="max-w-full px-3 py-1 rounded-full bg-brand-50 dark:bg-brand-950/50 text-[13px] text-brand-800 dark:text-brand-200 truncate cursor-pointer hover:bg-brand-100 dark:hover:bg-brand-900/60">
              <span className="font-bold tabular-nums">{pretty(m.number)}</span>{m.name ? ` · ${m.name}` : ''} · {when(m.when)}
            </button>
          )) : <p className="text-center text-[12px] text-slate-500 dark:text-slate-400">Calling from {pretty(myNumber)}{touch ? ' · hold the box to paste' : ''}</p>}
        </div>

        <div className="mt-3 grid grid-cols-3 gap-x-6 gap-y-3 justify-items-center">
          {KEYS.map(([k, letters]) => {
            // 0: a tap types 0, a long press types + (like any phone)
            const zero = k === '0';
            return (
              <button key={k} type="button" aria-label={zero ? '0, hold for +' : k}
                onClick={(e) => { if (!zero) press(k); else if (e.detail === 0) press('0'); }}
                onPointerDown={zero ? () => holdStart(() => press('+')) : undefined}
                onPointerUp={zero ? () => { holdEnd(); if (!fired.current) press('0'); } : undefined}
                onPointerLeave={zero ? holdEnd : undefined}
                onContextMenu={(e) => e.preventDefault()}
                className="w-[72px] h-[72px] rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 active:bg-slate-300 dark:active:bg-slate-600 flex flex-col items-center justify-center cursor-pointer select-none touch-manipulation focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                style={{ WebkitTouchCallout: 'none' }}>
                <span className="text-[28px] leading-none font-semibold text-slate-900 dark:text-white">{k}</span>
                <span className="h-3 mt-0.5 text-[9px] font-bold tracking-[0.15em] text-slate-500 dark:text-slate-400">{letters}</span>
              </button>
            );
          })}
        </div>

        <div className="mt-5 flex justify-center">
          <button type="submit" disabled={!number || busy} aria-label="Call"
            className="w-[72px] h-[72px] rounded-full bg-emerald-600 hover:bg-emerald-700 text-white flex items-center justify-center shadow-lg cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-4 focus-visible:ring-emerald-300">
            {busy ? <Loader2 size={28} className="animate-spin" aria-hidden="true" /> : <PhoneCall size={28} aria-hidden="true" />}
          </button>
        </div>
      </form>
    </div>
  );
}

/** Profile: who I am, my number, password, light / dark, sign out. */
function ProfileTab({ me, myNumber, onSignOut, onSignOutNow }) {
  const toast = useToast();
  const { themeName, toggleTheme } = useTheme() || {};
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [saving, setSaving] = useState(false);
  const savePassword = async (e) => {
    e.preventDefault();
    if (pw.length < 4) { toast.warning('The password needs at least 4 characters'); return; }
    if (pw !== pw2) { toast.warning('The two passwords are not the same'); return; }
    setSaving(true);
    try {
      const b = await new Backend().init();
      const r = await b.editUser({ id: me.id, password: pw });
      if (r?.error !== 'False') { toast.error(r?.message || 'Could not change the password'); return; }
      toast.success('Password changed. Sign in again with the new password.');
      setPw(''); setPw2('');
      setTimeout(onSignOutNow, 1500); // a new password signs this account out everywhere
    } catch { toast.error("Can't reach the server. Try again."); } finally { setSaving(false); }
  };
  const row = 'flex items-center gap-3 px-4 py-3';
  const input = 'w-full h-11 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[15px] text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-brand-500';
  const initial = String(me.name || me.username || '?').trim().charAt(0).toUpperCase();
  return (
    <div className="p-4 space-y-4">
      <section className="flex flex-col items-center text-center pt-2">
        <span className="w-20 h-20 rounded-full bg-brand-700 text-white text-[32px] font-black flex items-center justify-center" aria-hidden="true">{initial}</span>
        <h2 className="mt-3 text-[20px] font-black text-slate-900 dark:text-white">{me.name || me.username}</h2>
        <p className="text-[13px] text-slate-500 dark:text-slate-400">@{me.username} · Calling</p>
      </section>

      <section aria-label="My details" className="rounded-2xl border border-slate-200 dark:border-slate-700 divide-y divide-slate-100 dark:divide-slate-800">
        <div className={row}>
          <PhoneCall size={18} className="text-brand-700 dark:text-brand-300 shrink-0" aria-hidden="true" />
          <span className="flex-1 min-w-0">
            <span className="block text-[12px] text-slate-500 dark:text-slate-400">My number</span>
            <span className="block text-[16px] font-bold tabular-nums text-slate-900 dark:text-white">{myNumber ? pretty(myNumber) : 'Not given yet'}</span>
          </span>
        </div>
        {me.email && (
          <div className={row}>
            <Mail size={18} className="text-slate-500 shrink-0" aria-hidden="true" />
            <span className="flex-1 min-w-0">
              <span className="block text-[12px] text-slate-500 dark:text-slate-400">Email</span>
              <span className="block text-[15px] text-slate-900 dark:text-white truncate">{me.email}</span>
            </span>
          </div>
        )}
        {me.mobile && (
          <div className={row}>
            <Smartphone size={18} className="text-slate-500 shrink-0" aria-hidden="true" />
            <span className="flex-1 min-w-0">
              <span className="block text-[12px] text-slate-500 dark:text-slate-400">Mobile</span>
              <span className="block text-[15px] tabular-nums text-slate-900 dark:text-white">{me.mobile}</span>
            </span>
          </div>
        )}
        {toggleTheme && (
          <button type="button" onClick={toggleTheme} className={`${row} w-full text-left cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/60 rounded-b-2xl`}>
            {themeName === 'dark' ? <Sun size={18} className="text-slate-500 shrink-0" aria-hidden="true" /> : <Moon size={18} className="text-slate-500 shrink-0" aria-hidden="true" />}
            <span className="flex-1 text-[15px] font-semibold text-slate-900 dark:text-white">{themeName === 'dark' ? 'Light mode' : 'Dark mode'}</span>
          </button>
        )}
      </section>

      <form onSubmit={savePassword} aria-labelledby="pw-h" className="rounded-2xl border border-slate-200 dark:border-slate-700 p-4 space-y-3">
        <h3 id="pw-h" className="flex items-center gap-2 text-[15px] font-black text-slate-900 dark:text-white"><KeyRound size={16} aria-hidden="true" /> Change password</h3>
        <label className="block">
          <span className="block mb-1 text-[13px] font-semibold text-slate-600 dark:text-slate-300">New password</span>
          <input type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} className={input} />
        </label>
        <label className="block">
          <span className="block mb-1 text-[13px] font-semibold text-slate-600 dark:text-slate-300">New password again</span>
          <input type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} className={input} />
        </label>
        <button type="submit" disabled={saving || !pw} className="w-full h-11 rounded-xl bg-brand-700 hover:bg-brand-800 text-white font-bold cursor-pointer disabled:opacity-50">
          {saving ? 'Saving…' : 'Save password'}
        </button>
      </form>

      <button type="button" onClick={onSignOut} className="w-full h-12 rounded-2xl border border-red-200 dark:border-red-900 text-red-700 dark:text-red-400 font-bold flex items-center justify-center gap-2 cursor-pointer hover:bg-red-50 dark:hover:bg-red-950/40">
        <LogOut size={18} aria-hidden="true" /> Sign out
      </button>
    </div>
  );
}

export default function CallingApp() {
  const toast = useToast();
  const phone = usePhone();
  const { setIsLoggedIn } = useAuth() || {};
  const me = getCurrentUser();
  const [tab, setTab] = useState('home');
  const [data, setData] = useState(null);
  const [missed, setMissed] = useState([]);
  const [error, setError] = useState('');
  const [number, setNumber] = useState('');
  const [calling, setCalling] = useState(false);
  const [askSignOut, setAskSignOut] = useState(false);
  const [details, setDetails] = useState(null); // { number, name } — the call details page over the tabs

  const latest = useRef(0);
  const load = useCallback(async () => {
    const mine = ++latest.current;
    const [all, miss] = await Promise.all([voice('getCalls', { page: 1 }), voice('getCalls', { status: 'missed', direction: 'in', page: 1 })]);
    if (mine !== latest.current) return;
    if (all?.error === 'False') { setData(all.data); setError(''); } else setError(all?.message || 'Could not load your calls');
    if (miss?.error === 'False') setMissed(miss.data.calls.slice(0, 20));
  }, []);

  useEffect(() => { load(); }, [load]);
  // Ask once for notifications, so a call that comes in while the app is in the background pops up
  useEffect(() => { requestNotificationPermission().catch(() => {}); }, []);
  // Follow the call in progress, and look again now and then for calls that came in while away
  const callState = phone?.call?.state || '';
  useEffect(() => { if (callState === 'ended' || callState === 'incoming' || callState === 'active') load(); }, [callState, load]);
  useEffect(() => {
    const again = () => { if (document.visibilityState === 'visible') load(); };
    const t = setInterval(again, 20000);
    document.addEventListener('visibilitychange', again);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', again); };
  }, [load]);

  const myNumber = data?.fixed_number || data?.numbers?.[0]?.number || '';

  const call = async (to) => {
    if (calling || phone?.call) return;
    if (!myNumber) { toast.error('No phone number is given to you yet. Ask your Admin.'); return; }
    setCalling(true);
    const r = await voice('startCall', { to_number: to, from_number: myNumber });
    setCalling(false);
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not start the call'); return; }
    if (r.data?.mode === 'webrtc') {
      const dialled = await phone.dial({ ...r.data, toName: '' });
      if (!dialled.ok) toast.error(dialled.message);
    } else if (r.data?.test_mode) toast.info(r.message); else toast.success(r.message);
    setNumber('');
    load();
  };

  const busy = calling || !!phone?.call;
  const count = data?.missed_count || 0;
  const status = phone?.status;
  const tabCls = (on) => `flex-1 flex flex-col items-center justify-center gap-0.5 h-full text-[12px] font-bold cursor-pointer focus:outline-none focus-visible:bg-white/10 ${on ? 'text-white' : 'text-white/60 hover:text-white/90'}`;

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-slate-100 dark:bg-[#0f0e14]">
      <div className="flex-1 min-h-0 w-full max-w-md mx-auto flex flex-col bg-white dark:bg-[#16151c] sm:my-3 sm:rounded-2xl sm:shadow-lg sm:border sm:border-black/5 dark:sm:border-white/10 overflow-hidden">
        {/* Top: my number and whether the phone is ready */}
        <header className="shrink-0 bg-aub-top dark:bg-aub-darkTop text-white px-4 pt-3 pb-3 flex items-center gap-3">
          <div className="flex-1 min-w-0">
            <p className="text-[12px] text-white/70 truncate">{me.name || me.username || 'My phone'}</p>
            <p className="text-[18px] font-black tabular-nums truncate">{myNumber ? pretty(myNumber) : 'Phone'}</p>
            <p className="mt-0.5 text-[12px] flex items-center gap-1.5" role="status">
              {data?.test_mode ? <span className="text-amber-200">Test mode: no phone rings</span>
                : status === 'ready' ? <><CheckCircle2 size={13} className="text-emerald-300" aria-hidden="true" /> Ready for calls</>
                  : status === 'error' ? <><AlertTriangle size={13} className="text-amber-300" aria-hidden="true" /> {phone.error || 'Not connected'}</>
                    : <><Loader2 size={13} className="animate-spin" aria-hidden="true" /> Connecting…</>}
            </p>
          </div>
          {status === 'error' && (
            <button type="button" onClick={phone.connect} aria-label="Connect the phone again" className="w-10 h-10 rounded-full flex items-center justify-center hover:bg-white/10 cursor-pointer">
              <RefreshCw size={18} aria-hidden="true" />
            </button>
          )}
        </header>

        <main className={`flex-1 min-h-0 overflow-y-auto custom-scrollbar ${tab === 'dialer' ? 'flex flex-col' : ''}`} >
          {details && <CallDetails key={details.number} number={details.number} name={details.name} onBack={() => setDetails(null)} onCall={call} busy={busy} />}
          {!details && tab === 'home' && <HomeTab data={data} missed={missed} error={error} onRetry={load} onCall={call} busy={busy} onOpen={(number, name) => setDetails({ number, name })} />}
          {!details && tab === 'dialer' && <DialerTab number={number} setNumber={setNumber} onCall={call} busy={busy} myNumber={myNumber} recent={data?.calls} />}
          {!details && tab === 'profile' && <ProfileTab me={me} myNumber={myNumber} onSignOut={() => setAskSignOut(true)} onSignOutNow={() => signOut(setIsLoggedIn)} />}
        </main>

        {/* Bottom tabs */}
        <nav aria-label="Phone" className="shrink-0 bg-aub-top dark:bg-aub-darkTop flex h-16" style={{ paddingBottom: 'env(safe-area-inset-bottom)', boxSizing: 'content-box' }}>
          <button type="button" className={tabCls(tab === 'home')} aria-current={tab === 'home' ? 'page' : undefined} onClick={() => { setDetails(null); setTab('home'); load(); }}>
            <span className="relative">
              <Home size={22} aria-hidden="true" />
              {count > 0 && <span className="absolute -top-1.5 -right-3 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] leading-[18px] text-center tabular-nums">{count > 99 ? '99+' : count}</span>}
            </span>
            Home{count > 0 && <span className="sr-only">, {count} missed calls</span>}
          </button>
          <button type="button" className={tabCls(tab === 'dialer')} aria-current={tab === 'dialer' ? 'page' : undefined} onClick={() => { setDetails(null); setTab('dialer'); }}>
            <Grid3x3 size={22} aria-hidden="true" /> Dialer
          </button>
          <button type="button" className={tabCls(tab === 'profile')} aria-current={tab === 'profile' ? 'page' : undefined} onClick={() => { setDetails(null); setTab('profile'); }}>
            <UserRound size={22} aria-hidden="true" /> Profile
          </button>
        </nav>
      </div>

      {askSignOut && (
        <div className="fixed inset-0 z-[1000] bg-black/60 flex items-end sm:items-center justify-center p-3" role="dialog" aria-modal="true" aria-labelledby="so-h">
          <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 p-5 shadow-xl">
            <h2 id="so-h" className="text-[17px] font-black text-slate-900 dark:text-white">Sign out?</h2>
            <p className="mt-1 text-[14px] text-slate-600 dark:text-slate-300">Calls to {pretty(myNumber) || 'your number'} won't ring on this device until you sign in again.</p>
            <div className="mt-4 flex gap-2">
              <button type="button" onClick={() => setAskSignOut(false)} className="flex-1 h-11 rounded-xl border border-slate-300 dark:border-slate-600 font-bold text-slate-700 dark:text-slate-200 cursor-pointer">Cancel</button>
              <button type="button" onClick={() => signOut(setIsLoggedIn)} className="flex-1 h-11 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold cursor-pointer">Sign out</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
