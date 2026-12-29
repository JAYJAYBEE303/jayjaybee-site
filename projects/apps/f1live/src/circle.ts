// The circle view: the lap drawn as a perfect circle, so the angle between two cars is the share of a lap
// between them. Start/finish at 12 o'clock, cars run the same way round as on the map. Pure - shared by the
// real and mock sources.
import type { MapCar, MapScene } from './paint.ts';
import type { TrackStatus } from './snapshot.ts';

export type RingCar = Omit<MapCar, 'x' | 'y'> & { frac: number };
export type Gap = { ahead: boolean; share: number };
/** 1: clockwise on screen, -1: anticlockwise. */
export type Dir = 1 | -1;

/**
 * Which way round the lap runs, from its outline in driving order as drawn (canvas pixels, y down): the
 * sign of the enclosed area. In a figure of eight (Suzuka) the two loops run opposite ways and cancel out,
 * so there the loop with the start line decides - cars then cross the line the same way in both views.
 */
export function lapDirection(pts: readonly (readonly [number, number])[]): Dir {
  const n = pts.length, sign = (v: number): Dir => (v < 0 ? -1 : 1);
  const cross = (a: readonly [number, number], b: readonly [number, number]) => a[0] * b[1] - b[0] * a[1];
  const sum = [0]; // sum[i]: twice the area swept from point 0 to point i
  for (let i = 0; i < n; i++) sum.push(sum[i] + cross(pts[i], pts[(i + 1) % n]));
  const side = (a: number, b: number, c: number) =>
    (pts[b][0] - pts[a][0]) * (pts[c][1] - pts[a][1]) - (pts[b][1] - pts[a][1]) * (pts[c][0] - pts[a][0]);
  const startLoops: number[] = []; // for each crossing that splits the lap into two opposite loops
  for (let i = 0; i < n; i++) {
    for (let j = i + 2; j < n; j++) {
      const i2 = i + 1, j2 = (j + 1) % n;
      if (j2 === i || side(i, i2, j) * side(i, i2, j2) >= 0) continue;
      const u = side(j, j2, i), v = side(j, j2, i2);
      if (u * v >= 0) continue;
      const f = u / (u - v), x = [pts[i][0] + (pts[i2][0] - pts[i][0]) * f, pts[i][1] + (pts[i2][1] - pts[i][1]) * f] as const;
      const loop = cross(x, pts[i2]) + sum[j] - sum[i2] + cross(pts[j], x), rest = sum[n] - loop;
      // Ignore specks: GPS wobble where the end of the lap overlaps its start.
      if (loop * rest < 0 && Math.min(Math.abs(loop), Math.abs(rest)) > 0.1 * Math.max(Math.abs(loop), Math.abs(rest))) startLoops.push(rest);
    }
  }
  // Many crossings: a trace of more than one lap, where the split means nothing but the total still does.
  return sign(startLoops.length === 1 ? startLoops[0] : sum[n]);
}

/** Where `a` is relative to `b` on the road, the short way round (share <= 0.5). */
export function trackGap(a: number, b: number): Gap {
  const d = (((a - b) % 1) + 1) % 1;
  return d <= 0.5 ? { ahead: true, share: d } : { ahead: false, share: 1 - d };
}

/**
 * Whose gap the centre shows, as [subject, reference]: the first two selected drivers, or a single
 * selection against the race leader (against P2 if it is the leader). `order` is the running order.
 */
export function comparePair<T>(selected: readonly T[], order: readonly T[]): [T, T] | null {
  if (selected.length >= 2) return [selected[0], selected[1]];
  if (!selected.length) return null;
  const other = order[0] === selected[0] ? order[1] : order[0];
  return other === undefined ? null : [selected[0], other];
}

/** Canvas angle of a lap fraction: 0 at 12 o'clock, growing in the driving direction. */
export const ringAngle = (frac: number, dir: Dir) => dir * frac * Math.PI * 2 - Math.PI / 2;
export const ringPoint = (frac: number, { cx, cy, dir }: { cx: number; cy: number; dir: Dir }, r: number): [number, number] => {
  const a = ringAngle(frac, dir);
  return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
};

const LABEL_ROOM = 58; // px kept outside the ring for stacked driver codes

export function circleScene(w: number, h: number, pad: number, race: {
  dir: Dir;
  status: TrackStatus;
  cars: RingCar[]; // paint order, leader last
  drs: number[][]; ersOff?: number[][]; aero?: number[][]; // each zone as lap fractions
  sc: { frac: number; alpha: number } | null;
  pair: [string, string] | null; // driver codes: [subject, reference]
}): MapScene {
  const cx = w / 2, cy = h / 2, r = Math.max(48, Math.min(w, h) / 2 - Math.max(pad, LABEL_ROOM));
  const at = (frac: number) => ringPoint(frac, { cx, cy, dir: race.dir }, r);
  const sc = race.sc;
  let compare: NonNullable<MapScene['ring']>['compare'] = null;
  if (race.pair) {
    const [a, b] = race.pair.map((code) => race.cars.find((c) => c.code === code));
    const missing = race.pair.find((_, i) => { const c = i ? b : a; return !c || c.inPit; });
    if (missing) compare = { title: `${missing} in pit or off track`, share: '–', arc: null };
    else {
      const g = trackGap(a!.frac, b!.frac);
      compare = {
        title: `${a!.code} ${g.ahead ? 'ahead of' : 'behind'} ${b!.code}`,
        share: `${Math.round(g.share * 100)}%`,
        // in the driving direction, from the car behind to the car ahead
        arc: { from: g.ahead ? b!.frac : a!.frac, share: g.share, colour: a!.colour },
      };
    }
  }
  return {
    outline: Array.from({ length: 181 }, (_, i) => at(i / 180)),
    drs: race.drs.map((zone) => zone.map(at)), ersOff: race.ersOff?.map((zone) => zone.map(at)), aero: race.aero?.map((zone) => zone.map(at)),
    status: race.status,
    cars: race.cars.map(({ frac, ...car }) => { const [x, y] = at(frac); return { ...car, x, y, frac }; }),
    sc: sc ? { x: at(sc.frac)[0], y: at(sc.frac)[1], alpha: sc.alpha } : null,
    ring: { cx, cy, r, dir: race.dir, compare },
  };
}
