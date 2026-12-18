import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  X, Clock, Bell, Compass, House, Paintbrush, MessageSquareText, Globe, Accessibility, CheckCheck, Sun, Moon, Monitor, Check,
  Headphones, KeyRound, EyeOff, SlidersHorizontal, ShieldAlert, ShieldCheck,
} from 'lucide-react';
import SecurityReview from '../../Screen/Security/Security';
import { SUSPICIOUS_TEXT } from '../../Utils/securityGuard';
import { getCurrentUserType } from '../../Utils/roles';
import {
  usePrefs, setPrefs, festivalNow, FRAME_THEMES, THEME_GROUPS, CUSTOM_DEFAULT, customTheme, brandScale, whiteContrast, isHex, FONTS, deviceTimeZone, outsideWorkingHours, isPaused, untilText, resumeNotifications, clockText,
} from '../../Utils/Prefs/prefs';
import { festivalUntil } from '../../Utils/festivals';
import { isChatSoundOn, setChatSoundOn, RING_CHOICES, playSound } from '../../Sound/SoundManager';
import { useTheme } from '../../context/ThemeContext';
import { AudioVideo, Accounts, Privacy, Advanced, VipPeople } from './PreferencesMore';
import { api } from '../../Screen/Office/officeCommon';
import { companyTimeZone, applyCompanyZone, onCompanyZoneChange } from '../../Utils/companyTime';

/** Modal frame: Esc closes, Tab stays inside, focus goes back to where it was. */
export function ModalShell({ label, onClose, children, className = '', initialFocus }) {
  const ref = useRef(null);
  useEffect(() => {
    const before = document.activeElement;
    const el = ref.current;
    const first = initialFocus?.current || el?.querySelector('[data-autofocus]') || el?.querySelector('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
    first?.focus();
    return () => { try { (before && document.contains(before) ? before : document.getElementById('rail-profile'))?.focus?.(); } catch { /* gone */ } };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const onKey = (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); onClose(); return; }
    if (e.key !== 'Tab') return;
    const items = [...ref.current.querySelectorAll('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea, [tabindex]:not([tabindex="-1"])')]
      .filter((x) => x.offsetParent !== null);
    if (!items.length) return;
    const i = items.indexOf(document.activeElement);
    if (e.shiftKey && (i <= 0)) { e.preventDefault(); items[items.length - 1].focus(); }
    else if (!e.shiftKey && i === items.length - 1) { e.preventDefault(); items[0].focus(); }
  };
  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center p-3 sm:p-6" onKeyDown={onKey}>
      <div className="absolute inset-0 bg-black/50" onClick={onClose} aria-hidden="true" />
      <div ref={ref} role="dialog" aria-modal="true" aria-label={label}
        className={`relative w-full bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-xl shadow-2xl border border-slate-200 dark:border-slate-700 ${className}`}>
        {children}
      </div>
    </div>
  );
}

export const SECTIONS = [
  { id: 'availability', label: 'Working hours', icon: Clock },
  { id: 'notifications', label: 'Alerts', icon: Bell },
  { id: 'navigation', label: 'Left bar', icon: Compass },
  { id: 'home', label: 'Sidebar', icon: House },
  { id: 'appearance', label: 'Appearance', icon: Paintbrush },
  { id: 'messages', label: 'Messages', icon: MessageSquareText },
  { id: 'region', label: 'Time and region', icon: Globe },
  { id: 'accessibility', label: 'Accessibility', icon: Accessibility },
  { id: 'read', label: 'Opening chats', icon: CheckCheck },
  { id: 'av', label: 'Calls and devices', icon: Headphones },
  { id: 'accounts', label: 'Sign-in accounts', icon: KeyRound },
  { id: 'privacy', label: 'Privacy', icon: EyeOff },
  { id: 'security', label: 'Suspicious activity', icon: ShieldAlert },
  { id: 'advanced', label: 'Advanced', icon: SlidersHorizontal },
];

export const H = ({ children }) => <h3 className="text-[15px] font-black mb-1.5">{children}</h3>;
export const P = ({ children }) => <p className="text-sm text-slate-600 dark:text-slate-400 mb-3">{children}</p>;
export const Block = ({ children }) => <section className="py-5 border-b border-slate-200 dark:border-slate-700 last:border-b-0 first:pt-0">{children}</section>;

export function Box({ checked, onChange, label, hint, disabled }) {
  return (
    <label className={`flex items-start gap-2.5 py-1 ${disabled ? 'opacity-60' : 'cursor-pointer'}`}>
      <input type="checkbox" className="mt-1 w-4 h-4 accent-brand-600 shrink-0" checked={!!checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span className="text-[15px]">{label}{hint && <span className="block text-[13px] text-slate-500">{hint}</span>}</span>
    </label>
  );
}
export function Radio({ name, value, current, onChange, label, hint }) {
  return (
    <label className="flex items-start gap-2.5 py-1 cursor-pointer">
      <input type="radio" name={name} className="mt-1 w-4 h-4 accent-brand-600 shrink-0" checked={current === value} onChange={() => onChange(value)} />
      <span className="text-[15px]">{label}{hint && <span className="block text-[13px] text-slate-500">{hint}</span>}</span>
    </label>
  );
}
export const selectCls = 'h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-[15px] focus:outline-none focus:ring-2 focus:ring-brand-500';

const TIMES = Array.from({ length: 48 }, (_, i) => `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`);
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const timeLabel = (t) => { const [h, m] = t.split(':').map(Number); return clockText(h, m); };

function Availability({ p }) {
  const h = p.hours;
  const setH = (patch) => setPrefs({ hours: { ...h, ...patch } });
  const preset = h.days.length === 7 ? 'every' : h.days.length === 5 && [1, 2, 3, 4, 5].every((d) => h.days.includes(d)) ? 'weekdays' : 'custom';
  const off = DAY_NAMES.filter((_, i) => !h.days.includes(i));
  const outside = outsideWorkingHours(p);
  return (
    <>
      <Block>
        <H>Working hours</H>
        <P>Pick the hours you work. Outside them the app stays quiet: no pop-ups, sounds or phone pushes.</P>
        <Box checked={h.on} onChange={(on) => setH({ on })} label="Keep alerts to my working hours" />
        <fieldset disabled={!h.on} className={`mt-3 ${h.on ? '' : 'opacity-50'}`}>
          <legend className="text-[15px] font-bold mb-2">My hours</legend>
          <div className="flex flex-wrap items-center gap-2">
            <select aria-label="Days" className={selectCls} value={preset}
              onChange={(e) => setH({ days: e.target.value === 'every' ? [0, 1, 2, 3, 4, 5, 6] : e.target.value === 'weekdays' ? [1, 2, 3, 4, 5] : h.days })}>
              <option value="every">Every day</option>
              <option value="weekdays">Weekdays</option>
              <option value="custom">Custom</option>
            </select>
            <select aria-label="From" className={selectCls} value={h.from} onChange={(e) => setH({ from: e.target.value })}>
              {TIMES.map((t) => <option key={t} value={t}>{timeLabel(t)}</option>)}
            </select>
            <span className="text-sm">to</span>
            <select aria-label="To" className={selectCls} value={h.to} onChange={(e) => setH({ to: e.target.value })}>
              {TIMES.map((t) => <option key={t} value={t}>{timeLabel(t)}</option>)}
            </select>
          </div>
          {preset === 'custom' && (
            <div className="flex flex-wrap gap-1.5 mt-3" role="group" aria-label="Working days">
              {DAY_NAMES.map((d, i) => {
                const on = h.days.includes(i);
                return (
                  <button key={d} type="button" aria-pressed={on} onClick={() => setH({ days: on ? h.days.filter((x) => x !== i) : [...h.days, i].sort() })}
                    className={`h-9 px-3 rounded-full border text-sm font-bold cursor-pointer ${on ? 'bg-brand-600 border-brand-600 text-white' : 'border-slate-300 dark:border-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800'}`}>{d}</button>
                );
              })}
            </div>
          )}
          <p className="text-[13px] text-slate-500 mt-2">
            {off.length ? `No alerts on ${off.length === 7 ? 'any day' : off.join(', ')}.` : 'Every day of the week.'}
            {h.on && ` Right now you are ${outside ? 'outside' : 'inside'} your working hours.`}
          </p>
        </fieldset>
      </Block>
      <Block>
        <H>Automatic statuses</H>
        <P>Let people know when you may be slow to answer. A status you set yourself always comes first.</P>
        <Box checked={p.autoStatusCall} onChange={(autoStatusCall) => setPrefs({ autoStatusCall })} label="📞 In a call" hint="While you are in a call or meeting" />
        <Box checked={p.autoStatusHours} onChange={(autoStatusHours) => setPrefs({ autoStatusHours })} label="🌙 Outside working hours" hint={h.on ? 'After the hours above' : 'Turn on working hours above to use this'} disabled={!h.on} />
      </Block>
    </>
  );
}

function Notifications({ p }) {
  const [chatSound, setChatSound] = useState(isChatSoundOn);
  useEffect(() => {
    const on = (e) => setChatSound(!!e.detail);
    window.addEventListener('gbt_chat_sound', on);
    return () => window.removeEventListener('gbt_chat_sound', on);
  }, []);
  const [perm, setPerm] = useState(() => (typeof Notification !== 'undefined' ? Notification.permission : 'granted'));
  const paused = isPaused(p);
  return (
    <>
      {paused && (
        <div className="mb-4 flex items-center gap-3 rounded-lg bg-amber-50 dark:bg-amber-900/25 border border-amber-200 dark:border-amber-800 px-3 py-2 text-sm">
          <Bell size={16} aria-hidden="true" className="shrink-0" />
          <span className="flex-1">Alerts are snoozed {untilText(p.pauseUntil)}.</span>
          <button type="button" onClick={resumeNotifications} className="font-bold text-brand-700 dark:text-brand-300 hover:underline cursor-pointer">Resume</button>
        </div>
      )}
      <Block>
        <H>Pop-ups</H>
        <P>A short alert on your computer or phone when something new arrives.</P>
        <Box checked={p.desktop} onChange={(desktop) => setPrefs({ desktop })} label="Show pop-up alerts" />
        {!window.electronAPI && perm === 'default' && (
          <button type="button" onClick={async () => { try { setPerm(await Notification.requestPermission()); } catch { /* blocked */ } }}
            className="mt-1 ml-6 text-sm font-bold text-brand-700 dark:text-brand-300 hover:underline cursor-pointer">Let this browser show alerts</button>
        )}
        {!window.electronAPI && perm === 'denied' && <p className="ml-6 text-[13px] text-slate-500">This browser blocks alerts from this site. Allow them in the browser’s site settings.</p>}
        <Box checked={p.mobilePush} onChange={(mobilePush) => setPrefs({ mobilePush })} label="Send alerts to my phone" hint="Pushes to the GBT Office phone app. Snoozes and working hours still apply." />
      </Block>
      <Block>
        <H>Alert me about</H>
        <select aria-label="Alert me about" className={`${selectCls} w-full max-w-sm`} value={p.notifyAbout} onChange={(e) => setPrefs({ notifyAbout: e.target.value })}>
          <option value="all">Every new message</option>
          <option value="mentions">Only messages for me (direct, @my name or my keywords)</option>
          <option value="none">Nothing</option>
        </select>
        <div className="mt-3">
          <Box checked={p.threadReplies} onChange={(threadReplies) => setPrefs({ threadReplies })} label="Replies" hint="Alert me about replies in a chat (when off, a reply alerts only if it is for me)" />
          <Box checked={p.vipBypass} onChange={(vipBypass) => setPrefs({ vipBypass })} label="Messages from my VIPs, even while alerts are snoozed or after hours" />
        </div>
      </Block>
      <Block>
        <H>My VIPs</H>
        <P>People whose messages matter most, such as your manager. Their messages always alert you{p.vipBypass ? ', even during a snooze' : ''}.</P>
        <VipPeople p={p} />
      </Block>
      <Block>
        <H>Show in Activity</H>
        <P>Mentions and replies to you always show.</P>
        <Box checked={p.activityReactions} onChange={(activityReactions) => setPrefs({ activityReactions })} label="Reactions to my messages" />
        <Box checked={p.activityCalls} onChange={(activityCalls) => setPrefs({ activityCalls })} label="Missed calls" />
      </Block>
      <Block>
        <H>My keywords</H>
        <P>Words that count as if someone wrote @your name.</P>
        <textarea aria-label="My keywords" rows={3} maxLength={500} value={p.keywords} onChange={(e) => setPrefs({ keywords: e.target.value })}
          className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-2 text-[15px] focus:outline-none focus:ring-2 focus:ring-brand-500" />
        <p className="text-[13px] text-slate-500 mt-1">Separate words with commas. Capital letters don’t matter.</p>
      </Block>
      <Block>
        <H>Text and sound</H>
        <Box checked={p.preview} onChange={(preview) => setPrefs({ preview })} label="Show the message text in alerts" hint="Off: alerts only say “New message”" />
        <Box checked={!chatSound} onChange={(mute) => { setChatSoundOn(!mute); setChatSound(!mute); }} label="Silence message sounds" hint="Same as the speaker button at the top of a chat" />
        <Box checked={p.muteCallSounds} onChange={(muteCallSounds) => setPrefs({ muteCallSounds })} label="Silence call sounds" hint="No ringing, dialling or hang-up sounds. Incoming calls still show on screen." />
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <label htmlFor="pref-ring" className="text-[15px] font-bold w-full">Incoming call sound</label>
          <select id="pref-ring" className={selectCls} value={p.ringSound} disabled={p.muteCallSounds} onChange={(e) => setPrefs({ ringSound: e.target.value })}>
            {RING_CHOICES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
          <button type="button" onClick={() => playSound(p.ringSound, { force: true })} disabled={p.muteCallSounds}
            className="h-10 px-3.5 rounded-lg border border-slate-300 dark:border-slate-600 text-sm font-bold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50">Play</button>
        </div>
      </Block>
    </>
  );
}

function Navigation({ p, railTabs }) {
  const choices = railTabs;
  return (
    <>
      <Block>
        <H>Tabs on the left bar</H>
        {choices.length ? (
          <>
            <P>Tick the tabs to keep. Home and Activity always stay.</P>
            {choices.map((c) => (
              <Box key={c.id} label={c.label} disabled={c.locked} checked={c.locked || !p.hiddenRail.includes(c.id)}
                onChange={(on) => setPrefs({ hiddenRail: on ? p.hiddenRail.filter((x) => x !== c.id) : [...p.hiddenRail, c.id] })} />
            ))}
          </>
        ) : <P>This app shows a fixed set of tabs.</P>}
      </Block>
      <Block>
        <H>Tab labels</H>
        <Radio name="railLook" value={false} current={!!p.railIconsOnly} onChange={() => setPrefs({ railIconsOnly: false })} label="Icon and name" />
        <Radio name="railLook" value current={!!p.railIconsOnly} onChange={() => setPrefs({ railIconsOnly: true })} label="Icon only" hint="The name shows when you point at the tab" />
      </Block>
    </>
  );
}

function HomePrefs({ p, sidebarChoices }) {
  return (
    <>
    <Block>
      <H>Sidebar sections</H>
      {sidebarChoices.length ? (
        <>
          <P>Untick a section to hide it. You can still reach its pages with search ({/Mac/.test(navigator.platform) ? '⌘' : 'Ctrl'}+K).</P>
          {sidebarChoices.map((t) => (
            <Box key={t} label={t} checked={!p.hiddenSidebar.includes(t)}
              onChange={(on) => setPrefs({ hiddenSidebar: on ? p.hiddenSidebar.filter((x) => x !== t) : [...p.hiddenSidebar, t] })} />
          ))}
        </>
      ) : <P>Your sidebar has no optional sections.</P>}
    </Block>
    <Block>
      <H>Unread count</H>
      <Box checked={p.homeDot} onChange={(homeDot) => setPrefs({ homeDot })} label="Show unread channel messages on the Home tab" hint="Direct messages and Activity keep their own counts" />
    </Block>
    <Block>
      <H>Direct messages in the sidebar</H>
      <Radio name="dmFilter" value="all" current={p.dmFilter || 'all'} onChange={(dmFilter) => setPrefs({ dmFilter })} label="Latest 15" />
      <Radio name="dmFilter" value="recent" current={p.dmFilter} onChange={(dmFilter) => setPrefs({ dmFilter })} label="Active only" hint="New messages in the last 30 days" />
      <Radio name="dmFilter" value="unread" current={p.dmFilter} onChange={(dmFilter) => setPrefs({ dmFilter })} label="Unread only" hint="The chat you have open stays listed too" />
    </Block>
    </>
  );
}

function ThemeCard({ t, on, onPick }) {
  const [a, b] = t.swatch;
  return (
    <button type="button" role="radio" aria-checked={on} onClick={onPick} title={t.hint || undefined}
      className={`min-h-[3.5rem] px-3 py-2 rounded-lg border flex items-center gap-3 text-sm font-bold text-left cursor-pointer ${on ? 'border-brand-600 ring-2 ring-brand-500/40' : 'border-slate-300 dark:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-800'}`}>
      <span className="w-9 h-9 rounded-full shrink-0 flex items-center justify-center text-white ring-1 ring-black/10"
        style={{ backgroundImage: `linear-gradient(135deg, ${a}, ${b})` }}>
        {on && <Check size={16} aria-hidden="true" />}
      </span>
      <span className="min-w-0">
        <span className="block leading-tight">{t.name}</span>
        {t.hint && <span className="block text-xs font-normal text-slate-500 dark:text-slate-400 leading-tight mt-0.5">{t.hint}</span>}
      </span>
    </button>
  );
}

function ColourField({ id, label, hint, value, onChange }) {
  const [text, setText] = useState(value);
  useEffect(() => { setText(value); }, [value]);
  const low = whiteContrast(value) < 3;
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-bold mb-1">{label}</label>
      <div className="flex items-center gap-2">
        <input id={id} type="color" value={value} onChange={(e) => onChange(e.target.value)}
          className="w-11 h-10 p-0.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 cursor-pointer" />
        <input aria-label={`${label} code`} value={text} maxLength={7} spellCheck={false}
          onChange={(e) => { const v = e.target.value.trim(); setText(v); const h = v.startsWith('#') ? v : `#${v}`; if (isHex(h)) onChange(h.toLowerCase()); }}
          onBlur={() => setText(value)}
          className="h-10 w-28 px-3 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-[15px] font-mono uppercase focus:outline-none focus:ring-2 focus:ring-brand-500" />
      </div>
      {hint && <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{hint}</p>}
      {low && <p className="text-xs text-amber-700 dark:text-amber-400 mt-1">White writing is hard to read on this colour. A darker one works better.</p>}
    </div>
  );
}

/** A small picture of the app in the custom colours. */
function ThemePreview({ theme, dark }) {
  const f = theme.frame;
  const s = brandScale(theme.brand);
  const rail = dark ? f.darkRail : f.rail;
  const side = dark ? f.darkSide : f.side;
  return (
    <div aria-hidden="true" className="rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 flex h-44 text-[11px] select-none">
      <div className="w-10 flex flex-col items-center gap-2 pt-3" style={{ background: rail }}>
        <span className="w-6 h-6 rounded-md bg-white/90" />
        <span className="w-6 h-6 rounded-md" style={{ background: f.active }} />
        <span className="w-6 h-6 rounded-md bg-white/20" />
      </div>
      <div className="w-36 p-2 space-y-1 text-white" style={{ background: side }}>
        <div className="font-black text-[12px] px-1 pb-1">GeniusBridgeTech</div>
        <div className="px-1.5 py-0.5 rounded text-white/80"># general</div>
        <div className="px-1.5 py-0.5 rounded font-bold" style={{ background: f.active }}># sales</div>
        <div className="px-1.5 py-0.5 rounded" style={{ background: f.hover }}># hiring</div>
        <div className="px-1.5 py-0.5 rounded text-white/80"># support</div>
      </div>
      <div className={`flex-1 p-3 space-y-2 ${dark ? 'bg-slate-900 text-slate-100' : 'bg-white text-slate-900'}`}>
        <div className="font-black text-[12px]"># sales</div>
        <div><span className="font-bold">Asha</span> Call notes are in the doc.</div>
        <div>See <span className="underline" style={{ color: dark ? s[300] : s[700] }}>the plan</span> for this week.</div>
        <div className="flex gap-2 pt-1">
          <span className="px-2.5 py-1 rounded-md text-white font-bold" style={{ background: s[600] }}>Send</span>
          <span className="px-2.5 py-1 rounded-md font-bold" style={{ background: dark ? s[900] : s[50], color: dark ? s[200] : s[700] }}>Draft</span>
        </div>
      </div>
    </div>
  );
}

function Appearance({ p }) {
  const { themeName, setThemeName } = useTheme();
  const mode = p.colorMode === 'system' ? 'system' : themeName;
  const [tab, setTab] = useState(p.frameTheme === 'custom' ? 'custom' : 'ready');
  const pick = (m, e) => {
    if (m === 'system') {
      setPrefs({ colorMode: 'system' }); // PrefsEffects then follows the computer
    } else {
      setPrefs({ colorMode: '' });
      setThemeName(m, e);
    }
  };
  const modes = [
    { id: 'light', label: 'Light', icon: Sun },
    { id: 'dark', label: 'Dark', icon: Moon },
    { id: 'system', label: 'System', icon: Monitor, hint: 'Follows your computer' },
  ];
  const custom = { ...CUSTOM_DEFAULT, ...(p.customTheme || {}) };
  const setCustom = (patch) => setPrefs((q) => ({ frameTheme: 'custom', customTheme: { ...CUSTOM_DEFAULT, ...(q.customTheme || {}), ...patch } }));
  const tabCls = (on) => `px-1 pb-2 -mb-px border-b-2 text-[15px] font-bold cursor-pointer ${on ? 'border-brand-600 text-slate-900 dark:text-white' : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'}`;
  return (
    <>
      <Block>
        <H>Font</H>
        <P>Used for all writing in the app.</P>
        <select aria-label="Font" className={`${selectCls} w-full max-w-sm`} value={p.font} onChange={(e) => setPrefs({ font: e.target.value })}>
          {FONTS.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
        </select>
        <p className="mt-2 text-[15px]" style={{ fontFamily: (FONTS.find((f) => f.id === p.font) || FONTS[0]).stack }}>The quick brown fox jumps over the lazy dog.</p>
      </Block>
      <Block>
        <H>Light or dark</H>
        <P>Pick light or dark, or let the app follow your computer. The moon button in the top bar changes this too.</P>
        <div className="grid grid-cols-3 gap-2 sm:gap-3" role="radiogroup" aria-label="Light or dark">
          {modes.map((m) => {
            const Icon = m.icon;
            const on = mode === m.id;
            return (
              <button key={m.id} type="button" role="radio" aria-checked={on} onClick={(e) => pick(m.id, e)}
                className={`h-16 rounded-lg border flex flex-col items-center justify-center text-[15px] font-bold cursor-pointer ${on ? 'border-brand-600 ring-2 ring-brand-500/40 bg-brand-50 dark:bg-brand-900/30' : 'border-slate-300 dark:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-800'}`}>
                <span className="flex items-center gap-2"><Icon size={17} aria-hidden="true" /> {m.label}</span>
                {m.hint && <span className="text-xs font-normal text-slate-500 dark:text-slate-400">{m.hint}</span>}
              </button>
            );
          })}
        </div>
      </Block>
      <Block>
        <H>Theme</H>
        <P>Colours for the left bar, the sidebar, buttons and links.</P>
        <div className="mb-3"><Box checked={p.festivalLook !== false && p.xmasLook !== false} onChange={(v) => setPrefs({ festivalLook: v, xmasLook: v })} label="Festival look"
          hint={(() => { const f = festivalNow({ ...p, festivalLook: true, xmasLook: true }); return (p.frameTheme && p.frameTheme !== 'house' && !FRAME_THEMES.some((t) => t.group === 'festival' && t.id === p.frameTheme)) ? 'You chose your own theme, so it stays during festivals. Pick “Workspace colours” to get festival colours again.' : f ? `${f.name} colours are on now, until ${festivalUntil(f)}. Turn this off, or pick any theme below, to see that instead.` : 'Diwali, Holi, Eid, Christmas and other festivals: their colours come on by themselves for the 15 days before each one, while you use the workspace colours.'; })()} /></div>
        <div className="flex gap-6 border-b border-slate-200 dark:border-slate-700 mb-4" role="tablist" aria-label="Theme">
          <button type="button" role="tab" aria-selected={tab === 'ready'} className={tabCls(tab === 'ready')} onClick={() => setTab('ready')}>Ready-made</button>
          <button type="button" role="tab" aria-selected={tab === 'custom'} className={tabCls(tab === 'custom')} onClick={() => setTab('custom')}>Make your own</button>
        </div>
        {tab === 'ready' ? (
          <div className="space-y-5" role="tabpanel">
            {THEME_GROUPS.map((g) => (
              <div key={g.id}>
                <h4 className="text-sm font-bold mb-0.5">{g.label}</h4>
                {g.hint && <p className="text-xs text-slate-500 dark:text-slate-400 mb-2">{g.hint}</p>}
                <div className={`grid grid-cols-2 sm:grid-cols-3 gap-2 ${g.hint ? '' : 'mt-2'}`} role="radiogroup" aria-label={g.label}>
                  {FRAME_THEMES.filter((t) => t.group === g.id).map((t) => (
                    <ThemeCard key={t.id} t={t} on={(p.frameTheme || 'house') === t.id} onPick={() => setPrefs({ frameTheme: t.id })} />
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="space-y-4" role="tabpanel">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <ColourField id="pref-custom-side" label="Sidebar colour" hint="The left bar and top bar are made a little darker" value={custom.side} onChange={(side) => setCustom({ side })} />
              <ColourField id="pref-custom-accent" label="Accent colour" hint="Buttons, links and the chosen item" value={custom.accent} onChange={(accent) => setCustom({ accent })} />
            </div>
            <ThemePreview theme={customTheme(custom)} dark={themeName === 'dark'} />
            <div className="flex flex-wrap items-center gap-2">
              {p.frameTheme !== 'custom' && (
                <button type="button" onClick={() => setPrefs({ frameTheme: 'custom' })}
                  className="h-9 px-4 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-sm font-bold cursor-pointer">Use these colours</button>
              )}
              <button type="button" onClick={() => setPrefs({ frameTheme: 'house', customTheme: { ...CUSTOM_DEFAULT } })}
                className="h-9 px-4 rounded-lg border border-slate-300 dark:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-bold cursor-pointer">Reset</button>
              <span className="text-xs text-slate-500 dark:text-slate-400">{p.frameTheme === 'custom' ? 'Your colours are on now.' : 'Reset goes back to GBT purple.'}</span>
            </div>
          </div>
        )}
      </Block>
    </>
  );
}

function Messages({ p }) {
  const now = new Date();
  return (
    <>
      <Block>
        <H>Message layout</H>
        <Radio name="density" value="clean" current={p.compact ? 'compact' : 'clean'} onChange={() => setPrefs({ compact: false })} label="Roomy" hint="A picture beside each person’s messages, with space between them" />
        <Radio name="density" value="compact" current={p.compact ? 'compact' : 'clean'} onChange={() => setPrefs({ compact: true })} label="Tight" hint="No pictures and less space, so more fits on screen" />
      </Block>
      <Block>
        <H>Clock</H>
        <Box checked={p.clock24} onChange={(clock24) => setPrefs({ clock24 })} label="Use 24-hour times" hint={`Example: ${clockText(now.getHours(), now.getMinutes())}`} />
      </Block>
      <Block>
        <H>More options</H>
        <Box checked={p.showTyping} onChange={(showTyping) => setPrefs({ showTyping })} label="Show who is typing a message" />
        <Box checked={p.emojiConvert} onChange={(emojiConvert) => setPrefs({ emojiConvert })} label="Turn typed smileys into emoji" hint=":) becomes 🙂 and <3 becomes ❤️ when you type a space after them" />
      </Block>
    </>
  );
}

function offsetOf(tz) {
  try {
    const s = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'shortOffset' }).formatToParts(new Date()).find((x) => x.type === 'timeZoneName')?.value || 'GMT';
    return s.replace('GMT', 'UTC').replace(/^UTC$/, 'UTC+0');
  } catch { return ''; }
}

/** Company time zone: the whole CRM runs on it. Everyone sees it; only an Admin changes it. */
function CompanyZone({ zones }) {
  const [tz, setTz] = useState(companyTimeZone());
  const [canManage, setCanManage] = useState(false);
  const [msg, setMsg] = useState('');
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    let alive = true;
    api('getCompanyTimeZone', {}).then((r) => {
      if (!alive || r?.error !== 'False') return;
      setCanManage(!!r.data?.can_manage);
      if (r.data?.time_zone) { setTz(r.data.time_zone); applyCompanyZone(r.data.time_zone); }
    });
    const off = onCompanyZoneChange(setTz);
    return () => { alive = false; off(); };
  }, []);
  const list = zones.some((z) => z.tz === tz) ? zones : [{ tz, label: `(${offsetOf(tz)}) ${tz.replace(/_/g, ' ')}` }, ...zones];
  const save = async (next) => {
    if (next === tz) return;
    setSaving(true); setMsg('');
    const r = await api('setCompanyTimeZone', { time_zone: next });
    setSaving(false);
    if (r?.error === 'False') { applyCompanyZone(next); setTz(next); setMsg('Saved. Everyone’s app now uses this time zone.'); }
    else setMsg(r?.message || 'Could not save the time zone.');
  };
  return (
    <Block>
      <H>Company time zone</H>
      <select aria-label="Company time zone" disabled={!canManage || saving} className={`${selectCls} w-full disabled:opacity-60`} value={tz} onChange={(e) => save(e.target.value)}>
        {list.map((z) => <option key={z.tz} value={z.tz}>{z.label}</option>)}
      </select>
      <p className="text-[13px] text-slate-500 mt-2">
        {canManage
          ? 'The whole CRM runs on this time zone: every time shown, “today”, attendance, reports and working hours. For US time pick one of the America zones, for example New York (Eastern).'
          : 'The whole CRM runs on this time zone. Only an Admin can change it.'}
      </p>
      {msg && <p role="status" className="text-[13px] font-bold text-brand-700 dark:text-brand-300 mt-1">{msg}</p>}
    </Block>
  );
}

function Region({ p }) {
  const zones = useMemo(() => {
    let list = [];
    try { list = Intl.supportedValuesOf('timeZone'); } catch { list = [deviceTimeZone(), 'UTC', 'Asia/Kolkata', 'America/New_York', 'Europe/London']; }
    return [...new Set([deviceTimeZone(), ...list])].map((tz) => ({ tz, label: `(${offsetOf(tz)}) ${tz.replace(/_/g, ' ')}` }));
  }, []);
  return (
    <>
    <CompanyZone zones={zones} />
    <Block>
      <H>Spelling</H>
      <Box checked={p.spellcheck} onChange={(spellcheck) => setPrefs({ spellcheck })} label="Check spelling as you type" hint="Red underline in text boxes; right-click a word for suggestions" />
    </Block>
    </>
  );
}

function AccessibilityPrefs({ p }) {
  const mod = /Mac/.test(navigator.platform) ? '⌘' : 'Ctrl';
  return (
    <>
    <Block>
      <H>Display</H>
      <Box checked={p.underlineLinks} onChange={(underlineLinks) => setPrefs({ underlineLinks })} label="Underline web links" />
      <Box checked={p.animations} onChange={(animations) => setPrefs({ animations })} label="Motion effects" hint="Fades, slides and other movement across the app" />
    </Block>
    <Block>
      <H>Up arrow in an empty message box</H>
      <Radio name="upArrow" value="edit" current={p.upArrow} onChange={(upArrow) => setPrefs({ upArrow })} label="Edit my last message" />
      <Radio name="upArrow" value="list" current={p.upArrow} onChange={(upArrow) => setPrefs({ upArrow })} label="Move to the messages" hint="The newest message gets the focus" />
      <Radio name="upArrow" value="none" current={p.upArrow} onChange={(upArrow) => setPrefs({ upArrow })} label="Nothing" />
      <p className="text-[13px] text-slate-500 mt-1">{mod}+↑ always edits your last message.</p>
    </Block>
    <Block>
      <H>Screen reader</H>
      <Box checked={p.readNewMessages} onChange={(readNewMessages) => setPrefs({ readNewMessages })} label="Read out new messages in the chat I have open" />
    </Block>
    </>
  );
}

function MarkRead({ p }) {
  return (
    <>
    <Block>
      <H>When I open a chat</H>
      <Radio name="startAt" value="left" current={p.startAt} onChange={(startAt) => setPrefs({ startAt })} label="Go to the first message I haven’t read" />
      <Radio name="startAt" value="newest" current={p.startAt} onChange={(startAt) => setPrefs({ startAt })} label="Go to the latest message" />
      <Radio name="startAt" value="newestUnread" current={p.startAt} onChange={(startAt) => setPrefs({ startAt })} label="Go to the latest message, but keep it unread"
        hint="The chat stays unread until you reply or press Esc in it" />
    </Block>
    <Block>
      <H>Marking everything read</H>
      <Box checked={p.confirmMarkAll} onChange={(confirmMarkAll) => setPrefs({ confirmMarkAll })} label="Ask me first" />
      <button type="button" onClick={() => window.dispatchEvent(new CustomEvent('gbt_mark_all_read'))}
        className="mt-2 h-10 px-4 rounded-lg border border-slate-300 dark:border-slate-600 text-sm font-bold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">Mark all chats read now</button>
    </Block>
    <Block>
      <H>Keyboard shortcuts</H>
      <ul className="text-[15px] space-y-1.5">
        <li className="flex items-center gap-2">Mark the open chat read <kbd className={kbd}>Esc</kbd></li>
        <li className="flex items-center gap-2">Mark all chats read <kbd className={kbd}>Shift</kbd><kbd className={kbd}>Esc</kbd></li>
      </ul>
    </Block>
    </>
  );
}
const kbd = 'px-1.5 py-0.5 rounded border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800 text-[13px] font-bold';

/** Suspicious activity, for people who are not Admins: is my account under review? */
function MySecurity() {
  const [st, setSt] = useState(null);
  useEffect(() => {
    let alive = true;
    api('getMySecurityStatus', {}).then((r) => { if (alive) setSt(r?.error === 'False' ? !!r.data?.suspicious : false); }).catch(() => alive && setSt(false));
    return () => { alive = false; };
  }, []);
  return (
    <div>
      <H>Suspicious activity</H>
      <P>Opening the developer tools in the desktop app is not allowed: it signs that device out and an Admin reviews your account.</P>
      {st == null ? <P>Checking…</P> : st ? (
        <div role="alert" className="mt-3 rounded-lg border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 px-4 py-3 flex gap-2 text-[14px] font-bold text-rose-700 dark:text-rose-300">
          <ShieldAlert size={18} className="shrink-0 mt-0.5" aria-hidden="true" /> {SUSPICIOUS_TEXT}
        </div>
      ) : (
        <div className="mt-3 rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-3 flex gap-2 text-[14px] font-bold text-slate-700 dark:text-slate-200">
          <ShieldCheck size={18} className="shrink-0 mt-0.5 text-ok-600" aria-hidden="true" /> No suspicious activity on your account.
        </div>
      )}
    </div>
  );
}

/** The Preferences window: sections on the left, the settings on the right. */
export default function Preferences({ section = 'availability', onClose, sidebarChoices = [], railTabs = [] }) {
  const p = usePrefs();
  const [sec, setSec] = useState(section);
  const tabRefs = useRef({});
  const body = {
    availability: <Availability p={p} />,
    notifications: <Notifications p={p} />,
    navigation: <Navigation p={p} railTabs={railTabs} />,
    home: <HomePrefs p={p} sidebarChoices={sidebarChoices} />,
    appearance: <Appearance p={p} />,
    messages: <Messages p={p} />,
    region: <Region p={p} />,
    accessibility: <AccessibilityPrefs p={p} />,
    read: <MarkRead p={p} />,
    av: <AudioVideo p={p} />,
    accounts: <Accounts />,
    privacy: <Privacy p={p} />,
    security: Number(getCurrentUserType()) === 1 ? <SecurityReview embedded /> : <MySecurity />,
    advanced: <Advanced p={p} />,
  }[sec];
  const onTabKey = (e) => {
    const i = SECTIONS.findIndex((s) => s.id === sec);
    let j = null;
    if (e.key === 'ArrowDown') j = (i + 1) % SECTIONS.length;
    else if (e.key === 'ArrowUp') j = (i - 1 + SECTIONS.length) % SECTIONS.length;
    else if (e.key === 'Home') j = 0;
    else if (e.key === 'End') j = SECTIONS.length - 1;
    if (j == null) return;
    e.preventDefault();
    setSec(SECTIONS[j].id);
    tabRefs.current[SECTIONS[j].id]?.focus();
  };
  const current = SECTIONS.find((s) => s.id === sec);
  return (
    <ModalShell label="Preferences" onClose={onClose} className="max-w-[900px] h-[min(760px,92vh)] flex flex-col overflow-hidden">
      <div className="flex items-center h-16 px-5 sm:px-7 border-b border-slate-200 dark:border-slate-700 shrink-0">
        <h2 className="flex-1 text-[22px] font-black">Preferences</h2>
        <button type="button" onClick={onClose} aria-label="Close preferences" className="w-9 h-9 rounded-lg flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
          <X size={20} aria-hidden="true" />
        </button>
      </div>
      {/* small screens: a menu of sections */}
      <div className="sm:hidden px-5 pt-3 shrink-0">
        <select aria-label="Section" className={`${selectCls} w-full`} value={sec} onChange={(e) => setSec(e.target.value)}>
          {SECTIONS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
        </select>
      </div>
      <div className="flex flex-1 min-h-0">
        <div role="tablist" aria-orientation="vertical" aria-label="Preference sections" onKeyDown={onTabKey}
          className="hidden sm:flex flex-col w-56 shrink-0 p-3 gap-0.5 overflow-y-auto">
          {SECTIONS.map((s) => {
            const Icon = s.icon;
            const on = s.id === sec;
            return (
              <button key={s.id} ref={(el) => { tabRefs.current[s.id] = el; }} type="button" role="tab" id={`pref-tab-${s.id}`} aria-selected={on} aria-controls="pref-panel"
                tabIndex={on ? 0 : -1} onClick={() => setSec(s.id)}
                className={`h-9 px-3 rounded-md flex items-center gap-2.5 text-[15px] text-left cursor-pointer ${on ? 'bg-brand-700 text-white font-bold' : 'hover:bg-slate-100 dark:hover:bg-slate-800'}`}>
                <Icon size={16} aria-hidden="true" className="shrink-0" /> {s.label}
              </button>
            );
          })}
        </div>
        <div id="pref-panel" role="tabpanel" aria-labelledby={`pref-tab-${sec}`} tabIndex={0}
          className="flex-1 min-w-0 overflow-y-auto px-5 sm:px-7 py-5 outline-none">
          <h2 className="sr-only">{current?.label}</h2>
          {body}
        </div>
      </div>
    </ModalShell>
  );
}
