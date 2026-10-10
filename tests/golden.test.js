/*!
 * Golden regression test.
 *
 * Replays every case in tests/golden.fixtures.json through the engine and
 * asserts the certified_percent is EXACTLY the expected value. These fixtures
 * are the safety net for the one failure that truly matters: a code or rules
 * edit silently changing a number that can end up on a disability certificate.
 *
 * The expected values are gazette-cited and were copied from engine.test.js
 * (which ties each to a printed clause). They are NOT generated from engine
 * output, so the test cannot pass by drifting with the engine.
 *
 * Run:  node tests/golden.test.js
 */
'use strict';

var path = require('path');
var engine = require(path.join(__dirname, '..', 'src', 'engine.js'));
var rules = require(path.join(__dirname, '..', 'src', 'rules', 'SO-1338E-2024.json'));
var fixtures = require(path.join(__dirname, 'golden.fixtures.json'));

var passed = 0;
var failed = 0;

// Functions that accept (input, { tables }) and return { certified_percent }.
// combine / combine90 take positional numeric args and return a bare number.
var BARE = { combine: true, combine90: true };

function runCase(c) {
  var fn = engine[c.fn];
  if (typeof fn !== 'function') {
    throw new Error('engine.' + c.fn + ' is not a function');
  }

  var actual;
  if (BARE[c.fn]) {
    actual = fn.apply(engine, c.args);
  } else {
    var opts = {};
    if (c.tables) {
      if (!rules[c.tables]) throw new Error('rules.' + c.tables + ' is missing');
      opts.tables = rules[c.tables];
    }
    actual = fn.apply(engine, c.args.concat([opts]));
  }

  var value = (actual && typeof actual === 'object')
    ? actual.certified_percent
    : actual;

  if (value !== c.expect) {
    throw new Error('clause ' + c.clause + ': expected ' + c.expect + ', got ' + value +
      '  <-- a certified number has drifted; verify against the gazette before accepting');
  }
  return value;
}

console.log('\nGolden regression fixtures  (' + fixtures.cases.length + ' cases, engine v' +
  (fixtures.engine_version || '?') + ')\n');

fixtures.cases.forEach(function (c) {
  try {
    var v = runCase(c);
    passed++;
    console.log('  PASS  ' + c.id + '  [' + c.clause + ']  = ' + v);
  } catch (err) {
    failed++;
    console.log('  FAIL  ' + c.id);
    console.log('        ' + err.message);
  }
});

console.log('\n' + '-'.repeat(60));
console.log('passed: ' + passed + '   failed: ' + failed);
console.log('-'.repeat(60));
process.exit(failed === 0 ? 0 : 1);
