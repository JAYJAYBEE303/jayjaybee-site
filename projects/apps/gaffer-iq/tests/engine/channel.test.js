/**
 * tests/engine/channel.test.js
 * Unit tests for engine/channel.js. Pure-function tests only (CONVENTIONS §3.3).
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { buildCounterSlugsByTeamId } from '../../js/engine/channel.js';

// Slugs as tools/counter-data/build.js writes them: the FPL club name, letters
// and underscores only (data/counter-matchup/{season}/index.json).
const SLUGS = ['Arsenal', 'Man_City', 'Wolves', 'Nottm_Forest', 'Brighton'];

const teamsById = {
  1:  { id: 1,  name: 'Arsenal',          shortName: 'ARS' },
  13: { id: 13, name: 'Manchester City',  shortName: 'MCI' },   // display-corrected name
  20: { id: 20, name: 'Wolves',           shortName: 'WOL' },
  16: { id: 16, name: "Nott'm Forest",    shortName: 'NFO' },
  5:  { id: 5,  name: 'Brighton',         shortName: 'BHA' },
};

test('buildCounterSlugsByTeamId maps FPL ids to counter-data slugs by club name', () => {
  assert.deepEqual(buildCounterSlugsByTeamId(SLUGS, teamsById),
    { 1: 'Arsenal', 13: 'Man_City', 20: 'Wolves', 16: 'Nottm_Forest', 5: 'Brighton' });
});

test('buildCounterSlugsByTeamId returns {} without slugs', () => {
  assert.deepEqual(buildCounterSlugsByTeamId(null, teamsById), {});
  assert.deepEqual(buildCounterSlugsByTeamId([], teamsById), {});
});

test('buildCounterSlugsByTeamId omits teams it cannot match', () => {
  const out = buildCounterSlugsByTeamId(SLUGS, { 9: { id: 9, name: 'Some New Club', shortName: 'SNC' } });
  assert.deepEqual(out, {});
});

import { buildChannelProfile } from '../../js/engine/channel.js';

// Shaped like a real getTeamData statistics block, with round numbers.
const statistics = {
  situation: {
    OpenPlay:       { shots: 300, goals: 30, xG: 30, against: { shots: 200, goals: 20, xG: 24 } },
    FromCorner:     { shots: 60,  goals: 6,  xG: 6,  against: { shots: 40,  goals: 4,  xG: 4  } },
    SetPiece:       { shots: 30,  goals: 3,  xG: 3,  against: { shots: 20,  goals: 2,  xG: 2  } },
    DirectFreekick: { shots: 10,  goals: 1,  xG: 1,  against: { shots: 10,  goals: 1,  xG: 2  } },
    Penalty:        { shots: 8,   goals: 6,  xG: 6,  against: { shots: 4,   goals: 3,  xG: 3  } },
  },
  shotZone: {
    ownGoals:        { shots: 2,   goals: 2,  xG: 2,  against: { shots: 1,   goals: 1,  xG: 1  } },
    shotOboxTotal:   { shots: 100, goals: 2,  xG: 4,  against: { shots: 80,  goals: 2,  xG: 3  } },
    shotPenaltyArea: { shots: 250, goals: 25, xG: 30, against: { shots: 150, goals: 15, xG: 21 } },
    shotSixYardBox:  { shots: 40,  goals: 12, xG: 6,  against: { shots: 30,  goals: 9,  xG: 6  } },
  },
  attackSpeed: {
    Normal:   { shots: 200, goals: 20, xG: 24, against: { shots: 150, goals: 15, xG: 18 } },
    Standard: { shots: 100, goals: 10, xG: 12, against: { shots: 80,  goals: 8,  xG: 9  } },
    Slow:     { shots: 50,  goals: 5,  xG: 6,  against: { shots: 40,  goals: 4,  xG: 5  } },
    Fast:     { shots: 30,  goals: 4,  xG: 6,  against: { shots: 20,  goals: 3,  xG: 8  } },
  },
};

test('buildChannelProfile computes set-piece share excluding penalties', () => {
  const p = buildChannelProfile(statistics);
  // dead ball xG for = 6+3+1 = 10; open play = 30; total = 40 → 0.25
  assert.ok(Math.abs(p.setPieceThreat.for - 0.25) < 1e-9);
  // against: 4+2+2 = 8; open play 24; total 32 → 0.25
  assert.ok(Math.abs(p.setPieceThreat.against - 0.25) < 1e-9);
});

test('buildChannelProfile computes box share excluding own goals', () => {
  const p = buildChannelProfile(statistics);
  // box xG for = 30+6 = 36; obox = 4; total 40 → 0.90
  assert.ok(Math.abs(p.boxThreat.for - 0.90) < 1e-9);
  // against: 21+6 = 27; obox 3; total 30 → 0.90
  assert.ok(Math.abs(p.boxThreat.against - 0.90) < 1e-9);
});

test('buildChannelProfile computes fast share over all attack speeds', () => {
  const p = buildChannelProfile(statistics);
  // fast 6 of (24+12+6+6) = 48 → 0.125
  assert.ok(Math.abs(p.wideTransition.for - 0.125) < 1e-9);
  // against: 8 of (18+9+5+8) = 40 → 0.20
  assert.ok(Math.abs(p.wideTransition.against - 0.20) < 1e-9);
});

test('buildChannelProfile reports hasChannelAxes true above the shot floor', () => {
  assert.equal(buildChannelProfile(statistics).hasChannelAxes, true);
});

test('buildChannelProfile no longer nulls a thin profile - it scales it', () => {
  // SUPERSEDED 2026-08-21: this used to assert that under 120 shots every axis
  // came back null. That gate is gone; thin data now scores at low maturity so
  // the signal is usable from GW1 instead of ~GW10.
  const thin = JSON.parse(JSON.stringify(statistics));
  thin.situation.OpenPlay.shots = 20;
  thin.situation.FromCorner.shots = 5;
  thin.situation.SetPiece.shots = 2;
  thin.situation.DirectFreekick.shots = 1;
  const p = buildChannelProfile(thin, 3);
  assert.equal(p.hasChannelAxes, true);
  assert.ok(Math.abs(p.setPieceThreat.for - 0.25) < 1e-9);
  // Maturity counts MATCHES (3 of CHANNEL_MATURITY_FULL_MATCHES = 10), not shots.
  assert.ok(Math.abs(p.maturity - 0.3) < 1e-9);
});

test('buildChannelProfile handles a missing statistics block', () => {
  const p = buildChannelProfile(null);
  assert.equal(p.hasChannelAxes, false);
  assert.equal(p.setPieceThreat.against, null);
});

test('buildChannelProfile handles a partial statistics block without throwing', () => {
  const p = buildChannelProfile({ situation: statistics.situation });
  assert.equal(p.hasChannelAxes, false);
});

import { buildChannelProfilesByTeamId } from '../../js/engine/channel.js';

test('buildChannelProfilesByTeamId keys profiles by FPL team id', () => {
  const out = buildChannelProfilesByTeamId({ Arsenal: { statistics } }, { 1: 'Arsenal' });
  assert.equal(out[1].hasChannelAxes, true);
  assert.ok(Math.abs(out[1].setPieceThreat.for - 0.25) < 1e-9);
});

test('buildChannelProfilesByTeamId omits teams with no cached payload', () => {
  const out = buildChannelProfilesByTeamId({ Arsenal: { statistics } }, { 1: 'Arsenal', 2: 'Liverpool' });
  assert.equal(out[2], undefined);
});

test('buildChannelProfilesByTeamId omits teams with no usable axes at all', () => {
  // SUPERSEDED 2026-08-21: thin profiles are no longer omitted (see the
  // maturity ramp). Only a STRUCTURALLY unusable block drops out - here the
  // shotZone and attackSpeed partitions are missing entirely.
  const out = buildChannelProfilesByTeamId(
    { Leeds: { statistics: { situation: statistics.situation } } }, { 3: 'Leeds' });
  assert.equal(out[3], undefined);
});

test('buildChannelProfilesByTeamId returns {} for empty inputs', () => {
  assert.deepEqual(buildChannelProfilesByTeamId(null, null), {});
  assert.deepEqual(buildChannelProfilesByTeamId({}, {}), {});
});

import { calcChannelCounter } from '../../js/engine/channel.js';

const teamA = { id: 1, name: 'A' };
const teamB = { id: 2, name: 'B' };

// A leans on set pieces (0.35 vs league 0.256); B is unusually good at
// defending them (0.18 vs league 0.252). A should win that axis heavily.
const profileA = {
  hasChannelAxes: true, shots: 500,
  setPieceThreat: { for: 0.35, against: 0.25 },
  wideTransition: { for: 0.08, against: 0.09 },
  boxThreat:      { for: 0.91, against: 0.91 },
};
const profileB = {
  hasChannelAxes: true, shots: 500,
  setPieceThreat: { for: 0.22, against: 0.18 },
  wideTransition: { for: 0.09, against: 0.08 },
  boxThreat:      { for: 0.90, against: 0.91 },
};
const ctxAB = { channelProfilesByTeamId: { 1: profileA, 2: profileB } };

test('calcChannelCounter scores an axis off attackShare minus concedeShare', () => {
  const out = calcChannelCounter(teamA, teamB, ctxAB);
  // edge = 0.35 − 0.18 = 0.17; z = 0.17/0.0690 = 2.464; 50 + 2.464*10 = 74.6
  assert.ok(Math.abs(out.pairings.setPieceThreat.value - 74.64) < 0.5);
});

test('calcChannelCounter publishes the working behind each axis score', () => {
  // The Matchup "i" panel shows these, so they must be the very numbers the
  // score was made from: value === 50 + z * sensitivity, z === edge / sd.
  const p = calcChannelCounter(teamA, teamB, ctxAB).pairings.setPieceThreat;
  assert.ok(Math.abs(p.edge - (p.attackShare * p.personnel - p.concedeShare)) < 1e-12);
  assert.equal(p.sd, CHANNEL_AXIS_POOLED_SD.setPieceThreat);
  assert.equal(p.sensitivity, CHANNEL_SENSITIVITY);
  assert.equal(p.z, p.edge / p.sd);
  assert.equal(p.value, 50 + p.z * p.sensitivity);
});

test('calcChannelCounter aggregates axes by CHANNEL_WEIGHTS', () => {
  const out = calcChannelCounter(teamA, teamB, ctxAB);
  assert.ok(out.value > 50 && out.value <= 100);
  assert.equal(out.mode, 'channel');
});

test('calcChannelCounter is asymmetric', () => {
  const ab = calcChannelCounter(teamA, teamB, ctxAB).value;
  const ba = calcChannelCounter(teamB, teamA, ctxAB).value;
  assert.notEqual(Math.round(ab), Math.round(ba));
});

test('calcChannelCounter clamps into 0-100 on an extreme mismatch', () => {
  const extremeA = { ...profileA, setPieceThreat: { for: 0.90, against: 0.25 } };
  const out = calcChannelCounter(teamA, teamB, { channelProfilesByTeamId: { 1: extremeA, 2: profileB } });
  assert.ok(out.pairings.setPieceThreat.value <= 100);
  assert.ok(out.value <= 100);
});

test('calcChannelCounter no longer returns null when a profile is missing', () => {
  // SUPERSEDED 2026-08-21: it returned null so calcCounterMatchup could fall
  // through to the role tier. That tier is retired, so there is nothing to fall
  // through to - it returns a blank shell instead (asserted in detail below).
  for (const ctx of [{ channelProfilesByTeamId: { 1: profileA } }, { channelProfilesByTeamId: {} }, {}]) {
    const out = calcChannelCounter(teamA, teamB, ctx);
    assert.notEqual(out, null);
    assert.equal(out.value, null);
    assert.equal(out.maturity, 0);
  }
});

test('calcChannelCounter reports estimated false when both profiles are real', () => {
  assert.equal(calcChannelCounter(teamA, teamB, ctxAB).estimated, false);
});

import { channelPersonnelFactor } from '../../js/engine/channel.js';

const squad = [
  { id: 1, position: 'FWD', fullName: 'Big Striker',  totals: { minutes: 2700 }, chanceOfPlayingNext: 100 },
  { id: 2, position: 'FWD', fullName: 'Backup',       totals: { minutes: 300  }, chanceOfPlayingNext: 100 },
  { id: 3, position: 'MID', fullName: 'Winger',       totals: { minutes: 2700 }, chanceOfPlayingNext: 100 },
];
const roles = { 1: 'ST', 2: 'ST', 3: 'WM' };
const chainCtx = { understatPlayersByName: {
  'big striker': { time: '2700', xGChain: '24',    xGBuildup: '5',   xA: '2',    npxG: '12' },
  'backup':      { time: '300',  xGChain: '0.666', xGBuildup: '0.2', xA: '0.05', npxG: '0.3' },
  'winger':      { time: '2700', xGChain: '18',    xGBuildup: '6',   xA: '6',    npxG: '6'  },
} };

test('channelPersonnelFactor is 1.0 when the unit is fully available', () => {
  const f = channelPersonnelFactor(squad, roles, 'boxThreat', chainCtx);
  assert.ok(Math.abs(f - 1) < 1e-9);
});

test('channelPersonnelFactor drops when the unit leader is ruled out', () => {
  const injured = squad.map(p => p.id === 1 ? { ...p, chanceOfPlayingNext: 0 } : p);
  const f = channelPersonnelFactor(injured, roles, 'boxThreat', chainCtx);
  assert.ok(f < 1, `expected a penalty, got ${f}`);
  assert.ok(f >= 0.80, 'must not exceed the configured floor');
});

test('channelPersonnelFactor clamps to the configured bounds', () => {
  const injured = squad.map(p => p.id === 1 ? { ...p, chanceOfPlayingNext: 0 } : p);
  assert.ok(channelPersonnelFactor(injured, roles, 'boxThreat', chainCtx) >= 0.80);
  assert.ok(channelPersonnelFactor(squad,   roles, 'boxThreat', chainCtx) <= 1.20);
});

test('channelPersonnelFactor is a neutral 1.0 when no unit player is matched', () => {
  assert.equal(channelPersonnelFactor(squad, roles, 'boxThreat', { understatPlayersByName: {} }), 1);
});

test('channelPersonnelFactor is a neutral 1.0 when the unit is empty', () => {
  assert.equal(channelPersonnelFactor(squad, {}, 'boxThreat', chainCtx), 1);
});

// ─── Maturity ramp (2026-08-21, revised to matches played) ───────────────────
// A ramp, not a gate: a thin profile still scores, it just barely counts toward
// the composite. maturity = matchesPlayed / CHANNEL_MATURITY_FULL_MATCHES (10).

test('buildChannelProfile reports maturity 1 at the full-evidence bar of 10 matches', () => {
  assert.equal(buildChannelProfile(statistics, 10).maturity, 1);
  assert.equal(buildChannelProfile(statistics).maturity, 0);   // matches unknown -> no weight
});

test('buildChannelProfile scores a thin profile instead of nulling it', () => {
  const thin = JSON.parse(JSON.stringify(statistics));
  thin.situation.OpenPlay.shots = 9;
  thin.situation.FromCorner.shots = 2;
  thin.situation.SetPiece.shots = 1;
  thin.situation.DirectFreekick.shots = 0;
  const p = buildChannelProfile(thin, 1);
  // 1 of 10 matches -> maturity 0.1, but the shares are still real numbers.
  assert.equal(p.hasChannelAxes, true);
  assert.ok(Math.abs(p.maturity - 0.1) < 1e-9);
  assert.ok(Math.abs(p.setPieceThreat.for - 0.25) < 1e-9);
});

test('buildChannelProfile clamps maturity to 1, never above', () => {
  const fat = JSON.parse(JSON.stringify(statistics));
  fat.situation.OpenPlay.shots = 5000;
  assert.equal(buildChannelProfile(fat, 38).maturity, 1);
});

test('buildChannelProfile reports maturity 0 for a missing statistics block', () => {
  assert.equal(buildChannelProfile(null).maturity, 0);
  assert.equal(buildChannelProfile(null).hasChannelAxes, false);
});

test('buildChannelProfile has no axes when a share has no denominator', () => {
  // Real block shape, but every xG is zero - no shares can be formed.
  const empty = { situation: { OpenPlay: { shots: 0, xG: 0, against: { xG: 0 } } },
                  shotZone: { shotOboxTotal: { xG: 0, against: { xG: 0 } } },
                  attackSpeed: { Fast: { xG: 0, against: { xG: 0 } } } };
  const p = buildChannelProfile(empty);
  assert.equal(p.hasChannelAxes, false);
  assert.equal(p.maturity, 0);
});

test('buildChannelProfilesByTeamId keeps thin profiles now that they score', () => {
  const thin = JSON.parse(JSON.stringify(statistics));
  thin.situation.OpenPlay.shots = 9;
  thin.situation.FromCorner.shots = 2;
  thin.situation.SetPiece.shots = 1;
  thin.situation.DirectFreekick.shots = 0;
  const out = buildChannelProfilesByTeamId({ Leeds: { statistics: thin, datesData: [{ isResult: true }] } }, { 3: 'Leeds' });
  assert.equal(out[3].hasChannelAxes, true);
  assert.ok(Math.abs(out[3].maturity - 0.1) < 1e-9);
});

// ─── Blank shell instead of null (2026-08-21) ────────────────────────────────
// The role/element fallback is retired, so calcChannelCounter can no longer
// return null to hand off - it returns a channel-SHAPED result with null
// values, which the UI renders as em-dashes until Understat publishes.

test('calcChannelCounter returns a blank channel shell when a profile is missing', () => {
  const out = calcChannelCounter(teamA, teamB, { channelProfilesByTeamId: { 1: profileA } });
  assert.equal(out.mode, 'channel');
  assert.equal(out.value, null);
  assert.equal(out.maturity, 0);
  assert.equal(out.estimated, true);
  assert.deepEqual(Object.keys(out.pairings), ['setPieceThreat', 'wideTransition', 'boxThreat']);
  assert.equal(out.pairings.setPieceThreat.value, null);
});

test('calcChannelCounter shell survives a totally empty context', () => {
  const out = calcChannelCounter(teamA, teamB, {});
  assert.equal(out.mode, 'channel');
  assert.equal(out.maturity, 0);
  assert.equal(out.value, null);
});

test('calcChannelCounter takes the LOWER maturity of the two teams', () => {
  const thinA = { ...profileA, maturity: 0.25 };
  const fatB  = { ...profileB, maturity: 1 };
  const out = calcChannelCounter(teamA, teamB, { channelProfilesByTeamId: { 1: thinA, 2: fatB } });
  assert.equal(out.maturity, 0.25);
});

test('calcChannelCounter is not estimated when axes exist, however thin', () => {
  // MODEL: thin != estimated. `estimated` excludes a metric outright; maturity
  // is what expresses "real but uncertain". Conflating them would defeat the ramp.
  const thinA = { ...profileA, maturity: 0.05 };
  const thinB = { ...profileB, maturity: 0.05 };
  const out = calcChannelCounter(teamA, teamB, { channelProfilesByTeamId: { 1: thinA, 2: thinB } });
  assert.equal(out.estimated, false);
  assert.equal(out.maturity, 0.05);
  assert.ok(out.value > 0);
});


// ─── Calibration from data/counter-matchup/constants.json ───────────────────

import { applyChannelCalibration } from '../../js/engine/channel.js';
import { CHANNEL_AXIS_POOLED_SD, CHANNEL_WEIGHTS, CHANNEL_SENSITIVITY } from '../../js/config.js';

test('applyChannelCalibration replaces the in-code pooled SDs and weights', () => {
  const sd = { ...CHANNEL_AXIS_POOLED_SD };
  const w = { ...CHANNEL_WEIGHTS };
  try {
    applyChannelCalibration({
      pooledSd: { setPieceThreat: 0.05, wideTransition: 0.04, boxThreat: 0.03, extra: 9 },
      weights: { setPieceThreat: 0.5, wideTransition: 0.15, boxThreat: 0.2 },
    });
    assert.deepEqual(CHANNEL_AXIS_POOLED_SD, { setPieceThreat: 0.05, wideTransition: 0.04, boxThreat: 0.03 });
    assert.deepEqual(CHANNEL_WEIGHTS, { setPieceThreat: 0.5, wideTransition: 0.15, boxThreat: 0.2 });
  } finally {
    Object.assign(CHANNEL_AXIS_POOLED_SD, sd);
    Object.assign(CHANNEL_WEIGHTS, w);
  }
});

test('applyChannelCalibration keeps the in-code values for a missing or odd table', () => {
  const sd = { ...CHANNEL_AXIS_POOLED_SD };
  const w = { ...CHANNEL_WEIGHTS };
  applyChannelCalibration(null);
  applyChannelCalibration({ pooledSd: { setPieceThreat: 0, wideTransition: 0.04, boxThreat: 0.03 },
    weights: { setPieceThreat: 0.5, wideTransition: '0.3', boxThreat: 0.2 } });
  applyChannelCalibration({ pooledSd: { setPieceThreat: 0.05 } });
  assert.deepEqual(CHANNEL_AXIS_POOLED_SD, sd);
  assert.deepEqual(CHANNEL_WEIGHTS, w);
});

// ─── Regression: one real club table (FotMob, 2025/26) ───────────────────────
// tests/fixtures/counter-club-2025-Arsenal.json is a copy of
// data/counter-matchup/2025/Arsenal.json as tools/counter-data/build.js wrote it
// on 2026-11-30. Pinned here so a change to the share maths shows up as a diff
// against real data, not only against the round-number block above.

import { readFileSync } from 'node:fs';

test('buildChannelProfilesByTeamId on a real FotMob club table (Arsenal 2025/26)', () => {
  const payload = JSON.parse(readFileSync(new URL('../fixtures/counter-club-2025-Arsenal.json', import.meta.url), 'utf8'));
  const p = buildChannelProfilesByTeamId({ Arsenal: payload }, { 1: 'Arsenal' })[1];
  assert.equal(p.matches, 38);
  assert.equal(p.maturity, 1);
  const near = (a, b) => assert.ok(Math.abs(a - b) < 5e-5, `${a} vs ${b}`);
  // set piece for = (corner 13.8799 + set piece 4.6445 + free kick 0.2972) / (that + open play 43.9417)
  near(p.setPieceThreat.for, 18.8216 / (18.8216 + 43.9417));
  near(p.setPieceThreat.against, 0.1749);
  near(p.boxThreat.for, 0.9149);
  near(p.boxThreat.against, 0.8545);
  near(p.wideTransition.for, 0.1046);
  near(p.wideTransition.against, 0.0911);
});
