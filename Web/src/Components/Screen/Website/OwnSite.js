import React, { useRef, useState } from 'react';
import { unzip } from 'fflate';
import { ExternalLink, FolderUp, FileArchive, Link2, Loader2, Trash2, UploadCloud, Eye, EyeOff } from 'lucide-react';
import { api, apiBase, Btn, cx, Modal } from '../Office/officeCommon';
import { useToast } from '../../context/ToastContext';
import appConfig from '../../config/appConfig';

/**
 * Website → Design → "Your own website" (Admin only). For a website made somewhere else:
 *   Upload    its files: a folder, a .zip (unpacked here, in the app), or one .html page
 *   Link      a website that is already online; visitors to the address are sent there
 * Then "Show it to visitors" puts it at the website's address instead of the designer's design.
 * The server side is Api/Route/Website/siteOwn.js.
 */
const card = 'rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1e1c26]';
const input = 'h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c] outline-none focus:border-brand-800 focus:ring-2 focus:ring-brand-800/25 text-[15px] text-slate-900 dark:text-white';
const when = (d) => (d ? new Date(d).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '');
const size = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round((n || 0) / 1024))} KB`);
const headers = () => ({ token: localStorage.getItem('token') || '', id: localStorage.getItem('id') || '', username: localStorage.getItem('username') || '', EntryKey: appConfig.ENTRYKEY });

const MAX_FILES = 1500;
const MAX_TOTAL = 150 * 1024 * 1024;
const USED = /\.(html?|css|m?js|json|map|txt|xml|webmanifest|csv|pdf|png|jpe?g|gif|webp|avif|svg|ico|bmp|woff2?|ttf|otf|eot|mp4|webm|ogg|ogv|mp3|wav|m4a|aac|glb|gltf|bin|wasm)$/i;

/** Unpacks a .zip into [{ path, blob }]. */
const fromZip = (file) => new Promise((resolve, reject) => {
  file.arrayBuffer().then((buf) => unzip(new Uint8Array(buf), (err, out) => {
    if (err) { reject(new Error('This .zip file could not be opened. Make the .zip again and try once more.')); return; }
    resolve(Object.entries(out).filter(([p]) => !p.endsWith('/')).map(([p, bytes]) => ({ path: p, blob: new Blob([bytes]) })));
  }), () => reject(new Error('Could not read the file.')));
});

/**
 * Tidies the chosen files into the website: system files are dropped, and when index.html sits inside a folder
 * (my-site/index.html, as a .zip or a chosen folder usually is) that folder becomes the top. One .html page on its
 * own becomes index.html. Returns { files: [{ path, blob }], problem }.
 */
const tidy = (list) => {
  let files = list
    .map((f) => ({ ...f, path: String(f.path || '').replace(/\\/g, '/').replace(/^\/+/, '') }))
    .filter((f) => f.path && !f.path.split('/').some((x) => x.startsWith('.') || x === '__MACOSX') && USED.test(f.path));
  const pages = files.filter((f) => /\.html?$/i.test(f.path));
  if (pages.length === 1 && files.every((f) => !f.path.includes('/')) && !/^index\.html$/i.test(pages[0].path)) pages[0].path = 'index.html';
  const index = files.filter((f) => /(^|\/)index\.html$/i.test(f.path)).sort((a, b) => a.path.split('/').length - b.path.split('/').length)[0];
  if (!index) return { files, problem: 'There is no index.html in what you chose. That is the page visitors see first, so the website needs one at the top.' };
  const top = index.path.slice(0, index.path.length - 'index.html'.length);
  if (top) files = files.filter((f) => f.path.startsWith(top)).map((f) => ({ ...f, path: f.path.slice(top.length) }));
  files = files.map((f) => (/^index\.html$/i.test(f.path) ? { ...f, path: 'index.html' } : f));
  if (files.length > MAX_FILES) return { files, problem: `A website can have up to ${MAX_FILES} files. This one has ${files.length}.` };
  const total = files.reduce((n, f) => n + f.blob.size, 0);
  if (total > MAX_TOTAL) return { files, problem: `The website is ${size(total)}. It can be up to 150 MB. Make the pictures and videos smaller and try again.` };
  if (files.some((f) => f.blob.size > 30 * 1024 * 1024)) return { files, problem: 'One of the files is larger than 30 MB. Make it smaller and try again.' };
  return { files, problem: '' };
};

/** Sends the files; onProgress(0..1). Resolves with the server's answer. */
const send = (files, live, onProgress) => new Promise((resolve) => {
  const form = new FormData();
  form.append('live', live ? '1' : '0'); // before the files: the server reads it first
  files.forEach((f) => form.append(`f:${f.path}`, f.blob, f.path.split('/').pop()));
  const x = new XMLHttpRequest();
  x.open('POST', `${apiBase()}/siteOwnUpload`);
  Object.entries(headers()).forEach(([k, v]) => x.setRequestHeader(k, v));
  x.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(e.loaded / e.total); };
  x.onload = () => { try { resolve(JSON.parse(x.responseText)); } catch { resolve({ error: 'True', message: x.status === 413 ? 'The website is too large to upload.' : 'The upload did not finish. Try again.' }); } };
  x.onerror = () => resolve({ error: 'True', message: 'Could not reach the server. Check your connection and try again.' });
  x.send(form);
});

export default function OwnSite({ own, address, onChange }) {
  const toast = useToast();
  const [mode, setMode] = useState(own?.kind === 'link' ? 'link' : 'files');
  const [busy, setBusy] = useState('');
  const [progress, setProgress] = useState(0);
  const [problem, setProblem] = useState('');
  const [link, setLink] = useState(own?.kind === 'link' ? own.url : '');
  const [ask, setAsk] = useState(''); // 'remove'
  const folderRef = useRef(null);
  const fileRef = useRef(null);
  const has = !!own?.kind;
  const openUrl = own?.kind === 'files' ? `${apiBase()}${own.url}` : own?.url;
  const where = (address?.url || address?.main_url || '').replace(/^https?:\/\//, '');

  const done = (r, okText) => {
    if (r?.error !== 'False') { setProblem(r?.message || 'Could not do that. Try again.'); return false; }
    toast.success(okText || r.message);
    onChange(r.data.own);
    return true;
  };

  const upload = async (list) => {
    setProblem('');
    const { files, problem: why } = tidy(list);
    if (why) { setProblem(why); return; }
    setBusy('upload'); setProgress(0);
    const r = await send(files, false, setProgress);
    setBusy('');
    done(r);
  };
  const pickFolder = (e) => {
    const list = Array.from(e.target.files || []).map((f) => ({ path: f.webkitRelativePath || f.name, blob: f }));
    e.target.value = '';
    if (list.length) upload(list);
  };
  const pickFiles = async (e) => {
    const chosen = Array.from(e.target.files || []);
    e.target.value = '';
    if (!chosen.length) return;
    setProblem('');
    const zip = chosen.find((f) => /\.zip$/i.test(f.name));
    if (zip) {
      if (chosen.length > 1) { setProblem('Choose the .zip file on its own.'); return; }
      setBusy('unzip');
      try { const list = await fromZip(zip); setBusy(''); upload(list); } catch (err) { setBusy(''); setProblem(err.message); }
      return;
    }
    upload(chosen.map((f) => ({ path: f.name, blob: f })));
  };
  const saveLink = async (e) => {
    e.preventDefault();
    setProblem(''); setBusy('link');
    const r = await api('siteOwnLink', { url: link });
    setBusy('');
    if (done(r)) setLink(r.data.own.url);
  };
  const setLive = async (on) => {
    setProblem(''); setBusy('live');
    done(await api('siteOwnLive', { on }));
    setBusy('');
  };
  const remove = async () => {
    setBusy('remove');
    const r = await api('siteOwnRemove');
    setBusy(''); setAsk('');
    if (done(r)) setLink('');
  };

  const tab = (id, icon, label) => (
    <button type="button" role="tab" aria-selected={mode === id} onClick={() => { setMode(id); setProblem(''); }}
      className={cx('h-9 px-3.5 rounded-lg text-[14px] font-bold inline-flex items-center gap-1.5 border',
        mode === id ? 'border-brand-800 bg-brand-800 text-white' : 'border-slate-300 dark:border-slate-600 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-white/5')}>{icon} {label}</button>
  );

  return (
    <section className={cx(card, 'p-4 sm:p-5')} aria-labelledby="own-site-title">
      <div className="flex flex-wrap items-start gap-3">
        <div className="flex-1 min-w-[240px]">
          <h2 id="own-site-title" className="text-[19px] font-black text-slate-900 dark:text-white flex items-center gap-2"><UploadCloud size={19} /> Your own website</h2>
          <p className="mt-1 text-[15px] text-slate-700 dark:text-slate-200">Made your website somewhere else? Add it here and visitors{where ? <> to <b>{where}</b></> : ''} see it instead of the design from the designer.</p>
        </div>
        {has && (
          <span className={cx('self-center text-[13px] font-black px-2.5 py-1 rounded', own.live ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200' : 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200')}>
            {own.live ? 'Visitors see it now' : 'Saved, not shown to visitors'}</span>
        )}
      </div>

      {has && (
        <div className="mt-3 rounded-lg bg-slate-50 dark:bg-white/5 p-3 flex flex-wrap items-center gap-x-3 gap-y-2">
          <p className="flex-1 min-w-[220px] text-[14px] text-slate-700 dark:text-slate-200">
            {own.kind === 'files'
              ? <>Uploaded website: <b>{own.files} files</b>, {size(own.bytes)}. {own.updated ? `Last uploaded ${when(own.updated)}${own.by ? ` by ${own.by}` : ''}.` : ''}</>
              : <>Link: <a className="font-bold text-[#2563c9] dark:text-[#38bdf8] hover:underline break-all" href={own.url} target="_blank" rel="noopener noreferrer">{own.url}</a></>}
          </p>
          <a href={openUrl} target="_blank" rel="noopener noreferrer" className="h-9 px-3 rounded-lg text-[14px] font-bold inline-flex items-center gap-1.5 border border-slate-300 dark:border-slate-600 text-slate-800 dark:text-slate-100 hover:bg-white dark:hover:bg-white/5"><ExternalLink size={15} /> Open it</a>
          {own.live
            ? <Btn disabled={!!busy} onClick={() => setLive(false)}>{busy === 'live' ? <Loader2 size={15} className="animate-spin" /> : <EyeOff size={15} />} Use the designer's design instead</Btn>
            : <Btn primary disabled={!!busy} onClick={() => setLive(true)}>{busy === 'live' ? <Loader2 size={15} className="animate-spin" /> : <Eye size={15} />} Show it to visitors</Btn>}
          <Btn disabled={!!busy} onClick={() => setAsk('remove')} aria-label="Remove your own website"><Trash2 size={15} /> Remove</Btn>
        </div>
      )}

      <div className="mt-4 flex flex-wrap gap-2" role="tablist" aria-label="How to add your website">
        {tab('files', <FolderUp size={15} />, has && own.kind === 'files' ? 'Upload a new version' : 'Upload the files')}
        {tab('link', <Link2 size={15} />, 'It is already online')}
      </div>

      {mode === 'files' ? (
        <div className="mt-3">
          <p className="text-[14px] text-slate-600 dark:text-slate-400">Choose the folder of your website, a .zip of it, or a single .html page. It needs an <b>index.html</b>: the page visitors see first. Pictures, fonts, CSS and JavaScript are kept; anything else is left out. Up to 1,500 files and 150 MB.</p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Btn primary disabled={!!busy} onClick={() => folderRef.current?.click()}><FolderUp size={15} /> Choose a folder</Btn>
            <Btn disabled={!!busy} onClick={() => fileRef.current?.click()}><FileArchive size={15} /> Choose a .zip or .html file</Btn>
            {busy === 'unzip' && <span className="text-[14px] text-slate-600 dark:text-slate-300 inline-flex items-center gap-1.5"><Loader2 size={14} className="animate-spin" /> Opening the .zip…</span>}
            {busy === 'upload' && <span className="text-[14px] text-slate-600 dark:text-slate-300 inline-flex items-center gap-1.5" role="status"><Loader2 size={14} className="animate-spin" /> Uploading… {Math.round(progress * 100)}%</span>}
          </div>
          <input ref={folderRef} type="file" className="hidden" webkitdirectory="" directory="" multiple onChange={pickFolder} aria-hidden="true" tabIndex={-1} />
          <input ref={fileRef} type="file" className="hidden" accept=".zip,.html,.htm,application/zip,text/html" multiple onChange={pickFiles} aria-hidden="true" tabIndex={-1} />
          <p className="mt-2 text-[13px] text-slate-500 dark:text-slate-400">Made with React, Vue or Vite? Upload the built folder (dist or build), and build it with relative paths (in Vite: <code>base: './'</code>). The pages open in a safe box, so a page cannot keep data in the visitor's browser.</p>
        </div>
      ) : (
        <form className="mt-3" onSubmit={saveLink}>
          <label htmlFor="own-site-link" className="block text-[13px] font-bold text-slate-700 dark:text-slate-200 mb-1">Address of your website</label>
          <div className="flex flex-wrap items-center gap-2">
            <input id="own-site-link" value={link} onChange={(e) => { setLink(e.target.value); setProblem(''); }} inputMode="url" autoComplete="off" spellCheck={false} maxLength={600}
              placeholder="https://www.yourcompany.com" className={cx(input, 'min-w-[240px] flex-1 max-w-[520px]')} aria-describedby="own-site-link-help" />
            <Btn primary type="submit" disabled={!link.trim() || !!busy || (own?.kind === 'link' && link.trim() === own.url)}>{busy === 'link' ? <Loader2 size={15} className="animate-spin" /> : null} Save the link</Btn>
          </div>
          <p id="own-site-link-help" className="mt-1.5 text-[13px] text-slate-600 dark:text-slate-400">Visitors who open your address are sent on to this website.</p>
        </form>
      )}

      {problem && <p className="mt-3 text-[14px] font-bold text-red-700 dark:text-red-400" role="alert">{problem}</p>}

      {ask === 'remove' && (
        <Modal title="Remove your own website?" onClose={() => setAsk('')}
          footer={<><Btn onClick={() => setAsk('')}>Cancel</Btn><Btn danger disabled={!!busy} onClick={remove}>{busy === 'remove' ? <Loader2 size={15} className="animate-spin" /> : null} Remove</Btn></>}>
          <p className="text-[15px] text-slate-700 dark:text-slate-200">{own?.kind === 'files' ? 'The uploaded files are deleted from GBT Office. ' : 'The link is forgotten. '}Visitors see the design from the designer again. Your designs and versions are not changed.</p>
        </Modal>
      )}
    </section>
  );
}
