/**
 * js/showcase/model.js
 * Layer: engine-side view model for the showcase page. Pure: no DOM, no network, no store.
 * Turns the app's season and score context into the plain objects the page draws. Every number
 * comes from the app's own engine; nothing here scores anything itself.
 */

import { HORIZONS } from '../config.js';
import { scoreFixture } from '../engine/composite.js';

/** Gameweeks the page looks ahead: the app's default horizon. */
export const SHOWCASE_HORIZON = HORIZONS.GW5;

/** A rating needs this many fixtures before the page will open on it. */
export const MIN_OPENING_FIXTURES = 10;

function clubOf(team) {
  return { id: team.id, name: team.name, short: team.shortName };
}

/**
 * One entry per club per fixture over the horizon: the page's tags.
 * @param {object} season  normaliseSeason output
 * @param {object} ctx     buildScoreContext output
 * @returns {object[]}  in gameweek, then kickoff order
 */
export function buildTags(season, ctx) {
  const firstGw = ctx.currentGw;
  const lastGw = firstGw + SHOWCASE_HORIZON.gws - 1;
  const tags = [];
  for (const fixture of season.fixtures) {
    if (fixture.gw === null || fixture.gw < firstGw || fixture.gw > lastGw || fixture.played) continue;
    for (const isHome of [true, false]) {
      const team = season.teamsById[isHome ? fixture.homeTeamId : fixture.awayTeamId];
      const opponent = season.teamsById[isHome ? fixture.awayTeamId : fixture.homeTeamId];
      const score = scoreFixture(team, fixture, ctx);
      tags.push({
        id: `${fixture.id}-${team.id}`,
        fixtureId: fixture.id,
        gw: fixture.gw,
        isHome,
        club: clubOf(team),
        opponent: clubOf(opponent),
        rating: isHome ? fixture.fplDifficulty.home : fixture.fplDifficulty.away,
        score: Math.round(score.value),
        band: score.band,
      });
    }
  }
  return tags;
}

/** Per FPL rating: how many fixtures carry it and how far apart their scores are. */
export function buildRatings(tags) {
  const byRating = new Map();
  for (const { rating, score } of tags) {
    if (!Number.isInteger(rating)) continue;
    const r = byRating.get(rating) ?? { rating, count: 0, low: Infinity, high: -Infinity };
    byRating.set(rating, {
      rating, count: r.count + 1, low: Math.min(r.low, score), high: Math.max(r.high, score),
    });
  }
  return [...byRating.values()].sort((a, b) => a.rating - b.rating);
}

/** The rating to open on: the widest spread among ratings with enough fixtures to show it. */
export function openingRating(ratings) {
  const enough = ratings.filter(r => r.count >= MIN_OPENING_FIXTURES);
  const pool = enough.length ? enough : ratings;
  return [...pool].sort((a, b) => (b.high - b.low) - (a.high - a.low) || b.count - a.count)[0]?.rating ?? null;
}
