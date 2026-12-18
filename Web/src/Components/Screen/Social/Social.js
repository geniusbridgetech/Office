import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertTriangle, BarChart3, CalendarDays, Check, CheckCheck, ChevronLeft, ChevronRight, Clock, ExternalLink, History, Image as ImageIcon, Inbox, Link2,
  Loader2, MessageSquare, PenSquare, Plug, Plus, RefreshCw, Repeat, Send, Sparkles, Trash2, Upload, UserPlus, Video, Wand2, X, Zap, Pencil,
  Share2, Heart, Eye, Users, ShieldCheck, ListChecks, Globe2, Lightbulb, Settings2, Phone, Mail, BadgeCheck,
} from 'lucide-react';
import { api, Btn, cx, fileUrl, Modal, uploadFile } from '../Office/officeCommon';
import { useToast } from '../../context/ToastContext';
import PageHero, { heroMainBtn, softCard } from '../../Utils/PageHero';

/**
 * Social: connect the company's social accounts once, write a post once and send it to all of them.
 * Parts: New post (with the AI writer), Calendar, History, Approval, Inbox, Reports, Media library, Auto posts, Accounts.
 * The server decides who may do what (boot.can); this screen only hides what a person cannot use.
 */
const card = softCard;
const tile = 'rounded-xl border border-slate-200/80 dark:border-slate-700/70 bg-slate-50/70 dark:bg-white/[0.03]';
const input = 'h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#16151c] text-[15px] text-slate-900 dark:text-white outline-none placeholder:text-slate-400 focus:border-brand-800 focus:ring-2 focus:ring-brand-800/20 disabled:opacity-60';
const area = cx(input, 'h-auto py-2 w-full leading-relaxed');
const lab = 'block text-[13px] font-bold text-slate-700 dark:text-slate-300 mb-1';
const h2 = 'text-[18px] font-black text-slate-900 dark:text-white';
const sub = 'text-[14px] text-slate-600 dark:text-slate-400';
const when = (d) => (d ? new Date(d).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '');
const good = (r) => r?.error === 'False';

// Each platform's own colour and two letters; drawn here so no brand picture files are needed
const BRAND = { whatsapp: ['#128C7E', 'WA'], instagram: ['#C13584', 'IG'], facebook: ['#1877F2', 'FB'], linkedin: ['#0A66C2', 'in'], telegram: ['#229ED9', 'TG'], x: ['#111111', 'X'], pinterest: ['#BD081C', 'P'], youtube: ['#CC0000', 'YT'], google: ['#3367D6', 'G'] };
function Mark({ platform, size = 32 }) {
  const [bg, t] = BRAND[platform] || ['#64748b', '?'];
  return <span aria-hidden="true" style={{ background: bg, width: size, height: size, fontSize: size * 0.4 }} className="shrink-0 rounded-lg inline-flex items-center justify-center font-black text-white">{t}</span>;
}
const STATUS = {
  draft: ['Draft', 'bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-200'], waiting: ['Waiting for approval', 'bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-100'],
  scheduled: ['Scheduled', 'bg-sky-100 text-sky-900 dark:bg-sky-900/40 dark:text-sky-100'], sending: ['Sending…', 'bg-sky-100 text-sky-900 dark:bg-sky-900/40 dark:text-sky-100'],
  sent: ['Sent', 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200'], partial: ['Partly sent', 'bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-100'],
  failed: ['Failed', 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-200'], rejected: ['Sent back', 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-200'],
  pending: ['Not sent yet', 'bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-200'],
};
const Pill = ({ s, children }) => <span className={cx('inline-flex items-center gap-1 whitespace-nowrap text-[12px] font-black px-2.5 py-0.5 rounded-full', (STATUS[s] || STATUS.draft)[1])}>{children || (STATUS[s] || STATUS.draft)[0]}</span>;
const Empty = ({ icon: Icon, title, text, children }) => (
  <div className="py-12 text-center"><span className="mx-auto w-14 h-14 rounded-2xl bg-brand-800/10 text-brand-800 dark:bg-white/10 dark:text-white inline-flex items-center justify-center"><Icon size={26} aria-hidden="true" /></span><p className="mt-3 text-[16px] font-black text-slate-900 dark:text-white">{title}</p>
    <p className={cx(sub, 'mt-1 max-w-md mx-auto')}>{text}</p>{children && <div className="mt-3 flex justify-center">{children}</div>}</div>
);
const TONE = {
  brand: 'bg-gradient-to-br from-brand-800 to-brand-plum text-white', blue: 'bg-[#2563c9] text-white', green: 'bg-emerald-600 text-white',
  amber: 'bg-amber-500 text-white', violet: 'bg-[#7c3aed] text-white', slate: 'bg-slate-700 text-white', rose: 'bg-rose-600 text-white',
};
function Head({ icon: Icon, tone = 'brand', title, text, children }) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <span className={cx('w-11 h-11 rounded-xl inline-flex items-center justify-center shrink-0 shadow-sm', TONE[tone])}><Icon size={20} aria-hidden="true" /></span>
      <div className="flex-1 min-w-[200px]"><h2 className={h2}>{title}</h2>{text && <p className={cx(sub, '!text-[13.5px] leading-snug')}>{text}</p>}</div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}
const Thumb = ({ m, className }) => (m.kind === 'video'
  ? <span className={cx('bg-slate-900 text-white flex items-center justify-center', className)}><Video size={22} aria-label="Video" /></span>
  : <img src={fileUrl(m.url)} alt={m.name || 'Photo'} className={cx('object-cover', className)} loading="lazy" />);

/* ───────────────────────── media picker (also the Media library tab) ───────────────────────── */

function useMedia() {
  const [media, setMedia] = useState(null);
  const load = useCallback(async () => { const r = await api('socialMedia'); if (good(r)) setMedia(r.data.media); }, []);
  return { media, setMedia, load };
}
async function uploadAll(files, tag, toast) {
  let last = null; const done = [];
  for (const f of files) {
    if (!/\.(jpe?g|png|webp|gif|mp4|mov|webm)$/i.test(f.name)) { toast.error(`${f.name}: only photos (JPG, PNG, WEBP, GIF) and videos (MP4, MOV, WEBM)`); continue; }
    try {
      const up = await uploadFile(f);
      const r = await api('socialMediaAdd', { url: up.url, name: up.name, bytes: up.bytes, tag });
      if (!good(r)) { toast.error(r?.message || `Could not save ${f.name}`); continue; }
      last = r.data.media; done.push({ url: up.url, name: up.name, kind: /\.(mp4|mov|webm)$/i.test(up.name) ? 'video' : 'image' });
    } catch (e) { toast.error(e.message); }
  }
  return { list: last, done };
}
function MediaLibrary({ canRemove, onPick }) {
  const toast = useToast();
  const { media, setMedia, load } = useMedia();
  const [tag, setTag] = useState('');
  const [busy, setBusy] = useState(false);
  const file = useRef(null);
  useEffect(() => { load(); }, [load]);
  const tags = useMemo(() => [...new Set((media || []).map((m) => m.tag).filter(Boolean))], [media]);
  const add = async (e) => {
    const files = [...e.target.files]; e.target.value = '';
    if (!files.length) return;
    setBusy(true);
    const r = await uploadAll(files, tag, toast);
    setBusy(false);
    if (r.list) { setMedia(r.list); toast.success(`${r.done.length} saved to the library`); }
  };
  const remove = async (m) => { const r = await api('socialMediaRemove', { id: m.id }); if (good(r)) setMedia(r.data.media); else toast.error(r?.message || 'Could not remove it'); };
  const list = (media || []).filter((m) => !tag || m.tag === tag);
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <select className={input} value={tag} onChange={(e) => setTag(e.target.value)} aria-label="Folder">
          <option value="">All folders</option>{[...new Set([...tags, 'Festival', 'Hiring', 'Offer', 'Logo'])].map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
        <span className="flex-1" />
        <input ref={file} type="file" multiple accept=".jpg,.jpeg,.png,.webp,.gif,.mp4,.mov,.webm" className="hidden" onChange={add} />
        <Btn primary disabled={busy} onClick={() => file.current?.click()}>{busy ? <Loader2 size={15} className="animate-spin" /> : <Upload size={15} />} Upload{tag ? ` to ${tag}` : ''}</Btn>
      </div>
      {!media ? <p className={cx(sub, 'mt-4 flex items-center gap-2')}><Loader2 size={14} className="animate-spin" /> Loading…</p>
        : !list.length ? <Empty icon={ImageIcon} title="No photos or videos here yet" text="Upload your logo, festival greetings, offers and hiring pictures once, and use them in any post. Files up to 20 MB." />
          : (
            <div className="mt-3 grid gap-3 grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
              {list.map((m) => (
                <div key={m.id} className={cx(card, 'overflow-hidden group hover:shadow-md transition-shadow')}>
                  <button type="button" disabled={!onPick} onClick={() => onPick?.(m)} className={cx('block w-full', onPick && 'cursor-pointer hover:opacity-80')} title={onPick ? 'Use in the post' : m.name}>
                    <Thumb m={m} className="w-full aspect-square group-hover:scale-[1.02] transition-transform" /></button>
                  <div className="px-2 py-1.5 flex items-center gap-1">
                    <span className="flex-1 min-w-0"><span className="block truncate text-[13px] font-bold text-slate-800 dark:text-slate-100">{m.name}</span>
                      <span className="block text-[12px] text-slate-500">{m.tag || 'No folder'}</span></span>
                    {canRemove && !onPick && <button type="button" onClick={() => remove(m)} aria-label={`Remove ${m.name}`} className="w-8 h-8 rounded-md inline-flex items-center justify-center text-slate-500 hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-900/30"><Trash2 size={15} /></button>}
                  </div>
                </div>
              ))}
            </div>
          )}
    </div>
  );
}

/* ───────────────────────── new post ───────────────────────── */

const toLocalInput = (d) => { const p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };
const blank = (at) => ({ id: 0, text: '', link: '', media: [], accounts: [], list_id: '', mode: at ? 'schedule' : 'now', at: at || '', repeat: '' });

function AiWriter({ onUse, onClose }) {
  const toast = useToast();
  const [idea, setIdea] = useState('');
  const [tone, setTone] = useState('Friendly');
  const [language, setLanguage] = useState('English');
  const [busy, setBusy] = useState(false);
  const [out, setOut] = useState(null);
  const go = async () => {
    if (idea.trim().length < 3) { toast.error('Write a few words about the post first'); return; }
    setBusy(true);
    const r = await api('socialCaption', { idea, tone, language });
    setBusy(false);
    if (!good(r)) { toast.error(r?.message || 'The AI writer could not be reached'); return; }
    setOut(r.data);
  };
  return (
    <Modal wide title="AI caption writer" onClose={onClose}>
      <label className={lab} htmlFor="ai-idea">What is the post about?</label>
      <textarea id="ai-idea" rows={3} className={area} value={idea} maxLength={1500} onChange={(e) => setIdea(e.target.value)} placeholder="We are hiring two Java developers in Ahmedabad, 3 years experience, apply by Friday" autoFocus />
      <div className="mt-2 flex flex-wrap items-end gap-2">
        <div><label className={lab} htmlFor="ai-tone">Tone</label><select id="ai-tone" className={input} value={tone} onChange={(e) => setTone(e.target.value)}>{['Friendly', 'Professional', 'Festive', 'Short and punchy'].map((t) => <option key={t}>{t}</option>)}</select></div>
        <div><label className={lab} htmlFor="ai-lang">Language</label><select id="ai-lang" className={input} value={language} onChange={(e) => setLanguage(e.target.value)}>{['English', 'Hindi', 'Gujarati', 'Hinglish'].map((t) => <option key={t}>{t}</option>)}</select></div>
        <Btn primary className="!h-10" disabled={busy} onClick={go}>{busy ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />} {out ? 'Write again' : 'Write it'}</Btn>
      </div>
      <p className={cx(sub, 'mt-2 !text-[13px]')}>The writer uses only what you type. Check names, dates and prices before you post.</p>
      {out && (
        <div className="mt-3 space-y-2">
          {[['Caption', `${out.caption}${out.hashtags.length ? `\n\n${out.hashtags.join(' ')}` : ''}`], out.short ? ['Short version (for X)', out.short] : null].filter(Boolean).map(([t, v]) => (
            <div key={t} className={cx(card, 'p-3')}>
              <p className="text-[13px] font-bold text-slate-700 dark:text-slate-300">{t}</p>
              <p className="mt-1 whitespace-pre-wrap text-[15px] text-slate-900 dark:text-white">{v}</p>
              <div className="mt-2 flex justify-end"><Btn onClick={() => { onUse(v); onClose(); }}><Check size={15} /> Use this</Btn></div>
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}

/* ───────────────────────── Make a video with AI: Claude writes and designs the scenes, Office makes the MP4 ───────────────────────── */

function AiVideo({ startTopic = '', onUse, onClose, open = true, onBusy }) {
  const toast = useToast();
  const [info, setInfo] = useState(null);
  const [topic, setTopic] = useState(startTopic);
  const [shape, setShape] = useState('short');
  const [length, setLength] = useState(30);
  const [model, setModel] = useState('claude-sonnet-5-5');
  const [music, setMusic] = useState('tune');
  const [song, setSong] = useState(null); // { url, name }
  const [upSong, setUpSong] = useState(false);
  const songFile = useRef(null);
  const [job, setJob] = useState(null); // { step, seconds }
  const [result, setResult] = useState(null);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => { api('socialVideoInit').then((r) => { if (good(r)) { setInfo(r.data); if (r.data.song) setSong(r.data.song); } else { toast.error(r?.message || 'Could not open'); onClose(); } }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const make = async () => {
    setResult(null);
    const r = await api('socialVideoMake', { topic, shape, length, model, music, song });
    if (!good(r)) { toast.error(r?.message || 'Could not start the video'); return; }
    setJob({ step: 'Starting…', seconds: 0 }); onBusy?.(true);
    for (;;) {
      await new Promise((ok) => setTimeout(ok, 3000));
      if (!alive.current) return;
      const st = await api('socialVideoStatus', { id: r.data.id });
      if (!good(st)) { setJob(null); onBusy?.(false); toast.error(st?.message || 'The video stopped'); return; }
      if (st.data.done) {
        setJob(null); onBusy?.(false);
        if (st.data.problem) toast.error(st.data.problem);
        else { setResult(st.data.result); onUse(st.data.result); toast.success('Your video is ready and added to the post.'); }
        return;
      }
      setJob({ step: st.data.step, seconds: st.data.seconds });
    }
  };
  const pill = (on) => cx('rounded-xl border-2 px-3 py-2 text-left cursor-pointer', on ? 'border-brand-800 bg-brand-800/5' : 'border-slate-200 dark:border-slate-700 hover:border-slate-400');
  // closed while the video is being made: keep working in the background, the video is added to the post when ready
  if (!open) return null;
  return (
    <Modal wide title="Make a video with AI" onClose={() => { if (job) toast.info?.('Still making the video. It is added to the post when ready.'); onClose(); }}>
      {!info ? <p className={cx(sub, 'py-6 flex items-center justify-center gap-2')}><Loader2 size={16} className="animate-spin" /> Loading…</p> : !info.ready ? <p className={cx(tile, 'p-4 text-[14px]')}>{info.problem}</p> : (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className="space-y-4">
            <div><label className={lab} htmlFor="av-topic">What is the video about?</label>
              <textarea id="av-topic" rows={4} className={area} value={topic} maxLength={3000} disabled={!!job} onChange={(e) => setTopic(e.target.value)}
                placeholder="For example: 3 tips to pass a US IT interview, and how Genius Bridge Technologies helps with interview preparation." /></div>
            <div><p className={lab}>Shape</p>
              <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Shape">
                {[['short', 'YouTube Short', 'Tall 9:16, for Shorts, Reels and stories'], ['wide', 'Wide video', '16:9, a normal YouTube video']].map(([id, t, d]) => (
                  <button key={id} type="button" role="radio" aria-checked={shape === id} disabled={!!job} onClick={() => setShape(id)} className={pill(shape === id)}>
                    <span className="block text-[14.5px] font-black text-slate-900 dark:text-white">{t}</span><span className="block text-[12.5px] text-slate-600 dark:text-slate-400">{d}</span></button>
                ))}
              </div></div>
            <div className="flex flex-wrap gap-4">
              <div><p className={lab}>Length</p>
                <div className="flex gap-2" role="radiogroup" aria-label="Length">
                  {info.lengths.map((n) => <button key={n} type="button" role="radio" aria-checked={length === n} disabled={!!job} onClick={() => setLength(n)} className={cx(pill(length === n), '!py-1.5 font-bold text-[14px]')}>{n} sec</button>)}
                </div></div>
              <div><label className={lab} htmlFor="av-model">Claude</label>
                <select id="av-model" className={input} value={model} disabled={!!job} onChange={(e) => setModel(e.target.value)}>{info.models.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></div>
            </div>
            <div><p className={lab}>Sound</p>
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Sound">
                {[['tune', 'Soft music'], ['song', 'My song'], ['none', 'No sound']].map(([id, t]) => (
                  <button key={id} type="button" role="radio" aria-checked={music === id} disabled={!!job} onClick={() => setMusic(id)} className={cx(pill(music === id), '!py-1.5 font-bold text-[14px]')}>{t}</button>
                ))}
              </div>
              {music === 'tune' && <p className={cx(sub, '!text-[12.5px] mt-1.5')}>A calm background tune made by Office, different each time. Free to use, no copyright.</p>}
              {music === 'song' && (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  {song && <span className="text-[13.5px] font-bold text-slate-800 dark:text-slate-100 truncate max-w-[260px]">♪ {song.name}</span>}
                  <input ref={songFile} type="file" accept=".mp3,.m4a,.wav,.ogg,audio/*" className="hidden" onChange={async (e) => {
                    const f = e.target.files?.[0]; e.target.value = '';
                    if (!f) return;
                    if (!/\.(mp3|m4a|wav|ogg)$/i.test(f.name)) { toast.error('Pick an MP3, M4A, WAV or OGG file'); return; }
                    setUpSong(true);
                    try { const up = await uploadFile(f); setSong({ url: up.url, name: up.name }); } catch (er) { toast.error(er.message); }
                    setUpSong(false);
                  }} />
                  <Btn disabled={!!job || upSong} onClick={() => songFile.current?.click()}>{upSong ? <Loader2 size={15} className="animate-spin" /> : <Upload size={15} />} {song ? 'Change song' : 'Upload song'}</Btn>
                  <p className={cx(sub, '!text-[12.5px] w-full')}>Use music you have the right to use; YouTube can block videos with copyrighted songs. Free music: YouTube Studio → Audio Library.</p>
                </div>
              )}
            </div>
            <Btn primary disabled={!!job || topic.trim().length < 10 || (music === 'song' && !song)} onClick={make}>{job ? <Loader2 size={15} className="animate-spin" /> : <Video size={15} />} {result ? 'Make another' : 'Make the video'}</Btn>
            <p className={cx(sub, '!text-[12.5px]')}>Claude writes the title and description and designs each scene in your brand style; the last scene has your logo and contact details. The video is added to your post when it is ready, even if you close this window.</p>
          </div>
          <div>
            <p className={lab}>Video</p>
            {job ? (
              <div className={cx(tile, 'aspect-[9/12] flex flex-col items-center justify-center gap-3 text-center p-4')}>
                <Loader2 size={26} className="animate-spin text-brand-800" />
                <p className="text-[14px] font-bold text-slate-800 dark:text-slate-100">{job.step}</p>
                <p className={cx(sub, '!text-[12.5px]')}>{job.seconds}s · usually 1 to 2 minutes</p>
              </div>
            ) : result ? (
              <div className="space-y-2">
                <video src={fileUrl(result.url)} controls autoPlay muted loop playsInline className="w-full max-h-[60vh] rounded-xl bg-black" />
                <p className="text-[14px] font-black text-slate-900 dark:text-white">{result.title}</p>
                <p className={cx(sub, '!text-[12.5px]')}>{result.seconds} seconds · {result.scenes} scenes · saved in Media library (AI)</p>
                <p className="text-[13px] font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5"><Check size={15} /> Added to your post</p>
                <Btn primary onClick={onClose}>Done</Btn>
              </div>
            ) : <div className={cx(tile, 'aspect-[9/12] flex flex-col items-center justify-center gap-2 text-slate-500')}><Video size={26} /><span className="text-[13px]">Your video shows here</span></div>}
          </div>
        </div>
      )}
    </Modal>
  );
}

/* ───────────────────────── Make with AI: 3 pictures from Nano Banana or ChatGPT ───────────────────────── */

const PIC_KEY = 'gbt.social.aipicture';
/** Draws an SVG design onto a canvas and returns a PNG file. The SVG is shown as a picture, so nothing in it can run. */
const svgToPng = (svg, w, h, name) => new Promise((resolve, reject) => {
  const img = new window.Image();
  img.onload = () => {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    c.getContext('2d').drawImage(img, 0, 0, w, h);
    c.toBlob((b) => (b ? resolve(new File([b], name, { type: 'image/png' })) : reject(new Error('Could not make the PNG'))), 'image/png');
  };
  img.onerror = () => reject(new Error('This design could not be drawn. Make 3 new.'));
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
});
const SHAPE_BOX = { square: 'aspect-square', portrait: 'aspect-[4/5]', story: 'aspect-[9/16]', wide: 'aspect-video' };
function AiPicture({ onUse, onClose, startPrompt = '' }) {
  const toast = useToast();
  const saved = useMemo(() => { try { return JSON.parse(localStorage.getItem(PIC_KEY)) || {}; } catch { return {}; } }, []);
  const [info, setInfo] = useState(null);
  const [provider, setProvider] = useState(saved.provider || '');
  const [model, setModel] = useState(saved.model || '');
  const [shape, setShape] = useState(saved.shape || 'square');
  const [prompt, setPrompt] = useState(startPrompt);
  const [busy, setBusy] = useState('');
  const [pics, setPics] = useState([]);
  const [keyOpen, setKeyOpen] = useState(false);
  const [keyText, setKeyText] = useState('');
  const [barOpen, setBarOpen] = useState(false);
  const closeRef = useRef(onClose);
  const load = useCallback(async () => {
    const r = await api('socialImageInit');
    if (!good(r)) { toast.error(r?.message || 'Could not open Make with AI'); closeRef.current(); return; }
    setInfo(r.data);
    setProvider((cur) => (r.data.providers.some((p) => p.id === cur && p.models.length) ? cur : (r.data.providers.find((p) => p.models.length) || r.data.providers[0]).id));
  }, [toast]);
  useEffect(() => { load(); }, [load]);
  const prov = info?.providers.find((p) => p.id === provider);
  const models = prov?.models || [];
  const pickedModel = models.some((m) => m.id === model) ? model : models[0]?.id || '';
  useEffect(() => { localStorage.setItem(PIC_KEY, JSON.stringify({ provider, model: pickedModel, shape })); }, [provider, pickedModel, shape]);
  const drop = (list) => { const files = list.filter((p) => !p.svg); if (files.length) api('socialImageKeep', { drop: files.map((p) => p.url) }); };
  const close = () => { drop(pics); onClose(); };
  const make = async () => {
    if (prompt.trim().length < 5) { toast.error('Write a few words about the picture first'); return; }
    drop(pics); setPics([]);
    setBusy('make');
    const r = await api('socialImageMake', { provider, model: pickedModel, prompt, shape });
    setBusy('');
    if (!good(r)) { toast.error(r?.message || 'The AI could not make the pictures'); return; }
    if (r.data.designs) {
      setPics(r.data.designs.map((dz, i) => ({ url: `claude-${Date.now()}-${i}`, svg: dz.svg, name: dz.name, w: r.data.width, h: r.data.height, shape })));
      return;
    }
    setPics(r.data.pictures.map((p) => ({ ...p, shape })));
  };
  const use = async (p) => {
    setBusy(p.url);
    if (p.svg) { // a Claude design: make the PNG here and save it to the library like an upload
      try {
        const file = await svgToPng(p.svg, p.w, p.h, `claude-design-${Date.now()}.png`);
        const up = await uploadFile(file);
        const r = await api('socialMediaAdd', { url: up.url, name: `AI: ${(p.name || prompt.trim()).slice(0, 80)}`, bytes: up.bytes, tag: 'AI' });
        setBusy('');
        if (!good(r)) { toast.error(r?.message || 'Could not keep this picture'); return; }
        toast.success('Saved to the library and added to the post.');
        onUse({ url: up.url, name: up.name, kind: 'image' }); onClose();
      } catch (e) { setBusy(''); toast.error(e.message); }
      return;
    }
    const r = await api('socialImageKeep', { url: p.url, name: `AI: ${prompt.trim().slice(0, 80)}`, bytes: p.bytes, drop: pics.filter((x) => x.url !== p.url && !x.svg).map((x) => x.url) });
    setBusy('');
    if (!good(r)) { toast.error(r?.message || 'Could not keep this picture'); return; }
    toast.success(r.message);
    onUse(r.data); onClose();
  };
  const saveKey = async (remove) => {
    setBusy('key');
    const r = await api('socialImageKey', { provider, key: remove ? '' : keyText.trim() });
    setBusy('');
    if (!good(r)) { toast.error(r?.message || 'Could not save the key'); return; }
    toast.success(r.message); setKeyText(''); setKeyOpen(false); load();
  };
  const shown = pics[0]?.shape || shape;

  return (
    <Modal wide title="Make a picture with AI" onClose={close}>
      {!info ? <p className={cx(sub, 'py-6 flex items-center justify-center gap-2')}><Loader2 size={16} className="animate-spin" /> Checking which AI you can use…</p> : (<>
        <div className={cx(tile, 'mb-3 px-3 py-2 flex flex-wrap items-center gap-2 text-[13px]')}>
          <BadgeCheck size={16} className={info.brand?.on ? 'text-emerald-600' : 'text-slate-400'} />
          <span className="flex-1 min-w-0 text-slate-700 dark:text-slate-300">{info.brand?.on ? <>Contact bar on every picture: <b>{[info.brand.name, info.brand.phone, info.brand.email, info.brand.website, ...info.brand.extra].filter(Boolean).join(' · ')}</b></> : 'No contact bar: your website, phone and name are not added to the pictures.'}</span>
          {info.brand_edit && <button type="button" onClick={() => setBarOpen(true)} className="font-bold text-brand-800 dark:text-sky-300 hover:underline cursor-pointer">{info.brand?.on ? 'Change' : 'Add it'}</button>}
        </div>
        {barOpen && <Modal wide title="Contact bar on AI pictures" onClose={() => { setBarOpen(false); load(); }}><ContactBar onSaved={() => { setBarOpen(false); load(); }} /></Modal>}
        <p className={lab}>AI</p>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2" role="radiogroup" aria-label="AI">
          {info.providers.map((p) => (
            <button key={p.id} type="button" role="radio" aria-checked={provider === p.id} onClick={() => { setProvider(p.id); setKeyOpen(false); }}
              className={cx('text-left rounded-lg border-2 px-3 py-2 cursor-pointer', provider === p.id ? 'border-[#2563c9] bg-[#2563c9]/5' : 'border-slate-200 dark:border-slate-700 hover:border-slate-400')}>
              <span className="block text-[15px] font-black text-slate-900 dark:text-white">{p.name}</span>
              <span className={cx('block text-[13px]', p.models.length ? 'text-emerald-700 dark:text-emerald-300' : 'text-slate-500')}>
                {p.models.length ? `Ready · ${p.models.length} model${p.models.length === 1 ? '' : 's'}` : p.problem || 'Needs a key'}</span>
            </button>
          ))}
        </div>

        {prov && (!models.length || keyOpen) && (
          <div className={cx(card, 'mt-3 p-3')}>
            {prov.id === 'claude' ? <p className={sub}>Claude uses your Claude key from AI Hub (or Applications → Apply Assistant settings).{info.admin ? ' Add it there, then open this window again.' : ' Ask an Admin to add it.'}</p> : info.admin ? (<>
              <label className={lab} htmlFor="ai-key">{prov.name} API key</label>
              <p className={cx(sub, '!text-[13px] mb-2')}>Make a key at <b>{prov.get_key}</b> and paste it here. It is checked, then stored encrypted on the server.{prov.source && ` Now using ${prov.source}.`}</p>
              <div className="flex flex-wrap gap-2">
                <input id="ai-key" type="password" autoComplete="off" className={cx(input, 'flex-1 min-w-[220px]')} value={keyText} onChange={(e) => setKeyText(e.target.value)} placeholder="Paste the key" />
                <Btn primary className="!h-10" disabled={busy === 'key' || keyText.trim().length < 20} onClick={() => saveKey(false)}>{busy === 'key' ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />} Save key</Btn>
                {prov.source === 'saved here' && <Btn className="!h-10" disabled={busy === 'key'} onClick={() => saveKey(true)}><Trash2 size={15} /> Remove</Btn>}
              </div>
            </>) : <p className={sub}>{prov.name} is not set up yet. Ask an Admin to add its key here.</p>}
          </div>
        )}

        {models.length > 0 && (<>
          <label className={cx(lab, 'mt-3')} htmlFor="ai-prompt">What should the picture show?</label>
          <textarea id="ai-prompt" rows={3} className={area} value={prompt} maxLength={2000} onChange={(e) => setPrompt(e.target.value)} autoFocus
            placeholder='Hiring poster for Java developers, blue and white, text "We are hiring: Java Developers"' />
          <div className="mt-2 flex flex-wrap items-end gap-2">
            <div><label className={lab} htmlFor="ai-model">Model</label>
              <select id="ai-model" className={input} value={pickedModel} onChange={(e) => setModel(e.target.value)}>{models.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></div>
            <div><label className={lab} htmlFor="ai-shape">Shape</label>
              <select id="ai-shape" className={input} value={shape} onChange={(e) => setShape(e.target.value)}>{info.shapes.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select></div>
            <Btn primary className="!h-10" disabled={!!busy} onClick={make}>{busy === 'make' ? <Loader2 size={15} className="animate-spin" /> : <Wand2 size={15} />} {pics.length ? 'Make 3 new' : 'Make 3 pictures'}</Btn>
            {info.admin && !keyOpen && provider !== 'claude' && <button type="button" className="h-10 px-2 text-[13px] font-bold text-[#2563c9] hover:underline cursor-pointer" onClick={() => setKeyOpen(true)}>Change key</button>}
          </div>
          <p className={cx(sub, 'mt-2 !text-[13px]')}>{provider === 'claude'
            ? 'Claude designs posters with text, shapes and colours (no photos). Takes 1 to 3 minutes for 3 designs, charged to your Claude account. Not happy? Change the words and make 3 new.'
            : `Takes 10 to 60 seconds. Each picture is charged to your ${provider === 'gemini' ? 'Google' : 'OpenAI'} account. Not happy? Change the words and make 3 new.`}</p>
        </>)}

        {busy === 'make' && (
          <div className="mt-3 grid grid-cols-3 gap-2" aria-live="polite">
            {[0, 1, 2].map((i) => <div key={i} className={cx(SHAPE_BOX[shape], 'max-h-72 rounded-lg bg-slate-100 dark:bg-white/5 animate-pulse flex items-center justify-center')}><ImageIcon size={22} className="text-slate-400" /></div>)}
          </div>
        )}
        {pics.length > 0 && busy !== 'make' && (
          <div className="mt-3">
            <p className={lab}>Choose one</p>
            <div className="grid grid-cols-3 gap-2">
              {pics.map((p, i) => (
                <div key={p.url} className="flex flex-col gap-1.5">
                  {p.svg
                    ? <span className={cx(SHAPE_BOX[shown], 'max-h-72 block rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-50')}>
                      <img src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(p.svg)}`} alt={p.name || `Option ${i + 1}`} className="w-full h-full object-contain" /></span>
                    : <a href={fileUrl(p.url)} target="_blank" rel="noreferrer" className={cx(SHAPE_BOX[shown], 'max-h-72 block rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-50')}>
                      <img src={fileUrl(p.url)} alt={`Option ${i + 1}`} className="w-full h-full object-contain" /></a>}
                  <Btn primary disabled={!!busy} onClick={() => use(p)}>{busy === p.url ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />} Use this</Btn>
                </div>
              ))}
            </div>
          </div>
        )}
      </>)}
    </Modal>
  );
}

function Composer({ boot, start, onDone, onCancel }) {
  const toast = useToast();
  const [v, setV] = useState(start);
  const [busy, setBusy] = useState('');
  const [pick, setPick] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [vidOpen, setVidOpen] = useState(false);
  const [vidBusy, setVidBusy] = useState(false);
  const [picOpen, setPicOpen] = useState(false);
  const file = useRef(null);
  useEffect(() => { setV(start); }, [start]);
  const set = (k, val) => setV((x) => ({ ...x, [k]: val }));
  const platformOf = (a) => boot.platforms.find((p) => p.id === a.platform) || {};
  const chosen = boot.accounts.filter((a) => v.accounts.includes(a.id));
  const limit = Math.min(...chosen.map((a) => platformOf(a).limit || 5000), 5000);
  const notes = chosen.map((a) => {
    const p = platformOf(a);
    if (p.media === 'required' && !v.media.length) return `${p.name} needs a photo or video.`;
    if (p.id === 'pinterest' && !v.media.some((m) => m.kind === 'image')) return 'Pinterest needs a photo.';
    if (p.id === 'youtube' && !v.media.some((m) => m.kind === 'video')) return 'YouTube needs a video. Its first line of text becomes the title.';
    if (p.needsList && !v.list_id) return 'Choose a WhatsApp contact list.';
    if (p.media === 'none' && v.media.length) return `${p.name} gets the text and link only; photos and videos are not sent there yet.`;
    if (v.text.length > p.limit) return `${p.name} allows ${p.limit} characters; the text will be cut there.`;
    return '';
  }).filter(Boolean);
  const blocked = chosen.some((a) => { const p = platformOf(a); return (p.media === 'required' && !v.media.length) || (p.needsList && !v.list_id); });
  const toggle = (id) => setV((x) => ({ ...x, accounts: x.accounts.includes(id) ? x.accounts.filter((k) => k !== id) : [...x.accounts, id] }));
  const add = async (e) => {
    const files = [...e.target.files]; e.target.value = '';
    if (!files.length) return;
    setBusy('upload');
    const r = await uploadAll(files, '', toast);
    setBusy('');
    if (r.done.length) setV((x) => ({ ...x, media: [...x.media, ...r.done].slice(0, 10) }));
  };
  const save = async (mode) => {
    if (mode === 'schedule' && !v.at) { toast.error('Choose the day and time to post'); return; }
    setBusy(mode);
    const r = await api('socialPostSave', { id: v.id || undefined, text: v.text, link: v.link, media: v.media, accounts: v.accounts, list_id: v.list_id || undefined, when: mode,
      scheduled_at: mode === 'schedule' ? new Date(v.at).toISOString() : undefined, repeat: v.repeat });
    setBusy('');
    if (!good(r)) { toast.error(r?.message || 'Could not save the post'); return; }
    toast.success(r.message);
    onDone(r.data.status);
  };
  const usable = boot.accounts.length > 0;
  const sendLabel = boot.can.publish ? (chosen.length ? `Post now to ${chosen.length}` : 'Post now') : 'Send for approval';

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
      <section className={cx(card, 'p-4 sm:p-5')}>
        <Head icon={v.id ? Pencil : PenSquare} tone="blue" title={v.id ? 'Change the post' : 'Write a post'} text="Write it once. It goes to every account you tick below.">
          {boot.ai && <Btn onClick={() => setAiOpen(true)}><Sparkles size={15} /> Write with AI</Btn>}
        </Head>
        <label className={cx(lab, 'mt-5')} htmlFor="sp-text">What do you want to say?</label>
        <textarea id="sp-text" rows={6} className={area} value={v.text} maxLength={5000} onChange={(e) => set('text', e.target.value)} placeholder="We are hiring Java developers. Apply today." />
        <p className={cx('text-[13px] text-right', v.text.length > limit ? 'text-red-700 dark:text-red-300 font-bold' : 'text-slate-500')}>{v.text.length} / {limit}</p>

        <label className={lab} htmlFor="sp-link">Link (optional)</label>
        <div className="relative"><Link2 size={16} className="absolute left-3 top-3 text-slate-400" aria-hidden="true" />
          <input id="sp-link" className={cx(input, 'w-full pl-9')} value={v.link} maxLength={500} onChange={(e) => set('link', e.target.value)} placeholder="https://yourwebsite.com/jobs" inputMode="url" /></div>

        <p className={cx(lab, 'mt-3')}>Photos and videos</p>
        <div className="flex flex-wrap gap-2">
          {v.media.map((m, i) => (
            <span key={`${m.url}${i}`} className="relative">
              <Thumb m={m} className="w-24 h-24 rounded-xl border border-slate-200 dark:border-slate-700" />
              <button type="button" onClick={() => set('media', v.media.filter((_, k) => k !== i))} aria-label={`Remove ${m.name || 'file'}`} className="absolute -top-1.5 -right-1.5 w-6 h-6 rounded-full bg-slate-900 text-white inline-flex items-center justify-center"><X size={13} /></button>
            </span>
          ))}
          <input ref={file} type="file" multiple accept=".jpg,.jpeg,.png,.webp,.gif,.mp4,.mov,.webm" className="hidden" onChange={add} />
          <button type="button" disabled={busy === 'upload'} onClick={() => file.current?.click()} className="w-24 h-24 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-600 bg-slate-50/60 dark:bg-white/[0.03] text-slate-600 dark:text-slate-300 text-[12.5px] font-bold inline-flex flex-col items-center justify-center gap-1.5 hover:border-brand-800 hover:text-brand-800 dark:hover:text-white cursor-pointer">
            {busy === 'upload' ? <Loader2 size={18} className="animate-spin" /> : <Upload size={18} />} Upload</button>
          <button type="button" onClick={() => setPick(true)} className="w-24 h-24 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-600 bg-slate-50/60 dark:bg-white/[0.03] text-slate-600 dark:text-slate-300 text-[12.5px] font-bold inline-flex flex-col items-center justify-center gap-1.5 hover:border-brand-800 hover:text-brand-800 dark:hover:text-white cursor-pointer">
            <ImageIcon size={18} /> Library</button>
          <button type="button" onClick={() => setPicOpen(true)} className="w-24 h-24 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-600 bg-slate-50/60 dark:bg-white/[0.03] text-slate-600 dark:text-slate-300 text-[12.5px] font-bold inline-flex flex-col items-center justify-center gap-1.5 hover:border-brand-800 hover:text-brand-800 dark:hover:text-white cursor-pointer text-center leading-tight">
            <Wand2 size={18} /> Make with AI</button>
          <button type="button" onClick={() => setVidOpen(true)} className="w-24 h-24 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-600 bg-slate-50/60 dark:bg-white/[0.03] text-slate-600 dark:text-slate-300 text-[12.5px] font-bold inline-flex flex-col items-center justify-center gap-1.5 hover:border-brand-800 hover:text-brand-800 dark:hover:text-white cursor-pointer text-center leading-tight">
            {vidBusy ? <Loader2 size={18} className="animate-spin" /> : <Video size={18} />} {vidBusy ? 'Making video…' : 'Make video'}</button>
        </div>

        <p className={cx(lab, 'mt-5')}>Send to</p>
        {!usable ? <p className={sub}>No account is connected yet. {boot.can.manage ? 'Open the Accounts tab to connect one.' : 'Ask an Admin to connect one in the Accounts tab.'}</p> : (
          <div className="flex flex-wrap gap-2">
            {boot.accounts.map((a) => {
              const on = v.accounts.includes(a.id);
              return (
                <button key={a.id} type="button" role="checkbox" aria-checked={on} onClick={() => toggle(a.id)}
                  className={cx('h-12 pl-1.5 pr-3.5 rounded-xl border-2 inline-flex items-center gap-2.5 text-[14px] font-bold cursor-pointer transition-colors', on ? 'border-ok-600 bg-emerald-50 dark:bg-emerald-900/20 text-slate-900 dark:text-white' : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-slate-400')}>
                  <Mark platform={a.platform} size={34} /> {a.label} <span className={cx('w-5 h-5 rounded-full inline-flex items-center justify-center', on ? 'bg-ok-600 text-white' : 'border-2 border-slate-300 dark:border-slate-600')}>{on && <Check size={12} />}</span>
                  {a.problem && <AlertTriangle size={14} className="text-amber-600" aria-label="This connection has a problem" />}
                </button>
              );
            })}
          </div>
        )}
        {chosen.some((a) => platformOf(a).needsList) && (
          <div className="mt-3"><label className={lab} htmlFor="sp-list">WhatsApp contact list</label>
            <select id="sp-list" className={cx(input, 'w-full sm:w-80')} value={v.list_id} onChange={(e) => set('list_id', e.target.value)}>
              <option value="">Choose a list…</option>{boot.lists.map((l) => <option key={l.id} value={l.id}>{l.name} ({l.count} numbers)</option>)}
            </select>
            {!boot.lists.length && <p className={cx(sub, '!text-[13px] mt-1')}>No contact list yet. Make one in the Accounts tab.</p>}
          </div>
        )}
        {notes.length > 0 && <ul className="mt-3 space-y-1">{[...new Set(notes)].map((n) => <li key={n} className="text-[13px] text-amber-900 dark:text-amber-200 flex gap-1.5"><AlertTriangle size={14} className="mt-0.5 shrink-0" /> {n}</li>)}</ul>}

        <div className={cx(tile, 'mt-5 p-4')}>
          <p className={lab}>When to post</p>
          <div className="flex flex-wrap items-end gap-3">
            <div role="radiogroup" aria-label="When to post" className="inline-flex rounded-xl bg-slate-200/70 dark:bg-white/10 p-1 gap-1">
              {[['now', 'Now'], ['schedule', 'Later']].map(([k, t]) => <button key={k} type="button" role="radio" aria-checked={v.mode === k} onClick={() => set('mode', k)} className={cx('h-9 px-5 rounded-lg text-[14px] font-bold cursor-pointer', v.mode === k ? 'bg-white text-slate-900 shadow-sm dark:bg-[#2a2734] dark:text-white' : 'text-slate-600 dark:text-slate-300 hover:text-slate-900')}>{k === 'now' ? <Send size={14} className="inline -mt-0.5 mr-1.5" /> : <Clock size={14} className="inline -mt-0.5 mr-1.5" />}{t}</button>)}
            </div>
            {v.mode === 'schedule' && (<>
              <div><label className={lab} htmlFor="sp-at">Day and time</label><input id="sp-at" type="datetime-local" className={input} value={v.at} min={toLocalInput(new Date())} onChange={(e) => set('at', e.target.value)} /></div>
              <label className="h-10 inline-flex items-center gap-2 text-[14px] font-bold text-slate-700 dark:text-slate-200 cursor-pointer"><input type="checkbox" className="w-4 h-4" checked={v.repeat === 'weekly'} onChange={(e) => set('repeat', e.target.checked ? 'weekly' : '')} /> Repeat every week</label>
            </>)}
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            {v.mode === 'now'
              ? <Btn primary className="!h-10 !px-4" disabled={!!busy || !chosen.length || blocked} onClick={() => save('now')}>{busy === 'now' ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />} {sendLabel}</Btn>
              : <Btn primary className="!h-10 !px-4" disabled={!!busy || !chosen.length || blocked} onClick={() => save('schedule')}>{busy === 'schedule' ? <Loader2 size={15} className="animate-spin" /> : <Clock size={15} />} {boot.can.publish ? 'Schedule' : 'Send for approval'}</Btn>}
            <Btn className="!h-10" disabled={!!busy} onClick={() => save('draft')}>Save draft</Btn>
            {onCancel && <Btn className="!h-10" onClick={onCancel}>Cancel</Btn>}
          </div>
          {!boot.can.publish && <p className={cx(sub, '!text-[13px] mt-2')}>Your post goes to an Admin or Manager first. It is sent after they approve it.</p>}
        </div>
      </section>

      <section className={cx(card, 'p-4 sm:p-5 self-start lg:sticky lg:top-4')}>
        <Head icon={Eye} tone="slate" title="Preview" />
        <div className="mt-4 rounded-2xl border border-slate-200 dark:border-slate-700 overflow-hidden bg-white dark:bg-[#16151c]">
          <div className="px-3 py-2.5 flex items-center gap-2.5 border-b border-slate-100 dark:border-slate-800">
            {chosen[0] ? <Mark platform={chosen[0].platform} size={36} /> : <span className="w-9 h-9 rounded-full bg-slate-200 dark:bg-white/10 inline-flex items-center justify-center text-slate-500"><Globe2 size={17} /></span>}
            <span className="flex-1 min-w-0"><span className="block truncate text-[14px] font-black text-slate-900 dark:text-white">{chosen[0]?.label || 'Your account'}</span>
              <span className="block text-[12px] text-slate-500">{v.mode === 'schedule' && v.at ? when(v.at) : 'Now'}{chosen.length > 1 ? ` · and ${chosen.length - 1} more` : ''}</span></span>
          </div>
          {v.media[0] && <Thumb m={v.media[0]} className="w-full aspect-video" />}
          <div className="p-3">
            <p className="whitespace-pre-wrap break-words text-[15px] text-slate-900 dark:text-white">{v.text || <span className="text-slate-400">Your text shows here.</span>}</p>
            {v.link && <p className="mt-2 text-[14px] text-[#2563c9] break-all">{v.link}</p>}
            {v.media.length > 1 && <p className="mt-2 text-[13px] text-slate-500">+ {v.media.length - 1} more</p>}
          </div>
          <div className="px-3 py-2 flex gap-5 border-t border-slate-100 dark:border-slate-800 text-slate-400 text-[12.5px] font-bold"><span className="inline-flex items-center gap-1"><Heart size={14} /> Like</span><span className="inline-flex items-center gap-1"><MessageSquare size={14} /> Comment</span><span className="inline-flex items-center gap-1"><Share2 size={14} /> Share</span></div>
        </div>
        <p className={cx(sub, '!text-[13px] mt-3')}>Each platform lays the post out in its own way. This shows the content, not the exact look.</p>
      </section>

      {pick && <Modal wide title="Choose from the media library" onClose={() => setPick(false)}><MediaLibrary onPick={(m) => { setV((x) => ({ ...x, media: [...x.media, { url: m.url, name: m.name, kind: m.kind }].slice(0, 10) })); setPick(false); }} /></Modal>}
      {aiOpen && <AiWriter onClose={() => setAiOpen(false)} onUse={(t) => set('text', t)} />}
      {(vidOpen || vidBusy) && <AiVideo open={vidOpen} onBusy={setVidBusy} startTopic={v.text} onClose={() => setVidOpen(false)} onUse={(m) => setV((x) => ({ ...x, media: x.media.some((y) => y.url === m.url) ? x.media : [...x.media, { url: m.url, name: m.name, kind: 'video' }].slice(0, 10), text: x.text.trim() ? x.text : m.text,
        accounts: [...new Set([...x.accounts, ...boot.accounts.filter((a) => a.platform === 'youtube').map((a) => a.id)])] }))} />}
      {picOpen && <AiPicture onClose={() => setPicOpen(false)} onUse={(m) => setV((x) => ({ ...x, media: [...x.media, m].slice(0, 10) }))} />}
    </div>
  );
}

/* ───────────────────────── a post in a list ───────────────────────── */

function PostRow({ p, boot, onEdit, onChanged, approval }) {
  const toast = useToast();
  const [busy, setBusy] = useState('');
  const [note, setNote] = useState(null);
  const [full, setFull] = useState(false); // the whole post in a window
  const [shown, setShown] = useState(0); // which photo or video is big
  const act = async (name, data, key) => {
    setBusy(key);
    const r = await api(name, { id: p.id, ...data });
    setBusy('');
    if (!good(r)) { toast.error(r?.message || 'Could not do that'); return; }
    toast.success(r.message); setNote(null); setFull(false); onChanged();
  };
  const label = (t) => boot.accounts.find((a) => a.id === t.account_id)?.label || boot.platforms.find((x) => x.id === t.platform)?.name || t.platform;
  const editable = ['draft', 'waiting', 'scheduled', 'rejected', 'failed'].includes(p.status) && (boot.can.approve || p.created_by === boot.me);
  // a platform that needs a photo, on a post without one (for example an AI writer post for Instagram)
  const needs = ['waiting', 'scheduled', 'draft', 'failed'].includes(p.status) && !p.media.length
    ? [...new Set(p.targets.filter((t) => t.status !== 'sent' && boot.platforms.find((x) => x.id === t.platform)?.media === 'required').map((t) => boot.platforms.find((x) => x.id === t.platform).name))] : [];
  const actions = (inFull) => (<>
    {approval && boot.can.approve && (<>
      <Btn primary disabled={!!busy} title={needs.length ? 'A picture is made for it first (10 to 60 seconds)' : undefined} onClick={() => act('socialPostDecide', { approve: true }, 'yes')}>{busy === 'yes' ? <Loader2 size={15} className="animate-spin" /> : <CheckCheck size={15} />} Approve</Btn>
      <Btn disabled={!!busy} onClick={() => setNote('')}>Send back</Btn>
    </>)}
    {['failed', 'partial'].includes(p.status) && boot.can.publish && <Btn disabled={!!busy} onClick={() => act('socialPostRetry', {}, 'retry')}>{busy === 'retry' ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />} Try again</Btn>}
    {!inFull && <Btn onClick={() => { setShown(0); setFull(true); }}><Eye size={15} /> View</Btn>}
    {editable && <Btn onClick={() => { setFull(false); onEdit(p); }}><Pencil size={15} /> Change</Btn>}
    {p.status !== 'sending' && (boot.can.approve || p.created_by === boot.me) && <Btn disabled={!!busy} onClick={() => act('socialPostRemove', {}, 'del')} aria-label="Remove this post">{inFull ? <><Trash2 size={15} /> Remove</> : <Trash2 size={15} />}</Btn>}
  </>);
  const big = p.media[shown] || p.media[0];
  return (
    <li className={cx(tile, 'p-3 sm:p-4 hover:border-slate-300 dark:hover:border-slate-600 transition-colors')}>
      <div className="flex flex-wrap items-start gap-3">
        <button type="button" onClick={() => { setShown(0); setFull(true); }} aria-label="View the whole post" className="relative shrink-0 cursor-pointer rounded-xl hover:opacity-90">
          {p.media[0] ? <Thumb m={p.media[0]} className="w-24 h-24 rounded-xl" /> : <span className="w-24 h-24 rounded-xl bg-white dark:bg-white/5 border border-slate-200 dark:border-slate-700 inline-flex items-center justify-center text-slate-400"><PenSquare size={22} /></span>}
          {p.media.length > 1 && <span className="absolute bottom-1 right-1 text-[11px] font-black px-1.5 rounded-full bg-black/70 text-white">+{p.media.length - 1}</span>}
        </button>
        <div className="flex-1 min-w-[220px]">
          <button type="button" onClick={() => { setShown(0); setFull(true); }} className="text-left w-full cursor-pointer group">
            <p className="text-[15px] text-slate-900 dark:text-white whitespace-pre-wrap break-words line-clamp-3 group-hover:text-brand-800 dark:group-hover:text-white">{p.text || '(no text)'}</p>
            <span className="text-[12.5px] font-bold text-brand-800 dark:text-sky-300 group-hover:underline">Show the whole post</span>
          </button>
          <p className="mt-1 text-[13px] text-slate-600 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-1">
            <Pill s={p.status} />
            {p.status === 'scheduled' || (p.status === 'waiting' && p.scheduled_at) ? <span>for {when(p.scheduled_at)}</span> : p.sent_at ? <span>{when(p.sent_at)}</span> : <span>{when(p.created_at)}</span>}
            {p.repeat_rule === 'weekly' && <span className="inline-flex items-center gap-1"><Repeat size={12} /> every week</span>}
            <span>by {p.created_name || 'someone'}</span>
            {p.decided_name && <span>· {p.status === 'rejected' ? 'sent back' : 'approved'} by {p.decided_name}</span>}
          </p>
          {p.note && <p className="mt-1 text-[13px] text-red-800 dark:text-red-200">Note: {p.note}</p>}
          {needs.length > 0 && <p className="mt-2 text-[13px] font-bold text-amber-900 dark:text-amber-200 flex items-start gap-1.5"><AlertTriangle size={14} className="mt-0.5 shrink-0" /> {needs.join(' and ')} {needs.length === 1 ? 'needs' : 'need'} a photo or video. {p.status === 'failed' ? 'Try again makes one for you, or' : 'Approve makes one for you, or'} press Change to add your own.</p>}
          <ul className="mt-2 flex flex-wrap gap-1.5">
            {p.targets.map((t) => (
              <li key={t.account_id} className="inline-flex items-center gap-1.5 text-[13px] rounded-full bg-white dark:bg-white/5 border border-slate-200 dark:border-slate-700 pl-1 pr-2.5 py-0.5" title={t.problem || ''}>
                <Mark platform={t.platform} size={20} /> <span className="font-bold text-slate-800 dark:text-slate-100">{label(t)}</span>
                {t.status === 'sent' ? <Check size={13} className="text-ok-600" aria-label="Sent" /> : t.status === 'failed' ? <AlertTriangle size={13} className="text-red-600" aria-label="Failed" /> : null}
                {t.url && <a href={t.url} target="_blank" rel="noopener noreferrer" aria-label={`Open on ${label(t)}`} className="text-[#2563c9]"><ExternalLink size={13} /></a>}
                {t.stats && <span className="text-slate-500">{(t.stats.likes || 0)} likes · {(t.stats.comments || 0)} comments</span>}
              </li>
            ))}
          </ul>
          {p.targets.filter((t) => t.problem).map((t) => <p key={t.account_id} className={cx('mt-1 text-[13px]', t.status === 'failed' ? 'text-red-800 dark:text-red-200' : 'text-slate-600 dark:text-slate-400')}>{label(t)}: {t.problem}</p>)}
        </div>
        <div className="flex flex-wrap gap-2">{actions(false)}</div>
      </div>
      {full && (
        <Modal wide title="The whole post" onClose={() => setFull(false)}>
          <div className="grid gap-5 md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
            <div>
              {big ? (big.kind === 'video'
                ? <video key={big.url} src={fileUrl(big.url)} controls className="w-full max-h-[70vh] rounded-xl bg-black" />
                : <a href={fileUrl(big.url)} target="_blank" rel="noreferrer" title="Open the picture full size"><img src={fileUrl(big.url)} alt={big.name || 'Photo'} className="w-full max-h-[70vh] object-contain rounded-xl bg-slate-100 dark:bg-black/40" /></a>)
                : <div className={cx(tile, 'aspect-square flex flex-col items-center justify-center gap-2 text-slate-500')}><ImageIcon size={28} /><span className="text-[14px] font-bold">No photo or video</span>{needs.length > 0 && <span className="text-[13px] text-amber-800 dark:text-amber-200 px-6 text-center">{needs.join(' and ')} {needs.length === 1 ? 'needs' : 'need'} one: it is made when you approve, or press Change.</span>}</div>}
              {p.media.length > 1 && (
                <div className="mt-2 flex flex-wrap gap-2">
                  {p.media.map((m, i) => <button key={`${m.url}${i}`} type="button" onClick={() => setShown(i)} aria-label={`Show ${m.name || `file ${i + 1}`}`} className={cx('rounded-lg cursor-pointer', i === shown ? 'ring-2 ring-brand-800' : 'opacity-70 hover:opacity-100')}><Thumb m={m} className="w-16 h-16 rounded-lg" /></button>)}
                </div>
              )}
            </div>
            <div className="min-w-0 flex flex-col gap-3">
              <div className="flex flex-wrap items-center gap-2"><Pill s={p.status} />
                <span className="text-[13px] text-slate-600 dark:text-slate-400">{p.status === 'scheduled' || (p.status === 'waiting' && p.scheduled_at) ? `goes out ${when(p.scheduled_at)}` : p.sent_at ? `sent ${when(p.sent_at)}` : `written ${when(p.created_at)}`} · by {p.created_name || 'someone'}</span>
                {p.repeat_rule === 'weekly' && <span className="text-[13px] text-slate-600 inline-flex items-center gap-1"><Repeat size={12} /> every week</span>}</div>
              <div className={cx(tile, 'p-3 max-h-[45vh] overflow-y-auto')}>
                <p className="whitespace-pre-wrap break-words text-[15px] leading-relaxed text-slate-900 dark:text-white">{p.text || '(no text)'}</p>
                {p.link && <a href={p.link} target="_blank" rel="noopener noreferrer" className="mt-2 block text-[14px] text-[#2563c9] break-all hover:underline">{p.link}</a>}
              </div>
              <p className="text-[12.5px] text-slate-500">{p.text.length} characters{p.media.length ? ` · ${p.media.length} ${p.media.length === 1 ? 'photo or video' : 'photos and videos'}` : ''}</p>
              <div><p className={lab}>Goes to</p>
                <ul className="space-y-1.5">
                  {p.targets.map((t) => (
                    <li key={t.account_id} className="flex items-center gap-2 text-[14px]"><Mark platform={t.platform} size={26} /><span className="font-bold text-slate-900 dark:text-white flex-1 min-w-0 truncate">{label(t)}</span>
                      <Pill s={t.status === 'sent' ? 'sent' : t.status === 'failed' ? 'failed' : 'pending'} />
                      {t.url && <a href={t.url} target="_blank" rel="noopener noreferrer" aria-label={`Open on ${label(t)}`} className="text-[#2563c9]"><ExternalLink size={15} /></a>}</li>
                  ))}
                </ul>
                {p.targets.filter((t) => t.problem).map((t) => <p key={t.account_id} className="mt-1 text-[13px] text-red-800 dark:text-red-200">{label(t)}: {t.problem}</p>)}
              </div>
              {p.note && <p className="text-[13px] text-red-800 dark:text-red-200">Note: {p.note}</p>}
              <div className="mt-auto pt-3 border-t border-slate-200 dark:border-slate-700 flex flex-wrap gap-2">{actions(true)}</div>
            </div>
          </div>
        </Modal>
      )}
      {note !== null && (
        <Modal title="Send this post back" onClose={() => setNote(null)} footer={<><Btn onClick={() => setNote(null)}>Cancel</Btn><Btn danger disabled={!!busy} onClick={() => act('socialPostDecide', { approve: false, note }, 'no')}>Send back</Btn></>}>
          <label className={lab} htmlFor="sp-note">What should be changed? (optional)</label>
          <textarea id="sp-note" rows={3} className={area} value={note} maxLength={400} onChange={(e) => setNote(e.target.value)} autoFocus />
        </Modal>
      )}
    </li>
  );
}

function usePosts(filter) {
  const [posts, setPosts] = useState(null);
  const key = JSON.stringify(filter);
  const load = useCallback(async () => { const r = await api('socialPosts', JSON.parse(key)); if (good(r)) setPosts(r.data.posts); }, [key]);
  useEffect(() => { load(); }, [load]);
  // While something is being sent, look again every few seconds
  useEffect(() => {
    if (!posts?.some((p) => p.status === 'sending')) return undefined;
    const t = setTimeout(load, 3000);
    return () => clearTimeout(t);
  }, [posts, load]);
  return { posts, load };
}

function PostList({ boot, filter, approval, onEdit, onCount, empty }) {
  const { posts, load } = usePosts(filter);
  useEffect(() => { if (posts) onCount?.(posts.length); }, [posts, onCount]);
  if (!posts) return <p className={cx(sub, 'flex items-center gap-2')}><Loader2 size={14} className="animate-spin" /> Loading…</p>;
  if (!posts.length) return empty;
  return <ul className="space-y-2.5">{posts.map((p) => <PostRow key={p.id} p={p} boot={boot} approval={approval} onEdit={onEdit} onChanged={load} />)}</ul>;
}

/* ───────────────────────── calendar ───────────────────────── */

function Calendar({ boot, onNew, onEdit }) {
  const [month, setMonth] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const ym = `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, '0')}`;
  const { posts, load } = usePosts({ month: ym });
  const [open, setOpen] = useState(null);
  const days = useMemo(() => {
    const first = new Date(month); first.setDate(1 - ((first.getDay() + 6) % 7)); // weeks start on Monday
    return Array.from({ length: 42 }, (_, i) => { const d = new Date(first); d.setDate(first.getDate() + i); return d; });
  }, [month]);
  const byDay = useMemo(() => {
    const m = {};
    for (const p of posts || []) { const at = p.scheduled_at || p.sent_at; if (!at || p.status === 'draft') continue; const k = new Date(at).toDateString(); (m[k] = m[k] || []).push(p); }
    return m;
  }, [posts]);
  const today = new Date().toDateString();
  const move = (n) => setMonth((m) => new Date(m.getFullYear(), m.getMonth() + n, 1));
  const dot = { scheduled: 'bg-sky-500', sent: 'bg-emerald-500', partial: 'bg-amber-500', failed: 'bg-red-500', waiting: 'bg-amber-500', sending: 'bg-sky-500', rejected: 'bg-red-500' };
  return (
    <section className={cx(card, 'p-4 sm:p-5')}>
      <Head icon={CalendarDays} tone="green" title={month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })} text="Press + on a day to plan a post for it.">
        <Btn onClick={() => move(-1)} aria-label="Previous month"><ChevronLeft size={16} /></Btn>
        <Btn onClick={() => setMonth(new Date(new Date().getFullYear(), new Date().getMonth(), 1))}>Today</Btn>
        <Btn onClick={() => move(1)} aria-label="Next month"><ChevronRight size={16} /></Btn>
      </Head>
      <div className="mt-4 grid grid-cols-7 text-[12px] font-black uppercase tracking-wide text-slate-500 dark:text-slate-400">{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <div key={d} className="px-1.5 py-1">{d}</div>)}</div>
      <div className="grid grid-cols-7 border-l border-t border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden">
        {days.map((d) => {
          const list = byDay[d.toDateString()] || [], other = d.getMonth() !== month.getMonth();
          const past = d < new Date(new Date().setHours(0, 0, 0, 0));
          return (
            <div key={d.toISOString()} className={cx('group min-h-[104px] border-r border-b border-slate-200 dark:border-slate-700 p-1.5 flex flex-col gap-1', other ? 'bg-slate-50 dark:bg-white/[0.03]' : 'hover:bg-slate-50/70 dark:hover:bg-white/[0.02]', d.toDateString() === today && 'bg-emerald-50/60 dark:bg-emerald-900/10')}>
              <div className="flex items-center">
                <span className={cx('text-[13px] font-bold w-6 h-6 inline-flex items-center justify-center rounded-full', d.toDateString() === today ? 'bg-ok-600 text-white' : other ? 'text-slate-400' : 'text-slate-700 dark:text-slate-200')}>{d.getDate()}</span>
                <span className="flex-1" />
                {!past && <button type="button" onClick={() => { const at = new Date(d); at.setHours(10, 0, 0, 0); if (at < new Date()) at.setTime(Date.now() + 3600000); onNew(toLocalInput(at)); }} aria-label={`New post on ${d.toDateString()}`} className="w-6 h-6 rounded-md inline-flex items-center justify-center text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10 hover:text-slate-700"><Plus size={14} /></button>}
              </div>
              {list.slice(0, 3).map((p) => (
                <button key={p.id} type="button" onClick={() => setOpen(p)} className="text-left text-[12px] leading-tight rounded-md px-1.5 py-1 bg-white dark:bg-white/10 border border-slate-200 dark:border-slate-700 shadow-sm text-slate-800 dark:text-slate-100 hover:bg-slate-200 dark:hover:bg-white/20 flex items-center gap-1 min-w-0">
                  <span className={cx('w-2 h-2 rounded-full shrink-0', dot[p.status] || 'bg-slate-400')} /><span className="truncate">{new Date(p.scheduled_at || p.sent_at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })} {p.text}</span>
                </button>
              ))}
              {list.length > 3 && <span className="text-[12px] text-slate-500 px-1">+ {list.length - 3} more</span>}
            </div>
          );
        })}
      </div>
      <p className={cx(sub, '!text-[13px] mt-2 flex flex-wrap gap-x-4 gap-y-1')}>
        {[['bg-sky-500', 'Scheduled'], ['bg-emerald-500', 'Sent'], ['bg-amber-500', 'Waiting or partly sent'], ['bg-red-500', 'Failed or sent back']].map(([c, t]) => <span key={t} className="inline-flex items-center gap-1.5"><span className={cx('w-2 h-2 rounded-full', c)} />{t}</span>)}
        <span>Times are shown in your own time zone.</span>
      </p>
      {open && <Modal wide title="Post" onClose={() => setOpen(null)}><ul><PostRow p={open} boot={boot} onEdit={(p) => { setOpen(null); onEdit(p); }} onChanged={() => { setOpen(null); load(); }} /></ul></Modal>}
    </section>
  );
}

/* ───────────────────────── inbox ───────────────────────── */

function InboxTab({ boot, onCount }) {
  const toast = useToast();
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState('');
  const [text, setText] = useState({});
  const load = useCallback(async (sync) => {
    if (sync) setBusy('sync');
    const r = await api('socialInbox', { sync: !!sync });
    setBusy('');
    if (!good(r)) { toast.error(r?.message || 'Could not open the inbox'); return; }
    setData(r.data); if (sync) toast.success(r.message);
  }, [toast]);
  useEffect(() => { load(false); }, [load]);
  useEffect(() => { if (data) onCount(data.inbox.filter((i) => i.reply === null).length); }, [data, onCount]);
  const act = async (name, payload, key) => {
    setBusy(key);
    const r = await api(name, payload);
    setBusy('');
    if (!good(r)) { toast.error(r?.message || 'Could not do that'); return; }
    toast.success(r.message); setData((d) => ({ ...d, inbox: r.data.inbox }));
  };
  const able = boot.platforms.filter((p) => p.comments).map((p) => p.name);
  return (
    <section className={cx(card, 'p-4 sm:p-5')}>
      <Head icon={MessageSquare} tone="violet" title="Inbox" text={`Comments on the posts you sent from here.${data?.synced_at ? ` Last checked ${when(data.synced_at)}.` : ''}`}>
        <Btn disabled={busy === 'sync'} onClick={() => load(true)}>{busy === 'sync' ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />} Check now</Btn>
      </Head>
      {!data ? <p className={cx(sub, 'mt-4 flex items-center gap-2')}><Loader2 size={14} className="animate-spin" /> Loading…</p>
        : !data.inbox.length ? <Empty icon={Inbox} title="No comments yet" text={`Comments are read from ${able.join(' and ')} every 15 minutes, for posts sent in the last 30 days. The other platforms do not share comments with apps like this one.`} />
          : (
            <ul className="mt-4 space-y-2.5">
              {data.inbox.map((i) => (
                <li key={i.id} className={cx(tile, 'p-3 sm:p-4 flex flex-wrap gap-3', i.reply === null && 'border-l-4 !border-l-[#7c3aed]')}>
                  <Mark platform={i.platform} />
                  <div className="flex-1 min-w-[240px]">
                    <p className="text-[14px] text-slate-600 dark:text-slate-400"><span className="font-black text-slate-900 dark:text-white">{i.from_name}</span> · {when(i.said_at)}{i.lead_made ? ' · added to Sales' : ''}</p>
                    <p className="mt-0.5 text-[15px] text-slate-900 dark:text-white whitespace-pre-wrap break-words">{i.text}</p>
                    {i.post_text && <p className="mt-1 text-[13px] text-slate-500 truncate">On your post: {i.post_text}</p>}
                    {i.reply ? <p className="mt-2 text-[14px] rounded-lg bg-emerald-50 dark:bg-emerald-900/20 text-slate-800 dark:text-slate-100 px-3 py-2">You replied ({i.replied_name}): {i.reply}</p>
                      : i.reply === '' ? <p className="mt-1 text-[13px] text-slate-500">Marked as done by {i.replied_name}.</p>
                        : (
                          <div className="mt-2 flex flex-wrap gap-2">
                            <input className={cx(input, 'flex-1 min-w-[200px]')} aria-label={`Reply to ${i.from_name}`} placeholder="Write a reply" maxLength={2000} value={text[i.id] || ''} onChange={(e) => setText((t) => ({ ...t, [i.id]: e.target.value }))} />
                            <Btn primary className="!h-10" disabled={!!busy || !(text[i.id] || '').trim()} onClick={() => act('socialInboxReply', { id: i.id, text: text[i.id] }, `r${i.id}`)}>{busy === `r${i.id}` ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />} Reply</Btn>
                            <Btn className="!h-10" disabled={!!busy} onClick={() => act('socialInboxDone', { id: i.id }, `d${i.id}`)}><Check size={15} /> Done</Btn>
                          </div>
                        )}
                  </div>
                  {!i.lead_made && <Btn disabled={!!busy} onClick={() => act('socialInboxLead', { id: i.id }, `l${i.id}`)}><UserPlus size={15} /> Make a sales lead</Btn>}
                </li>
              ))}
            </ul>
          )}
    </section>
  );
}

/* ───────────────────────── post ideas ───────────────────────── */

const KIND_TONE = { Tip: 'bg-sky-100 text-sky-900 dark:bg-sky-900/40 dark:text-sky-100', Story: 'bg-violet-100 text-violet-900 dark:bg-violet-900/40 dark:text-violet-100',
  Service: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-100', Hiring: 'bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-100',
  Festival: 'bg-rose-100 text-rose-900 dark:bg-rose-900/40 dark:text-rose-100' };
const ideaText = (i) => `${i.caption}${i.hashtags?.length ? `\n\n${i.hashtags.join(' ')}` : ''}`;

/** "Earlier texts": what was saved in this box before, to use again with one click. */
function Earlier({ kind, texts, onPick, disabled }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [list, setList] = useState(texts?.[kind] || []);
  useEffect(() => { setList(texts?.[kind] || []); }, [texts, kind]);
  if (!list.length) return null;
  const forget = async (t) => {
    const r = await api('socialTextForget', { kind, text: t });
    if (!good(r)) { toast.error(r?.message || 'Could not remove it'); return; }
    setList(r.data.texts[kind]);
  };
  return (
    <div className="mt-1.5">
      <button type="button" disabled={disabled} onClick={() => setOpen((o) => !o)} aria-expanded={open}
        className="inline-flex items-center gap-1.5 text-[13px] font-bold text-brand-800 dark:text-sky-300 hover:underline cursor-pointer disabled:opacity-50">
        <History size={14} /> Earlier texts ({list.length}) {open ? '▴' : '▾'}</button>
      {open && (
        <ul className="mt-2 space-y-2 max-h-72 overflow-y-auto pr-1">
          {list.map((t, i) => (
            <li key={`${i}${t.slice(0, 20)}`} className={cx(tile, 'p-2.5 flex items-start gap-2')}>
              <p className="flex-1 min-w-0 text-[13px] text-slate-700 dark:text-slate-300 whitespace-pre-wrap break-words line-clamp-4">{t}</p>
              <div className="flex flex-col gap-1.5 shrink-0">
                <Btn primary onClick={() => { onPick(t); setOpen(false); toast.success('Text put back. Press Save to keep it.'); }}>Use this</Btn>
                <Btn onClick={() => forget(t)} aria-label="Remove this earlier text"><Trash2 size={14} /></Btn>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function IdeasSettings({ boot, start, texts, onSaved, onClose }) {
  const toast = useToast();
  const [v, setV] = useState(start);
  const [busy, setBusy] = useState(false);
  const set = (k, val) => setV((x) => ({ ...x, [k]: val }));
  const save = async () => {
    setBusy(true);
    const r = await api('socialIdeasSave', { settings: v });
    setBusy(false);
    if (!good(r)) { toast.error(r?.message || 'Could not save'); return; }
    toast.success(r.message); onSaved(r.data.settings);
  };
  return (
    <Modal wide title="Post ideas settings" onClose={onClose}
      footer={<><Btn onClick={onClose}>Cancel</Btn><Btn primary disabled={busy} onClick={save}>{busy && <Loader2 size={15} className="animate-spin" />} Save</Btn></>}>
      <label className={cx(tile, 'p-3 flex items-start gap-3 cursor-pointer')}>
        <input type="checkbox" className="mt-1 w-4 h-4" checked={v.on} onChange={(e) => set('on', e.target.checked)} />
        <span><span className="block text-[15px] font-black text-slate-900 dark:text-white">Suggest 3 posts every morning</span>
          <span className={cx(sub, '!text-[13px]')}>Claude writes them after 6 AM and you get a notification. Nothing is posted until someone picks one.</span></span>
      </label>
      <label className={cx(lab, 'mt-4')} htmlFor="pi-page">Your LinkedIn page</label>
      <div className="relative"><Link2 size={16} className="absolute left-3 top-3.5 text-slate-400" aria-hidden="true" />
        <input id="pi-page" className={cx(input, 'w-full pl-9')} value={v.page} maxLength={300} onChange={(e) => set('page', e.target.value)} placeholder="https://www.linkedin.com/company/your-company/" inputMode="url" /></div>
      <label className={cx(lab, 'mt-4')} htmlFor="pi-samples">Your recent posts, so Claude learns your style</label>
      <textarea id="pi-samples" rows={8} className={area} value={v.samples} maxLength={8000} onChange={(e) => set('samples', e.target.value)}
        placeholder={'Copy 3 to 10 posts from your LinkedIn page and paste them here.\nPut a line with --- between two posts.'} />
      <p className={cx(sub, '!text-[13px]')}>LinkedIn does not let apps read a page by itself, so paste your posts here. Claude also learns from the posts you send from Social.</p>
      <Earlier kind="samples" texts={texts} onPick={(t) => set('samples', t)} />
      <label className={cx(lab, 'mt-4')} htmlFor="pi-about">About your business</label>
      <textarea id="pi-about" rows={3} className={area} value={v.about} maxLength={1500} onChange={(e) => set('about', e.target.value)} placeholder="What you do, who your customers are, your services, your city. Claude only writes what is written here." />
      <Earlier kind="about" texts={texts} onPick={(t) => set('about', t)} />
      <p className={cx(lab, 'mt-4')}>Post to</p>
      <div className="flex flex-wrap gap-2">
        {boot.accounts.filter((a) => a.platform !== 'whatsapp').map((a) => (
          <label key={a.id} className="inline-flex items-center gap-2 text-[14px] text-slate-800 dark:text-slate-100 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-white/5 pl-1.5 pr-3 h-10 cursor-pointer">
            <input type="checkbox" className="w-4 h-4 ml-1" checked={v.accounts.includes(a.id)} onChange={(e) => set('accounts', e.target.checked ? [...v.accounts, a.id] : v.accounts.filter((x) => x !== a.id))} />
            <Mark platform={a.platform} size={24} /> {a.label}
          </label>
        ))}
        {!boot.accounts.length && <p className={sub}>Connect an account first in Accounts.</p>}
      </div>
      <div className="mt-4 flex flex-wrap gap-3">
        <div><label className={lab} htmlFor="pi-time">Usual time to post</label><input id="pi-time" type="time" className={input} value={v.time} onChange={(e) => set('time', e.target.value || '10:00')} /></div>
        <div><label className={lab} htmlFor="pi-lang">Language</label><select id="pi-lang" className={input} value={v.language} onChange={(e) => set('language', e.target.value)}>{(boot.languages || []).map((t) => <option key={t}>{t}</option>)}</select></div>
        <div><label className={lab} htmlFor="pi-tone">Tone</label><select id="pi-tone" className={input} value={v.tone} onChange={(e) => set('tone', e.target.value)}>{(boot.tones || []).map((t) => <option key={t}>{t}</option>)}</select></div>
      </div>
    </Modal>
  );
}

function IdeasTab({ boot, onOpen, onPicked, go }) {
  const toast = useToast();
  const [d, setD] = useState(null);
  const [busy, setBusy] = useState('');
  const [edit, setEdit] = useState({}); // index -> changed text
  const [pick, setPick] = useState(null); // { index, at }
  const [setup, setSetup] = useState(false);
  const [media, setMedia] = useState({}); // index -> [{ url, name, kind }]
  const [lib, setLib] = useState(null); // index choosing from the library
  const [ai, setAi] = useState(null); // index making a picture
  const fileRef = useRef(null);
  const [upTo, setUpTo] = useState(null);
  const addTo = (k, list) => setMedia((x) => ({ ...x, [k]: [...(x[k] || []), ...list].slice(0, 10) }));
  const upload = async (e) => {
    const files = [...e.target.files]; e.target.value = '';
    if (!files.length || upTo == null) return;
    setBusy(`up${upTo}`);
    const r = await uploadAll(files, '', toast);
    setBusy('');
    if (r.done.length) addTo(upTo, r.done);
  };
  const load = useCallback(async (fresh) => {
    setBusy(fresh ? 'fresh' : 'load');
    const r = await api('socialIdeas', { fresh: !!fresh });
    setBusy('');
    if (!r?.data) { toast.error(r?.message || 'Could not open Post ideas'); return; }
    if (r.data.problem) toast.error(r.data.problem);
    setD(r.data); setEdit({}); if (fresh) setMedia({});
  }, [toast]);
  useEffect(() => { load(false); }, [load]);
  const defaultAt = () => {
    const [h, m] = (d?.settings.time || '10:00').split(':').map(Number);
    const at = new Date(); at.setHours(h, m, 0, 0);
    if (at < new Date(Date.now() + 5 * 60000)) at.setTime(Date.now() + 15 * 60000);
    return toLocalInput(at);
  };
  // When Nano Banana and ChatGPT cannot make the picture, Claude designs one here and it is turned into a PNG in this window
  const claudePicture = async (idea) => {
    const r = await api('socialImageMake', { provider: 'claude', model: 'claude-sonnet-5-5', shape: 'square', prompt: `${idea.picture || idea.title}. Headline on the picture: "${idea.title}".` });
    const dz = r?.data?.designs?.[0];
    if (!good(r) || !dz) return null;
    const file = await svgToPng(dz.svg, r.data.width, r.data.height, `claude-design-${Date.now()}.png`);
    const up = await uploadFile(file);
    await api('socialMediaAdd', { url: up.url, name: `AI: ${idea.title}`.slice(0, 120), bytes: up.bytes, tag: 'AI' });
    return { url: up.url, name: up.name, kind: 'image' };
  };
  const confirm = async () => {
    setBusy('pick');
    const send = (list) => api('socialIdeaPick', { index: pick.index, text: edit[pick.index] ?? ideaText(d.today.ideas[pick.index]), media: list, at: new Date(pick.at).toISOString() });
    let r = await send(media[pick.index] || []);
    if (!good(r) && /No picture could be made/.test(r?.message || '') && d.ai_designs !== false) {
      toast.info?.('Making a picture with Claude instead…');
      const m = await claudePicture(d.today.ideas[pick.index]).catch(() => null);
      if (m) { addTo(pick.index, [m]); r = await send([...(media[pick.index] || []), m]); }
    }
    setBusy('');
    if (!good(r)) { toast.error(r?.message || 'Could not pick it'); return; }
    toast.success(r.data.status === 'waiting' ? r.message : `Picked. It posts by itself at ${when(pick.at)}.`);
    setPick(null); onPicked?.(r.data.status); load(false);
  };
  const names = (ids) => ids.map((id) => boot.accounts.find((a) => a.id === id)).filter(Boolean);

  if (!d) return <section className={cx(card, 'p-5')}><p className={cx(sub, 'flex items-center gap-2')}><Loader2 size={14} className="animate-spin" /> {busy === 'load' ? 'Claude is reading your posts and writing today\'s ideas… (up to a minute)' : 'Loading…'}</p></section>;
  const t = d.today, st = d.settings, to = names(st.accounts);
  return (
    <div className="space-y-4">
      <section className={cx(card, 'p-4 sm:p-5')}>
        <Head icon={Lightbulb} tone="amber" title="Post ideas" text="Every day Claude suggests 3 posts in your page's own style. Pick one and it is posted by itself at the time you choose.">
          {d.can_edit && <Btn onClick={() => setSetup(true)}><Settings2 size={15} /> Settings</Btn>}
          {d.ready && t?.picked == null && <Btn disabled={!!busy} onClick={() => load(true)}>{busy === 'fresh' ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />} 3 new ideas</Btn>}
        </Head>
        <div className="mt-3 flex flex-wrap gap-2 text-[12.5px] font-bold">
          <span className={cx('px-2.5 py-1 rounded-full', st.on ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-100' : 'bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-200')}>{st.on ? 'Every morning: on' : 'Every morning: off'}</span>
          {to.length > 0 && <span className="px-2.5 py-1 rounded-full bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5">Posts to {to.map((a) => a.label).join(', ')}</span>}
          {st.page && <a href={st.page} target="_blank" rel="noopener noreferrer" className="px-2.5 py-1 rounded-full bg-[#0A66C2]/10 text-[#0A66C2] dark:text-sky-300 inline-flex items-center gap-1.5 hover:underline"><Mark platform="linkedin" size={16} /> Your page <ExternalLink size={12} /></a>}
          {d.from && <span className="px-2.5 py-1 rounded-full bg-slate-100 dark:bg-white/10 text-slate-600 dark:text-slate-300" title={d.from.linkedin_note || ''}>Style learned from {d.from.pasted} pasted, {d.from.sent} sent{d.from.linkedin ? `, ${d.from.linkedin} read from LinkedIn` : ''} posts</span>}
        </div>
      </section>

      {!d.ready ? (
        <section className={cx(card, 'p-4 sm:p-5')}>
          <Empty icon={Lightbulb} title="Teach Claude your style first" text="Paste a few posts from your LinkedIn page and a line about your business. Claude then writes 3 posts a day that sound like you.">
            {d.can_edit ? <Btn primary onClick={() => setSetup(true)}><Settings2 size={15} /> Set up Post ideas</Btn> : <p className={sub}>Ask an Admin or Manager to set it up.</p>}
          </Empty>
        </section>
      ) : !t ? (
        <section className={cx(card, 'p-4 sm:p-5')}><Empty icon={Lightbulb} title="No ideas yet today" text={d.problem || 'Press 3 new ideas.'} /></section>
      ) : (
        <div className="grid gap-4 lg:grid-cols-3">
          {t.ideas.map((i, k) => {
            const picked = t.picked === k, other = t.picked != null && !picked;
            const text = edit[k] ?? ideaText(i);
            return (
              <article key={k} className={cx(card, 'p-4 flex flex-col gap-3', picked && '!border-ok-600 ring-2 ring-ok-600/30', other && 'opacity-60')}>
                <div className="flex items-start gap-2">
                  <span className="w-8 h-8 rounded-lg bg-gradient-to-br from-brand-800 to-brand-plum text-white text-[14px] font-black inline-flex items-center justify-center shrink-0">{k + 1}</span>
                  <div className="flex-1 min-w-0"><p className="text-[15.5px] font-black text-slate-900 dark:text-white leading-snug">{i.title}</p>
                    {i.kind && <span className={cx('mt-1 inline-block text-[11.5px] font-black px-2 py-0.5 rounded-full', KIND_TONE[i.kind] || 'bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-200')}>{i.kind}</span>}</div>
                  {picked && <Pill s="sent"><Check size={12} /> Picked</Pill>}
                </div>
                {edit[k] !== undefined
                  ? <textarea rows={10} className={area} value={edit[k]} maxLength={5000} onChange={(e) => setEdit((x) => ({ ...x, [k]: e.target.value }))} aria-label={`Text of idea ${k + 1}`} />
                  : <p className="flex-1 whitespace-pre-wrap break-words text-[14.5px] leading-relaxed text-slate-800 dark:text-slate-100">{text}</p>}
                {i.picture && <p className={cx(tile, 'px-3 py-2 text-[13px] text-slate-600 dark:text-slate-300 flex gap-2')}><ImageIcon size={15} className="mt-0.5 shrink-0" /> <span><b>Picture idea:</b> {i.picture}</span></p>}
                {(!other && !picked) && (
                  <div>
                    <p className="text-[12.5px] font-bold text-slate-700 dark:text-slate-300 mb-1.5">Photos and videos</p>
                    <div className="flex flex-wrap gap-2">
                      {(media[k] || []).map((m, n) => (
                        <span key={`${m.url}${n}`} className="relative">
                          <Thumb m={m} className="w-16 h-16 rounded-lg border border-slate-200 dark:border-slate-700" />
                          <button type="button" onClick={() => setMedia((x) => ({ ...x, [k]: x[k].filter((_, z) => z !== n) }))} aria-label={`Remove ${m.name || 'file'}`} className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-slate-900 text-white inline-flex items-center justify-center"><X size={12} /></button>
                        </span>
                      ))}
                      {[['Upload', Upload, () => { setUpTo(k); setTimeout(() => fileRef.current?.click(), 0); }], ['Library', ImageIcon, () => setLib(k)], ['Make picture', Wand2, () => setAi(k)]].map(([label, Icon, fn]) => (
                        <button key={label} type="button" onClick={fn} disabled={busy === `up${k}`} className="w-16 h-16 rounded-lg border-2 border-dashed border-slate-300 dark:border-slate-600 text-slate-600 dark:text-slate-300 text-[11px] font-bold inline-flex flex-col items-center justify-center gap-1 hover:border-brand-800 cursor-pointer leading-tight text-center">
                          {label === 'Upload' && busy === `up${k}` ? <Loader2 size={16} className="animate-spin" /> : <Icon size={16} />} {label}</button>
                      ))}
                    </div>
                    {!(media[k] || []).length && to.some((a) => boot.platforms.find((x) => x.id === a.platform)?.media === 'required') && <p className="mt-1.5 text-[12px] text-slate-500">No photo added: a matching picture is made for Instagram when you pick it.</p>}
                  </div>
                )}
                {picked && d.post && <p className="text-[13px] font-bold text-emerald-800 dark:text-emerald-200">{d.post.status === 'sent' ? `Posted ${when(d.post.sent_at)}` : d.post.status === 'waiting' ? 'Waiting for approval' : d.post.status === 'scheduled' ? `Posts by itself ${when(d.post.scheduled_at)}` : STATUS[d.post.status]?.[0]} · picked by {t.picked_name}</p>}
                {(!other || (d.post && ['scheduled', 'waiting'].includes(d.post.status))) && (!picked || ['scheduled', 'waiting'].includes(d.post?.status)) && (
                  <div className="flex flex-wrap gap-2 mt-auto">
                    <Btn primary disabled={!!busy || !boot.accounts.length} onClick={() => setPick({ index: k, at: defaultAt() })}><Send size={15} /> {picked ? 'Change time' : t.picked != null ? 'Pick this instead' : 'Pick this one'}</Btn>
                    {edit[k] === undefined ? <Btn onClick={() => setEdit((x) => ({ ...x, [k]: ideaText(i) }))}><Pencil size={15} /> Change text</Btn> : <Btn onClick={() => setEdit((x) => { const n = { ...x }; delete n[k]; return n; })}>Undo changes</Btn>}
                    <Btn onClick={() => onOpen(text, media[k] || [])}><ImageIcon size={15} /> Open in New post</Btn>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {d.past.length > 0 && (
        <section className={cx(card, 'p-4 sm:p-5')}>
          <Head icon={History} tone="slate" title="Earlier ideas" text="What Claude suggested on the last few days, and which one was picked." />
          <ul className="mt-4 space-y-2">
            {d.past.map((r) => (
              <li key={r.ymd} className={cx(tile, 'p-3 flex flex-wrap items-center gap-x-4 gap-y-1')}>
                <span className="w-28 text-[13.5px] font-black text-slate-900 dark:text-white">{new Date(`${r.ymd}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}</span>
                {r.ideas.map((i, k) => <span key={k} className={cx('text-[13.5px]', r.picked === k ? 'font-black text-emerald-800 dark:text-emerald-200' : 'text-slate-600 dark:text-slate-400')}>{r.picked === k && <Check size={13} className="inline -mt-0.5 mr-1" />}{i.title}</span>)}
                {r.picked == null && <span className="text-[13px] text-slate-500">none picked</span>}
              </li>
            ))}
          </ul>
        </section>
      )}

      {pick && (
        <Modal title={`Post idea ${pick.index + 1}`} onClose={() => setPick(null)}
          footer={<><Btn onClick={() => setPick(null)}>Cancel</Btn><Btn primary disabled={busy === 'pick'} onClick={confirm}>{busy === 'pick' ? <Loader2 size={15} className="animate-spin" /> : <Clock size={15} />} {boot.can.publish ? 'Post it by itself' : 'Send for approval'}</Btn></>}>
          <label className={lab} htmlFor="pi-at">When to post</label>
          <input id="pi-at" type="datetime-local" className={input} value={pick.at} min={toLocalInput(new Date())} onChange={(e) => setPick((x) => ({ ...x, at: e.target.value }))} />
          <p className={cx(lab, 'mt-4')}>Goes to</p>
          {to.length ? <div className="flex flex-wrap gap-2">{to.map((a) => <span key={a.id} className="inline-flex items-center gap-2 h-9 pl-1 pr-3 rounded-xl border border-slate-200 dark:border-slate-700 text-[14px] font-bold"><Mark platform={a.platform} size={26} /> {a.label}</span>)}</div>
            : <p className={sub}>No account is chosen. Open Settings and tick one.</p>}
          <p className={cx(lab, 'mt-4')}>Photos and videos</p>
          <p className={sub}>{(media[pick.index] || []).length ? `${media[pick.index].length} added` : to.some((a) => boot.platforms.find((x) => x.id === a.platform)?.media === 'required') ? 'None: a matching picture is made for you (10 to 60 seconds).' : 'None'}</p>
          {!boot.can.publish && <p className={cx(sub, '!text-[13px] mt-3')}>Your post goes to an Admin or Manager first. It is posted after they approve it.</p>}
        </Modal>
      )}
      <input ref={fileRef} type="file" multiple accept=".jpg,.jpeg,.png,.webp,.gif,.mp4,.mov,.webm" className="hidden" onChange={upload} />
      {lib != null && <Modal wide title="Choose from the media library" onClose={() => setLib(null)}><MediaLibrary onPick={(m) => { addTo(lib, [{ url: m.url, name: m.name, kind: m.kind }]); setLib(null); }} /></Modal>}
      {ai != null && <AiPicture startPrompt={d.today?.ideas[ai]?.picture || ''} onClose={() => setAi(null)} onUse={(m) => addTo(ai, [m])} />}
      {setup && <IdeasSettings boot={boot} start={st} texts={d.texts} onClose={() => setSetup(false)} onSaved={(x) => { setSetup(false); setD((v) => ({ ...v, settings: x })); load(false); }} />}
    </div>
  );
}

/* ───────────────────────── reports ───────────────────────── */

function Reports({ boot }) {
  const [days, setDays] = useState(30);
  const [d, setD] = useState(null);
  useEffect(() => { let on = true; setD(null); api('socialReport', { days }).then((r) => { if (on && good(r)) setD(r.data); }); return () => { on = false; }; }, [days]);
  const sum = (k) => (d?.platforms || []).reduce((n, p) => n + (p[k] || 0), 0);
  const best = useMemo(() => {
    if (!d || d.timing.length < 5) return null;
    const by = {};
    for (const t of d.timing) { const h = new Date(t.at).getHours(); (by[h] = by[h] || []).push(t.total); }
    const top = Object.entries(by).map(([h, l]) => [Number(h), l.reduce((a, b) => a + b, 0) / l.length, l.length]).sort((a, b) => b[1] - a[1])[0];
    return top ? `${new Date(2000, 0, 1, top[0]).toLocaleTimeString(undefined, { hour: 'numeric' })} to ${new Date(2000, 0, 1, top[0] + 1).toLocaleTimeString(undefined, { hour: 'numeric' })}` : null;
  }, [d]);
  const max = Math.max(1, ...(d?.platforms || []).map((p) => p.likes + p.comments + p.shares));
  const unmeasured = boot.platforms.filter((p) => !p.soon && !p.stats).map((p) => p.name);
  return (
    <section className={cx(card, 'p-4 sm:p-5')}>
      <Head icon={BarChart3} tone="blue" title="Reports" text={d?.synced_at ? `Numbers last read ${when(d.synced_at)}.` : 'Numbers are read from the platforms every 15 minutes.'}>
        <select className={input} value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="Period">{[[7, 'Last 7 days'], [30, 'Last 30 days'], [90, 'Last 90 days']].map(([n, t]) => <option key={n} value={n}>{t}</option>)}</select>
      </Head>
      {!d ? <p className={cx(sub, 'mt-4 flex items-center gap-2')}><Loader2 size={14} className="animate-spin" /> Loading…</p> : !d.posts ? <Empty icon={BarChart3} title="No posts in this period" text="After you send posts, their likes, comments and shares show here." /> : (<>
        <div className="mt-4 grid gap-3 grid-cols-2 lg:grid-cols-4">
          {[['Posts sent', d.posts, Send, 'brand'], ['Likes', sum('likes'), Heart, 'rose'], ['Comments', sum('comments'), MessageSquare, 'violet'], ['Shares', sum('shares'), Share2, 'green']].map(([t, n, Icon, tone]) => (
            <div key={t} className={cx(tile, 'p-4 flex items-center gap-3')}><span className={cx('w-10 h-10 rounded-xl inline-flex items-center justify-center shrink-0', TONE[tone])}><Icon size={18} /></span>
              <span><span className="block text-[13px] font-bold text-slate-600 dark:text-slate-400">{t}</span><span className="block text-[26px] leading-tight font-black text-slate-900 dark:text-white">{Number(n).toLocaleString()}</span></span></div>
          ))}
        </div>
        <h3 className="mt-6 text-[15px] font-black text-slate-900 dark:text-white">By platform</h3>
        <ul className="mt-2 space-y-2">
          {d.platforms.map((p) => (
            <li key={p.platform} className="flex flex-wrap items-center gap-3">
              <Mark platform={p.platform} size={28} /><span className="w-36 text-[14px] font-bold text-slate-800 dark:text-slate-100">{p.name}</span>
              <span className="text-[13px] text-slate-600 dark:text-slate-400 w-20">{p.posts} {p.posts === 1 ? 'post' : 'posts'}</span>
              {p.measured ? (<>
                <span className="flex-1 min-w-[120px] h-3 rounded-full bg-slate-100 dark:bg-white/10 overflow-hidden"><span className="block h-full rounded-full bg-gradient-to-r from-brand-800 to-brand-plum" style={{ width: `${Math.round(((p.likes + p.comments + p.shares) / max) * 100)}%` }} /></span>
                <span className="text-[13px] text-slate-700 dark:text-slate-200">{p.likes} likes · {p.comments} comments · {p.shares} shares{p.views ? ` · ${p.views} views` : ''}</span>
              </>) : <span className="flex-1 text-[13px] text-slate-500">This platform does not share numbers with apps like this one.</span>}
            </li>
          ))}
        </ul>
        <div className="mt-6 grid gap-4 md:grid-cols-2">
          <div className={cx(tile, 'p-4')}><h3 className="text-[15px] font-black text-slate-900 dark:text-white">Best posts</h3>
            {!d.top.length ? <p className={cx(sub, 'mt-1')}>No numbers yet.</p> : <ol className="mt-2 space-y-1.5">{d.top.map((t) => <li key={t.id} className="text-[14px] text-slate-800 dark:text-slate-100 flex gap-2"><span className="font-black w-16 shrink-0">{t.total} total</span><span className="truncate">{t.text || '(no text)'}</span></li>)}</ol>}</div>
          <div className={cx(tile, 'p-4')}><h3 className="text-[15px] font-black text-slate-900 dark:text-white">Followers</h3>
            {!d.followers.length ? <p className={cx(sub, 'mt-1')}>None of the connected platforms shares a follower count.</p> : <ul className="mt-2 space-y-1.5">{d.followers.map((f) => <li key={f.label} className="flex items-center gap-2 text-[14px] text-slate-800 dark:text-slate-100"><Mark platform={f.platform} size={22} /> {f.label}<span className="flex-1" /><span className="font-black">{Number(f.followers).toLocaleString()}</span></li>)}</ul>}
            <h3 className="mt-4 text-[15px] font-black text-slate-900 dark:text-white">Best time to post</h3>
            <p className={cx(sub, 'mt-1')}>{best ? `So far your posts sent between ${best} got the most reactions.` : 'Shown after at least 5 posts have numbers.'}</p></div>
        </div>
        {unmeasured.length > 0 && <p className={cx(sub, '!text-[13px] mt-4')}>Numbers come from the platforms that share them. Not available here: {unmeasured.join(', ')}.</p>}
      </>)}
    </section>
  );
}

/* ───────────────────────── auto posts and approval rule ───────────────────────── */

/** The contact bar (name, phone, email, website and your own items) drawn on every picture the AI makes. */
function ContactBar({ onSaved, card }) {
  const toast = useToast();
  const [b, setB] = useState(null);
  const [can, setCan] = useState(false);
  const [img, setImg] = useState('');
  const [busy, setBusy] = useState(false);
  const [lib, setLib] = useState(false);
  useEffect(() => { api('socialImageInit').then((r) => { if (good(r)) { setB(r.data.brand); setCan(r.data.brand_edit); } }); }, []);
  const set = (patch) => setB((x) => ({ ...x, ...patch }));
  useEffect(() => {
    if (!b) return undefined;
    const t = setTimeout(() => api('socialBrand', { brand: b, preview: true, shape: 'portrait' }).then((r) => { if (good(r)) setImg(r.data.image); }), 400);
    return () => clearTimeout(t);
  }, [b]);
  const save = async () => {
    setBusy(true);
    const r = await api('socialBrand', { brand: b });
    setBusy(false);
    if (!good(r)) { toast.error(r?.message || 'Could not save'); return; }
    toast.success(r.message); onSaved?.(r.data.brand);
  };
  const body = !b ? <p className={cx(sub, 'py-6 flex items-center gap-2')}><Loader2 size={16} className="animate-spin" /> Loading…</p> : (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
      <div className="space-y-3">
        <label className={cx(tile, 'flex items-start gap-3 p-3 cursor-pointer')}>
          <input type="checkbox" className="mt-1 w-5 h-5 accent-brand-800" checked={b.on} disabled={!can} onChange={(e) => set({ on: e.target.checked })} />
          <span><span className="block text-[15px] font-black text-slate-900 dark:text-white">Always put my logo and contact details on AI pictures</span>
            <span className={sub}>On every picture made with AI: in New post, Post ideas and the AI writer. Videos and your own uploads are not changed.</span></span>
        </label>
        <div role="radiogroup" aria-label="How the details are shown" className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {[['ai', 'AI designs it, different every time', 'A new layout for each picture. The AI places your logo and details where they fit the design.'],
            ['bar', 'The same bar every time', 'A fixed bar with your details at the bottom (or top), and the logo in the top-left corner.']].map(([id, t, d]) => (
            <button key={id} type="button" role="radio" aria-checked={b.mode === id} disabled={!can} onClick={() => set({ mode: id })}
              className={cx('text-left rounded-xl border-2 px-3 py-2.5 cursor-pointer', b.mode === id ? 'border-brand-800 bg-brand-800/5' : 'border-slate-200 dark:border-slate-700 hover:border-slate-400')}>
              <span className="block text-[14.5px] font-black text-slate-900 dark:text-white">{t}</span>
              <span className="block text-[13px] text-slate-600 dark:text-slate-400">{d}</span>
            </button>
          ))}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {[['name', 'Business name', BadgeCheck, 'Genius Bridge Technologies'], ['phone', 'Phone number', Phone, '+1 (307) 207-4374'], ['email', 'Email', Mail, 'info@yourcompany.com'], ['website', 'Website', Globe2, 'www.yourcompany.com']].map(([k, label, Icon, ph]) => (
            <div key={k}><label className={lab} htmlFor={`cb-${k}`}><span className="inline-flex items-center gap-1.5"><Icon size={14} /> {label}</span></label>
              <input id={`cb-${k}`} className={cx(input, 'w-full')} disabled={!can} value={b[k]} placeholder={ph} maxLength={k === 'email' || k === 'website' ? 80 : 60} onChange={(e) => set({ [k]: e.target.value })} /></div>
          ))}
        </div>
        <div>
          <p className={lab}>Your own items (up to 4)</p>
          <div className="space-y-2">
            {b.extra.map((x, i) => (
              <div key={i} className="flex gap-2">
                <input className={cx(input, 'flex-1')} disabled={!can} value={x} maxLength={60} placeholder="For example: Ahmedabad · New Jersey, or @geniusbridgetech" aria-label={`Your item ${i + 1}`} onChange={(e) => set({ extra: b.extra.map((y, z) => (z === i ? e.target.value : y)) })} />
                <Btn disabled={!can} onClick={() => set({ extra: b.extra.filter((_, z) => z !== i) })} aria-label={`Remove item ${i + 1}`}><Trash2 size={15} /></Btn>
              </div>
            ))}
            {b.extra.length < 4 && <Btn disabled={!can} onClick={() => set({ extra: [...b.extra, ''] })}><Plus size={15} /> Add an item</Btn>}
          </div>
        </div>
        <div>
          <p className={lab}>Logo (top left of the picture)</p>
          <div className="flex flex-wrap items-center gap-2">
            {b.logo ? <img src={fileUrl(b.logo)} alt="Your logo" className="h-12 max-w-[140px] object-contain rounded-lg border border-slate-200 bg-white p-1" /> : <span className={sub}>No logo</span>}
            <Btn disabled={!can} onClick={() => setLib(true)}><ImageIcon size={15} /> {b.logo ? 'Change logo' : 'Pick from Media library'}</Btn>
            {b.logo && <Btn disabled={!can} onClick={() => set({ logo: '' })} aria-label="Remove the logo"><Trash2 size={15} /></Btn>}
          </div>
          <p className={cx(sub, '!text-[12.5px] mt-1')}>Upload your logo in Media library first (a PNG with a clear background looks best).</p>
          {lib && <Modal wide title="Pick your logo" onClose={() => setLib(false)}><MediaLibrary onPick={(m) => { if (m.kind === 'image') set({ logo: m.url }); setLib(false); }} /></Modal>}
        </div>
        <div><label className={lab} htmlFor="cb-style">Brand style (colours and feel; the layout changes every time)</label>
          <textarea id="cb-style" rows={3} className={area} disabled={!can} value={b.style} maxLength={600} onChange={(e) => set({ style: e.target.value })} /></div>
        <label className={cx(tile, 'flex items-start gap-3 p-3 cursor-pointer')}>
          <input type="checkbox" className="mt-1 w-5 h-5 accent-brand-800" checked={b.sign} disabled={!can} onChange={(e) => set({ sign: e.target.checked })} />
          <span><span className="block text-[15px] font-black text-slate-900 dark:text-white">Add “Let's connect” to the post text</span>
            <span className={sub}>Posts the AI writes end with 📧 email, 📞 phone and 🌐 website, then the hashtags.</span></span>
        </label>
        {b.mode === 'bar' && <div className="flex flex-wrap gap-4">
          <div><label className={lab} htmlFor="cb-bg">Bar colour</label><input id="cb-bg" type="color" className="h-10 w-16 rounded-lg border border-slate-200 cursor-pointer" disabled={!can} value={b.bg} onChange={(e) => set({ bg: e.target.value })} /></div>
          <div><label className={lab} htmlFor="cb-fg">Text colour</label><input id="cb-fg" type="color" className="h-10 w-16 rounded-lg border border-slate-200 cursor-pointer" disabled={!can} value={b.fg} onChange={(e) => set({ fg: e.target.value })} /></div>
          <div><label className={lab} htmlFor="cb-place">Where</label>
            <select id="cb-place" className={input} disabled={!can} value={b.place} onChange={(e) => set({ place: e.target.value })}><option value="bottom">Bottom of the picture</option><option value="top">Top of the picture</option></select></div>
        </div>}
        {can ? <Btn primary disabled={busy} onClick={save}>{busy ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />} Save contact bar</Btn> : <p className={sub}>Only an Admin can change this.</p>}
      </div>
      {b.mode !== 'bar' ? <div className={cx(tile, 'p-4 self-start')}><p className="text-[14px] font-black text-slate-900 dark:text-white flex items-center gap-1.5"><Sparkles size={15} /> Different every time</p>
        <p className={cx(sub, '!text-[13px] mt-1')}>Each picture gets a new layout (poster, split, card, checklist, quote, scene and more) in your brand colours. Your logo and every detail above are always on it, placed by the AI. Check the picture before you approve: an AI can sometimes misspell a word.</p></div> : <div><p className={lab}>Preview</p>
        {img ? <img src={img} alt="Preview of a picture with the contact bar" className="w-full rounded-xl border border-slate-200 dark:border-slate-700" /> : <div className={cx(tile, 'aspect-square flex items-center justify-center')}><Loader2 size={18} className="animate-spin" /></div>}
        <p className={cx(sub, '!text-[12.5px] mt-1')}>The AI keeps this strip of the picture plain, so nothing is covered.</p></div>}
    </div>
  );
  if (!card) return body;
  return <section className={cx(card === true ? softCard : card, 'p-4 sm:p-6 mt-4')}><Head icon={BadgeCheck} tone="green" title="Contact bar on AI pictures" text="Your name, phone, email and website on every picture the AI makes, so people always know how to reach you." />{body}</section>;
}

function AutoPosts({ boot, onSaved, onWritten }) {
  const toast = useToast();
  const [rules, setRules] = useState(boot.settings.rules);
  const [approval, setApproval] = useState(boot.settings.approval);
  const [writer, setWriter] = useState(boot.settings.writer);
  const [busy, setBusy] = useState(false);
  const [writing, setWriting] = useState(false);
  const [folders, setFolders] = useState([]);
  useEffect(() => { api('socialMedia').then((r) => { if (good(r)) setFolders([...new Set(r.data.media.map((m) => m.tag).filter(Boolean))]); }); }, []);
  const set = (k, patch) => setRules((r) => ({ ...r, [k]: { ...r[k], ...patch } }));
  const setW = (patch) => setWriter((w) => ({ ...w, ...patch }));
  const writeNow = async () => {
    setWriting(true);
    const r = await api('socialWriterRun', { writer });
    setWriting(false);
    if (!good(r)) { toast.error(r?.message || 'Could not write a post'); return; }
    toast.success(r.message); onWritten?.();
  };
  const save = async () => {
    setBusy(true);
    const r = await api('socialSettingsSave', { rules, approval, writer });
    setBusy(false);
    if (!good(r)) { toast.error(r?.message || 'Could not save'); return; }
    toast.success(r.message); onSaved(r.data.settings);
  };
  const off = !boot.can.manage;
  return (
    <div className="space-y-4">
      <section className={cx(card, 'p-4 sm:p-5')}>
        <Head icon={Sparkles} tone="violet" title="AI writer (Claude)" text={`Claude writes a new post for you on the days you choose. Nothing goes out by itself: every post waits in the Approval tab. When you approve it, it is posted at the time set here.${off ? ' Only an Admin can change this.' : ''}`} />
        {!boot.ai && <p className="mt-2 text-[14px] font-bold text-amber-800 dark:text-amber-300 flex items-start gap-2"><AlertTriangle size={16} className="mt-0.5 shrink-0" /> To switch this on, first save a Claude AI key in Applications → Apply Assistant settings.</p>}
        <label className={cx(tile, 'mt-4 p-3 flex items-start gap-3 cursor-pointer')}>
          <input type="checkbox" className="mt-1 w-4 h-4" disabled={off || !boot.ai} checked={writer.on} onChange={(e) => setW({ on: e.target.checked })} />
          <span><span className="block text-[15px] font-black text-slate-900 dark:text-white">Let Claude write posts</span><span className={cx(sub, '!text-[13px]')}>You get a notification each time a post is ready to approve.</span></span>
        </label>
        {(writer.on || !off) && boot.ai && (
          <div className="mt-3 pl-7 space-y-3">
            <div><label className={lab} htmlFor="aw-about">About your business</label>
              <textarea id="aw-about" rows={4} className={area} disabled={off} value={writer.about} maxLength={1500} placeholder="What you do, who your customers are, your services, your city. Claude only writes what is written here." onChange={(e) => setW({ about: e.target.value })} />
              <Earlier kind="about" texts={boot.settings.texts} disabled={off} onPick={(t) => setW({ about: t })} /></div>
            <div><label className={lab} htmlFor="aw-topics">Topics to write about (optional)</label>
              <textarea id="aw-topics" rows={2} className={area} disabled={off} value={writer.topics} maxLength={600} placeholder="For example: tips for job seekers, our services, customer questions, festival wishes" onChange={(e) => setW({ topics: e.target.value })} />
              <Earlier kind="topics" texts={boot.settings.texts} disabled={off} onPick={(t) => setW({ topics: t })} /></div>
            <div><p className={lab}>Post to</p>
              <div className="flex flex-wrap gap-2">
                {boot.accounts.filter((a) => a.platform !== 'whatsapp').map((a) => (
                  <label key={a.id} className="inline-flex items-center gap-2 text-[14px] text-slate-800 dark:text-slate-100 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-white/5 pl-1.5 pr-3 h-10 cursor-pointer">
                    <input type="checkbox" className="w-4 h-4 ml-1" disabled={off} checked={writer.accounts.includes(a.id)} onChange={(e) => setW({ accounts: e.target.checked ? [...writer.accounts, a.id] : writer.accounts.filter((x) => x !== a.id) })} />
                    <Mark platform={a.platform} size={24} /> {a.label}
                  </label>
                ))}
                {!boot.accounts.length && <p className={sub}>Connect an account first.</p>}
              </div>
              </div>
            <div><label className={lab} htmlFor="aw-folder">Photos and videos for the posts</label>
              <select id="aw-folder" className={cx(input, 'w-full sm:w-auto')} disabled={off} value={writer.folder || ''} onChange={(e) => setW({ folder: e.target.value })}>
                <option value="">Make a matching picture with AI</option>
                <option value="*">Take turns through the whole Media library</option>
                {[...new Set([...folders, ...(writer.folder && writer.folder !== '*' ? [writer.folder] : [])])].map((f) => <option key={f} value={f}>Take turns through the folder “{f}”</option>)}
              </select>
              <p className={cx(sub, '!text-[13px] mt-1')}>Instagram and Pinterest need a photo or video. Each post takes the next one from the folder you choose (upload them in Media library), or AI makes a picture: Nano Banana, ChatGPT, or Claude when those two cannot. You can change it before you approve.</p></div>
            <div><p className={lab}>Days</p>
              <div className="flex flex-wrap gap-2">
                {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d, i) => (
                  <label key={d} className="inline-flex items-center gap-2 text-[14px] text-slate-800 dark:text-slate-100 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-white/5 px-3 h-10 cursor-pointer">
                    <input type="checkbox" className="w-4 h-4" disabled={off} checked={writer.days.includes(i)} onChange={(e) => setW({ days: e.target.checked ? [...writer.days, i].sort() : writer.days.filter((x) => x !== i) })} /> {d}
                  </label>
                ))}
              </div></div>
            <div className="flex flex-wrap gap-3">
              <div><label className={lab} htmlFor="aw-time">Time to post</label><input id="aw-time" type="time" className={input} disabled={off} value={writer.time} onChange={(e) => setW({ time: e.target.value || '10:00' })} /></div>
              <div><label className={lab} htmlFor="aw-lang">Language</label><select id="aw-lang" className={input} disabled={off} value={writer.language} onChange={(e) => setW({ language: e.target.value })}>{(boot.languages || []).map((t) => <option key={t}>{t}</option>)}</select></div>
              <div><label className={lab} htmlFor="aw-tone">Tone</label><select id="aw-tone" className={input} disabled={off} value={writer.tone} onChange={(e) => setW({ tone: e.target.value })}>{(boot.tones || []).map((t) => <option key={t}>{t}</option>)}</select></div>
            </div>
            <p className={cx(sub, '!text-[13px]')}>Claude writes the post the day before, so you have time to read it. A post that is not approved before its time is sent as soon as you approve it.</p>
            {!off && <Btn className="!h-10 !px-4" disabled={writing} onClick={writeNow}>{writing ? <Loader2 size={15} className="animate-spin" /> : <Wand2 size={15} />} Write one now</Btn>}
          </div>
        )}
      </section>
      <section className={cx(card, 'p-4 sm:p-5')}>
        <Head icon={Zap} tone="amber" title="Auto posts" text={`Office posts by itself when one of these happens. Automatic posts go out without waiting for approval.${off ? ' Only an Admin can change these.' : ''}`} />
        <div className="mt-4 space-y-3">
          {Object.entries(boot.rule_info).map(([k, info]) => {
            const r = rules[k];
            return (
              <div key={k} className={cx(tile, 'p-3 sm:p-4', r.on && '!border-emerald-300 dark:!border-emerald-800')}>
                <label className="flex items-start gap-3 cursor-pointer">
                  <input type="checkbox" className="mt-1 w-4 h-4" disabled={off} checked={r.on} onChange={(e) => set(k, { on: e.target.checked })} />
                  <span><span className="block text-[15px] font-black text-slate-900 dark:text-white">{info.name}</span><span className={cx(sub, '!text-[13px]')}>{info.about}</span></span>
                </label>
                {r.on && (
                  <div className="mt-3 pl-7 space-y-3">
                    <div><p className={lab}>Post to</p>
                      <div className="flex flex-wrap gap-2">
                        {boot.accounts.filter((a) => a.platform !== 'whatsapp').map((a) => (
                          <label key={a.id} className="inline-flex items-center gap-2 text-[14px] text-slate-800 dark:text-slate-100 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-white/5 pl-1.5 pr-3 h-10 cursor-pointer">
                            <input type="checkbox" className="w-4 h-4 ml-1" disabled={off} checked={r.accounts.includes(a.id)} onChange={(e) => set(k, { accounts: e.target.checked ? [...r.accounts, a.id] : r.accounts.filter((x) => x !== a.id) })} />
                            <Mark platform={a.platform} size={24} /> {a.label}
                          </label>
                        ))}
                        {!boot.accounts.length && <p className={sub}>Connect an account first.</p>}
                      </div></div>
                    <div><label className={lab} htmlFor={`rule-${k}`}>Text</label>
                      <textarea id={`rule-${k}`} rows={3} className={area} disabled={off} value={r.text} maxLength={2000} onChange={(e) => set(k, { text: e.target.value })} />
                      <p className={cx(sub, '!text-[13px]')}>Filled in for you: {k === 'festival' ? '{greeting}, {festival}, {company}' : '{title}, {link}, {company}'}. Platforms that need a photo are skipped unless the post has one.</p></div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
      <section className={cx(card, 'p-4 sm:p-5')}>
        <Head icon={ShieldCheck} tone="green" title="Who must wait for approval" />
        <div className="mt-4 grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Approval rule">
          {[['staff', 'Staff only', 'Posts written by staff wait. Admin, HR and Managers post directly and can approve.'], ['all', 'Everyone except Admin', 'Every post waits until an Admin approves it.']].map(([k, t, a]) => (
            <label key={k} className={cx(tile, 'p-3 flex items-start gap-3 cursor-pointer', approval === k && '!border-ok-600 !bg-emerald-50 dark:!bg-emerald-900/20')}><input type="radio" name="approval" className="mt-1 w-4 h-4" disabled={off} checked={approval === k} onChange={() => setApproval(k)} />
              <span><span className="block text-[15px] font-bold text-slate-900 dark:text-white">{t}</span><span className={cx(sub, '!text-[13px]')}>{a}</span></span></label>
          ))}
        </div>
      </section>
      {!off && <Btn primary className="!h-11 !px-6" disabled={busy} onClick={save}>{busy && <Loader2 size={15} className="animate-spin" />} Save</Btn>}
    </div>
  );
}

/* ───────────────────────── accounts ───────────────────────── */

function Connect({ platform, account, onClose, onSaved }) {
  const toast = useToast();
  const [creds, setCreds] = useState(() => ({ ...(account?.shown || {}) }));
  const [label, setLabel] = useState(account?.label || '');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    const r = await api('socialAccountSave', { id: account?.id, platform: platform.id, label, creds });
    setBusy(false);
    if (!good(r)) { toast.error(r?.message || 'Could not connect'); return; }
    toast.success(r.message); onSaved(r.data.accounts);
  };
  return (
    <Modal wide title={`${account ? 'Change' : 'Connect'} ${platform.name}`} onClose={onClose}
      footer={<><Btn onClick={onClose}>Cancel</Btn><Btn primary disabled={busy} onClick={save}>{busy ? <Loader2 size={15} className="animate-spin" /> : <Plug size={15} />} {account ? 'Save and check' : 'Connect'}</Btn></>}>
      <p className={sub}>{platform.about}</p>
      <div className="mt-3 rounded-lg bg-slate-100 dark:bg-white/5 p-3">
        <p className="text-[14px] font-black text-slate-900 dark:text-white">Where to get these details</p>
        <ol className="mt-1 list-decimal pl-5 space-y-1 text-[14px] text-slate-700 dark:text-slate-200">{platform.steps.map((s) => <li key={s}>{s}</li>)}</ol>
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {platform.fields.map((f) => (
          <div key={f.key} className={f.secret ? 'sm:col-span-2' : ''}><label className={lab} htmlFor={`sc-${f.key}`}>{f.label}</label>
            <input id={`sc-${f.key}`} className={cx(input, 'w-full')} type={f.secret ? 'password' : 'text'} autoComplete="off" value={creds[f.key] || ''} maxLength={2000}
              onFocus={() => { if (f.secret && String(creds[f.key] || '').startsWith('••••')) setCreds((c) => ({ ...c, [f.key]: '' })); }}
              onChange={(e) => setCreds((c) => ({ ...c, [f.key]: e.target.value }))} placeholder={f.secret && account ? 'Leave empty to keep the saved one' : ''} /></div>
        ))}
        <div className="sm:col-span-2"><label className={lab} htmlFor="sc-label">Name shown in Office (optional)</label>
          <input id="sc-label" className={cx(input, 'w-full')} value={label} maxLength={120} onChange={(e) => setLabel(e.target.value)} placeholder="Main company page" /></div>
      </div>
      <p className={cx(sub, '!text-[13px] mt-3')}>Access tokens are stored encrypted and are never shown again. Office checks the details with {platform.name} before saving.</p>
    </Modal>
  );
}

function Lists({ boot, onLists }) {
  const toast = useToast();
  const [edit, setEdit] = useState(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    const r = await api('socialListSave', edit);
    setBusy(false);
    if (!good(r)) { toast.error(r?.message || 'Could not save the list'); return; }
    toast.success(r.message); onLists(r.data.lists); setEdit(null);
  };
  const remove = async (l) => { const r = await api('socialListRemove', { id: l.id }); if (good(r)) onLists(r.data.lists); else toast.error(r?.message || 'Could not remove it'); };
  return (
    <section className={cx(card, 'p-4 sm:p-5')}>
      <Head icon={ListChecks} tone="green" title="WhatsApp contact lists" text="A WhatsApp post is sent as a message to every number on the list you choose.">
        {boot.can.publish && <Btn onClick={() => setEdit({ name: '', numbers: '' })}><Plus size={15} /> New list</Btn>}
      </Head>
      {!boot.lists.length ? <p className={cx(sub, 'mt-3')}>No lists yet.</p> : (
        <ul className="mt-4 space-y-2">
          {boot.lists.map((l) => (
            <li key={l.id} className={cx(tile, 'p-3 flex flex-wrap items-center gap-2')}><span className="flex-1 text-[15px] font-bold text-slate-900 dark:text-white">{l.name}</span><span className="text-[14px] text-slate-600 dark:text-slate-400">{l.count} numbers</span>
              {boot.can.publish && <><Btn onClick={() => setEdit({ id: l.id, name: l.name, numbers: l.numbers })}><Pencil size={15} /> Change</Btn><Btn onClick={() => remove(l)} aria-label={`Remove ${l.name}`}><Trash2 size={15} /></Btn></>}</li>
          ))}
        </ul>
      )}
      {edit && (
        <Modal wide title={edit.id ? 'Change the list' : 'New contact list'} onClose={() => setEdit(null)} footer={<><Btn onClick={() => setEdit(null)}>Cancel</Btn><Btn primary disabled={busy} onClick={save}>Save</Btn></>}>
          <label className={lab} htmlFor="wl-name">Name</label>
          <input id="wl-name" className={cx(input, 'w-full')} value={edit.name} maxLength={120} onChange={(e) => setEdit((x) => ({ ...x, name: e.target.value }))} placeholder="Customers in Ahmedabad" autoFocus />
          <label className={cx(lab, 'mt-3')} htmlFor="wl-numbers">Phone numbers, one on each line</label>
          <textarea id="wl-numbers" rows={8} className={area} value={edit.numbers} onChange={(e) => setEdit((x) => ({ ...x, numbers: e.target.value }))} placeholder={'919800000001\n919800000002'} />
          <p className={cx(sub, '!text-[13px]')}>With the country code. A 10-digit number is taken as an Indian number. Only message people who agreed to hear from you; WhatsApp blocks numbers that send unwanted messages.</p>
        </Modal>
      )}
    </section>
  );
}

/** Manager or Admin: give company accounts to the people in the Social Media department. */
function TeamAccess({ boot, onTeam }) {
  const toast = useToast();
  const [edit, setEdit] = useState(null); // { id, name, accounts }
  const [busy, setBusy] = useState(false);
  const name = (id) => boot.accounts.find((a) => a.id === id)?.label;
  const save = async () => {
    setBusy(true);
    const r = await api('socialAccessSave', { user_id: edit.id, accounts: edit.accounts });
    setBusy(false);
    if (!good(r)) { toast.error(r?.message || 'Could not save'); return; }
    toast.success(r.message); onTeam(r.data.team); setEdit(null);
  };
  const flip = (id) => setEdit((e) => ({ ...e, accounts: e.accounts.includes(id) ? e.accounts.filter((x) => x !== id) : [...e.accounts, id] }));
  return (
    <section className={cx(card, 'p-4 sm:p-5')}>
      <Head icon={Users} tone="blue" title="Social Media department" text="Give each person the company accounts they look after. They see only those accounts, post to them without waiting for approval, and answer their comments. The passwords and access keys stay hidden." />
      {!boot.team.length ? <p className={cx(sub, 'mt-3')}>No one is in the Social Media department yet. Add a person in Users, department Social Media.</p> : (
        <ul className="mt-4 space-y-2">
          {boot.team.map((p) => {
            const mine = p.accounts.map(name).filter(Boolean);
            return (
              <li key={p.id} className={cx(tile, 'p-3 flex flex-wrap items-center gap-3')}>
                <div className="flex-1 min-w-[200px]">
                  <p className="text-[15px] font-black text-slate-900 dark:text-white">{p.name}</p>
                  <p className={cx(sub, '!text-[13px]')}>{mine.length ? `${mine.join(', ')}${p.given_by ? ` · given by ${p.given_by}` : ''}` : 'No accounts given yet. Their posts wait for approval.'}</p>
                </div>
                <Btn onClick={() => setEdit({ id: p.id, name: p.name, accounts: p.accounts.filter((id) => name(id)) })}><Plug size={15} /> Give accounts</Btn>
              </li>
            );
          })}
        </ul>
      )}
      {edit && (
        <Modal title={`Accounts for ${edit.name}`} onClose={() => setEdit(null)}
          footer={<><Btn onClick={() => setEdit(null)}>Cancel</Btn><Btn primary disabled={busy} onClick={save}>{busy && <Loader2 size={15} className="animate-spin" />} Save</Btn></>}>
          {!boot.accounts.length ? <p className="text-[15px] text-slate-700 dark:text-slate-200">No company account is connected yet. An Admin connects them above first.</p> : (
            <>
              <div className="flex flex-wrap gap-2 mb-3">
                <Btn onClick={() => setEdit((e) => ({ ...e, accounts: boot.accounts.map((a) => a.id) }))}>Give all</Btn>
                <Btn onClick={() => setEdit((e) => ({ ...e, accounts: [] }))}>Take all back</Btn>
              </div>
              <ul className="space-y-1.5">
                {boot.accounts.map((a) => (
                  <li key={a.id}>
                    <label className="flex items-center gap-3 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer">
                      <input type="checkbox" className="w-4 h-4" checked={edit.accounts.includes(a.id)} onChange={() => flip(a.id)} />
                      <Mark platform={a.platform} size={28} />
                      <span className="flex-1 min-w-0 text-[14.5px] font-bold text-slate-900 dark:text-white truncate">{a.label}</span>
                    </label>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Modal>
      )}
    </section>
  );
}

function Accounts({ boot, onAccounts, onLists, onTeam }) {
  const toast = useToast();
  const [open, setOpen] = useState(null); // { platform, account? }
  const [busy, setBusy] = useState(0);
  const [ask, setAsk] = useState(null);
  const act = async (name, a) => {
    setBusy(a.id);
    const r = await api(name, { id: a.id });
    setBusy(0);
    if (!r?.data?.accounts) { toast.error(r?.message || 'Could not do that'); return; }
    (good(r) ? toast.success : toast.error)(r.message); onAccounts(r.data.accounts); setAsk(null);
  };
  return (
    <div className="space-y-4">
      <section className={cx(card, 'p-4 sm:p-5')}>
        <Head icon={Plug} tone="brand" title="Connected accounts" text={`Connect each platform once. ${boot.can.manage ? 'You can connect more than one account of the same platform.' : 'Only an Admin can connect or disconnect accounts.'}`} />
        {boot.can.social && <p className={cx(sub, 'mt-3 font-bold')}>{boot.accounts.length ? 'These are the company accounts given to you. You can post to them without waiting for approval.' : 'No company account is given to you yet. Ask a Manager or Admin to give you the accounts you look after.'}</p>}
        <ul className="mt-4 grid gap-3 xl:grid-cols-2">
          {boot.platforms.map((p) => {
            const mine = boot.accounts.filter((a) => a.platform === p.id);
            return (
              <li key={p.id} className={cx(tile, 'p-3 sm:p-4', p.soon && 'opacity-70')}>
                <div className="flex flex-wrap items-center gap-3">
                  <Mark platform={p.id} size={42} />
                  <div className="flex-1 min-w-[200px]"><p className="text-[15px] font-black text-slate-900 dark:text-white">{p.name}</p><p className={cx(sub, '!text-[13px]')}>{p.about}</p></div>
                  {p.soon ? <Pill s="draft">Coming later</Pill> : !mine.length ? <Pill s="draft">Not connected</Pill> : null}
                  {!p.soon && boot.can.manage && <Btn onClick={() => setOpen({ platform: p })}><Plug size={15} /> {mine.length ? 'Connect another' : 'Connect'}</Btn>}
                </div>
                {mine.map((a) => (
                  <div key={a.id} className="mt-3 rounded-xl bg-white dark:bg-white/5 border border-slate-200 dark:border-slate-700 px-3 py-2.5 flex flex-wrap items-center gap-x-3 gap-y-2">
                    <div className="flex-1 min-w-[200px]">
                      <p className="text-[14px] font-bold text-slate-900 dark:text-white flex flex-wrap items-center gap-2">{a.label}
                        {a.problem ? <Pill s="failed"><AlertTriangle size={12} /> Needs attention</Pill> : <Pill s="sent"><Check size={12} /> Connected</Pill>}</p>
                      <p className="text-[13px] text-slate-600 dark:text-slate-400">{[a.info.handle, a.info.followers != null ? `${Number(a.info.followers).toLocaleString()} followers` : '', a.created_by ? `connected by ${a.created_by}` : ''].filter(Boolean).join(' · ')}</p>
                      {a.problem && <p className="text-[13px] text-red-800 dark:text-red-200">{a.problem}</p>}
                    </div>
                    {boot.can.manage && (<>
                      <Btn disabled={busy === a.id} onClick={() => act('socialAccountCheck', a)}>{busy === a.id ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />} Check</Btn>
                      <Btn onClick={() => setOpen({ platform: p, account: a })}><Pencil size={15} /> Change</Btn>
                      <Btn onClick={() => setAsk(a)}>Disconnect</Btn>
                    </>)}
                  </div>
                ))}
              </li>
            );
          })}
        </ul>
      </section>
      {boot.can.give && <TeamAccess boot={boot} onTeam={onTeam} />}
      {boot.platforms.some((p) => p.needsList) && <Lists boot={boot} onLists={onLists} />}
      {open && <Connect platform={open.platform} account={open.account} onClose={() => setOpen(null)} onSaved={(a) => { onAccounts(a); setOpen(null); }} />}
      {ask && (
        <Modal title={`Disconnect ${ask.label}?`} onClose={() => setAsk(null)} footer={<><Btn onClick={() => setAsk(null)}>Cancel</Btn><Btn danger disabled={!!busy} onClick={() => act('socialAccountRemove', ask)}>Disconnect</Btn></>}>
          <p className="text-[15px] text-slate-700 dark:text-slate-200">Office forgets the access details and stops posting there. Posts already sent stay on the platform.</p>
        </Modal>
      )}
    </div>
  );
}

/* ───────────────────────── the page ───────────────────────── */

export default function Social() {
  const [params, setParams] = useSearchParams();
  const [boot, setBoot] = useState(null);
  const [problem, setProblem] = useState('');
  const [draft, setDraft] = useState(() => blank());
  const [counts, setCounts] = useState({ waiting: 0, inbox: 0 });
  const load = useCallback(async () => {
    setProblem('');
    const r = await api('socialInit');
    if (!good(r)) { setProblem(r?.message || 'Could not reach the server. Check your connection and try again.'); return; }
    setBoot(r.data); setCounts(r.data.counts);
  }, []);
  useEffect(() => { load(); }, [load]);
  const setWaiting = useCallback((n) => setCounts((c) => ({ ...c, waiting: n })), []);
  const setInbox = useCallback((n) => setCounts((c) => ({ ...c, inbox: n })), []);

  if (!boot) {
    return (
      <div className="p-4 sm:p-6">
        {problem ? <div className={cx(card, 'p-4 flex flex-wrap items-center gap-3')} role="alert"><p className="flex-1 text-[15px] text-slate-700 dark:text-slate-200">{problem}</p><Btn onClick={load}><RefreshCw size={15} /> Try again</Btn></div>
          : <p className="text-sm text-slate-500 flex items-center gap-2"><Loader2 size={14} className="animate-spin" /> Loading…</p>}
      </div>
    );
  }
  const mgmt = boot.can.approve || boot.can.manage || boot.can.publish;
  const tabs = [
    ['new', 'New post', PenSquare, true], ['ideas', 'Post ideas', Lightbulb, mgmt || boot.can.social], ['calendar', 'Calendar', CalendarDays, true], ['history', 'History', History, true],
    ['approval', 'Approval', CheckCheck, boot.can.approve, counts.waiting], ['inbox', 'Inbox', MessageSquare, mgmt, counts.inbox], ['reports', 'Reports', BarChart3, mgmt],
    ['media', 'Media library', ImageIcon, true], ['auto', 'Auto posts', Zap, mgmt && !boot.can.social], ['accounts', 'Accounts', Plug, true],
  ].filter((t) => t[3]);
  const view = tabs.some((t) => t[0] === params.get('view')) ? params.get('view') : (boot.accounts.length ? 'new' : 'accounts');
  const go = (v) => setParams({ view: v });
  const edit = (p) => { setDraft({ id: p.id, text: p.text, link: p.link || '', media: p.media, accounts: p.targets.map((t) => t.account_id), list_id: p.list_id || '', mode: p.scheduled_at ? 'schedule' : 'now', at: p.scheduled_at ? toLocalInput(new Date(p.scheduled_at)) : '', repeat: p.repeat_rule || '' }); go('new'); };
  const done = (status) => { setDraft(blank()); go(status === 'waiting' && boot.can.approve ? 'approval' : status === 'scheduled' ? 'calendar' : 'history'); if (status === 'waiting') setCounts((c) => ({ ...c, waiting: c.waiting + 1 })); };

  return (
    <div className="p-3 sm:p-6 w-full max-w-[1500px] mx-auto space-y-5">
      <PageHero icon={Share2} eyebrow="Marketing" title="Social" text="Connect your accounts once. Write a post once and send it to all of them."
        actions={<>
          {boot.accounts.length > 0 && (
            <span className="hidden md:inline-flex items-center gap-1.5 h-9 pl-1.5 pr-3 rounded-xl bg-white/10 text-[13px] font-bold">
              <span className="flex -space-x-1.5">{boot.accounts.slice(0, 4).map((a) => <span key={a.id} className="ring-2 ring-brand-800 rounded-lg"><Mark platform={a.platform} size={24} /></span>)}</span>
              {boot.accounts.length} connected
            </span>
          )}
          {view !== 'new' && <button type="button" className={heroMainBtn} onClick={() => { setDraft(blank()); go('new'); }}><Plus size={16} /> New post</button>}
        </>}>
        <div role="tablist" aria-label="Social" className="flex flex-wrap gap-1.5">
          {tabs.map(([k, t, Icon, , n]) => (
            <button key={k} type="button" role="tab" aria-selected={view === k} onClick={() => go(k)}
              className={cx('h-8 px-2.5 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap text-[12.5px] font-bold cursor-pointer transition-colors shrink-0', view === k ? 'bg-white text-brand-800 shadow-sm' : 'bg-white/10 text-white hover:bg-white/20')}>
              <Icon size={14} /> {t}{n > 0 && <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[11px] font-black inline-flex items-center justify-center">{n}</span>}
            </button>
          ))}
        </div>
      </PageHero>

      <div role="tabpanel">
        {view === 'new' && <Composer boot={boot} start={draft} onDone={done} onCancel={draft.id ? () => { setDraft(blank()); go('history'); } : null} />}
        {view === 'calendar' && <Calendar boot={boot} onNew={(at) => { setDraft(blank(at)); go('new'); }} onEdit={edit} />}
        {view === 'history' && (
          <section className={cx(card, 'p-4 sm:p-5')}><Head icon={History} tone="slate" title="History" text={boot.can.approve ? 'Every post: drafts, scheduled, sent and failed.' : 'Your own posts.'} />
            <div className="mt-4"><PostList boot={boot} filter={{}} onEdit={edit} empty={<Empty icon={History} title="No posts yet" text="Posts you write show here with where they went and whether they arrived."><Btn primary onClick={() => go('new')}><Plus size={15} /> New post</Btn></Empty>} /></div></section>
        )}
        {view === 'approval' && (
          <section className={cx(card, 'p-4 sm:p-5')}><Head icon={CheckCheck} tone="amber" title="Waiting for approval" text="Approve a post to send it (or keep its scheduled time), or send it back with a note." />
            <div className="mt-4"><PostList boot={boot} filter={{ status: 'waiting' }} approval onEdit={edit} onCount={setWaiting} empty={<Empty icon={CheckCheck} title="Nothing is waiting" text="Posts written by people who need approval show here." />} /></div></section>
        )}
        {view === 'ideas' && <IdeasTab boot={boot} go={go} onOpen={(text, media) => { setDraft({ ...blank(), text, media, accounts: boot.accounts.filter((a) => a.platform === 'linkedin').map((a) => a.id) }); go('new'); }}
          onPicked={(status) => { if (status === 'waiting') setCounts((c) => ({ ...c, waiting: c.waiting + 1 })); }} />}
        {view === 'inbox' && <InboxTab boot={boot} onCount={setInbox} />}
        {view === 'reports' && <Reports boot={boot} />}
        {view === 'media' && <section className={cx(card, 'p-4 sm:p-5')}><Head icon={ImageIcon} tone="rose" title="Media library" text="Logos, festival greetings, offers and hiring pictures, ready for any post." /><div className="mt-4"><MediaLibrary canRemove={mgmt} /></div></section>}
        {view === 'auto' && <><AutoPosts boot={boot} onSaved={(settings) => { setBoot((b) => ({ ...b, settings })); load(); }} onWritten={() => { setCounts((c) => ({ ...c, waiting: c.waiting + 1 })); go('approval'); }} /><ContactBar card /></>}
        {view === 'accounts' && <Accounts boot={boot} onAccounts={(accounts) => setBoot((b) => ({ ...b, accounts }))} onLists={(lists) => setBoot((b) => ({ ...b, lists }))} onTeam={(team) => setBoot((b) => ({ ...b, team }))} />}
      </div>
      {!boot.ai && view === 'new' && <p className={cx(sub, '!text-[13px] flex items-center gap-1.5')}><Wand2 size={14} /> The AI caption writer switches on when an Admin saves an AI key in Applications → Apply Assistant settings.</p>}
    </div>
  );
}
