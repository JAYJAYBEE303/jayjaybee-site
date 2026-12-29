// Fixed marks on the map: corner numbers and where sectors 1 and 2 end. Pure - shared by the real and mock sources.
import { ringPoint } from './circle.ts';
import type { Dir } from './circle.ts';
import { lapFraction, sampleAt } from './replay.ts';
import type { Lap, Pt, Sample } from './replay.ts';

type XY = [number, number];
/** A numbered corner at its place on the track, in the outline's own coordinates. */
export type Corner = Pt & { text: string };
/** `frac`: share of the lap, so the number can travel with the track while the map reshapes. */
export type CornerMark = { text: string; x: number; y: number; frac: number };
/** A line across the track from `a` to `b`, and the centre of its label. */
export type SectorMark = { text: string; flag?: boolean; a: XY; b: XY; x: number; y: number }; // flag: chequered, before the text

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** MultiViewer circuit data -> what the map uses. Anything missing or malformed is left out. */
export function parseCircuit(json: unknown): { rotation: number | null; corners: Corner[] } {
  const j = (json ?? {}) as { rotation?: unknown; corners?: unknown };
  const corners = Array.isArray(j.corners) ? j.corners : [];
  return {
    rotation: num(j.rotation) ? j.rotation : null,
    corners: corners.flatMap((c: { number?: unknown; letter?: unknown; trackPosition?: { x?: unknown; y?: unknown } } | null) => {
      const x = c?.trackPosition?.x, y = c?.trackPosition?.y;
      return num(c?.number) && num(x) && num(y) ? [{ text: `${c.number}${typeof c.letter === 'string' ? c.letter : ''}`, x, y }] : [];
    }),
  };
}

const MIN_LAPS = 5; // fewer than this can't show whether the laps agree
const SPREAD = 0.01; // the middle half of the laps must agree to 1 % of a lap; in practice it's about 0.2 %

/**
 * Where sectors 1 and 2 end, as shares of the lap: the feed has no map of the timing lines, but it has each
 * lap's sector times and where the car was at that moment. The median over the laps loaded so far; null while
 * there are too few, or when they disagree (an outline that isn't one clean lap, as after a lap 1 red flag).
 */
export function sectorEnds(
  laps: ReadonlyMap<number, readonly Lap[]>, chunks: readonly (ReadonlyMap<number, Sample[]> | 'loading' | undefined)[],
  outline: readonly Pt[], cum: readonly number[],
): [number, number] | null {
  const seen: [number[], number[]] = [[], []];
  for (const chunk of chunks) {
    if (!chunk || chunk === 'loading') continue;
    for (const [d, list] of laps) {
      for (const l of list) {
        if (!l.duration_sector_1 || !l.duration_sector_2) continue;
        [l.duration_sector_1, l.duration_sector_1 + l.duration_sector_2].forEach((s, i) => {
          const p = sampleAt(chunk.get(d), l.t + s * 1000);
          if (p) seen[i].push(lapFraction(outline, cum, p));
        });
      }
    }
  }
  const ends = seen.map((f) => {
    if (f.length < MIN_LAPS) return null;
    f.sort((a, b) => a - b);
    const at = (q: number) => f[Math.round((f.length - 1) * q)];
    return at(0.75) - at(0.25) <= SPREAD ? at(0.5) : null;
  });
  return ends[0] !== null && ends[1] !== null && ends[0] < ends[1] ? [ends[0], ends[1]] : null;
}

/** Closed track line with distances, for finding points along it and clearances from it. */
function measure(line: readonly XY[]) {
  const cum = [0];
  for (let i = 0; i < line.length; i++) {
    const a = line[i], b = line[(i + 1) % line.length];
    cum.push(cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const total = cum.at(-1) || 1;
  const at = (d: number): XY => {
    const s = ((d % total) + total) % total;
    const i = Math.max(1, cum.findIndex((c) => c > s)), a = line[i - 1], b = line[i % line.length];
    const k = (s - cum[i - 1]) / (cum[i] - cum[i - 1] || 1);
    return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
  };
  const clear = ([x, y]: XY) => Math.min(...line.map((a, i) => {
    const b = line[(i + 1) % line.length], dx = b[0] - a[0], dy = b[1] - a[1];
    const k = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(a[0] + dx * k - x, a[1] + dy * k - y);
  }));
  return { total, at, clear };
}

/** Point at a share of the lap on a closed line in canvas pixels, and the unit vector across the track there. */
export function spotAt(line: readonly XY[], frac: number): { p: XY; across: XY } {
  const t = measure(line), d = frac * t.total;
  // At the start only the way ahead counts: a measured lap can end a little short of its start or past it.
  const a = t.at(frac ? d - 3 : 0), b = t.at(d + 3);
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return { p: t.at(d), across: [-(b[1] - a[1]) / len, (b[0] - a[0]) / len] };
}

// Where a number may go, as [turn from straight outwards, extra px]: outside the bend at any distance, then inside.
const TRIES = [[0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2], [Math.PI, 2.7, -2.7, 2.2, -2.2, 1.7, -1.7]]
  .flatMap((side) => [0, 4, 8, 13, 19].flatMap((far) => side.map((turn) => [turn, far] as const)));
const CORNER_GAP = 13; // px from the track line to clear its edge and the number's own height

/**
 * Each corner's number on the outside of its bend. Where the track doubles back and there is no room outside,
 * it steps further out, then to the inside: never onto the track or another number while a free spot exists.
 */
export function cornerMarks(line: readonly XY[], corners: readonly { text: string; x: number; y: number }[]): CornerMark[] {
  if (line.length < 3) return [];
  const t = measure(line), pts = line.map(([x, y]) => ({ x, y }));
  const cum = [0];
  for (let i = 1; i < line.length; i++) cum.push(cum[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
  const centre: XY = [line.reduce((s, p) => s + p[0], 0) / line.length, line.reduce((s, p) => s + p[1], 0) / line.length];
  const out: CornerMark[] = [];
  for (const c of corners) {
    const frac = lapFraction(pts, cum, c), d = frac * t.total, p = t.at(d), a = t.at(d - 14), b = t.at(d + 14);
    let ux = p[0] - (a[0] + b[0]) / 2, uy = p[1] - (a[1] + b[1]) / 2; // from the inside of the bend outwards
    if (Math.hypot(ux, uy) < 0.8) { // as good as straight: square to the track, away from the middle of the map
      const { across } = spotAt(line, frac), side = across[0] * (p[0] - centre[0]) + across[1] * (p[1] - centre[1]) < 0 ? -1 : 1;
      ux = across[0] * side; uy = across[1] * side;
    }
    const base = Math.atan2(uy, ux);
    let best: { x: number; y: number; room: number } | null = null;
    for (const [turn, far] of TRIES) {
      const r = CORNER_GAP + far, x = p[0] + Math.cos(base + turn) * r, y = p[1] + Math.sin(base + turn) * r;
      const room = Math.min(t.clear([x, y]) - 1, ...out.map((o) => Math.hypot(o.x - x, o.y - y) - 3));
      if (!best || room > best.room) best = { x, y, room };
      if (room >= 11) break;
    }
    out.push({ text: c.text, x: best!.x, y: best!.y, frac });
  }
  return out;
}

// One line where each sector starts. The first is the start/finish line, which gets a chequered flag as well.
const SECTORS = [{ text: '/ S1', half: 20, flag: true }, { text: 'S2', half: 7 }, { text: 'S3', half: 7 }]; // half: label width / 2, px
const HALF_H = 7;
const REACH = 11; // how far the line runs past the middle of the track
/** Distance from the track to a label's centre in direction (ux, uy), so its nearest edge stays clear at any angle. */
const labelOut = (ux: number, uy: number, half: number) => REACH + 3 + Math.abs(ux) * half + Math.abs(uy) * HALF_H;

type Label = { text: string; half: number; flag?: boolean };
const DETECT: Label = { text: 'OT', half: 7 };

/**
 * A line across the track, labelled below it where there is room (gap tags sit above their cars), otherwise on the
 * roomier side. `others`: what its label must keep clear of.
 */
function crossMark(line: readonly XY[], t: ReturnType<typeof measure>, frac: number, { half, ...label }: Label, others: readonly { x: number; y: number }[]): SectorMark {
  const { p, across: [ux, uy] } = spotAt(line, frac), far = labelOut(ux, uy, half);
  const sides = [1, -1].map((s): XY => [p[0] + ux * far * s, p[1] + uy * far * s]).sort((a, b) => b[1] - a[1]); // lower first
  const room = sides.map(([x, y]) => Math.min(...[-1, 0, 1].flatMap((e) => [t.clear([x + e * half, y]), ...others.map((c) => Math.hypot(c.x - x - e * half, c.y - y))])));
  const [x, y] = room[0] >= 14 || room[0] >= room[1] ? sides[0] : sides[1];
  return { ...label, a: [p[0] - ux * REACH, p[1] - uy * REACH], b: [p[0] + ux * REACH, p[1] + uy * REACH], x, y };
}
/** The same on the circle, labelled inside it (driver names go outside), clear of the quarter marks. */
function ringMark(ring: { cx: number; cy: number; r: number; dir: Dir }, frac: number, { half, ...label }: Label): SectorMark {
  const near = [0.25, 0.5, 0.75].some((q) => Math.abs(frac - q) < 0.05);
  const u = ringPoint(frac, { cx: 0, cy: 0, dir: ring.dir }, 1), [x, y] = ringPoint(frac, ring, ring.r - labelOut(...u, half) - (near ? 18 : 0));
  return { ...label, a: ringPoint(frac, ring, ring.r - REACH), b: ringPoint(frac, ring, ring.r + REACH), x, y };
}

/** Where sectors 1, 2 and 3 start on the circuit. */
export function sectorMarks(line: readonly XY[], ends: readonly [number, number], corners: readonly { x: number; y: number }[] = []): SectorMark[] {
  const t = measure(line);
  return [0, ...ends].map((frac, i) => crossMark(line, t, frac, SECTORS[i], corners));
}
export const ringSectorMarks = (ring: Parameters<typeof ringMark>[0], ends: readonly [number, number]) => [0, ...ends].map((frac, i) => ringMark(ring, frac, SECTORS[i]));

/** Where Overtake is decided. */
export const detectMark = (line: readonly XY[], frac: number, others: readonly { x: number; y: number }[]) => crossMark(line, measure(line), frac, DETECT, others);
export const ringDetectMark = (ring: Parameters<typeof ringMark>[0], frac: number) => ringMark(ring, frac, DETECT);
