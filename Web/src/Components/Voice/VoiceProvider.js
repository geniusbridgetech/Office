import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { voice as api, closeVoiceSession } from './voiceApi';
import { Capacitor } from '@capacitor/core';
import VoiceBar from './VoiceBar';
import { startCallRecording, blobToBase64 } from './recorder';
import { onDisplayNotification } from '../Utils/NotificationService/NotificationService';
import { pretty } from './phone';
import CallScreen from './CallScreen';

/**
 * GBT Cloud Voice softphone inside GBT Office (the same phone as the Cloud Voice app; the team's own
 * calls and meetings are Components/Calls). It only runs for people an Admin gave Cloud Voice to (`enabled`).
 * When the carrier is Telnyx the browser itself is the phone (WebRTC):
 *   1. ask our Api for a phone login (the carrier key never reaches the browser)
 *   2. connect to Telnyx with it
 *   3. dial: sound goes straight between this browser and Telnyx
 *   4. tell our Api what happens (ringing, answered, ended), so the call log is right
 * A call from outside rings here too: the bar shows Answer and Decline, and a ring tone plays.
 * In test mode there is no phone to connect: `mode` is "log" and nothing here runs.
 *
 * usePhone() → { mode, status, error, call, connect, dial, answer, hangup, toggleMute, sendDigit }
 *   status  "off" (test mode) | "connecting" | "ready" | "error"
 *   call    null | { id, to, toName, from, incoming, state: "incoming" | "dialing" | "ringing" | "active" | "ended", since, muted, endedWhy }
 *           `to` is always the other person's number and `from` our company number, also for a call coming in
 */
const PhoneContext = createContext(null);
export const usePhone = () => useContext(PhoneContext);

const CONNECT_TIMEOUT = 15000;

/** Loudspeaker switch: only the iPhone app can choose it (native CallAudio in ios/App/App/AppDelegate.swift). */
const CAN_SPEAKER = (() => { try { return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'ios'; } catch { return false; } })();
const setNativeSpeaker = (on) => (CAN_SPEAKER ? Capacitor.nativePromise('CallAudio', 'setSpeaker', { on }).then((r) => !!r?.speaker).catch(() => null) : Promise.resolve(null));

/** Words for why a call ended without being answered. */
const whyEnded = (cause, wasActive, inbound) => {
  if (wasActive) return 'Call ended';
  if (inbound) return 'Missed call';
  const c = String(cause || '').toUpperCase();
  if (c.includes('CANCEL')) return 'Call ended';
  if (c.includes('BUSY')) return 'Busy';
  if (c.includes('REJECT')) return 'Call declined';
  if (c.includes('UNALLOCATED') || c.includes('INVALID')) return 'Number not in service';
  return 'No answer';
};

/** "3072199340" / "13072199340" → "+13072199340", so the bar shows it like every other number. */
const fullNumber = (raw) => {
  const d = String(raw || '').replace(/\D/g, '');
  if (d.length === 10) return `+1${d}`;
  return d.length >= 7 ? `+${d}` : '';
};

/** A soft two-tone ring, made in the browser (no sound file). Returns the function that stops it. */
const startRing = () => {
  let ctx;
  try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { return () => {}; }
  const burst = () => {
    [0, 0.45].forEach((at) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = at ? 480 : 440;
      g.gain.setValueAtTime(0.0001, ctx.currentTime + at);
      g.gain.exponentialRampToValueAtTime(0.18, ctx.currentTime + at + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + at + 0.4);
      o.connect(g); g.connect(ctx.destination);
      o.start(ctx.currentTime + at); o.stop(ctx.currentTime + at + 0.42);
    });
  };
  burst();
  const timer = setInterval(burst, 2500);
  return () => { clearInterval(timer); try { ctx.close(); } catch { /* already closed */ } };
};

/** `fullScreen`: the call fills the screen (the Calling users' phone app) instead of the small call box. */
export default function VoiceProvider({ enabled, fullScreen = false, children }) {
  const [mode, setMode] = useState(null);       // null until known, then "log" | "webrtc"
  const [status, setStatus] = useState('connecting');
  const [error, setError] = useState('');
  const [call, setCall] = useState(null);

  const audioRef = useRef(null);
  const clientRef = useRef(null);
  const connecting = useRef(null);   // the connect() in progress, so two callers share it
  const isReady = useRef(false);     // the phone is signed in and can dial
  const live = useRef(null);         // { id, idReady?, rtc, reported: Set, wasActive, inbound } for the call in progress
  const stopRing = useRef(() => {});
  const clearTimer = useRef(null);
  const gone = useRef(false);
  // Which incoming calls ring here (from the Cloud Voice server): a Calling user's line only its own number; nobody else rings for it
  const ringFor = useRef({ only: '', skip: [] });
  const recordCalls = useRef(false);

  /** Tell the Api about our call, each step once. `keepalive` lets the last one go out while the tab closes. */
  const report = useCallback((state, extra = {}, keepalive = false) => {
    const l = live.current;
    if (!l || l.reported.has(state)) return;
    l.reported.add(state);
    const send = (id) => {
      if (!id) return;
      const ids = l.rtc?.telnyxIDs || {};
      api('callEvent', { id, state, session_id: ids.telnyxSessionId || undefined, ...extra }, { keepalive });
    };
    // A call coming in gets its id from the Api a moment after it starts ringing
    if (l.id) send(l.id); else if (l.idReady) l.idReady.then(send);
  }, []);

  /** The call is over (any reason): tell the Api, show why for a moment, then clear the bar. */
  const finish = useCallback((cause, failedMessage) => {
    const l = live.current;
    if (!l) return;
    stopRing.current(); stopRing.current = () => {};
    report(failedMessage ? 'failed' : 'ended', { cause: cause || undefined });
    live.current = null;
    // The call's recording goes to the phone server (the call log plays it); a call that never got an id has none
    if (l.rec) {
      const rec = l.rec;
      l.rec = null;
      Promise.all([rec.stop(), l.id ? l.id : (l.idReady || Promise.resolve(null))]).then(async ([blob, id]) => {
        if (!blob || !id || blob.size < 1000) return;
        const data = await blobToBase64(blob);
        await api('uploadCallRecording', { id, mime: blob.type || rec.mime, data }, { keepalive: blob.size < 40000 });
      }).catch(() => { /* the call is still in the log, without its recording */ });
    }
    setCall((c) => (c ? { ...c, state: 'ended', endedWhy: failedMessage || whyEnded(cause, l.wasActive, l.inbound) } : c));
    clearTimeout(clearTimer.current);
    clearTimer.current = setTimeout(() => setCall(null), 3500);
  }, [report]);

  const onNotification = useCallback((n) => {
    if (n?.type === 'userMediaError') { finish('', 'Microphone is blocked. Allow it in the browser and call again.'); return; }
    if (n?.type !== 'callUpdate' || !n.call) return;
    const l = live.current;
    if (!l || n.call !== l.rtc) {
      // Someone is calling one of our numbers
      if (n.call.direction !== 'inbound' || n.call.state !== 'ringing') return;
      // Already on a call: this softphone does not take a second one
      if (l) { try { n.call.hangup(); } catch { /* already gone */ } return; }
      const rtc = n.call;
      const o = rtc.options || {};
      const from = fullNumber(o.remoteCallerNumber);
      const to = fullNumber(o.destinationNumber || o.callerNumber);
      // Not for this phone: let it ring elsewhere (no hang-up, which could end it for the right person)
      const rf = ringFor.current;
      if (to && ((rf.only && to !== rf.only) || rf.skip.includes(to))) return;
      const mine = { id: null, rtc, reported: new Set(), wasActive: false, inbound: true };
      mine.idReady = api('incomingCall', { from_number: from, to_number: to, session_id: rtc.telnyxIDs?.telnyxSessionId || undefined })
        .then((r) => {
          const id = r?.error === 'False' ? r.data.id : null;
          mine.id = id;
          if (id && live.current === mine) setCall((c) => (c ? { ...c, id } : c));
          return id;
        }).catch(() => null);
      live.current = mine;
      clearTimeout(clearTimer.current);
      stopRing.current(); stopRing.current = startRing();
      const name = /^[\d+\s()-]*$/.test(o.remoteCallerName || '') ? '' : String(o.remoteCallerName).slice(0, 60);
      setCall({ id: null, to: from, toName: name, from: to, incoming: true, state: 'incoming', since: null, muted: false, held: false, endedWhy: '' });
      // Not looking at the app (another tab, window or app in front): a system pop-up says who is calling
      if (document.visibilityState !== 'visible' || !document.hasFocus()) {
        onDisplayNotification({ title: 'Incoming call', body: `${name || pretty(from) || 'Unknown caller'}${to ? ` · to ${pretty(to)}` : ''}`, data: { type: 'incoming_call' } }, { urgent: true });
      }
      return;
    }
    const s = n.call.state;
    if (s === 'ringing' || s === 'early') { report('ringing'); setCall((c) => (c && c.state === 'dialing' ? { ...c, state: 'ringing' } : c)); }
    else if (s === 'active') {
      if (!l.wasActive) {
        l.wasActive = true; stopRing.current(); stopRing.current = () => {}; report('answered');
        // Record the call when Cloud Voice Settings say so (both voices, this device)
        if (recordCalls.current && !l.rec) l.rec = startCallRecording(n.call, audioRef.current);
        const recording = !!l.rec;
        setCall((c) => (c ? { ...c, state: 'active', since: Date.now(), recording } : c));
      }
    } else if (s === 'hangup' || s === 'destroy') {
      // The carrier's own reason goes to the Api too ("USER_BUSY 486 Busy Here"), so a refused call can be explained
      const sip = [n.call.sipCode, n.call.sipReason].filter(Boolean).join(' ');
      finish([n.call.cause, sip].filter(Boolean).join(' '));
    }
  }, [finish, report]);

  /** Connect the phone (or reuse the connection). Resolves true when ready to dial. */
  const connect = useCallback(() => {
    if (clientRef.current && isReady.current) return Promise.resolve(true);
    if (connecting.current) return connecting.current;
    const attempt = (async () => {
      setStatus('connecting'); setError('');
      const r = await api('getVoiceToken', {});
      if (gone.current) return false;
      if (r?.error !== 'False') { setMode((m) => m || 'webrtc'); setStatus('error'); setError(r?.message || 'Could not connect the phone'); return false; }
      setMode(r.data.mode);
      ringFor.current = { only: r.data.only_number || '', skip: Array.isArray(r.data.skip_numbers) ? r.data.skip_numbers : [] };
      recordCalls.current = !!r.data.record;
      if (r.data.mode !== 'webrtc') { setStatus('off'); return false; }

      // The phone engine is only downloaded when a real carrier is in use
      const { TelnyxRTC } = await import('@telnyx/webrtc');
      if (gone.current) return false;
      isReady.current = false;
      try { clientRef.current?.disconnect(); } catch { /* already closed */ }
      const client = new TelnyxRTC({ login_token: r.data.token });
      clientRef.current = client;
      client.remoteElement = audioRef.current;

      return new Promise((resolve) => {
        let settled = false;
        const settle = (ok, message) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          if (gone.current) return resolve(false);
          isReady.current = ok;
          setStatus(ok ? 'ready' : 'error');
          setError(ok ? '' : message);
          resolve(ok);
        };
        const timer = setTimeout(() => settle(false, 'The phone service did not answer. Check your internet and try again.'), CONNECT_TIMEOUT);
        client.on('telnyx.ready', () => settle(true));
        client.on('telnyx.error', () => {
          settle(false, 'The phone could not sign in to the phone service.');
          if (clientRef.current === client && !live.current) { isReady.current = false; setStatus('error'); setError('The phone lost its connection.'); }
        });
        client.on('telnyx.socket.close', () => {
          if (clientRef.current !== client || gone.current) return;
          isReady.current = false;
          if (live.current) finish('', 'The connection was lost.');
          setStatus('error'); setError('The phone lost its connection.');
        });
        client.on('telnyx.notification', onNotification);
        client.connect();
      });
    })().catch(() => { if (!gone.current) { setStatus('error'); setError('Could not start the phone on this browser.'); } return false; })
      .finally(() => { connecting.current = null; });
    connecting.current = attempt;
    return attempt;
  }, [finish, onNotification]);

  // Connect once when the signed-in app opens; hang up and disconnect when it closes (sign out, tab closed)
  const connectRef = useRef(connect);
  connectRef.current = connect;
  useEffect(() => {
    if (!enabled) { setStatus('off'); return undefined; }
    gone.current = false;
    connectRef.current();
    const onLeave = () => {
      const l = live.current;
      if (!l) return;
      try { l.rtc?.hangup(); } catch { /* closing anyway */ }
      report('ended', {}, true);
    };
    window.addEventListener('pagehide', onLeave);
    return () => {
      gone.current = true;
      window.removeEventListener('pagehide', onLeave);
      onLeave();
      stopRing.current();
      clearTimeout(clearTimer.current);
      try { clientRef.current?.disconnect(); } catch { /* already closed */ }
      clientRef.current = null;
      isReady.current = false;
      closeVoiceSession();
    };
  }, [report, enabled]);

  /** Dial a call the Api has already accepted (startCall): { id, to, from, toName, client_state }. */
  const dial = useCallback(async ({ id, to, from, toName, client_state }) => {
    if (live.current) return { ok: false, message: 'You are already on a call.' };
    clearTimeout(clearTimer.current);
    live.current = { id, rtc: null, reported: new Set(), wasActive: false, inbound: false };
    setCall({ id, to, toName, from, incoming: false, state: 'dialing', since: null, muted: false, held: false, endedWhy: '' });
    if (!(await connect())) { finish('', 'The phone is not connected.'); return { ok: false, message: 'The phone is not connected. Try again in a moment.' }; }
    try {
      const rtc = clientRef.current.newCall({ destinationNumber: to, callerNumber: from, clientState: client_state, audio: true, video: false, remoteElement: audioRef.current });
      if (live.current?.id === id) live.current.rtc = rtc;
      return { ok: true };
    } catch {
      finish('', 'The call could not be started.');
      return { ok: false, message: 'The call could not be started.' };
    }
  }, [connect, finish]);

  /** Pick up the call that is ringing. The browser asks for the microphone the first time. */
  const answer = useCallback(() => {
    const l = live.current;
    if (!l?.inbound || l.wasActive || l.answering) return;
    l.answering = true;
    stopRing.current(); stopRing.current = () => {};
    setCall((c) => (c && c.state === 'incoming' ? { ...c, state: 'dialing' } : c));
    try { l.rtc.answer({ remoteElement: audioRef.current }); } catch { finish('', 'The call could not be answered.'); }
  }, [finish]);

  const hangup = useCallback(() => {
    const l = live.current;
    if (!l) return;
    try { l.rtc?.hangup(); } catch { /* already gone */ }
    finish(l.inbound && !l.wasActive ? 'DECLINED' : 'ORIGINATOR_CANCEL');
  }, [finish]);

  const toggleMute = useCallback(() => {
    const rtc = live.current?.rtc;
    if (!rtc) return;
    setCall((c) => {
      if (!c) return c;
      try { if (c.muted) rtc.unmuteAudio(); else rtc.muteAudio(); } catch { return c; }
      return { ...c, muted: !c.muted };
    });
  }, []);

  /** Keypad tones during a call ("press 1 for sales"). */
  const sendDigit = useCallback((digit) => {
    if (!/^[0-9*#]$/.test(digit)) return;
    try { live.current?.rtc?.dtmf(digit); } catch { /* call ended */ }
  }, []);

  /** Put the other person on hold (they hear nothing) and back. */
  const toggleHold = useCallback(async () => {
    const l = live.current;
    if (!l?.rtc || !l.wasActive) return;
    const holdNow = !l.held;
    try {
      if (holdNow) await l.rtc.hold(); else await l.rtc.unhold();
      l.held = holdNow;
      setCall((c) => (c ? { ...c, held: holdNow } : c));
    } catch { /* the call ended, or the carrier refused: nothing changes */ }
  }, []);

  /** Loudspeaker on / off (iPhone app). Every call starts on the earpiece. */
  const [speaker, setSpeaker] = useState(false);
  const toggleSpeaker = useCallback(async () => {
    const want = !speaker;
    const got = await setNativeSpeaker(want);
    if (got !== null) setSpeaker(got);
  }, [speaker]);
  const callGone = !call;
  useEffect(() => { if (callGone && speaker) { setSpeaker(false); setNativeSpeaker(false); } }, [callGone, speaker]);

  const value = useMemo(() => ({ mode, status, error, call, connect, dial, answer, hangup, toggleMute, toggleHold, speaker, canSpeaker: CAN_SPEAKER, toggleSpeaker, sendDigit }),
    [mode, status, error, call, connect, dial, answer, hangup, toggleMute, toggleHold, speaker, toggleSpeaker, sendDigit]);

  return (
    <PhoneContext.Provider value={value}>
      {children}
      {/* The other person's voice plays here */}
      <audio ref={audioRef} autoPlay aria-hidden="true" className="hidden" />
      {call && (fullScreen ? <CallScreen /> : <VoiceBar />)}
    </PhoneContext.Provider>
  );
}
