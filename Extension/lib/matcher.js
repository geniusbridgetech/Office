/**
 * GBT Apply Assistant — rule-based matcher (no AI, no network).
 * Decides what to put in a form field from the candidate profile and the question bank.
 * Works in the browser (attaches to globalThis.GBTMatcher) and in Node (module.exports) for tests.
 */
(function (root) {
  const norm = (s) => String(s || '')
    .replace(/[*✱]/g, ' ')
    .replace(/\(required\)|\brequired\b|\(optional\)/gi, ' ')
    .replace(/[‘’]/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

  // Short labels like "First name", "Email", "City" → profile fields
  const FIELD_RULES = [
    { key: 'preferred_name', re: /preferred (first )?name|nick ?name/ },
    { key: 'first_name', re: /\b(first|given)[ _-]?name\b|^first$|\bfname\b/ },
    { key: 'last_name', re: /\b(last|family|sur)[ _-]?name\b|^last$|\blname\b|surname/ },
    { key: '=full_name', re: /^(full |legal |your )?name$|^name \(first and last\)|full legal name/ },
    { key: 'email', re: /e-?mail/ },
    { key: 'phone', re: /phone|mobile|cell|telephone|contact number/, not: /type|extension|country code|device/ },
    { key: 'address_line', re: /address( line)? ?1|street|^address$|mailing address|home address|current address/ },
    { key: 'city', re: /^city\b|\bcity$|town/ },
    { key: 'county', re: /\bcounty\b/ },
    { key: 'state', re: /^state\b|\bstate$|state \/ province|province|^region$/ },
    { key: 'zip', re: /zip|postal/ },
    { key: 'country', re: /^country\b|country of residence/ },
    { key: 'linkedin_url', re: /linked ?in/ },
    { key: 'portfolio_url', re: /website|portfolio|github|personal (site|url)|^url$/ },
    { key: 'date_of_birth', re: /date of birth|birth ?date|\bdob\b/ },
    { key: 'current_employer', re: /^(current |most recent )?(employer|company)( name)?$/ },
    { key: 'current_title', re: /^(current |most recent )?(job )?title$/ },
    { key: '=latest_university', re: /^(school|university|college|institution)( name)?$/ },
    { key: '=highest_degree', re: /^degree( type| level)?$/ },
    { key: '@field_of_study', re: /^(major|discipline|field of study|area of study)$/ },
    { key: '@graduation', re: /graduation (date|year)|^end date \(?year\)?$/ },
    { key: 'years_experience', re: /^(total )?years of experience$/ },
    { key: 'expected_salary_annual', re: /^(desired|expected) (salary|pay|compensation)$/ },
    { key: '=location', re: /^(current )?location$/ },
  ];

  const AUTOCOMPLETE = {
    'given-name': 'first_name', 'family-name': 'last_name', name: '=full_name', email: 'email', tel: 'phone',
    'tel-national': 'phone', 'address-line1': 'address_line', 'street-address': 'address_line', 'address-level2': 'city',
    'address-level1': 'state', 'postal-code': 'zip', 'country-name': 'country', country: 'country', bday: 'date_of_birth',
    nickname: 'preferred_name', organization: 'current_employer', 'organization-title': 'current_title',
  };

  const CONSENT = /\b(i )?(agree|consent|acknowledge|certify|attest|accept)\b.*\b(terms|privacy|policy|statement|true|accurate|complete|conditions|notice)|terms (and|&) conditions|privacy (policy|notice)|electronic signature|e-?sign/;
  const FILE_RESUME = /resume|cv|curriculum/;
  const FILE_OTHER = /cover letter|transcript|portfolio|writing sample/;

  const valueOf = (key, values) => {
    if (key.startsWith('=')) return values.derived[key.slice(1)] || '';
    const p = values.profile;
    if (key === '@field_of_study') return p.masters_field || p.bachelors_field || '';
    if (key === '@graduation') return p.masters_end || p.bachelors_end || '';
    return p[key] || '';
  };

  /** Replace {placeholders}; returns '' if any placeholder is empty (so we never send half answers). */
  const resolve = (template, values) => {
    let missing = null;
    const out = String(template || '').replace(/\{(\w+)\}/g, (m, k) => {
      const v = values.derived[k] !== undefined ? values.derived[k] : values.profile[k];
      if (v === undefined || v === null || String(v).trim() === '') missing = k;
      return v === undefined || v === null ? '' : String(v);
    });
    return { text: missing ? '' : out.trim(), missing };
  };

  const compiled = new WeakMap();
  const regexFor = (entry) => {
    if (compiled.has(entry)) return compiled.get(entry);
    let re = null;
    try { re = new RegExp(entry.keywords, 'i'); } catch (e) { re = null; }
    compiled.set(entry, re);
    return re;
  };

  /**
   * Decide the answer for one field.
   * field: { label, name, id, placeholder, autocomplete, type, isLong, options? }
   * Returns { kind: 'profile'|'bank'|'consent'|'resume'|'skip'|'none', key?, entry?, answer?, missing? }
   */
  function decide(field, values) {
    const label = norm(field.label);
    const meta = norm([field.name, field.id, field.placeholder].filter(Boolean).join(' '));
    const text = label || meta;

    if (field.type === 'file') {
      if (FILE_RESUME.test(text) && !FILE_OTHER.test(text)) return { kind: 'resume' };
      return { kind: 'skip', reason: 'Other document upload' };
    }
    if (CONSENT.test(text) && (field.type === 'checkbox' || field.type === 'radio' || !field.isLong)) {
      return { kind: 'consent' };
    }

    const ac = String(field.autocomplete || '').toLowerCase().split(/\s+/).pop();
    if (AUTOCOMPLETE[ac]) {
      const key = AUTOCOMPLETE[ac];
      return { kind: 'profile', key, answer: valueOf(key, values), missing: valueOf(key, values) ? null : key };
    }

    // Short labels → profile fields (questions are long and go to the bank)
    const short = text.length <= 45 && !/\?/.test(text);
    if (short) {
      for (const rule of FIELD_RULES) {
        if ((rule.re.test(label) || (!label && rule.re.test(meta))) && !(rule.not && rule.not.test(text))) {
          const v = valueOf(rule.key, values);
          return { kind: 'profile', key: rule.key, answer: v, missing: v ? null : rule.key.replace(/^[=@]/, '') };
        }
      }
    }

    // Question bank (highest priority first)
    for (const entry of values.answers) {
      const re = regexFor(entry);
      if (re && re.test(text)) {
        const r = resolve(entry.answer, values);
        return { kind: 'bank', entry, answer: r.text, missing: r.missing };
      }
    }
    return { kind: 'none' };
  }

  // ---------- choosing among options ----------
  const YES = /^(yes|y|true|i am\b(?! not)|i do\b(?! not)|i have\b(?! not)|i will\b(?! not)|i can\b(?! not)|authorized|agree)/;
  const NO = /^(no\b|n$|false|i am not|i do not|i don'?t|i have not|i haven'?t|i will not|i won'?t|i cannot|i can'?t|not )/;
  const DECLINE = /decline|prefer not|do not wish|don'?t wish|not wish to|choose not|not to (answer|disclose|say|identify|self)|do not want to answer|rather not/;
  const simplify = (s) => norm(s).replace(/'s\b/g, 's').replace(/\bdegree\b/g, '').replace(/[^a-z0-9+ ]/g, ' ').replace(/\s+/g, ' ').trim();

  const numberIn = (s) => {
    const m = String(s).match(/\d+(\.\d+)?/);
    return m ? Number(m[0]) : null;
  };
  const rangeOf = (s) => {
    const t = norm(s);
    const nums = (t.match(/\d+(\.\d+)?/g) || []).map(Number);
    if (!nums.length) return null;
    if (/\+|or more|and above|over|more than|greater/.test(t)) return [nums[0], Infinity];
    if (/less than|under|below|fewer/.test(t)) return [-Infinity, nums[0]];
    if (nums.length >= 2) return [nums[0], nums[1]];
    return [nums[0], nums[0]];
  };

  /** Best option index for an answer, or -1. options: array of label strings. */
  function chooseOption(answer, options) {
    const a = norm(answer);
    if (!a || !options || !options.length) return -1;
    const opts = options.map((o) => norm(o));
    const placeholder = /^(select|choose|please select|--|—|-)( an?)?( option| one)?\.*$|^$/;
    const real = (i) => !placeholder.test(opts[i]);

    let i = opts.findIndex((o, k) => real(k) && o === a);
    if (i >= 0) return i;
    const sa = simplify(a);
    i = opts.findIndex((o, k) => real(k) && simplify(o) === sa);
    if (i >= 0) return i;

    if (DECLINE.test(a)) return opts.findIndex((o, k) => real(k) && DECLINE.test(o));
    if (/^yes\b/.test(a)) {
      i = opts.findIndex((o, k) => real(k) && YES.test(o));
      if (i >= 0) return i;
    }
    if (/^no\b/.test(a)) {
      i = opts.findIndex((o, k) => real(k) && NO.test(o));
      if (i >= 0) return i;
    }
    if (/not a protected veteran|not a veteran/.test(a)) {
      i = opts.findIndex((o, k) => real(k) && /not a (protected )?veteran|i am not a/.test(o));
      if (i >= 0) return i;
    }
    // Numbers against ranges (years of experience, salary bands)
    const n = numberIn(a);
    if (n !== null && /^\$?[\d,.]+\s*(k|years?|yrs?|\+)?$/.test(a.replace(/,/g, ''))) {
      i = opts.findIndex((o, k) => {
        if (!real(k)) return false;
        const r = rangeOf(o.replace(/,/g, '').replace(/(\d)k\b/g, '$1000'));
        return r && n >= r[0] && n <= r[1];
      });
      if (i >= 0) return i;
    }
    // Containment either way (min 3 chars)
    i = opts.findIndex((o, k) => real(k) && sa.length >= 3 && simplify(o).startsWith(sa));
    if (i >= 0) return i;
    i = opts.findIndex((o, k) => real(k) && sa.length >= 3 && simplify(o).includes(sa));
    if (i >= 0) return i;
    i = opts.findIndex((o, k) => real(k) && simplify(o).length >= 3 && sa.includes(simplify(o)));
    return i;
  }

  const api = { norm, decide, chooseOption, resolve };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.GBTMatcher = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
