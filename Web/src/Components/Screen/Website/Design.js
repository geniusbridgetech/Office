import React, { useCallback, useEffect, useState } from 'react';
import { Brush, ExternalLink, History, Loader2, RefreshCw, Rocket, RotateCcw, FileEdit, Power, Globe, Link2, Copy, Check } from 'lucide-react';
import { api, Btn, cx, Modal } from '../Office/officeCommon';
import { useToast } from '../../context/ToastContext';
import Studio from './Studio';
import { DesignPicker, applyLook } from './designs';
import { TemplateLibrary, CustomRequest } from './Library';
import OwnSite from './OwnSite';

/**
 * Website → Design (Admin only). Where the company's public website is designed and put live.
 *   - Draft: what you are working on. Saved on its own, never seen by visitors.
 *   - Live: the version visitors see. "Make live" turns the draft into a new live version.
 *   - Earlier versions are kept, so any of them can be made live again.
 * The editor itself is Studio.js (full screen).
 */
const card = 'rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1e1c26]';
const when = (d) => (d ? new Date(d).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '');

const bare = (url) => String(url || '').replace(/^https?:\/\//, '');

/**
 * Where visitors find this workspace's website: <name>.<website domain>. The Admin picks the name once and can change it.
 * The workspace at the main address (GBT's own) is shown there as well, whether or not it picks a name.
 */
function Address({ address, onSaved }) {
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(address.slug || address.suggestion || '');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const typed = name.trim().toLowerCase();
  const fits = /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/.test(typed) && !typed.includes('--');
  const save = async (slug) => {
    setBusy(true); setProblem('');
    const r = await api('siteBuilderAddress', { slug });
    setBusy(false);
    if (r?.error !== 'False') { setProblem(r?.message || 'Could not save the address. Try again.'); return; }
    toast.success(r.message);
    onSaved(r.data.address); setEditing(false); setName(r.data.address.slug || r.data.address.suggestion || '');
  };
  const form = (
    <form className="mt-3" onSubmit={(e) => { e.preventDefault(); if (fits && !busy) save(typed); }}>
      <label htmlFor="site-address-name" className="block text-[13px] font-bold text-slate-700 dark:text-slate-200 mb-1">Name in the address</label>
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center min-w-[240px] flex-1 max-w-[460px] h-10 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c] focus-within:border-brand-800 focus-within:ring-2 focus-within:ring-brand-800/25">
          <input id="site-address-name" value={name} maxLength={40} autoComplete="off" spellCheck={false} onChange={(e) => { setName(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '')); setProblem(''); }}
            aria-describedby="site-address-help" aria-invalid={!!problem} className="flex-1 min-w-0 h-full px-3 bg-transparent outline-none text-[15px] text-slate-900 dark:text-white" placeholder="yourcompany" />
          <span className="pr-3 text-[15px] text-slate-500 dark:text-slate-400 whitespace-nowrap">.{address.domain}</span>
        </div>
        <Btn primary type="submit" disabled={!fits || busy || typed === address.slug}>{busy ? <Loader2 size={15} className="animate-spin" /> : null} Save address</Btn>
        {editing && <Btn onClick={() => { setEditing(false); setName(address.slug); setProblem(''); }}>Cancel</Btn>}
      </div>
      <p id="site-address-help" className={cx('mt-1.5 text-[13px]', problem ? 'text-red-700 dark:text-red-400 font-bold' : 'text-slate-600 dark:text-slate-400')} role={problem ? 'alert' : undefined}>
        {problem || '3 to 40 small letters, numbers or dashes. Each name can be used by one workspace only.'}</p>
    </form>
  );
  return (
    <section className={cx(card, 'p-4 sm:p-5')}>
      <h2 className="text-[17px] font-black text-slate-900 dark:text-white flex items-center gap-2"><Globe size={18} /> Your website address</h2>
      {address.main && <p className="mt-1.5 text-[15px] text-slate-700 dark:text-slate-200">Your website is at <a className="font-bold text-[#2563c9] dark:text-[#38bdf8] hover:underline" href={address.main_url} target="_blank" rel="noopener noreferrer">{bare(address.main_url)}</a>, the main address.</p>}
      {address.slug && !editing ? (
        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-2">
          <p className="flex-1 min-w-[220px] text-[15px] text-slate-700 dark:text-slate-200">{address.main ? 'It also opens at ' : 'Visitors find your website at '}
            <a className="font-bold text-[#2563c9] dark:text-[#38bdf8] hover:underline" href={address.url} target="_blank" rel="noopener noreferrer">{bare(address.url)}</a>.</p>
          <Btn onClick={() => setEditing(true)}>Change the name</Btn>
          {address.main && <Btn disabled={busy} onClick={() => save('')}>Remove</Btn>}
        </div>
      ) : (
        <>
          {!address.main && !address.slug && <p className="mt-1.5 text-[15px] text-slate-700 dark:text-slate-200">Choose the name for your website's address. Visitors cannot see your website until you choose one and make a design live.</p>}
          {address.main && !address.slug && !editing
            ? <div className="mt-2"><Btn onClick={() => setEditing(true)}>Add a second address</Btn></div>
            : <>{editing && address.slug && <p className="mt-1.5 text-[14px] text-slate-600 dark:text-slate-400">After you change the name, the old address stops working.</p>}{form}</>}
        </>
      )}
    </section>
  );
}

const STEP = { waiting: 'Waiting for the two records', verified: 'Records found. Setting up the secure connection', live: 'Live' };

/**
 * The workspace's own domain (www.yourcompany.com) beside its address above. The Admin types the domain, adds two
 * records where the domain is managed, and presses Check now; the server looks the records up and the status moves
 * from waiting, to records found, to live.
 */
function OwnDomain({ own, onChange }) {
  const toast = useToast();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState('');
  const [problem, setProblem] = useState('');
  const [note, setNote] = useState('');
  const [askRemove, setAskRemove] = useState(false);
  const call = async (what, route, data) => {
    setBusy(what); setProblem(''); setNote('');
    const r = await api(route, data);
    setBusy('');
    if (r?.error !== 'False') { setProblem(r?.message || 'Could not do that. Try again.'); return null; }
    onChange(r.data.own_domain);
    return r;
  };
  const copy = async (text) => {
    try { await navigator.clipboard.writeText(text); toast.success('Copied'); } catch { toast.error('Could not copy. Select the text and copy it yourself.'); }
  };
  const head = <h2 className="text-[17px] font-black text-slate-900 dark:text-white flex items-center gap-2"><Link2 size={18} /> Use your own domain</h2>;

  if (!own?.domain) {
    const typed = name.trim().toLowerCase();
    return (
      <section className={cx(card, 'p-4 sm:p-5')}>
        {head}
        <p className="mt-1.5 text-[15px] text-slate-700 dark:text-slate-200">If your company has its own domain, your website can open there too. You need to be able to change the domain's DNS records (at the company where the domain was bought).</p>
        <form className="mt-3" onSubmit={async (e) => { e.preventDefault(); if (typed && !busy) { const r = await call('set', 'siteDomainSet', { domain: typed }); if (r) { setNote(r.message); setName(''); } } }}>
          <label htmlFor="site-own-domain" className="block text-[13px] font-bold text-slate-700 dark:text-slate-200 mb-1">Your domain</label>
          <div className="flex flex-wrap items-center gap-2">
            <input id="site-own-domain" value={name} maxLength={253} autoComplete="off" spellCheck={false} inputMode="url" placeholder="www.yourcompany.com"
              onChange={(e) => { setName(e.target.value); setProblem(''); }} aria-describedby="site-own-domain-help" aria-invalid={!!problem}
              className="min-w-[240px] flex-1 max-w-[460px] h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c] outline-none focus:border-brand-800 focus:ring-2 focus:ring-brand-800/25 text-[15px] text-slate-900 dark:text-white" />
            <Btn primary type="submit" disabled={!typed || !!busy}>{busy === 'set' ? <Loader2 size={15} className="animate-spin" /> : null} Continue</Btn>
          </div>
          <p id="site-own-domain-help" className={cx('mt-1.5 text-[13px]', problem ? 'text-red-700 dark:text-red-400 font-bold' : 'text-slate-600 dark:text-slate-400')} role={problem ? 'alert' : undefined}>
            {problem || 'Use the address with www (www.yourcompany.com). Most domain companies can forward yourcompany.com to it.'}</p>
        </form>
      </section>
    );
  }

  const live = own.status === 'live';
  return (
    <section className={cx(card, 'p-4 sm:p-5')}>
      {head}
      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-2">
        <p className="flex-1 min-w-[220px] text-[15px] text-slate-700 dark:text-slate-200">
          {live ? <>Your website also opens at <a className="font-bold text-[#2563c9] dark:text-[#38bdf8] hover:underline" href={own.url} target="_blank" rel="noopener noreferrer">{own.domain}</a>{own.also ? <> and {own.also}</> : null}.</>
            : <><span className="font-bold text-slate-900 dark:text-white">{own.domain}</span> is not live yet.</>}
        </p>
        <span className={cx('text-[12px] font-black px-2 py-1 rounded', live ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200' : 'bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-100')}>{STEP[own.status] || own.status}</span>
      </div>

      {!live && (
        <>
          <p className="mt-3 text-[14px] text-slate-700 dark:text-slate-200">{own.status === 'waiting'
            ? 'Add these two records where your domain is managed, then press Check now. New records can take from a few minutes to a few hours to be seen.'
            : own.automatic ? 'Nothing more to do. The secure connection (the padlock) is usually ready within 15 minutes. Press Check now to look again.'
              : 'Nothing more to do on your side. GBT now switches on the secure connection (the padlock) for your domain. Press Check now to look again.'}</p>
          <ul className="mt-2 space-y-2">
            {own.records.map((r) => (
              <li key={r.key} className="rounded-lg border border-slate-200 dark:border-slate-700 p-3">
                <p className="text-[13px] font-bold text-slate-900 dark:text-white flex flex-wrap items-center gap-2">
                  {r.key === 'proof' ? 'Record 1: proves the domain is yours' : 'Record 2: sends visitors to your website'}
                  <span className={cx('inline-flex items-center gap-1 text-[12px] font-black px-1.5 py-0.5 rounded', r.found ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200' : 'bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-200')}>
                    {r.found ? <><Check size={12} /> Found</> : 'Not found yet'}</span>
                </p>
                <dl className="mt-1.5 grid grid-cols-[auto_1fr_auto] items-center gap-x-3 gap-y-1 text-[13px]">
                  <dt className="text-slate-600 dark:text-slate-400">Type</dt><dd className="font-mono text-slate-900 dark:text-white">{r.type}</dd><span />
                  <dt className="text-slate-600 dark:text-slate-400">Name</dt><dd className="font-mono text-slate-900 dark:text-white break-all">{r.name}</dd>
                  <button type="button" onClick={() => copy(r.name)} className="h-8 px-2 rounded-md text-[12px] font-bold border border-slate-300 dark:border-slate-600 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-white/5 inline-flex items-center gap-1" aria-label={`Copy the name of record ${r.key === 'proof' ? 1 : 2}`}><Copy size={12} /> Copy</button>
                  <dt className="text-slate-600 dark:text-slate-400">Value</dt><dd className="font-mono text-slate-900 dark:text-white break-all">{r.value}</dd>
                  <button type="button" onClick={() => copy(r.value)} className="h-8 px-2 rounded-md text-[12px] font-bold border border-slate-300 dark:border-slate-600 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-white/5 inline-flex items-center gap-1" aria-label={`Copy the value of record ${r.key === 'proof' ? 1 : 2}`}><Copy size={12} /> Copy</button>
                </dl>
              </li>
            ))}
          </ul>
        </>
      )}

      {(problem || note || own.problem) && <p className={cx('mt-2 text-[13px]', problem || own.problem ? 'text-red-700 dark:text-red-400 font-bold' : 'text-slate-700 dark:text-slate-200')} role={problem ? 'alert' : 'status'}>{problem || note || own.problem}</p>}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Btn primary={!live} disabled={!!busy} onClick={async () => { const r = await call('check', 'siteDomainCheck'); if (r) setNote(r.message); }}>{busy === 'check' ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />} Check now</Btn>
        <Btn disabled={!!busy} onClick={() => setAskRemove(true)}>Remove this domain</Btn>
        {own.checked && <span className="text-[13px] text-slate-600 dark:text-slate-400">Last checked {when(own.checked)}</span>}
      </div>

      {askRemove && (
        <Modal title="Remove this domain?" onClose={() => setAskRemove(false)}
          footer={<><Btn onClick={() => setAskRemove(false)}>Cancel</Btn><Btn danger disabled={!!busy} onClick={async () => { const r = await call('remove', 'siteDomainRemove'); setAskRemove(false); if (r) toast.success(r.message); }}>Remove</Btn></>}>
          <p className="text-[15px] text-slate-700 dark:text-slate-200">Your website will stop opening at {own.domain}. Your design and your other address are not changed. You can add the domain again later.</p>
        </Modal>
      )}
    </section>
  );
}

export default function Design() {
  const toast = useToast();
  const [boot, setBoot] = useState(null);
  const [problem, setProblem] = useState('');
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState('');
  const [ask, setAsk] = useState(null); // { kind: 'live' | 'off', version? }
  // Added to the preview address, so the browser never shows a copy of the website it saved earlier
  const [previewStamp] = useState(() => Date.now());

  const load = useCallback(async () => {
    setProblem('');
    const r = await api('siteBuilderInit');
    if (r?.error !== 'False') { setProblem(r?.message || 'Could not reach the server. Check your connection and try again.'); return; }
    setBoot(r.data);
  }, []);
  useEffect(() => { load(); }, [load]);

  if (!boot) {
    return problem
      ? <div className={cx(card, 'mt-4 p-4 flex flex-wrap items-center gap-3')} role="alert"><p className="flex-1 text-[15px] text-slate-700 dark:text-slate-200">{problem}</p><Btn onClick={load}><RefreshCw size={15} /> Try again</Btn></div>
      : <p className="mt-6 text-sm text-slate-500 flex items-center gap-2"><Loader2 size={14} className="animate-spin" /> Loading…</p>;
  }

  const live = boot.versions.find((v) => v.live);
  const own = boot.own || {};
  // Making a design live, or taking the website offline, stops showing the website made elsewhere (the server does the same)
  const ownOff = (b) => ({ ...b, own: b.own?.live ? { ...b.own, live: false } : b.own });
  const previewUrl = `${boot.site_url}/?preview=${encodeURIComponent(boot.preview_key)}&t=${previewStamp}`;
  const addr = boot.address || {};
  const liveUrl = addr.url || addr.main_url || '';

  const restore = async (v, mode) => {
    setBusy(`${mode}${v.id}`);
    const r = await api('siteBuilderRestore', { id: v.id, mode });
    setBusy('');
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not do that'); return; }
    toast.success(r.message);
    setBoot((b) => (mode === 'draft' ? { ...b, site: r.data.site, updated: new Date().toISOString() } : ownOff({ ...b, live_version: r.data.live_version, versions: r.data.versions })));
    setAsk(null);
  };
  const switchOff = async () => {
    setBusy('off');
    const r = await api('siteBuilderUnpublish');
    setBusy('');
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not do that'); return; }
    toast.success(r.message);
    setBoot((b) => ownOff({ ...b, live_version: 0, versions: r.data.versions }));
    setAsk(null);
  };
  const pickDesign = async (t, mode) => {
    setBusy('design');
    const got = await api('siteBuilderTemplate', { id: t.id });
    if (got?.error !== 'False') { setBusy(''); toast.error(got?.message || 'Could not load that design'); return; }
    const site = mode === 'look' ? applyLook(boot.site, got.data.site) : got.data.site;
    const saved = await api('siteBuilderSave', { site });
    setBusy('');
    if (saved?.error !== 'False') { toast.error(saved?.message || 'Could not save the draft'); return; }
    setBoot((b) => ({ ...b, site, updated: new Date().toISOString() }));
    setOpen(true);
  };

  return (
    <div className="mt-4 space-y-4">
      <Address address={addr} onSaved={(address) => setBoot((b) => ({ ...b, address }))} />
      <OwnDomain own={boot.own_domain} onChange={(own_domain) => setBoot((b) => ({ ...b, own_domain }))} />
      <OwnSite own={own} address={addr} onChange={(o) => setBoot((b) => ({ ...b, own: o }))} />

      <section className={cx(card, 'p-4 sm:p-5')}>
        <div className="flex flex-wrap items-start gap-4">
          <div className="flex-1 min-w-[240px]">
            <h2 className="text-[19px] font-black text-slate-900 dark:text-white">Your website design</h2>
            <dl className="mt-2 space-y-1.5 text-[14px]">
              <div className="flex flex-wrap gap-x-2"><dt className="font-bold text-slate-700 dark:text-slate-200">On the website now:</dt>
                <dd className="text-slate-700 dark:text-slate-300">{own.live ? <>your own website ({own.kind === 'link' ? 'the link' : 'the uploaded files'}). Make a design live to show it instead.</> : live ? <>the design made live on {when(live.date_created)}{live.made_by ? ` by ${live.made_by}` : ''}{live.note ? ` ("${live.note}")` : ''}</> : addr.main ? 'the built-in design (nothing has been made live from here yet)' : 'a short "coming soon" page with your name (nothing has been made live yet)'}</dd></div>
              <div className="flex flex-wrap gap-x-2"><dt className="font-bold text-slate-700 dark:text-slate-200">Your draft:</dt>
                <dd className="text-slate-700 dark:text-slate-300">last changed {when(boot.updated)}{boot.updated_by ? ` by ${boot.updated_by}` : ''}. Visitors never see the draft.</dd></div>
            </dl>
          </div>
          <div className="flex flex-wrap gap-2">
            <Btn primary className="!h-10 !px-4" onClick={() => setOpen(true)}><Brush size={16} /> Open the designer</Btn>
            <a href={previewUrl} target="_blank" rel="noopener noreferrer" className="h-10 px-3.5 rounded-lg text-[14px] font-bold inline-flex items-center gap-1.5 border border-slate-300 dark:border-slate-600 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-white/5"><ExternalLink size={15} /> Preview the draft</a>
{liveUrl && <a href={liveUrl} target="_blank" rel="noopener noreferrer" className="h-10 px-3.5 rounded-lg text-[14px] font-bold inline-flex items-center gap-1.5 border border-slate-300 dark:border-slate-600 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-white/5"><Globe size={15} /> {liveUrl.replace(/^https?:\/\//, '')}</a>}
          </div>
        </div>
      </section>

      <section className={cx(card, 'p-4 sm:p-5')}>
        <h2 className="text-[17px] font-black text-slate-900 dark:text-white mb-1">Designs to start from</h2>
        <div className="[&_[data-designs]]:!grid-cols-1 sm:[&_[data-designs]]:!grid-cols-2 lg:[&_[data-designs]]:!grid-cols-3 xl:[&_[data-designs]]:!grid-cols-4 space-y-3">
          <DesignPicker templates={boot.templates} current={boot.site.template} busy={busy === 'design'} onPick={pickDesign} />
        </div>
      </section>

      {boot.library && <TemplateLibrary library={boot.library} current={boot.site.template} busy={busy === 'design'} onPick={(t) => pickDesign(t, 'all')} />}

      <CustomRequest business={boot.site?.settings?.brand?.name || ''} />

      <section className={cx(card, 'p-4 sm:p-5')}>
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="flex-1 text-[17px] font-black text-slate-900 dark:text-white flex items-center gap-2"><History size={18} /> Earlier versions</h2>
          {live && <Btn onClick={() => setAsk({ kind: 'off' })}><Power size={15} /> {addr.main ? 'Go back to the built-in design' : 'Take the website offline'}</Btn>}
        </div>
        {!boot.versions.length ? <p className="mt-2 text-[15px] text-slate-600 dark:text-slate-300">Nothing has been made live yet. Each time you press Make live, that version is kept here so you can return to it.</p> : (
          <ul className="mt-3 divide-y divide-slate-200 dark:divide-slate-700">
            {boot.versions.map((v) => (
              <li key={v.id} className="py-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5">
                <div className="flex-1 min-w-[220px]">
                  <p className="text-[15px] font-bold text-slate-900 dark:text-white flex flex-wrap items-center gap-2">{when(v.date_created)}
                    {v.live && <span className="text-[12px] font-black px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200">Live now</span>}</p>
                  <p className="text-[13px] text-slate-600 dark:text-slate-400">{v.made_by ? `Made live by ${v.made_by}` : ''}{v.note ? `${v.made_by ? ' · ' : ''}${v.note}` : ''}</p>
                </div>
                {!v.live && <Btn onClick={() => setAsk({ kind: 'live', version: v })}><RotateCcw size={15} /> Make this one live again</Btn>}
                <Btn onClick={() => restore(v, 'draft')} disabled={busy === `draft${v.id}`}><FileEdit size={15} /> Copy into my draft</Btn>
              </li>
            ))}
          </ul>
        )}
      </section>

      {ask?.kind === 'live' && (
        <Modal title="Make this version live again?" onClose={() => setAsk(null)}
          footer={<><Btn onClick={() => setAsk(null)}>Cancel</Btn><Btn primary disabled={!!busy} onClick={() => restore(ask.version, 'live')}><Rocket size={15} /> Make it live</Btn></>}>
          <p className="text-[15px] text-slate-700 dark:text-slate-200">Visitors will see the version from {when(ask.version.date_created)} straight away. Your draft is not changed.</p>
        </Modal>
      )}
      {ask?.kind === 'off' && (
        <Modal title={addr.main ? 'Go back to the built-in design?' : 'Take the website offline?'} onClose={() => setAsk(null)}
          footer={<><Btn onClick={() => setAsk(null)}>Cancel</Btn><Btn danger disabled={!!busy} onClick={switchOff}>{addr.main ? 'Go back' : 'Take it offline'}</Btn></>}>
          <p className="text-[15px] text-slate-700 dark:text-slate-200">{addr.main ? 'The website will show the design it had before the designer was used.' : 'Visitors will see a short "coming soon" page with your name.'} Your draft and every earlier version are kept, and you can make any of them live again.</p>
        </Modal>
      )}

      {open && <Studio boot={boot} onClose={(site) => { setBoot((b) => ({ ...b, site, updated: new Date().toISOString() })); setOpen(false); }}
        onLive={(d) => setBoot((b) => ownOff({ ...b, live_version: d.live_version, versions: d.versions }))} />}
    </div>
  );
}
