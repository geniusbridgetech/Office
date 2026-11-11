// Test harness: runs the real filler with a sample bundle and checks the result.
window.chrome = window.chrome || { runtime: { sendMessage: (m, cb) => cb && cb({ ok: true, message: 'mock' }) } };
window.TEST_BUNDLE = {
  candidate: { id: 1, name: 'Asha Patel' },
  profile: {
    first_name: 'Asha', last_name: 'Patel', email: 'asha.mkt@gmail.com', phone: '(312) 555-0144', city: 'Dallas', state: 'Texas',
    zip: '75201', country: 'United States', linkedin_url: 'https://linkedin.com/in/asha', years_experience: '8', visa_status: 'H1B',
    expected_salary_annual: '120000', work_mode: 'Remote, Hybrid', willing_to_relocate: 'Yes', address_line: '100 Main St',
    masters_degree: 'MS Computer Science', masters_university: 'University of Texas at Dallas', current_employer: 'Acme Corp',
  },
  answers: [], resume: { name: 'Asha_Patel_Resume.pdf', data_url: 'data:application/pdf;base64,JVBERi0xLjQKJSVFT0YK' },
};
window.runTest = async (expect) => {
  const [rules, seed] = await Promise.all([fetch('/Api/Route/Api/Apply/applyRules.js').then((r) => r.text())]);
  const mod = { exports: {} };
  new Function('module', 'exports', 'require', rules)(mod, mod.exports, () => ({}));
  const R = mod.exports;
  TEST_BUNDLE.derived = R.deriveAnswers(TEST_BUNDLE.profile);
  TEST_BUNDLE.answers = R.SEED_ANSWERS.map(([category, priority, keywords, question, answer], i) => ({ id: i + 1, category, priority, keywords, question, answer }));
  const summary = await window.GBTFiller.run(TEST_BUNDLE);
  const results = expect.map(([sel, want, how]) => {
    const el = document.querySelector(sel);
    let got;
    if (!el) got = '(missing element)';
    else if (how === 'checked') got = el.checked;
    else if (how === 'status') got = el.dataset.gbtStatus || '';
    else if (how === 'files') got = el.files && el.files[0] ? el.files[0].name : '';
    else if (how === 'text') got = el.textContent.trim();
    else if (el.tagName === 'SELECT') got = el.options[el.selectedIndex].text;
    else got = el.value;
    return { sel, want, got, ok: got === want };
  });
  window.TEST_RESULT = { summary, results, pass: results.filter((r) => r.ok).length, fail: results.filter((r) => !r.ok).length };
  return window.TEST_RESULT;
};
// ?autorun fills the form on load (used for screenshots of the on-page panel); ?min shows it minimized
if (/autorun/.test(location.search)) window.addEventListener('load', async () => {
  await window.runTest([]);
  if (/min/.test(location.search)) document.getElementById('gbt-apply-panel').shadowRoot.getElementById('min').click();
});
