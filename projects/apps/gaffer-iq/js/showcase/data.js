/**
 * js/showcase/data.js
 * Layer: data loading for the showcase worker. Every request goes through js/api.js.
 * Live FPL data first; if it fails, is slow or has no gameweeks left, the dated snapshot instead.
 */

import { UNDERSTAT_HISTORY_SEASONS, UNDERSTAT_PREV_SEASON } from '../config.js';
import {
  fetchBootstrap, fetchCounterIndex, fetchCounterTeam, fetchFixtures, fetchLeagueXg, fetchShowcaseSnapshot,
} from '../api.js';
import { applyChannelCalibration } from '../engine/channel.js';
import { buildScoreContext } from '../engine/composite.js';
import { buildFplLeaguePayload } from '../engine/fpl-league.js';
import { normaliseSeason } from '../engine/normalise.js';

/** How long live FPL data may take before the page stops waiting and uses the snapshot. */
export const LIVE_TIMEOUT_MS = 8000;

/** The static files are on this origin; past this the score runs without the missing one. */
export const STATIC_TIMEOUT_MS = 8000;

/** Reject after `ms` if `promise` has not settled. */
export function withTimeout(promise, ms, what) {
  let timer;
  const late = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${what} took longer than ${ms / 1000} s`)), ms);
  });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}

/** The season as FPL has it now. Throws when there is nothing left to look ahead to. */
async function loadLive() {
  const [bootstrap, fixtures] = await withTimeout(
    Promise.all([fetchBootstrap(), fetchFixtures()]), LIVE_TIMEOUT_MS, 'Live FPL data');
  const season = normaliseSeason(bootstrap, fixtures);
  if (!season.fixtures.some(f => f.gw !== null && f.gw >= season.upcomingGw && !f.played)) {
    throw new Error('FPL has no upcoming fixtures');
  }
  return { season, source: 'live', at: Date.now() };
}

async function loadSnapshot() {
  const { capturedAt, bootstrap, fixtures } = await fetchShowcaseSnapshot();
  return { season: normaliseSeason(bootstrap, fixtures), source: 'snapshot', at: Date.parse(capturedAt) };
}

async function loadSeason(useSnapshot) {
  if (useSnapshot) return loadSnapshot();
  try {
    return await loadLive();
  } catch {
    return loadSnapshot();
  }
}

/** A static file's contents, or null: each is one input to a score that copes without it. */
function optional(promise, what) {
  return withTimeout(promise, STATIC_TIMEOUT_MS, what).catch(() => null);
}

async function loadCounterData() {
  const index = await optional(fetchCounterIndex(), 'Shot data index');
  const clubs = index?.clubs ?? [];
  const files = await Promise.all(clubs.map(c => optional(fetchCounterTeam(c.slug), c.slug)));
  return {
    constants: index?.constants ?? null,
    generatedAt: index?.generatedAt ?? null,
    matches: clubs.length ? Math.max(...clubs.map(c => c.matchesPlayed)) : 0,
    teamXgBySlug: Object.fromEntries(clubs.map((c, i) => [c.slug, files[i]]).filter(([, file]) => file)),
  };
}

/**
 * Everything the page scores from.
 * @param {{ useSnapshot?: boolean }} [options]
 * @returns {Promise<{ season: object, ctx: object, source: 'live'|'snapshot', at: number,
 *   shots: { generatedAt: string|null, matches: number } }>}
 */
export async function loadShowcaseData({ useSnapshot = false } = {}) {
  const [{ season, source, at }, counter, ...leagues] = await Promise.all([
    loadSeason(useSnapshot),
    loadCounterData(),
    ...[UNDERSTAT_PREV_SEASON, ...UNDERSTAT_HISTORY_SEASONS]
      .map(year => optional(fetchLeagueXg(year), `${year} results`)),
  ]);
  if (counter.constants) applyChannelCalibration(counter.constants);
  const [previous, ...history] = leagues;
  const ctx = buildScoreContext(season, {
    leagueXg: buildFplLeaguePayload(season),
    leagueXgPrev: previous,
    leagueXgHistory: history.filter(Boolean),
    teamXgBySlug: counter.teamXgBySlug,
  });
  return { season, ctx, source, at, shots: { generatedAt: counter.generatedAt, matches: counter.matches } };
}
