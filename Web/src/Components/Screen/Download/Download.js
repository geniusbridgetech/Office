import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Download as DownloadIcon, Monitor, Smartphone, Sun, Moon, Loader2, CheckCircle2 } from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';

/**
 * Download the apps. The installers live next to the website in /downloads, listed in /downloads/apps.json
 * (written by `node scripts/make-downloads.cjs` when the build is packed). Only the installers that are
 * really there get a download button.
 */
const fmtSize = (n) => (n > 1048576 ? `${Math.round(n / 1048576)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

// What each installer is, and how to get past the first-run warning (the apps are not store-signed)
const KINDS = {
  'mac-arm64': { group: 'desktop', title: 'Mac (Apple chip)', sub: 'M1, M2, M3, M4 Macs', steps: ['Open the downloaded file and drag GBT Office into Applications.', 'The first time, right-click GBT Office and choose Open, then Open again. (Mac asks because the app is not from the App Store.)'] },
  'mac-x64': { group: 'desktop', title: 'Mac (Intel)', sub: 'Macs from before 2020', steps: ['Open the downloaded file and drag GBT Office into Applications.', 'The first time, right-click GBT Office and choose Open, then Open again.'] },
  'win-x64': { group: 'desktop', title: 'Windows', sub: 'Windows 10 and 11', steps: ['Open the downloaded file. It installs and starts by itself.', 'If Windows shows “Windows protected your PC”, click More info, then Run anyway.'] },
  android: { group: 'mobile', title: 'Android', sub: 'Phones and tablets', steps: ['Open the downloaded file on your phone.', 'If asked, allow your browser to install apps, then press Install.'] },
};
const myPlatform = () => {
  const ua = navigator.userAgent || '';
  if (/Android/i.test(ua)) return 'android';
  if (/iPhone|iPad|iPod/i.test(ua)) return 'ios';
  if (/Windows/i.test(ua)) return 'win-x64';
  if (/Macintosh/i.test(ua)) return 'mac';
  return '';
};

export default function Download() {
  const navigate = useNavigate();
  const { themeName, toggleTheme } = useTheme();
  const [apps, setApps] = useState(null);   // null = loading, { files: [] } when loaded
  const [open, setOpen] = useState('');
  const mine = useMemo(myPlatform, []);

  useEffect(() => {
    document.title = 'Download GBT Office';
    fetch(`./downloads/apps.json?t=${Date.now()}`).then((r) => (r.ok ? r.json() : { files: [] })).then((d) => setApps(d && Array.isArray(d.files) ? d : { files: [] })).catch(() => setApps({ files: [] }));
  }, []);

  const files = (apps?.files || []).filter((f) => KINDS[f.platform]);
  const group = (g) => files.filter((f) => KINDS[f.platform].group === g);
  const isMine = (p) => p === mine || (mine === 'mac' && p.startsWith('mac'));

  const card = (f) => {
    const k = KINDS[f.platform];
    return (
      <li key={f.platform} className={`rounded-xl border p-4 bg-white dark:bg-[#1e1c26] ${isMine(f.platform) ? 'border-brand-800 dark:border-brand-300 ring-1 ring-brand-800/20' : 'border-slate-200 dark:border-slate-700'}`}>
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex-1 min-w-[160px]">
            <h3 className="text-[17px] font-black text-slate-900 dark:text-white flex items-center gap-2">{k.title}{isMine(f.platform) && <span className="text-[12px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200 inline-flex items-center gap-1"><CheckCircle2 size={12} /> Your device</span>}</h3>
            <p className="text-[13px] text-slate-500">{k.sub} · {fmtSize(f.size)}</p>
          </div>
          <a href={`./downloads/${encodeURIComponent(f.file)}`} download onClick={() => setOpen(f.platform)}
            className="h-10 px-4 rounded-lg bg-brand-800 hover:bg-[#4a2f9c] text-white text-[15px] font-bold inline-flex items-center gap-2">
            <DownloadIcon size={17} /> Download
          </a>
        </div>
        {(open === f.platform || isMine(f.platform)) && (
          <ol className="mt-3 list-decimal pl-5 space-y-1 text-[14px] text-slate-700 dark:text-slate-300">{k.steps.map((s) => <li key={s}>{s}</li>)}</ol>
        )}
      </li>
    );
  };

  return (
    <div className="min-h-full bg-[#f8f8f8] dark:bg-[#16151c] text-slate-900 dark:text-slate-100">
      <header className="flex items-center gap-3 px-4 sm:px-8 h-16 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1e1c26]">
        <button type="button" onClick={() => navigate(-1)} className="h-9 px-3 rounded-lg inline-flex items-center gap-1.5 text-[14px] font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"><ArrowLeft size={17} /> Back</button>
        <img src="./logo.png" alt="" className="w-8 h-8 rounded-lg" />
        <span className="text-[17px] font-black flex-1">GBT Office</span>
        <button type="button" onClick={toggleTheme} aria-label={themeName === 'light' ? 'Switch to dark mode' : 'Switch to light mode'} className="w-9 h-9 rounded-lg flex items-center justify-center hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer">{themeName === 'light' ? <Moon size={17} /> : <Sun size={17} />}</button>
      </header>

      <main className="max-w-3xl mx-auto px-4 sm:px-6 py-8">
        <h1 className="text-[30px] leading-tight font-black">Download GBT Office</h1>
        <p className="mt-1 text-[16px] text-slate-600 dark:text-slate-400">Install the app on your computer or phone. You sign in with the same account as on the website.{apps?.version ? ` Version ${apps.version}.` : ''}</p>

        {!apps && <p className="mt-6 text-sm text-slate-500 flex items-center gap-2"><Loader2 size={14} className="animate-spin" /> Loading…</p>}

        {apps && (
          <>
            <section className="mt-7" aria-labelledby="dl-desktop">
              <h2 id="dl-desktop" className="text-[15px] font-black flex items-center gap-2 mb-2"><Monitor size={17} /> Computer</h2>
              <p className="text-[14px] text-slate-600 dark:text-slate-400 mb-3">The desktop app has everything on the website, plus the built-in work browser. It updates itself.</p>
              {group('desktop').length ? <ul className="space-y-3">{group('desktop').map(card)}</ul>
                : <p className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1e1c26] p-4 text-[15px] text-slate-600 dark:text-slate-300">The desktop app is not available to download here yet. Ask your Admin.</p>}
            </section>

            <section className="mt-8" aria-labelledby="dl-mobile">
              <h2 id="dl-mobile" className="text-[15px] font-black flex items-center gap-2 mb-2"><Smartphone size={17} /> Phone</h2>
              <ul className="space-y-3">
                {group('mobile').map(card)}
                <li className={`rounded-xl border p-4 bg-white dark:bg-[#1e1c26] ${mine === 'ios' ? 'border-brand-800 dark:border-brand-300' : 'border-slate-200 dark:border-slate-700'}`}>
                  <h3 className="text-[17px] font-black text-slate-900 dark:text-white">iPhone and iPad</h3>
                  <p className="mt-1 text-[14px] text-slate-700 dark:text-slate-300">There is no download for iPhone yet. Open this website in Safari, tap the Share button, then “Add to Home Screen”. GBT Office then opens like an app.</p>
                </li>
                {!group('mobile').length && <li className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1e1c26] p-4 text-[15px] text-slate-600 dark:text-slate-300">The Android app is not available to download here yet. Ask your Admin.</li>}
              </ul>
            </section>
          </>
        )}
      </main>
    </div>
  );
}
