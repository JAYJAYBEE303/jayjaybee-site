"""python check_timeline.py geometry.json : worst pixel gap between timeline.py and the browser's own boxes."""
import json, sys
import timeline as tl
geo, worst = json.load(open(sys.argv[1])), []
for key, g in geo.items():
    name, t = key.split("@"); t = float(t); s = "desktop" if name == "desktop" else "portrait"
    vw, vh = (1920, 1080) if s == "desktop" else (390, 844)
    w, anchor = (min(.21 * vw, .38 * vh), (.5, .46)) if s == "desktop" else (min(.58 * vw, .31 * vh), (.5, .34))      # the page's own, from landing.css
    boxes = {f"plate{k}": (tl.plate(s, k, t), 1, tl.H) for k in range(1, 7)}
    boxes["home"] = ((0, 0, 0), 1, tl.H / 2)
    a = tl.away(s, t)
    if a[4]: boxes["away"] = (a[:3], a[3], tl.H / 2)
    for k in range(1, 4):
        q = tl.plate_in(s, k, t)
        if q[4]: boxes[f"plate{6 + k}"] = (q[:3], q[3], tl.H)
    for b, (o, sc, h) in boxes.items():
        pts = [tl.project(s, t, (o[0] + x * .5 * sc, o[1] + y * sc, o[2]), vw, vh, w, anchor)
               for x in (-1, 1) for y in (-tl.H / 2, -tl.H / 2 + h)]
        xs, ys = [p[0] for p in pts], [p[1] for p in pts]
        mine = (min(xs), min(ys), max(xs), max(ys))
        worst.append((max(abs(m - n) for m, n in zip(mine, g[b])), key, b))
worst.sort(reverse=True)
print(f"{len(worst)} boxes over {len(geo)} frames; worst gaps (px):")
for e, k, b in worst[:6]: print(f"  {e:.2f}  {k}  {b}")
sys.exit(worst[0][0] > .5)
