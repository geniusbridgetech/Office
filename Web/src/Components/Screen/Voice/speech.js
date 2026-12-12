import { isPhoneApp } from '../../Utils/platform';
import { listenOffline, stopOffline } from './offlineSpeech';

/**
 * Talking and listening for the voice assistant and the "Call someone" pop-up.
 *   speak(text)      reads text aloud with the voice the person chose (works in browsers, the desktop app and the phone app)
 *   listen(options)  turns what the person says into text. Phone app: the phone's own speech recognition (Capacitor plugin).
 *                    Browser: the browser's speech recognition. The desktop app has none, so canListen() is false there.
 * Preferences are kept on this device (localStorage "voicePrefs").
 */
const KEY = 'voicePrefs';
const DEFAULTS = { lang: 'hi-IN', voice: '', speak: true, wake: false };
export const LANGS = [['hi-IN', 'हिंदी'], ['en-IN', 'English']];
export const getVoicePrefs = () => { try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return { ...DEFAULTS }; } };
export const setVoicePrefs = (patch) => { const p = { ...getVoicePrefs(), ...patch }; try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* private mode */ } return p; };

/* ------------------------------------------------------------------ speaking */
const synth = () => (typeof window !== 'undefined' ? window.speechSynthesis : null);
export const canSpeak = () => !!synth() && typeof window.SpeechSynthesisUtterance === 'function';
/** The device's voices for one language ("hi-IN" also matches "hi"). They load a moment after the page opens. */
// Mac's joke and effect voices (bells, bubbles, robots…): they sing or make noises, and some say nothing at all
const NOVELTY = /^(albert|bad news|bahh|bells|boing|bubbles|cellos|good news|jester|organ|superstar|trinoids|whisper|wobble|zarvox|deranged|hysterical|pipe organ|princess|junior|ralph|fred|kathy)\b/i;
// the voices that sound like a person: Mac Premium / Enhanced / Siri, Chrome's Google voices, Windows' Natural voices
const NATURAL = /(premium|enhanced|natural|neural|siri|google|online)/i;
export const isNaturalVoice = (v) => NATURAL.test(v?.name || '');
const REGION = { IN: 'India', GB: 'UK', US: 'US', AU: 'Australia', IE: 'Ireland', ZA: 'South Africa', CA: 'Canada', NZ: 'New Zealand', SG: 'Singapore' };
/** A short name for a voice: "Rishi", or "Eddy · UK" when the device has the same name in more than one accent. */
export const voiceLabel = (v, list = []) => {
  const name = String(v.name || '').replace(/\s*\(.*\)$/, '').replace(/^(Microsoft|Google)\s+/i, '').replace(/\s+Online.*$/i, '');
  const twin = list.some((x) => x !== v && String(x.name || '').replace(/\s*\(.*\)$/, '') === name);
  const region = String(v.lang || '').replace('_', '-').split('-')[1]?.toUpperCase();
  return twin && region ? `${name} · ${REGION[region] || region}` : name;
};
export const voicesFor = (lang) => {
  const all = synth()?.getVoices?.() || [];
  const want = String(lang).replace('_', '-').toLowerCase();
  const base = want.slice(0, 2);
  const rank = (v) => { const l = String(v.lang).replace('_', '-').toLowerCase(); return (NATURAL.test(v.name || '') ? 0 : 10) + (l === want ? 0 : /-(gb|us)$/.test(l) ? 1 : 2); };
  return all
    .filter((v) => String(v.lang).replace('_', '-').toLowerCase().startsWith(base) && !NOVELTY.test(v.name || ''))
    .sort((a, b) => rank(a) - rank(b));
};
/** Mostly Devanagari → a Hindi voice, even when the chosen language is English. A mostly English answer keeps the English voice. */
const langOf = (text, lang) => {
  const hindi = (String(text).match(/[ऀ-ॿ]/g) || []).length;
  const latin = (String(text).match(/[A-Za-z]/g) || []).length;
  return hindi > latin || (hindi && /^hi/i.test(lang)) ? 'hi-IN' : lang;
};
export const stopSpeaking = () => { try { synth()?.cancel(); } catch { /* nothing playing */ } };
export const speak = (text, opts = {}) => new Promise((resolve) => {
  const clean = String(text || '').replace(/[*_#`>|]/g, ' ').replace(/https?:\/\/\S+|#\/\S+/g, '').replace(/\s+/g, ' ').trim();
  if (!clean || !canSpeak()) { resolve(); return; }
  const p = getVoicePrefs();
  const lang = langOf(clean, opts.lang || p.lang);
  const list = voicesFor(lang);
  // the chosen voice, else the most natural one this device has (the list is sorted best first)
  const v = list.find((x) => x.voiceURI === p.voice) || list[0];
  // one sentence at a time: the voice pauses and drops its tone at each full stop, like a person, instead of one long run
  const parts = clean.slice(0, 900).match(/[^.!?।]+[.!?।]*\s*/g) || [clean];
  const utts = parts.map((s) => s.trim()).filter(Boolean).map((s) => {
    const u = new window.SpeechSynthesisUtterance(s);
    u.lang = lang;
    if (v) u.voice = v;
    u.rate = isNaturalVoice(v) ? 1 : 0.94; u.pitch = 1;
    return u;
  });
  let done = false;
  let watch = null;
  const end = () => { if (!done) { done = true; clearInterval(watch); resolve(); } };
  const last = utts[utts.length - 1];
  last.onend = end; utts.forEach((u) => { u.onerror = end; });
  // iPhone web views often never send "end": watch the speaker itself, and finish as soon as it has gone quiet
  let started = false;
  watch = setInterval(() => {
    const busy = !!synth()?.speaking;
    if (busy) started = true;
    else if (started) end();
  }, 200);
  setTimeout(end, Math.min(60000, 4000 + clean.length * 120)); // some web views never fire "end"
  try { synth().cancel(); utts.forEach((u) => synth().speak(u)); } catch { end(); }
});

/* ------------------------------------------------------------------ listening */
const WebRec = () => (typeof window !== 'undefined' ? (window.SpeechRecognition || window.webkitSpeechRecognition) : null);
const isElectron = () => typeof navigator !== 'undefined' && /electron/i.test(navigator.userAgent || '');
let nativePlugin = null;
/**
 * The phone's speech plugin, wrapped in an object. NEVER return or await the plugin itself: a Capacitor plugin answers
 * to every property name, "then" included, so JavaScript takes it for a promise and waits on it forever.
 */
const native = async () => {
  if (!isPhoneApp()) return { plugin: null };
  if (!nativePlugin) { const mod = await import('@capacitor-community/speech-recognition'); nativePlugin = { plugin: mod.SpeechRecognition }; }
  return nativePlugin;
};
// the desktop app has no speech service of its own: it records and turns speech into text on the computer (offlineSpeech.js)
export const canListen = () => isPhoneApp() || (isElectron() ? !!navigator.mediaDevices?.getUserMedia : !!WebRec());
/** "Hey GBT" needs a listener that is always on: the phone and Chrome only (on the desktop it would keep the computer busy). */
export const canWake = () => canListen() && !isElectron();
export const listensOffline = () => !isPhoneApp() && isElectron();

/** Diagnostic lines for the voice code. Off unless this device has localStorage "voiceDebug" = "1" (then they show in the phone's debug log). */
const vlog = (...a) => { try { if (localStorage.getItem('voiceDebug') === '1') console.log('[voice]', ...a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x)))); } catch { /* no console */ } };
let stopCurrent = null;
/** Stop listening now; listen() then resolves with what was heard so far. */
export const stopListening = () => { if (stopCurrent) stopCurrent(); stopOffline(); };

/**
 * Listens once. Resolves with the text ("" when nothing was said). Rejects with a plain message when it cannot listen.
 * onPartial(text) is called while the person is still talking. until(text) → true ends the round at once.
 */
export const listen = async ({ lang = getVoicePrefs().lang, onPartial, maxMs = 15000, quietMs = 1700, until, onStage } = {}) => {
  if (listensOffline()) return listenOffline({ lang, maxMs, quietMs, onStage });
  const { plugin } = await native();
  if (plugin) {
    const ok = await plugin.available().catch(() => ({ available: false }));
    vlog('listen', lang, 'available', ok, 'maxMs', maxMs);
    if (!ok.available) throw new Error('This phone cannot turn speech into text. Type your question instead.');
    let perm = await plugin.checkPermissions().catch(() => ({}));
    if (perm.speechRecognition !== 'granted') perm = await plugin.requestPermissions().catch(() => ({}));
    vlog('permission', perm);
    if (perm.speechRecognition !== 'granted') throw new Error('Allow the microphone and speech recognition for GBT Office in the phone’s Settings.');
    return new Promise((resolve) => {
      let heard = ''; let quiet = null; let finished = false; let handle = null; let stateHandle = null; let began = 0;
      let phoneEnded = false; // the phone ended the round by itself, so nothing of it is still running
      let settled = null; let stopsLeft = 0;
      const finish = async () => {
        if (finished) return;
        finished = true; stopCurrent = null;
        clearTimeout(quiet); clearTimeout(limit);
        if (!phoneEnded) {
          // We are stopping it. The phone then says "stopped" twice: once for the microphone, once when the recognition
          // itself has ended. Starting the next round before the second one crashes the app, so wait for it (2 s at most).
          stopsLeft = 2;
          const done = new Promise((res) => { settled = res; setTimeout(res, 2000); });
          try { await plugin.stop(); } catch { /* already stopped */ }
          await done;
        }
        await new Promise((res) => setTimeout(res, 120));
        try { await handle?.remove?.(); } catch { /* listener gone */ }
        try { await stateHandle?.remove?.(); } catch { /* listener gone */ }
        vlog('round end, heard:', heard);
        resolve(heard.trim());
      };
      const limit = setTimeout(finish, maxMs);
      stopCurrent = finish;
      Promise.resolve(plugin.addListener('partialResults', (d) => {
        const t = d?.matches?.[0] || '';
        if (!t || finished) return;
        vlog('partial:', t);
        heard = t;
        if (onPartial) onPartial(t);
        clearTimeout(quiet);
        if (until && until(t)) { finish(); return; } // the caller has heard all it needs: stop now, do not wait for a pause
        quiet = setTimeout(finish, quietMs); // silence after speech: the person has finished
      })).then((h) => { handle = h; });
      Promise.resolve(plugin.addListener('listeningState', (d) => {
        vlog('state:', d?.status);
        if (d?.status === 'started') { began = Date.now(); return; }
        if (d?.status !== 'stopped') return;
        if (finished) { stopsLeft -= 1; if (stopsLeft <= 0 && settled) settled(); return; }
        // the phone ends a round by itself after a pause: finish at once, so the caller can start the next round.
        // A "stopped" right after the start belongs to the round before.
        if (began && Date.now() - began > 700) { phoneEnded = true; finish(); }
      })).then((h) => { stateHandle = h; }).catch(() => { /* older plugin: no such event */ });
      plugin.start({ language: lang, maxResults: 1, partialResults: true, popup: false }).then(() => vlog('start ok')).catch((e) => { vlog('start failed:', String(e?.message || e)); phoneEnded = true; finish(); });
    });
  }
  const Rec = WebRec();
  if (!Rec) throw new Error('This browser cannot listen. Type your question, or use Chrome or the phone app.');
  return new Promise((resolve, reject) => {
    const r = new Rec();
    r.lang = lang; r.interimResults = true; r.continuous = false; r.maxAlternatives = 1;
    let heard = ''; let finished = false;
    const finish = (err) => { if (finished) return; finished = true; stopCurrent = null; clearTimeout(limit); try { r.stop(); } catch { /* stopped */ } if (err) reject(err); else resolve(heard.trim()); };
    const limit = setTimeout(() => finish(), maxMs);
    stopCurrent = () => finish();
    r.onresult = (e) => { heard = Array.from(e.results).map((x) => x[0].transcript).join(' '); if (onPartial) onPartial(heard); };
    r.onerror = (e) => {
      if (e.error === 'no-speech' || e.error === 'aborted') finish();
      else finish(new Error(e.error === 'not-allowed' || e.error === 'service-not-allowed' ? 'Allow the microphone for this page, then try again.' : 'Could not listen. Check the microphone and the internet, or type your question.'));
    };
    r.onend = () => finish();
    try { r.start(); } catch { finish(new Error('Could not start listening. Try again.')); }
  });
};

/**
 * "Hey GBT, who is in today" → "who is in today". null when the wake word was not said.
 * Phones rarely write "GBT" the same way twice, so this accepts what they really produce:
 * "GBT", "G B T", "G.B.T.", "GPT", "LGBT" (a common mishearing), "jibiti", and in Hindi "जीबीटी", "जी बी टी", "जी भी टी", "जीपीटी".
 */
export const afterWakeWord = (text) => {
  vlog('wake check:', String(text || ''));
  const clean = String(text || '').replace(/[.,!?।॰'"“”-]/g, ' ').replace(/\s+/g, ' ').trim();
  const m = clean.match(/(?:^|\s)(?:[a-z]?g\s?[bpvd]\s?t|jee?\s?[bp]ee?\s?tee?|ji\s?[bp]i\s?ti|ज[ीि]\s?[बभपव][ीि]\s?ट[ीि])(?=\s|$)\s*(.*)$/i);
  return m ? m[1].trim() : null;
};
