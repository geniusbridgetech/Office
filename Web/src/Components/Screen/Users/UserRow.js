import React, { useCallback, useState } from 'react';
import { Smartphone, Phone, PhoneCall, MessageSquare, Mail, Edit3, ShieldCheck, ShieldAlert, CheckCircle2, IndianRupee, Share2, UserCheck, FileSignature, FileText, ClipboardList, CalendarClock, ListTodo, History } from 'lucide-react';
import UserHistoryModal from './UserHistoryModal';
import { useToast } from '../../context/ToastContext';
import { teamLabel, getCurrentUserType, isManagementType, getCurrentUserTeam } from '../../Utils/roles';
import AgreementModal from '../Agreements/AgreementModal';
import CvModal from '../Cvs/CvModal';
import CredentialFormModal from '../Credentials/CredentialFormModal';
import InterviewsModal from '../Interviews/InterviewsModal';
import TasksModal from '../Interviews/TasksModal';
import { api } from '../Office/officeCommon';
import { cloudVoiceReady } from '../../Voice/voiceApi';
import { pretty } from '../../Voice/phone';

/** How an agreement button looks: not made / draft (grey), sent and waiting (yellow), signed (green with a tick). */
const agreementState = (status) => {
  if (status === 'SIGNED') return { word: 'signed', hint: 'signed. Open the signed copy', tone: 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50' };
  if (status === 'SENT') return { word: 'sent', hint: 'sent, waiting for the signature', tone: 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/50' };
  return { word: 'agreement', hint: status === 'DRAFT' ? 'draft, not sent yet' : 'not made yet. Prepare and send it', tone: 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700' };
};

export default function UserRow({ user, onToggleStatus, onEdit, onVerify, onOpenSalary, onOpenLinkedAccounts, onAssignCandidates, onAssignStaff, canEdit = true, showRole = true, showShift = true, onAgreementsChanged, card = false }) {
  // Admin: Chat in the phone app for this person (off unless allowed)
  const [phoneChat, setPhoneChat] = useState(Number(user.phone_chat) === 1);
  const [phoneChatBusy, setPhoneChatBusy] = useState(false);
  const [cloudVoice, setCloudVoice] = useState(Number(user.cloud_voice) === 1);
  const [cloudVoiceBusy, setCloudVoiceBusy] = useState(false);
  const toast = useToast();
  const [agreementOpen, setAgreementOpen] = useState(false);
  const [finalOpen, setFinalOpen] = useState(false);
  const [cvOpen, setCvOpen] = useState(false);
  const [credOpen, setCredOpen] = useState(false);
  const [ivOpen, setIvOpen] = useState(false);
  const [taskOpen, setTaskOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const closeHistory = useCallback(() => setHistoryOpen(false), []);
  // Agreements: Compliance and management (not shown to Sales staff)
  const canAgreements = isManagementType(getCurrentUserType()) || ['COMPLIANCE'].includes(getCurrentUserTeam());
  // CVs: Compliance, the Resume team and management (not shown to Sales staff)
  const canCvs = isManagementType(getCurrentUserType()) || ['COMPLIANCE', 'RESUME'].includes(getCurrentUserTeam());
  // Credential form: Sales, Compliance, the Resume team and management
  const canCredentials = isManagementType(getCurrentUserType()) || ['SALES', 'COMPLIANCE', 'RESUME'].includes(getCurrentUserTeam());

  const getRoleBadge = (type) => {
    switch (parseInt(type)) {
      case 1:
        return (
          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/30">
            Admin
          </span>
        );
      case 2:
        return (
          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/30">
            HR
          </span>
        );
      case 3:
        return (
          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/30">
            Manager
          </span>
        );
      case 5:
        return (
          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/30">
            Candidate
          </span>
        );
      default:
        return (
          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
            User
          </span>
        );
    }
  };

  const isVerified = user.is_verified === 1 || user.is_verified === true;

  // Parse linked accounts if available
  let linkedAccounts = [];
  if (user.linked_accounts) {
    try {
      linkedAccounts = typeof user.linked_accounts === 'string' ? JSON.parse(user.linked_accounts) : user.linked_accounts;
      if (!Array.isArray(linkedAccounts)) linkedAccounts = [];
    } catch (e) {
      linkedAccounts = [];
    }
  }

  // Phone: one card per person with labelled buttons (Users.js shows cards under 768px)
  if (card) {
    const who = user.name || user.username;
    const isCand = Number(user.type) === 5;
    const active = Number(user.status) === 1;
    const me = getCurrentUserType();
    const round = 'w-10 h-10 rounded-full bg-[#3c267e]/10 text-[#3c267e] dark:bg-white/10 dark:text-white flex items-center justify-center shrink-0 cursor-pointer active:bg-[#3c267e]/20';
    const chip = 'inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border text-[13px] font-bold whitespace-nowrap cursor-pointer disabled:opacity-50';
    const plain = 'bg-white dark:bg-[#16151c] border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200';
    const onTone = 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300';
    const statusPill = `px-2.5 py-1 rounded-full text-[12px] font-black whitespace-nowrap ${active ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300' : 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400'}`;
    const dept = user.department ? (/^staff \/ user$/i.test(user.department) ? 'Recruiter' : user.department) : '';
    const facts = isCand
      ? [['Assigned to', (user.assignees || []).length ? user.assignees.map((a) => a.name).join(', ') : 'Not assigned']]
      : Number(user.type) === 6
        ? [['Number', user.calling_number ? pretty(user.calling_number) : 'None yet']]
        : [...(Number(user.type) === 4 ? [['Department', teamLabel(user.team)]] : []), ...(showShift ? [['Shift', user.shift_name ? `${user.shift_name}${user.shift_time ? ` · ${user.shift_time}` : ''}` : 'Default']] : [])];
    return (
      <article className={`rounded-2xl border bg-white dark:bg-[#1e1c26] shadow-[0_1px_2px_rgba(0,0,0,0.04)] p-4 border-slate-200/80 dark:border-slate-700/70 ${active ? '' : 'opacity-80'}`}>
        <div className="flex items-start gap-3">
          <span className="w-11 h-11 rounded-full bg-[#3c267e] text-white flex items-center justify-center text-[16px] font-black uppercase shrink-0" aria-hidden="true">{(who || 'U').charAt(0)}</span>
          <div className="flex-1 min-w-0">
            <h3 className="text-[16px] font-black text-slate-900 dark:text-white flex items-center gap-1.5 min-w-0">
              <span className="truncate">{who}</span>
              {isVerified && <CheckCircle2 size={15} className="text-emerald-500 shrink-0" aria-label="KYC verified" />}
            </h3>
            <p className="text-[13.5px] text-slate-500 truncate">@{user.username}{dept ? ` · ${dept}` : ''}</p>
          </div>
          {canEdit
            ? <button type="button" onClick={() => onToggleStatus(user.id, user.status)} className={`${statusPill} cursor-pointer`} aria-label={`${active ? 'Active' : 'Disabled'}: tap to change`}>{active ? 'Active' : 'Disabled'}</button>
            : <span className={statusPill}>{active ? 'Active' : 'Disabled'}</span>}
        </div>

        {/* contact */}
        <div className="mt-3 flex items-center gap-2">
          <div className="flex-1 min-w-0">
            <p className="text-[15px] font-bold text-slate-800 dark:text-slate-200 tabular-nums truncate">{user.mobile || 'No phone number'}</p>
            <p className="text-[13px] text-slate-500 truncate">{user.email || 'No email'}</p>
          </div>
          {user.mobile && (
            <>
              <a href={`tel:${user.mobile}`} aria-label={`Call ${who}`} className={round}><Phone size={18} /></a>
              <a href={`https://wa.me/${String(user.mobile).replace(/[^0-9]/g, '')}`} target="_blank" rel="noreferrer" aria-label="WhatsApp" className={round}><MessageSquare size={18} /></a>
            </>
          )}
          {user.email && <a href={`mailto:${user.email}`} aria-label={`Email ${who}`} className={round}><Mail size={18} /></a>}
        </div>

        {facts.length > 0 && (
          <dl className="mt-3 grid gap-1.5 rounded-xl bg-slate-50 dark:bg-white/5 px-3 py-2.5">
            {facts.map(([k, v]) => (
              <div key={k} className="flex items-baseline gap-3">
                <dt className="text-[12.5px] font-bold text-slate-500 shrink-0">{k}</dt>
                <dd className="flex-1 min-w-0 text-right text-[14px] font-bold text-slate-800 dark:text-slate-200 truncate">{v}</dd>
              </div>
            ))}
          </dl>
        )}

        {linkedAccounts.length > 0 && (
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {linkedAccounts.map((acc, i) => (
              <span key={i} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[12px] bg-[#3c267e]/10 text-[#3c267e] dark:bg-white/10 dark:text-white">
                <span className="opacity-70">{acc.platform ? acc.platform.slice(0, 2) : 'ID'}:</span><b className="truncate max-w-[150px]">{acc.handle}</b>
              </span>
            ))}
          </div>
        )}

        {/* actions */}
        {canEdit ? (
          <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-700/70 flex flex-wrap gap-2">
            {onAssignCandidates && [2, 3, 4].includes(Number(user.type)) && active && (
              <button type="button" onClick={() => onAssignCandidates(user)} className={`${chip} border-[#3c267e]/30 bg-[#3c267e]/10 text-[#3c267e] dark:text-white dark:bg-white/10`}><UserCheck size={15} /> Assign</button>
            )}
            {onAssignStaff && isCand && (
              <button type="button" onClick={() => onAssignStaff(user)} className={`${chip} border-[#3c267e]/30 bg-[#3c267e]/10 text-[#3c267e] dark:text-white dark:bg-white/10`}><UserCheck size={15} /> Assign{(user.assignees || []).length ? ` (${user.assignees.length})` : ''}</button>
            )}
            {isCand && canAgreements && (
              <button type="button" onClick={() => setAgreementOpen(true)} className={`${chip} ${agreementState(user.joining_agreement_status).tone}`}>
                {user.joining_agreement_status === 'SIGNED' ? <CheckCircle2 size={15} /> : <FileSignature size={15} />} Joining {agreementState(user.joining_agreement_status).word}
              </button>
            )}
            {isCand && canAgreements && (
              <button type="button" onClick={() => setFinalOpen(true)} className={`${chip} ${agreementState(user.final_agreement_status).tone}`}>
                {user.final_agreement_status === 'SIGNED' ? <CheckCircle2 size={15} /> : <FileSignature size={15} />} Final {agreementState(user.final_agreement_status).word}
              </button>
            )}
            {isCand && canCvs && (
              <button type="button" onClick={() => setCvOpen(true)} className={`${chip} ${plain}`}><FileText size={15} /> CVs{user.cv_versions ? ` · v${user.cv_versions}` : ''}{user.has_original_cv ? ' ✓' : ''}</button>
            )}
            {isCand && canCredentials && (
              <button type="button" onClick={() => setCredOpen(true)} className={`${chip} ${plain}`}><ClipboardList size={15} /> Credentials</button>
            )}
            {isCand && [1, 3].includes(me) && (
              <button type="button" onClick={() => setIvOpen(true)} className={`${chip} ${plain}`}><CalendarClock size={15} /> Interviews</button>
            )}
            {isCand && [1, 3].includes(me) && (
              <button type="button" onClick={() => setTaskOpen(true)} className={`${chip} ${plain}`}><ListTodo size={15} /> Tasks</button>
            )}
            {[2, 3, 4].includes(Number(user.type)) && me === 1 && (
              <button type="button" disabled={phoneChatBusy} aria-pressed={phoneChat} className={`${chip} ${phoneChat ? onTone : plain}`}
                onClick={async () => {
                  setPhoneChatBusy(true);
                  const r = await api('setPhoneChat', { user_id: user.id, on: !phoneChat }).catch(() => null);
                  setPhoneChatBusy(false);
                  if (r?.error === 'False') { setPhoneChat(!phoneChat); toast.success(r.message); } else toast.error(r?.message || 'Could not save');
                }}><Smartphone size={15} /> Chat {phoneChat ? 'on' : 'off'}</button>
            )}
            {[1, 2, 3, 4].includes(Number(user.type)) && me === 1 && cloudVoiceReady() && (
              <button type="button" disabled={cloudVoiceBusy} aria-pressed={cloudVoice} className={`${chip} ${cloudVoice ? onTone : plain}`}
                onClick={async () => {
                  setCloudVoiceBusy(true);
                  const r = await api('setCloudVoice', { user_id: user.id, on: !cloudVoice }).catch(() => null);
                  setCloudVoiceBusy(false);
                  if (r?.error === 'False') { setCloudVoice(!cloudVoice); toast.success(r.message); } else toast.error(r?.message || 'Could not save');
                }}><PhoneCall size={15} /> Voice {cloudVoice ? 'on' : 'off'}</button>
            )}
            <button type="button" onClick={() => onOpenLinkedAccounts && onOpenLinkedAccounts(user)} className={`${chip} ${plain}`}><Share2 size={15} /> Accounts{linkedAccounts.length ? ` (${linkedAccounts.length})` : ''}</button>
            <button type="button" onClick={() => setHistoryOpen(true)} className={`${chip} ${plain}`}><History size={15} /> History</button>
            {!isCand && (
              <>
                <button type="button" onClick={() => onOpenSalary && onOpenSalary(user)} className={`${chip} ${plain}`}><IndianRupee size={15} className="text-emerald-600 dark:text-emerald-400" /> Salary</button>
                <button type="button" onClick={() => onVerify && onVerify(user)} className={`${chip} ${isVerified ? onTone : 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-200'}`}>
                  {isVerified ? <ShieldCheck size={15} /> : <ShieldAlert size={15} />} {isVerified ? 'KYC verified' : 'Verify KYC'}
                </button>
              </>
            )}
            <button type="button" onClick={() => onEdit(user)} className={`${chip} ml-auto border-[#3c267e] bg-[#3c267e] text-white`}><Edit3 size={15} /> Edit</button>
          </div>
        ) : (
          <p className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-700/70 text-[13px] font-bold text-slate-500">View only</p>
        )}

        {agreementOpen && <AgreementModal candidateUserId={user.id} title={who} onClose={() => { setAgreementOpen(false); onAgreementsChanged && onAgreementsChanged(); }} />}
        {finalOpen && <AgreementModal kind="FINAL" candidateUserId={user.id} title={who} onClose={() => { setFinalOpen(false); onAgreementsChanged && onAgreementsChanged(); }} />}
        {cvOpen && <CvModal candidateUserId={user.id} title={who} onClose={() => { setCvOpen(false); onAgreementsChanged && onAgreementsChanged(); }} />}
        {credOpen && <CredentialFormModal candidateUserId={user.id} title={who} onClose={() => setCredOpen(false)} />}
        {ivOpen && <InterviewsModal candidate={{ id: user.id, name: who }} onClose={() => setIvOpen(false)} />}
        {taskOpen && <TasksModal candidate={{ id: user.id, name: who }} onClose={() => setTaskOpen(false)} />}
        {historyOpen && <UserHistoryModal user={user} onClose={closeHistory} />}
      </article>
    );
  }

  return (
    <tr className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
      {/* User Info */}
      <td className="py-1.5 px-3">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-lg bg-purple-600 text-white flex items-center justify-center font-bold text-[10px] uppercase shrink-0">
            {user.name ? user.name.charAt(0) : user.username ? user.username.charAt(0) : 'U'}
          </div>
          <div>
            <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <span>{user.name || user.username}</span>
              {isVerified && (
                <CheckCircle2 size={12} className="text-emerald-500 shrink-0" title="KYC Verified" />
              )}
            </div>
            <div className="text-[10px] text-purple-600 dark:text-purple-400 font-mono font-semibold flex items-center gap-1">
              <span>@{user.username}</span>
              {user.department && <span className="text-slate-400">• {/^staff \/ user$/i.test(user.department) ? 'Recruiter' : user.department}</span>}
            </div>

            {/* Linked Accounts Pills */}
            <div className={`flex flex-wrap items-center gap-1 ${linkedAccounts.length ? 'mt-1' : ''}`}>
              {linkedAccounts.length > 0 ? (
                linkedAccounts.map((acc, i) => (
                  canEdit ? (
                    <button
                      key={i}
                      type="button"
                      onClick={() => onOpenLinkedAccounts && onOpenLinkedAccounts(user)}
                      className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded text-[9.5px] font-mono bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800 hover:bg-purple-100 dark:hover:bg-purple-900/60 transition-colors cursor-pointer"
                      title={`Click to manage: ${acc.platform} (${acc.handle})`}
                    >
                      <span className="font-semibold text-slate-500">{acc.platform ? acc.platform.slice(0, 2) : 'ID'}:</span>
                      <span className="font-bold">{acc.handle}</span>
                    </button>
                  ) : (
                    <span
                      key={i}
                      className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded text-[9.5px] font-mono bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700"
                    >
                      <span className="font-semibold text-slate-400">{acc.platform ? acc.platform.slice(0, 2) : 'ID'}:</span>
                      <span className="font-bold">{acc.handle}</span>
                    </span>
                  )
                ))
              ) : null}
            </div>
          </div>
        </div>
      </td>

      {/* Role (hidden when the tab already says it) */}
      {showRole && (
        <td className="py-1.5 px-3">
          {getRoleBadge(user.type)}
        </td>
      )}

      {/* Contact Info */}
      <td className="py-1.5 px-3">
        <div className="text-slate-800 dark:text-slate-200 font-medium text-[11px]">{user.mobile || 'N/A'}</div>
        <div className="text-[10px] text-slate-400 truncate max-w-[140px]">{user.email || 'N/A'}</div>
      </td>

      {/* Department (pipeline step this user works) */}
      <td className="py-1.5 px-3 text-[11px] text-slate-600 dark:text-slate-300">
        {Number(user.type) === 5 ? (
          (user.assignees || []).length ? (
            <div className="max-w-[180px]" title={user.assignees.map((a) => a.name).join(', ')}>
              <div className="text-[10px] text-slate-400">Assigned to</div>
              <div className="font-semibold text-slate-700 dark:text-slate-200 truncate">{user.assignees.map((a) => a.name).join(', ')}</div>
            </div>
          ) : <span className="text-slate-400">Not assigned</span>
        ) : Number(user.type) === 6 ? (
          // Calling user: the one company number they call from and answer
          <div title="Calls only from this number and answers only its calls">
            <div className="text-[10px] text-slate-400">Number</div>
            <div className="font-semibold font-mono text-slate-700 dark:text-slate-200 whitespace-nowrap">{user.calling_number ? pretty(user.calling_number) : <span className="text-red-600 font-sans">None yet</span>}</div>
          </div>
        ) : Number(user.type) === 4 ? teamLabel(user.team) : '—'}
      </td>
      {showShift && (
      <td className="py-1.5 px-3 text-[11px]">
        {Number(user.type) === 5 ? <span className="text-slate-400">—</span>
          : user.shift_name ? (
            <div>
              <div className="font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap">{user.shift_name}</div>
              {user.shift_time && <div className="text-slate-400 font-mono whitespace-nowrap">{user.shift_time}</div>}
            </div>
          ) : <span className="text-slate-400">Default</span>}
      </td>
      )}

      {/* Status Toggle */}
      <td className="py-1.5 px-3">
        {canEdit ? (
          <button
            onClick={() => onToggleStatus(user.id, user.status)}
            className={`px-2 py-0.5 rounded-full text-[10px] font-bold border transition-all cursor-pointer ${user.status === 1
              ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
              : 'bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-300 dark:border-slate-700'
              }`}
          >
            {user.status === 1 ? 'Active' : 'Disabled'}
          </button>
        ) : (
          <span
            className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold border ${user.status === 1
              ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
              : 'bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-300 dark:border-slate-700'
              }`}
          >
            {user.status === 1 ? 'Active' : 'Disabled'}
          </span>
        )}
      </td>

      {/* Direct Contact Actions */}
      <td className="py-1.5 px-3">
        <div className="flex items-center gap-1.5">
          {user.mobile && (
            <>
              <button
                onClick={() => toast.info(`Calling ${user.name || user.username} (${user.mobile})`)}
                className="p-1 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-emerald-500 hover:text-white transition-colors cursor-pointer"
                title="Call User"
              >
                <Phone size={11} />
              </button>
              <button
                onClick={() => toast.info(`WhatsApp chat opened for ${user.mobile}`)}
                className="p-1 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-emerald-500 hover:text-white transition-colors cursor-pointer"
                title="WhatsApp"
              >
                <MessageSquare size={11} />
              </button>
            </>
          )}
          {user.email && (
            <button
              onClick={() => toast.info(`Sending email to ${user.email}`)}
              className="p-1 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-blue-500 hover:text-white transition-colors cursor-pointer"
              title="Email User"
            >
              <Mail size={11} />
            </button>
          )}
        </div>
      </td>

      {/* Action Controls */}
      <td className="py-1.5 px-3 text-right">
        {canEdit ? (
          <div className="flex items-center justify-end gap-1">
            {/* Assign pipeline candidates to this staff member (HR, Manager, User; active only) */}
            {onAssignCandidates && [2, 3, 4].includes(Number(user.type)) && Number(user.status) === 1 && (
              <button
                onClick={() => onAssignCandidates(user)}
                className="flex items-center gap-1 px-1.5 py-1 rounded text-[10px] font-bold text-purple-700 dark:text-purple-300 bg-purple-50 dark:bg-purple-950/40 hover:bg-purple-100 dark:hover:bg-purple-900/50 transition-colors cursor-pointer whitespace-nowrap"
                title={`Assign candidates to ${user.name || user.username}`}
              >
                <UserCheck size={12} /> Assign
              </button>
            )}
            {/* Candidate login: choose the staff (one or many) who work with them */}
            {onAssignStaff && Number(user.type) === 5 && (
              <button
                onClick={() => onAssignStaff(user)}
                className="flex items-center gap-1 px-1.5 py-1 rounded text-[10px] font-bold text-purple-700 dark:text-purple-300 bg-purple-50 dark:bg-purple-950/40 hover:bg-purple-100 dark:hover:bg-purple-900/50 transition-colors cursor-pointer whitespace-nowrap"
                title={`Assign ${user.name || user.username} to staff`}
              >
                <UserCheck size={12} /> Assign{(user.assignees || []).length ? ` (${user.assignees.length})` : ''}
              </button>
            )}
            {/* Linked Outreach & Social Accounts Dedicated Button */}
            <button
              onClick={() => onOpenLinkedAccounts && onOpenLinkedAccounts(user)}
              className={`p-1 rounded transition-colors cursor-pointer flex items-center gap-0.5 ${
                linkedAccounts.length > 0
                  ? 'text-purple-600 hover:text-purple-700 hover:bg-purple-50 dark:hover:bg-purple-950/40 bg-purple-50/50 dark:bg-purple-950/20'
                  : 'text-slate-400 hover:text-purple-600 hover:bg-purple-50 dark:hover:bg-purple-950/40'
              }`}
              title={`Linked Outreach & Social Accounts (${linkedAccounts.length})`}
            >
              <Share2 size={13} />
              {linkedAccounts.length > 0 && (
                <span className="text-[9px] font-bold font-mono px-1 rounded-full bg-purple-200 dark:bg-purple-800 text-purple-800 dark:text-purple-200">
                  {linkedAccounts.length}
                </span>
              )}
            </button>

            {/* A candidate's Services Agreement */}
            {Number(user.type) === 5 && canAgreements && (
              <button type="button" onClick={() => setAgreementOpen(true)} title={`Joining Agreement: ${agreementState(user.joining_agreement_status).hint}`}
                className={`flex items-center gap-1 px-1.5 py-1 rounded border text-[10px] font-bold cursor-pointer whitespace-nowrap ${agreementState(user.joining_agreement_status).tone}`}>
                {user.joining_agreement_status === 'SIGNED' ? <CheckCircle2 size={12} /> : <FileSignature size={12} />} Joining {agreementState(user.joining_agreement_status).word}
              </button>
            )}
            {agreementOpen && <AgreementModal candidateUserId={user.id} title={user.name || user.username} onClose={() => { setAgreementOpen(false); onAgreementsChanged && onAgreementsChanged(); }} />}
            {Number(user.type) === 5 && canAgreements && (
              <button type="button" onClick={() => setFinalOpen(true)} title={`Final Agreement of Payment: ${agreementState(user.final_agreement_status).hint}`}
                className={`flex items-center gap-1 px-1.5 py-1 rounded border text-[10px] font-bold cursor-pointer whitespace-nowrap ${agreementState(user.final_agreement_status).tone}`}>
                {user.final_agreement_status === 'SIGNED' ? <CheckCircle2 size={12} /> : <FileSignature size={12} />} Final {agreementState(user.final_agreement_status).word}
              </button>
            )}
            {Number(user.type) === 5 && canCvs && (
              <button type="button" onClick={() => setCvOpen(true)} title="CVs: original (never changes) and the company CV with every version"
                className="flex items-center gap-1 px-1.5 py-1 rounded border text-[10px] font-bold cursor-pointer whitespace-nowrap bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-purple-400">
                <FileText size={12} /> CVs{user.cv_versions ? ` · v${user.cv_versions}` : ''}{user.has_original_cv ? ' ✓' : ''}
              </button>
            )}
            {Number(user.type) === 5 && canCredentials && (
              <button type="button" onClick={() => setCredOpen(true)} title="Credential form: the candidate's details from the recruiter's call"
                className="flex items-center gap-1 px-1.5 py-1 rounded border text-[10px] font-bold cursor-pointer whitespace-nowrap bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-purple-400">
                <ClipboardList size={12} /> Credentials
              </button>
            )}
            {[2, 3, 4].includes(Number(user.type)) && getCurrentUserType() === 1 && (
              <button type="button" disabled={phoneChatBusy}
                onClick={async () => {
                  setPhoneChatBusy(true);
                  const r = await api('setPhoneChat', { user_id: user.id, on: !phoneChat }).catch(() => null);
                  setPhoneChatBusy(false);
                  if (r?.error === 'False') { setPhoneChat(!phoneChat); toast.success(r.message); } else toast.error(r?.message || 'Could not save');
                }}
                title={phoneChat ? 'Chat is on in the phone app. Click to turn it off.' : 'Chat is off in the phone app. Click to allow it.'}
                aria-pressed={phoneChat}
                className={`flex items-center gap-1 px-1.5 py-1 rounded border text-[10px] font-bold cursor-pointer whitespace-nowrap disabled:opacity-50 ${phoneChat ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300' : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:border-purple-400'}`}>
                <Smartphone size={12} /> Chat {phoneChat ? 'on' : 'off'}
              </button>
            )}
            {[1, 2, 3, 4].includes(Number(user.type)) && getCurrentUserType() === 1 && cloudVoiceReady() && (
              <button type="button" disabled={cloudVoiceBusy}
                onClick={async () => {
                  setCloudVoiceBusy(true);
                  const r = await api('setCloudVoice', { user_id: user.id, on: !cloudVoice }).catch(() => null);
                  setCloudVoiceBusy(false);
                  if (r?.error === 'False') { setCloudVoice(!cloudVoice); toast.success(r.message); } else toast.error(r?.message || 'Could not save');
                }}
                title={cloudVoice ? 'GBT Cloud Voice is on: this person has the Phone screen. Click to turn it off.' : 'GBT Cloud Voice is off. Click to give this person the company phone.'}
                aria-pressed={cloudVoice}
                className={`flex items-center gap-1 px-1.5 py-1 rounded border text-[10px] font-bold cursor-pointer whitespace-nowrap disabled:opacity-50 ${cloudVoice ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300' : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:border-purple-400'}`}>
                <PhoneCall size={12} /> Voice {cloudVoice ? 'on' : 'off'}
              </button>
            )}
            {Number(user.type) === 5 && [1, 3].includes(getCurrentUserType()) && (
              <button type="button" onClick={() => setIvOpen(true)} title="Job interviews: dates, times and meeting links the candidate sees"
                className="flex items-center gap-1 px-1.5 py-1 rounded border text-[10px] font-bold cursor-pointer whitespace-nowrap bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-purple-400">
                <CalendarClock size={12} /> Interviews
              </button>
            )}
            {Number(user.type) === 5 && [1, 3].includes(getCurrentUserType()) && (
              <button type="button" onClick={() => setTaskOpen(true)} title="Tasks for the candidate: availability for a new interview time, questions, confirmations"
                className="flex items-center gap-1 px-1.5 py-1 rounded border text-[10px] font-bold cursor-pointer whitespace-nowrap bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-purple-400">
                <ListTodo size={12} /> Tasks
              </button>
            )}
            {taskOpen && <TasksModal candidate={{ id: user.id, name: user.name || user.username }} onClose={() => setTaskOpen(false)} />}
            {ivOpen && <InterviewsModal candidate={{ id: user.id, name: user.name || user.username }} onClose={() => setIvOpen(false)} />}
            {credOpen && <CredentialFormModal candidateUserId={user.id} title={user.name || user.username} onClose={() => setCredOpen(false)} />}
            {cvOpen && <CvModal candidateUserId={user.id} title={user.name || user.username} onClose={() => { setCvOpen(false); onAgreementsChanged && onAgreementsChanged(); }} />}
            {finalOpen && <AgreementModal kind="FINAL" candidateUserId={user.id} title={user.name || user.username} onClose={() => { setFinalOpen(false); onAgreementsChanged && onAgreementsChanged(); }} />}

            {/* History: early end-of-day requests and sign-in / sign-out times (two tabs) */}
            <button
              type="button"
              onClick={() => setHistoryOpen(true)}
              className="p-1 rounded text-slate-400 hover:text-[#3c267e] hover:bg-purple-50 dark:hover:bg-purple-950/40 transition-colors cursor-pointer"
              title="History: End my day requests and sign-in / sign-out times"
              aria-label={`History of ${user.name || user.username}`}
            >
              <History size={13} />
            </button>
            {historyOpen && <UserHistoryModal user={user} onClose={closeHistory} />}

            {/* Salary and KYC verification are for staff only, never for candidates */}
            {Number(user.type) !== 5 && (
              <>
            {/* Salary & Biometric Attendance Button */}
            <button
              onClick={() => onOpenSalary && onOpenSalary(user)}
              className="p-1 rounded text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition-colors cursor-pointer"
              title="Salary & Biometric Punch Machine Attendance"
            >
              <IndianRupee size={13} className="text-emerald-600 dark:text-emerald-400" />
            </button>

            {/* KYC Document Verification Button */}
            <button
              onClick={() => onVerify && onVerify(user)}
              className={`p-1 rounded transition-colors cursor-pointer ${
                isVerified
                  ? 'text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
                  : 'text-amber-500 hover:text-amber-700 hover:bg-amber-50 dark:hover:bg-amber-950/40'
              }`}
              title={isVerified ? "KYC Documents Verified" : "Verify KYC Documents (Aadhar, PAN, Letters)"}
            >
              {isVerified ? <ShieldCheck size={14} /> : <ShieldAlert size={14} />}
            </button>
              </>
            )}

            {/* Edit User Button */}
            <button
              onClick={() => onEdit(user)}
              className="p-1 rounded text-slate-400 hover:text-purple-600 hover:bg-purple-50 dark:hover:bg-purple-950/40 transition-colors cursor-pointer"
              title="Edit User Details"
            >
              <Edit3 size={13} />
            </button>
          </div>
        ) : (
          <span className="text-[10px] font-semibold text-slate-400 bg-slate-100 dark:bg-slate-800/60 px-2 py-0.5 rounded">
            View Only
          </span>
        )}
      </td>
    </tr>
  );
}
