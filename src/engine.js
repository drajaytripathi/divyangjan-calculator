/*!
 * Divyangjan Disability Assessment Engine
 * Implements the computation rules of S.O. 1338(E) dated 12-03-2024,
 * Ministry of Social Justice & Empowerment (DEPwD), under Sec. 56, RPwD Act 2016.
 *
 * Scope of this build: English text, gazette pages 456-531, Appendices I-V.
 * Visual impairment, Hearing impairment and Intellectual Disability are
 * intentionally not implemented.
 * Section C (amputation, clauses 5.x and 6.x) is likewise not implemented: it is
 * assessed by the orthopaedic colleague and reaches this engine only as a
 * finished percentage supplied to the multiple-disability composite.
 * A diagnosis-led module maps a diagnosis + notified severity to its
 * percentage via rules.diagnosis_tables: chronic neurological clauses
 * 25.4.1-25.4.9; cerebral palsy 15.2-15.6 (GMFCS + MACS, combined); spinal
 * cord injury 13.3; lymphoedema 8.2; spine 3.3.1-4.8; blood disorders 26-28;
 * short stature/dwarfism 17.3; leprosy cured 16.5-16.7; acid attack 14.8-14.9;
 * speech & language 20.3-20.4.
 *
 * Design rules:
 *  - Pure functions only. No DOM, no network, no storage, no clock, no RNG.
 *  - Every numeric result carries an audit trail with the clause + gazette page.
 *  - No clinical constant is invented here; constants come from rules/SO-1338E-2024.json.
 *  - Where the gazette prints a numeric table only as an image (e.g. ROM grade -> %),
 *    the engine refuses to guess and instead requires the clinician's own value.
 *
 * A certificate of disability can be issued only by an authority designated under
 * Sec. 57 of the RPwD Act, 2016. This engine is a computational aid, not a certificate.
 */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.DivyangjanEngine = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var ENGINE_VERSION = '1.1';

  /* ------------------------------------------------------------------ *
   * Numeric helpers
   * ------------------------------------------------------------------ */

  function assertFinite(value, label) {
    if (typeof value !== 'number' || !isFinite(value)) {
      throw new TypeError(label + ' must be a finite number, got ' + JSON.stringify(value));
    }
    return value;
  }

  function clampPercent(value) {
    assertFinite(value, 'percent');
    if (value < 0) return 0;
    if (value > 100) return 100;
    return value;
  }

  /**
   * The gazette's "combining formula": x = a + b - (a*b/100)
   * Used at p457 1.2.5 (arm component), p459 1.3.6 (extremity),
   * p460 2.1.4 (mobility),
   * p468 6.6 (longitudinal deficiencies), p502 25.6 (chronic neuro),
   * p521 30.2 (multiple disability).
   *
   * Note the formula is NOT commutative, so the gazette's convention
   * (a = higher, b = lower) is normalised here rather than trusted from input.
   *
   * Clause 12.1 (p472) is the ONE place the gazette uses a 90-base variant;
   * see combine90() below.
   */
  function combine(a, b) {
    assertFinite(a, 'a');
    assertFinite(b, 'b');
    var hi = Math.max(a, b);
    var lo = Math.min(a, b);
    return clampPercent(hi + lo - (hi * lo) / 100);
  }

  /**
   * The NINETY-base combining formula, used ONLY by the limb-function tables
   * of clause 12.1 (p472): x = a + b*(90 - a)/90, a = higher, b = lower.
   * Verified against the gazette's own printed formula image on p472. It is a
   * different base from the standard 100-base combine() above, so it must not
   * be mixed with it; results still cap at 100%.
   */
  function combine90(a, b) {
    assertFinite(a, 'a');
    assertFinite(b, 'b');
    var hi = Math.max(a, b);
    var lo = Math.min(a, b);
    return clampPercent(hi + (lo * (90 - hi)) / 90);
  }

  /**
   * Successive application of the combining formula, highest value first,
   * as mandated for >2 disabilities: p521 30.2 / p522 Step 3.
   * Every intermediate result is returned so the calculation is auditable.
   */
  function combineSuccessive(values) {
    var items = (values || []).filter(function (v) {
      return typeof v === 'number' && isFinite(v);
    });
    items.sort(function (x, y) {
      return y - x;
    });
    if (items.length === 0) {
      return { value: 0, steps: [] };
    }
    var acc = items[0];
    var steps = [{ detail: 'start with highest: ' + acc, value: acc }];
    for (var i = 1; i < items.length; i++) {
      var next = combine(acc, items[i]);
      steps.push({
        detail: 'combine ' + acc + ' with ' + items[i] + ' => ' + next,
        value: next
      });
      acc = next;
    }
    return { value: clampPercent(acc), steps: steps };
  }

  /**
   * Whole-number certification. Gazette: "Disability is to be certified as whole
   * number and not as a fraction" (p457 1.1(g), p459 1.3.4, p469, p470, p475).
   * The notification does NOT state the direction, so it is a declared parameter.
   */
  function roundWhole(value, mode) {
    assertFinite(value, 'value');
    switch (mode || 'half_up') {
      case 'half_up':
        return Math.floor(value + 0.5);
      case 'floor':
        return Math.floor(value);
      case 'ceil':
        return Math.ceil(value);
      case 'none':
        return value;
      default:
        throw new RangeError('unknown rounding mode: ' + mode);
    }
  }

  /** Midpoint of a gazette range, e.g. moderate 40-70% -> 55% (p521 30.2). */
  function midpoint(lo, hi) {
    assertFinite(lo, 'lo');
    assertFinite(hi, 'hi');
    return (lo + hi) / 2;
  }

  /**
   * Band/table lookup. Rows are {min,max,value} with inclusive bounds.
   * Returns {value, row} or throws if the value falls outside every band,
   * so an out-of-range clinical value is never silently coerced to a number.
   */
  function bandLookup(rows, input) {
    assertFinite(input, 'input');
    for (var i = 0; i < rows.length; i++) {
      var row = rows[i];
      var lo = row.min === undefined || row.min === null ? -Infinity : row.min;
      var hi = row.max === undefined || row.max === null ? Infinity : row.max;
      if (input >= lo && input <= hi) {
        return { value: row.value, row: row };
      }
    }
    throw new RangeError('no band covers value ' + input);
  }

  /** Sum of a key across a list of objects, ignoring null/undefined entries. */
  function sumBy(items, fn) {
    var total = 0;
    (items || []).forEach(function (item) {
      var v = fn(item);
      if (typeof v === 'number' && isFinite(v)) total += v;
    });
    return total;
  }

  /* ------------------------------------------------------------------ *
   * Audit-trail plumbing
   * ------------------------------------------------------------------ */

  function newResult(moduleId, title) {
    return {
      engine_version: ENGINE_VERSION,
      module_id: moduleId,
      title: title,
      steps: [],
      components: {},
      citations: [],
      warnings: [],
      raw_percent: 0,
      certified_percent: 0
    };
  }

  function step(result, label, value, cit, expr) {
    result.steps.push({ label: label, value: value, cit: cit, expr: expr || null });
    if (cit && result.citations.indexOf(cit) === -1) result.citations.push(cit);
    return value;
  }

  function warn(result, message) {
    if (result.warnings.indexOf(message) === -1) result.warnings.push(message);
    return result;
  }

  function finish(result, rawPercent, roundingMode) {
    result.raw_percent = clampPercent(rawPercent);
    result.certified_percent = roundWhole(result.raw_percent, roundingMode);
    return result;
  }

  /* ------------------------------------------------------------------ *
   * I. LOCOMOTOR - Section A, Upper Extremity (p456-459, clauses 1.1-1.3.6)
   * ------------------------------------------------------------------ */

  var UPPER_EXTREMITY_ADDITIONS = {
    dominant_acquired: 10,
    shortening_first_inch: 0,
    shortening_per_extra_inch: 2,
    extras_cap: 10,
    deformity: { functional: 3, non_functional: 6 },
    pain: { mild: 3, moderate: 6, severe: 9 },
    sensation_loss: { partial: 6, complete: 9 },
    complications: { superficial: 3, deep: 6 }
  };

  /** 1.3.5: hand component is the SUM of prehension, sensation and strength. */
  function handComponent(hand) {
    hand = hand || {};
    return (
      (hand.prehension || 0) + (hand.sensation || 0) + (hand.strength || 0)
    );
  }

  /**
   * 1.2.5: arm component = combine(ROM, muscle strength, coordinated activities).
   * 1.3.6: extremity = combine(arm component, hand component).
   * Then additive weightages (1.3.4, p458-459): dominant extremity +10%,
   * shortening (first inch nil, +2% per inch beyond), and up to +10% for
   * deformity/pain/sensation/complications.
   *
   * NOTE: the ROM grade -> % table (mild <1/3, moderate <=2/3, severe ~total) is
   * printed as an embedded image in the gazette and is not machine-extractable,
   * so this function expects the clinician's numeric ROM loss, not a grade label.
   */
  function computeUpperExtremity(input, options) {
    input = input || {};
    options = options || {};
    var add = options.additions || UPPER_EXTREMITY_ADDITIONS;
    var res = newResult('locomotor_upper_extremity', 'Locomotor - Upper Extremity PPI');
    var arm = input.arm || {};
    var hand = input.hand || {};

    var armCombined = combineSuccessive([arm.rom || 0, arm.strength || 0, arm.coordinated || 0]);
    armCombined.steps.forEach(function (s) {
      step(res, 'Arm component (1.2.5)', s.value, 'p457 1.2.5', s.detail);
    });
    var armValue = step(res, 'Arm component total', armCombined.value, 'p457 1.2.5');

    var handValue = step(
      res,
      'Hand component total (prehension + sensation + strength)',
      handComponent(hand),
      'p459 1.3.5'
    );

    var extremity = step(
      res,
      'Extremity = combine(arm, hand)',
      combine(armValue, handValue),
      'p459 1.3.6'
    );

    var additive = 0;
    if (input.dominant_acquired) {
      additive += step(res, 'Dominant (mostly right) upper extremity, acquired', add.dominant_acquired, 'p458 1.3.4');
    }

    var inches = input.shortening_inches || 0;
    if (inches > 1) {
      var shortPoints = (inches - 1) * add.shortening_per_extra_inch;
      additive += step(res, 'Shortening beyond first inch (' + (inches - 1) + ' inch)', shortPoints, 'p459 1.3.4');
    } else if (inches > 0) {
      step(res, 'Shortening within first inch', 0, 'p459 1.3.4');
    }

    var extras = input.extras || {};
    var extrasTotal = 0;
    if (extras.deformity && extras.deformity !== 'none') {
      extrasTotal += add.deformity[extras.deformity] || 0;
    }
    if (extras.pain && extras.pain !== 'none') {
      extrasTotal += add.pain[extras.pain] || 0;
    }
    if (extras.sensation_loss && extras.sensation_loss !== 'none') {
      extrasTotal += add.sensation_loss[extras.sensation_loss] || 0;
    }
    if (extras.complications && extras.complications !== 'none') {
      extrasTotal += add.complications[extras.complications] || 0;
    }
    if (extrasTotal > 0) {
      var capped = Math.min(extrasTotal, add.extras_cap);
      if (extrasTotal > add.extras_cap) {
        warn(
          res,
          'Associated problems totalled ' + extrasTotal +
            '% and were capped at ' + add.extras_cap + '% (p459: "up to 10% additional weightage").'
        );
      }
      additive += step(
        res,
        'Associated problems (deformity/pain/sensation/complications), capped at 10',
        capped,
        'p459 1.3.4'
      );
    }

    if (additive > 0) {
      step(res, 'Additive weightage total', additive, 'p458-459 1.3.4');
    }

    res.components = {
      arm_component: armValue,
      hand_component: handValue,
      extremity_before_additions: extremity,
      additive_weightage: additive
    };

    warn(
      res,
      'ROM grade grading (mild/moderate/severe) has no machine-readable numeric table in the gazette; ' +
        'enter measured ROM loss percentages (Appendix III normal ROM is the reference).'
    );
    warn(res, 'Disability % is expressed in relation to the extremity (p457 1.1(h), p459 1.3.4), not the whole body.');
    return finish(res, extremity + additive, options.rounding);
  }

  /* ------------------------------------------------------------------ *
   * I. LOCOMOTOR - Section A, Lower Extremity (p459-461, clauses 2.1-2.3)
   * ------------------------------------------------------------------ */

  var LOWER_EXTREMITY_ADDITIONS = {
    shortening_first_half_inch: 0,
    shortening_per_extra_half_inch: 4,
    extras_cap: 10,
    deformity: { functional: 3, non_functional: 6 },
    pain: { mild: 3, moderate: 6, severe: 9 },
    sensation_loss: { partial: 6, complete: 9 },
    complications: { superficial: 3, deep: 6 }
  };

  /** MRC 0-5 -> loss of strength % (p460 2.1.3(c)): 0->100, 1->80, 2->60, 3->40, 4->20, 5->0. */
  var MRC_LOSS_PERCENT = { 0: 100, 1: 80, 2: 60, 3: 40, 4: 20, 5: 0 };

  /**
   * MRC grade -> contribution to the limb.
   * p457 1.2.3(b)(i) and p460 2.1.3(d): the mean percentage loss of muscle
   * strength around a joint is multiplied by 0.30.
   */
  function mrcToLimbPercent(grades) {
    var list = (grades || []).filter(function (g) {
      return MRC_LOSS_PERCENT[g] !== undefined;
    });
    if (list.length === 0) return { mean: 0, contribution: 0 };
    var mean = sumBy(list, function (g) { return MRC_LOSS_PERCENT[g]; }) / list.length;
    return { mean: mean, contribution: mean * 0.3 };
  }

  /**
   * Per-joint MRC reckoner, gazette 2.1.3(d)-(e) / 1.2.3(b)(ii): the mean loss
   * around EACH joint is multiplied by 0.30 to calculate loss in relation to
   * the limb, then the joint values are added together.
   * joints is an array of grade arrays, e.g. [[4,3],[5]].
   */
  function mrcJointsToLimbPercent(joints) {
    var detail = [];
    var total = 0;
    (joints || []).forEach(function (grades) {
      var m = mrcToLimbPercent(grades || []);
      detail.push({ mean: m.mean, contribution: m.contribution });
      total += m.contribution;
    });
    return { total: total, joints: detail };
  }

  /**
   * Lower extremity (p459-461):
   *   mobility = combine(ROM loss, muscle strength loss)      [2.1.4, p460]
   *   total    = combine(mobility, stability component)       [confirmed by 6.8, p468]
   *   plus extra points: shortening + up to 10% associated problems [2.3, p460]
   */
  function computeLowerExtremity(input, options) {
    input = input || {};
    options = options || {};
    var add = options.additions || LOWER_EXTREMITY_ADDITIONS;
    var res = newResult('locomotor_lower_extremity', 'Locomotor - Lower Extremity PPI');

    var mobility = step(
      res,
      'Mobility component = combine(ROM, muscle strength)',
      combine(input.rom || 0, input.strength || 0),
      'p460 2.1.4'
    );
    var stability = step(res, 'Stability component (Form B, 10 activities x 9%)', input.stability || 0, 'p460 2.2');
    if (stability > 90) {
      warn(res, 'Stability component exceeds its assigned maximum of 90% (p460 2.2(a)).');
    }

    var total = step(res, 'Lower extremity = combine(mobility, stability)', combine(mobility, stability), 'p468 6.8');

    var additive = 0;
    var halves = input.shortening_half_inches || 0;
    if (halves > 1) {
      additive += step(
        res,
        'Shortening beyond first half inch (' + (halves - 1) + ' x 0.5 inch)',
        (halves - 1) * add.shortening_per_extra_half_inch,
        'p460 2.3'
      );
    }

    var extras = input.extras || {};
    var extrasTotal = 0;
    if (extras.deformity && extras.deformity !== 'none') extrasTotal += add.deformity[extras.deformity] || 0;
    if (extras.pain && extras.pain !== 'none') extrasTotal += add.pain[extras.pain] || 0;
    if (extras.sensation_loss && extras.sensation_loss !== 'none') extrasTotal += add.sensation_loss[extras.sensation_loss] || 0;
    if (extras.complications && extras.complications !== 'none') extrasTotal += add.complications[extras.complications] || 0;
    if (extrasTotal > 0) {
      var capped = Math.min(extrasTotal, add.extras_cap);
      if (extrasTotal > add.extras_cap) {
        warn(res, 'Associated problems totalled ' + extrasTotal + '% and were capped at ' + add.extras_cap + '% (p460 2.3).');
      }
      additive += step(res, 'Associated problems (capped at 10, excluding shortening)', capped, 'p460 2.3');
    }

    res.components = {
      mobility_component: mobility,
      stability_component: stability,
      total_before_additions: total,
      additive_weightage: additive
    };
    return finish(res, total + additive, options.rounding);
  }

  /* ------------------------------------------------------------------ *
   * VIII. MULTIPLE DISABILITY (p520-522, clauses 30.1-30.3)
   * ------------------------------------------------------------------ */

  var MULTIPLE_DISABILITY_RULES = {
    min_individual_percent_for_inclusion: 25,
    range_handling: 'midpoint',
    cap: 100
  };

  /**
   * 30.2 (p521): each disability is assessed under its own guidelines first;
   * only individual disabilities >= 25% enter the composite; where the
   * guidelines give a range rather than a discrete number the midpoint is used
   * (moderate 40-70% -> 55%; severe 71-99% -> 85%); the composite is then
   * obtained by successive application of the combining formula starting from
   * the highest score and is capped at 100%.
   *
   * Gazette worked examples are asserted in tests/engine.test.js.
   */
  function computeMultipleDisability(input, options) {
    input = input || {};
    options = options || {};
    var rules = options.rules || MULTIPLE_DISABILITY_RULES;
    var res = newResult('multiple_disability', 'Multiple Disability (composite)');
    var entries = input.entries || [];
    var included = [];
    var excluded = [];

    entries.forEach(function (entry) {
      var name = entry.name || '(unnamed)';
      var cit = entry.citation;
      var tag = name + (cit ? ' (' + cit + ')' : '');
      var pct;
      if (entry.range && typeof entry.range.lo === 'number' && typeof entry.range.hi === 'number') {
        pct = step(
          res,
          tag + ': range ' + entry.range.lo + '-' + entry.range.hi + '% -> midpoint',
          midpoint(entry.range.lo, entry.range.hi),
          'p521 30.2'
        );
      } else {
        pct = entry.percent;
        if (typeof pct === 'number' && isFinite(pct)) {
          step(res, tag, pct, 'p521 30.2');
        }
      }
      if (typeof pct !== 'number' || !isFinite(pct)) {
        throw new TypeError('entry "' + name + '" needs a numeric percent or a {lo,hi} range');
      }
      if (pct >= rules.min_individual_percent_for_inclusion) {
        included.push({ name: name, percent: pct, citation: cit || null });
      } else {
        excluded.push({ name: name, percent: pct, citation: cit || null, reason: 'individual score below ' + rules.min_individual_percent_for_inclusion + '%' });
      }
    });

    if (excluded.length) {
      step(
        res,
        'Excluded (below ' + rules.min_individual_percent_for_inclusion + '%): ' +
          excluded.map(function (e) { return e.name + ' ' + e.percent + '%'; }).join(', '),
        0,
        'p521 30.2'
      );
    }

    included.sort(function (a, b) { return b.percent - a.percent; });

    if (included.length === 0) {
      warn(res, 'No individual disability reached the 25% inclusion threshold; no composite can be computed.');
      res.components = { included: [], excluded: excluded };
      return finish(res, 0, options.rounding);
    }

    var combined = combineSuccessive(included.map(function (e) { return e.percent; }));
    combined.steps.forEach(function (s) {
      step(res, 'Combining formula', s.value, 'p521 30.2', s.detail);
    });

    res.components = { included: included, excluded: excluded };
    if (combined.value >= rules.cap) {
      warn(res, 'Composite reached the 100% ceiling (p522: "The maximum composite disability score is 100%").');
    }
    warn(res, '30.2 requires the person to be referred to the standing multiple-disability medical board.');
    return finish(res, combined.value, options.rounding);
  }

  /* ------------------------------------------------------------------ *
   * VI. CHRONIC NEUROLOGICAL - cranial nerve component (p501-502, cl. 25.6)
   * ------------------------------------------------------------------ */

  var CRANIAL_NERVE_PERCENT = { motor: 20, sensory: 10 };

  /* Tally the selected nerves into a motor count and a sensory count.
     Two input shapes are accepted, both gazette-faithful (cl. 25.6, p502):
       - input.nerves:  [{ roman, mode }] where mode is 'motor' | 'sensory'
                        | 'both'  ('both' adds one motor AND one sensory).
       - legacy input.motor_count / input.sensory_count (kept for callers and
         the existing tests that drive the two count boxes directly).
     A nerve list always wins when present. */
  function tallyCranialNerves(input, rules) {
    var pct = (rules && rules.percent) || CRANIAL_NERVE_PERCENT;
    var motor = 0, sensory = 0;
    if (input.nerves && input.nerves.length) {
      input.nerves.forEach(function (n) {
        var mode = n && n.mode;
        if (mode === 'motor') motor++;
        else if (mode === 'sensory') sensory++;
        else if (mode === 'both') { motor++; sensory++; }
      });
    } else {
      motor = input.motor_count || 0;
      sensory = input.sensory_count || 0;
    }
    return {
      motor: motor,
      sensory: sensory,
      motorPct: pct.motor || CRANIAL_NERVE_PERCENT.motor,
      sensoryPct: pct.sensory || CRANIAL_NERVE_PERCENT.sensory
    };
  }

  /** Isolated motor cranial nerve 20% each; isolated sensory cranial nerve 10% each.
      Accepts either a per-nerve selection list (input.nerves) or the legacy
      motor_count / sensory_count pair. */
  function computeCranialNerves(input, options) {
    input = input || {};
    options = options || {};
    var rules = options.rules;
    var res = newResult('chronic_neuro_cranial_nerves', 'Chronic Neurological - Cranial Nerves');
    var t = tallyCranialNerves(input, rules);
    var motorTotal = step(res, 'Isolated motor cranial nerves (' + t.motor + ' x ' + t.motorPct + '%)',
      t.motor * t.motorPct, 'p502 25.6');
    var sensoryTotal = step(res, 'Isolated sensory cranial nerves (' + t.sensory + ' x ' + t.sensoryPct + '%)',
      t.sensory * t.sensoryPct, 'p502 25.6');
    res.components = { motor_total: motorTotal, sensory_total: sensoryTotal,
      motor_count: t.motor, sensory_count: t.sensory };
    return finish(res, motorTotal + sensoryTotal, input.rounding);
  }

  /* ------------------------------------------------------------------ *
   * DIAGNOSIS-LED TABLES - neuro 25.4.x (p499-501); CP 15.x (p477-479); SCI
   * 13.3 (p474); lymphoedema 8.2 (p470); spine 3.3-4.8 (p461-466); blood 26-28
   * (p502-520); limb function & sensory deficit 12.1-12.2 (p472-473)
   *
   * The notification reduces several conditions to a severity -> percentage
   * table: chronic neurological (stroke 25.4.1 via the mRS, ataxia 25.4.2,
   * dystonia 25.4.3, chorea 25.4.4, Parkinsonism 25.4.5, ALS 25.4.6,
   * neuropathy & myopathy 25.4.7, bladder dysfunction 25.4.8, epilepsy
   * 25.4.9); cerebral palsy (GMFCS 15.2 and MACS 15.3, combined per Note (i)
   * p479); spinal cord injury (13.3); lymphoedema (8.2); spine (3.3.1-3.3.5
   * trauma, scoliosis 4.3, kyphosis 4.7, torso imbalance 4.8); and the blood
   * disorders (haemophilia 26 Table 1, thalassaemia 27 Table 2, sickle cell
   * 28 Table 3). Those tables live in the
   * rules pack (rules.diagnosis_tables); this engine only looks them up and
   * never invents a constant. Conditions the notification does NOT reduce to
   * a table (mental illness/dementia on the IDEAS scale, cognitive dysfunction,
   * multiple sclerosis, muscular dystrophy 18.2, specific learning disability
   * 22, tremors/other chronic movement disorders 25.2, and an unnamed chronic
   * neurological condition 25.1-25.2) resolve as kind 'manual' and are refused,
   * not guessed. Sensory deficit (12.2) and the upper/lower limb functional
   * rating (12.1, two-part entry combined by the 90-base formula a+b(90-a)/90
   * verified from the p472 formula image) are auto-scored.
   * ------------------------------------------------------------------ */

  function normalizeStr(s) {
    return String(s === null || s === undefined ? '' : s).trim().toLowerCase();
  }

  function matchDiagnosis(items, order, q) {
    if (!items) return null;
    if (items[q]) return { id: q, def: items[q] };
    var ord = order || Object.keys(items);
    for (var i = 0; i < ord.length; i++) {
      var id = ord[i];
      var def = items[id];
      if (!def) continue;
      if (normalizeStr(def.label) === q) return { id: id, def: def };
      var syns = def.synonyms || [];
      for (var j = 0; j < syns.length; j++) {
        if (normalizeStr(syns[j]) === q) return { id: id, def: def };
      }
    }
    return null;
  }

  /** Resolve a typed diagnosis to {id, def, kind:'auto'|'manual'} or null. */
  function resolveDiagnosis(tables, query) {
    if (!tables || !tables.items) return null;
    var q = normalizeStr(query);
    if (!q) return null;
    var auto = matchDiagnosis(tables.items, tables.order, q);
    if (auto) { auto.kind = 'auto'; return auto; }
    var manual = tables.manual;
    if (manual) {
      var m = matchDiagnosis(manual.items, manual.order, q);
      if (m) { m.kind = 'manual'; return m; }
    }
    return null;
  }

  /** Ordered catalogue of every diagnosis the tool recognises (auto + manual). */
  function listDiagnoses(tables) {
    var out = [];
    if (!tables) return out;
    var order = tables.order || Object.keys(tables.items || {});
    order.forEach(function (id) {
      var d = (tables.items || {})[id];
      if (d) out.push(Object.assign({ id: id, kind: 'auto' }, d));
    });
    if (tables.manual) {
      var mo = tables.manual.order || Object.keys(tables.manual.items || {});
      mo.forEach(function (id) {
        var d = (tables.manual.items || {})[id];
        if (d) out.push(Object.assign({ id: id, kind: 'manual' }, d));
      });
    }
    return out;
  }

  function findOption(def, value) {
    if (value === null || value === undefined) return null;
    var v = String(value);
    var opts = def.options || [];
    for (var i = 0; i < opts.length; i++) {
      if (String(opts[i].value) === v) return opts[i];
    }
    return null;
  }

  /** Find an option by value inside an arbitrary option list (upper/lower tables). */
  function findByValue(list, value) {
    if (value === null || value === undefined || value === '') return null;
    var v = String(value);
    var arr = list || [];
    for (var i = 0; i < arr.length; i++) {
      if (String(arr[i].value) === v) return arr[i];
    }
    return null;
  }

  /**
   * Diagnosis-led assessment. input: {diagnosis, option|score, dominant, exact, rounding}
   * opts: {tables}  (pass rules.diagnosis_tables). Pure lookup with a full audit trail.
   * Throws TypeError for an unknown / manual diagnosis or a missing severity, and
   * RangeError for an out-of-band score or a range result given no exact value.
   */
  function computeDiagnosis(input, opts) {
    input = input || {};
    opts = opts || {};
    var tables = opts.tables;
    if (!tables || !tables.items) {
      throw new TypeError('diagnosis tables are required: pass rules.diagnosis_tables as opts.tables');
    }
    var hit = resolveDiagnosis(tables, input.diagnosis);
    if (!hit) {
      throw new TypeError('diagnosis is not in the notified tables: ' + JSON.stringify(input.diagnosis));
    }
    if (hit.kind === 'manual') {
      throw new TypeError(hit.def.label + ' is not reduced to a percentage table in the notification. ' +
        (hit.def.guidance || 'Enter the assessed percentage manually.'));
    }
    var def = hit.def;
    var cit = 'p' + def.page + ' ' + def.citation;
    var res = newResult('diagnosis', def.label);
    res.diagnosis = { id: hit.id, label: def.label, citation: def.citation, page: def.page, scale: def.scale || null };
    var percent = null;

    if (def.input_kind === 'score') {
      var score = assertFinite(input.score, def.scale || 'score');
      var band = bandLookup(def.bands, score);
      percent = band.value;
      step(res, (def.scale || 'Score') + ' = ' + score + ' -> ' + band.row.label, percent, cit);
    } else if (def.input_kind === 'limb_function') {
      /* clause 12.1 (p472): an upper-extremity grade (with limb side) and/or a
         station/gait-lower-extremity grade; when BOTH are given they combine
         with the gazette's 90-base formula, verified from the p472 image. */
      var upperPct = null;
      var lowerPct = null;
      if (input.upper_option) {
        var uo = findByValue(def.upper_options, input.upper_option);
        if (!uo) throw new TypeError('choose an upper-extremity grade for ' + def.label);
        var domLimb = !!input.dominant;
        upperPct = domLimb ? uo.percent_dominant : uo.percent_nondominant;
        step(res, 'Upper extremity - ' + uo.label + ' (' + (domLimb ? 'dominant' : 'non-dominant') + ' limb)',
          upperPct, cit);
      }
      if (input.lower_option) {
        var lgo = findByValue(def.lower_options, input.lower_option);
        if (!lgo) throw new TypeError('choose a station/gait-lower-extremity grade for ' + def.label);
        var rlo = lgo.percent_range[0];
        var rhi = lgo.percent_range[1];
        res.range = { lo: rlo, hi: rhi };
        if (input.exact === null || input.exact === undefined || input.exact === '') {
          throw new RangeError(def.label + ' (' + lgo.label + '): the notification gives a ceiling of ' +
            rlo + '-' + rhi + '%. Enter the exact percentage within that range.');
        }
        var exLow = assertFinite(input.exact, 'exact percentage');
        if (exLow < rlo || exLow > rhi) {
          throw new RangeError('exact percentage ' + exLow + ' is outside the notified range ' + rlo + '-' + rhi + '%');
        }
        lowerPct = exLow;
        step(res, 'Station/gait/lower extremity - ' + lgo.label + ' (within ' + rlo + '-' + rhi + '%)',
          exLow, cit);
      }
      if (upperPct === null && lowerPct === null) {
        throw new TypeError('choose at least one grade (upper and/or lower) for ' + def.label);
      }
      if (upperPct !== null && lowerPct !== null) {
        percent = combine90(upperPct, lowerPct);
        step(res, '90-base combining formula a + b(90-a)/90 (a=' + Math.max(upperPct, lowerPct) +
          ', b=' + Math.min(upperPct, lowerPct) + ')', percent, cit);
      } else {
        percent = upperPct !== null ? upperPct : lowerPct;
      }
    } else {
      var opt = findOption(def, input.option);
      if (!opt) throw new TypeError('choose a severity option for ' + def.label);
      if (def.needs_dominance) {
        var dom = !!input.dominant;
        percent = dom ? opt.percent_dominant : opt.percent_nondominant;
        step(res, opt.label + ' - ' + (dom ? 'dominant' : 'non-dominant') + ' upper limb', percent, cit);
      } else if (opt.percent_range) {
        var lo = opt.percent_range[0];
        var hi = opt.percent_range[1];
        res.range = { lo: lo, hi: hi };
        if (input.exact === null || input.exact === undefined || input.exact === '') {
          throw new RangeError(def.label + ' (' + opt.label + '): the notification gives a range of ' +
            lo + '-' + hi + '%. Enter the exact percentage within that range.');
        }
        var ex = assertFinite(input.exact, 'exact percentage');
        if (ex < lo || ex > hi) {
          throw new RangeError('exact percentage ' + ex + ' is outside the notified range ' + lo + '-' + hi + '%');
        }
        percent = ex;
        step(res, opt.label + ' - clinician-set value within ' + lo + '-' + hi + '%', ex, cit);
      } else {
        percent = opt.percent;
        step(res, opt.label, percent, cit);
      }
    }

    (def.notes || []).forEach(function (n) { warn(res, n); });
    res.components = {
      diagnosis: hit.id,
      selection: input.option !== undefined ? input.option : (input.score !== undefined ? input.score : null),
      percent: percent,
      range: res.range || null
    };
    return finish(res, percent, input.rounding);
  }

  /** Lookup the percent for a rules option value; unknown/empty -> 0. */
  function optPercent(list, value) {
    var opt = findByValue(list, value);
    return opt && typeof opt.percent === 'number' ? opt.percent : 0;
  }

  /** Lookup the gazette label for a rules option value (for the audit trail). */
  function labelOf(list, value) {
    var opt = findByValue(list, value);
    return opt ? opt.label : 'not entered';
  }

  /**
   * Clause 4.6 (p464-465) torso imbalance, in relation to the trunk:
   *   core  = deviation of the plumb line (C7 -> gluteal crease) plus head tilt over C7
   *   + associated problems (a) pain by ADL limitation, (b) cosmetic,
   *     (c) leg-length discrepancy ["added directly", trunk total capped at 100%]
   *   trunk = combine(core + associated, neurological deficit (d))   [4.6(d)]
   *
   * The gazette does not state whether the plumb-line deviation and the head
   * tilt add or combine; this build ADDS them (both are direct PPI values for
   * the trunk) and warns that the convention is declared here.
   */
  function computeTorso(t, rules, res) {
    t = t || {};
    var halves = t.leg_length_half_inches || 0;
    var neuro = t.neuro_deficit;
    var neuroValid = typeof neuro === 'number' && isFinite(neuro) && neuro > 0;
    var legPts = halves > 1 ? (halves - 1) * rules.leg_length.per_extra_half_inch_percent : 0;
    var core = [];
    if (t.deviation) {
      core.push({
        label: '4.6 Deviation of plumb line - ' + labelOf(rules.deviation.options, t.deviation),
        value: optPercent(rules.deviation.options, t.deviation),
        cit: 'p' + rules.deviation.page + ' ' + rules.deviation.citation
      });
    }
    if (t.head_tilt) {
      core.push({
        label: '4.6 Head tilt over C7 - ' + labelOf(rules.head_tilt.options, t.head_tilt),
        value: optPercent(rules.head_tilt.options, t.head_tilt),
        cit: 'p' + rules.head_tilt.page + ' ' + rules.head_tilt.citation
      });
    }
    if (t.pain) {
      core.push({
        label: '4.6(a) Pain - ' + labelOf(rules.pain.options, t.pain),
        value: optPercent(rules.pain.options, t.pain),
        cit: 'p' + rules.pain.page + ' ' + rules.pain.citation
      });
    }
    if (t.cosmetic) {
      core.push({
        label: '4.6(b) Cosmetic - ' + labelOf(rules.cosmetic.options, t.cosmetic),
        value: optPercent(rules.cosmetic.options, t.cosmetic),
        cit: 'p' + rules.cosmetic.page + ' ' + rules.cosmetic.citation
      });
    }
    if (halves > 0) {
      core.push({
        label: '4.6(c) Leg-length discrepancy (' + halves + ' half-inch)',
        value: halves > 1 ? (halves - 1) * rules.leg_length.per_extra_half_inch_percent : 0,
        cit: 'p' + rules.leg_length.page + ' ' + rules.leg_length.citation
      });
    }
    if (core.length === 0 && !neuroValid) {
      return 0;
    }
    if (core.length === 0 && neuroValid) {
      return Math.min(step(res,
        '4.6(d) neurological deficit (no torso subtotal entered)', neuro,
        'p' + rules.neuro_deficit.page + ' ' + rules.neuro_deficit.citation), 100);
    }
    core.forEach(function (entry) {
      step(res, entry.label, entry.value, entry.cit);
    });
    var directSum = sumBy(core, function (entry) { return entry.value; });
    if (core.length === 1) {
      var solo = core[0];
      var soloTrunk = solo.value;
      if (neuroValid) {
        soloTrunk = step(res,
          '4.6(d) add neurological deficit = combine(' + solo.value + ', ' + neuro + ')',
          combine(solo.value, neuro),
          'p' + rules.neuro_deficit.page + ' ' + rules.neuro_deficit.citation);
        warn(res, 'The plumb-line deviation and head tilt are added directly in this build; ' +
          'the gazette prints them as two tables and does not state whether they add or combine.');
      }
      return Math.min(soloTrunk, 100);
    }
    var subtotal = step(res, '4.6 Torso subtotal (core + associated problems (a)-(c), added directly)',
      directSum, 'p' + rules.page + ' ' + rules.citation);
    if (neuroValid) {
      var trunk = step(res,
        '4.6(d) add neurological deficit = combine(torso ' + subtotal + ', neuro ' + neuro + ')',
        combine(subtotal, neuro),
        'p' + rules.neuro_deficit.page + ' ' + rules.neuro_deficit.citation);
      warn(res, 'The plumb-line deviation and head tilt are added directly in this build; ' +
        'the gazette prints them as two tables and does not state whether they add or combine.');
      return Math.min(trunk, 100);
    }
    return Math.min(subtotal, 100);
  }

  /* ------------------------------------------------------------------ *
   * I. LOCOMOTOR - Section B, Spine (p461-465, clauses 4.5, 4.6 & 4.9)
   * ------------------------------------------------------------------ */

  /**
   * Spine module: an axial base figure (clauses 3.3.1-3.3.5 / 4.1-4.3) with the
   * add-ons the gazette evaluates "in addition":
   *   4.5 (p463-464): in severe scoliosis the cardiorespiratory value is
   *   obtained by ONE of two bedside methods - chest expansion (4.5(a)) or
   *   counting in a single breath (4.5(b)) - and "shall be added by combining formula".
   *   4.6 (p464-465): torso imbalance with associated problems (a)-(d).
   *   4.9 (p465): miscellaneous spine conditions rated Nil/20/25/30/40%.
   * Each entered part is reported with its citation and all parts combine
   * highest-first, so the working stays auditable. All tables come from
   * rules.spine_tables; no constant is invented here.
   */
  function computeSpine(input, options) {
    input = input || {};
    options = options || {};
    var tables = options.tables;
    if (!tables || !tables.misc || !tables.cardiorespiratory || !tables.torso) {
      throw new TypeError('spine tables are required: pass rules.spine_tables as opts.tables');
    }
    var res = newResult('spine_non_traumatic', 'Locomotor - Spine (non-traumatic)');
    var parts = [];

    /* ---- base axial spine PPI (clauses 3.3.1-3.3.5 / 4.1-4.3, p461-463) ---- */
    var base = input.base_percent;
    if (typeof base === 'number' && isFinite(base) && base > 0) {
      parts.push({
        key: 'base',
        value: step(res, 'Base spine PPI (axial condition, gazette 3.3-4.3)', base,
          'p' + tables.base.page + ' ' + tables.base.citation)
      });
    }

    /* ---- clause 4.9: miscellaneous spine conditions ---- */
    if (input.misc_option) {
      var misc = findByValue(tables.misc.options, input.misc_option);
      if (!misc) {
        throw new TypeError('unknown 4.9 spine condition: ' + JSON.stringify(input.misc_option));
      }
      var miscVal = step(res, '4.9 ' + misc.label, misc.percent,
        'p' + tables.misc.page + ' ' + tables.misc.citation);
      parts.push({ key: 'misc', value: miscVal });
    }

    /* ---- clause 4.5: cardiorespiratory limitation in severe scoliosis ---- */
    if (input.cp_method && input.cp_method !== 'none') {
      var cp = tables.cardiorespiratory;
      var method = cp.methods[input.cp_method];
      if (!method) {
        throw new TypeError('unknown 4.5 method: ' + JSON.stringify(input.cp_method));
      }
      if (!input.cp_grade) {
        warn(res, 'Select a grade for the ' + method.label + ' method (clause 4.5, p' +
          method.page + ') to include the cardiorespiratory add-on.');
      } else {
        var grade = findByValue(method.options, input.cp_grade);
        if (!grade) {
          throw new TypeError('unknown grade for ' + method.label + ' (4.5): ' +
            JSON.stringify(input.cp_grade));
        }
        var cpVal = step(res, '4.5 ' + method.label + ' - ' + grade.label, grade.percent,
          'p' + method.page + ' ' + method.citation);
        parts.push({ key: 'cardiorespiratory', value: cpVal });
      }
    }

    /* ---- clause 4.6: torso imbalance with associated problems (a)-(d) ---- */
    var trunk = computeTorso(input.torso || {}, tables.torso, res);
    if (trunk > 0) {
      parts.push({ key: 'torso', value: trunk });
    }

    if (parts.length === 0) {
      warn(res, 'Enter a base spine PPI, a clause 4.6 torso-imbalance value, a clause 4.5 ' +
        'cardiorespiratory method, and/or a clause 4.9 condition to compute a spine PPI.');
      res.components = { parts: [] };
      return finish(res, 0, options.rounding);
    }

    if (parts.length === 1) {
      res.components = { parts: parts };
      return finish(res, parts[0].value, options.rounding);
    }

    warn(res, 'The spine parts entered are independent assessments and are combined ' +
      'highest-first with the combining formula (gazette p463 4.5, p465 4.6(d), p521 30.2).');
    var combined = combineSuccessive(parts.map(function (p) { return p.value; }));
    combined.steps.forEach(function (s) {
      step(res, 'Spine combining formula', s.value, 'p521 30.2', s.detail);
    });
    res.components = { parts: parts };
    return finish(res, combined.value, options.rounding);
  }

  /* ------------------------------------------------------------------ *
   * Referral triggers and duration / eligibility gates.
   *
   * These deliberately do NOT start with "compute": they return no
   * percentage, so they are not modules. engine.test.js asserts that the
   * declared modules equal the engine's `compute*` exports exactly.
   * Per standing simplicity rule (2026-10-09): NO calendar arithmetic.
   * The engine only LOOKS UP the notified duration/entry-condition text;
   * the board itself checks the dates. No date inputs, no verdict maths.
   * ------------------------------------------------------------------ */

  function normalise_(s) {
    return String(s === undefined || s === null ? '' : s)
      .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  }

  /* Text search over referral_pack.items by label and synonyms.
     Returns the matching items (every item when the query is empty). */
  function lookupReferrals(query, pack) {
    var items = (pack && pack.items) || [];
    var q = normalise_(query);
    if (!q) return items.slice();
    var tokens = q.split(' ').filter(function (t) { return t.length > 1; });
    var scored = [];
    items.forEach(function (item) {
      var hay = normalise_([item.label].concat(item.synonyms || []).join(' '));
      var score = 0;
      if (hay.indexOf(q) !== -1) score = 3;
      else if (tokens.length) {
        var hits = 0;
        tokens.forEach(function (t) { if (hay.indexOf(t) !== -1) hits++; });
        score = (hits === tokens.length) ? 2 : (hits > 0 ? 1 : 0);
      }
      if (score > 0) scored.push({ item: item, score: score });
    });
    scored.sort(function (a, b) { return b.score - a.score; });
    return scored.map(function (r) { return r.item; });
  }

  /* The duration rule recorded for a diagnosis id, or null.
     Returns the RULE TEXT verbatim: months/age + clause + page, no maths. */
  function durationRequirement(pack, diagnosisId) {
    if (!pack || !pack.duration_rules || !diagnosisId) return null;
    var dx = pack.duration_rules.diagnoses || {};
    return Object.prototype.hasOwnProperty.call(dx, diagnosisId) ? dx[diagnosisId] : null;
  }

  /* One display line for the limitation, e.g.
     "Minimum 6 month(s) from onset [25.1(3), p497]" or
     "Minimum age 8 years [22.5, p493]". */
  function durationStatement(rule) {
    if (!rule) return null;
    var parts = [];
    if (typeof rule.months === 'number' && rule.months > 0) {
      parts.push('Minimum ' + rule.months + ' month(s) from ' +
        (rule.from === 'therapy' ? 'completion of therapy' :
          (rule.from === 'completion_of_treatment' ? 'completion of treatment' :
            (rule.from === 'diagnosis' ? 'diagnosis' : 'onset'))));
    } else if (rule.months === 0) {
      parts.push('No waiting period once diagnostic criteria are documented');
    }
    if (typeof rule.age_years === 'number') {
      parts.push('Minimum age ' + rule.age_years + ' years');
    }
    if (!parts.length) return null;
    return parts.join('; ') +
      ((rule.clause || rule.page) ? ' [' + (rule.clause || '') +
        (rule.page ? ', p' + rule.page : '') + ']' : '');
  }

  return {
    ENGINE_VERSION: ENGINE_VERSION,
    UPPER_EXTREMITY_ADDITIONS: UPPER_EXTREMITY_ADDITIONS,
    LOWER_EXTREMITY_ADDITIONS: LOWER_EXTREMITY_ADDITIONS,
    MRC_LOSS_PERCENT: MRC_LOSS_PERCENT,
    MULTIPLE_DISABILITY_RULES: MULTIPLE_DISABILITY_RULES,
    CRANIAL_NERVE_PERCENT: CRANIAL_NERVE_PERCENT,
    handComponent: handComponent,
    mrcToLimbPercent: mrcToLimbPercent,
    mrcJointsToLimbPercent: mrcJointsToLimbPercent,
    computeUpperExtremity: computeUpperExtremity,
    computeLowerExtremity: computeLowerExtremity,
    computeMultipleDisability: computeMultipleDisability,
    computeCranialNerves: computeCranialNerves,
    computeDiagnosis: computeDiagnosis,
    computeSpine: computeSpine,
    listDiagnoses: listDiagnoses,
    resolveDiagnosis: resolveDiagnosis,
    combine: combine,
    combine90: combine90,
    combineSuccessive: combineSuccessive,
    lookupReferrals: lookupReferrals,
    durationRequirement: durationRequirement,
    durationStatement: durationStatement,
    roundWhole: roundWhole,
    midpoint: midpoint,
    bandLookup: bandLookup,
    sumBy: sumBy,
    clampPercent: clampPercent
  };
});
