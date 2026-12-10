import React, { createContext, useContext, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import SocketContext from '../context/SocketContext';
import { useToast } from '../context/ToastContext';
import { isDesktopApp } from '../Utils/platform';
import RemoteViewer from './RemoteViewer';

/**
 * Remote connect and PC activity.
 *  - Every desktop app says "this PC is here" and, every 20s, how long it has been idle (the activity feature).
 *  - When an Admin connects, the staff PC shares its screen and applies the Admin's mouse / keyboard, and shows
 *    the "Admin is connected" banner. The Admin side (desktop, web or phone) shows the screen and sends input.
 * Screen picture and input go browser-to-browser (WebRTC); the server only sets the connection up.
 */
const RemoteContext = createContext(null);
export const useRemote = () => useContext(RemoteContext) || {};

const me = () => {
  let u = {};
  try { u = JSON.parse(localStorage.getItem('userdata') || '{}'); } catch (e) { /* ignore */ }
  return { id: Number(localStorage.getItem('id') || u.id || 0), name: localStorage.getItem('name') || u.name || localStorage.getItem('username') || 'Me' };
};
const emitAck = (socket, event, data, timeout = 15000) => new Promise((resolve) => {
  const t = setTimeout(() => resolve({ ok: false, message: 'No answer from the server' }), timeout);
  socket.emit(event, data, (res) => { clearTimeout(t); resolve(res || { ok: false }); });
});
const electron = () => (typeof window !== 'undefined' ? window.electronAPI : null);

export default function RemoteProvider({ children }) {
  const socket = useContext(SocketContext);
  const toast = useToast();
  const desktop = isDesktopApp();

  const [myCode, setMyCode] = useState(''); // this PC's GBTDesk ID (AnyDesk-style address)
  // Admin side: the live view of a staff PC
  const [viewing, setViewing] = useState(null); // { session_id, target, stream }
  const adminPc = useRef(null);
  const adminChan = useRef(null);
  const adminSession = useRef(null);

  // Staff side: being controlled
  const staffPc = useRef(null);
  const staffStream = useRef(null);
  const staffSession = useRef(null);
  const pending = useRef([]); // signals that arrived before the peer was ready

  const iceRef = useRef([{ urls: 'stun:stun.l.google.com:19302' }]);

  // ---------------- say this PC is here, and report idle time ----------------
  useEffect(() => {
    if (!socket) return undefined;
    let stop = false;
    const announce = async (tries = 0) => {
      if (stop || tries > 6) return;
      const r = await emitAck(socket, 'remote_here', { device: navigator.platform || 'Desktop', can_control: desktop });
      if (r?.ok) { if (r.code) setMyCode(r.code); return; }
      if (!stop) setTimeout(() => announce(tries + 1), 1500); // wait for the socket to finish signing in
    };
    announce();
    const onConnect = () => announce();
    socket.on('connect', onConnect);

    let activityTimer = null;
    if (desktop && electron()?.remote) {
      const report = async () => {
        try {
          const idle = await electron().remote.idleSeconds();
          socket.emit('remote_activity', { idle_seconds: Math.round(idle || 0) });
        } catch (e) { /* not available */ }
      };
      report();
      activityTimer = setInterval(report, 20000);
    }
    return () => { stop = true; socket.off('connect', onConnect); if (activityTimer) clearInterval(activityTimer); };
  }, [socket, desktop]);

  // ---------------- admin side: connect to a staff PC ----------------
  const stopViewing = useCallback((tellServer = true) => {
    if (tellServer && adminSession.current) socket?.emit('remote_disconnect', { session_id: adminSession.current });
    try { adminChan.current?.close(); } catch (e) { /* ignore */ }
    try { adminPc.current?.close(); } catch (e) { /* ignore */ }
    adminChan.current = null; adminPc.current = null; adminSession.current = null;
    setViewing(null);
  }, [socket]);

  const sendInput = useCallback((ev) => {
    const ch = adminChan.current;
    if (ch && ch.readyState === 'open') { try { ch.send(JSON.stringify(ev)); } catch (e) { /* dropped */ } }
  }, []);

  const openSession = useCallback(async (request, label) => {
    if (!socket) return;
    if (adminSession.current) stopViewing();
    const r = await emitAck(socket, 'remote_connect', request);
    if (!r.ok) { toast.error(r.message || 'Could not connect'); return; }
    const target = r.target || label || { name: 'Office PC' };
    if (r.iceServers) iceRef.current = r.iceServers;
    adminSession.current = r.session_id;
    setViewing({ session_id: r.session_id, target, stream: null, connecting: true });

    const pc = new RTCPeerConnection({ iceServers: iceRef.current });
    adminPc.current = pc;
    const chan = pc.createDataChannel('input', { ordered: true });
    adminChan.current = chan;
    pc.addTransceiver('video', { direction: 'recvonly' });
    pc.ontrack = (e) => setViewing((v) => (v && v.session_id === r.session_id ? { ...v, stream: e.streams[0] || new MediaStream([e.track]), connecting: false } : v));
    pc.onicecandidate = ({ candidate }) => { if (candidate) socket.emit('remote_signal', { session_id: r.session_id, data: { candidate } }); };
    pc.onconnectionstatechange = () => { if (['failed', 'closed', 'disconnected'].includes(pc.connectionState)) { /* staff may have gone */ } };
    try {
      await pc.setLocalDescription(await pc.createOffer());
      socket.emit('remote_signal', { session_id: r.session_id, data: { description: pc.localDescription } });
    } catch (e) { toast.error('Could not start the remote view'); stopViewing(); }
  }, [socket, toast, stopViewing]);

  const startRemote = useCallback((target) => openSession({ target_user_id: target.id }, target), [openSession]);
  const startRemoteByCode = useCallback((code) => {
    const clean = String(code || '').replace(/\D/g, '');
    if (clean.length < 6) { toast.error('Enter a GBTDesk ID'); return; }
    openSession({ code: clean }, { name: `ID ${clean}` });
  }, [openSession, toast]);

  // ---------------- staff side: being controlled ----------------
  const stopBeingControlled = useCallback((tellServer = false, reason = 'stopped_by_user') => {
    if (tellServer && staffSession.current) socket?.emit('remote_disconnect', { session_id: staffSession.current, reason });
    try { electron()?.remote?.setBanner(false); } catch (e) { /* ignore */ }
    try { staffStream.current?.getTracks().forEach((t) => t.stop()); } catch (e) { /* ignore */ }
    try { staffPc.current?.close(); } catch (e) { /* ignore */ }
    staffPc.current = null; staffStream.current = null; staffSession.current = null; pending.current = [];
  }, [socket]);

  const beControlled = useCallback(async ({ session_id, by }) => {
    if (!desktop || !electron()?.remote) return; // only a desktop PC can be shared and controlled
    if (staffSession.current) stopBeingControlled();
    staffSession.current = session_id;
    try {
      await electron().remote.permissions(true); // mac: ask for Accessibility (to apply the mouse / keyboard)
      const info = await electron().remote.screens();
      if (info?.needs_permission) {
        // mac: Screen Recording is off for this copy of GBT Office. Say so and tell the admin, instead of letting
        // macOS pop its box on every connect (GBTDesk has the button that opens the right settings page).
        toast.error('Screen sharing is off for GBT Office. Open GBTDesk and follow the steps there to allow it.');
        stopBeingControlled(true, 'no_screen');
        return;
      }
      const src = (info.screens || []).find((s) => String(s.display_id) === String(info.primary_id)) || (info.screens || [])[0];
      if (!src) throw new Error('no screen');
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { mandatory: { chromeMediaSource: 'desktop', chromeMediaSourceId: src.id, maxWidth: 1600, maxHeight: 1000, maxFrameRate: 15 } },
      });
      staffStream.current = stream;
      const pc = new RTCPeerConnection({ iceServers: iceRef.current });
      staffPc.current = pc;
      stream.getTracks().forEach((t) => pc.addTrack(t, stream));
      pc.onicecandidate = ({ candidate }) => { if (candidate) socket.emit('remote_signal', { session_id, data: { candidate } }); };
      pc.ondatachannel = (e) => {
        if (e.channel.label !== 'input') return;
        e.channel.onmessage = (m) => { try { electron().remote.sendInput(JSON.parse(m.data)); } catch (err) { /* bad event */ } };
      };
      pc.onconnectionstatechange = () => { if (['failed', 'closed'].includes(pc.connectionState)) stopBeingControlled(); };
      electron().remote.setBanner(true, by?.name || 'An admin'); // the staff always sees who is connected
      // process any offer / candidates that arrived while we were setting up
      const queued = pending.current.splice(0);
      for (const d of queued) await handleStaffSignal(session_id, d);
    } catch (e) {
      toast.error('Could not share this screen — check Screen Recording permission');
      stopBeingControlled(true, 'no_screen');
    }
  }, [desktop, socket, toast, stopBeingControlled]);

  const handleStaffSignal = useCallback(async (session_id, data) => {
    const pc = staffPc.current;
    if (!pc || staffSession.current !== session_id) { pending.current.push(data); return; }
    try {
      if (data.description) {
        await pc.setRemoteDescription(data.description);
        if (data.description.type === 'offer') {
          await pc.setLocalDescription(await pc.createAnswer());
          socket.emit('remote_signal', { session_id, data: { description: pc.localDescription } });
        }
      } else if (data.candidate) {
        await pc.addIceCandidate(data.candidate).catch(() => {});
      }
    } catch (e) { /* ignore a late candidate */ }
  }, [socket]);

  // ---------------- server events ----------------
  useEffect(() => {
    if (!socket) return undefined;
    const onStart = (d) => beControlled(d);
    const onSignal = async ({ session_id, data }) => {
      if (adminSession.current === session_id && adminPc.current) {
        const pc = adminPc.current;
        try {
          if (data.description) await pc.setRemoteDescription(data.description);
          else if (data.candidate) await pc.addIceCandidate(data.candidate).catch(() => {});
        } catch (e) { /* ignore */ }
      } else if (staffSession.current === session_id) {
        await handleStaffSignal(session_id, data);
      }
    };
    const onEnded = ({ session_id, reason }) => {
      if (adminSession.current === session_id) {
        if (reason === 'no_screen') toast.warning('That PC blocked screen sharing — ask them to allow Screen Recording for GBT Office');
        else if (reason === 'stopped_by_user') toast.info('The person stopped the connection');
        else if (reason === 'disconnected') toast.info('That PC went offline');
        stopViewing(false);
      }
      if (staffSession.current === session_id) stopBeingControlled();
    };
    socket.on('remote_session_start', onStart);
    socket.on('remote_signal', onSignal);
    socket.on('remote_ended', onEnded);
    return () => { socket.off('remote_session_start', onStart); socket.off('remote_signal', onSignal); socket.off('remote_ended', onEnded); };
  }, [socket, beControlled, handleStaffSignal, stopViewing, stopBeingControlled, toast]);

  // leave cleanly
  useEffect(() => {
    const bye = () => { stopViewing(); stopBeingControlled(true); };
    window.addEventListener('pagehide', bye);
    return () => window.removeEventListener('pagehide', bye);
  }, [stopViewing, stopBeingControlled]);

  const value = useMemo(() => ({ startRemote, startRemoteByCode, viewing, myCode, myId: me().id }), [startRemote, startRemoteByCode, viewing, myCode]);

  return (
    <RemoteContext.Provider value={value}>
      {children}
      {viewing && <RemoteViewer viewing={viewing} onClose={() => stopViewing()} onInput={sendInput} />}
    </RemoteContext.Provider>
  );
}
