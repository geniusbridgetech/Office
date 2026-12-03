import React, { useState } from 'react';
import { Phone, MessageSquare, Mail, ExternalLink, Copy, Check, Pencil, CircleDollarSign, Paperclip, FileSignature, FileText, Lock } from 'lucide-react';
import { ProofViewer } from './PaymentProof';
import { isDealClosed } from './NewCandidate';
import AgreementModal from '../Agreements/AgreementModal';
import CvModal from '../Cvs/CvModal';
import { useToast } from '../../context/ToastContext';
import { daysUntil, whenText, followUpTone, prettyDate, ALERT_DAYS } from './FollowUps';

const STEP_LABEL = { SALES: 'Sales', COMPLIANCE: 'Compliance', RESUME: 'Resume', MARKETING: 'Marketing', PLACED: 'Placed', COMPLETED: 'Completed', DROPPED: 'Dropped' };

export default function SalesRow({ sale, onStatusChange, onFollowUpChange, onEdit, onPaymentReceived, onAgreementChanged, canEdit = true, canEditClosed = false, showPaperwork = true, pipelineStage }) {
  const toast = useToast();
  const [viewProof, setViewProof] = useState(false);
  const [agreementOpen, setAgreementOpen] = useState(false);
  const [finalOpen, setFinalOpen] = useState(false);
  const [cvOpen, setCvOpen] = useState(false);
  const signedDeal = isDealClosed(sale.feedback);

  const getStatusBadge = (feedback) => {
    const fb = (feedback || '').toLowerCase();
    // green only for a really closed deal (not any note that mentions "signed", "closed" or "won")
    if (isDealClosed(fb)) {
      return {
        bg: 'bg-emerald-500/10 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border-emerald-500/20',
        dot: 'bg-emerald-500'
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
    'Follow-up Scheduled'
  ];

  const phone = sale.contactNumber || sale.phone || '';
  const rep = sale.leadBy || sale.lead_by || '';
  const caller = sale.callBy || sale.call_by || '';
  const linkedIn = sale.linkedInUrl || ((sale.linkedInId || sale.linkedin_id) ? `https://linkedin.com/in/${sale.linkedInId || sale.linkedin_id}` : '');
  const iconBtn = 'p-1 rounded text-slate-400 hover:text-purple-600 hover:bg-purple-50 dark:hover:bg-purple-950/40 transition-colors cursor-pointer';

  // One compact line per entry, so many entries fit on the screen
  return (
    <tr className={`border-b border-slate-100 dark:border-slate-800/80 transition-colors text-[12px] align-middle ${payPending
      ? 'bg-orange-50 hover:bg-orange-100/70 dark:bg-orange-950/30 dark:hover:bg-orange-950/50 shadow-[inset_4px_0_0_#f97316]'
      : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'}`}>

      {/* Candidate */}
      <td className="py-1.5 px-3">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="font-bold text-slate-900 dark:text-white uppercase truncate max-w-[180px]" title={candidateName}>{candidateName}</span>
          <span className={`px-1 rounded text-[9.5px] font-bold border shrink-0 ${getVisaBadge(sale.visa)}`}>{sale.visa || 'USC'}</span>
        </div>
        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[220px]">{sale.jobRole || sale.service || 'Candidate'}</div>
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
          <span className="font-mono font-semibold text-slate-800 dark:text-slate-200 mr-1">{phone || 'N/A'}</span>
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
      <td className="py-1.5 px-3 min-w-[190px]">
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
            className={`w-full min-w-[175px] max-w-[230px] h-7 text-[11.5px] font-semibold px-2 rounded-md border outline-none cursor-pointer ${statusStyle.bg}`}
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
        ) : canEdit && onFollowUpChange ? (
          <input type="date" value={sale.followUpDate || ''} onChange={(e) => onFollowUpChange(sale.id, e.target.value)}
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
      <td className="py-1.5 px-3 text-right whitespace-nowrap">
        <div className="flex items-center justify-end gap-1">
          {pipelineStage && (
            <span title="Where this candidate is now" className={`text-[10.5px] font-medium px-1.5 py-0.5 rounded ${pipelineStage === 'DROPPED' ? 'bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-400' : pipelineStage === 'SALES' ? 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300' : 'bg-brand-50 text-brand-700 dark:bg-brand-950 dark:text-brand-300'}`}>
              {STEP_LABEL[pipelineStage] || pipelineStage}
            </span>
          )}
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
              <FileSignature size={12} aria-hidden="true" /> {sale.agreementStatus === 'SIGNED' ? 'Joining signed' : sale.agreementStatus === 'SENT' ? 'Joining sent' : 'Joining agreement'}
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
              <FileSignature size={12} aria-hidden="true" /> {sale.finalAgreementStatus === 'SIGNED' ? 'Final signed' : sale.finalAgreementStatus === 'SENT' ? 'Final sent' : 'Final agreement'}
            </button>
          )}
          {showPaperwork && signedDeal && (
            <button type="button" onClick={() => setCvOpen(true)} title="CVs: original (never changes) and the company CV with every version"
              className="inline-flex items-center gap-0.5 h-7 px-1.5 rounded-md border border-slate-300 dark:border-slate-700 text-[11px] font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
              <FileText size={12} aria-hidden="true" /> CVs
            </button>
          )}
          {cvOpen && <CvModal saleId={sale.id} title={candidateName} onClose={() => setCvOpen(false)} />}
          {finalOpen && <AgreementModal kind="FINAL" saleId={sale.id} title={candidateName} onClose={() => setFinalOpen(false)} onChanged={(ag) => onAgreementChanged && onAgreementChanged(sale.id, ag.status, 'FINAL')} />}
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
