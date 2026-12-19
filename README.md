# Divyangjan Disability Percentage Calculator

An **offline** calculator that applies the Government of India disability-assessment rules to key clinical findings and reports a disability percentage, showing every intermediate figure and clause citation so the arithmetic can be audited.

**Governing instrument:** S.O. 1338(E) dated **12 March 2024**, Ministry of Social Justice & Empowerment (DEPwD), issued under **Section 56, Rights of Persons with Disabilities Act, 2016 (49 of 2016)**. It expressly supersedes:

- No. 16-21/2013-DD-III dated 25 April 2016
- No. 16-9/2014-DD-III [S.O. 76(E)] dated 4 January 2018

> A certificate of disability can be issued only by an authority designated under **Section 57** of the RPwD Act, 2016. This tool is a computational aid. It is **not** a certificate and not a substitute for the notified medical board.

## What it does

A clinician enters measured findings (range of motion, muscle strength, functional ratings, diagnosis-specific scores). The engine applies the notification's rules, shows the working step by step with the clause and gazette page for each rule, and produces the certified whole-number percentage. Several components can be combined into a multiple-disability composite using the notification's own combining formula.

## Key features

- Works fully offline as a single HTML file, designed for use on a phone.
- Every result shows intermediate values, clause numbers and printed gazette page numbers.
- Reproduces the notification's own printed worked examples (58% and 79%) as test cases.
- Save a case to a JSON file and reload it later (`Save case` / `Load case`).
- Where the notification is silent or ambiguous, the choice is declared in the rules file and shown in the UI rather than hidden in code (see below).
- An Android WebView wrapper is included in `android/`.

## What is implemented

| Module | Clause | Status |
|---|---|---|
| Multiple disability (composite) | 30.1-30.3 | Complete, including the notification's worked examples |
| Locomotor - upper extremity | 1.1-1.3.6 | Complete numeric rules |
| Locomotor - lower extremity | 2.1-2.3 | Complete numeric rules |
| Locomotor - spine, cardiorespiratory add-on, torso imbalance, miscellaneous | 3.3.1-4.3, 4.5, 4.6, 4.9 | Complete numeric rules, own "Spine" tab |
| MRC muscle-strength grading | Appendix I | Complete |
| Cranial nerves | 25.6 | Cranial-nerve component only |
| Diagnosis-led scoring (stroke/mRS, Parkinsonism, epilepsy, ataxia, dystonia, chorea, ALS, neuropathy and myopathy, bladder dysfunction, cerebral palsy GMFCS and MACS, spinal cord injury/ASIA, lymphoedema, spine and scoliosis, haemophilia, thalassaemia, sickle cell, dwarfism, cured leprosy, acid attack, speech and language, limb function, sensory deficit) | 25.4, 15.2-15.6, 13.3, 8.2, 26-28, 17.3, 16.5-16.7, 14.8-14.9, 20.3-20.4, 12.1-12.2 | 29 auto-scored diagnoses, 8 manual-entry |
| Referral guidance and minimum-duration gate | 10.4, 20-25 and others | 13 referral triggers with printable slips, report and certificate-content rules, duration/entry-condition gate on every diagnosis |

**Scope of this build:** English text of the notification, pages 456-531 (Appendices I-V). Visual impairment, hearing impairment, intellectual disability and amputation are excluded; an amputation percentage assessed elsewhere can be entered as a finished value in the multiple-disability composite.

**Not yet encoded:** club foot and allied conditions, mental illness (IDEAS), and several chronic neurological conditions (multiple sclerosis, dementia, muscular dystrophy, specific learning disability, tremors), which are surfaced as manual entry.

## Download / install

There are no published releases yet. To use the calculator, open the built file in any browser (no install, no server, no network):

```
app/divyangjan-calculator.html
```

Save it to the phone's storage and open it in Chrome. To build the Android app yourself, see below.

## How the rules are applied

- **Combining formula** (used in nine places in the notification; it is not addition): `x = a + b - (a * b / 100)`, where `a` is the higher value. For more than two components it is applied successively, highest first, capped at 100%. Clause 12.1 is the one exception and uses `x = a + b*(90 - a)/90`; the engine keeps the two bases separate.
- **Multiple disability (30.2):** only individual scores of 25% or more enter the composite; a range uses its midpoint; the highest two are combined first and the result is carried forward.
- **Upper extremity:** arm and hand components are each assigned 90%, then combined. **Lower extremity:** mobility and stability are each assigned 90%, then combined. Additive weightages (shortening, deformity, pain, sensation, complications) follow the notification's caps.

### Where the notification is silent

1. **Rounding direction** is not specified (only "whole number and not as a fraction"). Default: half-up, configurable via `engine.rounding.mode` (`half_up`, `floor`, `ceil`, `none`). The unrounded value is always shown next to the certified one.
2. **ROM grade tables** are printed as images in the gazette and could not be verified as text, so the app accepts measured ROM loss percentages directly and warns about this on every upper-extremity result.
3. **Midpoint of a range** is stated for multiple disability and applied wherever guidelines give a band. The rules file is the single place to change it.

## Tech stack

- Calculation engine: plain JavaScript (`src/engine.js`)
- Rules as data: `src/rules/SO-1338E-2024.json`
- UI: single HTML page (`src/ui.html`), built into one self-contained file
- Android wrapper: Java, WebView, Gradle (two editions: `basic` and `ad`)
- Tests: Node.js scripts in `tests/`
- Build and extraction tooling: Python scripts in `tools/`

## How to build and test

Rebuild the single-file app (inlines the engine and rules and stamps their SHA-256 into the rules pack, so a saved case can be traced to the exact rules and engine that produced it):

```
python tools/build_app.py
```

Run the tests:

```
node tests/engine.test.js     # rule engine, includes the notification's printed worked examples
node tests/golden.test.js     # golden fixtures
node tests/ui.test.js         # the built app driven in a DOM (needs its test dependency installed)
```

Android app (needs JDK 17 and the Android SDK; the Gradle project is in `android/`):

1. Stage the large assets that are kept out of git: `python tools/stage_assets.py`
2. Add your own `android/app/google-services.json` from a Firebase project (it is not committed; the Gradle build applies the Google services plugin).
3. Build from `android/`, for example `gradle assembleBasicDebug`. The `ad` edition adds Play Billing and Firestore; the `basic` edition has none of these.

## Project structure

```
app/        built single-file calculator (HTML)
src/        engine.js, ui.html, rules JSON, reference images
tests/      engine, UI and golden-fixture tests
tools/      build, test and PDF-extraction scripts
android/    Android WebView wrapper (basic and ad editions)
PRIVACY.md  privacy policy
```

## Privacy and data

All calculations and saved cases stay on the device, and the calculator works offline. The monetised Android edition stores only a hashed device identifier and timestamps to remember the start of a free trial; purchases go through Google Play. Details, and how to make contact, are in [`PRIVACY.md`](./PRIVACY.md).

## License

Proprietary, **All Rights Reserved** (see [`LICENSE`](./LICENSE)). Copyright (c) 2026 Vinyasvastha Foundation. No one may copy, redistribute, modify or reuse the source, build scripts or compiled app without prior written permission.

The rules and figures come from a Government of India gazette. Official gazettes and legislation are not copyrightable under the Indian Copyright Act 1957, so that content remains available to everyone; the license covers only the original implementation (engine, rules-data structure, UI, tooling).
