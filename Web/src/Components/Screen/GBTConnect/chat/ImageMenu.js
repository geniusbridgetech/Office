import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronRight, X } from 'lucide-react';
import { useToast } from '../../../context/ToastContext';

/** Save a file from a URL under its own name (works for files on another address too). */
async function downloadFrom(url, name) {
  try {
    const blob = await fetch(url).then((r) => { if (!r.ok) throw new Error(); return r.blob(); });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name || url.split('/').pop() || 'image';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    return true;
  } catch { return false; }
}

/** Put the picture itself on the clipboard (as PNG, the one format every app pastes). */
async function copyImage(url) {
  const blob = await fetch(url).then((r) => r.blob());
  let png = blob;
  if (blob.type !== 'image/png') {
    const bmp = await createImageBitmap(blob);
    const c = document.createElement('canvas');
    c.width = bmp.width; c.height = bmp.height;
    c.getContext('2d').drawImage(bmp, 0, 0);
    png = await new Promise((res) => c.toBlob(res, 'image/png'));
  }
  await navigator.clipboard.write([new window.ClipboardItem({ 'image/png': png })]);
}

/** Share a picture's link outside the app. Instagram has no share link: the picture is copied to paste there. */
const SHARE_TO = [
  { id: 'whatsapp', label: 'WhatsApp', color: '#25D366', url: (u, t) => `https://wa.me/?text=${encodeURIComponent(`${t} ${u}`)}` },
  { id: 'telegram', label: 'Telegram', color: '#229ED9', url: (u, t) => `https://t.me/share/url?url=${encodeURIComponent(u)}&text=${encodeURIComponent(t)}` },
  { id: 'instagram', label: 'Instagram', color: '#E1306C', url: () => 'https://www.instagram.com/' },
  { id: 'facebook', label: 'Facebook', color: '#1877F2', url: (u) => `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(u)}` },
  { id: 'x', label: 'X (Twitter)', color: '#111111', url: (u, t) => `https://twitter.com/intent/tweet?url=${encodeURIComponent(u)}&text=${encodeURIComponent(t)}` },
  { id: 'linkedin', label: 'LinkedIn', color: '#0A66C2', url: (u) => `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(u)}` },
  { id: 'email', label: 'Email', color: '#64748b', url: (u, t) => `mailto:?subject=${encodeURIComponent(t)}&body=${encodeURIComponent(u)}` },
];
const openOutside = (href) => {
  if (window.electronAPI?.openExternal) window.electronAPI.openExternal(href);
  else window.open(href, '_blank', 'noopener');
};

const fmtSize = (v) => {
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return v || '';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
};

/**
 * The options for a picture in a chat (right-click it, or its ⋯ button):
 * Download · Share file… · Copy link · Copy image · Save for later · Open in › · View file details · Delete file
 */
export default function ImageMenu({ at, message: m, url, isSaved, onClose, onShare, onSave, onDelete, onOpenViewer }) {
  const toast = useToast();
  const box = useRef(null);
  const [pos, setPos] = useState({ left: at.x, top: at.y });
  const [sub, setSub] = useState(null); // which side list is open: 'open' | 'share'
  const [details, setDetails] = useState(false);
  const [dims, setDims] = useState(null);

  // Keep the menu on screen
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    setPos({ left: Math.max(8, Math.min(at.x, window.innerWidth - r.width - 8)), top: Math.max(8, Math.min(at.y, window.innerHeight - r.height - 8)) });
  }, [at.x, at.y, details]);

  useEffect(() => {
    const down = (e) => { if (box.current && !box.current.contains(e.target) && !e.target.closest?.(`[data-img-menu="${m.id}"]`)) onClose(); }; // its ⋮ button toggles it itself
    const key = (e) => { if (e.key === 'Escape') onClose(); };
    const t = setTimeout(() => document.addEventListener('mousedown', down), 0);
    document.addEventListener('keydown', key);
    window.addEventListener('blur', onClose);
    return () => { clearTimeout(t); document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key); window.removeEventListener('blur', onClose); };
  }, [onClose, m.id]);

  useEffect(() => { box.current?.querySelector('button')?.focus(); }, [details]);

  useEffect(() => {
    if (!details) return;
    const img = new Image();
    img.onload = () => setDims(`${img.naturalWidth} × ${img.naturalHeight}`);
    img.src = url;
  }, [details, url]);

  const name = m.attachment_name || url.split('/').pop() || 'Image';
  const done = (fn) => async () => { onClose(); await fn(); };

  const act = {
    download: done(async () => { if (!(await downloadFrom(url, name))) toast.error('Could not download the image.'); }),
    share: done(async () => onShare?.(m)),
    copyLink: done(async () => {
      try { await navigator.clipboard.writeText(url); toast.success('Link copied'); } catch { toast.error('Could not copy the link.'); }
    }),
    copyImage: done(async () => {
      try { await copyImage(url); toast.success('Image copied'); } catch { toast.error('Could not copy the image.'); }
    }),
    save: done(async () => onSave?.(m)),
    viewer: done(async () => onOpenViewer?.(url)),
    browser: done(async () => openOutside(url)),
    del: done(async () => onDelete?.(m)),
    shareTo: (t) => done(async () => {
      if (t.id === 'instagram') {
        try { await copyImage(url); toast.success('Image copied. Paste it in Instagram.'); } catch { toast.error('Could not copy the image.'); }
      }
      openOutside(t.url(url, name));
    }),
    shareSystem: done(async () => {
      try {
        const blob = await fetch(url).then((r) => r.blob());
        const file = new File([blob], name, { type: blob.type || 'image/png' });
        if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: name });
        else await navigator.share({ url, title: name });
      } catch (e) { if (e?.name !== 'AbortError') toast.error('Sharing is not available here.'); }
    }),
  };

  const Item = ({ onClick, children, danger, arrow, ...rest }) => (
    <button type="button" role="menuitem" onClick={onClick} {...rest}
      className={`w-full flex items-center justify-between gap-6 px-4 h-9 text-left text-[14px] cursor-pointer outline-none hover:bg-brand-600 hover:text-white focus-visible:bg-brand-600 focus-visible:text-white ${danger ? 'text-rose-500' : 'text-slate-800 dark:text-slate-100'}`}>
      <span>{children}</span>{arrow && <ChevronRight size={15} aria-hidden="true" />}
    </button>
  );
  const Sep = () => <div className="my-1 border-t border-slate-200 dark:border-slate-700" role="separator" />;

  if (details) {
    const when = new Date(m.date_created);
    const rows = [
      ['Name', name],
      ['Type', (name.split('.').pop() || 'image').toUpperCase()],
      m.attachment_size ? ['Size', fmtSize(m.attachment_size)] : null,
      dims ? ['Dimensions', dims] : null,
      ['Shared by', m.sender_name || 'Unknown'],
      ['Shared on', Number.isNaN(when.getTime()) ? '' : when.toLocaleString()],
    ].filter(Boolean);
    return (
      <div ref={box} role="dialog" aria-label="File details" style={pos}
        className="fixed z-[90] w-80 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl">
        <div className="flex items-center justify-between px-4 pt-3 pb-2">
          <h3 className="text-[15px] font-bold text-slate-900 dark:text-white">File details</h3>
          <button type="button" onClick={onClose} aria-label="Close" className="w-7 h-7 flex items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"><X size={15} /></button>
        </div>
        <img src={url} alt="" className="mx-4 mb-2 max-h-40 rounded-md object-contain bg-slate-100 dark:bg-slate-800" style={{ width: 'calc(100% - 2rem)' }} />
        <dl className="px-4 pb-4 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[13px]">
          {rows.map(([k, v]) => (
            <React.Fragment key={k}>
              <dt className="text-slate-500">{k}</dt>
              <dd className="text-slate-900 dark:text-slate-100 break-all">{v}</dd>
            </React.Fragment>
          ))}
        </dl>
      </div>
    );
  }

  return (
    <div ref={box} role="menu" aria-label="Image options" style={pos}
      className="fixed z-[90] min-w-[230px] py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#222529] shadow-2xl">
      <Item onClick={act.download}>Download</Item>
      <Sep />
      <div className="relative" onMouseEnter={() => setSub('share')} onMouseLeave={() => setSub(null)}>
        <Item onClick={() => setSub((v) => (v === 'share' ? null : 'share'))} arrow aria-haspopup="menu" aria-expanded={sub === 'share'}>Share file…</Item>
        {sub === 'share' && (
          <div role="menu" aria-label="Share to" className="absolute top-0 left-full -ml-1 min-w-[200px] py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#222529] shadow-2xl">
            {onShare && <Item onClick={act.share}>In GBT chat…</Item>}
            {onShare && <Sep />}
            {SHARE_TO.map((t) => (
              <Item key={t.id} onClick={act.shareTo(t)}>
                <span className="inline-flex items-center gap-2.5"><span className="w-2.5 h-2.5 rounded-full" style={{ background: t.color }} aria-hidden="true" />{t.label}</span>
              </Item>
            ))}
            {typeof navigator.share === 'function' && (
              <>
                <Sep />
                <Item onClick={act.shareSystem}>More…</Item>
              </>
            )}
          </div>
        )}
      </div>
      <Item onClick={act.copyLink}>Copy link</Item>
      {typeof window.ClipboardItem !== 'undefined' && <Item onClick={act.copyImage}>Copy image</Item>}
      {onSave && <Item onClick={act.save}>{isSaved ? 'Remove from saved' : 'Save for later'}</Item>}
      <Sep />
      <div className="relative" onMouseEnter={() => setSub('open')} onMouseLeave={() => setSub(null)}>
        <Item onClick={() => setSub((v) => (v === 'open' ? null : 'open'))} arrow aria-haspopup="menu" aria-expanded={sub === 'open'}>Open in</Item>
        {sub === 'open' && (
          <div role="menu" aria-label="Open in" className="absolute top-0 left-full -ml-1 min-w-[180px] py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#222529] shadow-2xl">
            <Item onClick={act.viewer}>Image viewer</Item>
            <Item onClick={act.browser}>Browser</Item>
          </div>
        )}
      </div>
      <Item onClick={() => setDetails(true)}>View file details</Item>
      {onDelete && (
        <>
          <Sep />
          <Item onClick={act.del} danger>Delete file</Item>
        </>
      )}
    </div>
  );
}
