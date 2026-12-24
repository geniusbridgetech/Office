import { Capacitor, registerPlugin } from '@capacitor/core';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import SocketContext from '../context/SocketContext';
import { useToast } from '../context/ToastContext';
import Backend from '../Backend/Backend';
import { loopSound, playSound } from '../Sound/SoundManager';
import CallScreen from './CallScreen';
import { getPrefs, setPrefs, micConstraints, camConstraints } from '../Utils/Prefs/prefs';
import IncomingCall from './IncomingCall';
import { onDisplayNotification } from '../Utils/NotificationService/NotificationService';

/**
 * Voice / video calls and meetings for the whole app.
 * One browser-to-browser connection per pair of people (WebRTC). Each connection has one audio and
 * one video slot; mic, camera and screen sharing only swap the track in a slot, so toggling never
 * needs a reconnect. The person who joins later starts the connection to everyone already there.
 */
export const CallContext = createContext(null);
export const useCalls = () => useContext(CallContext);

const me = () => {
  let u = {};
  try { u = JSON.parse(localStorage.getItem('userdata') || '{}'); } catch (e) { /* ignore */ }
  return { id: Number(localStorage.getItem('id') || u.id || 0), name: localStorage.getItem('name') || u.name || localStorage.getItem('username') || 'Me' };
};
// The iPhone app's full-screen call screen (CallKit, ios/App/App/AppDelegate.swift VoipCalls)
const IOS_APP = (() => { try { return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'ios'; } catch { return false; } })();
const VoipPlugin = IOS_APP ? registerPlugin('VoipCalls') : null;
const voip = (method, data = {}) => (IOS_APP ? VoipPlugin[method](data).catch(() => null) : Promise.resolve(null));

const emitAck = (socket, event, data, timeout = 15000) => new Promise((resolve) => {
  const t = setTimeout(() => resolve({ ok: false, message: 'No answer from the server' }), timeout);
  socket.emit(event, data, (res) => { clearTimeout(t); resolve(res || { ok: false }); });
});

export default function CallProvider({ children }) {
  const socket = useContext(SocketContext);
  const toast = useToast();
  const [incoming, setIncoming] = useState(null);
  const [call, setCall] = useState(null); // { id, kind, title, conversation_id, meeting_code, is_group, host_id, started_at, answered }
  const [people, setPeople] = useState({}); // userId -> { id, name, muted, camera, screen, hand, stream, speaking, conn }
  const [local, setLocal] = useState({ stream: null, muted: false, camera: false, screen: false, hand: false, speaking: false });
  const [chat, setChat] = useState([]);
  const [reactions, setReactions] = useState([]);
  const [knocks, setKnocks] = useState([]); // host: people asking to join my meeting [{ id, name, guest }]
  const [admission, setAdmission] = useState(null); // me, asking to join: { code, status: 'admitted' | 'denied', message }
  const [ask, setAsk] = useState(null); // the host asked me to unmute / turn my camera on: { kind: 'unmute' | 'video', by }
  const [minimized, setMinimized] = useState(false);

  const peers = useRef(new Map());
  const callRef = useRef(null);
  const iceRef = useRef([{ urls: 'stun:stun.l.google.com:19302' }]);
  const micRef = useRef(null);
  const camRef = useRef(null);
  const screenRef = useRef(null);
  const localStreamRef = useRef(new MediaStream());
  const stopRing = useRef(() => {});
  const audioCtx = useRef(null);
  const meterTimer = useRef(null);

  const patchPerson = useCallback((id, fields) => setPeople((p) => ({ ...p, [id]: { ...(p[id] || { id }), ...fields } })), []);
  const ring = (type) => { stopRing.current(); stopRing.current = type ? loopSound(type) : () => {}; };

  // ---------- local media ----------
  const rebuildLocalStream = () => {
    const s = new MediaStream();
    if (micRef.current) s.addTrack(micRef.current);
    const v = screenRef.current || camRef.current;
    if (v) s.addTrack(v);
    localStreamRef.current = s;
    setLocal((l) => ({ ...l, stream: s }));
  };
  const currentVideo = () => screenRef.current || camRef.current || null;
  const forEachSender = (kind, fn) => peers.current.forEach(({ pc }) => pc.getTransceivers().forEach((t) => {
    if (t.receiver?.track?.kind === kind && t.direction !== 'stopped') fn(t.sender, t);
  }));
  // Put my mic / camera / screen on each connection. Only while that connection is not in the middle of a
  // negotiation, and only when the track really changes: changing the track while an offer/answer is being
  // applied crashes the page in Chromium's WebRTC (renderer CHECK "source == nullptr" in SetVideoSend,
  // the desktop app crash with 3+ people, where re-negotiations happen often). Waits for "stable" otherwise.
  const wantTrack = (kind) => (kind === 'audio' ? micRef.current : currentVideo()) || null;
  const syncSenders = (peer) => {
    const { pc } = peer;
    if (pc.signalingState !== 'stable') { peer.syncLater = true; return; } // done in onsignalingstatechange
    if (peer.syncing) { peer.syncLater = true; return; }
    peer.syncLater = false;
    const jobs = [];
    pc.getTransceivers().forEach((t) => {
      const kind = t.receiver?.track?.kind;
      if (!kind || t.direction === 'stopped' || t.currentDirection === 'stopped') return;
      const want = wantTrack(kind);
      if (t.sender.track !== want) jobs.push(t.sender.replaceTrack(want).catch(() => {}));
    });
    if (!jobs.length) return;
    peer.syncing = true;
    Promise.all(jobs).finally(() => { peer.syncing = false; if (peer.syncLater && pc.signalingState !== 'closed') syncSenders(peer); });
  };
  const syncAll = () => peers.current.forEach((peer) => syncSenders(peer));
  const pushVideo = syncAll;
  const pushAudio = syncAll;

  const getMic = async (deviceId) => {
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: micConstraints(deviceId) }); // saved microphone, gain and noise settings (Preferences)
      return s.getAudioTracks()[0];
    } catch (e) {
      toast.warning('Microphone not available — others will not hear you');
      return null;
    }
  };
  const getCam = async (deviceId) => {
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: camConstraints(deviceId, { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 24 } }) });
      return s.getVideoTracks()[0];
    } catch (e) {
      toast.warning('Camera not available');
      return null;
    }
  };

  // ---------- speaking indicator ----------
  const meters = useRef(new Map());
  const watchLevel = (key, stream) => {
    try {
      const track = stream?.getAudioTracks?.()[0];
      if (!track) return;
      audioCtx.current = audioCtx.current || new (window.AudioContext || window.webkitAudioContext)();
      const src = audioCtx.current.createMediaStreamSource(new MediaStream([track]));
      const an = audioCtx.current.createAnalyser();
      an.fftSize = 512;
      src.connect(an);
      meters.current.set(key, { an, data: new Uint8Array(an.fftSize), track });
    } catch (e) { /* not critical */ }
  };
  useEffect(() => {
    if (!call) return undefined;
    meterTimer.current = setInterval(() => {
      meters.current.forEach((m, key) => {
        if (m.track.readyState === 'ended') return;
        m.an.getByteTimeDomainData(m.data);
        let sum = 0;
        for (let i = 0; i < m.data.length; i++) { const v = (m.data[i] - 128) / 128; sum += v * v; }
        const speaking = Math.sqrt(sum / m.data.length) > 0.04;
        if (key === 'me') setLocal((l) => (l.speaking === speaking ? l : { ...l, speaking }));
        else setPeople((p) => (p[key] && p[key].speaking !== speaking ? { ...p, [key]: { ...p[key], speaking } } : p));
      });
    }, 300);
    return () => clearInterval(meterTimer.current);
  }, [call?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- upload size ----------
  // Everyone sends their camera separately to every other person, so each new person adds one more upload and
  // one more video encode on every computer. Keep the total about the same: smaller, lighter video as the meeting grows.
  const videoLimits = (count) => {
    if (count <= 2) return { maxBitrate: 1500000, scaleResolutionDownBy: 1, maxFramerate: 24 };
    if (count <= 4) return { maxBitrate: 600000, scaleResolutionDownBy: 1.5, maxFramerate: 20 };
    if (count <= 6) return { maxBitrate: 350000, scaleResolutionDownBy: 2, maxFramerate: 15 };
    if (count <= 9) return { maxBitrate: 220000, scaleResolutionDownBy: 3, maxFramerate: 12 };
    return { maxBitrate: 150000, scaleResolutionDownBy: 4, maxFramerate: 10 };
  };
  const applyLimits = () => {
    const count = peers.current.size + 1;
    const lim = videoLimits(count);
    forEachSender('video', (sender) => {
      const track = sender.track;
      // a shared screen stays sharp (fewer frames instead of fewer pixels)
      const want = track && track === screenRef.current ? { maxBitrate: Math.max(lim.maxBitrate * 2, 500000), scaleResolutionDownBy: 1, maxFramerate: 8 } : lim;
      try {
        const prm = sender.getParameters();
        if (!prm.encodings?.length) return; // not negotiated yet: done again once connected
        let changed = false;
        prm.encodings.forEach((e) => Object.entries(want).forEach(([k, v]) => { if (e[k] !== v) { e[k] = v; changed = true; } }));
        if (changed) sender.setParameters(prm).catch(() => {});
      } catch (e) { /* older browsers: full size */ }
    });
  };

  // ---------- connections ----------
  const signal = (to, data) => socket?.emit('call_signal', { call_id: callRef.current?.id, to, data });

  const ensurePeer = useCallback((uid, initiator) => {
    if (peers.current.has(uid)) return peers.current.get(uid);
    const pc = new RTCPeerConnection({ iceServers: iceRef.current });
    const peer = { pc, polite: me().id > uid, makingOffer: false, ignoreOffer: false, stream: new MediaStream() };
    peers.current.set(uid, peer);
    if (initiator) {
      pc.addTransceiver('audio', { direction: 'sendrecv', streams: [localStreamRef.current] });
      pc.addTransceiver('video', { direction: 'sendrecv', streams: [localStreamRef.current] });
      syncSenders(peer);
    }
    pc.onsignalingstatechange = () => { if (pc.signalingState === 'stable' && peer.syncLater) syncSenders(peer); };
    pc.ontrack = (e) => {
      if (!peer.stream.getTracks().includes(e.track)) peer.stream.addTrack(e.track);
      const s = new MediaStream(peer.stream.getTracks());
      peer.stream = s;
      if (e.track.kind === 'audio') watchLevel(uid, s);
      patchPerson(uid, { stream: s });
    };
    pc.onicecandidate = ({ candidate }) => { if (candidate) signal(uid, { candidate }); };
    pc.onnegotiationneeded = async () => {
      try {
        peer.makingOffer = true;
        await pc.setLocalDescription();
        signal(uid, { description: pc.localDescription });
      } catch (e) { /* retried on next change */ } finally { peer.makingOffer = false; }
    };
    pc.onconnectionstatechange = () => {
      const st = pc.connectionState;
      patchPerson(uid, { conn: st });
      clearTimeout(peer.iceTimer);
      if (st === 'connected') applyLimits();
      // "disconnected" often fixes itself within seconds (busy computer or network): restart only if it stays
      if (st === 'failed') pc.restartIce?.();
      else if (st === 'disconnected') peer.iceTimer = setTimeout(() => { if (pc.connectionState === 'disconnected') pc.restartIce?.(); }, 6000);
    };
    return peer;
  }, [patchPerson]); // eslint-disable-line react-hooks/exhaustive-deps

  const onSignal = useCallback(async ({ call_id, from, data }) => {
    if (!callRef.current || call_id !== callRef.current.id) return;
    const peer = ensurePeer(from, false);
    const { pc } = peer;
    try {
      if (data.description) {
        const collision = data.description.type === 'offer' && (peer.makingOffer || pc.signalingState !== 'stable');
        peer.ignoreOffer = !peer.polite && collision;
        if (peer.ignoreOffer) return;
        await pc.setRemoteDescription(data.description);
        if (data.description.type === 'offer') {
          // Answering side: send our mic / camera in the slots the other person opened
          pc.getTransceivers().forEach((t) => {
            const kind = t.receiver?.track?.kind;
            if (!kind) return;
            if (t.direction === 'recvonly' || t.direction === 'inactive') t.direction = 'sendrecv';
            if (!peer.streamsSet) { try { t.sender.setStreams?.(localStreamRef.current); } catch (e) { /* older browsers */ } }
          });
          peer.streamsSet = true;
          peer.syncLater = true; // my tracks go on once this answer is applied (state "stable")
          await pc.setLocalDescription();
          signal(from, { description: pc.localDescription });
          syncSenders(peer);
        }
      } else if (data.candidate) {
        try { await pc.addIceCandidate(data.candidate); } catch (e) { if (!peer.ignoreOffer) throw e; }
      }
    } catch (e) {
      console.warn('[call] signal error', e);
    }
  }, [ensurePeer]); // eslint-disable-line react-hooks/exhaustive-deps

  const dropPeer = (uid, keepPerson = false) => {
    const p = peers.current.get(uid);
    if (p) { clearTimeout(p.iceTimer); try { p.pc.close(); } catch (e) { /* ignore */ } peers.current.delete(uid); }
    meters.current.delete(uid);
    if (!keepPerson) setPeople((prev) => { const n = { ...prev }; delete n[uid]; return n; });
    applyLimits(); // fewer people: bigger video again
  };

  const cleanup = useCallback((reason) => {
    ring(null);
    peers.current.forEach(({ pc, iceTimer }) => { clearTimeout(iceTimer); try { pc.close(); } catch (e) { /* ignore */ } });
    peers.current.clear();
    meters.current.clear();
    [micRef, camRef, screenRef].forEach((r) => { r.current?.stop(); r.current = null; });
    localStreamRef.current = new MediaStream();
    callRef.current = null;
    setCall(null);
    setPeople({});
    setLocal({ stream: null, muted: false, camera: false, screen: false, hand: false, speaking: false });
    setAsk(null);
    setKnocks([]);
    setChat([]);
    setMinimized(false);
    if (reason) playSound('callend', { force: true });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- entering a call ----------
  const begin = async (res, { video, startMuted = false }) => {
    if (res.iceServers) iceRef.current = res.iceServers;
    const c = res.call;
    callRef.current = { ...c, sid: socket.id, rejoinWith: res.meeting ? { event: 'meeting_join', data: { code: res.meeting.code } } : { event: 'call_join', data: { call_id: c.id } } };
    setCall({ ...c, answered: c.participants.length > 1, meeting: res.meeting || null });
    setMinimized(false);
    // Everyone already in the call: I start the connection to each of them
    const mine = me().id;
    const others = c.participants.filter((p) => p.id !== mine);
    setPeople(Object.fromEntries(others.map((p) => [p.id, { ...p }])));
    others.forEach((p) => ensurePeer(p.id, true));
    socket.emit('call_media', { call_id: c.id, muted: startMuted || !micRef.current, camera: !!camRef.current, screen: false });
    if (!others.length) ring('calling');
    return true;
  };

  const prepareMedia = async ({ video, mic = true, camDevice, micDevice }) => {
    micRef.current = mic ? await getMic(micDevice) : null;
    camRef.current = video ? await getCam(camDevice) : null;
    rebuildLocalStream();
    if (micRef.current) watchLevel('me', new MediaStream([micRef.current]));
    setLocal((l) => ({ ...l, muted: !micRef.current, camera: !!camRef.current }));
  };

  /** Preferences → Audio and video → "Join calls with my microphone off". */
  const muteOnJoin = () => {
    if (!getPrefs().joinMuted || !micRef.current) return false;
    micRef.current.enabled = false;
    setLocal((l) => ({ ...l, muted: true }));
    return true;
  };

  const busy = () => { if (callRef.current) { toast.warning('You are already in a call'); return true; } return false; };

  /** Call everyone in a chat. kind: 'audio' | 'video' */
  const startCall = useCallback(async (conversation, kind = 'audio') => {
    if (!socket || busy()) return;
    if (!navigator.mediaDevices?.getUserMedia) return toast.error('Calls need a browser with camera / microphone support (Chrome, Edge, Safari)');
    await prepareMedia({ video: kind === 'video' });
    const res = await emitAck(socket, 'call_start', { conversation_id: conversation.id, kind });
    if (!res.ok) { cleanup(); return toast.error(res.message || 'Could not start the call'); }
    await begin(res, { video: kind === 'video', startMuted: muteOnJoin() });
  }, [socket]); // eslint-disable-line react-hooks/exhaustive-deps

  const acceptIncoming = useCallback(async (withVideo) => {
    const inc = incoming;
    if (!inc || !socket) return;
    setIncoming(null);
    ring(null);
    await prepareMedia({ video: withVideo });
    const res = await emitAck(socket, 'call_join', { call_id: inc.call_id });
    if (!res.ok) { cleanup(); return toast.error(res.message || 'This call has ended'); }
    await begin(res, { video: withVideo, startMuted: muteOnJoin() });
  }, [incoming, socket]); // eslint-disable-line react-hooks/exhaustive-deps

  const declineIncoming = useCallback(() => {
    if (!incoming) return;
    socket?.emit('call_decline', { call_id: incoming.call_id });
    setIncoming(null);
    ring(null);
  }, [incoming, socket]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Join a meeting by its code. opts: { mic, camera, micDevice, camDevice } from the lobby */
  const joinMeeting = useCallback(async (code, opts = {}) => {
    if (!socket || busy()) return false;
    await prepareMedia({ video: opts.camera !== false, mic: true, camDevice: opts.camDevice, micDevice: opts.micDevice });
    if (opts.mic === false && micRef.current) { micRef.current.enabled = false; setLocal((l) => ({ ...l, muted: true })); }
    let res = await emitAck(socket, 'meeting_join', { code });
    // the connection was not signed in yet (the page just opened): wait a moment and try once more
    if (!res.ok && /sign in again/i.test(res.message || '')) { await new Promise((r) => setTimeout(r, 2000)); res = await emitAck(socket, 'meeting_join', { code }); }
    // a guest before the host is in: the lobby waits and tries again by itself (no error)
    if (!res.ok && res.code === 'not_started' && opts.waitForHost) { cleanup(); return 'not_started'; }
    // the meeting is on: the host has to let me in first (the lobby waits for meeting_admitted)
    if (!res.ok && res.code === 'knock') { cleanup(); setAdmission(null); return 'knock'; }
    if (!res.ok) { cleanup(); toast.error(res.message || 'Could not join'); return false; }
    await begin(res, { video: opts.camera !== false, startMuted: opts.mic === false });
    setKnocks(res.waiting || []);
    ring(null);
    return true;
  }, [socket]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Join a group call that is already running in a chat */
  const joinCall = useCallback(async (callId, kind = 'audio') => {
    if (!socket || busy()) return;
    await prepareMedia({ video: kind === 'video' });
    const res = await emitAck(socket, 'call_join', { call_id: callId });
    if (!res.ok) { cleanup(); return toast.error(res.message || 'This call has ended'); }
    await begin(res, { video: kind === 'video', startMuted: muteOnJoin() });
  }, [socket]); // eslint-disable-line react-hooks/exhaustive-deps

  const leave = useCallback(() => {
    if (callRef.current) socket?.emit('call_leave', { call_id: callRef.current.id });
    cleanup('left');
  }, [socket, cleanup]);

  // ---------- controls ----------
  const sendMedia = (fields) => callRef.current && socket?.emit('call_media', { call_id: callRef.current.id, ...fields });

  const toggleMic = useCallback(async () => {
    if (!micRef.current) {
      micRef.current = await getMic();
      if (!micRef.current) return;
      rebuildLocalStream();
      pushAudio();
      watchLevel('me', new MediaStream([micRef.current]));
      setLocal((l) => ({ ...l, muted: false }));
      return sendMedia({ muted: false });
    }
    const muted = micRef.current.enabled;
    micRef.current.enabled = !muted;
    setLocal((l) => ({ ...l, muted }));
    sendMedia({ muted });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const toggleCamera = useCallback(async () => {
    if (camRef.current) {
      camRef.current.stop(); // camera light goes off
      camRef.current = null;
      rebuildLocalStream();
      pushVideo();
      setLocal((l) => ({ ...l, camera: false }));
      return sendMedia({ camera: false });
    }
    camRef.current = await getCam();
    if (!camRef.current) return;
    facingRef.current = 'user';
    rebuildLocalStream();
    pushVideo();
    setLocal((l) => ({ ...l, camera: true, facing: 'user' }));
    sendMedia({ camera: true });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const stopScreen = () => {
    screenRef.current?.stop();
    screenRef.current = null;
    rebuildLocalStream();
    pushVideo();
    setLocal((l) => ({ ...l, screen: false }));
    sendMedia({ screen: false });
  };
  const toggleScreen = useCallback(async () => {
    if (screenRef.current) return stopScreen();
    if (!navigator.mediaDevices?.getDisplayMedia) return toast.error('Screen sharing is not supported on this device');
    try {
      const s = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: 15 } }, audio: false });
      const t = s.getVideoTracks()[0];
      t.contentHint = 'detail';
      t.onended = () => stopScreen();
      screenRef.current = t;
      rebuildLocalStream();
      pushVideo();
      setLocal((l) => ({ ...l, screen: true }));
      sendMedia({ screen: true });
    } catch (e) {
      if (e?.name !== 'NotAllowedError') toast.error('Could not share the screen');
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const toggleHand = useCallback(() => setLocal((l) => { sendMedia({ hand: !l.hand }); return { ...l, hand: !l.hand }; }), []); // eslint-disable-line react-hooks/exhaustive-deps
  const sendReaction = useCallback((emoji) => callRef.current && socket?.emit('call_reaction', { call_id: callRef.current.id, emoji }), [socket]);
  const sendChat = useCallback((text) => callRef.current && socket?.emit('call_chat', { call_id: callRef.current.id, text }), [socket]);
  const hostAction = useCallback(async (action, target) => {
    if (!callRef.current) return;
    const r = await emitAck(socket, 'call_host_action', { call_id: callRef.current.id, action, target });
    if (!r.ok) toast.error(r.message || 'Not allowed');
    else if (action.startsWith('ask_')) toast.success('Request sent');
  }, [socket]); // eslint-disable-line react-hooks/exhaustive-deps

  // Asking to join: give up waiting
  const cancelKnock = useCallback((code) => { socket?.emit('meeting_knock_cancel', { code }); }, [socket]);
  // Host: let someone in, or not
  const admit = useCallback(async (id, yes) => {
    if (!callRef.current) return;
    setKnocks((k) => k.filter((x) => x.id !== id));
    const r = await emitAck(socket, 'call_host_action', { call_id: callRef.current.id, action: yes ? 'admit' : 'deny', target: id });
    if (!r.ok) toast.info(r.message || 'Not allowed');
  }, [socket]); // eslint-disable-line react-hooks/exhaustive-deps

  const switchDevice = useCallback(async (kind, deviceId) => {
    if (kind === 'audioinput') {
      const t = await getMic(deviceId);
      if (!t) return;
      setPrefs({ micId: deviceId }); // the next call starts with it too
      const wasMuted = micRef.current && !micRef.current.enabled;
      micRef.current?.stop();
      micRef.current = t;
      if (wasMuted) t.enabled = false;
      rebuildLocalStream();
      pushAudio();
      meters.current.delete('me');
      watchLevel('me', new MediaStream([t]));
    } else if (kind === 'videoinput') {
      if (!camRef.current) return;
      const t = await getCam(deviceId);
      if (!t) return;
      setPrefs({ camId: deviceId });
      camRef.current.stop();
      camRef.current = t;
      rebuildLocalStream();
      pushVideo();
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Phone app: front / back camera
  const facingRef = useRef('user');
  const flipCamera = useCallback(async () => {
    if (!camRef.current) return;
    const next = facingRef.current === 'user' ? 'environment' : 'user';
    camRef.current.stop(); // a phone opens one camera at a time
    let t = null;
    try {
      const st = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { exact: next }, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 24 } } });
      t = st.getVideoTracks()[0];
      facingRef.current = next;
    } catch (e) { t = await getCam(); } // no other camera: back to the one we had
    camRef.current = t;
    if (!t) { setLocal((l) => ({ ...l, camera: false, facing: 'user' })); rebuildLocalStream(); pushVideo(); return sendMedia({ camera: false }); }
    rebuildLocalStream();
    pushVideo();
    setLocal((l) => ({ ...l, facing: facingRef.current }));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- a call that rang while the app was closed ----------
  // Opened from a call notification, or brought back to the screen: ask the server who is still ringing me.
  // Answer in the notification goes straight into the call.
  const leaveRef = useRef(null);
  leaveRef.current = leave;
  const autoAnswer = useRef(null);
  const voipAnswered = useRef(new Set()); // calls answered on the iPhone's own call screen (CallKit)
  useEffect(() => {
    if (!socket) return undefined;
    const check = async () => {
      if (callRef.current) return;
      // Answer pressed on the iPhone's call screen while the app was closed
      const a = await voip('takeAnswer');
      if (a?.call_id) {
        voipAnswered.current.add(a.call_id);
        try { sessionStorage.setItem('gbtCallFromPush', JSON.stringify({ id: a.call_id, answer: true, at: Date.now() })); } catch { /* ignore */ }
      }
      let fromPush = null;
      try { fromPush = JSON.parse(sessionStorage.getItem('gbtCallFromPush') || 'null'); } catch { /* ignore */ }
      if (fromPush && Date.now() - fromPush.at > 60000) fromPush = null;
      const res = await emitAck(socket, 'call_pending', {}, 8000);
      const list = res?.ok ? res.calls || [] : [];
      const d = (fromPush && list.find((x) => x.call_id === fromPush.id)) || list[0];
      if (fromPush) sessionStorage.removeItem('gbtCallFromPush');
      if (!d || callRef.current) {
        if (fromPush && !d) toast.info('This call has ended');
        return;
      }
      if (fromPush?.answer && fromPush.id === d.call_id) autoAnswer.current = { id: d.call_id, video: d.kind === 'video' };
      setIncoming((cur) => {
        if (cur?.call_id === d.call_id) return cur;
        if (!autoAnswer.current) ring('ring');
        return d;
      });
    };
    const onVis = () => { if (document.visibilityState === 'visible') check(); };
    // the iPhone's call screen: Answer while the app runs, or hung up there
    const subs = [];
    if (IOS_APP) {
      Promise.resolve(VoipPlugin.addListener('answer', () => check())).then((h) => subs.push(h)).catch(() => {});
      Promise.resolve(VoipPlugin.addListener('ended', ({ call_id: id }) => {
        if (callRef.current?.id === id) leaveRef.current?.();
        setIncoming((inc) => { if (inc?.call_id === id) { ring(null); return null; } return inc; });
      })).then((h) => subs.push(h)).catch(() => {});
    }
    socket.on('connect', check);
    window.addEventListener('gbt-call-check', check);
    document.addEventListener('visibilitychange', onVis);
    if (socket.connected) check();
    return () => { socket.off('connect', check); window.removeEventListener('gbt-call-check', check); document.removeEventListener('visibilitychange', onVis); subs.forEach((h) => h?.remove?.()); };
  }, [socket]); // eslint-disable-line react-hooks/exhaustive-deps
  // The iPhone's call screen goes away with the call: when it ends here, or when the app shows the ringing itself
  const lastIds = useRef({ call: null, incoming: null });
  useEffect(() => {
    if (!IOS_APP) return;
    const was = lastIds.current;
    if (was.call && was.call !== call?.id) { voip('end', { call_id: was.call }); voipAnswered.current.delete(was.call); }
    if (was.incoming && was.incoming !== incoming?.call_id && !voipAnswered.current.has(was.incoming)) voip('end', { call_id: was.incoming });
    if (incoming?.call_id && document.visibilityState === 'visible' && !voipAnswered.current.has(incoming.call_id)) voip('end', { call_id: incoming.call_id });
    lastIds.current = { call: call?.id || null, incoming: incoming?.call_id || null };
  }, [call?.id, incoming?.call_id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (incoming && autoAnswer.current?.id === incoming.call_id) {
      const { video } = autoAnswer.current;
      autoAnswer.current = null;
      acceptIncoming(video);
    }
  }, [incoming]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- server events ----------
  useEffect(() => {
    if (!socket) return undefined;
    const onIncoming = (d) => {
      if (callRef.current) { socket.emit('call_decline', { call_id: d.call_id }); return; } // busy
      setIncoming(d);
      ring('ring');
      // App minimized, hidden or behind other windows: a system pop-up that stays, and the taskbar icon flashes.
      // (The desktop app keeps running in the background, so the page still says "visible": ask about focus instead.)
      if (document.visibilityState !== 'visible' || !document.hasFocus()) {
        onDisplayNotification(
          { notification: { title: `Incoming ${d.kind === 'video' ? 'video' : 'voice'} call`, body: `${d.from?.name || 'Someone'}${d.is_group && d.title ? ` · ${d.title}` : ''} is calling you` }, data: { type: 'incoming_call' } },
          { urgent: true, route: '/GBTConnect' },
        );
        try { window.electronAPI?.requestAttention?.(true); } catch (e) { /* not the desktop app */ }
      }
    };
    const onJoined = ({ call_id, participant }) => {
      if (call_id !== callRef.current?.id) return;
      ring(null);
      setCall((c) => (c ? { ...c, answered: true, started_at: c.answered ? c.started_at : new Date().toISOString() } : c));
      patchPerson(participant.id, participant);
      if (!participant.rejoin) playSound('success', { force: true, volume: 0.35 });
    };
    const onLeft = ({ call_id, user_id }) => { if (call_id === callRef.current?.id) dropPeer(user_id); };
    const onMedia = ({ call_id, participant }) => {
      if (call_id !== callRef.current?.id || participant.id === me().id) return;
      patchPerson(participant.id, { muted: participant.muted, camera: participant.camera, screen: participant.screen, hand: participant.hand, name: participant.name });
    };
    const onDeclined = ({ call_id, name }) => { if (call_id === callRef.current?.id) toast.info(`${name || 'They'} declined the call`); };
    const onEnded = ({ call_id, reason }) => {
      setIncoming((inc) => { if (inc?.call_id === call_id) { ring(null); return null; } return inc; });
      if (call_id !== callRef.current?.id) return;
      const msg = { no_answer: 'No answer', ended_by_host: 'The host ended the meeting', cancelled: 'Call cancelled' }[reason]; // 'declined' was already shown
      if (msg) toast.info(msg);
      cleanup('ended');
    };
    const onChat = (m) => { if (m.call_id === callRef.current?.id) setChat((c) => [...c, m].slice(-300)); };
    const onReaction = (r) => {
      if (r.call_id !== callRef.current?.id) return;
      const id = Math.random().toString(36).slice(2);
      setReactions((x) => [...x, { ...r, id }]);
      setTimeout(() => setReactions((x) => x.filter((y) => y.id !== id)), 4000);
    };
    const onHost = ({ call_id, action, by }) => {
      if (call_id !== callRef.current?.id) return;
      if (action === 'mute' && micRef.current?.enabled) { micRef.current.enabled = false; setLocal((l) => ({ ...l, muted: true })); sendMedia({ muted: true }); toast.info(`${by} muted you`); }
      if (action === 'stop_video' && camRef.current) { toggleCamera(); toast.info(`${by} turned off your camera`); }
      if (action === 'ask_unmute' && !(micRef.current?.enabled)) setAsk({ kind: 'unmute', by });
      if (action === 'ask_video' && !camRef.current) setAsk({ kind: 'video', by });
      if (action === 'removed') { toast.warning(`${by} removed you from the meeting`); cleanup('removed'); }
    };
    const onKnock = ({ call_id, person }) => {
      if (call_id !== callRef.current?.id || !person) return;
      setKnocks((k) => [...k.filter((x) => x.id !== person.id), person]);
      playSound('success', { force: true, volume: 0.35 });
    };
    const onKnockGone = ({ call_id, user_id }) => { if (call_id === callRef.current?.id) setKnocks((k) => k.filter((x) => x.id !== user_id)); };
    const onAdmitted = ({ code }) => setAdmission({ code, status: 'admitted' });
    const onDenied = ({ code, message }) => setAdmission({ code, status: 'denied', message });
    const onReplaced = ({ call_id }) => { if (call_id === callRef.current?.id) { toast.info('You joined this call from another window'); cleanup(); } };
    const events = {
      call_incoming: onIncoming, call_participant_joined: onJoined, call_participant_left: onLeft, call_media: onMedia, call_declined: onDeclined,
      call_ended: onEnded, call_signal: onSignal, call_chat: onChat, call_reaction: onReaction, call_host_action: onHost, call_replaced: onReplaced,
      meeting_knock: onKnock, meeting_knock_gone: onKnockGone, meeting_admitted: onAdmitted, meeting_denied: onDenied,
    };
    Object.entries(events).forEach(([e, fn]) => socket.on(e, fn));
    return () => Object.entries(events).forEach(([e, fn]) => socket.off(e, fn));
  }, [socket, onSignal, cleanup, patchPerson, toggleCamera]); // eslint-disable-line react-hooks/exhaustive-deps

  // The connection to the server dropped and came back (network blip, computer asleep, very busy):
  // the server still has the old connection, and drops me from the call 8 seconds after it closed.
  // Join again on the new connection; if the others were already told I left, connect to everyone again.
  useEffect(() => {
    if (!socket) return undefined;
    const onConnect = async () => {
      const cur = callRef.current;
      if (!cur?.rejoinWith || cur.sid === socket.id) return; // not in a call, or still the same connection
      await new Promise((r) => setTimeout(r, 600)); // the app signs the new connection in first ("active")
      if (callRef.current?.id !== cur.id) return;
      const res = await emitAck(socket, cur.rejoinWith.event, { ...cur.rejoinWith.data, rejoin: true });
      if (callRef.current?.id !== cur.id) return;
      if (!res.ok) { toast.info(res.message || 'The call has ended'); cleanup('ended'); return; }
      if (res.call.id !== cur.id) { cleanup(); return; } // the meeting was restarted: start clean
      callRef.current = { ...res.call, rejoinWith: cur.rejoinWith, sid: socket.id };
      const mine = me().id;
      const others = res.call.participants.filter((p) => p.id !== mine);
      const ids = new Set(others.map((p) => p.id));
      // people who left while I was away
      [...peers.current.keys()].forEach((uid) => { if (!ids.has(uid)) dropPeer(uid); });
      others.forEach((p) => {
        const peer = peers.current.get(p.id);
        const st = peer?.pc.connectionState;
        // The others closed their side if they were told I left: start fresh with everyone.
        // If they were not, they still have their side: keep it, and only restart a link that broke.
        if (peer && (!res.still_in || st === 'closed')) dropPeer(p.id, true);
        else if (peer && (st === 'failed' || st === 'disconnected')) peer.pc.restartIce?.();
        patchPerson(p.id, { ...p });
        if (!peers.current.has(p.id)) ensurePeer(p.id, true);
      });
      sendMedia({ muted: !micRef.current || !micRef.current.enabled, camera: !!camRef.current, screen: !!screenRef.current }); // the server kept the raised hand
    };
    socket.on('connect', onConnect);
    return () => socket.off('connect', onConnect);
  }, [socket]); // eslint-disable-line react-hooks/exhaustive-deps

  // Leaving the page ends my part of the call cleanly
  useEffect(() => {
    const bye = () => { if (callRef.current) socket?.emit('call_leave', { call_id: callRef.current.id }); };
    window.addEventListener('pagehide', bye);
    return () => window.removeEventListener('pagehide', bye);
  }, [socket]);

  // Config (TURN servers) once
  useEffect(() => {
    (async () => {
      try {
        const backend = await new Backend().init();
        const r = await backend.call('getCallConfig');
        if (r?.error === 'False' && r.data?.iceServers) iceRef.current = r.data.iceServers;
      } catch (e) { /* defaults */ }
    })();
  }, []);

  const value = useMemo(() => ({
    call, people, local, incoming, chat, reactions, minimized, setMinimized, ask, setAsk,
    knocks, admit, admission, setAdmission, cancelKnock,
    startCall, acceptIncoming, declineIncoming, joinMeeting, joinCall, leave,
    toggleMic, toggleCamera, toggleScreen, toggleHand, sendReaction, sendChat, hostAction, switchDevice, flipCamera,
    myId: me().id, myName: me().name,
  }), [call, people, local, incoming, chat, reactions, minimized, ask, knocks, admit, admission, cancelKnock, startCall, acceptIncoming, declineIncoming, joinMeeting, joinCall, leave,
    toggleMic, toggleCamera, toggleScreen, toggleHand, sendReaction, sendChat, hostAction, switchDevice, flipCamera]);

  // Development builds only: lets the automated call test read the state
  if (import.meta.env?.DEV) window.__gbtCalls = value;

  return (
    <CallContext.Provider value={value}>
      {children}
      {incoming && !call && <IncomingCall incoming={incoming} onAccept={acceptIncoming} onDecline={declineIncoming} />}
      {call && <CallScreen />}
    </CallContext.Provider>
  );
}
