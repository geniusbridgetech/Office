// Pulls REAL application questions from public Greenhouse job boards and shows what the matcher answers.
// Run: node Extension/test/real-questions.js gitlab stripe airbnb   (needs internet; nothing is submitted)
const M = require('../lib/matcher.js');
const { deriveAnswers, SEED_ANSWERS } = require('../../Api/Route/Api/Apply/applyRules.js');
const answers = SEED_ANSWERS.map(([category, priority, keywords, question, answer]) => ({ category, priority, keywords, question, answer })).sort((a, b) => b.priority - a.priority);
const base = { first_name: 'Asha', last_name: 'Patel', email: 'a@x.com', phone: '(312) 555-0144', city: 'Dallas', state: 'TX', zip: '75201', country: 'United States',
  linkedin_url: 'https://linkedin.com/in/asha', years_experience: '8', expected_salary_annual: '120000', work_mode: 'Remote, Hybrid', willing_to_relocate: 'Yes',
  current_employer: 'Acme Corp', current_title: 'Java Developer', masters_degree: 'MS Computer Science', masters_university: 'University of Texas at Dallas' };
const P = { H1B: { ...base, visa_status: 'H1B' }, GC: { ...base, visa_status: 'GC' } };
const V = Object.fromEntries(Object.entries(P).map(([k, p]) => [k, { profile: p, derived: deriveAnswers(p), answers }]));
const boards = process.argv.slice(2);
(async () => {
  const out = [];
  for (const b of boards) {
    let jobs = [];
    try { jobs = (await (await fetch(`https://boards-api.greenhouse.io/v1/boards/${b}/jobs`)).json()).jobs || []; } catch (e) { continue; }
    const us = jobs.filter((j) => /united states|remote|usa|, [A-Z]{2}\b|new york|san francisco/i.test(j.location?.name || '')).slice(0, 2);
    for (const j of us) {
      const d = await (await fetch(`https://boards-api.greenhouse.io/v1/boards/${b}/jobs/${j.id}?questions=true`)).json();
      const qs = [...(d.questions || []), ...((d.demographic_questions?.questions) || []).map((q) => ({ ...q, fields: [{ type: 'multi_value_single_select', values: (q.answer_options || []).map((o) => ({ label: o.label })) }] }))];
      for (const q of qs) {
        const f = q.fields?.[0] || {};
        const type = f.type === 'input_file' ? 'file' : /select/.test(f.type || '') ? 'select' : f.type === 'textarea' ? 'textarea' : 'text';
        const opts = (f.values || []).map((v) => v.label);
        const res = {};
        for (const [k, vals] of Object.entries(V)) {
          const dd = M.decide({ label: q.label, name: f.name, id: f.name, type, isLong: q.label.length > 45 || type === 'textarea' }, vals);
          let a = dd.answer || '';
          if (a && opts.length) { const i = M.chooseOption(a, opts, { question: q.label, ...vals }); a = i >= 0 ? `[${opts[i]}]` : `NO-OPTION(${a})`; }
          res[k] = dd.kind === 'resume' ? 'RESUME' : dd.kind === 'consent' ? 'CONSENT' : dd.kind === 'skip' ? 'SKIP' : a || (dd.kind === 'none' ? '-' : `MISSING(${dd.missing})`);
        }
        out.push({ board: b, label: q.label.replace(/\s+/g, ' ').slice(0, 140), required: !!q.required, opts, ...res });
      }
    }
  }
  if (process.env.OUT) require('fs').writeFileSync(process.env.OUT, JSON.stringify(out, null, 1));
  for (const o of out) console.log(`${o.board} | ${o.label.slice(0, 90)} | H1B: ${o.H1B} | GC: ${o.GC}`);
  const uniq = new Map(); out.forEach((o) => uniq.set(o.label, o));
  console.log('boards', boards.length, 'questions', out.length, 'unique', uniq.size);
})();
