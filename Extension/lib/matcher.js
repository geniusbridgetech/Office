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

  const YES_NO_Q = /^(do|does|are|is|have|has|will|would|can|could|did|were|was|may|should)\b/;
  const CONSENT = /\b(i )?(agree|consent|acknowledge|certify|attest|accept)\b.*\b(terms|privacy|policy|statement|true|accurate|complete|conditions|notice)|terms (and|&) conditions|privacy (policy|notice)|electronic signature|e-?sign/;
  const FILE_RESUME = /resume|cv|curriculum/;
  const FILE_OTHER = /cover letter|transcript|portfolio|writing sample/;

  const valueOf = (key, values) => {
    if (key.startsWith('=')) return values.derived[key.slice(1)] || '';
    const p = values.profile;
    if (key === '@field_of_study') return p.masters_field || p.bachelors_field || '';
    if (key === '@graduation') return p.masters_end || p.bachelors_end || '';
    if (key === 'preferred_name') return p.preferred_name || p.first_name || '';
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
    // Each keyword must start a word: "referred" must not match inside "preferred"
    try { re = new RegExp(`(?<![a-z0-9])(?:${entry.keywords})`, 'i'); } catch (e) { re = null; }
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
      // Upload buttons are often just labelled "Attach" — also look at the field's id / name
      const ft = `${label} ${meta}`;
      if (FILE_RESUME.test(ft) && !FILE_OTHER.test(ft)) return { kind: 'resume' };
      return { kind: 'skip', reason: 'Other document upload' };
    }
    const statement = /^(i|by (checking|clicking|submitting)) (hereby )?(certify|agree|acknowledge|consent|attest|confirm|understand|authori[sz]e)/.test(text);
    if ((CONSENT.test(text) || statement) && (['checkbox', 'radio', 'select'].includes(field.type) || !field.isLong || statement)) {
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
        // "Do you live near San Francisco?" must not get "Dallas, TX"; "May we contact your employer?" must not get "Acme"
        if (/\{/.test(entry.answer) && !/_answer\}/.test(entry.answer) && r.text && YES_NO_Q.test(text) && !/^(yes|no)\b/i.test(r.text) && !/\b(which|what|where) (is|are|state|country|city|type|kind|visa)\b|how many|please (list|enter|provide|state)|if (yes|so)\b/.test(text)) continue;
        return { kind: 'bank', entry, answer: r.text, missing: r.missing };
      }
    }
    return { kind: 'none' };
  }

  // ---------- choosing among options ----------
  const YES = /^(yes|y|true|i am\b(?! not)|i do\b(?! not)|i have\b(?! not)|i will\b(?! not)|i can\b(?! not)|authorized|agree)/;
  const NO = /^(no\b|n$|false|none\b|never\b|i am not|i'?m not|i do not|i don'?t|i have not|i haven'?t|i have never|i've never|i will not|i won'?t|i cannot|i can'?t|not )/;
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

  const US_STATES = { AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado', CT: 'Connecticut', DE: 'Delaware',
    DC: 'District of Columbia', FL: 'Florida', GA: 'Georgia', HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois', IN: 'Indiana', IA: 'Iowa', KS: 'Kansas', KY: 'Kentucky',
    LA: 'Louisiana', ME: 'Maine', MD: 'Maryland', MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota', MS: 'Mississippi', MO: 'Missouri', MT: 'Montana',
    NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey', NM: 'New Mexico', NY: 'New York', NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio',
    OK: 'Oklahoma', OR: 'Oregon', PA: 'Pennsylvania', RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas', UT: 'Utah',
    VT: 'Vermont', VA: 'Virginia', WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming' };

  // What an option says about sponsorship: 'needs', 'no-need' or null
  const NEG_SPONSOR = /(do not|don'?t|will not|won'?t|not|never|no longer|without)( and will not)?( currently)? (now or in the future )?(require|need)|without (any |employer |company |visa )*(sponsor|assistance)|any (u\.?s\.? )?employer|authori[sz]ed to work for any|no sponsorship/;
  const POS_SPONSOR = /(require|need|will need|requires)[^.]{0,60}(sponsor|visa|immigration|assistance)|sponsorship (is )?required/;
  const sponsorStance = (o) => (NEG_SPONSOR.test(o) ? 'no-need' : POS_SPONSOR.test(o) ? 'needs' : null);
  const visaWords = (v) => {
    const k = norm(v).replace(/[^a-z0-9]/g, '');
    if (!k) return null;
    if (/^h1b/.test(k)) return /h-?1-?b/;
    if (/stemopt/.test(k)) return /stem/;
    if (/opt|cpt|f1/.test(k)) return /\b(opt|cpt|f-?1)\b/;
    if (/^tn/.test(k)) return /\btn\b/;
    if (/^l[12]/.test(k)) return /\bl-?[12]\b/;
    if (/^h4/.test(k)) return /h-?4/;
    return null;
  };

  /**
   * Best option index for an answer, or -1. options: array of label strings.
   * ctx (optional): { question, derived, profile } — lets work-authorization questions be read by meaning.
   */
  function chooseOption(answer, options, ctx) {
    const a = norm(answer);
    if (!a || !options || !options.length) return -1;
    const opts = options.map((o) => norm(o));
    const placeholder = /^(select|choose|please select|--|—|-)( an?)?( option| one)?\.*$|^$/;
    const real = (i) => !placeholder.test(opts[i]);

    // Work authorization / sponsorship: pick the option whose meaning matches the visa, whatever Yes/No wording it uses
    const q = norm(ctx && ctx.question);
    const needs = ctx && ctx.derived && ctx.derived.needs_sponsorship;
    if (needs && /sponsor|authori[sz]|visa|immigration|work permit|right to work/.test(q)) {
      const stances = opts.map((o, k) => (real(k) ? sponsorStance(o) : null));
      if (stances.some(Boolean)) {
        const want = needs === 'Yes' ? 'needs' : 'no-need';
        const hits = stances.map((s, k) => (s === want ? k : -1)).filter((k) => k >= 0);
        if (hits.length === 1) return hits[0];
        if (hits.length > 1) {
          const visa = (ctx.profile && ctx.profile.visa_status) || '';
          const vw = visaWords(visa);
          const exact = vw ? hits.filter((k) => vw.test(opts[k])) : [];
          if (exact.length === 1) return exact[0];
          // "require sponsorship now" vs "in the future": H-1B needs it now (transfer); OPT / EAD / TN are authorized today
          const now = hits.filter((k) => /\bnow\b|currently|immediately/.test(opts[k]) && !/future/.test(opts[k]));
          const later = hits.filter((k) => /future|later|eventually/.test(opts[k]));
          if (now.length === 1 && later.length === 1) {
            if (/^h-?1/i.test(visa.trim())) return now[0];
            if (/opt|cpt|ead|tn|f-?1/i.test(visa)) return later[0];
          }
          return -1; // several kinds of sponsorship and none is clearly this visa → recruiter picks
        }
      }
      // "Yes, <some visa>" lists (no "require" wording): only pick when one option names this candidate's visa
      if (needs === 'Yes' && /^yes\b/.test(a)) {
        const yesOpts = opts.map((o, k) => (real(k) && /^yes\b/.test(o) ? k : -1)).filter((k) => k >= 0);
        if (yesOpts.length > 1) {
          const vw = visaWords(ctx.profile && ctx.profile.visa_status);
          const exact = vw ? yesOpts.filter((k) => vw.test(opts[k])) : [];
          return exact.length === 1 ? exact[0] : -1;
        }
      }
    }

    // Export-control lists ("Citizen of Cuba, Iran…", "None of the above")
    const SANCTIONED = /cuba|iran|north korea|syria|crimea|donetsk|luhansk/;
    if (opts.some((o) => SANCTIONED.test(o))) {
      const none = opts.findIndex((o, k) => real(k) && /^none( of the above)?\b/.test(o));
      if (none >= 0) return none;
    }

    // US state code ↔ name ("TX" ↔ "Texas", "(US) Texas", "US - Texas", "Texas, US")
    const up = String(answer || '').trim().toUpperCase();
    const stateIdx = (code) => {
      const name = simplify(US_STATES[code]);
      const c = code.toLowerCase();
      return opts.findIndex((o, k) => {
        if (!real(k)) return false;
        const so = simplify(o).replace(/\b(us|usa|united states)\b/g, ' ').replace(/\s+/g, ' ').trim();
        return so === name || so === c || so.startsWith(name + ' ') || so.endsWith(' ' + name);
      });
    };
    if (US_STATES[up]) {
      const i = stateIdx(up);
      if (i >= 0) return i;
    }

    // Countries written different ways
    const COUNTRY = /^(united states( of america)?|usa|us|u s a?|america)$/;
    if (COUNTRY.test(simplify(a))) {
      const i = opts.findIndex((o, k) => real(k) && COUNTRY.test(simplify(o).replace(/\s*\(.*\)$/, '')));
      if (i >= 0) return i;
    }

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
      i = opts.findIndex((o, k) => real(k) && /^no military|never served|not (a )?veteran|^no\b/.test(o));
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
    const cityState = String(answer || '').match(/,\s*([A-Za-z]{2})\s*$/);
    if (cityState && US_STATES[cityState[1].toUpperCase()]) {
      i = stateIdx(cityState[1].toUpperCase());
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

  const keywordRegex = (keywords) => new RegExp(`(?<![a-z0-9])(?:${keywords})`, 'i');
  const api = { norm, decide, chooseOption, resolve, keywordRegex };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.GBTMatcher = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
