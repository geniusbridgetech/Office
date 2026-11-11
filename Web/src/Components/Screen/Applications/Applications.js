import React, { useState } from 'react';
import { ClipboardList, UserCog, BookOpen, Puzzle, Sparkles } from 'lucide-react';
import { PageHeader } from '../../Utils/ui';
import ApplicationRecords from './ApplicationRecords';
import ApplyProfiles from './ApplyProfiles';
import QuestionBank from './QuestionBank';
import ExtensionSetup from './ExtensionSetup';
import AiSettings from './AiSettings';
import MyAiPlan from './MyAiPlan';
import { getCurrentUserType } from '../../Utils/roles';

const TABS = [
  { id: 'records', label: 'Applications', icon: ClipboardList },
  { id: 'profiles', label: 'Candidate profiles', icon: UserCog },
  { id: 'bank', label: 'Question bank', icon: BookOpen },
  { id: 'setup', label: 'Chrome extension', icon: Puzzle },
  { id: 'ai', label: 'Free / Paid (AI)', icon: Sparkles },
];

/**
 * Apply Assistant: the Chrome extension fills job applications from these profiles and the question
 * bank, the recruiter reviews and submits, and every application is recorded here.
 */
export default function Applications() {
  const isAdmin = getCurrentUserType() === 1;
  const tabs = TABS.filter((t) => !t.adminOnly || isAdmin);
  const [tab, setTab] = useState(() => {
    try { const t = localStorage.getItem('applications_tab'); return tabs.some((x) => x.id === t) ? t : 'records'; } catch (e) { return 'records'; }
  });
  const choose = (id) => {
    setTab(id);
    try { localStorage.setItem('applications_tab', id); } catch (e) { /* ignore */ }
  };

  return (
    <div className="w-full min-w-0 space-y-4">
      <PageHeader
        title="Job applications"
        subtitle="Fill applications with the GBT Apply Assistant, then track every one here."
      />
      <div className="flex items-center gap-1 overflow-x-auto no-scrollbar border-b border-slate-200 dark:border-slate-800" role="tablist">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => choose(t.id)}
            className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-2 text-sm border-b-2 -mb-px transition-colors cursor-pointer ${tab === t.id
              ? 'border-brand-600 text-brand-700 dark:text-brand-300 font-medium'
              : 'border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
          >
            <t.icon size={15} aria-hidden="true" />
            {t.label}
          </button>
        ))}
      </div>
      {tab === 'records' && <ApplicationRecords />}
      {tab === 'profiles' && <ApplyProfiles />}
      {tab === 'bank' && <QuestionBank />}
      {tab === 'setup' && <ExtensionSetup />}
      {tab === 'ai' && (isAdmin ? <div className="space-y-4"><MyAiPlan /><AiSettings /></div> : <MyAiPlan />)}
    </div>
  );
}
