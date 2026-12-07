import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Mic, Square, Settings, Send, Check, X, Volume2, Loader2, Sun } from 'lucide-react';
import { api } from '../Office/officeCommon';
import { LANGS, getVoicePrefs, setVoicePrefs, speak, stopSpeaking, listen, stopListening, canListen, canSpeak, voicesFor, afterWakeWord } from './speech';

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

export default function Voice() {
  const navigate = useNavigate();
  const [prefs, setPrefs] = useState(getVoicePrefs);
  const [state, setState] = useState('idle'); // idle | listening | thinking | speaking
  const [heard, setHeard] = useState('');
  const [answer, setAnswer] = useState('');
  const [confirm, setConfirm] = useState(null); // { id, actions }
  const [problem, setProblem] = useState('');
  const [typed, setTyped] = useState('');
  const [settings, setSettings] = useState(false);
  const [voices, setVoices] = useState([]);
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

  useEffect(() => {
    const load = () => setVoices(voicesFor(prefs.lang));
    load();
    window.speechSynthesis?.addEventListener?.('voiceschanged', load);
    return () => window.speechSynthesis?.removeEventListener?.('voiceschanged', load);
  }, [prefs.lang]);
  useEffect(() => () => { alive.current = false; stopListening(); stopSpeaking(); }, []);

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
      const r = await api('askBot', { text: q, voice: true });
      if (r?.error !== 'False') throw new Error(r?.message || 'Could not send that to GBT Bot.');
      await showReply(await waitForBot());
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
      const r = await api('confirmBot', { id: c.id, approve, voice: true });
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
      });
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
    if (!prefs.wake || !hearing) return undefined;
    let on = true;
    (async () => {
      while (on && alive.current) {
        if (stateRef.current === 'idle' && !document.hidden) await hear(true);
        await wait(120);
      }
    })();
    return () => { on = false; if (stateRef.current === 'listening') stopListening(); };
  }, [prefs.wake, hearing, hear]);

  const briefing = useCallback(async (force) => {
    const r = await api('getBriefing', {});
    if (r?.error !== 'False') return;
    if (!force && localStorage.getItem('voiceBriefDay') === r.data.day) return;
    try { localStorage.setItem('voiceBriefDay', r.data.day); } catch { /* private mode */ }
    const text = prefsRef.current.lang === 'hi-IN' ? r.data.hi : r.data.en;
    setHeard(''); setProblem(''); setConfirm(null); setAnswer(text);
    await say(text);
    if (alive.current) set('idle');
  }, [say]);
  useEffect(() => { if (getVoicePrefs().briefing) briefing(false); }, [briefing]);

  const orbTap = () => {
    if (state === 'listening' && wakeOn) { tapRef.current = true; stopListening(); return; } // waiting for "Hey GBT": a tap takes a question at once
    if (state === 'listening') { stopListening(); return; }
    if (state === 'speaking') { stopSpeaking(); set('idle'); return; }
    if (state === 'thinking') return;
    if (hearing) hear(false);
  };
  const ring = state === 'listening' && !wakeOn ? 'bg-[#f4c145]' : state === 'speaking' ? 'bg-emerald-300' : 'bg-white';

  // fills the space between the top bar and the bottom tabs exactly: the page itself never scrolls
  return (
    <div className="h-full min-h-0 w-full max-w-[640px] mx-auto p-3 sm:p-6 flex flex-col">
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#2a1a63] via-[#4a1a5c] to-[#1d1447] text-white shadow-lg shadow-[#3c267e]/25 px-5 pt-5 pb-5 flex-1 min-h-0 flex flex-col">
        <span className="absolute -right-16 -top-24 w-64 h-64 rounded-full bg-white/[0.06]" aria-hidden="true" />
        <div className="relative flex items-center gap-3">
          <button type="button" onClick={() => navigate(-1)} aria-label="Back" className="w-10 h-10 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"><ArrowLeft size={19} /></button>
          <div className="flex-1 min-w-0"><h1 className="text-[20px] font-black leading-tight">Voice assistant</h1><p className="text-[13px] text-white/65">GBT Bot · {LANGS.find(([id]) => id === prefs.lang)?.[1]}{prefs.wake && hearing ? ' · say “Hey GBT”' : ''}</p></div>
          <button type="button" onClick={() => briefing(true)} aria-label="Play my morning briefing" title="My briefing" className="w-10 h-10 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"><Sun size={18} /></button>
          <button type="button" onClick={() => setSettings(true)} aria-label="Voice settings" className="w-10 h-10 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"><Settings size={18} /></button>
        </div>

        {/* only a long answer scrolls, inside this middle part */}
        <div className="relative flex-1 min-h-0 overflow-y-auto overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden flex flex-col items-center py-3">
          <span className="flex-1" aria-hidden="true" />
          <button type="button" onClick={orbTap} aria-label={state === 'listening' ? 'Stop listening' : state === 'speaking' ? 'Stop speaking' : 'Start listening'}
            className="relative shrink-0 w-40 h-40 [@media(max-height:700px)]:w-32 [@media(max-height:700px)]:h-32 flex items-center justify-center cursor-pointer outline-none">
            <span className={`absolute inset-0 rounded-full ${ring} opacity-10 ${state !== 'idle' && !wakeOn ? 'motion-safe:animate-ping' : ''}`} aria-hidden="true" />
            <span className={`absolute inset-4 rounded-full ${ring} opacity-15 ${state === 'thinking' ? 'motion-safe:animate-pulse' : ''}`} aria-hidden="true" />
            <span className={`absolute inset-9 rounded-full ${ring} opacity-25`} aria-hidden="true" />
            <span className={`relative w-20 h-20 rounded-full ${ring} text-[#3c267e] flex items-center justify-center shadow-xl`}>
              {state === 'thinking' ? <Loader2 size={30} className="animate-spin" /> : state === 'listening' && !wakeOn ? <Square size={24} fill="currentColor" /> : state === 'speaking' ? <Volume2 size={30} /> : <Mic size={32} />}
            </span>
          </button>
          <p className="mt-5 text-[15px] font-bold text-white/80" aria-live="polite">{wakeOn ? (prefs.lang === 'hi-IN' ? 'बोलिए “Hey GBT”, या माइक दबाएँ' : 'Say “Hey GBT”, or tap the mic') : state === 'idle' ? (hearing ? t.idle : 'Type your question below') : t[state]}</p>
          {wakeOn && wakeHeard && <p className="mt-1 max-w-full text-center text-[13px] text-white/50 truncate">{wakeHeard}</p>}

          {heard && <p className="mt-4 max-w-full text-center text-[16px] text-white/70">“{heard}”</p>}
          {answer && <p className="mt-3 max-w-full text-center text-[19px] font-black leading-snug whitespace-pre-wrap">{answer}</p>}
          {problem && <p className="mt-3 max-w-full text-center text-[15px] text-[#ffd9a0]">{problem}</p>}

          {confirm && (
            <div className="mt-4 w-full rounded-2xl bg-white/10 p-4">
              <p className="text-[13px] font-black uppercase tracking-wide text-white/60">Do this?</p>
              {confirm.actions.map((a, i) => <p key={i} className="mt-1 text-[15.5px] font-bold">{a.summary}</p>)}
              <div className="mt-3 grid grid-cols-2 gap-2.5">
                <button type="button" onClick={() => decide(false)} className="h-12 rounded-xl bg-white/10 hover:bg-white/20 text-[15px] font-bold inline-flex items-center justify-center gap-2 cursor-pointer"><X size={17} /> No</button>
                <button type="button" onClick={() => decide(true)} className="h-12 rounded-xl bg-white text-[#3c267e] text-[15px] font-black inline-flex items-center justify-center gap-2 cursor-pointer"><Check size={17} /> Yes, do it</button>
              </div>
            </div>
          )}
          <span className="flex-1" aria-hidden="true" />
        </div>

        <div className="relative shrink-0 pt-2">
          {!heard && !answer && (
            <div className="flex flex-wrap justify-center gap-2 pb-3">
              {(HINTS[prefs.lang] || HINTS['en-IN']).map((h) => <button key={h} type="button" onClick={() => ask(h)} className="h-9 px-3.5 rounded-full bg-white/10 hover:bg-white/20 text-[14px] font-bold whitespace-nowrap cursor-pointer">{h}</button>)}
            </div>
          )}
          <form onSubmit={(e) => { e.preventDefault(); const q = typed; setTyped(''); ask(q); }} className="flex gap-2">
            <input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={hearing ? 'Or type here' : 'Type your question'} aria-label="Type your question"
              className="flex-1 min-w-0 h-12 px-4 rounded-xl bg-white/10 text-[16px] text-white placeholder-white/50 outline-none focus:bg-white/15" />
            <button type="submit" disabled={!typed.trim() || state === 'thinking'} aria-label="Send" className="w-12 h-12 shrink-0 rounded-xl bg-white text-[#3c267e] flex items-center justify-center cursor-pointer disabled:opacity-40"><Send size={18} /></button>
          </form>
          {!hearing && <p className="mt-2 text-[13px] text-white/60">The desktop app cannot listen yet. Type here and the answer is read out. Listening works in the phone app and in Chrome.</p>}
        </div>
      </section>

      {settings && (
        <div className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-black/55" role="dialog" aria-modal="true" aria-label="Voice settings" onClick={() => setSettings(false)}>
          <div onClick={(e) => e.stopPropagation()} className="w-full sm:max-w-[460px] max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[#241656] text-white px-5 pt-5" style={{ paddingBottom: 'max(env(safe-area-inset-bottom, 0px), 20px)' }}>
            <div className="flex items-center gap-3"><h2 className="flex-1 text-[19px] font-black">Voice settings</h2><button type="button" onClick={() => setSettings(false)} aria-label="Close" className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center cursor-pointer"><X size={18} /></button></div>
            <p className="mt-4 text-[13px] font-black uppercase tracking-wide text-white/55">Language I speak and hear</p>
            <div className="mt-2 flex p-1 rounded-2xl bg-white/10">
              {LANGS.map(([id, name]) => <button key={id} type="button" aria-pressed={prefs.lang === id} onClick={() => save({ lang: id, voice: '' })} className={`flex-1 h-11 rounded-xl text-[15px] font-black cursor-pointer ${prefs.lang === id ? 'bg-white text-[#3c267e]' : 'text-white/80'}`}>{name}</button>)}
            </div>
            <p className="mt-5 text-[13px] font-black uppercase tracking-wide text-white/55">Voice</p>
            {voices.length === 0 ? <p className="mt-2 text-[14px] text-white/65">This device has no {prefs.lang === 'hi-IN' ? 'Hindi' : 'English'} voice installed, so its default voice is used.</p> : (
              <div className="mt-2 flex flex-wrap gap-2">
                {voices.slice(0, 12).map((v) => <button key={v.voiceURI} type="button" aria-pressed={prefs.voice === v.voiceURI}
                  onClick={() => { save({ voice: v.voiceURI }); speak(prefs.lang === 'hi-IN' ? 'नमस्ते, मैं जी बी टी बॉट हूँ.' : 'Hello, I am GBT Bot.', { lang: prefs.lang }); }}
                  className={`h-10 px-4 rounded-full text-[14px] font-bold whitespace-nowrap cursor-pointer ${prefs.voice === v.voiceURI ? 'bg-white text-[#3c267e]' : 'bg-white/10 text-white/85'}`}>{v.name.replace(/\s*\(.*\)$/, '')}</button>)}
              </div>
            )}
            <div className="mt-4 divide-y divide-white/10">
              <Toggle on={prefs.speak} onChange={(speakOn) => { if (!speakOn) stopSpeaking(); save({ speak: speakOn }); }} title="Read answers aloud" text="Off: answers only show on the screen" />
              <Toggle on={prefs.wake && hearing} disabled={!hearing} onChange={(wake) => save({ wake })} title="Wake word “Hey GBT”" text={hearing ? 'Listens while this screen is open, so you need not tap the mic' : 'Needs the phone app or Chrome'} />
              <Toggle on={prefs.briefing} onChange={(b) => save({ briefing: b })} title="Morning briefing" text="The first time you open this screen each day, hear your day in short" />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
