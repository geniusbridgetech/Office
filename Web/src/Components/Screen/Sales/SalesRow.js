import React, { useState } from 'react';
import { Phone, MessageSquare, Mail, ExternalLink, Copy, Check, Pencil, CircleDollarSign, Paperclip, FileSignature, FileText, Lock, CalendarPlus, BriefcaseBusiness } from 'lucide-react';
import { ProofViewer } from './PaymentProof';
import { isDealClosed } from './NewCandidate';
import AgreementModal from '../Agreements/AgreementModal';
import CvModal from '../Cvs/CvModal';
import { placeableStage } from '../Users/MoveToPlacementModal';
import { useToast } from '../../context/ToastContext';
import { daysUntil, whenText, followUpTone, prettyDate, ALERT_DAYS } from './FollowUps';

const STEP_LABEL = { SALES: 'Sales', COMPLIANCE: 'Compliance', RESUME: 'Resume', MARKETING: 'Marketing', PLACED: 'Placed', COMPLETED: 'Completed', DROPPED: 'Dropped' };

export default function SalesRow({ sale, onStatusChange, onFollowUpChange, onEdit, onPaymentReceived, onAgreementChanged, canEdit = true, canEditClosed = false, showPaperwork = true, pipelineStage, card = false, onPlacement }) {
  const toast = useToast();
  const [viewProof, setViewProof] = useState(false);
  const [agreementOpen, setAgreementOpen] = useState(false);
  const [finalOpen, setFinalOpen] = useState(false);
  const [cvOpen, setCvOpen] = useState(false);
  const [pickFollow, setPickFollow] = useState(false);   // no follow-up date yet: a small "Set date" until clicked
  const signedDeal = isDealClosed(sale.feedback);
  // Move to Placement (finished, job offer): for a closed deal or one already in the pipeline that is not placed yet
  const showPlacement = !!onPlacement && (signedDeal || !!sale.pipelineId) && placeableStage(pipelineStage);

  const getStatusBadge = (feedback) => {
    const fb = (feedback || '').toLowerCase();
    // green only for a really closed deal (not any note that mentions "signed", "closed" or "won")
    if (isDealClosed(fb)) {
      return {
        bg: 'bg-emerald-500/10 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border-emerald-500/20',
        dot: 'bg-emerald-500'
      };
    }
    if (fb.trim() === 'drop') {
      return {
        bg: 'bg-red-500/10 dark:bg-red-500/20 text-red-600 dark:text-red-400 border-red-500/20',
        dot: 'bg-red-500'
      };
    }
    if (fb.includes('google meet') || fb.includes('call on')) {
      return {
        bg: 'bg-purple-500/10 dark:bg-purple-500/20 text-purple-600 dark:text-purple-400 border-purple-500/20',
        dot: 'bg-purple-500'
      };
    }
    if (fb.includes('company detail') || fb.includes('$200') || fb.includes('$300') || fb.includes('$500')) {
      return {
        bg: 'bg-blue-500/10 dark:bg-blue-500/20 text-blue-600 dark:text-blue-400 border-blue-500/20',
        dot: 'bg-blue-500'
      };
    }
    if (fb.includes('reschedule') || fb.includes('voice mail')) {
      return {
        bg: 'bg-amber-500/10 dark:bg-amber-500/20 text-amber-600 dark:text-amber-400 border-amber-500/20',
        dot: 'bg-amber-500'
      };
    }
    if (fb.includes('not ready') || fb.includes('do not call')) {
      return {
        bg: 'bg-rose-500/10 dark:bg-rose-500/20 text-rose-600 dark:text-rose-400 border-rose-500/20',
        dot: 'bg-rose-500'
      };
    }
    return {
      bg: 'bg-slate-500/10 dark:bg-slate-500/20 text-slate-600 dark:text-slate-400 border-slate-500/20',
      dot: 'bg-slate-400'
    };
  };

  const getVisaBadge = (visa) => {
    switch (visa?.toUpperCase()) {
      case 'USC':
        return 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800';
      case 'GC':
        return 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800';
      case 'H1B':
        return 'bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-800';
      case 'OPT':
      case 'CPT':
        return 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800';
      default:
        return 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700';
    }
  };

  const statusStyle = getStatusBadge(sale.feedback);
  const followDays = daysUntil(sale.followUpDate);
  const payPending = sale.paymentStatus === 'PENDING';
  const payReceived = sale.paymentStatus === 'RECEIVED';
  const payDays = payPending ? daysUntil(sale.paymentDate) : null;
  const candidateName = sale.candidateName || sale.candidate_name || sale.name || 'CANDIDATE';

  const feedbackOptions = [
    'Voice Mail> Call Reschedule',
    'Company detail sent, $200',
    'Company detail sent, $300/$500',
    'Had call on Google meet/ $300-1000',
    'Not ready to pay anything/ do not call',
    'Deal Closed / Signed',
    'Payment Pending',
    'Follow-up Scheduled',
    'Drop'
  ];

  const phone = sale.contactNumber || sale.phone || '';
  const rep = sale.leadBy || sale.lead_by || '';
  const caller = sale.callBy || sale.call_by || '';
  const linkedIn = sale.linkedInUrl || ((sale.linkedInId || sale.linkedin_id) ? `https://linkedin.com/in/${sale.linkedInId || sale.linkedin_id}` : '');
  const iconBtn = 'p-1 rounded text-slate-400 hover:text-purple-600 hover:bg-purple-50 dark:hover:bg-purple-950/40 transition-colors cursor-pointer';

  // Phone: one card per lead, with big buttons (Sales.js shows cards under 768px)
  if (card) {
    const round = 'w-10 h-10 rounded-full bg-brand-800/10 text-brand-800 dark:bg-white/10 dark:text-white flex items-center justify-center shrink-0 cursor-pointer active:bg-brand-800/20';
    const chipBtn = 'inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border text-[13px] font-bold whitespace-nowrap cursor-pointer';
    const agTone = (st) => (st === 'SIGNED' ? 'border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
      : st === 'SENT' ? 'border-amber-300 text-amber-800 dark:text-amber-200' : 'border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200');
    const stage = sale.feedback || 'Voice Mail> Call Reschedule';
    return (
      <article className={`rounded-2xl border bg-white dark:bg-[#1e1c26] shadow-[0_1px_2px_rgba(0,0,0,0.04)] p-4 ${payPending ? 'border-orange-300 dark:border-orange-800 shadow-[inset_4px_0_0_#f97316]' : 'border-slate-200/80 dark:border-slate-700/70'}`}>
        <div className="flex items-start gap-3">
          <span className="w-11 h-11 rounded-full bg-brand-800 text-white flex items-center justify-center text-[16px] font-black shrink-0" aria-hidden="true">{candidateName.charAt(0).toUpperCase()}</span>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <h3 className="text-[16px] font-black text-slate-900 dark:text-white uppercase truncate">{candidateName}</h3>
              <span className={`px-1.5 py-0.5 rounded text-[11px] font-bold border shrink-0 ${getVisaBadge(sale.visa)}`}>{sale.visa || 'USC'}</span>
            </div>
            <p className="text-[14px] text-slate-600 dark:text-slate-300 truncate">{sale.jobRole || sale.service || 'Candidate'}</p>
            <p className="text-[12.5px] text-slate-500 truncate">{[rep, caller && caller !== rep ? `call: ${caller}` : '', sale.date || sale.lead_date].filter(Boolean).join(' · ')}</p>
          </div>
          <div className="text-right shrink-0">
            <p className="text-[18px] font-black text-slate-900 dark:text-white tabular-nums leading-tight">{sale.amount || '$200'}</p>
            {pipelineStage && (
              <span className={`inline-block mt-1 text-[11.5px] font-bold px-2 py-0.5 rounded-full ${pipelineStage === 'DROPPED' ? 'bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-400' : 'bg-brand-800/10 text-brand-800 dark:bg-white/10 dark:text-white'}`}>{STEP_LABEL[pipelineStage] || pipelineStage}</span>
            )}
          </div>
        </div>

        {(payPending || payReceived) && (
          <p className={`mt-3 flex items-center gap-1.5 rounded-xl px-3 py-2 text-[13.5px] font-bold ${payPending ? 'bg-orange-50 text-orange-800 dark:bg-orange-950/40 dark:text-orange-200' : 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'}`}>
            {payPending ? <CircleDollarSign size={16} aria-hidden="true" className="shrink-0" /> : <Check size={16} aria-hidden="true" className="shrink-0" />}
            <span className="min-w-0 truncate">
              {payPending ? `Payment pending ${sale.paymentAmount || ''}` : `Paid ${sale.paymentAmount || ''}`}
              {payPending && sale.paymentDate ? ` · pays ${prettyDate(sale.paymentDate)}${payDays !== null && payDays <= ALERT_DAYS ? ` (${whenText(payDays).toLowerCase()})` : ''}` : ''}
            </span>
          </p>
        )}

        {/* contact */}
        <div className="mt-3 flex items-center gap-2">
          <span className="flex-1 min-w-0 text-[15px] font-bold text-slate-800 dark:text-slate-200 tabular-nums truncate">{phone || 'No phone number'}</span>
          {phone && (
            <>
              <a href={`tel:${phone}`} aria-label={`Call ${candidateName}`} className={round}><Phone size={18} /></a>
              <a href={`https://wa.me/${phone.replace(/[^0-9]/g, '')}`} target="_blank" rel="noreferrer" aria-label="WhatsApp" className={round}><MessageSquare size={18} /></a>
              <button type="button" onClick={() => { navigator.clipboard.writeText(phone); toast.success(`Copied phone: ${phone}`); }} aria-label="Copy phone" className={round}><Copy size={17} /></button>
            </>
          )}
          {linkedIn && <a href={linkedIn} target="_blank" rel="noreferrer" aria-label="Open LinkedIn profile" className={round}><ExternalLink size={17} /></a>}
          {sale.email && <a href={`mailto:${sale.email}`} aria-label={`Email ${sale.email}`} className={round}><Mail size={18} /></a>}
        </div>

        {/* stage */}
        <p className="mt-3 mb-1 text-[12px] font-black uppercase tracking-wide text-slate-500">Stage</p>
        {signedDeal && !canEditClosed ? (
          <p className={`flex items-center gap-2 h-11 px-3 rounded-xl text-[14.5px] font-bold border ${statusStyle.bg}`}><Lock size={15} aria-hidden="true" className="shrink-0" /><span className="truncate">{sale.feedback}</span></p>
        ) : canEdit ? (
          <select value={stage} onChange={(e) => onStatusChange(sale.id, e.target.value)} aria-label={`Stage of ${candidateName}`}
            className={`keep-size w-full h-11 px-3 rounded-xl border text-[15px] font-bold outline-none cursor-pointer ${statusStyle.bg}`}>
            {(sale.feedback && !feedbackOptions.includes(sale.feedback) ? [sale.feedback, ...feedbackOptions] : feedbackOptions).map((opt) => (
              <option key={opt} value={opt} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-normal">{opt}</option>
            ))}
          </select>
        ) : (
          <p className={`flex items-center gap-2 h-11 px-3 rounded-xl text-[14.5px] font-bold border ${statusStyle.bg}`}><span className={`w-2 h-2 rounded-full shrink-0 ${statusStyle.dot}`} /><span className="truncate">{stage}</span></p>
        )}

        {/* follow-up */}
        {!signedDeal && (
          <div className="mt-3 flex items-center gap-3">
            <div className="shrink-0">
              <p className="text-[12px] font-black uppercase tracking-wide text-slate-500">Follow-up</p>
              {followDays !== null && followDays <= ALERT_DAYS && <p className={`text-[12.5px] font-bold ${followDays < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-amber-700 dark:text-amber-300'}`}>{whenText(followDays)}</p>}
            </div>
            {canEdit && onFollowUpChange ? (
              <input type="date" value={sale.followUpDate || ''} onChange={(e) => onFollowUpChange(sale.id, e.target.value)} aria-label={`Follow-up date for ${candidateName}`}
                className={`keep-size flex-1 min-w-0 h-11 px-3 rounded-xl border text-[15px] outline-none focus:border-brand-800 focus:ring-2 focus:ring-brand-800/20 ${followDays !== null && followDays <= ALERT_DAYS
                  ? `${followUpTone(followDays)} font-bold` : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c] text-slate-900 dark:text-white'}`} />
            ) : (
              <span className="flex-1 text-right text-[15px] font-bold text-slate-800 dark:text-slate-200">{sale.followUpDate ? prettyDate(sale.followUpDate) : 'Not set'}</span>
            )}
          </div>
        )}

        {/* actions */}
        <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-700/70 flex flex-wrap items-center gap-2">
          {sale.hasPaymentProof && (
            <button type="button" onClick={() => setViewProof(true)} className={`${chipBtn} border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300`}>
              <Paperclip size={14} aria-hidden="true" /> Proof{sale.paymentProofCount > 1 ? ` (${sale.paymentProofCount})` : ''}
            </button>
          )}
          {showPaperwork && (signedDeal || sale.agreementStatus) && (
            <button type="button" onClick={() => setAgreementOpen(true)} className={`${chipBtn} ${agTone(sale.agreementStatus)}`}>
              <FileSignature size={14} aria-hidden="true" /> {sale.agreementStatus === 'SIGNED' ? 'Joining signed' : sale.agreementStatus === 'SENT' ? 'Joining sent' : 'Joining agreement'}
            </button>
          )}
          {showPaperwork && (signedDeal || sale.finalAgreementStatus) && (
            <button type="button" onClick={() => setFinalOpen(true)} className={`${chipBtn} ${agTone(sale.finalAgreementStatus)}`}>
              <FileSignature size={14} aria-hidden="true" /> {sale.finalAgreementStatus === 'SIGNED' ? 'Final signed' : sale.finalAgreementStatus === 'SENT' ? 'Final sent' : 'Final agreement'}
            </button>
          )}
          {showPaperwork && signedDeal && (
            <button type="button" onClick={() => setCvOpen(true)} className={`${chipBtn} border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200`}><FileText size={14} aria-hidden="true" /> CVs</button>
          )}
          {showPlacement && (
            <button type="button" onClick={() => onPlacement(sale)} className={`${chipBtn} border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300`}>
              <BriefcaseBusiness size={14} aria-hidden="true" /> Placement
            </button>
          )}
          <span className="flex-1" />
          {canEdit && payPending && onPaymentReceived && (
            <button type="button" onClick={() => onPaymentReceived(sale)} className="h-10 px-4 rounded-xl bg-emerald-600 text-white text-[14px] font-black whitespace-nowrap cursor-pointer">Payment received</button>
          )}
          {canEdit && onEdit && (!signedDeal || canEditClosed) && (
            <button type="button" onClick={() => onEdit(sale)} aria-label={`Edit ${candidateName}`}
              className="h-10 px-4 rounded-xl bg-brand-800 text-white text-[14px] font-black inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"><Pencil size={15} aria-hidden="true" /> Edit</button>
          )}
        </div>
        {viewProof && <ProofViewer sale={sale} onClose={() => setViewProof(false)} />}
        {agreementOpen && <AgreementModal saleId={sale.id} title={candidateName} onClose={() => setAgreementOpen(false)} onChanged={(ag) => onAgreementChanged && onAgreementChanged(sale.id, ag.status)} />}
        {finalOpen && <AgreementModal kind="FINAL" saleId={sale.id} title={candidateName} onClose={() => setFinalOpen(false)} onChanged={(ag) => onAgreementChanged && onAgreementChanged(sale.id, ag.status, 'FINAL')} />}
        {cvOpen && <CvModal saleId={sale.id} title={candidateName} onClose={() => setCvOpen(false)} />}
      </article>
    );
  }

  // One compact line per entry, so many entries fit on the screen
  return (
    <tr className={`border-b border-slate-100 dark:border-slate-800/80 transition-colors text-[12px] align-middle ${payPending
      ? 'bg-orange-50 hover:bg-orange-100/70 dark:bg-orange-950/30 dark:hover:bg-orange-950/50 shadow-[inset_4px_0_0_#f97316]'
      : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'}`}>

      {/* Candidate */}
      <td className="py-1.5 px-3">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="font-bold text-slate-900 dark:text-white uppercase truncate max-w-[170px]" title={candidateName}>{candidateName}</span>
          <span className={`px-1 rounded text-[9.5px] font-bold border shrink-0 ${getVisaBadge(sale.visa)}`}>{sale.visa || 'USC'}</span>
        </div>
        <div className="flex items-center gap-1.5 min-w-0 mt-0.5">
          <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[150px]" title={sale.jobRole || sale.service || ''}>{sale.jobRole || sale.service || 'Candidate'}</span>
          {pipelineStage && pipelineStage !== 'SALES' && (
            <span title="Where this candidate is now" className={`shrink-0 text-[10px] font-bold px-1.5 py-px rounded-full ${pipelineStage === 'DROPPED' ? 'bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-400' : pipelineStage === 'PLACED' || pipelineStage === 'COMPLETED' ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300' : 'bg-brand-50 text-brand-700 dark:bg-brand-950 dark:text-brand-300'}`}>
              {STEP_LABEL[pipelineStage] || pipelineStage}
            </span>
          )}
        </div>
      </td>

      {/* Rep and date */}
      <td className="py-1.5 px-3 whitespace-nowrap">
        <div className="font-semibold text-slate-800 dark:text-slate-200 truncate max-w-[140px]" title={caller && caller !== rep ? `Rep: ${rep} · Call: ${caller}` : `Rep: ${rep}`}>
          {rep || '—'}{caller && caller !== rep ? <span className="font-normal text-slate-500"> / {caller}</span> : null}
        </div>
        <div className="text-[11px] font-mono text-slate-500">{sale.date || sale.lead_date || ''}</div>
      </td>

      {/* Contact */}
      <td className="py-1.5 px-3 whitespace-nowrap">
        <div className="flex items-center gap-0.5">
          {phone ? <span className="font-mono font-semibold text-slate-800 dark:text-slate-200 mr-1">{phone}</span>
            : <span className="text-[11px] text-slate-400 dark:text-slate-500 mr-1">No phone</span>}
          {phone && (
            <>
              <button type="button" onClick={() => { navigator.clipboard.writeText(phone); toast.success(`Copied phone: ${phone}`); }} title="Copy phone" aria-label="Copy phone" className={iconBtn}><Copy size={12} /></button>
              <a href={`tel:${phone}`} title="Call" aria-label="Call" className={iconBtn}><Phone size={12} /></a>
              <a href={`https://wa.me/${phone.replace(/[^0-9]/g, '')}`} target="_blank" rel="noreferrer" title="WhatsApp" aria-label="WhatsApp" className={iconBtn}><MessageSquare size={12} /></a>
            </>
          )}
          {linkedIn && <a href={linkedIn} target="_blank" rel="noreferrer" title="Open LinkedIn profile" aria-label="Open LinkedIn profile" className={iconBtn}><ExternalLink size={12} /></a>}
          {sale.email && <a href={`mailto:${sale.email}`} title={sale.email} aria-label={`Email ${sale.email}`} className={iconBtn}><Mail size={12} /></a>}
        </div>
      </td>

      {/* Stage (a minimum width: the buttons on the right must not squeeze it to an empty box) */}
      <td className="py-1.5 px-3 min-w-[165px]">
        {signedDeal && !canEditClosed ? (
          // A closed deal is final: only Admin or a Manager can change it
          <span title="Deal closed: only Admin or a Manager can change it" className={`inline-flex items-center gap-1.5 h-7 px-2 rounded-md text-[11.5px] font-semibold border ${statusStyle.bg}`}>
            <Lock size={12} aria-hidden="true" />
            <span className="truncate">{sale.feedback}</span>
          </span>
        ) : canEdit ? (
          <select
            value={sale.feedback || 'Voice Mail> Call Reschedule'}
            onChange={(e) => onStatusChange(sale.id, e.target.value)}
            aria-label={`Stage of ${candidateName}`}
            title={sale.feedback || 'Voice Mail> Call Reschedule'}
            className={`w-full min-w-[150px] max-w-[210px] h-7 text-[11.5px] font-semibold px-2 rounded-md border outline-none cursor-pointer ${statusStyle.bg}`}
          >
            {(sale.feedback && !feedbackOptions.includes(sale.feedback) ? [sale.feedback, ...feedbackOptions] : feedbackOptions).map((opt) => (
              <option key={opt} value={opt} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-normal">{opt}</option>
            ))}
          </select>
        ) : (
          <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-semibold border ${statusStyle.bg}`}>
            <span className={`w-1.5 h-1.5 rounded-full ${statusStyle.dot}`} />
            <span className="truncate">{sale.feedback || 'Voice Mail> Call Reschedule'}</span>
          </span>
        )}
      </td>

      {/* Follow-up */}
      <td className="py-1.5 px-3 whitespace-nowrap">
        {signedDeal ? (
          <span className="text-[11.5px] text-slate-400 dark:text-slate-500" title="Deal closed: no follow-up needed">—</span>
        ) : canEdit && onFollowUpChange && !sale.followUpDate && !pickFollow ? (
          <button type="button" onClick={() => setPickFollow(true)} aria-label={`Set a follow-up date for ${candidateName}`}
            className="h-7 px-2 rounded-md border border-dashed border-slate-300 dark:border-slate-600 text-[11.5px] font-semibold text-slate-500 dark:text-slate-400 hover:border-purple-400 hover:text-purple-700 dark:hover:text-purple-300 inline-flex items-center gap-1 whitespace-nowrap cursor-pointer">
            <CalendarPlus size={13} aria-hidden="true" /> Set date
          </button>
        ) : canEdit && onFollowUpChange ? (
          <input type="date" autoFocus={pickFollow && !sale.followUpDate} ref={(el) => { if (el && pickFollow && !sale.followUpDate && !el.dataset.opened) { el.dataset.opened = '1'; try { el.showPicker(); } catch { /* older browser: the box is focused */ } } }}
            onBlur={() => { if (!sale.followUpDate) setPickFollow(false); }} value={sale.followUpDate || ''} onChange={(e) => onFollowUpChange(sale.id, e.target.value)}
            aria-label={`Follow-up date for ${candidateName}`}
            title={followDays !== null ? whenText(followDays) : 'No follow-up date'}
            className={`h-7 w-[128px] text-[11.5px] px-1.5 rounded-md border outline-none focus:ring-1 focus:ring-purple-500 ${followDays !== null && followDays <= ALERT_DAYS
              ? `${followUpTone(followDays)} font-bold` : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200'}`} />
        ) : (
          <span className="text-[11.5px] text-slate-700 dark:text-slate-300">{sale.followUpDate ? prettyDate(sale.followUpDate) : '—'}</span>
        )}
        {!signedDeal && followDays !== null && followDays <= ALERT_DAYS && (
          <div className={`text-[10.5px] font-bold ${followDays < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-amber-700 dark:text-amber-300'}`}>{whenText(followDays)}</div>
        )}
      </td>

      {/* Amount and payment */}
      <td className="py-1.5 px-3 text-right whitespace-nowrap">
        <div className="flex items-center justify-end gap-1.5">
          <span className="font-mono font-bold text-slate-900 dark:text-slate-100">{sale.amount || '$200'}</span>
          {payPending && (
            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-orange-500 text-white text-[11px] font-bold" title={sale.paymentDate ? `Will pay ${prettyDate(sale.paymentDate)}` : 'Payment pending'}>
              <CircleDollarSign size={11} aria-hidden="true" /> {sale.paymentAmount || 'Pending'}
            </span>
          )}
          {payReceived && (
            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800 text-[11px] font-bold"
              title={sale.paymentDate ? `Received ${prettyDate(sale.paymentDate)}` : 'Received'}>
              <Check size={11} aria-hidden="true" /> Paid {sale.paymentAmount}
            </span>
          )}
        </div>
        {payPending && sale.paymentDate && (
          <div className={`text-[10.5px] font-semibold ${payDays !== null && payDays < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-orange-700 dark:text-orange-300'}`}>
            Pays {prettyDate(sale.paymentDate)}{payDays !== null && payDays <= ALERT_DAYS ? ` · ${whenText(payDays).toLowerCase()}` : ''}
          </div>
        )}
      </td>

      {/* Actions */}
      <td className={`py-1.5 pl-2 pr-4 text-right whitespace-nowrap md:sticky md:right-0 md:shadow-[-8px_0_8px_-8px_rgba(0,0,0,0.25)] ${payPending ? 'bg-orange-50 dark:bg-[#2a1c12]' : 'bg-white dark:bg-slate-900'}`}>
        <div className="flex items-center justify-end gap-1">
          {sale.hasPaymentProof && (
            <button type="button" onClick={() => setViewProof(true)}
              title={`Payment proof${sale.paymentProofName ? `: ${sale.paymentProofName}` : ''}`} aria-label={`Open payment proof for ${candidateName}`}
              className="inline-flex items-center gap-0.5 h-7 px-1.5 rounded-md border border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold hover:bg-emerald-50 dark:hover:bg-emerald-950/40 cursor-pointer">
              <Paperclip size={12} aria-hidden="true" /> Proof{sale.paymentProofCount > 1 ? ` (${sale.paymentProofCount})` : ''}
            </button>
          )}
          {viewProof && <ProofViewer sale={sale} onClose={() => setViewProof(false)} />}
          {/* Joining / Final agreements and CVs are Compliance and Resume work: not shown to Sales staff */}
          {showPaperwork && (signedDeal || sale.agreementStatus) && (
            <button type="button" onClick={() => setAgreementOpen(true)}
              title={sale.agreementStatus === 'SIGNED' ? 'Joining Agreement signed: open it' : sale.agreementStatus === 'SENT' ? 'Joining Agreement sent: waiting for the signature' : 'Prepare and send the Joining Agreement'}
              className={`inline-flex items-center gap-0.5 h-7 px-1.5 rounded-md border text-[11px] font-bold cursor-pointer ${sale.agreementStatus === 'SIGNED'
                ? 'border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
                : sale.agreementStatus === 'SENT' ? 'border-amber-300 text-amber-800 dark:text-amber-200 hover:bg-amber-50 dark:hover:bg-amber-950/40'
                  : 'border-purple-300 dark:border-purple-800 text-purple-700 dark:text-purple-300 hover:bg-purple-50 dark:hover:bg-purple-950/40'}`}>
              {sale.agreementStatus === 'SIGNED' && <Check size={12} aria-hidden="true" />}{sale.agreementStatus === 'SENT' ? 'Joining sent' : 'Joining'}
            </button>
          )}
          {agreementOpen && <AgreementModal saleId={sale.id} title={candidateName} onClose={() => setAgreementOpen(false)} onChanged={(ag) => onAgreementChanged && onAgreementChanged(sale.id, ag.status)} />}
          {/* Final Agreement of Payment (after the candidate is placed) */}
          {showPaperwork && (signedDeal || sale.finalAgreementStatus) && (
            <button type="button" onClick={() => setFinalOpen(true)}
              title={sale.finalAgreementStatus === 'SIGNED' ? 'Final Agreement of Payment signed: open it' : sale.finalAgreementStatus === 'SENT' ? 'Final Agreement of Payment sent: waiting for the signature' : 'Prepare and send the Final Agreement of Payment'}
              className={`inline-flex items-center gap-0.5 h-7 px-1.5 rounded-md border text-[11px] font-bold cursor-pointer ${sale.finalAgreementStatus === 'SIGNED'
                ? 'border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
                : sale.finalAgreementStatus === 'SENT' ? 'border-amber-300 text-amber-800 dark:text-amber-200 hover:bg-amber-50 dark:hover:bg-amber-950/40'
                  : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'}`}>
              {sale.finalAgreementStatus === 'SIGNED' && <Check size={12} aria-hidden="true" />}{sale.finalAgreementStatus === 'SENT' ? 'Final sent' : 'Final'}
            </button>
          )}
          {showPaperwork && signedDeal && (
            <button type="button" onClick={() => setCvOpen(true)} title="CVs: original (never changes) and the company CV with every version"
              className="inline-flex items-center gap-0.5 h-7 px-1.5 rounded-md border border-slate-300 dark:border-slate-700 text-[11px] font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
              CVs
            </button>
          )}
          {cvOpen && <CvModal saleId={sale.id} title={candidateName} onClose={() => setCvOpen(false)} />}
          {finalOpen && <AgreementModal kind="FINAL" saleId={sale.id} title={candidateName} onClose={() => setFinalOpen(false)} onChanged={(ag) => onAgreementChanged && onAgreementChanged(sale.id, ag.status, 'FINAL')} />}
          {showPlacement && (
            <button type="button" onClick={() => onPlacement(sale)} title="Finished and got a job offer: move to Placement"
              className="inline-flex items-center gap-0.5 h-7 px-1.5 rounded-md border border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold hover:bg-emerald-50 dark:hover:bg-emerald-950/40 cursor-pointer">
              <BriefcaseBusiness size={12} aria-hidden="true" /> Placement
            </button>
          )}
          {canEdit && payPending && onPaymentReceived && (
            <button type="button" onClick={() => onPaymentReceived(sale)} title="Mark the payment received and attach the proof"
              className="h-7 px-2 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer">
              Received
            </button>
          )}
          {canEdit && onEdit && (!signedDeal || canEditClosed) && (
            <button type="button" onClick={() => onEdit(sale)} title={`Edit ${candidateName}`} aria-label={`Edit ${candidateName}`}
              className="w-7 h-7 inline-flex items-center justify-center rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-purple-400 hover:text-purple-700 cursor-pointer">
              <Pencil size={13} aria-hidden="true" />
            </button>
          )}
        </div>
      </td>
    </tr>
  );
}
