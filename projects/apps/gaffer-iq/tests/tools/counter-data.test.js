/**
 * tests/tools/counter-data.test.js
 * The FotMob -> counter-matchup pipeline (tools/counter-data): shot mapping,
 * per-club aggregation, sentinels, club resolution, and the fetch module's
 * parsing and stop rules.
 *
 * Every shot and response below is SYNTHETIC: the sandbox that wrote this could
 * not reach fotmob.com, so no real payload could be captured. Field names follow
 * the implementation brief; tools/counter-data/coverage-*.md records what the
 * first live run finds.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  mapShot, aggregate, baselines, sentinelFailures, resolveClubs, clubSlug, KNOWN_SITUATIONS,
} from '../../tools/counter-data/lib.js';
import { leagueMatches, matchShots, get, findKey } from '../../tools/counter-data/fotmob.js';
import { buildChannelProfilesByTeamId } from '../../js/engine/channel.js';
import { readFileSync } from 'node:fs';

const inside = { isFromInsideBox: true, x: 95, y: 34 };
const outside = { isFromInsideBox: false, x: 80, y: 30 };

test('mapShot maps every known FotMob situation', () => {
  const expected = {
    RegularPlay:     ['OpenPlay', 'Normal'],
    IndividualPlay:  ['OpenPlay', 'Normal'],
    FastBreak:       ['OpenPlay', 'Fast'],
    FromCorner:      ['FromCorner', 'Normal'],
    SetPiece:        ['SetPiece', 'Normal'],
    FreeKick:        ['DirectFreekick', 'Normal'],
    Penalty:         ['Penalty', 'Standard'],
    ThrowInSetPiece: ['SetPiece', 'Normal'],
  };
  assert.deepEqual(KNOWN_SITUATIONS.sort(), Object.keys(expected).sort());
  for (const [situation, [bucket, speed]] of Object.entries(expected)) {
    const b = mapShot({ xg: 0.1, situation, ...inside });
    assert.equal(b.situation, bucket, situation);
    assert.equal(b.speed, speed, situation);
  }
});

test('mapShot: throw-ins follow decision D-1', () => {
  assert.equal(mapShot({ xg: 0.1, situation: 'ThrowInSetPiece', ...inside }, 'OpenPlay').situation, 'OpenPlay');
  assert.equal(mapShot({ xg: 0.1, situation: 'ThrowInSetPiece', ...inside }, 'SetPiece').situation, 'SetPiece');
});

test('mapShot excludes own goals and throws on anything unrecognised', () => {
  assert.equal(mapShot({ xg: 0.5, situation: 'RegularPlay', isOwnGoal: true, ...inside }), null);
  assert.throws(() => mapShot({ xg: 0.1, situation: 'MadeUpPlay', ...inside }), /unknown FotMob situation/);
  assert.throws(() => mapShot({ xg: 0.1, situation: null, ...inside }), /unknown FotMob situation/);
  assert.throws(() => mapShot({ xg: 0.1, situation: 'toString', ...inside }), /unknown FotMob situation/);
  assert.throws(() => mapShot({ xg: null, situation: 'RegularPlay', ...inside }), /numeric xG/);
  assert.throws(() => mapShot({ xg: 0.1, situation: 'RegularPlay', x: 95, y: 34 }), /isFromInsideBox/);
});

test('mapShot zones: six-yard box from coordinates, penalties in the area', () => {
  const zone = (s) => mapShot({ xg: 0.1, situation: 'RegularPlay', ...s }).zone;
  assert.equal(zone({ isFromInsideBox: true, x: 101, y: 35 }), 'shotSixYardBox');
  assert.equal(zone({ isFromInsideBox: true, x: 95, y: 34 }), 'shotPenaltyArea');
  assert.equal(zone({ isFromInsideBox: true, x: null, y: null }), 'shotPenaltyArea');
  assert.equal(zone({ isFromInsideBox: false, x: 101, y: 35 }), 'shotOboxTotal');
  assert.equal(mapShot({ xg: 0.79, situation: 'Penalty', isFromInsideBox: true, x: 101, y: 34 }).zone, 'shotPenaltyArea');
});

// One SYNTHETIC match, totals worked out by hand below.
const MATCH = {
  id: 'm1', homeId: 1, awayId: 2,
  shots: [
    { teamId: 1, xg: 0.10, situation: 'RegularPlay', isFromInsideBox: true, x: 95, y: 34 },
    { teamId: 1, xg: 0.30, situation: 'FastBreak', isFromInsideBox: true, x: 101, y: 35 },
    { teamId: 1, xg: 0.05, situation: 'FromCorner', isFromInsideBox: false, x: 80, y: 30 },
    { teamId: 1, xg: 0.79, situation: 'Penalty', isFromInsideBox: true, x: 94, y: 34 },
    { teamId: 2, xg: 0.20, situation: 'SetPiece', isFromInsideBox: true, x: 92, y: 40 },
    { teamId: 2, xg: 0.06, situation: 'FreeKick', isFromInsideBox: false, x: 80, y: 30 },
    { teamId: 2, xg: 0.04, situation: 'ThrowInSetPiece', isFromInsideBox: true, x: 90, y: 30 },
    { teamId: 1, xg: 0.90, situation: 'RegularPlay', isOwnGoal: true, isFromInsideBox: true, x: 100, y: 34 },
  ],
};
const IDS = { 1: 10, 2: 20 };

test('aggregate: hand-checked bucket totals for one match', () => {
  const out = aggregate([MATCH], IDS);
  const home = out[10].statistics;
  assert.deepEqual(home.situation.OpenPlay, { shots: 2, xG: 0.4, against: { xG: 0 } });
  assert.deepEqual(home.situation.FromCorner, { shots: 1, xG: 0.05, against: { xG: 0 } });
  assert.deepEqual(home.situation.Penalty, { shots: 1, xG: 0.79, against: { xG: 0 } });
  assert.deepEqual(home.situation.SetPiece, { shots: 0, xG: 0, against: { xG: 0.24 } });
  assert.deepEqual(home.situation.DirectFreekick, { shots: 0, xG: 0, against: { xG: 0.06 } });
  assert.deepEqual(home.shotZone.shotSixYardBox, { shots: 1, xG: 0.3, against: { xG: 0 } });
  assert.deepEqual(home.shotZone.shotPenaltyArea, { shots: 2, xG: 0.89, against: { xG: 0.24 } });
  assert.deepEqual(home.shotZone.shotOboxTotal, { shots: 1, xG: 0.05, against: { xG: 0.06 } });
  assert.deepEqual(home.attackSpeed.Fast, { shots: 1, xG: 0.3, against: { xG: 0 } });
  assert.deepEqual(home.attackSpeed.Normal, { shots: 2, xG: 0.15, against: { xG: 0.3 } });
  assert.deepEqual(home.attackSpeed.Standard, { shots: 1, xG: 0.79, against: { xG: 0 } });
  assert.deepEqual(home.attackSpeed.Slow, { shots: 0, xG: 0, against: { xG: 0 } });
  assert.deepEqual(out[10].datesData, [{ isResult: true }]);
  assert.deepEqual(out[20].datesData, [{ isResult: true }]);
});

test('aggregate: every "for" is the opponent\'s "against", bucket by bucket', () => {
  const out = aggregate([MATCH, { ...MATCH, id: 'm2', homeId: 2, awayId: 1 }], IDS);
  for (const table of ['situation', 'shotZone', 'attackSpeed']) {
    for (const key of Object.keys(out[10].statistics[table])) {
      const total = (side) => Object.values(out).reduce((t, p) => t
        + (side === 'for' ? p.statistics[table][key].xG : p.statistics[table][key].against.xG), 0);
      assert.ok(Math.abs(total('for') - total('against')) < 1e-9, `${table}.${key}`);
    }
  }
  assert.equal(out[10].datesData.length, 2);
});

test('aggregate: a shot by a team not in the match throws', () => {
  const bad = { ...MATCH, shots: [{ ...MATCH.shots[0], teamId: 3 }] };
  assert.throws(() => aggregate([bad], IDS), /not in this match/);
});

test('aggregate output is the shape engine/channel.js reads', () => {
  const out = aggregate([MATCH], IDS);
  const profiles = buildChannelProfilesByTeamId({ A: out[10], B: out[20] }, { 10: 'A', 20: 'B' });
  assert.equal(profiles[10].hasChannelAxes, true);
  assert.equal(profiles[10].matches, 1);
  // home set-piece for: corner 0.05 / (0.05 + open play 0.40); penalty excluded.
  assert.ok(Math.abs(profiles[10].setPieceThreat.for - 0.05 / 0.45) < 1e-9);
});

test('baselines: pooled SD = sqrt(pstdev_for^2 + pstdev_against^2)', () => {
  const out = aggregate([MATCH], IDS);
  const b = baselines(out);
  const profiles = buildChannelProfilesByTeamId({ A: out[10], B: out[20] }, { 10: 'A', 20: 'B' });
  const f = [profiles[10].wideTransition.for, profiles[20].wideTransition.for];
  // Two clubs: population SD is half the gap.
  assert.ok(Math.abs(b.fast.sdFor - Math.abs(f[0] - f[1]) / 2) < 1e-12);
  assert.ok(Math.abs(b.fast.pooledSd - Math.hypot(b.fast.sdFor, b.fast.sdAgainst)) < 1e-12);
  // Two clubs facing each other: the league for and against means coincide.
  assert.ok(Math.abs(b.setPiece.meanFor - b.setPiece.meanAgainst) < 1e-12);
});

test('sentinelFailures: bands, for/against gap, incomplete profiles', () => {
  const ok = {
    setPiece: { meanFor: 0.25, meanAgainst: 0.252 },
    box: { meanFor: 0.91, meanAgainst: 0.911 },
    fast: { meanFor: 0.08, meanAgainst: 0.085 },
  };
  assert.deepEqual(sentinelFailures(ok), []);
  assert.match(sentinelFailures({ ...ok, fast: { meanFor: 0.25, meanAgainst: 0.25 } })[0], /^fast league mean/);
  assert.match(sentinelFailures({ ...ok, box: { meanFor: 0.80, meanAgainst: 0.80 } })[0], /^box league mean/);
  assert.match(sentinelFailures({ ...ok, setPiece: { meanFor: 0.25, meanAgainst: 0.27 } })[0], /gap/);
  assert.match(sentinelFailures(null)[0], /incomplete/);
  assert.equal(baselines({ x: aggregate([], { 9: 9 })[9] }), null);
});

// The 2026/27 FPL club list (vaastav teams.csv, fetched 2026-11-30).
const FPL = ['Arsenal', 'Aston Villa', 'Bournemouth', 'Brentford', 'Brighton', 'Chelsea', 'Coventry City',
  'Crystal Palace', 'Everton', 'Fulham', 'Hull City', 'Ipswich Town', 'Leeds', 'Liverpool', 'Man City',
  'Man Utd', 'Newcastle', "Nott'm Forest", 'Spurs', 'Sunderland'].map((name, i) => ({ id: String(i + 1), name }));

test('resolveClubs maps full names, then short names, to FPL clubs', () => {
  const fotmob = FPL.map((t, i) => ({ id: 100 + i, name: t.name }));
  fotmob[14] = { id: 114, name: 'Manchester City' };
  fotmob[17] = { id: 117, name: 'Nottingham Forest' };
  fotmob[18] = { id: 118, name: 'Tottenham Hotspur' };
  fotmob[4] = { id: 104, name: 'Brighton & Hove Albion' };
  fotmob[2] = { id: 102, name: 'AFC Bournemouth', shortName: 'Bournemouth' };
  const { fplIdByTeamId, clubs } = resolveClubs(fotmob, FPL);
  assert.equal(clubs.length, 20);
  assert.equal(fplIdByTeamId[114], 15);
  assert.equal(fplIdByTeamId[102], 3);
  assert.equal(clubs.find(c => c.fplId === 18).slug, 'Nottm_Forest');
  for (const c of clubs) assert.match(c.slug, /^[A-Za-z_]+$/);
});

test('resolveClubs fails the build on an unknown club or a count other than 20', () => {
  const fotmob = FPL.map((t, i) => ({ id: 100 + i, name: t.name }));
  assert.throws(() => resolveClubs([...fotmob.slice(1), { id: 1, name: 'Real Madrid' }], FPL), /unresolved.*Real Madrid/);
  assert.throws(() => resolveClubs(fotmob.slice(1), FPL), /expected 20/);
});

test('clubSlug keeps letters and underscores only', () => {
  assert.equal(clubSlug("Nott'm Forest"), 'Nottm_Forest');
  assert.equal(clubSlug('Man Utd'), 'Man_Utd');
});

// ─── fotmob.js, against a fake fetch ────────────────────────────────────────

function fakeFetch(routes) {
  const calls = [];
  const impl = async (url) => {
    calls.push(url);
    const hit = Object.entries(routes).find(([k]) => url.includes(k));
    const r = typeof hit?.[1] === 'function' ? hit[1]() : (hit?.[1] ?? { status: 404, body: 'not found' });
    return { status: r.status, text: async () => r.body };
  };
  return { impl, calls };
}
const opts = (f) => ({ fetchImpl: f.impl, gapMs: 0 });
const SHOT = { teamId: 1, expectedGoals: 0.12, situation: 'RegularPlay', x: 95, y: 34, isFromInsideBox: true, extra: 'dropped' };

test('matchShots reads the API shot map and keeps only the fields the build uses', async () => {
  const f = fakeFetch({ matchDetails: { status: 200, body: JSON.stringify({ content: { shotmap: { shots: [SHOT] } } }) } });
  const r = await matchShots('42', opts(f));
  assert.equal(r.via, 'api');
  assert.deepEqual(r.shots, [{ teamId: 1, xg: 0.12, situation: 'RegularPlay', x: 95, y: 34, isFromInsideBox: true, isOwnGoal: false }]);
});

test('matchShots skips per-player shotmap arrays and reads the match-level one (real matchDetails layout)', async () => {
  const body = { content: {
    matchFacts: { playerOfTheMatch: { shotmap: [{ ...SHOT, expectedGoals: 9 }] } },
    playerStats: { 1: { shotmap: [] } },
    shotmap: { shots: [SHOT], Periods: {} },
  } };
  const f = fakeFetch({ matchDetails: { status: 200, body: JSON.stringify(body) } });
  const r = await matchShots('42', opts(f));
  assert.equal(r.via, 'api');
  assert.deepEqual(r.shots.map(s => s.xg), [0.12]);
});

test('REAL fixture (tests/fixtures/fotmob-match.json): bucket totals checked by hand', async () => {
  const body = readFileSync(new URL('../fixtures/fotmob-match.json', import.meta.url), 'utf8');
  const { shots, via } = await matchShots('4813374', opts(fakeFetch({ matchDetails: { status: 200, body } })));
  assert.equal(via, 'api');
  assert.equal(shots.length, 8);
  // Liverpool 8650 (home) -> 1, AFC Bournemouth 8678 -> 2. Expected values are
  // sums of the shots' xG at 4 dp, worked out from the fixture by hand.
  const out = aggregate([{ id: '4813374', homeId: 8650, awayId: 8678, shots }], { 8650: 1, 8678: 2 });
  const near = (actual, expected, what) => assert.ok(Math.abs(actual - expected) < 3e-4, `${what}: ${actual} vs ${expected}`);
  const L = out[1].statistics;
  const B = out[2].statistics;
  near(L.situation.OpenPlay.xG, 0.0209 + 0.3391 + 0.1273, 'LIV open play');      // 2 regular + fast break
  near(L.situation.SetPiece.xG, 0.0200 + 0.0492, 'LIV set piece');               // throw-in (D-1) + set piece
  near(L.attackSpeed.Fast.xG, 0.1273, 'LIV fast');
  near(L.attackSpeed.Normal.xG, 0.0209 + 0.3391 + 0.0200 + 0.0492, 'LIV normal');
  near(L.shotZone.shotSixYardBox.xG, 0.3391, 'LIV six-yard');                     // x 99.50, y 32.70
  near(L.shotZone.shotPenaltyArea.xG, 0.1273 + 0.0200 + 0.0492, 'LIV area');
  near(L.shotZone.shotOboxTotal.xG, 0.0209, 'LIV outside box');
  near(B.situation.FromCorner.xG, 0.1058, 'BOU corner');
  near(B.situation.DirectFreekick.xG, 0.0367, 'BOU free kick');
  near(B.situation.OpenPlay.xG, 0.2079, 'BOU open play');
  near(B.attackSpeed.Fast.xG, 0.2079, 'BOU fast');
  near(B.shotZone.shotSixYardBox.xG, 0.1058, 'BOU six-yard');                     // x 100.16, y 27.61
  near(B.shotZone.shotOboxTotal.xG, 0.0367 + 0.2079, 'BOU outside box');
  near(B.situation.OpenPlay.against.xG, 0.0209 + 0.3391 + 0.1273, 'BOU conceded open play');
  assert.equal(L.situation.Penalty.xG, 0);
});

test('matchShots falls back to the page __NEXT_DATA__ when the API is refused', async () => {
  const next = JSON.stringify({ props: { pageProps: { content: { shotmap: { shots: [SHOT] } } } } });
  const f = fakeFetch({
    matchDetails: { status: 403, body: '<html>denied</html>' },
    '/match/42': { status: 200, body: `<html><script id="__NEXT_DATA__" type="application/json">${next}</script></html>` },
  });
  const r = await matchShots('42', opts(f));
  assert.equal(r.via, 'next_data');
  assert.equal(r.shots[0].xg, 0.12);
});

test('matchShots stops when both paths answer 403', async () => {
  const f = fakeFetch({ fotmob: { status: 403, body: 'Forbidden' } });
  await assert.rejects(matchShots('42', opts(f)), /blocked/);
});

test('get retries 429 three times, then returns the status', async () => {
  const f = fakeFetch({ fotmob: { status: 429, body: '' } });
  const r = await get('https://www.fotmob.com/x', opts(f));
  assert.equal(r.status, 429);
  assert.equal(f.calls.length, 4);
});

test('leagueMatches finds allMatches by key and flags finished, uncancelled matches', async () => {
  const all = [
    { id: 1, home: { id: 9, name: 'Arsenal' }, away: { id: 8, name: 'Chelsea' }, status: { finished: true, utcTime: 't' } },
    { id: 2, home: { id: 8, name: 'Chelsea' }, away: { id: 9, name: 'Arsenal' }, status: { finished: false } },
    { id: 3, home: { id: 8, name: 'Chelsea' }, away: { id: 9, name: 'Arsenal' }, status: { finished: true, cancelled: true } },
  ];
  const pad = Array.from({ length: 377 }, (_, i) => ({ id: 100 + i, home: { id: 9 }, away: { id: 8 }, status: {} }));
  const f = fakeFetch({ leagues: { status: 200, body: JSON.stringify({ fixtures: { allMatches: [...all, ...pad] } }) } });
  const ms = await leagueMatches('2025', opts(f));
  assert.match(f.calls[0], /id=47&season=2025%2F2026$/);
  assert.deepEqual(ms.slice(0, 3).map(m => [m.id, m.finished]), [['1', true], ['2', false], ['3', false]]);
  assert.equal(ms[0].homeId, 9);
  await assert.rejects(leagueMatches('2025', opts(fakeFetch({ leagues: { status: 403, body: '<html>' } }))), /no allMatches/);
});

test('leagueMatches rejects a list that is not a full 380-match season', async () => {
  const all = [{ id: 1, home: { id: 9 }, away: { id: 8 }, status: { finished: true } }];
  const f = fakeFetch({ leagues: { status: 200, body: JSON.stringify({ fixtures: { allMatches: all } }) } });
  await assert.rejects(leagueMatches('2025', opts(f)), /380/);
});

test('matchShots stops after 3 matches in a row refused (403/429) without a shot map', async () => {
  const ok = fakeFetch({ matchDetails: { status: 200, body: JSON.stringify({ shotmap: { shots: [SHOT] } }) } });
  await matchShots('1', opts(ok)); // a success resets the run
  const f = fakeFetch({ matchDetails: { status: 429, body: '' }, '/match/': { status: 200, body: '<html></html>' } });
  assert.equal((await matchShots('2', opts(f))).shots, null);
  assert.equal((await matchShots('3', opts(f))).shots, null);
  await assert.rejects(matchShots('4', opts(f)), /refus/);
});

test('findKey searches depth-first and ignores non-objects', () => {
  assert.equal(findKey({ a: [{ b: { shotmap: 1 } }] }, 'shotmap'), 1);
  assert.equal(findKey(null, 'x'), undefined);
});
