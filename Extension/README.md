# GBT Apply Assistant

Free Chrome extension that fills job applications from a GBT Office candidate profile. The recruiter
checks the form and clicks the site's own **Submit**, then logs it. Every application is stored in
GBT Office. No AI service and no paid API: it uses fixed rules plus the question bank.

## Install (each recruiter's laptop)

1. In GBT Office open **Applications → Chrome extension** and download the zip (or use this folder).
2. Unzip it into a folder you keep.
3. Chrome → `chrome://extensions` → turn on **Developer mode** → **Load unpacked** → pick the folder.
4. Pin the extension, click it, sign in with your GBT Office account.
   The server is `https://office.geniusbridgetech.com:2100` by default (⚙ to change it).

## Daily use

1. Sign in to the job site as the candidate yourself (passwords stay in your password manager).
2. Open the application form, click the extension, choose the candidate, click **Fill this application**.
3. Colours on the page: **green** filled, **amber** please check, **red** needs you.
4. Fix red fields, finish any CAPTCHA, then click the site's **Submit**.
5. Click **Log as submitted** (in the popup or the panel on the page).
   Multi-page forms (Workday etc.): click **Fill** again on each page.

## What it fills and how

| Source | Examples |
| --- | --- |
| Candidate profile (Applications → Candidate profiles) | name, email, phone, address, education, salary, years of experience, LinkedIn |
| Worked out from the profile | sponsorship and work authorization (from visa status), highest degree, remote/hybrid/onsite |
| Question bank (Applications → Question bank) | background check, how did you hear, non-compete, relatives, references… |
| Resume | the candidate's resume from the pipeline is attached to the resume upload |

Rules it always keeps:

- Never clicks Submit, never ticks terms / consent / signature boxes.
- Never reads, fills or stores passwords.
- Sponsorship answers follow the candidate's visa (USC/GC = no sponsorship; others = sponsorship needed),
  unless "Needs sponsorship?" is set on the profile.
- Gender, race, veteran, disability: the candidate's own choice, otherwise "decline to answer".
- Only fills empty fields. Long free-text questions are left for the recruiter.
- No CAPTCHA solving.

## Where records are stored (GBT Office database)

| Table | What |
| --- | --- |
| `job_applications` | one row per application: candidate, site, company, job title, link, status, answers filled, fields left for the recruiter, screenshot, who applied, when |
| `apply_profiles` | the application profile (credential form) per candidate, as JSON — no passwords |
| `apply_answers` | the question bank (keywords → answer) |
| `resume_marketing_history` | each **submitted** application is also added here, so it shows in Marketing submissions |
| `pipeline_events` | a "SUBMISSION" event on the candidate's timeline |

Same job link + same candidate is flagged as a duplicate (you can still log it again).
Recruiters see only their own candidates; Admin / HR / Managers see everyone.
In the extension itself only the GBT Office sign-in token and the selected candidate are kept (Chrome local storage).

## Files

- `manifest.json` — Chrome MV3 manifest (site list in `host_permissions`)
- `background.js` — talks to the GBT Office API, injects the filler, takes the screenshot
- `popup/` — sign in, candidate picker, Fill / Log buttons
- `content/filler.js` — finds fields and their questions, fills, highlights, on-page panel
- `lib/matcher.js` — the rules: field → profile value, question → bank answer, answer → option
- `test/` — `node Extension/test/matcher.test.js`, and mock forms in `test/mock/`

After changing the extension run `sh Extension/pack.sh` to rebuild the download, and bump `version` in `manifest.json`.
