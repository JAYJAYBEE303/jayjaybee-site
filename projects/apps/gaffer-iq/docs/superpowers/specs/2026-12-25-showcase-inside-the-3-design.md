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
| Inside the app | Matchup, Ranker, Dashboard and Planner as 3D slabs, each scrolling its own page | jump to a chapter, open the page |
| Full time | All five pages on a shelf | open one |

The page opens on whichever rating varies most, computed on load.

**Changed on 2026-12-25, after seeing the first build.** The owner kept the number and the split and asked
for the rest to be "copies of the page, like floating 3D screenshots that then animate to show scrolling
inside". That replaced five sections with live controls (why, the run, players, your team). The screens
are pictures, not live frames: four running copies of the app would hold up the scroll on a phone.

## Decisions
- **URL** `/showcase/`, a static folder. App routing is hash-based inside one document, so a separate
  URL means a separate document. Landing page and app are untouched.
- **Scoring runs in a module worker** (`js/showcase/worker.js`) on the app's own engine, so the scroll
  never waits for it (100 fixture scores is about a second on a slow phone).
- **Data** through `js/api.js`. Live bootstrap and fixtures get 8 s, then the page uses
  `data/showcase/snapshot.json` and says so with its date. No Understat call: the league payload is
  built from FPL results (`engine/fpl-league.js`), as the app does when Understat is down.
- **Motion** is GSAP + ScrollTrigger 3.12.5 from jsDelivr, one scrubbed timeline each for the split and the tour. The final
  layout is ordinary flow; motion only transforms from it. No GSAP, reduced motion or a very short
  screen: same page, not pinned.
- **The screens are dated pictures of the real app**, taken by `tools/showcase/screens.js`, which also
  records where each chapter starts. Each is labelled with its day; the squad shown is FPL's most-owned.
- **The tour's ground is the colour of the number**, so the dark app stands out on it.
- **Each page has its own layout and route**, at the owner's request: Matchup rises from below and leaves
  right; Ranker is mirrored, in from the left, out through the floor; Dashboard drops from above with the
  phone in front, out left; Planner has its words on top and comes in from the right (`POSE` in `tour.js`).
- **Without motion** each slab stands still and is an ordinary scrolling box.
- **The app's saved data is left alone.** The page writes nothing.
- Left to the app: the multi-week solver, all 686 players, Understat views.

## Must not
Claim accuracy, invent figures, call Understat, trap the scroll, or change the landing page.
