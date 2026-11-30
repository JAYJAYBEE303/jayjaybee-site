/**
 * tools/counter-data/lib.js
 * Pure: FotMob per-match shot maps become per-club payloads in the shape
 * engine/channel.js buildChannelProfilesByTeamId already reads -
 * { statistics: { situation, shotZone, attackSpeed }, datesData } - so the
 * counter maths needs no change. Also the build's sentinels, calibration
 * baselines and coverage report. No network, no fs: build.js does the I/O.
 *
 * Shares are computed by the app's own buildChannelProfile, so calibration and
 * the live counter can never disagree about what a share is.
 */

import { buildChannelProfile } from '../../js/engine/channel.js';
import { canonicalClubKey } from '../../js/engine/normalise.js';

// FotMob `situation` -> Understat situation + attackSpeed buckets.
// MODEL: FastBreak is a proxy for Understat's attackSpeed "Fast" - a narrower
// construct (FotMob tags counter-attacks; Understat timed every possession).
// Penalty -> Standard and shotPenaltyArea is decision D-2.
const SITUATIONS = {
  RegularPlay: { situation: 'OpenPlay',       speed: 'Normal' },
  // Not in the brief; first seen on the live 2025/26 data (123 of 9543 shots).
  // A solo action in open play; FotMob tags counter-attacks separately.
  IndividualPlay: { situation: 'OpenPlay',    speed: 'Normal' },
  FastBreak:   { situation: 'OpenPlay',       speed: 'Fast' },
  FromCorner:  { situation: 'FromCorner',     speed: 'Normal' },
  SetPiece:    { situation: 'SetPiece',       speed: 'Normal' },
  FreeKick:    { situation: 'DirectFreekick', speed: 'Normal' },
  Penalty:     { situation: 'Penalty',        speed: 'Standard' },
  // Decision D-1 picks the situation bucket; see mapShot.
  ThrowInSetPiece: { situation: null,         speed: 'Normal' },
};
export const KNOWN_SITUATIONS = Object.keys(SITUATIONS);

const TABLES = {
  situation:   ['OpenPlay', 'FromCorner', 'SetPiece', 'DirectFreekick', 'Penalty'],
  shotZone:    ['shotSixYardBox', 'shotPenaltyArea', 'shotOboxTotal'],
  attackSpeed: ['Fast', 'Normal', 'Standard', 'Slow'],
};

// Pitch is 105 x 68 m, attacking toward x = 105 (unverified until the first
// live build - the coverage report measures it against isFromInsideBox).
const inPenaltyArea = (x, y) => x >= 88.5 && Math.abs(y - 34) <= 20.16;
const inSixYardBox  = (x, y) => x >= 99.5 && Math.abs(y - 34) <= 9.16;
const hasCoords = (s) => Number.isFinite(s.x) && Number.isFinite(s.y);

/**
 * One shot -> its three buckets, or null for an own goal (excluded everywhere).
 * Throws on anything it does not recognise, so a new FotMob enum value or a
 * changed field stops the build instead of being binned silently.
 *
 * @param {{xg: number, situation: string|null, x?: number, y?: number,
 *          isFromInsideBox: boolean, isOwnGoal?: boolean}} shot
 * @param {'SetPiece'|'OpenPlay'} throwIns  decision D-1
 * @returns {{situation: string, speed: string, zone: string}|null}
 */
export function mapShot(shot, throwIns = 'SetPiece') {
  if (shot.isOwnGoal) return null;
  if (!Object.hasOwn(SITUATIONS, shot.situation)) {
    throw new Error(`unknown FotMob situation: ${JSON.stringify(shot.situation)}`);
  }
  if (!Number.isFinite(shot.xg)) throw new Error(`shot without numeric xG: ${JSON.stringify(shot)}`);
  if (typeof shot.isFromInsideBox !== 'boolean') {
    throw new Error(`shot without isFromInsideBox: ${JSON.stringify(shot)}`);
  }
  let zone = 'shotOboxTotal';
  if (shot.situation === 'Penalty') zone = 'shotPenaltyArea';
  else if (shot.isFromInsideBox) {
    zone = hasCoords(shot) && inSixYardBox(shot.x, shot.y) ? 'shotSixYardBox' : 'shotPenaltyArea';
  }
  const map = SITUATIONS[shot.situation];
  return { situation: map.situation ?? throwIns, speed: map.speed, zone };
}

function emptyStatistics() {
  const out = {};
  for (const [table, keys] of Object.entries(TABLES)) {
    out[table] = {};
    for (const k of keys) out[table][k] = { shots: 0, xG: 0, against: { xG: 0 } };
  }
  return out;
}

const round4 = (v) => Math.round(v * 1e4) / 1e4;

/**
 * Season of matches -> per-club payloads, keyed by FPL team id.
 *
 * Each shot adds its xG to the shooter's `.xG` and the opponent's
 * `.against.xG` in all three tables, so league-wide for == against exactly.
 *
 * @param {{homeId: number, awayId: number, shots: object[]}[]} matches  finished, with shot maps
 * @param {Object<number, number>} fplIdByTeamId  FotMob team id -> FPL team id
 * @param {'SetPiece'|'OpenPlay'} throwIns
 * @returns {Object<number, {statistics: object, datesData: {isResult: true}[]}>}
 */
export function aggregate(matches, fplIdByTeamId, throwIns = 'SetPiece') {
  const stats = {};
  const played = {};
  for (const fplId of Object.values(fplIdByTeamId)) {
    stats[fplId] = emptyStatistics();
    played[fplId] = 0;
  }

  for (const m of matches) {
    const home = fplIdByTeamId[m.homeId];
    const away = fplIdByTeamId[m.awayId];
    if (home === undefined || away === undefined) throw new Error(`match ${m.id}: unresolved team id`);
    played[home]++;
    played[away]++;
    for (const shot of m.shots) {
      const b = mapShot(shot, throwIns);
      if (!b) continue;
      let own;
      let opp;
      if (shot.teamId === m.homeId) { own = home; opp = away; }
      else if (shot.teamId === m.awayId) { own = away; opp = home; }
      else throw new Error(`match ${m.id}: shot by team ${shot.teamId}, not in this match`);
      for (const [table, key] of [['situation', b.situation], ['shotZone', b.zone], ['attackSpeed', b.speed]]) {
        stats[own][table][key].shots++;
        stats[own][table][key].xG += shot.xg;
        stats[opp][table][key].against.xG += shot.xg;
      }
    }
  }

  const out = {};
  for (const [fplId, s] of Object.entries(stats)) {
    for (const table of Object.values(s)) {
      for (const b of Object.values(table)) {
        b.xG = round4(b.xG);
        b.against.xG = round4(b.against.xG);
      }
    }
    out[fplId] = {
      statistics: s,
      datesData: Array.from({ length: played[fplId] }, () => ({ isResult: true })),
    };
  }
  return out;
}

// channel.js axis key -> short name used in reports, bands and baselines.
export const AXES = { setPieceThreat: 'setPiece', boxThreat: 'box', wideTransition: 'fast' };

// League mean share ("for") must land inside these, or the mapping is wrong.
export const SENTINEL_BANDS = { setPiece: [0.15, 0.40], box: [0.85, 0.97], fast: [0.02, 0.20] };
// Every "for" is someone's "against": a bigger mean gap means a mapping bug.
export const SENTINEL_MAX_GAP = 0.01;

const mean = (v) => v.reduce((t, x) => t + x, 0) / v.length;
// Population SD, as docs/superpowers/derive_constants.py (statistics.pstdev).
const pstdev = (v) => { const m = mean(v); return Math.sqrt(mean(v.map(x => (x - m) ** 2))); };

/**
 * League baselines per axis, computed exactly as derive_constants.py does:
 * pooled = sqrt(pstdev_for^2 + pstdev_against^2).
 *
 * @param {Object<string, {statistics: object, datesData: object[]}>} payloads
 * @returns {Object<string, {meanFor, sdFor, meanAgainst, sdAgainst, minFor, maxFor, pooledSd}>|null}
 *          keyed by short axis name; null when any club has an incomplete profile.
 */
export function baselines(payloads) {
  const profiles = Object.values(payloads).map(p => buildChannelProfile(p.statistics, p.datesData.length));
  if (!profiles.length || profiles.some(p => !p.hasChannelAxes)) return null;
  const out = {};
  for (const [key, name] of Object.entries(AXES)) {
    const f = profiles.map(p => p[key].for);
    const a = profiles.map(p => p[key].against);
    const sdFor = pstdev(f);
    const sdAgainst = pstdev(a);
    out[name] = {
      meanFor: mean(f), sdFor, meanAgainst: mean(a), sdAgainst,
      minFor: Math.min(...f), maxFor: Math.max(...f),
      pooledSd: Math.sqrt(sdFor ** 2 + sdAgainst ** 2),
    };
  }
  return out;
}

/**
 * @param {ReturnType<typeof baselines>} base
 * @returns {string[]}  human-readable failures; empty when every sentinel holds
 */
export function sentinelFailures(base) {
  if (!base) return ['a club has no shots in some axis (incomplete channel profile)'];
  const out = [];
  for (const [axis, [lo, hi]] of Object.entries(SENTINEL_BANDS)) {
    const b = base[axis];
    if (!(b.meanFor >= lo && b.meanFor <= hi)) {
      out.push(`${axis} league mean share ${b.meanFor.toFixed(4)} outside ${lo}-${hi}`);
    }
    const gap = Math.abs(b.meanFor - b.meanAgainst);
    if (gap > SENTINEL_MAX_GAP) out.push(`${axis} mean for/against gap ${gap.toFixed(4)} > ${SENTINEL_MAX_GAP}`);
  }
  return out;
}

/**
 * FotMob clubs -> FPL clubs, by name then short name through canonicalClubKey
 * (same order as engine/channel.js buildUnderstatSlugsByTeamId). Throws unless
 * every one of exactly 20 clubs resolves, one-to-one.
 *
 * @param {{id: number, name: string, shortName?: string}[]} fotmobTeams
 * @param {{id: string|number, name: string, short_name?: string}[]} fplTeams  vaastav teams.csv rows
 * @returns {{fplIdByTeamId: Object<number, number>,
 *            clubs: {title: string, slug: string, fplId: number, teamId: number}[]}}
 */
export function resolveClubs(fotmobTeams, fplTeams) {
  const fplByKey = {};
  for (const t of fplTeams) {
    for (const raw of [t.name, t.short_name]) if (raw) fplByKey[canonicalClubKey(raw)] ??= t;
  }
  const fplIdByTeamId = {};
  const clubs = [];
  const unresolved = [];
  for (const ft of fotmobTeams) {
    const hit = [ft.name, ft.shortName].map(n => n && fplByKey[canonicalClubKey(n)]).find(Boolean);
    if (!hit) { unresolved.push(ft.name); continue; }
    const fplId = Number(hit.id);
    fplIdByTeamId[ft.id] = fplId;
    clubs.push({ title: hit.name, slug: clubSlug(hit.name), fplId, teamId: ft.id });
  }
  if (unresolved.length) {
    throw new Error(`unresolved FotMob clubs (add a TEAM_NAME_ALIASES entry): ${unresolved.join(', ')}`);
  }
  if (clubs.length !== 20 || new Set(clubs.map(c => c.fplId)).size !== 20) {
    throw new Error(`expected 20 distinct clubs, got ${clubs.length}: ${clubs.map(c => c.title).join(', ')}`);
  }
  return { fplIdByTeamId, clubs: clubs.sort((a, b) => a.fplId - b.fplId) };
}

/** FPL club name -> file slug, charset [A-Za-z_]+ ("Nott'm Forest" -> "Nottm_Forest"). */
export function clubSlug(name) {
  return name.replace(/[^A-Za-z ]/g, '').trim().replace(/ +/g, '_');
}

const median = (v) => {
  const s = [...v].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};

/**
 * The phase-1 coverage report for one season.
 *
 * @param {string} season  start year, e.g. '2025'
 * @param {number} found   finished matches in the league list
 * @param {{id: string, via: string|null, shots: object[]|null}[]} records  one per match fetched
 * @returns {string} markdown
 */
export function coverageMarkdown(season, found, records) {
  const withMap = records.filter(r => Array.isArray(r.shots) && r.shots.length);
  const shots = withMap.flatMap(r => r.shots);
  const perMatch = withMap.map(r => r.shots.length);
  const bySituation = {};
  for (const s of shots) bySituation[s.situation ?? '(null)'] = (bySituation[s.situation ?? '(null)'] || 0) + 1;
  const badSituation = shots.filter(s => !Object.hasOwn(SITUATIONS, s.situation)).length;
  const withCoords = shots.filter(s => hasCoords(s) && typeof s.isFromInsideBox === 'boolean');
  const mismatch = withCoords.filter(s => inPenaltyArea(s.x, s.y) !== s.isFromInsideBox).length;
  const via = {};
  for (const r of records) via[r.via ?? 'none'] = (via[r.via ?? 'none'] || 0) + 1;
  const pct = (n, d) => (d ? `${(100 * n / d).toFixed(2)}%` : 'n/a');

  return [
    `# FotMob coverage, ${season}/${String(Number(season) + 1).slice(2)}`,
    '',
    'Generated by `node tools/counter-data/build.js`. Do not edit by hand.',
    '',
    '| Measure | Value |',
    '|---|---|',
    `| Finished matches in league list | ${found} |`,
    `| Matches fetched | ${records.length} |`,
    `| Matches with a non-empty shot map | ${withMap.length} (${pct(withMap.length, found)}) |`,
    `| Shots | ${shots.length} |`,
    `| Shots per match (min / median / max) | ${perMatch.length ? `${Math.min(...perMatch)} / ${median(perMatch)} / ${Math.max(...perMatch)}` : 'n/a'} |`,
    `| Null or unknown \`situation\` | ${badSituation} (${pct(badSituation, shots.length)}) |`,
    `| \`isFromInsideBox\` vs coordinates mismatch | ${mismatch} of ${withCoords.length} (${pct(mismatch, withCoords.length)}) |`,
    `| Access path | ${Object.entries(via).map(([k, v]) => `${k}: ${v}`).join(', ')} |`,
    '',
    'Coordinate test: `inside = x >= 88.5 && |y - 34| <= 20.16` (105 x 68 m pitch, attacking toward x = 105).',
    '',
    '| `situation` | Shots |',
    '|---|---|',
    ...Object.entries(bySituation).sort((a, b) => b[1] - a[1]).map(([k, v]) => `| ${k} | ${v} |`),
    '',
  ].join('\n');
}
