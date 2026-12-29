// Race model and the derived readouts the UI shows - ported from app.js, no DOM, no network.
// Every reader looks at the playhead R.t, so panels only show what has happened so far.
import {
  toMs, byDriver, lastAt, indexAt, formatGap, formatClock, timed, trackStatusTimeline, periods,
  tyreAge, bestLap, formatLap, liveStandings,
} from './replay.ts';
import { bestLapGaps, raceGaps } from './tower.ts';
import { hasErs, overtakePeriods } from './ers.ts';
import type { Gaps } from './tower.ts';
import type { Corner } from './trackMarks.ts';
import type { Lap, Stint, RaceControl, Sample, Pt, Period, Status, CarRow, TracePoint } from './replay.ts';

export const CHUNK = 5 * 60e3; // location data is fetched in 5-minute windows
export const PAD = 2e3; // windows overlap so interpolation never gaps at a boundary
export const SPEEDS = [0.1, 0.2, 0.5, 1, 2, 4, 8, 16, 32, 64, 128, 256];
export const RACE_PTS = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];
export const SPRINT_PTS = [8, 7, 6, 5, 4, 3, 2, 1];

export type Session = {
  session_key: number;
  session_name: string;
  session_type: string;
  date_start: string;
  date_end: string;
  meeting_key: number;
  circuit_key: number;
  year: number;
  location: string;
  circuit_short_name?: string | null;
};
/** 'Italian Grand Prix' -> 'Italian GP' (the design's short meeting name). */
export const shortMeeting = (name: string) => name.replace('Grand Prix', 'GP');
/** Session select label, e.g. 'Italian GP · Race'; the location stands in when the meeting name is unknown. */
export const sessionLabel = (meetingName: string | undefined, s: Session) =>
  `${meetingName ? shortMeeting(meetingName) : s.location} · ${s.session_name}`;
export type Driver = { code: string; first: string; last: string; team: string; colour: string };
export type Weather = {
  t: number; air_temperature?: number; track_temperature?: number; humidity?: number; wind_speed?: number; rainfall?: number;
};
type Interval = { t: number; gap_to_leader?: number | string | null; interval?: number | string | null };
type Pit = { t: number; driver_number: number; pit_duration?: number | null };
export type Standings = {
  drivers: { driver_number: number; points_start?: number | null }[];
  teams: { team_name?: string | null; points_start?: number | null }[];
};
export type Kind = 'drivers' | 'teams';

// State of the loaded race. Mutable on purpose: the frame loop advances t 60 times a second
// and background loaders fill chunks/car/traces; React reads it on a 4 Hz tick.
export type Race = {
  session: Session;
  t0: number;
  t1: number;
  t: number;
  playing: boolean;
  speed: number;
  drivers: Map<number, Driver>;
  laps: Map<number, Lap[]>;
  totalLaps: number;
  isRace: boolean;
  quali: boolean;
  bounds: number[];
  chequer: number;
  lastEnd: Map<number, number>;
  pos: Map<number, { t: number; position?: number }[]>;
  ints: Map<number, Interval[]>;
  stints: Map<number, Stint[]>;
  pits: Map<number, Pit[]>;
  weather: Weather[];
  rc: RaceControl[];
  status: { t: number; status: Status }[];
  periods: Record<'sc' | 'vsc' | 'red', Period[]>;
  chunks: (Map<number, Sample[]> | 'loading' | undefined)[];
  outline: Sample[] | null;
  cum: number[] | null;
  rot?: number;
  corners?: Corner[]; // undefined while loading; [] when there is no data for the circuit
  sectorEnds?: [number, number] | null; // shares of the lap where sectors 1 and 2 end
  view?: { w: number; h: number; pad: number; outline: Sample[]; rot?: number; turn: boolean; map: (p: Pt) => [number, number] };
  drs: Sample[][] | null; // DRS zones; from 2026, where most cars deploy ERS (an estimate, see ers.ts)
  ersOff: Sample[][]; // from 2026: where most cars are flat out without it
  overtake: Period[] | null; // from 2026, races only: when Overtake is enabled (who probably has it: ers.ts)
  selected: Set<number>;
  car: Map<string, CarRow[] | 'loading'>; // `${driver}:${window}` -> car_data rows
  traces: Map<string, TracePoint[] | 'loading'>; // `${driver}:${lap}` -> lapTrace points
  standings?: Standings;
};

// Raw OpenF1 rows for one session, as fetched by loadRace.
export type RaceData = {
  drivers: {
    driver_number: number; name_acronym?: string | null; first_name?: string | null; last_name?: string | null;
    team_name: string; team_colour?: string | null;
  }[];
  laps: Omit<Lap, 't'>[];
  position: { driver_number: number; date: string; position?: number }[];
  stints: Stint[];
  intervals: { driver_number: number; date: string; gap_to_leader?: number | string | null; interval?: number | string | null }[];
  raceControl: Omit<RaceControl, 't'>[];
  weather: (Omit<Weather, 't'> & { date: string })[];
  pit: { driver_number: number; date: string; pit_duration?: number | null }[];
};

// One raw OpenF1 row of a RaceData table, e.g. Row<'laps'>.
export type Row<K extends keyof RaceData> = RaceData[K][number];

export function buildRace(session: Session, data: RaceData, dimColour: string, speed: number): Race {
  const { drivers, laps, position, stints, intervals, raceControl, weather, pit } = data;
  const isRace = session.session_type === 'Race'; // includes sprints
  const lapsBy = byDriver(laps, 'date_start') as Map<number, Lap[]>;
  const lap1 = laps.filter((l) => l.lap_number === 1 && l.date_start).map((l) => toMs(l.date_start));
  const lapEnd = (l: Omit<Lap, 't'>) => toMs(l.date_start) + (l.lap_duration ?? 0) * 1000;
  const dated = laps.filter((l) => l.date_start);
  // Races run from lights-out to the last finisher; other sessions use their whole window.
  const t0 = isRace && lap1.length ? Math.min(...lap1) : toMs(session.date_start);
  const t1 = isRace && dated.length ? Math.max(...dated.map(lapEnd)) : Math.max(toMs(session.date_end), ...dated.map(lapEnd));
  const totalLaps = Math.max(0, ...laps.map((l) => l.lap_number));

  // Leader's start of each lap = earliest start of that lap number by anyone.
  const leaderStarts = new Map<number, number>();
  for (const l of dated) leaderStarts.set(l.lap_number, Math.min(leaderStarts.get(l.lap_number) ?? Infinity, toMs(l.date_start)));
  const finals = dated.filter((l) => l.lap_number === totalLaps).map(lapEnd);
  const lastEnd = new Map<number, number>();
  for (const l of dated) lastEnd.set(l.driver_number, Math.max(lastEnd.get(l.driver_number) ?? 0, lapEnd(l)));
  // A lap that is never finished has no end; the last interval row says how long the car kept going.
  const ints = byDriver(intervals) as Map<number, Interval[]>;
  for (const [d, end] of lastEnd) lastEnd.set(d, Math.max(end, ints.get(d)?.at(-1)?.t ?? 0));
  const rc = timed(raceControl as RaceControl[]);
  if (!isRace) markDeleted(lapsBy, rc);
  const status = trackStatusTimeline(rc, [...leaderStarts.values()].sort((a, b) => a - b));
  const stops = { sc: periods(status, 'sc', t1), vsc: periods(status, 'vsc', t1), red: periods(status, 'red', t1) };
  const enabled = hasErs(session) && isRace ? overtakePeriods(rc, stops, t1) : null;

  return {
    session, t0, t1, t: t0, playing: false, speed,
    drivers: new Map(drivers.map((d): [number, Driver] => {
      const code = d.name_acronym ?? String(d.driver_number);
      return [d.driver_number, {
        code,
        first: d.first_name || '',
        last: d.last_name || code,
        team: d.team_name,
        colour: /^[0-9a-f]{6}$/i.test(d.team_colour ?? '') ? `#${d.team_colour}` : dimColour,
      }];
    })),
    laps: lapsBy,
    totalLaps,
    isRace,
    quali: session.session_type === 'Qualifying',
    // Qualifying segment boundaries: the green light after every chequered flag but the last one.
    // (Not the flag itself, or the slow laps back to the pits would count as times in the next segment.)
    bounds: isRace ? [] : rc.filter((r) => r.flag === 'CHEQUERED').slice(0, -1)
      .map((c) => rc.find((r) => r.t > c.t && r.flag === 'GREEN')?.t ?? c.t),
    chequer: isRace ? (finals.length ? Math.min(...finals) : t1) : -Infinity, // -Infinity: no OUT outside races
    lastEnd,
    pos: byDriver(position),
    ints,
    stints: Map.groupBy(stints, (s) => s.driver_number),
    pits: Map.groupBy(timed(pit), (p) => p.driver_number),
    weather: timed(weather),
    rc,
    status,
    periods: stops,
    chunks: Array.from({ length: Math.max(1, Math.ceil((t1 - t0) / CHUNK)) }),
    outline: null,
    cum: null,
    drs: null,
    ersOff: [],
    overtake: enabled,
    selected: new Set(),
    car: new Map(),
    traces: new Map(),
  };
}

/** Race control deletes a time ('CAR 1 (VER) TIME 1:20.123 DELETED - …') and sometimes reinstates it. */
function markDeleted(laps: Map<number, Lap[]>, rc: RaceControl[]) {
  for (const r of rc) {
    const m = /^CAR (\d+) .*?TIME (\d+):(\d+\.\d+) (DELETED|WILL BE REINSTATED)/.exec(r.message ?? '');
    if (!m) continue;
    const time = Number(m[2]) * 60 + Number(m[3]);
    const hit = laps.get(Number(m[1]))?.find((l) => Math.abs((l.lap_duration ?? 0) - time) < 5e-4);
    if (!hit) continue;
    if (m[4] === 'DELETED') hit.deleted = { start: r.t, end: Infinity };
    else if (hit.deleted) hit.deleted.end = r.t;
  }
}

// Date filter for fetch window i (padded so interpolation never gaps at a boundary).
export const windowQuery = (R: Race, i: number) => `date>${new Date(R.t0 + i * CHUNK - PAD).toISOString()}`
  + `&date<${new Date(R.t0 + (i + 1) * CHUNK + PAD).toISOString()}`;

export const chunkIndex = (R: Race, t: number) => Math.min(R.chunks.length - 1, Math.max(0, Math.floor((t - R.t0) / CHUNK)));

/**
 * The position window to load next, -1 when all are: the playhead's first, then the one before it where Overtake may have
 * been detected there, then the one the ERS zones are read from, then onwards and what is left.
 */
export function nextChunk(R: Race, zonesAt?: number): number {
  const now = chunkIndex(R, R.t), first = [now, ...(R.overtake ? [now - 1] : []), ...(zonesAt === undefined ? [] : [chunkIndex(R, zonesAt)])];
  const i = first.find((j) => j >= 0 && !R.chunks[j]) ?? R.chunks.findIndex((c, j) => !c && j >= now);
  return i < 0 ? R.chunks.findIndex((c) => !c) : i;
}

export const chunkReady = (R: Race) => R.chunks[chunkIndex(R, R.t)] instanceof Map;

// Running order at the playhead. Races: the position feed. Other sessions: best lap, latest segment first, and
// whoever set a tied time first; drivers without a time follow in the position feed's order.
export function order(R: Race) {
  const ranked = [...R.drivers.keys()].sort((a, b) =>
    (lastAt(R.pos.get(a), R.t)?.position ?? 99) - (lastAt(R.pos.get(b), R.t)?.position ?? 99));
  if (R.isRace) return ranked;
  const bests = sessionBests(R).out;
  const setAt = (l: Lap & { lap_duration: number }) => l.t + l.lap_duration * 1000;
  return ranked.sort((a, b) => {
    const x = bests.get(a), y = bests.get(b);
    if (!x || !y) return Number(!x) - Number(!y);
    return y.seg - x.seg || x.lap.lap_duration - y.lap.lap_duration || setAt(x.lap) - setAt(y.lap);
  });
}

export const stintOf = (R: Race, d: number, lap: number) =>
  R.stints.get(d)?.find((s) => s.lap_start <= lap && lap <= (s.lap_end ?? Infinity));
export const driverLap = (R: Race, d: number) => lastAt(R.laps.get(d), R.t)?.lap_number ?? 1;

export const flagOf = (r: RaceControl) => (r.category === 'SafetyCar' ? 'sc' : (r.flag ?? '').toLowerCase().replace(/\s+/g, '-'));

export const segment = (R: Race) => R.bounds.filter((b) => b < R.t).length; // 0-based
export const segLabel = (R: Race, k: number) => `${R.session.session_name.startsWith('Sprint') ? 'SQ' : 'Q'}${k + 1}`;

// Non-race sessions: each driver's best lap in the latest segment they ran in.
function sessionBests(R: Race) {
  const seg = segment(R), edges = [-Infinity, ...R.bounds, Infinity];
  const out = new Map<number, { lap: Lap & { lap_duration: number }; seg: number }>();
  for (const d of R.drivers.keys()) {
    for (let k = seg; k >= 0; k--) {
      const lap = bestLap(R.laps.get(d), R.t, edges[k], edges[k + 1]);
      if (lap) { out.set(d, { lap, seg: k }); break; }
    }
  }
  const fastest = Math.min(...[...out.values()].filter((b) => b.seg === seg).map((b) => b.lap.lap_duration));
  return { out, seg, fastest };
}

/** Driver d is in the pits, at the playhead unless `t` says otherwise. A stop is stamped when the car leaves; one with no length on record isn't guessed. */
export const inPit = (R: Race, d: number, t = R.t) =>
  !!R.pits.get(d)?.some((p) => p.pit_duration != null && t >= p.t - p.pit_duration * 1000 && t <= p.t);

export type BoardRow = {
  d: number; code: string; colour: string; out: boolean; pit: boolean; selected: boolean;
  gap: string; int: string; compound: string; age: number | '';
};

// Leaderboard rows. Races: gap to leader + interval; other sessions: best lap + delta
// (or the segment label, e.g. Q1, when the time comes from an earlier segment).
export function boardRows(R: Race): BoardRow[] {
  const ranked = order(R);
  const bests = R.isRace ? null : sessionBests(R);
  return ranked.map((d, i) => {
    const car = R.drivers.get(d)!;
    const lap = driverLap(R, d);
    const stint = stintOf(R, d, lap);
    const compound = stint?.compound ?? '';
    const end = R.lastEnd.get(d) ?? Infinity;
    const out = end < R.chequer - 30e3 && R.t > end + 30e3;
    const pit = inPit(R, d);
    let gap: string, int: string;
    if (bests) {
      const b = bests.out.get(d);
      if (!b) { gap = ''; int = pit ? 'PIT' : ''; } else {
        const dur = b.lap.lap_duration;
        const delta = b.seg < bests.seg ? (R.quali ? segLabel(R, b.seg) : '')
          : dur === bests.fastest ? '' : `+${(dur - bests.fastest).toFixed(3)}`;
        gap = formatLap(dur, 3);
        int = pit ? 'PIT' : delta;
      }
    } else {
      const iv = lastAt(R.ints.get(d), R.t);
      gap = out ? 'OUT' : i ? formatGap(iv?.gap_to_leader) : 'Leader';
      int = pit ? 'PIT' : i && !out ? formatGap(iv?.interval) : '';
    }
    return {
      d, code: car.code, colour: car.colour, out, pit, selected: R.selected.has(d), gap, int,
      compound, age: stint ? tyreAge(stint, lap) : '',
    };
  });
}

/** The race order tower's gap column, in the order of `rows` (from boardRows). */
export function towerGaps(R: Race, rows: readonly BoardRow[]): Gaps[] {
  if (R.isRace) {
    return rows.map((r, i) => {
      // The feed goes quiet over a stop, often until well after the exit: a gap from before it no longer holds.
      const iv = lastAt(R.ints.get(r.d), R.t), stop = lastAt(R.pits.get(r.d), R.t);
      return raceGaps({ ...(iv && stop && iv.t < stop.t ? {} : iv), first: i === 0, pit: r.pit, out: r.out });
    });
  }
  const bests = sessionBests(R).out;
  return bestLapGaps(rows.map((r) => {
    const b = bests.get(r.d);
    return { time: b?.lap.lap_duration ?? null, seg: b?.seg ?? 0, label: b && R.quali ? segLabel(R, b.seg) : '' };
  }));
}

export type GapTag = { pos: number; gap: string };

/**
 * What each car's tag on the map says: place in the race and the time to the car ahead *in the race*, from the
 * feed's own interval (outside races: to the next best lap), never from where the cars are on the track.
 */
export function gapTags(R: Race): Map<number, GapTag> {
  const rows = boardRows(R), gaps = towerGaps(R, rows);
  // Races read to a tenth, like the driver tiles; best laps can be thousandths apart.
  const short = (s: string) => (R.isRace ? s.replace(/^\+(\d+\.\d+)$/, (_, n) => `+${Number(n).toFixed(1)}`) : s);
  return new Map(rows.map((r, i) => [r.d, { pos: i + 1, gap: short(gaps[i].interval) }]));
}

// Race-control feed at the playhead, newest first, last 50 messages.
export function rcItems(R: Race) {
  const idx = indexAt(R.rc, R.t);
  return R.rc.slice(Math.max(0, idx - 49), idx + 1).reverse().map((r) => ({
    key: `${r.t}:${r.message}`,
    flag: flagOf(r),
    time: r.t < R.t0 ? 'Pre-start' : formatClock(r.t - R.t0),
    message: r.message ?? '',
  }));
}

// Championship before this session plus points for the running order at the playhead.
// `label` overrides a row's text: it gets the row key (driver number / team name) and the default label.
export function standingsRows(R: Race, kind: Kind, label: (key: number | string | null | undefined, dflt: string) => string = (_, l) => l) {
  const { drivers, teams } = R.standings ?? { drivers: [], teams: [] };
  const pts = R.session.session_name === 'Sprint' ? SPRINT_PTS : RACE_PTS;
  const byDrv = new Map(order(R).map((d, i) => [d, pts[i] ?? 0]));
  if (kind === 'drivers') {
    const rows = drivers.map((r) => ({
      key: r.driver_number, label: label(r.driver_number, R.drivers.get(r.driver_number)?.code ?? `#${r.driver_number}`),
      start: r.points_start ?? 0,
    }));
    return liveStandings(rows, byDrv);
  }
  const gained = new Map<string | null | undefined, number>();
  for (const [d, p] of byDrv) { const t = R.drivers.get(d)?.team; gained.set(t, (gained.get(t) ?? 0) + p); }
  const rows = teams.map((r) => ({ key: r.team_name, label: label(r.team_name, r.team_name ?? '–'), start: r.points_start ?? 0 }));
  return liveStandings(rows, gained);
}

export function standingsNote(R: Race, kind: Kind) {
  const list = R.standings?.[kind] ?? [];
  if (!R.isRace) return 'Standings are shown for races and sprints - pick one of those.';
  if (!list.length) return 'No standings published for this session.';
  return 'Live: standings before this session plus points for the current running order.';
}

export type Series = { label: string; colour: string; dashed: boolean; dim: boolean; points: Pt[] };

// Series for drivers; a teammate (same team colour as an earlier series) gets a dashed line.
export function seriesFor(R: Race, ids: number[], pointsOf: (d: number) => Pt[]): Series[] {
  const seen = new Set<string>();
  return ids.map((d) => {
    const car = R.drivers.get(d)!;
    const dashed = seen.has(car.colour);
    seen.add(car.colour);
    return { label: car.code, colour: car.colour, dashed, dim: R.selected.size > 0 && !R.selected.has(d), points: pointsOf(d) };
  });
}

// Lap-time y range: clip pit and SC laps so racing laps aren't flattened.
export function lapsYDomain(series: { points: Pt[] }[]): [number, number] | undefined {
  const ys = series.flatMap((s) => s.points.map((p) => p.y)).sort((a, b) => a - b);
  return ys.length ? [ys[0], Math.min(ys.at(-1)!, ys[Math.floor(ys.length / 2)] * 1.12)] : undefined;
}

/** Every tenth lap of a race, at the moment the leader starts it (nobody starts a lap sooner), in % of the timeline. */
export function lapMarks(R: Race): { lap: number; left: number }[] {
  const starts = new Map<number, number>();
  if (R.isRace && R.t1 > R.t0) {
    for (const list of R.laps.values()) for (const l of list) {
      if (l.lap_number % 10 === 0) starts.set(l.lap_number, Math.min(starts.get(l.lap_number) ?? Infinity, l.t));
    }
  }
  return [...starts].sort((a, b) => a[0] - b[0]).map(([lap, t]) => ({ lap, left: ((t - R.t0) / (R.t1 - R.t0)) * 100 }));
}
