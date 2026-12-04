/**
 * Turns a piece of the page (for example an ID card) into a picture, with no extra library:
 * every style is copied onto a clone, pictures and fonts are put inside it, and the browser draws it
 * through an SVG <foreignObject> onto a canvas.
 *
 *   const canvas = await nodeToCanvas(el, { scale: 4 });
 *   const blob = await canvasToBlob(canvas);
 */

const toDataUrl = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob); });
const cache = new Map();
const fetchDataUrl = (url) => {
  if (!url || url.startsWith('data:')) return Promise.resolve(url);
  if (!cache.has(url)) cache.set(url, fetch(url).then((r) => (r.ok ? r.blob() : Promise.reject())).then(toDataUrl).catch(() => ''));
  return cache.get(url);
};

/** The page's web fonts (Latin letters) as @font-face rules with the font files inside, so the picture uses them too. */
let fontCss = null;
function embeddedFonts() {
  if (fontCss) return fontCss;
  fontCss = (async () => {
    const out = [];
    const links = [...document.querySelectorAll('link[rel="stylesheet"][href*="fonts.googleapis.com"]')].map((l) => l.href);
    for (const href of links) {
      try {
        const css = await fetch(href).then((r) => r.text());
        const faces = css.split('@font-face').slice(1).map((f) => `@font-face${f.slice(0, f.indexOf('}') + 1)}`);
        for (const face of faces) {
          const range = /unicode-range:\s*([^;]+)/.exec(face)?.[1] || '';
          if (range && !/U\+0000-00FF/i.test(range)) continue; // Latin only: small, and all a card needs
          const url = /url\(([^)]+)\)/.exec(face)?.[1]?.replace(/["']/g, '');
          const data = await fetchDataUrl(url);
          if (data) out.push(face.replace(/url\([^)]+\)/, `url(${data})`));
        }
      } catch { /* offline: the picture uses the computer's own fonts */ }
    }
    return out.join('\n');
  })();
  return fontCss;
}

/** A copy of `node` with every computed style written on it, pictures inlined and canvases turned into pictures. */
async function cloneStyled(node) {
  const jobs = [];
  const walk = (src) => {
    if (src.nodeType === Node.TEXT_NODE) return src.cloneNode();
    if (src.nodeType !== Node.ELEMENT_NODE) return null;
    let copy;
    if (src.tagName === 'CANVAS') {
      copy = document.createElement('img');
      try { copy.src = src.toDataURL(); } catch { /* a canvas from another address */ }
    } else {
      copy = src.cloneNode(false);
    }
    const cs = getComputedStyle(src);
    let style = '';
    for (let i = 0; i < cs.length; i += 1) {
      const k = cs[i];
      style += `${k}:${cs.getPropertyValue(k)};`;
    }
    copy.setAttribute('style', style);
    if (copy.tagName === 'IMG' && src.tagName === 'IMG') {
      copy.removeAttribute('srcset'); copy.removeAttribute('loading');
      jobs.push(fetchDataUrl(src.currentSrc || src.src).then((d) => { if (d) copy.setAttribute('src', d); }));
    }
    // a background picture (url(...)) goes inside too
    const bg = cs.backgroundImage;
    if (bg && bg.includes('url(')) {
      const urls = [...bg.matchAll(/url\("?([^")]+)"?\)/g)].map((m) => m[1]);
      jobs.push(Promise.all(urls.map(fetchDataUrl)).then((ds) => {
        let v = bg; urls.forEach((u, i) => { if (ds[i]) v = v.split(u).join(ds[i]); });
        copy.style.backgroundImage = v;
      }));
    }
    src.childNodes.forEach((c) => { const k = walk(c); if (k) copy.appendChild(k); });
    return copy;
  };
  const root = walk(node);
  await Promise.all(jobs);
  return root;
}

/** Draws `node` onto a canvas `scale` times its size on the screen (4 ≈ print sharpness for a card). */
export async function nodeToCanvas(node, { scale = 4, background } = {}) {
  const r = node.getBoundingClientRect();
  const w = Math.ceil(r.width), h = Math.ceil(r.height);
  const [copy, fonts] = await Promise.all([cloneStyled(node), embeddedFonts()]);
  copy.style.margin = '0';
  copy.style.transform = 'none';
  copy.setAttribute('xmlns', 'http://www.w3.org/1999/xhtml');
  const xhtml = new XMLSerializer().serializeToString(copy);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w * scale}" height="${h * scale}" viewBox="0 0 ${w} ${h}">`
    + `<style>${fonts}</style><foreignObject x="0" y="0" width="${w}" height="${h}">${xhtml}</foreignObject></svg>`;
  const img = new Image();
  img.decoding = 'sync';
  // a data: address (not a blob: one), so the browser lets the finished canvas be saved
  const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  {
    await new Promise((res, rej) => { img.onload = res; img.onerror = () => rej(new Error('Could not draw the picture.')); img.src = url; });
    const canvas = document.createElement('canvas');
    canvas.width = w * scale; canvas.height = h * scale;
    const ctx = canvas.getContext('2d');
    if (background) { ctx.fillStyle = background; ctx.fillRect(0, 0, canvas.width, canvas.height); }
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas;
  }
}

export const canvasToBlob = (canvas, type = 'image/png') => new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('Could not make the picture.'))), type, 0.95));

/** Several canvases one under the other on a plain background, with a margin (front and back of a card). */
export function stackCanvases(list, { gap = 60, pad = 60, background = '#ffffff' } = {}) {
  const w = Math.max(...list.map((c) => c.width)) + pad * 2;
  const h = list.reduce((n, c) => n + c.height, 0) + gap * (list.length - 1) + pad * 2;
  const out = document.createElement('canvas');
  out.width = w; out.height = h;
  const ctx = out.getContext('2d');
  ctx.fillStyle = background; ctx.fillRect(0, 0, w, h);
  let y = pad;
  list.forEach((c) => { ctx.drawImage(c, Math.round((w - c.width) / 2), y); y += c.height + gap; });
  return out;
}
