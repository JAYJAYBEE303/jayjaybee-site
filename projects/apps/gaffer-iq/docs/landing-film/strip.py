"""Frame strips of the two counter rolls: a row for every leaf, a picture for every frame it takes, so the rows grow as the roll slows.
  <blender python> strip.py <folder of 0000.png ...> <work folder> [fps]    writes the crops and strip.json; strip.mjs lays them out"""
import json, os, sys
import numpy as np
import check_still as cs, grade, timeline as tl

D, OUT, FPS = sys.argv[1], sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else 30
os.makedirs(OUT, exist_ok=True); data = {}
for name, title in ((n, r["team"]) for n, r in tl.ROLL.items()):
    rows, nums, fs = [], tl.ROLL[name]["nums"], tl.FLIPS[name]
    end = tl.LANDS[name] + tl.SETTLE[1]
    for i, (lift, down, nxt) in list(enumerate(fs)) + [(len(fs), (tl.LANDS[name], end, end + 1.5 / FPS))]:
        shots = []
        for k in range(int(10 * FPS)):
            t = k / FPS
            if not lift <= t < nxt: continue
            a = cs.load(f"{D}/{k:04d}.png"); vh, vw = a.shape[:2]; w = min(.21 * vw, .38 * vh); o = tl.away("desktop", t)[:3] if name == "away" else (0, 0, 0)
            P = lambda x, y: np.array(tl.project("desktop", t, (o[0] + x, y, o[2]), vw, vh, w)); c = P(0, 0); r = np.hypot(*(P(0, tl.H / 2) - P(0, -tl.H / 2))) * .60; x0, y0, x1, y1 = (int(round(v)) for v in (c[0] - r, c[1] - r, c[0] + r, c[1] + r))
            p = np.pad(a, ((400, 400), (400, 400), (0, 0)), mode="edge")[y0 + 400:y1 + 400, x0 + 400:x1 + 400]; f = f"{name}{k:04d}.png"; grade.save(f"{OUT}/{f}", p.astype(np.uint8)); shots.append(dict(f=f, t=round(t, 3)))
        rows.append(dict(label=f"{nums[i]} → {nums[i + 1]}" if i < len(fs) else f"{nums[-1]}, settles", ms=round((nxt - lift) * 1000) if i < len(fs) else None, shots=shots))
    data[name] = dict(title=title, rows=rows, lift=round(fs[0][0], 2), land=round(tl.LANDS[name], 2))
json.dump(data, open(OUT + "/strip.json", "w"))
