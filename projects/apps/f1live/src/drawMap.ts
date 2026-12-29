// Track map: circuit outline (coloured by track status), DRS zones, simulated safety car, cars.
import { lapFraction, lastAt, pointAhead, rotator, sampleAt } from './replay.ts';
import { circleScene, comparePair, lapDirection } from './circle.ts';
import type { Dir, RingCar } from './circle.ts';
import { morphScene } from './morph.ts';
import type { Pt } from './replay.ts';
import { aeroZones } from './aero.ts';
import { detectionAt } from './ers.ts';
import { cornerMarks, detectMark, ringDetectMark, ringSectorMarks, sectorMarks } from './trackMarks.ts';
import { chunkIndex, gapTags, inPit, order } from './race.ts';
import type { Race } from './race.ts';
import { cssVar, paintMap } from './paint.ts';
import type { MapCar, MapScene } from './paint.ts';

const SC_LEAD = 0.1; // simulated safety car runs ~10 % of a lap ahead of the leader
const FADE = 3e3; // safety car fade in/out

let css: CSSStyleDeclaration | undefined;
// Token value from tokens.css (live: the declaration object tracks the stylesheet).
export const color = (name: string) => (css ??= getComputedStyle(document.documentElement)).getPropertyValue(name).trim();

// World -> canvas mapping that fits the (rotated) outline; recomputed when size, pad, outline or rotation change.
// `turn` allows a further quarter turn, taken only where it makes the circuit bigger.
function viewOf(R: Race, w: number, h: number, pad: number, turn = false) {
  const v = R.view;
  if (v && v.w === w && v.h === h && v.pad === pad && v.outline === R.outline && v.rot === R.rot && v.turn === turn) return v.map;
  const fit = (deg: number) => {
    const rotate = rotator(deg);
    const pts = R.outline!.map(rotate);
    const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
    const scale = Math.min((w - pad * 2) / (maxX - minX || 1), (h - pad * 2) / (maxY - minY || 1));
    const ox = (w - (maxX - minX) * scale) / 2, oy = (h - (maxY - minY) * scale) / 2;
    // World y points up, screen y points down.
    const map = (p: Pt): [number, number] => {
      const q = rotate(p);
      return [ox + (q.x - minX) * scale, oy + (maxY - q.y) * scale];
    };
    return { scale, map };
  };
  const upright = fit(R.rot ?? 0), side = turn ? fit((R.rot ?? 0) + 90) : upright;
  const { map } = side.scale > upright.scale ? side : upright;
  R.view = { w, h, pad, outline: R.outline!, rot: R.rot, turn, map };
  return map;
}

function carAt(R: Race, d: number) {
  const chunk = R.chunks[chunkIndex(R, R.t)];
  return chunk instanceof Map ? sampleAt(chunk.get(d), R.t) : null;
}

// Read once per outline: resizing or rotating the map never changes which way round it runs.
const directions = new WeakMap<object, Dir>();
function directionOf(R: Race, w: number, h: number, pad: number) {
  const known = directions.get(R.outline!);
  if (known) return known;
  const dir = lapDirection(R.outline!.map(viewOf(R, w, h, pad)));
  directions.set(R.outline!, dir);
  return dir;
}

// Corner numbers, sector lines and the detection line only move with the map itself, not with the cars.
const marks = new WeakMap<object, { corners?: unknown; ends?: unknown; out: Pick<MapScene, 'corners' | 'sectors' | 'detect'> }>();
function marksOf(R: Race, view: (p: Pt) => [number, number]) {
  const known = marks.get(view);
  if (known && known.corners === R.corners && known.ends === R.sectorEnds) return known.out;
  const line = R.outline!.map(view), at = (c: Pt & { text: string }) => { const [x, y] = view(c); return { text: c.text, x, y }; };
  const corners = R.corners && cornerMarks(line, R.corners.map(at));
  const sectors = R.sectorEnds && sectorMarks(line, R.sectorEnds, corners), ot = detectionAt(R);
  const out = { ...(corners && { corners }), ...(sectors && { sectors }), ...(ot !== null && { detect: detectMark(line, ot, [...(corners ?? []), ...(sectors ?? [])]) }) };
  marks.set(view, { corners: R.corners, ends: R.sectorEnds, out });
  return out;
}

/** The same moment as realScene, with every position expressed as a share of the lap. */
export function realRing(R: Race, w: number, h: number, pad: number): MapScene | null {
  const outline = R.outline;
  if (!outline) return null;
  const frac = (p: Pt) => lapFraction(outline, R.cum!, p);
  const ranked = order(R);
  const sc = R.periods.sc.find((p) => R.t >= p.start && R.t <= p.end);
  const leader = sc && carAt(R, ranked[0]);
  const pair = comparePair([...R.selected], ranked);
  const cars: RingCar[] = [], tags = gapTags(R);
  for (const d of [...ranked].reverse()) {
    const p = carAt(R, d);
    if (!p) continue;
    const { code, colour } = R.drivers.get(d)!;
    cars.push({ code, colour, frac: frac(p), selected: R.selected.has(d), inPit: inPit(R, d), tag: tags.get(d) });
  }
  const scene = circleScene(w, h, pad, {
    dir: directionOf(R, w, h, pad), status: lastAt(R.status, R.t)?.status ?? 'green', cars,
    drs: (R.drs ?? []).map((run) => run.map(frac)), ersOff: R.ersOff.map((run) => run.map(frac)), aero: aeroZones(R)?.map((run) => run.map(frac)),
    sc: leader ? { frac: (frac(leader) + SC_LEAD) % 1, alpha: Math.max(0, Math.min(1, (R.t - sc.start) / FADE, (sc.end - R.t) / FADE)) } : null,
    pair: pair && [R.drivers.get(pair[0])?.code ?? '', R.drivers.get(pair[1])?.code ?? ''],
  });
  if (R.sectorEnds) scene.sectors = ringSectorMarks(scene.ring!, R.sectorEnds);
  const ot = detectionAt(R);
  if (ot !== null) scene.detect = ringDetectMark(scene.ring!, ot);
  return scene;
}

/** The race at the playhead as canvas-space geometry; null until the outline is known. */
export function realScene(R: Race, w: number, h: number, pad: number, turn = false): MapScene | null {
  if (!R.outline) return null;
  const view = viewOf(R, w, h, pad, turn);
  const ranked = order(R);
  const sc = R.periods.sc.find((p) => R.t >= p.start && R.t <= p.end);
  const leader = sc && R.cum && carAt(R, ranked[0]);
  let safety: MapScene['sc'] = null;
  if (leader) {
    const [x, y] = view(pointAhead(R.outline, R.cum!, leader, SC_LEAD));
    safety = { x, y, alpha: Math.max(0, Math.min(1, (R.t - sc.start) / FADE, (sc.end - R.t) / FADE)) };
  }
  const cars: MapCar[] = [], tags = gapTags(R);
  for (const d of ranked.reverse()) { // leader drawn last, on top
    const p = carAt(R, d);
    if (!p) continue;
    const [x, y] = view(p);
    cars.push({
      code: R.drivers.get(d)!.code, colour: R.drivers.get(d)!.colour, x, y, selected: R.selected.has(d),
      inPit: inPit(R, d), tag: tags.get(d),
    });
  }
  return {
    outline: R.outline.map(view), drs: R.drs ? R.drs.map((run) => run.map(view)) : [], ersOff: R.ersOff.map((run) => run.map(view)), aero: aeroZones(R)?.map((run) => run.map(view)),
    status: lastAt(R.status, R.t)?.status ?? 'green', cars, sc: safety, ...marksOf(R, view),
  };
}

/** `k`: 0 the circuit map, 1 the circle, in between on the way from one to the other. */
export const drawMap = (canvas: HTMLCanvasElement, R: Race | null, prefs: { names: boolean; drs: boolean; corners: boolean; sectors: boolean; gaps: boolean; aero: boolean }, k: number) =>
  paintMap(canvas, (w, h, pad) => {
    if (!R) return null;
    const map = k < 1 ? realScene(R, w, h, pad, cssVar(canvas, '--map-turn', '0') === '1') : null, ring = k > 0 ? realRing(R, w, h, pad) : null;
    return map && ring ? morphScene(map, ring, k, w, h, pad) : map ?? ring;
  }, { ...prefs, labels: prefs.names });
