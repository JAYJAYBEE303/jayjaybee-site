/**
 * tests/showcase/model.test.js
 * js/showcase/model.js on the page's own fallback snapshot: the objects the page draws agree with the
 * engine, and the most-owned squad is one FPL would accept.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

import { MAX_PER_CLUB, SQUAD_LIMITS, WEIGHTS } from '../../js/config.js';
import { buildScoreContext, scoreFixture } from '../../js/engine/composite.js';
import { buildFplLeaguePayload } from '../../js/engine/fpl-league.js';
import { normaliseSeason } from '../../js/engine/normalise.js';
import {
  REGULAR_MINUTES, SHOWCASE_MODES, SQUAD_BUDGET_TENTHS, buildPick, buildPlan, buildRatings, buildRuns,
  buildTags, mostOwnedSquad, openingRating, planningGwOf, regularStarters,
} from '../../js/showcase/model.js';

const read = async path => JSON.parse(await readFile(new URL(`../../data/${path}`, import.meta.url)));

const snapshot = await read('showcase/snapshot.json');
const now = Date.parse(snapshot.capturedAt);
const season = normaliseSeason(snapshot.bootstrap, snapshot.fixtures);
const ctx = buildScoreContext(season, {
  leagueXg: buildFplLeaguePayload(season),
  leagueXgPrev: await read('understat-compat/league-EPL-2025.json'),
  leagueXgHistory: [], teamXgBySlug: {},
});
const tags = buildTags(season, ctx);

test('every unplayed fixture in the horizon gives one tag a side, scored by the engine', () => {
  const fixtures = season.fixtures
    .filter(f => f.gw >= ctx.currentGw && f.gw < ctx.currentGw + 5 && !f.played);
  assert.equal(tags.length, fixtures.length * 2);
  for (const tag of tags) {
    const engine = scoreFixture(season.teamsById[tag.club.id], season.fixturesById[tag.fixtureId], ctx);
    assert.equal(tag.score, Math.round(engine.value));
    assert.equal(tag.band, engine.band);
  }
});

test('the five factors carry the config weights and leave out what the engine left out', () => {
  for (const { factors } of tags) {
    assert.deepEqual(Object.fromEntries(factors.map(f => [f.key, f.weight])), { ...WEIGHTS });
    const counter = factors.find(f => f.key === 'counterMatchup');
    assert.equal(counter.value, null, 'no shot data was given, so the factor cannot have a value');
  }
});

test('opponent strength is flipped, so both sides of a factor read higher = better', () => {
  for (const { factors } of tags) {
    const base = factors.find(f => f.key === 'baseDifficulty');
    assert.ok(Math.abs(base.value - (100 - base.facts.strength)) <= 1);
  }
});

test('ratings count every rated tag, and the page opens on the widest well-stocked one', () => {
  const ratings = buildRatings(tags);
  assert.equal(ratings.reduce((n, r) => n + r.count, 0), tags.length);
  assert.equal(openingRating([
    { rating: 2, count: 12, low: 50, high: 80 },
    { rating: 3, count: 40, low: 20, high: 66 },
    { rating: 5, count: 3, low: 0, high: 60 },
  ]), 3);
  assert.equal(openingRating([]), null);
});

test('runs rank all twenty clubs, kindest first', () => {
  const runs = buildRuns(tags);
  assert.equal(runs.length, 20);
  assert.deepEqual(runs.map(r => r.rank), runs.map((_, i) => i + 1));
  assert.ok(runs[0].average >= runs.at(-1).average);
});

test('only fit regulars are listed, at the price FPL shows', () => {
  const gwsPlayed = season.events.filter(e => e.complete).length;
  const starters = regularStarters(season);
  assert.ok(starters.length > 100);
  for (const p of starters) assert.ok(p.status === 'available' && p.totals.minutes >= REGULAR_MINUTES * gwsPlayed);
  assert.equal(buildPick(starters[0], season, ctx).price, starters[0].price);
});

test('the most-owned squad is legal and inside the budget', () => {
  const { playerIds, bankTenths } = mostOwnedSquad(season.players);
  const players = playerIds.map(id => season.playersById[id]);
  for (const [position, limit] of Object.entries(SQUAD_LIMITS)) {
    assert.equal(players.filter(p => p.position === position).length, limit);
  }
  for (const { teamId } of players) {
    assert.ok(players.filter(p => p.teamId === teamId).length <= MAX_PER_CLUB);
  }
  const spent = players.reduce((sum, p) => sum + Math.round(p.price * 10), 0);
  assert.equal(spent + bankTenths, SQUAD_BUDGET_TENTHS);
  assert.ok(bankTenths >= 0);
});

test('a plan has an XI, a bench, an armband in the XI and a call for each view', () => {
  const plan = buildPlan(mostOwnedSquad(season.players), { season, ctx, now });
  assert.equal(plan.xi.length, 11);
  assert.equal(plan.bench.length, 4);
  assert.ok(plan.xi.some(p => p.id === plan.captainId));
  assert.deepEqual(plan.modes.map(m => m.id), SHOWCASE_MODES);
  for (const mode of plan.modes) assert.equal(mode.call === 'roll', mode.in === null);
});

test('the planning gameweek moves on once a deadline has passed', () => {
  const at = (isComplete, deadline) => planningGwOf({
    nextGw: 6, events: [{ id: 5, isCurrent: true, complete: isComplete, dataChecked: false, deadline }],
  }, Date.parse('2026-10-01T12:00:00Z'));
  assert.equal(at(true, '2026-09-28T10:00:00Z'), 6);
  assert.equal(at(false, '2026-10-01T11:00:00Z'), 6);
  assert.equal(at(false, '2026-10-02T11:00:00Z'), 5);
});
