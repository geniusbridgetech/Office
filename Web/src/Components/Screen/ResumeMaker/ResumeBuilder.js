import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, Trash2, FileDown, FileText, RotateCcw, ChevronUp, ChevronDown } from 'lucide-react';
import { api, downloadBlob, safeName } from '../Office/officeCommon';
import { useToast } from '../../context/ToastContext';

/**
 * Make a new resume: a short form on the left and the finished, ATS-friendly resume on the right, updated as you type.
 * Start blank or from a CV already uploaded in Auto Apply. The draft is kept on this computer until you start again.
 * Download: PDF (the print window: choose "Save as PDF") or Word (.docx).
 */
const DRAFT = 'gbtResumeDraft';
const EMPTY = {
  name: '', title: '', email: '', phone: '', location: '', linkedin: '', github: '', website: '',
  summary: '', skills: '',
  experience: [{ title: '', company: '', location: '', start: '', end: '', points: '' }],
  education: [{ degree: '', school: '', year: '' }],
  projects: [],
  certifications: '',
};
const lines = (s) => String(s || '').split('\n').map((x) => x.replace(/^\s*[-•*]\s*/, '').trim()).filter(Boolean);
const list = (s) => String(s || '').split(/[,\n]/).map((x) => x.trim()).filter(Boolean);
const str = (v) => (Array.isArray(v) ? v.join(', ') : String(v ?? '')).trim();

/** An uploaded CV (Auto Apply) as a filled-in form. */
export const fromCv = (cv) => {
  const d = cv?.details || {};
  const exp = (d.experience || []).map((e) => ({
    title: str(e.title), company: str(e.company), location: str(e.location), start: str(e.start), end: str(e.end),
    points: (Array.isArray(e.highlights) ? e.highlights : lines(e.highlights)).join('\n'),
  }));
  const edu = (d.education || []).map((e) => ({ degree: [str(e.degree), str(e.field)].filter(Boolean).join(', '), school: str(e.school), year: str(e.year || e.end) }));
  return {
    ...EMPTY,
    name: str(d.name || cv?.person_name || cv?.name), title: str(d.current_title || d.headline || cv?.headline),
    email: str(d.email), phone: str(d.phone), location: str(d.location), linkedin: str(d.linkedin), github: str(d.github), website: str(d.website),
    summary: str(d.summary || cv?.summary),
    skills: [...new Set([...(d.skills || []), ...(d.tools || [])].map(str).filter(Boolean))].join(', '),
    experience: exp.length ? exp : EMPTY.experience,
    education: edu.length ? edu : EMPTY.education,
    projects: (d.projects || []).map((p) => ({ name: str(p.name), description: str(p.description) })),
    certifications: (d.certifications || []).map((c) => (typeof c === 'string' ? c : str(c.name || c.title))).filter(Boolean).join('\n'),
  };
};

/* ------------------------------------------------------------------ the finished resume (preview, PDF) */
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const dates = (e) => [e.start, e.end].filter(Boolean).join(' – ');
const contactsOf = (r) => [r.email, r.phone, r.location, r.linkedin, r.github, r.website].map((x) => String(x || '').trim()).filter(Boolean);

const RESUME_CSS = `
.rz{font-family:Arial,Helvetica,sans-serif;color:#111;font-size:10.5pt;line-height:1.4}
.rz h1{font-size:20pt;margin:0;letter-spacing:.3px}
.rz .rz-title{font-size:11.5pt;color:#333;margin-top:2px}
.rz .rz-contact{font-size:9.5pt;color:#333;margin-top:6px}
.rz h2{font-size:10.5pt;text-transform:uppercase;letter-spacing:1px;border-bottom:1px solid #111;padding-bottom:2px;margin:14px 0 6px}
.rz .rz-row{display:flex;justify-content:space-between;gap:12px;font-weight:bold}
.rz .rz-sub{color:#333;font-style:italic}
.rz ul{margin:4px 0 8px 18px;padding:0}
.rz li{margin:2px 0}
.rz p{margin:0 0 6px}
.rz .rz-item{margin-bottom:8px}`;

/** The resume as HTML (one look for the preview and the PDF). */
const resumeHtml = (r) => {
  const sec = (title, body) => (body ? `<h2>${title}</h2>${body}` : '');
  const exp = r.experience.filter((e) => e.title || e.company).map((e) => `<div class="rz-item"><div class="rz-row"><span>${esc(e.title)}${e.company ? ` – ${esc(e.company)}` : ''}</span><span>${esc(dates(e))}</span></div>${e.location ? `<div class="rz-sub">${esc(e.location)}</div>` : ''}${lines(e.points).length ? `<ul>${lines(e.points).map((p) => `<li>${esc(p)}</li>`).join('')}</ul>` : ''}</div>`).join('');
  const edu = r.education.filter((e) => e.degree || e.school).map((e) => `<div class="rz-item"><div class="rz-row"><span>${esc(e.degree)}</span><span>${esc(e.year)}</span></div>${e.school ? `<div class="rz-sub">${esc(e.school)}</div>` : ''}</div>`).join('');
  const proj = r.projects.filter((p) => p.name).map((p) => `<div class="rz-item"><b>${esc(p.name)}</b>${p.description ? ` – ${esc(p.description)}` : ''}</div>`).join('');
  const certs = lines(r.certifications);
  return `<div class="rz"><h1>${esc(r.name || 'Your Name')}</h1>${r.title ? `<div class="rz-title">${esc(r.title)}</div>` : ''}
${contactsOf(r).length ? `<div class="rz-contact">${contactsOf(r).map(esc).join(' &nbsp;|&nbsp; ')}</div>` : ''}
${sec('Summary', r.summary.trim() ? `<p>${esc(r.summary.trim())}</p>` : '')}
${sec('Skills', list(r.skills).length ? `<p>${list(r.skills).map(esc).join(' • ')}</p>` : '')}
${sec('Experience', exp)}${sec('Projects', proj)}${sec('Education', edu)}
${sec('Certifications', certs.length ? `<ul>${certs.map((c) => `<li>${esc(c)}</li>`).join('')}</ul>` : '')}</div>`;
};

const pdfPage = (r, autoprint) => `<!doctype html><html><head><meta charset="utf-8"><title>${esc(safeName(`${r.name || 'Resume'} Resume`))}</title>
<style>@page{size:A4;margin:0.6in}body{margin:0}${RESUME_CSS}</style></head><body>${resumeHtml(r)}
${autoprint ? '<script>onload=()=>{setTimeout(()=>{print();setTimeout(()=>close(),300)},300)}<\/script>' : ''}</body></html>`;

const printPdf = (r) => {
  const w = window.open('', '_blank');
  if (!w) return false;
  w.document.write(pdfPage(r, true));
  w.document.close();
  return true;
};

/* ------------------------------------------------------------------ Word (.docx) */
const wordFile = async (r) => {
  const { Document, Packer, Paragraph, TextRun, AlignmentType, BorderStyle, TabStopType } = await import('docx');
  const RIGHT = 9638; // twips: A4 width minus margins
  const h2 = (t) => new Paragraph({ spacing: { before: 240, after: 80 }, border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: '111111', space: 1 } }, children: [new TextRun({ text: t.toUpperCase(), bold: true, size: 21 })] });
  const row = (left, right) => new Paragraph({ tabStops: [{ type: TabStopType.RIGHT, position: RIGHT }], children: [new TextRun({ text: left, bold: true }), ...(right ? [new TextRun({ text: `\t${right}`, bold: true })] : [])] });
  const sub = (t) => new Paragraph({ children: [new TextRun({ text: t, italics: true, color: '333333' })] });
  const bullet = (t) => new Paragraph({ bullet: { level: 0 }, children: [new TextRun(t)] });
  const body = [
    new Paragraph({ children: [new TextRun({ text: r.name || 'Your Name', bold: true, size: 40 })] }),
    ...(r.title ? [new Paragraph({ children: [new TextRun({ text: r.title, size: 23, color: '333333' })] })] : []),
    ...(contactsOf(r).length ? [new Paragraph({ spacing: { before: 80 }, children: [new TextRun({ text: contactsOf(r).join('  |  '), size: 19, color: '333333' })] })] : []),
  ];
  if (r.summary.trim()) body.push(h2('Summary'), new Paragraph({ children: [new TextRun(r.summary.trim())] }));
  if (list(r.skills).length) body.push(h2('Skills'), new Paragraph({ children: [new TextRun(list(r.skills).join(' • '))] }));
  const exp = r.experience.filter((e) => e.title || e.company);
  if (exp.length) {
    body.push(h2('Experience'));
    exp.forEach((e) => {
      body.push(row(`${e.title}${e.company ? ` – ${e.company}` : ''}`, dates(e)));
      if (e.location) body.push(sub(e.location));
      lines(e.points).forEach((p) => body.push(bullet(p)));
    });
  }
  const proj = r.projects.filter((p) => p.name);
  if (proj.length) { body.push(h2('Projects')); proj.forEach((p) => body.push(new Paragraph({ children: [new TextRun({ text: p.name, bold: true }), ...(p.description ? [new TextRun(` – ${p.description}`)] : [])] }))); }
  const edu = r.education.filter((e) => e.degree || e.school);
  if (edu.length) { body.push(h2('Education')); edu.forEach((e) => { body.push(row(e.degree, e.year)); if (e.school) body.push(sub(e.school)); }); }
  if (lines(r.certifications).length) { body.push(h2('Certifications')); lines(r.certifications).forEach((c) => body.push(bullet(c))); }
  const doc = new Document({
    styles: { default: { document: { run: { font: 'Arial', size: 21 } } } },
    sections: [{ properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 864, bottom: 864, left: 1134, right: 1134 } } }, children: body }],
  });
  void AlignmentType;
  return Packer.toBlob(doc);
};

/* ------------------------------------------------------------------ the form */
const input = 'w-full h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-[14px] text-slate-800 dark:text-slate-100 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20';
const area = input.replace('h-10', 'min-h-[84px] py-2 leading-snug');
const smallBtn = 'h-8 px-2.5 rounded-lg text-[12.5px] font-bold inline-flex items-center gap-1 cursor-pointer text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10';

function Field({ label, hint, children, full }) {
  return (
    <label className={`block ${full ? 'sm:col-span-2' : ''}`}>
      <span className="block text-[12.5px] font-bold text-slate-700 dark:text-slate-200 mb-1">{label}{hint && <span className="font-normal text-slate-500"> · {hint}</span>}</span>
      {children}
    </label>
  );
}

function Group({ title, children, onAdd, addLabel }) {
  return (
    <fieldset className="rounded-2xl border border-slate-200 dark:border-slate-700 p-4">
      <legend className="px-1 text-[13px] font-black uppercase tracking-wide text-slate-500">{title}</legend>
      <div className="space-y-3">{children}</div>
      {onAdd && <button type="button" onClick={onAdd} className={`${smallBtn} mt-3 text-brand-700 dark:text-brand-300`}><Plus size={15} /> {addLabel}</button>}
    </fieldset>
  );
}

export default function ResumeBuilder({ cvs }) {
  const toast = useToast();
  const [r, setR] = useState(() => { try { const d = JSON.parse(localStorage.getItem(DRAFT) || 'null'); return d && d.experience ? { ...EMPTY, ...d } : EMPTY; } catch { return EMPTY; } });
  const [source, setSource] = useState('');
  const [busy, setBusy] = useState('');
  const nameRef = useRef(null);
  useEffect(() => { const t = setTimeout(() => { try { localStorage.setItem(DRAFT, JSON.stringify(r)); } catch { /* storage full */ } }, 400); return () => clearTimeout(t); }, [r]);
  const html = useMemo(() => resumeHtml(r), [r]);

  const set = (k) => (e) => setR((x) => ({ ...x, [k]: e.target.value }));
  const setIn = (k, i, f) => (e) => setR((x) => ({ ...x, [k]: x[k].map((it, j) => (j === i ? { ...it, [f]: e.target.value } : it)) }));
  const add = (k, blank) => setR((x) => ({ ...x, [k]: [...x[k], blank] }));
  const remove = (k, i) => setR((x) => ({ ...x, [k]: x[k].filter((_, j) => j !== i) }));
  const move = (k, i, d) => setR((x) => { const a = [...x[k]]; const j = i + d; if (j < 0 || j >= a.length) return x; [a[i], a[j]] = [a[j], a[i]]; return { ...x, [k]: a }; });

  // the list has no details: the whole CV is read when it is picked
  const startFrom = async (id) => {
    setSource(id);
    if (!id) return;
    setBusy('load');
    const res = await api('autoApplyGetCv', { id });
    setBusy('');
    if (res?.error !== 'False') { toast.error(res?.message || 'Could not open this CV'); return; }
    setR(fromCv(res.data));
    toast.success(`Filled in from ${res.data.name || res.data.file_name}`);
  };
  const ready = () => { if (r.name.trim()) return true; toast.error('Add the full name first'); nameRef.current?.focus(); return false; };
  const pdf = async () => {
    if (!ready()) return;
    // desktop app: the app makes the PDF file itself (it opens no pop-ups)
    if (window.electronAPI?.saveHtmlPdf) {
      setBusy('pdf');
      const res = await window.electronAPI.saveHtmlPdf(pdfPage(r, false), `${r.name} Resume`).catch((e) => ({ error: String(e) }));
      setBusy('');
      if (res?.ok) toast.success('PDF saved'); else if (!res?.canceled) toast.error('Could not make the PDF');
      return;
    }
    if (!printPdf(r)) toast.error('Allow pop-ups to save the PDF');
  };
  const word = async () => {
    if (!ready()) return;
    setBusy('word');
    try { downloadBlob(await wordFile(r), `${safeName(`${r.name} Resume`)}.docx`); toast.success('Word file saved'); } catch { toast.error('Could not make the Word file'); } finally { setBusy(''); }
  };
  const restart = () => { if (window.confirm('Clear this resume and start again?')) { setR(EMPTY); setSource(''); } };

  const ItemTools = ({ k, i }) => (
    <div className="flex items-center gap-0.5">
      <button type="button" className={smallBtn} onClick={() => move(k, i, -1)} disabled={i === 0} aria-label="Move up"><ChevronUp size={15} /></button>
      <button type="button" className={smallBtn} onClick={() => move(k, i, 1)} disabled={i === r[k].length - 1} aria-label="Move down"><ChevronDown size={15} /></button>
      <button type="button" className={`${smallBtn} hover:text-rose-600`} onClick={() => remove(k, i)} aria-label="Remove"><Trash2 size={15} /></button>
    </div>
  );

  return (
    <div className="mt-4 grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      {/* form */}
      <div className="space-y-4 min-w-0">
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex-1 min-w-[220px]">
            <span className="block text-[12.5px] font-bold text-slate-700 dark:text-slate-200 mb-1">Start from</span>
            <select value={source} onChange={(e) => startFrom(e.target.value)} disabled={busy === 'load'} className={input}>
              <option value="">Blank resume</option>
              {(cvs || []).map((c) => <option key={c.id} value={c.id}>{c.name || c.file_name}{c.headline ? ` · ${c.headline}` : ''}</option>)}
            </select>
          </label>
          <button type="button" onClick={restart} className="h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-[13px] font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer"><RotateCcw size={15} /> Start again</button>
        </div>

        <Group title="About">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Full name"><input ref={nameRef} value={r.name} onChange={set('name')} className={input} placeholder="Priya Sharma" autoComplete="off" /></Field>
            <Field label="Job title"><input value={r.title} onChange={set('title')} className={input} placeholder="Senior Software Engineer" /></Field>
            <Field label="Email"><input type="email" value={r.email} onChange={set('email')} className={input} placeholder="name@email.com" autoComplete="off" /></Field>
            <Field label="Phone"><input value={r.phone} onChange={set('phone')} className={input} placeholder="+1 555 123 4567" autoComplete="off" /></Field>
            <Field label="City, State"><input value={r.location} onChange={set('location')} className={input} placeholder="Dallas, TX" /></Field>
            <Field label="LinkedIn"><input value={r.linkedin} onChange={set('linkedin')} className={input} placeholder="linkedin.com/in/…" /></Field>
            <Field label="GitHub" hint="optional"><input value={r.github} onChange={set('github')} className={input} /></Field>
            <Field label="Website" hint="optional"><input value={r.website} onChange={set('website')} className={input} /></Field>
            <Field label="Summary" hint="2–4 lines" full><textarea value={r.summary} onChange={set('summary')} className={area} placeholder="Engineer with 7 years building…" /></Field>
            <Field label="Skills" hint="separate with commas" full><textarea value={r.skills} onChange={set('skills')} className={area} placeholder="Java, Spring Boot, AWS, React, SQL" /></Field>
          </div>
        </Group>

        <Group title="Experience" onAdd={() => add('experience', { title: '', company: '', location: '', start: '', end: '', points: '' })} addLabel="Add a job">
          {r.experience.map((e, i) => (
            <div key={i} className="rounded-xl bg-slate-50 dark:bg-white/5 p-3">
              <div className="flex items-center justify-between mb-2"><span className="text-[13px] font-black text-slate-700 dark:text-slate-200">Job {i + 1}</span><ItemTools k="experience" i={i} /></div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Job title"><input value={e.title} onChange={setIn('experience', i, 'title')} className={input} /></Field>
                <Field label="Company"><input value={e.company} onChange={setIn('experience', i, 'company')} className={input} /></Field>
                <Field label="From"><input value={e.start} onChange={setIn('experience', i, 'start')} className={input} placeholder="Jan 2021" /></Field>
                <Field label="To"><input value={e.end} onChange={setIn('experience', i, 'end')} className={input} placeholder="Present" /></Field>
                <Field label="Location" hint="optional" full><input value={e.location} onChange={setIn('experience', i, 'location')} className={input} /></Field>
                <Field label="What you did" hint="one point per line" full><textarea value={e.points} onChange={setIn('experience', i, 'points')} className={area} placeholder={'Built a payments API used by 2M customers\nCut page load time by 40%'} /></Field>
              </div>
            </div>
          ))}
        </Group>

        <Group title="Education" onAdd={() => add('education', { degree: '', school: '', year: '' })} addLabel="Add education">
          {r.education.map((e, i) => (
            <div key={i} className="rounded-xl bg-slate-50 dark:bg-white/5 p-3">
              <div className="flex justify-end -mt-1 mb-1"><ItemTools k="education" i={i} /></div>
              <div className="grid gap-3 sm:grid-cols-[1fr_1fr_120px]">
                <Field label="Degree"><input value={e.degree} onChange={setIn('education', i, 'degree')} className={input} placeholder="B.Tech, Computer Science" /></Field>
                <Field label="School"><input value={e.school} onChange={setIn('education', i, 'school')} className={input} /></Field>
                <Field label="Year"><input value={e.year} onChange={setIn('education', i, 'year')} className={input} placeholder="2018" /></Field>
              </div>
            </div>
          ))}
        </Group>

        <Group title="Projects" onAdd={() => add('projects', { name: '', description: '' })} addLabel="Add a project">
          {!r.projects.length && <p className="text-[13px] text-slate-500">Optional.</p>}
          {r.projects.map((p, i) => (
            <div key={i} className="rounded-xl bg-slate-50 dark:bg-white/5 p-3">
              <div className="flex justify-end -mt-1 mb-1"><ItemTools k="projects" i={i} /></div>
              <div className="grid gap-3 sm:grid-cols-[1fr_2fr]">
                <Field label="Name"><input value={p.name} onChange={setIn('projects', i, 'name')} className={input} /></Field>
                <Field label="One line about it"><input value={p.description} onChange={setIn('projects', i, 'description')} className={input} /></Field>
              </div>
            </div>
          ))}
        </Group>

        <Group title="Certifications">
          <Field label="Certifications" hint="one per line, optional"><textarea value={r.certifications} onChange={set('certifications')} className={area} placeholder="AWS Certified Developer – Associate" /></Field>
        </Group>
      </div>

      {/* the resume */}
      <div className="min-w-0 xl:sticky xl:top-4 self-start">
        <div className="flex flex-wrap items-center gap-2 mb-3">
          <h3 className="flex-1 text-[15px] font-black text-slate-900 dark:text-white">Preview</h3>
          <button type="button" onClick={pdf} disabled={busy === 'pdf'} className="h-10 px-4 rounded-xl bg-brand-800 hover:bg-brand-900 text-white text-[13.5px] font-bold inline-flex items-center gap-1.5 cursor-pointer"><FileDown size={16} /> {busy === 'pdf' ? 'Making…' : 'Download PDF'}</button>
          <button type="button" onClick={word} disabled={busy === 'word'} className="h-10 px-4 rounded-xl border border-slate-300 dark:border-slate-600 text-[13.5px] font-bold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer disabled:opacity-60"><FileText size={16} /> {busy === 'word' ? 'Making…' : 'Download Word'}</button>
        </div>
        <div className="rounded-2xl bg-slate-200/70 dark:bg-black/30 p-3 sm:p-5 overflow-auto max-h-[80vh]">
          <style>{RESUME_CSS}</style>
          <div className="mx-auto bg-white shadow-lg w-full max-w-[794px] min-h-[600px] p-8 sm:p-12" dangerouslySetInnerHTML={{ __html: html }} />
        </div>
        <p className="mt-2 text-[12px] text-slate-500">Saved on this computer as you type. On the website, PDF opens the print window: choose “Save as PDF”.</p>
      </div>
    </div>
  );
}
