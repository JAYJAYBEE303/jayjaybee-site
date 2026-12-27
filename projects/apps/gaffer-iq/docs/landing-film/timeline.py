"""The landing intro's motion, transcribed from css/landing.css. Pure Python, no bpy.

Lengths are in tile widths (--w = 1). Time is in seconds. CSS space: x right, y down, z to the viewer.
Every keyframe list below mirrors the @keyframes rule named beside it: (seconds, value, easing to next). Two things are the
film's own: for its first 1.15 s it pulls the counter forward out of the dark, where the page only drifts; and each score
rolls up to its number through a run of falling leaves, where the page turns one flap.
"""
import math

T = .058          # --t, plate pitch when shut
H = 1.14          # --h
REVEAL, FAR = 1.15, -4.6   # the opening pull forward: when it has settled (99% there at 1 s), and how far back the counter starts (half its size)
EASE = (.25, .1, .25, 1)

SETS = {
    "desktop": dict(
        gap=.56, persp=9, eye=(.95, 0), anchor=(.5, .46),
        cam=dict(a=(.95, .04, 2.6, 0, 0), b=(.95, .04, 2.25, 0, 0), c=(-.12, .14, -.1, -9, -44),
                 d=(-.1, .14, .3, -8, -41), e=(.3, .06, 1.3, -6, -24), rest=(-.38, .08, -2.2, -7, -34)),
        away=(1.16, 0, -.3), into=lambda k: (1.2, 0, -.72 - k * .76), into_hid=(1.16, 0, -.69)),
    "portrait": dict(
        gap=.44, persp=7, eye=(0, 0), anchor=(.5, .3404),
        cam=dict(a=(0, 0, 1.4, 0, 0), b=(0, 0, 1.1, 0, 0), c=(-.12, .82, -.2, -37, -10),
                 d=(-.1, .82, -.1, -36, -7), e=(-.48, .16, -2.7, -14, -16), rest=(-.61, .4, -2.8, -24, -14)),
        away=(1.16, 0, 0), into=lambda k: (.57, 0, -.5 - k * .5), into_hid=(1.16, 0, -.39)),
}


PHONE = 1200, 1720, 2.6                                                             # the phone film: its size, and how many tile widths it is wide. A tall screen shows 1.72 of them. With the browser's bars up the page shrinks the set and shows up to 2.9, so the frame reaches well past the cards


def tile(s, vw, vh):
    """--w: the width of one tile in a frame of this size. The desktop frame is the page itself."""
    return min(.21 * vw, .38 * vh) if s == "desktop" else vw / PHONE[2]


def bezier(p, x):
    """CSS cubic-bezier(p) at progress x."""
    if x <= 0 or x >= 1:
        return min(max(x, 0), 1)
    x1, y1, x2, y2 = p
    f = lambda a, b, u: 3 * a * u * (1 - u) ** 2 + 3 * b * u * u * (1 - u) + u ** 3
    lo, hi = 0.0, 1.0
    for _ in range(48):
        mid = (lo + hi) / 2
        lo, hi = (mid, hi) if f(x1, x2, mid) < x else (lo, mid)
    return f(y1, y2, (lo + hi) / 2)


def track(keys, t):
    """keys: [(time, tuple, easing)], held before the first and after the last."""
    if t <= keys[0][0]:
        return keys[0][1]
    for (t0, a, e), (t1, b, _) in zip(keys, keys[1:]):
        if t < t1:
            u = bezier(e or EASE, (t - t0) / (t1 - t0))
            return tuple(p + (q - p) * u for p, q in zip(a, b))
    return keys[-1][1]


def camera(s, t):                                                                   # landing-cam
    c = SETS[s]["cam"]; x, y, _, rx, ry = c["b"]
    return track([(0, (x, y, FAR, rx, ry), (.45, .15, .25, 1)), (REVEAL, c["b"], None), (1.3, c["b"], (.6, .02, .16, 1)), (3.1, c["c"], (.35, 0, .65, 1)),
                  (4.8, c["d"], (.6, 0, .2, 1)), (5.7, c["e"], (.45, 0, .15, 1)), (9, c["rest"], None)], t)


def plate(s, k, t):                                                                 # landing-plate
    shut, open_ = (-k * T,), (-k * SETS[s]["gap"],)
    z, = track([(1.3, shut, (.16, 1, .3, 1)), (3.1, open_, None), (4.7, open_, (.7, 0, .84, 0)), (5.3, shut, None)],
               t - k * .035)
    return (0, 0, z)


# The colour of a score out of 100: the lowest score of each band, and its main colour. From matchup-colour-rules.csv, the Matchup page's own scale.
BANDS = ((80, "#ffc83d"), (65, "#3fb950"), (57, "#58a6ff"), (44, "#6e7681"), (36, "#f0883e"), (21, "#f85149"), (0, "#b62324"))


def band(score): return next(c for low, c in BANDS if score >= low)


# The two counters. lift: when the first leaf goes. lo, hi: the first and last flip, in thirtieths of a second. p: how late
# it brakes. Chosen so that every flip is longer than the one before, and its whole frames never fewer, at 30 and at 60 a second.
# One flip for every 4.7 points or so a counter has to climb, longer strides first, the last three numbers in a row.
# The away side starts once it has slid clear of the home side: before that its leaves, which swing out half a card, would pass through it. It is down before the rear cards move at 7.13.
ROLL = {
    "home": dict(team="Arsenal", lift=5.335, lo=2, hi=5.9, p=5, nums=(2, 12, 21, 29, 36, 43, 49, 54, 58, 61, 63, 65, 66, 67, 68)),
    "away": dict(team="Tottenham", lift=6.005, lo=2.01, hi=6.2, p=2, nums=(0, 10, 18, 24, 28, 30, 31, 32)),
}
SCORE = {name: r["nums"][-1] for name, r in ROLL.items()}


def tone(name, v):
    """The colour a counter shows v in: its band's. The opening 2 is FPL's rating out of 5, not a score, and stays white."""
    return "#f4f8fd" if name == "home" and v == ROLL[name]["nums"][0] else band(v)


SETTLE = (.045, .12, 4)                                                             # after the last leaf lands: back up, down again, and by how many degrees


def flips(name):
    """[(lift, contact, next lift)]: the leaves fall one at a time. The slow ones lie still for a moment before the next goes."""
    r = ROLL[name]; n = len(r["nums"]) - 1; t, out = r["lift"], []
    for i in range(n):
        u = i / (n - 1); d = (r["lo"] + (r["hi"] - r["lo"]) * u ** r["p"] + .004 * i) / 30
        out.append((t, t + d * (1 - .22 * u ** 3 if i < n - 1 else 1), t + d)); t += d
    return out


FLIPS = {name: flips(name) for name in ROLL}
LANDS = {name: FLIPS[name][-1][1] for name in ROLL}


def roll(name, t):
    """(which leaf, its angle: 0 upright to 180 down, whether it has landed)."""
    fs = FLIPS[name]; i = max(sum(t >= f[0] for f in fs) - 1, 0); lift, down, _ = fs[i]
    if t < down: return i, 180 * max((t - lift) / (down - lift), 0) ** (1.3 + .6 * i / (len(fs) - 1)), False      # it topples from rest; the fast ones are thrown
    if i < len(fs) - 1: return i, 180, True
    a, = track([(down, (180,), (.2, .7, .4, 1)), (down + SETTLE[0], (180 - SETTLE[2],), (.5, 0, .75, .5)), (down + SETTLE[1], (180,), None)], t)
    return i, a, True


def shadow(angle):
    """Height on the card where the shadow of a leaf at this angle ends: the light stands high in front, and the leaf's tip throws the edge."""
    a = math.radians(angle); return H / 2 * (math.cos(a) - math.sin(a) * LAMP[2] / -LAMP[1])


LAMP = (.30, -.60, .74)                                                             # which way the light on the leaves comes from (Blender axes)


def away(s, t):                                                    # landing-away -> (x, y, z, scale, visible)
    hid, out = (0, 0, -.6 * T, .95), SETS[s]["away"] + (1,)
    return track([(5.5, hid, (.5, 0, .1, 1)), (6.5, out, None)], t) + (t >= 5.5,)


def plate_in(s, k, t):                                             # landing-in -> (x, y, z, scale, visible)
    t -= (4 - k) * .13
    return track([(7, SETS[s]["into_hid"] + (.95,), (.16, 1, .3, 1)), (8.4, SETS[s]["into"](k) + (1,), None)], t) + (t >= 7,)


def sheen(t):                                                                       # landing-sheen, 0..1
    return track([(1.2, (0,), (.4, 0, .3, 1)), (3.4, (1,), None)], t)[0]


def floor(t):                                                                       # landing-floor, 0..1
    return track([(1.4, (0,), None), (3.2, (1,), None)], t)[0]


def cam_matrix(s, t):
    """CSS translate3d() rotateX() rotateY() as (3x3 rows, translation)."""
    x, y, z, rx, ry = camera(s, t)
    a, b = math.radians(rx), math.radians(ry)
    ca, sa, cb, sb = math.cos(a), math.sin(a), math.cos(b), math.sin(b)
    return [[cb, 0, sb], [sa * sb, ca, -sa * cb], [-ca * sb, sa, ca * cb]], (x, y, z)


def project(s, t, p, vw, vh, w, anchor=None):
    """A point on the set -> pixels of the film, or of the page if given its anchor, exactly as the browser projects it."""
    st = SETS[s]; ax, ay = anchor or st["anchor"]
    r, d = cam_matrix(s, t)
    q = [sum(r[i][j] * p[j] for j in range(3)) + d[i] for i in range(3)]
    f = st["persp"] / (st["persp"] - q[2])
    return (vw * ax + (st["eye"][0] + (q[0] - st["eye"][0]) * f) * w,
            vh * ay + (st["eye"][1] + (q[1] - st["eye"][1]) * f) * w)
