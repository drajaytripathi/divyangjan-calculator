/*!
 * Tests for the Divyangjan disability assessment engine.
 *
 * The strongest tests here are the WORKED EXAMPLES PRINTED IN THE GAZETTE
 * ITSELF (p521 Example 1, p522 Example 2). If the engine cannot reproduce the
 * government's own published arithmetic, it is wrong.
 *
 * Run:  node tests/engine.test.js
 */
'use strict';

var path = require('path');
var engine = require(path.join(__dirname, '..', 'src', 'engine.js'));
var rules = require(path.join(__dirname, '..', 'src', 'rules', 'SO-1338E-2024.json'));

var passed = 0;
var failed = 0;

function group(name) {
  console.log('\n' + name);
}

function test(name, fn) {
  try {
    fn();
    passed++;
    console.log('  PASS  ' + name);
  } catch (err) {
    failed++;
    console.log('  FAIL  ' + name);
    console.log('        ' + err.message);
  }
}

function eq(actual, expected, label) {
  if (actual !== expected) {
    throw new Error((label || 'value') + ': expected ' + expected + ', got ' + actual);
  }
}

function close(actual, expected, tol, label) {
  var t = tol === undefined ? 1e-9 : tol;
  if (Math.abs(actual - expected) > t) {
    throw new Error((label || 'value') + ': expected ' + expected + ' (+/-' + t + '), got ' + actual);
  }
}

function throws(fn, label) {
  try {
    fn();
  } catch (e) {
    return e;
  }
  throw new Error((label || 'call') + ': expected it to throw, but it did not');
}

// Amputation (Section C) is assessed by the orthopaedic colleague, so there is no
// amputation helper here. See the regression guard at the end of this file.

/* ------------------------------------------------------------------ *
 * 1. Combining formula
 * ------------------------------------------------------------------ */
group('Combining formula  x = a + b - (a*b/100)');

test('40 and 30 combine to 58 (gazette p521 Example 1)', function () {
  eq(engine.combine(40, 30), 58);
});

test('order does not matter: a=higher/b=lower is normalised', function () {
  eq(engine.combine(30, 40), 58);
});

test('combining with 0 is a no-op', function () {
  eq(engine.combine(45, 0), 45);
  eq(engine.combine(0, 45), 45);
});

test('combining 100 with anything saturates at 100', function () {
  eq(engine.combine(100, 70), 100);
});

test('known values: 50+40=70, 70+30=79, 70+20=76, 95+95=99.75', function () {
  eq(engine.combine(50, 40), 70);
  eq(engine.combine(70, 30), 79);
  eq(engine.combine(70, 20), 76);
  eq(engine.combine(95, 95), 99.75);
});

test('successive combination sorts descending and audits every step', function () {
  var out = engine.combineSuccessive([30, 50, 40]);
  eq(out.value, 79, '50 then 40 then 30');
  eq(out.steps.length, 3, 'step count');
});

test('non-numeric entries are ignored rather than poisoning the result', function () {
  eq(engine.combineSuccessive([50, NaN, 40, undefined]).value, 70);
});

/* ------------------------------------------------------------------ *
 * 2. Rounding and ranges
 * ------------------------------------------------------------------ */
group('Whole-number certification and range midpoints');

test('half_up is the declared default mode', function () {
  eq(engine.roundWhole(57.5), 58);
  eq(engine.roundWhole(57.49), 57);
});

test('floor and ceil exist because the gazette is silent on direction', function () {
  eq(engine.roundWhole(57.9, 'floor'), 57);
  eq(engine.roundWhole(57.1, 'ceil'), 58);
});

test("'none' mode preserves the fraction for inspection", function () {
  eq(engine.roundWhole(57.5, 'none'), 57.5);
});

test('an unknown rounding mode is rejected, never silently ignored', function () {
  throws(function () { engine.roundWhole(10, 'bankers'); }, 'unknown mode');
});

test('range midpoints: moderate 40-70 -> 55, severe 71-99 -> 85', function () {
  eq(engine.midpoint(40, 70), 55);
  eq(engine.midpoint(71, 99), 85);
});

test('bandLookup returns the matching band and refuses gaps', function () {
  var bands = [{ min: 10, max: 20, value: 5 }, { min: 21, max: 30, value: 9 }];
  eq(engine.bandLookup(bands, 15).value, 5);
  eq(engine.bandLookup(bands, 20).value, 5, 'upper bound is inclusive');
  eq(engine.bandLookup(bands, 21).value, 9, 'lower bound is inclusive');
  eq(engine.bandLookup(bands, 30).value, 9);
  throws(function () { engine.bandLookup(bands, 20.5); }, 'a gap between integer bands must be refused');
  throws(function () { engine.bandLookup(bands, 31); }, 'out of range must be refused');
});

/* ------------------------------------------------------------------ *
 * 3. MRC muscle strength (Appendix I -> p460 2.1.3)
 * ------------------------------------------------------------------ */
group('MRC grading (Appendix I, p460 2.1.3)');

test('grade -> loss mapping 0..5 = 100/80/60/40/20/0', function () {
  eq(engine.MRC_LOSS_PERCENT[0], 100);
  eq(engine.MRC_LOSS_PERCENT[1], 80);
  eq(engine.MRC_LOSS_PERCENT[2], 60);
  eq(engine.MRC_LOSS_PERCENT[3], 40);
  eq(engine.MRC_LOSS_PERCENT[4], 20);
  eq(engine.MRC_LOSS_PERCENT[5], 0);
});

test('mean loss around a joint is multiplied by 0.30', function () {
  eq(engine.mrcToLimbPercent([5, 5]).contribution, 0);
  close(engine.mrcToLimbPercent([0, 0]).mean, 100);
  close(engine.mrcToLimbPercent([0, 0]).contribution, 30);
  close(engine.mrcToLimbPercent([3, 5]).mean, 20);
  close(engine.mrcToLimbPercent([3, 5]).contribution, 6);
});

test('an empty grade list yields zero rather than NaN', function () {
  eq(engine.mrcToLimbPercent([]).contribution, 0);
});

/* ------------------------------------------------------------------ *
 * 4. Multiple disability - the gazette's own worked examples
 * ------------------------------------------------------------------ */
group('Multiple Disability (p520-522, clauses 30.1-30.3)');

test('GAZETTE EXAMPLE 1 (p521): hearing 40 + visual 30 => 58%', function () {
  var out = engine.computeMultipleDisability({
    entries: [
      { name: 'Hearing impairment', percent: 40 },
      { name: 'Visual impairment', percent: 30 }
    ]
  });
  eq(out.raw_percent, 58);
  eq(out.certified_percent, 58);
});

test('GAZETTE EXAMPLE 2 (p522): ID 50 + hearing 40 + visual 30 + locomotor 10 => 79% with locomotor excluded', function () {
  var out = engine.computeMultipleDisability({
    entries: [
      { name: 'Intellectual disability', percent: 50 },
      { name: 'Hearing impairment', percent: 40 },
      { name: 'Visual impairment', percent: 30 },
      { name: 'Locomotor disability', percent: 10 }
    ]
  });
  eq(out.raw_percent, 79);
  eq(out.certified_percent, 79);
  eq(out.components.included.length, 3, 'three included');
  eq(out.components.excluded.length, 1, 'one excluded');
  eq(out.components.excluded[0].name, 'Locomotor disability');
});

test('the 25% threshold is inclusive', function () {
  eq(engine.computeMultipleDisability({
    entries: [{ name: 'A', percent: 25 }, { name: 'B', percent: 40 }]
  }).components.included.length, 2);

  var below = engine.computeMultipleDisability({
    entries: [{ name: 'A', percent: 24 }, { name: 'B', percent: 40 }]
  });
  eq(below.components.included.length, 1);
  eq(below.raw_percent, 40, 'only B contributes');
});

test('range inputs use the midpoint (moderate 40-70 -> 55, severe 71-99 -> 85)', function () {
  var out = engine.computeMultipleDisability({
    entries: [
      { name: 'Mental illness (moderate)', range: { lo: 40, hi: 70 } },
      { name: 'Chronic neurological (severe)', range: { lo: 71, hi: 99 } }
    ]
  });
  close(out.raw_percent, 85 + 55 - (85 * 55) / 100, 1e-9, '93.25');
  eq(out.certified_percent, 93);
});

test('an entry with neither percent nor range is rejected loudly', function () {
  throws(function () {
    engine.computeMultipleDisability({ entries: [{ name: 'Mystery' }] });
  }, 'missing percent');
});

test('nothing above threshold yields 0 with a warning, not an error', function () {
  var out = engine.computeMultipleDisability({ entries: [{ name: 'A', percent: 10 }] });
  eq(out.certified_percent, 0);
  eq(out.warnings.length >= 1, true);
});

/* ------------------------------------------------------------------ *
 * 6. Upper extremity (1.1-1.3.6)
 * ------------------------------------------------------------------ */
group('Upper extremity (clauses 1.1-1.3.6)');

test('hand component is the SUM of prehension, sensation and strength (1.3.5)', function () {
  eq(engine.handComponent({ prehension: 12, sensation: 9, strength: 20 }), 41);
});

test('notified sub-values reconcile exactly', function () {
  eq(8 + 5 + 6 + 6 + 5, 30, 'prehension: opposition 8, lateral pinch 5, cylindrical 6, spherical 6, hook 5');
  eq(9 + 6 + 5 + 5 + 5, 30, 'sensation: thumb 9, index 6, middle 5, ring 5, little 5');
  eq(20 + 10, 30, 'strength: grip 20, pinch 10');
  eq(20 + 20 + 10 + 40, 90, 'ROM weightage: shoulder 20, elbow 20, wrist 10, hands 40');
  eq(9 * 10, 90, 'coordinated activities: 10 x 9%');
});

test('arm component combines ROM, strength and coordinated activities', function () {
  var out = engine.computeUpperExtremity({ arm: { rom: 20, strength: 30, coordinated: 9 } });
  close(out.components.arm_component, engine.combine(engine.combine(30, 20), 9));
});

test('extremity combines arm and hand components (1.3.6)', function () {
  var out = engine.computeUpperExtremity({
    arm: { rom: 0, strength: 0, coordinated: 0 },
    hand: { prehension: 30, sensation: 0, strength: 0 }
  });
  eq(out.certified_percent, 30, 'hand-only impairment passes straight through');
});

test('associated problems are capped at 10% (p459)', function () {
  var out = engine.computeUpperExtremity({
    hand: { prehension: 0, sensation: 0, strength: 0 },
    extras: { deformity: 'non_functional', pain: 'severe', sensation_loss: 'complete', complications: 'deep' }
  });
  eq(out.components.additive_weightage, 10, '6+9+9+6 = 30, capped to 10');
  eq(out.warnings.length >= 1, true);
});

test('shortening: first inch adds nothing, each further inch adds 2%', function () {
  eq(engine.computeUpperExtremity({
    hand: { prehension: 10, sensation: 0, strength: 0 },
    shortening_inches: 1
  }).components.additive_weightage, 0);
  eq(engine.computeUpperExtremity({
    hand: { prehension: 10, sensation: 0, strength: 0 },
    shortening_inches: 3
  }).components.additive_weightage, 4, '2 inches beyond the first x 2%');
});

test('dominant acquired extremity adds 10%', function () {
  var out = engine.computeUpperExtremity({
    hand: { prehension: 20, sensation: 0, strength: 0 },
    dominant_acquired: true
  });
  eq(out.certified_percent, 30, '20 + 10');
});

test('result never exceeds 100% and the ROM caveat is always surfaced', function () {
  var out = engine.computeUpperExtremity({
    arm: { rom: 90, strength: 90, coordinated: 90 },
    hand: { prehension: 30, sensation: 30, strength: 30 },
    dominant_acquired: true,
    shortening_inches: 10
  });
  eq(out.certified_percent, 100);
  eq(out.warnings.join(' ').indexOf('ROM') !== -1, true, 'ROM-table caveat present');
});

/* ------------------------------------------------------------------ *
 * 7. Lower extremity and cranial nerves
 * ------------------------------------------------------------------ */
group('Lower extremity (2.1-2.3) and cranial nerves (25.6)');

test('mobility = combine(ROM, strength); total = combine(mobility, stability)', function () {
  var out = engine.computeLowerExtremity({ rom: 20, strength: 30, stability: 40 });
  var mobility = engine.combine(20, 30);
  close(out.components.mobility_component, mobility);
  close(out.raw_percent, engine.combine(mobility, 40));
});

test('shortening: first half inch nil, each further half inch adds 4%', function () {
  eq(engine.computeLowerExtremity({ stability: 0, shortening_half_inches: 3 }).components.additive_weightage, 8);
  eq(engine.computeLowerExtremity({ stability: 0, shortening_half_inches: 1 }).components.additive_weightage, 0);
});

test('stability above its 90% maximum is flagged', function () {
  eq(engine.computeLowerExtremity({ stability: 95 }).warnings.length >= 1, true);
});

test('cranial nerves: motor 20% each, sensory 10% each', function () {
  eq(engine.computeCranialNerves({ motor_count: 2, sensory_count: 3 }).certified_percent, 70);
});

test('cranial nerves: a per-nerve selection list is tallied, with "both" counting twice', function () {
  var out = engine.computeCranialNerves({
    nerves: [
      { roman: 'III', mode: 'motor' },
      { roman: 'VII', mode: 'both' },
      { roman: 'VIII', mode: 'sensory' }
    ]
  }, { rules: rules.cranial_nerves });
  eq(out.components.motor_count, 2, 'III + VII');
  eq(out.components.sensory_count, 2, 'VII + VIII');
  eq(out.certified_percent, 60, '2 x 20 + 2 x 10');
});

test('cranial nerves: the 20/10 figures are looked up in the rules pack, not assumed', function () {
  var out = engine.computeCranialNerves({ motor_count: 1, sensory_count: 1 },
    { rules: rules.cranial_nerves });
  eq(rules.cranial_nerves.percent.motor, 20, 'rules motor figure');
  eq(rules.cranial_nerves.percent.sensory, 10, 'rules sensory figure');
  eq(out.certified_percent, 30);
});

test('cranial rules entry lists all twelve nerves once (no duplicate JSON keys)', function () {
  var cn = rules.cranial_nerves;
  eq(cn.nerves.length, 12, 'twelve nerves');
  var romans = cn.nerves.map(function (n) { return n.roman; });
  eq(romans.filter(function (r, i) { return romans.indexOf(r) !== i; }).length, 0, 'no duplicate roman numerals');
});

/* ------------------------------------------------------------------ *
 * 8. Rules-file integrity
 * ------------------------------------------------------------------ */
group('Rules file integrity');

test('notification metadata pins S.O. 1338(E) dated 12-03-2024', function () {
  eq(rules.notification.so_number, 'S.O. 1338(E)');
  eq(rules.notification.gazette_date, '2024-03-12');
  eq(rules.notification.supersedes.length, 2, 'both prior notifications are recorded');
});

test('rounding mode and cap are declared explicitly', function () {
  eq(rules.engine.rounding.mode, 'half_up');
  eq(rules.engine.max_percent, 100);
});

test('deliberately excluded modules are documented, not silently absent', function () {
  eq(rules.notification.scope_note.indexOf('EXCLUDED') !== -1, true);
});

test('every declared module names a computation the engine actually exports', function () {
  rules.modules.forEach(function (m) {
    eq(typeof engine[m.compute], 'function', 'engine.' + m.compute + ' for module ' + m.id);
  });
});

test('the rules metadata covers exactly the computational modules the engine ships', function () {
  // Guards against the documentation drifting away from the code as modules
  // are added: a new compute function must be declared in the rules file.
  var declared = rules.modules.map(function (m) { return m.compute; }).sort();
  var implemented = Object.keys(engine).filter(function (k) {
    return k.indexOf('compute') === 0;
  }).sort();
  eq(declared.join(','), implemented.join(','), 'declared modules vs implemented computes');
});

test('module pages all fall inside the declared in-scope range', function () {
  rules.modules.forEach(function (m) {
    eq(Array.isArray(m.pages), true, m.id + ' has pages');
    m.pages.forEach(function (p) {
      ok_(p >= 456 && p <= 531, m.id + ' page ' + p + ' is inside 456-531');
    });
  });
});

function ok_(value, label) {
  if (!value) throw new Error((label || 'value') + ': expected truthy, got ' + JSON.stringify(value));
}

/* ------------------------------------------------------------------ *
 * 9. Deliberate absence: amputation (Section C)
 * ------------------------------------------------------------------ */
group('Amputation is deliberately not computed');

test('the engine exposes no amputation computation', function () {
  eq(engine.computeAmputation, undefined, 'computeAmputation must not exist');
  eq(engine.resolveAmputationLevel, undefined, 'resolveAmputationLevel must not exist');
  eq(engine.AMPUTATION_ADDITIONS, undefined, 'AMPUTATION_ADDITIONS must not exist');
});

test('the rules pack carries no amputation tables or module', function () {
  eq(rules.amputation_tables, undefined, 'amputation_tables must be gone');
  eq(
    rules.modules.some(function (m) { return m.id === 'locomotor_amputation'; }),
    false,
    'locomotor_amputation module must be gone'
  );
});

test('the scope note tells the user amputation is excluded and why', function () {
  var note = rules.notification.scope_note;
  ok_(note.indexOf('Amputation') !== -1, 'scope note mentions amputation');
  ok_(note.indexOf('orthopaedic') !== -1, 'scope note says who assesses it');
});

test('composite citations: entries carry their clause into the audit and components', function () {
  var noted = engine.computeMultipleDisability({
    entries: [
      { name: 'Sensory deficit', percent: 30, citation: 'p473 12.2' },
      { name: 'Parkinsonism', percent: 50, citation: 'p500 25.4.5' }
    ]
  });
  eq(noted.certified_percent, 65); // combine(50,30)
  ok_(noted.components.included[0].citation === 'p500 25.4.5', 'top entry keeps its clause');
  var notedRows = noted.steps.map(function (s) { return s.label; }).join(' | ');
  ok_(notedRows.indexOf('Parkinsonism (p500 25.4.5)') !== -1, 'entry step carries clause: ' + notedRows);
  ok_(notedRows.indexOf('Sensory deficit (p473 12.2)') !== -1, 'entry step carries clause: ' + notedRows);
});

test('an orthopaedic amputation percentage still flows into the multiple-disability composite', function () {
  // The composite is the only place an amputation figure is needed here.
  var out = engine.computeMultipleDisability({
    entries: [
      { name: 'Amputation (orthopaedic assessment)', percent: 60 },
      { name: 'Locomotor (lower extremity)', percent: 40 }
    ]
  });
  eq(out.raw_percent, 76, 'combine(60,40) = 76');
  eq(out.components.included.length, 2);
});

group('Diagnosis-led chronic neurological module (25.4.x)');

var DX = rules.diagnosis_tables;

test('the rules pack carries the 29 auto-scored diagnosis tables', function () {
  eq(DX.order.length, 29);
  eq(typeof DX.items.stroke, 'object');
  eq(typeof DX.items.parkinsonism, 'object');
  eq(typeof DX.items.epilepsy, 'object');
  eq(typeof DX.items.cerebral_palsy_gmfcs, 'object');
  eq(typeof DX.items.scoliosis, 'object');
  eq(typeof DX.items.sickle_cell, 'object');
  eq(typeof DX.items.short_stature_dwarfism, 'object');
  eq(typeof DX.items.leprosy_cured, 'object');
  eq(typeof DX.items.acid_attack, 'object');
  eq(typeof DX.items.speech_disability, 'object');
  eq(typeof DX.items.language_disability_aphasia, 'object');
  eq(typeof DX.items.sensory_deficit, 'object');
  eq(typeof DX.items.limb_function_rating, 'object');
});

test('Parkinsonism Hoehn & Yahr stage 3 -> 50% (25.4.5)', function () {
  var r = engine.computeDiagnosis({ diagnosis: 'parkinsonism', option: '3' }, { tables: DX });
  eq(r.certified_percent, 50);
  eq(r.diagnosis.citation, '25.4.5');
});

test('Parkinsonism resolves by synonym; stage 5 -> 100%', function () {
  var r = engine.computeDiagnosis({ diagnosis: "Parkinson's disease", option: '5' }, { tables: DX });
  eq(r.certified_percent, 100);
});

test('epilepsy: one convulsion -> Nil (0%); 6-10/month -> 50% (25.4.9)', function () {
  eq(engine.computeDiagnosis({ diagnosis: 'epilepsy', option: 'mild' }, { tables: DX }).certified_percent, 0);
  eq(engine.computeDiagnosis({ diagnosis: 'epilepsy', option: 'severe' }, { tables: DX }).certified_percent, 50);
});

test('ataxia uses SARA score bands (25.4.2)', function () {
  eq(engine.computeDiagnosis({ diagnosis: 'ataxia', score: 5 }, { tables: DX }).certified_percent, 25);
  eq(engine.computeDiagnosis({ diagnosis: 'ataxia', score: 25 }, { tables: DX }).certified_percent, 75);
  eq(engine.computeDiagnosis({ diagnosis: 'ataxia', score: 40 }, { tables: DX }).certified_percent, 100);
});

test('an out-of-band SARA score is refused, not coerced', function () {
  throws(function () { engine.computeDiagnosis({ diagnosis: 'ataxia', score: 45 }, { tables: DX }); });
});

test('chorea applies dominant vs non-dominant limb (25.4.4)', function () {
  eq(engine.computeDiagnosis({ diagnosis: 'chorea', option: 'moderate', dominant: false }, { tables: DX }).certified_percent, 30);
  eq(engine.computeDiagnosis({ diagnosis: 'chorea', option: 'moderate', dominant: true }, { tables: DX }).certified_percent, 40);
});

test('ALS band result requires an exact value inside the range (25.4.6)', function () {
  throws(function () { engine.computeDiagnosis({ diagnosis: 'als', option: 'moderate' }, { tables: DX }); });
  var r = engine.computeDiagnosis({ diagnosis: 'als', option: 'moderate', exact: 70 }, { tables: DX });
  eq(r.certified_percent, 70);
  eq(r.range.lo, 60); eq(r.range.hi, 79);
});

test('an exact value outside the notified range is refused', function () {
  throws(function () { engine.computeDiagnosis({ diagnosis: 'als', option: 'moderate', exact: 90 }, { tables: DX }); });
});

test('bladder dysfunction: very severe -> 50% (25.4.8)', function () {
  eq(engine.computeDiagnosis({ diagnosis: 'bladder dysfunction', option: 'very_severe' }, { tables: DX }).certified_percent, 50);
});

test('stroke: mRS 4 needs an exact value inside the 61-80% band (25.4.1)', function () {
  throws(function () { engine.computeDiagnosis({ diagnosis: 'stroke', option: 'mrs_4' }, { tables: DX }); });
  var r = engine.computeDiagnosis({ diagnosis: 'stroke', option: 'mrs_4', exact: 70 }, { tables: DX });
  eq(r.certified_percent, 70);
  eq(r.range.lo, 61); eq(r.range.hi, 80);
  eq(r.diagnosis.citation, '25.4.1');
});

test('stroke: mRS 0 -> Nil (0%); mRS 5 band is 81-100% and 80 is refused', function () {
  eq(engine.computeDiagnosis({ diagnosis: 'stroke', option: 'mrs_0' }, { tables: DX }).certified_percent, 0);
  var r = engine.computeDiagnosis({ diagnosis: 'CVA', option: 'mrs_5', exact: 90 }, { tables: DX });
  eq(r.certified_percent, 90);
  eq(r.range.lo, 81); eq(r.range.hi, 100);
  throws(function () { engine.computeDiagnosis({ diagnosis: 'stroke', option: 'mrs_5', exact: 80 }, { tables: DX }); });
});

test('an unknown diagnosis is refused', function () {
  throws(function () { engine.computeDiagnosis({ diagnosis: 'migraine' }, { tables: DX }); });
});

test('mental illness / MS / dementia are manual-entry, never auto-computed', function () {
  eq(engine.resolveDiagnosis(DX, 'mental illness').kind, 'manual');
  eq(engine.resolveDiagnosis(DX, 'multiple sclerosis').kind, 'manual');
  throws(function () { engine.computeDiagnosis({ diagnosis: 'dementia', option: 'x' }, { tables: DX }); });
});

test('muscular dystrophy is its own manual entry, not a neuropathy & myopathy synonym', function () {
  eq(DX.items.neuropathy_myopathy.synonyms.indexOf('muscular dystrophy'), -1);
  eq(engine.resolveDiagnosis(DX, 'myopathy').id, 'neuropathy_myopathy');
  eq(engine.resolveDiagnosis(DX, 'muscular dystrophy').kind, 'manual');
  eq(engine.resolveDiagnosis(DX, 'muscular dystrophy').id, 'muscular_dystrophy');
  eq(engine.resolveDiagnosis(DX, 'Duchenne muscular dystrophy').id, 'muscular_dystrophy');
  throws(function () { engine.computeDiagnosis({ diagnosis: 'muscular dystrophy', option: 'x' }, { tables: DX }); });
});

test('tremors / specific learning disability / chronic neurological condition are manual entries', function () {
  eq(engine.resolveDiagnosis(DX, 'tremors').kind, 'manual');
  eq(engine.resolveDiagnosis(DX, 'tremor').id, 'tremors');
  eq(engine.resolveDiagnosis(DX, 'specific learning disability').kind, 'manual');
  eq(engine.resolveDiagnosis(DX, 'dyslexia').id, 'specific_learning_disability');
  eq(engine.resolveDiagnosis(DX, 'chronic neurological condition').kind, 'manual');
});

test('every auto diagnosis computes for a representative severity', function () {
  DX.order.forEach(function (id) {
    var def = DX.items[id];
    var input = { diagnosis: id };
    if (def.input_kind === 'score') input.score = def.bands[0].min;
    else if (def.input_kind === 'limb_function') {
      input.upper_option = def.upper_options[0].value;
      input.dominant = true;
      input.lower_option = def.lower_options[0].value;
      input.exact = def.lower_options[0].percent_range[0];
    } else {
      var o = def.options[0];
      input.option = o.value;
      if (def.needs_dominance) input.dominant = true;
      if (o.percent_range) input.exact = o.percent_range[0];
    }
    var r = engine.computeDiagnosis(input, { tables: DX });
    eq(typeof r.certified_percent, 'number', id);
  });
});

test('listDiagnoses returns 29 auto then eight manual entries', function () {
  var all = engine.listDiagnoses(DX);
  eq(all.length, 37);
  eq(all.filter(function (d) { return d.kind === 'auto'; }).length, 29);
  eq(all.filter(function (d) { return d.kind === 'manual'; }).length, 8);
});


group('Diagnosis-led module - CP, SCI, lymphoedema, spine and blood disorders');

test('cerebral palsy GMFCS level III needs an exact value inside 51-60% (15.2)', function () {
  throws(function () { engine.computeDiagnosis({ diagnosis: 'cerebral palsy', option: 'gmfcs_3' }, { tables: DX }); });
  var r = engine.computeDiagnosis({ diagnosis: 'cerebral palsy', option: 'gmfcs_3', exact: 55 }, { tables: DX });
  eq(r.certified_percent, 55);
  eq(r.range.lo, 51); eq(r.range.hi, 60);
  eq(r.diagnosis.citation, '15.2');
});

test('GMFCS level V accepts 80+; level I stays below 40', function () {
  eq(engine.computeDiagnosis({ diagnosis: 'gmfcs', option: 'gmfcs_5', exact: 80 }, { tables: DX }).certified_percent, 80);
  eq(engine.computeDiagnosis({ diagnosis: 'gmfcs', option: 'gmfcs_1', exact: 39 }, { tables: DX }).certified_percent, 39);
  throws(function () { engine.computeDiagnosis({ diagnosis: 'gmfcs', option: 'gmfcs_1', exact: 40 }, { tables: DX }); });
});

test('cerebral palsy MACS level IV -> 55% (15.3-15.6, p479)', function () {
  var r = engine.computeDiagnosis({ diagnosis: 'MACS', option: 'macs_4' }, { tables: DX });
  eq(r.certified_percent, 55);
  eq(r.diagnosis.citation, '15.3-15.6');
});

test('spinal cord injury: paraplegia T7-T10 has the 65% ceiling (13.3)', function () {
  var r = engine.computeDiagnosis({ diagnosis: 'paraplegia', option: 'para_t7_t10', exact: 60 }, { tables: DX });
  eq(r.certified_percent, 60);
  eq(r.range.hi, 65);
  throws(function () { engine.computeDiagnosis({ diagnosis: 'paraplegia', option: 'para_t7_t10', exact: 66 }, { tables: DX }); });
});

test('spinal cord injury: tetraplegia C5+ accepts up to 90%; synonym sci', function () {
  eq(engine.computeDiagnosis({ diagnosis: 'sci', option: 'tetra_c5', exact: 90 }, { tables: DX }).certified_percent, 90);
  throws(function () { engine.computeDiagnosis({ diagnosis: 'sci', option: 'tetra_c5', exact: 91 }, { tables: DX }); });
});

test('lymphoedema grade 3 band is 40-50%; grade 1 is less than 10% (8.2)', function () {
  throws(function () { engine.computeDiagnosis({ diagnosis: 'lymphoedema', option: 'grade_3' }, { tables: DX }); });
  eq(engine.computeDiagnosis({ diagnosis: 'lymphedema', option: 'grade_3', exact: 45 }, { tables: DX }).certified_percent, 45);
  eq(engine.computeDiagnosis({ diagnosis: 'lymphoedema', option: 'grade_1', exact: 5 }, { tables: DX }).certified_percent, 5);
  throws(function () { engine.computeDiagnosis({ diagnosis: 'lymphoedema', option: 'grade_1', exact: 10 }, { tables: DX }); });
});

test('cervical spine: subluxation with demonstrable instability -> 25% (3.3.1)', function () {
  eq(engine.computeDiagnosis({ diagnosis: 'whiplash', option: 'c_post_unstable' }, { tables: DX }).certified_percent, 25);
  eq(engine.computeDiagnosis({ diagnosis: 'cervical spine', option: 'c_comp' }, { tables: DX }).certified_percent, 20);
});

test('lumbar disc lesion with persistent pain and instability -> 20% (3.3.5)', function () {
  eq(engine.computeDiagnosis({ diagnosis: 'slipped disc', option: 'l_disc_unstable' }, { tables: DX }).certified_percent, 20);
});


test('scoliosis Cobb group 5 band is 30-39% (4.3)', function () {
  var r = engine.computeDiagnosis({ diagnosis: 'scoliosis', option: 's_group5', exact: 35 }, { tables: DX });
  eq(r.certified_percent, 35);
  eq(r.range.lo, 30); eq(r.range.hi, 39);
  throws(function () { engine.computeDiagnosis({ diagnosis: 'scoliosis', option: 's_group5', exact: 40 }, { tables: DX }); });
});

test('kyphosis 71-80 degrees -> 40% (4.7); torso imbalance 10-15 cm caps at 16% (4.8)', function () {
  eq(engine.computeDiagnosis({ diagnosis: 'kyphosis', option: 'k_71_80' }, { tables: DX }).certified_percent, 40);
  eq(engine.computeDiagnosis({ diagnosis: 'torso imbalance', option: 'ti_10_15', exact: 12 }, { tables: DX }).certified_percent, 12);
  throws(function () { engine.computeDiagnosis({ diagnosis: 'torso imbalance', option: 'ti_10_15', exact: 17 }, { tables: DX }); });
});

test('haemophilia: factor <5% with two+ major-joint bleeds -> 40% benchmark (26, Table 1)', function () {
  var r = engine.computeDiagnosis({ diagnosis: 'hemophilia', option: 'h3' }, { tables: DX });
  eq(r.certified_percent, 40);
  eq(r.diagnosis.citation, '26');
});

test('haemophilia ladder runs to 100% (bed bound, four limbs, vision/hearing impaired)', function () {
  eq(engine.computeDiagnosis({ diagnosis: 'haemophilia', option: 'h15' }, { tables: DX }).certified_percent, 100);
});

test('thalassaemia: transfusion-dependent -> 40%; NTDT -> 30% (27)', function () {
  eq(engine.computeDiagnosis({ diagnosis: 'thalassemia', option: 'tdt' }, { tables: DX }).certified_percent, 40);
  eq(engine.computeDiagnosis({ diagnosis: 'thalassaemia', option: 'ntdt' }, { tables: DX }).certified_percent, 30);
});

test('sickle cell: HbSS -> 40%; trait carrier -> 5% (28, Table 3)', function () {
  eq(engine.computeDiagnosis({ diagnosis: 'sickle cell', option: 'hbss' }, { tables: DX }).certified_percent, 40);
  eq(engine.computeDiagnosis({ diagnosis: 'sickle cell', option: 'trait' }, { tables: DX }).certified_percent, 5);
});

test('dwarfism: 145 cm -> 4%; 122 cm (4 ft) -> 40%; 84 cm or less -> 100% (17.3)', function () {
  eq(engine.computeDiagnosis({ diagnosis: 'dwarfism', score: 145 }, { tables: DX }).certified_percent, 4);
  eq(engine.computeDiagnosis({ diagnosis: 'short stature', score: 122 }, { tables: DX }).certified_percent, 40);
  eq(engine.computeDiagnosis({ diagnosis: 'dwarfism', score: 84 }, { tables: DX }).certified_percent, 100);
});

test('dwarfism at or above 147.32 cm (4 ft 10 in) -> Nil; citation is 17.3', function () {
  var r = engine.computeDiagnosis({ diagnosis: 'achondroplasia', score: 150 }, { tables: DX });
  eq(r.certified_percent, 0);
  eq(r.diagnosis.citation, '17.3');
});

test('leprosy cured: EHF 4-5 band needs an exact value inside 41-60% (16.5)', function () {
  throws(function () { engine.computeDiagnosis({ diagnosis: 'leprosy', option: 'ehf_4_5' }, { tables: DX }); });
  var r = engine.computeDiagnosis({ diagnosis: 'leprosy cured', option: 'ehf_4_5', exact: 50 }, { tables: DX });
  eq(r.certified_percent, 50);
  eq(r.range.lo, 41); eq(r.range.hi, 60);
  throws(function () { engine.computeDiagnosis({ diagnosis: 'leprosy', option: 'ehf_4_5', exact: 40 }, { tables: DX }); });
});

test('leprosy cured: EHF 12 band is 91-100% and surfaces the +10% dominant-hand weightage note (16.7)', function () {
  var r = engine.computeDiagnosis({ diagnosis: 'hansen', option: 'ehf_12', exact: 95 }, { tables: DX });
  eq(r.certified_percent, 95);
  eq(r.range.lo, 91); eq(r.range.hi, 100);
  ok_(r.warnings.join(' ').indexOf('10%') !== -1, 'dominant upper extremity weightage note present');
});

test('acid attack: hand full-thickness loss -> 10% each; severe genitalia -> 20% (14.8)', function () {
  eq(engine.computeDiagnosis({ diagnosis: 'acid attack', option: 'hand_deform' }, { tables: DX }).certified_percent, 10);
  eq(engine.computeDiagnosis({ diagnosis: 'chemical burn', option: 'genitalia_severe' }, { tables: DX }).certified_percent, 20);
  eq(engine.computeDiagnosis({ diagnosis: 'acid attack', option: 'lips_both_contracture' }, { tables: DX }).certified_percent, 10);
});

test('acid attack: mouth is a 0-20% range requiring an exact value (14.8)', function () {
  throws(function () { engine.computeDiagnosis({ diagnosis: 'acid attack', option: 'mouth' }, { tables: DX }); });
  var r = engine.computeDiagnosis({ diagnosis: 'acid attack', option: 'mouth', exact: 15 }, { tables: DX });
  eq(r.certified_percent, 15);
  eq(r.range.lo, 0); eq(r.range.hi, 20);
  throws(function () { engine.computeDiagnosis({ diagnosis: 'acid attack', option: 'mouth', exact: 25 }, { tables: DX }); });
});

test('speech disability = (2 x upper SIA + upper OVCA) / 3 (20.3.3)', function () {
  eq(engine.computeDiagnosis({ diagnosis: 'speech', option: 'sia1_ovca1' }, { tables: DX }).certified_percent, 15);
  eq(engine.computeDiagnosis({ diagnosis: 'dysarthria', option: 'sia5_ovca5' }, { tables: DX }).certified_percent, 75);
  eq(engine.computeDiagnosis({ diagnosis: 'laryngectomy', option: 'sia7_ovca7' }, { tables: DX }).certified_percent, 100);
});

test('language disability: WAB AQ 56 -> 40%, the gazette worked example (20.4.3, p488)', function () {
  var r = engine.computeDiagnosis({ diagnosis: 'aphasia', score: 56 }, { tables: DX });
  eq(r.certified_percent, 40);
  eq(r.diagnosis.citation, '20.4.3');
});

group('Limb function (12.1, p472, 90-base) and sensory deficit (12.2, p473)');

test('combine90 is the gazette 90-base formula a + b(90-a)/90, distinct from combine()', function () {
  eq(engine.combine90(60, 30), 70);
  eq(engine.combine90(30, 60), 70);
  eq(engine.combine90(90, 90), 90);
  eq(engine.combine90(45, 45), 67.5);
  eq(engine.combine90(0, 0), 0);
  // the same inputs give a different answer under the standard 100-base formula
  eq(engine.combine(60, 30), 72);
  ok_(engine.combine90(60, 30) !== engine.combine(60, 30), 'the two bases must differ');
});

test('limb function: upper grade only, dominant side (12.1)', function () {
  eq(engine.computeDiagnosis({ diagnosis: 'limb function', upper_option: 'u4', dominant: true }, { tables: DX }).certified_percent, 60);
  eq(engine.computeDiagnosis({ diagnosis: 'limb function', upper_option: 'u4', dominant: false }, { tables: DX }).certified_percent, 50);
  eq(engine.computeDiagnosis({ diagnosis: 'upper limb function', upper_option: 'u1', dominant: false }, { tables: DX }).certified_percent, 20);
});

test('limb function: lower grade only needs an exact value within the ceiling (12.1)', function () {
  throws(function () { engine.computeDiagnosis({ diagnosis: 'limb function', lower_option: 'l1' }, { tables: DX }); });
  eq(engine.computeDiagnosis({ diagnosis: 'limb function', lower_option: 'l1', exact: 30 }, { tables: DX }).certified_percent, 30);
  throws(function () { engine.computeDiagnosis({ diagnosis: 'limb function', lower_option: 'l1', exact: 45 }, { tables: DX }); });
});

test('limb function: upper + lower combine by the 90-base formula (12.1)', function () {
  var r = engine.computeDiagnosis({ diagnosis: 'limb function', upper_option: 'u4', dominant: true, lower_option: 'l1', exact: 30 }, { tables: DX });
  eq(r.certified_percent, 70); // 60 + 30*(90-60)/90
  eq(r.diagnosis.citation, '12.1');
  ok_(r.steps.some(function (s) { return /90-base/.test(s.label); }), 'audit trail names the 90-base formula');
  var r2 = engine.computeDiagnosis({ diagnosis: 'station and gait', upper_option: 'u3', dominant: true, lower_option: 'l3', exact: 40 }, { tables: DX });
  eq(r2.certified_percent, Math.round(50 + (40 * 40) / 90));
});

test('limb function: choosing nothing is refused', function () {
  throws(function () { engine.computeDiagnosis({ diagnosis: 'limb function' }, { tables: DX }); });
});

test('sensory deficit: anaesthesia up to 10%, paraesthesia up to 30% (12.2)', function () {
  eq(engine.computeDiagnosis({ diagnosis: 'sensory deficit', option: 'anaesthesia', exact: 8 }, { tables: DX }).certified_percent, 8);
  eq(engine.computeDiagnosis({ diagnosis: 'paresthesia', option: 'paraesthesia', exact: 30 }, { tables: DX }).certified_percent, 30);
  throws(function () { engine.computeDiagnosis({ diagnosis: 'sensory deficit', option: 'anaesthesia', exact: 15 }, { tables: DX }); });
  throws(function () { engine.computeDiagnosis({ diagnosis: 'sensory deficit', option: 'paraesthesia', exact: 50 }, { tables: DX }); });
});

test('sensory deficit: hypoaesthesia is the measured % loss of sensation (12.2)', function () {
  var r = engine.computeDiagnosis({ diagnosis: 'hypoaesthesia', option: 'hypoaesthesia', exact: 45 }, { tables: DX });
  eq(r.certified_percent, 45);
  eq(r.diagnosis.citation, '12.2');
});

test('tremor guidance embeds the 12.1 severity tables and all three pathways', function () {
  var g = engine.resolveDiagnosis(DX, 'tremors').def.guidance;
  ok_(/20% non-dominant \/ 30% dominant/.test(g), 'upper-extremity grades with limb side');
  ok_(/Grade 4 - cannot use the limb for basic ADLs -> 50% \/ 60%/.test(g), 'grade 4 upper');
  ok_(/up to 60%/.test(g), 'lower/station-gait grades');
  ok_(/90-base formula a \+ b\(90-a\)\/90/.test(g), '90-base combining formula');
  ok_(/stage 1 = 10%/.test(g), 'Hoehn & Yahr pathway');
  ok_(/SARA/.test(g), 'cerebellar tremor via SARA pathway');
  eq(engine.resolveDiagnosis(DX, 'tremors').kind, 'manual', 'tremor stays manual (no standalone table)');
});

test('language disability: AQ 0 -> 100%; AQ 94 or more -> 0% (20.4.3)', function () {
  eq(engine.computeDiagnosis({ diagnosis: 'wab', score: 0 }, { tables: DX }).certified_percent, 100);
  eq(engine.computeDiagnosis({ diagnosis: 'aphasia', score: 95 }, { tables: DX }).certified_percent, 0);
});

/* ------------------------------------------------------------------ *
 * 10. Spine non-traumatic: clauses 4.5 & 4.9 (p463-465)
 * ------------------------------------------------------------------ */
group('Spine - base, clauses 4.5, 4.6 & 4.9');

var SP = rules.spine_tables;

test('the rules pack carries the spine base, 4.5, 4.6 and 4.9 tables', function () {
  eq(SP.base.citation, '3.3.1-4.3');
  eq(SP.misc.citation, '4.9');
  eq(SP.misc.page, 465);
  eq(SP.cardiorespiratory.citation, '4.5');
  eq(Object.keys(SP.cardiorespiratory.methods).length, 2);
  eq(SP.torso.citation, '4.6');
  eq(SP.torso.page, 464);
  eq(SP.torso.deviation.options.length, 4);
  eq(SP.torso.head_tilt.options.length, 2);
});

test('a base spine figure alone passes through with its citation', function () {
  var r = engine.computeSpine({ base_percent: 30 }, { tables: SP });
  eq(r.certified_percent, 30);
  ok_(r.citations.indexOf('p461 3.3.1-4.3') !== -1, 'base citation present');
});

test('4.9 miscellaneous spine: severe changes in one region -> 30%', function () {
  var r = engine.computeSpine({ misc_option: 'sp_misc_30' }, { tables: SP });
  eq(r.certified_percent, 30);
  ok_(r.citations.indexOf('p465 4.9') !== -1, '4.9 citation present');
});

test('4.9 miscellaneous spine: no structural pathology -> Nil (0%)', function () {
  eq(engine.computeSpine({ misc_option: 'sp_misc_nil' }, { tables: SP }).certified_percent, 0);
});

test('4.5 chest expansion less than 1 cm -> 20% (4.5(a))', function () {
  var r = engine.computeSpine({ cp_method: 'chest_expansion', cp_grade: 'ce_lt1' }, { tables: SP });
  eq(r.certified_percent, 20);
  ok_(r.citations.indexOf('p463 4.5(a)') !== -1, '4.5(a) citation present');
});

test('4.5 single breath count less than 5 -> 25% (4.5(b))', function () {
  eq(engine.computeSpine({ cp_method: 'single_breath_count', cp_grade: 'sbc_lt5' }, { tables: SP }).certified_percent, 25);
});

test('a base spine figure and a 4.5 value combine highest-first', function () {
  var r = engine.computeSpine({
    base_percent: 30,
    cp_method: 'chest_expansion', cp_grade: 'ce_lt1'
  }, { tables: SP });
  eq(r.certified_percent, 44); // combine(30,20) = 30 + 20 - 6
  ok_(r.steps.some(function (s) { return /combining formula/.test(s.label); }), 'combining step present');
});

test('a selected 4.5 method without a grade warns instead of throwing', function () {
  var r = engine.computeSpine({ cp_method: 'chest_expansion' }, { tables: SP });
  eq(r.certified_percent, 0);
  ok_(r.warnings.some(function (w) { return w.indexOf('Select a grade') !== -1; }), 'grade prompt');
});

test('4.6 torso core and associated problems are added directly', function () {
  var r = engine.computeSpine({
    torso: {
      deviation: 't_dev_gt50',
      head_tilt: 't_ht_gt15',
      pain: 't_pain_mod'
    }
  }, { tables: SP });
  eq(r.certified_percent, 48); // 32 + 10 + 6
  ok_(r.citations.indexOf('p464 4.6') !== -1, '4.6 citation present');
});

test('4.6 leg-length discrepancy ignores the first half inch and adds 4% per extra half inch', function () {
  var r = engine.computeSpine({
    base_percent: 30,
    torso: { leg_length_half_inches: 3 }
  }, { tables: SP });
  eq(r.certified_percent, 36); // combine(30,8) = 35.6 -> 36
  close(r.raw_percent, 35.6, 1e-9, 'leg length = 8 : raw 30 + 8');
  ok_(r.citations.indexOf('p465 4.6(c)') !== -1, 'leg-length citation present');
});

test('4.6(d) combines the neurological deficit with the torso subtotal, then with the base', function () {
  var r = engine.computeSpine({
    base_percent: 30,
    torso: {
      deviation: 't_dev_gt50',
      head_tilt: 't_ht_gt15',
      pain: 't_pain_mod',
      neuro_deficit: 6
    }
  }, { tables: SP });
  // torso = combine(48,6) = 51.12 ; overall = combine(51.12,30) = 65.784 -> 66
  eq(r.certified_percent, 66);
  ok_(r.citations.indexOf('p465 4.6(d)') !== -1, 'neuro-deficit citation present');
});

test('per-joint MRC reckoner averages each joint, weights by 0.30 and sums joints', function () {
  eq(engine.mrcJointsToLimbPercent([[4]]).total, 6);
  eq(engine.mrcJointsToLimbPercent([[4], [3]]).total, 18); // 6 + 12
  eq(engine.mrcJointsToLimbPercent([[4, 4], [5]]).total, 6); // mean 20% x 0.30 + 0
  eq(engine.mrcJointsToLimbPercent([[]]).total, 0);
});

test('a spine result with nothing entered is 0% with a prompt, never a guess', function () {
  var r = engine.computeSpine({}, { tables: SP });
  eq(r.certified_percent, 0);
  ok_(r.warnings.length >= 1, 'a prompt is shown');
});

test('4.9 and 4.5 together combine highest-first', function () {
  var r = engine.computeSpine({
    misc_option: 'sp_misc_20',
    cp_method: 'chest_expansion', cp_grade: 'ce_lt1'
  }, { tables: SP });
  // 4.9 = 20 ; 4.5 = 20 ; combine(20,20) = 36
  eq(r.certified_percent, 36);
});

test('spine tables are required: the engine refuses to run without them', function () {
  throws(function () { engine.computeSpine({}, {}); });
});

/* ------------------------------------------------------------------ *
 * 10. Referral pack + duration rules (lookup + eligibility)
 * ------------------------------------------------------------------ */
group('Referral pack and duration rules');

test('the referral pack carries four experts, eight report rules and eight certificate rules', function () {
  var p = rules.referral_pack;
  eq(Object.keys(p.experts).length, 4, 'experts');
  eq(p.report_rules.length, 8, 'report rules');
  eq(p.certificate_requirements.length, 8, 'certificate rules');
  ok_(p.items.length >= 12, 'triggers on file');
});

test('every trigger trigger carries an expert that exists and a clause with a page', function () {
  var p = rules.referral_pack;
  p.items.forEach(function (it) {
    ok_(['mandatory', 'discretionary', 'not_required'].indexOf(it.trigger) !== -1,
      it.id + ' has a valid trigger');
    ok_((it.referrals || []).length >= 1, it.id + ' has at least one referral');
    it.referrals.forEach(function (r) {
      ok_(p.experts[r.expert], it.id + ' expert exists: ' + r.expert);
      ok_(r.task && r.tool && r.clause && r.page, it.id + ' referral complete');
    });
  });
});

test('every diagnosis with a score carries a duration rule', function () {
  var dx = rules.duration_rules.diagnoses;
  rules.diagnosis_tables.order.forEach(function (id) {
    ok_(dx[id], 'duration rule for ' + id);
  });
  Object.keys(rules.diagnosis_tables.manual.items).forEach(function (id) {
    ok_(dx[id], 'duration rule for manual ' + id);
  });
});

test('referral lookup finds dysarthria and aphasia by synonym', function () {
  var p = rules.referral_pack;
  eq(engine.lookupReferrals('dysarthria', p)[0].id, 'dysarthria');
  eq(engine.lookupReferrals('broca', p)[0].id, 'aphasia');
  eq(engine.lookupReferrals('depression', p)[0].id, 'mental_illness');
  eq(engine.lookupReferrals('', p).length, p.items.length, 'empty query returns all');
});

test('referral lookup cannot mistake psychometrics for psychiatry', function () {
  eq(rules.referral_pack.experts.psychologist.is_medical_doctor, false);
  eq(rules.referral_pack.experts.psychiatrist.is_medical_doctor, true);
});

/* Duration is a LOOK-UP of the notified entry condition, not arithmetic:
   the app states the limitation as a sentence; the board checks the dates. */
test('stroke states the six-month entry condition with its clause and page', function () {
  var rule = engine.durationRequirement(rules, 'stroke');
  eq(rule.months, 6);
  var stmt = engine.durationStatement(rule);
  ok_(stmt.indexOf('6 month') !== -1, 'six months named');
  ok_(stmt.indexOf('25.1(3)') !== -1, 'clause named');
  ok_(stmt.indexOf('p497') !== -1, 'page named');
});

test('mental illness states two years from onset for a permanent certificate', function () {
  var rule = engine.durationRequirement(rules, 'mental_illness');
  eq(rule.months, 24);
  var stmt = engine.durationStatement(rule);
  ok_(stmt.indexOf('24 month') !== -1, 'two years named');
  ok_(stmt.indexOf('24.2(F)') !== -1, 'clause named');
});

test('specific learning disability states a minimum age of eight years', function () {
  var rule = engine.durationRequirement(rules, 'specific_learning_disability');
  eq(rule.age_years, 8);
  var stmt = engine.durationStatement(rule);
  ok_(stmt.indexOf('age 8') !== -1, 'age named');
  ok_(stmt.indexOf('22.5') !== -1, 'clause named');
});

test('a blood disorder states no waiting period once documented', function () {
  var rule = engine.durationRequirement(rules, 'haemophilia');
  eq(rule.months, 0);
  ok_(engine.durationStatement(rule).indexOf('No waiting period') !== -1, 'no wait');
});

test('an unknown diagnosis id returns no duration rule', function () {
  eq(engine.durationRequirement(rules, 'not_a_real_id'), null);
});

test('the lookup functions are not declared as modules (guard test stays green)', function () {
  var declared = rules.modules.map(function (m) { return m.compute; });
  eq(declared.indexOf('lookupReferrals'), -1);
  eq(typeof engine.evaluateEligibility, 'undefined');
  eq(typeof engine.computeReferral, 'undefined');
});

/* ------------------------------------------------------------------ */
console.log('\n' + '-'.repeat(60));
console.log('passed: ' + passed + '   failed: ' + failed);
console.log('-'.repeat(60));
process.exit(failed === 0 ? 0 : 1);
