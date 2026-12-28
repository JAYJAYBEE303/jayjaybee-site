// The circle view: the lap drawn as a perfect circle, so the angle between two cars is the share of a lap
// between them. Start/finish at 12 o'clock, cars run clockwise. Pure - shared by the real and mock sources.
import type { MapCar, MapScene } from './paint.ts';
import type { TrackStatus } from './snapshot.ts';

export type RingCar = Omit<MapCar, 'x' | 'y'> & { frac: number };
export type Gap = { ahead: boolean; share: number };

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

export const ringPoint = (frac: number, cx: number, cy: number, r: number): [number, number] => {
  const a = frac * Math.PI * 2 - Math.PI / 2;
  return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
};

const LABEL_ROOM = 58; // px kept outside the ring for stacked driver codes

export function circleScene(w: number, h: number, pad: number, race: {
  status: TrackStatus;
  cars: RingCar[]; // paint order, leader last
  drs: number[][]; // each zone as lap fractions
  sc: { frac: number; alpha: number } | null;
  pair: [string, string] | null; // driver codes: [subject, reference]
}): MapScene {
  const cx = w / 2, cy = h / 2, r = Math.max(48, Math.min(w, h) / 2 - Math.max(pad, LABEL_ROOM));
  const at = (frac: number) => ringPoint(frac, cx, cy, r);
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
        // clockwise from the car behind to the car ahead
        arc: { from: g.ahead ? b!.frac : a!.frac, share: g.share, colour: a!.colour },
      };
    }
  }
  return {
    outline: Array.from({ length: 181 }, (_, i) => at(i / 180)),
    drs: race.drs.map((zone) => zone.map(at)),
    status: race.status,
    cars: race.cars.map(({ frac, ...car }) => { const [x, y] = at(frac); return { ...car, x, y, frac }; }),
    sc: sc ? { x: at(sc.frac)[0], y: at(sc.frac)[1], alpha: sc.alpha } : null,
    ring: { cx, cy, r, compare },
  };
}
