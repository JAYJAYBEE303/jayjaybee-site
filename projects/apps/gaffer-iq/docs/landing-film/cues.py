"""When each light comes up. Pure Python, no bpy: scene.py renders from it and check_film.py judges by it.

The motion itself is timeline.py and is not touched here. Every level is a share of the approved final still, so all of
them are 1 (and the travelling lights are off) once the camera rests at 9 s. "black" is not in the film: it is the opacity
of a black layer the page lays over the film and its own background, so the opening starts from true black with no edge.
"""
import timeline as tl

REST = 9.0
STILL = {n: tl.LANDS[n] + tl.SETTLE[1] for n in tl.ROLL}                             # when each counter has come to rest
READ = {"2": (1.05, 5.33), "metrics": (3.1, 4.7), "home": (STILL["home"], 10), "away": (STILL["away"], 10), "labels": (8.75, 10)}   # when each is there to be read
RIPPLE = lambda k: 1.95 + k * .19                                                  # when the rim light reaches metric card k
BACK = lambda k: 7.45 + (k - 1) * .31                                               # when the backlight reaches feature card k, left to right

PLATE3 = .35                                                                       # how much of that light the card keeps


def ease(t, a, b, lo=0.0, hi=1.0):
    """lo until a, hi from b, smooth between and never past either."""
    u = min(max((t - a) / (b - a), 0), 1); return lo + (hi - lo) * u * u * (3 - 2 * u)


def bump(t, c, up, down): return ease(t, c - up, c) * (1 - ease(t, c, c + down))


def leaf_light(a):
    """A falling leaf's metal: it darkens as it tips towards the floor, its back catches the light on the way down, and it lies as bright as the card.
    Kept well down in between: it swings through the mirror angle of every light in turn, and at full strength each would flash."""
    return ease(a, 0, 55, 1, .16) if a < 110 else max(ease(a, 110, 180, .22, 1) ** 3, .16) + .08 * bump(a, 135, 25, 30)


def at(s, t):
    q = {}
    # 1. the reveal, while the counter comes forward: black, its edges, one sweep that brings up the face, then the number behind it
    q["black"] = 1 - ease(t, .03, .40)
    q["home-edge"] = ease(t, .05, .35) + 1.6 * bump(t, .38, .28, .45); q["home-face"] = ease(t, .35, .95)
    q["sweep-x"], q["sweep"] = -1.0 + 2.1 * ease(t, .30, 1.0), ease(t, .28, .40) * (1 - ease(t, .92, 1.02))
    q["swept"] = ease(t, .28, .40) * (1 - ease(t, .64, 1.0))                         # the 2 is exposed for the sweep, then eases back to its own colour
    q["old-front"] = -.6 + 1.6 * ease(t, .32, .74)                                   # the edge of the light, crossing the number just ahead of the sweep
    q["first"] = 1 - ease(t, 1.4, 2.3)
    # 2. the metric cards: dim rims, lifted one after another, front to back
    for k in range(1, 7): q[f"plate{k}-edge"] = ease(t, RIPPLE(k) - .25, RIPPLE(k), .30) + 1.5 * bump(t, RIPPLE(k), .22, .42)
    if s == "portrait": q["plate3-face"] = PLATE3                                    # the phone's camera catches the key light right behind this card's red number
    q["key-plates"] = ease(t, 1.3, 2.3) * (1 - ease(t, 4.6, 5.3))
    # 3. the scores: the numbers are printed, so they need no cue of their own: see leaf_light
    q["away-edge"] = q["away-face"] = ease(t, 5.5, 6.2, .15)
    for name in tl.ROLL: _, a, _ = tl.roll(name, t); q[f"{name}-leaf"], q[f"{name}-shadow"], q[f"{name}-lift"] = leaf_light(a), tl.shadow(a), ease(a, 5, 60) * (1 - ease(a, 150, 180))   # lift: a leaf turning through the light may pass its colour, one at rest may not
    # 4. the feature cards: a light behind them moves left to right; each shape shows first, then its label
    for k in (1, 2, 3):
        q[f"in{k}-edge"] = ease(t, BACK(k), BACK(k) + .40) + .9 * bump(t, BACK(k) + .28, .24, .55); q[f"in{k}-face"] = ease(t, BACK(k) + .10, BACK(k) + .60)
        q[f"in{k}-ink"] = ease(t, BACK(k) + .28, BACK(k) + .66)
    q["back-u"], q["back"] = ease(t, 7.15, 8.65), ease(t, 7.15, 7.5) * (1 - ease(t, 8.35, 8.95)); q["beam"] = ease(t, 7.9, 8.95)
    # the room: the pool of light opens with the swing, as the floor does on the page
    q["room"] = ease(t, 0, .9, .0, .30) + .70 * tl.floor(t)
    return q
