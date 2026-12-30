// The FC27 recalibration, section by section. Numbers in comments are the report's sections.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../calculator.js');
const { seeds, campbell, winger, striker } = require('./players.js');

const KEYS = { ACC: 'effA', SPR: 'effS', AGI: 'effG', TEN: 'effT', SLP: 'effSlip', SHT: 'effPassShort', LNG: 'effPassLong', THR: 'effPassThrough', CRS: 'effPassCross',
  TCK: 'effDefTackle', POS: 'effDefPos', INT: 'effDefInt', AER: 'effDefAer', BLY: 'effDefBully', SLD: 'effDefSlide',
  FIN: 'effShootFin', PWR: 'effShootPwr', FNS: 'effShootFine', VOL: 'effShootVol', LDR: 'effShootLdr', FK: 'effShootFk' };
const run = s => { const f = E.computeFeel(E.migrateState(s)).flat; return Object.fromEntries(Object.entries(KEYS).map(([k, id]) => [k, f[id]])); };
const only = (o, ...ks) => Object.fromEntries(ks.map(k => [k, o[k]]));
const mean = o => +(Object.values(o).reduce((a, b) => a + b) / Object.values(o).length).toFixed(1);
const MOVE = ['ACC', 'SPR', 'AGI', 'TEN', 'SLP'];
// What one change does to a neutral player, leaving out stats it does not move.
const base = { baseAccel: 70, baseSprint: 70, baseAgility: 70 };
const effect = (patch, from = {}) => { const a = run({ ...base, ...from }), b = run({ ...base, ...from, ...patch }); return Object.fromEntries(Object.keys(a).filter(k => b[k] !== a[k]).map(k => [k, b[k] - a[k]])); };

/* ── 2.12 the report's check table ── */
test('New: Campbell, the values that follow the report on every row', () => {
  const v = run(campbell);
  assert.deepEqual(only(v, 'ACC', 'SPR', 'AGI', 'TEN'), { ACC: 80, SPR: 110, AGI: 79, TEN: 108 });
  // Printed as approximate, plus or minus 1.
  for (const [k, about] of Object.entries({ POS: 116, INT: 113, AER: 121, BLY: 134, SLD: 119, FIN: 52, PWR: 73, FNS: 45, VOL: 48, LDR: 66, FK: 36 }))
    assert.ok(Math.abs(v[k] - about) <= 1, `${k} ${v[k]}, report ${about}`);
});
test('New: Campbell SLP is 79 on the report\'s guessed Balance 88 and Dribbling 90, and 78 on his real 87 and 87', () => {
  assert.equal(run({ ...campbell, balance: 88, dribbling: 90 }).SLP, 79);
  assert.equal(run(campbell).SLP, 78);
});
// The report's table repeats his FC26 passing (94, 100, 87, 59) and TCK 127, but its own rules (2.5, 2.6)
// drop Very Stocky's -2 on all passing and the -2 for Aggression over 88, and add +2 for Stand tackle 85+.
test('New: Campbell passing and TCK follow the rules, not the check table that missed them', () => {
  assert.deepEqual(only(run(campbell), 'SHT', 'LNG', 'THR', 'CRS', 'TCK'), { SHT: 96, LNG: 102, THR: 89, CRS: 61, TCK: 131 });
});
test('New: lengthy striker', () => {
  const v = only(run(striker), ...MOVE);
  assert.deepEqual(v, { ACC: 80, SPR: 111, AGI: 66, TEN: 81, SLP: 54 });
  assert.equal(mean(v), 78.4);
});
// Report: TEN 63 (its -7.5 rounded away from zero) and SLP 123 (Technical+ left at +5; its own rule says +4).
test('New: explosive winger', () => {
  const v = only(run(winger), ...MOVE);
  assert.deepEqual(v, { ACC: 129, SPR: 91, AGI: 120, TEN: 64, SLP: 122 });
  assert.equal(mean(v), 105.2);
});
test('New: the winger-to-striker movement gap is 26.8', () => {
  assert.equal(+(mean(only(run(winger), ...MOVE)) - mean(only(run(striker), ...MOVE))).toFixed(1), 26.8);
});

/* ── 2.4 AcceleRATE ── */
test('AcceleRATE is worked out from height and stats after chemistry', () => {
  const type = s => E.accelTypeFor({ ...E.DEFAULTS, ...s });
  const quick = { baseAccel: 80, baseAgility: 80, strength: 70 }, long = { baseAccel: 60, baseAgility: 70, strength: 74 };
  assert.equal(type({ ...quick, heightCm: 182 }), 'explosive');
  assert.equal(type({ ...quick, heightCm: 183 }), 'controlled');
  assert.equal(type({ ...quick, heightCm: 163, gender: 'women' }), 'controlled');
  assert.equal(type({ ...quick, heightCm: 162, gender: 'women' }), 'explosive');
  assert.equal(type({ ...quick, heightCm: 180, baseAccel: 79 }), 'controlled');
  assert.equal(type({ ...quick, heightCm: 180, strength: 71 }), 'controlled');
  assert.equal(type({ ...quick, heightCm: 180, baseAgility: 64, strength: 40 }), 'controlled');
  assert.equal(type({ ...long, heightCm: 184 }), 'controlled');
  assert.equal(type({ ...long, heightCm: 185 }), 'lengthy');
  assert.equal(type({ ...long, heightCm: 171, gender: 'women' }), 'controlled');
  assert.equal(type({ ...long, heightCm: 172, gender: 'women' }), 'lengthy');
  assert.equal(type({ ...long, heightCm: 190, strength: 73 }), 'controlled');
  assert.equal(type({ ...long, heightCm: 190, baseAccel: 39 }), 'controlled');
  // Hunter's +6 is what takes this one over 80.
  assert.equal(type({ ...quick, heightCm: 180, baseAccel: 74, chemStyle: 'hunter' }), 'explosive');
  // Artist's +9 Agility strips Lengthy.
  assert.equal(type({ ...long, heightCm: 190, chemStyle: 'artist' }), 'controlled');
});
test('AcceleRATE: every supplied player keeps the type picked by hand', () => {
  seeds.forEach(p => assert.equal(E.accelTypeFor({ ...E.DEFAULTS, ...p.state }), p.state.accelType, p.name));
});
test('AcceleRATE: a manual pick wins, and the offsets are smaller', () => {
  assert.deepEqual(effect({ accelManual: true, accelType: 'explosive' }), { ACC: 11, SPR: -7, AGI: 4, SLP: 4, LDR: -2 });
  assert.deepEqual(effect({ accelManual: true, accelType: 'lengthy' }), { ACC: -7, SPR: 11, AGI: -4, SLP: -4, LDR: -2 });
});

/* ── 2.4 height, off-balance, preset ── */
test('Height: taller gains TEN, loses AGI every 3 in, and SLP moves 0.6 a cm', () => {
  // SLP before rounding: 59.7 at 183 cm, 50.2 at 198, 69.2 at 168.
  const tall = effect({ heightCm: 198 }), small = effect({ heightCm: 168 }); // 5.9 in either side of 183
  assert.deepEqual(only(tall, 'ACC', 'SPR', 'AGI', 'TEN', 'SLP'), { ACC: -3, SPR: 3, AGI: -2, TEN: 3, SLP: -10 });
  assert.deepEqual(only(small, 'ACC', 'SPR', 'AGI', 'TEN', 'SLP'), { ACC: 3, SPR: -3, AGI: 2, TEN: -3, SLP: 9 });
});
test('Off-balance needs Balance, Agility and Dribbling at 80 and adds up to 6 SLP', () => {
  const slip = s => E.computeFeel({ ...E.DEFAULTS, ...s }).slip.rows.find(r => /Off-balance/.test(r.label));
  assert.equal(slip({ balance: 79, baseAgility: 99, dribbling: 99 }), undefined);
  assert.equal(slip({ balance: 85, baseAgility: 85, dribbling: 85 }), undefined);
  assert.equal(slip({ balance: 93, baseAgility: 93, dribbling: 93 }).v, 4);
  assert.equal(slip({ balance: 99, baseAgility: 99, dribbling: 99 }).v, 6);
});
test('Authentic gameplay: AGI -3, TEN +2', () => {
  assert.deepEqual(only(effect({ preset: 'authentic' }), 'ACC', 'SPR', 'AGI', 'TEN'), { ACC: undefined, SPR: undefined, AGI: -3, TEN: 2 });
});
test('SLP is shown up to 150', () => {
  assert.equal(run({ baseAccel: 99, baseAgility: 99, strength: 40, heightCm: 150, weight: 50, buildType: 'very_lean', balance: 99, dribbling: 99, ballControl: 99,
    activePS: ['technical_plus', 'rapid_plus', 'trickster_plus', 'first_touch_plus', 'press_proven_plus', 'enforcer_plus'] }).SLP, 150);
});

/* ── 2.4 to 2.7 playstyles ── */
test('Playstyles: every value, standard and Plus', () => {
  const { FX } = require('./reference.js');
  const got = Object.fromEntries(Object.entries(E.PLAYSTYLES).filter(([, p]) => Object.keys(p.fx).length).map(([k, p]) => [k, p.fx]));
  assert.deepEqual(got, FX);
  assert.deepEqual(E.PLAYSTYLES.relentless.fx, {});
  // Far from every threshold, a playstyle moves its own stats and nothing else.
  const quiet = { baseAccel: 50, baseSprint: 50, baseAgility: 50, strength: 40, standTackle: 40, slideTackle: 40, heightCm: 183 };
  for (const [k, fx] of Object.entries(FX)) [k, k + '_plus'].forEach((id, i) => {
    const d = effect({ activePS: [id] }, quiet);
    for (const st of Object.keys(KEYS).filter(x => x !== 'SLP')) assert.equal(d[st] || 0, (fx[st] || [0, 0])[i], `${id} ${st}`);
  });
});
test('Playstyles+: three is the most an Ultimate Team item can hold', () => {
  assert.equal(E.MAX_PLUS, 3);
  assert.equal(E.plusCount(['rapid_plus', 'block', 'jockey_plus']), 2);
});

/* ── 2.5 passing ── */
test('Passing: rows the report removes no longer do anything', () => {
  const pass = d => only(d, 'SHT', 'LNG', 'THR', 'CRS'), none = { SHT: undefined, LNG: undefined, THR: undefined, CRS: undefined };
  assert.deepEqual(pass(effect({ weight: 60 })), none);
  for (const buildType of ['very_lean', 'lean', 'very_stocky']) assert.deepEqual(pass(effect({ buildType })), none, buildType);
  const strong = { heightCm: 183, weight: 110, strength: 99, balance: 99 }; // TEN well over 120
  assert.deepEqual(pass(effect({ activePS: ['enforcer_plus'] }, strong)), none);
});
test('Passing: a short player loses half a point per inch on LNG and CRS', () => {
  assert.deepEqual(only(effect({ heightCm: 157 }), 'LNG', 'CRS'), { LNG: -4, CRS: -4 }); // 8.2 in under 5'10"
});
test('AGI over 100 is worth half what it was', () => {
  const quick = { baseAgility: 99, strength: 70, weight: 80, dribbling: 75, ballControl: 75, activePS: ['technical'], accelManual: true, accelType: 'controlled' }; // AGI 104
  assert.deepEqual(only(effect({ activePS: ['technical', 'trickster_plus', 'rapid_plus'], weight: 71 }, quick), 'AGI', 'SHT', 'VOL'), { AGI: 10, SHT: 1, VOL: 1 });
});

/* ── 2.6 defending ── */
test('Defending: stand-tackle tiers, weak interceptions, no Aggression band', () => {
  const tck = v => run({ ...base, standTackle: v }).TCK;
  assert.equal(tck(71) - tck(70), 4); assert.equal(tck(85) - tck(84), 3);
  const int = v => run({ ...base, interceptions: v }).INT;
  assert.equal(int(70), 70); assert.equal(int(60), 58); assert.equal(int(50), 46);
  for (const aggression of [82, 85, 88, 89, 99]) assert.equal(effect({ aggression }).TCK, undefined, `Aggression ${aggression}`);
});
test('Defending: Jumping gives AER 2.5 per 5, height gives BLY 1 per 3 cm', () => {
  assert.equal(effect({ jumping: 95 }, { jumping: 75 }).AER, 20); // half of 20 in the base, plus 10
  assert.equal(effect({ heightCm: 194 }, { heightCm: 185, accelManual: true, accelType: 'controlled' }).BLY, 3);
});

/* ── 2.7 shooting ── */
test('Shooting: LDR weights 60/30/10, Curve gives FNS 4 per 5 over 80', () => {
  assert.equal(effect({ shotPower: 80 }, { shotPower: 60 }).LDR, 12);
  assert.equal(effect({ finishing: 80 }, { finishing: 60 }).LDR, 6);
  assert.equal(effect({ balance: 70 }, { balance: 50 }).LDR, 2);
  assert.equal(effect({ curve: 90 }, { curve: 80 }).FNS, 13); // half of 10 in the base, plus 8
});

/* ── 2.2 and 2.8 chemistry ── */
test('Chemistry points scale 9/6/3 to 6/4/2, 3/2/1 and nothing', () => {
  const at = n => ['volleys', 'accel', 'finishing'].map(k => E.chemBoost({ chemStyle: 'hunter', chemPoints: n }, k));
  assert.deepEqual([3, 2, 1, 0].map(at), [[9, 6, 3], [6, 4, 2], [3, 2, 1], [0, 0, 0]]);
  assert.equal(run({ ...base, chemStyle: 'hunter', chemPoints: 1 }).VOL - run(base).VOL, 3);
});
test('Hunter no longer boosts Jumping', () => assert.equal(E.CHEM_BOOSTS.hunter.jumping, undefined));

/* ── 2.9 wording ── */
test('Wording matches the maths', () => {
  const r = E.computeFeel({ ...E.DEFAULTS, strength: 90, heightCm: 170, baseAccel: 60, baseAgility: 60 });
  assert.ok(r.rows.movement.some(x => x.label === 'Strength (90, over 70)'));
  assert.ok(r.rows.shooting.some(x => /under 180 cm/.test(x.label)));
  const v = E.computeFeel({ ...E.DEFAULTS, accelManual: true, accelType: 'lengthy', activePS: ['rapid_plus'] }).verdicts.movement;
  assert.match(v, /Rapid\+ helps acceleration and agility with the ball; it does not raise top speed\./);
  assert.doesNotMatch(v, /top end amplified/);
  assert.ok(E.computeFeel({ ...E.DEFAULTS, activePS: ['aerial_fortress'] }).rows.defending.some(x => x.label === 'Aerial Fortress'));
});

/* ── Breakdown rows add up ── */
test('Breakdown rows add up to the result', () => {
  const LAYER = { passing: ['effPassShort', 'effPassLong', 'effPassThrough', 'effPassCross'], defending: ['effDefTackle', 'effDefPos', 'effDefInt', 'effDefAer', 'effDefBully', 'effDefSlide'], shooting: ['effShootFin', 'effShootPwr', 'effShootFine', 'effShootVol', 'effShootLdr', 'effShootFk'] };
  const CHIP = { passing: ['SP', 'LP', 'TB', 'CR'], defending: ['TK', 'POS', 'INT', 'AER', 'BULLY', 'SLIDE'], shooting: ['FIN', 'PWR', 'FNSE', 'VOL', 'LDR', 'FK'] };
  seeds.forEach(p => {
    const r = E.computeFeel(E.migrateState(p.state)), sum = (rows, k) => rows.reduce((a, x) => a + x.chips.filter(c => c.k === k).reduce((b, c) => b + c.v, 0), 0);
    ['ACC', 'SPR', 'AGI', 'TEN'].forEach((k, i) => { const id = ['effA', 'effS', 'effG', 'effT'][i]; if (r.flat[id] < 120) assert.equal(r.base[id] + sum(r.rows.movement, k), r.flat[id], `${p.name} ${k}`); });
    for (const l in LAYER) LAYER[l].forEach((id, i) => assert.ok(Math.abs(sum(r.rows[l], CHIP[l][i]) - r.flat[id]) <= 1.5, `${p.name} ${id}`));
    assert.ok(Math.abs(r.slip.rows.reduce((a, x) => a + x.v, 0) - r.slip.total) <= 0.5, `${p.name} slip`);
  });
});
