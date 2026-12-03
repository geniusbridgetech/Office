import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { X, ArrowRight, ArrowLeft, CircleHelp, ChevronDown, PlayCircle, Sparkles } from 'lucide-react';
import { getCurrentUserType, getCurrentUserTeam, isManagementType } from '../roles';
import { isPersonal } from '../workspace';
import { appMode, appName, itemAllowed } from '../appMode';

/**
 * First-time help.
 *   Tour  — the first time someone signs in, a short walk over the real menu: each step lights up one button
 *           and says what it is for. It can be run again from Help.
 *   Help  — a panel of short "how do I…" answers for this person's role, opened with the ? button.
 *
 * Other parts of the app open them with:  window.dispatchEvent(new Event('gbt_open_help' | 'gbt_start_tour'))
 */
const SEEN_KEY = 'helpTourSeen';
const hasSeen = () => {
  try {
    const v = localStorage.getItem(SEEN_KEY);
    if (!v) return false;
    if (v === '1') return true;
    const arr = JSON.parse(v);
    return Array.isArray(arr) && arr.length > 0;
  } catch {
    return false;
  }
};
const markSeen = () => { try { localStorage.setItem(SEEN_KEY, '1'); } catch { /* ignore */ } };

const firstName = () => String(localStorage.getItem('name') || '').trim().split(/\s+/)[0] || '';
const role = () => {
  const t = getCurrentUserType();
  if (t === 5) return 'candidate';
  if (isPersonal()) return 'personal';
  return isManagementType(t) ? 'mgmt' : 'staff';
};

/** Steps: { target (data-tour name), path (page it is about, for one-app addresses), title, body } */
const stepsFor = (r) => {
  const hi = firstName() ? `Welcome, ${firstName()}!` : 'Welcome!';
  const start = { title: hi, body: `This is ${appName()}. Here is a one-minute look at where things are. You can stop any time and open it again from the ? button.` };
  const search = { target: 'search', title: 'Search', body: 'Find any page, person or chat. Click here or press Ctrl K (⌘K on a Mac).' };
  const profile = { target: 'profile', title: 'You', body: 'Your profile, photo, dark mode and Sign out are here.' };
  const help = { target: 'help', title: 'Help is always here', body: 'Click the ? any time for short how-to answers, or to see this tour again.' };
  const mail = { target: 'rail-mail', path: '/Mail', title: 'Mail', body: 'Your own email inbox. Write to colleagues by name, or to any outside address.' };

  if (r === 'candidate') {
    return [start,
      { target: 'rail-home', path: '/Home', title: 'My application', body: 'See which step your application is at, and upload the documents the team asks for.' },
      { target: 'rail-dms', path: '/GBTConnect', title: 'Chat', body: 'Message the people working on your application.' },
      mail, profile, help];
  }
  if (r === 'personal') {
    return [start, mail,
      { target: 'rail-docs', path: '/Docs', title: 'Docs', body: 'Write documents. Open and save Word files.' },
      { target: 'rail-sheets', path: '/Sheets', title: 'Sheets', body: 'Spreadsheets with formulas. Open and save Excel files.' },
      search, profile, help];
  }
  return [start,
    { target: 'rail-home', path: '/GBTConnect', title: 'Home', body: 'Your pages, channels and direct messages are in the list beside this button.' },
    { target: 'nav-Attendance', path: '/Attendance', title: 'Attendance: do this first every day', body: 'When you arrive, open Attendance and press “Start my day”. Press the break buttons when you leave your desk, and “End my day” when you go home.' },
    { target: 'rail-dms', path: '/GBTConnect', title: 'Direct messages', body: 'Chat one-to-one, send files, and start a voice or video call from any chat.' },
    { target: 'rail-activity', path: '/Activity', title: 'Activity', body: 'Mentions, replies and reactions meant for you. A red number means something is waiting.' },
    { target: 'rail-meet', path: '/Meet', title: 'Meet', body: 'Video meetings with screen sharing. Copy the invite link and send it to anyone — outside people join as guests, no account needed.' },
    mail,
    { target: 'nav-Docs', path: '/Docs', title: 'Docs and Sheets', body: 'Write documents and spreadsheets, share them with colleagues and edit together. They open and save Word and Excel files.' },
    ...(r === 'mgmt' ? [{ target: 'nav-Users', path: '/Users', title: 'Users', body: 'Add people, set their role and team, and create Candidate logins.' }] : []),
    search, profile, help];
};

/** Short how-to answers. `to` is the page the button opens. */
const topicsFor = (r) => {
  const all = [
    { roles: ['staff', 'mgmt'], to: '/Attendance', q: 'How do I mark my attendance?', a: ['Open Attendance.', 'Press “Start my day” when you arrive.', 'Press a break button when you leave your desk, and “I’m back at my desk” when you return.', 'Press “End my day” when you go home.', 'Forgot, or pressed the wrong button? Use “Add or fix an entry” and type the times.'] },
    { roles: ['staff', 'mgmt'], to: '/CandidateUpdates', q: 'How do I post the daily candidate update?', a: ['Open Candidate updates (it replaces the WhatsApp group message).', 'Add one line per candidate: the name, the type (Interview, Call, Screening…) and how many.', 'Add prospects as names with commas, and anything else as a note.', 'Press “Save update”. Your department, HR and Admin see it; other departments do not.', '“Copy as text” gives the same message as plain text if you still need to paste it somewhere.'] },
    { roles: ['staff', 'mgmt'], to: '/Browser', q: 'What is the Browser in the menu?', a: ['It is a web browser inside the GBT Office desktop app, so you don’t need Chrome for work.', 'Type a web address or a search in the bar at the top. Use + for more tabs.', 'The websites you open there and the time on each are recorded and visible to Admin and HR. What you type and what is on the page are not recorded.', 'Press “History” to see your own websites and time for the day.'] },
    { roles: ['staff'], to: '/Reports', q: 'How do I submit my daily work report?', a: ['When your work is done, open Work reports.', 'Fill in the numbers for your department and write what you did.', 'Press “Submit report”. HR and Admin can read it straight away.', 'Made a mistake? Open it again and press “Correct this report” (today and the two days before).'] },
    { roles: ['staff', 'mgmt'], to: '/Parents', q: 'How do I get my parent’s consent for a trip?', a: ['Open Parents. Each trip or event planned for you is listed with a private link.', 'Press “Copy link for my parent” and send it to your parent or guardian.', 'They open it on their phone, record a short video saying they give permission, and sign. No account is needed.', 'When both the video and the signature are in, you show as “Allowed to go”.'] },
    { roles: ['mgmt'], to: '/Parents', q: 'How do I ask parents for consent before a trip?', a: ['Open Parents and press “New plan”.', 'Type the trip or event, the dates and place, and pick the people.', 'Each person gets a private link to send to their parent.', 'Open the plan to see who is allowed to go, watch the video and view the signature.', 'Not happy with a video? Press “Reject and ask again” and write why.'] },
    { roles: ['mgmt'], to: '/Reports', q: 'Where do I see my team’s daily reports?', a: ['Open Work reports.', 'Pick the day and, if you like, one department.', 'You see who has not submitted, totals per department, and each person’s report.'] },
    { roles: ['mgmt'], to: '/Calendar', q: 'How do I add a holiday or leave?', a: ['Open Calendar (Admin and HR).', 'Press “Add holiday”, pick the day or days, type the name, and choose Everyone or the people.', 'For leave press “Add leave”, pick the days, the type and the person.', 'Click an entry on the calendar to change or remove it.'] },
    { roles: ['staff', 'mgmt'], to: '/Calendar', q: 'Where do I see my holidays and leave?', a: ['Open Calendar.', 'Each day shows Worked, Holiday, Leave or Absent, with totals for the month at the top.', 'Managers can pick another person in the “Show” list.'] },
    { roles: ['staff', 'mgmt'], to: '/Meet', q: 'How do I invite someone outside the company to a meeting?', a: ['Open Meet and press “New meeting”.', 'The invite link is copied for you. Paste it in an email or message.', 'The person opens the link, types their name and joins as a guest. They need no account.', 'Start the meeting first: guests wait until the host is in.'] },
    { roles: ['staff', 'mgmt', 'candidate'], to: '/GBTConnect', q: 'How do I send a message or a file?', a: ['Open Chat and pick a person or channel (or press + for a new message).', 'Type and press Enter. Shift+Enter starts a new line.', 'Use the paperclip to attach a file, and @ to mention someone.'] },
    { roles: ['staff', 'mgmt', 'candidate', 'personal'], to: '/Mail', q: 'How do I send an email?', a: ['Open Mail and press “Compose”.', 'Type a colleague’s name, or any outside email address.', 'Write your message and press Send. You can also schedule it for later.'] },
    { roles: ['staff', 'mgmt', 'candidate', 'personal'], to: '/Docs', q: 'How do I share a document or spreadsheet?', a: ['Open the file in Docs or Sheets.', 'Press “Share” and pick the people.', 'Choose whether they can edit or only view. People with the file open see changes live.'] },
    { roles: ['staff', 'mgmt', 'candidate', 'personal'], to: '/Docs', q: 'Can I open a Word or Excel file?', a: ['Yes. In Docs or Sheets press “Open a file from your computer”.', 'To save it back, use File → Download as Word / Excel.'] },
    { roles: ['staff', 'mgmt'], to: '/Sales', q: 'How do I add a candidate?', a: ['Open Sales and add a Sales entry (Sales team and managers).', 'Fill in the name, email and role.', 'The candidate then moves step by step: Sales → Compliance → Resume → Marketing → Placement.'] },
    { roles: ['mgmt', 'staff'], to: '/Users', q: 'How do I give a candidate their own login?', a: ['Open Users and press “Add user” (managers and the Sales team).', 'Choose the role “Candidate” and use the same email as in the Pipeline.', 'The candidate signs in and sees only their application, documents, chat and mail.'] },
    { roles: ['mgmt'], to: '/Users', q: 'How do I add a team member?', a: ['Open Users and press “Add user”.', 'Pick the role (HR, Manager or Staff) and the team.', 'Add their Google email if they will sign in with Google.'] },
    { roles: ['staff', 'mgmt'], to: '/Playbooks', q: 'What are Playbooks?', a: ['A routine written once as steps, for example a weekly LinkedIn post.', 'Press Start and the app walks you through it, opens each page and can draft the text.', 'You do the clicking on the outside site yourself.'] },
    { roles: ['candidate'], to: '/Home', q: 'How do I upload my documents?', a: ['Open “My application”.', 'Under Documents choose the type (resume, ID, visa…) and pick the file.', 'The team will mark it Approved, or ask you to send it again with a note.'] },
    { roles: ['staff', 'mgmt', 'candidate', 'personal'], to: '/Profile', q: 'How do I change my photo or password?', a: ['Click your picture at the bottom-left and choose Profile.', 'Change your photo, details or password there.'] },
  ];
  return all.filter((t) => t.roles.includes(r) && (t.to === '/Profile' || itemAllowed(t.to) || !appMode()))
    .filter((t) => !(r === 'staff' && t.to === '/Users' && getCurrentUserTeam() !== 'SALES'));
};

const findTarget = (name) => {
  if (!name) return null;
  const els = document.querySelectorAll(`[data-tour="${name}"]`);
  for (const el of els) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < window.innerHeight) return el;
  }
  return null;
};

/* ------------------------------------------------------------------ tour */
function Tour({ onClose }) {
  const steps = useMemo(() => stepsFor(role()).filter((s) => !s.path || itemAllowed(s.path) || !appMode()), []);
  const [i, setI] = useState(0);
  const [rect, setRect] = useState(null);
  const nextRef = useRef(null);
  const cardRef = useRef(null);
  const [pos, setPos] = useState(null);
  const step = steps[i];
  const last = i === steps.length - 1;

  const measure = useCallback(() => {
    const el = findTarget(step.target);
    if (!el) { setRect(null); return; }
    const r = el.getBoundingClientRect();
    setRect({ top: r.top - 6, left: r.left - 6, width: r.width + 12, height: r.height + 12 });
  }, [step]);
  useLayoutEffect(() => { measure(); }, [measure]);
  useEffect(() => {
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => { window.removeEventListener('resize', measure); window.removeEventListener('scroll', measure, true); };
  }, [measure]);

  // Put the card beside the lit button (right, else below, else above), kept inside the window
  useLayoutEffect(() => {
    const card = cardRef.current;
    if (!card || !rect) { setPos(null); return; }
    const cw = card.offsetWidth, ch = card.offsetHeight, vw = window.innerWidth, vh = window.innerHeight, gap = 14;
    let left, top;
    if (rect.left + rect.width + gap + cw <= vw - 8) { left = rect.left + rect.width + gap; top = rect.top + rect.height / 2 - ch / 2; }
    else if (rect.left - gap - cw >= 8) { left = rect.left - gap - cw; top = rect.top + rect.height / 2 - ch / 2; }
    else if (rect.top + rect.height + gap + ch <= vh - 8) { top = rect.top + rect.height + gap; left = rect.left + rect.width / 2 - cw / 2; }
    else { top = rect.top - gap - ch; left = rect.left + rect.width / 2 - cw / 2; }
    setPos({ left: Math.max(8, Math.min(left, vw - cw - 8)), top: Math.max(8, Math.min(top, vh - ch - 8)) });
  }, [rect, i]);

  const go = useCallback((d) => setI((n) => Math.max(0, Math.min(steps.length - 1, n + d))), [steps.length]);
  useEffect(() => { nextRef.current?.focus(); }, [i]);
  useEffect(() => {
    const k = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); onClose(); }
      else if (e.key === 'ArrowRight') { last ? onClose() : go(1); }
      else if (e.key === 'ArrowLeft') go(-1);
    };
    window.addEventListener('keydown', k, true);
    return () => window.removeEventListener('keydown', k, true);
  }, [go, last, onClose]);

  return (
    <div className="fixed inset-0 z-[3000]" role="dialog" aria-modal="true" aria-label={`Tour, step ${i + 1} of ${steps.length}: ${step.title}`}>
      {rect
        ? <div className="fixed rounded-xl pointer-events-none outline outline-2 outline-white" style={{ ...rect, boxShadow: '0 0 0 9999px rgba(15, 10, 25, 0.68)' }} aria-hidden="true" />
        : <div className="fixed inset-0 bg-[rgba(15,10,25,0.68)]" aria-hidden="true" />}
      {/* swallow clicks on the page while the tour is open */}
      <div className="fixed inset-0" onClick={(e) => e.stopPropagation()} aria-hidden="true" />
      <div ref={cardRef}
        className="fixed w-[min(360px,calc(100vw-24px))] rounded-2xl bg-white dark:bg-[#1e1c26] border border-slate-200 dark:border-slate-700 shadow-2xl p-5 text-slate-900 dark:text-slate-100"
        style={rect && pos ? pos : { left: '50%', top: '50%', transform: 'translate(-50%, -50%)' }}>
        <button type="button" onClick={onClose} aria-label="Close the tour" className="absolute top-3 right-3 w-8 h-8 rounded-md flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"><X size={18} /></button>
        {i === 0 && <span className="w-11 h-11 rounded-xl bg-[#3c267e] text-white flex items-center justify-center mb-3"><Sparkles size={22} /></span>}
        <h2 className="text-[19px] font-black leading-snug pr-8">{step.title}</h2>
        <p className="mt-1.5 text-[15px] leading-relaxed text-slate-700 dark:text-slate-300">{step.body}</p>
        <div className="mt-4 flex items-center gap-2">
          <span className="text-[13px] font-bold text-slate-500 tabular-nums" aria-hidden="true">{i + 1} of {steps.length}</span>
          <span className="flex-1" />
          {i === 0
            ? <button type="button" onClick={onClose} className="h-9 px-3 rounded-lg text-[14px] font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer">Skip</button>
            : <button type="button" onClick={() => go(-1)} className="h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-600 text-[14px] font-bold inline-flex items-center gap-1 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer"><ArrowLeft size={15} /> Back</button>}
          <button type="button" ref={nextRef} onClick={() => (last ? onClose() : go(1))}
            className="h-9 px-4 rounded-lg bg-[#3c267e] hover:bg-[#4a2f9c] text-white text-[14px] font-bold inline-flex items-center gap-1 cursor-pointer">
            {last ? 'Done' : i === 0 ? 'Show me' : 'Next'} {!last && <ArrowRight size={15} />}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ help panel */
function HelpPanel({ onClose, onTour }) {
  const nav = useNavigate();
  const topics = useMemo(() => topicsFor(role()), []);
  const [open, setOpen] = useState(0);
  useEffect(() => {
    const k = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[2500] bg-black/40 flex justify-end" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <aside role="dialog" aria-modal="true" aria-label="Help" className="w-full max-w-md h-full bg-white dark:bg-[#16151c] text-slate-900 dark:text-slate-100 shadow-2xl flex flex-col">
        <div className="flex items-center gap-2 px-5 h-14 border-b border-slate-200 dark:border-slate-700 shrink-0">
          <CircleHelp size={20} className="text-[#3c267e] dark:text-brand-300" />
          <h2 className="flex-1 text-[19px] font-black">Help</h2>
          <button type="button" onClick={onClose} aria-label="Close help" autoFocus className="w-9 h-9 rounded-md flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"><X size={18} /></button>
        </div>
        <div className="flex-1 overflow-y-auto p-5">
          <button type="button" onClick={onTour}
            className="w-full flex items-center gap-3 p-4 rounded-xl bg-[#3c267e] hover:bg-[#4a2f9c] text-white text-left cursor-pointer">
            <PlayCircle size={26} className="shrink-0" />
            <span>
              <span className="block text-[16px] font-black">Take the one-minute tour</span>
              <span className="block text-[13px] text-white/80">See where everything is, one button at a time.</span>
            </span>
          </button>
          <h3 className="mt-6 mb-2 text-[13px] font-black uppercase tracking-wide text-slate-500">How do I…</h3>
          <ul className="rounded-xl border border-slate-200 dark:border-slate-700 divide-y divide-slate-200 dark:divide-slate-700">
            {topics.map((t, n) => (
              <li key={t.q}>
                <button type="button" onClick={() => setOpen(open === n ? -1 : n)} aria-expanded={open === n}
                  className="w-full flex items-center gap-2 px-4 py-3 text-left text-[15px] font-bold hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer">
                  <span className="flex-1">{t.q}</span>
                  <ChevronDown size={16} className={`shrink-0 text-slate-400 transition-transform ${open === n ? 'rotate-180' : ''}`} />
                </button>
                {open === n && (
                  <div className="px-4 pb-4">
                    <ol className="list-decimal pl-5 space-y-1 text-[15px] text-slate-700 dark:text-slate-300">{t.a.map((line) => <li key={line}>{line}</li>)}</ol>
                    {(itemAllowed(t.to) || t.to === '/Profile') && (
                      <button type="button" onClick={() => { nav(t.to); onClose(); }}
                        className="mt-3 h-9 px-3.5 rounded-lg border border-slate-300 dark:border-slate-600 text-[14px] font-bold inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer">
                        Take me there <ArrowRight size={15} />
                      </button>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
          <p className="mt-5 text-[13px] text-slate-500">Still stuck? Ask your manager, or write to support@geniusbridgetech.com.</p>
        </div>
      </aside>
    </div>
  );
}

/** Mounted once in the workspace frame. */
export default function HelpCenter() {
  const { pathname } = useLocation();
  const [tour, setTour] = useState(false);
  const [panel, setPanel] = useState(false);

  // First sign-in on this device: start the tour once the menu has drawn (not on top of a meeting or an open file)
  useEffect(() => {
    if (hasSeen()) return undefined;
    if (/^\/(Meet\/|Docs\/|Sheets\/)/.test(pathname)) return undefined;
    const t = setTimeout(() => {
      if (!hasSeen()) {
        markSeen();
        setTour(true);
      }
    }, 900);
    return () => clearTimeout(t);
  }, [pathname]);

  useEffect(() => {
    const openHelp = () => setPanel(true);
    const startTour = () => { setPanel(false); setTour(true); };
    window.addEventListener('gbt_open_help', openHelp);
    window.addEventListener('gbt_start_tour', startTour);
    return () => { window.removeEventListener('gbt_open_help', openHelp); window.removeEventListener('gbt_start_tour', startTour); };
  }, []);

  const closeTour = useCallback(() => { markSeen(); setTour(false); }, []);
  return (
    <>
      {panel && <HelpPanel onClose={() => setPanel(false)} onTour={() => { setPanel(false); setTour(true); }} />}
      {tour && <Tour onClose={closeTour} />}
    </>
  );
}

export const openHelp = () => window.dispatchEvent(new Event('gbt_open_help'));
