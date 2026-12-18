import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Smartphone, Phone, PhoneCall, MessageSquare, Mail, Edit3, ShieldCheck, ShieldAlert, CheckCircle2, IndianRupee, Share2, UserCheck, FileSignature, FileText, ClipboardList, CalendarClock, ListTodo, History, MoreVertical, Send, UserX, Loader2, PanelTopOpen, BriefcaseBusiness } from 'lucide-react';
import UserHistoryModal from './UserHistoryModal';
import UserDetailsModal from './UserDetailsModal';
import { placeableStage } from './MoveToPlacementModal';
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

/**
 * The ⋮ (three-dot) menu on a user row. One button that opens a dropdown with every action
 * (Assign, agreements, CVs, Credentials, Interviews, Tasks, Chat, Voice, History, Salary, Verify KYC, Edit),
 * so the row stays clean instead of showing a long line of buttons.
 * `items` is a list of { key, label, Icon, onClick, show, disabled, tone }; items with show === false are left out.
 */
function RowActionsMenu({ items }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState(null);
  const btnRef = useRef(null);
  const menuRef = useRef(null);
  const visible = items.filter((i) => i.show !== false);
  useEffect(() => {
    if (!open) return;
    // close on a press outside the button AND outside the menu (the menu sits in a portal, so it is not inside the button)
    const onDown = (e) => { if (btnRef.current?.contains(e.target) || menuRef.current?.contains(e.target)) return; setOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    const onScroll = () => setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', onScroll);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); window.removeEventListener('resize', onScroll); };
  }, [open]);
  const toggle = () => {
    if (!open && btnRef.current) {
      const r = btnRef.current.getBoundingClientRect();
      const spaceBelow = window.innerHeight - r.bottom;
      const spaceAbove = r.top;
      const right = Math.max(8, window.innerWidth - r.right);
      // Not enough room below (row near the bottom)? Open upward so the last items aren't cut off.
      const openUp = spaceBelow < 320 && spaceAbove > spaceBelow;
      if (openUp) setPos({ openUp: true, bottom: Math.max(8, window.innerHeight - r.top + 4), right, maxHeight: Math.max(160, spaceAbove - 12) });
      else setPos({ openUp: false, top: r.bottom + 4, right, maxHeight: Math.max(160, spaceBelow - 12) });
    }
    setOpen((o) => !o);
  };
  return (
    <>
      <button ref={btnRef} type="button" onClick={toggle} aria-haspopup="menu" aria-expanded={open} aria-label="More actions"
        className={`p-1 rounded transition-colors cursor-pointer ${open ? 'text-purple-600 bg-purple-50 dark:bg-purple-950/40' : 'text-slate-400 hover:text-purple-600 hover:bg-purple-50 dark:hover:bg-purple-950/40'}`}
        title="More actions">
        <MoreVertical size={15} />
      </button>
      {open && pos && createPortal(
        <div ref={menuRef} role="menu" style={{ position: 'fixed', ...(pos.openUp ? { bottom: pos.bottom } : { top: pos.top }), right: pos.right, zIndex: 950, maxHeight: pos.maxHeight }}
          className="min-w-[210px] overflow-y-auto py-1 rounded-xl bg-white dark:bg-[#1e1c26] border border-slate-200 dark:border-slate-700 shadow-xl">
          {visible.map((i) => (
            <button key={i.key} type="button" role="menuitem" disabled={i.disabled}
              onClick={() => { setOpen(false); i.onClick(); }}
              className={`w-full flex items-center gap-2.5 px-3 py-2 text-[13px] font-semibold text-left hover:bg-slate-50 dark:hover:bg-white/5 disabled:opacity-50 cursor-pointer whitespace-nowrap ${i.tone || 'text-slate-700 dark:text-slate-200'}`}>
              <i.Icon size={15} className="shrink-0" />
              <span className="flex-1">{i.label}</span>
            </button>
          ))}
        </div>, document.body)}
    </>
  );
}

/** "Deactivate Test Candidate?" / "Activate …?" — asked before the Active badge switches an account. */
function StatusConfirm({ user, onCancel, onConfirm }) {
  const [busy, setBusy] = useState(false);
  const active = Number(user.status) === 1;
  const who = user.name || user.username;
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && !busy) onCancel(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onCancel]);
  const go = async () => { setBusy(true); try { await onConfirm(); } finally { setBusy(false); } };
  return createPortal(
    <div className="pop fixed inset-0 z-[980] flex items-center justify-center p-4 bg-slate-950/55 backdrop-blur-[2px]" onMouseDown={() => !busy && onCancel()}>
      <div role="alertdialog" aria-modal="true" aria-label={`${active ? 'Deactivate' : 'Activate'} ${who}?`} onMouseDown={(e) => e.stopPropagation()}
        className="pop-panel w-full max-w-[400px] bg-white dark:bg-[#1e1c26] rounded-2xl shadow-2xl overflow-hidden text-left">
        <div className="px-5 pt-5 pb-4 flex items-start gap-3">
          <span className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${active ? 'bg-rose-50 text-rose-600 dark:bg-rose-950/50 dark:text-rose-300' : 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-300'}`}>
            {active ? <UserX size={21} /> : <UserCheck size={21} />}
          </span>
          <div className="min-w-0">
            <h2 className="text-[17px] font-black text-slate-900 dark:text-white leading-tight">{active ? 'Deactivate' : 'Activate'} {who}?</h2>
            <p className="mt-1 text-[13.5px] text-slate-600 dark:text-slate-300">
              {active ? `@${user.username} won't be able to sign in until the account is activated again.` : `@${user.username} will be able to sign in again.`}
            </p>
          </div>
        </div>
        <div className="px-5 py-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-2">
          <button type="button" onClick={onCancel} disabled={busy} className="h-10 px-4 rounded-xl text-[14px] font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer disabled:opacity-60">Cancel</button>
          <button type="button" onClick={go} disabled={busy} autoFocus
            className={`h-10 px-5 rounded-xl text-white text-[14px] font-black inline-flex items-center gap-2 whitespace-nowrap cursor-pointer disabled:opacity-60 ${active ? 'bg-rose-600 hover:bg-rose-700' : 'bg-emerald-600 hover:bg-emerald-700'}`}>
            {busy && <Loader2 size={15} className="animate-spin" />}{active ? 'Deactivate' : 'Activate'}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

export default function UserRow({ user, onToggleStatus, onEdit, onVerify, onOpenSalary, onOpenLinkedAccounts, onAssignCandidates, onAssignStaff, canEdit = true, showRole = true, showShift = true, onAgreementsChanged, card = false, onMessage, selected = false, onSelect, onMoveToPlacement }) {
  const [confirmStatus, setConfirmStatus] = useState(false); // the Active badge asks first
  const statusDialog = confirmStatus && (
    <StatusConfirm user={user} onCancel={() => setConfirmStatus(false)} onConfirm={async () => { await onToggleStatus(user.id, Number(user.status)); setConfirmStatus(false); }} />
  );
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
  const [detailsOpen, setDetailsOpen] = useState(false); // the "More details" window: details + every ⋮ option as tiles
  const closeDetails = useCallback(() => setDetailsOpen(false), []);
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

  // Every row action, gathered into one list for the ⋮ menu (items with show:false are left out).
  const me = getCurrentUserType();
  const t = Number(user.type);
  const isCand = t === 5;
  const togglePhoneChat = async () => {
    setPhoneChatBusy(true);
    const r = await api('setPhoneChat', { user_id: user.id, on: !phoneChat }).catch(() => null);
    setPhoneChatBusy(false);
    if (r?.error === 'False') { setPhoneChat(!phoneChat); toast.success(r.message); } else toast.error(r?.message || 'Could not save');
  };
  const toggleCloudVoice = async () => {
    setCloudVoiceBusy(true);
    const r = await api('setCloudVoice', { user_id: user.id, on: !cloudVoice }).catch(() => null);
    setCloudVoiceBusy(false);
    if (r?.error === 'False') { setCloudVoice(!cloudVoice); toast.success(r.message); } else toast.error(r?.message || 'Could not save');
  };
  const rowActions = [
    { key: 'assignC', group: 'work', hint: 'Give this person candidates to work on', label: 'Assign candidates', Icon: UserCheck, show: !!onAssignCandidates && [2, 3, 4].includes(t) && Number(user.status) === 1, tone: 'text-purple-700 dark:text-purple-300', onClick: () => onAssignCandidates(user) },
    { key: 'assignS', group: 'work', hint: 'Staff who work on this candidate', label: `Assign to staff${(user.assignees || []).length ? ` (${user.assignees.length})` : ''}`, Icon: UserCheck, show: !!onAssignStaff && isCand, tone: 'text-purple-700 dark:text-purple-300', onClick: () => onAssignStaff(user) },
    { key: 'joining', group: 'documents', hint: `Joining agreement ${agreementState(user.joining_agreement_status).hint}`, label: `Joining ${agreementState(user.joining_agreement_status).word}`, Icon: user.joining_agreement_status === 'SIGNED' ? CheckCircle2 : FileSignature, show: isCand && canAgreements, onClick: () => setAgreementOpen(true) },
    { key: 'final', group: 'documents', hint: `Final agreement ${agreementState(user.final_agreement_status).hint}`, label: `Final ${agreementState(user.final_agreement_status).word}`, Icon: user.final_agreement_status === 'SIGNED' ? CheckCircle2 : FileSignature, show: isCand && canAgreements, onClick: () => setFinalOpen(true) },
    { key: 'cvs', group: 'documents', hint: 'Original CV and made versions', label: `CVs${user.cv_versions ? ` · v${user.cv_versions}` : ''}${user.has_original_cv ? ' ✓' : ''}`, Icon: FileText, show: isCand && canCvs, onClick: () => setCvOpen(true) },
    { key: 'cred', group: 'documents', hint: 'The credential form', label: 'Credentials', Icon: ClipboardList, show: isCand && canCredentials, onClick: () => setCredOpen(true) },
    { key: 'interviews', group: 'work', hint: 'Scheduled and past interviews', label: 'Interviews', Icon: CalendarClock, show: isCand && [1, 3].includes(me), onClick: () => setIvOpen(true) },
    // the candidate finished and got a job offer: Admin, Sub Admin and Managers (the parent passes onMoveToPlacement only to them)
    { key: 'placement', group: 'work', hint: 'Finished and got a job offer', label: 'Move to Placement', Icon: BriefcaseBusiness, show: isCand && !!onMoveToPlacement && placeableStage(user.pipeline_stage), tone: 'text-emerald-700 dark:text-emerald-300', onClick: () => onMoveToPlacement(user) },
    { key: 'tasks', group: 'work', hint: 'Tasks for this candidate', label: 'Tasks', Icon: ListTodo, show: isCand && [1, 3].includes(me), onClick: () => setTaskOpen(true) },
    { key: 'accounts', group: 'account', hint: 'Usernames on other sites', label: `Linked accounts${linkedAccounts.length ? ` (${linkedAccounts.length})` : ''}`, Icon: Share2, show: true, onClick: () => onOpenLinkedAccounts && onOpenLinkedAccounts(user) },
    { key: 'chat', group: 'contact', hint: 'Chat in the phone app', label: `Phone chat ${phoneChat ? 'on' : 'off'}`, Icon: Smartphone, show: [2, 3, 4].includes(t) && me === 1, disabled: phoneChatBusy, tone: phoneChat ? 'text-emerald-700 dark:text-emerald-300' : undefined, onClick: togglePhoneChat },
    { key: 'voice', group: 'contact', hint: 'Calls from the app', label: `Cloud voice ${cloudVoice ? 'on' : 'off'}`, Icon: PhoneCall, show: [1, 2, 3, 4].includes(t) && me === 1 && cloudVoiceReady(), disabled: cloudVoiceBusy, tone: cloudVoice ? 'text-emerald-700 dark:text-emerald-300' : undefined, onClick: toggleCloudVoice },
    { key: 'message', group: 'contact', hint: 'Email or WhatsApp message', label: 'Send message', Icon: Send, show: !!onMessage, onClick: () => onMessage(user) },
    { key: 'history', group: 'account', hint: 'Sign-ins and end-of-day requests', label: 'History', Icon: History, show: true, onClick: () => setHistoryOpen(true) },
    { key: 'salary', group: 'work', hint: 'Pay and days present', label: 'Salary & attendance', Icon: IndianRupee, show: !isCand, onClick: () => onOpenSalary && onOpenSalary(user) },
    { key: 'kyc', group: 'account', hint: 'Identity check', label: isVerified ? 'KYC verified' : 'Verify KYC', Icon: isVerified ? ShieldCheck : ShieldAlert, show: !isCand, tone: isVerified ? 'text-emerald-700 dark:text-emerald-300' : 'text-amber-700 dark:text-amber-300', onClick: () => onVerify && onVerify(user) },
    { key: 'edit', group: 'account', hint: 'Name, contact, role and password', label: 'Edit user', Icon: Edit3, show: true, onClick: () => onEdit(user) },
  ];

  const detailsModal = detailsOpen && (
    <UserDetailsModal user={user} items={canEdit ? rowActions : []} onClose={closeDetails}
      onToggleStatus={canEdit ? () => setConfirmStatus(true) : null}
      roleBadge={getRoleBadge(user.type)}
      department={user.department ? (/^staff \/ user$/i.test(user.department) ? 'Recruiter' : user.department) : ''}
      linkedAccounts={linkedAccounts}
      facts={isCand
        ? [['Assigned to', (user.assignees || []).length ? user.assignees.map((a) => a.name).join(', ') : 'Not assigned']]
        : t === 6
          ? [['Number', user.calling_number ? pretty(user.calling_number) : 'None yet']]
          : [...(t === 4 ? [['Department', teamLabel(user.team)]] : []), ...(showShift ? [['Shift', user.shift_name ? `${user.shift_name}${user.shift_time ? ` · ${user.shift_time}` : ''}` : 'Default']] : [])]} />
  );

  // Phone: one card per person with labelled buttons (Users.js shows cards under 768px)
  if (card) {
    const who = user.name || user.username;
    const active = Number(user.status) === 1;
    const round = 'w-10 h-10 rounded-full bg-brand-800/10 text-brand-800 dark:bg-white/10 dark:text-white flex items-center justify-center shrink-0 cursor-pointer active:bg-brand-800/20';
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
          <span className="w-11 h-11 rounded-full bg-brand-800 text-white flex items-center justify-center text-[16px] font-black uppercase shrink-0" aria-hidden="true">{(who || 'U').charAt(0)}</span>
          <div className="flex-1 min-w-0">
            <h3 className="text-[16px] font-black text-slate-900 dark:text-white flex items-center gap-1.5 min-w-0">
              <button type="button" onClick={() => setDetailsOpen(true)} className="pop-keep truncate text-left cursor-pointer active:opacity-70">{who}</button>
              {isVerified && <CheckCircle2 size={15} className="text-emerald-500 shrink-0" aria-label="KYC verified" />}
            </h3>
            <p className="text-[13.5px] text-slate-500 truncate">@{user.username}{dept ? ` · ${dept}` : ''}</p>
          </div>
          {canEdit
            ? <button type="button" onClick={() => setConfirmStatus(true)} className={`${statusPill} cursor-pointer active:opacity-80`} aria-label={`${active ? 'Deactivate' : 'Activate'} ${who}`}>{active ? 'Active' : 'Deactivated'}</button>
            : <span className={statusPill}>{active ? 'Active' : 'Deactivated'}</span>}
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
              <span key={i} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[12px] bg-brand-800/10 text-brand-800 dark:bg-white/10 dark:text-white">
                <span className="opacity-70">{acc.platform ? acc.platform.slice(0, 2) : 'ID'}:</span><b className="truncate max-w-[150px]">{acc.handle}</b>
              </span>
            ))}
          </div>
        )}

        {/* actions */}
        {canEdit ? (
          <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-700/70 flex flex-wrap gap-2">
            {onAssignCandidates && [2, 3, 4].includes(Number(user.type)) && active && (
              <button type="button" onClick={() => onAssignCandidates(user)} className={`${chip} border-brand-800/30 bg-brand-800/10 text-brand-800 dark:text-white dark:bg-white/10`}><UserCheck size={15} /> Assign</button>
            )}
            {onAssignStaff && isCand && (
              <button type="button" onClick={() => onAssignStaff(user)} className={`${chip} border-brand-800/30 bg-brand-800/10 text-brand-800 dark:text-white dark:bg-white/10`}><UserCheck size={15} /> Assign{(user.assignees || []).length ? ` (${user.assignees.length})` : ''}</button>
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
            {onMessage && <button type="button" onClick={() => onMessage(user)} className={`${chip} ${plain}`}><Send size={15} /> Message</button>}
            <button type="button" onClick={() => setHistoryOpen(true)} className={`${chip} ${plain}`}><History size={15} /> History</button>
            {!isCand && (
              <>
                <button type="button" onClick={() => onOpenSalary && onOpenSalary(user)} className={`${chip} ${plain}`}><IndianRupee size={15} className="text-emerald-600 dark:text-emerald-400" /> Salary</button>
                <button type="button" onClick={() => onVerify && onVerify(user)} className={`${chip} ${isVerified ? onTone : 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-200'}`}>
                  {isVerified ? <ShieldCheck size={15} /> : <ShieldAlert size={15} />} {isVerified ? 'KYC verified' : 'Verify KYC'}
                </button>
              </>
            )}
            <button type="button" onClick={() => onEdit(user)} className={`${chip} ml-auto border-brand-800 bg-brand-800 text-white`}><Edit3 size={15} /> Edit</button>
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
        {detailsModal}
        {statusDialog}
      </article>
    );
  }

  return (
    <tr className={`hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors ${selected ? 'bg-brand-50/70 dark:bg-white/[0.04]' : ''}`}>
      {onSelect && (
        <td className="py-1.5 pl-3 pr-0 w-8">
          <input type="checkbox" checked={selected} onChange={() => onSelect(user)} aria-label={`Select ${user.name || user.username}`}
            className="w-4 h-4 rounded accent-brand-800 cursor-pointer align-middle" />
        </td>
      )}
      {/* User Info */}
      <td className="py-1.5 px-3">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-lg bg-purple-600 text-white flex items-center justify-center font-bold text-[10px] uppercase shrink-0">
            {user.name ? user.name.charAt(0) : user.username ? user.username.charAt(0) : 'U'}
          </div>
          <div>
            <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <button type="button" onClick={() => setDetailsOpen(true)} title="Open details and all options"
                className="text-left font-bold text-slate-900 dark:text-white hover:text-brand-600 hover:underline underline-offset-2 cursor-pointer">
                {user.name || user.username}
              </button>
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
            type="button"
            onClick={() => setConfirmStatus(true)}
            aria-label={`${Number(user.status) === 1 ? 'Deactivate' : 'Activate'} ${user.name || user.username}`}
            title={Number(user.status) === 1 ? 'Click to deactivate' : 'Click to activate'}
            className={`px-2 py-0.5 rounded-full text-[10px] font-bold border transition-all cursor-pointer ${Number(user.status) === 1
              ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30 hover:bg-emerald-500/25 hover:border-emerald-500/60'
              : 'bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-300 dark:border-slate-700 hover:bg-slate-300 dark:hover:bg-slate-700'
              }`}
          >
            {Number(user.status) === 1 ? 'Active' : 'Deactivated'}
          </button>
        ) : (
          <span
            className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold border ${user.status === 1
              ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
              : 'bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-300 dark:border-slate-700'
              }`}
          >
            {Number(user.status) === 1 ? 'Active' : 'Deactivated'}
          </span>
        )}
        {statusDialog}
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

      {/* Action Controls — one ⋮ menu that holds every option, so the row stays clean */}
      <td className="py-1.5 px-3 text-right">
        {canEdit ? (
          <div className="flex items-center justify-end gap-0.5">
            <button type="button" onClick={() => setDetailsOpen(true)} aria-label={`More details: ${user.name || user.username}`} title="More details and all options"
              className="p-1 rounded transition-colors cursor-pointer text-slate-400 hover:text-brand-600 hover:bg-brand-600/10">
              <PanelTopOpen size={15} />
            </button>
            <RowActionsMenu items={rowActions} />
          </div>
        ) : (
          <span className="text-[10px] font-semibold text-slate-400 bg-slate-100 dark:bg-slate-800/60 px-2 py-0.5 rounded">
            View Only
          </span>
        )}
        {agreementOpen && <AgreementModal candidateUserId={user.id} title={user.name || user.username} onClose={() => { setAgreementOpen(false); onAgreementsChanged && onAgreementsChanged(); }} />}
        {finalOpen && <AgreementModal kind="FINAL" candidateUserId={user.id} title={user.name || user.username} onClose={() => { setFinalOpen(false); onAgreementsChanged && onAgreementsChanged(); }} />}
        {cvOpen && <CvModal candidateUserId={user.id} title={user.name || user.username} onClose={() => { setCvOpen(false); onAgreementsChanged && onAgreementsChanged(); }} />}
        {credOpen && <CredentialFormModal candidateUserId={user.id} title={user.name || user.username} onClose={() => setCredOpen(false)} />}
        {ivOpen && <InterviewsModal candidate={{ id: user.id, name: user.name || user.username }} onClose={() => setIvOpen(false)} />}
        {taskOpen && <TasksModal candidate={{ id: user.id, name: user.name || user.username }} onClose={() => setTaskOpen(false)} />}
        {historyOpen && <UserHistoryModal user={user} onClose={closeHistory} />}
        {detailsModal}
      </td>
    </tr>
  );
}
