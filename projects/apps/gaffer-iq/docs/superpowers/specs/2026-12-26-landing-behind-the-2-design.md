# Landing page: "Behind the 2"

Status: concept picked on 2026-12-26 ("Build Behind the 2").

## Why
A first-time visitor should see in 10 seconds what makes Gaffer IQ different from FPL's 1 to 5
rating, and want to look inside. The scoreboard page it replaces showed everything at once: ticker,
board, headline, paragraph, two buttons and four tiles.

## Approaches considered
1. **Behind the 2 (picked).** FPL's rating is a flat split-flap tile. The camera turns and there are
   six plates behind it. Keeps the scoreboard's material. Risk: exploded views are a familiar device.
2. **Line of sight.** Six pieces that line up as 72 from one side and 41 from the other. Hardest to
   follow halfway through, heaviest on phones.
3. **Six shadows.** The 2 stands on a pitch and each floodlight adds a metric. Needs a pale ground.

## The ten seconds
| Time | On screen |
|---|---|
| 0.0 | One tile, square on, "2". "FPL rates Newcastle v Brentford a 2." |
| 1.4 | The camera swings round; six plates slide out behind it, one per metric |
| 5.0 | The plates shut; the tile flips to 72; Brentford's 41 comes out from behind it |
| 7.2 | Three more plates catch the light behind them: what else is inside |
| 9.2 | Still. One button, one quiet link, replay |

## Decisions
- **The timeline is CSS** (`css/landing.css`), one shared 10 s clock, so 1% is 0.1 s. It starts at first
  paint and runs on the compositor, so loading the app behind it cannot make it stutter.
- **The un-animated page is the final frame.** Reduced motion, a finished intro and a return visit all
  show it by having no animation, not by jumping to an end state.
- **`js/modules/landingIntro.js` has no imports** and loads on its own, so Skip works before the app does.
- **GSAP is gone from the landing page.** Nothing replaces it. The showcase still uses it.
- **Removed:** ticker, fixture rotation, board physics, sound, floodlights, paragraph, feature tiles.
- **Kept:** the sample figures, "How the score works", the disclaimer, the exit into a module.
- Phones use the same timeline with a different camera: it looks down on the plates, so they rise
  behind the tile like file drawers and every label stays horizontal.

## Must not
Touch other pages, routing, data or scoring; suggest the figures are real; need a scroll.
