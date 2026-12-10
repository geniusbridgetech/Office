import React, { useEffect, useRef, useState } from 'react';
import { Share2, Loader2, Copy, Download, FileDown, Link2, MoreHorizontal } from 'lucide-react';
import { useToast } from '../context/ToastContext';
import { SHARE_TO, openOutside, copyImageBlob, canCopyImage, saveBlob, canShareNatively, shareNatively, imageBlobToPdf } from './share';

/**
 * A "Share" button with a list: WhatsApp, Telegram, Instagram, Facebook, X, LinkedIn, Email,
 * Copy image, Download, Copy link and the device's own share menu.
 *
 * getBlob()  → Promise<Blob>  the picture to share (made only when needed)
 * text       the message that goes with it
 * link       a link to share (optional)
 * fileName   name for the picture file
 */
export default function ShareButton({ getBlob, text = '', link = '', fileName = 'image.png', disabled, title, className = '', label = 'Share', pdfScale = 4 }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const box = useRef(null);
  const blobRef = useRef(null);

  useEffect(() => { blobRef.current = null; }, [getBlob, text, link]); // a new card: make the picture again

  useEffect(() => {
    if (!open) return undefined;
    const down = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    const key = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', down);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key); };
  }, [open]);

  const picture = async () => {
    if (!blobRef.current) blobRef.current = await getBlob();
    return blobRef.current;
  };
  const run = (fn) => async () => {
    setOpen(false);
    setBusy(true);
    try { await fn(); } catch (e) { if (e?.name !== 'AbortError') toast.error(e?.message || 'Could not share.'); } finally { setBusy(false); }
  };

  const shareTo = (t) => run(async () => {
    // the app gets the text and link; the picture goes on the clipboard to paste there
    let copied = false;
    if (canCopyImage()) { try { await copyImageBlob(await picture()); copied = true; } catch { copied = false; } }
    openOutside(t.url(link, text));
    if (copied) toast.success(t.id === 'instagram' ? 'Card copied. Paste it in Instagram.' : `Card copied. Paste it in ${t.label} to send the picture too.`);
    else if (t.id === 'instagram') toast.error('Could not copy the card. Use Download, then post it in Instagram.');
  });

  const Item = ({ onClick, icon: Icon, dot, children }) => (
    <button type="button" role="menuitem" onClick={onClick}
      className="w-full flex items-center gap-2.5 px-3.5 h-9 text-left text-[14px] text-slate-800 dark:text-slate-100 cursor-pointer outline-none hover:bg-slate-100 dark:hover:bg-white/10 focus-visible:bg-slate-100 dark:focus-visible:bg-white/10">
      {dot ? <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: dot }} aria-hidden="true" /> : Icon && <Icon size={15} className="shrink-0 text-slate-500" aria-hidden="true" />}
      {children}
    </button>
  );

  return (
    <div ref={box} className={`relative ${className}`}>
      <button type="button" onClick={() => setOpen((v) => !v)} disabled={disabled || busy} title={title} aria-haspopup="menu" aria-expanded={open}
        className="h-9 px-3.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-[14px] font-bold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed">
        {busy ? <Loader2 size={16} className="animate-spin" /> : <Share2 size={16} />} {label}
      </button>
      {open && (
        <div role="menu" aria-label="Share to" className="absolute right-0 top-full mt-1.5 z-50 w-56 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#222529] shadow-2xl">
          {SHARE_TO.map((t) => <Item key={t.id} dot={t.color} onClick={shareTo(t)}>{t.label}</Item>)}
          <div className="my-1 border-t border-slate-200 dark:border-slate-700" role="separator" />
          {canCopyImage() && <Item icon={Copy} onClick={run(async () => { await copyImageBlob(await picture()); toast.success('Card copied'); })}>Copy image</Item>}
          <Item icon={Download} onClick={run(async () => saveBlob(await picture(), fileName))}>Download picture</Item>
          <Item icon={FileDown} onClick={run(async () => saveBlob(await imageBlobToPdf(await picture(), { scale: pdfScale }), fileName.replace(/\.[a-z0-9]+$/i, '') + '.pdf'))}>Download PDF</Item>
          {link && <Item icon={Link2} onClick={run(async () => { await navigator.clipboard.writeText(link); toast.success('Link copied'); })}>Copy link</Item>}
          {canShareNatively() && <Item icon={MoreHorizontal} onClick={run(async () => shareNatively({ blob: await picture(), name: fileName, text, url: link }))}>More…</Item>}
        </div>
      )}
    </div>
  );
}
