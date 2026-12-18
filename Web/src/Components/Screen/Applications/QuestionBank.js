import React, { useState, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { Plus, Search, BookOpen, X, Trash2 } from 'lucide-react';
import Backend from '../../Backend/Backend';
import { useToast } from '../../context/ToastContext';
import { Button, Card, Badge, Field, EmptyState, inputClass } from '../../Utils/ui';
import { getCurrentUserType, isManagementType } from '../../Utils/roles';

// Placeholders the answer can use; they are filled from each candidate's profile
const PLACEHOLDERS = ['needs_sponsorship', 'work_authorized', 'authorized_without_sponsorship', 'us_person', 'years_experience', 'expected_salary_annual',
  'expected_salary_hourly', 'willing_to_relocate', 'remote_ok', 'hybrid_ok', 'onsite_ok', 'highest_degree', 'latest_university', 'current_employer',
  'notice_period', 'availability', 'travel_percent', 'city', 'state', 'location', 'full_name', 'linkedin_url'];

/** The answers the extension uses for screening questions. Management edits; everyone can read. */
export default function QuestionBank() {
  const toast = useToast();
  const canEdit = isManagementType(getCurrentUserType());
  const [rows, setRows] = useState([]);
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState(null);

  const load = useCallback(async () => {
    const backend = await new Backend().init();
    const res = await backend.call('getAnswerBank');
    if (res?.error === 'False') setRows(res.data || []);
    else toast.error(res?.message || 'Could not load the question bank');
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { load(); }, [load]);

  const q = search.trim().toLowerCase();
  const list = q ? rows.filter((r) => [r.question, r.answer, r.category, r.keywords].some((v) => String(v || '').toLowerCase().includes(q))) : rows;
  const groups = list.reduce((acc, r) => ((acc[r.category] = acc[r.category] || []).push(r), acc), {});

  return (
    <Card>
      <div className="flex flex-col sm:flex-row sm:items-center gap-2 p-3 border-b border-slate-200 dark:border-slate-800">
        <p className="text-sm text-slate-600 dark:text-slate-400 flex-1">
          When a question matches the keywords, the assistant fills the answer. <code className="text-xs">{'{placeholders}'}</code> come from the candidate profile.
        </p>
        <div className="relative w-full sm:w-56">
          <Search size={15} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input type="search" className={`${inputClass} pl-8`} placeholder="Search questions…" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search questions" />
        </div>
        {canEdit && <Button variant="primary" icon={Plus} onClick={() => setEditing({ category: 'General', priority: 50, keywords: '', question: '', answer: '', active: 1 })}>Add question</Button>}
      </div>
      {list.length === 0 ? (
        <EmptyState icon={BookOpen} title="No questions" />
      ) : (
        <div className="divide-y divide-slate-200 dark:divide-slate-800">
          {Object.entries(groups).map(([cat, items]) => (
            <section key={cat} className="p-3">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-2">{cat} <span className="font-normal">({items.length})</span></h3>
              <ul className="space-y-1">
                {items.map((r) => (
                  <li key={r.id}>
                    <button type="button" disabled={!canEdit} onClick={() => setEditing(r)}
                      className="w-full text-left grid grid-cols-1 sm:grid-cols-5 gap-1 sm:gap-3 px-2 py-2 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800/50 disabled:cursor-default disabled:hover:bg-transparent">
                      <span className="sm:col-span-3 text-sm text-slate-700 dark:text-slate-300">
                        {r.question || r.keywords}
                        {!Number(r.active) && <Badge className="ml-2">Off</Badge>}
                      </span>
                      <span className="sm:col-span-2 text-sm font-medium text-slate-900 dark:text-white break-words">{r.answer}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
      {editing && <AnswerEditor entry={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />}
    </Card>
  );
}

function AnswerEditor({ entry, onClose, onSaved }) {
  const toast = useToast();
  const [form, setForm] = useState({ ...entry });
  const [test, setTest] = useState('');
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.type === 'checkbox' ? (e.target.checked ? 1 : 0) : e.target.value }));

  let matches = null;
  if (test.trim() && form.keywords) {
    // Same rule as the extension: each keyword must start a word
    try { matches = new RegExp(`(?<![a-z0-9])(?:${form.keywords})`, 'i').test(test); } catch (e) { matches = 'bad'; }
  }

  const save = async () => {
    const backend = await new Backend().init();
    const res = await backend.call('saveAnswer', form);
    if (res?.error === 'False') { toast.success('Saved'); onSaved(); } else toast.error(res?.message || 'Could not save');
  };
  const remove = async () => {
    if (!window.confirm('Delete this question from the bank?')) return;
    const backend = await new Backend().init();
    const res = await backend.call('deleteAnswer', { id: form.id });
    if (res?.error === 'False') { toast.success('Deleted'); onSaved(); } else toast.error(res?.message || 'Could not delete');
  };

  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="answer-title">
      <div className="absolute inset-0 bg-slate-900/40" onClick={onClose} />
      <div className="relative w-full max-w-xl max-h-full overflow-y-auto bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800">
        <div className="flex items-center justify-between p-4 border-b border-slate-200 dark:border-slate-800">
          <h2 id="answer-title" className="text-base font-semibold text-slate-900 dark:text-white">{form.id ? 'Edit question' : 'Add question'}</h2>
          <Button variant="ghost" icon={X} onClick={onClose} aria-label="Close" />
        </div>
        <div className="p-4 space-y-3">
          <div className="grid grid-cols-3 gap-3">
            <Field label="Category" className="col-span-2"><input className={inputClass} value={form.category} onChange={set('category')} /></Field>
            <Field label="Priority" hint="Higher wins"><input type="number" className={inputClass} value={form.priority} onChange={set('priority')} /></Field>
          </div>
          <Field label="Example question"><input className={inputClass} value={form.question || ''} onChange={set('question')} placeholder="Are you willing to relocate?" /></Field>
          <Field label="Keywords" hint="Words that must appear. Separate options with |, e.g. relocat|move to"><input className={`${inputClass} font-mono text-xs`} value={form.keywords} onChange={set('keywords')} /></Field>
          <Field label="Answer" hint={`Use placeholders like {needs_sponsorship}. Available: ${PLACEHOLDERS.join(', ')}`}>
            <textarea rows={2} className={inputClass} value={form.answer} onChange={set('answer')} />
          </Field>
          <Field label="Try a question">
            <input className={inputClass} value={test} onChange={(e) => setTest(e.target.value)} placeholder="Paste a question from a job site" />
            {matches !== null && (
              <span className={`block text-xs mt-1 ${matches === true ? 'text-emerald-700' : 'text-red-600'}`}>
                {matches === 'bad' ? 'Keywords are not valid' : matches ? 'Matches — this answer will be used' : 'Does not match'}
              </span>
            )}
          </Field>
          <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
            <input type="checkbox" checked={!!Number(form.active)} onChange={set('active')} /> Active
          </label>
        </div>
        <div className="flex items-center gap-2 p-3 border-t border-slate-200 dark:border-slate-800">
          {form.id && <Button variant="danger" icon={Trash2} onClick={remove}>Delete</Button>}
          <div className="flex-1" />
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={save}>Save</Button>
        </div>
      </div>
    </div>,
    document.body
  );
}
