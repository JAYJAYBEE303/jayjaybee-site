// The four fastest-lap traces: titles, y domains and the gridline spacing used when expanded.
import type { Series } from '../race.ts';

export type ChartKey = 'speed' | 'throttle' | 'brake' | 'gear';
type Domain = (ss: Series[]) => [number, number];
export interface FastestChart {
  key: ChartKey; name: string; title: string; label: string; yStep: number;
  domain: Domain;       // small card: fixed, so charts compare at a glance
  closeDomain: Domain;  // expanded: fitted to the data for more vertical detail
}

const values = (ss: Series[]) => ss.flatMap((x) => x.points.map((p) => p.y));
const fixed = (lo: number, hi: number): Domain => () => [lo, hi];

export function fastestCharts(mph: boolean): FastestChart[] {
  const unit = mph ? 'mph' : 'km/h';
  const [lo, hi, step] = mph ? [40, 220, 20] : [60, 360, 25];
  /** [lo, hi] widened to fit the data. */
  const wide: Domain = (ss) => [Math.min(lo, ...values(ss)), Math.max(hi, ...values(ss))];
  const tight: Domain = (ss) => {
    const ys = values(ss);
    return ys.length ? [Math.floor(Math.min(...ys) / step) * step, Math.ceil(Math.max(...ys) / step) * step] : [lo, hi];
  };
  return [
    { key: 'speed', name: 'speed', title: `Speed · ${unit}`, label: "Speed over each driver's fastest lap", yStep: step, domain: wide, closeDomain: tight },
    { key: 'throttle', name: 'throttle', title: 'Throttle · %', label: "Throttle over each driver's fastest lap", yStep: 10, domain: fixed(0, 100), closeDomain: fixed(0, 100) },
    { key: 'brake', name: 'brake', title: 'Brake', label: "Brake over each driver's fastest lap", yStep: 25, domain: fixed(0, 100), closeDomain: fixed(0, 100) },
    { key: 'gear', name: 'gear', title: 'Gear', label: "Gear over each driver's fastest lap", yStep: 1, domain: fixed(1, 8), closeDomain: fixed(1, 8) },
  ];
}
