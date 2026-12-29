// The switch between the circuit map and the circle: a clock, and the geometry part-way between the two.
import { ringPoint } from './circle.ts';
import type { MapScene } from './paint.ts';
import type { SectorMark } from './trackMarks.ts';

export const MORPH_MS = 900; // long for UI motion on purpose: slow enough to follow one car across

type XY = [number, number];
/** `p`: time share of the switch that has passed, 0 on the map and 1 on the circle. */
export type Morph = { p: number; at: number };
export const newMorph = (circle: boolean): Morph => ({ p: circle ? 1 : 0, at: 0 });

/**
 * Moves the clock to `now` (ms), towards the circle or the map, and returns the eased position 0..1.
 * Turning round part-way retraces the same path from wherever it had got to. `instant`: reduced motion.
 */
export function stepMorph(m: Morph, circle: boolean, now: number, instant: boolean): number {
  const by = instant ? 1 : (now - m.at) / MORPH_MS;
  m.p = circle ? Math.min(1, m.p + by) : Math.max(0, m.p - by);
  m.at = now;
  return m.p * m.p * (3 - 2 * m.p); // ease in and out
}

/**
 * One animation frame: advances the clock and keeps the panel's height in step with the drawing (the two
 * views differ in height; TrackPanel.css reads --tp-morph). At rest the stylesheet alone sets the height.
 */
export function morphFrame(canvas: HTMLCanvasElement, m: Morph, circle: boolean, now: number): number {
  const goal = circle ? 1 : 0, moving = m.p !== goal;
  const k = stepMorph(m, circle, now, moving && matchMedia('(prefers-reduced-motion: reduce)').matches);
  if (m.p !== goal) canvas.parentElement!.style.setProperty('--tp-morph', String(k));
  else if (moving) canvas.parentElement!.style.removeProperty('--tp-morph');
  return k;
}

/** Share of the lap at each outline point (the gap back to the start counts as part of the lap). */
function shares(pts: readonly XY[]) {
  const cum = [0];
  for (let i = 1; i <= pts.length; i++) {
    const a = pts[i - 1], b = pts[i % pts.length];
    cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  return cum.map((d) => d / (cum.at(-1)! || 1));
}

/**
 * The scene `k` of the way from `map` to `ring` (both laid out for the same w x h canvas): each track point,
 * DRS zone, car and safety car heads for the same share of the lap on the circle.
 *
 * Straight lines would turn the track inside out when its start line is not at the top, so the whole shape
 * also turns, by the angle that best lines the two up, and only the remaining difference is blended.
 */
export function morphScene(map: MapScene, ring: MapScene, k: number, w: number, h: number, pad: number): MapScene {
  const { cx, cy, r } = ring.ring!;
  const lap = shares(map.outline);
  // The map is drawn open; its last point doubles up to close the circle.
  const from: XY[] = [...map.outline, map.outline.at(-1)!];
  const to = lap.map((f): XY => ringPoint(f, ring.ring!, r));

  let mx = 0, my = 0; // centre of the track, weighted by distance like everything else on the circle
  const weight = from.map((_, i) => (lap[Math.min(i + 1, lap.length - 1)] - lap[Math.max(i - 1, 0)]) / 2);
  from.forEach(([x, y], i) => { mx += x * weight[i]; my += y * weight[i]; });
  let re = 0, im = 0;
  from.forEach(([x, y], i) => {
    const ax = x - mx, ay = y - my, bx = to[i][0] - cx, by = to[i][1] - cy;
    re += weight[i] * (ax * bx + ay * by);
    im += weight[i] * (ax * by - ay * bx);
  });
  const turn = Math.atan2(im, re);
  const c1 = Math.cos(turn * k), s1 = Math.sin(turn * k), c2 = Math.cos(turn * (k - 1)), s2 = Math.sin(turn * (k - 1));
  const ox = mx + (cx - mx) * k, oy = my + (cy - my) * k;
  const blend = ([ax, ay]: XY, [bx, by]: XY): XY => {
    const x = (ax - mx) * (1 - k), y = (ay - my) * (1 - k), u = (bx - cx) * k, v = (by - cy) * k;
    return [x * c1 - y * s1 + u * c2 - v * s2, x * s1 + y * c1 + u * s2 + v * c2]; // from the moving centre
  };
  const track = from.map((p, i) => blend(p, to[i]));
  // A long track turning can poke out of a wide, low panel: shrink it just enough to stay inside.
  let fit = 1;
  for (const [x, y] of track) {
    fit = Math.min(fit, (x > 0 ? w - pad - ox : ox - pad) / (Math.abs(x) || 1), (y > 0 ? h - pad - oy : oy - pad) / (Math.abs(y) || 1));
  }
  const place = ([x, y]: XY): XY => [ox + x * fit, oy + y * fit];
  const mid = (a: XY, b: XY) => place(blend(a, b));

  /** Where the map has lap share `f`. */
  const onTrack = (f: number): XY => {
    const s = ((f % 1) + 1) % 1, i = Math.max(1, lap.findIndex((v) => v > s)), a = map.outline[i - 1], b = map.outline[i % map.outline.length];
    const u = (s - lap[i - 1]) / (lap[i] - lap[i - 1] || 1);
    return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
  };
  const ringAt = (f: number) => ringPoint(f, ring.ring!, r);
  const cross = (m: SectorMark, s: SectorMark): SectorMark => {
    const [x, y] = mid([m.x, m.y], [s.x, s.y]);
    // Whichever way round keeps the line from turning through itself.
    const flip = Math.hypot(m.a[0] - m.x, m.a[1] - m.y) < Math.hypot(m.b[0] - m.x, m.b[1] - m.y);
    return { ...s, a: mid(flip ? m.a : m.b, s.a), b: mid(flip ? m.b : m.a, s.b), x, y };
  };
  const onMap = new Map(map.cars.map((c) => [c.code, c]));
  return {
    ...ring, morph: { k, at: (f, d) => mid(onTrack(f), ringPoint(f, ring.ring!, d)) },
    outline: track.map(place),
    // Corner numbers belong to the circuit: they ride along with the track while they fade.
    corners: map.corners?.map((c) => { const [x, y] = mid([c.x, c.y], ringAt(c.frac)); return { ...c, x, y }; }),
    sectors: ring.sectors && map.sectors && ring.sectors.map((s, i) => cross(map.sectors![i], s)),
    detect: ring.detect && map.detect && cross(map.detect, ring.detect),
    drs: ring.drs.map((run, i) => run.map((p, j) => mid(map.drs[i]?.[j] ?? p, p))),
    ersOff: ring.ersOff?.map((run, i) => run.map((p, j) => mid(map.ersOff?.[i]?.[j] ?? p, p))),
    aero: ring.aero?.map((run, i) => run.map((p, j) => mid(map.aero?.[i]?.[j] ?? p, p))),
    cars: ring.cars.map((c) => {
      const m = onMap.get(c.code) ?? c, [x, y] = mid([m.x, m.y], [c.x, c.y]);
      return { ...c, x, y };
    }),
    sc: ring.sc && (() => { const s = map.sc ?? ring.sc, [x, y] = mid([s.x, s.y], [ring.sc.x, ring.sc.y]); return { ...ring.sc, x, y }; })(),
  };
}
