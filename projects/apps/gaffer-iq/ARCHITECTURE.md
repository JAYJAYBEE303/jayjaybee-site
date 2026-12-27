# ARCHITECTURE.md

> **Gaffer IQ** - a personal Fantasy Premier League (FPL) analysis tool that provides a deeper read on fixtures than the official FPL app.
>
> This document is the canonical description of *how the system is built*. If you are an AI assistant or developer joining this project, read this document **and** `FEATURE_ENGINE.md` before writing any code. Decisions here are deliberate. Do not "modernise" them (e.g. do not introduce React, a build step, or a backend database) without an explicit instruction from the project owner.

---

## 1. What Gaffer IQ is (and is not)

Gaffer IQ is a **single-user, client-heavy web app** that ranks and analyses FPL fixtures and players using metrics the official app does not expose. The official FPL app gives you a crude 1–5 Fixture Difficulty Rating (FDR). Gaffer IQ replaces that with a composite, multi-factor model (see `FEATURE_ENGINE.md`).

It **is**:
- A personal tool. There is no auth, no multi-tenancy, no user accounts, no public sign-up.
- A static frontend (HTML/CSS/vanilla JS) plus **one** serverless function used purely as a CORS proxy.
- Hosted on Vercel, always-on, requiring no local server to use day-to-day.

It is **not**:
- A React/Vue/Svelte app. No framework. No JSX. No virtual DOM.
- A Python project. There is zero Python anywhere in the stack.
- A product with a build pipeline (no webpack, no Vite, no bundler, no transpilation). Files are served as authored.
- A betting tool, a price-prediction engine, or a public SaaS - at least not in the phases this document covers.

The guiding principle: **the proxy is dumb, the client is smart.** All analytical logic lives in the browser. The serverless function does as little as legally possible - it fetches and forwards.

---

## 2. High-level system diagram

```
                          ┌─────────────────────────────────────┐
                          │            BROWSER (client)           │
                          │                                       │
   ┌──────────────┐       │  index.html                          │
   │   You (user) │──────▶│   ├── css/  (presentation only)       │
   └──────────────┘       │   └── js/   (all logic & analytics)   │
                          │        ├── api.js      ← data layer   │
                          │        ├── store.js    ← state cache   │
                          │        ├── engine/     ← FEATURE_ENGINE│
                          │        └── modules/    ← feature views │
                          └───────────────┬───────────────────────┘
                                          │ fetch('/api/fpl?path=…')
                                          ▼
                          ┌───────────────────────────────────────┐
                          │      VERCEL SERVERLESS FUNCTION         │
                          │      /api/fpl.js  (CORS proxy)          │
                          │  - validates `path` against allowlist  │
                          │  - forwards to fantasy.premierleague    │
                          │  - sets CORS + cache headers            │
                          └───────────────┬───────────────────────┘
                                          │ https
                                          ▼
                          ┌───────────────────────────────────────┐
                          │   OFFICIAL FPL API (read-only, public)  │
                          │   fantasy.premierleague.com/api/...     │
                          └───────────────────────────────────────┘

   (Phase 3+) External supplementary sources are fetched through the
   same proxy via additional allowlisted upstreams (e.g. understat-style
   xG data). See §7.
```

---

## 3. Folder & file structure

### Monorepo context

Gaffer IQ lives inside a larger site repository (`jayjaybee-site`) as a subfolder. It is configured as its own **separate Vercel project** with the root directory set to `projects/gaffer-iq`. This means Vercel treats `projects/gaffer-iq/` as if it were the repo root - the `api/` folder is picked up correctly, and the frontend and proxy share the same origin.

**Do not scaffold Gaffer IQ files at the repo root.** All files below belong inside `projects/gaffer-iq/` within the repo. When Vercel deploys, it sees only this subtree.

```
jayjaybee-site/                   ← repo root (not Gaffer IQ's concern)
└── projects/
    └── gaffer-iq/                ← Vercel project root for Gaffer IQ
        ├── index.html
        ├── vercel.json
        ├── package.json
        ├── README.md
        ├── ARCHITECTURE.md
        ├── CONVENTIONS.md
        ├── FEATURE_ENGINE.md
        ├── ROADMAP.md
        ├── api/
        │   └── fpl.js
        ├── css/
        │   ├── base.css
        │   ├── layout.css
        │   ├── components.css
        │   ├── landing.css
        │   ├── matchup.css
        │   ├── fixtures.css
        │   ├── ranker.css
        │   ├── dashboard.css
        │   └── planner.css
        ├── tools/
        │   ├── minutes/
        │   ├── backtest/
        │   └── points/
        └── js/
            ├── main.js
            ├── config.js
            ├── api.js
            ├── store.js
            ├── util.js
            ├── squadImport.js
            ├── snapshots.js
            ├── engine/
            │   ├── normalise.js
            │   ├── fixtures.js
            │   ├── standings.js
            │   ├── h2h.js
            │   ├── form.js
            │   ├── style.js
            │   ├── counter.js
            │   ├── composite.js
            │   ├── prices.js
            │   ├── ledger.js
            │   ├── feasibility.js
            │   ├── minutes.js
            │   ├── price-adapter.js
            │   ├── points.js
            │   ├── team-goals.js
            │   ├── ceiling.js
            │   ├── projections.js
            │   ├── squad-value.js
            │   ├── decision.js
            │   ├── robustness.js
            │   ├── robustness-worker.js
            │   └── solver/
            │       ├── model.js
            │       ├── problem.js
            │       ├── plan.js
            │       ├── rescore.js
            │       ├── highs.js
            │       └── worker.js
            └── modules/
                ├── landing.js
                ├── landingIntro.js
                ├── matchup.js
                ├── fixtures.js
                ├── ranker.js
                ├── dashboard.js
                ├── planner.js
                └── planner-solver.js
```

### Authoritative file layout (from Vercel's perspective)

This is what Vercel sees as the project root. Create files exactly here within `projects/gaffer-iq/`. Do not nest deeper than necessary.

```
gaffer-iq/                          (= projects/gaffer-iq/ in the repo)
├── index.html                  # Single page; the app shell. Hosts all module views.
├── vercel.json                 # Vercel config: routing, headers, function settings.
├── package.json                # Declares the project; NO runtime deps for the frontend.
│                               #   Used only so Vercel detects Node for the function.
├── README.md                   # One-paragraph "what is this + how to run locally".
├── ARCHITECTURE.md             # ← this file
├── CONVENTIONS.md
├── FEATURE_ENGINE.md
├── ROADMAP.md
│
├── api/
│   └── fpl.js                  # THE serverless proxy. Single file. See §5.
│
├── css/
│   ├── base.css                # Reset, CSS variables (design tokens), typography.
│   ├── layout.css              # App shell, grid, nav.
│   ├── components.css          # Reusable component styles (cards, tables, badges, pills).
│   ├── landing.css             # Landing page only, every rule nested under `.landing`.
│   ├── matchup.css             # Matchup Analyser only, every rule nested under `.mx`.
│   ├── fixtures.css            # Fixtures only, every rule nested under `.fc`.
│   ├── ranker.css              # Player Ranker only, every rule nested under `.rk`.
│   ├── dashboard.css           # GW Dashboard only, every rule nested under `.db`.
│   ├── planner.css             # Transfer Planner only, every rule nested under `.pl`.
│   └── showcase.css            # The showcase page only, every rule nested under `.sc`.
│
├── showcase/index.html         # /showcase/: a scroll-driven introduction for new users. Its own
│                               #   document, not a hash route; it opens the app by ordinary links.
│
├── assets/
│   ├── fonts/, fonts.css       # The self-hosted display fonts.
│   ├── landing/                # The landing intro as a film, and its last frame, each in a wide and an upright
│   │                           #   version. Rendered in Blender by the scripts in docs/landing-film/.
│   ├── showcase/               # Pictures of the app for the showcase; written by tools/showcase/screens.js.
│   └── vendor/highs/1.15.4/    # HiGHS as WebAssembly, for the Planner's solver (§4); hashes pinned.
│
├── data/
│   ├── counter-matchup/        # {season}/{slug}.json + index.json: per-club shot tables for the
│   │                           #   counter matchup, and constants.json (calibration). Built from
│   │                           #   FotMob by tools/counter-data (scheduled Action); committed.
│   ├── showcase/snapshot.json  # Dated FPL data the showcase falls back to; written by
│   │                           #   tools/showcase/snapshot.js, committed.
│   └── understat-compat/       # league-EPL-{2021..2025}.json: the finished seasons in Understat's
│                               #   post-rename shape, built from vaastav's FPL results (§6).
│                               #   Generated by tools/understat-compat; committed.
│
├── tools/                      # Offline Node scripts. Never loaded by the app.
│   ├── minutes/                # Fits the minutes model and writes REPORT.md (download.js,
│   │                           #   fit.js; lib.js holds the maths). data/ is gitignored.
│   ├── backtest/               # vaastav's past seasons (download.js; data/ is gitignored);
│   │                           #   history.js: each season, and its fixture schedule, as it
│   │                           #   stood before a planning GW; run.js: the decision backtest
│   │                           #   (lib.js simulates a season; milp.js runs the MILP referee
│   │                           #   in it; solver.js the app's own solver path), written to
│   │                           #   docs/decision-engine-backtest.md.
│   ├── points/                 # Fits the points model and scores it on a held-out season;
│   │                           #   writes REPORT.md (fit.js; model.js builds the model,
│   │                           #   lib.js holds the maths).
│   ├── showcase/               # snapshot.js: captures data/showcase/snapshot.json from live FPL,
│   │                           #   less every field the app's normalisers never read. screens.js: photographs
│   │                           #   the running app into assets/showcase/ and js/showcase/screens.js, with
│   │                           #   most-owned.js's squad. Needs Playwright.
│   └── understat-compat/       # build.js writes data/understat-compat/*.json from vaastav's
│                               #   fixtures.csv + teams.csv; lib.js is the pure converter.
│
└── js/
    ├── main.js                 # ENTRY POINT (ESM). Imports modules, reads URL hash to
    │                           #   pick the active view, wires nav,
    │                           #   subscribes to store events. The ONLY script in index.html.
    ├── config.js               # Constants: weights, thresholds, horizon defs, endpoints.
    ├── api.js                  # Data-access layer. The ONLY file that calls fetch().
    ├── store.js                # In-memory + sessionStorage cache. App state. Pub/sub.
    ├── util.js                 # Pure helpers: math, formatting, array ops. No DOM, no fetch.
    ├── squadImport.js          # Squad import shared by Dashboard and Planner: picks (the week
    │                           #   before, in a Free Hit week), bank, purchase-price ledger.
    ├── snapshots.js            # Point-in-time archive in IndexedDB: a bootstrap record per
    │                           #   fresh fetch + a minutes/points table per played GW, and the
    │                           #   solver's decision log (what each Planner card advised).
    │
    ├── engine/                 # The analytical brain. Pure functions. No DOM.
    │   ├── normalise.js        # Builds clean internal models from raw FPL payloads.
    │   ├── fixtures.js         # Fixture difficulty, home/away splits, fixture history.
    │   ├── standings.js        # League table + one team's season, from played fixtures.
    │   ├── h2h.js              # Head-to-head record between two clubs, across seasons.
    │   ├── form.js             # Team form & player form calculations.
    │   ├── style.js            # Team xG profiles (styleClash itself is unwired - FEATURE_ENGINE §8.1).
    │   ├── counter.js          # Position-based counter-matchup scoring.
    │   ├── composite.js        # Combines all metrics → composite matchup score.
    │   ├── lineup.js           # Starting XI/bench selection. Shared by dashboard.js and
    │   │                       #   squad-value.js - see note below.
    │   ├── prices.js           # Price-move signal, season price change, sell price (calcSellPrice).
    │   ├── ledger.js           # Purchase prices and banked free transfers, from a manager's
    │   │                       #   transfer list and history (decision engine).
    │   ├── feasibility.js      # Whether FPL would accept one transfer (decision engine).
    │   ├── minutes.js          # The minutes model: features from a player's record and the
    │   │                       #   fitted appear / start / 60-minute heads (tools/minutes).
    │   ├── price-adapter.js    # The only reader of FPL's undocumented price-change predictor:
    │   │                       #   chances of a fall / rise, or the transfer-flow estimate.
    │   ├── points.js           # The points model: a player's expected points in a fixture he
    │   │                       #   plays, part by part under FPL's rules (tools/points).
    │   ├── team-goals.js       # Each club's expected goals for and against a fixture, from its
    │   │                       #   players' season xG / xGC and last season's rating.
    │   ├── ceiling.js          # Ceiling's upper tail: Monte Carlo draws of a GW's points from the
    │   │                       #   points model's parts (teammates share team goals); squad quantiles.
    │   ├── projections.js      # Per player, per GW of the horizon: xpts, pZero, xptsIfPlays,
    │   │                       #   pStart, p60 - the decision engine's data contract.
    │   ├── squad-value.js      # V_t(S): best XI + captain + expected autosubs (+ Bench Boost).
    │   ├── decision.js         # Every legal transfer scored as a change in V over six mode
    │   │                       #   presets: one move, roll or wait per mode, KeepValue/OutScore per player.
    │   ├── robustness.js       # How often each mode's moves come out best when the engine re-runs on
    │   │                       #   seeded noisy inputs (3/2/1 for each run's top three).
    │   ├── robustness-worker.js # Module worker entry: runs robustness.js off the page's main thread
    │   │                       #   (and the solver's re-scoring of a pick, rescore.js).
    │   ├── solver/             # The Planner's multi-week solver (docs/decision-engine.md, "The solver").
    │   │   ├── model.js        # The MILP: a multi-week transfer plan as an LP-format model for HiGHS,
    │   │   │                   #   and a solution read back. Pure.
    │   │   ├── problem.js      # A mode as a setting (weights, kept players, pool, end values), and
    │   │   │                   #   that setting as the model's input. Pure.
    │   │   ├── plan.js         # A solved plan as ordered moves and a card; the protected-sale check;
    │   │   │                   #   gain over rolling; alternatives. Pure.
    │   │   ├── rescore.js      # Robustness of the pick: re-scoring under the engine's noisy inputs.
    │   │   ├── highs.js        # Loads the vendored HiGHS from bytes and solves a problem.
    │   │   └── worker.js       # Module worker entry: fetches highs.wasm against its pinned hash,
    │   │                       #   answers init and solve messages.
    │   └── season.js           # Whole-season model for the Full Season strip: per-GW matchups,
    │                           #   postponement inference, chip windows (FEATURE_ENGINE §15).
    │
    ├── showcase/               # The showcase page. Shares the engine, api.js and tokens with the app;
    │   │                       #   nothing in the app imports it.
    │   ├── main.js             # Entry: page state, controls, loading, GSAP (§4).
    │   ├── stage.js            # The signature moment: numeral, 46 pieces, rack.
    │   ├── shards.js           # Pure: cuts a numeral into equal pieces of ink.
    │   ├── tour.js             # The app's pages as 3D slabs that scroll themselves, and the closing shelf.
    │   ├── screens.js          # Generated: size, date and chapters of each picture in assets/showcase/.
    │   ├── html.js             # Shared markup and formatting.
    │   ├── worker.js           # Module worker entry: loads the data and scores the fixtures.
    │   ├── data.js             # Live FPL data within 8 s, or the snapshot.
    │   └── model.js            # Pure: the page's view model over the app's engine.
    │
    └── modules/                # The feature views. These OWN the DOM; engine never does.
        ├── landing.js          # Landing page - the front page at the bare URL.
        │                       #   Presentational, fixed sample figures. The dialog,
        │                       #   and the exit into / return from a module.
        ├── landingIntro.js    # Skip/replay for the landing intro. The timeline is CSS
        │                       #   (landing.css); on wide landscape and on upright screens a film stands
        │                       #   in for the CSS scene and is the clock. Changes from one film to the other on
        │                       #   the same frame when the shape does. Loads before main.js, imports nothing.
        ├── matchup.js          # Matchup Analyser: command bar + fixture/team drawers,
        │                       #   score tape, breakdown, counter donuts, 10-GW outlook.
        ├── counterNotice.js    # Pure: the red "data unavailable" bar above the Matchup page's
        │                       #   Counter-matchups (switched off: commented out in matchup.js)
        │                       #   and the "Shot data: FotMob" source line under them.
        ├── fullSeason.js       # Full Season strip on the Matchup page: GW1–38 ribbon, chip
        │                       #   rail, expand/collapse choreography (FEATURE_ENGINE §15).
        ├── fixtures.js         # Fixtures: matchday clock + match report drawer, league
        │                       #   table, club season ribbon, H2H meeting chart.
        ├── ranker.js           # Player Ranker: Top pick / head to head / fixture run,
        │                       #   paged ranked list, filters drawer.
        ├── dashboard.js        # GW Decision Dashboard: squad board / team sheet, captain,
        │                       #   breakdown and risk panels.
        ├── planner.js          # Transfer Planner: settings bar, chip plan, one card per mode,
        │                       #   captain and XI, sell/hold table, squad drawer, import.
        └── planner-solver.js   # The Planner's solver runner: module workers, queue and the card each
                                #   mode shows as the solver answers (no DOM; planner.js paints).
```

**`pickStartingXI` (`engine/lineup.js`) is shared between the Dashboard and the decision engine** - it used to be defined only inside `modules/dashboard.js` and was lifted out so the app has one rule for "your starting XI". The decision engine's squad value (`engine/squad-value.js`) passes a gameweek's `xpts` as the optional value accessor in place of `expectedPoints`, and the Planner's captain and XI panel and drawer markers show that engine's pick (`DecisionResult.lineup`), so one screen never shows two XIs. See `FEATURE_ENGINE.md` §14.1.

### Hard rules about this structure
1. **Only `api.js` is allowed to call `fetch()`.** Modules and engine never fetch directly. This keeps the network surface in one place and makes caching and the proxy boundary trivial to reason about.
2. **Everything under `engine/` is pure.** Given the same inputs, it returns the same outputs. No DOM access, no `window`, no `fetch`, no `Date.now()` baked into a metric (pass the current GW in explicitly). This makes the analytics independently testable and reusable across all four modules.
3. **Everything under `modules/` owns rendering.** Modules read from `store`, call `engine` functions, and write to the DOM. They are the only place `document.querySelector` etc. should appear (besides a tiny bootstrap in `index.html`'s entry script).
4. **`config.js` holds every tunable number.** No magic numbers in engine code. Weights, thresholds, the definition of "form window", horizon GW counts - all live in `config.js` so the model can be tuned in one place. See `FEATURE_ENGINE.md` for what these values mean.

---

## 4. Module loading strategy (no bundler)

Because there is no build step, modules are loaded as **native ES modules**, and there is exactly one entry point: **`js/main.js`**.

- `index.html` includes **one and only one** script tag: `<script type="module" src="js/main.js"></script>`. Nothing else. Every other file enters the dependency graph by being `import`ed (directly or transitively) from `main.js`.
- `main.js` is the bootstrap. Its responsibilities, and *only* these: import the four modules, kick off the initial data load via `api.js`/`store`, read the URL hash to decide which module view is active, wire up the nav, and subscribe to `store` events (`data:ready`, `data:error`). It contains **no analytical logic** and **no per-module rendering** - it delegates to the modules.
- Use `import`/`export` (ESM) throughout. No global `window.GafferIQ` namespace, no IIFE pattern, no `<script>` tag per file. One entry module, dependency graph resolved by the browser.
- This works on Vercel and locally with any static file server. It does **not** work from `file://` (ESM + CORS), so local dev uses `npx serve` or `vercel dev` (documented in README).

**One external runtime import: GSAP (showcase only).** `js/showcase/main.js` loads GSAP 3.12.5 and ScrollTrigger from jsDelivr with a dynamic `import()`. Dynamic, not static, so a blocked or slow CDN costs only the motion: without it, or with reduced motion, the showcase is an ordinary page with nothing missing. The landing page used the same import until its redesign; its intro is now CSS keyframes and loads no library. Self-hosted assets live in `assets/` (the Anton display font, declared in `base.css`).

**One self-hosted WebAssembly build: HiGHS, the Planner's multi-week solver.** `assets/vendor/highs/1.15.4/` holds `highs.mjs`, `highs.wasm`, the MIT `LICENSE` and a `README` naming the source package and how to update. Nothing loads it at start-up: the solver worker (`js/engine/solver/worker.js`) is created on first use. It fetches `highs.wasm` with the file's SHA-256 as the fetch's `integrity` (both hashes are pinned in `DECISION_ENGINE.solver.vendor`, and `tests/engine/solver/vendor.test.js` checks the shipped files against them), so a changed file fails to load and the Planner stays on the single-move engine. `worker.js` is the one file under `engine/` that fetches, and what it fetches is a same-origin static file, not data: data still goes through `api.js` alone.

**CSP.** No Content-Security-Policy is set today, by this project's `vercel.json` or by the main site's (checked), so the WebAssembly and the module worker need nothing. If a policy is ever added, its `script-src` needs `'wasm-unsafe-eval'` (WebAssembly will not compile without it), its `worker-src` `'self'`, and its `connect-src` `'self'` for the wasm fetch.

> **Phase 0 scaffolding note:** `main.js` is the very first JS file to create, before any module. It is listed at the top of the `js/` tree in §3. Nothing renders until it exists, because it is the only thing `index.html` loads.

---

## 5. The Vercel proxy (`api/fpl.js`)

### Why it exists
The official FPL API (`https://fantasy.premierleague.com/api/...`) does **not** send permissive CORS headers, so a browser cannot call it directly. The serverless function sits in the same origin as the frontend (both on the Vercel deployment) and forwards requests server-side, where CORS does not apply.

### What it does - and nothing more
1. Accepts `GET /api/fpl?path=<encoded-fpl-path>`.
2. **Validates `path` against a strict allowlist** of known FPL endpoints (see below). Rejects anything else with `400`. This prevents the proxy being used as an open relay.
3. Fetches `https://fantasy.premierleague.com/api/<path>` server-side with a sane `User-Agent`.
4. Forwards the JSON back with:
   - `Access-Control-Allow-Origin: *` (fine for a personal tool; can be tightened to the deployment origin later).
   - `Cache-Control` tuned per endpoint (bootstrap data is near-static within a GW; live data is not - see §6).
   - Most allowlist entries carry a fixed `cache` string. The two season-scoped Understat entries carry `cacheFor(path)` instead, because their cacheability depends on **which** season was asked for: a finished season can never change and is served `immutable` for a year (and cached at the edge via `s-maxage`), while the current season keeps a short window. `seasonCache()` derives "which season is current" from the date rather than a constant, so it does not become a second thing to bump every close season alongside `UNDERSTAT_SEASON`. Entries declaring neither fail closed to `no-store`: an uncached response is a performance bug, a wrongly-cached one is a correctness bug that outlives the deploy.
5. On upstream failure, returns the upstream status and a small JSON error envelope `{ "error": "...", "upstream": <status> }`.

### Allowlist (Phase 1)

> **Critical for the implementer:** some of these endpoints are *parameterised* (the player id and GW number vary), so the proxy must validate by **pattern match**, not by string equality against a fixed list. A naive `ALLOWED.includes(path)` check will reject every `element-summary/<id>/` request because the id changes. Match each incoming `path` against the regexes below, in full (anchored `^…$`), and reject anything that doesn't match exactly one of them.

The proxy permits only these path patterns:

| Endpoint | Anchored regex | Notes |
|---|---|---|
| Bootstrap | `^bootstrap-static/$` | static, no params |
| All fixtures | `^fixtures/$` | static |
| Fixtures for a GW | `^fixtures/\?event=\d{1,2}$` | `event` is 1–2 digits (GW 1–38); reject non-numeric |
| Player summary | `^element-summary/\d{1,4}/$` | **parameterised** - id is 1–4 digits |
| GW live points | `^event/\d{1,2}/live/$` | **parameterised** - GW is 1–2 digits; dashboard use, Phase 2 |

> The table above is the **Phase 1** set. Later phases added more, each still an anchored pattern in the same file: `entry/…` and `me/` for squad import (Phase 4-1), `entry/{id}/transfers/` and `entry/{id}/history/` for the decision engine's purchase-price ledger and free-transfer count, and a separate `ALLOWED_UNDERSTAT_PATTERNS` array reached via `?source=understat` - `league/EPL/{season}`, `team/{slug}/{season}`, plus `match/{id}` and `matchdata/{id}` for the Fixtures tab's match feed (§7). `api/fpl.js` is the source of truth; read it before assuming an endpoint is reachable.
>
> `match/{id}` is the one route that forwards a **page** rather than a JSON endpoint, because Understat server-renders the match timeline and publishes those minutes nowhere in JSON. The proxy still answers JSON - it wraps the markup as `{ html }` - so the client contract is unchanged and rule 2 below still applies unmodified. Parsing happens client-side in `js/api.js`, never in the proxy.

Validation contract for `api/fpl.js`:
1. Read and `decodeURIComponent` the `path` query param. If absent → `400`.
2. **Normalise defensively first:** reject any `path` containing `..`, a leading `/`, a scheme (`http:`, `https:`, `//`), or a host. The proxy only ever builds `https://fantasy.premierleague.com/api/<path>` from a path *fragment* - never a full URL. This is what stops it being used as an open relay.
3. Test the cleaned `path` against the anchored patterns above. If **none** match → `400 Bad Request` with the error envelope. If one matches → forward.
4. The numeric bounds (`\d{1,4}` for player id, `\d{1,2}` for GW) are loose sanity guards, not correctness guarantees - an out-of-range id simply 404s upstream, which the proxy forwards through. The point of the digit class is to keep the matcher tight, not to validate FPL's id space.

Keep these patterns in a single `ALLOWED_PATTERNS` array at the top of `api/fpl.js` so the allowlist is auditable at a glance. When Phase 3 adds external sources, add them as **named routes** (e.g. `?source=xg&path=...`) with their *own* pattern array per source - never a free-form URL parameter, and never relax rule 2.

### What the proxy must NOT do
- It must not contain analytical logic. No scoring, no aggregation. (That all lives in `engine/`.)
- It must not store data. No database, no KV. Caching is via HTTP headers + the client-side `store`.
- It must not require secrets for the core FPL API (it's public). If a Phase 3 source needs a key, read it from a Vercel environment variable; never commit it.

### `vercel.json`
Configures:
- The function runtime (Node).
- A rewrite so `/api/fpl` maps to `api/fpl.js` (Vercel does this by convention, but pin it explicitly).
- Static caching headers for `css/` and `js/` assets, and a year-long `immutable` one for the versioned `assets/vendor/highs/1.15.4/` folder (a new HiGHS version goes in a new folder with its own header).

---

## 6. How the frontend fetches & processes data

The data flow is a strict one-way pipeline. **Raw → Normalised → Metrics → View.**

```
api.js  ──fetch via proxy──▶  raw FPL JSON
   │
   ▼
store.js  ──caches raw payloads (session) + exposes getters
   │
   ▼
engine/normalise.js  ──▶  clean internal models (Team, Player, Fixture)   [see §8]
   │
   ▼
engine/{fixtures,form,style,counter}.js  ──▶  per-factor metrics
   │
   ▼
engine/composite.js  ──▶  composite matchup score per (team, fixture) and per (player, fixture)
   │
   ▼
modules/*  ──▶  read scores, render DOM for the active horizon
```

### Fetch strategy
- On app load, `api.js` fetches `bootstrap-static/` and `fixtures/` **once** and hands them to `store`. These two payloads power almost everything.
- `element-summary/<id>/` is fetched **lazily and on demand** (e.g. when the user opens a player in the ranker or expands a matchup), then cached in `store`. Never bulk-fetch all ~700 players' summaries on load - that's ~700 requests; it's slow and abusive to the API. **Sanctioned exception:** the Ranker's "Last Season" Avg Pts/GW toggle (FEATURE_ENGINE.md §10.1) does load every summary, but only on an explicit button click, staggered into small chunks with a yield between each - never automatically on load.
- `event/<gw>/live/` is fetched by the dashboard only when viewing the current/in-progress GW, and by `snapshots.js` once per played GW for the point-in-time archive (refetched until that GW's bonus is confirmed, then never again on that device). One request at a time, after `data:ready`; never on the render path.
- The counter-matchup's per-club shot tables (`data/counter-matchup/{season}/{slug}.json`,
  static, built from FotMob by `tools/counter-data/build.js` on a GitHub Actions schedule -
  see `docs/counter-matchup-data.md`) are fetched eagerly for every club in the season
  manifest (`index.json`) at startup, alongside the league payloads, and cached in `store.teamXg` for the
  session. Consumed as `ctx.teamXgBySlug`. Fetched up front - not lazily per
  fixture - so every module scores every team on the same counter-matchup tier
  from the first render; no score can differ between two sessions, or two tabs
  in the same session, based on which fixture happened to be opened first.
  Failures are swallowed to a console warning - a team with no payload reads a
  blank, zero-weight counter (the role tier is retired, FEATURE_ENGINE.md §7.2),
  so missing shot data must never surface as a page error. Each request times out
  after 8 s. `data/counter-matchup/constants.json` (the calibration) is applied over
  the in-code `CHANNEL_AXIS_POOLED_SD` / `CHANNEL_WEIGHTS` before anything scores.
- **Understat outage: the compat layer.** `understat.com` has served a placeholder
  page since 2026-11-03, so the league payloads no longer come from it unconditionally:
  - **Finished seasons** (`UNDERSTAT_COMPAT_SEASONS` = PREV + HISTORY, `config.js`) are read
    by `fetchLeagueXg` from `data/understat-compat/league-EPL-{year}.json` - the same
    `{teamsData, playersData, datesData}` shape, rebuilt from vaastav's FPL results by
    `tools/understat-compat/build.js` (results only: no xG, no ids). A missing file falls
    through to the proxy. Re-run the script whenever the `UNDERSTAT_*` constants are bumped.
  - **The live season** still asks Understat first. If that call fails, `main.js` installs
    `engine/fpl-league.js → buildFplLeaguePayload(season)`: this season's played fixtures
    and FPL's own season xG/xA, flagged `synthetic: true`. If Understat returns, its real
    payload wins and nothing else changes.
  - **`synthetic`:** its `datesData` rows carry no `id`, so an FPL fixture id can never
    reach `match/{id}`.
  - **Restored:** H2H (composite `history` and the Fixtures-tab view), the venue window,
    the player-form xG overlay, and the counter matchup (rebuilt from FotMob shot maps,
    independent of the league payload - see the fetch strategy above). **Not restored:**
    team-form xG (falls back to goal difference per match) and the Fixtures-drawer
    timeline/lineups (fall back to FPL totals).

### Caching (the `store`)
- `store.js` keeps an in-memory object for the session and mirrors the big static payloads (`bootstrap`, `fixtures`) into `sessionStorage` keyed by a fetch timestamp.
- TTL policy: bootstrap/fixtures kept in `sessionStorage` are treated as fresh for `SEASON_MAX_AGE_MS` (`config.js`, 60 minutes); an older copy is refetched on load (`store.hasKeptSeason`, read only by `main.js`; `store.isFresh` just means "a season is loaded"), so a tab left open for days cannot keep serving stale prices and injury flags. `main.js` puts the kept season in the store (`store.restoreSeason`) only when the other payloads are in, just before `data:ready`: a module that found it earlier rendered blanks, and reported as missing what had not arrived yet. So a refresh loads in the same order as a first visit. Player summaries cached for the session. Live data is never cached in the store (always re-fetched); the archive's copies live in IndexedDB, not the store.
- Point-in-time archive: `snapshots.js` writes one record per freshly fetched bootstrap (at most one per `SNAPSHOT_MIN_INTERVAL_MS`) into IndexedDB, fire-and-forget. It is the browser's own storage, not a server store - the proxy still stores nothing - and it degrades to keeping nothing when IndexedDB is unavailable.
- `store` exposes a tiny pub/sub (`subscribe(event, cb)` / `emit(event)`) so modules can react to `data:ready`, `horizon:changed`, etc., without tight coupling.
- The store also holds `activeModule` - which tab is on screen - written only by `main.js`'s router and published as `route:changed`. Modules read it to skip work while hidden; see `CONVENTIONS.md` §8 for the contract they must follow.

### Enrichment fetches and re-render cost

The boot-time Understat prefetch (`prefetchAllTeamXg`) fetches all 20 teams so every module scores on the same counter-matchup tier from first paint. Those fetches are parallel and cost nothing on the main thread - but each **arrival** used to emit `data:ready`, and that is a global broadcast that re-renders every module.

Measured on the live dataset: ~2.4s of blocking work per emit × 21 emits ≈ **50s of startup lag**. Two changes fix it, and both are needed - either alone still leaves several seconds:

1. **Coalesce the arrivals.** `main.js` batches them into one `data:ready` per `TEAM_XG_COALESCE_MS` window (a fixed window, not a resetting debounce, so a trickle of payloads cannot postpone the upgrade indefinitely). Measured: 20 payloads → 2 emits.
2. **Do not render hidden tabs.** Modules defer expensive work via `route:changed`. Measured: ~2,400ms → ~41ms per emit.

The general rule for any future enrichment fetch: **the cost of a payload landing is not the fetch, it is the re-render it triggers.** Batch arrivals, and let only the visible module pay for them.

One coupling to remember: `store.clearCache()` wipes `state.teamXg`, so anything guarding those fetches against duplication must be reset alongside it (`resetTeamXgPrefetch` in `main.js`). Letting the guard outlive the cache it guards silently blanks the counter - no error, just quietly worse scores.

### Enrichment and the settling problem

Batching the re-renders made the upgrade cheap; it did not make it honest. `counterMatchup` is a weighted component of every `CompositeScore`, so a score computed before its teams' Understat payloads land is **provisional and will rewrite itself** a second or two later. The reader had no way to tell that from a settled number - the Matchup Analyser's headline score simply changed, unprompted, after the card had already been read.

The store answers this directly. `markTeamXgRequested` / `settleTeamXg` track which slugs are still outstanding, and two predicates read that state:

| Predicate | Question | Used by |
|---|---|---|
| `store.isTeamScoreSettled(teamId)` | can this one team's contribution still move? | Matchup Analyser - a fixture card waits on exactly its two teams, once the page has been drawn |
| `store.isTeamXgSettled()` | has the whole prefetch finished? | Ranker, Dashboard, Planner - their scores rank a pool that spans all 20 teams, so there is no smaller set to wait on. Also the first drawing of the Matchup page and its Full season strip, so the entrance plays once, on finished figures |

Anything a predicate reports unsettled renders as a **skeleton** (`CONVENTIONS.md` §5.4) rather than as a number. Two rules follow from this and both are load-bearing:

- **Dispatch before you announce.** `prefetchAllTeamXg()` must run *before* `store.markDataReady()`. "Outstanding" is only distinguishable from "never asked for" once the prefetch has registered what it is waiting on; announce first and every module renders against a store reporting nothing pending. Worse, when there is genuinely nothing to fetch, no later emit arrives to correct it and the skeletons never clear.
- **Settle on failure too.** A rejected fetch is as final an answer to "is more coming?" as a fulfilled one. `TEAM_XG_SETTLE_TIMEOUT_MS` (`config.js`) is the backstop for the third case - `fetch` has no timeout, so a request the proxy never answers would otherwise hold skeletons on screen for the whole session.

There is a payoff beyond honesty. The Ranker, Dashboard and Planner now skip their expensive work entirely while unsettled - a full-pool rank or projection build whose result was going to be superseded is pure waste - so the gate removes rescoring passes rather than adding them.

### Processing
- All transformation from raw JSON to the internal model happens in `engine/normalise.js` and **nowhere else** - with one planned exception: `player.priceFeed` carries FPL's undocumented 2026/27 price-predictor fields (`price_change_*`) through untouched, and `engine/price-adapter.js` is the only file that reads them, so a change to them breaks that file alone. Modules and other engine files only ever see the clean model, never raw FPL field names like `element_type` or `team_h_difficulty`. This insulates the whole codebase from the FPL API's quirky naming and from upstream schema changes - if the API renames a field, you fix it in one function.

---

## 7. FPL API: what it gives vs what we calculate

This is the crux of why Gaffer IQ exists. The API gives raw facts; the value-add is the derived metrics.

### Provided directly by the FPL API
| Data | Endpoint | Notes |
|---|---|---|
| Teams (id, name, short name, strength ratings) | `bootstrap-static/` → `teams[]` | Includes FPL's own `strength`, `strength_overall/attack/defence_home/away` integers. Useful priors. |
| Players (id, name, team, position, price, ownership, total points, ICT, form string) | `bootstrap-static/` → `elements[]` | `element_type` = position id; `form` = avg points last ~30 days (FPL's own). |
| Positions | `bootstrap-static/` → `element_types[]` | GKP/DEF/MID/FWD. |
| Gameweeks/events | `bootstrap-static/` → `events[]` | Deadlines, finished flags, current/next GW flags, average scores. |
| Fixtures (home/away team, GW, kickoff, FPL difficulty, score if played) | `fixtures/` | `team_h_difficulty`/`team_a_difficulty` = the official 1–5 FDR we are replacing. |
| Per-player history (points, minutes, opponent, home/away, per-GW stats incl. xG/xA where present) | `element-summary/<id>/` | `history[]` (this season), `history_past[]` (prior seasons), `fixtures[]` (upcoming). |
| Live GW points | `event/<gw>/live/` | Per-element live scoring during a GW. |

### Calculated locally by Gaffer IQ (the engine)
| Derived metric | Source inputs | Where |
|---|---|---|
| **Custom fixture difficulty** | FPL's own 1–5 FDR mapped to 0–100, then form, counter-matchup, H2H and venue layered on | `engine/fixtures.js` + `composite.js` |
| **Home/away split performance** | per-fixture results & player histories filtered by venue | `engine/fixtures.js` |
| **Fixture history (head-to-head)** | cross-season Understat fixture lists + this season's FPL results between the two clubs | `engine/h2h.js` → `engine/fixtures.js` |
| **Head-to-head record** (tallies, venue split, run of form) | the same meeting list, kept whole rather than reduced to a score, capped at the `H2H_MEETING_WINDOW` most recent | `engine/h2h.js` |
| **One team's season** (results, upcoming, home/away split) | `fixtures/` read from a single club's end | `engine/standings.js` |
| **Team form** | recent results/points over a rolling window (not FPL's player `form` field) | `engine/form.js` |
| ~~**Team style clash score**~~ | REMOVED from the composite - it largely restated the counter-matchup, and season-average pressing is not a stable team property (FEATURE_ENGINE §8.1). The xG profiles in the same file are still used. | `engine/style.js` |
| **Position counter-matchup score** | one team's attackers' form vs the opponent's defenders' form, by position pairing | `engine/counter.js` |
| **Player form (custom)** | rolling per-90 output, minutes security, trend | `engine/form.js` |
| **Composite matchup score** | weighted blend of all the above | `engine/composite.js` |

> The exact formulas, windows, and weights are specified in `FEATURE_ENGINE.md`. This document only states *where* each lives and *that the API does not provide them*.

### What the API does NOT provide (and how we cope)
- Rich possession/passing/pressing data → not available. Style profiling in Phase 1 uses **proxies** derivable from FPL data (goals for/against, xG/xGA where exposed in player histories, clean sheets, cards). Phase 3 may add an external xG source through the proxy.
- **League standings** → not available. There is no `/standings` endpoint and `bootstrap-static` carries strengths, not points. `engine/standings.js` accumulates the table from `fixtures/` instead - see the Fixtures tab's Table view.
- **Any season but the current one** → not available. `fixtures/` covers this campaign only, so an FPL-only head-to-head can never reach past August. Understat's per-season league payloads (already fetched for xG) carry every club's full fixture list, so `engine/h2h.js` reads its history from those - six seasons, set by `UNDERSTAT_HISTORY_SEASONS` in `config.js` (served from `data/understat-compat/` while Understat is down, §6) - and merges this season's FPL results over the top - one row per pairing per venue per season, so a match both feeds carry is counted once. Only league matches exist in either feed: cups and any season a club spent in a lower division are absent from the record.
- **Event minute timings and goal→assist pairing** → not in the FPL API. `event/{gw}/live/` and `fixtures/` both give unordered per-fixture totals: they say someone scored and someone assisted, never when, nor whose goal was assisted. UNDERSTAT supplies both, so the Fixtures tab's match feed reads from there - its match page server-renders a chronological timeline (goals, cards, substitutions, each with a minute) and its shots JSON carries `player_assisted`. Two allowlisted paths, `match/{id}` and `matchdata/{id}` (§5). The feed degrades to FPL's grouped totals if either is unavailable.
- **Team lineups** (starting XI, formation) → not in the FPL API, which publishes no teamsheet of any kind. Understat's `matchdata/{id}` rosters carry a position code and substitution linkage per player, so `engine/normalise.js` → `normaliseMatchLineups()` builds a real XI and derives the formation from the position codes. Note Understat lists only players who APPEARED: the second list is substitutes USED, and a full bench (with unused subs) is available from neither source.
- True per-player-vs-player matchup history → not available at the granularity we'd like. Hence **position-based** counter-matchups only, to start (a striker's form vs the aggregate form of the opponent's centre-backs), per the project scope.

---

## 8. The internal data model

`engine/normalise.js` produces these shapes. Modules and engine code consume **only** these - never raw FPL JSON. Field names are ours, camelCase, stable.

```
Team {
  id, name, shortName,
  strength: { overall, attackHome, attackAway, defenceHome, defenceAway },  // from FPL priors
  plTenure: {                            // recent top-flight history - set by normalise.js
    seasons,                             // count of the last `lookback` seasons the club featured in
    lookback,                            // seasons considered (config: PL_TENURE_LOOKBACK, default 15)
    ratio,                               // 0–1, RECENCY-WEIGHTED presence (1 = ever-present)
    matched                              // false = club absent from PL_SEASONS entirely
  },
  fixtures: [fixtureId, ...],            // ordered by GW
  // derived (filled by engine, not normalise):
  form: { rolling, trend },              // engine/form.js
  style: { attackProfile, defenceProfile, tempo }   // engine/style.js
}

Player {
  id, name, teamId, position,            // position ∈ { GKP, DEF, MID, FWD }
  price, ownership, status,              // status: available/injured/doubtful
  chanceOfPlayingNext,                   // FPL's own 0–100 playing chance, or null.
                                         //   null = "no news reported", NOT "no data" -
                                         //   FPL populates it only when there IS news.
                                         //   engine/form.js → calcPlayingLikelihood
                                         //   falls back to STATUS_PLAY_CHANCE[status].
  totals: { points, minutes, goals, assists, xG, xA, cleanSheets },
  history: [ GwStat, ... ],              // per-GW, populated lazily from element-summary
  // derived:
  form: { per90, minutesSecurity, trend }
}

Fixture {
  id, gw, kickoff,
  homeTeamId, awayTeamId,
  started,                               // FPL flips this at kickoff
  played,                                // finished || finished_provisional.
                                         //   FPL's own `finished` flips only once
                                         //   BONUS is confirmed, hours after full
                                         //   time, so reading it alone hides every
                                         //   result for the rest of the evening.
  bonusConfirmed,                        // raw `finished`. Read this ONLY for bonus;
                                         //   the scoreline is final at full time.
  result: { homeGoals, awayGoals } | null,  // the score AS IT STANDS - set as soon as
                                         //   FPL publishes one, so a live match shows
                                         //   its running score. `played` says whether
                                         //   it is final; engine code only ever reads
                                         //   results via ctx.playedFixtures, which is
                                         //   gated on played && result.

  fplDifficulty: { home, away },         // the official FDR we are replacing
  // derived (per side), filled by composite.js:
  gafferScore: { home: CompositeScore, away: CompositeScore }
}

CompositeScore {
  value,                 // 0–100, higher = easier/better for the team in question.
                         //   RELATIVE to the fixture's other team since §8.7 - see below.
  band,                  // 'great' | 'good' | 'neutral' | 'tough' | 'brutal'
  confidence,            // 0–1; min() of both teams' own confidence since §8.7 -
                         //   `value` depends on both sides' reads, so it is only as
                         //   trustworthy as the less-certain of the two.
  breakdown: {           // each sub-metric's normalised contribution, for transparency.
                         //   Still this team's OWN read (unchanged by §8.7) - see note below.
    baseDifficulty, homeAway, teamForm, counterMatchup, history
  },
  stacking: {            // conditional adjustment ACROSS sub-metrics - FEATURE_ENGINE.md §8.6
    linearValue,         //   the weighted sum BEFORE the penalty
    penalty,             //   points deducted because several secondaries stacked up
    stackIndex,          //   0–1 severity-weighted share of unfavourable secondaries
    countUnfavourable,   //   how many secondaries fell below the pivot
    consideredWeight,    //   non-estimated secondary weight actually in play
    pivot                //   the threshold used (config: STACK_PIVOT)
  },
  relative: {            // the §8.7 zero-sum step - FEATURE_ENGINE.md §8.7
    ownRawValue,         //   this team's independent pre-relative composite (what
                         //     `value` meant before §8.7 - breakdown + stacking still
                         //     explain exactly this number, unchanged)
    opponentRawValue,    //   the opponent's own independent pre-relative composite
    edge,                //   ownRawValue − opponentRawValue - drives the final split
    sensitivity          //   config: RELATIVE_EDGE_SENSITIVITY
  }
}
```

> `stacking` sits alongside `breakdown` because it is an interaction *between* sub-metrics, not a sub-metric itself. `relative` sits alongside both because it is an interaction *between the two teams' totals*, not a property of one team's own metrics. **`relative.ownRawValue === clamp(0, 100, stacking.linearValue − stacking.penalty)` always holds** - `breakdown` and `stacking` together still fully explain `ownRawValue`. The final `value` is then `clamp(0, 100, 50 + relative.edge × relative.sensitivity)`, which is **not** the same number as `ownRawValue` whenever the opponent's own read differs from this team's - the gap between them is exactly what `relative` explains. See FEATURE_ENGINE.md §8.7 for why `value` and the opponent's own `value` for the same fixture are guaranteed to sum to 100, and for the worked examples showing this doesn't flatten every fixture toward 50/50.

> `CompositeScore.breakdown` (plus, since §8.7, `relative`) is mandatory: every score the UI shows must be explainable by drilling into its components. "Why is this fixture green?" must always be answerable. This is a core product principle, not a nice-to-have.

---

## 9. The planning horizons

Horizons are a **first-class, cross-cutting concept**, defined once in `config.js`:

```
HORIZONS = {
  GW1:  { label: 'This GW',      gws: 1 },
  GW3:  { label: 'Next 3 GWs',   gws: 3 },
  GW5:  { label: 'Next 5 GWs',   gws: 5 },
  GW6:  { label: 'Next 6 GWs',   gws: 6 },
  GW10: { label: 'Next 10 GWs',  gws: 10 }
}
```

### How they work
- A single global "active horizon" lives in `store`, fixed at `GW5`. It was previously driven by a switcher in the app shell; that control was removed and nothing writes the value any more. `setActiveHorizon()` and the `horizon:changed` event are deliberately kept, so restoring a control means re-adding markup and one listener in `main.js` rather than re-plumbing the modules that read it.
- **`GW10` is not one of the switchable options.** Nothing selects it as the active horizon. It exists for the Matchup Analyser's Outlook strip (`MATCHUP_OUTLOOK_HORIZON` in `js/modules/matchup.js`), which deliberately reads a longer window than the app scores on: that strip only *shows* a team's run of fixtures, whereas the active horizon prices players in the Ranker, where lengthening the window would move every ranking (the Planner's decision engine keeps its own five-gameweek view, `DECISION_ENGINE.modes`). Matchup therefore does not read `getActiveHorizon()` at all, and no longer subscribes to `horizon:changed`.
- For multi-GW horizons, a team/player's score is the **aggregate of its per-fixture composite scores across the horizon's GWs**, with a configurable aggregation method (default: mean, with an option for "worst-case" / minimum to surface fixture traps). The aggregation method and any GW-distance decay live in `config.js` and are detailed in `FEATURE_ENGINE.md`.
- **Blank and double gameweeks** must be handled explicitly: a team with no fixture in a GW contributes a defined "blank" value (not zero, not skipped silently); a team with two fixtures has them collapsed to a per-GW mean and then lifted by `DGW_UPLIFT`, so a double adds *return* rather than doubling that gameweek's weight. `composite.js`'s `fixturesForTeamInWindow` resolves each team's fixture list per horizon, including these cases; `engine/fixtures.js` provides the display-side fold (`groupPerGwSlots`) and the irregularity summary. **Do not assume one-fixture-per-GW anywhere** - in particular, `perGw`'s length is not the horizon's length.
- **Postponed fixtures** (`event: null`) are retained in `season.pendingFixtures` / `pendingFixturesByTeam` and are **display-only**. They have no gameweek, so nothing that aggregates over a gameweek window may read them - `fixturesForTeamInWindow`'s `f.gw === null` guard is what makes retaining them safe, and it must stay.
- **The Full Season strip's postponement inference does not change this.** `engine/season.js`'s `attributePostponements` (`FEATURE_ENGINE.md` §15.3) derives *which gameweek's hole* a postponed fixture likely came from, so the strip can show it in context. That derived gameweek is display-only in exactly the same sense as above: it is written nowhere but the strip's own note text, never merged back onto the fixture object, and never read by `fixturesForTeamInWindow` or any horizon aggregation - the `f.gw === null` guard above is untouched and still sees every postponed fixture's real, unattributed `gw`. The feature looks like it contradicts "postponed fixtures have no gameweek to sit inside"; it does not, because the inference lives entirely outside the aggregation path this guard protects.

---

## 10. How the four modules relate

All four modules consume the **same** engine output (composite scores + breakdowns). They differ only in framing and interaction. None of them re-implements scoring; if you find yourself computing a metric inside a module, it belongs in `engine/` instead.

```
                    ┌────────────────────────────┐
                    │     engine/composite.js      │
                    │  scores per fixture/team/    │
                    │  player, per horizon          │
                    └──────────────┬───────────────┘
                                   │ (shared scores + breakdowns)
        ┌──────────────────┬───────┴───────┬──────────────────┐
        ▼                  ▼               ▼                  ▼
┌───────────────┐  ┌───────────────┐ ┌──────────────┐ ┌────────────────┐
│ Matchup       │  │ Player Ranker │ │ GW Dashboard │ │ Transfer       │
│ Analyser      │  │               │ │              │ │ Planner        │
├───────────────┤  ├───────────────┤ ├──────────────┤ ├────────────────┤
│ Deep-dive on  │  │ Ranks players │ │ Decision view│ │ Scores every   │
│ ONE fixture:  │  │ by projected  │ │ for the      │ │ legal transfer │
│ shows full    │  │ value over the│ │ active GW:   │ │ by its effect  │
│ breakdown,    │  │ horizon, using│ │ captaincy,   │ │ on the whole   │
│ both sides,   │  │ player form × │ │ start/bench, │ │ squad; one move│
│ style clash,  │  │ fixture       │ │ flags risky  │ │ or roll per    │
│ counter-      │  │ composite.    │ │ picks.       │ │ mode, six modes│
│ matchups.     │  │               │ │              │ │                │
└───────────────┘  └───────────────┘ └──────────────┘ └────────────────┘
        │                  │               │                  │
        └── drill-down ────┴───────────────┴── feeds picks ───┘
            into matchup        share the same        into planner
            from any view       player projections
```

Relationships, concretely:
- **Matchup Analyser** is the "view source" for a single fixture. Other modules link into it ("why is this score what it is?").
- **Fixtures** is the schedule-level companion to the Matchup Analyser: the Matchday clock (kickoff times, results, and a match report drawer per fixture with its events and lineups), the league table with its European/relegation zones, one team's season as a results/to-come ribbon, and the full H2H history for a pairing. It carries no scoring of its own - the Gaffer IQ chips on its tiles and ribbon are `composite.scoreFixture` read as-is - it is the "what and when" view that the Matchup Analyser then explains. All four views run on live data, and they cross-link: a club name in the Table opens By team on that club, and a ribbon fixture in By team - or the head-to-head block inside any match report, played or upcoming - opens Head-to-head on that pairing.
- **Player Ranker** = player form × that player's fixture composite over the horizon → a ranked projected-value list. It is the bridge between team-level fixture scores and player-level decisions.
- **GW Dashboard** is horizon-locked to `GW1` by design (it's about *this* week's decisions: captaincy, starting XI, bench order, risk flags). It consumes the ranker's projections and the live endpoint.
- **Transfer Planner** runs the decision engine on your squad (entered by hand or imported via the FPL picks endpoint, with purchase prices, bank, free transfers and chips played from the manager's transfer list and history). `engine/projections.js` projects every player per gameweek for the planning GW and the five after it; `engine/decision.js` scores every legal single transfer - affordable at the seller's sell price - by the change it makes to the squad's value V_t(S) (`engine/squad-value.js`: best XI, captain, expected autosubs, Bench Boost) over five gameweeks, and six mode presets (Now, Long term, Future prep, Funds & flexibility, Ceiling, Structure fix) each name one move or "roll" (Future prep may say "wait"), with every component kept for the plain-English why. Lock and ban re-run it on cached values. The module renders that result and nothing else. See `FEATURE_ENGINE.md` §14 and `docs/decision-engine-plan.md`.

Dependency direction is strictly: `modules → engine → normalise → store → api → proxy → FPL`. Nothing points back up the chain.

---

## 11. Error handling & resilience

- **Network/proxy failure:** `api.js` surfaces a typed error; `store` emits `data:error`; the app shell shows a non-blocking banner with a retry. The app must never render a blank white screen on fetch failure.
- **Partial data:** if a player summary fails to load, that player's advanced metrics degrade gracefully to the prior (FPL `strength`/`form` fields) and the UI flags the score as "estimated". The engine must tolerate missing optional inputs and document the fallback in the breakdown.
- **Schema drift:** because all raw→model mapping is in `normalise.js`, an upstream field rename breaks exactly one file. Add defensive checks there and fail loudly in dev, gracefully in prod.

---

## 12. Non-goals / explicit constraints (do not violate without instruction)

1. No framework, no bundler, no transpiler. Native ESM only.
2. No Python anywhere.
3. The proxy stays dumb (fetch + forward + allowlist). No logic creep.
4. No analytical logic in modules; it all lives in `engine/`.
5. Only `api.js` performs network I/O.
6. Every displayed score must be explainable via its `breakdown`.
7. No bulk-fetching every player summary on load (an explicit, user-clicked, chunked bulk load is a sanctioned exception - FEATURE_ENGINE.md §10.1).
8. Horizons, weights, and thresholds are configured in `config.js`, never hard-coded in engine logic.
