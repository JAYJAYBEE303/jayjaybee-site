// Saves in the format used before the FC27 recalibration must load with nothing lost.
// fixtures/save-fc26-format.json was written by that version of the app, through its own interface.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../calculator.js');
const { seeds } = require('./players.js');
const old = require('./fixtures/save-fc26-format.json');

const players = {};
(function walk(fs) { fs.forEach(f => { f.players.forEach(p => { players[p.name] = p.state; }); walk(f.subfolders); }); })(old.fc26_saves.folders);
const all = [...Object.values(players), old.fc26_draft.p, ...seeds.map(p => p.state)];
const RENAMED = { aerial: 'aerial_fortress', aerial_plus: 'aerial_fortress_plus' };

test('Aerial becomes Aerial Fortress, at the same level; every other playstyle stays', () => {
  all.forEach(s => assert.deepEqual(E.migrateState(s).activePS, s.activePS.map(k => RENAMED[k] || k)));
  assert.ok(E.migrateState(players.Campbell).activePS.includes('aerial_fortress'));
  assert.ok(E.migrateState(players['Saliba by hand']).activePS.includes('aerial_fortress_plus'));
});
test('every other saved field is untouched, and unknown fields survive', () => {
  all.forEach(s => { const m = E.migrateState(s); Object.keys(s).filter(k => k !== 'activePS').forEach(k => assert.deepEqual(m[k], s[k], k)); });
  assert.equal(E.migrateState({ note: 'mine' }).note, 'mine');
});
test('a fourth Plus is kept, not cut', () => assert.equal(E.plusCount(E.migrateState(players['Chawinga copy']).activePS), 4));
test('an AcceleRATE the game would not give is kept as a manual pick; the rest follow the rules', () => {
  assert.equal(E.migrateState(players['Saliba by hand']).accelManual, true);
  assert.equal(E.accelOf(E.migrateState(players['Saliba by hand'])), 'explosive');
  assert.equal(E.migrateState(players.Campbell).accelManual, false);
});
test('migrating twice changes nothing more, and the original is not modified', () => {
  const before = JSON.stringify(all);
  all.forEach(s => { const once = E.migrateState(s); assert.deepEqual(E.migrateState(once), once); });
  assert.equal(JSON.stringify(all), before);
  // A manual pick that later happens to match the rules stays manual, and a rule-made type stays automatic.
  assert.equal(E.migrateState({ ...players.Campbell, accelManual: true }).accelManual, true);
  assert.equal(E.migrateState({ ...players.Campbell, accelManual: false, accelType: 'explosive' }).accelManual, false);
});
test('damaged states do not throw', () => {
  for (const s of [undefined, null, {}, { activePS: 'x' }, { activePS: [1, null, 'aerial'] }]) assert.doesNotThrow(() => E.computeFeel(E.migrateState(s)));
});
