/**
 * Sharing outside the app: WhatsApp, Telegram, Instagram, Facebook, X, LinkedIn, Email,
 * and the computer's / phone's own share menu.
 *
 * Share links can only carry text and a link, not a picture. So when there is a picture, it is also put on the
 * clipboard first ("paste it in the chat"); Instagram has no share link at all and gets the picture that way.
 */

export const SHARE_TO = [
  { id: 'whatsapp', label: 'WhatsApp', color: '#25D366', url: (u, t) => `https://wa.me/?text=${encodeURIComponent([t, u].filter(Boolean).join(' '))}` },
  { id: 'telegram', label: 'Telegram', color: '#229ED9', url: (u, t) => `https://t.me/share/url?url=${encodeURIComponent(u || '')}&text=${encodeURIComponent(t || '')}` },
  { id: 'instagram', label: 'Instagram', color: '#E1306C', url: () => 'https://www.instagram.com/' },
  { id: 'facebook', label: 'Facebook', color: '#1877F2', url: (u) => `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(u || '')}` },
  { id: 'x', label: 'X (Twitter)', color: '#111111', url: (u, t) => `https://twitter.com/intent/tweet?url=${encodeURIComponent(u || '')}&text=${encodeURIComponent(t || '')}` },
  { id: 'linkedin', label: 'LinkedIn', color: '#0A66C2', url: (u) => `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(u || '')}` },
  { id: 'email', label: 'Email', color: '#64748b', url: (u, t) => `mailto:?subject=${encodeURIComponent(t || '')}&body=${encodeURIComponent([t, u].filter(Boolean).join('\n\n'))}` },
];

/** Open a link in the person's browser / mail app (desktop app: outside the app window). */
export const openOutside = (href) => {
  if (window.electronAPI?.openExternal) window.electronAPI.openExternal(href);
  else window.open(href, '_blank', 'noopener');
};

/** Put a picture on the clipboard as PNG (the format every app pastes). */
export async function copyImageBlob(blob) {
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
export const canCopyImage = () => typeof window.ClipboardItem !== 'undefined' && !!navigator.clipboard?.write;

/** Save a picture (or any file) to the computer. */
export function saveBlob(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name || 'file';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

/** The device's own share menu (phones, Mac, Windows) — with the picture itself when it can take files. */
export const canShareNatively = () => typeof navigator.share === 'function';
export async function shareNatively({ blob, name, text, url }) {
  if (blob) {
    const file = new File([blob], name || 'image.png', { type: blob.type || 'image/png' });
    if (navigator.canShare?.({ files: [file] })) return navigator.share({ files: [file], title: name, text: [text, url].filter(Boolean).join('\n') });
  }
  return navigator.share({ title: name, text, url });
}

/**
 * A one-page PDF that holds the picture, at its true size (`scale` = picture pixels for one screen pixel).
 * Written by hand (a JPEG inside a PDF page), so no extra library is needed.
 */
export async function imageBlobToPdf(blob, { scale = 4 } = {}) {
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Could not make the PDF.')); i.src = url; });
    const c = document.createElement('canvas');
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, c.width, c.height); ctx.drawImage(img, 0, 0);
    const jpg = new Uint8Array(await (await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.95))).arrayBuffer());
    const w = +((c.width / scale) * 0.75).toFixed(2); // screen pixels → points
    const h = +((c.height / scale) * 0.75).toFixed(2);
    const enc = new TextEncoder();
    const parts = []; const at = []; let size = 0;
    const add = (x) => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); size += b.length; };
    const obj = (n, head, stream) => {
      at[n] = size;
      add(`${n} 0 obj\n${head}\n`);
      if (stream) { add('stream\n'); add(stream); add('\nendstream\n'); }
      add('endobj\n');
    };
    const draw = enc.encode(`q ${w} 0 0 ${h} 0 0 cm /Im0 Do Q`);
    add('%PDF-1.4\n');
    obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
    obj(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
    obj(3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`);
    obj(4, `<< /Type /XObject /Subtype /Image /Width ${c.width} /Height ${c.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>`, jpg);
    obj(5, `<< /Length ${draw.length} >>`, draw);
    const xref = size;
    add(`xref\n0 6\n0000000000 65535 f \n${[1, 2, 3, 4, 5].map((n) => `${String(at[n]).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
    return new Blob(parts, { type: 'application/pdf' });
  } finally { URL.revokeObjectURL(url); }
}
