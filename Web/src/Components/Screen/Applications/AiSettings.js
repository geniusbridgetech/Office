import React, { useState, useEffect, useCallback } from 'react';
import { KeyRound, Sparkles, Save } from 'lucide-react';
import Backend from '../../Backend/Backend';
import { useToast } from '../../context/ToastContext';
import { Button, Card, Badge, Field, inputClass } from '../../Utils/ui';
import { roleLabel } from '../../Utils/roles';

const money = (v) => `$${Number(v || 0).toFixed(2)}`;

/** Admin only: the paid AI option — API key, model, and which users get Free or Paid (AI). */
/** plans = false hides the Plans per user table (Auto Apply's pop-up shows only the key and AI switch). */
export default function AiSettings({ plans = true }) {
  const toast = useToast();
  const [s, setS] = useState(null);
  const [key, setKey] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const backend = await new Backend().init();
    const res = await backend.call('getAiSettings');
    if (res?.error === 'False') setS(res.data);
    else toast.error(res?.message || 'Could not load AI settings');
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);

  const save = async (patch) => {
    setSaving(true);
    const backend = await new Backend().init();
    const res = await backend.call('saveAiSettings', patch);
    setSaving(false);
    if (res?.error === 'False') { toast.success(res.message); setKey(''); load(); } else toast.error(res?.message || 'Could not save');
  };
  const setPlan = async (u, plan, limit) => {
    const backend = await new Backend().init();
    const res = await backend.call('setApplyUserPlan', { user_id: u.id, plan, monthly_limit_usd: limit });
    if (res?.error === 'False') { toast.success(`${u.name || u.username}: ${res.message}`); load(); } else toast.error(res?.message || 'Could not change the plan');
  };

  if (!s) return <Card className="p-6 text-sm text-slate-500">Loading…</Card>;
  const paidUsers = s.users.filter((u) => u.plan === 'AI').length;

  return (
    <div className={plans ? 'grid grid-cols-1 lg:grid-cols-3 gap-4' : 'grid grid-cols-1 sm:grid-cols-2 gap-4 items-start'}>
      <div className={plans ? 'space-y-4 min-w-0' : 'contents'}>
        <Card className="p-4 space-y-3">
          <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-white"><Sparkles size={18} className="text-brand-600" aria-hidden="true" /> Paid AI answers</h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Free plan: rules and the question bank. Paid plan: Claude also answers open questions ("why this company", skill questions, short essays) from the candidate's resume. Work authorization, sponsorship and self-identification are never answered by AI.
          </p>
          <div className="grid grid-cols-2 gap-2 text-sm">
            <div className="rounded-md bg-slate-50 dark:bg-slate-800/60 p-3"><div className="text-xs text-slate-500">This month</div><div className="text-lg font-semibold tabular-nums">{money(s.month_total_usd)}</div></div>
            <div className="rounded-md bg-slate-50 dark:bg-slate-800/60 p-3"><div className="text-xs text-slate-500">AI calls</div><div className="text-lg font-semibold tabular-nums">{s.month_calls}</div></div>
          </div>
          <label className="flex items-center justify-between gap-3 text-sm">
            <span className="font-medium text-slate-700 dark:text-slate-300">AI answers on</span>
            <input type="checkbox" checked={!!s.enabled} onChange={(e) => save({ enabled: e.target.checked })} disabled={saving} />
          </label>
        </Card>

        <Card className="p-4 space-y-3">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white"><KeyRound size={16} aria-hidden="true" /> Claude API key</h3>
          {s.key_set ? (
            <p className="text-sm"><Badge tone="green">Set</Badge> <span className="font-mono">{s.key_hint}</span> <span className="text-slate-500">({s.key_source})</span></p>
          ) : <p className="text-sm"><Badge tone="red">Not set</Badge> Create a key at console.anthropic.com → API keys.</p>}
          {s.key_source !== 'server environment' && (
            <>
              <Field label={s.key_set ? 'Replace key' : 'Paste key'} hint="Stored on the GBT Office server only. It is never shown again or sent to the extension.">
                <input type="password" autoComplete="off" spellCheck="false" className={`${inputClass} font-mono`} value={key} onChange={(e) => setKey(e.target.value)} placeholder="sk-ant-..." />
              </Field>
              <div className="flex gap-2">
                <Button variant="primary" icon={Save} disabled={!key.trim() || saving} onClick={() => save({ api_key: key.trim() })}>Save key</Button>
                {s.key_set && <Button variant="danger" disabled={saving} onClick={() => save({ remove_key: true })}>Remove</Button>}
              </div>
            </>
          )}
        </Card>

        <Card className="p-4 space-y-3">
          <Field label="Model">
            <select className={inputClass} value={s.model} onChange={(e) => save({ model: e.target.value })} disabled={saving}>
              {s.models.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
            </select>
          </Field>
          <p className="text-xs text-slate-500">{s.models.find((m) => m.id === s.model)?.price}. A typical application with 3–5 open questions costs a few cents.</p>
          <Field label="Answer quality">
            <select className={inputClass} value={s.effort} onChange={(e) => save({ effort: e.target.value })} disabled={saving}>
              <option value="low">Faster, lower cost</option>
              <option value="medium">Balanced</option>
              <option value="high">Most careful</option>
            </select>
          </Field>
        </Card>
      </div>

      {plans && <Card className="lg:col-span-2 min-w-0">
        <div className="flex items-center justify-between gap-2 p-3 border-b border-slate-200 dark:border-slate-800">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Plans per user</h3>
          <span className="text-xs text-slate-500">{paidUsers} on Paid (AI)</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm mobile-cards">
            <thead>
              <tr className="text-left text-xs font-medium text-slate-500 border-b border-slate-200 dark:border-slate-800">
                <th className="px-4 py-2.5 font-medium">User</th>
                <th className="px-4 py-2.5 font-medium">Plan</th>
                <th className="px-4 py-2.5 font-medium">Monthly limit</th>
                <th className="px-4 py-2.5 font-medium text-right">Used this month</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {s.users.map((u) => <PlanRow key={u.id} u={u} onSave={setPlan} />)}
            </tbody>
          </table>
        </div>
      </Card>}
    </div>
  );
}

function PlanRow({ u, onSave }) {
  const [limit, setLimit] = useState(u.monthly_limit_usd);
  useEffect(() => setLimit(u.monthly_limit_usd), [u.monthly_limit_usd]);
  const pct = u.monthly_limit_usd ? Math.min(100, (u.spent / u.monthly_limit_usd) * 100) : 0;
  return (
    <tr>
      <td className="px-4 py-3" data-label="User">
        <div className="font-medium text-slate-900 dark:text-white">{u.name || u.username}</div>
        <div className="text-xs text-slate-500">{roleLabel(u.type)} · {u.username}</div>
      </td>
      <td className="px-4 py-3" data-label="Plan">
        <div className="inline-flex rounded-md border border-slate-300 dark:border-slate-700 overflow-hidden text-xs font-medium" role="group" aria-label={`Plan for ${u.name || u.username}`}>
          {[['FREE', 'Free'], ['AI', 'Paid (AI)']].map(([v, l]) => (
            <button key={v} type="button" onClick={() => v !== u.plan && onSave(u, v, limit)}
              className={`px-3 py-1.5 cursor-pointer ${u.plan === v ? 'bg-brand-600 text-white' : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'}`}>{l}</button>
          ))}
        </div>
      </td>
      <td className="px-4 py-3" data-label="Limit">
        <div className="flex items-center gap-1.5">
          <span className="text-slate-500">$</span>
          <input type="number" min="0" step="5" className={`${inputClass} w-24`} value={limit} onChange={(e) => setLimit(e.target.value)}
            onBlur={() => Number(limit) !== Number(u.monthly_limit_usd) && onSave(u, u.plan, Number(limit))} aria-label="Monthly limit in dollars" />
        </div>
      </td>
      <td className="px-4 py-3 text-right" data-label="Used">
        <div className="tabular-nums text-slate-800 dark:text-slate-200">{money(u.spent)} <span className="text-xs text-slate-500">· {u.answered} answers</span></div>
        {u.plan === 'AI' && <div className="mt-1 h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden"><div className={`h-full ${pct >= 90 ? 'bg-red-500' : 'bg-brand-600'}`} style={{ width: `${pct}%` }} /></div>}
      </td>
    </tr>
  );
}
