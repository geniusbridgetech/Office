// Office cameras (CCTV) — Admin only. Each workspace adds its own cameras (CP Plus / Dahua recorders or any RTSP
// address); the server keeps the passwords and relays the video (Api/Route/Api/Cameras, docs/CAMERAS.md).
// Live video plays with WebRTC; when that cannot start, the tile falls back to a picture refreshed every 2 seconds.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Cctv, CctvOff, Plus, Pencil, Trash2, Settings2, Maximize2, X, Loader2, AlertTriangle, RefreshCw, ArrowUp, ArrowDown, Camera } from 'lucide-react';
import { api, apiBase, Btn, Modal, cx } from '../Office/officeCommon';
import appConfig from '../../config/appConfig';
import { useToast } from '../../context/ToastContext';

const headers = () => ({ token: localStorage.getItem('token') || '', id: localStorage.getItem('id') || '', username: localStorage.getItem('username') || '', EntryKey: appConfig.ENTRYKEY, 'Content-Type': 'application/json' });

/** A still picture of a camera as an object URL, or throws with the server's message. */
async function fetchSnapshot(id, quality = 'sub') {
  const r = await fetch(`${apiBase()}/cameraSnapshot`, { method: 'POST', headers: headers(), body: JSON.stringify({ data: { id, quality } }) });
  if ((r.headers.get('content-type') || '').startsWith('image/')) return URL.createObjectURL(await r.blob());
  const j = await r.json().catch(() => null);
  throw new Error(j?.message || 'No picture from this camera');
}

/** Wait (up to 2 s) for the browser to list its network addresses: go2rtc wants them all in the offer. */
const iceDone = (pc) => new Promise((res) => {
  if (pc.iceGatheringState === 'complete') return res();
  const t = setTimeout(res, 2000);
  pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); res(); } });
});

/** Plays one camera. Live WebRTC first; pictures every 2 s if that fails. */
function CameraView({ cam, quality = 'sub', className, onError }) {
  const videoRef = useRef(null);
  const [mode, setMode] = useState('connecting'); // connecting | live | picture | error
  const [pic, setPic] = useState('');
  const [err, setErr] = useState('');
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let alive = true;
    let pc = null;
    let timer = null;
    let lastUrl = '';
    const pictures = async (why) => {
      if (!alive) return;
      setMode('picture');
      const tick = async () => {
        try {
          const u = await fetchSnapshot(cam.id, quality);
          if (!alive) { URL.revokeObjectURL(u); return; }
          setPic(u); if (lastUrl) URL.revokeObjectURL(lastUrl); lastUrl = u; setErr('');
        } catch (e) {
          if (!alive) return;
          setErr(e.message || why || 'No picture'); setMode('error'); onError?.(e.message);
          return; // stop; the Retry button starts again
        }
        timer = setTimeout(tick, 2000);
      };
      tick();
    };
    (async () => {
      setMode('connecting'); setErr('');
      try {
        pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
        pc.addTransceiver('video', { direction: 'recvonly' });
        pc.ontrack = (e) => {
          const v = videoRef.current;
          if (!v) return;
          v.srcObject = e.streams?.[0] || new MediaStream([e.track]);
          v.play?.().catch(() => { });
        };
        pc.onconnectionstatechange = () => {
          if (!alive) return;
          if (pc.connectionState === 'connected') setMode('live');
          if (['failed', 'disconnected'].includes(pc.connectionState)) { pc.close(); pictures('Live video was interrupted'); }
        };
        await pc.setLocalDescription(await pc.createOffer());
        await iceDone(pc);
        const r = await api('cameraWebrtc', { id: cam.id, quality, sdp: pc.localDescription.sdp });
        if (!alive) return;
        if (r?.error !== 'False') throw new Error(r?.message || 'Could not open the camera');
        await pc.setRemoteDescription({ type: 'answer', sdp: r.data.sdp });
        // No video within 12 s (blocked network port): fall back to pictures
        timer = setTimeout(() => { if (alive && pc.connectionState !== 'connected') { pc.close(); pictures(); } }, 12000);
      } catch (e) {
        try { pc?.close(); } catch { /* closed */ }
        if (/video server|go2rtc|not running/i.test(e.message || '')) { if (alive) { setErr(e.message); setMode('error'); onError?.(e.message); } return; }
        pictures(e.message);
      }
    })();
    return () => {
      alive = false;
      clearTimeout(timer);
      try { pc?.close(); } catch { /* closed */ }
      if (lastUrl) URL.revokeObjectURL(lastUrl);
    };
  }, [cam.id, quality, retry]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className={cx('relative bg-black overflow-hidden', className)}>
      <video ref={videoRef} muted autoPlay playsInline className={cx('w-full h-full object-contain', mode === 'live' ? '' : 'hidden')} />
      {mode === 'picture' && pic && <img src={pic} alt={`${cam.name} camera`} className="w-full h-full object-contain" />}
      {mode === 'connecting' && (
        <div className="absolute inset-0 flex items-center justify-center text-white/80 text-[13px] gap-2"><Loader2 size={16} className="animate-spin" /> Connecting…</div>
      )}
      {mode === 'error' && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-4 text-center">
          <CctvOff size={26} className="text-white/60" />
          <p className="text-white/85 text-[13px] max-w-[320px]">{err}</p>
          <button type="button" onClick={() => setRetry((n) => n + 1)} className="h-8 px-3 rounded-lg bg-white/15 hover:bg-white/25 text-white text-[13px] font-bold inline-flex items-center gap-1.5"><RefreshCw size={14} /> Try again</button>
        </div>
      )}
      {mode === 'live' && <span className="absolute top-2 right-2 px-1.5 py-0.5 rounded bg-red-600 text-white text-[10px] font-black tracking-wide">LIVE</span>}
      {mode === 'picture' && <span className="absolute top-2 right-2 px-1.5 py-0.5 rounded bg-slate-700/90 text-white text-[10px] font-black tracking-wide" title="Live video could not start; showing a new picture every 2 seconds">PICTURE</span>}
    </div>
  );
}

const field = 'w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-[14px] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-500';
const label = 'block text-[12px] font-bold text-slate-600 dark:text-slate-300 mb-1';

/** Add or change one camera. */
function CameraForm({ cam, onClose, onSaved }) {
  const toast = useToast();
  const [f, setF] = useState(() => ({
    name: cam?.name || '', kind: cam?.kind || 'CPPLUS', host: cam?.host || '', port: cam?.port || 554, username: cam?.username || 'admin',
    password: '', channel: cam?.channel || 1, rtsp: cam?.rtsp || '', enabled: cam ? cam.enabled : true,
  }));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const save = async () => {
    setBusy(true); setErr('');
    const r = await api('saveCamera', { ...f, id: cam?.id });
    setBusy(false);
    if (r?.error !== 'False') return setErr(r?.message || 'Could not save');
    toast.success?.(r.message || 'Saved');
    onSaved(r.data);
  };
  return (
    <Modal title={cam ? `Edit ${cam.name}` : 'Add a camera'} onClose={onClose}
      footer={<><Btn onClick={onClose}>Cancel</Btn><Btn primary disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save'}</Btn></>}>
      <div className="space-y-3">
        <div><label htmlFor="cam-name" className={label}>Name</label>
          <input id="cam-name" className={field} value={f.name} maxLength={80} onChange={set('name')} placeholder="e.g. Reception" /></div>
        <div><label htmlFor="cam-kind" className={label}>Camera type</label>
          <select id="cam-kind" className={field} value={f.kind} onChange={set('kind')}>
            <option value="CPPLUS">CP Plus / Dahua recorder (NVR / DVR) or camera</option>
            <option value="RTSP">Other camera (RTSP address)</option>
          </select></div>
        {f.kind === 'CPPLUS' ? (
          <>
            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-2"><label htmlFor="cam-host" className={label}>Recorder IP address</label>
                <input id="cam-host" className={field} value={f.host} onChange={set('host')} placeholder="192.168.1.108" /></div>
              <div><label htmlFor="cam-port" className={label}>RTSP port</label>
                <input id="cam-port" type="number" className={field} value={f.port} onChange={set('port')} /></div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div><label htmlFor="cam-user" className={label}>User name</label>
                <input id="cam-user" className={field} value={f.username} onChange={set('username')} autoComplete="off" /></div>
              <div><label htmlFor="cam-pass" className={label}>Password {cam?.has_password && <span className="font-normal text-slate-500">(leave empty to keep)</span>}</label>
                <input id="cam-pass" type="password" className={field} value={f.password} onChange={set('password')} autoComplete="new-password" /></div>
            </div>
            <div><label htmlFor="cam-ch" className={label}>Channel (camera number on the recorder)</label>
              <input id="cam-ch" type="number" min={1} className={field} value={f.channel} onChange={set('channel')} /></div>
          </>
        ) : (
          <div><label htmlFor="cam-rtsp" className={label}>RTSP address</label>
            <input id="cam-rtsp" className={field} value={f.rtsp} onChange={set('rtsp')} placeholder="rtsp://user:password@192.168.1.20:554/stream1" autoComplete="off" />
            {cam && <p className="text-[12px] text-slate-500 mt-1">The password is hidden as ****. Leave it as it is to keep it, or type the full address again.</p>}</div>
        )}
        <label className="flex items-center gap-2 text-[14px] text-slate-800 dark:text-slate-100"><input type="checkbox" checked={f.enabled} onChange={set('enabled')} /> Show this camera</label>
        <p className="text-[12px] text-slate-500">The password is saved encrypted on the server and is never shown again. The server must be able to reach this address (see the setup guide).</p>
        {err && <p role="alert" className="text-[13px] font-bold text-rose-600">{err}</p>}
      </div>
    </Modal>
  );
}

/** Add every channel of a CP Plus recorder at once (Camera 1 … Camera N). */
function RecorderForm({ onClose, onSaved }) {
  const [f, setF] = useState({ host: '', port: 554, username: 'admin', password: '', count: 6 });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = async () => {
    const n = Math.min(Math.max(parseInt(f.count, 10) || 0, 1), 32);
    setBusy(true); setErr('');
    for (let ch = 1; ch <= n; ch++) {
      const r = await api('saveCamera', { name: `Camera ${ch}`, kind: 'CPPLUS', host: f.host, port: f.port, username: f.username, password: f.password, channel: ch, enabled: true });
      if (r?.error !== 'False') { setBusy(false); setErr(`Camera ${ch}: ${r?.message || 'could not save'}`); return; }
    }
    setBusy(false);
    onSaved();
  };
  return (
    <Modal title="Add a CP Plus recorder" onClose={onClose}
      footer={<><Btn onClick={onClose}>Cancel</Btn><Btn primary disabled={busy} onClick={save}>{busy ? 'Adding…' : `Add ${f.count || ''} cameras`}</Btn></>}>
      <div className="space-y-3">
        <p className="text-[13px] text-slate-600 dark:text-slate-300">Adds one camera for each channel of the recorder (Camera 1, Camera 2 …). You can rename them afterwards.</p>
        <div className="grid grid-cols-3 gap-2">
          <div className="col-span-2"><label htmlFor="rec-host" className={label}>Recorder IP address</label>
            <input id="rec-host" className={field} value={f.host} onChange={set('host')} placeholder="192.168.1.108" /></div>
          <div><label htmlFor="rec-port" className={label}>RTSP port</label>
            <input id="rec-port" type="number" className={field} value={f.port} onChange={set('port')} /></div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div><label htmlFor="rec-user" className={label}>User name</label>
            <input id="rec-user" className={field} value={f.username} onChange={set('username')} autoComplete="off" /></div>
          <div><label htmlFor="rec-pass" className={label}>Password</label>
            <input id="rec-pass" type="password" className={field} value={f.password} onChange={set('password')} autoComplete="new-password" /></div>
        </div>
        <div><label htmlFor="rec-count" className={label}>Number of cameras</label>
          <input id="rec-count" type="number" min={1} max={32} className={field} value={f.count} onChange={set('count')} /></div>
        {err && <p role="alert" className="text-[13px] font-bold text-rose-600">{err}</p>}
      </div>
    </Modal>
  );
}

/** The list of cameras with edit / remove / order / test. */
function ManagePanel({ cams, reload, onClose }) {
  const toast = useToast();
  const [edit, setEdit] = useState(null); // camera | 'new' | 'recorder'
  const [test, setTest] = useState({}); // id -> { busy, url, err }
  const move = async (i, d) => {
    const ids = cams.map((c) => c.id);
    const j = i + d;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    await api('orderCameras', { ids });
    reload();
  };
  const remove = async (c) => {
    if (!window.confirm(`Remove the camera “${c.name}”?`)) return;
    const r = await api('deleteCamera', { id: c.id });
    if (r?.error !== 'False') return toast.error?.(r?.message || 'Could not remove');
    reload();
  };
  const runTest = async (c) => {
    setTest((t) => ({ ...t, [c.id]: { busy: true } }));
    try { const url = await fetchSnapshot(c.id); setTest((t) => ({ ...t, [c.id]: { url } })); }
    catch (e) { setTest((t) => ({ ...t, [c.id]: { err: e.message } })); }
  };
  return (
    <Modal wide title="Manage cameras" onClose={onClose} footer={<Btn onClick={onClose}>Done</Btn>}>
      <div className="flex flex-wrap gap-2 mb-3">
        <Btn primary onClick={() => setEdit('recorder')}><Cctv size={15} /> Add a CP Plus recorder</Btn>
        <Btn onClick={() => setEdit('new')}><Plus size={15} /> Add one camera</Btn>
      </div>
      {!cams.length && <p className="text-[14px] text-slate-500">No cameras yet. For a CP Plus recorder with 6 cameras, use “Add a CP Plus recorder”.</p>}
      <ul className="divide-y divide-slate-200 dark:divide-slate-800">
        {cams.map((c, i) => (
          <li key={c.id} className="py-2.5 flex flex-wrap items-center gap-2">
            <div className="flex flex-col">
              <button type="button" aria-label={`Move ${c.name} up`} disabled={i === 0} onClick={() => move(i, -1)} className="p-0.5 text-slate-500 disabled:opacity-30"><ArrowUp size={14} /></button>
              <button type="button" aria-label={`Move ${c.name} down`} disabled={i === cams.length - 1} onClick={() => move(i, 1)} className="p-0.5 text-slate-500 disabled:opacity-30"><ArrowDown size={14} /></button>
            </div>
            <div className="flex-1 min-w-[180px]">
              <p className="text-[14px] font-bold text-slate-900 dark:text-white">{c.name} {!c.enabled && <span className="text-[11px] font-bold text-slate-500">· hidden</span>}</p>
              <p className="text-[12px] text-slate-500 break-all">{c.kind === 'CPPLUS' ? `CP Plus · ${c.host}:${c.port} · channel ${c.channel}` : c.rtsp}</p>
              {test[c.id]?.err && <p className="text-[12px] font-bold text-rose-600">{test[c.id].err}</p>}
            </div>
            {test[c.id]?.url && <img src={test[c.id].url} alt={`Test picture from ${c.name}`} className="h-14 rounded border border-slate-200 dark:border-slate-700" />}
            <Btn onClick={() => runTest(c)} disabled={test[c.id]?.busy}><Camera size={14} /> {test[c.id]?.busy ? 'Testing…' : 'Test'}</Btn>
            <Btn onClick={() => setEdit(c)}><Pencil size={14} /> Edit</Btn>
            <Btn onClick={() => remove(c)} aria-label={`Remove ${c.name}`}><Trash2 size={14} /></Btn>
          </li>
        ))}
      </ul>
      {edit === 'recorder' && <RecorderForm onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reload(); }} />}
      {edit && edit !== 'recorder' && <CameraForm cam={edit === 'new' ? null : edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reload(); }} />}
    </Modal>
  );
}

export default function Cameras() {
  const [cams, setCams] = useState(null);
  const [error, setError] = useState('');
  const [server, setServer] = useState(null);
  const [manage, setManage] = useState(false);
  const [big, setBig] = useState(null);
  const [cols, setCols] = useState(() => Number(localStorage.getItem('cameras_cols')) || 3);

  const load = useCallback(async () => {
    const [r, s] = await Promise.all([api('getCameras', {}), api('cameraServerStatus', {})]);
    if (r?.error !== 'False') { setError(r?.message || 'Could not load the cameras'); setCams([]); return; }
    setError(''); setCams(r.data.cameras || []); setServer(s?.data || null);
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { localStorage.setItem('cameras_cols', String(cols)); }, [cols]);

  const shown = (cams || []).filter((c) => c.enabled);
  const grid = { 1: 'grid-cols-1', 2: 'grid-cols-1 sm:grid-cols-2', 3: 'grid-cols-1 sm:grid-cols-2 xl:grid-cols-3', 4: 'grid-cols-1 sm:grid-cols-2 xl:grid-cols-4' }[cols];

  return (
    <div className="p-3 sm:p-5 h-full overflow-y-auto">
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <Cctv size={22} className="text-brand-700 dark:text-brand-300" />
        <h1 className="text-[20px] font-black text-slate-900 dark:text-white mr-auto">Cameras</h1>
        <label className="text-[13px] text-slate-600 dark:text-slate-300 flex items-center gap-1.5">Per row
          <select aria-label="Cameras per row" value={cols} onChange={(e) => setCols(Number(e.target.value))} className="h-9 px-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-[14px]">
            {[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
        <Btn onClick={load}><RefreshCw size={14} /> Refresh</Btn>
        <Btn primary onClick={() => setManage(true)}><Settings2 size={15} /> Manage cameras</Btn>
      </div>

      {error && <p role="alert" className="mb-3 text-[14px] font-bold text-rose-600">{error}</p>}
      {server && !server.running && (
        <div role="status" className="mb-4 flex gap-2 p-3 rounded-xl border border-amber-300 bg-amber-50 dark:bg-amber-950/40 dark:border-amber-800 text-amber-900 dark:text-amber-100 text-[13px]">
          <AlertTriangle size={16} className="shrink-0 mt-0.5" />
          <span>The video server (go2rtc) is not running on the CRM server yet, so cameras cannot play. Your IT person can set it up with the guide in <b>docs/CAMERAS.md</b>.</span>
        </div>
      )}

      {cams === null ? (
        <p className="text-[14px] text-slate-500 flex items-center gap-2"><Loader2 size={16} className="animate-spin" /> Loading…</p>
      ) : !shown.length ? (
        <div className="max-w-md mx-auto mt-10 text-center">
          <Cctv size={40} className="mx-auto text-slate-400" />
          <p className="mt-3 text-[16px] font-bold text-slate-800 dark:text-slate-100">No cameras yet</p>
          <p className="mt-1 text-[14px] text-slate-500">Add your recorder once and every camera shows here. Only Admins of this workspace can see them.</p>
          <Btn primary className="mt-4" onClick={() => setManage(true)}><Plus size={15} /> Add cameras</Btn>
        </div>
      ) : (
        <div className={cx('grid gap-3', grid)}>
          {shown.map((c) => (
            <figure key={c.id} className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1e1c26]">
              <CameraView cam={c} className="aspect-video" />
              <figcaption className="flex items-center gap-2 px-3 py-2">
                <span className="text-[14px] font-bold text-slate-900 dark:text-white truncate mr-auto">{c.name}</span>
                <button type="button" onClick={() => setBig(c)} aria-label={`Open ${c.name} full size`} className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"><Maximize2 size={16} /></button>
              </figcaption>
            </figure>
          ))}
        </div>
      )}

      {big && (
        <div role="dialog" aria-modal="true" aria-label={big.name} className="fixed inset-0 z-[90] bg-black/90 flex flex-col" onKeyDown={(e) => e.key === 'Escape' && setBig(null)}>
          <div className="flex items-center gap-2 px-4 py-2 text-white">
            <span className="font-bold mr-auto">{big.name}</span>
            <button type="button" autoFocus onClick={() => setBig(null)} aria-label="Close" className="p-2 rounded-lg hover:bg-white/15"><X size={20} /></button>
          </div>
          <CameraView cam={big} quality="main" className="flex-1" />
        </div>
      )}
      {manage && <ManagePanel cams={cams || []} reload={load} onClose={() => { setManage(false); load(); }} />}
    </div>
  );
}
