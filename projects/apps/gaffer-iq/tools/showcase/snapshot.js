/**
 * tools/showcase/snapshot.js
 * Writes data/showcase/snapshot.json: the dated FPL data the showcase page
 * (showcase/index.html) falls back to when the live feed fails or is slow.
 * Keeps only the raw fields that matter: a field is dropped when the season
 * normalises to exactly the same thing without it.
 *
 *   node tools/showcase/snapshot.js
 *
 * Behind an HTTPS proxy, Node 22's fetch also needs NODE_USE_ENV_PROXY=1.
 * Run it again whenever the fallback should be fresher; always overwrites.
 */

import { mkdir, writeFile } from 'node:fs/promises';
import { isDeepStrictEqual } from 'node:util';

import { fetchBootstrap, fetchFixtures } from '../../js/api.js';
import { normaliseSeason } from '../../js/engine/normalise.js';

const OUT = new URL('../../data/showcase/', import.meta.url);

const LISTS = ['teams', 'elements', 'element_types', 'events'];

/** The rows without `field`. */
function without(rows, field) {
  return rows.map(({ [field]: _dropped, ...rest }) => rest);
}

const capturedAt = new Date().toISOString();
const [bootstrap, fixtures] = await Promise.all([fetchBootstrap(), fetchFixtures()]);
const full = normaliseSeason(bootstrap, fixtures);
const isSameSeason = lists => isDeepStrictEqual(normaliseSeason(lists, lists.fixtures), full);

// Drop every field whose absence changes nothing in the normalised season.
let lists = { ...Object.fromEntries(LISTS.map(name => [name, bootstrap[name]])), fixtures };
for (const name of Object.keys(lists)) {
  for (const field of Object.keys(lists[name][0])) {
    const trial = { ...lists, [name]: without(lists[name], field) };
    try {
      if (isSameSeason(trial)) lists = trial;
    } catch { /* normaliseSeason needs this field: keep it */ }
  }
}

const { fixtures: slimFixtures, ...slimBootstrap } = lists;
const slim = { capturedAt, bootstrap: slimBootstrap, fixtures: slimFixtures };

await mkdir(OUT, { recursive: true });
const json = JSON.stringify(slim);
await writeFile(new URL('snapshot.json', OUT), json);
console.log(`${capturedAt}: ${slim.bootstrap.elements.length} players, ${slim.fixtures.length} fixtures, ${Math.round(json.length / 1024)} KB`);
