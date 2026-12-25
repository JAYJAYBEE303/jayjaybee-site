/**
 * js/showcase/model.js
 * Layer: engine-side view model for the showcase page. Pure: no DOM, no network, no store.
 * Turns the app's season and score context into the plain objects the page draws. Every number
 * comes from the app's own engine; nothing here scores anything itself.
 */

import {
  DECISION_ENGINE, HORIZONS, MAX_PER_CLUB, SEASON_GWS, SQUAD_LIMITS, SQUAD_TOTAL,
} from '../config.js';
import { scoreFixture, scorePlayer } from '../engine/composite.js';
import { runDecisionEngine } from '../engine/decision.js';
import { deriveFreeTransfers } from '../engine/ledger.js';
import { priceSignals } from '../engine/price-adapter.js';
import { buildProjections } from '../engine/projections.js';
import { invert, toTenths, fromTenths } from '../util.js';

/** Gameweeks the page looks ahead: the app's default horizon. */
export const SHOWCASE_HORIZON = HORIZONS.GW5;

/** A player is listed only if he averages this many minutes a gameweek so far. */
export const REGULAR_MINUTES = 45;

/** FPL's starting budget, in tenths of a million: what the most-owned squad has to fit. */
export const SQUAD_BUDGET_TENTHS = 1000;

/** A rating needs this many fixtures before the page will open on it. */
export const MIN_OPENING_FIXTURES = 10;

/** The planner views the page offers, in order. */
export const SHOWCASE_MODES = ['now', 'longterm', 'funds'];

const HOUR_MS = 3_600_000;

// ─── Fixtures ────────────────────────────────────────────────────────────────

function clubOf(team) {
  return { id: team.id, name: team.name, short: team.shortName };
}

/** The five factors of one side's score, each with longer = better for that side. */
function factorsOf(breakdown) {
  const factor = (key, facts, value = breakdown[key].value) => {
    const { weight, estimated, maturity } = breakdown[key];
    const isUsed = !estimated && maturity !== 0 && typeof value === 'number';
    return { key, weight, value: isUsed ? Math.round(value) : null, facts };
  };
  const { baseDifficulty: base, counterMatchup: counter, teamForm: form, history, homeAway: venue } = breakdown;
  return [
    // MODEL: stored as the opponent's strength (higher = harder); flipped here so that every bar on
    // the page reads the same way round. The app shows the unflipped number and says so.
    factor('baseDifficulty', { strength: Math.round(base.value) }, invert(base.value)),
    factor('counterMatchup', {
      attack: Math.round(counter.attackingValue ?? 0), defence: Math.round(counter.defendingValue ?? 0),
    }),
    factor('teamForm', {}),
    factor('history', { meetings: history.meetings, points: history.pointsForA }),
    factor('homeAway', { homePpg: venue.homePPG, awayPpg: venue.awayPPG }),
  ];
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
        factors: factorsOf(score.breakdown),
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

/** Every club with its average score over the horizon, kindest run first. */
export function buildRuns(tags) {
  const byClub = new Map();
  for (const tag of tags) {
    const run = byClub.get(tag.club.id) ?? { club: tag.club, total: 0, games: 0 };
    byClub.set(tag.club.id, { ...run, total: run.total + tag.score, games: run.games + 1 });
  }
  return [...byClub.values()]
    .map(({ club, total, games }) => ({ club, games, average: total / games }))
    .sort((a, b) => b.average - a.average)
    .map((run, i) => ({ ...run, average: Math.round(run.average), rank: i + 1 }));
}

// ─── Players ─────────────────────────────────────────────────────────────────

/** Players worth ranking on the page: fit, and playing regularly this season. */
export function regularStarters(season) {
  const gwsPlayed = season.events.filter(e => e.complete).length;
  return season.players.filter(p => p.status === 'available'
    && p.totals.minutes >= REGULAR_MINUTES * Math.max(1, gwsPlayed));
}

/** One player as the page's price tag shows him, scored by the Ranker's own function. */
export function buildPick(player, season, ctx) {
  const score = scorePlayer(player, SHOWCASE_HORIZON, ctx);
  return {
    id: player.id,
    name: player.name,
    club: clubOf(season.teamsById[player.teamId]),
    position: player.position,
    price: player.price,
    ownership: player.ownership,
    points: player.totals.points,
    value: Math.round(score.value),
    band: score.band,
    order: score.value,
  };
}

// ─── Squad ───────────────────────────────────────────────────────────────────

/**
 * A legal 15 of FPL's most-owned players: squad limits, three a club, inside £100.0m. Highest
 * ownership first; a player is passed over when taking him would leave too little for the rest.
 * @param {object[]} players
 * @returns {{ playerIds: number[], bankTenths: number }}
 */
export function mostOwnedSquad(players) {
  const available = players.filter(p => p.status === 'available');
  const cheapest = Object.fromEntries(Object.keys(SQUAD_LIMITS).map(position => [
    position, Math.min(...available.filter(p => p.position === position).map(p => toTenths(p.price))),
  ]));
  const open = { ...SQUAD_LIMITS };
  const perClub = {};
  const playerIds = [];
  let left = SQUAD_BUDGET_TENTHS;
  for (const p of [...available].sort((a, b) => b.ownership - a.ownership)) {
    if (playerIds.length === SQUAD_TOTAL) break;
    if (!open[p.position] || (perClub[p.teamId] ?? 0) >= MAX_PER_CLUB) continue;
    const reserve = Object.entries(open)
      .reduce((sum, [position, n]) => sum + n * cheapest[position], 0) - cheapest[p.position];
    if (toTenths(p.price) + reserve > left) continue;
    playerIds.push(p.id);
    open[p.position]--;
    perClub[p.teamId] = (perClub[p.teamId] ?? 0) + 1;
    left -= toTenths(p.price);
  }
  return { playerIds, bankTenths: left };
}

/**
 * The gameweek a transfer made now counts for: the round after one whose deadline has gone.
 * Same rule as the Planner's getPlanningTiming, which reads the store and so can't be called here.
 */
export function planningGwOf(season, now) {
  const current = season.events.find(e => e.isCurrent);
  if (!current) return season.nextGw ?? 1;
  const hasStarted = current.complete || current.dataChecked
    || (current.deadline ? Date.parse(current.deadline) <= now : false);
  return hasStarted ? (season.nextGw ?? current.id + 1) : current.id;
}

/**
 * The planner's answer for one squad: XI, armband and a call per view.
 * @param {object} squad  { playerIds, bankTenths, purchasesTenths?, history? }
 * @param {object} deps   { season, ctx, now, projections? }
 */
export function buildPlan(squad, { season, ctx, now, projections }) {
  const planningGw = planningGwOf(season, now);
  if (planningGw > SEASON_GWS) throw new RangeError('buildPlan: the season has no gameweek left to plan');
  const deadline = season.events.find(e => e.id === planningGw)?.deadline;
  const players = squad.playerIds.map(id => season.playersById[id]).filter(Boolean);
  const table = projections ?? buildProjections(season.players, ctx, { planningGw });
  const result = runDecisionEngine({
    planningGw,
    squad: players.map(p => ({
      playerId: p.id, name: p.name, position: p.position, teamId: p.teamId,
      priceTenths: toTenths(p.price), purchaseTenths: squad.purchasesTenths?.[p.id] ?? null,
    })),
    bankTenths: squad.bankTenths ?? 0,
    freeTransfers: squad.history
      ? (deriveFreeTransfers(squad.history, planningGw) ?? DECISION_ENGINE.maxBankedFt) : 1,
    chipPlan: {}, chipsUsed: squad.history?.chips ?? [], locks: new Set(), bans: new Set(),
    projections: table,
    candidates: season.players,
    priceSignals: priceSignals(season.players),
    hoursToDeadline: deadline ? (Date.parse(deadline) - now) / HOUR_MS : null,
  });

  const card = id => {
    const p = season.playersById[id];
    return {
      id, name: p.name, position: p.position, price: p.price, club: clubOf(season.teamsById[p.teamId]),
      expected: table.get(id)?.gws.find(g => g.gw === planningGw)?.xpts ?? null,
    };
  };
  const { xi, bench, captainId, viceId } = result.lineup;
  return {
    planningGw,
    bank: fromTenths(squad.bankTenths ?? 0),
    xi: xi.map(card),
    bench: bench.map(card),
    captainId,
    viceId,
    modes: SHOWCASE_MODES.map(id => modeOf(result.modes[id], card, planningGw)),
  };
}

function modeOf(mode, card, planningGw) {
  const root = mode.root;
  return {
    id: mode.modeId,
    label: mode.label,
    call: root ? mode.call : 'roll',
    out: root ? card(root.outId) : null,
    in: root ? card(root.inId) : null,
    gain: root ? root.outScore : null,
    reasons: root ? [root.why.squad, root.why.funds, root.why.price, root.why.cost].filter(Boolean) : [],
    waitGw: mode.deferral?.gw ?? null,
    planningGw,
  };
}
