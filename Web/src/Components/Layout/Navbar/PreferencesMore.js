import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Camera, Mic, Volume2, MonitorUp, CheckCircle2, XCircle, Loader2, Search } from 'lucide-react';
import { H, P, Block, Box, Radio, selectCls } from './Preferences';
import { setPrefs, micConstraints, camConstraints, blurSupported, applySpeaker } from '../../Utils/Prefs/prefs';
import { api, myId } from '../../Screen/Office/officeCommon';
import { SOUNDS } from '../../Sound/SoundManager';

const btn = 'h-9 px-3.5 rounded-lg border border-slate-300 dark:border-slate-600 text-sm font-bold hover:bg-slate-50 dark:hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-500 disabled:opacity-50';
const stopAll = (s) => s?.getTracks().forEach((t) => t.stop());

/* ------------------------------------------------------------ Calls and devices */
function useDevices() {
  const [list, setList] = useState([]);
  const load = async () => {
    try { setList(await navigator.mediaDevices.enumerateDevices()); } catch { setList([]); }
  };
  useEffect(() => {
    load();
    const md = navigator.mediaDevices;
    md?.addEventListener?.('devicechange', load);
    return () => md?.removeEventListener?.('devicechange', load);
  }, []);
  return [list, load];
}

/** Live level 0..1 from a stream, via an analyser. */
function useLevel(stream) {
  const [level, setLevel] = useState(0);
  useEffect(() => {
    if (!stream) { setLevel(0); return undefined; }
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return undefined;
    const ctx = new Ctx();
    const an = ctx.createAnalyser();
    an.fftSize = 512;
    ctx.createMediaStreamSource(stream).connect(an);
    const buf = new Uint8Array(an.fftSize);
    let raf;
    const tick = () => {
      an.getByteTimeDomainData(buf);
      let sum = 0;
      for (let i = 0; i < buf.length; i++) { const v = (buf[i] - 128) / 128; sum += v * v; }
      setLevel(Math.min(1, Math.sqrt(sum / buf.length) * 4));
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => { cancelAnimationFrame(raf); ctx.close().catch(() => {}); };
  }, [stream]);
  return level;
}

function Meter({ level }) {
  return (
    <div className="h-2 w-full max-w-xs rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden" role="meter" aria-label="Microphone level" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(level * 100)}>
      <div className="h-full bg-brand-500 transition-[width] duration-75" style={{ width: `${Math.round(level * 100)}%` }} />
    </div>
  );
}

function CheckRow({ icon: Icon, label, state }) {
  const s = state || { status: 'idle' };
  return (
    <li className="flex items-center gap-2.5 py-1.5 text-[15px]">
      <Icon className="w-4 h-4 text-slate-500" aria-hidden="true" />
      <span className="flex-1">{label}</span>
      {s.status === 'run' && <Loader2 className="w-4 h-4 animate-spin text-slate-500" aria-label="Checking" />}
      {s.status === 'ok' && <span className="flex items-center gap-1 text-sm text-brand-700 dark:text-brand-300"><CheckCircle2 className="w-4 h-4" aria-hidden="true" />{s.note || 'Works'}</span>}
      {s.status === 'fail' && <span className="flex items-center gap-1 text-sm text-red-600 dark:text-red-400"><XCircle className="w-4 h-4" aria-hidden="true" />{s.note || 'Not working'}</span>}
    </li>
  );
}

export function AudioVideo({ p }) {
  const [devices, reload] = useDevices();
  const cams = devices.filter((d) => d.kind === 'videoinput');
  const mics = devices.filter((d) => d.kind === 'audioinput');
  const outs = devices.filter((d) => d.kind === 'audiooutput');
  const named = devices.some((d) => d.label);
  const canPickSpeaker = typeof HTMLMediaElement !== 'undefined' && 'setSinkId' in HTMLMediaElement.prototype;
  const hasMedia = !!navigator.mediaDevices?.getUserMedia;

  const [camStream, setCamStream] = useState(null);
  const [micStream, setMicStream] = useState(null);
  const [err, setErr] = useState('');
  const videoRef = useRef(null);
  const level = useLevel(micStream);
  const [checks, setChecks] = useState(null);

  // Stop everything when the window closes
  const live = useRef({});
  live.current = { camStream, micStream };
  useEffect(() => () => { stopAll(live.current.camStream); stopAll(live.current.micStream); }, []);
  useEffect(() => { if (videoRef.current) videoRef.current.srcObject = camStream; }, [camStream]);

  const allow = async () => {
    setErr('');
    try { const s = await navigator.mediaDevices.getUserMedia({ audio: true, video: true }); stopAll(s); }
    catch {
      try { const s = await navigator.mediaDevices.getUserMedia({ audio: true }); stopAll(s); }
      catch (e) { setErr('Your browser did not allow access. Check its site permissions and try again.'); }
    }
    reload();
  };

  const startCam = async (id = p.camId) => {
    stopAll(camStream); setErr('');
    try { setCamStream(await navigator.mediaDevices.getUserMedia({ video: camConstraints(id) })); reload(); }
    catch { setCamStream(null); setErr('Could not open that camera. It may be in use by another app.'); }
  };
  const stopCam = () => { stopAll(camStream); setCamStream(null); };

  const startMic = async (id = p.micId) => {
    stopAll(micStream); setErr('');
    try { setMicStream(await navigator.mediaDevices.getUserMedia({ audio: micConstraints(id) })); reload(); }
    catch { setMicStream(null); setErr('Could not open that microphone.'); }
  };
  const stopMic = () => { stopAll(micStream); setMicStream(null); };

  const pickCam = (id) => { setPrefs({ camId: id }); if (camStream) startCam(id); };
  const pickMic = (id) => { setPrefs({ micId: id }); if (micStream) startMic(id); };
  // Gain / noise changes need a fresh stream to take effect in the test
  const setMicOpt = (patch) => { setPrefs(patch); if (micStream) setTimeout(() => startMic(), 0); };

  const testSpeaker = async () => {
    const a = new Audio(SOUNDS.success);
    a.volume = 0.7;
    await applySpeaker(a);
    a.play().catch(() => setErr('The test sound could not play.'));
  };

  const runChecks = async () => {
    const set = (k, v) => setChecks((c) => ({ ...c, [k]: v }));
    setChecks({ cam: { status: 'run' }, mic: { status: 'run' }, screen: { status: 'run' } });
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: camConstraints(p.camId) });
      const t = s.getVideoTracks()[0]; const st = t?.getSettings?.() || {};
      stopAll(s);
      set('cam', { status: 'ok', note: st.width ? `${st.width}×${st.height}` : 'Works' });
    } catch { set('cam', { status: 'fail', note: 'No camera, or access blocked' }); }
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: micConstraints(p.micId) });
      const Ctx = window.AudioContext || window.webkitAudioContext;
      let peak = 0;
      if (Ctx) {
        const ctx = new Ctx(); const an = ctx.createAnalyser(); an.fftSize = 512;
        ctx.createMediaStreamSource(s).connect(an);
        const buf = new Uint8Array(an.fftSize);
        const end = Date.now() + 1500;
        while (Date.now() < end) {
          an.getByteTimeDomainData(buf);
          for (let i = 0; i < buf.length; i++) peak = Math.max(peak, Math.abs(buf[i] - 128));
          await new Promise((r) => setTimeout(r, 50));
        }
        ctx.close().catch(() => {});
      }
      stopAll(s);
      set('mic', peak > 2 ? { status: 'ok', note: 'Hearing you' } : { status: 'ok', note: 'Works (it was quiet; say something next time)' });
    } catch { set('mic', { status: 'fail', note: 'No microphone, or access blocked' }); }
    const screenOk = window.isSecureContext && !!navigator.mediaDevices?.getDisplayMedia;
    set('screen', screenOk ? { status: 'ok', note: 'Available' } : { status: 'fail', note: window.isSecureContext ? 'Not supported here' : 'Needs a secure (https) address' });
  };

  const label = (d, i, what) => d.label || `${what} ${i + 1}`;
  const blurOk = blurSupported();

  if (!hasMedia) {
    return <Block><H>Calls and devices</H><P>This browser cannot reach cameras or microphones, so these settings are not available here.</P></Block>;
  }

  return (
    <>
      {!named && (
        <Block>
          <P>Allow camera and microphone access once so your devices show up by name.</P>
          <button type="button" className={btn} onClick={allow}>Allow access</button>
        </Block>
      )}
      {err && <p role="alert" className="text-sm text-red-600 dark:text-red-400 pt-3">{err}</p>}

      <Block>
        <H>Camera</H>
        <div className="flex flex-wrap items-center gap-2 mb-3">
          <select aria-label="Camera" className={selectCls} value={p.camId} onChange={(e) => pickCam(e.target.value)}>
            <option value="">System default</option>
            {cams.map((d, i) => <option key={d.deviceId || i} value={d.deviceId}>{label(d, i, 'Camera')}</option>)}
          </select>
          <button type="button" className={btn} onClick={() => (camStream ? stopCam() : startCam())}>{camStream ? 'Stop preview' : 'Preview'}</button>
        </div>
        {camStream && (
          <video ref={videoRef} autoPlay playsInline muted className="w-full max-w-sm aspect-video rounded-lg bg-slate-900 object-cover -scale-x-100" aria-label="Camera preview" />
        )}
      </Block>

      <Block>
        <H>Microphone</H>
        <div className="flex flex-wrap items-center gap-2 mb-3">
          <select aria-label="Microphone" className={selectCls} value={p.micId} onChange={(e) => pickMic(e.target.value)}>
            <option value="">System default</option>
            {mics.map((d, i) => <option key={d.deviceId || i} value={d.deviceId}>{label(d, i, 'Microphone')}</option>)}
          </select>
          <button type="button" className={btn} onClick={() => (micStream ? stopMic() : startMic())}>{micStream ? 'Stop test' : 'Test microphone'}</button>
        </div>
        {micStream && <div className="mb-3"><Meter level={level} /><p className="text-[13px] text-slate-500 mt-1">Speak: the bar should move.</p></div>}
        <Box checked={p.autoGain} onChange={(v) => setMicOpt({ autoGain: v })} label="Even out my volume" hint="Turns you up when you are quiet and down when you are loud." />
        <Box checked={p.noiseSuppression} onChange={(v) => setMicOpt({ noiseSuppression: v })} label="Cut background noise" hint="Filters out fans, typing and other steady sounds." />
      </Block>

      <Block>
        <H>Speaker</H>
        {canPickSpeaker ? (
          <div className="flex flex-wrap items-center gap-2">
            <select aria-label="Speaker" className={selectCls} value={p.speakerId} onChange={(e) => setPrefs({ speakerId: e.target.value })}>
              <option value="">System default</option>
              {outs.filter((d) => d.deviceId !== 'default').map((d, i) => <option key={d.deviceId || i} value={d.deviceId}>{label(d, i, 'Speaker')}</option>)}
            </select>
            <button type="button" className={btn} onClick={testSpeaker}>Play a sound</button>
          </div>
        ) : (
          <>
            <P>This browser always plays calls through your system speaker. Change it in your computer’s sound settings.</P>
            <button type="button" className={btn} onClick={testSpeaker}>Play a sound</button>
          </>
        )}
      </Block>

      <Block>
        <H>During a call</H>
        <Box checked={p.dockOnLeave} onChange={(v) => setPrefs({ dockOnLeave: v })} label="Shrink the call into a corner when I open another page" />
      </Block>

      <Block>
        <H>Joining a call</H>
        <Box checked={p.joinMuted} onChange={(v) => setPrefs({ joinMuted: v })} label="Start with my microphone off" />
        <Box
          checked={p.blurBackground && blurOk}
          disabled={!blurOk}
          onChange={(v) => setPrefs({ blurBackground: v })}
          label="Blur what’s behind me"
          hint={blurOk ? 'Uses your device’s built-in blur.' : 'Your device or browser does not offer a built-in blur.'}
        />
        <Box checked={p.joinPreview} onChange={(v) => setPrefs({ joinPreview: v })} label="Let me check my camera and mic before I join a meeting" hint="When off, meeting links put you straight in." />
      </Block>

      <Block>
        <H>Check my setup</H>
        <P>Makes sure your camera, microphone and screen sharing are ready.</P>
        <button type="button" className={btn} onClick={runChecks} disabled={checks && Object.values(checks).some((c) => c.status === 'run')}>Run check</button>
        {checks && (
          <ul className="mt-3" aria-live="polite">
            <CheckRow icon={Camera} label="Camera" state={checks.cam} />
            <CheckRow icon={Mic} label="Microphone" state={checks.mic} />
            <CheckRow icon={MonitorUp} label="Screen sharing" state={checks.screen} />
          </ul>
        )}
      </Block>
    </>
  );
}

/* ------------------------------------------------------------ Sign-in accounts */
const GoogleMark = () => <span className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 grid place-items-center text-sm font-black" aria-hidden="true">G</span>;
const AppleMark = () => <span className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 grid place-items-center text-sm font-black" aria-hidden="true">A</span>;

export function Accounts() {
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');
  const load = async () => {
    const r = await api('getMyConnectedAccounts').catch(() => null);
    if (r?.error === 'False') { setData(r.data); setErr(''); } else setErr(r?.message || 'Could not load your sign-in accounts.');
  };
  useEffect(() => { load(); }, []);

  const unlink = async (provider, name) => {
    if (!window.confirm(`Stop signing in with ${name}? You can link it again by signing in with ${name} later.`)) return;
    setBusy(provider);
    const r = await api('unlinkMyAccount', { provider }).catch(() => null);
    setBusy('');
    if (r?.error === 'False') load(); else setErr(r?.message || 'Could not unlink.');
  };

  const row = (provider, name, Mark, linked, note) => (
    <li className="flex items-center gap-3 py-2.5">
      <Mark />
      <div className="flex-1 min-w-0">
        <p className="text-[15px] font-bold">{name}</p>
        <p className="text-[13px] text-slate-500 truncate">{linked ? 'Linked' : 'Not linked'}{note ? ` · ${note}` : ''}</p>
      </div>
      {linked && <button type="button" className={btn} disabled={busy === provider} onClick={() => unlink(provider, name)}>{busy === provider ? 'Unlinking…' : 'Unlink'}</button>}
    </li>
  );

  return (
    <Block>
      <H>Sign-in accounts</H>
      <P>Outside accounts you can use to sign in to this workspace.</P>
      {err && <p role="alert" className="text-sm text-red-600 dark:text-red-400 mb-2">{err}</p>}
      {!data && !err && <p className="text-sm text-slate-500">Loading…</p>}
      {data && (
        <>
          <ul className="divide-y divide-slate-200 dark:divide-slate-700">
            {row('google', 'Google', GoogleMark, data.google.linked, data.google_email)}
            {row('apple', 'Apple', AppleMark, data.apple.linked)}
          </ul>
          <p className="text-[13px] text-slate-500 mt-3">
            {data.google_email || data.email
              ? `Even after unlinking, Google sign-in still finds you through ${data.google_email || data.email}.`
              : 'To link an account, sign out and choose Google or Apple on the sign-in page.'}
            {!data.has_password && ' You have no password set, so you must keep at least one account linked.'}
          </p>
        </>
      )}
    </Block>
  );
}

/* ------------------------------------------------------------ Privacy */
export function Privacy({ p }) {
  const [people, setPeople] = useState(null);
  const [q, setQ] = useState('');
  useEffect(() => {
    api('getChatUsers').then((r) => setPeople(r?.error === 'False' ? r.data || [] : [])).catch(() => setPeople([]));
  }, []);
  const hidden = p.hiddenPeople || [];
  const me = myId();
  const matches = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t || !people) return [];
    return people
      .filter((u) => u.id !== me && !hidden.some((h) => String(h.id) === String(u.id)))
      .filter((u) => `${u.name || ''} ${u.username || ''} ${u.email || ''}`.toLowerCase().includes(t))
      .slice(0, 8);
  }, [q, people, hidden, me]);

  const hide = (u) => { setPrefs({ hiddenPeople: [...hidden, { id: u.id, name: u.name || u.username }] }); setQ(''); };
  const unhide = (id) => setPrefs({ hiddenPeople: hidden.filter((h) => String(h.id) !== String(id)) });

  return (
    <Block>
      <H>Hidden people</H>
      <P>You won’t see messages, direct chats or alerts from people you hide. They are not told.</P>
      <div className="relative max-w-sm mb-3">
        <Search className="w-4 h-4 absolute left-3 top-3 text-slate-400" aria-hidden="true" />
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Find someone to hide"
          aria-label="Find someone to hide"
          className={`${selectCls} w-full pl-9`}
        />
        {matches.length > 0 && (
          <ul className="absolute z-10 mt-1 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg py-1">
            {matches.map((u) => (
              <li key={u.id}>
                <button type="button" onClick={() => hide(u)} className="w-full text-left px-3 py-2 text-[15px] hover:bg-slate-100 dark:hover:bg-slate-800 focus:outline-none focus:bg-slate-100 dark:focus:bg-slate-800">
                  {u.name || u.username}<span className="text-[13px] text-slate-500"> · Hide</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {hidden.length === 0 ? (
        <p className="text-sm text-slate-500">You haven’t hidden anyone.</p>
      ) : (
        <ul className="divide-y divide-slate-200 dark:divide-slate-700">
          {hidden.map((h) => (
            <li key={h.id} className="flex items-center gap-3 py-2">
              <span className="flex-1 text-[15px]">{h.name || `Person ${h.id}`}</span>
              <button type="button" className={btn} onClick={() => unhide(h.id)}>Show again</button>
            </li>
          ))}
        </ul>
      )}
    </Block>
  );
}

/* ------------------------------------------------------------ VIPs (used in Alerts) */
export function VipPeople({ p }) {
  const [people, setPeople] = useState(null);
  const [q, setQ] = useState('');
  useEffect(() => {
    api('getChatUsers').then((r) => setPeople(r?.error === 'False' ? r.data || [] : [])).catch(() => setPeople([]));
  }, []);
  const vips = p.vips || [];
  const me = myId();
  const matches = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t || !people) return [];
    return people
      .filter((u) => u.id !== me && !vips.some((h) => String(h.id) === String(u.id)))
      .filter((u) => `${u.name || ''} ${u.username || ''} ${u.email || ''}`.toLowerCase().includes(t))
      .slice(0, 8);
  }, [q, people, vips, me]);
  const add = (u) => { setPrefs({ vips: [...vips, { id: u.id, name: u.name || u.username }] }); setQ(''); };
  const remove = (id) => setPrefs({ vips: vips.filter((h) => String(h.id) !== String(id)) });
  return (
    <>
      <div className="relative max-w-sm mb-2">
        <Search className="w-4 h-4 absolute left-3 top-3 text-slate-400" aria-hidden="true" />
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Add a VIP" aria-label="Find someone to add as a VIP"
          className={`${selectCls} w-full pl-9`} />
        {matches.length > 0 && (
          <ul className="absolute z-10 mt-1 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg py-1">
            {matches.map((u) => (
              <li key={u.id}>
                <button type="button" onClick={() => add(u)} className="w-full text-left px-3 py-2 text-[15px] hover:bg-slate-100 dark:hover:bg-slate-800 focus:outline-none focus:bg-slate-100 dark:focus:bg-slate-800">
                  {u.name || u.username}<span className="text-[13px] text-slate-500"> · Add</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {vips.length === 0 ? <p className="text-sm text-slate-500">No VIPs yet.</p> : (
        <ul className="divide-y divide-slate-200 dark:divide-slate-700 max-w-sm">
          {vips.map((h) => (
            <li key={h.id} className="flex items-center gap-3 py-1.5">
              <span className="flex-1 text-[15px]">⭐ {h.name || `Person ${h.id}`}</span>
              <button type="button" className={btn} onClick={() => remove(h.id)} aria-label={`Remove ${h.name || 'this person'} from VIPs`}>Remove</button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/* ------------------------------------------------------------ Advanced */
export function Advanced({ p }) {
  const mod = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent) ? '⌘' : 'Ctrl';
  return (
    <>
      <Block>
        <H>When I press Enter</H>
        <Radio name="enter" value={true} current={p.enterSends} onChange={() => setPrefs({ enterSends: true })} label="Send the message" hint="Shift+Enter adds a new line." />
        <Radio name="enter" value={false} current={p.enterSends} onChange={() => setPrefs({ enterSends: false })} label="Add a new line" hint={`${mod}+Enter sends.`} />
        <Box checked={p.codeEnter} onChange={(v) => setPrefs({ codeEnter: v })} label="Inside a ``` code block, Enter always adds a new line" />
      </Block>
      <Block>
        <H>Typing</H>
        <Box checked={p.smartQuotes} onChange={(v) => setPrefs({ smartQuotes: v })} label="Turn straight quotes and -- into curly quotes and dashes" />
        <Box checked={p.shortenLinks} onChange={(v) => setPrefs({ shortenLinks: v })} label="Show long web links as just the site name" />
      </Block>
      <Block>
        <H>Shortcuts</H>
        <Box checked={p.ctrlFSearch} onChange={(v) => setPrefs({ ctrlFSearch: v })} label={`${mod}+F searches the app instead of the page`} />
        <Box checked={p.ctrlKSwitcher} onChange={(v) => setPrefs({ ctrlKSwitcher: v })} label={`${mod}+K opens the jump-to box`} />
      </Block>
      <Block>
        <H>Safety</H>
        <Box checked={p.confirmUnsend} onChange={(v) => setPrefs({ confirmUnsend: v })} label="Ask before deleting a message I just sent" />
        <Box checked={p.warnLinks} onChange={(v) => setPrefs({ warnLinks: v })} label="Warn me before opening a link that looks unsafe" />
      </Block>
    </>
  );
}
