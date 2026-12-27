"""Judges the film frame by frame. <blender python> check_film.py <folder of 0000.png ...> [fps] [approved still.png]
  frames  : none missing
  reveal  : starts from black, gets lighter and closer, and the counter has arrived by 1 s. It may dim by .5 a frame: the highlight leaving the 2 as the sweep moves on
  edges   : every frame's outer 4 px are the page's #0d1117
  rolls   : every leaf falls for longer than the one before, for at least two frames; every number it passes is in its own band's colour, and no other colour shows
  paint   : every number, whenever it is there to be read, keeps at least 75% of its page colour in every channel at its darkest, and never passes it
  sweep   : the same for the 2 while the opening light is crossing it, except that the light may lift it by a tenth; and it stands out from the metal the light is on
  glint   : the last leaf, turning through the light, lifts the final colour by no more than a tenth
  still   : once a counter has settled its number's light only drifts with the camera, too slowly to see from one frame to the next
  read    : the metal round a number keeps its contrast for as long as the number is read
  flicker : WCAG 2.3.1. No more than three flashes in a second, where a quarter of any 341 x 256 px of the page changes at once
  flashes : nothing lights up for one frame only. Not judged while a counter rolls: there it is the numbers that come and go, and flicker judges those
  hold    : from 9 s on nothing moves, and the last frame is the approved still (judged at the still's own size only)"""
import functools, glob, json, os, sys
from concurrent.futures import ProcessPoolExecutor
import numpy as np
import check_still as cs, cues, timeline as tl

SWEEP = (.62, .90)                                                              # the light is on the 2, and the 2 is lit
HERE = os.path.dirname(os.path.abspath(__file__)); PAGE = np.array((13, 17, 23)); D, FPS = sys.argv[1] if len(sys.argv) > 1 else ".", int(sys.argv[2]) if len(sys.argv) > 2 else 30
INK = dict(green=(63, 185, 80), orange=(240, 136, 62), gold=(255, 200, 61), blue=(88, 166, 255), silver=(244, 248, 253))
S = "desktop" if (lambda b: b.width > b.height)(cs.oiio.ImageBuf(sorted(glob.glob(D + "/[0-9]*.png"))[0]).spec()) else "portrait"
LAYOUT = json.load(open(os.path.join(HERE, "layout.json")))[S]
METRIC = dict(desktop=(.5, .99, .02, .32), portrait=(.7, .98, .02, .27))[S]     # where a metric card's number is printed
WINDOW = dict(desktop=lambda vw, w: vw / 1920, portrait=lambda vw, w: w / (.58 * 390))[S]      # film pixels to a pixel of the page, on a 1920 px screen and on a 390 px phone


def inner(f, o, page):
    """Points well inside a number, on its card: found in the last frame, followed back through the film. Upper half only, the flap never moves it."""
    a = cs.load(f); vh, vw = a.shape[:2]; w = tl.tile(S, vw, vh); m = cs.paint(a, np.ones((vh, vw), bool), page, 2)[1]; out = []
    for x in np.arange(.03, .97, .015):
        for v in np.arange(.2, tl.H / 2 - .05, .015):
            q = tl.project(S, 10, (o[0] + x - .5, v - tl.H / 2, o[2]), vw, vh, w)
            if m[int(q[1]), int(q[0])]: out.append((x, v))
    return out


def look(inside, trio):
    before, f, after = trio; a = cs.load(f); i = int(os.path.basename(f)[:-4]); t = i / FPS; vh, vw = a.shape[:2]; w = tl.tile(S, vw, vh); y = a @ cs.PX; L = cs.lum(a); yy, xx = np.mgrid[:vh, :vw]; pts = np.stack([xx + .5, yy + .5], -1)
    r = dict(t=t, mean=y.mean(), edge=max(np.percentile(np.abs(p.reshape(-1, 3) - PAGE).max(-1), 99) for p in (a[:4], a[-4:], a[:, :4], a[:, -4:])), inner=np.abs(np.median(a[60 * vh // 1080:-60 * vh // 1080, -44 * vw // 1920:-28 * vw // 1920].reshape(-1, 3), 0) - PAGE).max())
    def zone(o, x0, x1, y0, y1):
        q = np.array([tl.project(S, t, (o[0] + x - .5, v - tl.H / 2, o[2]), vw, vh, w) for x, v in ((x0, y0), (x1, y0), (x1, y1), (x0, y1))])
        d = np.roll(q, -1, 0) - q; return np.all([(d[k, 0] * (pts[..., 1] - q[k, 1]) - d[k, 1] * (pts[..., 0] - q[k, 0])) > 0 for k in range(4)], 0)
    def number(name, o, b, page, split):
        """Darkest and brightest of its paint as shares of the page colour, and contrast against the metal right round it."""
        z = zone(o, *b); page = np.array(page, float); m, core = cs.paint(a, z, page, 2)
        if core.sum() < 8: m, core = cs.paint(a, z, page, 1)
        if core.sum() < 8: return
        ring = cs.grow(m, 6) & ~cs.grow(m, 2) & z
        if split: ring &= ~zone(o, -.05, 1.05, tl.H / 2 - .04, tl.H / 2 + .04)
        r[name] = (np.percentile((a[core] / page).min(-1), .5), (np.percentile(a[core], 99, axis=0) - page).max(), cs.beside(L, core, ring, max(8, int(w / 8))), y[ring].mean() if ring.sum() > 8 else np.nan)
    big = (.02, .98, .2, .97); home, away = (0, 0, 0), tl.away(S, t)
    on = lambda k: cues.READ[k][0] <= t <= cues.READ[k][1]
    if on("2"): number("2", home, big, INK["silver"], True)
    if SWEEP[0] <= t <= SWEEP[1]: number("sweep", home, big, INK["silver"], True)
    for name, o in (("home", home), ("away", away[:3])):                    # the halves no leaf is crossing: is each number in its colour, and nothing in another's?
        if tl.FLIPS[name][0][0] <= t < tl.FLIPS[name][-1][1]:
            i, ang, down = tl.roll(name, t); nums = tl.ROLL[name]["nums"]; got = []
            for v, y0, y1 in ([(nums[i + 1], .25, .53)] if ang >= 120 else []) + ([(nums[i], .62, 1.0)] if ang <= 60 else [(nums[i + 1], .62, 1.0)] if down else []):
                p, want = a[zone(o, .1, .95, y0, y1)], tl.tone(name, v); like = lambda h: (lambda k: int(((k.min(-1) > .74) & (k.max(-1) < 1.13) & (k.max(-1) - k.min(-1) < .10)).sum()))(p / np.array(cs.rgb(h), float))
                got.append((like(want), sum(like(h) for _, h in tl.BANDS if h not in (want, "#6e7681"))))                       # the grey is the metal's own
            if got: r["tone " + name] = (min(g[0] for g in got), max(g[1] for g in got))
    for name, o in (("home", home), ("away", away[:3])):    # the final colour while the last leaf is still falling
        if tl.FLIPS[name][-1][0] < t < cues.STILL[name]:
            k = a / np.array(cs.PAGE[name], float); m = zone(o, -.1, 1.1, .1, 1.2) & (k.min(-1) > .85) & (k.max(-1) - k.min(-1) < .12); m &= ~cs.grow(~m, 1)
            if m.sum() > 30: r["glint " + name] = np.percentile(k[m].mean(-1), 99.5)
    if on("home"): number("home", home, big, cs.PAGE["home"], True)
    if on("away"): number("away", away[:3], big, cs.PAGE["away"], True)
    if on("metrics"):
        for p in [p for p in LAYOUT["plates"] if not p["in"]]: number(f"metric {p['k']}", tl.plate(S, p["k"], t), METRIC, cs.rgb(tl.band(int("".join(g["ch"] for g in p["num"]["glyphs"])))), False)
    for name, o, start in (("fill home", home, cues.STILL["home"]), ("fill away", away[:3], cues.STILL["away"])):
        if t >= start: r[name] = np.median([a[int(p[1]), int(p[0])] for p in (tl.project(S, t, (o[0] + x - .5, v - tl.H / 2, o[2]), vw, vh, w) for x, v in inside[name])], 0)
    if before and after:                                                    # mean light in every 16 px square, against the brightest square within 48 px in the frame before and the frame after: light, not movement
        def squares(v):
            c = np.pad(v, ((1, 0), (1, 0))).cumsum(0).cumsum(1); v = (c[16:, 16:] - c[:-16, 16:] - c[16:, :-16] + c[:-16, :-16]) / 256; h, w = v.shape; return v[:h // 8 * 8, :w // 8 * 8].reshape(h // 8, 8, w // 8, 8).max((1, 3))
        def near(p): return np.lib.stride_tricks.sliding_window_view(np.pad(squares(cs.load(p) @ cs.PX), 6), (13, 13)).max((2, 3))
        s = squares(y) - np.maximum(near(before), near(after)); r["flash"] = s.max(); r["where"] = np.unravel_index(s.argmax(), s.shape)
    return r


def flicker(files):
    """(most flashes in any second, when that second starts, most of a window that changes at once). A pixel changes when its relative luminance has
    moved by a tenth or more, the darker side under .8; a window changes when a quarter of it moves the same way in one frame; a flash is two opposite changes."""
    k = 2; V = [cs.lum(cs.load(f)) for f in files]; h, w = (n // k for n in V[0].shape); V = [v[:h * k, :w * k].reshape(h, k, w, k).mean((1, 3)) for v in V]; px = WINDOW(w * k, tl.tile(S, w * k, h * k)) / k; bw, bh = round(341 * px), round(256 * px)
    def share(m): q = np.pad(m.astype(float), ((1, 0), (1, 0))).cumsum(0).cumsum(1); return ((q[bh:, bw:] - q[:-bh, bw:] - q[bh:, :-bw] + q[:-bh, :-bw]) / (bw * bh))[::6, ::6]
    way, ext, last, T, most = np.zeros((h, w), int), V[0], 0, [], 0
    for v in V[1:]:
        hi, lo = np.maximum(ext, v), np.minimum(ext, v); down = (way >= 0) & (hi - v >= .1) & (v < .8); up = (way <= 0) & (v - lo >= .1) & (lo < .8)
        ext = np.where(down | up, v, np.where(way > 0, hi, np.where(way < 0, lo, ext))); way = np.where(down, -1, np.where(up, 1, way))
        u, d = share(up), share(down); most = max(most, u.max(), d.max()); u, d = (u >= .25) & (last <= 0), (d >= .25) & (last >= 0); d &= ~u; T.append(u | d); last = np.where(u, 1, np.where(d, -1, last))
    c = np.concatenate([np.zeros((1,) + T[0].shape, int), np.stack(T).cumsum(0)]); n, i = max(((c[min(i + FPS, len(c) - 1)] - c[i]).max() // 2, -i) for i in range(len(c))); return n, -i / FPS, most


def main():
    files = sorted(glob.glob(D + "/[0-9]*.png")); ok = True
    pages = {k: np.array(v) for k, v in cs.PAGE.items()}; inside = {"fill home": inner(files[-1], (0, 0, 0), pages["home"]), "fill away": inner(files[-1], tl.SETS[S]["away"], pages["away"])}
    with ProcessPoolExecutor(10) as pool: R = list(pool.map(functools.partial(look, inside), zip([None] + files[:-1], files, files[1:] + [None]), chunksize=6))
    def line(good, s):
        nonlocal ok; ok &= bool(good); print(f"  {'ok ' if good else 'LOW'} {s}")
    n = int(os.path.basename(files[-1])[:-4]) + 1; line(len(files) == n, f"frames {len(files)} of {n}, {n / FPS:.2f} s at {FPS} a second")
    v = [(r["t"], r["mean"] * (1 - cues.at(S, r["t"])["black"]), tl.SETS[S]["persp"] / (tl.SETS[S]["persp"] - tl.camera(S, r["t"])[2])) for r in R if r["t"] <= 1.3]; full = v[-1][2]; at1 = next(x[2] for x in v if x[0] >= 1) / full
    dip = max(max(a[1] - b[1], 0) for a, b in zip(v, v[1:])); back = max(max(a[2] - b[2], 0) for a, b in zip(v, v[1:])); line(v[0][1] < .5 and dip <= .5 and back < 1e-6 and at1 >= .985, f"reveal: mean light {v[0][1]:.1f} on the first frame to {v[-1][1]:.1f}, biggest dip {dip:.2f}; counter grows from {v[0][2] / full:.0%} to {at1:.0%} of its size at 1 s and never backs away")
    e = max(R, key=lambda r: r["edge"]); line(e["edge"] <= 3, f"edges: worst gap from #0d1117 {e['edge']:.0f} (at {e['t']:.2f} s)")
    e = max(R, key=lambda r: r["inner"]); line(e["inner"] <= 14, f"right side, just inside the fade: at most {e['inner']:.0f} from the page (at {e['t']:.2f} s)")
    for name in tl.ROLL:
        fs = tl.FLIPS[name]; d = [f[2] - f[0] for f in fs]; seen = [sum(f[0] <= i / FPS < f[2] for i in range(n)) for f in fs]; w = [r["tone " + name] for r in R if "tone " + name in r]
        line(all(y > x for x, y in zip(d, d[1:])) and seen == sorted(seen) and min(seen) >= 2 and w and min(x[0] for x in w) >= 150 and max(x[1] for x in w) <= 12, f"roll {name}: {len(fs)} leaves in {tl.LANDS[name] - fs[0][0]:.2f} s ({fs[0][0]:.2f}-{tl.LANDS[name]:.2f}), {d[0] * 1000:.0f} ms rising to {d[-1] * 1000:.0f} ms, frames each {seen}; each number in its band's colour on at least {min(x[0] for x in w)} pixels, in another on at most {max(x[1] for x in w)}")
    v = [r["sweep"] for r in R if "sweep" in r]; line(v and min(x[0] for x in v) >= cs.FLOOR and max(x[1] for x in v) <= 25 and min(x[2] for x in v) >= 3, f"mid-sweep, {len(v)} frames from {SWEEP[0]} to {SWEEP[1]} s: the 2 at its darkest {min(x[0] for x in v):.0%} of its page colour, at its brightest {max(x[1] for x in v):.0f} past it, contrast at least {min(x[2] for x in v):.1f}:1")
    for name in pages:
        v = [(r["t"], r[f"fill {name}"]) for r in R if f"fill {name}" in r]; d = max(np.abs(x[1] - y[1]).max() for x, y in zip(v, v[1:])); far = max(np.abs(x[1] - v[-1][1]).max() for x in v); line(d <= 2 and far <= 12, f"still {name}: from {v[0][0]:.2f} s its paint changes by at most {d:.0f} a frame, {far:.0f} in all, while the camera moves off")
    for name in tl.ROLL: v = [(r[f"glint {name}"], r["t"]) for r in R if f"glint {name}" in r]; line(v and max(v)[0] <= 1.12, f"glint {name}: the final colour peaks at {max(v)[0]:.0%} of itself at {max(v)[1]:.2f} s, on the falling leaf" if v else f"glint {name}: not seen")
    for name in ["2", "home", "away"] + [f"metric {k}" for k in range(1, 7)]:
        v = [(r["t"], *r[name]) for r in R if name in r]; low = min(x[1] for x in v); over = max(x[2] for x in v); con = min(v, key=lambda x: x[3] if x[3] == x[3] else 99); jump = max([abs(a[4] - b[4]) for a, b in zip(v, v[1:]) if a[4] == a[4] and b[4] == b[4]] + [0])
        line(low >= cs.FLOOR and over <= 3 and con[3] >= 3 and jump <= 3, f"read {name:8} {v[0][0]:.2f}-{v[-1][0]:.2f} s: darkest paint {low:.0%}, at most {over:.0f} past the page colour, contrast at least {con[3]:.1f}:1 (at {con[0]:.2f} s), metal round it changes at most {jump:.1f} a frame")
    k, t0, most = flicker(files); line(k <= 3, f"flicker: at most {k} flashes in a second (limit 3), in the second from {t0:.2f} s; up to {most:.0%} of a window changes at once (25% counts)")
    spins = lambda t: any(tl.FLIPS[k][0][0] - 1 / FPS <= t <= cues.STILL[k] + 1 / FPS for k in tl.ROLL); top = sorted((r for r in R if "flash" in r and not spins(r["t"])), key=lambda r: -r["flash"])[:4]; line(top[0]["flash"] <= 18, "flashes, strongest one-frame spikes over 16 px, the rolls aside: " + ", ".join(f"{r['flash']:.0f} at {r['t']:.2f} s ({r['where'][1] * 8},{r['where'][0] * 8})" for r in top))
    hold = [cs.load(f) for f in files if int(os.path.basename(f)[:-4]) >= cues.REST * FPS]; d = max(np.abs(h - hold[-1]).max() for h in hold); line(d <= 1, f"hold: {len(hold)} frames from {cues.REST} s, biggest change {d:.0f}")
    if len(sys.argv) > 3:
        s = cs.load(sys.argv[3])
        if s.shape == hold[-1].shape: d = np.abs(s - hold[-1]).max(); line(d <= 3, f"last frame against the approved still: biggest difference {d:.0f}")
        else: print("  --  last frame against the approved still: sizes differ, not judged")
    return ok


if __name__ == "__main__": sys.exit(not main())
