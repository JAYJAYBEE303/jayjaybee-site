// Self-check for the active aero zones of 2026 (`npm test`, node's own test runner).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AERO_ZONES, aeroRuns, aeroZones } from './src/aero.ts';
import type { AeroZone } from './src/aero.ts';
import { cumulative } from './src/replay.ts';
import type { Sample } from './src/replay.ts';
import { buildRace } from './src/race.ts';
import { realRing, realScene } from './src/drawMap.ts';
import { morphScene } from './src/morph.ts';
import { paintMap } from './src/paint.ts';
import { toSnapshot } from './src/toSnapshot.ts';
import type { SourceUi } from './src/toSnapshot.ts';
import { toViewModel } from './src/viewModel.ts';
import { ms, raceData, raceSession } from './test/race-fixture.ts';

// A 400 m square lap in the feed's 1/10 m, from (0, 0) by (1000, 0), (1000, 1000) and (0, 1000).
const pts: Sample[] = [[0, 0], [500, 0], [1000, 0], [1000, 1000], [0, 1000], [0, 0]].map(([x, y], i) => ({ x, y, t: ms(i) }));
const ends = (run: readonly { x: number; y: number }[]) => [run[0], run.at(-1)!].map((p) => [Math.round(p.x), Math.round(p.y)]);
const zones: AeroZone[] = [[[1000, 200], [1000, 600], [700, 1000]], [[0, 900], null, [750, 0]]];

test('a zone runs along the track from its start to its end, also over the start line', () => {
  const [a, b] = aeroRuns(pts, cumulative(pts), zones, false);
  assert.deepEqual(ends(a), [[1000, 200], [700, 1000]]);
  assert.ok(a.some((p) => p.x === 1000 && p.y === 1000), 'follows the track through the corner between');
  assert.deepEqual(ends(b), [[0, 900], [750, 0]]);
});
test('in low grip a zone starts later, or is not used at all', () => {
  const runs = aeroRuns(pts, cumulative(pts), zones, true);
  assert.deepEqual(runs.map(ends), [[[1000, 600], [700, 1000]]]);
});
test('a point beside the line lands on it: another lap is driven on another line', () => {
  const [a] = aeroRuns(pts, cumulative(pts), [[[1030, 200], null, [700, 980]]], false);
  assert.deepEqual(ends(a), [[1000, 200], [700, 1000]]);
});

test('the FIA list: every zone is a real stretch of track, and low grip starts later in it', () => {
  const far = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0] - b[0], a[1] - b[1]) / 10;
  const all = Object.entries(AERO_ZONES);
  assert.equal(all.length, 23); // the season's circuits, Monaco with none
  assert.deepEqual(all.filter(([, z]) => !z.length).map(([key]) => key), ['22']);
  for (const [key, list] of all) for (const [dry, low, end] of list) {
    assert.ok(far(dry, end) > 150 && far(dry, end) < 1800, `${key}: ${far(dry, end)} m`);
    if (low) assert.ok(far(low, end) <= far(dry, end) + 1, `${key}: low grip starts first`);
  }
});

const circuit = 987654;
const race = (year: number, key = circuit) => {
  const R = buildRace({ ...raceSession, year, circuit_key: key }, raceData, '#dim', 1);
  R.outline = pts; R.cum = cumulative(pts);
  return R;
};
const ui = (aero = true): SourceUi => ({
  error: null, prefs: { speed: 1, names: true, drs: false, events: true, mph: false, circle: false, corners: false, sectors: false, gaps: false, aero },
  mapNote: '', reduced: false, years: [2026], year: 2026, sessions: [], sessionValue: '', standKind: 'drivers', standingsMsg: '', standRows: [], tab: 'telemetry', pickOrder: [], legendText: '',
} as unknown as SourceUi);
const layers = (R: ReturnType<typeof race>, on = true) => { const vm = toViewModel(toSnapshot(R, ui(on))); return { has: vm.ers, on: vm.layers.aero, note: vm.layerNote }; };

test('the layer: from 2026 only, off when switched off, and says what it can and cannot show', () => {
  AERO_ZONES[circuit] = zones;
  const R = race(2026), outline = R.outline;
  R.outline = null;
  assert.deepEqual(layers(R), { has: true, on: true, note: '' }, 'nothing said while the map loads');
  R.outline = outline;
  assert.match(layers(R).note, /^Active aero: purple edges/);
  assert.deepEqual(layers(R, false), { has: true, on: false, note: '' });
  const old = race(2025);
  assert.deepEqual([layers(old).has, layers(old).note, aeroZones(old)], [false, '', null]);
  const none = race(2026, circuit + 1);
  assert.equal(layers(none).note, 'No active aero zones known for this circuit.');
  AERO_ZONES[circuit + 1] = [];
  const monaco = race(2026, circuit + 1);
  assert.equal(layers(monaco).note, 'This circuit has no active aero zones.');
});

test('low grip follows race control at the playhead, both ways', () => {
  const R = race(2026), at = (t: number) => { R.t = t; return [aeroZones(R)!.length, layers(R).note.includes('low grip')]; };
  R.rc = [[100, 'LOW GRIP CONDITIONS'], [200, 'NORMAL GRIP CONDITIONS']].map(([s, message]) => ({ t: R.t0 + Number(s) * 1000, category: 'Other', message }) as unknown as (typeof R.rc)[number]);
  assert.deepEqual([99, 101, 199, 201, 150].map((s) => at(R.t0 + s * 1000)), [[2, false], [1, true], [1, true], [2, false], [1, true]]);
});

test('the zones are on the circuit, the circle and in between', () => {
  const R = race(2026);
  const map = realScene(R, 400, 400, 20)!, ring = realRing(R, 400, 400, 20)!;
  assert.equal(map.aero?.length, 2); assert.equal(ring.aero?.length, 2);
  assert.equal(map.aero![0].length, ring.aero![0].length);
  for (const [x, y] of ring.aero![0]) assert.ok(Math.abs(Math.hypot(x - ring.ring!.cx, y - ring.ring!.cy) - ring.ring!.r) < 0.01);
  const near = morphScene(map, ring, 0.0001, 400, 400, 20).aero![0];
  near.forEach(([x, y], i) => assert.ok(Math.hypot(x - map.aero![0][i][0], y - map.aero![0][i][1]) < 1));
});

test('painted under the track, wider than it, only while switched on', () => {
  const R = race(2026);
  (globalThis as unknown as { getComputedStyle: unknown }).getComputedStyle = () => ({ getPropertyValue: (n: string) => ({ '--map-aero': 'AERO', '--map-edge': 'EDGE' })[n] ?? '' });
  (globalThis as unknown as { devicePixelRatio: number }).devicePixelRatio = 1;
  const strokes = (aero: boolean) => {
    const out: [string, number][] = [], ctx: Record<string, unknown> = { stroke: () => out.push([ctx.globalCompositeOperation === 'destination-out' ? 'CUT' : String(ctx.strokeStyle), Number(ctx.lineWidth)]), measureText: () => ({ width: 10 }) };
    const canvas = { clientWidth: 400, clientHeight: 400, width: 0, height: 0, getContext: () => new Proxy(ctx, { get: (t, k) => t[k as string] ?? (() => {}), set: (t, k, val) => { t[k as string] = val; return true; } }) };
    paintMap(canvas as unknown as HTMLCanvasElement, (w, h, pad) => realScene(R, w, h, pad), { labels: false, drs: false, aero });
    return out;
  };
  const on = strokes(true), a = on.findIndex(([c]) => c === 'AERO'), edge = on.findIndex(([c]) => c === 'EDGE');
  assert.ok(a >= 0 && a < edge && on[a][1] > on[edge][1]);
  // Only its edges are left, so nothing shows where the track's own line has a gap at the start.
  const cuts = on.filter(([c]) => c === 'CUT');
  assert.deepEqual(cuts, on.filter(([c]) => c === 'AERO').map(() => ['CUT', on[edge][1]]));
  assert.ok(on.findLastIndex(([c]) => c === 'CUT') < edge && on.findLastIndex(([c]) => c === 'AERO') < on.findIndex(([c]) => c === 'CUT'));
  assert.ok(!strokes(false).some(([c]) => c === 'AERO' || c === 'CUT'));
});
