import { FestivalCardDecor } from './Festival/Festival';
import React from 'react';

/**
 * The purple card at the top of a page: the same look as the Home screen's welcome card.
 * Compact on computers (sm and up) so the page below has room for more rows; phones keep the larger, tappable size.
 * `actions` sit on the right of the title; `children` go underneath (counts, a search box, buttons).
 */
export const heroMainBtn = 'h-11 sm:h-9 px-5 sm:px-4 rounded-xl bg-white text-brand-800 text-[15px] sm:text-[14px] font-black inline-flex items-center justify-center gap-2 whitespace-nowrap hover:bg-white/90 cursor-pointer disabled:opacity-60';
export const heroQuietBtn = 'h-11 sm:h-9 px-4 sm:px-3 rounded-xl bg-white/10 hover:bg-white/20 text-white text-[14px] sm:text-[13px] font-bold inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer disabled:opacity-60';
export const heroIconBtn = 'w-10 h-10 sm:w-9 sm:h-9 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center shrink-0 cursor-pointer';
export const softCard = 'rounded-2xl border border-slate-200/80 dark:border-slate-700/70 bg-white dark:bg-[#1e1c26] shadow-[0_1px_2px_rgba(0,0,0,0.04)]';

export default function PageHero({ icon: Icon, eyebrow, title, text, actions, children, className = '' }) {
  return (
    <section className={`relative overflow-hidden [overflow:clip] page-hero rounded-3xl sm:rounded-2xl bg-gradient-to-br from-brand-800 via-brand-plum to-brand-900 text-white px-5 py-5 sm:px-5 sm:pt-5 sm:pb-3.5 shadow-lg shadow-brand-800/20 ${className}`}>
<FestivalCardDecor />
      <span aria-hidden="true" className="pointer-events-none absolute -top-32 -right-16 w-[300px] h-[300px] rounded-full bg-white/[0.08]" />
      <span aria-hidden="true" className="pointer-events-none absolute -bottom-36 right-44 w-[200px] h-[200px] rounded-full bg-white/[0.08]" />
      <div className="relative flex flex-wrap items-center gap-x-4 sm:gap-x-3 gap-y-3 sm:gap-y-2">
        {Icon && <span className="w-12 h-12 sm:w-9 sm:h-9 rounded-xl bg-white/[0.14] flex items-center justify-center shrink-0"><Icon className="w-6 h-6 sm:w-[18px] sm:h-[18px]" aria-hidden="true" /></span>}
        {/* the title keeps room to be read: with too little space the buttons go to the next line */}
        <div className="flex-1 min-w-[160px]">
          {eyebrow && <p className="text-[13px] sm:text-[10.5px] font-bold uppercase tracking-wide text-white/70 truncate">{eyebrow}</p>}
          <h1 className="text-[22px] sm:text-[19px] leading-tight font-black truncate">{title}</h1>
          {text && <p className="mt-1 sm:mt-0 text-[14px] sm:text-[12.5px] leading-snug text-white/80 max-w-3xl">{text}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2 shrink-0 max-w-full">{actions}</div>}
      </div>
      {children && <div className="relative mt-5 sm:mt-2.5">{children}</div>}
    </section>
  );
}
