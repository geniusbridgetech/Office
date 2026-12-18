import React, { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Sun, Moon, FileText, ShieldCheck } from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';

/**
 * Terms of use and Privacy policy.
 * These texts describe how GBT Office works today. Have them reviewed by your lawyer before relying on them,
 * and set the contact address below.
 */
const COMPANY = 'GeniusBridgeTech';
const PRODUCT = 'GBT Office';
const CONTACT_EMAIL = 'support@geniusbridgetech.com';
const UPDATED = '12 November 2026';

const TERMS = [
  ['agree', 'Agreeing to these terms', [
    `${PRODUCT} is a workplace app made by ${COMPANY}. By signing in or creating a workspace you agree to these terms. If you use ${PRODUCT} for a company, you confirm you may accept these terms on its behalf.`,
  ]],
  ['workspaces', 'Workspaces and accounts', [
    'A business workspace belongs to the company that created it. The person who creates it is its first Admin. Admins decide who can join, what role each person has, and can turn accounts off or remove them.',
    'A personal space is for one person only. It includes documents, spreadsheets and mail, and no team features.',
    'Keep your password private and tell your Admin (or us, for a personal space) straight away if you think someone else has used your account. You are responsible for what happens under your account.',
    'When you sign in with Google or Apple, those services confirm who you are. Their own terms also apply to that sign-in.',
  ]],
  ['content', 'Your content', [
    'Messages, files, mail, documents, spreadsheets, candidate records and everything else you add stay yours (or your company’s). You give us permission to store, process and show that content only so we can run the service for you.',
    'If you add information about other people (for example candidates, resumes, background checks or contact details), you are responsible for having the right to collect and use it, and for telling those people as the law requires.',
  ]],
  ['use', 'Acceptable use', [
    'Do not use GBT Office to break the law, to send spam or unwanted bulk mail, to harass anyone, or to share content you have no right to share.',
    'Do not try to get into another workspace or account, test or break our security without written permission, upload malware, or overload the service.',
    'When you use GBT Office to apply for jobs or contact employers, follow the rules of the job sites and services you use.',
  ]],
  ['service', 'The service', [
    'We work to keep GBT Office available and your data safe, but we can’t promise it will always be available or free of errors. We may change, add or remove features. When a change matters to you, we will try to tell you beforehand.',
    'Keep your own copies of anything important. You can download documents and spreadsheets as Word, Excel, PDF or CSV files.',
    'Any fees for GBT Office are agreed separately in writing.',
  ]],
  ['ending', 'Suspending or closing accounts', [
    'You can stop using GBT Office at any time. An Admin can close accounts in their workspace.',
    'We may suspend or close an account or workspace that breaks these terms, puts others at risk, or where the law requires it. Where we reasonably can, we will tell you first and give you a chance to save your content.',
  ]],
  ['liability', 'Responsibility', [
    'GBT Office is provided “as is”. As far as the law allows, we are not liable for indirect or consequential losses, lost profits or lost data, and our total liability is limited to the amount you paid us for the service in the 12 months before the claim.',
    'Nothing in these terms limits rights you have under the law that cannot be limited.',
  ]],
  ['changes', 'Changes to these terms', [
    'We may update these terms. If a change is important, we will tell you in the app or by email before it takes effect. Continuing to use GBT Office after that means you accept the new terms.',
  ]],
  ['contact', 'Contact', [`Questions about these terms: ${CONTACT_EMAIL}.`]],
];

const PRIVACY = [
  ['summary', 'In short', [
    `${PRODUCT} stores what you and your colleagues put into it so you can work together. Each company’s workspace is kept in its own separate database. We don’t sell your information and we don’t use it for advertising.`,
  ]],
  ['collect', 'What we collect', [
    'Account details: your name, username, email address, phone number, role, department and profile picture.',
    'Sign-in details: if you use Google or Apple, the account id and email address they give us. Passwords are stored only as secure one-way hashes.',
    'Content in your workspace: chat messages and reactions, files you upload, mail, documents, spreadsheets, meetings, attendance records, and candidate records such as resumes, background checks, submissions and payments.',
    'Calls and meetings: who joined and for how long. Calls are connected directly between devices where possible; we do not record calls.',
    'Device and usage: IP address, browser and device type, sign-in times, and a log of actions in the app (for security and troubleshooting).',
    'Location: when you allow it, your device location at sign-in and for attendance punches. If you don’t allow it, the sign-in page may estimate a rough location from your IP address using an outside lookup service.',
  ]],
  ['use', 'How we use it', [
    'To run GBT Office: sign you in, show your workspace, deliver messages and mail, and keep your files.',
    'To keep it secure: spot unusual sign-ins, limit repeated password attempts, and investigate problems.',
    'To send you what you ask for, such as password-reset codes.',
    'We don’t use your content to train AI models and we don’t sell or rent your information.',
  ]],
  ['who', 'Who can see it', [
    'People in your workspace see what is shared with them: channels and chats they are in, files and documents shared with them, and mail sent to them.',
    'Admins of a business workspace can manage its users and see its activity and logs. Your company decides how its workspace is used.',
    'A personal space is visible only to you.',
    'Another company’s workspace can never see your workspace’s data, and the other way round.',
  ]],
  ['share', 'Services we use', [
    'Hosting and storage for the app and its database.',
    'Google and Apple, when you choose to sign in with them.',
    'An email provider, when your workspace sends or receives mail with outside addresses.',
    'A WhatsApp / SMS provider to send password-reset codes to the phone number on your account.',
    'An AI provider (Anthropic), only if an Admin turns on AI help in the Apply assistant; the questions and the candidate details needed to answer them are sent.',
    'An IP location lookup service on the sign-in page, as described above.',
    'We may also share information if the law requires it, or to protect people from harm.',
  ]],
  ['device', 'Stored on your device', [
    'GBT Office keeps your sign-in session and preferences (such as dark mode) in your browser. The sign-in page remembers the names and workspaces of accounts used on that device, never passwords, so you can sign in again quickly. You can remove them from the sign-in page.',
  ]],
  ['keep', 'How long we keep it', [
    'We keep your information while your account or workspace is active. Items you delete go to the trash first and are removed when you, or the item’s owner, delete them forever. If a workspace is closed, we delete its data on request, except where the law requires us to keep it.',
  ]],
  ['security', 'Security', [
    'We use encrypted connections, hashed passwords, access checks on every request, and a separate database for each workspace. No system is completely secure. Please use a strong password and tell us about anything suspicious.',
  ]],
  ['rights', 'Your choices and rights', [
    'You can see and update your profile at any time. You can ask for a copy of your information, or ask us to correct or delete it. For a business workspace, ask your Admin first, because your company controls that data. You may also have further rights under the law where you live.',
  ]],
  ['children', 'Children', ['GBT Office is a work tool and is not meant for anyone under 18.']],
  ['changes', 'Changes to this policy', ['If we change this policy in an important way, we will tell you in the app or by email first.']],
  ['contact', 'Contact', [`Questions or requests about your information: ${CONTACT_EMAIL}.`]],
];

function LegalPage({ kind }) {
  const navigate = useNavigate();
  const { themeName, toggleTheme } = useTheme();
  const isDark = themeName === 'dark';
  const terms = kind === 'terms';
  const sections = terms ? TERMS : PRIVACY;
  const title = terms ? 'Terms of use' : 'Privacy policy';
  const Icon = terms ? FileText : ShieldCheck;
  useEffect(() => { document.title = `${title} · ${PRODUCT}`; window.scrollTo(0, 0); }, [title]);
  const signedIn = localStorage.getItem('IsLoggedIn') === '1';

  return (
    <div className="h-screen overflow-y-auto bg-[#f7f4f8] dark:bg-[#121015] text-slate-900 dark:text-white font-sans">
      <header className="sticky top-0 z-10 bg-[#f7f4f8]/90 dark:bg-[#121015]/90 backdrop-blur border-b border-black/5 dark:border-white/10">
        <div className="max-w-5xl mx-auto flex items-center gap-3 px-4 sm:px-8 h-16">
          <button type="button" onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/'))}
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-[14px] font-bold text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-white/10 cursor-pointer">
            <ArrowLeft size={16} /> {signedIn ? 'Back' : 'Back to sign in'}
          </button>
          <span className="flex-1" />
          <img src="logo.png" alt="" className="w-8 h-8 rounded-lg bg-white p-1 shadow-sm object-contain" />
          <span className="hidden sm:inline text-[16px] font-black">{PRODUCT}</span>
          <button type="button" onClick={toggleTheme} aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            className="ml-2 w-9 h-9 flex items-center justify-center rounded-full text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-white/10 cursor-pointer">
            {isDark ? <Sun size={18} /> : <Moon size={18} />}
          </button>
        </div>
      </header>

      <div className="max-w-5xl mx-auto px-4 sm:px-8 py-10 grid grid-cols-1 lg:grid-cols-[220px_1fr] gap-10">
        <nav className="hidden lg:block" aria-label="On this page">
          <div className="sticky top-24">
            <p className="text-[12px] font-bold uppercase tracking-wider text-slate-400 mb-2">On this page</p>
            <ul className="space-y-1 text-[14px]">
              {sections.map(([id, h]) => <li key={id}><a href={`#${id}`} onClick={(e) => { e.preventDefault(); document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }} className="block py-1 text-slate-600 dark:text-slate-400 hover:text-brand-700 dark:hover:text-brand-200">{h}</a></li>)}
            </ul>
            <div className="mt-6 pt-4 border-t border-black/5 dark:border-white/10 text-[14px]">
              <button type="button" onClick={() => navigate(terms ? '/Privacy' : '/Terms')} className="font-bold text-brand-700 dark:text-brand-200 hover:underline cursor-pointer">{terms ? 'Privacy policy' : 'Terms of use'} →</button>
            </div>
          </div>
        </nav>

        <article className="min-w-0 rounded-3xl bg-white dark:bg-[#1c1a20] border border-black/5 dark:border-white/10 shadow-sm p-6 sm:p-10">
          <span className="w-12 h-12 rounded-2xl bg-brand-50 dark:bg-brand-950/60 text-brand-700 dark:text-brand-200 flex items-center justify-center"><Icon size={22} /></span>
          <h1 className="mt-4 text-[34px] sm:text-[40px] leading-tight font-black tracking-tight">{title}</h1>
          <p className="mt-1 text-[14px] text-slate-500">Last updated {UPDATED} · {COMPANY}</p>
          {sections.map(([id, h, paras]) => (
            <section key={id} id={id} className="scroll-mt-24 mt-9">
              <h2 className="text-[20px] font-black">{h}</h2>
              {paras.length > 1 && !['agree'].includes(id) && ['collect', 'share', 'use', 'who'].includes(id) ? (
                <ul className="mt-3 space-y-2 list-disc pl-5 text-[16px] leading-relaxed text-slate-700 dark:text-slate-300 marker:text-brand-500">
                  {paras.map((p) => <li key={p}>{p}</li>)}
                </ul>
              ) : paras.map((p) => <p key={p} className="mt-3 text-[16px] leading-relaxed text-slate-700 dark:text-slate-300">{p}</p>)}
            </section>
          ))}
          <p className="mt-12 pt-6 border-t border-black/5 dark:border-white/10 text-[14px] text-slate-500">
            See also the <button type="button" onClick={() => navigate(terms ? '/Privacy' : '/Terms')} className="font-bold text-brand-700 dark:text-brand-200 hover:underline cursor-pointer">{terms ? 'Privacy policy' : 'Terms of use'}</button>.
          </p>
        </article>
      </div>
    </div>
  );
}

export const Terms = () => <LegalPage kind="terms" />;
export const Privacy = () => <LegalPage kind="privacy" />;
