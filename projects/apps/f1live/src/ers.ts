// The 2026 rules: no DRS, but Overtake (extra electric power for a lap after following closely) and ERS deployment.
// The feed has race control's Overtake messages and nothing else about either: no battery, Boost, Overtake use or
// wing position. Who has Overtake and when ERS deploys are worked out here, and shown as estimates. Pure.
import { indexAt, lapFraction } from './replay.ts';
import type { CarRow, Lap, Period, RaceControl, Sample } from './replay.ts';
import type { Race, Session } from './race.ts';
import { chunkIndex } from './race.ts';

export type Ers = 'on' | 'off' | 'unclear';
export const hasErs = (s: Pick<Session, 'year'>) => s.year >= 2026;

// ---- ERS from acceleration ----
// Flat out, a car's speed and acceleration give its power per kg, drag included. Over eight 2026 races that falls in
// two groups, engine only (about 300-400 W/kg) and engine plus battery (above 550), with little in between.
const HALF_MS = 600; // speed is whole km/h about four times a second, so the slope needs a second or so
const DRAG = 0.0008; // 1/m, drag per kg over speed squared
const OFF_W = 430, ON_W = 520; // W/kg
const MIN_KMH = 180; // slower, grip limits the car, not power
const FAST_KMH = 290; // faster, drag varies too much with the wings and a tow for power to be read

/** Whether the battery is driving the car at `t`, as far as its speed tells. */
export function ersAt(rows: readonly CarRow[], t: number): Ers {
  const now = rows[indexAt(rows, t)];
  if (!now || t - now.t > 1000) return 'unclear';
  if ((now.brake ?? 0) > 0) return 'off';
  let n = 0, st = 0, sv = 0, stt = 0, stv = 0;
  for (let i = indexAt(rows, t - HALF_MS) + 1; i < rows.length && rows[i].t <= t + HALF_MS; i++) {
    const r = rows[i];
    if (r.speed == null || (r.throttle ?? 0) < 98 || (r.brake ?? 0) > 0) return 'unclear';
    const x = (r.t - t) / 1000, v = r.speed / 3.6;
    n++; st += x; sv += v; stt += x * x; stv += x * v;
  }
  const spread = n * stt - st * st;
  if (n < 4 || spread <= 0) return 'unclear';
  const a = (n * stv - st * sv) / spread, v = sv / n, kmh = v * 3.6;
  if (kmh < MIN_KMH) return 'unclear';
  if (kmh >= FAST_KMH) return a >= 1.5 ? 'on' : a <= -0.3 ? 'off' : 'unclear';
  const power = a * v + DRAG * v ** 3;
  return power >= ON_W ? 'on' : power <= OFF_W ? 'off' : 'unclear';
}

/**
 * The lap to read ERS zones from. Races: an ordinary one, nearest to half distance, clear of the first laps, the pits
 * and every safety car or red flag. Other sessions: the fastest. Always inside one window of car positions.
 */
export function typicalLap(R: Race): (Lap & { lap_duration: number }) | undefined {
  const end = (l: Lap) => l.t + l.lap_duration! * 1000, middle = (R.t0 + R.t1) / 2;
  const stops = [...R.periods.sc, ...R.periods.vsc, ...R.periods.red];
  let best: Lap | undefined, score = Infinity;
  for (const list of R.laps.values()) {
    const times = list.flatMap((l) => (l.lap_duration ? [l.lap_duration] : [])).sort((a, b) => a - b);
    const usual = times[times.length >> 1];
    for (const l of list) {
      if (!l.lap_duration || l.is_pit_out_lap || chunkIndex(R, l.t) !== chunkIndex(R, end(l))) continue;
      if (R.isRace && (l.lap_number <= 3 || l.lap_duration > usual * 1.02 || stops.some((p) => p.start < end(l) && p.end > l.t))) continue;
      const s = R.isRace ? Math.abs((l.t + end(l)) / 2 - middle) : l.lap_duration;
      if (s < score) { score = s; best = l; }
    }
  }
  return best as (Lap & { lap_duration: number }) | undefined;
}

const BINS = 100;
/** Stretches of the lap where most cars deploy (`on`), and where most are flat out without it (`off`), between two times. */
export function ersRuns(
  loc: ReadonlyMap<number, readonly Sample[]>, car: ReadonlyMap<number, readonly CarRow[]>,
  outline: readonly Sample[], cum: readonly number[], from: number, to: number,
): { on: Sample[][]; off: Sample[][] } {
  const bins = Array.from({ length: BINS }, () => ({ n: 0, on: 0, off: 0 }));
  for (const [d, spots] of loc) {
    const rows = car.get(d);
    if (!rows) continue;
    for (const p of spots) {
      if (p.t < from || p.t > to) continue;
      const now = rows[indexAt(rows, p.t)];
      if (!now || (now.speed ?? 0) < 50) continue; // parked or in the pits
      const b = bins[Math.min(BINS - 1, Math.floor(lapFraction(outline, cum, p) * BINS))], s = ersAt(rows, p.t);
      b.n++;
      if (s === 'on') b.on++;
      else if (s === 'off' && !now.brake) b.off++; // braking zones are nobody's surprise
    }
  }
  const last = outline.at(-1)!, total = cum.at(-1)! + Math.hypot(outline[0].x - last.x, outline[0].y - last.y);
  const runs = (key: 'on' | 'off') => {
    const hit = bins.map((b) => b.n > 0 && b[key] / b.n >= 0.6);
    // A single stretch missing between two hits is noise, unless the other state holds it.
    const other = key === 'on' ? 'off' : 'on', at = (i: number) => hit[(i + BINS) % BINS];
    const filled = hit.map((h, i) => h || (at(i - 1) && at(i + 1) && !(bins[i].n && bins[i][other] / bins[i].n >= 0.6)));
    const first = filled.indexOf(false), out: Sample[][] = [];
    if (first < 0) return [[...outline]];
    let run: number[] = [];
    for (let k = 1; k <= BINS; k++) { // starts at a miss, so no run is cut in two by the start line
      const i = (first + k) % BINS;
      if (filled[i]) { run.push(i); continue; }
      if (run.length > 1) out.push(run.flatMap((b) => outline.filter((_, j) => Math.floor((cum[j] / total) * BINS) === b)));
      run = [];
    }
    return out.filter((r) => r.length > 1);
  };
  return { on: runs('on'), off: runs('off') };
}

// ---- Overtake ----
/** The FIA's Overtake detection points in the feed's coordinates, by OpenF1 circuit_key. Read off its 2026 circuit maps (README). */
export const OT_DETECTION: Record<number, readonly [x: number, y: number]> = {
  10: [3285, -3764], 49: [3051, -964], 46: [-1222, 398], 151: [-2406, 513], 23: [2583, 5441], 15: [554, 4123],
  19: [4234, 311], 2: [-1856, -1031], 7: [497, -478], 4: [881, -436], 55: [1596, -806], 39: [837, -5123],
  153: [7184, -683], 144: [-13156, -10276], 12: [4775, -949], 61: [-2451, -2020], 9: [-2424, 401], 65: [-1634, -141],
  14: [-55, 1645], 152: [-6409, -1703], 150: [768, -4339], 70: [-1111, 1672], 22: [-6651, -8864],
};
/** Where it's decided who may use Overtake, as a share of the lap; null when Overtake doesn't apply or the place isn't known. */
export function detectionAt(R: Race): number | null {
  const p = R.overtake && OT_DETECTION[R.session.circuit_key];
  return p && R.outline && R.cum ? lapFraction(R.outline, R.cum, { x: p[0], y: p[1] }) : null;
}

const WITHIN_MS = 1000; // the real gap is set for each event; about a second, measured a little before the line

/**
 * When Overtake is enabled. Safety cars and red flags end it whether or not race control says so, and it then needs a
 * new message; after a virtual safety car it carries on, as race control mostly doesn't announce that.
 */
export function overtakePeriods(rc: readonly RaceControl[], stops: Record<'sc' | 'vsc' | 'red', readonly Period[]>, end: number): Period[] {
  const turns = [
    ...rc.flatMap((r) => { const m = /^OVERTAKE (ENABLED|DISABLED)/i.exec(r.message ?? ''); return m ? [{ t: r.t, on: m[1].toUpperCase() === 'ENABLED' }] : []; }),
    ...[...stops.sc, ...stops.red].map((p) => ({ t: p.start, on: false })),
  ].sort((a, b) => a.t - b.t);
  const out: Period[] = [];
  let since: number | null = null;
  for (const { t, on } of [...turns, { t: end, on: false }]) {
    if (on) since ??= t;
    else if (since !== null) { if (t > since) out.push({ start: since, end: t }); since = null; }
  }
  return stops.vsc.reduce<Period[]>((list, v) => list.flatMap((p) => [
    { start: p.start, end: Math.min(p.end, v.start) }, { start: Math.max(p.start, v.end), end: p.end },
  ].filter((q) => q.end > q.start)), out);
}

/** Per driver, when they probably have Overtake: from the line, if within a second of the car crossing before them, for that lap. */
export function overtakeLaps(laps: ReadonlyMap<number, readonly Lap[]>, enabled: readonly Period[]): Map<number, Period[]> {
  const out = new Map<number, Period[]>();
  const line = [...laps.values()].flat().filter((l) => l.lap_number > 1 && Number.isFinite(l.t)).sort((a, b) => a.t - b.t);
  line.forEach((l, i) => {
    const ahead = line[i - 1], on = enabled.find((p) => l.t >= p.start && l.t < p.end);
    if (!on || !ahead || l.t - ahead.t >= WITHIN_MS || ahead.is_pit_out_lap || l.is_pit_out_lap) return;
    const next = laps.get(l.driver_number)!.find((n) => n.lap_number === l.lap_number + 1)?.t;
    const end = Math.min(on.end, next ?? (l.lap_duration ? l.t + l.lap_duration * 1000 : on.end));
    out.set(l.driver_number, [...(out.get(l.driver_number) ?? []), { start: l.t, end }]);
  });
  return out;
}

export const during = (list: readonly Period[] | undefined, t: number) => !!list?.some((p) => t >= p.start && t < p.end);
