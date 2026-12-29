# F1 Race Replay

Browser replay of any F1 race or sprint from 2023 on: cars moving on the
track map with DRS zones (ERS and active aero from 2026), track colour that follows SC, VSC and red flags,
and a simulated safety car. A strip at the top shows the leaders and their gaps,
and opens to a tile for every driver with interval, tyre and age, plus PIT and OUT.
Beside the map, a race order tower lists every driver with the gap to the leader or to the car
ahead (best-lap differences in practice and qualifying); click a row to follow that driver.
There's also weather, the race-control feed, an event bar
under the scrubber, and play/pause, scrubbing and 0.1×–256× speed. Press H
for shortcuts. Below the map, insight tabs show live telemetry for the
drivers you pick, lap-time and position charts, gaps, sector times, and tyre
stints, all limited to what has happened so far in the replay.

The first screen keeps to who is ahead, by how much and what just happened. Detail sits
one tap away in three expanders, whose closed line shows the headline value: race control
(latest message), the leaders strip and Car data (speed and tyre). Map layers are always in view
under the playback bar, and units in the header. Don't nest them, and don't set `open` from React: the browser keeps it through the
4 Hz re-render.

Practice, qualifying, sprint qualifying and sprint sessions replay the same way. Qualifying shows Q1/Q2/Q3
best times, and a Fastest lap tab compares drivers' speed, throttle, brake and gear over their best lap; each
graph, or all four, expands to a large window. The map can switch from the circuit to a circle, to show how
far round the lap cars are from each other; the track reshapes from one to the other, and the circle runs the
same way round as the circuit. Three more map layers, under the playback bar, start off: corner numbers (circuit view),
lines where each sector starts, and each driver's place and time to the car ahead in the race, whoever is
nearby on the track. In races, the timeline marks every tenth lap. Expand (or F) gives the map the whole window, with the playback bar and, where it fits,
the race order; Close, F or Esc goes back. Speeds read in km/h or mph. C and A open live championship
standings. The Telemetry tab also shows measured tyre wear (seconds per lap, and time lost against new tyres).
The map is rotated to match TV graphics where the circuit data allows. Playback preferences are remembered,
and session data is saved in the browser so races reopen instantly, The staged roadmap to full parity is in
`PLAN.md`.

It is a web port of the race view from
[f1-race-replay](https://github.com/IAmTomShaw/f1-race-replay), a desktop
Python app. That app pulls data with FastF1 in Python. This one reads the
public [OpenF1](https://openf1.org) API straight from the browser, so it
needs no backend. It's built with Vite, React and TypeScript.

## Files

- `index.html`: page shell (Vite entry)
- `src/main.tsx`: React root; renders the real app, or the mock under `?scenario=` in dev
- `src/RealApp.tsx`: the real data source: `useReplay` plus tab, standings and selection state, as a `Source` for the page
- `src/snapshot.ts`: the view contract (`Snapshot`, `Actions`, `Source`; types only)
- `src/toSnapshot.ts`: pure adapter from the race model to a `Snapshot`
- `src/viewModel.ts`: pure `Snapshot` to view model (colours, labels, layout values the components bind)
- `src/ui/`: page components (header, session bar with race control, focus card, track panel, race order tower, leaders strip and driver tiles, analysis tabs, line chart, dialogs) and their CSS
- `src/tokens.css`, `src/app.css`: design tokens and shared classes
- `src/useShortcuts.ts`, `src/useDialogs.ts`: keyboard shortcuts and the help/standings dialogs, shared by both sources
- `src/paint.ts`: token-themed canvas painters for the track map and charts
- `src/useReplay.ts`: replay engine hook: season and race loading, load errors and retry, frame loop, playback, preferences
- `src/openf1.ts`: OpenF1 fetching (spacing, `429` backoff, Cache API) and map rotation
- `src/ers.ts`: the 2026 rules, Overtake and the ERS estimate (see below)
- `src/aero.ts`: the FIA's active aero zones for each 2026 circuit (see below)
- `src/loaders.ts`: background loaders (car positions, DRS and ERS zones, telemetry, fastest-lap traces)
- `src/race.ts`: race model and the readouts the panels show (leaderboard, race control, standings)
- `src/tower.ts`: what the race order tower prints in its gap column (gap, interval, +1 LAP, PIT, OUT, or a dash)
- `src/trackMarks.ts`: corner numbers and sector ends (where they are, and where their labels fit)
- `src/replay.ts`: pure helpers (binary search, interpolation, track outline)
- `src/drawMap.ts`: real race to map scene for the painter
- `src/circle.ts`: the circle view (lap direction, lap share to ring position, the gap between two drivers)
- `src/morph.ts`: the animated switch between circuit and circle (clock, in-between geometry)
- `src/mock/`: dev-only mock source (simulation, controller, `MockApp`); never in the production build
- `check.ts`, `check-design.ts`: `npm test` asserts the race model, adapter, mock, view model, shortcuts and map scenes (plain node, no test framework)
- `check-tower.ts`: the race order tower's rules, on node's built-in test runner
- `check-track.ts`: the optional map layers, same runner
- `test/`: shared race fixture, real circuit outlines and the design reference's golden output
- `vercel.json`: Vercel builds with `npm run build` and serves `dist/`

## Swapping the data source

The page (`src/ui/Page.tsx`) renders whatever a `Source` gives it: a
`Snapshot` (plain data), `Actions` (play, seek, select, …) and the map
canvas ref. To feed it from somewhere else, implement `Source` from
`src/snapshot.ts`. `src/RealApp.tsx` is the OpenF1 implementation; the mock
in `src/mock/` is the second one.

A `Source` also owns painting its `mapRef` canvas: the real source paints in
`useReplay`'s frame loop via `drawMap`, the mock in `MockApp`'s rAF loop via
`paintMap`.

## Dev scenarios

In `npm run dev`, `?scenario=<name>` swaps OpenF1 for the mock source:
`live`, `safety-car`, `vsc`, `red-flag`, `feed-dropped`, `retirements`,
`chequered`, `qualifying`, `loading`, `no-session`. The mock is reachable
only in dev; `vite build` leaves it out.

## Publishing to jayjaybee.com

The main site's Vercel project has no build step: it serves the committed `_site/` folder as it is,
the same way it serves the other apps. So the built F1 Live app is committed there too:

```
npm run publish:site   # builds, then replaces _site/projects/apps/f1live/ with dist/
git add -A ../../../_site/projects/apps/f1live && git commit && git push
```

Run it after any change to the app. A Jekyll rebuild of `_site/` wipes that folder (the source is
excluded in `_config.yml` so Jekyll can't copy it), so run it again afterwards. `f1-live-alpha.vercel.app`
is a separate Vercel project that builds the app itself; jayjaybee.com no longer depends on it.

## Run locally

```
npm install
npm run dev       # dev server, http://localhost:5173/
npm test          # logic checks
npm run build     # type-check + production build into dist/
npm run preview   # serve dist/ at http://localhost:4173/
```

## Data notes

- Car positions come in 5-minute windows (`/v1/location`), fetched in the
  background starting at the playhead. Playback shows "Buffering" until the
  window under the playhead has arrived.
- Requests are spaced about 400 ms apart to stay under OpenF1's free-tier
  rate limit. A `429` response is retried with backoff.
- OpenF1 has no map rotation or corner positions; both come from
  MultiViewer's circuit data. Without it (new circuits can be missing) the map stays unrotated and unnumbered.
- Nor does it say where sectors end. That is measured: the median place cars are when their sector times are set,
  which agrees to about 10 m from lap to lap. No lines are drawn when there are too few laps or they disagree.
- A failed load (session, car positions) shows the Feed lost banner;
  Reconnect re-runs the step that failed.
- `intervals` gives each car's gap to the leader and to the car ahead every few seconds, in races only. It can
  be null, and it goes quiet over a pit stop, so the tower shows a dash until the car is timed again.
- A `pit` row is stamped when the car leaves, so a stop runs from `date - pit_duration` to `date`.
- `position` counts out-laps in qualifying. Outside races the order comes from best laps instead, leaving out
  times race control has deleted. A segment starts at its green light, not at the previous chequered flag.
- Before 2023 there's no OpenF1 data. Supporting older seasons would need a
  FastF1 export to static JSON.

## 2026: Overtake and ERS instead of DRS

From 2026 OpenF1's `drs` is empty, and it has no battery, Boost, Overtake use or wing position. The app shows what can
be known, and marks what it works out as "est.":

- **Overtake on/off** is race control's own message. A safety car or red flag turns it off without one; after a virtual
  safety car it comes back without one.
- **The OT line** on the map (races, with the ERS switch) is the FIA's detection point, read off its circuit maps like the
  active aero zones.
- **OT** beside a driver: with Overtake on, they passed that point less than a second after the car before them. It lasts
  until they pass it again. The times come from the position data, about four a second: against exact times at the start
  line and the sector ends, gaps are typically 65 ms out, so a gap very near one second can go either way. The feed
  doesn't say who really has Overtake or uses it. Where the detection point isn't known, the start line stands in.
- **ERS** comes from how hard a flat-out car accelerates. Power per kg falls in two groups, engine only and engine plus
  battery (checked on eight 2026 races). Below 180 km/h, near top speed and between the groups it says "unclear".
- **ERS zones** are where most cars do one or the other on an ordinary mid-race lap; in other sessions, the fastest lap.
- **Active aero zones** (purple edges, own switch) are where the rules let drivers open their wings, not who did. They were
  read off the coloured lines in the "Circuit Map" PDF the FIA publishes for each event, laid over a real lap; the
  document's own distances agree to a few metres at most circuits. While race control has declared low grip, the FIA's low
  grip zones show instead. A new circuit, or a changed one, needs new entries in `src/aero.ts`. Monaco has none.

Up to 2025 nothing changes.
