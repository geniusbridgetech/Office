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
  const pushVideo = () => forEachSender('video', (s) => s.replaceTrack(currentVideo()).catch(() => {}));
  const pushAudio = () => forEachSender('audio', (s) => s.replaceTrack(micRef.current).catch(() => {}));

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

  // ---------- connections ----------
  const signal = (to, data) => socket?.emit('call_signal', { call_id: callRef.current?.id, to, data });

  const ensurePeer = useCallback((uid, initiator) => {
    if (peers.current.has(uid)) return peers.current.get(uid);
    const pc = new RTCPeerConnection({ iceServers: iceRef.current });
    const peer = { pc, polite: me().id > uid, makingOffer: false, ignoreOffer: false, stream: new MediaStream() };
    peers.current.set(uid, peer);
    if (initiator) {
      const a = pc.addTransceiver('audio', { direction: 'sendrecv', streams: [localStreamRef.current] });
      const v = pc.addTransceiver('video', { direction: 'sendrecv', streams: [localStreamRef.current] });
      a.sender.replaceTrack(micRef.current).catch(() => {});
      v.sender.replaceTrack(currentVideo()).catch(() => {});
    }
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
      patchPerson(uid, { conn: pc.connectionState });
      if (pc.connectionState === 'failed') pc.restartIce?.();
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
            t.sender.replaceTrack(kind === 'audio' ? micRef.current : currentVideo()).catch(() => {});
            try { t.sender.setStreams?.(localStreamRef.current); } catch (e) { /* older browsers */ }
          });
          await pc.setLocalDescription();
          signal(from, { description: pc.localDescription });
        }
      } else if (data.candidate) {
        try { await pc.addIceCandidate(data.candidate); } catch (e) { if (!peer.ignoreOffer) throw e; }
      }
    } catch (e) {
      console.warn('[call] signal error', e);
    }
  }, [ensurePeer]); // eslint-disable-line react-hooks/exhaustive-deps

  const dropPeer = (uid) => {
    const p = peers.current.get(uid);
    if (p) { try { p.pc.close(); } catch (e) { /* ignore */ } peers.current.delete(uid); }
    meters.current.delete(uid);
    setPeople((prev) => { const n = { ...prev }; delete n[uid]; return n; });
  };

  const cleanup = useCallback((reason) => {
    ring(null);
    peers.current.forEach(({ pc }) => { try { pc.close(); } catch (e) { /* ignore */ } });
    peers.current.clear();
    meters.current.clear();
    [micRef, camRef, screenRef].forEach((r) => { r.current?.stop(); r.current = null; });
    localStreamRef.current = new MediaStream();
    callRef.current = null;
    setCall(null);
    setPeople({});
    setLocal({ stream: null, muted: false, camera: false, screen: false, hand: false, speaking: false });
    setChat([]);
    setMinimized(false);
    if (reason) playSound('callend', { force: true });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- entering a call ----------
  const begin = async (res, { video, startMuted = false }) => {
    if (res.iceServers) iceRef.current = res.iceServers;
    const c = res.call;
    callRef.current = c;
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
    const res = await emitAck(socket, 'meeting_join', { code });
    if (!res.ok) { cleanup(); toast.error(res.message || 'Could not join'); return false; }
    await begin(res, { video: opts.camera !== false, startMuted: opts.mic === false });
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
    rebuildLocalStream();
    pushVideo();
    setLocal((l) => ({ ...l, camera: true }));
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
      playSound('success', { force: true, volume: 0.35 });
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
      setTimeout(() => setReactions((x) => x.filter((y) => y.id !== id)), 3500);
    };
    const onHost = ({ call_id, action, by }) => {
      if (call_id !== callRef.current?.id) return;
      if (action === 'mute' && micRef.current?.enabled) { micRef.current.enabled = false; setLocal((l) => ({ ...l, muted: true })); sendMedia({ muted: true }); toast.info(`${by} muted you`); }
      if (action === 'stop_video' && camRef.current) { toggleCamera(); toast.info(`${by} turned off your camera`); }
      if (action === 'removed') { toast.warning(`${by} removed you from the meeting`); cleanup('removed'); }
    };
    const onReplaced = ({ call_id }) => { if (call_id === callRef.current?.id) { toast.info('You joined this call from another window'); cleanup(); } };
    const events = {
      call_incoming: onIncoming, call_participant_joined: onJoined, call_participant_left: onLeft, call_media: onMedia, call_declined: onDeclined,
      call_ended: onEnded, call_signal: onSignal, call_chat: onChat, call_reaction: onReaction, call_host_action: onHost, call_replaced: onReplaced,
    };
    Object.entries(events).forEach(([e, fn]) => socket.on(e, fn));
    return () => Object.entries(events).forEach(([e, fn]) => socket.off(e, fn));
  }, [socket, onSignal, cleanup, patchPerson, toggleCamera]); // eslint-disable-line react-hooks/exhaustive-deps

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
    call, people, local, incoming, chat, reactions, minimized, setMinimized,
    startCall, acceptIncoming, declineIncoming, joinMeeting, joinCall, leave,
    toggleMic, toggleCamera, toggleScreen, toggleHand, sendReaction, sendChat, hostAction, switchDevice,
    myId: me().id, myName: me().name,
  }), [call, people, local, incoming, chat, reactions, minimized, startCall, acceptIncoming, declineIncoming, joinMeeting, joinCall, leave,
    toggleMic, toggleCamera, toggleScreen, toggleHand, sendReaction, sendChat, hostAction, switchDevice]);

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
