'use strict';
/* One-off structural scan: reports per-line bracket depth and the first place
   where the file stops being balanced. Used to locate a JSON syntax error. */
var fs = require('fs');
var file = process.argv[2];
var lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
var depth = 0, inStr = false, esc = false;
var lo = parseInt(process.argv[3] || '1', 10);
var hi = parseInt(process.argv[4] || '99999', 10);
for (var i = 0; i < lines.length; i++) {
  var L = lines[i], d0 = depth;
  for (var j = 0; j < L.length; j++) {
    var ch = L.charAt(j);
    if (inStr) {
      if (esc) { esc = false; }
      else if (ch === '\\') { esc = true; }
      else if (ch === '"') { inStr = false; }
      continue;
    }
    if (ch === '"') { inStr = true; continue; }
    if (ch === '{' || ch === '[') depth++;
    else if (ch === '}' || ch === ']') depth--;
  }
  if (i + 1 >= lo && i + 1 <= hi) {
    console.log('line ' + (i + 1) + ' depth ' + d0 + '->' + depth + '  ' + L.slice(0, 80));
  }
}
console.log('FINAL depth ' + depth + '  inStr=' + inStr);
try { JSON.parse(fs.readFileSync(file, 'utf8')); console.log('JSON OK'); }
catch (e) { console.log('JSON ERROR: ' + e.message); }
