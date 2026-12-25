/**
 * js/showcase/worker.js
 * Layer: showcase (module worker entry). Loads the data and runs the app's engine off the page's main
 * thread, so scoring never holds up a scroll. Request { id, type, payload } -> { id, result } or
 * { id, error: { message, status } }. Types:
 *   load   { useSnapshot }          -> fixtures, ratings, runs and where the data came from
 *   picks  { position }             -> that position's regular starters, best first
 *   plan   { teamId? }              -> the planner's answer for that team, or the most-owned squad
 */

import './memory-storage.js';
import { loadShowcaseData, withTimeout } from './data.js';
import {
  SHOWCASE_HORIZON, buildPick, buildPlan, buildRatings, buildRuns, buildTags, mostOwnedSquad,
  openingRating, planningGwOf, regularStarters,
} from './model.js';
import { buildProjections } from '../engine/projections.js';
import { fetchAndMapSquad, resolveImportGw } from '../squadImport.js';
import { store } from '../store.js';

/** How long an import may take: several FPL requests, one after another at worst. */
const IMPORT_TIMEOUT_MS = 15000;

let _data = null;
let _projections = null;
const _picksByPosition = new Map();

async function load({ useSnapshot }) {
  _data = await loadShowcaseData({ useSnapshot });
  _projections = null;
  _picksByPosition.clear();
  const { season, ctx, source, at, shots } = _data;
  store.setSeason(season);
  const tags = buildTags(season, ctx);
  const ratings = buildRatings(tags);
  return {
    source, at, shots, tags, ratings,
    opening: openingRating(ratings),
    runs: buildRuns(tags),
    gws: [ctx.currentGw, ctx.currentGw + SHOWCASE_HORIZON.gws - 1],
  };
}

function picks({ position }) {
  if (!_picksByPosition.has(position)) {
    const { season, ctx } = _data;
    _picksByPosition.set(position, regularStarters(season)
      .filter(p => p.position === position)
      .map(p => buildPick(p, season, ctx))
      .sort((a, b) => b.order - a.order));
  }
  return _picksByPosition.get(position);
}

async function plan({ teamId = null }) {
  const { season, ctx, source, at } = _data;
  const now = source === 'live' ? Date.now() : at;
  let squad;
  let team = null;
  if (teamId === null) {
    squad = mostOwnedSquad(season.players);
  } else {
    squad = await withTimeout(fetchAndMapSquad(teamId, resolveImportGw()), IMPORT_TIMEOUT_MS, 'FPL');
    team = { id: teamId, name: squad.entryInfo?.name ?? `Team ${teamId}`, squadGw: squad.squadGw };
  }
  _projections ??= buildProjections(season.players, ctx, { planningGw: planningGwOf(season, now) });
  return { team, ...buildPlan(squad, { season, ctx, now, projections: _projections }) };
}

const HANDLERS = { load, picks, plan };

self.onmessage = async ({ data: { id, type, payload } }) => {
  try {
    self.postMessage({ id, result: await HANDLERS[type](payload ?? {}) });
  } catch (err) {
    self.postMessage({ id, error: { message: err?.message ?? String(err), status: err?.upstreamStatus ?? null } });
  }
};
