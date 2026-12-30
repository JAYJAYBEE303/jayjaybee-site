// data.js against the engine: cards must list what the maths does, and nothing else.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const E = require('../calculator.js');
const { seeds } = require('./players.js');

const win = { FC26: E };
new Function('window', fs.readFileSync(path.join(__dirname, '../data.js'), 'utf8'))(win);
const U = win.FC26_UI;
const card = k => U.PS.find(p => p.key === k);

test('there is one card for each playstyle the engine knows', () => {
  assert.deepEqual(U.PS.map(p => p.key).sort(), Object.keys(E.PLAYSTYLES).sort());
  U.PS.forEach(p => assert.ok(fs.existsSync(path.join(__dirname, '../assets', p.icon)) && fs.existsSync(path.join(__dirname, '../assets', p.iconPlus)), p.key));
});
test('a card lists every effect at its own level', () => {
  U.PS.forEach(p => [p.fx, p.fxPlus].forEach((txt, i) => {
    const want = Object.values(E.PLAYSTYLES[p.key].fx).map(v => v[i]).filter(Boolean);
    assert.deepEqual((txt.match(/\+\d+/g) || []).map(Number), want, `${p.name}: ${txt}`);
    if (!want.length) assert.match(txt, /^No effect on /);
  }));
  assert.equal(card('rapid').fxPlus, 'Accel +3 · Agility +4 with the ball');
  assert.equal(card('power_shot').fx, 'Power +8 · Low driven +3');
});
test('Stamina and Relentless say what they do and do not affect', () => {
  assert.equal(card('relentless').fx, 'No effect on the player you control in Ultimate Team');
  for (const t of [card('relentless').note, U.STAMINA_NOTE]) { assert.match(t, /AI teammates/); assert.match(t, /Authentic/); }
  assert.match(card('relentless').note, /short-term stamina recovery/);
  assert.match(card('whipped').note, /aim and power/);
});
test('the known chemistry conflicts are noted', () => {
  const note = k => U.CHEMS.find(c => c.key === k).note;
  assert.match(note('finisher'), /Long shots \+6/); assert.match(note('hunter'), /9/); assert.equal(note('hawk'), '');
});
test('the header stat is shown but kept out of the layer average and the ideal profiles', () => {
  const shoot = U.LAYERS.find(l => l.key === 'shooting');
  assert.deepEqual(shoot.extra.map(s => s.k), ['effShootHdr']);
  assert.equal(shoot.stats.length, 6); assert.equal(U.ALL_STATS.length, 21);
});
test('weight goes down to 40 kg, for players under 50 kg', () => {
  const w = U.ALL_INPUTS.find(x => x.id === 'weight');
  assert.deepEqual([w.min, w.max], [40, 120]);
});
test('names match the game', () => {
  assert.equal(card('aerial_fortress').name, 'Aerial Fortress');
  assert.equal(card('dead_ball').plusName, 'Dead Ball+');
  assert.equal(card('aerial'), undefined);
  assert.doesNotMatch(U.CHEMS.find(c => c.key === 'hunter').fx, /Jumping/);
});
test('every playstyle on a supplied player has a card', () => {
  const known = new Set(U.PS.flatMap(p => [p.key, p.plus]));
  seeds.forEach(p => E.migrateState(p.state).activePS.forEach(k => assert.ok(known.has(k), `${p.name}: ${k}`)));
});
