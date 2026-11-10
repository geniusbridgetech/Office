import { useEffect } from 'react';

/**
 * Copies each table header's text onto the matching cells as data-label, so tables with the
 * `mobile-cards` class can show "Label: value" rows on phones (see index.css). Works for rows
 * added later too. Render once inside the logged-in layout.
 */
export default function MobileTableLabels() {
  useEffect(() => {
    const label = () => {
      document.querySelectorAll('table.mobile-cards').forEach((table) => {
        const heads = [...table.querySelectorAll('thead th')].map((th) => th.textContent.replace(/\s+/g, ' ').trim());
        if (!heads.length) return;
        table.querySelectorAll('tbody tr').forEach((tr) => {
          let col = 0;
          [...tr.children].forEach((td) => {
            const text = heads[col] || '';
            if (td.getAttribute('data-label') !== text) td.setAttribute('data-label', text);
            col += Number(td.getAttribute('colspan') || 1);
          });
        });
      });
    };
    label();
    let raf = 0;
    const obs = new MutationObserver(() => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(label);
    });
    obs.observe(document.body, { childList: true, subtree: true });
    return () => { obs.disconnect(); cancelAnimationFrame(raf); };
  }, []);
  return null;
}
