"""Judges a final-frame still by the brief's own criteria. <blender python> check_still.py still.png [more.png]
  outline  : every card's visible silhouette (floor edge aside) against what is just outside it, full size and at 390 px wide
  contact  : floor brightness where a card touches it, against the same floor over half a card further out
  paint    : every number and label, sampled over the whole of its fill. Its darkest pixel keeps at least 75% of the page colour's value in every channel
             (the 0-255 value an eyedropper reads), nothing is brighter than the page colour, and where the light falls on a number it is that colour exactly
  small    : the same text with the picture 390 px wide: its contrast against the metal round it
  edges    : median of a 4 px frame on each side against #0d1117
  foot     : a card's foot can only mirror the floor in front of it, so it must be darker than that floor, and than the light at the card's top right
  contrast : each ink against the brightest 2% of the metal right beside it, place by place, at its weakest: paint and metal darken together"""
import sys
import numpy as np, OpenImageIO as oiio
import timeline as tl

T, FLOOR = 10, .75
SMALL = dict(desktop=390, portrait=round(390 * .58 * tl.PHONE[2]))                # the film's width when the screen is 390 px wide
HOME, AWAY = (tl.ROLL[n]["team"] for n in ("home", "away")); rgb = lambda h: tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))
PAGE = {n: rgb(tl.tone(n, v)) for n, v in tl.SCORE.items()}                        # what each final score should be
def use(s):
    """Judge against this layout. The camera is so low that .06 of a tile is 3 px; the rear cards are judged mid-gap."""
    global S, CARDS, NEARFAR
    S, st = s, tl.SETS[s]; gap = abs(st["into"](2)[2] - st["into"](1)[2]) / 2
    CARDS = [(HOME, (0, 0, 0), 6.8 * tl.T), (AWAY, st["away"], 6.8 * tl.T)] + [(n, st["into"](k), .8 * tl.T) for k, n in ((1, "Player rankings"), (2, "Captain picks"), (3, "Transfer plans"))]
    NEARFAR = [(.06, .6 if s == "desktop" else .4)] * 2 + [(.06, gap)] * 3


use("desktop")
PX = np.array([.2126, .7152, .0722])


def load(f): return oiio.ImageBuf(f).get_pixels(oiio.UINT8)[..., :3].astype(float)


def lum(c):
    c = np.asarray(c, float) / 255; return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4) @ PX


def shrink(a, w):
    h = round(a.shape[0] * w / a.shape[1]); out = a
    for ax, n in ((0, h), (1, w)):                                    # exact area average
        e = np.linspace(0, out.shape[ax], n + 1); c = np.concatenate([np.zeros_like(np.take(out, [0], ax)), np.cumsum(out, ax)], ax)
        i = np.minimum(e.astype(int), out.shape[ax] - 1); f = (e - i).reshape([-1 if k == ax else 1 for k in range(3)])
        v = np.take(c, i, ax) + f * np.take(out, i, ax); out = np.diff(v, axis=ax) / (out.shape[ax] / n)
    return out


def hull(p):
    p = sorted(set(map(tuple, p))); cross = lambda o, a, b: (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    def half(q):
        h = []
        for x in q:
            while len(h) > 1 and cross(h[-2], h[-1], x) <= 0: h.pop()
            h.append(x)
        return h[:-1]
    return np.array(half(p) + half(p[::-1]))


def inside(poly, q, pad=0):
    d = np.roll(poly, -1, 0) - poly; n = np.stack([-d[:, 1], d[:, 0]], 1) / np.linalg.norm(d, axis=1)[:, None]
    return bool(((np.asarray(q) - poly) * n).sum(1).min() > -pad)


def shapes(vw, vh):
    w = tl.tile(S, vw, vh); P = lambda p: tl.project(S, T, p, vw, vh, w); out = []
    for name, o, depth in CARDS:
        c = [(o[0] + x, o[1] + y, o[2] - z) for x in (-.5, .5) for y in (-tl.H / 2, tl.H / 2) for z in (0, depth)]
        out.append((name, hull([P(p) for p in c]), [P(p) for p in c if p[1] > 0]))
    return out, P


def outline(a, reach_in, gap, reach_out):
    vh, vw = a.shape[:2]; y = a @ PX; sh, _ = shapes(vw, vh); res = {}
    pick = lambda q: y[min(max(int(q[1]), 0), vh - 1), min(max(int(q[0]), 0), vw - 1)]
    for i, (name, poly, low) in enumerate(sh):
        near = [p for n, p, _ in (sh[:i] if i < 2 else sh[:i])]; got = []
        for a0, b0 in zip(poly, np.roll(poly, -1, 0)):
            if all(any(np.hypot(*(np.array(l) - e)) < 1e-6 for l in low) for e in (a0, b0)): continue            # floor edge
            d = b0 - a0; L = np.hypot(*d); n = np.array([d[1], -d[0]]) / L
            for u in np.arange(.04, .961, 1 / max(L, 24)):
                q = a0 + d * u
                if any(inside(p, q + n * reach_out, 1.5) or inside(p, q - n * reach_in, 1.5) for p in near): continue
                edge = [pick(q + n * s) for s in np.arange(-reach_in, gap, .5)]; out = np.median([pick(q + n * s) for s in np.arange(gap, reach_out + .1, .5)])
                got.append((max(abs(np.array(edge) - out)), tuple((q * 1920 / vw).astype(int))))
        v = sorted(got); g = [x[0] for x in v]; res[name] = (np.percentile(g, 5), np.median(g), v[len(v) // 20][1])
    return res


def contact(a):
    vh, vw = a.shape[:2]; y = a @ PX; sh, P = shapes(vw, vh); res = {}
    for i, (name, o, _) in enumerate(CARDS):
        at = {}
        for d in NEARFAR[i]:
            v = []
            for x in np.linspace(-.46, .46, 80):
                pair = [P((o[0] + x, tl.H / 2, o[2] + e)) for e in NEARFAR[i]]
                if any(inside(p, q, 1) for q in pair for _, p, _ in sh): continue
                q = P((o[0] + x, tl.H / 2, o[2] + d)); v.append(np.median(y[int(q[1]) - 1:int(q[1]) + 2, int(q[0]) - 1:int(q[0]) + 2]))
            at[d] = np.median(v) if len(v) >= 8 else float("nan")              # a foot behind other cards is not judged
        res[name] = tuple(at[d] for d in NEARFAR[i])
    return res


def grow(m, n):
    for _ in range(n):
        g = m.copy(); g[1:] |= m[:-1]; g[:-1] |= m[1:]; g[:, 1:] |= m[:, :-1]; g[:, :-1] |= m[:, 1:]; m = g
    return m


def paint(a, z, page, thick, floor=.62):
    """Fill pixels of a number or label inside zone z: a common share of the page colour in every channel, well clear of the glyph's soft edge.
    The floor of .62 is under the rule's .75, so paint that breaks it is still counted; lit metal never gets past .55.
    A label's strokes are too thin for that at 1920 px: there the floor is .72, and a still three times the size is what settles it."""
    r = a / np.array(page, float); m = z & (r.min(-1) > floor) & (r.max(-1) < 1.06); return m, m & ~grow(~m, thick)


def share(a, core, page):
    """(darkest channel of the darkest pixel, middle of the brightest tenth), as shares of the page colour."""
    p = np.array(page, float); r = a[core] / p; v = r.min(-1); lit = np.median(a[core][v >= np.percentile(v, 90)], 0); return v.min(), lit, a[core][v.argmin()]


def beside(L, core, ring, cell):
    """Contrast of paint against the metal right beside it: cell by cell, wherever a cell holds enough of both; the weakest."""
    got = []; ys, xs = np.nonzero(core); least = max(8, min(cell * cell // 30, core.sum() // 20))
    for y in range(ys.min() // cell, ys.max() // cell + 1):
        for x in range(xs.min() // cell, xs.max() // cell + 1):
            s = np.s_[y * cell:(y + 1) * cell, x * cell:(x + 1) * cell]; c, r = L[s][core[s]], L[s][ring[s]]
            if min(len(c), len(r)) >= least: got.append((np.median(c) + .05) / (np.percentile(r, 98) + .05))
    return min(got) if got else np.nan


def small(a, line):
    """Every number and label at the size of a 390 px screen, on the glyph pixels that shrinking leaves brightest."""
    b = shrink(a, SMALL[S]); vh, vw = b.shape[:2]; _, P = shapes(vw, vh); L, yy, xx = lum(b), *np.mgrid[:vh, :vw]; pts = np.stack([xx + .5, yy + .5], -1); got = {}
    for (name, o, _), (x0, x1, y0, y1), n in [(c, (.02, .98, .22, .95), str(tl.SCORE["home" if c[0] == HOME else "away"])) for c in CARDS[:2]] + [(c, (.03, .45, .035, .16), c[0]) for c in CARDS[:2]] + [(c, (.62, .965, .05, .27), c[0]) for c in CARDS[2:]]:
        q = np.array([P((o[0] + x - .5, y - tl.H / 2, o[2])) for x, y in ((x0, y0), (x1, y0), (x1, y1), (x0, y1))]); d = np.roll(q, -1, 0) - q
        z = np.all([(d[i, 0] * (pts[..., 1] - q[i, 1]) - d[i, 1] * (pts[..., 0] - q[i, 0])) > 0 for i in range(4)], 0); got[n] = (np.percentile(L[z], 92) + .05) / (np.percentile(L[z], 15) + .05)
    line(all(v >= 3 for v in got.values()), "390px, contrast of the type that is left (needs 3): " + ", ".join(f"{k} {v:.1f}" for k, v in got.items()))


def judge(f):
    a = load(f); ok = True; use("desktop" if a.shape[1] > a.shape[0] else "portrait"); print("\n" + f.split("/")[-1])
    def line(good, s):
        nonlocal ok; ok &= bool(good); print(f"  {'ok ' if good else 'LOW'} {s}")
    for tag, img, spec, need in () if a.shape[0] >= 3240 else (("full", a, (6, 3, 8), 16), ("390px", shrink(a, SMALL[S]), (1.5, 1.5, 2.5), 10)):
        r = outline(img, *spec); line(min(v[0] for v in r.values()) >= need, f"outline {tag:5} (weakest 5% / typical, needs {need}): " + ", ".join(f"{k} {v[0]:.0f}/{v[1]:.0f}" + (f" at {v[2][0]},{v[2][1]}" if v[0] < need else "") for k, v in r.items()))
    c = {k: v for k, v in contact(a).items() if v[0] == v[0]}; line(all(n <= .6 * f_ and f_ - n >= 5 for n, f_ in c.values()), "contact (at the card / further out): " + ", ".join(f"{k} {n:.0f}/{f_:.0f}" for k, (n, f_) in c.items()))
    L = lum(a); vh, vw = a.shape[:2]; _, P = shapes(vw, vh); yy, xx = np.mgrid[:vh, :vw]; pts = np.stack([xx + .5, yy + .5], -1)
    def zone(o, x0, x1, y0, y1):                                      # pixels over part of a card face; y down from its top, in tile widths
        q = np.array([P((o[0] + x - .5, y - tl.H / 2, o[2])) for x, y in ((x0, y0), (x1, y0), (x1, y1), (x0, y1))])
        d = np.roll(q, -1, 0) - q; return np.all([(d[i, 0] * (pts[..., 1] - q[i, 1]) - d[i, 1] * (pts[..., 0] - q[i, 0])) > 0 for i in range(4)], 0)
    at = {n: o for n, o, _ in CARDS}; split = lambda o: zone(o, -.05, 1.05, tl.H / 2 - .035, tl.H / 2 + .035)
    ft = {n: (np.percentile((a @ PX)[zone(at[n], .04, .96, .955, 1.10)], 90), contact(a)[n][1], np.median((a @ PX)[zone(at[n], .5, .96, .05, .17)])) for n in (HOME, AWAY)}
    line(all(f_ <= fl and top - f_ >= 15 for f_, fl, top in ft.values()), "foot (metal at the foot / open floor / metal top right): " + ", ".join(f"{k} " + "/".join(f"{x:.0f}" for x in v) for k, v in ft.items()))
    text, quiet = (230, 237, 243), (167, 176, 186)
    for name, o, page, box, need in ((str(tl.SCORE["home"]), at[HOME], PAGE["home"], (.02, .98, .22, .95), 3), (str(tl.SCORE["away"]), at[AWAY], PAGE["away"], (.02, .98, .22, .95), 3),
                                     (HOME, at[HOME], text, (.03, .45, .035, .16), 4.5), (AWAY, at[AWAY], text, (.03, .45, .035, .16), 4.5),
                                     ("Player rankings", at["Player rankings"], quiet, (.62, .965, .05, .27), 4.5), ("Captain picks", at["Captain picks"], quiet, (.62, .965, .05, .27), 4.5), ("Transfer plans", at["Transfer plans"], quiet, (.62, .965, .05, .27), 4.5)):
        # the mask keeps clear of a glyph's soft edge, which grows with the picture
        z = zone(o, *box); tile = tl.tile(S, vw, vh); m, core = paint(a, z, page, max(3, int(tile / 200)) if need == 3 else max(1, int(tile / 240)), .62 if need == 3 or tile > 1000 else .72); dark, bright, worst = share(a, core, page)
        line(dark >= FLOOR and (a[core] - page).max() <= (3 if need == 3 else 6) and (need != 3 or np.abs(bright - page).max() <= 2), f"paint {name:15} page #%02x%02x%02x, lit #%02x%02x%02x, darkest #%02x%02x%02x = {dark:.0%}% of it, over {core.sum()} pixels" % (*page, *bright.round().astype(int), *worst.astype(int)))
        ring = grow(m, 8) & ~grow(m, 3) & z & ~split(o)
        for front, poly, _ in shapes(vw, vh)[0]:                          # only the card's own metal: not a nearer card's lid that happens to pass under the text
            if front == name or (need == 3): break
            d = np.roll(poly, -1, 0) - poly; ring &= ~np.all([(d[i, 0] * (pts[..., 1] - poly[i, 1]) - d[i, 1] * (pts[..., 0] - poly[i, 0])) > -2 * np.hypot(*d[i]) for i in range(len(poly))], 0)
        r = beside(L, core, ring, max(12, int(tile / 8))); line(r >= need, f"contrast {name} {r:.1f}:1 (needs {need})")
    if vh >= 3240: return ok                                              # the rest is judged in pixels, at the size it is shown
    small(a, line)
    e = [np.median(p.reshape(-1, 3), 0).astype(int) for p in (a[:4], a[-4:], a[:, :4], a[:, -4:])] ; tr = np.median(a[:24, -24:].reshape(-1, 3), 0).astype(int)
    worst = max(np.abs(np.percentile(np.abs(p.reshape(-1, 3) - (13, 17, 23)), 99)) for p in (a[:4], a[-4:], a[:, :4], a[:, -4:]))
    line(worst <= 3, "frame edges top/bottom/left/right " + " ".join("#%02x%02x%02x" % tuple(v) for v in e) + f", top-right corner #%02x%02x%02x, worst pixel gap {worst:.0f}" % tuple(tr))
    inn = [np.median(p.reshape(-1, 3), 0) for p in (a[60:110, 200:-200], a[-110:-60, 200:-200], a[200:-200, 40:90], a[200:-200, -60:-30], a[60:180, -180:-60])]
    line(max(np.abs(v - (13, 17, 23)).max() for v in inn) <= 9, "still fading just inside them, top/bottom/left/right/top right " + " ".join("#%02x%02x%02x" % tuple(v.astype(int)) for v in inn))
    return ok


if __name__ == "__main__": sys.exit(not all([judge(f) for f in sys.argv[1:]]))
