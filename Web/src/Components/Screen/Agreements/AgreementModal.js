import { companyYmd } from '../../Utils/companyTime';
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FileSignature, X, Loader2, Send, Save, Copy, Check, Printer, Eye, PenLine, CheckCircle2, Clock, Bold, Italic, Underline, List } from 'lucide-react';
import { api, apiBase } from '../Office/officeCommon';
import appConfig from '../../config/appConfig';
import { meetBase } from '../../Utils/appMode';
import { useToast } from '../../context/ToastContext';
import { AGREEMENT_CSS } from './agreementStyle';

/**
 * The candidate's Services Agreement, for staff:
 *   Draft → check the details (name, email, date, amounts) and any wording → "Confirm and send" emails the
 *   candidate a private link → they sign → the signed copy (with their signature) shows here.
 */
const input = 'w-full h-9 px-2.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[13px] text-slate-900 dark:text-white outline-none focus:ring-1 focus:ring-purple-500';
const lab = 'block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1';
const when = (d) => { try { return d ? new Date(d).toLocaleString('en-US', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : ''; } catch { return ''; } };
const STATUS = {
  DRAFT: { label: 'Draft: not sent yet', tone: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200', icon: PenLine },
  SENT: { label: 'Sent: waiting for signature', tone: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-200', icon: Clock },
  SIGNED: { label: 'Signed', tone: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200', icon: CheckCircle2 },
};

/** The candidate's drawn signature (private file, fetched with the login). */
async function fetchSignature(id) {
  try {
    const r = await fetch(`${apiBase()}/agreementSignatureFile`, {
      method: 'POST',
      headers: { token: localStorage.getItem('token') || '', id: localStorage.getItem('id') || '', username: localStorage.getItem('username') || '', EntryKey: appConfig.ENTRYKEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ data: { id } }),
    });
    return r.ok ? URL.createObjectURL(await r.blob()) : '';
  } catch { return ''; }
}

export default function AgreementModal({ saleId, pipelineId, candidateUserId, kind = 'JOINING', title, onClose, onChanged }) {
  const isFinal = kind === 'FINAL';
  const kindTitle = isFinal ? 'Final Agreement of Payment' : 'Joining Agreement';
  const toast = useToast();
  const [a, setA] = useState(null);
  const [error, setError] = useState('');
  const [form, setForm] = useState(null);
  const [tab, setTab] = useState('preview'); // preview | edit
  const [busy, setBusy] = useState('');
  const [sent, setSent] = useState(null); // { link, emailed, email_error }
  const [copied, setCopied] = useState(false);
  const [sig, setSig] = useState('');
  const editor = useRef(null);
  const [sigs, setSigs] = useState({ list: [], canManage: false }); // company signatures for the "By:" line
  const sigFile = useRef(null);
  const loadSigs = async () => {
    const r = await api('getCompanySignatures', {});
    if (r?.error === 'False') setSigs({ list: r.data.signatures || [], canManage: !!r.data.can_manage });
  };
  useEffect(() => { loadSigs(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const take = (d) => {
    setA(d);
    setForm({ candidate_name: d.candidate_name, candidate_email: d.candidate_email, agreement_date: d.agreement_date, upfront_amount: d.upfront_amount, fee_text: d.fee_text, body: d.body, company_signature_id: d.company_signature_id || null,
      address: d.address || '', phone: d.phone || '', salary: d.salary ?? '', percent: d.percent ?? 10, bgv: d.bgv ?? '' });
  };
  useEffect(() => {
    let alive = true;
    api('getCandidateAgreement', { kind, sale_id: saleId || null, pipeline_id: pipelineId || null, candidate_user_id: candidateUserId || null, create: true }).then((r) => {
      if (!alive) return;
      if (r?.error === 'False' && r.data) take(r.data); else setError(r?.message && r.message !== 'No agreement yet' ? r.message : 'This candidate is not linked to a Sales entry or pipeline record yet, so there is no agreement to make.');
    });
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => { alive = false; window.removeEventListener('keydown', onKey); };
  }, [kind, saleId, pipelineId, candidateUserId, onClose]);
  useEffect(() => {
    if (a?.status !== 'SIGNED' || !a.has_signature) return undefined;
    let url = '';
    fetchSignature(a.id).then((u) => { url = u; setSig(u); });
    return () => { if (url) URL.revokeObjectURL(url); };
  }, [a?.id, a?.status, a?.has_signature]);
  // The editor is filled once per open of the Edit tab (typing must not reset the cursor)
  useEffect(() => { if (tab === 'edit' && editor.current && form) editor.current.innerHTML = form.body; }, [tab]); // eslint-disable-line react-hooks/exhaustive-deps

  const signed = a?.status === 'SIGNED';
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const currentBody = () => (tab === 'edit' && editor.current ? editor.current.innerHTML : form.body);
  const format = (cmd) => { editor.current?.focus(); document.execCommand(cmd, false); };

  const save = async (quiet) => {
    const body = currentBody();
    setBusy('save');
    const r = await api('saveCandidateAgreement', { id: a.id, ...form, body });
    setBusy('');
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not save the agreement'); return null; }
    take(r.data);
    if (!quiet) toast.success(r.message || 'Agreement saved');
    onChanged?.(r.data);
    return r.data;
  };
  const send = async () => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(form.candidate_email || '').trim())) { toast.warning("Enter the candidate's email address first"); return; }
    const saved = await save(true);
    if (!saved) return;
    setBusy('send');
    const r = await api('sendCandidateAgreement', { id: saved.id, email: form.candidate_email, origin: meetBase() });
    setBusy('');
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not send the agreement'); return; }
    take(r.data);
    setSent({ link: r.data.link, emailed: r.data.emailed, email_error: r.data.email_error });
    if (r.data.emailed) toast.success(r.message); else toast.warning(r.message);
    onChanged?.(r.data);
  };
  // Add a company signature (management): PNG or JPG
  const addSignature = async (file) => {
    if (!file) return;
    if (file.size > 3 * 1024 * 1024) { toast.error('The picture is larger than 3 MB'); return; }
    const data = await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(file); });
    // The desktop app has no pop-up text box: there the file's name is used
    const fallback = file.name.replace(/\.[^.]+$/, '');
    let label = fallback;
    try { label = window.prompt('Name for this signature (for example the director\'s name)', fallback) ?? ''; } catch { label = fallback; }
    if (label === '' && !window.electronAPI) return; // cancelled
    label = String(label || fallback || 'Company signature').trim().slice(0, 100);
    const r = await api('saveCompanySignature', { label, image: data });
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not save the signature'); return; }
    toast.success('Signature saved');
    await loadSigs();
    setForm((f) => ({ ...f, company_signature_id: r.data.id }));
  };
  const makeDefault = async (id) => {
    const r = await api('setDefaultCompanySignature', { id });
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not change the default'); return; }
    toast.success('Default signature changed');
    loadSigs();
  };
  const copyLink = async () => {
    try { await navigator.clipboard.writeText(sent.link); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* ignore */ }
  };
  const print = () => {
    const f = document.createElement('iframe');
    f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
    document.body.appendChild(f);
    const doc = f.contentDocument;
    const sigHtml = signed
      ? `<p style="margin-top:24px"><b>Signed electronically by ${String(a.signed_name).replace(/</g, '&lt;')}</b> on ${when(a.signed_at)}${a.signed_ip ? ` (from ${a.signed_ip})` : ''}.</p>${sig ? `<img src="${sig}" alt="" style="height:90px;border-bottom:1px solid #999">` : ''}<p style="font-size:11px;color:#666">Record ${a.signed_hash}</p>`
      : '';
    doc.open();
    doc.write(`<!doctype html><html><head><meta charset="utf-8"><title>${kindTitle} - ${String(a.candidate_name).replace(/</g, '')}</title><style>${AGREEMENT_CSS} body{margin:32px}</style></head><body><div class="gbt-agreement">${a.preview}${sigHtml}</div></body></html>`);
    doc.close();
    setTimeout(() => { f.contentWindow.focus(); f.contentWindow.print(); setTimeout(() => f.remove(), 1000); }, 300);
  };

  const st = STATUS[a?.status] || STATUS.DRAFT;
  const StIcon = st.icon;
  return createPortal(
    <div className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/65 p-3" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <style>{AGREEMENT_CSS}</style>
      <div role="dialog" aria-modal="true" aria-label={kindTitle} className="w-full max-w-5xl h-[92vh] flex flex-col rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl overflow-hidden">
        <div className="flex items-center gap-2.5 px-4 py-2.5 border-b border-slate-200 dark:border-slate-800">
          <span className="w-9 h-9 rounded-lg bg-purple-600 text-white flex items-center justify-center shrink-0"><FileSignature size={18} aria-hidden="true" /></span>
          <div className="flex-1 min-w-0">
            <h2 className="text-[15px] font-bold text-slate-900 dark:text-white truncate">{kindTitle} · {a?.candidate_name || title || ''}</h2>
            {a && (
              <p className="text-[12px] text-slate-500 truncate">
                <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded font-bold ${st.tone}`}><StIcon size={12} aria-hidden="true" /> {st.label}</span>
                {a.status === 'SENT' && <> · sent to {a.sent_to} {when(a.sent_at)}{a.sent_by_name ? ` by ${a.sent_by_name}` : ''}</>}
                {signed && <> · by {a.signed_name}, {when(a.signed_at)}</>}
              </p>
            )}
          </div>
          {a && <button type="button" onClick={print} className="h-8 px-2.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[12px] font-bold inline-flex items-center gap-1 cursor-pointer"><Printer size={14} /> Print / PDF</button>}
          <button type="button" onClick={onClose} disabled={!!busy} className="w-8 h-8 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center cursor-pointer" aria-label="Close"><X size={17} /></button>
        </div>

        {error ? <p className="p-6 text-rose-600">{error}</p> : !a || !form ? (
          <div className="flex-1 flex items-center justify-center gap-2 text-slate-500"><Loader2 className="animate-spin" size={18} /> Preparing the {kindTitle}…</div>
        ) : (
          <div className="flex-1 min-h-0 flex flex-col lg:flex-row">
            {/* Details */}
            <aside className="lg:w-72 shrink-0 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 p-4 space-y-3 overflow-y-auto">
              <div><label htmlFor="ag-n" className={lab}>Candidate name</label><input id="ag-n" className={input} value={form.candidate_name} onChange={set('candidate_name')} disabled={signed} /></div>
              <div><label htmlFor="ag-e" className={lab}>Candidate email (the link goes here)</label><input id="ag-e" type="email" className={input} value={form.candidate_email} onChange={set('candidate_email')} disabled={signed} placeholder="name@gmail.com" /></div>
              <div><label htmlFor="ag-d" className={lab}>Agreement date</label><input id="ag-d" type="date" className={input} value={form.agreement_date} onChange={set('agreement_date')} disabled={signed} /></div>
              {!isFinal ? (
                <>
                  <div><label htmlFor="ag-u" className={lab}>Already paid (upfront)</label><input id="ag-u" className={input} value={form.upfront_amount} onChange={set('upfront_amount')} disabled={signed} placeholder="$200" /></div>
                  <div><label htmlFor="ag-f" className={lab}>Fee on the job offer</label><input id="ag-f" className={input} value={form.fee_text} onChange={set('fee_text')} disabled={signed} placeholder="ten percent (10%)" /></div>
                </>
              ) : (
                <>
                  <div><label htmlFor="ag-ph" className={lab}>Candidate phone</label><input id="ag-ph" className={input} value={form.phone} onChange={set('phone')} disabled={signed} /></div>
                  <div><label htmlFor="ag-ad" className={lab}>Candidate address</label><input id="ag-ad" className={input} value={form.address} onChange={set('address')} disabled={signed} placeholder="Street, city, state, ZIP" /></div>
                  <div className="grid grid-cols-2 gap-2">
                    <div><label htmlFor="ag-sal" className={lab}>Annual salary ($)</label><input id="ag-sal" inputMode="decimal" className={input} value={form.salary} onChange={set('salary')} disabled={signed} placeholder="79664" /></div>
                    <div><label htmlFor="ag-pc" className={lab}>Fee %</label><input id="ag-pc" inputMode="decimal" className={input} value={form.percent} onChange={set('percent')} disabled={signed} placeholder="10" /></div>
                  </div>
                  <div><label htmlFor="ag-bgv" className={lab}>BGV paid ($, empty = one installment)</label><input id="ag-bgv" inputMode="decimal" className={input} value={form.bgv} onChange={set('bgv')} disabled={signed} /></div>
                  {(() => { const m = amountsOf(form); return (
                    <dl className="rounded-lg bg-slate-50 dark:bg-slate-800 p-2 text-[12px] grid grid-cols-2 gap-x-2 gap-y-0.5">
                      <dt className="text-slate-500">Placement fee</dt><dd className="text-right font-bold font-mono">{money(m.fee)}</dd>
                      <dt className="text-slate-500">Each installment</dt><dd className="text-right font-mono">{money(m.installment)}</dd>
                      <dt className="text-slate-500">BGV paid</dt><dd className="text-right font-mono">{money(m.bgv)}</dd>
                      <dt className="text-slate-500">Remaining</dt><dd className="text-right font-bold font-mono">{money(m.remaining)}</dd>
                    </dl>
                  ); })()}
                </>
              )}
              {!signed && <p className="text-[11px] text-slate-500">These fill the blanks in the text. Press Preview to see the result.</p>}

              {!signed && (
                <div>
                  <p className={lab}>Company signature (the "By:" line)</p>
                  {sigs.list.length === 0 && <p className="text-[11px] text-slate-500">No company signature saved yet{sigs.canManage ? ': add one below.' : '. Ask a manager to add one.'}</p>}
                  <div className="space-y-1.5" role="radiogroup" aria-label="Company signature">
                    {sigs.list.map((g) => {
                      const on = Number(form.company_signature_id) === g.id;
                      return (
                        <div key={g.id} className={`rounded-lg border p-1.5 ${on ? 'border-purple-500 bg-purple-50 dark:bg-purple-950/40' : 'border-slate-200 dark:border-slate-700'}`}>
                          <button type="button" role="radio" aria-checked={on} onClick={() => setForm((f) => ({ ...f, company_signature_id: g.id }))} className="w-full flex items-center gap-2 cursor-pointer text-left">
                            <img src={g.data} alt={g.label} className="h-10 w-24 object-contain bg-white rounded" />
                            <span className="flex-1 min-w-0">
                              <span className="block text-[12px] font-bold text-slate-800 dark:text-slate-100 truncate">{g.label}</span>
                              {g.is_default && <span className="text-[10.5px] font-bold text-emerald-700 dark:text-emerald-400">Default</span>}
                            </span>
                          </button>
                          {sigs.canManage && !g.is_default && (
                            <button type="button" onClick={() => makeDefault(g.id)} className="mt-1 text-[10.5px] font-bold text-purple-700 dark:text-purple-300 hover:underline cursor-pointer">Make default</button>
                          )}
                        </div>
                      );
                    })}
                    <button type="button" onClick={() => setForm((f) => ({ ...f, company_signature_id: null }))} aria-pressed={!form.company_signature_id}
                      className={`w-full text-left text-[11.5px] px-2 py-1 rounded-lg border cursor-pointer ${!form.company_signature_id ? 'border-purple-500 bg-purple-50 dark:bg-purple-950/40 font-bold' : 'border-slate-200 dark:border-slate-700 text-slate-500'}`}>
                      No signature (blank line)
                    </button>
                  </div>
                  {sigs.canManage && (
                    <>
                      <input ref={sigFile} type="file" accept="image/png,image/jpeg" className="hidden" onChange={(e) => { addSignature(e.target.files?.[0]); e.target.value = ''; }} />
                      <button type="button" onClick={() => sigFile.current?.click()} className="mt-1.5 text-[11.5px] font-bold text-purple-700 dark:text-purple-300 hover:underline cursor-pointer">+ Add a signature picture</button>
                    </>
                  )}
                </div>
              )}

              {signed && (
                <div className="rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 p-3 text-[12px] space-y-1">
                  <p className="font-bold text-emerald-900 dark:text-emerald-100">Signed by {a.signed_name}</p>
                  <p>{when(a.signed_at)}</p>
                  {a.signed_ip && <p className="text-slate-500">From {a.signed_ip}</p>}
                  {sig && <img src={sig} alt={`Signature of ${a.signed_name}`} className="mt-1 w-full h-20 object-contain bg-white rounded border border-emerald-200" />}
                  <p className="text-[10.5px] text-slate-500 break-all">Record {a.signed_hash}</p>
                </div>
              )}

              {sent && (
                <div className={`rounded-lg border p-3 text-[12px] space-y-1.5 ${sent.emailed ? 'border-emerald-300 bg-emerald-50 dark:bg-emerald-950/40' : 'border-amber-300 bg-amber-50 dark:bg-amber-950/40'}`}>
                  <p className="font-bold">{sent.emailed ? `Emailed to ${a.sent_to}` : 'Email not sent: share this link yourself'}</p>
                  {!sent.emailed && sent.email_error && <p className="text-amber-800 dark:text-amber-200">{sent.email_error}</p>}
                  <code className="block break-all text-[11px] bg-white dark:bg-slate-900 rounded p-1.5 border border-slate-200 dark:border-slate-700">{sent.link}</code>
                  <button type="button" onClick={copyLink} className="inline-flex items-center gap-1 font-bold text-purple-700 dark:text-purple-300 cursor-pointer">{copied ? <Check size={13} /> : <Copy size={13} />} {copied ? 'Copied' : 'Copy link'}</button>
                </div>
              )}

              {!signed && (
                <div className="pt-1 space-y-2">
                  <button type="button" onClick={send} disabled={!!busy} className="w-full h-10 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[13px] inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60">
                    {busy === 'send' ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />} {a.status === 'SENT' ? 'Send again' : 'Confirm and send to candidate'}
                  </button>
                  <button type="button" onClick={() => save(false)} disabled={!!busy} className="w-full h-9 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-[13px] inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60">
                    {busy === 'save' ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />} Save draft
                  </button>
                  {a.status === 'SENT' && <p className="text-[11px] text-slate-500">Changing it after sending stops the old link. Send again so the candidate signs the new version.</p>}
                </div>
              )}
            </aside>

            {/* Text */}
            <section className="flex-1 min-w-0 flex flex-col">
              {!signed && (
                <div className="flex items-center gap-1 px-3 py-1.5 border-b border-slate-200 dark:border-slate-800">
                  {[['preview', 'Preview', Eye], ['edit', 'Edit text', PenLine]].map(([v, label, Icon]) => (
                    <button key={v} type="button" aria-pressed={tab === v}
                      onClick={() => { if (tab === 'edit' && editor.current) setForm((f) => ({ ...f, body: editor.current.innerHTML })); setTab(v); }}
                      className={`h-8 px-3 rounded-md text-[12px] font-bold inline-flex items-center gap-1 cursor-pointer ${tab === v ? 'bg-purple-600 text-white' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'}`}>
                      <Icon size={13} aria-hidden="true" /> {label}
                    </button>
                  ))}
                  {tab === 'edit' && (
                    <div className="ml-2 flex items-center gap-0.5 border-l border-slate-200 dark:border-slate-700 pl-2">
                      {[['bold', Bold], ['italic', Italic], ['underline', Underline], ['insertUnorderedList', List]].map(([cmd, Icon]) => (
                        <button key={cmd} type="button" onMouseDown={(e) => { e.preventDefault(); format(cmd); }} aria-label={cmd}
                          className="w-8 h-8 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center cursor-pointer"><Icon size={14} /></button>
                      ))}
                      <span className="ml-2 text-[11px] text-slate-500 hidden md:inline">Words like {'{{CANDIDATE_NAME}}'} are filled from the boxes on the left.</span>
                    </div>
                  )}
                </div>
              )}
              <div className="flex-1 min-h-0 overflow-y-auto bg-slate-100 dark:bg-slate-950 p-3 sm:p-5">
                <div className="mx-auto max-w-[780px] bg-white rounded-lg shadow-sm p-6 sm:p-10">
                  {tab === 'edit' && !signed ? (
                    <div ref={editor} className="gbt-agreement outline-none min-h-[60vh]" contentEditable suppressContentEditableWarning aria-label="Agreement text" />
                  ) : (
                    <div className="gbt-agreement" dangerouslySetInnerHTML={{ __html: signed ? a.preview : previewOf(form, sigs.list.find((g) => g.id === Number(form.company_signature_id))?.data, sigs.list.find((g) => g.id === Number(form.company_signature_id))?.label) }} />
                  )}
                  {signed && (
                    <div className="gbt-agreement mt-6">
                      <p><b>Signed electronically by {a.signed_name}</b> on {when(a.signed_at)}.</p>
                      {sig && <img src={sig} alt={`Signature of ${a.signed_name}`} className="h-24 object-contain border-b border-slate-400" />}
                    </div>
                  )}
                </div>
              </div>
            </section>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}

/** The text with the blanks filled from the boxes (what the candidate will see). The server makes the real copy. */
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const money = (n) => `$${Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'];
/** Same sums as the server: fee = salary x %, four equal installments, remaining = fee - BGV paid. */
function amountsOf(x) {
  const num = (v) => Number(String(v ?? '').replace(/[^0-9.]/g, '')) || 0;
  const salary = num(x.salary);
  const percent = num(x.percent) || 10;
  const fee = Math.round(salary * percent) / 100;
  const installment = Math.round(fee * 25) / 100;
  const bgv = String(x.bgv ?? '').trim() === '' ? installment : num(x.bgv);
  return { salary, percent, fee, installment, bgv, remaining: Math.max(Math.round((fee - bgv) * 100) / 100, 0) };
}
function previewOf(f, sigData, signer) {
  const d = /^\d{4}-\d{2}-\d{2}$/.test(f.agreement_date || '') ? f.agreement_date : companyYmd();
  const [y, m, day] = d.split('-').map(Number);
  const am = amountsOf(f);
  const line = '______________________';
  const v = {
    CANDIDATE_NAME: f.candidate_name, DAY: day, MONTH: MONTHS[m - 1], YEAR: y, DATE_LONG: `${MONTHS[m - 1]} ${day}, ${y}`,
    UPFRONT_AMOUNT: f.upfront_amount || '$200', FEE: f.fee_text || 'ten percent (10%)',
    CANDIDATE_EMAIL: f.candidate_email || line, CANDIDATE_PHONE: f.phone || line, CANDIDATE_ADDRESS: f.address || line,
    ANNUAL_SALARY: money(am.salary), FEE_PERCENT: `${am.percent}%`, FEE_PERCENT_TEXT: Number.isInteger(am.percent) && WORDS[am.percent] ? `${WORDS[am.percent]} percent (${am.percent}%)` : `${am.percent} percent (${am.percent}%)`,
    PLACEMENT_FEE: money(am.fee), BGV_PAID: money(am.bgv), REMAINING: money(am.remaining), INSTALLMENT: money(am.installment),
    COMPANY_SIGNER: signer || '', CANDIDATE_SIGNED_NAME: line, CANDIDATE_SIGNED_DATE: line,
  };
  // The body only ever holds text the server has cleaned; the filled-in values are escaped here
  const sig = sigData && /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(sigData) ? `<img src="${sigData}" alt="Company signature" style="height:64px;vertical-align:bottom">` : '______________________';
  return String(f.body || '')
    .replace(/\{\{COMPANY_SIGNATURE\}\}/g, sig)
    .replace(/\{\{CANDIDATE_SIGNATURE\}\}/g, '______________________')
    .replace(/\{\{([A-Z_]+)\}\}/g, (all, k) => (k in v ? `<b>${esc(v[k])}</b>` : all));
}
