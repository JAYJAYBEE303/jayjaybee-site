// The three players the recalibration report works through.
// Campbell is the supplied save; the other two are the report's hypotheticals.
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

function seedPlayers() {
  const ctx = vm.createContext({ window: {} });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'Squad_saves.js'), 'utf8'), ctx);
  const out = [];
  const walk = f => { (f.players || []).forEach(p => out.push(p)); (f.subfolders || []).forEach(walk); };
  ctx.window.SQUAD_SAVES.folders.forEach(walk);
  return JSON.parse(JSON.stringify(out));
}
const seeds = seedPlayers();

const winger = {
  chemStyle: 'hunter', heightCm: 170, weight: 65, buildType: 'lean', accelType: 'explosive',
  baseAccel: 95, baseSprint: 92, baseAgility: 94, strength: 60, balance: 92, dribbling: 92, ballControl: 92,
  activePS: ['quickstep_plus', 'rapid_plus', 'technical_plus'],
};
const striker = {
  chemStyle: 'hunter', heightCm: 191, weight: 86, buildType: 'normal', accelType: 'lengthy',
  baseAccel: 85, baseSprint: 92, baseAgility: 75, strength: 88, balance: 65, dribbling: 82, ballControl: 82,
  activePS: ['quickstep'],
};

module.exports = { seeds, campbell: seeds.find(p => p.name === 'Campbell').state, winger, striker };
