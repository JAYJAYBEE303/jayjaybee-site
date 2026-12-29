// Race order tower: what each row prints in the gap column, in both modes. Pure; both sources use it.
// A value the feed doesn't give is a dash. Nothing here is estimated.
import { formatLap } from './replay.ts';

export type TowerMode = 'leader' | 'interval';
/** The gap column for one row, per mode. */
export type Gaps = Record<TowerMode, string>;

const NONE = '–';
const both = (v: string): Gaps => ({ leader: v, interval: v });
const plus = (s: number) => `+${s.toFixed(3)}`;

/** Seconds, or '+1 LAP' text as sent. Zero is only ever true of the leader, so on another row the feed hasn't caught up. */
const gapText = (v: number | string | null | undefined) => (typeof v === 'number' ? (v > 0 ? plus(v) : NONE) : v || NONE);

/** Races: `gap_to_leader` and `interval` are the feed's own fields. */
export function raceGaps(r: {
  first: boolean; pit: boolean; out: boolean; gap_to_leader?: number | string | null; interval?: number | string | null;
}): Gaps {
  if (r.out) return both('OUT');
  if (r.pit) return both('PIT');
  if (r.first) return both('Leader');
  return { leader: gapText(r.gap_to_leader), interval: gapText(r.interval) };
}

/**
 * Practice and qualifying, best first. Only times from the same segment compare: a driver whose time is from
 * an earlier one than the row they'd be measured against shows that segment's `label` ('Q1').
 */
export function bestLapGaps(rows: readonly { time: number | null; seg: number; label?: string }[]): Gaps[] {
  return rows.map((r, i) => {
    if (r.time === null) return both(NONE);
    if (i === 0) return both(formatLap(r.time, 3));
    const time = r.time;
    const to = (o: (typeof rows)[number]) => (o.time !== null && o.seg === r.seg ? plus(time - o.time) : r.label || NONE);
    return { leader: to(rows[0]), interval: to(rows[i - 1]) };
  });
}
