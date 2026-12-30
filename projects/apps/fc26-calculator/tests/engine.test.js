// Golden-output tests: calculator.js must keep giving exactly what tests/golden.json recorded
// (numbers, verdicts, breakdown rows). Run: `npm test`
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const golden = require('./golden.json');
const E = require('../calculator.js');

test('calculator.js is UI-free', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'calculator.js'), 'utf8');
  assert.doesNotMatch(src, /\bdocument\b|\bwindow\.document\b|innerHTML|getElementById/);
});

test(`computeFeel gives the recorded numbers, verdicts and breakdowns on ${golden.length} builds`, () => {
  // Through JSON, as the recording was, so -0 and 0 are the same.
  golden.forEach((g, i) => assert.deepEqual(JSON.parse(JSON.stringify(E.computeFeel(g.state))), g.result, `case ${i}`));
});

test('cmToFtIn rounds total inches, never 12 inches', () => {
  const cases = { 150: `4'11"`, 178: `5'10"`, 182: `6'0"`, 183: `6'0"`, 210: `6'11"` };
  for (const [cm, txt] of Object.entries(cases)) assert.equal(E.cmToFtIn(+cm), txt, `${cm}cm`);
  for (let cm = 150; cm <= 210; cm++) assert.doesNotMatch(E.cmToFtIn(cm), /'12"/, `${cm}cm`);
});

test('computeFeel fills missing fields from defaults', () => {
  assert.deepEqual(E.computeFeel({}).flat, golden[0].result.flat);
});
