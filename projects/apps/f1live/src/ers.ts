// The 2026 rules: no DRS, but Overtake (extra electric power for a lap after following closely) and ERS deployment.
// The feed has race control's Overtake messages and nothing else about either: no battery, Boost, Overtake use or
// wing position. Who has Overtake and when ERS deploys are worked out here, and shown as estimates. Pure.
import { indexAt, lapFraction, lastAt } from './replay.ts';
import type { CarRow, Lap, Period, RaceControl, Sample } from './replay.ts';
import type { Race, Session } from './race.ts';
import { chunkIndex, driverLap, inPit } from './race.ts';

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

const WITHIN_MS = 1000; // the real gap is set for each event; about a second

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

type Seen = { t: number; close: boolean };
const AIM = 150; // 15 m of track either side gives its direction at the point
const WIDE = 250; // a car passes within 25 m of the racing line; anything further off is another piece of track
const MOVING = 0.05; // 5 m/s in the feed's 1/10 m per ms: a parked car's position wanders
const GAP_MS = 1500; // longer without a position, and the moment of passing would be a guess

/**
 * Every pass of the detection point in one window of positions, and whether the car was within a second of the car
 * before it. Timed between the two positions around it; against the feed's own times at the start line and the sector
 * ends, gaps found this way are about 65 ms out, and 170 ms at most nine times in ten.
 */
function passes(R: Race, i: number, loc: ReadonlyMap<number, readonly Sample[]>): Map<number, Seen[]> {
  const line = R.outline!, cum = R.cum!, total = cum.at(-1)!, point = OT_DETECTION[R.session.circuit_key];
  const spot = point ? { x: point[0], y: point[1] } : line[0]; // an unknown circuit: the start line
  const d = lapFraction(line, cum, spot) * total;
  const near = (to: number) => line[Math.min(line.length - 1, Math.max(0, cum.findIndex((c) => c >= to)))];
  // Step to the next points of the line past the aim, over its ends too.
  const a = near(d - AIM < 0 ? d - AIM + total : d - AIM), b = near((d + AIM) % total);
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1, tx = (b.x - a.x) / len, ty = (b.y - a.y) / len;
  const along = (p: Sample) => (p.x - spot.x) * tx + (p.y - spot.y) * ty, across = (p: Sample) => (p.y - spot.y) * tx - (p.x - spot.x) * ty;
  const all: { d: number; t: number }[] = [];
  for (const [driver, list] of loc) {
    for (let j = 1; j < list.length; j++) {
      const p = list[j - 1], q = list[j], u = along(p), v = along(q), ms = q.t - p.t;
      if (u >= 0 || v < 0 || ms > GAP_MS || v - u < ms * MOVING) continue;
      const k = -u / (v - u), t = p.t + ms * k;
      if (Math.abs(across(p) + (across(q) - across(p)) * k) <= WIDE && !inPit(R, driver, t)) all.push({ d: driver, t });
    }
  }
  all.sort((x, y) => x.t - y.t);
  const out = new Map<number, Seen[]>();
  all.forEach(({ d: driver, t }, n) => {
    if (chunkIndex(R, t) !== i || t < R.t0) return; // the windows overlap: each pass counts in its own
    out.set(driver, [...(out.get(driver) ?? []), { t, close: n > 0 && t - all[n - 1].t < WITHIN_MS }]);
  });
  return out;
}

const seen = new WeakMap<object, { outline: unknown; out: Map<number, Seen[]> }>();
function passesIn(R: Race, i: number) {
  const loc = R.chunks[i];
  if (!(loc instanceof Map) || !R.outline || !R.cum) return null;
  const kept = seen.get(loc);
  if (kept?.outline === R.outline) return kept.out;
  const out = passes(R, i, loc);
  seen.set(loc, { outline: R.outline, out });
  return out;
}

/**
 * Whether a driver probably has Overtake at the playhead: within a second at their last detection, with Overtake on
 * since, until their next one. False while the positions that would tell are still loading.
 */
export function hasOvertake(R: Race, d: number): boolean {
  const on = R.overtake?.find((p) => R.t >= p.start && R.t < p.end);
  if (!on) return false;
  const now = chunkIndex(R, R.t);
  for (const i of [now, now - 1]) { // a lap is far shorter than a window
    const found = passesIn(R, i);
    if (!found) return false;
    const last = lastAt(found.get(d), R.t);
    // A lap and a bit later the next detection is missing from the feed.
    if (last) return last.close && last.t >= on.start && driverLap(R, d) - (lastAt(R.laps.get(d), last.t)?.lap_number ?? 1) <= 1;
  }
  return false;
}

export const during = (list: readonly Period[] | undefined, t: number) => !!list?.some((p) => t >= p.start && t < p.end);
