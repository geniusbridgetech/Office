import React, { useRef, useState } from 'react';
import { Upload, Trash2, Wand2 } from 'lucide-react';
import { api, Btn, Modal } from '../../Screen/Office/officeCommon';
import { workspaceBrand, setWorkspaceBrand, fileToLogo, colorsFromLogo } from '../../Utils/workspaceBrand';
import { workspaceName } from '../../Utils/workspace';

/**
 * Admin: the workspace's logo and colours. The colours come from the logo (and can be changed); they become the
 * default theme of everyone in this workspace. People who picked another theme in Preferences keep theirs.
 */
export default function BrandEditor({ onClose }) {
  const now = workspaceBrand();
  const [logo, setLogo] = useState(now?.logo || null);
  const [side, setSide] = useState(now?.side || '#322170');
  const [accent, setAccent] = useState(now?.accent || '#5a3bbd');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const fileRef = useRef(null);

  const pick = async (file) => {
    if (!file) return;
    setErr('');
    try {
      const url = await fileToLogo(file);
      setLogo(url);
      const c = await colorsFromLogo(url);
      setSide(c.side); setAccent(c.accent);
    } catch (e) { setErr(e.message || 'This picture could not be used'); }
  };
  const fromLogo = async () => { if (logo) { const c = await colorsFromLogo(logo); setSide(c.side); setAccent(c.accent); } };

  const save = async () => {
    setBusy(true); setErr('');
    const r = await api('setWorkspaceBrand', { logo, side, accent });
    setBusy(false);
    if (r?.error !== 'False') return setErr(r?.message || 'Could not save');
    setWorkspaceBrand(r.data);
    onClose();
  };
  const remove = async () => {
    if (!window.confirm('Remove the logo and colours? Everyone goes back to the GBT logo and purple.')) return;
    setBusy(true);
    const r = await api('setWorkspaceBrand', { remove: true });
    setBusy(false);
    if (r?.error !== 'False') return setErr(r?.message || 'Could not remove');
    setWorkspaceBrand(null);
    onClose();
  };

  return (
    <Modal title="Logo and colours" onClose={onClose}
      footer={<>
        {now && <Btn onClick={remove} disabled={busy} className="mr-auto"><Trash2 size={14} /> Remove</Btn>}
        <Btn onClick={onClose}>Cancel</Btn>
        <Btn primary onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save for everyone'}</Btn>
      </>}>
      <div className="space-y-4">
        <p className="text-[13px] text-slate-600 dark:text-slate-300">
          The logo shows at the top of the app for everyone in <b>{workspaceName()}</b>, and its colours become everyone’s
          default theme. People who chose another theme in Preferences keep theirs.
        </p>
        <div className="flex items-center gap-4">
          <div className="w-20 h-20 rounded-xl bg-white border border-slate-200 dark:border-slate-700 p-2 flex items-center justify-center shrink-0">
            <img src={logo || 'logo.png'} alt="Workspace logo" className="max-w-full max-h-full object-contain" />
          </div>
          <div className="flex flex-col gap-2">
            <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="hidden" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} />
            <Btn onClick={() => fileRef.current?.click()}><Upload size={14} /> {logo ? 'Change logo' : 'Upload logo'}</Btn>
            <p className="text-[12px] text-slate-500">PNG, JPG, WebP or SVG. A square logo looks best.</p>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <label className="text-[13px] font-bold text-slate-700 dark:text-slate-200">Sidebar colour
            <span className="mt-1 flex items-center gap-2"><input type="color" value={side} onChange={(e) => setSide(e.target.value)} className="w-10 h-10 rounded cursor-pointer" /><code className="text-[12px] font-normal">{side}</code></span>
          </label>
          <label className="text-[13px] font-bold text-slate-700 dark:text-slate-200">Accent colour (buttons)
            <span className="mt-1 flex items-center gap-2"><input type="color" value={accent} onChange={(e) => setAccent(e.target.value)} className="w-10 h-10 rounded cursor-pointer" /><code className="text-[12px] font-normal">{accent}</code></span>
          </label>
        </div>
        {logo && <Btn onClick={fromLogo}><Wand2 size={14} /> Take colours from the logo again</Btn>}
        <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 flex h-20" aria-label="Preview">
          <div className="w-14" style={{ background: side }} />
          <div className="flex-1 p-3 bg-white dark:bg-[#1e1c26] flex items-center gap-2">
            <span className="h-8 px-3 rounded-lg text-white text-[13px] font-bold inline-flex items-center" style={{ background: accent }}>Button</span>
            <span className="text-[13px] font-bold" style={{ color: accent }}>Link</span>
          </div>
        </div>
        {err && <p role="alert" className="text-[13px] font-bold text-rose-600">{err}</p>}
      </div>
    </Modal>
  );
}
