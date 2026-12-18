import { FestivalCardDecor } from '../../Utils/Festival/Festival';
import React, { useEffect, useRef, useState, useCallback } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Video, VideoOff, Mic, MicOff, Keyboard, CalendarPlus, Copy, Plus, Users, ArrowRight } from 'lucide-react';
import Backend from '../../Backend/Backend';
import { useToast } from '../../context/ToastContext';
import { Button, Card, PageHeader, Field, inputClass, EmptyState } from '../../Utils/ui';
import { useCalls } from '../../Calls/CallProvider';
import { meetBase } from '../../Utils/appMode';
import PageHero, { heroMainBtn, heroQuietBtn, softCard } from '../../Utils/PageHero';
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

  const scheduleForm = schedule && (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 items-end">
      <Field label="Title" className="sm:col-span-1"><input className={inputClass} value={schedule.title} onChange={(e) => setSchedule({ ...schedule, title: e.target.value })} placeholder="Weekly marketing call" /></Field>
      <Field label="When"><input type="datetime-local" className={inputClass} value={schedule.when} onChange={(e) => setSchedule({ ...schedule, when: e.target.value })} /></Field>
      <div className="flex gap-2"><Button variant="primary" onClick={saveSchedule}>Create link</Button><Button onClick={() => setSchedule(null)}>Cancel</Button></div>
    </div>
  );

  return (
    <div className="w-full min-w-0 max-w-[1180px] mx-auto space-y-4">
      {/* tablets and computers: the purple card holds new meeting, schedule and join */}
      <PageHero className="hidden md:block" icon={Video} eyebrow="Video meetings" title="Meet" text="Meetings with screen sharing. Send the link to anyone: people outside your company join as guests, no account needed.">
        <div className="flex flex-wrap items-center gap-2.5">
          <button type="button" onClick={instant} className={heroMainBtn}><Plus size={18} /> New meeting</button>
          <button type="button" onClick={() => setSchedule({ title: '', when: '' })} className={heroQuietBtn}><CalendarPlus size={17} /> Schedule</button>
          <div className="relative flex-1 min-w-[240px] max-w-md ml-auto">
            <Keyboard size={17} className="absolute left-4 top-1/2 -translate-y-1/2 text-white/70" aria-hidden="true" />
            <input value={join} onChange={(e) => setJoin(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && doJoin()} placeholder="Enter a code or link" aria-label="Meeting code or link"
              className="w-full h-11 pl-11 pr-3 rounded-xl bg-white/10 focus:bg-white/15 border border-transparent focus:border-white/30 text-[15px] text-white placeholder:text-white/60 outline-none" />
          </div>
          <button type="button" onClick={doJoin} disabled={!join.trim()} className={heroQuietBtn}>Join <ArrowRight size={16} /></button>
        </div>
      </PageHero>
      {schedule && (
        <section className={`hidden md:block ${softCard} p-5`}>
          <h2 className="mb-3 text-[16px] font-black text-slate-900 dark:text-white">Schedule a meeting</h2>
          {scheduleForm}
        </section>
      )}
      {/* phones: unchanged */}
      <Card className="md:hidden p-4 space-y-3">
        <h2 className="text-base font-semibold text-slate-900 dark:text-white">Start or join</h2>
        <div className="grid grid-cols-2 gap-2 [&>button]:h-12 [&>button]:justify-center">
          <Button variant="primary" icon={Plus} onClick={instant}>New meeting</Button>
          <Button icon={CalendarPlus} onClick={() => setSchedule({ title: '', when: '' })}>Schedule</Button>
        </div>
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Keyboard size={16} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input value={join} onChange={(e) => setJoin(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && doJoin()}
              placeholder="Enter a code or link" className={`${inputClass} pl-8`} aria-label="Meeting code or link" />
          </div>
          <Button onClick={doJoin} disabled={!join.trim()}>Join</Button>
        </div>
        {schedule && <div className="pt-2 border-t border-slate-200 dark:border-slate-800">{scheduleForm}</div>}
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
      <Card className="md:col-span-2 md:!rounded-2xl overflow-hidden">
        <div className="p-3 md:px-5 md:py-4 border-b border-slate-200 dark:border-slate-800 text-sm md:text-[16px] font-semibold md:font-black text-slate-900 dark:text-white">Your meetings</div>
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
      <section className={`hidden md:block ${softCard} overflow-hidden`}>
        <h2 className="px-5 pt-4 pb-3 text-[16px] font-black text-slate-900 dark:text-white">In a meeting you can</h2>
        {['Share your screen', 'Turn your camera on or off', 'Mute and unmute', 'Raise your hand and send reactions', 'Chat with everyone in the meeting', 'Pin a person or the presentation', 'Host: mute, remove people, end for all'].map((t) => (
          <p key={t} className="flex items-center gap-3 px-5 py-2.5 border-t border-slate-100 dark:border-slate-700/60 text-[14px] font-bold text-slate-800 dark:text-slate-100">
            <span className="w-2 h-2 rounded-full bg-[#6d4fc7] shrink-0" aria-hidden="true" /> {t}
          </p>
        ))}
        <p className="px-5 py-3 border-t border-slate-100 dark:border-slate-700/60 text-[13px] text-slate-500 dark:text-slate-400">Best for up to 8 people. You can also start a call from any chat.</p>
      </section>
      </div>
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
    return (
      <PageHero className="max-w-[1180px] mx-auto" icon={Video} eyebrow="Meeting in progress" title={info?.title || 'Meeting'} text="You are in this meeting."
        actions={<button type="button" onClick={() => calls.setMinimized(false)} className={heroMainBtn}>Open meeting <ArrowRight size={17} /></button>} />
    );
  }

  const others = info?.in_call || [];
  const ctrl = (on) => `w-12 h-12 rounded-2xl flex items-center justify-center text-white cursor-pointer backdrop-blur ${on ? 'bg-white/15 hover:bg-white/25' : 'bg-red-500 hover:bg-red-600'}`;
  return (
    <div className="w-full min-w-0 max-w-[1180px] mx-auto">
      <section className="relative overflow-hidden page-hero rounded-3xl sm:rounded-2xl bg-gradient-to-br from-brand-800 via-brand-plum to-brand-900 text-white p-4 sm:px-5 sm:pt-5 sm:pb-3.5 shadow-lg shadow-brand-800/20">
<FestivalCardDecor />
        <span aria-hidden="true" className="pointer-events-none absolute -top-32 -right-16 w-[300px] h-[300px] rounded-full bg-white/[0.08]" />
        <div className="relative grid grid-cols-1 lg:grid-cols-5 gap-5 lg:gap-8 items-center">
          <div className="lg:col-span-3">
            <div className="relative aspect-video rounded-2xl overflow-hidden bg-gradient-to-br from-[#2a1f57] to-[#1c1438] ring-1 ring-white/10">
              {cam ? <video ref={preview} autoPlay playsInline muted className="absolute inset-0 w-full h-full object-cover -scale-x-100" />
                : (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-3">
                    <span className="w-16 h-16 rounded-2xl bg-white/10 flex items-center justify-center"><VideoOff size={28} aria-hidden="true" /></span>
                    <span className="text-[14px] font-bold text-white/75">Camera is off</span>
                  </div>
                )}
              <span className="absolute left-3 top-3 px-2.5 py-1 rounded-lg bg-black/45 backdrop-blur text-[13px] font-bold">You</span>
              <div className="absolute bottom-3 inset-x-0 flex justify-center gap-2.5">
                <button type="button" onClick={() => setMic((v) => !v)} className={ctrl(mic)} aria-label={mic ? 'Mute' : 'Unmute'} aria-pressed={!mic}>{mic ? <Mic size={20} /> : <MicOff size={20} />}</button>
                <button type="button" onClick={() => setCam((v) => !v)} className={ctrl(cam)} aria-label={cam ? 'Turn camera off' : 'Turn camera on'} aria-pressed={!cam}>{cam ? <Video size={20} /> : <VideoOff size={20} />}</button>
              </div>
            </div>
          </div>
          <div className="lg:col-span-2 min-w-0">
            <p className="text-[13px] font-bold uppercase tracking-wide text-white/70">Ready to join?</p>
            <h1 className="mt-1 text-[24px] sm:text-[28px] leading-tight font-black break-words">{info?.title || 'Meeting'}</h1>
            <p className="mt-3 flex items-start gap-2 text-[14px] text-white/85">
              <span className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${others.length ? 'bg-emerald-400' : 'bg-white/40'}`} aria-hidden="true" />
              <span>{!info ? 'Loading…' : others.length ? `${others.join(', ')} ${others.length === 1 ? 'is' : 'are'} in the meeting` : 'No one else is here yet'}</span>
            </p>
            <div className="mt-3 flex flex-wrap gap-2 text-[13px] font-bold">
              <span className="h-8 px-3 rounded-lg bg-white/10 inline-flex items-center font-mono">{code}</span>
              <span className="h-8 px-3 rounded-lg bg-white/10 inline-flex items-center gap-1.5">{mic ? <Mic size={14} /> : <MicOff size={14} />} Mic {mic ? 'on' : 'off'}</span>
              <span className="h-8 px-3 rounded-lg bg-white/10 inline-flex items-center gap-1.5">{cam ? <Video size={14} /> : <VideoOff size={14} />} Camera {cam ? 'on' : 'off'}</span>
            </div>
            <div className="mt-5 flex flex-col gap-2">
              <button type="button" onClick={joinNow} disabled={!info || joining} className={`${heroMainBtn} !h-12 w-full`}>{joining ? 'Joining…' : 'Join now'} {!joining && <ArrowRight size={18} />}</button>
              {localStorage.getItem('accountKind') !== 'guest' && (
                <button type="button" className={`${heroQuietBtn} w-full`}
                  onClick={() => navigator.clipboard?.writeText(linkFor(code)).then(() => toast.success('Invite link copied. Anyone with it can join as a guest.')).catch(() => {})}><Copy size={16} /> Copy invite link</button>
              )}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
