import React, { useEffect, useRef, useState, useCallback } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Video, VideoOff, Mic, MicOff, Keyboard, CalendarPlus, Copy, Plus, Users, ArrowRight } from 'lucide-react';
import Backend from '../../Backend/Backend';
import { useToast } from '../../context/ToastContext';
import { Button, Card, PageHeader, Field, inputClass, EmptyState } from '../../Utils/ui';
import { useCalls } from '../../Calls/CallProvider';
import { meetBase } from '../../Utils/appMode';
import { getPrefs, camConstraints } from '../../Utils/Prefs/prefs';

// The link works for outside people too: it names the workspace, and signed-out visitors join as guests
const linkFor = (code) => `${meetBase()}#/Meet/${code}?w=${localStorage.getItem('workspaceId') || 1}`;
const CODE_RE = /^[a-z]{3}-[a-z]{4}-[a-z]{3}$/;

/** Meet home (new / schedule / join) and the lobby for one meeting (#/Meet/abc-defg-hij). */
export default function Meet() {
  const { code } = useParams();
  return code ? <Lobby code={code.toLowerCase()} /> : <MeetHome />;
}

function MeetHome() {
  const navigate = useNavigate();
  const toast = useToast();
  const [join, setJoin] = useState('');
  const [meetings, setMeetings] = useState([]);
  const [schedule, setSchedule] = useState(null);

  const load = useCallback(async () => {
    const backend = await new Backend().init();
    const r = await backend.call('getMyMeetings');
    if (r?.error === 'False') setMeetings(r.data || []);
  }, []);
  useEffect(() => { load(); }, [load]);

  const create = async (data = {}) => {
    const backend = await new Backend().init();
    const r = await backend.call('createMeeting', data);
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not create the meeting'); return null; }
    return r.data.code;
  };
  const instant = async () => { const c = await create(); if (c) navigate(`/Meet/${c}`); };
  const doJoin = () => {
    const v = join.trim().toLowerCase().replace(/.*#\/meet\//i, '').replace(/[?#].*$/, '');
    if (!CODE_RE.test(v)) return toast.warning('Enter a code like abc-defg-hij, or paste the meeting link');
    navigate(`/Meet/${v}`);
  };
  const saveSchedule = async () => {
    const c = await create({ title: schedule.title, scheduled_for: schedule.when || null });
    if (!c) return;
    try { await navigator.clipboard.writeText(linkFor(c)); toast.success('Meeting created. The link is copied: paste it in an email or message to invite anyone.'); } catch (e) { toast.success('Meeting created'); }
    setSchedule(null);
    load();
  };

  return (
    <div className="w-full min-w-0 space-y-4">
      <div className="hidden md:block"><PageHeader title="Meet" subtitle="Video meetings with screen sharing. Send the link to anyone: people outside your company join as guests, no account needed." /></div>
      <div className="grid md:grid-cols-3 gap-4">
        <Card className="p-4 md:p-5 space-y-3 md:col-span-2">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">Start or join</h2>
          <div className="grid grid-cols-2 gap-2 md:flex md:flex-wrap [&>button]:h-12 md:[&>button]:h-auto [&>button]:justify-center">
            <Button variant="primary" icon={Plus} onClick={instant}>New meeting</Button>
            <Button icon={CalendarPlus} onClick={() => setSchedule({ title: '', when: '' })}>Schedule</Button>
          </div>
          <div className="flex gap-2 md:max-w-md">
            <div className="relative flex-1">
              <Keyboard size={16} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
              <input value={join} onChange={(e) => setJoin(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && doJoin()}
                placeholder="Enter a code or link" className={`${inputClass} pl-8`} aria-label="Meeting code or link" />
            </div>
            <Button onClick={doJoin} disabled={!join.trim()}>Join</Button>
          </div>
          {schedule && (
            <div className="grid sm:grid-cols-3 gap-2 items-end pt-2 border-t border-slate-200 dark:border-slate-800">
              <Field label="Title" className="sm:col-span-1"><input className={inputClass} value={schedule.title} onChange={(e) => setSchedule({ ...schedule, title: e.target.value })} placeholder="Weekly marketing call" /></Field>
              <Field label="When"><input type="datetime-local" className={inputClass} value={schedule.when} onChange={(e) => setSchedule({ ...schedule, when: e.target.value })} /></Field>
              <div className="flex gap-2"><Button variant="primary" onClick={saveSchedule}>Create link</Button><Button onClick={() => setSchedule(null)}>Cancel</Button></div>
            </div>
          )}
        </Card>
        <Card className="hidden md:block p-5 text-sm text-slate-600 dark:text-slate-400 space-y-2">
          <h3 className="font-semibold text-slate-900 dark:text-white">In a meeting you can</h3>
          <ul className="list-disc pl-5 space-y-1">
            <li>Share your screen</li><li>Turn your camera on or off</li><li>Mute and unmute</li><li>Raise your hand and send reactions</li>
            <li>Chat with everyone in the meeting</li><li>Pin a person or the presentation</li><li>Host: mute, turn off camera, remove people, end for all</li>
          </ul>
          <p className="text-xs">Best for up to 8 people. Start a call from any chat too (phone and camera buttons).</p>
        </Card>
      </div>

      <Card>
        <div className="p-3 border-b border-slate-200 dark:border-slate-800 text-sm font-semibold text-slate-900 dark:text-white">Your meetings</div>
        {meetings.length === 0 ? <EmptyState icon={Video} title="No meetings yet">Meetings you create or join appear here.</EmptyState> : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {meetings.map((m) => (
              <li key={m.code} className="flex flex-wrap md:flex-nowrap items-center gap-2 md:gap-3 px-4 py-3">
                <div className="min-w-0 basis-full md:basis-auto flex-1">
                  <p className="font-medium text-slate-900 dark:text-white truncate">{m.title} {m.live ? <span className="ml-1 text-xs px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400">Live now</span> : null}</p>
                  <p className="text-xs text-slate-500">{m.code} · {m.scheduled_for ? new Date(m.scheduled_for).toLocaleString() : `created ${new Date(m.date_created).toLocaleDateString()}`} · host {m.host_name}</p>
                </div>
                <Button size="sm" icon={Copy} onClick={() => navigator.clipboard?.writeText(linkFor(m.code)).then(() => toast.success('Link copied')).catch(() => {})}>Link</Button>
                <Button size="sm" variant="primary" icon={ArrowRight} onClick={() => navigate(`/Meet/${m.code}`)}>Join</Button>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

function Lobby({ code }) {
  const navigate = useNavigate();
  const toast = useToast();
  const calls = useCalls();
  const [info, setInfo] = useState(null);
  const [mic, setMic] = useState(() => !getPrefs().joinMuted); // Preferences → Audio and video
  const [cam, setCam] = useState(true);
  const [joining, setJoining] = useState(false);
  const autoJoined = useRef(false);
  const preview = useRef(null);
  const stream = useRef(null);

  useEffect(() => {
    (async () => {
      const backend = await new Backend().init();
      const r = await backend.call('getMeeting', { code });
      if (r?.error === 'False') setInfo(r.data);
      else { toast.error(r?.message || 'Meeting not found'); navigate('/Meet'); }
    })();
  }, [code]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    let alive = true;
    (async () => {
      stream.current?.getVideoTracks().forEach((t) => t.stop());
      if (!cam) { if (preview.current) preview.current.srcObject = null; return; }
      try {
        const s = await navigator.mediaDevices.getUserMedia({ video: camConstraints() });
        if (!alive) { s.getTracks().forEach((t) => t.stop()); return; }
        stream.current = s;
        if (preview.current) preview.current.srcObject = s;
      } catch (e) { setCam(false); toast.warning('Camera not available'); }
    })();
    return () => { alive = false; };
  }, [cam]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => stream.current?.getTracks().forEach((t) => t.stop()), []);

  const joinNow = async () => {
    setJoining(true);
    stream.current?.getTracks().forEach((t) => t.stop());
    const ok = await calls.joinMeeting(code, { mic, camera: cam });
    setJoining(false);
    if (ok) navigate('/Meet');
  };

  // "Show the camera check before joining a meeting" turned off: join straight away
  useEffect(() => {
    if (!info || autoJoined.current || getPrefs().joinPreview || calls.call) return;
    autoJoined.current = true;
    joinNow();
  }, [info]); // eslint-disable-line react-hooks/exhaustive-deps

  if (calls.call?.meeting_code === code) {
    return <Card className="p-6 text-sm">You are in this meeting. <Button size="sm" className="ml-2" onClick={() => calls.setMinimized(false)}>Open meeting</Button></Card>;
  }

  return (
    <div className="w-full min-w-0 grid lg:grid-cols-5 gap-6 items-center max-w-5xl mx-auto py-4">
      <div className="lg:col-span-3">
        <div className="relative aspect-video rounded-2xl overflow-hidden bg-slate-900">
          {cam ? <video ref={preview} autoPlay playsInline muted className="absolute inset-0 w-full h-full object-cover -scale-x-100" />
            : <div className="absolute inset-0 flex items-center justify-center text-slate-400 text-sm">Camera is off</div>}
          <div className="absolute bottom-3 inset-x-0 flex justify-center gap-3">
            <button type="button" onClick={() => setMic((v) => !v)} className={`w-12 h-12 rounded-full flex items-center justify-center text-white cursor-pointer ${mic ? 'bg-slate-700/90 hover:bg-slate-600' : 'bg-red-500'}`} aria-label={mic ? 'Mute' : 'Unmute'} aria-pressed={!mic}>{mic ? <Mic size={20} /> : <MicOff size={20} />}</button>
            <button type="button" onClick={() => setCam((v) => !v)} className={`w-12 h-12 rounded-full flex items-center justify-center text-white cursor-pointer ${cam ? 'bg-slate-700/90 hover:bg-slate-600' : 'bg-red-500'}`} aria-label={cam ? 'Turn camera off' : 'Turn camera on'} aria-pressed={!cam}>{cam ? <Video size={20} /> : <VideoOff size={20} />}</button>
          </div>
        </div>
      </div>
      <div className="lg:col-span-2 text-center lg:text-left space-y-3">
        <h1 className="text-2xl font-semibold text-slate-900 dark:text-white">{info?.title || 'Meeting'}</h1>
        <p className="text-sm text-slate-500">{info ? (info.in_call?.length ? <><Users size={14} className="inline -mt-0.5 mr-1" aria-hidden="true" />{info.in_call.join(', ')} {info.in_call.length === 1 ? 'is' : 'are'} in the meeting</> : 'No one else is here yet') : 'Loading…'}</p>
        <p className="text-xs text-slate-500 font-mono">{code}</p>
        <div className="flex flex-wrap gap-2 justify-center lg:justify-start">
          <Button variant="primary" onClick={joinNow} disabled={!info || joining}>{joining ? 'Joining…' : 'Join now'}</Button>
          {localStorage.getItem('accountKind') !== 'guest' && <Button icon={Copy} onClick={() => navigator.clipboard?.writeText(linkFor(code)).then(() => toast.success('Invite link copied. Anyone with it can join as a guest.')).catch(() => {})}>Copy invite link</Button>}
        </div>
      </div>
    </div>
  );
}
