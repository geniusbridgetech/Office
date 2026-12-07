import React, { useRef, useState } from 'react';
import {
  FileText, Users, Briefcase, Cpu, Cloud, Shield, Server, Brain, Database, Target, Lightbulb, ShieldCheck, TrendingUp, Globe, Clock, GraduationCap,
  Star, Heart, Rocket, Zap, Award, Phone, Mail, MapPin, Code, Smartphone, BarChart3, Handshake, Building2, Sparkles, CheckCircle2, Search, Settings,
  Lock, Headphones, BookOpen, Calendar, DollarSign, Truck, Leaf, Camera, Wrench, MessageCircle, ThumbsUp, Layers, Compass, Home, ShoppingBag,
  Stethoscope, Scale, Palette, Plane, Utensils, Hammer,
  ChevronDown, ChevronUp, Copy, Trash2, Plus, Upload, X, Loader2, ImageIcon,
} from 'lucide-react';
import { apiBase, cx, uploadFile } from '../Office/officeCommon';
import { useToast } from '../../context/ToastContext';

/**
 * Website designer: the form controls. The server sends the list of fields of every section and setting
 * (Api/Route/Website/siteSchema.js) and these controls draw one input per field, so the editor always
 * matches what the website can show.
 */
export const ICONS = {
  FileText, Users, Briefcase, Cpu, Cloud, Shield, Server, Brain, Database, Target, Lightbulb, ShieldCheck, TrendingUp, Globe, Clock, GraduationCap,
  Star, Heart, Rocket, Zap, Award, Phone, Mail, MapPin, Code, Smartphone, BarChart3, Handshake, Building2, Sparkles, CheckCircle2, Search, Settings,
  Lock, Headphones, BookOpen, Calendar, DollarSign, Truck, Leaf, Camera, Wrench, MessageCircle, ThumbsUp, Layers, Compass, Home, ShoppingBag,
  Stethoscope, Scale, Palette, Plane, Utensils, Hammer,
};
export const SiteIcon = ({ name, ...p }) => { const C = ICONS[name] || Star; return <C aria-hidden="true" {...p} />; };

export const input = 'w-full h-9 px-2.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c] text-[14px] text-slate-900 dark:text-white placeholder:text-slate-400 outline-none focus:border-[#2563c9] focus:ring-2 focus:ring-[#2563c9]/20';
const labelCls = 'block text-[13px] font-bold text-slate-700 dark:text-slate-200 mb-1';
const hintCls = 'mt-1 text-[12px] leading-snug text-slate-500 dark:text-slate-400';
const mini = 'w-7 h-7 rounded-md inline-flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-white/10 cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed';

const clone = (v) => JSON.parse(JSON.stringify(v));
/** A new, empty value for a list of fields. */
export const blank = (fields) => Object.fromEntries(fields.map((f) => [f.k, f.t === 'group' ? blank(f.fields) : f.t === 'list' ? [] : clone(f.d ?? '')]));

/** Where a picture address points, for showing it inside GBT Office. */
export const pictureUrl = (url, siteUrl) => (!url ? '' : /^https?:/.test(url) ? url : url.startsWith('/public/') ? `${apiBase()}${url}` : `${siteUrl}${url}`);

const LINK_LABELS = {
  none: 'Nowhere', section: 'A section of the page', page: 'Another page', url: 'A web address', email: 'Send an email', phone: 'Call a number',
  consult: 'Open the consultation form', apply: 'Open the job application form', review: 'Open the "write a review" form',
};

function Switch({ checked, onChange, label }) {
  return (
    <label className="flex items-center gap-2.5 cursor-pointer select-none py-0.5">
      <button type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)}
        className={cx('relative w-9 h-5 rounded-full shrink-0 transition-colors cursor-pointer', checked ? 'bg-ok-600' : 'bg-slate-300 dark:bg-slate-600')}>
        <span className={cx('absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform', checked ? 'translate-x-4' : '')} />
      </button>
      <span className="text-[14px] font-semibold text-slate-800 dark:text-slate-100">{label}</span>
    </label>
  );
}

function ColorField({ value, onChange }) {
  const six = /^#[0-9a-f]{6}/i.test(value || '') ? value.slice(0, 7) : '#000000';
  return (
    <div className="flex items-center gap-2">
      <input type="color" value={six} onChange={(e) => onChange(e.target.value.toUpperCase())} aria-label="Pick a colour"
        className="w-9 h-9 p-0.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c] cursor-pointer shrink-0" />
      <input value={value || ''} onChange={(e) => onChange(e.target.value.trim())} placeholder="Automatic" maxLength={9} spellCheck={false}
        className={cx(input, 'font-mono uppercase', value && !/^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(value) ? '!border-red-500' : '')} />
      {value ? <button type="button" className={mini} onClick={() => onChange('')} title="Clear" aria-label="Clear colour"><X size={15} /></button> : null}
    </div>
  );
}

function ImageField({ value, onChange, ctx }) {
  const toast = useToast();
  const file = useRef(null);
  const [busy, setBusy] = useState(false);
  const [typing, setTyping] = useState(false);
  const pick = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    if (!/\.(png|jpe?g|webp|gif)$/i.test(f.name)) { toast.error('Choose a PNG, JPG, WebP or GIF picture'); return; }
    setBusy(true);
    try { const up = await uploadFile(f); onChange(up.url); } catch (err) { toast.error(err.message || 'Upload failed'); }
    setBusy(false);
  };
  const shown = pictureUrl(value, ctx.siteUrl);
  return (
    <div>
      <div className="flex items-center gap-2.5">
        <div className="w-16 h-16 rounded-lg border border-slate-300 dark:border-slate-600 bg-[conic-gradient(#e5e7eb_25%,#fff_0_50%,#e5e7eb_0_75%,#fff_0)] bg-[length:14px_14px] flex items-center justify-center overflow-hidden shrink-0">
          {shown ? <img src={shown} alt="" className="max-w-full max-h-full object-contain" /> : <ImageIcon size={20} className="text-slate-400" />}
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button type="button" onClick={() => file.current?.click()} disabled={busy}
            className="h-8 px-2.5 rounded-lg border border-slate-300 dark:border-slate-600 text-[13px] font-bold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-white/5 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50">
            {busy ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />} {value ? 'Change' : 'Upload'}
          </button>
          {value ? <button type="button" onClick={() => onChange('')} className="h-8 px-2.5 rounded-lg text-[13px] font-bold text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20 cursor-pointer">Remove</button> : null}
          <button type="button" onClick={() => setTyping(!typing)} className="h-8 px-1.5 text-[12px] font-semibold text-[#2563c9] dark:text-[#0891b2] hover:underline cursor-pointer">or use a web address</button>
        </div>
        <input ref={file} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden" onChange={pick} />
      </div>
      {typing && <input value={value || ''} onChange={(e) => onChange(e.target.value.trim())} placeholder="https://…" className={cx(input, 'mt-2')} spellCheck={false} />}
    </div>
  );
}

function IconField({ value, onChange, ctx }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open}
        className="h-9 px-2.5 rounded-lg border border-slate-300 dark:border-slate-600 text-[14px] font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-2 cursor-pointer hover:bg-slate-50 dark:hover:bg-white/5">
        <SiteIcon name={value} size={17} /> Change icon <ChevronDown size={14} className={open ? 'rotate-180' : ''} />
      </button>
      {open && (
        <div className="mt-2 grid grid-cols-9 gap-1 p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-white/5">
          {ctx.schema.icons.map((n) => (
            <button key={n} type="button" title={n} aria-label={n} aria-pressed={value === n} onClick={() => { onChange(n); setOpen(false); }}
              className={cx('h-8 rounded-md inline-flex items-center justify-center cursor-pointer', value === n ? 'bg-ok-600 text-white' : 'text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-white/10')}>
              <SiteIcon name={n} size={17} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function LinkField({ value, onChange, ctx }) {
  const v = value || { kind: 'none', value: '', newTab: false };
  const set = (patch) => onChange({ ...v, ...patch });
  return (
    <div className="space-y-1.5">
      <select value={v.kind} onChange={(e) => set({ kind: e.target.value, value: '' })} className={input}>
        {ctx.schema.linkKinds.map((k) => <option key={k} value={k}>{LINK_LABELS[k] || k}</option>)}
      </select>
      {v.kind === 'section' && (
        <select value={v.value} onChange={(e) => set({ value: e.target.value })} className={input}>
          <option value="">Choose a section…</option>
          {!ctx.anchors.some((a) => a.anchor === v.value) && v.value ? <option value={v.value}>{v.value} (not on the site now)</option> : null}
          {ctx.anchors.map((a) => <option key={a.anchor} value={a.anchor}>{a.label}</option>)}
        </select>
      )}
      {v.kind === 'page' && (
        <select value={v.value} onChange={(e) => set({ value: e.target.value })} className={input}>
          {ctx.pages.map((p) => <option key={p.id} value={p.slug}>{p.title}</option>)}
        </select>
      )}
      {v.kind === 'url' && <>
        <input value={v.value} onChange={(e) => set({ value: e.target.value })} placeholder="https://example.com" className={input} spellCheck={false} />
        <Switch checked={!!v.newTab} onChange={(on) => set({ newTab: on })} label="Open in a new tab" />
      </>}
      {v.kind === 'email' && <input value={v.value} onChange={(e) => set({ value: e.target.value })} placeholder="name@company.com" className={input} spellCheck={false} />}
      {v.kind === 'phone' && <input value={v.value} onChange={(e) => set({ value: e.target.value })} placeholder="+1 307 000 0000" className={input} />}
      {(v.kind === 'consult' || v.kind === 'apply') && <input value={v.value} onChange={(e) => set({ value: e.target.value })} placeholder="Topic shown on the form (optional)" className={input} />}
    </div>
  );
}

/** A list of things (cards, questions, buttons…): add, remove, copy and move them; one is open at a time. */
function ListField({ f, value, onChange, ctx }) {
  const list = Array.isArray(value) ? value : [];
  const [open, setOpen] = useState(-1);
  const move = (i, by) => { const next = [...list]; const [it] = next.splice(i, 1); next.splice(i + by, 0, it); onChange(next); setOpen(open === i ? i + by : open === i + by ? i : open); };
  const titleOf = (it, i) => { const t = it[f.title]; return (typeof t === 'string' && t) || `${f.noun[0].toUpperCase()}${f.noun.slice(1)} ${i + 1}`; };
  return (
    <div className="space-y-1.5">
      {list.map((it, i) => (
        <div key={i} className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-white/[0.03]">
          <div className="flex items-center gap-0.5 pl-1 pr-1 h-9">
            <button type="button" onClick={() => setOpen(open === i ? -1 : i)} aria-expanded={open === i}
              className="flex-1 min-w-0 h-full flex items-center gap-1.5 px-1.5 text-left text-[14px] font-semibold text-slate-800 dark:text-slate-100 cursor-pointer">
              <ChevronDown size={15} className={cx('shrink-0 transition-transform', open === i ? '' : '-rotate-90')} />
              <span className="truncate">{titleOf(it, i).replace(/\*/g, '')}</span>
            </button>
            <button type="button" className={mini} disabled={i === 0} onClick={() => move(i, -1)} title="Move up" aria-label="Move up"><ChevronUp size={15} /></button>
            <button type="button" className={mini} disabled={i === list.length - 1} onClick={() => move(i, 1)} title="Move down" aria-label="Move down"><ChevronDown size={15} /></button>
            <button type="button" className={mini} disabled={list.length >= f.max} onClick={() => { const next = [...list]; next.splice(i + 1, 0, clone(it)); onChange(next); setOpen(i + 1); }} title="Make a copy" aria-label="Make a copy"><Copy size={14} /></button>
            <button type="button" className={cx(mini, 'hover:!bg-red-100 hover:text-red-700 dark:hover:!bg-red-900/30')} onClick={() => { onChange(list.filter((_, j) => j !== i)); setOpen(-1); }} title="Remove" aria-label="Remove"><Trash2 size={14} /></button>
          </div>
          {open === i && (
            <div className="px-3 pb-3 pt-1 border-t border-slate-200 dark:border-slate-700">
              <Fields fields={f.of} value={it} onChange={(next) => onChange(list.map((x, j) => (j === i ? next : x)))} ctx={ctx} />
            </div>
          )}
        </div>
      ))}
      {list.length < f.max && (
        <button type="button" onClick={() => { onChange([...list, blank(f.of)]); setOpen(list.length); }}
          className="w-full h-9 rounded-lg border border-dashed border-slate-300 dark:border-slate-600 text-[13px] font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5 inline-flex items-center justify-center gap-1.5 cursor-pointer">
          <Plus size={15} /> Add {f.noun}
        </button>
      )}
    </div>
  );
}

function Field({ f, value, onChange, ctx }) {
  switch (f.t) {
    case 'text': return <input value={value ?? ''} maxLength={f.max} onChange={(e) => onChange(e.target.value)} className={input} />;
    case 'long': return <textarea value={value ?? ''} maxLength={f.max} rows={Math.min(8, Math.max(3, Math.ceil(String(value || '').length / 46)))} onChange={(e) => onChange(e.target.value)} className={cx(input, '!h-auto py-2 leading-snug resize-y')} />;
    // One per line; an empty line is kept while typing and dropped when the site is saved
    case 'lines': return <textarea value={(Array.isArray(value) ? value : []).join('\n')} rows={Math.min(10, Math.max(3, (value || []).length + 1))} onChange={(e) => onChange(e.target.value.split('\n'))} className={cx(input, '!h-auto py-2 leading-snug resize-y')} />;
    case 'color': return <ColorField value={value} onChange={onChange} />;
    case 'image': return <ImageField value={value} onChange={onChange} ctx={ctx} />;
    case 'bool': return <Switch checked={!!value} onChange={onChange} label={f.label} />;
    case 'enum': return <select value={value ?? f.d} onChange={(e) => onChange(e.target.value)} className={input}>{f.options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>;
    case 'font': return <select value={value ?? f.d} onChange={(e) => onChange(e.target.value)} className={input}>{ctx.schema.fonts.map((n) => <option key={n} value={n}>{n}</option>)}</select>;
    case 'int': return (
      <div className="flex items-center gap-2.5">
        <input type="range" min={f.min} max={f.max} value={Number(value ?? f.d)} onChange={(e) => onChange(Number(e.target.value))} className="flex-1 accent-[#2563c9] cursor-pointer" />
        <input type="number" min={f.min} max={f.max} value={Number(value ?? f.d)} onChange={(e) => onChange(Math.min(f.max, Math.max(f.min, Math.round(Number(e.target.value) || 0))))} className={cx(input, '!w-20')} />
      </div>
    );
    case 'icon': return <IconField value={value} onChange={onChange} ctx={ctx} />;
    case 'link': return <LinkField value={value} onChange={onChange} ctx={ctx} />;
    case 'list': return <ListField f={f} value={value} onChange={onChange} ctx={ctx} />;
    case 'group': return (
      <div className="rounded-lg border border-slate-200 dark:border-slate-700 p-3">
        <Fields fields={f.fields} value={value || {}} onChange={onChange} ctx={ctx} />
      </div>
    );
    default: return null;
  }
}

/** One input for every field in the list. `value` is the object holding them; `onChange` gets the whole new object. */
export function Fields({ fields, value, onChange, ctx }) {
  return (
    <div className="space-y-3.5">
      {fields.map((f) => {
        // "when": only shown while another field of the same group has a given value
        if (f.when && String(value?.[f.when[0]]) !== String(f.when[1])) return null;
        return (
          <div key={f.k}>
            {f.t !== 'bool' && <span className={labelCls}>{f.label}{f.t === 'list' && Array.isArray(value?.[f.k]) ? ` (${value[f.k].length})` : ''}</span>}
            <Field f={f} value={value?.[f.k]} onChange={(v) => onChange({ ...value, [f.k]: v })} ctx={ctx} />
            {(f.hint || (f.t === 'list' && f.hint)) && <p className={hintCls}>{f.hint}</p>}
          </div>
        );
      })}
    </div>
  );
}
