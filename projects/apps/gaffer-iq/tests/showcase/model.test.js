/**
 * tests/showcase/model.test.js
 * js/showcase/model.js on the page's own fallback snapshot: the rack agrees with the engine. Also the
 * pictures the tour scrolls through, and the squad they were taken with, which FPL would accept.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';

import { MAX_PER_CLUB, SQUAD_LIMITS } from '../../js/config.js';
import { buildScoreContext, scoreFixture } from '../../js/engine/composite.js';
import { buildFplLeaguePayload } from '../../js/engine/fpl-league.js';
import { normaliseSeason } from '../../js/engine/normalise.js';
import { SCREENS } from '../../js/showcase/screens.js';
import { buildRatings, buildTags, openingRating } from '../../js/showcase/model.js';
import { SQUAD_BUDGET_TENTHS, mostOwnedSquad } from '../../tools/showcase/most-owned.js';

const read = async path => JSON.parse(await readFile(new URL(`../../data/${path}`, import.meta.url)));

const snapshot = await read('showcase/snapshot.json');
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

test('every showcase picture exists at the size the page expects, with its chapters inside it', async () => {
  for (const [page, sizes] of Object.entries(SCREENS)) {
    assert.deepEqual(sizes.desk.chapters.map(c => c.label), sizes.phone.chapters.map(c => c.label));
    for (const [size, { view, height, tabs, chapters }] of Object.entries(sizes)) {
      const parts = ['', '-bar', ...(tabs ? ['-tabs'] : [])];
      for (const part of parts) await access(new URL(`../../assets/showcase/${page}-${size}${part}.webp`, import.meta.url));
      for (const { from, to } of chapters) assert.ok(from >= 0 && from <= to && to + view <= height, `${page} ${size}`);
    }
  }
});
