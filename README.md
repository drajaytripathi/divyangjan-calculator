# Divyangjan Disability Percentage Calculator

An **offline** tool that applies the Government of India disability-assessment
rules to key clinical findings and reports a disability percentage, with every
intermediate figure and clause citation shown so the arithmetic can be audited.

**Governing instrument:** S.O. 1338(E) dated **12 March 2024**, Ministry of Social
Justice & Empowerment (DEPwD), issued under **Section 56, Rights of Persons with
Disabilities Act, 2016 (49 of 2016)**.

It expressly **supersedes**:

- No. 16-21/2013-DD-III dated 25 April 2016
- No. 16-9/2014-DD-III [S.O. 76(E)] dated 4 January 2018

> A certificate of disability can be issued only by an authority designated under
> **Section 57** of the RPwD Act, 2016. This tool is a computational aid and is
> **not** a certificate, and not a substitute for the notified medical board.

## License

**Proprietary — All Rights Reserved.** Copyright (c) 2026 Vinyasvastha Foundation.

This project is **not open source**. It is distributed privately under a
proprietary "All Rights Reserved" license (see [`LICENSE`](./LICENSE)). No one
may copy, redistribute, modify, or reuse the source, build scripts, or compiled
app without the copyright holder's prior written permission.

> Note: the underlying rules and figures come from the Government of India
> gazette **S.O. 1338(E)** (RPwD Act, 2016). Under the Indian Copyright Act
> 1957, official gazettes and legislation are not copyrightable, so that
> government content remains available to everyone; this license covers only the
> author's original implementation (engine, rules-data structure, UI, tooling).

---

## Scope of this build

Deliberately restricted per the clinician's instruction:

| | |
|---|---|
| **Included** | English text of the notification, **pages 456–531**, Appendices **I–V** |
| **Excluded** | Visual impairment (II), Hearing impairment (III.A), Intellectual Disability (IQ/VSMS) |
| **Excluded** | Amputation (Section C, 5.x, 6.x) - assessed by the orthopaedic colleague; enters this tool only as a finished % in the multiple-disability composite |
| **Also excluded** | Appendices VI onward (Vineland, MISIC, WISC-IV, BKT, NIEPID IQ, NIMHANS, GLAD, ISAA) |

Only the **English** half of the gazette is used; the Devanagari half is not read
(its text layer is also garbled by the gazette's custom font encoding).

---

## What is implemented today

| Module | Clause | Gazette pages | Status |
|---|---|---|---|
| Multiple disability (composite) | 30.1–30.3 | 520–522 | Complete, incl. the notification's own worked examples |
| Locomotor — upper extremity | 1.1–1.3.6 | 456–459 | Complete numeric rules |
| Locomotor — lower extremity | 2.1–2.3 | 459–461 | Complete numeric rules |
| MRC muscle-strength grading | Appendix I | 460 | Complete |
| Cranial nerves (chronic neurological) | 25.6 | 501–502 | Cranial-nerve component only |
| Diagnosis-led (chronic neurological, cerebral palsy, spinal cord injury, lymphoedema, spine, blood disorders, dwarfism, leprosy cured, acid attack, speech & language, limb function, sensory deficit) | 25.4.1–25.4.9; 15.2–15.6; 13.3; 8.2; 3.3.1–4.8; 26–28; 17.3; 16.5–16.7; 14.8–14.9; 20.3–20.4; 12.1–12.2 | 461–466, 469–470, 472–474, 473–481, 486–488, 497–520 | 29 auto-scored diagnoses (stroke/mRS, Parkinsonism, epilepsy, ataxia, dystonia, chorea, ALS, neuropathy & myopathy, bladder dysfunction, CP GMFCS + MACS, SCI/ASIA, lymphoedema, cervical/thoracolumbar/lumbar spine, scoliosis, kyphosis, torso imbalance, haemophilia, thalassaemia, sickle cell, short stature/dwarfism, leprosy cured/EHF, acid attack by body part, speech SIA+OVCA, language/WAB aphasia, limb function rating 12.1 with 90-base combining, sensory deficit 12.2); 8 manual-entry |
| Locomotor - spine (base 3.3/4.3; cardiorespiratory add-on 4.5; torso imbalance and associated problems 4.6; miscellaneous conditions 4.9) | 3.3.1-4.3, 4.5, 4.6, 4.9 | 461-465 | Complete numeric rules, on its own "Spine" tab |
| Referral (psychological vs psychiatric, speech, TBI honesty note) + duration gate | 10.4; 1.1(a), 1.1(i); 20.3.2, 20.4.2, 20.5; 21.4-21.8; 22.3, 22.5; 23.2-23.5; 24.2-24.4; 25.1-25.3, 25.4.10, 25.4.11, 25.6, 25.7 | 456, 471, 473, 486-502 | 13 referral triggers (printable slips: trigger, expert, expected task, tool, clause+page, preconditions, deliverable), expert division of labour (psychologist / psychiatrist / SLP / neurologist), 8 report rules, 8 certificate-content rules, and a minimum-duration/entry-condition gate on every tab and every diagnosis (37 diagnosis rules) |

### Not yet encoded (present in pages 456–531, still to do)

| Module | Clause | Gazette pages |
|---|---|---|
| Club foot and allied conditions | Section D | 468–469 |
| Mental illness (IDEAS) | V, 24.x | 496–497 |
| Chronic neurological: multiple sclerosis, dementia (surfaced in the tool as manual-entry) | VI, 25.x | 497–502 |
| Muscular dystrophy, specific learning disability, tremors, generic chronic neurological condition (surfaced as manual-entry; no single % table printed) | 18, 22, 25.1–25.2 | 481–482, 491–493, 497–498 |

---

## Running it

Open the built file in any browser. No install, no server, no network:

```
app/divyangjan-calculator.html
```

It is a single self-contained HTML file (~172 KB) intended for a phone. Save it to
the phone's storage and open it in Chrome; `Save case` writes a JSON file you can
reopen later with `Load case`.

The build is verified to work from a plain `file://` origin with no server, which
is how it will actually be used.

### Rebuilding

```
python tools/build_app.py
```

The build inlines `src/engine.js` and `src/rules/SO-1338E-2024.json` into
`src/ui.html` and stamps both files' SHA-256 into the rules pack, so a saved case
can be traced back to the exact rules and engine that produced it.

### Tests

```
node tests/engine.test.js     # 93 tests - the rule engine
node tests/ui.test.js         # 55 tests - the built app, driven in a real DOM
```

or both at once:

```
python tools/run_tests.py
```

`tests/engine.test.js` includes the notification's **own printed worked examples**
(p521 and p522), so the arithmetic is verified against the government's own
numbers, not against my reading of them.

---

## The rules as implemented

### The combining formula

Used in nine places in the notification. It is **not** addition:

```
x = a + b - (a * b / 100)      a = higher value, b = lower value
```

For more than two components it is applied **successively, highest first**, the
result being fed forward as the new `a` (p521 30.2, p522 Step 3), capped at 100%.

Reference points used in tests: `combine(40,30)=58`, `combine(50,40)=70`,
`combine(70,30)=79`, `combine(75,60)=90`, `combine(95,95)=99.75`.

There is exactly **one** place in the notification that uses a different base:
clause **12.1** (p472, upper + lower limb functional rating in Parkinsonism)
combines by `x = a + b*(90 - a)/90`. The engine exposes this separately as
`combine90()` and refuses to mix the two bases; the formula was verified
against the gazette's own printed formula image on p472. Reference points:
`combine90(60,30)=70`, `combine90(45,45)=67.5`, `combine90(90,90)=90`.

### Multiple disability (30.2)

1. Each disability is scored under its own guidelines first.
2. Only individual scores **>= 25%** enter the composite; the rest are listed as excluded.
3. A score given as a **range** uses the **midpoint** - moderate 40-70% -> 55%,
   severe 71-99% -> 85%.
4. The highest two are combined, then the result is carried forward.
5. The person must still be referred to the standing multiple-disability board.

The notification prints two worked examples, both of which this engine reproduces
exactly: **58%** and **79%** (in the second, a 10% locomotor score is correctly
excluded).

### Upper extremity (1.1-1.3.6)

- Arm component is assigned **90%**: ROM (shoulder 20, elbow 20, wrist 10, hands 40),
  muscle strength, coordinated activities (10 activities x 9%).
- Hand component is assigned **90%** and is a plain **sum** of prehension (30%),
  sensation (30%) and strength (30%) - *not* a combination.
- Extremity = **combine(arm component, hand component)**.
- Additive weightages: dominant (mostly right) acquired extremity +10%;
  shortening (first inch nil, then +2% per inch); deformity 3/6, pain 3/6/9,
  loss of sensation 6/9, complications 3/6 - the last four together **capped at 10%**.

### Lower extremity (2.1-2.3)

- Mobility = combine(ROM loss, muscle strength loss); assigned 90%.
- Stability assigned 90%; Form B, ten activities x 9%.
- Total = **combine(mobility, stability)** - confirmed by clause 6.8 (p468), which
  states that where a single bone of the leg is lost the mobility and stability
  components "should be added together with the help of combining formula".
- Extra points: shortening (first half inch nil, then +4% per half inch);
  deformity 3/6, pain 3/6/9, sensation 6/9, complications 3/6 - **capped at 10%**
  excluding shortening.

### MRC strength (Appendix I)

| MRC | Qualitative | Loss of strength |
|---|---|---|
| 0 | Zero | 100% |
| 1 | Trace activity | 80% |
| 2 | Poor | 60% |
| 3 | Fair | 40% |
| 4 | Good | 20% |
| 5 | Normal | 0% |

The mean loss around a joint is **multiplied by 0.30** to express it in relation
to the limb.

### Amputation - deliberately not computed

Amputation (Section C, 5.1-5.3, 6.2) is **not** computed by this tool: it is
assessed by the orthopaedic colleague. The finished percentage enters this tool
only as a named component in the multiple-disability composite (30.2), where it
combines with the other components by the combining formula.

---

## Three points where the notification is silent, handled explicitly

These are the places where a careless implementation would invent a rule. Each is
declared in the rules file and surfaced in the UI rather than hidden in code.

1. **Rounding direction is not specified.** The notification says only
   *"Disability is to be certified as whole number and not as a fraction"*
   (1.1(g), 1.3.4, and repeated at pp. 469, 470, 475). It never says whether to
   round up, down or to nearest. Default here: **half-up**, configurable through
   `engine.rounding.mode` (`half_up` / `floor` / `ceil` / `none`). The unrounded
   value is always displayed next to the certified one.
2. **The ROM grade tables are printed as images.** The notification gives the
   grades qualitatively - mild = less than 1/3, moderate = up to 2/3, severe =
   almost total - and assigns the joint weightages, but the numeric
   grade-to-percentage tables did not survive as text and could not be verified.
   The app therefore **accepts measured ROM loss percentages directly** instead of
   guessing a mapping, and warns about this on every upper-extremity result.
   Appendix III (average normal ROM) is the intended reference.
3. **"Midpoint of the range" is stated in the multiple-disability clause.** It is
   applied by this tool wherever the guidelines express a disability as a band.
   If a certifying board applies a different convention, the rules file is the
   single place to change it.

---

## Provenance of the source document

The gazette PDF was not supplied with the request, so the authoritative copy was
retrieved from DEPwD's own "latest notified guidelines" link; the original host
was unreachable and a verified 200 archive snapshot was used instead.

- `source-pdfs/SO-1338E-2024-assessment-guidelines.pdf` - 73,111,418 bytes, 867 pages
- English section begins at page 456; Hindi occupies pages 1-455
- Page numbers cited throughout this project are the **printed gazette page
  numbers**, which coincide with the PDF page numbers from p456 onward
- Pages 529-531 carry no text layer at all (image-only forms)

Reproducible extraction tooling lives in `tools/`:

| Tool | Purpose |
|---|---|
| `probe.py` | identify a PDF: page count, S.O. numbers, dates |
| `fetch.py` | detached resumable downloader (survives the 30 s shell cap) |
| `extract_text.py` | full text extraction + per-page Hindi/English classification |
| `grep_pages.py` | regex search reporting gazette page numbers |
| `dump_pages.py` | print a page range, optionally grepping with context |
| `build_app.py` | inline engine + rules into the single-file app |
| `run_tests.py` | run both test suites, then auto-push a green build to GitHub |
| `git_autopush.py` | commit all tracked changes and push to `origin` (called by `run_tests.py`) |

---

## Next steps

1. **Encode the remaining in-scope modules** (mental illness/IDEAS, club foot)
   using the same data-driven pattern. Each addition needs its tables
   transcribed and its own tests; none should be added from memory.
2. **Wrap in an APK.** Because the app is one HTML file that performs no network
   access, an Android WebView shell needs no `INTERNET` permission at all - the
   strongest available privacy position under the DPDP Act, 2023, since disability
   data is sensitive personal data and would then be provably unable to leave the
   device.
3. Add a printable case summary that carries the clause citations for the file.
