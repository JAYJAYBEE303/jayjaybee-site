// Canvas painters for the track map and the line charts. Colours, fonts and sizes come from CSS custom
// properties on the canvas (--map-*, --chart-* in tokens.css), so the stylesheet themes the drawing.
// Nothing here touches the DOM at import time.
import type { Series } from './race.ts';
import type { TrackStatus } from './snapshot.ts';
import { ringAngle, ringPoint } from './circle.ts';
import type { Dir } from './circle.ts';
import type { GapTag } from './race.ts';
import { TAG_H, placeTags } from './tags.ts';
import type { CornerMark, SectorMark } from './trackMarks.ts';

export interface MapCar { code: string; colour: string; x: number; y: number; selected: boolean; inPit: boolean; frac?: number; tag?: GapTag }
export interface MapScene {
  outline: [number, number][]; drs: [number, number][][]; status: TrackStatus;
  cars: MapCar[]; // paint order, last on top
  sc: { x: number; y: number; alpha: number } | null;
  corners?: CornerMark[]; sectors?: SectorMark[]; // absent while there is no data for them
  /** Present in the circle view: the ring's geometry and the gap shown in its centre. */
  ring?: {
    cx: number; cy: number; r: number; dir: Dir;
    compare: { title: string; share: string; arc: { from: number; share: number; colour: string } | null } | null;
  };
  /** Set while the map reshapes into the circle: how far along it is (0 map, 1 circle), and where the spot at a lap share and distance from the circle's centre is by now. */
  morph?: { k: number; at: (frac: number, r: number) => [number, number] };
}

/** Computed value of custom property `name` on `el`, or `fallback` when unset. */
export const cssVar = (el: Element, name: string, fallback: string) => getComputedStyle(el).getPropertyValue(name).trim() || fallback;

/** Size the backing store to the element (dpr <= 2) and return a ready context, or null while it has no size. */
export function fit(c: HTMLCanvasElement) {
  const w = c.clientWidth, h = c.clientHeight;
  if (!w || !h) return null;
  const dpr = Math.min(2, devicePixelRatio || 1);
  if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
  }
  const ctx = c.getContext('2d')!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, w, h };
}

function carShape(ctx: CanvasRenderingContext2D, shape: string, x: number, y: number, r: number) {
  ctx.beginPath();
  if (shape === 'square') ctx.rect(x - r, y - r, r * 2, r * 2);
  else if (shape === 'diamond') {
    ctx.moveTo(x, y - r * 1.3); ctx.lineTo(x + r * 1.3, y); ctx.lineTo(x, y + r * 1.3); ctx.lineTo(x - r * 1.3, y); ctx.closePath();
  } else ctx.arc(x, y, r, 0, Math.PI * 2);
}

const TRACK_VAR: Record<TrackStatus, string> = {
  green: '--map-track', sc: '--map-track-sc', vsc: '--map-track-vsc', red: '--map-track-red',
};

/** `build` gets the canvas size and `--map-pad` and returns the scene in canvas pixels (null: nothing to draw). */
export function paintMap(
  canvas: HTMLCanvasElement,
  build: (w: number, h: number, pad: number) => MapScene | null,
  layers: { labels: boolean; drs: boolean; corners?: boolean; sectors?: boolean; gaps?: boolean },
) {
  const g = fit(canvas);
  if (!g) return;
  const { ctx } = g;
  const v = (name: string, fb: string) => cssVar(canvas, name, fb);
  // The expanded map is drawn larger, not just further apart: names, cars and track grow with it.
  const scale = Number(v('--map-scale', '1')), w = g.w / scale, h = g.h / scale;
  ctx.scale(scale, scale);
  ctx.clearRect(0, 0, w, h);
  const scene = build(w, h, Number(v('--map-pad', '26')));
  if (!scene) return;
  const tw = Number(v('--map-width', '6'));
  const trace = (pts: readonly [number, number][]) => {
    ctx.beginPath();
    pts.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  };
  ctx.lineJoin = ctx.lineCap = 'round';
  trace(scene.outline);
  ctx.strokeStyle = v('--map-edge', 'currentColor'); ctx.lineWidth = tw + 4; ctx.stroke();
  ctx.strokeStyle = v(TRACK_VAR[scene.status], 'currentColor'); ctx.lineWidth = tw; ctx.stroke();
  if (layers.drs) {
    ctx.strokeStyle = v('--map-drs', 'currentColor'); ctx.lineWidth = Math.max(2, tw / 2.5);
    for (const run of scene.drs) { trace(run); ctx.stroke(); }
  }
  const label = v('--map-label', 'currentColor');
  const [a, b] = scene.outline;
  if (a && b) { // start/finish line, square to the first segment
    const ang = Math.atan2(b[1] - a[1], b[0] - a[0]) + Math.PI / 2, d = tw + 4;
    ctx.strokeStyle = label; ctx.lineWidth = 2; ctx.beginPath();
    ctx.moveTo(a[0] - Math.cos(ang) * d, a[1] - Math.sin(ang) * d); ctx.lineTo(a[0] + Math.cos(ang) * d, a[1] + Math.sin(ang) * d); ctx.stroke();
  }

  const font = v('--map-font', '600 11px monospace');
  if (layers.corners && scene.corners) {
    ctx.font = font; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = v('--chart-text', 'gray');
    ctx.globalAlpha = Math.max(0, 1 - (scene.morph?.k ?? 0) * 2);
    for (const c of scene.corners) ctx.fillText(c.text, c.x, c.y + 1);
    ctx.globalAlpha = 1; ctx.textAlign = 'left';
  }
  if (layers.sectors && scene.sectors) {
    ctx.font = font; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.strokeStyle = ctx.fillStyle = v('--map-gap', 'white'); ctx.lineWidth = 2;
    for (const s of scene.sectors) {
      ctx.beginPath(); ctx.moveTo(...s.a); ctx.lineTo(...s.b); ctx.stroke();
      ctx.fillText(s.text, s.x, s.y + 1);
    }
    ctx.textAlign = 'left';
  }

  const ring_ = scene.ring;
  const places = ring_ && layers.labels && !layers.gaps ? ringLabels(ring_, scene.cars) : null;
  const k = scene.morph?.k ?? 1;
  if (ring_) {
    ctx.globalAlpha = Math.max(0, k * 2 - 1); // the centre fades in once the track has cleared it
    paintRing(ctx, ring_, v, scene.morph?.at);
    ctx.globalAlpha = 1;
  }

  const shape = v('--map-car', 'circle'), r = Number(v('--map-car-size', '5')), glow = v('--map-glow', '0') === '1';
  ctx.font = font; ctx.textBaseline = 'middle';
  const ring = v('--map-ring', 'currentColor'), stroke = v('--map-car-stroke', 'currentColor');
  for (const c of scene.cars) {
    ctx.globalAlpha = c.inPit ? 0.45 : 1;
    if (glow) { ctx.shadowColor = c.colour; ctx.shadowBlur = 8; }
    carShape(ctx, shape, c.x, c.y, r);
    ctx.fillStyle = c.colour; ctx.fill(); ctx.strokeStyle = stroke; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.shadowBlur = 0;
    if (c.selected) { carShape(ctx, 'circle', c.x, c.y, r + 5); ctx.strokeStyle = ring; ctx.lineWidth = 1.5; ctx.stroke(); }
    const place = places?.get(c.code);
    if (place && ring_) {
      // Labels sit beside the car on the map and in stacked lanes on the circle; slide between the two.
      const [hx, hy] = ringPoint(c.frac ?? 0, ring_, ring_.r), beside = k < 1 ? r + 5 + ctx.measureText(c.code).width / 2 : 0;
      const lx = c.x + beside * (1 - k) + (place[0] - hx) * k, ly = c.y + (place[1] - hy) * k;
      const alpha = ctx.globalAlpha;
      ctx.globalAlpha = alpha * k;
      ctx.strokeStyle = c.colour; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(c.x, c.y); ctx.lineTo(lx, ly); ctx.stroke();
      ctx.fillStyle = v('--map-label-bg', 'black'); ctx.fillRect(lx - LABEL_W / 2, ly - LABEL_H / 2, LABEL_W, LABEL_H);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = label; ctx.textAlign = 'center'; ctx.fillText(c.code, lx, ly + k); ctx.textAlign = 'left';
    } else if (layers.labels && !layers.gaps) { ctx.fillStyle = label; ctx.fillText(c.code, c.x + r + 5, c.y); }
    ctx.globalAlpha = 1;
  }
  if (layers.gaps) paintTags(canvas, ctx, scene, w, h, layers, v);
  if (scene.sc) {
    ctx.globalAlpha = Math.max(0, scene.sc.alpha);
    carShape(ctx, 'square', scene.sc.x, scene.sc.y, r + 1); ctx.fillStyle = v('--map-sc', 'currentColor'); ctx.fill();
    ctx.fillStyle = label; ctx.fillText('SC', scene.sc.x + r + 6, scene.sc.y); ctx.globalAlpha = 1;
  }
}

// Per canvas: which side of its car each tag is on, and how far it has slid there (px from the car).
type TagState = { slots: Map<string, number>; offset: Map<string, [number, number]>; car: Map<string, [number, number]>; at: number };
const tagState = new WeakMap<HTMLCanvasElement, TagState>();
const SLIDE_MS = 110; // time constant of a tag changing sides

/** Place in the race, name, and time to the car ahead in the race - the same reading as a race order row. */
function paintTags(
  canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D, scene: MapScene, w: number, h: number,
  layers: { labels: boolean; corners?: boolean; sectors?: boolean }, v: (name: string, fb: string) => string,
) {
  const now = performance.now();
  if (!tagState.has(canvas)) tagState.set(canvas, { slots: new Map(), offset: new Map(), car: new Map(), at: now });
  const state = tagState.get(canvas)!;
  const still = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? true;
  const slide = still ? 1 : 1 - Math.exp((state.at - now) / SLIDE_MS);
  state.at = now;
  const dim = v('--chart-text', 'gray'), label = v('--map-label', 'currentColor'), bright = v('--map-gap', 'white'), bg = v('--map-label-bg', 'black');
  // Selected cars claim the nearest place first, then race order.
  const cars = [...scene.cars].reverse().filter((c) => c.tag).sort((a, b) => Number(b.selected) - Number(a.selected)).map((c) => {
    const parts: [string, string][] = [[String(c.tag!.pos), dim], ...(layers.labels ? [[c.code, label] as [string, string]] : []), [c.tag!.gap, bright]];
    const widths = parts.map(([text]) => Math.ceil(ctx.measureText(text).width));
    return { ...c, key: c.code, parts, widths, w: widths.reduce((s, n) => s + n, 0) + 4 * (parts.length - 1) + 6 };
  });
  for (const c of cars) { // after a jump along the timeline, places from before mean nothing
    const [x, y] = state.car.get(c.key) ?? [c.x, c.y];
    if (Math.hypot(x - c.x, y - c.y) > 24) { state.slots.delete(c.key); state.offset.delete(c.key); }
    state.car.set(c.key, [c.x, c.y]);
  }
  const r = scene.ring, keep: [number, number, number, number][] = []; // what tags leave readable
  if (r) keep.push([r.cx - 72, r.cy - 28, 144, 72]); // the readout in the middle of the circle
  if (layers.sectors) for (const s of scene.sectors ?? []) keep.push([s.x - 20, s.y - 7, 40, 14]);
  if (layers.corners && !scene.morph) for (const c of scene.corners ?? []) keep.push([c.x - 7, c.y - 6, 14, 12]);
  const at = placeTags(cars, w, h, keep, state.slots);
  ctx.lineWidth = 1;
  for (const c of cars) {
    const p = at.get(c.key);
    if (!p) { state.offset.delete(c.key); continue; }
    const [ox, oy] = state.offset.get(c.key) ?? [p[0] - c.x, p[1] - c.y];
    const dx = ox + (p[0] - c.x - ox) * slide, dy = oy + (p[1] - c.y - oy) * slide;
    state.offset.set(c.key, [dx, dy]);
    const l = c.x + dx - c.w / 2, t = c.y + dy - TAG_H / 2;
    ctx.globalAlpha = 0.55;
    ctx.strokeStyle = c.colour; ctx.beginPath(); ctx.moveTo(c.x, c.y);
    ctx.lineTo(Math.max(l, Math.min(l + c.w, c.x)), Math.max(t, Math.min(t + TAG_H, c.y))); ctx.stroke();
    ctx.globalAlpha = c.inPit ? 0.6 : 1;
    ctx.fillStyle = bg; ctx.fillRect(l, t, c.w, TAG_H);
    let x = l + 3;
    c.parts.forEach(([text, colour], i) => { ctx.fillStyle = colour; ctx.fillText(text, x, t + TAG_H / 2 + 1); x += c.widths[i] + 4; });
  }
  ctx.globalAlpha = 1;
}

const LABEL_W = 28, LABEL_H = 13;
const LANES = [22, -20, 37, -35, 52]; // label distance from the ring, tried in order

/** A label position per car: radially out from its dot, stepped to the next lane when cars bunch up. */
export function ringLabels(ring: NonNullable<MapScene['ring']>, cars: readonly MapCar[]) {
  const taken: [number, number][] = [];
  const out = new Map<string, [number, number]>();
  // Selected cars claim the nearest lane first, then running order (cars arrive leader-last).
  const queue = [...cars].reverse().sort((a, b) => Number(b.selected) - Number(a.selected));
  for (const c of queue) {
    const at = (lane: number) => ringPoint(c.frac ?? 0, ring, ring.r + lane);
    const free = LANES.map(at).find(([x, y]) => taken.every(([tx, ty]) => Math.abs(tx - x) >= LABEL_W || Math.abs(ty - y) >= LABEL_H));
    const spot = free ?? at(LANES[0]);
    taken.push(spot);
    out.set(c.code, spot);
  }
  return out;
}

/** Quarter marks, the selected pair's arc and the gap readout in the middle of the circle. */
function paintRing(ctx: CanvasRenderingContext2D, ring: NonNullable<MapScene['ring']>, v: (name: string, fb: string) => string, moving?: NonNullable<MapScene['morph']>['at']) {
  const { cx, cy, r, dir, compare } = ring;
  const at = moving ?? ((frac: number, d: number) => ringPoint(frac, ring, d));
  const dim = v('--chart-text', 'gray'), text = v('--map-label', 'currentColor');
  ctx.textAlign = 'center';
  ctx.strokeStyle = dim; ctx.fillStyle = dim; ctx.lineWidth = 1;
  for (const [frac, name] of [[0.25, '¼'], [0.5, '½'], [0.75, '¾']] as const) {
    const a = at(frac, r - 6), b = at(frac, r - 13), t = at(frac, r - 23);
    ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...b); ctx.stroke();
    ctx.fillText(name, ...t);
  }
  if (compare) {
    if (compare.arc) {
      const { from, share } = compare.arc;
      ctx.strokeStyle = compare.arc.colour; ctx.lineWidth = 3;
      ctx.beginPath();
      if (moving) for (let i = 0; i <= 40; i++) ctx.lineTo(...moving(from + (share * i) / 40, r - 9));
      else ctx.arc(cx, cy, r - 9, ringAngle(from, dir), ringAngle(from + share, dir), dir < 0);
      ctx.stroke();
    }
    ctx.fillStyle = v('--map-gap', 'white'); ctx.font = v('--map-gap-font', '600 34px monospace');
    ctx.fillText(compare.share, cx, cy - 8);
    ctx.font = v('--map-font', '600 13px monospace'); ctx.fillStyle = text;
    ctx.fillStyle = dim; ctx.fillText('of a lap', cx, cy + 16);
    ctx.fillStyle = text; ctx.fillText(compare.title, cx, cy + 34);
  } else {
    ctx.fillStyle = dim;
    ctx.fillText('Select drivers', cx, cy - 8);
    ctx.fillText('to see the gap', cx, cy + 8);
  }
  ctx.textAlign = 'left';
}

export interface ChartOpts {
  invert?: boolean;
  yDomain?: [number, number];
  yFmt?: (v: number) => string;
  xFmt?: (x: number) => string;
  empty?: string;
  /** Fixed gridline spacing (expanded charts). Without them: 4 rows and only the end x labels. */
  xStep?: number;
  yStep?: number;
}
/** Plot geometry of a painted chart, for the hover layer. */
export interface ChartGeom { x0: number; x1: number; left: number; width: number; top: number; height: number; sx: (x: number) => number }

const PAD = { l: 56, r: 12, t: 10, b: 24 };

/** Paints `series` (dimmed ones first, at 25 % alpha) and returns the plot geometry; null when hidden or empty. */
export function paintChart(canvas: HTMLCanvasElement, series: Series[], o: ChartOpts): ChartGeom | null {
  const g = fit(canvas);
  if (!g) return null;
  const { ctx, w, h } = g;
  const v = (name: string, fb: string) => cssVar(canvas, name, fb);
  ctx.clearRect(0, 0, w, h);
  ctx.font = v('--chart-font', '11px monospace'); ctx.fillStyle = v('--chart-text', 'currentColor');
  const pts = series.flatMap((s) => s.points);
  if (!pts.length) {
    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    ctx.fillText(o.empty ?? 'No finished laps yet', w / 2, h / 2); ctx.textAlign = 'left';
    return null;
  }
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs);
  let [y0, y1] = o.yDomain ?? [Math.min(...ys), Math.max(...ys)];
  if (y1 <= y0) y1 = y0 + 1;
  const pw = w - PAD.l - PAD.r, ph = h - PAD.t - PAD.b;
  const sx = (x: number) => PAD.l + ((x - x0) / (x1 - x0 || 1)) * pw;
  const sy = (y: number) => {
    const f = (Math.min(y1, Math.max(y0, y)) - y0) / (y1 - y0);
    return o.invert ? PAD.t + f * ph : h - PAD.b - f * ph;
  };
  const xFmt = o.xFmt ?? ((x: number) => `Lap ${x}`);
  ctx.strokeStyle = v('--chart-grid', 'currentColor'); ctx.lineWidth = 1; ctx.textBaseline = 'middle';
  const ticks = (from: number, to: number, step: number) =>
    Array.from({ length: Math.floor(to / step) - Math.ceil(from / step) + 1 }, (_, i) => (Math.ceil(from / step) + i) * step);
  const yTicks = o.yStep ? ticks(y0, y1, o.yStep) : Array.from({ length: 5 }, (_, k) => y0 + ((y1 - y0) * k) / 4);
  // Label every nth line when they would otherwise collide.
  const yEvery = o.yStep ? Math.max(1, Math.ceil(14 / ((ph * o.yStep) / (y1 - y0)))) : 1;
  yTicks.forEach((y, i) => {
    const py = sy(y);
    ctx.beginPath(); ctx.moveTo(PAD.l, py); ctx.lineTo(w - PAD.r, py); ctx.stroke();
    if (i % yEvery === 0) ctx.fillText((o.yFmt ?? String)(y), 4, py);
  });
  ctx.textBaseline = 'alphabetic';
  if (o.xStep) {
    const xTicks = ticks(x0, x1, o.xStep);
    const xEvery = Math.max(1, Math.ceil(40 / ((pw * o.xStep) / (x1 - x0 || 1))));
    ctx.textAlign = 'center';
    xTicks.forEach((x, i) => {
      ctx.beginPath(); ctx.moveTo(sx(x), PAD.t); ctx.lineTo(sx(x), PAD.t + ph); ctx.stroke();
      if (i % xEvery === 0) ctx.fillText(xFmt(x), Math.min(sx(x), w - PAD.r - 10), h - 6);
    });
    ctx.textAlign = 'left';
  } else {
    ctx.fillText(xFmt(x0), PAD.l, h - 6);
    ctx.textAlign = 'right'; ctx.fillText(xFmt(x1), w - PAD.r, h - 6); ctx.textAlign = 'left';
  }
  ctx.lineWidth = Number(v('--chart-width', '1.75'));
  for (const s of [...series].sort((a, b) => Number(b.dim) - Number(a.dim))) {
    ctx.globalAlpha = s.dim ? 0.25 : 1;
    ctx.setLineDash(s.dashed ? [5, 4] : []);
    ctx.strokeStyle = s.colour;
    ctx.beginPath();
    s.points.forEach((p, k) => (k ? ctx.lineTo(sx(p.x), sy(p.y)) : ctx.moveTo(sx(p.x), sy(p.y))));
    ctx.stroke();
  }
  ctx.globalAlpha = 1; ctx.setLineDash([]);
  return { x0, x1, left: PAD.l, width: pw, top: PAD.t, height: ph, sx };
}
