import { companyYmd } from '../../Utils/companyTime';
import React, { useState, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  X, Check, Circle, ArrowRight, ArrowLeft, Ban, RotateCcw, Upload, Download, Trash2, Plus, ExternalLink, Loader2,
  Search, History, UserPlus, UserMinus, Pencil,
} from 'lucide-react';
import Backend from '../../Backend/Backend';
import { useToast } from '../../context/ToastContext';
import { Button, Badge, Field, inputClass } from '../../Utils/ui';
import {
  FLOW, FIELD_GROUPS, stageById, nextStage, prevStage, stageChecklist, VISAS, PAYMENT_METHODS,
  SUBMISSION_STATUSES, BGC_STATUSES, formatMoney, formatDate, formatDateTime, toInputDate,
} from './pipelineConfig';
import StageBadge from './StageBadge';
import CandidateDocs from './CandidateDocs';
import PayLinksPanel from './PayLinksPanel';
import CandidateCv from '../AutoApply/CandidateCv';
import { canUseAutoApply } from '../../Utils/roles';

const MAX_RESUME_BYTES = 10 * 1024 * 1024;

function Section({ title, step, active, locked, children, right }) {
  return (
    <section className={`border rounded-lg ${active ? 'border-brand-300 dark:border-brand-800' : 'border-slate-200 dark:border-slate-800'}`}>
      <header className="flex items-center justify-between gap-2 px-4 py-2.5 border-b border-slate-200 dark:border-slate-800">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
          {step && <span className="text-slate-400 font-normal mr-1.5">{step}.</span>}
          {title}
          {active && <Badge tone="brand" className="ml-2">Current step</Badge>}
        </h3>
        <div className="flex items-center gap-2">
          {locked && <span className="text-xs text-slate-500">Read only</span>}
          {right}
        </div>
      </header>
      <div className="p-4 space-y-3">{children}</div>
    </section>
  );
}

/**
 * "Assigned to": everyone working with this candidate (several staff can share one). Management can
 * tick / untick staff and see every assign / remove with who did it; everyone else just sees the names.
 */
function AssigneesPicker({ assignees = [], history = [], staff = [], canManage, onSave }) {
  const [open, setOpen] = useState(null); // null | 'EDIT' | 'HISTORY'
  const [checked, setChecked] = useState(new Set());
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const current = new Set(assignees.map((a) => Number(a.id)));
  // Staff to choose from, plus anyone already assigned who is not in that list (e.g. HR)
  const people = [...staff, ...assignees.filter((a) => !staff.some((r) => Number(r.id) === Number(a.id)))];
  const shown = people.filter((r) => !q.trim() || `${r.name} ${r.username}`.toLowerCase().includes(q.trim().toLowerCase()));
  const added = [...checked].filter((id) => !current.has(id));
  const removed = [...current].filter((id) => !checked.has(id));
  const toggle = (id) => setChecked((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const edit = () => { setChecked(new Set(current)); setQ(''); setOpen(open === 'EDIT' ? null : 'EDIT'); };

  const save = async () => {
    setBusy(true);
    const ok = await onSave([...checked]);
    setBusy(false);
    if (ok) setOpen('HISTORY');
  };

  return (
    <div className="w-full">
      <div className="flex flex-wrap items-center gap-1.5 text-sm">
        <span className="text-slate-500 mr-0.5">Assigned to</span>
        {assignees.length === 0 && <span className="text-slate-400">Nobody</span>}
        {assignees.map((a) => (
          <span key={a.id} title={a.assigned_on ? `Since ${formatDateTime(a.assigned_on)}${a.assigned_by_name ? ` · by ${a.assigned_by_name}` : ''}` : undefined}
            className="inline-flex items-center px-2 py-0.5 rounded-full bg-brand-50 dark:bg-brand-950/40 text-brand-800 dark:text-brand-200 text-xs font-medium">
            {a.name || a.username}
          </span>
        ))}
        {canManage && (
          <>
            <button type="button" onClick={edit}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold text-brand-700 dark:text-brand-300 hover:bg-brand-50 dark:hover:bg-brand-950/40 cursor-pointer">
              <Pencil size={12} /> {assignees.length ? 'Change' : 'Assign'}
            </button>
            <button type="button" onClick={() => setOpen(open === 'HISTORY' ? null : 'HISTORY')}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
              <History size={12} /> History ({history.length})
            </button>
          </>
        )}
      </div>

      {open === 'EDIT' && (
        <div className="mt-2 p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-950/40">
          <div className="relative mb-2">
            <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search staff"
              className={`${inputClass} pl-8`} aria-label="Search staff" />
          </div>
          <ul className="max-h-56 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
            {shown.map((r) => {
              const id = Number(r.id); const on = checked.has(id); const was = current.has(id);
              return (
                <li key={id}>
                  <label className="flex items-center gap-2.5 py-1.5 cursor-pointer text-sm">
                    <input type="checkbox" className="accent-brand-600" checked={on} onChange={() => toggle(id)} />
                    <span className="flex-1 min-w-0 truncate text-slate-800 dark:text-slate-100">{r.name || r.username}
                      <span className="text-xs text-slate-400"> @{r.username}{r.team ? ` · ${String(r.team).toLowerCase()}` : ''}</span>
                    </span>
                    {on && !was && <span className="text-[11px] font-semibold text-emerald-600">+ add</span>}
                    {!on && was && <span className="text-[11px] font-semibold text-rose-600">remove</span>}
                  </label>
                </li>
              );
            })}
            {shown.length === 0 && <li className="py-4 text-center text-xs text-slate-400">No staff match.</li>}
          </ul>
          <div className="flex items-center justify-end gap-2 mt-2">
            <span className="mr-auto text-xs text-slate-500">{checked.size} selected{added.length || removed.length ? ` · ${added.length} to add, ${removed.length} to remove` : ''}</span>
            <Button variant="secondary" size="sm" onClick={() => setOpen(null)}>Cancel</Button>
            <Button variant="primary" size="sm" disabled={busy || (!added.length && !removed.length)} onClick={save}>{busy ? 'Saving…' : 'Save'}</Button>
          </div>
        </div>
      )}

      {open === 'HISTORY' && (
        <div className="mt-2 p-3 rounded-lg border border-slate-200 dark:border-slate-700 max-h-64 overflow-y-auto">
          {history.length === 0 ? <p className="text-xs text-slate-400">No assignments yet.</p> : (
            <ol className="space-y-2">
              {history.map((h) => {
                const add = h.action === 'ASSIGNED';
                return (
                  <li key={h.id} className="flex items-start gap-2 text-xs">
                    <span className={`mt-0.5 shrink-0 flex items-center justify-center w-5 h-5 rounded-full ${add ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300' : 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'}`}>
                      {add ? <UserPlus size={11} /> : <UserMinus size={11} />}
                    </span>
                    <span className="min-w-0">
                      <span className="text-slate-800 dark:text-slate-100"><b>{h.user_name}</b> {add ? 'assigned' : 'removed'}{h.by_name ? <span className="text-slate-500"> by {h.by_name}</span> : null}</span>
                      <span className="block text-slate-400">{formatDateTime(h.created_at)}</span>
                    </span>
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      )}
    </div>
  );
}

function Stepper({ stage }) {
  const idx = FLOW.indexOf(stage);
  return (
    <ol className="flex items-center gap-1 overflow-x-auto no-scrollbar" aria-label="Pipeline progress">
      {FLOW.map((s, i) => {
        const done = stage === 'COMPLETED' || (idx >= 0 && i < idx);
        const current = s === stage;
        return (
          <li key={s} className="flex items-center gap-1 shrink-0">
            <span
              className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-xs ${current
                ? 'bg-brand-600 text-white'
                : done
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-slate-400'
                }`}
            >
              {done ? <Check size={12} aria-hidden="true" /> : <Circle size={8} aria-hidden="true" />}
              {stageById(s).label}
            </span>
            {i < FLOW.length - 1 && <span className="w-3 h-px bg-slate-300 dark:bg-slate-700" aria-hidden="true" />}
          </li>
        );
      })}
    </ol>
  );
}

export default function CandidateDrawer({ id, recruiters = [], onClose, onChanged }) {
  const toast = useToast();
  const [data, setData] = useState(null);
  const [form, setForm] = useState({});
  const [saving, setSaving] = useState(false);
  const [moving, setMoving] = useState(false);
  const [dropReason, setDropReason] = useState('');
  const [showDrop, setShowDrop] = useState(false);
  const [payment, setPayment] = useState({ kind: 'UPFRONT', amount: '', paid_on: companyYmd(), method: 'Zelle', reference: '' });
  const [submission, setSubmission] = useState({ platform: 'LinkedIn', client_name: '', job_title: '', job_url: '', rate: '', status: 'SUBMITTED' });
  const [bgc, setBgc] = useState(null);

  const load = useCallback(async () => {
    const backend = await new Backend().init();
    const res = await backend.getPipelineCandidate({ id });
    if (res?.error === 'False') {
      setData(res.data);
      const c = res.data.candidate;
      setForm({
        ...c,
        agreement_signed_on: toInputDate(c.agreement_signed_on),
        placement_start_date: toInputDate(c.placement_start_date),
        placement_agreement_signed_on: toInputDate(c.placement_agreement_signed_on),
      });
      setBgc(res.data.bgc || { status: 'PENDING', employment_check: 'PENDING', education_check: 'PENDING', identity_check: 'PENDING', criminal_check: 'PENDING', vendor: '', notes: '' });
    } else {
      toast.error(res?.message || 'Could not load candidate');
      onClose();
    }
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  if (!data) {
    return createPortal(
      <div className="fixed inset-0 z-[60] bg-slate-900/40 flex justify-end" onClick={onClose}>
        <div className="w-full max-w-3xl h-full bg-white dark:bg-slate-900 flex items-center justify-center">
          <Loader2 className="animate-spin text-slate-400" aria-label="Loading" />
        </div>
      </div>,
      document.body
    );
  }

  const c = data.candidate;
  const canManage = data.can_manage;
  const canWork = data.can_work;
  const editable = (field) => canManage || (canWork && (FIELD_GROUPS[c.stage] || []).includes(field));
  const next = nextStage(c.stage);
  const prev = prevStage(c.stage);
  const checklist = stageChecklist(c);
  const ready = checklist.every((x) => x.ok);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e?.target ? (e.target.type === 'checkbox' ? (e.target.checked ? 1 : 0) : e.target.value) : e }));

  const call = async (method, payload, successMsg) => {
    const backend = await new Backend().init();
    const res = await backend[method](payload);
    if (res?.error === 'False') {
      if (successMsg !== false) toast.success(successMsg || res.message || 'Saved');
      await load();
      onChanged?.();
      return true;
    }
    toast.error(res?.message || 'Something went wrong');
    return false;
  };

  /** Save only the given fields that this user may edit and that actually changed. */
  const save = async (fields) => {
    const payload = { id: c.id };
    fields.forEach((f) => {
      if (!editable(f)) return;
      const before = f.endsWith('_on') || f === 'placement_start_date' ? toInputDate(c[f]) : c[f];
      if (JSON.stringify(form[f] ?? null) !== JSON.stringify(before ?? null)) payload[f] = form[f];
    });
    if (Object.keys(payload).length === 1) {
      toast.info('No changes to save');
      return;
    }
    setSaving(true);
    await call('updatePipelineCandidate', payload, 'Changes saved');
    setSaving(false);
  };

  const move = async (to, note) => {
    setMoving(true);
    const ok = await call('movePipelineCandidate', { id: c.id, to_stage: to, note }, false);
    setMoving(false);
    if (ok) {
      toast.success(`${c.name} moved to ${stageById(to).label}`);
      setShowDrop(false);
      setDropReason('');
    }
  };

  const onResumeFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > MAX_RESUME_BYTES) {
      toast.error('Resume must be smaller than 10 MB');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setForm((f) => ({ ...f, resume_url: reader.result, resume_name: file.name }));
    reader.readAsDataURL(file);
  };

  const togglePortal = (p) => {
    const list = new Set(form.portals || []);
    list.has(p) ? list.delete(p) : list.add(p);
    setForm((f) => ({ ...f, portals: [...list] }));
  };

  const upfrontPayments = data.payments.filter((p) => p.kind === 'UPFRONT');
  const placementPayments = data.payments.filter((p) => p.kind === 'PLACEMENT');
  const canPay = canManage || (canWork && ['COMPLIANCE', 'PLACED'].includes(c.stage));
  const canBgc = canPay || !!data.can_bgc; // the BGC team saves the checks without working the stage
  const expectedFee = Number(form.placement_salary) > 0 && Number(form.placement_percent) > 0
    ? (Number(form.placement_salary) * Number(form.placement_percent)) / 100
    : null;

  const renderPaymentTable = (rows) => (
    rows.length === 0 ? <p className="text-sm text-slate-500">No payments recorded yet.</p> : (
      <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800">
            <th className="py-1.5 font-medium">Date</th><th className="py-1.5 font-medium">Method</th>
            <th className="py-1.5 font-medium">Reference</th><th className="py-1.5 font-medium text-right">Amount</th><th className="w-8" />
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
          {rows.map((p) => (
            <tr key={p.id}>
              <td className="py-1.5">{formatDate(p.paid_on || p.date_created)}</td>
              <td className="py-1.5">{p.method || '—'}</td>
              <td className="py-1.5 text-slate-500">{p.reference || '—'}</td>
              <td className="py-1.5 text-right tabular-nums">{formatMoney(p.amount, p.currency)}</td>
              <td className="py-1.5 text-right">
                {canManage && (
                  <button
                    type="button"
                    className="text-slate-400 hover:text-red-600 cursor-pointer"
                    aria-label="Delete payment"
                    onClick={() => window.confirm('Delete this payment entry?') && call('deletePipelinePayment', { id: p.id })}
                  >
                    <Trash2 size={14} />
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    )
  );

  const renderPaymentForm = (kind) => (
    <div className="grid grid-cols-2 sm:grid-cols-[1fr_1fr_1fr_1fr_auto] gap-2 items-end pt-1">
      <Field label="Amount">
        <input className={inputClass} type="number" min="0" step="0.01" value={payment.kind === kind ? payment.amount : ''}
          onChange={(e) => setPayment({ ...payment, kind, amount: e.target.value })} />
      </Field>
      <Field label="Paid on">
        <input className={inputClass} type="date" value={payment.paid_on} onChange={(e) => setPayment({ ...payment, kind, paid_on: e.target.value })} />
      </Field>
      <Field label="Method">
        <select className={inputClass} value={payment.method} onChange={(e) => setPayment({ ...payment, kind, method: e.target.value })}>
          {PAYMENT_METHODS.map((m) => <option key={m}>{m}</option>)}
        </select>
      </Field>
      <Field label="Reference">
        <input className={inputClass} value={payment.reference} placeholder="Txn ID" onChange={(e) => setPayment({ ...payment, kind, reference: e.target.value })} />
      </Field>
      <Button
        variant="secondary"
        icon={Plus}
        disabled={!(payment.kind === kind && Number(payment.amount) > 0)}
        onClick={async () => {
          if (await call('addPipelinePayment', { candidate_id: c.id, ...payment, kind, currency: c.currency }, 'Payment recorded')) {
            setPayment((p) => ({ ...p, amount: '', reference: '' }));
          }
        }}
      >
        <span className="whitespace-nowrap">Add payment</span>
      </Button>
    </div>
  );

  const stageIndex = FLOW.indexOf(c.stage);
  const reached = (s) => c.stage === 'COMPLETED' || c.stage === 'DROPPED' || stageIndex >= FLOW.indexOf(s);

  return createPortal(
    <div className="fixed inset-0 z-[60] flex justify-end" role="dialog" aria-modal="true" aria-label={`Candidate ${c.name}`}>
      <div className="absolute inset-0 bg-slate-900/40" onClick={onClose} />
      <div className="relative w-full max-w-3xl h-full bg-slate-50 dark:bg-slate-950 shadow-xl flex flex-col">
        {/* Header */}
        <div className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-5 py-4 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-lg font-semibold text-slate-900 dark:text-white truncate">{c.name}</h2>
                <StageBadge stage={c.stage} />
              </div>
              <p className="text-sm text-slate-500 mt-0.5">
                {[c.job_role, c.visa, c.recruiter_name && `Recruiter: ${c.recruiter_name}`].filter(Boolean).join(' · ') || 'No role entered'}
              </p>
              {c.assigned_to_me && <Badge tone="brand" className="mt-1.5">Assigned to you</Badge>}
            </div>
            <button type="button" onClick={onClose} className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer" aria-label="Close">
              <X size={18} />
            </button>
          </div>
          <AssigneesPicker
            assignees={data.assignees || []}
            history={data.assign_history || []}
            staff={recruiters}
            canManage={canManage}
            onSave={(ids) => call('setCandidateAssignees', { pipeline_id: c.id, user_ids: ids })}
          />
          <Stepper stage={c.stage} />
          {c.stage === 'DROPPED' && c.drop_reason && (
            <p className="text-sm text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-950/40 rounded-md px-3 py-2">Dropped: {c.drop_reason}</p>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* 1. Sales */}
          <Section title="Candidate details" step={1} active={c.stage === 'SALES'} locked={!editable('name')}>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Full name"><input className={inputClass} value={form.name || ''} onChange={set('name')} disabled={!editable('name')} /></Field>
              <Field label="Job role"><input className={inputClass} value={form.job_role || ''} onChange={set('job_role')} disabled={!editable('job_role')} placeholder="e.g. Java Developer" /></Field>
              <Field label="Phone"><input className={inputClass} value={form.phone || ''} onChange={set('phone')} disabled={!editable('phone')} /></Field>
              <Field label="Email"><input className={inputClass} type="email" value={form.email || ''} onChange={set('email')} disabled={!editable('email')} /></Field>
              <Field label="Visa">
                <select className={inputClass} value={form.visa || ''} onChange={set('visa')} disabled={!editable('visa')}>
                  <option value="">—</option>
                  {VISAS.map((v) => <option key={v}>{v}</option>)}
                </select>
              </Field>
              <Field label="Location"><input className={inputClass} value={form.location || ''} onChange={set('location')} disabled={!editable('location')} placeholder="City, State" /></Field>
              <Field label="LinkedIn profile" className="sm:col-span-2">
                <div className="flex items-center gap-2">
                  <input className={inputClass} value={form.linkedin_url || ''} onChange={set('linkedin_url')} disabled={!editable('linkedin_url')} placeholder="https://linkedin.com/in/…" />
                  {/^https?:\/\//i.test(c.linkedin_url || '') && (
                    <a className="shrink-0 inline-flex items-center gap-1 text-sm text-brand-700 dark:text-brand-300 hover:underline" href={c.linkedin_url} target="_blank" rel="noreferrer noopener">
                      Open <ExternalLink size={14} />
                    </a>
                  )}
                </div>
              </Field>
              <Field label="Skills" className="sm:col-span-2">
                <input className={inputClass} value={form.skills || ''} onChange={set('skills')} disabled={!editable('skills')} placeholder="e.g. Java, Spring Boot, AWS" />
              </Field>
              <Field label="Notes" className="sm:col-span-2">
                <textarea className={inputClass} rows={2} value={form.notes || ''} onChange={set('notes')} disabled={!editable('notes')} />
              </Field>
            </div>
            {(editable('name') || editable('notes')) && (
              <div className="flex justify-end">
                <Button variant="secondary" disabled={saving} onClick={() => save(['name', 'job_role', 'phone', 'email', 'visa', 'location', 'linkedin_url', 'skills', 'notes'])}>Save details</Button>
              </div>
            )}
            {data.sales_lead && (
              <dl className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-2 pt-3 border-t border-slate-200 dark:border-slate-800 text-sm">
                {[
                  ['Lead date', data.sales_lead.lead_date],
                  ['Month', data.sales_lead.month],
                  ['Lead by', data.sales_lead.lead_by],
                  ['Call by', data.sales_lead.call_by],
                  ['LinkedIn account used', data.sales_lead.linkedin_id],
                  ['Feedback', data.sales_lead.feedback],
                  ['Amount quoted', data.sales_lead.amount],
                  ['Added on', formatDate(c.date_created)],
                ].filter(([, v]) => v).map(([k, v]) => (
                  <div key={k} className="min-w-0">
                    <dt className="text-xs text-slate-500">{k}</dt>
                    <dd className="text-slate-900 dark:text-white truncate" title={String(v)}>{v}</dd>
                  </div>
                ))}
              </dl>
            )}
          </Section>

          <Section title="Documents from the candidate">
            <CandidateDocs pipelineId={c.id} />
          </Section>

          {/* 2. Compliance */}
          {reached('COMPLIANCE') && (
            <Section title="Compliance — deal and agreement" step={2} active={c.stage === 'COMPLIANCE'} locked={!editable('deal_amount')}>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <Field label="Deal amount">
                  <input className={inputClass} type="number" min="0" step="0.01" value={form.deal_amount ?? ''} onChange={set('deal_amount')} disabled={!editable('deal_amount')} />
                </Field>
                <Field label="Currency">
                  <select className={inputClass} value={form.currency || 'USD'} onChange={set('currency')} disabled={!editable('currency')}>
                    {['USD', 'INR', 'CAD', 'GBP', 'EUR'].map((x) => <option key={x}>{x}</option>)}
                  </select>
                </Field>
                <Field label="Agreement signed on">
                  <input className={inputClass} type="date" value={form.agreement_signed_on || ''} onChange={set('agreement_signed_on')} disabled={!editable('agreement_signed_on')} />
                </Field>
              </div>
              <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
                <input type="checkbox" className="rounded border-slate-300 text-brand-600 focus:ring-brand-500" checked={Number(form.agreement_signed) === 1}
                  onChange={set('agreement_signed')} disabled={!editable('agreement_signed')} />
                Candidate has signed the service agreement
              </label>
              {editable('deal_amount') && (
                <div className="flex justify-end">
                  <Button variant="secondary" disabled={saving} onClick={() => save(['deal_amount', 'currency', 'agreement_signed', 'agreement_signed_on'])}>Save deal</Button>
                </div>
              )}
              <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
                <div className="flex items-center justify-between mb-2">
                  <h4 className="text-sm font-medium text-slate-900 dark:text-white">Fee payments</h4>
                  <span className="text-sm tabular-nums text-slate-600 dark:text-slate-300">
                    Paid {formatMoney(c.upfront_paid, c.currency)}{c.deal_amount ? ` of ${formatMoney(c.deal_amount, c.currency)}` : ''}
                  </span>
                </div>
                {renderPaymentTable(upfrontPayments)}
                {canPay && renderPaymentForm('UPFRONT')}
                {canPay && <PayLinksPanel candidate={c} kind="UPFRONT" onPaid={() => { load(); onChanged?.(); }} />}
              </div>
            </Section>
          )}

          {/* 3. Resume */}
          {(reached('RESUME') || form.resume_url) && (
            <Section title="Resume" step={3} active={c.stage === 'RESUME'} locked={!editable('resume_url')}>
              {form.resume_url ? (
                <div className="flex items-center justify-between gap-3 rounded-md border border-slate-200 dark:border-slate-800 px-3 py-2">
                  <span className="text-sm text-slate-700 dark:text-slate-200 truncate">{form.resume_name || 'Resume'}</span>
                  <div className="flex items-center gap-2 shrink-0">
                    {String(form.resume_url).startsWith('http') ? (
                      <a className="inline-flex items-center gap-1 text-sm text-brand-700 dark:text-brand-300 hover:underline" href={form.resume_url} target="_blank" rel="noreferrer">
                        Open <ExternalLink size={14} />
                      </a>
                    ) : (
                      <a className="inline-flex items-center gap-1 text-sm text-brand-700 dark:text-brand-300 hover:underline" href={form.resume_url} download={form.resume_name || 'resume'}>
                        Download <Download size={14} />
                      </a>
                    )}
                  </div>
                </div>
              ) : (
                <p className="text-sm text-slate-500">No resume uploaded yet.</p>
              )}
              {editable('resume_url') && (
                <div className="flex flex-col sm:flex-row gap-2 sm:items-end">
                  <label className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 cursor-pointer">
                    <Upload size={16} aria-hidden="true" /> Choose file
                    <input type="file" className="sr-only" accept=".pdf,.doc,.docx" onChange={onResumeFile} />
                  </label>
                  <Field label="…or paste a link" className="flex-1">
                    <input className={inputClass} placeholder="https://drive.google.com/…"
                      value={String(form.resume_url || '').startsWith('http') ? form.resume_url : ''}
                      onChange={(e) => setForm((f) => ({ ...f, resume_url: e.target.value, resume_name: f.resume_name || 'Resume link' }))} />
                  </Field>
                  <Button variant="secondary" disabled={saving} onClick={() => save(['resume_url', 'resume_name'])}>Save resume</Button>
                </div>
              )}
            </Section>
          )}

          {/* the CV Claude reads in Auto Apply */}
          {canUseAutoApply() && <CandidateCv candidateId={c.id} />}

          {/* 4. Marketing */}
          {reached('MARKETING') && (
            <Section
              title="Marketing"
              step={4}
              active={c.stage === 'MARKETING'}
              locked={!editable('marketing_email')}
              right={canManage && (
                <select
                  className={`${inputClass} w-48 py-1`}
                  value={c.recruiter_id || ''}
                  onChange={(e) => call('assignRecruiter', { id: c.id, recruiter_id: e.target.value || null })}
                  aria-label="Assign recruiter"
                >
                  <option value="">Assign recruiter…</option>
                  {recruiters.map((r) => <option key={r.id} value={r.id}>{r.name || r.username}{r.team === 'MARKETING' ? '' : ' (no Marketing dept)'}</option>)}
                </select>
              )}
            >
              {!c.recruiter_id && <p className="text-sm text-amber-700 dark:text-amber-400">No recruiter assigned yet{canManage ? ' — choose one above.' : '.'}</p>}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field label="Marketing email" hint="The new email created for marketing. Do not store passwords here.">
                  <input className={inputClass} type="email" value={form.marketing_email || ''} onChange={set('marketing_email')} disabled={!editable('marketing_email')} />
                </Field>
                <Field label="LinkedIn profile used for marketing">
                  <input className={inputClass} value={form.linkedin_url || ''} onChange={set('linkedin_url')} disabled={!editable('linkedin_url')} />
                </Field>
              </div>
              <fieldset>
                <legend className="text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">Job portals set up</legend>
                <div className="flex flex-wrap gap-2">
                  {(data.portals || []).map((p) => {
                    const on = (form.portals || []).includes(p);
                    return (
                      <button key={p} type="button" disabled={!editable('portals')} onClick={() => togglePortal(p)}
                        className={`px-2.5 py-1 rounded-md text-sm border transition-colors ${on
                          ? 'border-brand-500 bg-brand-50 text-brand-700 dark:bg-brand-950 dark:text-brand-300'
                          : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'} ${editable('portals') ? 'cursor-pointer hover:border-brand-400' : 'cursor-default opacity-80'}`}
                        aria-pressed={on}
                      >
                        {on && <Check size={12} className="inline mr-1 -mt-0.5" aria-hidden="true" />}{p}
                      </button>
                    );
                  })}
                </div>
              </fieldset>
              {editable('marketing_email') && (
                <div className="flex justify-end">
                  <Button variant="secondary" disabled={saving} onClick={() => save(['marketing_email', 'linkedin_url', 'portals'])}>Save marketing setup</Button>
                </div>
              )}

              <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
                <h4 className="text-sm font-medium text-slate-900 dark:text-white mb-2">Job submissions ({data.submissions.length})</h4>
                {data.submissions.length === 0 ? <p className="text-sm text-slate-500">No submissions logged yet.</p> : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="text-left text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800">
                          <th className="py-1.5 font-medium">Date</th><th className="py-1.5 font-medium">Portal</th>
                          <th className="py-1.5 font-medium">Client / job</th><th className="py-1.5 font-medium">Rate</th><th className="py-1.5 font-medium">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {data.submissions.map((s) => (
                          <tr key={s.id}>
                            <td className="py-1.5 whitespace-nowrap">{formatDate(s.submission_date || s.date_created)}</td>
                            <td className="py-1.5">{s.platform}</td>
                            <td className="py-1.5">{[s.client_name, s.job_title].filter(Boolean).join(' — ') || '—'}</td>
                            <td className="py-1.5">{s.rate || '—'}</td>
                            <td className="py-1.5"><Badge tone={s.status === 'OFFER' ? 'green' : s.status === 'REJECTED' ? 'red' : s.status === 'INTERVIEW' ? 'blue' : 'neutral'}>{s.status}</Badge></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                {(canManage || (canWork && c.stage === 'MARKETING')) && (
                  <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 items-end pt-3">
                    <Field label="Portal">
                      <select className={inputClass} value={submission.platform} onChange={(e) => setSubmission({ ...submission, platform: e.target.value })}>
                        {(data.portals || []).map((p) => <option key={p}>{p}</option>)}
                        <option>Vendor email</option><option>Other</option>
                      </select>
                    </Field>
                    <Field label="Client"><input className={inputClass} value={submission.client_name} onChange={(e) => setSubmission({ ...submission, client_name: e.target.value })} /></Field>
                    <Field label="Job title"><input className={inputClass} value={submission.job_title} onChange={(e) => setSubmission({ ...submission, job_title: e.target.value })} /></Field>
                    <Field label="Rate"><input className={inputClass} value={submission.rate} placeholder="$60/hr" onChange={(e) => setSubmission({ ...submission, rate: e.target.value })} /></Field>
                    <Field label="Status">
                      <select className={inputClass} value={submission.status} onChange={(e) => setSubmission({ ...submission, status: e.target.value })}>
                        {SUBMISSION_STATUSES.map((s) => <option key={s}>{s}</option>)}
                      </select>
                    </Field>
                    <Button variant="secondary" icon={Plus} onClick={async () => {
                      if (await call('addPipelineSubmission', { candidate_id: c.id, ...submission }, 'Submission logged')) {
                        setSubmission((s) => ({ ...s, client_name: '', job_title: '', job_url: '', rate: '' }));
                      }
                    }}>Log</Button>
                  </div>
                )}
              </div>
            </Section>
          )}

          {/* 5. Placement */}
          {reached('MARKETING') && (
            <Section title="Placement" step={5} active={c.stage === 'PLACED'} locked={!editable('placement_client') && !editable('placement_percent')}>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field label="Client company"><input className={inputClass} value={form.placement_client || ''} onChange={set('placement_client')} disabled={!editable('placement_client')} /></Field>
                <Field label="Job title"><input className={inputClass} value={form.placement_job_title || ''} onChange={set('placement_job_title')} disabled={!editable('placement_job_title')} /></Field>
                <Field label="Start date"><input className={inputClass} type="date" value={form.placement_start_date || ''} onChange={set('placement_start_date')} disabled={!editable('placement_start_date')} /></Field>
                <div className="grid grid-cols-2 gap-2">
                  <Field label="Salary / rate"><input className={inputClass} type="number" min="0" value={form.placement_salary ?? ''} onChange={set('placement_salary')} disabled={!editable('placement_salary')} /></Field>
                  <Field label="Per">
                    <select className={inputClass} value={form.placement_salary_basis || 'YEARLY'} onChange={set('placement_salary_basis')} disabled={!editable('placement_salary_basis')}>
                      <option value="YEARLY">Year</option><option value="MONTHLY">Month</option><option value="HOURLY">Hour</option>
                    </select>
                  </Field>
                </div>
              </div>
              {reached('PLACED') && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <Field label="Placement fee %"><input className={inputClass} type="number" min="0" max="100" step="0.1" value={form.placement_percent ?? ''} onChange={set('placement_percent')} disabled={!editable('placement_percent')} /></Field>
                  <Field label="Expected fee">
                    <div className="px-3 py-2 text-sm tabular-nums text-slate-900 dark:text-white">{expectedFee !== null ? formatMoney(expectedFee, c.currency) : '—'}</div>
                  </Field>
                  <Field label="Agreement signed on">
                    <input className={inputClass} type="date" value={form.placement_agreement_signed_on || ''} onChange={set('placement_agreement_signed_on')} disabled={!editable('placement_agreement_signed_on')} />
                  </Field>
                  <label className="sm:col-span-3 flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
                    <input type="checkbox" className="rounded border-slate-300 text-brand-600 focus:ring-brand-500" checked={Number(form.placement_agreement_signed) === 1}
                      onChange={set('placement_agreement_signed')} disabled={!editable('placement_agreement_signed')} />
                    Candidate has signed the placement (percentage) agreement
                  </label>
                </div>
              )}
              {(editable('placement_client') || editable('placement_percent')) && (
                <div className="flex justify-end">
                  <Button variant="secondary" disabled={saving} onClick={() => save(['placement_client', 'placement_job_title', 'placement_start_date', 'placement_salary', 'placement_salary_basis', 'placement_percent', 'placement_agreement_signed', 'placement_agreement_signed_on'])}>Save placement</Button>
                </div>
              )}
              {reached('PLACED') && (
                <>
                  <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
                    <div className="flex items-center justify-between mb-2">
                      <h4 className="text-sm font-medium text-slate-900 dark:text-white">Placement fee payments</h4>
                      <span className="text-sm tabular-nums text-slate-600 dark:text-slate-300">
                        Paid {formatMoney(c.placement_paid, c.currency)}{expectedFee ? ` of ${formatMoney(expectedFee, c.currency)}` : ''}
                      </span>
                    </div>
                    {renderPaymentTable(placementPayments)}
                    {canPay && renderPaymentForm('PLACEMENT')}
                {canPay && <PayLinksPanel candidate={c} kind="PLACEMENT" onPaid={() => { load(); onChanged?.(); }} />}
                  </div>
                  {bgc && (
                    <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
                      <h4 className="text-sm font-medium text-slate-900 dark:text-white mb-2">Background check</h4>
                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                        {[['status', 'Overall'], ['employment_check', 'Employment'], ['education_check', 'Education'], ['identity_check', 'Identity'], ['criminal_check', 'Criminal']].map(([k, label]) => (
                          <Field key={k} label={label}>
                            <select className={inputClass} value={bgc[k] || 'PENDING'} disabled={!canBgc} onChange={(e) => setBgc({ ...bgc, [k]: e.target.value })}>
                              {BGC_STATUSES.map((s) => <option key={s} value={s}>{s.replace('_', ' ').toLowerCase()}</option>)}
                            </select>
                          </Field>
                        ))}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mt-2 items-end">
                        <Field label="Vendor"><input className={inputClass} value={bgc.vendor || ''} disabled={!canBgc} onChange={(e) => setBgc({ ...bgc, vendor: e.target.value })} placeholder="e.g. Checkr" /></Field>
                        <Field label="Notes" className="sm:col-span-2"><input className={inputClass} value={bgc.notes || ''} disabled={!canBgc} onChange={(e) => setBgc({ ...bgc, notes: e.target.value })} /></Field>
                      </div>
                      {canBgc && (
                        <div className="flex justify-end mt-2">
                          <Button variant="secondary" onClick={() => call('savePipelineBgc', { candidate_id: c.id, ...bgc }, 'Background check saved')}>Save background check</Button>
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}
            </Section>
          )}

          {/* Timeline */}
          <section className="border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900">
            <header className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Timeline</h3>
            </header>
            <ol className="p-4 space-y-3">
              {data.events.map((e) => (
                <li key={e.id} className="flex gap-3 text-sm">
                  <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-slate-400 shrink-0" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="text-slate-800 dark:text-slate-200">
                      {e.event === 'MOVED' || e.event === 'DROPPED'
                        ? <>Moved {e.from_stage ? <>from <b className="font-medium">{stageById(e.from_stage).label}</b> </> : ''}to <b className="font-medium">{stageById(e.to_stage).label}</b></>
                        : e.event === 'CREATED' ? 'Added to the pipeline'
                          : (e.note || e.event.replace(/_/g, ' ').toLowerCase())}
                      {(e.event === 'MOVED' || e.event === 'DROPPED' || e.event === 'CREATED') && e.note ? <span className="text-slate-500"> — {e.note}</span> : null}
                    </p>
                    <p className="text-xs text-slate-500">{e.user_name || 'System'} · {formatDateTime(e.date_created)}</p>
                  </div>
                </li>
              ))}
            </ol>
          </section>
        </div>

        {/* Footer actions */}
        <div className="bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 px-5 py-3 space-y-2">
          {showDrop ? (
            <div className="flex flex-col sm:flex-row gap-2">
              <input className={inputClass} autoFocus placeholder="Reason for dropping (required)" value={dropReason} onChange={(e) => setDropReason(e.target.value)} />
              <div className="flex gap-2 shrink-0">
                <Button variant="ghost" onClick={() => setShowDrop(false)}>Cancel</Button>
                <Button variant="danger" icon={Ban} disabled={!dropReason.trim() || moving} onClick={() => move('DROPPED', dropReason)}>Drop candidate</Button>
              </div>
            </div>
          ) : (
            <>
              {next && canWork && checklist.length > 0 && (
                <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
                  {checklist.map((x) => (
                    <li key={x.label} className={x.ok ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-500'}>
                      {x.ok ? <Check size={12} className="inline -mt-0.5 mr-1" aria-hidden="true" /> : <Circle size={8} className="inline -mt-0.5 mr-1.5" aria-hidden="true" />}
                      {x.label}
                    </li>
                  ))}
                </ul>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex gap-2">
                  {canManage && prev && !['DROPPED', 'COMPLETED'].includes(c.stage) && (
                    <Button variant="ghost" icon={ArrowLeft} disabled={moving} onClick={() => move(prev, 'Sent back')}>Back to {stageById(prev).label}</Button>
                  )}
                  {canManage && !['DROPPED', 'COMPLETED'].includes(c.stage) && (
                    <Button variant="ghost" icon={Ban} onClick={() => setShowDrop(true)}>Drop</Button>
                  )}
                  {canManage && ['DROPPED', 'COMPLETED'].includes(c.stage) && (
                    <Button variant="secondary" icon={RotateCcw} disabled={moving} onClick={() => move('SALES', 'Reopened')}>Reopen in Sales</Button>
                  )}
                </div>
                {next && canWork && !['DROPPED', 'COMPLETED'].includes(c.stage) && (
                  <Button variant="primary" disabled={moving || !ready} onClick={() => move(next)} title={ready ? '' : 'Complete the checklist first'}>
                    {next === 'COMPLETED' ? 'Mark journey complete' : `Send to ${stageById(next).label}`}
                    <ArrowRight size={16} aria-hidden="true" />
                  </Button>
                )}
                {!canWork && !['DROPPED', 'COMPLETED'].includes(c.stage) && (
                  <span className="text-sm text-slate-500">Waiting on the {stageById(c.stage).label} step.</span>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
