// The report's "FC26 model" column (section 2.12), run on the frozen FC26 engine (calculator.legacy.js).
// Before the recalibration these same assertions passed on calculator.js itself.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { runLegacy } = require('./capture-golden.js');
const { DEFAULTS } = require('../calculator.js');
const { campbell, winger, striker } = require('./players.js');
const flat = s => Object.values(runLegacy({ ...DEFAULTS, ...s }).flat);
const mean = a => a.reduce((x, y) => x + y) / a.length;

test('Now: Campbell, all 21 stats', () => {
  assert.deepEqual(flat(campbell), [79, 114, 78, 106, 68, 94, 102, 87, 59, 128, 118, 118, 126, 135, 119, 52, 73, 45, 48, 66, 36]);
  assert.equal(mean(flat(campbell).slice(0, 5)), 89);
  assert.equal(mean(flat(campbell).slice(9, 15)), 124);
});
test('Now: lengthy striker, movement', () => {
  assert.deepEqual(flat(striker).slice(0, 5), [79, 115, 64, 77, 42]);
  assert.equal(mean(flat(striker).slice(0, 5)), 75.4);
});
// The report prints TEN 69. His weight term is exactly -7.5, which Math.round takes to -7, so the engine gives 70.
test('Now: explosive winger, movement (TEN 70, not the report\'s 69: -7.5 rounds up)', () => {
  assert.deepEqual(flat(winger).slice(0, 5), [139, 89, 125, 70, 127]);
});
