# Showcase page: "Inside the 3"

Status: concept picked by Josh on 2026-12-25 ("Build Inside the 3").

## Why
A single page to send to FPL managers who have never seen Gaffer IQ. They see what it does, try it
on real data and click through to the app. Many will be on phones.

## Approaches considered
1. **Inside the 3 (picked).** FPL's 1-5 rating fills the screen, breaks into the fixtures it covers,
   and each lands on its real 0-100 score. Shows the product's one idea in one scroll. Risk: spread
   shows detail, not accuracy, so no copy may claim the scores are proven.
2. **The Gameweek.** Scroll from deadline to final whistle. Familiar, but the product's idea arrives late.
3. **The Drop.** Players as a kit launch. Loudest look, weakest explanation.

## What it does
| Section | On screen | Visitor can |
|---|---|---|
| The number | The rating, a headline, a way to the app | break it open, skip to the app |
| The split (signature) | One shard per fixture flies to its score | tap a fixture, change rating |
| Why | Five factors, both sides | open a factor, change fixture |
| The run | One club's next five | change club |
| The players | Top picks as price tags | position, budget |
| Your team | Captain, XI, one transfer | Team ID or most-owned squad, planning view |
| Full time | Ways into the app | open a view |

The page opens on whichever rating varies most, computed on load. The chosen fixture stays in the
top bar and drives the later sections.

## Decisions
- **URL** `/showcase/`, a static folder. App routing is hash-based inside one document, so a separate
  URL means a separate document. Landing page and app are untouched.
- **Scoring runs in a module worker** (`js/showcase/worker.js`) on the app's own engine, so the scroll
  never waits for it (100 fixture scores is about a second on a slow phone).
- **Data** through `js/api.js`. Live bootstrap and fixtures get 8 s, then the page uses
  `data/showcase/snapshot.json` and says so with its date. No Understat call: the league payload is
  built from FPL results (`engine/fpl-league.js`), as the app does when Understat is down.
- **Motion** is GSAP + ScrollTrigger 3.12.5 from jsDelivr, one ScrollTrigger-driven timeline. The final
  layout is ordinary flow; motion only transforms from it. No GSAP, reduced motion or a very short
  screen: same page, not pinned.
- **Five factors**, with opponent strength flipped so a longer bar is always better for that team.
- **The app's saved data is left alone.** The worker's storage is a throwaway in-memory one. Only the
  Team ID is saved, after a successful import, through `saveTeamId`.
- Left to the app: the multi-week solver, all 686 players, Understat views.

## Must not
Claim accuracy, invent figures, call Understat, trap the scroll, or change the landing page.
