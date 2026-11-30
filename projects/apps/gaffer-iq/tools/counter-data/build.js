/**
 * tools/counter-data/build.js
 * Rebuilds the counter-matchup's team shot tables from FotMob shot maps and
 * writes per-club aggregates the app serves statically:
 *
 *   data/counter-matchup/{season}/{slug}.json   one club, engine/channel.js shape
 *   data/counter-matchup/{season}/index.json    manifest
 *   data/counter-matchup/constants.json         --calibrate only
 *   tools/counter-data/calibration-{season}.md  --calibrate only
 *   tools/counter-data/coverage-{season}.md     every run (diagnostic)
 *
 *   node tools/counter-data/build.js [--season 2026] [--full] [--calibrate]
 *
 * --season  start year, '2026' = 2026/27. Default: UNDERSTAT_SEASON.
 * --full    refetch every finished match, ignoring the cache.
 * --calibrate  derive pooled SDs and decision D-1 from this season.
 *
 * Default is incremental: only finished matches missing from the git-ignored
 * cache (.cache/counter-data/{season}/) are fetched. Raw FotMob payloads are
 * never written anywhere; the cache keeps only the fields the build reads.
 * Any sentinel failure exits non-zero BEFORE data/ is written, so the last good
 * data stays served. Behind an HTTPS proxy, Node 22's fetch also needs
 * NODE_USE_ENV_PROXY=1.
 */

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';

import {
  UNDERSTAT_SEASON, UNDERSTAT_PREV_SEASON, CHANNEL_WEIGHTS, CHANNEL_AXIS_POOLED_SD,
  CHANNEL_MATURITY_FULL_MATCHES,
} from '../../js/config.js';
import { parseCsv } from '../minutes/lib.js';
import { leagueMatches, matchShots } from './fotmob.js';
import { AXES, aggregate, baselines, coverageMarkdown, resolveClubs, sentinelFailures } from './lib.js';

// Understat 2025/26 league baselines, for decision D-1 and the side-by-side
// report (docs/superpowers/specs/2026-08-20-understat-channel-counters-design.md).
const UNDERSTAT_2025 = {
  setPiece: { meanFor: 0.2562, sdFor: 0.0555, meanAgainst: 0.2524, sdAgainst: 0.0410 },
  box:      { meanFor: 0.9097, sdFor: 0.0170, meanAgainst: 0.9110, sdAgainst: 0.0091 },
  fast:     { meanFor: 0.0822, sdFor: 0.0229, meanAgainst: 0.0856, sdAgainst: 0.0263 },
};

const { values: args } = parseArgs({
  options: {
    season: { type: 'string', default: UNDERSTAT_SEASON },
    full: { type: 'boolean', default: false },
    calibrate: { type: 'boolean', default: false },
  },
});
const season = args.season;
if (!/^\d{4}$/.test(season)) throw new Error(`--season must be a 4-digit start year, got ${season}`);

const APP = new URL('../../', import.meta.url);
const CACHE = new URL(`.cache/counter-data/${season}/`, APP);
const DATA = new URL('data/counter-matchup/', APP);
const OUT = new URL(`${season}/`, DATA);
const TOOLS = new URL('./', import.meta.url);
const CONSTANTS = new URL('constants.json', DATA);

const json = (v) => `${JSON.stringify(v, null, 2)}\n`;
const round4 = (v) => Math.round(v * 1e4) / 1e4;

async function readText(url) {
  try { return await readFile(url, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return null; throw e; }
}
async function readJson(url) {
  const text = await readText(url);
  return text === null ? null : JSON.parse(text);
}
/** Writes only when the content differs, so an unchanged rerun leaves no diff. */
async function writeIfChanged(url, text) {
  if ((await readText(url)) === text) return false;
  await writeFile(url, text);
  return true;
}

// ─── 1. Clubs: FotMob names -> this season's FPL clubs (vaastav teams.csv) ──

const label = `${season}-${String(Number(season) + 1).slice(2)}`;
const teamsRes = await fetch(`https://raw.githubusercontent.com/vaastav/Fantasy-Premier-League/master/data/${label}/teams.csv`);
if (!teamsRes.ok) throw new Error(`vaastav ${label}/teams.csv: HTTP ${teamsRes.status}`);
const fplTeams = parseCsv(await teamsRes.text());

const matches = await leagueMatches(season);
const teamsById = {};
for (const m of matches) { teamsById[m.home.id] = m.home; teamsById[m.away.id] = m.away; }
const { fplIdByTeamId, clubs } = resolveClubs(Object.values(teamsById), fplTeams);

// ─── 2. Shot maps, incremental through the cache ────────────────────────────

const finished = matches.filter(m => m.finished);
await mkdir(CACHE, { recursive: true });
const records = [];
let fetched = 0;
for (const m of finished) {
  const file = new URL(`${m.id}.json`, CACHE);
  // A cache file truncated by a cancelled job is refetched, not fatal.
  let rec = args.full ? null : await readJson(file).catch(() => null);
  if (!rec) {
    const { shots, via, why } = await matchShots(m.id);
    rec = { id: m.id, homeId: m.homeId, awayId: m.awayId, via, shots };
    // Only a usable shot map is cached; a missing one is retried next run.
    if (shots?.length) await writeFile(file, JSON.stringify(rec));
    else console.warn(`match ${m.id}: no shot map (${why ?? 'empty shot list'})`);
    if (++fetched % 20 === 0) console.log(`fetched ${fetched}...`);
  }
  records.push(rec);
}
console.log(`${season}: ${finished.length} finished, ${fetched} fetched this run, ${records.length} total`);

// Diagnostic, so it is written even when a sentinel then fails.
await writeIfChanged(new URL(`coverage-${season}.md`, TOOLS), coverageMarkdown(season, finished.length, records));

// ─── 3. Aggregate + sentinels (nothing under data/ is written on failure) ───

const failures = [];
const missing = records.filter(r => !r.shots?.length).map(r => r.id);
if (missing.length) failures.push(`${missing.length} finished match(es) without shots: ${missing.slice(0, 10).join(', ')}`);
if (failures.length) fail(failures);

const prevConstants = await readJson(CONSTANTS);
let throwIns = prevConstants?.decisions?.throwIns ?? 'SetPiece';
let variants = null;
// PARTIAL mode (brief §5.4.7): a season other than the last finished one is in
// progress, so its calibration is provisional - and a provisional calibration
// never replaces a full-season one. D-1 is re-decided only when constants.json
// will record it, so the club files and constants never disagree.
const provisional = season !== UNDERSTAT_PREV_SEASON;
const calibrating = args.calibrate && !(provisional && prevConstants && !prevConstants.provisional);
if (args.calibrate && !calibrating) {
  console.log('calibration skipped: constants.json holds a full-season calibration; a provisional one never replaces it');
}
if (calibrating) {
  // Decision D-1. No Understat per-club cache exists in the repo, so the
  // variant whose league set-piece mean sits closer to Understat 2025's wins.
  variants = {};
  for (const t of ['SetPiece', 'OpenPlay']) variants[t] = baselines(aggregate(records, fplIdByTeamId, t));
  const dist = (t) => (variants[t] ? Math.abs(variants[t].setPiece.meanFor - UNDERSTAT_2025.setPiece.meanFor) : Infinity);
  throwIns = dist('SetPiece') <= dist('OpenPlay') ? 'SetPiece' : 'OpenPlay';
}

const payloads = aggregate(records, fplIdByTeamId, throwIns);
// MODEL: the share bands and the for/against gap are statistics of a season,
// not exact invariants - a few matches in, one club's set-piece goal swings
// them. They are checked once every club has a full maturity window of
// matches; the calibration season (a whole season) always meets that.
const minPlayed = Math.min(...Object.values(payloads).map(p => p.datesData.length));
if (minPlayed >= CHANNEL_MATURITY_FULL_MATCHES) failures.push(...sentinelFailures(baselines(payloads)));
else console.log(`share sentinels skipped: a club has ${minPlayed} matches (< ${CHANNEL_MATURITY_FULL_MATCHES})`);
if (failures.length) fail(failures);

// ─── 4. Write ───────────────────────────────────────────────────────────────

await mkdir(OUT, { recursive: true });
let changed = false;
const manifestClubs = [];
for (const c of clubs) {
  const p = payloads[c.fplId];
  changed = (await writeIfChanged(new URL(`${c.slug}.json`, OUT), json(p))) || changed;
  manifestClubs.push({ title: c.title, slug: c.slug, fplId: c.fplId, matchesPlayed: p.datesData.length });
}
const indexUrl = new URL('index.json', OUT);
const prevIndex = await readJson(indexUrl);
const manifest = {
  season, source: 'fotmob', generatedAt: null, matchesIncluded: records.length, clubs: manifestClubs,
};
const sameIndex = prevIndex && json({ ...prevIndex, generatedAt: null }) === json(manifest);
manifest.generatedAt = !changed && sameIndex ? prevIndex.generatedAt : new Date().toISOString();
await writeIfChanged(indexUrl, json(manifest));
console.log(`wrote ${clubs.length} clubs to data/counter-matchup/${season}/ (${changed || !sameIndex ? 'changed' : 'unchanged'})`);

if (calibrating) await calibrate();

// ─── Calibration ────────────────────────────────────────────────────────────

async function calibrate() {
  // MODEL: a provisional calibration waits for EVERY club to reach a full
  // maturity window. A league SD over a handful of clubs can sit near 0, and a
  // near-0 pooled SD would turn any edge into a 0-or-100 counter. Until then
  // the Understat 2025 constants stand.
  const ready = !provisional
    || Object.values(payloads).every(p => p.datesData.length >= CHANNEL_MATURITY_FULL_MATCHES);
  const base = ready ? baselines(payloads) : null;

  const constants = base
    ? {
      source: 'fotmob', calibrationSeason: season, provisional,
      pooledSd: Object.fromEntries(Object.entries(AXES).map(([k, a]) => [k, round4(base[a].pooledSd)])),
      // Decision D-3: no Understat per-club cache to measure FastBreak against
      // attackSpeed, so the fast weight stays at its Understat-era 0.30.
      weights: { ...CHANNEL_WEIGHTS },
      decisions: { throwIns, penaltiesInZone: true },
      baselines: Object.fromEntries(Object.entries(base).map(([a, b]) => [a,
        Object.fromEntries(Object.entries(b).map(([k, v]) => [k, round4(v)]))])),
    }
    : {
      source: 'understat-2025', calibrationSeason: UNDERSTAT_PREV_SEASON, provisional: true,
      pooledSd: { ...CHANNEL_AXIS_POOLED_SD },
      weights: { ...CHANNEL_WEIGHTS },
      decisions: { throwIns, penaltiesInZone: true },
      baselines: UNDERSTAT_2025,
    };
  await writeIfChanged(CONSTANTS, json(constants));
  await writeIfChanged(new URL(`calibration-${season}.md`, TOOLS), calibrationMarkdown(constants, base, base ? Object.keys(payloads).length : 0));
  console.log(`calibration: ${constants.source}${constants.provisional ? ' (provisional)' : ''}, throw-ins -> ${throwIns}`);
}

function calibrationMarkdown(constants, base, n) {
  const f = (v) => (typeof v === 'number' ? v.toFixed(4) : 'n/a');
  const rows = Object.entries(AXES).map(([key, a]) => {
    const u = UNDERSTAT_2025[a];
    const b = base?.[a];
    return `| ${a} | ${f(b?.meanFor)} | ${f(b?.sdFor)} | ${f(b?.meanAgainst)} | ${f(b?.sdAgainst)} | `
      + `${b ? `${f(b.minFor)}-${f(b.maxFor)}` : 'n/a'} | ${f(constants.pooledSd[key])} | `
      + `${f(u.meanFor)} | ${f(u.sdFor)} | ${f(u.meanAgainst)} | ${f(u.sdAgainst)} | ${f(CHANNEL_AXIS_POOLED_SD[key])} | `
      + `${constants.weights[key].toFixed(2)} |`;
  });
  const v = variants ?? {};
  return [
    `# Counter-matchup calibration, ${season}/${String(Number(season) + 1).slice(2)}`,
    '',
    'Generated by `node tools/counter-data/build.js --calibrate`. Do not edit by hand.',
    '',
    `Source: **${constants.source}**${constants.provisional ? ' (provisional)' : ''}, ${n} clubs. `
      + 'Pooled SD = sqrt(sd_for² + sd_against²), population SDs, as `docs/superpowers/derive_constants.py`.',
    '',
    '| Axis | FotMob mean for | sd for | mean against | sd against | range for | **pooled SD** '
      + '| Understat mean for | sd for | mean against | sd against | Understat pooled SD | weight |',
    '|---|---|---|---|---|---|---|---|---|---|---|---|---|',
    ...rows,
    '',
    '## Decisions',
    '',
    `- **D-1 throw-ins -> ${throwIns}.** League set-piece mean share: SetPiece variant `
      + `${f(v.SetPiece?.setPiece.meanFor)}, OpenPlay variant ${f(v.OpenPlay?.setPiece.meanFor)}; `
      + `kept the one closer to Understat 2025's ${UNDERSTAT_2025.setPiece.meanFor}. `
      + 'No Understat per-club cache exists, so no Spearman cross-walk was possible.',
    '- **D-2 penalties** go to `Penalty` (excluded from the set-piece share), `attackSpeed.Standard`, '
      + 'and `shotPenaltyArea`.',
    `- **D-3 fast weight ${constants.weights.wideTransition.toFixed(2)}.** Kept: without the Understat `
      + 'cache, FotMob `FastBreak` cannot be measured against Understat `attackSpeed.Fast`.',
    '',
  ].join('\n');
}

function fail(list) {
  console.error(`counter-data ${season}: FAILED, nothing under data/ written\n- ${list.join('\n- ')}`);
  process.exit(1);
}
