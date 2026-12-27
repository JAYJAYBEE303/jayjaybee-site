"""EXR -> 8-bit PNG: prints the numbers and labels on the metal, lit by what that metal reflects, then sRGB with no tone curve, so
that fully lit paint is its page colour. The frame's edges run out to the page's #0d1117, and a little noise keeps the dark gradients from banding.
  <blender>/5.3/python/bin/python grade.py in.exr out.png [noise]
  <blender>/5.3/python/bin/python grade.py --film <folder of 0000.exr ...> [fps]"""
import glob, os, sys
from concurrent.futures import ProcessPoolExecutor
import numpy as np, OpenImageIO as oiio

PAGE = np.array([13, 17, 23], float)
FADE = dict(desktop=(.16, .036, .26, .24), portrait=(.168, .168, .16, .38))          # left, right, top, bottom: share of the frame


SEAT = np.array([5, 6, 7]) / 255                                                    # the hairline each digit is let into
SHADE, DARK = .78, .22                        # the paint at its darkest, as a share of its page colour's value; and how bright the metal is there, as a share of where the paint is fully lit
GRAIN = .30                                   # how much of the range between the two a deep scratch takes
LIFT, FROM, TO = .10, .95, 1.22              # how far a passing highlight lifts the paint past its colour, and the metal that starts and finishes it
LUMA = np.array([.2126, .7152, .0722])


def srgb(x): return np.where(x <= .0031308, x * 12.92, 1.055 * np.maximum(x, 1e-9) ** (1 / 2.4) - .055)


def ramp(n, a, b):
    x = (np.arange(n) + .5) / n; s = lambda u: (lambda v: v * v * v * (v * (v * 6 - 15) + 10))(np.clip((u - 3 / n) / 1, 0, 1))
    f = lambda d, w: s(np.clip(d / w, 0, 1)); return f(x, a) * f(1 - x, b)


def right_fade(t):
    """The metric cards reach further right than anything else in the film: keep the fade off the last one's number."""
    u = min(max((t - 4.8) / 2, 0), 1); return .014 + .022 * u * u * (3 - 2 * u)


def top_fade(t):
    """The same on the phone, where the last metric card stands highest."""
    u = min(max((t - 4.8) / 2, 0), 1); return .07 + .09 * u * u * (3 - 2 * u)


def grade(rgb, noise=.8, seed=0, t=10):
    y = srgb(np.clip(rgb, 0, 1)) * 255; h, w = y.shape[:2]; l, r, top, b = FADE["desktop" if w > h else "portrait"]; r, top = (min(r, right_fade(t)), top) if w > h else (r, top_fade(t))
    m = (ramp(h, top, b)[:, None] * ramp(w, l, r)[None])[..., None]; y = PAGE + (y - PAGE) * m
    g = np.random.default_rng(seed); return np.clip(np.round(y + (g.random((h, w, 1)) - g.random((h, w, 1))) * noise), 0, 255).astype(np.uint8)


def smooth(x, a, b): u = np.clip((x - a) / (b - a), 0, 1); return u * u * (3 - 2 * u)


def linear(y): return np.where(y <= .04045, y / 12.92, ((np.maximum(y, 0) + .055) / 1.055) ** 2.4)


def light(metal, grain, lift):
    """How bright paint is, as a share of its page colour's value. metal: the value of the metal behind it, 1 where the paint is fully lit."""
    u = np.clip(np.clip((metal - DARK) / (1 - DARK), 0, 1) - GRAIN * smooth(-grain, -.54, -.34), 0, 1); return SHADE + (1 - SHADE) * u + LIFT * lift * smooth(metal, FROM, TO)


def layers(f):
    """{layer: pixels} of a render."""
    got = {}
    for i in range(oiio.ImageBuf(f).nsubimages): b = oiio.ImageBuf(f, i, 0); got[b.spec().channelnames[0].split(".")[-2]] = b
    return {k: got[k].get_pixels(oiio.FLOAT)[..., :3] for k in ("Combined", "ink", "print", "mark")}


def load(f):
    """A render with its print on it. The metal behind every pixel of ink decides that pixel's light, so a highlight runs on across a number just as it lies on the card."""
    q = layers(f); out, on, seat = q["Combined"], q["print"][..., 0], np.clip(q["print"][..., 1:2], 0, 1); out = out * (1 - seat) + linear(SEAT) * seat; i = on > 1e-3
    of = lambda layer, c: layer[i][:, c] / on[i]; k = light(srgb(np.clip(q["Combined"][i], 0, 1)) @ LUMA * 255 / np.maximum(of(q["print"], 2), 1), of(q["mark"], 0), of(q["mark"], 1))
    m = np.clip(on[i], 0, 1)[:, None]; out[i] = out[i] * (1 - m) + linear(np.clip(srgb(q["ink"][i] / on[i][:, None]) * k[:, None], 0, 1)) * m; return out


def save(f, a):
    h, w, c = a.shape; o = oiio.ImageOutput.create(f); o.open(f, oiio.ImageSpec(w, h, c, oiio.UINT8)); o.write_image(a); o.close()


def one(job):
    f, fps = job; png = f[:-4] + ".png"
    if not os.path.exists(png) or os.path.getmtime(png) < max(os.path.getmtime(f), os.path.getmtime(__file__)): save(f[:-4] + ".png", grade(load(f), t=int(os.path.basename(f)[:-4]) / fps))


if __name__ == "__main__":
    if sys.argv[1] == "--film":
        fps = int(sys.argv[3]) if len(sys.argv) > 3 else 30
        with ProcessPoolExecutor(8) as pool: print("graded", len(list(pool.map(one, [(f, fps) for f in sorted(glob.glob(sys.argv[2] + "/*.exr"))], chunksize=8))))
    else: save(sys.argv[2], grade(load(sys.argv[1]), float(sys.argv[3]) if len(sys.argv) > 3 else .8))
