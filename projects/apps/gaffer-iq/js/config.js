/**
 * js/config.js
 * Layer: config (pure constants). No logic, no DOM, no network.
 * Single source of truth for every tunable number in the engine.
 * See FEATURE_ENGINE.md for the meaning and rationale of each constant.
 * Tuning the model = editing this file only; formulas never contain literals.
 */

// ─── §2  Base fixture difficulty ─────────────────────────────────────────────

// MODEL: base difficulty reads the OPPONENT's absolute strength, not the edge
// between the two sides. A strong club therefore posts the same high number in
// whoever's box it appears in - Man City are a hard fixture for Wolves and for
// Arsenal alike. See FEATURE_ENGINE.md §2.
//
// DIRECTION EXCEPTION: this is the one metric stored as "higher = HARDER for
// the team being scored", because the UI surfaces it directly as the opponent's
// strength. Every other sub-metric follows §1 rule 2 (higher = better for the
// team). engine/composite.js inverts this value before weighting it, so the
// composite still sees a higher-is-better number. Do not remove that invert().

// Weights for the opponent's attacking and defensive strength (must sum to 1).
export const W_OPP_ATTACK  = 0.5;
export const W_OPP_DEFENCE = 0.5;

// Normalisation bounds for the opponent's raw strength. FPL's strength_* fields
// sit roughly in the 1000–1400 band; re-calibrate once a season's spread is known.
export const OPP_STRENGTH_MIN = 1000;
export const OPP_STRENGTH_MAX = 1400;

// FPL's own 1–5 fixture difficulty, mapped onto the engine's 0–100 scale.
// Higher = HARDER, the same direction calcBaseDifficulty reports.
//
// This table used to be a FALLBACK, consulted only when FPL left the granular
// strength_attack/defence fields at 0. It is now the definition: calcBaseDifficulty
// reads nothing else. See FEATURE_ENGINE.md §2 for the reasoning - in short, a
// metric labelled "Base FPL Difficulty" should BE FPL's difficulty, and a 2/5
// fixture should read 30 on every card rather than a derived number that happens
// to land near it.
//
// Evenly spaced on purpose: the midpoint of each fifth of the range (1 → 10,
// 3 → 50, 5 → 90). The endpoints stop short of 0 and 100 because FPL's own scale
// has no "impossible" or "free" fixture, and an inverted 0 would read as a
// certainty the composite has no business expressing.
export const FDR_DIFFICULTY_VALUES = { 1: 10, 2: 30, 3: 50, 4: 70, 5: 90 };

// Where a fixture lands when FPL has published no FDR for it at all - neutral,
// and NOT flagged estimated, because baseDifficulty being always-available is
// what guarantees §8.3's confidence denominator is never zero.
export const FDR_MISSING_VALUE = 50;

// ─── §2.1  Premier League tenure (promoted-team awareness) ───────────────────

// How many seasons of top-flight history to consider. 15 covers 2011/12–2025/26.
export const PL_TENURE_LOOKBACK = 15;

// Per-season decay applied when weighting a club's PL presence, newest first.
// MODEL: a relegation last season says far more about a squad's current level
// than an absence eight years ago, so presence is recency-weighted rather than
// a flat count. 0.85 ⇒ the most recent season carries ~4.5x the weight of one
// eight seasons back.
export const TENURE_RECENCY_DECAY = 0.85;

// Maximum points deducted from an opponent's strength reading when that
// opponent has no recent top-flight history at all.
export const TENURE_MAX_PENALTY = 40;

// Exponent applied to the tenure deficit before scaling by TENURE_MAX_PENALTY.
// MODEL: makes the punishment curve, not ramp. A club with several consecutive
// recent PL seasons is established in practice even if it was in the Championship
// a decade ago - at 2.0 a 0.29 deficit (e.g. five straight seasons up) costs ~3
// points rather than ~12, while a genuine newcomer still takes the full 40.
// Raise toward 3.0 to spare part-tenured clubs further; 1.0 = linear.
export const TENURE_CURVE = 2.0;

// Hard lower bound for a tenure-penalised reading. The penalty can never drag a
// score below this, and never RAISES a score that already sits under it.
export const TENURE_FLOOR = 20;

// Clubs that contested each Premier League season, newest first. Used to derive
// a club's recency-weighted tenure - see engine/normalise.js → buildPlTenure.
// MODEL: keyed by club name rather than FPL team id, because ids are reassigned
// each season as clubs go up and down. Names are matched through
// TEAM_NAME_ALIASES so FPL's short forms ("Spurs", "Nott'm Forest") resolve.
// A club absent from every season here scores zero tenure - which is the
// correct reading for a genuine newcomer.
export const PL_SEASONS = {
  '2025/26': ['Arsenal', 'Aston Villa', 'Bournemouth', 'Brentford', 'Brighton & Hove Albion',
              'Burnley', 'Chelsea', 'Crystal Palace', 'Everton', 'Fulham', 'Leeds United',
              'Liverpool', 'Manchester City', 'Manchester United', 'Newcastle United',
              'Nottingham Forest', 'Sunderland', 'Tottenham Hotspur', 'West Ham United',
              'Wolverhampton Wanderers'],
  '2024/25': ['Arsenal', 'Aston Villa', 'Bournemouth', 'Brentford', 'Brighton & Hove Albion',
              'Chelsea', 'Crystal Palace', 'Everton', 'Fulham', 'Ipswich Town', 'Leicester City',
              'Liverpool', 'Manchester City', 'Manchester United', 'Newcastle United',
              'Nottingham Forest', 'Southampton', 'Tottenham Hotspur', 'West Ham United',
              'Wolverhampton Wanderers'],
  '2023/24': ['Arsenal', 'Aston Villa', 'Bournemouth', 'Brentford', 'Brighton & Hove Albion',
              'Burnley', 'Chelsea', 'Crystal Palace', 'Everton', 'Fulham', 'Liverpool',
              'Luton Town', 'Manchester City', 'Manchester United', 'Newcastle United',
              'Nottingham Forest', 'Sheffield United', 'Tottenham Hotspur', 'West Ham United',
              'Wolverhampton Wanderers'],
  '2022/23': ['Arsenal', 'Aston Villa', 'Bournemouth', 'Brentford', 'Brighton & Hove Albion',
              'Chelsea', 'Crystal Palace', 'Everton', 'Fulham', 'Leeds United', 'Leicester City',
              'Liverpool', 'Manchester City', 'Manchester United', 'Newcastle United',
              'Nottingham Forest', 'Southampton', 'Tottenham Hotspur', 'West Ham United',
              'Wolverhampton Wanderers'],
  '2021/22': ['Arsenal', 'Aston Villa', 'Brentford', 'Brighton & Hove Albion', 'Burnley',
              'Chelsea', 'Crystal Palace', 'Everton', 'Leeds United', 'Leicester City',
              'Liverpool', 'Manchester City', 'Manchester United', 'Newcastle United',
              'Norwich City', 'Southampton', 'Tottenham Hotspur', 'Watford', 'West Ham United',
              'Wolverhampton Wanderers'],
  '2020/21': ['Arsenal', 'Aston Villa', 'Brighton & Hove Albion', 'Burnley', 'Chelsea',
              'Crystal Palace', 'Everton', 'Fulham', 'Leeds United', 'Leicester City',
              'Liverpool', 'Manchester City', 'Manchester United', 'Newcastle United',
              'Sheffield United', 'Southampton', 'Tottenham Hotspur', 'West Bromwich Albion',
              'West Ham United', 'Wolverhampton Wanderers'],
  '2019/20': ['Arsenal', 'Aston Villa', 'Bournemouth', 'Brighton & Hove Albion', 'Burnley',
              'Chelsea', 'Crystal Palace', 'Everton', 'Leicester City', 'Liverpool',
              'Manchester City', 'Manchester United', 'Newcastle United', 'Norwich City',
              'Sheffield United', 'Southampton', 'Tottenham Hotspur', 'Watford',
              'West Ham United', 'Wolverhampton Wanderers'],
  '2018/19': ['Arsenal', 'Bournemouth', 'Brighton & Hove Albion', 'Burnley', 'Cardiff City',
              'Chelsea', 'Crystal Palace', 'Everton', 'Fulham', 'Huddersfield Town',
              'Leicester City', 'Liverpool', 'Manchester City', 'Manchester United',
              'Newcastle United', 'Southampton', 'Tottenham Hotspur', 'Watford',
              'West Ham United', 'Wolverhampton Wanderers'],
  '2017/18': ['Arsenal', 'Bournemouth', 'Brighton & Hove Albion', 'Burnley', 'Chelsea',
              'Crystal Palace', 'Everton', 'Huddersfield Town', 'Leicester City', 'Liverpool',
              'Manchester City', 'Manchester United', 'Newcastle United', 'Southampton',
              'Stoke City', 'Swansea City', 'Tottenham Hotspur', 'Watford',
              'West Bromwich Albion', 'West Ham United'],
  '2016/17': ['Arsenal', 'Bournemouth', 'Burnley', 'Chelsea', 'Crystal Palace', 'Everton',
              'Hull City', 'Leicester City', 'Liverpool', 'Manchester City',
              'Manchester United', 'Middlesbrough', 'Southampton', 'Stoke City', 'Sunderland',
              'Swansea City', 'Tottenham Hotspur', 'Watford', 'West Bromwich Albion',
              'West Ham United'],
  '2015/16': ['Arsenal', 'Aston Villa', 'Bournemouth', 'Chelsea', 'Crystal Palace', 'Everton',
              'Leicester City', 'Liverpool', 'Manchester City', 'Manchester United',
              'Newcastle United', 'Norwich City', 'Southampton', 'Stoke City', 'Sunderland',
              'Swansea City', 'Tottenham Hotspur', 'Watford', 'West Bromwich Albion',
              'West Ham United'],
  '2014/15': ['Arsenal', 'Aston Villa', 'Burnley', 'Chelsea', 'Crystal Palace', 'Everton',
              'Hull City', 'Leicester City', 'Liverpool', 'Manchester City',
              'Manchester United', 'Newcastle United', 'Queens Park Rangers', 'Southampton',
              'Stoke City', 'Sunderland', 'Swansea City', 'Tottenham Hotspur',
              'West Bromwich Albion', 'West Ham United'],
  '2013/14': ['Arsenal', 'Aston Villa', 'Cardiff City', 'Chelsea', 'Crystal Palace', 'Everton',
              'Fulham', 'Hull City', 'Liverpool', 'Manchester City', 'Manchester United',
              'Newcastle United', 'Norwich City', 'Southampton', 'Stoke City', 'Sunderland',
              'Swansea City', 'Tottenham Hotspur', 'West Bromwich Albion', 'West Ham United'],
  '2012/13': ['Arsenal', 'Aston Villa', 'Chelsea', 'Everton', 'Fulham', 'Liverpool',
              'Manchester City', 'Manchester United', 'Newcastle United', 'Norwich City',
              'Queens Park Rangers', 'Reading', 'Southampton', 'Stoke City', 'Sunderland',
              'Swansea City', 'Tottenham Hotspur', 'West Bromwich Albion', 'West Ham United',
              'Wigan Athletic'],
  '2011/12': ['Arsenal', 'Aston Villa', 'Blackburn Rovers', 'Bolton Wanderers', 'Chelsea',
              'Everton', 'Fulham', 'Liverpool', 'Manchester City', 'Manchester United',
              'Newcastle United', 'Norwich City', 'Queens Park Rangers', 'Stoke City',
              'Sunderland', 'Swansea City', 'Tottenham Hotspur', 'West Bromwich Albion',
              'Wigan Athletic', 'Wolverhampton Wanderers'],
};

// FPL name / short-name variants → the canonical club name used in PL_SEASONS.
// Keys are compared after normalisation (lowercased, non-alphanumerics stripped),
// so "Nott'm Forest", "nottm forest" and "NFO" all resolve to the same entry.
// MODEL: an explicit alias table beats fuzzy matching, which fails exactly on
// the clubs whose short name diverges most from their full name (Spurs ↔
// Tottenham, Man Utd ↔ Manchester United). Also the join key for matching
// Understat teams by name (engine/style.js, via canonicalClubKey below) -
// same table, same resolver, both call sites need the exact same aliases.
export const TEAM_NAME_ALIASES = {
  // FPL `name` short forms
  'man city':        'Manchester City',
  'man utd':         'Manchester United',
  'spurs':           'Tottenham Hotspur',
  // Understat's team.title uses this short form (not 'Spurs') - verified live
  // against getLeagueData/EPL/2025.
  'tottenham':       'Tottenham Hotspur',
  'nottm forest':    'Nottingham Forest',
  'newcastle':       'Newcastle United',
  'brighton':        'Brighton & Hove Albion',
  'leeds':           'Leeds United',
  'leicester':       'Leicester City',
  'norwich':         'Norwich City',
  'ipswich':         'Ipswich Town',
  // Understat says 'Coventry', FPL says 'Coventry City'. Missing this entry
  // left Coventry the ONE club in the league that never resolved to an
  // Understat slug, so it silently ran a tier below every other club in the
  // counter-matchup engine (the then buildUnderstatSlugsByTeamId mapped 19 of 20).
  'coventry':        'Coventry City',
  'luton':           'Luton Town',
  'hull':            'Hull City',
  'cardiff':         'Cardiff City',
  'stoke':           'Stoke City',
  'swansea':         'Swansea City',
  'west brom':       'West Bromwich Albion',
  'west ham':        'West Ham United',
  'wolves':          'Wolverhampton Wanderers',
  'sheffield utd':   'Sheffield United',
  'qpr':             'Queens Park Rangers',
  'huddersfield':    'Huddersfield Town',
  'blackburn':       'Blackburn Rovers',
  'bolton':          'Bolton Wanderers',
  'wigan':           'Wigan Athletic',
  // FPL `shortName` codes - the fallback join key
  'mci': 'Manchester City',        'mun': 'Manchester United',
  'tot': 'Tottenham Hotspur',      'nfo': 'Nottingham Forest',
  'new': 'Newcastle United',       'bha': 'Brighton & Hove Albion',
  'lee': 'Leeds United',           'lei': 'Leicester City',
  'nor': 'Norwich City',           'ips': 'Ipswich Town',
  'lut': 'Luton Town',             'hul': 'Hull City',
  'cov': 'Coventry City',          'car': 'Cardiff City',
  'stk': 'Stoke City',
  'swa': 'Swansea City',           'wba': 'West Bromwich Albion',
  'whu': 'West Ham United',        'wol': 'Wolverhampton Wanderers',
  'shu': 'Sheffield United',       'qpr': 'Queens Park Rangers',
  'hud': 'Huddersfield Town',      'blb': 'Blackburn Rovers',
  'bol': 'Bolton Wanderers',       'wig': 'Wigan Athletic',
  'ars': 'Arsenal',                'avl': 'Aston Villa',
  'bou': 'Bournemouth',            'bre': 'Brentford',
  'bur': 'Burnley',                'che': 'Chelsea',
  'cry': 'Crystal Palace',         'eve': 'Everton',
  'ful': 'Fulham',                 'liv': 'Liverpool',
  'sou': 'Southampton',            'sun': 'Sunderland',
  'wat': 'Watford',                'mid': 'Middlesbrough',
  'rea': 'Reading',
};

// Display-name correction, applied to the CURRENT season's Team.name in
// normaliseTeam (engine/normalise.js) - NOT a join key like the alias table
// above, and deliberately not merged into it: TEAM_NAME_ALIASES exists so two
// differently-abbreviated sources resolve to the same club, and every entry
// there is compared post-normalisation (canonicalClubKey), so its spelling
// never reaches the screen. This table is the opposite direction - it exists
// purely because bootstrap-static's own `name` field is what every view
// renders, and for Nottingham Forest that field is the abbreviation
// "Nott'm Forest" rather than the club's actual name. Keyed by the raw FPL
// name so a season where FPL itself starts writing it out drops the override
// automatically rather than double-correcting it.
export const TEAM_DISPLAY_NAME_OVERRIDES = {
  "Nott'm Forest": 'Nottingham Forest',
};

// ─── §3  Home/away split performance ─────────────────────────────────────────

// Weights for points-per-game and goal-difference in the venue score (sum to 1).
// Still consulted for other venue-aware reads; calcHomeAwaySplit itself no
// longer uses W_GD (see below) - it compares home vs away PPG only.
export const W_PPG = 0.7;
export const W_GD  = 0.3;

// Below this many games at EITHER venue, calcHomeAwaySplit returns a flat
// neutral 50, flagged estimated: true. This is a hard cutoff, not a blend -
// correcting a stale comment here that previously claimed a blend with the
// FPL-strength prior; no such blend exists anywhere in this file. The hard
// cutoff matches every other thin-sample guard in the engine (calcTeamForm,
// calcFixtureHistory: "< 2 meetings → neutral 50, flagged").
export const MIN_VENUE_GAMES = 4;

// How many of a team's most recent PL matches calcHomeAwaySplit's rolling
// window covers - a full season's worth, so it reads as "this season, topped
// up with last season's tail" for most of the year rather than resetting to
// nothing every August. Sourced from Understat (real cross-season match
// history: h_a, scored, missed, date - see engine/fixtures.js), NOT
// ctx.playedFixtures, which only ever holds the current season. Falls back to
// current-season-only (the FPL-fixtures path) when Understat data is
// unavailable for a team (promoted sides, or an Understat outage).
export const VENUE_ROLLING_GAMES = 38;

// Scales calcVenueEffect's combined home/away-sensitivity magnitude (0-100)
// into a composite-scale boost/penalty. At the ceiling (both teams maximally
// venue-sensitive, combinedMagnitude=100) this caps the swing at 50 points on
// either side of the neutral 50 that calcVenueEffect's boost/penalty is
// applied against - i.e. the full 0-100 range is reachable.
// MODEL: doubled 0.25 -> 0.5. In practice combinedMagnitude rarely nears the
// ceiling, so observed values were clustering in ~50-75 (home) / ~25-50
// (away) - the metric read as "always mild" even when it was near its own
// max. Doubling stretches that observed range out to the full 0-100 (e.g. an
// old reading of 68 becomes 86) without changing what drives it - this stays
// a linear rescale, and homeAway is still only WEIGHTS.homeAway (0.10) of
// the composite, so the wider spread doesn't change how much it can swing
// the final score, just how clearly it reads on the card.
export const W_VENUE_EFFECT = 0.5;

// ─── §4  Fixture history / head-to-head ──────────────────────────────────────

// Maximum prior meetings to include in the H2H calculation. Sourced from
// cross-season Understat fixture lists (UNDERSTAT_SEASON/PREV_SEASON and
// UNDERSTAT_HISTORY_SEASONS below - see engine/fixtures.js
// calcFixtureHistory), falling back to this-season FPL fixtures when Understat
// has no match for either team.
//
// This used to be a description of the data rather than a choice: with four
// seasons loaded, two clubs meeting twice a season topped out at ~8 meetings
// anyway, so N_H2H=8 never actually bound. The fetch window is six seasons now
// (deepened for the Fixtures tab's H2H view - H2H_MEETING_WINDOW), which puts
// ~12 within reach and makes this a REAL cap.
//
// Kept at 8 deliberately, and deliberately NOT tied to H2H_MEETING_WINDOW: the
// view is a record you read, this is a predictive nudge you weight. A meeting
// five years old is a different squad, a different manager and often a
// different division - worth showing, not worth scoring on.
export const N_H2H = 8;

// ─── §5  Team form ────────────────────────────────────────────────────────────

// Rolling window (gameweeks) for team form.
export const FORM_WINDOW_GWS = 5;

// Exponential decay applied per gameweek back in the form window.
// 1.0 = flat average; lower = heavier recency weighting.
export const RECENCY_DECAY = 0.85;

// Weight of the underlying-performance overlay blended into rawForm - xG
// difference where Understat has the match, else actual goal difference for
// that one match (engine/form.js, buildXgIndex). Opponent-adjustment on this
// term is symmetric rather than one-directional like points: a good
// performance is scaled up against a strong opponent; a bad one is scaled
// MORE negative against a weak opponent instead - losing badly to a
// relegation side is a worse signal than losing the same way to a
// contender. Renamed from W_FORM_GD when the overlay switched from raw goal
// difference to xG-difference-with-GD-fallback.
export const W_FORM_PERFORMANCE = 0.2;

// Fallback league-average strength used in opponent-quality adjustment before
// bootstrap data has loaded. FPL priors cluster roughly 1000–1400.
export const LEAGUE_AVG_STRENGTH = 1150;

// ─── §6  Team style profiling ─────────────────────────────────────────────────

// Declarative interaction rules for calcStyleClash (engine/style.js).
//
// Each rule contributes  sign * magnitude * aDev * bDev  to team A's style
// delta, where aDev = (A[axisA] - 50) / 50 and bDev = (B[axisB] - 50) / 50,
// each in -1..+1. The product is SIGNED - all four quadrants are meaningful,
// which is the whole point: a style is not merely "active or not", it is an
// exposure that cuts both ways. A high press is an asset against a side that
// cannot play out and a liability against one that can, and only a signed
// product can say both. (The pre-Phase-3B rules used a co-activation product
// clamped at zero, which could only ever express "both teams high on their
// axis" and silently discarded every mismatch - the exact situations a style
// clash is supposed to detect.)
//
// AXES ARE STYLE, NOT QUALITY. Every axis below is deliberately chosen to be
// roughly orthogonal to how *good* a team is: a mid-table side can press as
// hard as a title contender. Quality already enters the composite through
// baseDifficulty (0.30) and teamForm (0.16) - a style rule built on xG-quality
// axes would just re-weight team strength under a different name.
//
// See FEATURE_ENGINE.md §6.2 for the per-quadrant reading of each rule.
export const STYLE_RULES = [
  // A presses high; B's ability to play out from the back decides whether that
  // press is a weapon or a liability.
  //   A presses / B poor under pressure  → turnovers in dangerous areas   (+)
  //   A presses / B press-resistant      → the press is played through    (−)
  //   A sits off / B press-resistant     → the standard way to smother a
  //                                        possession side                (+)
  //   A sits off / B poor under pressure → A declines the obvious route
  //                                        to hurt them                   (−)
  { axisA: 'pressIntensity', axisB: 'buildUpControl', sign: -1, magnitude: 12 },

  // A plays direct / in transition; B's press height sets how much grass sits
  // behind B's defensive line. A high press is mechanically a high line - you
  // cannot press the ball 60 yards from your own goal with a deep block.
  //   A direct / B high press → the ball in behind, the classic counter   (+)
  //   A direct / B deep block → direct balls into a packed penalty area   (−)
  //   A patient / B high press → A gets pinned trying to play out          (−)
  //   A patient / B deep block → no press to beat, A builds freely         (+)
  { axisA: 'transitionDirectness', axisB: 'pressIntensity', sign: 1, magnitude: 10 },

  // A relies on sustained territory; B's compactness near its own box decides
  // whether that territory converts into real chances.
  //   A territorial / B compact → possession without penetration          (−)
  //   A territorial / B open    → repeatedly played through               (+)
  //   A not territorial / B compact → B's main defensive strength is idle  (+)
  //   A not territorial / B open    → A cannot exploit the openness        (−)
  { axisA: 'territorialThreat', axisB: 'defensiveCompactness', sign: -1, magnitude: 8 },
];

// Anchors used to normalise the three Phase-1 style-profile axes from raw
// per-game values to 0–100. Tuned to typical PL distributions; replaced with
// real xG/pressing data in Phase 3 (FEATURE_ENGINE.md §6).
export const STYLE_ANCHORS = {
  attackDirectness: { min: 0.5, max: 2.5 },   // goals-for per game
  defensiveHeight:  { min: 0.0, max: 0.5 },   // clean-sheet rate
  tempo:            { min: 1.5, max: 3.5 },   // total goals per game (for + against)
};

// ─── §7.1  Player form ────────────────────────────────────────────────────────

// Rolling window (gameweeks) for player form.
export const PLAYER_FORM_GWS = 5;

// Weights for the three components of playerForm (must sum to 1).
export const W_RETURNS    = 0.5;   // per-90 actual returns
export const W_MINUTES    = 0.3;   // minutes security (nailed-on starter?)
export const W_UNDERLYING = 0.2;   // xG+xA underlying overlay

// Multiplier applied to a player's form score when flagged injured or doubtful.
// MODEL: a player who might not play is near-useless in FPL regardless of form.
export const AVAIL_PENALTY = 0.4;

// Position-relative anchors for normalising per-90 returns inside calcPlayerForm.
// MODEL: rough PL distributions - Phase 3 replaces these with position-relative
// league percentiles once xG/role data lands.
export const PLAYER_PER90_ANCHORS = {
  attack:  { min: 2, max: 10 },   // FWD/MID per-90 points: ~2 = poor, ~10 = elite
  defence: { min: 1, max:  7 },   // DEF/GKP per-90 points
};

// Position-relative anchors for the (xG + xA) per-90 overlay inside calcPlayerForm.
export const PLAYER_XG_ANCHORS = {
  attack:  { min: 0.1, max: 1.2 },
  defence: { min: 0.0, max: 0.5 },
};

// Season length in gameweeks. Used as the denominator in season-level fallbacks
// (e.g. minutesSecurity when per-GW history isn't loaded yet).
export const SEASON_GWS = 38;

// ─── §7.2  Position counter-matchup ──────────────────────────────────────────

// Scales the pairingEdge (form gap between attacking and defensive unit) into
// the 0–100 score centred at 50. Default: a 20-point form gap moves the score ±20.
export const COUNTER_SENSITIVITY = 1.0;

// Relative importance of each position pairing; normalised inside engine/counter.js.
// Used as the FALLBACK grouping (element_type only) when ICT data is missing for
// either side - engine flags the result estimated:true in that case.
export const PAIRING_WEIGHTS = {
  fwdVsCb:     1.0,   // strikers vs centre-backs - primary scoring threat
  wideMidVsFb: 0.6,   // wide mids / wingers vs full-backs
  camVsCbMid:  0.4,   // central attacking mids vs CBs + defensive mids
};

// Phase 3C refinement: role-based pairings, used by calcCounterMatchup whenever
// classifyRole succeeds (ICT data present). See FEATURE_ENGINE.md §7.2 and
// engine/counter.js. Weights mirror PAIRING_WEIGHTS' ordering of importance:
// the central scoring threat (ST/SS vs CB) carries the largest weight, the wide
// matchup is secondary, and the central-creative-vs-shield interaction is the
// smallest of the three.
export const ROLE_PAIRING_WEIGHTS = {
  stVsCb:    1.0,   // ST / SS (forwards) vs CBs - primary scoring threat
  wmVsFb:    0.6,   // wide MIDs / wingers vs full-backs - wide matchup
  cmVsCbDm:  0.5,   // CM / SS (central creative) vs CBs + defensive MIDs
};

// Classification thresholds for classifyRole(player) in engine/counter.js.
// MODEL: ratios of a player's own ICT components are season-stable; absolute
// totals grow through the season. Thresholds tuned to PL distributions - see
// FEATURE_ENGINE.md §7.2.
export const ROLE_CLASSIFY_THRESHOLDS = {
  // DEF: a fullback shows higher threat share than a centre-back because
  // FBs get into the final third and produce shots/crosses.
  defThreatShare: 0.30,
  // MID: a high threat share marks a wide attacker / SS-style mid.
  midWmThreatShare: 0.40,
  // MID: a DM is influence-led with low creativity (defensive/recovery work).
  midDmInfluenceShare: 0.40,
  midDmCreativityShareMax: 0.30,
  // FWD: a deep-lying forward / SS shows a higher creativity share than a pure ST.
  fwdSsCreativityShare: 0.30,
};

// Classification thresholds for classifyRoleFromSignature(position, sig) in
// engine/counter.js - the Understat-chain replacement for the ICT-share
// thresholds above (which remain as the per-player fallback).
//
// MODEL: derived from the 2025 season, 139 DEF / 153 MID / 24 FWD with at
// least 900 minutes. Spot-checked groups: FB = Robertson, Muñoz, Bradley,
// Dalot, Wan-Bissaka, Spence; DM = Xhaka, Ward-Prowse, Baleba, Ampadu;
// WM = Saka, Gordon, Mbeumo, Semenyo; SS = Welbeck, Solanke, Delap.
// See the design spec §4 for the full derivation.
export const ROLE_SIGNATURE_THRESHOLDS = {
  // DEF: a fullback is BOTH shallower than a centre-back (more final-third
  // involvement) AND a creator rather than a finisher. Both conditions are
  // required - a set-piece CB satisfies the first alone.
  defFbBuildupShareMax: 0.82,
  defFbCreateBiasMin:   0.50,
  // MID: a winger / inside-forward is a primary shot threat. Tested first
  // because it is the most decisive signal.
  midWmNpxg90Min:       0.22,
  // MID: a #6 is almost pure build-up.
  midDmBuildupShareMin: 0.78,
  // FWD: a shadow striker drops into pockets, so more of their involvement
  // sits before the final action than an out-and-out striker's.
  fwdSsBuildupShareMin: 0.30,
};

// Minimum evidence before a chain signature is trusted over the ICT fallback.
// MODEL: the thresholds above were derived on 900+ minute players; 450 (five
// full matches) is the in-season floor at which the ratios have stabilised
// enough to beat ICT. Below either bar, classifyRole falls back.
export const ROLE_SIGNATURE_MIN_MINUTES = 450;
export const ROLE_SIGNATURE_MIN_CHAIN   = 0.5;

// Share of a team's outfield MINUTES that must be covered by a chain signature
// before the role grouping is treated as fully data-backed.
// MODEL: replaces Phase 3C's fail-closed 90% player-count bar. That bar existed
// because mixing refined and unrefined players understates whichever side has
// worse coverage - but that reasoning applies to mixing TAXONOMIES, and chain
// and ICT emit the same eight labels from different evidence. Minutes-weighted
// rather than headcount so a fringe squad player can't drag a team below the
// bar. Below this share the roles are still used, just flagged estimated.
export const ROLE_CHAIN_COVERAGE_MIN = 0.75;

// Anchors for the counter-matchup fallback used when player-level form is missing
// (no element-summary loaded yet). Maps (team-A attack − team-B defence) from the
// FPL strength priors to a 0–100 pairing score, centred so the league-average gap
// lands near 50. Same scale family as OPP_STRENGTH_MIN/MAX but tighter (strength
// priors compress for the average-team attack-vs-defence spread).
export const COUNTER_FALLBACK_EDGE = { min: -300, max: 300 };

// Anchors mapping a unit's minutes-weighted mean xGChain per 90 onto 0–100,
// so the chain read of an attacking unit is on the same scale as the
// calcPlayerForm read it replaces.
// MODEL: 2025 season per-90 chain distribution - defenders p10 0.165 / p90
// 0.503, midfielders p10 0.272 / p90 0.751, forwards p10 0.358 / p90 0.783.
// A single pair of anchors spanning 0.15–0.80 covers every attacking unit
// without needing per-role scales; units below 0.15 are fringe-squad noise.
export const CHAIN_UNIT_ANCHORS = { min: 0.15, max: 0.80 };

// How the combined Counter-Matchup score (engine/counter.js →
// calcCombinedCounterMatchup) blends a team's Attacking Counters (its attack
// vs the opponent's defence) with its Defending Counters (its defence vs the
// opponent's attack, via calcCounterMatchupMirrored). MODEL: even 50/50 split
// - a team's counter-matchup quality is exactly as much about resisting the
// opponent's attack as it is about beating their defence, and neither one is
// a more "primary" read than the other. Must sum to 1.00. See FEATURE_ENGINE.md §7.2.
export const COUNTER_ATTACK_WEIGHT  = 0.5;
export const COUNTER_DEFENCE_WEIGHT = 0.5;

// How far the fixture-level Counter-Matchup score is pushed from level (50)
// after that blend: score = 50 + STRETCH * (blend - 50). MODEL: 3.5 multiplies
// the distance by three and a half, so a 53/47 blend reads 60.5/39.5 and 60/40
// reads 85/15. It is set against CHANNEL_SENSITIVITY = 10, which keeps each
// donut soft: the two multiply, so the net lift on the metric versus the old
// 14-sensitivity, no-stretch model is 3.5 x 10/14 = 2.5x. A blend about 14.3 or
// more from level (50 / 3.5) saturates at 0/100. It stays zero-sum (the stretch
// is symmetric about 50, clamping included).
// Applied ONLY to the combined metric the composite weights. The pairings and
// their donuts, and the per-player counter edges, read the unstretched values,
// so the donut arithmetic is untouched: this raises the metric's collective
// pull on the fixture score without changing any pairing score.
export const COUNTER_MATCHUP_STRETCH = 3.5;

// ─── Channel counter-matchup (Understat team statistics) ────────────────────
// Three INDEPENDENT partitions of the same shots - not one partition of
// threat. An open-play axis is deliberately absent: openPlayShare is
// identically 1 − setPieceShare, so it carries no extra information.
//
// MODEL: measured across all 20 clubs, 2025 season. Largest pairwise
// correlation among attacking profiles is corr(box, fast) = +0.334; among
// defensive profiles corr(setPiece, fast) = −0.161. The axes are
// near-independent, so none needs collapsing into another.

// Pooled standard deviation of (attacking share − conceding share) per axis,
// used to z-score each edge so all three contribute on a common scale.
// MODEL: sqrt(sd_for² + sd_against²) from the 2025 league distribution -
// setPiece 0.0555/0.0410, box 0.0170/0.0091, fast 0.0229/0.0263.
export const CHANNEL_AXIS_POOLED_SD = {
  setPieceThreat: 0.0690,
  wideTransition: 0.0348,
  boxThreat:      0.0193,
};

// MODEL: weighted by discriminating power and novelty, not intuition.
// setPiece has the widest league spread (0.170–0.370) and is the ONLY axis on
// which the composite currently carries no signal at all. box has the
// narrowest spread (0.884–0.937) and the strongest residual quality confound
// (corr with npxG volume +0.408), so it is weighted least.
export const CHANNEL_WEIGHTS = {
  setPieceThreat: 0.50,
  wideTransition: 0.30,
  boxThreat:      0.20,
};

// Points per pooled standard deviation of axis edge.
// MODEL: 10 puts a 2-SD mismatch at ±20 points. Lowered from 14 (±28) to damp
// the channel tier: at 14 a lopsided matchup pushed axis scores to the extremes
// too readily, so the Counter-Matchup wheel read as more decisive than the
// underlying shot-share edges justify.
export const CHANNEL_SENSITIVITY = 10;

// Shots in a team's situation partition at which its channel profile is
// considered fully mature - the TOP of the maturity ramp, not an on/off bar.
// Matches a team must have played before its channel profile carries full
// weight in the composite. Below this the profile still scores - it is a ramp,
// not a gate - it simply carries proportionally less (see maturity in
// engine/channel.js and the maturity-weighted blend in engine/composite.js).
// Gating instead of scaling threw the signal away entirely until ~GW10, which
// cost a quarter of the season on the very thing this feature exists to provide.
//
// MODEL (revised): this counts MATCHES, replacing a shot-count threshold of 120
// (~9–13 matches depending on the side). The shot count was the tighter reading
// - what makes a share stable is the number of events in its thinnest bucket,
// and shot volume varies by ~67% across the league (measured on a completed
// season: Man City reached 120 shots in 7.7 matches, Burnley in 12.8). It was
// dropped anyway:
//
//   - The correction is small exactly where it matters. The gap between the two
//     readings is a point or two of a 0.25-weight metric - well under half a
//     composite point, invisible on the card.
//   - The cost was legibility, which is not small. A shot-driven counter ticks
//     0, 1 or 2 in a given week and needs a "matches' WORTH of shot data, not
//     matches played" caveat to be read at all. One per match, full at ten,
//     needs no caveat.
//
// Ten also matches the horizon the app plans over, so "fully mature" lands where
// a user is already looking.
export const CHANNEL_MATURITY_FULL_MATCHES = 10;

// Which roles supply each channel axis, for personnel weighting.
// MODEL: the axes are shot-partition shares of a SEASON, so they cannot react
// to an injury. Scaling the attacking share by how much of the relevant unit
// is actually available makes a season aggregate respond to this week's squad.
export const CHANNEL_ROLE_AXES = {
  boxThreat:      ['ST', 'SS'],
  wideTransition: ['WM', 'FB'],
  // MODEL: set pieces are attacked by the aerial targets, not the whole XI -
  // weighting by all eleven would make the factor a constant.
  setPieceThreat: ['CB', 'ST', 'SS'],
};

// Bounds on the personnel factor. MODEL: deliberately narrow. The factor
// corrects a season profile for this week's availability; it is not a second
// quality term, and an unbounded ratio would let one missing player swamp the
// axis edge it multiplies.
export const CHANNEL_PERSONNEL_MIN = 0.80;
export const CHANNEL_PERSONNEL_MAX = 1.20;

// ─── §8  Composite matchup score ─────────────────────────────────────────────

// Weights for all sub-metrics. Must sum to 1.00.
// See FEATURE_ENGINE.md §8.1 for the rationale behind each weight.
// MODEL: styleClash weight raised from 0.07 to 0.12 - now backed by real
// Understat xG data (Phase 3A).
// MODEL: baseDifficulty raised 0.25 → 0.33. Opponent quality is the single most
// dependable signal available (never estimated, present from day one), and the
// composite was under-weighting it relative to how much it actually decides
// results. The other five weights were scaled down proportionally (×0.67/0.75)
// so the total still lands on exactly 1.00 and their relative ordering is
// unchanged. Pairs with the stacking penalty below: a bigger base weight alone
// would make a favourite's score nearly immovable, which is why the conditional
// term exists. See FEATURE_ENGINE.md §8.1.
// MODEL: counterMatchup raised 0.22 → 0.28. It used to reflect ONLY a team's
// attack vs the opponent's defence - a team's own defensive quality against
// THIS opponent's attack earned no direct credit on its own card, only an
// indirect, heavily-diluted one via the opponent's raw score in the §8.7
// relative step. Now that the metric blends both pairings (§7.2), it carries
// twice the underlying signal it used to, so its weight was raised to match -
// otherwise a genuinely elite defence (e.g. a title-contender with a merely
// "mid" attack) would still barely register on its own composite. The other
// four non-baseDifficulty weights were trimmed to compensate (baseDifficulty
// itself also trimmed slightly), preserving relative ordering, so the total
// still lands on exactly 1.00. See FEATURE_ENGINE.md §7.2 and §8.1.
// MODEL: rebalanced again - counterMatchup 0.28→0.20, history 0.03→0.15
// (raised to parity with teamForm now that §4's calcFixtureHistory draws on
// real cross-season Understat data instead of this-season-only FPL fixtures
// - no longer thin enough to justify a token weight), homeAway 0.13→0.10.
// baseDifficulty/styleClash unchanged. Still sums to 1.00. See FEATURE_ENGINE.md §8.1.
// MODEL: homeAway 0.10→0.05, baseDifficulty 0.30→0.35. The freed 5 points
// moved straight onto baseDifficulty rather than being spread around - it's
// the one weight that's never estimated (§8.3), so it's the safest place to
// bank a cut from a metric that was reading noisier than the others wanted
// it to be. Still sums to 1.00. See FEATURE_ENGINE.md §8.1.
// MODEL: styleClash REMOVED and its 0.10 redistributed, together with 0.05 off
// history. Three reasons it went, in order of weight:
//   1. It substantially restated counterMatchup. Two of its three rules
//      (directness × their press, territory × their compactness) describe the
//      same interaction §7.2 already reads from real shot situations and
//      locations, at double the weight. Two correlated weak predictors are
//      worse than one - the shared noise gets counted twice while the
//      dependable metrics are diluted.
//   2. Season-aggregate style is not a stable team property. PPDA is a
//      per-opponent game-plan decision, not a trait; averaging it across a
//      season and applying it to one fixture assumes an exogeneity football
//      does not have.
//   3. Observed spread was ~45–55, so at 0.10 it moved the composite by ~±0.5
//      points. Too small to change a decision, large enough to add noise when
//      the mechanism reads a fixture wrong.
// history 0.15→0.10: it is not opponent-quality-adjusted (unlike teamForm), so
// a lopsided H2H record largely restates who has been the better side - which
// baseDifficulty and teamForm already say from far larger samples. Its earlier
// raise to 0.15 reasoned from better DATA (cross-season Understat) to a bigger
// EFFECT; better data narrows the error bars on a near-zero signal, it does not
// enlarge it. Kept non-zero: it is the one cheap pairing-specific read.
// The freed 0.15 split evenly three ways - counterMatchup because it inherits
// styleClash's job with better evidence and is what makes this score differ from
// FPL's FDR at all; teamForm because it corrects baseDifficulty's preseason-seeded
// priors in-season, so it captures what the biggest metric structurally cannot;
// baseDifficulty because it is the only metric that is never estimated.
// Still sums to 1.00. See FEATURE_ENGINE.md §6 and §8.1.
// MODEL: homeAway RESTORED at 0.05 (back from counterMatchup), now backed by
// calcVenueStrengthModifier's plain symmetric-diff model (engine/fixtures.js)
// rather than the earlier league-normalised, weighted calcVenueEffect. FPL's
// own base FDR already factors venue into its rating to some degree, so this
// metric still overlaps baseDifficulty rather than reading something wholly
// independent - kept deliberately small (0.05) for that reason.
export const WEIGHTS = {
  baseDifficulty: 0.40,   // FPL's own 1–5 FDR - always available, the dependable floor
  counterMatchup: 0.25,   // attacking AND defending pairings blended (§7.2)
  teamForm:       0.20,   // recent trajectory, opponent-quality adjusted
  history:        0.10,   // H2H nudge - small on purpose, see the note above
  homeAway:       0.05,   // venue performance this season - see MODEL note above
  // styleClash:  0.10,   // REMOVED - see reasons 1–3 above. engine/style.js and
  //                      // its STYLE_RULES stay in the tree, unwired, so this is
  //                      // one weight and a handful of call sites to restore.
};

// ─── §8.6  Stacking penalty (conditional interaction across sub-metrics) ─────

// MODEL: a plain weighted sum degrades LINEARLY - the first poor secondary
// metric costs a favourite exactly as much as the third does. Real fixtures do
// not behave that way. A side facing a weak opponent still has a good chance if
// only one thing is against them; they genuinely lose that chance when a poor
// venue record, poor form AND a losing counter-matchup arrive together. These
// three constants encode that asymmetry so the composite stays resilient to a
// single dip but tips sharply once several stack up.
// See FEATURE_ENGINE.md §8.6.

// Value a secondary metric must fall BELOW before it counts as unfavourable.
// MODEL: deliberately under 50, because every estimated sub-metric falls back to
// exactly 50 (§8.3). A pivot at or above 50 would penalise the entire league
// whenever data is thin - which is most of pre-season.
export const STACK_PIVOT = 45;

// Exponent applied to the 0–1 stack index before scaling by STACK_MAX_PENALTY.
// MODEL: the exponent IS the mechanism. Above 1 it makes the punishment curve
// rather than ramp, so one unfavourable metric barely registers while three
// compound sharply. 2.0 gives a ~9.8x penalty ratio between the three-bad and
// one-bad cases. Same exponent and same reasoning as TENURE_CURVE (§2.1) -
// the engine keeps one idiom for "punish genuine stacking, not single dips".
// Lower toward 1.0 to make secondary metrics bite earlier and more linearly.
export const STACK_CURVE = 2.0;

// Maximum points deductible, reached only when every non-estimated secondary
// metric sits at 0. MODEL: sized to move a score a full band or more in a
// genuine collapse while leaving mild, widespread mediocrity almost free -
// all five secondaries at 40 (just under the pivot) costs ~0.6 points.
export const STACK_MAX_PENALTY = 45;

// ─── §8.7  Relative (zero-sum) composite ─────────────────────────────────────

// MODEL: every sub-metric above (baseDifficulty, teamForm, homeAway, styleClash,
// counterMatchup, history) is computed independently per team against a fixed
// scale - nothing compares team A's read to team B's. Two strong teams both
// read as "facing a tough opponent" and both get punished for it; two weak
// teams both read as "facing a soft opponent" and both get rewarded - despite
// neither pairing having a real edge. scoreFixture corrects this in one final
// step: each team's pre-relative composite (everything above, unchanged) is
// compared against the SAME fixture's opponent read, and the final value is
// derived from their signed difference so the two teams' totals are guaranteed
// to sum to exactly 100 - see FEATURE_ENGINE.md §8.7.
//
// MODEL: 0.5 is not an arbitrary softening constant - at exactly 0.5, a raw
// edge spanning the full possible range (-100 to +100, i.e. one side reads 100
// and the other 0) maps to the full output range (0 to 100) with the clamp
// never engaging before the mathematical extremes. Raising this above 0.5
// would make smaller real edges reach the 0/100 boundary sooner (a harsher,
// more binary read of any given gap); it does not change the zero-sum
// guarantee itself, which holds at any value via clamp(v)+clamp(100-v)≡100.
export const RELATIVE_EDGE_SENSITIVITY = 0.5;

// Minimum weighted share of non-estimated sub-metrics before the UI renders
// a provisional indicator. Score is still produced; only the badge changes.
// MODEL: lowered 0.6 -> 0.5 - the provisional/hatched styling (matchup card,
// score pill, perGw strip cells) should read as "less than half the score is
// confident data", not trip at a stricter bar than that.
export const CONFIDENCE_FLOOR = 0.5;

// Band thresholds - lower bound of each band (inclusive). Seven tiers, one
// scale, every 0-100 integer in the app. See FEATURE_ENGINE.md §8.4; CSS
// modifier classes must match these strings.
//
// Named BANDS_V2 because it replaced a five-tier BANDS: the ends gained a tier
// each ('excellent' splits the old top band so a genuinely exceptional fixture
// stops sharing a colour with a merely strong one, 'extreme' does the mirror at
// the bottom), and the middle moved - 'good' is blue now rather than a second
// green, which frees green to mean one thing (see base.css).
//
// Widening the ends is what the extra tiers buy: the old scale spent three of
// its five bands on 41-100 and lumped everything under 26 together, so the
// numbers a user actually acts on - the very best and the ones to avoid
// outright - were the ones it resolved worst.
export const BANDS_V2 = {
  excellent: 80,
  great:     65,
  good:      57,
  neutral:   44,
  tough:     36,
  brutal:    21,
  extreme:    0,
};

// ─── §8 / ARCHITECTURE §9  Planning horizons ─────────────────────────────────

// The horizons are a first-class, cross-cutting concept.
// The active horizon key is stored in store.js, fixed at GW5 since the switcher
// was removed from the nav (see ARCHITECTURE.md §9).
//
// GW10 is NOT one of the switchable options - store.activeHorizon is fixed at
// GW5 and nothing selects GW10. It exists because the Matchup Analyser's
// Outlook strip reads a deliberately longer window than the scoring horizon
// the rest of the app plans against: that strip is for eyeballing a team's run
// of fixtures, where more weeks is simply more to look at, while the horizon
// proper feeds player scores in the Ranker and Planner, where lengthening the
// window would change every ranking. See MATCHUP_OUTLOOK_HORIZON in
// js/modules/matchup.js.
export const HORIZONS = {
  GW1:  { label: 'This GW',     gws: 1 },
  GW3:  { label: 'Next 3 GWs',  gws: 3 },
  GW5:  { label: 'Next 5 GWs',  gws: 5 },
  GW6:  { label: 'Next 6 GWs',  gws: 6 },
  GW10: { label: 'Next 10 GWs', gws: 10 },
};

// ─── §9  Horizon aggregation ──────────────────────────────────────────────────

// Exponential decay per GW offset within the horizon window (nearer = more weight).
// GW+0 → weight 1.0; GW+4 → weight ~0.66 at default.
export const HORIZON_DECAY = 0.9;

// How per-fixture scores are combined across a horizon.
// 'mean' | 'min' | 'blend' - see FEATURE_ENGINE.md §9.
export const AGG_METHOD = 'blend';

// Weights for the 'blend' aggregation (must sum to 1).
// W_MIN punishes a single brutal fixture hiding inside an otherwise green run.
export const W_MEAN = 0.75;
export const W_MIN  = 0.25;

// Score contribution of a blank GW (no fixture) for that team's assets.
// MODEL: a blank is mildly bad (zero return), not neutral - so not 50.
export const BLANK_GW_VALUE = 40;

// Uplift applied to a gameweek's value for each fixture beyond the first.
//
// MODEL: a double gameweek is two chances at a return, not one week that
// counts twice. The distinction matters because the old aggregation did the
// latter: it pushed one entry per FIXTURE into a weighted mean, so a double
// doubled that gameweek's weight without adding any return, and a double
// against two hard opponents scored LOWER than a single hard fixture. Two
// chances must never be worth less than one.
//
// The uplift is a fraction of the REMAINING headroom to 100, so it is
// asymptotic - a double can never overflow the 0–100 band scale, and a great
// fixture (already near the ceiling) gains proportionally less than a poor one,
// which is right: a double is worth most to the player you would otherwise have
// benched. At 0.35 a double at 30 lands on 54.5 - clearly better than a single
// 30, clearly worse than a single 55.
//
// REASONED, NOT FITTED. Retuning this against historical double gameweeks is a
// deferred item; treat 0.35 as a starting position, not a measured constant.
export const DGW_UPLIFT = 0.35;

// ─── §10  Player projection ───────────────────────────────────────────────────

// Weights for the four components of the player projection score (must sum to 1).
// MODEL: PROJ_MINUTES added as a first-class input because minutes-security was
// previously reaching the composite only indirectly, via W_MINUTES inside
// calcPlayerForm - worth just 0.45 × 0.30 ≈ 13.5% of the score, which was not
// enough leverage to stop a high-per-90 rotation risk out-ranking a nailed
// starter. The three existing weights were scaled down proportionally (×0.80)
// to make room, so the total still lands on exactly 1.00.
// MODEL: this deliberately DOUBLE-COUNTS minutes (W_MINUTES inside form, plus
// this term), taking total minutes influence to roughly 33%. That is intended,
// not an oversight: minutes matter twice over in FPL - once as evidence a player
// is actually performing, and again as the probability he starts at all. Reducing
// W_MINUTES to compensate was rejected because calcPlayerForm also feeds
// counter.js's unit-form reads and the Individual Duels, so it would silently
// move counter-matchup numbers too. See FEATURE_ENGINE.md §10.
export const PROJ_FORM    = 0.36;   // player's own form and availability
export const PROJ_FIXTURE = 0.28;   // team's horizon fixture score
export const PROJ_COUNTER = 0.16;   // player's position counter-matchup edge
export const PROJ_MINUTES = 0.20;   // playing likelihood - will he actually start?

// How far `expectedPoints` (a real points-scale captaincy/TC projection,
// FEATURE_ENGINE.md §10) swings avgPointsPerGw based on next-fixture quality.
// MODEL: nextFixtureScore of 50 (neutral) applies a ×1.0 multiplier; 100 (best
// possible fixture) applies ×(1 + EXPECTED_PTS_FIXTURE_SWING); 0 (worst) applies
// ×(1 − EXPECTED_PTS_FIXTURE_SWING). 0.5 was chosen so a great/awful fixture can
// meaningfully swing the pick without ever driving the multiplier negative.
export const EXPECTED_PTS_FIXTURE_SWING = 0.5;

// The even point of the composite's 0-100 fixture score (scoreFixture): 50 is
// an even fixture, and a fixture's two sides add up to twice this. The points
// model reads a side's score as (score - even) / even, from -1 to 1.
export const FIXTURE_SCORE_EVEN = 50;

// How much the SECOND (and each further) fixture of a double gameweek is worth
// to a real-points projection, relative to the first.
//
// MODEL: expectedPoints had no fixture-count term at all, so a double-gameweek
// captain projected identically to a single-gameweek one, and a blank-gameweek
// player projected a full score instead of zero. Double-gameweek captaincy is
// the highest-leverage use of schedule knowledge in FPL, and the model was
// blind to it.
//
// 0.9 rather than 1.0 is a rotation-risk haircut: managers rest players across
// a congested double far more often than across a single, so a straight
// doubling would over-project. A blank yields a multiplier of 0 - correct, the
// team does not play.
//
// Applies ONLY to expectedPoints. `value` prices the same fact through
// DGW_UPLIFT (§9) - one fact, two axes, one treatment each. See
// FEATURE_ENGINE.md §10.2.
export const DGW_EXPECTED_PTS_FACTOR = 0.9;

// Fallback playing-chance percentage per internal status string, used by
// calcPlayingLikelihood ONLY when FPL's own chance_of_playing_next_round is
// null (which is the normal case - FPL populates it only when there is news).
// MODEL: 'doubtful' sits at the midpoint because FPL's own scale for a flagged
// player is 25/50/75; when it declines to give a number, halfway is the honest
// read. Suspended and injured are hard zeros - they cannot start.
export const STATUS_PLAY_CHANCE = {
  available:   100,
  doubtful:     50,
  injured:       0,
  suspended:     0,
  unavailable:   0,
};

// ─── §7.3b  Playtime security ────────────────────────────────────────────────
//
// How safe is this player's place in the starting XI? Distinct from
// `minutesSecurity` inside calcPlayerForm, which is a single backward-looking
// ratio. This model answers the forward question the Ranker's Playtime column
// actually asks, and is built to behave sanely in GW1 as well as GW30.
//
// Four inputs, all available for the WHOLE player pool without per-player
// summary fetches (which are lazy - see ARCHITECTURE.md §6 - so anything
// needing them would be null for almost every row the Ranker draws):
//   1. start rate      - starts ÷ gameweeks played
//   2. minutes share   - minutes ÷ minutes available, i.e. what fraction of a
//                        starting slot the player actually holds
//   3. completion      - minutes ÷ (starts × 90): does he finish matches, or
//                        come off on 60?
//   4. squad crowding  - how many bodies the club is rotating through this
//                        position relative to how many slots it actually has
//
// See FEATURE_ENGINE.md §7.3b.

// Weight of the price-derived prior, expressed in gameweeks of evidence.
// MODEL: this is what stops GW1 being nonsense. With one match played, raw
// start rate is either 0.0 or 1.0 and neither is believable; blending in
// PLAYTIME_PRIOR_GWS gameweeks of "what does his price say his role is"
// dominates early and fades to irrelevance by ~GW10. Set to 4 so a player has
// to sustain a pattern for about a month before the model fully believes it.
export const PLAYTIME_PRIOR_GWS = 4;

// Price percentile within a position maps onto an expected share of minutes.
// MODEL: price is the only pool-wide, forward-looking role signal FPL exposes
// before a ball is kicked - the game prices nailed-on starters up and bench
// fodder down. The floor is not 0: even the cheapest player in a position is
// not certain to never start.
export const PLAYTIME_PRIOR_MIN = 0.20;
export const PLAYTIME_PRIOR_MAX = 0.90;

// The three positive terms. Sum to 1.
// MODEL: start rate leads because starting is the binary that matters most in
// FPL; minutes share is close behind because it catches the 60-minute
// substitute that start rate alone would score as fully nailed. Completion is
// a deliberately small tiebreaker - being subbed late is normal squad
// management, not insecurity.
export const PLAYTIME_W_START      = 0.45;
export const PLAYTIME_W_MINUTES    = 0.40;
export const PLAYTIME_W_COMPLETION = 0.15;

// A teammate counts as a body competing for this position group if he is
// taking at least this share of the minutes available in one slot.
export const PLAYTIME_BODY_SHARE = 0.25;

// Crowding = bodies ÷ slots. A back four with five defenders in rotation
// scores 1.25; a midfield playing seven bodies through three slots scores 2.3.
// At or below 1.0 there is no competition to speak of; at PLAYTIME_CROWDING_FULL
// the penalty is at maximum.
export const PLAYTIME_CROWDING_FULL = 2.0;

// How much crowding can subtract from the positive terms.
// MODEL: applied scaled by (1 − minutes share), so it barely touches a player
// already commanding his slot and bites hardest on the genuinely rotated. This
// is what separates a nailed starter at a squad-heavy club from his rotating
// team-mate - the crowding figure itself is identical for both, because it is
// a property of the club's position group, not of the player.
export const PLAYTIME_W_CROWDING = 0.20;

// Playtime bands. Keyed to the labels the Ranker's Playtime column renders and
// its filter pills match on, so the two can never drift apart.
export const PLAYTIME_BANDS = [
  { threshold: 0.78, label: 'Nailed',   band: 'great'   },
  { threshold: 0.60, label: 'Likely',   band: 'good'    },
  { threshold: 0.38, label: 'Rotation', band: 'neutral' },
  { threshold: 0,    label: 'Risk',     band: 'tough'   },
];

// ─── Phase 4-3  Chip planning ────────────────────────────────────────────────

// Canonical chip identifiers. Order = render order in the Planner's chips panel.
export const CHIP_IDS = ['wildcard', 'freehit', 'benchboost', 'triplecaptain'];

// Human labels for chips, keyed by chip id. Shared by js/modules/planner.js (the
// chip plan) and js/engine/decision.js (chip hint text) - a single definition
// so a raw id like "freehit" never leaks into rendered text.
export const CHIP_LABELS = {
  wildcard:      'Wildcard',
  freehit:       'Free Hit',
  benchboost:    'Bench Boost',
  triplecaptain: 'Triple Captain',
};

// The last gameweek of the first chip half. FPL reissues every chip after this
// gameweek, so a chip held now cannot be carried past it and one spent now is
// replaced anyway - which makes the GW19/GW20 join a real planning boundary
// rather than an arbitrary midpoint. Currently display-only: the Matchup
// Analyser's team navigator rules a hairline across it so a run of fixtures
// either side of the reset is not read as one continuous window.
export const CHIP_RESET_AFTER_GW = 19;

// How many candidate GWs ahead of currentGw to evaluate for each chip.
// Higher = considers timing further out, but cost is roughly O(CHIP_PLAN_HORIZON
// × teams × WC_WINDOW) scoreFixture calls (cached per (team, fixture)).
export const CHIP_PLAN_HORIZON = 6;

// Wildcard activation buys into the next WC_WINDOW GWs of fixtures.
export const WC_WINDOW = 5;

// Mean horizon score is averaged across the top WC_TOP_TEAMS strongest sides
// when evaluating a Wildcard activation point - you wildcard *into* the
// teams whose fixtures look best, not the league average.
export const WC_TOP_TEAMS = 10;

// Number of teams averaged when evaluating Free Hit "best one-week fixtures"
// (smaller than WC_TOP_TEAMS - FH only fills one XI).
export const FH_TOP_TEAMS = 6;

// Points added to a Free Hit candidate GW's composite score per blanking team.
// MODEL: a blank GW with ≥ FH_BLANK_THRESHOLD teams missing is normally the
// canonical FH window; FH_BLANK_WEIGHT scales that signal alongside the
// strong-fixture-availability signal so the engine can recommend FH for
// either reason.
export const FH_BLANK_WEIGHT = 4;

// Threshold of blanking teams at which the engine reports a "blank GW"
// rationale rather than a "strong-fixture" rationale.
export const FH_BLANK_THRESHOLD = 6;

// ─── §12  Full Season strip (Matchup page) ───────────────────────────────────
// See docs/superpowers/specs/2026-09-01-full-season-strip-design.md.

// Matchup rows and player rows shown per gameweek. Three and five are what the
// collapsed column has room for at 54px - the tiles and dots are the collapsed
// summary of exactly these lists, so changing either number changes both the
// panel and the ribbon glyph.
export const SEASON_TOP_MATCHUPS = 3;
export const SEASON_TOP_PLAYERS  = 5;

// How many of a gameweek's top players read as standouts rather than merely
// present. Both the collapsed column's dots and the expanded panel's rows key
// off this one number, so the two can never disagree about who is highlighted.
export const SEASON_STANDOUT_PLAYERS = 2;

// How many of a week's top matchups must land in the `great` band before the
// week reads as "loaded". Two of three: one blowout is an ordinary week with a
// good fixture in it, two is a week worth waiting for.
export const SEASON_LOADED_MIN_GREAT = 2;

// The rating a matchup must clear to count towards a "loaded" week. A NUMBER,
// not a band foot: it was BANDS.great back when that meant 75, and it stayed at
// 75 when the seven-tier scale put 'great' at 65. Following the band would have
// quietly loosened the bar and lit up half the season, so it is pinned here
// where retuning it is a deliberate act. See engine/season.js isLoadedWeek.
export const SEASON_LOADED_MIN_VALUE = 75;

// One phase of the expand/collapse choreography. Three phases run back to back
// (vertical, horizontal, fade), so the whole transition is 3x this.
export const SEASON_PHASE_MS = 330;

// Ribbon column geometry. Fixed rather than flexed to the page width: 38 weeks
// sharing one viewport made every tile unreadable.
export const SEASON_COL_W    = 54;
export const SEASON_COL_WIDE = 268;

// ─── §11  Boot and render performance ────────────────────────────────────────

// How long main.js waits to batch team-xG arrivals into ONE data:ready emit.
//
// data:ready is a global broadcast that makes every module re-render, and the
// boot-time prefetch resolves 20 team payloads in a burst. Emitting per payload
// cost ~2.4s of blocking main-thread work each, ~50s in total - the startup lag
// this constant exists to prevent. At 400ms the burst collapses to a handful of
// emits while the counter-matchup upgrade still appears essentially at once.
//
// Raise it to trade upgrade latency for fewer rescores; lower it to see the
// channel tier land sooner at the cost of more. Only worth tuning alongside the
// activeModule guard in each module's onDataReady, which is what makes any
// single emit cheap in the first place.
export const TEAM_XG_COALESCE_MS = 400;

// How long the app waits for the boot-time team-xG prefetch before it stops
// treating the outstanding payloads as "still coming".
//
// WHY THIS EXISTS: the score a fixture card shows is skeleton-loaded until both
// its teams' Understat payloads have settled, precisely so the CompositeScore
// stops silently changing under the reader once the counter-matchup upgrade
// lands. `fetch` has no timeout of its own, so a single request left hanging by
// the proxy would strand those skeletons on screen for the rest of the session.
// At this deadline main.js force-settles whatever is still outstanding: the
// scores render on whatever tier the data supports, exactly as they did before
// the skeletons existed. A payload that arrives afterwards is still stored and
// still upgrades the score in place - the deadline only ends the WAIT, it never
// cancels a request or discards a result.
//
// Set well above the coalesce window and comfortably above a slow-but-healthy
// round trip, so it is a genuine failure backstop rather than a second timer
// racing the normal path.
export const TEAM_XG_SETTLE_TIMEOUT_MS = 20000;

// How old a season restored from sessionStorage may be before a reload fetches
// bootstrap and fixtures again (store.isSeasonExpired). Without a limit, one tab kept
// open for days kept serving the prices, injury flags and transfer counts it
// first loaded - stale inputs to every recommendation the Planner makes.
export const SEASON_MAX_AGE_MS = 60 * 60 * 1000;

// ─── §11.1  Player Ranker performance ────────────────────────────────────────

// Number of players scored per setTimeout(fn, 0) chunk in the async ranker.
// Lower = more yields (smoother UI, slower total); higher = fewer yields (faster).
// 700 players at 50/chunk = 14 chunks ≈ 14 yielded frames.
export const RANKER_CHUNK_SIZE = 50;

// Number of player-summary FETCHES (real network requests, not synchronous
// scoring) run concurrently per chunk when the Ranker's "Last Season" Avg
// Pts/GW toggle triggers a full-pool load. Deliberately smaller than
// RANKER_CHUNK_SIZE - these hit the FPL API through the proxy, not just CPU -
// so a lower concurrency is more considerate to the upstream API even though
// this is now an explicit, user-triggered action rather than an on-load fetch.
// See FEATURE_ENGINE.md §10.1.
export const SUMMARY_FETCH_CHUNK_SIZE = 20;

// Ranker price filter (Phase 5A): a single "maximum price" threshold selector,
// generated from this range rather than hardcoded <option> strings. Each value
// means "show players priced at or below this" - "All Prices" (handled
// separately in ranker.js, not part of this range) stays unrestricted, which
// already includes anyone below PRICE_FILTER_MIN too.
export const PRICE_FILTER_MIN  = 4.0;
export const PRICE_FILTER_MAX  = 10.0;
export const PRICE_FILTER_STEP = 0.5;

// ─── API / proxy ──────────────────────────────────────────────────────────────

// Proxy endpoint the frontend calls; the function forwards to FPL_BASE server-side.
export const PROXY_BASE = '/api/fpl';

// ─── Phase 3A/3B - Understat (external xG) ───────────────────────────────────

// Understat season year, both start-year label (e.g. '2026' = the 2026/27
// season) and REQUIRED on every Understat proxy call - confirmed live
// (2026-07-31) that Understat's real endpoints 404 without an explicit
// season, there is no "current season" default to omit it and fall back to.
// Bump both of these every close season (this file has no automatic
// "current season" derivation - same manual-maintenance category as
// PL_SEASONS above, which needs the same yearly addition).
export const CURRENT_SEASON         = '2026';  // this season (2026/27) - counter-matchup data too
export const UNDERSTAT_SEASON       = CURRENT_SEASON;
export const UNDERSTAT_PREV_SEASON  = '2025';  // last completed season (2025/26)
// Older seasons, fetched ONLY to deepen the head-to-head record (engine/h2h.js,
// and through its shared collector calcFixtureHistory's cross-season window).
// Nothing else in the engine reads them - calcHomeAwaySplit's rolling window
// intentionally stays on the two seasons above (VENUE_ROLLING_GAMES=38 already
// covers close to a season).
//
// Newest first, and an ARRAY rather than one named constant per season: every
// fetch slot, store field and ctx entry downstream is driven by its length, so
// widening or narrowing the window is this line and nothing else.
//
// Depth is set by what H2H_MEETING_WINDOW needs, not by a round number of
// years: clubs meet twice a season, so six seasons in total (the two above plus
// these four) offers twelve meetings for an ever-present pairing - enough to
// fill a ten-meeting window at any point in the season, including August when
// the current season has contributed none yet. Five seasons would top out at
// exactly ten and so fall short for most of the campaign.
export const UNDERSTAT_HISTORY_SEASONS = ['2024', '2023', '2022', '2021'];

// The finished seasons js/api.js fetchLeagueXg serves from static files
// (data/understat-compat/league-EPL-{year}.json) instead of Understat. They are
// rebuilt from vaastav's FPL results by tools/understat-compat/build.js: run it
// again whenever UNDERSTAT_SEASON / PREV / HISTORY are bumped. A season with no
// file falls through to the Understat proxy, so a bump that forgets the script
// degrades to the old behaviour rather than breaking.
export const UNDERSTAT_COMPAT_SEASONS = [UNDERSTAT_PREV_SEASON, ...UNDERSTAT_HISTORY_SEASONS];
// FPL team id -> Understat slug tables were removed here (Phase 3B): FPL's
// numeric team.id is REASSIGNED every season as clubs are promoted/relegated
// (see engine/normalise.js buildPlTenure's identical warning), so an id-keyed
// table drifts out of correctness every summer with no error to catch it -
// confirmed as the actual live cause of every Understat team lookup silently
// missing before this fix. Understat teams are now matched by NAME via
// canonicalClubKey (engine/normalise.js), the same TEAM_NAME_ALIASES-backed
// resolver buildPlTenure already used correctly. See engine/style.js.

// Cache TTL for the league-level Understat payload, in milliseconds.
// Understat refreshes daily at most; 1h is a safe ceiling for a session.
export const XG_TTL_MS = 60 * 60 * 1000;

// ─── Phase 4-4  Price change prediction ──────────────────────────────────────

// Minimum combined in+out transfer activity this GW before the signal is trusted.
// Below this threshold the engine returns direction:'stable' with zero confidence.
// MODEL: very early in a GW (first hour) activity is too thin to read reliably.
export const PRICE_MIN_ACTIVITY = 5000;

// Total transfer activity at which confidence reaches its maximum (still gated
// by how one-sided the net flow is). Typical busy GW peaks 100k–500k per player.
export const PRICE_ACTIVITY_SCALE = 100000;

// ─── Rank-relative player colouring (Ranker / Planner / Dashboard) ───────────

// MODEL: this is a SEPARATE colouring axis from BANDS_V2 (§8.4) - that scale
// classifies a score against the fixed 0–100 range; these tiers classify a
// player against the CURRENT POOL, so "worth strongly considering" pops out
// regardless of how the absolute scale happens to be distributed this season.
// Precedence, most to least specific: rank 1 of the position ('positionBest',
// which needs no constant - it is literally the top one) >
// RANK_ELITE_COUNT_BY_POS > RANK_STRONG_COUNT_BY_POS > RANK_TOP_PERCENTILE >
// RANK_BOTTOM_PERCENTILE. In practice every player lands in one of these, so
// on a player chip this axis determines the colour outright and the band class
// underneath it is a fallback. See FEATURE_ENGINE.md §13.

// MODEL: the two "worth considering" tiers are PER-POSITION fixed counts, not
// pool-wide - a pool-wide count/percentile systematically buried Forwards (few
// slots, expensive, ~50 in the game) under cheap Defenders (many slots, ~100+
// in the game) that post a similar composite score. Ranking each position
// against its own peers, not the other three positions, is what actually
// surfaces "good picks I might be missing" per position - which is the point
// of the feature. GKP/FWD get their own (smaller) counts because there are
// far fewer of them in a valid squad (2 and 3 respectively, vs 5 for DEF/MID).
export const RANK_ELITE_COUNT_BY_POS  = { GKP: 2, DEF: 5,  MID: 5,  FWD: 3 };
export const RANK_STRONG_COUNT_BY_POS = { GKP: 8, DEF: 20, MID: 20, FWD: 12 };

// Fraction of the pool, counted from the top, considered comfortably good
// enough to flag neutral/grey even without qualifying for a position-based
// green tier above. POOL-WIDE like RANK_BOTTOM_PERCENTILE below, for the same
// reason: this is just "clearing a bar", not a per-position "hidden gem" check.
export const RANK_TOP_PERCENTILE = 0.25;

// Fraction of the pool, counted from the bottom, considered weak enough to
// flag red. Deliberately still POOL-WIDE (not per-position) - unlike the two
// green tiers above, there's no "hidden gem" concern to correct for at the
// bottom; a weak player is weak regardless of what position he shares the
// flag with. Everyone between RANK_TOP_PERCENTILE and here (and outside both
// green tiers) falls into the middle "yellow" tier - see FEATURE_ENGINE.md §13.
export const RANK_BOTTOM_PERCENTILE = 0.40;

// ─── League standings (Fixtures tab → Table) ─────────────────────────────────

// Points awarded per result. Constants rather than literals so a competition
// with different scoring (or a historical 2-points-for-a-win season) is a
// config change, not an engine edit.
export const POINTS_WIN  = 3;
export const POINTS_DRAW = 1;
export const POINTS_LOSS = 0;

// How many of a team's most recent completed fixtures the table's form column
// summarises. Five is the conventional league-table window.
export const LEAGUE_FORM_WINDOW = 5;

// How far a fixture's kickoff may sit from an Understat match's datetime and
// still be considered the same match. Both feeds are UTC and normally agree
// exactly; the tolerance only absorbs a rescheduled fixture whose two records
// were updated at different times. Home team + away team already identify a
// meeting almost uniquely (each pairing occurs once per venue per season), so
// this is a safety check rather than the primary key.
export const UNDERSTAT_MATCH_DATE_TOLERANCE_DAYS = 5;

// ─── Head-to-head record (Fixtures tab → Head-to-head) ───────────────────────

// Month index (0-based, so 6 = July) on or after which a date belongs to the
// season STARTING in that calendar year. A Premier League season runs
// August → May, so July onwards is the new campaign and June or earlier still
// belongs to the one that began the previous year. Used only to label and to
// de-duplicate a meeting - no metric reads it.
export const SEASON_BOUNDARY_MONTH = 6;

// How many of the most recent meetings the Head-to-head view covers - the
// tallies, the venue split, the run of form and the table all describe exactly
// this set, so every number on the pane is answering the same question.
//
// A COUNT rather than a time span, deliberately. "The last N seasons" reads as
// a different amount of history for every pairing: two ever-present clubs get
// twice as many meetings out of it as one that spent half the window promoted,
// and the same pairing shrinks every August as the current season resets. Ten
// meetings is ten meetings whoever is playing and whenever you look.
//
// Ten also happens to be what the fetched window can actually supply: clubs
// meet twice a season and UNDERSTAT_HISTORY_SEASONS reaches back six seasons,
// so an ever-present pairing has twelve to choose from at any point in the
// season. A pairing with fewer has genuinely not met more often in this
// division, and the view says so rather than quietly showing less.
export const H2H_MEETING_WINDOW = 10;

// ─── §14  Squad shape (FPL rules) ────────────────────────────────────────────
//
// Shared by modules/planner.js, modules/dashboard.js and the engine
// (engine/lineup.js, engine/decision.js), which may not read module state
// (CONVENTIONS §3.3).
export const SQUAD_LIMITS = { GKP: 2, DEF: 5, MID: 5, FWD: 3 };
export const SQUAD_TOTAL  = 15;
export const XI_SIZE      = 11;

// Minimum players per position in a legal starting XI (FPL rules).
export const XI_FORMATION_MIN = { GKP: 1, DEF: 3, MID: 2, FWD: 1 };

// ─── Decision engine (squad-aware transfer recommendations) ──────────────────
//
// See docs/decision-engine-plan.md. FPL game rules come first (fixed by the
// game, not tuned), then DECISION_ENGINE: the single home of the engine's
// tunables (brief §9), grown phase by phase.

// FPL: at most this many players from any one club.
export const MAX_PER_CLUB = 3;

// FPL: a seller keeps this share of any rise since purchase, rounded down to
// £0.1m; a fall is passed on in full. See engine/prices.js → calcSellPrice.
export const SELL_PROFIT_SHARE = 0.5;

// FPL: a full match, in minutes.
export const MATCH_MINUTES = 90;

// FPL: the captain's points count this many times (the vice's, if the captain
// does not play); under the Triple Captain chip, the second figure.
export const CAPTAIN_MULTIPLIER = 2;
export const TRIPLE_CAPTAIN_MULTIPLIER = 3;

// FPL publishes playing chances as percentages (chance_of_playing_next_round,
// and STATUS_PLAY_CHANCE above); the decision engine works in 0-1.
export const PERCENT = 100;

// FPL's scoring rules, as engine/points.js reads them. Every row of vaastav's
// 2023-24 to 2025-26 and 2026-27 GW1 data reproduces its total from these (the
// defensive contribution from 2025-26 on) together with penalty saves (+5),
// penalty misses (-2) and own goals (-2), which the points model leaves out as
// too rare to project; a keeper's goal is too rare to check. Points for playing: `short` under fullMinutes, `full` at it or more;
// a clean sheet needs fullMinutes; goals conceded cost `points` per `per`
// while on the pitch; saves pay `points` per `per`; reaching a position's
// defensive-contribution threshold in a match pays `points`.
export const FPL_SCORING = {
  appearance: { short: 1, full: 2 },
  fullMinutes: 60,
  goal: { GKP: 6, DEF: 6, MID: 5, FWD: 4 },
  assist: 3,
  cleanSheet: { GKP: 4, DEF: 4, MID: 1, FWD: 0 },
  conceded: { per: 2, points: -1, positions: ['GKP', 'DEF'] },
  saves: { per: 3, points: 1 },
  defensiveContribution: { threshold: { DEF: 10, MID: 12, FWD: 12 }, points: 2 },
  yellow: -1,
  red: -3,
};

export const DECISION_ENGINE = {
  // FPL: free transfers bank up to this many; a sixth would be wasted.
  maxBankedFt: 5,

  // ── Transfer economics (engine/decision.js, plan §5.2) ──
  // What a free transfer is worth, so a move must beat rolling it (brief §6):
  // 'flat', or 'decreasing' - the value of the FT that rolling would bank, by
  // how many would then be held (the 2nd is worth 1.5, ... the 5th 0.3). At
  // maxBankedFt a rolled FT is wasted, so using one costs nothing.
  ftValueMode: 'decreasing',
  ftValueFlat: 1.75,
  ftValueSchedule: { 2: 1.5, 3: 1.0, 4: 0.6, 5: 0.3 },
  // A move with no free transfer left costs FPL's hit (4 points), and must
  // clear it by this margin as well.
  hitCost: 4,
  hitMargin: 2,
  // Points per £1.0m freed (brief §5's lambda) where a mode values funds.
  lambdaDefault: 0.10,
  // Per-GW decay for a mode whose weights are 'decay' (brief §6, §9).
  decayBase: 0.85,
  // A mode card shows up to alternativesMax alternatives, each within
  // alternativesWindow points of its move.
  alternativesWindow: 2,
  alternativesMax: 2,
  // The minutes-risk badge on a move's two players, from pZero in the planning GW.
  minutesRiskPZero: { medium: 0.1, high: 0.3 },

  // ── Prices and timing (engine/price-adapter.js, plan Phase 5) ──
  // A price move whose chance within FPL's predictor window reaches this is
  // likely (FPL's own bands put 95% progress one step from a change). A likely
  // fall in a seller's sell price stops Structure's hold and Now's wait for
  // team news; a likely move that would put a buy out of reach stops Future
  // prep's deferral.
  priceMoveLikely: 0.95,
  // Now waits for team news only with more than this many hours to the
  // deadline: until then the press conferences are still to come.
  waitForNewsMinHours: 24,

  // ── Robustness (engine/robustness.js, plan Phase 6) ──
  // How far to trust each call: the engine re-runs this many times on noisy
  // copies of its input, each run's top moves per mode scoring these points
  // (brief §7: 3/2/1 for the top three). A move's robustness is its points as
  // a share of the most it could get. The seed makes the noise repeat, so the
  // same input always reads the same.
  robustnessRuns: 30,
  robustnessPoints: [3, 2, 1],
  robustnessSeed: 1,
  // The noise, drawn afresh for each run. Every player's projected points
  // scale by exp(xpts x z), one draw for all his GWs; his chance of no minutes
  // moves by pZero x z on the logit scale, unless it is certain either way;
  // the free transfer's value scales by exp(ftValue x z); decayBase moves by
  // decay x z. Not tuned: Phase 7.
  robustnessNoise: { xpts: 0.2, pZero: 0.5, ftValue: 0.2, decay: 0.05 },
  // The re-runs score only the buys of each mode's this many best moves (with
  // the second buys Funds chains to them and each player's peak-week
  // replacement), not every candidate: thirty full runs would take some
  // twenty seconds.
  robustnessShortlist: 10,

  // ── Projections (engine/projections.js, plan §2.2) ──
  // Gameweeks projected from the planning gameweek on (brief §3).
  horizonGws: 6,
  // The share of a flagged player's absence chance still there one gameweek
  // later, by status: availability k gameweeks ahead = 1 - (1 - a0) x carry^k.
  // A doubt usually clears within the week; an injury FPL lists at 0% runs
  // longer; most suspensions are served in one match; 'unavailable' (left the
  // club, on loan) does not come back. REASONED, NOT FITTED: no history of
  // FPL's flags exists to fit it on (plan Phase 4).
  absenceCarryOver: { doubtful: 0.3, injured: 0.6, suspended: 0, unavailable: 1 },
  // A zero-minute run he has since played through is excused from his rates
  // only if it lasted this many gameweeks (one missed week is as likely a
  // benching as a knock) ...
  absenceMinRunGws: 2,
  // ... and ended within this many gameweeks of the latest one.
  absenceLookbackGws: 5,
  // For the v1 rates (no minutes model, or no live table): with fewer
  // contention gameweeks than this, his price prior stands in for his
  // appearance and start rates.
  minContentionGws: 3,

  // ── Minutes model (engine/minutes.js, plan Phase 4) ──
  // The features a player's selection chances are read from. tools/minutes
  // builds its training rows with these same settings: change one only with a
  // refit.
  minutesFeatures: {
    // Gameweeks the recent start, appearance and minutes features average
    // over; `long` also caps the history term.
    windows: { short: 3, mid: 5, long: 10 },
    // FPL's threshold for full appearance points. Where a record has no
    // starts, this many minutes a fixture stands in for one.
    playedMinutes: 60,
    // With fewer contention gameweeks than this he has no features, and the
    // v1 rates above stand in.
    minHistoryGws: 1,
  },
  // The fitted heads and their recalibration by gameweeks ahead: fitted by
  // tools/minutes/fit.js on vaastav's 2023-24 and 2024-25 seasons and tested
  // on 2025-26 (tools/minutes/REPORT.md). Paste a refit here; null runs the
  // v1 rates.
  minutesModel: {
    appear: {
      intercept: -2.08, startShort: -0.5771, startLong: -0.5761, startSeason: 1.215,
      appearMid: 1.15, minutesMid: 0.8724, startedLast: -0.7363, played60Last: 1.271,
      zeroRun: -1.19, fullRun: 0.3108, history: 0.5531, def: 0.4114, mid: 0.6145, fwd: 0.5616,
      price: 0.0134,
    },
    start: {
      intercept: -2.214, startShort: -0.3199, startLong: -0.4047, startSeason: 1.342,
      appearMid: -0.2481, minutesMid: 2.45, startedLast: -0.4534, played60Last: 1.253,
      zeroRun: -1.284, fullRun: 0.2003, history: 0.3438, def: -0.05377, mid: -0.2446, fwd: -0.4161,
      price: 0.009594,
    },
    p60: {
      intercept: -2.2, startShort: -0.409, startLong: -0.4103, startSeason: 1.331,
      appearMid: -0.3019, minutesMid: 2.518, startedLast: -0.4853, played60Last: 1.223,
      zeroRun: -1.29, fullRun: 0.1404, history: 0.397, def: -0.2034, mid: -0.4876, fwd: -0.6155,
      price: 0.01041,
    },
    ahead: {
      appear: [[-0.01339, 0.8574], [-0.02874, 0.7757], [-0.04454, 0.7232], [-0.05798, 0.6886], [-0.06794, 0.6612]],
      start: [[-0.04316, 0.814], [-0.07849, 0.7253], [-0.1087, 0.6663], [-0.1315, 0.6301], [-0.1488, 0.6041]],
      p60: [[-0.04544, 0.8247], [-0.08096, 0.7384], [-0.1121, 0.6807], [-0.1336, 0.6479], [-0.1519, 0.6192]],
    },
  },
  // The points model (engine/points.js and team-goals.js, plan Phase 6b): a
  // player's expected points if he plays, built from the parts FPL pays for,
  // with each club's expected goals for and against carrying the fixture.
  // Fitted by tools/points/fit.js (tools/points/REPORT.md); paste a refit
  // here. null runs the v1 basis: his raw points per appearance times the
  // fixture multiplier (plan §2.2).
  pointsModel: {
    goalsPerXg: 0.9753,
    assistsPerXa: 1.393,
    minutesIfFull: 85.3,
    minutesIfShort: 22.11,
    defconDispersion: 23.08,
    bonus: {
      GKP: { base: 0.04806, goal: 0, assist: 0.7922, cleanSheet: 0.7772 },
      DEF: { base: -0.01233, goal: 0.9648, assist: 0.5734, cleanSheet: 0.5974 },
      MID: { base: 0.04185, goal: 1.244, assist: 0.4893, cleanSheet: -0.02647 },
      FWD: { base: 0.0163, goal: 1.374, assist: 0.2674, cleanSheet: 0.02765 },
    },
    priors: {
      GKP: {
        goalShare: [-0.00008362, 0.00003287],
        assistShare: [-0.001922, 0.0006423],
        defconPer90: [0, 0],
        savesPerXga: 2.072,
        yellowsPer90: 0.07676,
        redsPer90: 0.0008773,
      },
      DEF: {
        goalShare: [0.02062, 0.003301],
        assistShare: [0.003691, 0.007468],
        defconPer90: [8.685, -0.2126],
        savesPerXga: 0,
        yellowsPer90: 0.1859,
        redsPer90: 0.008112,
      },
      MID: {
        goalShare: [-0.03556, 0.02534],
        assistShare: [0.0161, 0.01225],
        defconPer90: [12.94, -0.75],
        savesPerXga: 0,
        yellowsPer90: 0.2068,
        redsPer90: 0.006104,
      },
      FWD: {
        goalShare: [0.2091, 0.01214],
        assistShare: [0.0584, -0.001058],
        defconPer90: [6.029, -0.184],
        savesPerXga: 0,
        yellowsPer90: 0.164,
        redsPer90: 0.004011,
      },
    },
    priorWeight: { share: 4, per90: 5, saves: 20 },
    teams: {
      leagueXg: 1.478,
      priorMatches: 32,
      homeAdvantage: 1.102,
      promoted: { attack: 0.6956, defence: 1.29 },
      priorRegression: 0.5,
    },
    teamPriors: {
      1: { attack: 1.107, defence: 0.9568 },
      2: { attack: 1.007, defence: 1.018 },
      3: { attack: 1.124, defence: 0.7759 },
      4: { attack: 1.041, defence: 0.9864 },
      6: { attack: 0.8874, defence: 0.985 },
      7: { attack: 0.9669, defence: 1.007 },
      8: { attack: 1.127, defence: 0.9944 },
      11: { attack: 0.9342, defence: 1.028 },
      14: { attack: 1.066, defence: 0.9508 },
      17: { attack: 0.932, defence: 1.027 },
      21: { attack: 0.9357, defence: 1.064 },
      31: { attack: 1.043, defence: 1.009 },
      36: { attack: 1.041, defence: 0.9634 },
      39: { attack: 0.8386, defence: 1.053 },
      43: { attack: 1.171, defence: 0.918 },
      54: { attack: 0.9543, defence: 0.996 },
      56: { attack: 0.8597, defence: 1.009 },
      90: { attack: 0.8057, defence: 1.217 },
      91: { attack: 1.092, defence: 1.031 },
      94: { attack: 1.066, defence: 1.01 },
    },
    fixtureRating: { weight: 0 },
  },

  // ── Squad value (engine/squad-value.js, brief §4) ──
  // 'probability': expected autosub recovery from every starter's pZero and
  // FPL's bench rules. 'linear': fixed weights per bench slot (below).
  autosubMode: 'probability',
  // The GwProjection field the outfield bench is ordered by, descending. The
  // reserve keeper always sits last: he can only replace the keeper.
  benchOrder: 'xptsIfPlays',
  // Linear mode: the share of each bench slot's xpts credited to the squad.
  benchWeightsLinear: { s1: 0.30, s2: 0.10, s3: 0.03, gk: 0.03 },

  // ── The six modes (brief §6; plan §5.4, Q6/Q7) ──
  // Weights are w_1..w_5 for the planning GW and the four after it. Every mode
  // weighs its window as a horizon total, so every mode's gain is in the same
  // points as the free transfer's value and the hit it is compared with (the
  // solver pass's scale fix; before it Long term and Future prep were the
  // brief's per-GW averages, ÷ 3 and ÷ 4.25). A move is made only when its
  // OutScore - its gain over rolling, after the FT value or hit - is above
  // `threshold` (Q7). Starting defaults: Phase 7's sweep found nothing to tune.
  modes: {
    now: {
      label: 'Now',
      weights: [1, 0, 0, 0, 0],
      lambda: 0,
      // An incoming player more likely than this to get no minutes in the
      // planning GW (or flagged out) is never Now's buy.
      pZeroGate: 0.25,
      threshold: 0,
    },
    longterm: {
      label: 'Long term',
      weights: [1, 1, 1, 0, 0],
      // lambdaDefault on the averaged scale, times the weights' sum (3), so £1m
      // still weighs against a point as it did when the weights were ÷ 3.
      lambda: 0.30,
      threshold: 0,
    },
    future: {
      label: 'Future prep',
      weights: [0.5, 0.75, 1, 1, 1],
      // The brief's midpoint (0.10-0.20) of 0.15 on the averaged scale, times
      // the weights' sum (4.25), so £1m weighs against a point as before.
      lambda: 0.6375,
      threshold: 0,
      // The deferral test (brief §6): when the same move made next week -
      // scored over the same five GWs, the planning GW given up - comes within
      // this much of making it now, the mode waits. In this mode's units (the
      // planning GW weighs 0.5), 0.425 lets it wait when the move gains under
      // about 0.85 points this week, as 0.1 did on the averaged scale.
      deferralEpsilon: 0.425,
    },
    funds: {
      label: 'Funds & flexibility',
      // decayBase^k for the k-th GW (brief §6: "decay 0.85 over 5").
      weights: 'decay',
      // No lambda of its own: the brief's "derived" rate is the chained second
      // move's net gain, else lambdaDefault (Q10).
      // A downgrade may give up at most this many points over the horizon ...
      tau: 1.0,
      // ... and its efficiency is the money it frees per point it loses, the
      // loss floored here. Moves are ranked by OutScore, as in every mode;
      // efficiency picks the chainTopK downgrades searched for a second move
      // they fund.
      eps: 0.1,
      chainTopK: 5,
      threshold: 0,
      // A downgrade made for money alone - no squad gain, no second move it
      // pays for - must free at least this much (tenths of £1m): never a
      // transfer for £0.1m (brief §7 Phase 5).
      minFreedTenths: 5,
    },
    ceiling: {
      label: 'Ceiling',
      // On the target GW t* and on the other four.
      targetWeight: 1,
      otherWeight: 0.1,
      lambda: 0,
      // Points lost at t* by selling him for his best affordable replacement,
      // at or above which he is protected from sale in the four modes above.
      lockThreshold: 3,
      threshold: 0,
      // The upper tail at t* (Phase 7b, engine/ceiling.js): the change a swap
      // makes to the squad's score at this quantile over Monte Carlo draws of
      // the points model's parts, for each player's `shortlist` best swaps by
      // expected points there; the same seed every run, so the card holds
      // still. null reads the mean at t* instead (as the v1 basis must).
      tail: { quantile: 0.9, draws: 500, seed: 1, shortlist: 10 },
    },
    structure: {
      label: 'Structure fix',
      weights: [1, 0.85, 0.72, 0.61, 0.52],
      lambda: 0.10,
      // Expected GWs unavailable over the horizon that make him a dead slot ...
      deadSlotMinGws: 2,
      // ... and the points a dead slot costs the squad beyond his projections
      // (no bench cover, nothing in a Bench Boost week).
      deadSlotPenalty: 1,
      // He is held, not sold, if his availability reaches this inside the horizon.
      recoveredAvailability: 0.9,
      threshold: 0,
    },
  },

  // ── The multi-week solver (engine/solver/, docs/decision-engine-solver-plan.md) ──
  solver: {
    // On: the solver picks the cards of the modes switched on below. False is the single-move engine everywhere.
    enabled: true,
    // Terms per line of the model's LP text, which stays readable.
    lpLineTerms: 8,
    // Workers solving at once, at most (fewer on a machine with fewer cores).
    workers: 3,
    // A phone solves with one worker: a coarse pointer on a screen at most maxWidthPx wide (css/planner.css's narrow
    // breakpoint), or fewer than minCores logical cores, or less than minMemoryGb of device memory.
    phone: { maxWidthPx: 639, minCores: 4, minMemoryGb: 4 },
    // A solve stops at this many seconds, or within absGap points of its bound, whichever comes first.
    timeLimitS: 3,
    absGap: 0.5,
    // A plan that stops more than absGap short of its proven bound is not shown (the engine's move stays); the same
    // problem is solved once more for this many seconds, and shown only if that plan is proven within absGap.
    resolveTimeLimitS: 10,
    // The page gives up on a worker's solve this many seconds after the limit: a stopped solve answers a little past it
    // (3.03 to 3.09 s measured for 3), and a synchronous solve cannot be interrupted, so that worker is ended and
    // replaced. A worker that has not loaded HiGHS by initTimeoutS seconds turns the solver off for the session.
    timeoutMarginS: 2,
    initTimeoutS: 20,
    // The others a problem may buy, per position: the best `points` by weighted points over the mode's horizon, and the
    // best `pointsPerTenth` by weighted points a tenth of £1m, among those the mode can buy; plus the engine's own buys.
    pool: { points: 20, pointsPerTenth: 10 },
    // Robustness stays off the cards until the check on its figures passes (solver plan, §1).
    showRobustness: false,
    // The decision log keeps this many entries, the oldest dropped first.
    logMax: 5000,
    // The vendored HiGHS build: its folder and the sha256 (base64) each file must match to be loaded.
    vendor: { dir: 'assets/vendor/highs/1.15.4/', mjs: '8r39Bx0Zw3RXVqCHAmWJ6SQPMp44MVqG9iaCOueKQDY=', wasm: '8TE04+M157rZhP8Sq+tB6G4O7rF1KuioUyLMaDnfis0=' },
    // Per mode: `enabled`, whether the solver picks its card (off, the card is the engine's move with no solve), and
    // `hitMargin`, points added to the cost of every hit (on top of hitCost) in the solver's objective. The solver is on
    // for the four modes that passed the Phase 4 headline on 2025-26; Now and Ceiling did not. Each margin (0 or 2) is
    // the one with the higher 2024-25 total, a tie going to 0 (docs/decision-engine-backtest.md, "Hit margin").
    modes: {
      now: { enabled: false, hitMargin: 2 },
      longterm: { enabled: true, hitMargin: 2 },
      future: { enabled: true, hitMargin: 0 },
      funds: { enabled: true, hitMargin: 0 },
      ceiling: { enabled: false, hitMargin: 0 },
      structure: { enabled: true, hitMargin: 0 },
    },
  },
};

// Minimum gap between two point-in-time snapshots (js/snapshots.js). The brief
// asks for one a day; a few hours lets the day's price changes and the evening
// press conferences land in separate records without filling storage with
// near-identical copies from every reload.
export const SNAPSHOT_MIN_INTERVAL_MS = 6 * 60 * 60 * 1000;

// How long the Planner waits for this visit's minutes tables to be archived
// (one request per gameweek still missing, js/snapshots.js) before projecting
// on what is stored. A first visit mid-season fetches most of a season; a
// return visit has nothing left to fetch and waits no time at all.
export const GW_TABLES_WAIT_MS = 20000;
