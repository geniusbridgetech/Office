import { FestivalCardDecor } from '../../Utils/Festival/Festival';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Mic, Square, Settings, Send, Check, X, Volume2, VolumeX, Loader2, Sun, Bot, Keyboard, Sparkles } from 'lucide-react';
import MyReminders from '../Home/MyReminders';
import { api } from '../Office/officeCommon';
import { warmOffline } from './offlineSpeech';
import { LANGS, getVoicePrefs, setVoicePrefs, speak, stopSpeaking, listen, stopListening, canListen, canWake, listensOffline, canSpeak, voicesFor, voiceLabel, isNaturalVoice, afterWakeWord } from './speech';

/**
 * Voice assistant: talk to GBT Bot. What you say becomes a message to the bot (the same bot as the typed chat, with the
 * same permissions and the same "Do this?" confirmation for anything that changes something), and the answer is read out.
 * Where the device cannot listen (the desktop app) you type instead and still hear the answer.
 */
const HINTS = {
  'hi-IN': ['आज कौन-कौन आया है?', 'मेरे टास्क क्या हैं?', 'मेरी चेकलिस्ट में क्या बाकी है?', 'शाम 5 बजे क्लाइंट को कॉल करना याद दिलाना'],
  'en-IN': ['Who is in today?', 'What are my tasks?', 'What is left on my checklist?', 'Remind me at 5 pm to call the client'],
};
const SAY = {
  'hi-IN': { idle: 'माइक दबाएँ और बोलें', listening: 'सुन रहा हूँ…', thinking: 'सोच रहा हूँ…', speaking: 'बोल रहा हूँ…', none: 'कुछ सुनाई नहीं दिया. फिर से बोलें.', ask: 'क्या मैं यह कर दूँ?', done: 'हो गया.', cancelled: 'ठीक है, नहीं किया.', yes: 'जी?' },
  'en-IN': { idle: 'Tap the mic and speak', listening: 'Listening…', thinking: 'Thinking…', speaking: 'Speaking…', none: 'I did not hear anything. Try again.', ask: 'Shall I do this?', done: 'Done.', cancelled: 'Okay, not done.', yes: 'Yes?' },
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function Toggle({ on, onChange, title, text, disabled }) {
  return (
    <button type="button" role="switch" aria-checked={on} disabled={disabled} onClick={() => onChange(!on)} className="w-full flex items-center gap-3 py-3 text-left cursor-pointer disabled:opacity-50">
      <span className="flex-1 min-w-0"><span className="block text-[15px] font-black text-white">{title}</span><span className="block text-[13px] text-white/65">{text}</span></span>
      <span className={`w-12 h-7 rounded-full p-0.5 shrink-0 transition-colors ${on ? 'bg-[#f4c145]' : 'bg-white/20'}`}><span className={`block w-6 h-6 rounded-full bg-white shadow transition-transform ${on ? 'translate-x-5' : ''}`} /></span>
    </button>
  );
}

/** What the desktop app's offline listener is doing, in the chosen language. */
const stageText = (st, lang) => {
  const hi = lang === 'hi-IN';
  if (st.stage === 'listening') return hi ? 'सुन रहा हूँ… बोलिए, फिर रुकिए' : 'Listening… speak, then pause';
  if (st.stage === 'download') return hi ? `आवाज़ पहचानने का इंजन एक बार डाउनलोड हो रहा है: ${st.percent || 0}%` : `Getting the speech engine, once only: ${st.percent || 0}%${st.mb ? ` of ${st.mb} MB` : ''}`;
  return hi ? 'आपकी बात समझ रहा हूँ…' : 'Turning your words into text…';
};

export default function Voice() {
  const navigate = useNavigate();
  const [prefs, setPrefs] = useState(getVoicePrefs);
  const [state, setState] = useState('idle'); // idle | listening | thinking | speaking
  // the last question and answer stay on screen: muting, leaving the page or a refresh does not wipe them
  const last = (() => { try { return JSON.parse(sessionStorage.getItem('voiceLast') || '{}'); } catch { return {}; } })();
  const [heard, setHeard] = useState(last.heard || '');
  const [answer, setAnswer] = useState(last.answer || '');
  const [confirm, setConfirm] = useState(null); // { id, actions }
  const [problem, setProblem] = useState('');
  const [typed, setTyped] = useState('');
  const [settings, setSettings] = useState(false);
  const [voices, setVoices] = useState([]);
  const inputRef = useRef(null);
  const [nudge, setNudge] = useState(false); // the mic was tapped where it cannot listen
  const alive = useRef(true);
  const [wakeOn, setWakeOn] = useState(false); // waiting for "Hey GBT" (the mic is open, but it is not a question yet)
  const [wakeHeard, setWakeHeard] = useState(''); // what the phone hears while waiting, so the person can see it working
  const tapRef = useRef(false); // the mic was tapped while waiting for the wake word
  const stateRef = useRef('idle');
  const prefsRef = useRef(prefs);
  const set = (s) => { stateRef.current = s; setState(s); };
  const save = (patch) => { const p = setVoicePrefs(patch); prefsRef.current = p; setPrefs(p); };
  const t = SAY[prefs.lang] || SAY['en-IN'];
  const hearing = canListen();
  const wakeable = canWake();   // "Hey GBT": phone and Chrome only
  // desktop app: what the offline listener is doing (listening / downloading the speech engine once / turning it into text)
  const [stage, setStage] = useState(null);
  useEffect(() => { if (listensOffline()) warmOffline(prefs.lang); }, [prefs.lang]);

  useEffect(() => {
    const load = () => setVoices(voicesFor(prefs.lang));
    load();
    window.speechSynthesis?.addEventListener?.('voiceschanged', load);
    return () => window.speechSynthesis?.removeEventListener?.('voiceschanged', load);
  }, [prefs.lang]);
  useEffect(() => { if (state !== 'listening') try { sessionStorage.setItem('voiceLast', JSON.stringify({ heard, answer })); } catch { /* private mode */ } }, [heard, answer, state]);
  useEffect(() => { alive.current = true; return () => { alive.current = false; stopListening(); stopSpeaking(); }; }, []);

  const say = useCallback(async (text) => {
    if (!prefsRef.current.speak || !canSpeak()) return;
    set('speaking');
    await speak(text, { lang: prefsRef.current.lang });
  }, []);

  /** Reads the bot's conversation until it has finished, then returns its last message. */
  const waitForBot = async () => {
    for (let i = 0; i < 90 && alive.current; i++) {
      await wait(i < 12 ? 450 : 1000);
      const r = await api('getBot', {});
      if (r?.error !== 'False') throw new Error(r?.message || 'Could not reach GBT Bot.');
      if (!r.data.busy) return [...r.data.messages].reverse().find((m) => m.role === 'assistant') || null;
    }
    throw new Error('GBT Bot is taking too long. Try again.');
  };
  const showReply = async (m) => {
    const text = m?.text || '';
    setAnswer(text);
    if (m?.status === 'CONFIRM' && m.actions?.length) {
      setConfirm({ id: m.id, actions: m.actions });
      await say(`${SAY[prefsRef.current.lang].ask} ${m.actions.map((a) => a.summary).join(' ')}`);
    } else if (text) await say(text);
    if (alive.current) set('idle');
  };

  const ask = useCallback(async (text) => {
    const q = String(text || '').trim();
    if (!q || stateRef.current === 'thinking') return;
    stopSpeaking();
    setHeard(q); setAnswer(''); setConfirm(null); setProblem('');
    set('thinking');
    try {
      const r = await api('askBot', { text: q, voice: true, lang: prefsRef.current.lang });
      if (r?.error !== 'False') throw new Error(r?.message || 'Could not send that to GBT Bot.');
      // a reminder is saved at once: its answer comes back straight away
      if (r.data?.reminder) window.dispatchEvent(new Event('gbt-reminders'));
      await showReply(r.data?.reply || await waitForBot());
    } catch (e) {
      if (!alive.current) return;
      setProblem(e.message);
      await say(e.message);
      set('idle');
    }
  }, [say]); // eslint-disable-line react-hooks/exhaustive-deps

  const decide = async (approve) => {
    const c = confirm;
    if (!c) return;
    setConfirm(null); stopSpeaking(); set('thinking');
    try {
      const r = await api('confirmBot', { id: c.id, approve, voice: true, lang: prefsRef.current.lang });
      if (r?.error !== 'False') throw new Error(r?.message || 'Could not do that.');
      const m = await waitForBot();
      if (m?.text || m?.status === 'CONFIRM') await showReply(m);
      else { const line = approve ? SAY[prefsRef.current.lang].done : SAY[prefsRef.current.lang].cancelled; setAnswer(line); await say(line); set('idle'); }
    } catch (e) { setProblem(e.message); set('idle'); }
  };

  /** One round: listen, then ask. With wakeOnly it only acts when the wake word was said. */
  const hear = useCallback(async (wakeOnly = false) => {
    if (stateRef.current !== 'idle') return;
    if (!wakeOnly) { stopSpeaking(); setHeard(''); setProblem(''); }
    set('listening');
    setWakeOn(wakeOnly); setWakeHeard('');
    try {
      const text = await listen({
        // "Hey GBT" is English: a Hindi listener writes it as "है" and never matches, so the wake word is always heard in English
        lang: wakeOnly ? 'en-IN' : prefsRef.current.lang,
        // waiting for the wake word: show what is heard, and stop as soon as the wake word and a question are in
        onPartial: (p) => { if (wakeOnly) setWakeHeard(p); else setHeard(p); },
        maxMs: wakeOnly ? 12000 : 15000,
        // Hindi: the moment "Hey GBT" is heard, stop and take the question (in English the question follows in the same breath)
        until: wakeOnly && prefsRef.current.lang === 'hi-IN' ? (p) => afterWakeWord(p) !== null : undefined,
        quietMs: wakeOnly ? 900 : 1300, // how long a pause means "finished talking"
        onStage: (st) => { if (alive.current) setStage(st); },
      }).finally(() => { if (alive.current) setStage(null); });
      if (!alive.current) return;
      set('idle'); setWakeOn(false);
      if (wakeOnly) {
        if (tapRef.current) { tapRef.current = false; setWakeHeard(''); await hear(false); return; } // the mic was tapped: take a question now
        const rest = afterWakeWord(text);
        if (rest === null) return;
        setWakeHeard('');
        // English: "Hey GBT, who is in today" is asked in one go. Hindi: the question has to be heard again by the Hindi listener.
        if (rest.length >= 3 && prefsRef.current.lang !== 'hi-IN') { await ask(rest); return; }
        // no spoken "yes?": that cost seconds. The mic turns yellow and listens for the question at once.
        await hear(false);
        return;
      }
      if (!text) { setProblem(SAY[prefsRef.current.lang].none); return; }
      await ask(text);
    } catch (e) {
      if (!alive.current) return;
      set('idle'); setWakeOn(false); tapRef.current = false;
      setProblem(e.message);
      // the phone cannot listen, or was not allowed to: stop trying. Any other hiccup is tried again by the loop below.
      if (wakeOnly) save({ wake: false });
    }
  }, [ask, say]); // eslint-disable-line react-hooks/exhaustive-deps

  // Wake word: while this screen is open and nothing else is going on, keep listening for "Hey GBT"
  useEffect(() => {
    if (!prefs.wake || !wakeable) return undefined;
    let on = true;
    (async () => {
      while (on && alive.current) {
        if (stateRef.current === 'idle' && !document.hidden) await hear(true);
        await wait(120);
      }
    })();
    return () => { on = false; if (stateRef.current === 'listening') stopListening(); };
  }, [prefs.wake, wakeable, hear]);

  // "My day": only when the button is pressed (it never plays by itself). Pressed while it is talking: stops.
  const [briefBusy, setBriefBusy] = useState(false);
  const briefing = useCallback(async () => {
    if (stateRef.current === 'speaking') { stopSpeaking(); set('idle'); return; }
    if (stateRef.current === 'listening') stopListening();
    setBriefBusy(true);
    const r = await api('getBriefing', {}).catch(() => null);
    setBriefBusy(false);
    if (!alive.current) return;
    if (r?.error !== 'False' || !r.data) { setProblem(r?.message || 'Could not load your day. Try again.'); return; }
    const text = prefsRef.current.lang === 'hi-IN' ? r.data.hi : r.data.en;
    setHeard(''); setProblem(''); setConfirm(null); setAnswer(text);
    await say(text);
    if (alive.current) set('idle');
  }, [say]);

  const orbTap = () => {
    if (state === 'listening' && wakeOn) { tapRef.current = true; stopListening(); return; } // waiting for "Hey GBT": a tap takes a question at once
    if (state === 'listening') { stopListening(); return; }
    if (state === 'speaking') { stopSpeaking(); set('idle'); return; }
    if (state === 'thinking') return;
    if (hearing) hear(false);
    else { inputRef.current?.focus(); setProblem(''); setNudge(true); setTimeout(() => setNudge(false), 2500); } // the desktop app cannot listen: go to typing
  };
  const ring = state === 'listening' && !wakeOn ? 'bg-[#f4c145]' : state === 'speaking' ? 'bg-emerald-300' : 'bg-white';

  const busyNow = state === 'thinking' || state === 'speaking' || (state === 'listening' && !wakeOn);
  const status = wakeOn ? (prefs.lang === 'hi-IN' ? 'बोलिए “Hey GBT”, या माइक दबाएँ' : 'Say “Hey GBT”, or tap the mic') : state === 'idle' ? (hearing ? t.idle : (prefs.lang === 'hi-IN' ? 'नीचे लिखें, जवाब बोलकर सुनाऊँगा' : 'Type below and I will say the answer')) : t[state];
  const hints = HINTS[prefs.lang] || HINTS['en-IN'];
  const chosen = voices.find((v) => v.voiceURI === prefs.voice) || voices[0];

  // fills the space between the top bar and the bottom tabs exactly: the page itself never scrolls
  return (
    <div className="h-full min-h-0 w-full max-w-[1180px] mx-auto p-3 sm:p-6 grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-brand-800 via-brand-plum to-brand-900 text-white shadow-lg shadow-brand-800/20 flex flex-col min-h-0">
<FestivalCardDecor />
        <span className="pointer-events-none absolute -top-32 -right-16 w-[300px] h-[300px] rounded-full bg-white/[0.07]" aria-hidden="true" />
        <span className="pointer-events-none absolute -bottom-40 -left-20 w-[260px] h-[260px] rounded-full bg-white/[0.05]" aria-hidden="true" />

        <header className="relative flex items-center gap-2 sm:gap-3 px-4 sm:px-5 pt-8 sm:pt-6">
          <button type="button" onClick={() => navigate(-1)} aria-label="Back" className="shrink-0 w-10 h-10 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"><ArrowLeft size={19} /></button>
          <div className="flex-1 min-w-0">
            <h1 className="text-[17px] sm:text-[20px] font-black leading-tight truncate">Voice assistant</h1>
            <p className="text-[12px] sm:text-[13px] text-white/65 truncate">GBT Bot · {LANGS.find(([id]) => id === prefs.lang)?.[1]}{chosen ? ` · ${voiceLabel(chosen, voices)}` : ''}{prefs.wake && wakeable ? ' · say “Hey GBT”' : ''}</p>
          </div>
          <button type="button" onClick={() => { if (prefs.speak) { stopSpeaking(); if (stateRef.current === 'speaking') set('idle'); } save({ speak: !prefs.speak }); }}
            aria-pressed={!prefs.speak} aria-label={prefs.speak ? 'Mute the voice' : 'Turn the voice on'} title={prefs.speak ? 'Mute: stop the voice, answers only show on screen' : 'Voice is off: tap to hear answers again'}
            className={`shrink-0 h-10 w-10 sm:w-auto sm:px-3 rounded-xl inline-flex items-center justify-center gap-1.5 text-[13.5px] font-bold whitespace-nowrap cursor-pointer ${prefs.speak ? 'bg-white/10 hover:bg-white/20' : 'bg-[#f4c145] text-brand-900 hover:bg-[#f7cd63]'}`}>
            {prefs.speak ? <Volume2 size={17} /> : <VolumeX size={17} />}
            <span className="hidden sm:inline">{prefs.speak ? 'Mute' : 'Muted'}</span>
          </button>
          <button type="button" onClick={briefing} disabled={briefBusy} title="Hear your day in short: work started, checklist, tasks, leave requests" aria-label={state === 'speaking' ? 'Stop' : 'My day'}
            className="shrink-0 h-10 w-10 sm:w-auto sm:px-3.5 justify-center rounded-xl bg-white/10 hover:bg-white/20 inline-flex items-center gap-1.5 text-[13.5px] font-bold whitespace-nowrap cursor-pointer disabled:opacity-60">
            {briefBusy ? <Loader2 size={17} className="animate-spin" /> : state === 'speaking' ? <Square size={15} /> : <Sun size={17} />}
            <span className="hidden sm:inline">{state === 'speaking' ? 'Stop' : 'My day'}</span>
          </button>
          <button type="button" onClick={() => setSettings(true)} aria-label="Voice settings" title="Language and voice" className="shrink-0 w-10 h-10 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"><Settings size={18} /></button>
        </header>

        {/* the orb, then the conversation; only a long answer scrolls, inside this middle part */}
        <div className="relative flex-1 min-h-0 overflow-y-auto overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden px-5 flex flex-col">
          <div className={`flex flex-col items-center ${heard || answer || problem || confirm ? 'pt-6' : 'flex-1 justify-center'}`}>
            <button type="button" onClick={orbTap} aria-label={state === 'listening' ? 'Stop listening' : state === 'speaking' ? 'Stop speaking' : hearing ? 'Start listening' : 'Type your question'}
              className="relative shrink-0 w-36 h-36 [@media(max-height:700px)]:w-28 [@media(max-height:700px)]:h-28 flex items-center justify-center cursor-pointer outline-none group">
              <span className={`absolute inset-0 rounded-full ${ring} opacity-10 ${busyNow ? 'motion-safe:animate-ping' : ''}`} aria-hidden="true" />
              <span className={`absolute inset-4 rounded-full ${ring} opacity-15 ${state === 'thinking' ? 'motion-safe:animate-pulse' : ''}`} aria-hidden="true" />
              <span className={`relative w-20 h-20 rounded-full ${ring} text-brand-800 flex items-center justify-center shadow-xl group-hover:scale-105 transition-transform`}>
                {state === 'thinking' ? <Loader2 size={30} className="animate-spin" />
                  : state === 'listening' && !wakeOn ? <Square size={24} fill="currentColor" />
                    : state === 'speaking' ? <span className="flex items-end gap-[3px] h-7" aria-hidden="true">{[0, 1, 2, 3, 4].map((i) => <span key={i} className="w-[4px] rounded-full bg-brand-700 motion-safe:animate-[voicebar_0.9s_ease-in-out_infinite]" style={{ height: `${[45, 80, 100, 70, 50][i]}%`, animationDelay: `${i * 0.12}s` }} />)}</span>
                      : hearing ? <Mic size={32} /> : <Keyboard size={30} />}
              </span>
            </button>
            <p className="mt-3 text-[14.5px] font-bold text-white/80 text-center" aria-live="polite">{stage ? stageText(stage, prefs.lang) : status}</p>
            {stage?.stage === 'download' && (
              <div className="mt-2 w-56 h-1.5 rounded-full bg-white/15 overflow-hidden" role="progressbar" aria-valuenow={stage.percent || 0} aria-valuemin={0} aria-valuemax={100}>
                <div className="h-full bg-[#f4c145] transition-[width] duration-300" style={{ width: `${stage.percent || 0}%` }} />
              </div>
            )}
            {nudge && <p className="mt-1 text-[13px] text-[#ffd9a0] text-center">The desktop app can’t hear yet: type in the box below.</p>}
            {wakeOn && wakeHeard && <p className="mt-1 max-w-full text-center text-[13px] text-white/50 truncate">{wakeHeard}</p>}
          </div>

          {(heard || answer || problem || confirm) && (
            <div className="w-full max-w-[620px] mx-auto py-5 space-y-3">
              {heard && (
                <div className="flex justify-end">
                  <p className="max-w-[85%] rounded-2xl rounded-br-md bg-white/15 px-4 py-2.5 text-[15.5px] leading-snug">{heard}</p>
                </div>
              )}
              {(answer || (state === 'thinking' && heard)) && (
                <div className="flex items-start gap-2.5">
                  <span className="w-8 h-8 rounded-full bg-white text-brand-700 flex items-center justify-center shrink-0 shadow"><Bot size={17} /></span>
                  <div className="max-w-[85%] rounded-2xl rounded-tl-md bg-white text-slate-800 px-4 py-3 text-[16px] leading-relaxed whitespace-pre-wrap shadow-lg shadow-black/10">
                    {answer || <span className="inline-flex gap-1 py-1" aria-label="Thinking">{[0, 1, 2].map((i) => <span key={i} className="w-2 h-2 rounded-full bg-brand-300 motion-safe:animate-bounce" style={{ animationDelay: `${i * 0.15}s` }} />)}</span>}
                  </div>
                </div>
              )}
              {problem && <p className="rounded-2xl bg-[#ffd9a0]/15 text-[#ffe2b8] px-4 py-2.5 text-[14.5px]">{problem}</p>}
              {confirm && (
                <div className="rounded-2xl bg-white/10 p-4">
                  <p className="text-[12.5px] font-black uppercase tracking-wide text-white/60">Do this?</p>
                  {confirm.actions.map((a, i) => <p key={i} className="mt-1 text-[15.5px] font-bold">{a.summary}</p>)}
                  <div className="mt-3 grid grid-cols-2 gap-2.5">
                    <button type="button" onClick={() => decide(false)} className="h-11 rounded-xl bg-white/10 hover:bg-white/20 text-[15px] font-bold inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"><X size={17} /> No</button>
                    <button type="button" onClick={() => decide(true)} className="h-11 rounded-xl bg-white text-brand-800 text-[15px] font-black inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"><Check size={17} /> Yes, do it</button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="relative shrink-0 px-5 pb-5 pt-2">
          {!heard && !answer && (
            <div className="flex flex-wrap justify-center gap-2 pb-3 lg:hidden">
              {hints.map((h) => <button key={h} type="button" onClick={() => ask(h)} className="h-9 px-3.5 rounded-full bg-white/10 hover:bg-white/20 text-[14px] font-bold whitespace-nowrap cursor-pointer">{h}</button>)}
            </div>
          )}
          <form onSubmit={(e) => { e.preventDefault(); const q = typed; setTyped(''); ask(q); }}
            className={`flex items-center gap-1.5 p-1.5 rounded-2xl bg-white/10 ring-1 transition ${nudge ? 'ring-[#f4c145]' : 'ring-white/15 focus-within:ring-white/40'}`}>
            {hearing && (
              <button type="button" onClick={orbTap} aria-label="Speak" className="w-10 h-10 shrink-0 rounded-xl hover:bg-white/15 flex items-center justify-center cursor-pointer"><Mic size={18} /></button>
            )}
            <input ref={inputRef} value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={prefs.lang === 'hi-IN' ? 'यहाँ लिखें…' : (window.innerWidth < 640 ? 'Ask anything…' : 'Ask anything, or “Remind me at 5 pm to…”')} aria-label="Type your question"
              className="flex-1 min-w-0 h-10 px-3 bg-transparent text-[15.5px] text-white placeholder-white/50 outline-none" />
            <button type="submit" disabled={!typed.trim() || state === 'thinking'} aria-label="Send" className="w-10 h-10 shrink-0 rounded-xl bg-white text-brand-800 flex items-center justify-center cursor-pointer disabled:opacity-40"><Send size={17} /></button>
          </form>
          {!hearing && <p className="mt-2 text-[12.5px] text-white/55 text-center">Typing mode in the desktop app · speaking works in the phone app and Chrome</p>}
        </div>
      </section>

      {/* computers: things to try, my reminders and the voice, beside the assistant */}
      <aside className="hidden lg:flex flex-col gap-4 min-h-0 overflow-y-auto">
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-xl bg-brand-50 dark:bg-brand-900/50 text-brand-700 dark:text-brand-200 inline-flex items-center justify-center shrink-0"><Sparkles size={16} /></span>
            <h2 className="text-[15px] font-black text-slate-900 dark:text-white">Try saying</h2>
          </div>
          <div className="mt-3 space-y-2">
            {hints.map((h) => (
              <button key={h} type="button" onClick={() => ask(h)} disabled={state === 'thinking'}
                className="w-full text-left px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 hover:bg-brand-50 dark:hover:bg-brand-900/40 hover:text-brand-800 dark:hover:text-brand-100 text-[14px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer disabled:opacity-50 transition">{h}</button>
            ))}
          </div>
        </section>
        <MyReminders showEmpty hideAdd />
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-xl bg-brand-50 dark:bg-brand-900/50 text-brand-700 dark:text-brand-200 inline-flex items-center justify-center shrink-0"><Volume2 size={16} /></span>
            <div className="flex-1 min-w-0">
              <h2 className="text-[15px] font-black text-slate-900 dark:text-white">Voice</h2>
              <p className="text-[13px] text-slate-500 dark:text-slate-400 truncate">{LANGS.find(([id]) => id === prefs.lang)?.[1]} · {chosen ? voiceLabel(chosen, voices) : 'device voice'}</p>
            </div>
            <button type="button" onClick={() => setSettings(true)} className="h-8 px-3 rounded-lg text-[12.5px] font-bold text-brand-700 dark:text-brand-200 hover:bg-brand-50 dark:hover:bg-brand-900/50 whitespace-nowrap cursor-pointer">Change</button>
          </div>
          {chosen && !isNaturalVoice(chosen) && (
            <p className="mt-3 text-[12.5px] leading-snug text-slate-500 dark:text-slate-400">For a more human voice on a Mac: System Settings → Accessibility → Read &amp; Speak (Spoken Content on older Macs) → System voice → the ⓘ or Manage Voices, and download a <b>Premium</b> voice (for example Rishi or Lekha). It then shows here.</p>
          )}
        </section>
      </aside>

      {!prefs.picked && (
        <div className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-black/55" role="dialog" aria-modal="true" aria-label="Choose your language">
          <div className="w-full sm:max-w-[420px] rounded-t-3xl sm:rounded-3xl bg-[#241656] text-white px-5 pt-6" style={{ paddingBottom: 'max(env(safe-area-inset-bottom, 0px), 22px)' }}>
            <h2 className="text-[20px] font-black">Which language do you want?</h2>
            <p className="mt-1 text-[14px] text-white/70">GBT Bot will listen, answer and speak in it. You can change it any time in Voice settings.</p>
            <div className="mt-5 grid grid-cols-2 gap-3">
              {LANGS.map(([id, name]) => (
                <button key={id} type="button" onClick={() => { save({ lang: id, voice: '', picked: true }); speak(id === 'hi-IN' ? 'नमस्ते, मैं जी बी टी बॉट हूँ.' : 'Hello, I am GBT Bot.', { lang: id }); }}
                  className="h-16 rounded-2xl bg-white/10 hover:bg-white hover:text-brand-800 text-[18px] font-black cursor-pointer transition">{name}</button>
              ))}
            </div>
          </div>
        </div>
      )}

      {settings && (
        <div className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-black/55" role="dialog" aria-modal="true" aria-label="Voice settings" onClick={() => setSettings(false)}>
          <div onClick={(e) => e.stopPropagation()} className="w-full sm:max-w-[460px] max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[#241656] text-white px-5 pt-5" style={{ paddingBottom: 'max(env(safe-area-inset-bottom, 0px), 20px)' }}>
            <div className="flex items-center gap-3"><h2 className="flex-1 text-[19px] font-black">Voice settings</h2><button type="button" onClick={() => setSettings(false)} aria-label="Close" className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center cursor-pointer"><X size={18} /></button></div>
            <p className="mt-4 text-[13px] font-black uppercase tracking-wide text-white/55">Language I speak and hear</p>
            <div className="mt-2 flex p-1 rounded-2xl bg-white/10">
              {LANGS.map(([id, name]) => <button key={id} type="button" aria-pressed={prefs.lang === id} onClick={() => save({ lang: id, voice: '', picked: true })} className={`flex-1 h-11 rounded-xl text-[15px] font-black cursor-pointer ${prefs.lang === id ? 'bg-white text-brand-800' : 'text-white/80'}`}>{name}</button>)}
            </div>
            <p className="mt-5 text-[13px] font-black uppercase tracking-wide text-white/55">Voice</p>
            {voices.length === 0 ? <p className="mt-2 text-[14px] text-white/65">This device has no {prefs.lang === 'hi-IN' ? 'Hindi' : 'English'} voice installed, so its default voice is used.</p> : (
              <div className="mt-2 flex flex-wrap gap-2">
                {voices.slice(0, 12).map((v) => <button key={v.voiceURI} type="button" aria-pressed={prefs.voice === v.voiceURI}
                  onClick={() => { save({ voice: v.voiceURI }); speak(prefs.lang === 'hi-IN' ? 'नमस्ते, मैं जी बी टी बॉट हूँ.' : 'Hello, I am GBT Bot.', { lang: prefs.lang }); }}
                  className={`h-10 px-4 rounded-full text-[14px] font-bold whitespace-nowrap cursor-pointer ${prefs.voice === v.voiceURI ? 'bg-white text-brand-800' : 'bg-white/10 text-white/85'}`}>{voiceLabel(v, voices)}</button>)}
              </div>
            )}
            <div className="mt-4 divide-y divide-white/10">
              <Toggle on={prefs.speak} onChange={(speakOn) => { if (!speakOn) stopSpeaking(); save({ speak: speakOn }); }} title="Read answers aloud" text="Off: answers only show on the screen" />
              <Toggle on={prefs.wake && wakeable} disabled={!wakeable} onChange={(wake) => save({ wake })} title="Wake word “Hey GBT”" text={wakeable ? 'Listens while this screen is open, so you need not tap the mic' : listensOffline() ? 'Phone app and Chrome only. In the desktop app, tap the mic to speak' : 'Needs the phone app or Chrome'} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
