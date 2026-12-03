import React, { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Loader2, CheckCircle2, MonitorSmartphone, ShieldAlert } from 'lucide-react';
import Backend from '../../Backend/Backend';

/**
 * Opened in the real browser by the GBT Office desktop app (…/#/DesktopSignIn?pair=<id>).
 * The person signs in with Google here; the desktop app then picks the result up and signs in.
 * The code shown must match the code in the app, so a link from someone else can't be used to sign them in.
 */
const GOOGLE_JS = 'https://accounts.google.com/gsi/client';
const loadScript = (src) => new Promise((res, rej) => {
  if (document.querySelector(`script[src="${src}"]`)) { res(); return; }
  const s = document.createElement('script');
  s.src = src; s.async = true; s.onload = () => res(); s.onerror = () => rej(new Error('load'));
  document.head.appendChild(s);
});

export default function DesktopSignIn() {
  const [params] = useSearchParams();
  const pair = params.get('pair') || '';
  const [state, setState] = useState({ step: 'loading' }); // loading | ready | done | error
  const [busy, setBusy] = useState(false);
  const btn = useRef(null);
  const api = useRef(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      const b = await new Backend().init();
      api.current = b;
      const [info, cfg] = await Promise.all([b.call('desktopAuthInfo', { pair_id: pair }), b.call('authConfig', {})]);
      if (!alive) return;
      if (info?.error !== 'False') { setState({ step: 'error', message: info?.message || 'This sign-in link has expired.' }); return; }
      if (info.data.done) { setState({ step: 'done' }); return; }
      if (!cfg?.data?.google_client_id) { setState({ step: 'error', message: 'Google sign-in isn’t set up on the server yet.' }); return; }
      setState({ step: 'ready', code: info.data.code, clientId: cfg.data.google_client_id });
    })();
    return () => { alive = false; };
  }, [pair]);

  useEffect(() => {
    if (state.step !== 'ready') return;
    loadScript(GOOGLE_JS).then(() => {
      if (!window.google?.accounts?.id || !btn.current) return;
      window.google.accounts.id.initialize({
        client_id: state.clientId, ux_mode: 'popup',
        callback: async (resp) => {
          setBusy(true);
          const r = await api.current.call('desktopAuthComplete', { pair_id: pair, provider: 'google', id_token: resp.credential });
          setBusy(false);
          if (r?.error === 'False') setState({ step: 'done', email: r.data.email });
          else setState({ step: 'error', message: r?.message || 'Could not finish the sign-in.' });
        },
      });
      btn.current.innerHTML = '';
      window.google.accounts.id.renderButton(btn.current, { theme: 'outline', size: 'large', text: 'continue_with', width: 320 });
    }).catch(() => setState({ step: 'error', message: 'Could not load Google sign-in. Check your internet connection.' }));
  }, [state.step, state.clientId, pair]);

  return (
    <div className="min-h-screen h-screen overflow-y-auto bg-[#f7f4f8] dark:bg-[#121015] text-slate-900 dark:text-white font-sans flex flex-col">
      <header className="flex items-center gap-2.5 px-5 sm:px-10 h-16 shrink-0">
        <img src="logo.png" alt="" className="w-9 h-9 rounded-xl bg-white p-1 shadow-sm object-contain" />
        <span className="text-[19px] font-black tracking-tight">GBT Office</span>
      </header>
      <main className="flex-1 flex items-center justify-center px-4 py-6">
        <div className="w-full max-w-[440px] rounded-[28px] bg-white dark:bg-[#1c1a20] border border-black/[0.06] dark:border-white/10 shadow-[0_24px_70px_-24px_rgba(60, 38, 126,0.35)] p-7 sm:p-9 text-center">
          {state.step === 'loading' && <p className="flex items-center justify-center gap-2 text-slate-500 py-8"><Loader2 size={18} className="animate-spin" /> One moment…</p>}

          {state.step === 'ready' && (
            <>
              <span className="mx-auto w-14 h-14 rounded-2xl bg-brand-50 dark:bg-brand-950/60 text-brand-700 dark:text-brand-200 flex items-center justify-center"><MonitorSmartphone size={26} /></span>
              <h1 className="mt-4 text-[26px] leading-tight font-black">Sign in to the GBT Office app</h1>
              <p className="mt-2 text-[15px] text-slate-600 dark:text-slate-400">Check that this code is the same as the one in your desktop app:</p>
              <p className="mt-3 text-[34px] font-black tracking-[0.15em] font-mono text-brand-700 dark:text-brand-200" aria-label={`Code ${state.code}`}>{state.code}</p>
              <div className="mt-5 flex justify-center min-h-[44px]" ref={btn} />
              {busy && <p className="mt-3 flex items-center justify-center gap-2 text-slate-500 text-[14px]"><Loader2 size={16} className="animate-spin" /> Finishing…</p>}
              <p className="mt-5 text-[12px] text-slate-500 flex items-start gap-1.5 text-left"><ShieldAlert size={14} className="shrink-0 mt-0.5" /> If you didn’t just click “Continue with Google” in the GBT Office app, or the code is different, close this page.</p>
            </>
          )}

          {state.step === 'done' && (
            <>
              <CheckCircle2 size={52} className="mx-auto text-ok-600" />
              <h1 className="mt-4 text-[26px] font-black">You’re signed in</h1>
              <p className="mt-2 text-[15px] text-slate-600 dark:text-slate-400">{state.email ? <>As <b>{state.email}</b>. </> : null}Go back to the GBT Office app. You can close this tab.</p>
            </>
          )}

          {state.step === 'error' && (
            <>
              <ShieldAlert size={48} className="mx-auto text-amber-500" />
              <h1 className="mt-4 text-[24px] font-black">This didn’t work</h1>
              <p className="mt-2 text-[15px] text-slate-600 dark:text-slate-400">{state.message} Go back to the GBT Office app and click “Continue with Google” again.</p>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
