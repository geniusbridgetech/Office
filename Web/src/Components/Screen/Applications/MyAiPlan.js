import React, { useState, useEffect } from 'react';
import { Sparkles, Check, Lock } from 'lucide-react';
import Backend from '../../Backend/Backend';
import { Card, Badge } from '../../Utils/ui';

const money = (v) => `$${Number(v || 0).toFixed(2)}`;

const FREE = ['Fills name, contact, address, education, experience, salary', 'Sponsorship and work authorization from the visa', 'Company questions from the question bank', 'Auto Apply submits jobs with no open questions'];
const PAID = ['Everything in Free', 'AI answers "Why do you want to work here?" and short essays', 'AI answers skill and experience questions from the resume', 'More Auto Apply jobs are submitted without a person'];

/** For every user: which plan they are on and what Paid (AI) adds. */
export default function MyAiPlan() {
  const [p, setP] = useState(null);
  useEffect(() => {
    (async () => {
      const backend = await new Backend().init();
      const res = await backend.call('getApplyPlan');
      setP(res?.error === 'False' ? res.data : { plan: 'FREE' });
    })();
  }, []);
  if (!p) return <Card className="p-6 text-sm text-slate-500">Loading…</Card>;
  const paid = p.plan === 'AI';

  const Plan = ({ title, items, active, icon: Icon, note }) => (
    <Card className={`p-4 space-y-3 ${active ? 'ring-2 ring-brand-500 border-transparent' : ''}`}>
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-white"><Icon size={18} className="text-brand-600" aria-hidden="true" />{title}</h3>
        {active ? <Badge tone="brand">Your plan</Badge> : null}
      </div>
      <ul className="space-y-1.5 text-sm text-slate-700 dark:text-slate-300">
        {items.map((t) => <li key={t} className="flex gap-2"><Check size={16} className="text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />{t}</li>)}
      </ul>
      {note}
    </Card>
  );

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Plan title="Free" items={FREE} active={!paid} icon={Check} />
        <Plan title="Paid (AI)" items={PAID} active={paid} icon={Sparkles} note={paid ? (
          <div className="text-sm rounded-md bg-slate-50 dark:bg-slate-800/60 p-3">
            Used this month: <b className="tabular-nums">{money(p.spent_this_month_usd)}</b> of {money(p.monthly_limit_usd)}
            {!p.ai_ready && <div className="text-amber-700 dark:text-amber-400 mt-1">The Admin still needs to add the Claude API key.</div>}
          </div>
        ) : (
          <div className="flex gap-2 text-sm rounded-md bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-300 p-3">
            <Lock size={16} className="shrink-0 mt-0.5" aria-hidden="true" />
            <span>Ask your Admin to switch you to Paid (AI). The company pays per use; a typical application costs a few cents.</span>
          </div>
        )} />
      </div>
      <Card className="p-4 text-sm text-slate-600 dark:text-slate-400 space-y-1">
        <p><b className="text-slate-900 dark:text-white">How to use it:</b> in the Chrome extension choose <b>Paid (AI)</b> above “Fill this application”, or choose <b>Paid (AI)</b> on the Auto Apply page before pressing Start.</p>
        <p>AI never answers sponsorship, work authorization, gender, race, veteran or disability status, or salary, and it only uses facts from the candidate's resume.</p>
      </Card>
    </div>
  );
}
