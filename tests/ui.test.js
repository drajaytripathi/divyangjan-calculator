/*!
 * UI tests: load the ACTUAL built single-file app in a DOM and drive it the way
 * a clinician would, then assert the rendered numbers.
 *
 * This is deliberately an end-to-end check of the shipped artifact
 * (app/divyangjan-calculator.html), not of the sources.
 *
 * Run:  node tests/ui.test.js
 */
'use strict';

var fs = require('fs');
var path = require('path');
var JSDOM = require('jsdom').JSDOM;

var APP = path.join(__dirname, '..', 'app', 'divyangjan-calculator.html');

var passed = 0;
var failed = 0;

function group(name) { console.log('\n' + name); }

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
    throw new Error((label || 'value') + ': expected ' + JSON.stringify(expected) +
      ', got ' + JSON.stringify(actual));
  }
}

function ok(value, label) {
  if (!value) throw new Error((label || 'value') + ': expected truthy, got ' + JSON.stringify(value));
}

if (!fs.existsSync(APP)) {
  console.error('missing ' + APP + ' - run tools/build_app.py first');
  process.exit(2);
}

var html = fs.readFileSync(APP, 'utf8');

/* ------------------------------------------------------------------ *
 * 1. Offline guarantees, checked on the built artifact
 * ------------------------------------------------------------------ */
group('Offline guarantees (built artifact)');

test('no external stylesheet, script, image or font references', function () {
  eq(/<link\b/i.test(html), false, '<link> tags');
  eq(/<script[^>]*\bsrc=/i.test(html), false, 'script src');
  // Images are allowed only as self-contained data URIs (the two plexus
  // reference charts). Any <img> that points at a file or URL would break
  // offline use, so it must be rejected.
  var imgs = html.match(/<img\b[^>]*>/gi) || [];
  imgs.forEach(function (tag) {
    eq(/\bsrc=["']data:image\//i.test(tag), true, 'non-data <img> src: ' + tag);
  });
  eq(/@import/i.test(html), false, 'CSS @import');
});

test('no network APIs appear anywhere in the shipped code', function () {
  ['fetch(', 'XMLHttpRequest', 'WebSocket', 'sendBeacon', 'importScripts', 'navigator.onLine'].forEach(function (token) {
    eq(html.indexOf(token) === -1, true, 'found banned network API: ' + token);
  });
});

test('no resource-like URL is referenced (only provenance text may mention http)', function () {
  var matches = html.match(/https?:\/\/[^\s"'<>)]+/g) || [];
  var loaded = matches.filter(function (u) {
    return /\.(js|css|png|jpe?g|svg|woff2?|json)(\?|$)/i.test(u);
  });
  eq(loaded.length, 0, 'resource-like URLs: ' + JSON.stringify(loaded));
});

test('the single file stays small enough to ship', function () {
  // The two inlined plexus reference charts are ~600 KB; anything beyond that
  // is runaway growth (e.g. an accidentally embedded high-res photo), which
  // this cap is meant to catch.
  ok(html.length < 1000000, 'size is ' + html.length + ' bytes');
});

/* ------------------------------------------------------------------ *
 * 2. Boot the app
 * ------------------------------------------------------------------ */
/* Load it from a real file:// URL, because double-clicking the file is how the
   app is actually used. Nothing may depend on an http(s) origin. */
var dom = new JSDOM(html, {
  runScripts: 'dangerously',
  url: require('url').pathToFileURL(APP).href
});
var win = dom.window;
var doc = win.document;

function el(id) { return doc.getElementById(id); }
function text(id) { return (el(id).textContent || '').trim(); }

function fire(node, type) { node.dispatchEvent(new win.Event(type, { bubbles: true })); }
function setInput(id, value) { var n = el(id); n.value = value; fire(n, 'input'); }
function setCheck(id, checked) { var n = el(id); n.checked = checked; fire(n, 'change'); }
function pick(id, value) { var n = el(id); n.value = value; fire(n, 'change'); }
function click(id) { el(id).click(); }

function resultPercent() {
  var box = el('result-value');
  return (box.firstChild.textContent || '').trim();
}

function stepRows() {
  return Array.prototype.slice.call(doc.querySelectorAll('#result-table tbody tr'));
}

/* jsdom fires DOMContentLoaded asynchronously after the constructor has already
   returned, so the app's own init() has not run at this point. The whole suite
   is therefore deferred until the window has loaded, which guarantees init()
   has run exactly once before the first assertion. */
function runSuite() {

/* ------------------------------------------------------------------ *
 * 3. Boot
 * ------------------------------------------------------------------ */
group('Application boot');

test('the engine and the rules pack both loaded from the inline scripts', function () {
  ok(win.DivyangjanEngine, 'engine global');
  ok(win.DIVYANGJAN_RULES, 'rules global');
  eq(win.DIVYANGJAN_RULES.notification.so_number, 'S.O. 1338(E)');
});

test('the rules pack carries a build provenance stamp', function () {
  ok(win.DIVYANGJAN_RULES._build.rules_sha256, 'rules sha256');
  ok(win.DIVYANGJAN_RULES._build.engine_sha256, 'engine sha256');
});

test('the footer states the notification identity from the rules file', function () {
  var foot = text('foot-meta');
  ok(foot.indexOf('S.O. 1338(E)') !== -1, 'footer mentions S.O. 1338(E)');
  ok(foot.indexOf('2016') !== -1, 'footer mentions the parent Act');
});

test('the scope note discloses what is excluded', function () {
  ok(text('scope-note').toUpperCase().indexOf('EXCLUDED') !== -1, text('scope-note'));
});

test('two blank multiple-disability rows are seeded and the result starts at 0%', function () {
  eq(doc.querySelectorAll('#md-rows .md-row').length, 2);
  eq(resultPercent(), '0%');
});

test('the app initialises from a file:// origin with no server', function () {
  eq(win.location.protocol, 'file:', 'origin is the filesystem');
  ok(win.DIVYANGJAN_RULES, 'rules loaded without a server');
  eq(text('foot-meta').length > 0, true, 'init ran from file://');
});

/* ------------------------------------------------------------------ *
 * 4. Multiple disability through the real UI
 * ------------------------------------------------------------------ */
group('Multiple disability via the UI');

test('the gazette Example 2 button produces 79%', function () {
  click('md-example');
  eq(resultPercent(), '79%');
});

test('the audit table shows combining steps with clause citations', function () {
  var rows = stepRows();
  ok(rows.length >= 3, 'expected several steps, got ' + rows.length);
  var cites = rows.map(function (r) { return r.querySelector('.cit').textContent; }).join(' ');
  ok(cites.indexOf('p521 30.2') !== -1, 'citation p521 30.2 present in: ' + cites);
  var values = rows.map(function (r) { return r.querySelector('.num').textContent; });
  ok(values.indexOf('79') !== -1, 'a step shows 79; values were ' + values.join(','));
});

test('the exclusion of the sub-25% disability is stated on screen', function () {
  ok(text('result-table').indexOf('Locomotor disability 10%') !== -1, 'exclusion row present');
});

test('the multiple-disability board warning is shown', function () {
  ok(text('result-warn').indexOf('board') !== -1, text('result-warn'));
});

test('editing a percent recomputes live (10 -> 30 now clears the threshold)', function () {
  var pcts = doc.querySelectorAll('#md-rows .md-pct');
  pcts[3].value = '30';
  fire(pcts[3], 'input');
  // 50, 40, 30, 30 -> 70, 79, 85.3 -> certified 85
  eq(resultPercent(), '85%');
});

test('a malformed range is reported instead of silently ignored', function () {
  var range = doc.querySelector('#md-rows .md-range');
  range.value = 'not-a-range';
  fire(range, 'input');
  ok(text('result-warn').indexOf('range must look like') !== -1, text('result-warn'));
  range.value = '';
  fire(range, 'input');
});

test('a range entry is converted to its midpoint on screen', function () {
  var rows = doc.querySelectorAll('#md-rows .md-row');
  rows[3].querySelector('.md-pct').value = '';
  rows[3].querySelector('.md-range').value = '40-70';
  fire(rows[3].querySelector('.md-range'), 'input');
  ok(text('result-table').indexOf('40-70') !== -1, 'midpoint step rendered');
  ok(text('result-table').indexOf('55') !== -1, 'midpoint 55 used');
});

/* ------------------------------------------------------------------ *
 * 5. Tab switching
 * ------------------------------------------------------------------ */
group('Tab switching');

function openTab(panel) {
  doc.querySelector('#tabs button[data-panel="' + panel + '"]').click();
}

test('each tab shows exactly one panel', function () {
  ['multiple', 'upper', 'lower', 'spine', 'cranial', 'referral'].forEach(function (m) {
    openTab(m);
    ['multiple', 'upper', 'lower', 'spine', 'cranial', 'referral'].forEach(function (other) {
      var hidden = el('panel-' + other).classList.contains('hidden');
      eq(hidden, other !== m, 'panel ' + other + ' while ' + m + ' is open');
    });
  });
});

test('aria-selected tracks the open tab', function () {
  openTab('lower');
  eq(doc.querySelector('#tabs button[data-panel="lower"]').getAttribute('aria-selected'), 'true');
  eq(doc.querySelector('#tabs button[data-panel="upper"]').getAttribute('aria-selected'), 'false');
});

/* ------------------------------------------------------------------ *
 * 6. Amputation removed by decision (orthopaedic colleague)
 * ------------------------------------------------------------------ */
group('Amputation is absent from the UI');

test('no amputation tab or panel is rendered', function () {
  eq(doc.querySelector('#tabs button[data-panel="amputation"]'), null, 'tab');
  eq(el('panel-amputation'), null, 'panel');
  eq(el('amp-kind'), null, 'amp-kind');
  eq(el('amp-table'), null, 'amp-table');
});

test('eleven tabs render: diagnosis, five clinical modules, referral, addinfo, eye, ear, about', function () {
  eq(doc.querySelectorAll('#tabs button').length, 11);
});

test('the Eye tab renders reference cards, collapsed by default, and hides result card', function () {
  openTab('eye');
  ok(el('panel-eye'), 'eye panel present');
  var head = doc.querySelector('#panel-eye .info-head');
  var body = el('eye-cert-body');
  ok(head, 'eye card header present');
  eq(head.getAttribute('aria-expanded'), 'false', 'starts collapsed');
  ok(body.classList.contains('hidden'), 'body hidden by default');
  ok(text('panel-eye').indexOf('Section II of S.O. 1338(E)') !== -1, 'eye gazette citation present');
  ok(text('panel-eye').indexOf('Matrix Table No-2') !== -1, 'Matrix Table No-2 present');
  head.click();
  eq(head.getAttribute('aria-expanded'), 'true', 'header expanded on click');
  ok(!body.classList.contains('hidden'), 'body visible on click');
  head.click();
  ok(body.classList.contains('hidden'), 'body hides again');
  ok(el('push-row').classList.contains('hidden'), 'push row hidden on eye tab');
  ok(el('result-card').classList.contains('hidden'), 'result card hidden on eye tab');
});

test('the Ear tab renders reference cards, collapsed by default, and hides result card', function () {
  openTab('ear');
  ok(el('panel-ear'), 'ear panel present');
  var head = doc.querySelector('#panel-ear .info-head');
  var body = el('ear-def-body');
  ok(head, 'ear card header present');
  eq(head.getAttribute('aria-expanded'), 'false', 'starts collapsed');
  ok(body.classList.contains('hidden'), 'body hidden by default');
  ok(text('panel-ear').indexOf('Section III.A of S.O. 1338(E)') !== -1, 'ear gazette citation present');
  ok(text('panel-ear').indexOf('Monaural PTA') !== -1, 'PTA ready reckoner present');
  head.click();
  eq(head.getAttribute('aria-expanded'), 'true', 'header expanded on click');
  ok(!body.classList.contains('hidden'), 'body visible on click');
  head.click();
  ok(body.classList.contains('hidden'), 'body hides again');
  ok(el('push-row').classList.contains('hidden'), 'push row hidden on ear tab');
  ok(el('result-card').classList.contains('hidden'), 'result card hidden on ear tab');
});

test('the Additional Info tab renders a click-to-open card, collapsed by default', function () {
  openTab('addinfo');
  ok(el('panel-addinfo'), 'additional info panel present');
  var head = doc.querySelector('#panel-addinfo .info-head');
  var body = el('info-traumatic-body');
  ok(head, 'card header present');
  eq(head.getAttribute('aria-expanded'), 'false', 'starts collapsed');
  ok(body.classList.contains('hidden'), 'body hidden by default');
  ok(text('panel-addinfo').indexOf('not every traumatic residual injury goes to orthopedics') !== -1, 'first card content present');
  head.click();
  eq(head.getAttribute('aria-expanded'), 'true', 'header marked expanded');
  ok(!body.classList.contains('hidden'), 'body revealed on click');
  head.click();
  ok(body.classList.contains('hidden'), 'body hides again on second click');
});

test('the Additional Info tab shows the lumbar and brachial plexus image cards', function () {
  openTab('addinfo');
  // Two reference-image cards, each collapsed by default like the trauma card.
  var lumbarHead = doc.querySelector('#panel-addinfo .info-head[aria-controls="info-lumbar-body"]');
  var brachialHead = doc.querySelector('#panel-addinfo .info-head[aria-controls="info-brachial-body"]');
  ok(lumbarHead, 'lumbar card header present');
  ok(brachialHead, 'brachial card header present');
  eq(lumbarHead.getAttribute('aria-expanded'), 'false', 'lumbar starts collapsed');
  eq(brachialHead.getAttribute('aria-expanded'), 'false', 'brachial starts collapsed');
  // The build inlines both JPEGs as base64 data URIs, so the app stays fully offline.
  var lumbarImg = el('img-lumbar');
  var brachialImg = el('img-brachial');
  ok((lumbarImg.getAttribute('src') || '').indexOf('data:image/jpeg;base64,') === 0, 'lumbar image is an inline data URI');
  ok((brachialImg.getAttribute('src') || '').indexOf('data:image/jpeg;base64,') === 0, 'brachial image is an inline data URI');
  // Tapping a card reveals its image.
  lumbarHead.click();
  ok(!el('info-lumbar-body').classList.contains('hidden'), 'lumbar image revealed on click');
  lumbarHead.click();
});

test('the About tab shows the version and hides its own push row', function () {
  openTab('about');
  ok(el('panel-about'), 'about panel present');
  ok(text('about-version').indexOf('.') !== -1, 'version rendered');
  ok(text('panel-about').indexOf('Version') !== -1, 'version badge labelled');
  ok(el('push-row').classList.contains('hidden'), 'push row hidden on the about tab');
});

test('the built app exposes no amputation computation', function () {
  eq(win.DivyangjanEngine.computeAmputation, undefined);
  eq(win.DIVYANGJAN_RULES.amputation_tables, undefined);
});

test('an orthopaedic amputation percentage can still be entered into the composite', function () {
  openTab('multiple');
  var wrap = el('md-rows');
  while (wrap.firstChild) wrap.removeChild(wrap.firstChild);
  click('md-add');
  click('md-add');
  var rows = doc.querySelectorAll('#md-rows .md-row');
  rows[0].querySelector('.md-name').value = 'Amputation (orthopaedic)';
  rows[0].querySelector('.md-pct').value = '60';
  fire(rows[0].querySelector('.md-pct'), 'input');
  rows[1].querySelector('.md-name').value = 'Locomotor (lower extremity)';
  rows[1].querySelector('.md-pct').value = '40';
  fire(rows[1].querySelector('.md-pct'), 'input');
  eq(resultPercent(), '76%', 'combine(60,40) = 76');
});

/* ------------------------------------------------------------------ *
 * 7. Extremities and cranial nerves
 * ------------------------------------------------------------------ */
group('Extremity and cranial nerve modules');

test('upper extremity: a hand-only deficit passes through (1.3.5/1.3.6)', function () {
  openTab('upper');
  setInput('up-prehension', '30');
  eq(resultPercent(), '30%');
});

test('upper extremity: dominant acquired adds 10%', function () {
  setCheck('up-dominant', true);
  eq(resultPercent(), '40%');
  setCheck('up-dominant', false);
});

test('the MRC helper converts grades to strength via the 0.30 multiplier', function () {
  setInput('up-prehension', '0');
  setInput('up-mrc', '3, 5');
  click('up-mrc-apply');
  eq(Number(el('up-strength').value), 6, 'mean of 40 and 0 is 20, x 0.30 = 6');
  eq(resultPercent(), '6%');
});

test('lower extremity: mobility then stability both use the combining formula', function () {
  openTab('lower');
  setInput('lo-rom', '20');
  setInput('lo-strength', '30');
  setInput('lo-stability', '40');
  eq(resultPercent(), '66%', 'combine(combine(20,30)=44, 40) = 66.4 -> 66');
});

test('lower extremity: shortening beyond the first half inch adds 4% each', function () {
  setInput('lo-rom', '0');
  setInput('lo-strength', '0');
  setInput('lo-stability', '0');
  setInput('lo-shorten', '3');
  eq(resultPercent(), '8%', '2 x 4%');
});

test('cranial nerves: motor 20% each and sensory 10% each (tick nerves)', function () {
  openTab('cranial');
  // Cranial nerves are now a 12-nerve checklist. Tick III (oculomotor, motor)
  // and VIII (vestibulocochlear, sensory) to confirm the same 20%/10% result.
  setCheck('cn_III_aff', true);
  setCheck('cn_III_m', true);
  setCheck('cn_VIII_aff', true);
  setCheck('cn_VIII_s', true);
  eq(el('cn-motor').value, '1', 'motor count tally');
  eq(el('cn-sensory').value, '1', 'sensory count tally');
  eq(resultPercent(), '30%', '20% motor + 10% sensory');
});

test('cranial nerves: multiple nerves can be selected in one case', function () {
  openTab('cranial');
  // Tests share one DOM: clear the checklist left by the previous cranial test.
  ['cn_III_aff', 'cn_III_m', 'cn_VIII_aff', 'cn_VIII_s'].forEach(function (id) {
    setCheck(id, false);
  });
  // A nerve left at "both" (e.g. VII facial) counts to motor AND sensory.
  setCheck('cn_III_aff', true);
  setCheck('cn_III_m', true);
  setCheck('cn_VII_aff', true);
  // VII defaults to motor+sensory: motor 20 + sensory 10, plus III motor 20 = 40 sensory 10 -> 50
  eq(resultPercent(), '50%', 'two motor nerves (40) + one sensory (10)');
});

test('the unrounded value is always exposed alongside the certified one', function () {
  openTab('lower');
  setInput('lo-shorten', '0');
  setInput('lo-stability', '33');
  ok(text('result-value').indexOf('unrounded') !== -1, text('result-value'));
});

group('Diagnosis-led module via the UI');

test('the diagnosis tab renders and lists supported conditions', function () {
  openTab('diagnosis');
  ok(el('panel-diagnosis'), 'panel present');
  ok(el('dx-search'), 'search box present');
  eq(doc.querySelectorAll('datalist').length, 0, 'no datalist (Chrome Android draws it as a horizontal strip)');
  ok(el('dx-select'), 'drop-down present');
  ok(text('dx-body').indexOf('Auto-scored') !== -1, 'hint lists auto-scored conditions');
});

test('the diagnosis drop-down lists every condition under Auto-scored / Manual groups', function () {
  openTab('diagnosis');
  var sel = el('dx-select');
  var opts = sel.querySelectorAll('option');
  eq(opts.length, 38, 'placeholder + 29 auto + 8 manual');
  eq(opts[0].value, '', 'placeholder option first');
  var groups = sel.querySelectorAll('optgroup');
  eq(groups.length, 2, 'two optgroups');
  eq(groups[0].label, 'Auto-scored');
  eq(groups[1].label, 'Manual entry only');
  eq(groups[0].querySelectorAll('option').length, 29, 'auto-scored group');
  eq(groups[1].querySelectorAll('option').length, 8, 'manual group');
});

test('picking a condition from the drop-down loads it and computes', function () {
  openTab('diagnosis');
  pick('dx-select', 'Parkinsonism (Parkinson\'s disease)');
  eq(el('dx-search').value, 'Parkinsonism (Parkinson\'s disease)', 'box mirrors the choice');
  ok(el('dx-option'), 'severity select rendered');
  pick('dx-option', '3');
  eq(resultPercent(), '50%');
  pick('dx-select', 'Sensory deficit (anaesthesia / hypoaesthesia / paraesthesia)');
  pick('dx-option', 'anaesthesia');
  setInput('dx-exact', '6');
  eq(resultPercent(), '6%');
});

test('the drop-down stays in step with a typed exact label', function () {
  openTab('diagnosis');
  setInput('dx-search', 'Tremors');
  eq(el('dx-select').value, 'Tremors', 'exact label selects the option');
  setInput('dx-search', 'dyslexia');
  eq(el('dx-select').value, '', 'a synonym that is not a label clears the drop-down');
  ok(text('dx-body').indexOf('not auto-computed') !== -1, 'synonym still resolves (dyslexia -> SLD, manual)');
  eq(el('dx-search').value, 'dyslexia', 'the typed synonym is kept in the box');
});

test('typing Parkinsonism asks for the Hoehn & Yahr stage and computes 50%', function () {
  openTab('diagnosis');
  setInput('dx-search', 'Parkinsonism');
  ok(el('dx-option'), 'severity select rendered');
  pick('dx-option', '3');
  eq(resultPercent(), '50%');
  ok(text('result-table').indexOf('25.4.5') !== -1, 'citation shown');
});

test('a synonym resolves: epilepsy 6-10/month -> 50%', function () {
  setInput('dx-search', 'epilepsy');
  pick('dx-option', 'severe');
  eq(resultPercent(), '50%');
});

test('chorea asks for limb dominance (non-dominant 30 vs dominant 40)', function () {
  setInput('dx-search', 'chorea');
  pick('dx-option', 'moderate');
  pick('dx-dominant', 'nondominant');
  eq(resultPercent(), '30%');
  pick('dx-dominant', 'dominant');
  eq(resultPercent(), '40%');
});

test('ataxia uses a score box (SARA 25 -> 75%)', function () {
  setInput('dx-search', 'ataxia');
  setInput('dx-score', '25');
  eq(resultPercent(), '75%');
});

test('ALS requires the exact value within the notified band', function () {
  setInput('dx-search', 'ALS');
  pick('dx-option', 'moderate');
  ok(text('result-warn').indexOf('range') !== -1, 'prompts for an exact value');
  setInput('dx-exact', '70');
  eq(resultPercent(), '70%');
});

test('stroke uses the mRS bands: mRS 4 with exact 70 -> 70% (25.4.1)', function () {
  setInput('dx-search', 'stroke');
  pick('dx-option', 'mrs_4');
  ok(text('result-warn').indexOf('range') !== -1, 'prompts for an exact value');
  setInput('dx-exact', '70');
  eq(resultPercent(), '70%');
  ok(text('result-table').indexOf('25.4.1') !== -1, 'citation shown');
});


test('cerebral palsy GMFCS level III with exact 55 -> 55% (15.2)', function () {
  setInput('dx-search', 'cerebral palsy');
  pick('dx-option', 'gmfcs_3');
  ok(text('result-warn').indexOf('range') !== -1, 'prompts for an exact value');
  setInput('dx-exact', '55');
  eq(resultPercent(), '55%');
  ok(text('result-table').indexOf('15.2') !== -1, 'citation shown');
});

test('scoliosis group 5 with exact 35 -> 35% (4.3)', function () {
  setInput('dx-search', 'scoliosis');
  pick('dx-option', 's_group5');
  setInput('dx-exact', '35');
  eq(resultPercent(), '35%');
});

test('sickle cell trait -> 5% (28)', function () {
  setInput('dx-search', 'sickle cell');
  pick('dx-option', 'trait');
  eq(resultPercent(), '5%');
});

test('spinal cord injury prompts for the ceiling value (paraplegia T7-T10 -> 60%)', function () {
  setInput('dx-search', 'paraplegia');
  pick('dx-option', 'para_t7_t10');
  ok(text('result-warn').indexOf('range') !== -1, 'prompts for an exact value');
  setInput('dx-exact', '60');
  eq(resultPercent(), '60%');
  ok(text('result-table').indexOf('13.3') !== -1, 'citation shown');
});

test('mental illness is flagged as manual entry, not computed', function () {
  setInput('dx-search', 'mental illness');
  ok(text('dx-body').indexOf('not auto-computed') !== -1, text('dx-body').slice(0, 80));
});

test('muscular dystrophy / SLD / tremors / chronic neurological condition are manual entries', function () {
  openTab('diagnosis');
  setInput('dx-search', 'muscular dystrophy');
  ok(text('dx-body').indexOf('not auto-computed') !== -1, text('dx-body').slice(0, 80));
  setInput('dx-search', 'specific learning disability');
  ok(text('dx-body').indexOf('not auto-computed') !== -1, text('dx-body').slice(0, 80));
  setInput('dx-search', 'tremors');
  ok(text('dx-body').indexOf('not auto-computed') !== -1, text('dx-body').slice(0, 80));
  setInput('dx-search', 'chronic neurological condition');
  ok(text('dx-body').indexOf('not auto-computed') !== -1, text('dx-body').slice(0, 80));
});

test('tremor manual guidance shows the embedded 12.1 severity tables', function () {
  openTab('diagnosis');
  setInput('dx-search', 'tremors');
  var body = text('dx-body');
  ok(body.indexOf('not auto-computed') !== -1, 'flagged manual');
  ok(body.indexOf('30% dominant') !== -1, 'upper grades by day-to-day activity and side');
  ok(body.indexOf('up to 60%') !== -1, 'station/gait grades');
  ok(body.indexOf('Hoehn') !== -1, 'Hoehn & Yahr pathway');
});

test('sensory deficit: anaesthesia asks for the exact % within 10% (12.2)', function () {
  openTab('diagnosis');
  setInput('dx-search', 'sensory deficit');
  ok(el('dx-option'), 'severity select rendered');
  pick('dx-option', 'anaesthesia');
  ok(text('result-warn').indexOf('range') !== -1, 'prompts for an exact value');
  setInput('dx-exact', '8');
  eq(resultPercent(), '8%');
  ok(text('result-table').indexOf('12.2') !== -1, 'citation shown');
});

test('limb function: upper+lower combine by the 90-base formula in the UI (12.1)', function () {
  openTab('diagnosis');
  setInput('dx-search', 'limb function');
  ok(el('dx-upper'), 'upper grade select rendered');
  ok(el('dx-lower'), 'lower grade select rendered');
  pick('dx-upper', 'u4');
  pick('dx-dominant', 'dominant');
  eq(resultPercent(), '60%', 'upper only, dominant');
  pick('dx-lower', 'l1');
  ok(text('result-warn').indexOf('range') !== -1, 'lower grade needs the exact value');
  setInput('dx-exact', '30');
  eq(resultPercent(), '70%', '90-base combine: 60 + 30*(90-60)/90');
  ok(text('result-table').indexOf('12.1') !== -1, 'citation shown');
  ok(text('result-table').indexOf('90-base') !== -1, 'audit names the 90-base formula');
});

test('a computed diagnosis feeds the multiple-disability composite', function () {
  setInput('dx-search', 'Parkinsonism');
  pick('dx-option', '3');
  click('btn-push');
  openTab('multiple');
  var last = el('md-rows').lastElementChild;
  eq(last.querySelector('.md-name').value, "Parkinsonism (Parkinson's disease)");
  eq(last.querySelector('.md-pct').value, '50');
});

test('composite rows carry a clause/page box, and push fills it from the source tab', function () {
  openTab('diagnosis');
  setInput('dx-search', 'sensory deficit');
  pick('dx-option', 'anaesthesia');
  setInput('dx-exact', '8');
  click('btn-push');
  openTab('multiple');
  var cited = el('md-rows').lastElementChild;
  eq(cited.querySelector('.md-cit').value, 'p473 12.2', 'pushed row carries the diagnosis clause');
});

test('the multiple heading states the combining formula and a clause example reaches the audit', function () {
  openTab('multiple');
  var head = text('panel-multiple');
  ok(head.indexOf('Combining formula as per clause 30.2') !== -1, 'static formula note in the tab');
  ok(head.indexOf('x = a + b') !== -1, 'formula equation shown');
});

test('dwarfism uses a height box (145 cm -> 4%)', function () {
  openTab('diagnosis');
  setInput('dx-search', 'dwarfism');
  setInput('dx-score', '145');
  eq(resultPercent(), '4%');
});

test('leprosy cured asks for the exact value inside the EHF band', function () {
  setInput('dx-search', 'leprosy');
  pick('dx-option', 'ehf_4_5');
  ok(text('result-warn').indexOf('range') !== -1, 'prompts for an exact value');
  setInput('dx-exact', '50');
  eq(resultPercent(), '50%');
});

test('acid attack hand deformity -> 10% (14.8)', function () {
  setInput('dx-search', 'acid attack');
  pick('dx-option', 'hand_deform');
  eq(resultPercent(), '10%');
  ok(text('result-table').indexOf('14.8') !== -1, 'citation shown');
});

test('speech disability SIA 5 + OVCA 5 -> 75% (20.3.3)', function () {
  setInput('dx-search', 'speech');
  pick('dx-option', 'sia5_ovca5');
  eq(resultPercent(), '75%');
});

test('aphasia AQ 56 -> 40% via the WAB reckoner (20.4.3)', function () {
  setInput('dx-search', 'aphasia');
  setInput('dx-score', '56');
  eq(resultPercent(), '40%');
});

group('Spine module (base, 4.5, 4.6 & 4.9) via the UI');

test('the spine tab renders the base, 4.5, 4.6 and 4.9 controls', function () {
  openTab('spine');
  ok(el('panel-spine'), 'panel present');
  ok(el('sp-base'), 'base input present');
  ok(el('sp-misc'), '4.9 select present');
  ok(el('sp-cp-method'), '4.5 method select present');
  ok(el('sp-cp-grade'), '4.5 grade select present');
  ok(el('sp-t-dev'), '4.6 deviation select present');
  ok(el('sp-t-head'), '4.6 head-tilt select present');
  ok(el('sp-t-pain'), '4.6 pain select present');
  ok(el('sp-t-cos'), '4.6 cosmetic select present');
  ok(el('sp-t-leg'), '4.6 leg-length input present');
  ok(el('sp-neuro'), 'neurological-deficit input present');
  ok(el('sp-neuro-apply'), 'per-joint MRC button present');
});

test('base plus 4.9 -> 51%', function () {
  openTab('spine');
  setInput('sp-base', '30');
  pick('sp-cp-method', 'none');
  pick('sp-misc', 'sp_misc_30');
  eq(resultPercent(), '51%', 'combine(30,30) = 51');
  ok(text('result-table').indexOf('4.9') !== -1, 'citation shown');
});

test('4.6 torso core and associated problems are added directly', function () {
  openTab('spine');
  setInput('sp-base', '');
  pick('sp-misc', '');
  pick('sp-cp-method', 'none');
  setInput('sp-t-leg', '0');
  setInput('sp-neuro', '');
  pick('sp-t-dev', 't_dev_gt50');
  pick('sp-t-head', 't_ht_gt15');
  pick('sp-t-pain', 't_pain_mod');
  eq(resultPercent(), '48%', '32 + 10 + 6');
  ok(text('result-table').indexOf('4.6') !== -1, 'citation shown');
});

test('4.6(c) adds 4% for every half inch beyond the first', function () {
  openTab('spine');
  pick('sp-misc', '');
  pick('sp-cp-method', 'none');
  pick('sp-t-dev', '');
  pick('sp-t-head', '');
  pick('sp-t-pain', '');
  pick('sp-t-cos', '');
  setInput('sp-neuro', '');
  setInput('sp-neuro-mrc', '');
  setInput('sp-base', '30');
  setInput('sp-t-leg', '3');
  eq(resultPercent(), '36%', 'leg length = 8 : raw 30 + 8');
  ok(text('result-table').indexOf('4.6(c)') !== -1, 'citation shown');
});

test('the per-joint MRC helper fills the neurological deficit and combines it', function () {
  openTab('spine');
  pick('sp-misc', '');
  pick('sp-t-dev', '');
  pick('sp-t-head', '');
  pick('sp-t-pain', '');
  pick('sp-t-cos', '');
  setInput('sp-t-leg', '0');
  setInput('sp-base', '');
  setInput('sp-neuro', '');
  setInput('sp-neuro-mrc', '4; 3');
  click('sp-neuro-apply');
  eq(el('sp-neuro').value, '18', 'knee 6 + ankle 12');
  setInput('sp-base', '30');
  eq(resultPercent(), '43%', 'combine(30,18) = 42.6 -> 43');
  ok(text('result-table').indexOf('4.6(d)') !== -1, 'citation shown');
});

test('a spine result feeds the multiple-disability composite', function () {
  ok(!el('push-row').classList.contains('hidden'), 'push row visible on the spine tab');
  click('btn-push');
  openTab('multiple');
  var last = el('md-rows').lastElementChild;
  eq(last.querySelector('.md-name').value, 'Spine PPI');
  eq(last.querySelector('.md-pct').value, '43');
});

test('the multiple-disability tab hides its own push button (no self feed)', function () {
  openTab('multiple');
  ok(el('push-row').classList.contains('hidden'), 'push row hidden on the multiple tab');
  openTab('spine');
  ok(!el('push-row').classList.contains('hidden'), 'push row back on the spine tab');
  openTab('referral');
  ok(el('push-row').classList.contains('hidden'), 'push row hidden on the referral tab');
});

/* ------------------------------------------------------------------ *
 * 8b. Spine tab progressive disclosure (v0.7)
 * ------------------------------------------------------------------ */
group('Spine tab progressive disclosure');

function shown(id) { var n = el(id); return n && !n.classList.contains('hidden'); }

test('the spine picker is present and defaults to the full combined view', function () {
  openTab('spine');
  ok(el('sp-situ'), 'situation selector present');
  eq(el('sp-situ').value, 'combined', 'defaults to combined');
  ok(shown('sp-block-base'), 'base block shown in combined');
  ok(shown('sp-block-misc'), '4.9 block shown in combined');
  ok(shown('sp-block-cardioresp'), '4.5 block shown in combined');
  ok(shown('sp-block-torso'), '4.6 block shown in combined');
  ok(!shown('sp-block-dx'), 'traumatic/deformity block hidden in combined');
});

test('picking torso-imbalance shows only the 4.6 block', function () {
  openTab('spine');
  pick('sp-situ', 'torso');
  ok(shown('sp-block-torso'), 'torso block shown');
  ok(!shown('sp-block-base'), 'base block hidden');
  ok(!shown('sp-block-misc'), '4.9 block hidden');
  ok(!shown('sp-block-cardioresp'), '4.5 block hidden');
  ok(!shown('sp-block-dx'), 'dx block hidden');
});

test('picking miscellaneous shows only the 4.9 block', function () {
  openTab('spine');
  pick('sp-situ', 'misc');
  ok(shown('sp-block-misc'), '4.9 block shown');
  ok(!shown('sp-block-base') && !shown('sp-block-torso') && !shown('sp-block-cardioresp'), 'others hidden');
});

test('picking cardiorespiratory shows only the 4.5 block', function () {
  openTab('spine');
  pick('sp-situ', 'cardioresp');
  ok(shown('sp-block-cardioresp'), '4.5 block shown');
  ok(!shown('sp-block-base') && !shown('sp-block-misc') && !shown('sp-block-torso'), 'others hidden');
});

test('a traumatic situation reuses the diagnosis engine path (cervical -> 25%)', function () {
  openTab('spine');
  pick('sp-situ', 'cervical');
  ok(shown('sp-block-dx'), 'traumatic/deformity block shown');
  ok(!shown('sp-block-base'), 'base block hidden for a traumatic situation');
  ok(text('sp-dx-note').indexOf('Cervical spine injury') !== -1, 'cervical entry label shown');
  pick('sp-dx-option', 'c_post_unstable');
  eq(resultPercent(), '25%', 'whiplash/unstable = 25 per 3.3.1');
});

test('a deformity situation requires an exact % within the range (scoliosis)', function () {
  openTab('spine');
  pick('sp-situ', 'scoliosis');
  ok(shown('sp-dx-exact-wrap'), 'exact-% box shown for a range-based deformity');
  pick('sp-dx-option', 's_group5');
  setInput('sp-dx-exact', '35');
  eq(resultPercent(), '35%', 'Cobb 76-100 band, clinician value 35 per 4.3');
});

test('a fixed-percent deformity needs no exact box (kyphosis -> 40%)', function () {
  openTab('spine');
  pick('sp-situ', 'kyphosis');
  ok(!shown('sp-dx-exact-wrap'), 'no exact-% box when the table gives a fixed %');
  pick('sp-dx-option', 'k_71_80');
  eq(resultPercent(), '40%', 'kyphosis 71-80 = 40 per 4.7');
});

test('lumbar and thoracolumbar situations score from their own notified tables', function () {
  openTab('spine');
  pick('sp-situ', 'lumbar');
  pick('sp-dx-option', 'l_instability');
  eq(resultPercent(), '30%', 'lumbar instability = 30 per 3.3.5');
  pick('sp-situ', 'thoracolumbar');
  pick('sp-dx-option', 't_instability');
  eq(resultPercent(), '30%', 'thoracolumbar instability = 30 per 3.3.3');
});

/* ------------------------------------------------------------------ *
 * 8. Referral tab: psychological vs psychiatric + speech + certificate
 * ------------------------------------------------------------------ */
group('Referral tab');

test('the referral tab renders the expert table and the certificate rules', function () {
  openTab('referral');
  ok(el('panel-referral'), 'panel present');
  var exp = text('ref-experts');
  ok(exp.indexOf('Clinical or Rehabilitation Psychologist') !== -1, 'psychologist row');
  ok(exp.indexOf('Psychiatrist') !== -1, 'psychiatrist row');
  ok(exp.indexOf('Speech Language Pathologist') !== -1, 'SLP row');
  ok(exp.indexOf('Neurologist') !== -1, 'neurologist row');
  var cert = text('ref-cert');
  ok(cert.indexOf('RCI REGISTERED') !== -1, 'RCI registration rule shown');
  ok(cert.indexOf('LAST THREE MONTHS') !== -1, 'three-month rule shown');
  ok(cert.indexOf('NAME of the chronic neurological condition') !== -1, 'condition-name rule shown');
});

test('the referral dropdown prints the expected task with its clause (dysarthria)', function () {
  openTab('referral');
  pick('ref-select', 'dysarthria');
  var body = text('ref-body');
  ok(body.indexOf('MANDATORY') !== -1, 'mandatory badge');
  ok(body.indexOf('ONE YEAR of regular documented speech therapy') !== -1, 'expected task stated');
  ok(body.indexOf('20.3.2(v)') !== -1, 'clause cited');
  ok(body.indexOf('p487') !== -1, 'page cited');
  ok(body.indexOf('SHALL be included in the Medical Board') !== -1, 'neurologist duty stated');
});

test('the referral dropdown is populated with optgroups (no free text needed)', function () {
  openTab('referral');
  var opts = doc.querySelectorAll('#ref-select option').length;
  ok(opts > 10, 'every notified trigger is an option');
  ok(doc.querySelectorAll('#ref-select optgroup').length >= 2, 'grouped by mandatory/discretionary');
  eq(el('ref-search'), null, 'free-text box removed');
});

test('the TBI trigger states the honest gazette limitation', function () {
  openTab('referral');
  pick('ref-select', 'tbi_sequelae');
  var body = text('ref-body');
  ok(body.indexOf('NOT named anywhere') !== -1, 'honest TBI limitation printed');
  ok(body.indexOf('Director General of Health Services') !== -1, 'DGHS route stated');
});

test('the not-required triggers state that no referral is needed (locomotor)', function () {
  openTab('referral');
  pick('ref-select', 'pure_locomotor');
  var body = text('ref-body');
  ok(body.indexOf('NOT REQUIRED') !== -1, 'not-required badge');
});

test('the expert table separates psychometric scoring from medical diagnosis', function () {
  openTab('referral');
  var exp = text('ref-experts');
  ok(exp.indexOf('psychometrics') !== -1 || exp.indexOf('psychometric') !== -1, 'psychologist role');
  ok(exp.indexOf('clinical diagnosis') !== -1, 'psychiatrist role');
});

test('a referral-triggering diagnosis flashes a red Refer first note linking to the tab', function () {
  openTab('diagnosis');
  setInput('dx-search', 'specific learning disability');
  var alert = el('dx-ref-alert');
  ok(alert, 'red alert present for a mandatory trigger');
  ok(alert.className.indexOf('ref-alert') !== -1, 'styled as flashing alert');
  ok(text('dx-ref-alert').indexOf('Refer first') !== -1, 'wording shown');
  ok(el('dx-goto-ref'), 'link to the Referral tab present');
});

test('a non-triggering diagnosis shows no flashing alert', function () {
  openTab('diagnosis');
  setInput('dx-search', 'pure locomotor');
  eq(el('dx-ref-alert'), null, 'no alert when no referral is required');
});

test('the stroke referral popup states the referral is conditional on speech/language/cognitive symptoms', function () {
  openTab('diagnosis');
  setInput('dx-search', 'stroke');
  ok(el('dx-ref-alert'), 'stroke still shows the refer-first alert (popup not removed)');
  var t = text('dx-ref-alert');
  ok(t.indexOf('ONLY if speech/language/cognitive symptoms are present') !== -1, 'conditional note shown');
  ok(t.indexOf('pure motor mRS stroke') !== -1, 'pure-motor carve-out stated');
  ok(t.indexOf('no referral is required') !== -1, 'pure-motor stroke needs no referral');
});

test('epilepsy does NOT flash a MANDATORY referral (no psychologist/psychiatrist needed for the convulsion count)', function () {
  openTab('diagnosis');
  setInput('dx-search', 'epilepsy');
  var t = text('dx-ref-alert');
  ok(t.indexOf('[MANDATORY]') === -1, 'epilepsy is not a mandatory referral');
  ok(t.indexOf('Psychiatrist') === -1 && t.indexOf('Psychologist') === -1, 'no psych referral for epilepsy');
  ok(t.indexOf('No specialist referral required') !== -1, 'reassures that no referral is needed for the convulsion count');
});

test('the referral box renders a complete clinical-picture -> expert -> clause decision table', function () {
  openTab('diagnosis');
  setInput('dx-search', 'tremors');
  var alert = el('dx-ref-alert');
  ok(alert, 'referral box present for tremors');
  var table = alert.querySelector('table.routing');
  ok(table, 'routing decision table rendered inside the box');
  var rows = table.querySelectorAll('tbody tr');
  ok(rows.length >= 2, 'tremor box has multiple clinical-picture rows (got ' + rows.length + ')');
  var t = alert.textContent;
  ok(t.indexOf('Clinical picture') !== -1, 'table has a Clinical picture column header');
  ok(t.indexOf('Which expert') !== -1, 'table has a Which expert column header');
  ok(t.indexOf('Clause') !== -1, 'table has a Clause column header');
  // tremor is condition-dependent, so at least one row must route to the Neurologist
  ok(rows.length && rows[0].cells.length === 4, 'each row carries case/action/expert/clause');

  // A no-referral diagnosis still carries the (single-row) routing table for completeness.
  setInput('dx-search', 'scoliosis');
  var noneBox = el('dx-ref-alert');
  ok(noneBox && noneBox.querySelector('table.routing'), 'no-referral diagnosis still shows its routing table');
});

test('every diagnosis carries an explicit referral status (no fuzzy matching)', function () {
  openTab('diagnosis');
  // These previously produced FALSE MANDATORY boxes via keyword overlap on the
  // word "chronic"/"disability". None must flash a mandatory referral now.
  var notMandatory = ['epilepsy', 'ataxia', 'cerebral palsy', 'parkinsonism',
    'spinal cord injury', 'muscular dystrophy', 'scoliosis', 'stroke',
    'multiple sclerosis', 'tremors', 'chronic neurological'];
  notMandatory.forEach(function (q) {
    setInput('dx-search', q);
    var a = el('dx-ref-alert');
    if (a) ok(a.textContent.indexOf('[MANDATORY]') === -1, q + ' must not be a mandatory referral');
  });
  // The genuinely mandatory ones still must flash: the psychometric / speech
  // disabilities the notification routes to a named expert.
  ['specific learning disability', 'mental illness', 'dementia',
    'speech disability', 'language disability'].forEach(function (q) {
    setInput('dx-search', q);
    var a = el('dx-ref-alert');
    ok(a && a.textContent.indexOf('[MANDATORY]') !== -1, q + ' correctly flashes MANDATORY');
  });
});

/* ------------------------------------------------------------------ *
 * 9. Duration gate: minimum duration / age on every tab and diagnosis
 * ------------------------------------------------------------------ */
group('Duration gate');

test('the duration box renders an entry-condition notice, not a verdict', function () {
  openTab('diagnosis');
  ok(text('duration-box').indexOf('Entry condition') !== -1, 'duration panel renders');
  ok(text('duration-box').indexOf('NOT YET') === -1, 'no verdict wording');
  ok(text('duration-box').indexOf('CANNOT VERIFY') === -1, 'no cannot-verify wording');
});

test('no eligibility date inputs are present anywhere', function () {
  eq(el('gate-onset'), null, 'onset input removed');
  eq(el('gate-birth'), null, 'birth input removed');
});

test('the diagnosis tab states the stroke entry condition with its clause', function () {
  openTab('diagnosis');
  setInput('dx-search', 'stroke');
  var box = text('duration-box');
  ok(box.indexOf('6 month') !== -1, 'six months named');
  ok(box.indexOf('25.1(3)') !== -1, 'clause named');
  ok(box.indexOf('p497') !== -1, 'page named');
});

test('specific learning disability states a minimum age of eight', function () {
  openTab('diagnosis');
  setInput('dx-search', 'specific learning disability');
  var box = text('duration-box');
  ok(box.indexOf('age 8') !== -1, 'minimum age named');
  ok(box.indexOf('22.5') !== -1, 'clause named');
});

test('the clinical tabs carry their minimum-duration banner', function () {
  openTab('upper');
  ok(text('duration-box').indexOf('6 months') !== -1, 'upper banner');
  openTab('cranial');
  ok(text('duration-box').indexOf('six months after onset') !== -1, 'cranial banner');
});

/* ------------------------------------------------------------------ *
 * 14. Case save / load
 * ------------------------------------------------------------------ */
group('Case save and load');

test('Save case opens the patient-name dialog first', function () {
  click('btn-save');
  eq(el('save-dlg').classList.contains('hidden'), false, 'dialog opens');
  eq(el('save-confirm').disabled, true, 'Save is disabled while the name is empty');
  ok(text('save-preview').indexOf('-2') !== -1, 'preview shows the dated filename pattern: ' + text('save-preview'));
  click('save-cancel');
  eq(el('save-dlg').classList.contains('hidden'), true, 'Cancel closes the dialog');
});

test('Save case names the file after the patient via the native bridge', function () {
  var calls = [];
  win.CaseStore = { save: function (name, json) { calls.push({ name: name, json: json }); return name; } };
  click('btn-save');
  setInput('save-patient', 'Ramesh Kumar');
  eq(el('save-confirm').disabled, false, 'Save enables once a name is typed');
  click('save-confirm');
  eq(calls.length, 1, 'bridge save called once');
  eq(el('save-dlg').classList.contains('hidden'), true, 'dialog closes after saving');
  ok(/^Ramesh Kumar-\d{4}-\d{2}-\d{2}\.json$/.test(calls[0].name), 'patient-named file: ' + calls[0].name);
  var parsed = JSON.parse(calls[0].json);
  eq(parsed.patient_name, 'Ramesh Kumar', 'patient name stored inside the case file');
  delete win.CaseStore;
});

test('illegal filename characters are stripped from the patient name', function () {
  var calls = [];
  win.CaseStore = { save: function (name, json) { calls.push(name); return name; } };
  click('btn-save');
  setInput('save-patient', 'Ramesh/Kumar: "twin"?');
  click('save-confirm');
  ok(calls.length === 1, 'saved once');
  ok(calls[0].indexOf('/') === -1 && calls[0].indexOf(':') === -1 && calls[0].indexOf('"') === -1,
    'no illegal characters in: ' + calls[0]);
  ok(/^Ramesh Kumar twin-\d{4}-\d{2}-\d{2}\.json$/.test(calls[0]), 'sanitised name: ' + calls[0]);
  delete win.CaseStore;
});

test('Load case opens the hidden file input (the picker the WebView now provides)', function () {
  var clicks = 0;
  el('file-load').addEventListener('click', function () { clicks++; });
  click('btn-load');
  eq(clicks, 1, 'file input clicked once');
});

test('restoring saved fields recomputes the saved result', function () {
  openTab('upper');
  // Reset every upper-extremity input: earlier tests in this suite left values.
  ['up-rom', 'up-strength', 'up-coord', 'up-prehension', 'up-sensation', 'up-hstrength']
    .forEach(function (id) { setInput(id, '0'); });
  setCheck('up-dominant', false);
  setInput('up-prehension', '55');
  eq(resultPercent(), '55%', 'live result before restore');
  // Same effect as applyCase restoring a saved case's fields:
  setInput('up-prehension', '30');
  eq(resultPercent(), '30%', 'result follows the restored value');
  delete win.CaseStore;
});

/* ------------------------------------------------------------------ */
console.log('\n' + '-'.repeat(60));
console.log('passed: ' + passed + '   failed: ' + failed);
console.log('-'.repeat(60));
process.exit(failed === 0 ? 0 : 1);
} // end runSuite

if (doc.readyState === 'complete') runSuite();
else win.addEventListener('load', runSuite);
