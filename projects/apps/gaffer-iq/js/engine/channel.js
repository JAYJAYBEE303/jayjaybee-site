/**
 * js/engine/channel.js
 * Layer: engine (pure). No DOM, no network, no store mutation.
 * Builds Understat channel profiles (set-piece / box / transition threat and
 * vulnerability shares) and scores the channel counter-matchup between two
 * teams. See FEATURE_ENGINE.md §7.2 and the design spec
 * docs/superpowers/specs/2026-08-20-understat-channel-counters-design.md.
 *
 * All outputs: 0–100, higher = favourable for the team being scored.
 */

import {
  CHANNEL_MATURITY_FULL_MATCHES, CHANNEL_WEIGHTS, CHANNEL_AXIS_POOLED_SD, CHANNEL_SENSITIVITY,
  CHANNEL_ROLE_AXES, CHANNEL_PERSONNEL_MIN, CHANNEL_PERSONNEL_MAX,
  UNDERSTAT_MATCH_DATE_TOLERANCE_DAYS,
} from '../config.js';
import { clamp } from '../util.js';
import { canonicalClubKey } from './normalise.js';
// Circular by design: counter.js imports calcChannelCounter from here. ES
// modules resolve this correctly because every binding involved is a hoisted
// `function` declaration, bound at call time rather than module-evaluation
// time. If any of them is ever converted to `const fn = () => …` the cycle
// breaks - keep them as `function` declarations.
import { buildRoleSignature, classifyRole } from './counter.js';

/**
 * Map FPL team id → counter-data slug: the file name of that club's shot table
 * under data/counter-matchup/{season}/ (tools/counter-data/build.js).
 *
 * MODEL: matched by NAME via canonicalClubKey, never by numeric team id - FPL
 * reassigns ids every season as clubs are promoted and relegated, which is
 * exactly what silently broke the old id-keyed UNDERSTAT_TEAM_SLUGS table (see
 * engine/style.js buildXgProfilesByTeamId). A slug is the club's FPL name with
 * spaces as underscores ("Man_City", "Nottm_Forest"), so it resolves through
 * the same TEAM_NAME_ALIASES as every other club name.
 *
 * @param {Iterable<string>|null} slugs  the season manifest's club slugs, or
 *   the keys of the team payloads already loaded
 * @param {Object<number,Team>} teamsById
 * @returns {Object<number,string>}  {} when there are no slugs or no match
 */
export function buildCounterSlugsByTeamId(slugs, teamsById) {
  const slugByKey = {};
  for (const slug of slugs || []) slugByKey[canonicalClubKey(slug.replace(/_/g, ' '))] = slug;

  const out = {};
  for (const team of Object.values(teamsById || {})) {
    for (const raw of [team.name, team.shortName]) {
      const slug = raw && slugByKey[canonicalClubKey(raw)];
      if (slug) {
        out[team.id] = slug;
        break;
      }
    }
  }
  return out;
}

/**
 * Install the calibration tools/counter-data/build.js --calibrate derived
 * (data/counter-matchup/constants.json) over the in-code CHANNEL_AXIS_POOLED_SD
 * and CHANNEL_WEIGHTS. Called once at boot by main.js, before anything scores.
 *
 * MODEL: the ONE place engine state is written. The constants are a
 * calibration of the data source, so they travel with the data rather than the
 * code; the in-code values stay as the fallback. A table is taken whole or not
 * at all - every axis present, finite and positive - so a half-written file can
 * never mix two calibrations.
 *
 * @param {{pooledSd?: object, weights?: object}|null} constants
 */
export function applyChannelCalibration(constants) {
  for (const [target, src] of [[CHANNEL_AXIS_POOLED_SD, constants?.pooledSd], [CHANNEL_WEIGHTS, constants?.weights]]) {
    const keys = Object.keys(target);
    if (!keys.every(k => Number.isFinite(src?.[k]) && src[k] > 0)) continue;
    for (const k of keys) target[k] = src[k];
  }
}

// Every axis value is null rather than a neutral number when the inputs are
// absent. MODEL: a neutral-looking 0.5 is indistinguishable from a genuine
// mid-table reading, and the scoring below would multiply it into a
// confident-looking edge. hasChannelAxes is the single flag every consumer
// checks - same policy as NO_STYLE_AXES in engine/style.js.
const NO_CHANNEL_AXES = Object.freeze({
  hasChannelAxes: false,
  setPieceThreat: Object.freeze({ for: null, against: null }),
  wideTransition: Object.freeze({ for: null, against: null }),
  boxThreat:      Object.freeze({ for: null, against: null }),
  shots: 0,
  matches: 0,
  // 0–1 share of CHANNEL_MATURITY_FULL_MATCHES. No evidence = no weight.
  maturity: 0,
});

/** Internal: read one side's xG from a statistics bucket. */
function bucketXg(bucket, side) {
  if (!bucket) return 0;
  const v = side === 'for' ? bucket.xG : bucket.against?.xG;
  return typeof v === 'number' ? v : (parseFloat(v) || 0);
}

/** Internal: sum one side's xG across several named buckets. */
function sumXg(group, keys, side) {
  let total = 0;
  for (const k of keys) total += bucketXg(group?.[k], side);
  return total;
}

/** Internal: share of `part` in `part + rest`, or null when the base is empty. */
function share(part, rest) {
  const base = part + rest;
  return base > 0 ? part / base : null;
}

/**
 * Build the three-axis channel profile for one team from its Understat
 * `statistics` block.
 *
 * MODEL: penalties are excluded from the set-piece denominator - a penalty is
 * a restart, not evidence about how a team plays in open field. Same reasoning
 * as the npxG choice in engine/style.js. Own goals are excluded from the shot
 * zone denominator for the same reason.
 *
 * MODEL: the shares are not perfectly quality-neutral. Across the 2025 league,
 * corr(boxShare_for, npxG_for) = +0.408 and corr(setPieceShare_for, npxG_for)
 * = −0.370 - better teams take more of their shots inside the box and rely
 * less on dead balls. At |r| ≤ 0.46 that is ~20% shared variance, far better
 * than raw totals but not zero, and CHANNEL_WEIGHTS leans away from the most
 * confounded axis accordingly.
 *
 * @param {object|null} statistics  the `statistics` block from a getTeamData
 *                                  payload (store.getTeamXg(slug).statistics)
 * @returns {{setPieceThreat: {for: number|null, against: number|null},
 *            wideTransition: {for: number|null, against: number|null},
 *            boxThreat: {for: number|null, against: number|null},
 *            shots: number, hasChannelAxes: boolean}}
 *          Axis values are 0–1 SHARES, not 0–100 scores. Direction is
 *          descriptive, not evaluative: a high setPieceThreat.for means a team
 *          leans on dead balls, which is neither good nor bad on its own.
 */
export function buildChannelProfile(statistics, matchesPlayed = 0) {
  const sit = statistics?.situation;
  const sz  = statistics?.shotZone;
  const asp = statistics?.attackSpeed;
  if (!sit || !sz || !asp) return NO_CHANNEL_AXES;

  const DEAD = ['FromCorner', 'SetPiece', 'DirectFreekick'];
  const BOX  = ['shotSixYardBox', 'shotPenaltyArea'];

  // Kept as a diagnostic - it no longer drives maturity (see below), but it is
  // the quantity that actually governs how noisy the shares are, so it is worth
  // having to hand when a profile looks wrong.
  let shots = 0;
  for (const k of ['OpenPlay', ...DEAD]) {
    const b = sit[k];
    if (b) shots += (typeof b.shots === 'number' ? b.shots : parseFloat(b.shots) || 0);
  }

  // MODEL: a ramp, not a gate. A thin profile is still the best read of how
  // this team plays; it is simply less certain, and engine/composite.js scales
  // its contribution by exactly this number. Gating instead of scaling threw
  // the signal away entirely until ~GW10.
  //
  // MODEL (revised): the ramp counts MATCHES PLAYED, not shots. It used to
  // divide the shot total by CHANNEL_MATURITY_FULL_SHOTS (120), which is the
  // statistically tighter reading - what makes a share stable is the number of
  // events in its thinnest bucket, and shot volume varies by roughly 67% across
  // the league (measured on a completed season: Man City reached 120 shots in
  // 7.7 matches, Burnley in 12.8). It was dropped anyway, deliberately:
  //
  //   - The error it corrects is small where it matters. The gap between the
  //     two readings is a percentage point or two of a 0.25-weight metric, i.e.
  //     well under half a composite point - invisible on the card.
  //   - What it cost was legibility, which is not small. A counter driven by
  //     shots ticks 0, 1 or 2 in a given week and needs a "matches' WORTH of
  //     shot data, not matches played" caveat to be read correctly at all. One
  //     per match, full at ten, needs no caveat.
  //
  // A metric nobody can read is worse than one that is slightly loose about
  // when a low-volume side reaches full confidence.
  const maturity = clamp(0, 1, matchesPlayed / CHANNEL_MATURITY_FULL_MATCHES);

  const axis = (side) => ({
    setPiece: share(sumXg(sit, DEAD, side), bucketXg(sit.OpenPlay, side)),
    box:      share(sumXg(sz, BOX, side),   bucketXg(sz.shotOboxTotal, side)),
    fast:     share(bucketXg(asp.Fast, side),
                    ['Normal', 'Standard', 'Slow'].reduce((t, k) => t + bucketXg(asp[k], side), 0)),
  });

  const f = axis('for');
  const a = axis('against');

  // MODEL: axes exist only when every share has a denominator. A missing share
  // is a structurally absent axis (no shots of that kind at all), which is a
  // different condition from a THIN one - thin is handled by maturity above.
  const complete = [f.setPiece, f.box, f.fast, a.setPiece, a.box, a.fast]
    .every(v => typeof v === 'number');
  if (!complete) return { ...NO_CHANNEL_AXES, shots, matches: matchesPlayed };

  return {
    hasChannelAxes: true,
    shots,
    matches: matchesPlayed,
    maturity,
    setPieceThreat: { for: f.setPiece, against: a.setPiece },
    wideTransition: { for: f.fast,     against: a.fast },
    boxThreat:      { for: f.box,      against: a.box },
  };
}

/**
 * Build the FPL-team-id-keyed channel profile lookup. Pure helper consumed
 * once per ctx by buildScoreContext, same idiom as buildXgProfilesByTeamId in
 * engine/style.js, so the share arithmetic never repeats per fixture.
 *
 * MODEL: teams whose statistics block yields no usable axes at all are OMITTED
 * rather than included with null axes. Presence in this map is exactly the
 * condition calcChannelCounter tests for, so an unusable profile and an absent
 * one behave identically and there is only one degradation path to reason about.
 * THIN profiles are NOT omitted - they are included and carry a low `maturity`,
 * which engine/composite.js uses to scale their weight (revised 2026-08-21).
 *
 * @param {Object<string,object>|null} teamXgBySlug   store.getAllTeamXg()
 * @param {Object<number,string>|null} slugsByTeamId  buildCounterSlugsByTeamId()
 * @returns {Object<number,object>}  FPL team id → channel profile. {} when empty.
 */
export function buildChannelProfilesByTeamId(teamXgBySlug, slugsByTeamId) {
  if (!teamXgBySlug || !slugsByTeamId) return {};

  const out = {};
  for (const [teamId, slug] of Object.entries(slugsByTeamId)) {
    const payload = teamXgBySlug[slug];
    if (!payload) continue;
    // datesData is this TEAM's fixture list; isResult marks the ones played.
    // Absent or empty leaves matchesPlayed at 0, so the profile is built but
    // carries no weight - abstaining on an unknown depth rather than claiming
    // a confidence we cannot evidence.
    const matchesPlayed = (payload.datesData || []).filter(m => m?.isResult).length;
    const profile = buildChannelProfile(payload.statistics, matchesPlayed);
    if (profile.hasChannelAxes) out[teamId] = profile;
  }
  return out;
}

/**
 * Channel counter-matchup: team A's threat profile against team B's
 * conceding profile, axis by axis.
 *
 * Asymmetric by design, exactly like calcCounterMatchup - A's attack against
 * B's defence is a different number from B's attack against A's defence.
 *
 * MODEL: the league baseline cancels out of the edge. Every team's xG-for in
 * an axis is another team's xG-against, so league-mean-for equals
 * league-mean-against to within 0.004 on all three axes (2025, n=20).
 * Subtracting the two shares therefore removes the baseline automatically -
 * which is what makes a two-teams-at-a-time fetch viable, since no league-wide
 * sweep is needed to centre the score.
 *
 * MODEL: each edge is z-scored by its OWN pooled SD before scaling. The axes
 * have very different natural spreads (set-piece share ranges 0.170–0.370
 * across the league, box share only 0.884–0.937), so a single shared
 * sensitivity would let the widest axis dominate purely by units.
 *
 * @param {Team} teamA
 * @param {Team} teamB
 * @param {object} ctx  must contain { channelProfilesByTeamId }
 * @returns {{value: number, estimated: boolean, pairings: Object,
 *            mode: 'channel'} | null}
 *          0–100, higher = better for teamA. null when either team has no
 *          usable profile - the caller falls through to the role tier.
 */
export function calcChannelCounter(teamA, teamB, ctx) {
  const profiles = ctx?.channelProfilesByTeamId;
  const a = profiles?.[teamA?.id];
  const b = profiles?.[teamB?.id];
  // MODEL: a BLANK SHELL, not null. The role/element fallback was retired
  // (2026-08-21), so there is nothing to hand off to - returning null would
  // leave the UI with no rows at all. The shell keeps the three channel rows
  // on the card with null values, which render as em-dashes and fill in once
  // Understat publishes. maturity 0 means it contributes nothing to the
  // composite, so a blank card cannot move a single score.
  if (!a?.hasChannelAxes || !b?.hasChannelAxes) return blankChannelCounter();

  // MODEL: the LOWER of the two maturities governs. A pairing is only as
  // trustworthy as its weaker side - a mature attacking profile scored against
  // one match of conceding data is still one match of evidence.
  const maturity = Math.min(a.maturity ?? 1, b.maturity ?? 1);

  // Roles for A only - the factor scales A's attacking share, and B's
  // conceding share needs no personnel read.
  const rolesA = {};
  for (const p of ctx.playersByTeamId?.[teamA.id] || []) {
    const role = classifyRole(p, ctx);
    if (role) rolesA[p.id] = role;
  }

  const pairings = {};
  let weightedSum = 0;
  let totalWeight = 0;

  for (const key of Object.keys(CHANNEL_WEIGHTS)) {
    const attackShare  = a[key]?.for;
    const concedeShare = b[key]?.against;
    // Guarded even though hasChannelAxes implies both are numbers - a future
    // axis added to CHANNEL_WEIGHTS but not to buildChannelProfile would
    // otherwise silently score NaN.
    if (typeof attackShare !== 'number' || typeof concedeShare !== 'number') continue;

    const personnel = channelPersonnelFactor(
      ctx.playersByTeamId?.[teamA.id] || [], rolesA, key, ctx,
    );
    // MODEL: the factor scales the ATTACKING share only. B's conceding profile
    // describes how B leaks, which this week's availability in A's squad
    // cannot change.
    const edge = (attackShare * personnel) - concedeShare;
    const sd = CHANNEL_AXIS_POOLED_SD[key];
    const z = edge / sd;
    const value = clamp(0, 100, 50 + z * CHANNEL_SENSITIVITY);
    const weight = CHANNEL_WEIGHTS[key];

    // edge / sd / z / sensitivity are the working behind `value`, published so
    // the Matchup "i" panel shows the numbers the engine actually used - sd is
    // the live (possibly calibrated) pooled SD, which the UI cannot read back
    // reliably from config once applyChannelCalibration has run.
    pairings[key] = {
      value, weight, estimated: false, attackShare, concedeShare, personnel,
      edge, sd, z, sensitivity: CHANNEL_SENSITIVITY,
    };
    weightedSum += value * weight;
    totalWeight += weight;
  }

  if (totalWeight === 0) return blankChannelCounter();

  return {
    value: clamp(0, 100, weightedSum / totalWeight),
    // MODEL: thin is NOT estimated. `estimated` drops a metric out of the
    // composite entirely; maturity is what expresses "real but uncertain".
    // Conflating them would collapse the ramp back into the gate it replaced.
    estimated: false,
    maturity,
    pairings,
    mode: 'channel',
  };
}

/**
 * The empty channel result: correct shape, no numbers, no influence.
 *
 * @returns {{value: null, estimated: true, maturity: 0, pairings: Object,
 *            mode: 'channel'}}
 */
function blankChannelCounter() {
  const pairings = {};
  for (const key of Object.keys(CHANNEL_WEIGHTS)) {
    pairings[key] = {
      value: null, weight: CHANNEL_WEIGHTS[key], estimated: true,
      attackShare: null, concedeShare: null, personnel: null,
    };
  }
  return { value: null, estimated: true, maturity: 0, pairings, mode: 'channel' };
}

/**
 * How much of an axis's usual chain contribution is actually available this
 * week, as a multiplier on that axis's attacking share.
 *
 * MODEL: self-normalising - availability-weighted chain over total chain for
 * the SAME unit. No league constant is needed, and a team whose whole unit is
 * fit scores exactly 1.0 regardless of how good that unit is, so the factor
 * corrects for availability without smuggling in a second quality term.
 *
 * @param {Player[]} players            the team's squad
 * @param {Object<number,string>} roles playerId → role, from classifyTeamRoles
 * @param {string} axisKey              a key of CHANNEL_ROLE_AXES
 * @param {object} ctx                  buildScoreContext result
 * @returns {number}  CHANNEL_PERSONNEL_MIN–MAX; exactly 1 when there is not
 *                    enough data to judge. Direction: higher = more of the
 *                    unit available.
 */
export function channelPersonnelFactor(players, roles, axisKey, ctx) {
  const wanted = CHANNEL_ROLE_AXES[axisKey];
  const lookup = ctx?.understatPlayersByName;
  if (!wanted || !lookup || !players) return 1;

  let availableChain = 0;
  let totalChain = 0;
  for (const p of players) {
    if (!wanted.includes(roles?.[p.id])) continue;
    const key = (p.fullName || '').toLowerCase().trim();
    const sig = key ? buildRoleSignature(lookup[key]) : null;
    if (!sig) continue;

    const minutes = p.totals?.minutes ?? 0;
    const seasonChain = sig.chain90 * (minutes / 90);
    totalChain += seasonChain;

    // chanceOfPlayingNext is null for most players - FPL populates it only
    // when there is news, so null means "no doubt reported" (FEATURE_ENGINE
    // §7.3), never "no data".
    const availability = (p.chanceOfPlayingNext ?? 100) / 100;
    availableChain += seasonChain * availability;
  }

  if (totalChain <= 0) return 1;
  return clamp(CHANNEL_PERSONNEL_MIN, CHANNEL_PERSONNEL_MAX, availableChain / totalChain);
}

/**
 * Find the Understat match id for one FPL fixture.
 *
 * MODEL: matched by the two clubs' NAMES via canonicalClubKey, never by either
 * feed's numeric team ids - those are unrelated between the two sources (see
 * buildCounterSlugsByTeamId above, same reasoning). Home + away already
 * identify a meeting almost uniquely, since each pairing occurs once per venue
 * per season; kickoff time is a tiebreak and a sanity bound, so a rescheduled
 * fixture still resolves but a wrong season's record cannot.
 *
 * @param {object} fixture     normalised Fixture
 * @param {object} leagueXg    Understat league payload (needs datesData)
 * @param {Object<number,object>} teamsById
 * @returns {string|null}      Understat match id, or null when unmatched
 */
export function findUnderstatMatchId(fixture, leagueXg, teamsById) {
  const dates = leagueXg?.datesData;
  if (!fixture || !Array.isArray(dates)) return null;

  const home = teamsById?.[fixture.homeTeamId];
  const away = teamsById?.[fixture.awayTeamId];
  if (!home || !away) return null;

  const homeKey = canonicalClubKey(home.name);
  const awayKey = canonicalClubKey(away.name);
  const kickoffMs = fixture.kickoff ? Date.parse(fixture.kickoff) : NaN;
  const toleranceMs = UNDERSTAT_MATCH_DATE_TOLERANCE_DAYS * 24 * 60 * 60 * 1000;

  let bestId = null;
  let bestGap = Infinity;

  for (const d of dates) {
    if (!d?.h?.title || !d?.a?.title || !d?.id) continue;
    if (canonicalClubKey(d.h.title) !== homeKey) continue;
    if (canonicalClubKey(d.a.title) !== awayKey) continue;

    // Understat serves 'YYYY-MM-DD HH:MM:SS' in UTC, the same instant FPL's
    // ISO kickoff_time describes - so the two are directly comparable once
    // the space is turned into the ISO 'T' and the zone made explicit.
    const theirMs = Date.parse(String(d.datetime).replace(' ', 'T') + 'Z');
    const gap = (Number.isNaN(kickoffMs) || Number.isNaN(theirMs))
      ? 0
      : Math.abs(theirMs - kickoffMs);

    if (gap < bestGap) { bestGap = gap; bestId = String(d.id); }
  }

  return bestGap <= toleranceMs ? bestId : null;
}
