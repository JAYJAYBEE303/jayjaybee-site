// The engine against the separately written rules in reference.js, on 100,000 random builds.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../calculator.js');
const { reference, FX } = require('./reference.js');
const N = 100000;

function rng(a) { return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
test(`engine and reference agree within 1 point on ${N.toLocaleString('en-GB')} random builds`, t => {
  const rnd = rng(27), int = (a, b) => a + Math.floor(rnd() * (b - a + 1)), pick = a => a[int(0, a.length - 1)];
  const chems = [null, ...Object.keys(E.CHEM_BOOSTS)], numbers = ['baseAccel', 'baseSprint', 'baseAgility', 'strength', 'balance', ...E.EXT_STAT_IDS];
  const types = { explosive: 0, controlled: 0, lengthy: 0 }; let off = 0, worst = 0;
  for (let i = 0; i < N; i++) {
    const low = pick([1, 50, 75]);
    const p = { chemStyle: pick(chems), chemPoints: int(0, 3), gender: pick(['men', 'women']), preset: pick(['competitive', 'authentic']), heightCm: int(150, 210), weight: int(40, 120),
      accelManual: rnd() < 0.3, accelType: pick(['explosive', 'controlled', 'lengthy']), buildType: pick(['very_lean', 'lean', 'normal', 'stocky', 'very_stocky']), activePS: [] };
    numbers.forEach(k => { p[k] = int(low, 99); });
    [...Object.keys(FX), 'relentless'].forEach(k => { const x = rnd(); if (x < .15) p.activePS.push(k); else if (x < .27) p.activePS.push(k + '_plus'); });
    types[E.accelTypeFor(p)]++;
    const a = Object.values(E.computeFeel(p).flat), b = reference(p, E.CHEM_BOOSTS);
    a.forEach((v, j) => { const d = Math.abs(v - b[j]); if (d) off++; if (!(d <= 1)) assert.fail(`stat ${j}: engine ${v}, reference ${b[j]}\n${JSON.stringify(p)}`); worst = Math.max(worst, d); });
  }
  t.diagnostic(`${N * 22} values compared: ${off} differ, by at most ${worst}. Types covered: ${JSON.stringify(types)}`);
});
