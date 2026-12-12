import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertTriangle, BarChart3, CalendarDays, Check, CheckCheck, ChevronLeft, ChevronRight, Clock, ExternalLink, History, Image as ImageIcon, Inbox, Link2,
  Loader2, MessageSquare, PenSquare, Plug, Plus, RefreshCw, Repeat, Send, Sparkles, Trash2, Upload, UserPlus, Video, Wand2, X, Zap, Pencil,
} from 'lucide-react';
import { api, Btn, cx, fileUrl, Modal, uploadFile } from '../Office/officeCommon';
import { useToast } from '../../context/ToastContext';

/**
 * Social: connect the company's social accounts once, write a post once and send it to all of them.
 * Parts: New post (with the AI writer), Calendar, History, Approval, Inbox, Reports, Media library, Auto posts, Accounts.
 * The server decides who may do what (boot.can); this screen only hides what a person cannot use.
 */
const card = 'rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1e1c26]';
const input = 'h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c] text-[15px] text-slate-900 dark:text-white outline-none focus:border-[#2563c9] focus:ring-2 focus:ring-[#2563c9]/25';
const area = cx(input, 'h-auto py-2 w-full leading-relaxed');
const lab = 'block text-[13px] font-bold text-slate-700 dark:text-slate-300 mb-1';
const h2 = 'text-[17px] font-black text-slate-900 dark:text-white';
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
const Pill = ({ s, children }) => <span className={cx('inline-flex items-center gap-1 whitespace-nowrap text-[12px] font-black px-2 py-0.5 rounded', (STATUS[s] || STATUS.draft)[1])}>{children || (STATUS[s] || STATUS.draft)[0]}</span>;
const Empty = ({ icon: Icon, title, text, children }) => (
  <div className="py-10 text-center"><Icon size={28} className="mx-auto text-slate-400" aria-hidden="true" /><p className="mt-2 text-[16px] font-black text-slate-900 dark:text-white">{title}</p>
    <p className={cx(sub, 'mt-1 max-w-md mx-auto')}>{text}</p>{children && <div className="mt-3 flex justify-center">{children}</div>}</div>
);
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
                <div key={m.id} className={cx(card, 'overflow-hidden')}>
                  <button type="button" disabled={!onPick} onClick={() => onPick?.(m)} className={cx('block w-full', onPick && 'cursor-pointer hover:opacity-80')} title={onPick ? 'Use in the post' : m.name}>
                    <Thumb m={m} className="w-full aspect-square" /></button>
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

/* ───────────────────────── Make with AI: 3 pictures from Nano Banana or ChatGPT ───────────────────────── */

const PIC_KEY = 'gbt.social.aipicture';
const SHAPE_BOX = { square: 'aspect-square', portrait: 'aspect-[4/5]', story: 'aspect-[9/16]', wide: 'aspect-video' };
function AiPicture({ onUse, onClose }) {
  const toast = useToast();
  const saved = useMemo(() => { try { return JSON.parse(localStorage.getItem(PIC_KEY)) || {}; } catch { return {}; } }, []);
  const [info, setInfo] = useState(null);
  const [provider, setProvider] = useState(saved.provider || '');
  const [model, setModel] = useState(saved.model || '');
  const [shape, setShape] = useState(saved.shape || 'square');
  const [prompt, setPrompt] = useState('');
  const [busy, setBusy] = useState('');
  const [pics, setPics] = useState([]);
  const [keyOpen, setKeyOpen] = useState(false);
  const [keyText, setKeyText] = useState('');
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
  const drop = (list) => { if (list.length) api('socialImageKeep', { drop: list.map((p) => p.url) }); };
  const close = () => { drop(pics); onClose(); };
  const make = async () => {
    if (prompt.trim().length < 5) { toast.error('Write a few words about the picture first'); return; }
    drop(pics); setPics([]);
    setBusy('make');
    const r = await api('socialImageMake', { provider, model: pickedModel, prompt, shape });
    setBusy('');
    if (!good(r)) { toast.error(r?.message || 'The AI could not make the pictures'); return; }
    setPics(r.data.pictures.map((p) => ({ ...p, shape })));
  };
  const use = async (p) => {
    setBusy(p.url);
    const r = await api('socialImageKeep', { url: p.url, name: `AI: ${prompt.trim().slice(0, 80)}`, bytes: p.bytes, drop: pics.filter((x) => x.url !== p.url).map((x) => x.url) });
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
        <p className={lab}>AI</p>
        <div className="grid sm:grid-cols-2 gap-2" role="radiogroup" aria-label="AI">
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
            {info.admin ? (<>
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
            {info.admin && !keyOpen && <button type="button" className="h-10 px-2 text-[13px] font-bold text-[#2563c9] hover:underline cursor-pointer" onClick={() => setKeyOpen(true)}>Change key</button>}
          </div>
          <p className={cx(sub, 'mt-2 !text-[13px]')}>Takes 10 to 60 seconds. Each picture is charged to your {provider === 'gemini' ? 'Google' : 'OpenAI'} account. Not happy? Change the words and make 3 new.</p>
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
                  <a href={fileUrl(p.url)} target="_blank" rel="noreferrer" className={cx(SHAPE_BOX[shown], 'max-h-72 block rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-50')}>
                    <img src={fileUrl(p.url)} alt={`Option ${i + 1}`} className="w-full h-full object-contain" /></a>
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
        <div className="flex flex-wrap items-center gap-2">
          <h2 className={cx(h2, 'flex-1')}>{v.id ? 'Change the post' : 'New post'}</h2>
          {boot.ai && <Btn onClick={() => setAiOpen(true)}><Sparkles size={15} /> Write with AI</Btn>}
        </div>
        <label className={cx(lab, 'mt-3')} htmlFor="sp-text">What do you want to say?</label>
        <textarea id="sp-text" rows={6} className={area} value={v.text} maxLength={5000} onChange={(e) => set('text', e.target.value)} placeholder="We are hiring Java developers. Apply today." />
        <p className={cx('text-[13px] text-right', v.text.length > limit ? 'text-red-700 dark:text-red-300 font-bold' : 'text-slate-500')}>{v.text.length} / {limit}</p>

        <label className={lab} htmlFor="sp-link">Link (optional)</label>
        <div className="relative"><Link2 size={16} className="absolute left-3 top-3 text-slate-400" aria-hidden="true" />
          <input id="sp-link" className={cx(input, 'w-full pl-9')} value={v.link} maxLength={500} onChange={(e) => set('link', e.target.value)} placeholder="https://yourwebsite.com/jobs" inputMode="url" /></div>

        <p className={cx(lab, 'mt-3')}>Photos and videos</p>
        <div className="flex flex-wrap gap-2">
          {v.media.map((m, i) => (
            <span key={`${m.url}${i}`} className="relative">
              <Thumb m={m} className="w-20 h-20 rounded-lg border border-slate-200 dark:border-slate-700" />
              <button type="button" onClick={() => set('media', v.media.filter((_, k) => k !== i))} aria-label={`Remove ${m.name || 'file'}`} className="absolute -top-1.5 -right-1.5 w-6 h-6 rounded-full bg-slate-900 text-white inline-flex items-center justify-center"><X size={13} /></button>
            </span>
          ))}
          <input ref={file} type="file" multiple accept=".jpg,.jpeg,.png,.webp,.gif,.mp4,.mov,.webm" className="hidden" onChange={add} />
          <button type="button" disabled={busy === 'upload'} onClick={() => file.current?.click()} className="w-20 h-20 rounded-lg border-2 border-dashed border-slate-300 dark:border-slate-600 text-slate-600 dark:text-slate-300 text-[12px] font-bold inline-flex flex-col items-center justify-center gap-1 hover:border-[#2563c9] cursor-pointer">
            {busy === 'upload' ? <Loader2 size={18} className="animate-spin" /> : <Upload size={18} />} Upload</button>
          <button type="button" onClick={() => setPick(true)} className="w-20 h-20 rounded-lg border-2 border-dashed border-slate-300 dark:border-slate-600 text-slate-600 dark:text-slate-300 text-[12px] font-bold inline-flex flex-col items-center justify-center gap-1 hover:border-[#2563c9] cursor-pointer">
            <ImageIcon size={18} /> Library</button>
          <button type="button" onClick={() => setPicOpen(true)} className="w-20 h-20 rounded-lg border-2 border-dashed border-slate-300 dark:border-slate-600 text-slate-600 dark:text-slate-300 text-[12px] font-bold inline-flex flex-col items-center justify-center gap-1 hover:border-[#2563c9] cursor-pointer text-center leading-tight">
            <Wand2 size={18} /> Make with AI</button>
        </div>

        <p className={cx(lab, 'mt-4')}>Send to</p>
        {!usable ? <p className={sub}>No account is connected yet. {boot.can.manage ? 'Open the Accounts tab to connect one.' : 'Ask an Admin to connect one in the Accounts tab.'}</p> : (
          <div className="flex flex-wrap gap-2">
            {boot.accounts.map((a) => {
              const on = v.accounts.includes(a.id);
              return (
                <button key={a.id} type="button" role="checkbox" aria-checked={on} onClick={() => toggle(a.id)}
                  className={cx('h-11 pl-1.5 pr-3 rounded-lg border-2 inline-flex items-center gap-2 text-[14px] font-bold cursor-pointer', on ? 'border-ok-600 bg-emerald-50 dark:bg-emerald-900/20 text-slate-900 dark:text-white' : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-slate-400')}>
                  <Mark platform={a.platform} size={30} /> {a.label} {on && <Check size={15} className="text-ok-600" />}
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

        <div className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-700">
          <div className="flex flex-wrap items-end gap-3">
            <div role="radiogroup" aria-label="When to post" className="inline-flex rounded-lg border border-slate-300 dark:border-slate-600 overflow-hidden">
              {[['now', 'Now'], ['schedule', 'Later']].map(([k, t]) => <button key={k} type="button" role="radio" aria-checked={v.mode === k} onClick={() => set('mode', k)} className={cx('h-10 px-4 text-[14px] font-bold cursor-pointer', v.mode === k ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900' : 'text-slate-700 dark:text-slate-200')}>{t}</button>)}
            </div>
            {v.mode === 'schedule' && (<>
              <div><label className={lab} htmlFor="sp-at">Day and time</label><input id="sp-at" type="datetime-local" className={input} value={v.at} min={toLocalInput(new Date())} onChange={(e) => set('at', e.target.value)} /></div>
              <label className="h-10 inline-flex items-center gap-2 text-[14px] font-bold text-slate-700 dark:text-slate-200 cursor-pointer"><input type="checkbox" className="w-4 h-4" checked={v.repeat === 'weekly'} onChange={(e) => set('repeat', e.target.checked ? 'weekly' : '')} /> Repeat every week</label>
            </>)}
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {v.mode === 'now'
              ? <Btn primary className="!h-10 !px-4" disabled={!!busy || !chosen.length || blocked} onClick={() => save('now')}>{busy === 'now' ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />} {sendLabel}</Btn>
              : <Btn primary className="!h-10 !px-4" disabled={!!busy || !chosen.length || blocked} onClick={() => save('schedule')}>{busy === 'schedule' ? <Loader2 size={15} className="animate-spin" /> : <Clock size={15} />} {boot.can.publish ? 'Schedule' : 'Send for approval'}</Btn>}
            <Btn className="!h-10" disabled={!!busy} onClick={() => save('draft')}>Save draft</Btn>
            {onCancel && <Btn className="!h-10" onClick={onCancel}>Cancel</Btn>}
          </div>
          {!boot.can.publish && <p className={cx(sub, '!text-[13px] mt-2')}>Your post goes to an Admin or Manager first. It is sent after they approve it.</p>}
        </div>
      </section>

      <section className={cx(card, 'p-4 sm:p-5 self-start')}>
        <h2 className={h2}>Preview</h2>
        <div className="mt-3 rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
          {v.media[0] && <Thumb m={v.media[0]} className="w-full aspect-video" />}
          <div className="p-3">
            <p className="whitespace-pre-wrap break-words text-[15px] text-slate-900 dark:text-white">{v.text || <span className="text-slate-400">Your text shows here.</span>}</p>
            {v.link && <p className="mt-2 text-[14px] text-[#2563c9] break-all">{v.link}</p>}
            {v.media.length > 1 && <p className="mt-2 text-[13px] text-slate-500">+ {v.media.length - 1} more</p>}
          </div>
        </div>
        <p className={cx(sub, '!text-[13px] mt-2')}>Each platform lays the post out in its own way. This shows the content, not the exact look.</p>
      </section>

      {pick && <Modal wide title="Choose from the media library" onClose={() => setPick(false)}><MediaLibrary onPick={(m) => { setV((x) => ({ ...x, media: [...x.media, { url: m.url, name: m.name, kind: m.kind }].slice(0, 10) })); setPick(false); }} /></Modal>}
      {aiOpen && <AiWriter onClose={() => setAiOpen(false)} onUse={(t) => set('text', t)} />}
      {picOpen && <AiPicture onClose={() => setPicOpen(false)} onUse={(m) => setV((x) => ({ ...x, media: [...x.media, m].slice(0, 10) }))} />}
    </div>
  );
}

/* ───────────────────────── a post in a list ───────────────────────── */

function PostRow({ p, boot, onEdit, onChanged, approval }) {
  const toast = useToast();
  const [busy, setBusy] = useState('');
  const [note, setNote] = useState(null);
  const act = async (name, data, key) => {
    setBusy(key);
    const r = await api(name, { id: p.id, ...data });
    setBusy('');
    if (!good(r)) { toast.error(r?.message || 'Could not do that'); return; }
    toast.success(r.message); setNote(null); onChanged();
  };
  const label = (t) => boot.accounts.find((a) => a.id === t.account_id)?.label || boot.platforms.find((x) => x.id === t.platform)?.name || t.platform;
  const editable = ['draft', 'waiting', 'scheduled', 'rejected'].includes(p.status) && (boot.can.approve || p.created_by === boot.me);
  return (
    <li className="py-3">
      <div className="flex flex-wrap items-start gap-3">
        {p.media[0] && <Thumb m={p.media[0]} className="w-14 h-14 rounded-lg shrink-0" />}
        <div className="flex-1 min-w-[220px]">
          <p className="text-[15px] text-slate-900 dark:text-white whitespace-pre-wrap break-words line-clamp-3">{p.text || '(no text)'}</p>
          <p className="mt-1 text-[13px] text-slate-600 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-1">
            <Pill s={p.status} />
            {p.status === 'scheduled' || (p.status === 'waiting' && p.scheduled_at) ? <span>for {when(p.scheduled_at)}</span> : p.sent_at ? <span>{when(p.sent_at)}</span> : <span>{when(p.created_at)}</span>}
            {p.repeat_rule === 'weekly' && <span className="inline-flex items-center gap-1"><Repeat size={12} /> every week</span>}
            <span>by {p.created_name || 'someone'}</span>
            {p.decided_name && <span>· {p.status === 'rejected' ? 'sent back' : 'approved'} by {p.decided_name}</span>}
          </p>
          {p.note && <p className="mt-1 text-[13px] text-red-800 dark:text-red-200">Note: {p.note}</p>}
          <ul className="mt-2 flex flex-wrap gap-1.5">
            {p.targets.map((t) => (
              <li key={t.account_id} className="inline-flex items-center gap-1.5 text-[13px] rounded-md border border-slate-200 dark:border-slate-700 pl-1 pr-2 py-0.5" title={t.problem || ''}>
                <Mark platform={t.platform} size={20} /> <span className="font-bold text-slate-800 dark:text-slate-100">{label(t)}</span>
                {t.status === 'sent' ? <Check size={13} className="text-ok-600" aria-label="Sent" /> : t.status === 'failed' ? <AlertTriangle size={13} className="text-red-600" aria-label="Failed" /> : null}
                {t.url && <a href={t.url} target="_blank" rel="noopener noreferrer" aria-label={`Open on ${label(t)}`} className="text-[#2563c9]"><ExternalLink size={13} /></a>}
                {t.stats && <span className="text-slate-500">{(t.stats.likes || 0)} likes · {(t.stats.comments || 0)} comments</span>}
              </li>
            ))}
          </ul>
          {p.targets.filter((t) => t.problem).map((t) => <p key={t.account_id} className={cx('mt-1 text-[13px]', t.status === 'failed' ? 'text-red-800 dark:text-red-200' : 'text-slate-600 dark:text-slate-400')}>{label(t)}: {t.problem}</p>)}
        </div>
        <div className="flex flex-wrap gap-2">
          {approval && boot.can.approve && (<>
            <Btn primary disabled={!!busy} onClick={() => act('socialPostDecide', { approve: true }, 'yes')}>{busy === 'yes' ? <Loader2 size={15} className="animate-spin" /> : <CheckCheck size={15} />} Approve</Btn>
            <Btn disabled={!!busy} onClick={() => setNote('')}>Send back</Btn>
          </>)}
          {['failed', 'partial'].includes(p.status) && boot.can.publish && <Btn disabled={!!busy} onClick={() => act('socialPostRetry', {}, 'retry')}><RefreshCw size={15} /> Try again</Btn>}
          {editable && <Btn onClick={() => onEdit(p)}><Pencil size={15} /> Change</Btn>}
          {p.status !== 'sending' && (boot.can.approve || p.created_by === boot.me) && <Btn disabled={!!busy} onClick={() => act('socialPostRemove', {}, 'del')} aria-label="Remove this post"><Trash2 size={15} /></Btn>}
        </div>
      </div>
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
  return <ul className="divide-y divide-slate-200 dark:divide-slate-700">{posts.map((p) => <PostRow key={p.id} p={p} boot={boot} approval={approval} onEdit={onEdit} onChanged={load} />)}</ul>;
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
      <div className="flex flex-wrap items-center gap-2">
        <h2 className={cx(h2, 'flex-1')}>{month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</h2>
        <Btn onClick={() => move(-1)} aria-label="Previous month"><ChevronLeft size={16} /></Btn>
        <Btn onClick={() => setMonth(new Date(new Date().getFullYear(), new Date().getMonth(), 1))}>Today</Btn>
        <Btn onClick={() => move(1)} aria-label="Next month"><ChevronRight size={16} /></Btn>
      </div>
      <div className="mt-3 grid grid-cols-7 text-[12px] font-bold text-slate-500 dark:text-slate-400">{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <div key={d} className="px-1.5 py-1">{d}</div>)}</div>
      <div className="grid grid-cols-7 border-l border-t border-slate-200 dark:border-slate-700">
        {days.map((d) => {
          const list = byDay[d.toDateString()] || [], other = d.getMonth() !== month.getMonth();
          const past = d < new Date(new Date().setHours(0, 0, 0, 0));
          return (
            <div key={d.toISOString()} className={cx('min-h-[92px] border-r border-b border-slate-200 dark:border-slate-700 p-1 flex flex-col gap-1', other && 'bg-slate-50 dark:bg-white/[0.03]')}>
              <div className="flex items-center">
                <span className={cx('text-[13px] font-bold w-6 h-6 inline-flex items-center justify-center rounded-full', d.toDateString() === today ? 'bg-ok-600 text-white' : other ? 'text-slate-400' : 'text-slate-700 dark:text-slate-200')}>{d.getDate()}</span>
                <span className="flex-1" />
                {!past && <button type="button" onClick={() => { const at = new Date(d); at.setHours(10, 0, 0, 0); if (at < new Date()) at.setTime(Date.now() + 3600000); onNew(toLocalInput(at)); }} aria-label={`New post on ${d.toDateString()}`} className="w-6 h-6 rounded-md inline-flex items-center justify-center text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10 hover:text-slate-700"><Plus size={14} /></button>}
              </div>
              {list.slice(0, 3).map((p) => (
                <button key={p.id} type="button" onClick={() => setOpen(p)} className="text-left text-[12px] leading-tight rounded px-1 py-0.5 bg-slate-100 dark:bg-white/10 text-slate-800 dark:text-slate-100 hover:bg-slate-200 dark:hover:bg-white/20 flex items-center gap-1 min-w-0">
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
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex-1 min-w-[220px]"><h2 className={h2}>Inbox</h2>
          <p className={sub}>Comments on the posts you sent from here. {data?.synced_at ? `Last checked ${when(data.synced_at)}.` : ''}</p></div>
        <Btn disabled={busy === 'sync'} onClick={() => load(true)}>{busy === 'sync' ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />} Check now</Btn>
      </div>
      {!data ? <p className={cx(sub, 'mt-4 flex items-center gap-2')}><Loader2 size={14} className="animate-spin" /> Loading…</p>
        : !data.inbox.length ? <Empty icon={Inbox} title="No comments yet" text={`Comments are read from ${able.join(' and ')} every 15 minutes, for posts sent in the last 30 days. The other platforms do not share comments with apps like this one.`} />
          : (
            <ul className="mt-3 divide-y divide-slate-200 dark:divide-slate-700">
              {data.inbox.map((i) => (
                <li key={i.id} className="py-3 flex flex-wrap gap-3">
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
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex-1 min-w-[220px]"><h2 className={h2}>Reports</h2><p className={sub}>{d?.synced_at ? `Numbers last read ${when(d.synced_at)}.` : 'Numbers are read from the platforms every 15 minutes.'}</p></div>
        <select className={input} value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="Period">{[[7, 'Last 7 days'], [30, 'Last 30 days'], [90, 'Last 90 days']].map(([n, t]) => <option key={n} value={n}>{t}</option>)}</select>
      </div>
      {!d ? <p className={cx(sub, 'mt-4 flex items-center gap-2')}><Loader2 size={14} className="animate-spin" /> Loading…</p> : !d.posts ? <Empty icon={BarChart3} title="No posts in this period" text="After you send posts, their likes, comments and shares show here." /> : (<>
        <div className="mt-3 grid gap-3 grid-cols-2 lg:grid-cols-4">
          {[['Posts sent', d.posts], ['Likes', sum('likes')], ['Comments', sum('comments')], ['Shares', sum('shares')]].map(([t, n]) => (
            <div key={t} className="rounded-lg bg-slate-100 dark:bg-white/5 p-3"><p className="text-[13px] text-slate-600 dark:text-slate-400">{t}</p><p className="text-[24px] font-black text-slate-900 dark:text-white">{Number(n).toLocaleString()}</p></div>
          ))}
        </div>
        <h3 className="mt-5 text-[15px] font-black text-slate-900 dark:text-white">By platform</h3>
        <ul className="mt-2 space-y-2">
          {d.platforms.map((p) => (
            <li key={p.platform} className="flex flex-wrap items-center gap-3">
              <Mark platform={p.platform} size={28} /><span className="w-36 text-[14px] font-bold text-slate-800 dark:text-slate-100">{p.name}</span>
              <span className="text-[13px] text-slate-600 dark:text-slate-400 w-20">{p.posts} {p.posts === 1 ? 'post' : 'posts'}</span>
              {p.measured ? (<>
                <span className="flex-1 min-w-[120px] h-3 rounded bg-slate-100 dark:bg-white/10 overflow-hidden"><span className="block h-full bg-ok-600" style={{ width: `${Math.round(((p.likes + p.comments + p.shares) / max) * 100)}%` }} /></span>
                <span className="text-[13px] text-slate-700 dark:text-slate-200">{p.likes} likes · {p.comments} comments · {p.shares} shares{p.views ? ` · ${p.views} views` : ''}</span>
              </>) : <span className="flex-1 text-[13px] text-slate-500">This platform does not share numbers with apps like this one.</span>}
            </li>
          ))}
        </ul>
        <div className="mt-5 grid gap-4 md:grid-cols-2">
          <div><h3 className="text-[15px] font-black text-slate-900 dark:text-white">Best posts</h3>
            {!d.top.length ? <p className={cx(sub, 'mt-1')}>No numbers yet.</p> : <ol className="mt-2 space-y-1.5">{d.top.map((t) => <li key={t.id} className="text-[14px] text-slate-800 dark:text-slate-100 flex gap-2"><span className="font-black w-16 shrink-0">{t.total} total</span><span className="truncate">{t.text || '(no text)'}</span></li>)}</ol>}</div>
          <div><h3 className="text-[15px] font-black text-slate-900 dark:text-white">Followers</h3>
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

function AutoPosts({ boot, onSaved, onWritten }) {
  const toast = useToast();
  const [rules, setRules] = useState(boot.settings.rules);
  const [approval, setApproval] = useState(boot.settings.approval);
  const [writer, setWriter] = useState(boot.settings.writer);
  const [busy, setBusy] = useState(false);
  const [writing, setWriting] = useState(false);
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
        <h2 className={cx(h2, 'flex items-center gap-2')}><Sparkles size={18} className="text-[#7c3aed]" /> AI writer (Claude)</h2>
        <p className={sub}>Claude writes a new post for you on the days you choose. Nothing goes out by itself: every post waits in the Approval tab. When you approve it, it is posted at the time set here.{off ? ' Only an Admin can change this.' : ''}</p>
        {!boot.ai && <p className="mt-2 text-[14px] font-bold text-amber-800 dark:text-amber-300 flex items-start gap-2"><AlertTriangle size={16} className="mt-0.5 shrink-0" /> To switch this on, first save a Claude AI key in Applications → Apply Assistant settings.</p>}
        <label className="mt-3 flex items-start gap-3 cursor-pointer">
          <input type="checkbox" className="mt-1 w-4 h-4" disabled={off || !boot.ai} checked={writer.on} onChange={(e) => setW({ on: e.target.checked })} />
          <span><span className="block text-[15px] font-black text-slate-900 dark:text-white">Let Claude write posts</span><span className={cx(sub, '!text-[13px]')}>You get a notification each time a post is ready to approve.</span></span>
        </label>
        {(writer.on || !off) && boot.ai && (
          <div className="mt-3 pl-7 space-y-3">
            <div><label className={lab} htmlFor="aw-about">About your business</label>
              <textarea id="aw-about" rows={4} className={area} disabled={off} value={writer.about} maxLength={1500} placeholder="What you do, who your customers are, your services, your city. Claude only writes what is written here." onChange={(e) => setW({ about: e.target.value })} /></div>
            <div><label className={lab} htmlFor="aw-topics">Topics to write about (optional)</label>
              <textarea id="aw-topics" rows={2} className={area} disabled={off} value={writer.topics} maxLength={600} placeholder="For example: tips for job seekers, our services, customer questions, festival wishes" onChange={(e) => setW({ topics: e.target.value })} /></div>
            <div><p className={lab}>Post to</p>
              <div className="flex flex-wrap gap-2">
                {boot.accounts.map((a) => (
                  <label key={a.id} className="inline-flex items-center gap-2 text-[14px] text-slate-800 dark:text-slate-100 rounded-lg border border-slate-200 dark:border-slate-700 pl-1.5 pr-3 h-10 cursor-pointer">
                    <input type="checkbox" className="w-4 h-4 ml-1" disabled={off} checked={writer.accounts.includes(a.id)} onChange={(e) => setW({ accounts: e.target.checked ? [...writer.accounts, a.id] : writer.accounts.filter((x) => x !== a.id) })} />
                    <Mark platform={a.platform} size={24} /> {a.label}
                  </label>
                ))}
                {!boot.accounts.length && <p className={sub}>Connect an account first.</p>}
              </div>
              <p className={cx(sub, '!text-[13px] mt-1')}>Claude writes text only. For Instagram or Pinterest, press Change on the post in Approval and add a photo before you approve.</p></div>
            <div><p className={lab}>Days</p>
              <div className="flex flex-wrap gap-2">
                {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d, i) => (
                  <label key={d} className="inline-flex items-center gap-2 text-[14px] text-slate-800 dark:text-slate-100 rounded-lg border border-slate-200 dark:border-slate-700 px-3 h-10 cursor-pointer">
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
        <h2 className={h2}>Auto posts</h2>
        <p className={sub}>Office posts by itself when one of these happens. Automatic posts go out without waiting for approval.{off ? ' Only an Admin can change these.' : ''}</p>
        <div className="mt-3 space-y-3">
          {Object.entries(boot.rule_info).map(([k, info]) => {
            const r = rules[k];
            return (
              <div key={k} className="rounded-lg border border-slate-200 dark:border-slate-700 p-3">
                <label className="flex items-start gap-3 cursor-pointer">
                  <input type="checkbox" className="mt-1 w-4 h-4" disabled={off} checked={r.on} onChange={(e) => set(k, { on: e.target.checked })} />
                  <span><span className="block text-[15px] font-black text-slate-900 dark:text-white">{info.name}</span><span className={cx(sub, '!text-[13px]')}>{info.about}</span></span>
                </label>
                {r.on && (
                  <div className="mt-3 pl-7 space-y-3">
                    <div><p className={lab}>Post to</p>
                      <div className="flex flex-wrap gap-2">
                        {boot.accounts.map((a) => (
                          <label key={a.id} className="inline-flex items-center gap-2 text-[14px] text-slate-800 dark:text-slate-100 rounded-lg border border-slate-200 dark:border-slate-700 pl-1.5 pr-3 h-10 cursor-pointer">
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
        <h2 className={h2}>Who must wait for approval</h2>
        <div className="mt-2 space-y-2" role="radiogroup" aria-label="Approval rule">
          {[['staff', 'Staff only', 'Posts written by staff wait. Admin, HR and Managers post directly and can approve.'], ['all', 'Everyone except Admin', 'Every post waits until an Admin approves it.']].map(([k, t, a]) => (
            <label key={k} className="flex items-start gap-3 cursor-pointer"><input type="radio" name="approval" className="mt-1 w-4 h-4" disabled={off} checked={approval === k} onChange={() => setApproval(k)} />
              <span><span className="block text-[15px] font-bold text-slate-900 dark:text-white">{t}</span><span className={cx(sub, '!text-[13px]')}>{a}</span></span></label>
          ))}
        </div>
      </section>
      {!off && <Btn primary className="!h-10 !px-4" disabled={busy} onClick={save}>{busy && <Loader2 size={15} className="animate-spin" />} Save</Btn>}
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
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex-1 min-w-[220px]"><h2 className={h2}>WhatsApp contact lists</h2><p className={sub}>A WhatsApp post is sent as a message to every number on the list you choose.</p></div>
        {boot.can.publish && <Btn onClick={() => setEdit({ name: '', numbers: '' })}><Plus size={15} /> New list</Btn>}
      </div>
      {!boot.lists.length ? <p className={cx(sub, 'mt-3')}>No lists yet.</p> : (
        <ul className="mt-2 divide-y divide-slate-200 dark:divide-slate-700">
          {boot.lists.map((l) => (
            <li key={l.id} className="py-2.5 flex flex-wrap items-center gap-2"><span className="flex-1 text-[15px] font-bold text-slate-900 dark:text-white">{l.name}</span><span className="text-[14px] text-slate-600 dark:text-slate-400">{l.count} numbers</span>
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
      <h2 className={h2}>Social Media department</h2>
      <p className={sub}>Give each person the company accounts they look after. They see only those accounts, post to them without waiting for approval, and answer their comments. The passwords and access keys stay hidden.</p>
      {!boot.team.length ? <p className={cx(sub, 'mt-3')}>No one is in the Social Media department yet. Add a person in Users, department Social Media.</p> : (
        <ul className="mt-3 divide-y divide-slate-200 dark:divide-slate-700">
          {boot.team.map((p) => {
            const mine = p.accounts.map(name).filter(Boolean);
            return (
              <li key={p.id} className="py-3 flex flex-wrap items-center gap-3">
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
        <h2 className={h2}>Connected accounts</h2>
        {boot.can.social && <p className={cx(sub, 'mb-1 font-bold')}>{boot.accounts.length ? 'These are the company accounts given to you. You can post to them without waiting for approval.' : 'No company account is given to you yet. Ask a Manager or Admin to give you the accounts you look after.'}</p>}
        <p className={sub}>Connect each platform once. {boot.can.manage ? 'You can connect more than one account of the same platform.' : 'Only an Admin can connect or disconnect accounts.'}</p>
        <ul className="mt-3 divide-y divide-slate-200 dark:divide-slate-700">
          {boot.platforms.map((p) => {
            const mine = boot.accounts.filter((a) => a.platform === p.id);
            return (
              <li key={p.id} className="py-3">
                <div className="flex flex-wrap items-center gap-3">
                  <Mark platform={p.id} size={36} />
                  <div className="flex-1 min-w-[200px]"><p className="text-[15px] font-black text-slate-900 dark:text-white">{p.name}</p><p className={cx(sub, '!text-[13px]')}>{p.about}</p></div>
                  {p.soon ? <Pill s="draft">Coming later</Pill> : !mine.length ? <Pill s="draft">Not connected</Pill> : null}
                  {!p.soon && boot.can.manage && <Btn onClick={() => setOpen({ platform: p })}><Plug size={15} /> {mine.length ? 'Connect another' : 'Connect'}</Btn>}
                </div>
                {mine.map((a) => (
                  <div key={a.id} className="mt-2 ml-0 sm:ml-12 rounded-lg bg-slate-50 dark:bg-white/5 px-3 py-2 flex flex-wrap items-center gap-x-3 gap-y-2">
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
    ['new', 'New post', PenSquare, true], ['calendar', 'Calendar', CalendarDays, true], ['history', 'History', History, true],
    ['approval', 'Approval', CheckCheck, boot.can.approve, counts.waiting], ['inbox', 'Inbox', MessageSquare, mgmt, counts.inbox], ['reports', 'Reports', BarChart3, mgmt],
    ['media', 'Media library', ImageIcon, true], ['auto', 'Auto posts', Zap, mgmt && !boot.can.social], ['accounts', 'Accounts', Plug, true],
  ].filter((t) => t[3]);
  const view = tabs.some((t) => t[0] === params.get('view')) ? params.get('view') : (boot.accounts.length ? 'new' : 'accounts');
  const go = (v) => setParams({ view: v });
  const edit = (p) => { setDraft({ id: p.id, text: p.text, link: p.link || '', media: p.media, accounts: p.targets.map((t) => t.account_id), list_id: p.list_id || '', mode: p.scheduled_at ? 'schedule' : 'now', at: p.scheduled_at ? toLocalInput(new Date(p.scheduled_at)) : '', repeat: p.repeat_rule || '' }); go('new'); };
  const done = (status) => { setDraft(blank()); go(status === 'waiting' && boot.can.approve ? 'approval' : status === 'scheduled' ? 'calendar' : 'history'); if (status === 'waiting') setCounts((c) => ({ ...c, waiting: c.waiting + 1 })); };

  return (
    <div className="p-4 sm:p-6 w-full max-w-[1400px] mx-auto">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex-1 min-w-[240px]"><h1 className="text-[24px] font-black text-slate-900 dark:text-white">Social</h1>
          <p className={sub}>Connect your accounts once. Write a post once and send it to all of them.</p></div>
        {view !== 'new' && <Btn primary className="!h-10 !px-4" onClick={() => { setDraft(blank()); go('new'); }}><Plus size={16} /> New post</Btn>}
      </div>
      <div role="tablist" aria-label="Social" className="mt-4 flex gap-1 overflow-x-auto border-b border-slate-200 dark:border-slate-700">
        {tabs.map(([k, t, Icon, , n]) => (
          <button key={k} type="button" role="tab" aria-selected={view === k} onClick={() => go(k)}
            className={cx('h-11 px-3 inline-flex items-center gap-1.5 whitespace-nowrap text-[14px] font-bold border-b-2 -mb-px cursor-pointer', view === k ? 'border-ok-600 text-slate-900 dark:text-white' : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white')}>
            <Icon size={16} /> {t}{n > 0 && <span className="ml-1 min-w-5 h-5 px-1.5 rounded-full bg-red-600 text-white text-[12px] font-black inline-flex items-center justify-center">{n}</span>}
          </button>
        ))}
      </div>

      <div className="mt-4" role="tabpanel">
        {view === 'new' && <Composer boot={boot} start={draft} onDone={done} onCancel={draft.id ? () => { setDraft(blank()); go('history'); } : null} />}
        {view === 'calendar' && <Calendar boot={boot} onNew={(at) => { setDraft(blank(at)); go('new'); }} onEdit={edit} />}
        {view === 'history' && (
          <section className={cx(card, 'p-4 sm:p-5')}><h2 className={h2}>History</h2><p className={sub}>{boot.can.approve ? 'Every post: drafts, scheduled, sent and failed.' : 'Your own posts.'}</p>
            <div className="mt-2"><PostList boot={boot} filter={{}} onEdit={edit} empty={<Empty icon={History} title="No posts yet" text="Posts you write show here with where they went and whether they arrived."><Btn primary onClick={() => go('new')}><Plus size={15} /> New post</Btn></Empty>} /></div></section>
        )}
        {view === 'approval' && (
          <section className={cx(card, 'p-4 sm:p-5')}><h2 className={h2}>Waiting for approval</h2><p className={sub}>Approve a post to send it (or keep its scheduled time), or send it back with a note.</p>
            <div className="mt-2"><PostList boot={boot} filter={{ status: 'waiting' }} approval onEdit={edit} onCount={setWaiting} empty={<Empty icon={CheckCheck} title="Nothing is waiting" text="Posts written by people who need approval show here." />} /></div></section>
        )}
        {view === 'inbox' && <InboxTab boot={boot} onCount={setInbox} />}
        {view === 'reports' && <Reports boot={boot} />}
        {view === 'media' && <section className={cx(card, 'p-4 sm:p-5')}><h2 className={cx(h2, 'mb-3')}>Media library</h2><MediaLibrary canRemove={mgmt} /></section>}
        {view === 'auto' && <AutoPosts boot={boot} onSaved={(settings) => { setBoot((b) => ({ ...b, settings })); load(); }} onWritten={() => { setCounts((c) => ({ ...c, waiting: c.waiting + 1 })); go('approval'); }} />}
        {view === 'accounts' && <Accounts boot={boot} onAccounts={(accounts) => setBoot((b) => ({ ...b, accounts }))} onLists={(lists) => setBoot((b) => ({ ...b, lists }))} onTeam={(team) => setBoot((b) => ({ ...b, team }))} />}
      </div>
      {!boot.ai && view === 'new' && <p className={cx(sub, '!text-[13px] mt-3 flex items-center gap-1.5')}><Wand2 size={14} /> The AI caption writer switches on when an Admin saves an AI key in Applications → Apply Assistant settings.</p>}
    </div>
  );
}
