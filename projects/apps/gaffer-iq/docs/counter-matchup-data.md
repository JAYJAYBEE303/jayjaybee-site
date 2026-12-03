# Counter-matchup data (FotMob)

The counter matchup (FEATURE_ENGINE.md §7.2, `js/engine/channel.js`) scores three
shot-share axes per club: set-piece, box and fast-break. Understat used to supply the
per-club tables. Since Understat went down (2026-11-03) they are rebuilt from FotMob
per-match shot maps (Opta xG) by an offline build, and committed as static JSON.
The browser never calls FotMob.

## Pipeline

```
FotMob /api/data/leagues?id=47&season=YYYY/YYYY      fixture list (380 matches)
FotMob /api/data/matchDetails?matchId=…              content.shotmap.shots[] per match
        │  tools/counter-data/fotmob.js   (2 s between requests, 3 retries on 429/5xx,
        │                                   stops when FotMob keeps refusing)
        ▼
.cache/counter-data/{season}/{matchId}.json          git-ignored; only the fields the build reads
        │  tools/counter-data/lib.js      (mapping, aggregation, sentinels)
        ▼
data/counter-matchup/{season}/{slug}.json            one club: {statistics, datesData}
data/counter-matchup/{season}/index.json             manifest: clubs, matchesPlayed, generatedAt
data/counter-matchup/constants.json                  calibration (pooled SDs, weights, decisions)
tools/counter-data/coverage-{season}.md              diagnostics, every run
tools/counter-data/calibration-{season}.md           --calibrate only
```

At boot `js/main.js` loads the manifest and constants (`api.js fetchCounterIndex`),
applies the constants over `CHANNEL_AXIS_POOLED_SD` / `CHANNEL_WEIGHTS`, then fetches
each club's file. Clubs join to FPL teams by name (`buildCounterSlugsByTeamId`,
`canonicalClubKey`). The files are served with `Cache-Control: max-age=0, must-revalidate`
(`vercel.json`), so a fresh build shows up on the next load.

## Mapping

Each shot adds its xG to the shooter's `.xG` and the opponent's `.against.xG` in all
three tables.

| FotMob `situation` | `situation` | `attackSpeed` |
|---|---|---|
| `RegularPlay` | `OpenPlay` | `Normal` |
| `FastBreak` | `OpenPlay` | `Fast` |
| `FromCorner` | `FromCorner` | `Normal` |
| `SetPiece` | `SetPiece` | `Normal` |
| `ThrowInSetPiece` | decision D-1 in `constants.json` | `Normal` |
| `FreeKick` | `DirectFreekick` | `Normal` |
| `Penalty` | `Penalty` (excluded from the set-piece share) | `Standard` |
| own goal (`isOwnGoal`) | excluded everywhere | excluded |
| anything else | the build fails | |

Zones: `isFromInsideBox` false goes to `shotOboxTotal`. True goes to `shotPenaltyArea`,
or to `shotSixYardBox` when `x >= 99.5 && |y - 34| <= 9.16` (105 x 68 m pitch,
attacking toward x = 105). Penalties always go to `shotPenaltyArea`.

FotMob's `FastBreak` is a proxy for Understat's attack speed. It is narrower: FotMob tags
counter-attacks, while Understat timed every possession.

## Schedule

`.github/workflows/counter-data.yml` runs every 2 h 13:00-23:00 UTC Fri-Mon and at
06:00 UTC Tue-Thu. It builds `CURRENT_SEASON` incrementally (only new finished matches)
and commits only when `data/counter-matchup/` changed. It can also be run by hand from
the Actions tab, with `season`, `full` and `calibrate` inputs.

## When the workflow goes red

Nothing is committed and the last good data stays served. Read the log:

- **`unresolved FotMob clubs`**: add the name to `TEAM_NAME_ALIASES` in `js/config.js`.
- **`unknown FotMob situation`**: FotMob added an enum value. Map it in
  `tools/counter-data/lib.js` (`SITUATIONS`) and add it to the test.
- **`FotMob refusing` / `blocked`**: FotMob is rate-limiting or blocking the runner.
  Wait and rerun. Do not add workarounds for bot protection.
- **A share sentinel** (band or for/against gap): a mapping bug, or a changed FotMob
  field. Investigate. Never widen the bands to make it pass.
- **`expected 380` / `without shots`**: FotMob served a partial list or a match
  has no shot map yet. Usually transient. Rerun later.

## Season rollover (July)

1. Bump `CURRENT_SEASON`, `UNDERSTAT_PREV_SEASON` and the history list in `js/config.js`
   (the understat-compat rules apply as before).
2. Once the old season is finished, run the workflow with `season` = the old season,
   `full` and `calibrate` ticked. This rewrites `constants.json` from a whole season.
3. The scheduled runs then build the new season. Early on, the share sentinels are
   skipped until every club has 10 matches, because they are noise before that.

## Calibration

`--calibrate` on a finished season writes the pooled SDs
(`sqrt(pstdev_for² + pstdev_against²)`, as `docs/superpowers/derive_constants.py`),
decides D-1 (throw-ins) by the league set-piece mean closest to Understat 2025's 0.2562,
and keeps the weights (D-3: there is no Understat per-club cache to measure FastBreak
against). A provisional (in-progress season) calibration never replaces a full-season one.
